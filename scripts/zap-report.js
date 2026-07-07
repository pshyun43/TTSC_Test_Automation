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

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });

  // 1) ZAP 데몬 연결 확인
  const { version } = await zap("/JSON/core/view/version/");
  console.log(`ZAP 연결됨 (버전 ${version}) — ${ZAP_API}`);

  // 2) (선택) active scan — passive만으로는 놓치는 주입형 취약점 탐지
  //    실제 공격 페이로드를 전송하므로 스테이징 환경에서만 사용할 것
  if (DO_ACTIVE) {
    if (!ACTIVE_TARGET) throw new Error("ZAP_ACTIVE_SCAN=1 이면 ZAP_TARGET 이 필요합니다.");
    console.log(`active scan 시작 → ${ACTIVE_TARGET}`);
    const { scan } = await zap("/JSON/ascan/action/scan/", {
      url: ACTIVE_TARGET,
      recurse: "true",
      inScopeOnly: "false",
    });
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
  const { alerts } = await zap("/JSON/alert/view/alerts/", { start: "0", count: "9999" });
  const summary = { High: 0, Medium: 0, Low: 0, Informational: 0 };
  const byName = {};
  for (const a of alerts) {
    summary[a.risk] = (summary[a.risk] || 0) + 1;
    const key = `${a.risk}|${a.alert}`;
    if (!byName[key]) byName[key] = { risk: a.risk, name: a.alert, count: 0, urls: new Set() };
    byName[key].count += 1;
    byName[key].urls.add(a.url);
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
  console.log(`\n리포트 저장: ${OUT_DIR}/zap-report.html, zap-report.json`);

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
