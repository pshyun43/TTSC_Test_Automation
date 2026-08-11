#!/usr/bin/env node
/**
 * OWASP ZAP 리포트 추출 스크립트
 *
 * Cypress 테스트가 ZAP 프록시(ZAP_PROXY)를 통과하며 트래픽을 발생시키면,
 * ZAP은 그 트래픽을 실시간으로 passive scan 한다. 이 스크립트는 테스트 종료 후
 * ZAP REST API를 호출해 결과를 요약 출력하고 HTML/JSON 리포트로 저장한다.
 *
 * 사용법:
 *   ZAP_API=http://localhost:8090 ZAP_API_KEY=<키> node scripts/zap-report.js
 *
 * 환경변수:
 *   ZAP_API        ZAP 데몬 주소 (기본 http://localhost:8090)
 *   ZAP_API_KEY    ZAP api.key (데몬 실행 시 -config api.key=... 로 지정한 값)
 *   ZAP_FAIL_ON    이 위험도 이상이 발견되면 exit 1 (High|Medium|Low|Off, 기본 Off)
 *   ZAP_ACTIVE_SCAN=1  passive scan 외에 active scan도 수행 (스테이징 전용, 데이터 오염 주의)
 *   ZAP_TARGET     active scan 대상 base URL (ZAP_ACTIVE_SCAN=1 일 때 필수)
 *
 * 출력:
 *   cypress/results/zap-report.html
 *   cypress/results/zap-report.json
 */

const fs = require("fs");
const path = require("path");

const ZAP_API = process.env.ZAP_API || "http://localhost:8090";
const API_KEY = process.env.ZAP_API_KEY || "";
const FAIL_ON = (process.env.ZAP_FAIL_ON || "Off").toLowerCase();
const DO_ACTIVE = process.env.ZAP_ACTIVE_SCAN === "1";
const ACTIVE_TARGET = process.env.ZAP_TARGET || "";
const OUT_DIR = path.join("cypress", "results");

const RISK_ORDER = { high: 3, medium: 2, low: 1, informational: 0, off: -1 };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 대상 앱 정보 (env로 재정의 가능) — 보고서 표지에 사용
const TARGET_NAME = process.env.ZAP_TARGET_NAME || "웹 콘솔";
const TARGET_URL = process.env.ZAP_TARGET || process.env.ZAP_REPORT_TARGET || "";

// ZAP 경보명 → 한글 라벨/설명/조치. 없는 항목은 ZAP 원문(영문 name/description)으로 자동 대체.
//  ko: 한글 항목명 / desc: 한글 설명 / note: 짧은 조치 / fp: 오탐 가능성 높음(참고 문구 부기)
const ALERT_KO = {
  "Content Security Policy (CSP) Header Not Set":
    { ko: "콘텐츠 보안 정책(CSP) 헤더 미설정",
      desc: "응답에 Content-Security-Policy 헤더가 없다. CSP는 스크립트·리소스의 허용 출처를 선언해 XSS·데이터 주입 공격을 브라우저 단에서 차단하는 방어 계층으로, 미설정 시 이 심층 방어가 동작하지 않는다.",
      note: "응답에 Content-Security-Policy 헤더 추가(default-src 'self'부터 점진 강화)로 XSS 심층 방어." },
  "Missing Anti-clickjacking Header":
    { ko: "클릭재킹 방지 헤더 누락",
      desc: "응답에 X-Frame-Options 또는 CSP frame-ancestors 지시자가 없어 페이지가 외부 사이트의 iframe에 삽입될 수 있다. 공격자가 화면을 투명 프레임으로 덮어 사용자의 클릭을 가로챌 수 있다(클릭재킹).",
      note: "모든 응답에 X-Frame-Options: SAMEORIGIN(또는 CSP frame-ancestors 'self') 설정." },
  "Strict-Transport-Security Header Not Set":
    { ko: "HSTS 헤더 미설정",
      desc: "Strict-Transport-Security(HSTS) 헤더가 없어 브라우저에 HTTPS 강제가 각인되지 않는다. 최초 접속이나 http 링크 클릭 시 평문 통신·중간자 공격에 노출될 여지가 있다.",
      note: "Strict-Transport-Security: max-age=31536000; includeSubDomains 추가로 HTTPS 강제." },
  "X-Content-Type-Options Header Missing":
    { ko: "콘텐츠 타입 스니핑 방지 누락",
      desc: "X-Content-Type-Options: nosniff 헤더가 없어 브라우저가 응답의 콘텐츠 타입을 임의로 추측(MIME 스니핑)할 수 있다. 이로 인해 파일이 의도와 다르게 해석될 위험이 있다.",
      note: "응답에 X-Content-Type-Options: nosniff 추가." },
  "Private IP Disclosure":
    { ko: "사설 IP 노출",
      desc: "응답 본문 또는 URL에 사설 IP(10.x·172.x·192.168.x)가 포함되어 있다. 내부 시스템을 겨냥한 추가 공격에 힌트가 될 수 있다.",
      note: "불필요하게 노출되는 내부 인프라 IP만 선별 검토.", fp: true },
  "Timestamp Disclosure - Unix":
    { ko: "타임스탬프 노출(Unix)",
      desc: "응답 본문에서 Unix 타임스탬프로 보이는 값이 탐지되었다. 서버 내부 시각·처리 정보가 노출될 수 있으나, 정상 데이터·버전 값을 오탐하는 경우가 많다.",
      note: "서버 내부 시각이 불필요하게 노출되는지 표본 확인.", fp: true },
  "Information Disclosure - Sensitive Information in URL":
    { ko: "URL 내 민감정보 노출",
      desc: "요청 URL(쿼리스트링)에 민감정보로 보이는 값이 포함되어 있다. URL은 서버 접근 로그·브라우저 히스토리·프록시에 평문으로 남아 유출 위험이 있다.",
      note: "로그인/토큰 등 민감 값을 URL 쿼리스트링 대신 요청 본문(POST body)으로 전송." },
  "Re-examine Cache-control Directives":
    { ko: "캐시 제어 지시자 점검",
      desc: "Cache-Control 지시자가 민감 정보 보호에 적절하지 않을 수 있다. 민감 페이지가 캐시에 남으면 공용 PC 등에서 노출될 수 있다.",
      note: "민감 페이지에 Cache-Control: no-store 적용 여부 점검." },
  "Retrieved from Cache":
    { ko: "캐시에서 반환됨",
      desc: "응답이 캐시에서 제공되었음을 나타내는 정보성 항목이다. 그 자체로 취약점은 아니다.",
      note: "정보성 — 캐시 응답 확인(조치 대체로 불필요)." },
  "Modern Web Application":
    { ko: "모던 웹 애플리케이션(SPA)",
      desc: "대상이 자바스크립트로 화면을 렌더링하는 모던 웹 애플리케이션(SPA)임을 안내하는 정보성 항목이다.",
      note: "정보성 — SPA 특성 안내(조치 불필요)." },
  "Authentication Request Identified":
    { ko: "인증 요청 식별",
      desc: "로그인 등 인증 요청 흐름이 식별되었음을 나타내는 정보성 항목이다.",
      note: "정보성 — 인증 요청 흐름 식별(정상)." },
  "Session Management Response Identified":
    { ko: "세션 관리 응답 식별",
      desc: "세션 관리(세션 토큰 발급 등) 응답이 식별되었음을 나타내는 정보성 항목이다.",
      note: "정보성 — 세션 관리 응답 식별(정상)." },

  // --- Active Scan 계열 (공격 주입으로 탐지) ---
  "Path Traversal":
    { ko: "경로 탐색(Path Traversal)",
      desc: "URL 파라미터에 '../' 같은 경로 이동 문자를 넣어 웹 공개 폴더 밖의 파일·디렉터리에 접근할 수 있는 취약점. %2e%2e%2f·유니코드·이중 인코딩 등으로 필터를 우회하기도 한다.",
      note: "입력을 허용 목록으로 검증, 파일명에 경로 구분자('/'·'\\\\') 제외·확장자 화이트리스트, 검증 전 경로 정규화(realpath), 사용자 입력 대신 ID→파일 매핑, 최소 권한·샌드박스(chroot 등). ※ Active Scan 오탐 잦음 → 실제 파일 노출 여부 재현 검증 필요." },
  "SQL Injection":
    { ko: "SQL 인젝션",
      desc: "입력값에 SQL 구문을 주입해 DB 쿼리를 조작하는 취약점. 인증 우회·데이터 유출·변조로 이어질 수 있다.",
      note: "파라미터화 쿼리(Prepared Statement)·ORM 바인딩 사용, 입력 검증, DB 계정 최소 권한, 에러 메시지 노출 차단." },
  "Cross Site Scripting (Reflected)":
    { ko: "반사형 XSS",
      desc: "요청 파라미터의 스크립트가 응답에 그대로 반사되어 피해자 브라우저에서 실행되는 취약점.",
      note: "출력 인코딩(문맥별 escape), 입력 검증, CSP 적용, HttpOnly 쿠키." },
  "Cross Site Scripting (Persistent)":
    { ko: "저장형 XSS",
      desc: "주입된 스크립트가 서버에 저장되어 이후 열람하는 모든 사용자 브라우저에서 실행되는 취약점(영향 범위가 넓음).",
      note: "저장 시·출력 시 모두 인코딩/검증, CSP 적용, 위험 태그·속성 필터링." },
  "Remote OS Command Injection":
    { ko: "OS 명령 주입",
      desc: "입력값을 통해 서버 운영체제 명령을 실행할 수 있는 취약점. 서버 장악으로 이어질 수 있어 매우 위험.",
      note: "OS 명령 호출 회피(전용 API 사용), 불가피하면 인자 화이트리스트·이스케이프, 최소 권한 실행." },
  "Remote File Inclusion":
    { ko: "원격 파일 포함(RFI)",
      desc: "외부 URL의 파일을 서버가 포함·실행하도록 유도하는 취약점.",
      note: "원격 파일 포함 비활성화, 입력 검증, 포함 대상 화이트리스트." },
  "Server Side Code Injection":
    { ko: "서버 사이드 코드 주입",
      desc: "입력값이 서버에서 코드로 해석·실행되는 취약점.",
      note: "동적 코드 실행(eval 등) 회피, 입력 검증, 샌드박스." },
  "CRLF Injection":
    { ko: "CRLF 인젝션",
      desc: "개행 문자(CR/LF)를 주입해 HTTP 헤더를 조작·분리하는 취약점(응답 분리·헤더 위조).",
      note: "입력의 개행 문자 제거·인코딩, 헤더에 사용자 입력 직접 반영 금지." },
  "External Redirect":
    { ko: "오픈 리다이렉트",
      desc: "리다이렉트 대상 파라미터를 조작해 외부 악성 사이트로 이동시킬 수 있는 취약점(피싱에 악용).",
      note: "리다이렉트 대상 화이트리스트, 외부 URL 허용 금지·상대경로만 허용." },
  "Format String Error":
    { ko: "포맷 스트링 오류",
      desc: "포맷 문자열 처리 결함으로 메모리 노출·오류를 유발할 수 있는 취약점.",
      note: "사용자 입력을 포맷 문자열로 사용 금지, 고정 포맷 사용." },
  "Directory Browsing":
    { ko: "디렉터리 브라우징 노출",
      desc: "디렉터리 인덱스가 활성화되어 폴더 내 파일 목록이 그대로 노출되는 설정 취약점.",
      note: "웹서버 디렉터리 리스팅 비활성화, 인덱스 파일 배치." },
};

const esc = (s) =>
  String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

// 제품 취약점이 아닌 외부 도메인(브라우저/구글/안드로이드 등)은 분석에서 제외.
// ZAP_EXCLUDE_HOSTS 로 추가 지정 가능(쉼표 구분). 대상 서버(TARGET/사설IP)는 항상 포함.
const DEFAULT_EXTERNAL = [
  "google.com", "googleapis.com", "gstatic.com", "google-analytics.com",
  "android.clients.google.com", "clients2.google.com", "clientservices.googleapis.com",
  "accounts.google.com", "optimizationguide-pa.googleapis.com",
  "gvt1.com", "gvt2.com", "doubleclick.net", "mozilla.org", "mozilla.com",
  "firefox.com", "microsoft.com", "windowsupdate.com", "msftconnecttest.com",
  "digicert.com", "sectigo.com", "letsencrypt.org", "cloudflare.com",
];
const EXTRA_EXTERNAL = (process.env.ZAP_EXCLUDE_HOSTS || "")
  .split(",").map((s) => s.trim()).filter(Boolean);
const EXTERNAL_HOSTS = [...DEFAULT_EXTERNAL, ...EXTRA_EXTERNAL];

// 수동 재현으로 오탐(False Positive) 확정된 경보를 리포트에서 제외.
// 데몬(headless) 모드는 GUI의 "Mark as False Positive"가 없으므로 여기서 관리한다.
// 경보명(예: "Path Traversal") 또는 Plugin ID(예: "6") 로 지정. 스캔을 새로 해도 유지됨.
// 아래 배열에 직접 추가하거나, 실행 시 ZAP_FALSE_POSITIVES="Path Traversal,6" 로 지정.
const FALSE_POSITIVES = [
  // "Path Traversal",   // getFunctionInfo sp_code — 재현 결과 ACCESS_DENIED(오탐 확정), 필요 시 주석 해제
];
const FP_LIST = [
  ...FALSE_POSITIVES,
  ...(process.env.ZAP_FALSE_POSITIVES || "").split(",").map((s) => s.trim()).filter(Boolean),
];
const isFalsePositive = (a) =>
  FP_LIST.some((fp) => fp === a.alert || fp === String(a.pluginId));

const hostOf = (u) => {
  try { return new URL(u).hostname; } catch { return ""; }
};
// 외부 도메인 여부 — 대상 서버 host 는 예외로 항상 포함
const isExternalUrl = (u) => {
  const host = hostOf(u);
  if (!host) return false;
  const targetHost = hostOf(TARGET_URL);
  if (targetHost && host === targetHost) return false;
  return EXTERNAL_HOSTS.some((d) => host === d || host.endsWith(`.${d}`));
};

// ZAP REST API 호출 (Node18+ 내장 fetch 사용)
async function zap(endpoint, params = {}) {
  const url = new URL(`${ZAP_API}${endpoint}`);
  if (API_KEY) url.searchParams.set("apikey", API_KEY);
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));

  const res = await fetch(url, { method: "GET" });
  if (!res.ok) {
    throw new Error(`ZAP API 오류 ${res.status} ${res.statusText} — ${endpoint}`);
  }
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return text; // HTML 리포트 등 비 JSON 응답
  }
}

// active scan 진행률이 100%가 될 때까지 폴링
async function waitActiveScan(scanId) {
  for (;;) {
    const { status } = await zap("/JSON/ascan/view/status/", { scanId });
    process.stdout.write(`\r  active scan 진행률: ${status}%   `);
    if (status === "100") break;
    await sleep(3000);
  }
  process.stdout.write("\n");
}

// 스타일 한글 HTML 보고서 생성 (브라우저에서 열고 인쇄 시 PDF로 저장 가능)
function buildStyledReport({ version, summary, groups, activeScan, generatedAt, coverage }) {
  const RISK_KO = { High: "High", Medium: "Medium", Low: "Low", Informational: "Informational" };
  const BADGE = { High: "b-high", Medium: "b-med", Low: "b-low", Informational: "b-info" };
  const order = ["High", "Medium", "Low", "Informational"];
  const sorted = [...groups].sort(
    (a, b) => RISK_ORDER[b.risk.toLowerCase()] - RISK_ORDER[a.risk.toLowerCase()] || b.count - a.count
  );
  const total = summary.High + summary.Medium + summary.Low + summary.Informational;

  const findingCard = (g) => {
    const meta = ALERT_KO[g.name] || {};
    const title = meta.ko || g.name;
    const desc = meta.desc || (g.description || "").trim() || "—"; // 한글 설명 우선, 없으면 ZAP 원문
    const note = meta.note || g.solution || "";
    const urls = [...g.urls];
    // Medium 이상은 대상 URL 전부 표시, Low/Info는 6개까지만(+외 N건)
    const showAll = RISK_ORDER[g.risk.toLowerCase()] >= RISK_ORDER.medium;
    const limit = showAll ? urls.length : 6;
    const shown = urls.slice(0, limit).map((u) => `<li>${esc(u)}</li>`).join("");
    const more = !showAll && urls.length > 6 ? `<li class="more">… 외 ${urls.length - 6}건</li>` : "";
    const idBits = [g.cweid && `CWE-${esc(g.cweid)}`, g.pluginId && `Plugin ${esc(g.pluginId)}`]
      .filter(Boolean).join(" · ");
    return `
    <div class="finding">
      <div class="fh">
        <span class="badge ${BADGE[g.risk] || "b-info"}">${g.risk.toUpperCase()}</span>
        <span class="ft">${esc(title)}</span>
        <span class="fmeta">${idBits}</span>
      </div>
      <dl>
        <dt>설명</dt><dd>${esc(desc)}</dd>
        <dt>영향 범위</dt><dd>${g.count}건 · ${urls.length}개 URL${meta.fp ? ' <b class="fp">(오탐 가능성 높음 — 표본 확인 권장)</b>' : ""}</dd>
        <dt>대상</dt><dd><ul class="urls">${shown}${more}</ul></dd>
      </dl>
      ${note ? `<div class="fix"><b>조치</b> — ${esc(note)}</div>` : ""}
    </div>`;
  };

  const sections = order
    .filter((r) => sorted.some((g) => g.risk === r))
    .map((r) => {
      const cards = sorted.filter((g) => g.risk === r).map(findingCard).join("");
      return `<h2><span class="no">${RISK_KO[r]}</span></h2>${cards}`;
    })
    .join("");

  // 점검 개요 표 (커버리지는 coverage 인자로 주입, 없으면 해당 행 생략)
  const nfmt = (n) => (n == null ? null : Number(n).toLocaleString());
  const ovRows = [
    TARGET_URL && ["점검 대상", esc(TARGET_URL)],
    ["점검 방식", `Cypress(E2E) → ZAP 프록시 체인 → ${activeScan ? "Active + Passive" : "Passive"} Scan`],
    coverage && nfmt(coverage.urlCount) && ["관찰 엔드포인트", `${nfmt(coverage.urlCount)}개`],
    coverage && nfmt(coverage.messages) && ["관찰 요청 수", `${nfmt(coverage.messages)}건`],
    ["인증 상태", "관리자 로그인 세션 유지 — 로그인 이후 화면 포함"],
    ["분석 제외", "구글·안드로이드 등 외부 도메인은 제품 취약점이 아니므로 분석 대상에서 제외"],
  ].filter(Boolean);
  const overview = `<h2><span class="no">개요</span> — 점검 범위</h2>
    <table class="ov"><tbody>${ovRows
      .map(([k, v]) => `<tr><td class="k">${esc(k)}</td><td>${v}</td></tr>`)
      .join("")}</tbody></table>`;

  // 조치 우선순위 (규칙 기반) + 다음 단계
  const isHeader = (n) => /header|CSP|Anti-clickjacking|Strict-Transport|X-Content-Type/i.test(n);
  const headerGroups = sorted.filter((g) => isHeader(g.name) && g.risk !== "Informational");
  const urlSensitive = sorted.find((g) => /Sensitive Information in URL/i.test(g.name));
  const fpGroups = sorted.filter((g) => (ALERT_KO[g.name] || {}).fp);
  const prio = [];
  if (headerGroups.length) {
    const names = headerGroups.map((g) => (ALERT_KO[g.name] || {}).ko || g.name).join(", ");
    prio.push(`<b>1순위</b> — 전역 보안 응답 헤더 일괄 적용 (${esc(names)}). 웹서버 설정 한 곳에서 동시 해결.`);
  }
  if (urlSensitive) prio.push(`<b>${prio.length + 1}순위</b> — 로그인/토큰 등 민감정보를 URL 쿼리스트링 → 요청 본문(POST body)으로 이전.`);
  if (fpGroups.length) {
    const names = fpGroups.map((g) => (ALERT_KO[g.name] || {}).ko || g.name).join(", ");
    prio.push(`<b>${prio.length + 1}순위</b> — ${esc(names)}는 오탐 가능성이 높으므로 표본 검토 후 실제 노출만 대응.`);
  }
  const nextSteps = [
    !activeScan &&
      "이번 점검은 <b>Passive Scan</b>(트래픽 관찰)으로 SQLi·XSS 등 주입형 취약점은 미검증이다.",
    !activeScan &&
      "주입형까지 확인하려면 <b>Active Scan</b>을 스테이징에서만 별도 수행(데이터 오염·부하 주의, 스캔 후 DB 복구).",
    "조치 적용 후 재스캔하여 항목 해소를 확인.",
  ].filter(Boolean);
  const actions =
    (prio.length || nextSteps.length)
      ? `<h2><span class="no">조치</span> — 우선순위 &amp; 다음 단계</h2>
        ${prio.length ? `<h3>권고 조치 (우선순위)</h3><ul class="plain">${prio.map((t) => `<li>${t}</li>`).join("")}</ul>` : ""}
        <h3>다음 단계</h3><ul class="plain">${nextSteps.map((t) => `<li>${t}</li>`).join("")}</ul>`
      : "";

  return `<!doctype html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(TARGET_NAME)} 보안 점검 보고서 — OWASP ZAP</title>
<style>
:root{--paper:#fff;--ground:#f4f6f9;--ink:#1a2433;--muted:#5a6b80;--faint:#8595a8;--line:#e2e8f0;--line-2:#cdd6e2;--accent:#c25a1c;--accent-soft:#fbeee3;--high:#c0392b;--med:#d9822b;--low:#e0b83a;--info:#5a7d9a;--sans:"Pretendard","Segoe UI",system-ui,-apple-system,"Malgun Gothic",sans-serif;--mono:"Consolas","Menlo",monospace;}
@media(prefers-color-scheme:dark){:root{--paper:#161d27;--ground:#0f151d;--ink:#e7edf4;--muted:#a3b2c4;--faint:#6f8098;--line:#28323f;--line-2:#39485a;--accent:#e8823c;--accent-soft:#2a1f16;}}
*{box-sizing:border-box;margin:0;padding:0}
body{background:var(--ground);color:var(--ink);font-family:var(--sans);line-height:1.6;padding:32px 16px;-webkit-font-smoothing:antialiased}
.page{max-width:900px;margin:0 auto;background:var(--paper);border:1px solid var(--line);border-radius:12px;padding:52px 58px;box-shadow:0 20px 60px -34px rgba(0,0,0,.5)}
header{border-bottom:3px solid var(--accent);padding-bottom:20px;margin-bottom:30px}
.eyebrow{font-family:var(--mono);font-size:12px;letter-spacing:.2em;text-transform:uppercase;color:var(--accent);font-weight:700}
h1{font-size:28px;line-height:1.2;margin-top:10px;letter-spacing:-.02em;font-weight:800}
.meta{display:flex;flex-wrap:wrap;gap:6px 26px;margin-top:14px;font-size:13px;color:var(--muted);font-family:var(--mono)}
.meta b{color:var(--ink);font-weight:600}
h2{font-size:16px;margin:34px 0 10px;letter-spacing:.02em;padding-bottom:7px;border-bottom:1px solid var(--line)}
h2 .no{font-family:var(--mono);color:var(--accent);font-weight:700}
h3{font-size:14.5px;margin:18px 0 6px}
table.ov{width:100%;border-collapse:collapse;font-size:13.5px;margin:8px 0}
table.ov td{padding:8px 12px;border-bottom:1px solid var(--line);vertical-align:top}
table.ov td.k{color:var(--muted);font-weight:600;width:130px}
table.ov tr:last-child td{border-bottom:none}
ul.plain{margin:6px 0;padding:0;list-style:none;display:flex;flex-direction:column;gap:6px}
ul.plain li{font-size:13.5px;padding-left:17px;position:relative}
ul.plain li::before{content:"▪";color:var(--accent);position:absolute;left:0}
.tiles{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:18px 0}
.tile{border:1px solid var(--line);border-radius:10px;padding:15px 12px;text-align:center;background:var(--ground)}
.tile .n{font-size:32px;font-weight:800;font-family:var(--mono);line-height:1}
.tile .l{font-size:12px;margin-top:7px;color:var(--muted)}
.tile.high .n{color:var(--high)}.tile.med .n{color:var(--med)}.tile.low .n{color:var(--low)}.tile.info .n{color:var(--info)}
.callout{background:var(--accent-soft);border:1px solid var(--line-2);border-left:3px solid var(--accent);border-radius:8px;padding:13px 17px;margin:14px 0;font-size:13.5px}
.finding{border:1px solid var(--line);border-radius:10px;padding:16px 19px;margin:14px 0}
.fh{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.ft{font-size:15.5px;font-weight:700}
.fmeta{font-family:var(--mono);font-size:11px;color:var(--faint);margin-left:auto}
.badge{display:inline-block;font-family:var(--mono);font-size:11px;font-weight:700;padding:2px 8px;border-radius:999px;color:#fff}
.b-high{background:var(--high)}.b-med{background:var(--med)}.b-low{background:var(--low);color:#463c10}.b-info{background:var(--info)}
dl{display:grid;grid-template-columns:84px 1fr;gap:5px 14px;margin-top:11px;font-size:13.5px}
dt{color:var(--muted);font-weight:600}dd{color:var(--ink)}
.fp{color:var(--accent)}
.urls{list-style:none;display:flex;flex-direction:column;gap:2px}
.urls li{font-family:var(--mono);font-size:12px;color:var(--muted);word-break:break-all}
.urls li.more{color:var(--faint)}
.fix{margin-top:10px;padding:9px 13px;background:var(--ground);border-radius:7px;font-size:13.5px}
.fix b{color:var(--accent)}
footer{margin-top:40px;padding-top:16px;border-top:1px solid var(--line);font-size:12px;color:var(--faint);font-family:var(--mono);display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px}
@media print{body{background:#fff;padding:0}.page{box-shadow:none;border:none;border-radius:0;max-width:none;padding:22px 26px}.finding,.tile{break-inside:avoid}}
@media(max-width:640px){.page{padding:30px 20px}.tiles{grid-template-columns:repeat(2,1fr)}dl{grid-template-columns:1fr}h1{font-size:23px}}
</style></head><body>
<div class="page">
  <header>
    <div class="eyebrow">Security Assessment · OWASP ZAP</div>
    <h1>${esc(TARGET_NAME)} 보안 취약점 점검 보고서</h1>
    <div class="meta">
      ${TARGET_URL ? `<span>대상 <b>${esc(TARGET_URL)}</b></span>` : ""}
      <span>점검일 <b>${esc((generatedAt || "").slice(0, 10))}</b></span>
      <span>도구 <b>OWASP ZAP ${esc(version)}</b></span>
      <span>방식 <b>${activeScan ? "Active + Passive" : "Passive"} Scan</b></span>
    </div>
  </header>

  <h2><span class="no">요약</span> — 위험도별 발견 건수</h2>
  <div class="tiles">
    <div class="tile high"><div class="n">${summary.High}</div><div class="l">High</div></div>
    <div class="tile med"><div class="n">${summary.Medium}</div><div class="l">Medium</div></div>
    <div class="tile low"><div class="n">${summary.Low}</div><div class="l">Low</div></div>
    <div class="tile info"><div class="n">${summary.Informational}</div><div class="l">Informational</div></div>
  </div>
  <div class="callout">
    Cypress E2E 테스트가 인증 상태로 전 화면을 순회하며 발생시킨 트래픽을 OWASP ZAP이
    ${activeScan ? "능동(active) + 수동(passive)" : "수동(passive)"} 방식으로 분석했다.
    총 <b>${total}건</b>(High ${summary.High} · Medium ${summary.Medium} · Low ${summary.Low} · Info ${summary.Informational})이 확인되었다.
    ${activeScan ? "" : "주입형 취약점(SQLi·XSS 등)은 passive 범위에서 미검증이며, active scan을 스테이징에서 별도 수행해야 한다."}
  </div>

  ${overview}

  ${sections || '<div class="callout">발견된 경보가 없습니다.</div>'}

  ${actions}

  <footer>
    <span>Generated from OWASP ZAP ${esc(version)} · Cypress E2E 트래픽 기반 · 자동 생성</span>
    <span>${esc(generatedAt)}</span>
  </footer>
</div>
</body></html>`;
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  // 1) ZAP 데몬 연결 확인
  const { version } = await zap("/JSON/core/view/version/");
  console.log(`ZAP 연결됨 (버전 ${version}) — ${ZAP_API}`);

  // 2) (선택) active scan — passive만으로는 놓치는 주입형 취약점 탐지
  //    실제 공격 페이로드를 전송하므로 스테이징 환경에서만 사용할 것
  if (DO_ACTIVE) {
    if (!ACTIVE_TARGET) throw new Error("ZAP_ACTIVE_SCAN=1 이면 ZAP_TARGET 이 필요합니다.");

    // 사용 가능한 스캔 정책 목록 출력 (정책 이름 확인용)
    try {
      const { scanPolicyNames } = await zap("/JSON/ascan/view/scanPolicyNames/");
      console.log(`사용 가능한 스캔 정책: ${(scanPolicyNames || []).join(", ") || "(없음 — 기본 정책 사용)"}`);
    } catch (e) { /* 조회 실패해도 진행 */ }

    // ZAP_SCAN_POLICY 로 단계별 정책 선택 (예: 3단계 = "QA Standard")
    const policy = process.env.ZAP_SCAN_POLICY || "";
    console.log(`active scan 시작 → ${ACTIVE_TARGET}${policy ? ` (정책: ${policy})` : " (기본 정책)"}`);
    const scanParams = { url: ACTIVE_TARGET, recurse: "true", inScopeOnly: "false" };
    if (policy) scanParams.scanPolicyName = policy; // 미지정 시 ZAP 기본 정책
    const { scan } = await zap("/JSON/ascan/action/scan/", scanParams);
    await waitActiveScan(scan);
  }

  // 3) passive scan 큐가 모두 처리될 때까지 대기
  for (;;) {
    const { recordsToScan } = await zap("/JSON/pscan/view/recordsToScan/");
    if (Number(recordsToScan) === 0) break;
    process.stdout.write(`\r  passive scan 대기 중... 남은 레코드 ${recordsToScan}   `);
    await sleep(1000);
  }
  process.stdout.write("\n");

  // 4) 경보(alert) 요약 수집
  const { alerts: rawAlerts } = await zap("/JSON/alert/view/alerts/", { start: "0", count: "9999" });
  // 제품 취약점이 아닌 외부 도메인(구글/안드로이드 등) 경보 제외
  const afterExternal = rawAlerts.filter((a) => !isExternalUrl(a.url));
  const externalExcluded = rawAlerts.length - afterExternal.length;
  if (externalExcluded > 0) console.log(`외부 도메인 경보 ${externalExcluded}건 제외(구글/안드로이드 등)`);
  // 오탐 확정 경보 제외 (FALSE_POSITIVES / ZAP_FALSE_POSITIVES)
  const alerts = afterExternal.filter((a) => !isFalsePositive(a));
  const fpExcluded = afterExternal.length - alerts.length;
  if (fpExcluded > 0) console.log(`오탐 확정 경보 ${fpExcluded}건 제외(FALSE_POSITIVES)`);
  const summary = { High: 0, Medium: 0, Low: 0, Informational: 0 };
  const byName = {};
  for (const a of alerts) {
    summary[a.risk] = (summary[a.risk] || 0) + 1;
    const key = `${a.risk}|${a.alert}`;
    if (!byName[key]) {
      byName[key] = {
        risk: a.risk, name: a.alert, count: 0, urls: new Set(),
        // 스타일 보고서용 상세 필드 (인스턴스 간 동일 → 첫 값 사용)
        description: a.description || "", solution: a.solution || "",
        reference: a.reference || "", cweid: a.cweid || "", wascid: a.wascid || "",
        pluginId: a.pluginId || "",
      };
    }
    byName[key].count += 1;
    if (a.url) byName[key].urls.add(a.url);
  }

  console.log("\n===== ZAP 스캔 결과 요약 =====");
  console.log(`  High: ${summary.High}  Medium: ${summary.Medium}  Low: ${summary.Low}  Info: ${summary.Informational}`);
  console.log("  ------------------------------");
  Object.values(byName)
    .sort((a, b) => RISK_ORDER[b.risk.toLowerCase()] - RISK_ORDER[a.risk.toLowerCase()])
    .forEach((g) => console.log(`  [${g.risk}] ${g.name} (${g.count}건, ${g.urls.size}개 URL)`));

  // 5) HTML / JSON 리포트 저장
  const html = await zap("/OTHER/core/other/htmlreport/");
  fs.writeFileSync(path.join(OUT_DIR, "zap-report.html"), html);
  fs.writeFileSync(
    path.join(OUT_DIR, "zap-report.json"),
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        zapVersion: version,
        activeScan: DO_ACTIVE,
        summary,
        alerts: Object.values(byName).map((g) => ({
          risk: g.risk,
          name: g.name,
          count: g.count,
          urls: [...g.urls],
        })),
      },
      null,
      2
    )
  );
  // 커버리지 지표 수집 (실패해도 보고서 생성은 계속)
  let coverage = null;
  try {
    const msg = await zap("/JSON/core/view/numberOfMessages/");
    const urls = await zap("/JSON/core/view/urls/");
    coverage = {
      messages: msg.numberOfMessages,
      urlCount: Array.isArray(urls.urls) ? urls.urls.length : null,
    };
  } catch (e) {
    console.warn("커버리지 지표 수집 생략:", e.message);
  }

  // 스타일 한글 보고서 (요약 타일 + 개요 + 항목별 조치 + 우선순위) 자동 생성
  const now = new Date();
  const styled = buildStyledReport({
    version,
    summary,
    groups: Object.values(byName),
    activeScan: DO_ACTIVE,
    generatedAt: now.toISOString(),
    coverage,
  });
  // 파일명: OWASP_ZAP_관리자콘솔_취약점점검보고서_{작성시각}.html  (예: ..._20260709_011941.html)
  const p2 = (n) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}${p2(now.getMonth() + 1)}${p2(now.getDate())}_${p2(now.getHours())}${p2(now.getMinutes())}${p2(now.getSeconds())}`;
  const styledName = `OWASP_ZAP_관리자콘솔_취약점점검보고서_${stamp}.html`;
  fs.writeFileSync(path.join(OUT_DIR, styledName), styled);

  console.log(`\n리포트 저장:`);
  console.log(`  ${OUT_DIR}/${styledName}   ← 한글 요약 보고서 (인쇄→PDF 가능)`);
  console.log(`  ${OUT_DIR}/zap-report.html          ← ZAP 원본 상세 리포트`);
  console.log(`  ${OUT_DIR}/zap-report.json          ← 기계 판독용`);

  // 6) 임계 위험도 초과 시 CI 실패 처리
  if (FAIL_ON !== "off") {
    const threshold = RISK_ORDER[FAIL_ON];
    const offending = alerts.filter((a) => RISK_ORDER[a.risk.toLowerCase()] >= threshold);
    if (offending.length) {
      console.error(`\n❌ ${FAIL_ON} 이상 위험 경보 ${offending.length}건 발견 → 빌드 실패`);
      process.exit(1);
    }
    console.log(`\n✓ ${FAIL_ON} 이상 위험 경보 없음`);
  }
}

main().catch((err) => {
  console.error("ZAP 리포트 생성 실패:", err.message);
  process.exit(1);
});
