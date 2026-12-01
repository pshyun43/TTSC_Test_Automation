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
 *   node scripts/zap-report.js --render [zap-report.json]   # ZAP 없이 한글 보고서만 재생성
 *
 * 환경변수:
 *   ZAP_API        ZAP 데몬 주소 (기본 http://localhost:8090)
 *   ZAP_API_KEY    ZAP api.key (데몬 실행 시 -config api.key=... 로 지정한 값)
 *   ZAP_FAIL_ON    이 위험도 이상이 발견되면 exit 1 (High|Medium|Low|Off, 기본 Off)
 *   ZAP_ACTIVE_SCAN=1  passive scan 외에 active scan도 수행 (스테이징 전용, 데이터 오염 주의)
 *   ZAP_TARGET     active scan 대상 base URL (ZAP_ACTIVE_SCAN=1 일 때 필수)
 *   ZAP_SCAN_POLICY   active scan 정책 이름 (미지정 시 ZAP Default Policy)
 *   ZAP_EXCLUDE       active scan 에서 제외할 URL 정규식(쉼표 구분). 장기 연결(SSE/long-polling)
 *                     엔드포인트가 들어가면 ZAP 커넥션 풀이 막혀 스캔이 정체되므로 반드시 제외한다.
 *                     기본값: 경로에 /api/webui/v1/realtime/ 이 포함된 모든 URL
 *   ZAP_MAX_RULE_MIN  규칙 하나당 최대 실행 시간(분, 기본 15). 초과 시 ZAP 이 해당 규칙을 건너뛴다.
 *   ZAP_MAX_SCAN_MIN  active scan 전체 최대 시간(분, 기본 180)
 *   ZAP_STALL_MIN     요청 수가 이 시간(분, 기본 10) 동안 늘지 않으면 현재 규칙을 강제 skip
 *   ZAP_PSCAN_WAIT_MIN  passive scan 큐가 비기를 기다리는 최대 시간(분, 기본 30). 남은 레코드가
 *                     ZAP_STALL_MIN 분 동안 줄지 않아도 기다리기를 멈추고 보고서를 만든다
 *
 * 출력:
 *   cypress/results/OWASP_ZAP_관리자콘솔_취약점점검보고서_{작성시각}.html  (한글 보고서: 표지·요약·상세·수동 점검·조치·검증·조치 계획·부록)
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
// /testauto 는 TTS 서버에 함께 올라가 있는 품질 점검 콘솔이다 — 점검 대상이 아니므로 공격 요청을 보내지 않는다
const ACTIVE_EXCLUDE = (process.env.ZAP_EXCLUDE ?? ".*/api/webui/v1/realtime/.*,.*/testauto(/.*)?")
  .split(",").map((x) => x.trim()).filter(Boolean);
const MAX_RULE_MIN = Number(process.env.ZAP_MAX_RULE_MIN || 15);
const MAX_SCAN_MIN = Number(process.env.ZAP_MAX_SCAN_MIN || 180);
const STALL_MIN = Number(process.env.ZAP_STALL_MIN || 10);
const PSCAN_WAIT_MIN = Number(process.env.ZAP_PSCAN_WAIT_MIN || 30);
// 단계가 언제 시작·종료됐는지 로그에 남긴다 (어느 단계에서 시간이 걸렸는지 나중에 알 수 있게)
const stamp = (msg) => console.log(`[${new Date().toLocaleTimeString("ko-KR", { hour12: false })}] ${msg}`);
const OUT_DIR = path.join("cypress", "results");

const RISK_ORDER = { high: 3, medium: 2, low: 1, informational: 0, off: -1 };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 대상 앱 정보 (env로 재정의 가능) — 보고서 표지에 사용
const TARGET_NAME = process.env.ZAP_TARGET_NAME || "웹 콘솔";
const TARGET_URL = process.env.ZAP_TARGET || process.env.ZAP_REPORT_TARGET || "";

// ZAP 경보명 → 한글 라벨/설명/조치. 없는 항목은 ZAP 원문(영문 name/description)으로 자동 대체.
//  ko: 한글 항목명 / desc: 한글 설명 / impact: 영향 / note: 짧은 조치(우선순위 문구용)
//  area: 조치 영역(웹서버 설정 | 애플리케이션 | 검토 | 정보성)
//  manual: 수동 점검 절차(배열) / manualCode: 점검 명령 / fix: 조치 절차(배열) / fixCode: 설정 예시 / verify: 조치 후 검증(배열)
//  fp: 오탐 가능성 높음(참고 문구 부기)
const HDR_CHECK = (hdr) =>
  `curl.exe -sk -D - -o NUL "https://<대상>/user/login" | findstr /i "${hdr}"`;
const COOKIE_CHECK = `curl.exe -sk -D - -o NUL "https://<대상>/user/login" | findstr /i "set-cookie"`;
const F12 = "브라우저 F12 → Network → 문서 요청 선택 → Response Headers 에서 같은 헤더를 확인한다(로그인 후 화면도 동일하게 확인).";
const NGINX_ALWAYS = "always 옵션을 붙여야 4xx/5xx 응답에도 헤더가 포함된다. 없으면 오류 응답에서 재탐지된다.";
const ACTIVE_MANUAL = [
  "ZAP 원본 리포트(zap-report.html)에서 해당 경보의 Attack·Evidence·대상 파라미터를 확인한다.",
  "해당 요청이 인증·기업코드·입력 형식 검증 단계에서 차단(ACCESS_DENIED, 400 등)되는지 응답을 확인한다. 참/거짓 요청이 동일한 차단 응답이면 오탐이다.",
  "실제 영향(비정상 데이터 노출, 상세 오류 메시지, 의도하지 않은 응답 지연)이 재현되는 경우에만 취약점으로 확정하고 개발팀에 전달한다.",
  "오탐으로 확정되면 scripts/zap-report.js 의 FALSE_POSITIVES 또는 ZAP_FALSE_POSITIVES 에 등록한다.",
];
const ACTIVE_VERIFY = [
  "조치 적용 후 스테이징에서 Active Scan 을 재수행해 동일 경보가 해소됐는지 확인한다.",
  "조치 전 재현에 사용한 요청을 다시 보내 차단 응답(4xx)으로 바뀌었는지 확인한다.",
];
const COOKIE_NGINX = "# nginx (location 블록, 1.19.3+)\nproxy_cookie_flags ~ secure httponly samesite=lax;";

const ALERT_KO = {
  // --- Passive Scan 계열: 보안 응답 헤더 ---
  "Content Security Policy (CSP) Header Not Set":
    { ko: "콘텐츠 보안 정책(CSP) 헤더 미설정", area: "웹서버 설정",
      desc: "응답에 Content-Security-Policy 헤더가 없다. CSP는 스크립트·리소스의 허용 출처를 선언해 XSS·데이터 주입 공격을 브라우저 단에서 차단하는 방어 계층으로, 미설정 시 이 심층 방어가 동작하지 않는다.",
      impact: "XSS 가 성립할 경우 브라우저 단의 2차 방어가 없어 스크립트 실행·세션 탈취로 바로 이어질 수 있다.",
      note: "응답에 Content-Security-Policy 헤더 추가(default-src 'self'부터 점진 강화)로 XSS 심층 방어.",
      manual: [
        "응답 헤더에 Content-Security-Policy 가 있는지 확인한다. 아무 줄도 출력되지 않으면 미설정이다.",
        F12,
        "헤더가 있다면 값에 default-src 폴백과 frame-ancestors 가 있는지, script-src 에 'unsafe-inline'·'unsafe-eval' 이 포함됐는지 확인한다.",
      ],
      manualCode: HDR_CHECK("content-security-policy"),
      fix: [
        "웹서버(nginx) 전역 설정에서 응답 헤더로 추가한다. 처음에는 Content-Security-Policy-Report-Only 로 적용해 브라우저 콘솔의 위반 로그만 수집한다.",
        "SPA(React/antd) 특성상 실제 필요한 출처(script-src, style-src, img-src, font-src, connect-src)를 위반 로그로 확인해 허용 목록을 확정한다.",
        "'unsafe-inline'·'unsafe-eval' 은 가능하면 제외하고 nonce 또는 hash 방식으로 전환한다. 불가피하면 style-src 에만 한정한다.",
        "허용 목록 확정 후 Content-Security-Policy 로 전환한다. " + NGINX_ALWAYS,
      ],
      fixCode:
"# nginx — 1단계(관찰): 위반 로그만 수집\n" +
"add_header Content-Security-Policy-Report-Only \"default-src 'self'; frame-ancestors 'self'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'\" always;\n\n" +
"# nginx — 2단계(적용): 허용 목록 확정 후\n" +
"add_header Content-Security-Policy \"default-src 'self'; frame-ancestors 'self'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'\" always;",
      verify: [
        "주요 화면(로그인·대시보드·정책·로그·설정)을 순회하며 브라우저 콘솔에 CSP 위반 오류가 없는지 확인한다.",
        "헤더가 2xx 뿐 아니라 4xx/5xx 응답에도 포함되는지 확인한다.",
        "재스캔 시 'CSP Header Not Set' 과 'CSP: unsafe-inline / unsafe-eval / 폴백 미정의' 경보가 모두 해소됐는지 확인한다.",
      ] },
  "Missing Anti-clickjacking Header":
    { ko: "클릭재킹 방지 헤더 누락", area: "웹서버 설정",
      desc: "응답에 X-Frame-Options 또는 CSP frame-ancestors 지시자가 없어 페이지가 외부 사이트의 iframe에 삽입될 수 있다. 공격자가 화면을 투명 프레임으로 덮어 사용자의 클릭을 가로챌 수 있다(클릭재킹).",
      impact: "관리자 콘솔 화면을 외부 페이지에 몰래 끼워 넣어 정책 변경·삭제 같은 버튼 클릭을 유도할 수 있다.",
      note: "모든 응답에 X-Frame-Options: SAMEORIGIN(또는 CSP frame-ancestors 'self') 설정.",
      manual: [
        "응답 헤더에 X-Frame-Options 또는 Content-Security-Policy 의 frame-ancestors 가 있는지 확인한다.",
        F12,
        "증적용 iframe 테스트: 아래 HTML 을 로컬 파일로 저장해 브라우저에서 연다. 프레임 안에 로그인 화면이 그려지면 취약, 빈 화면이거나 '연결을 거부했습니다' 가 뜨면 방어 중이다.",
      ],
      manualCode:
HDR_CHECK("x-frame-options frame-ancestors") + "\n\n" +
"<!-- clickjack-test.html : 프레임 안에 콘솔이 보이면 취약 -->\n" +
"<iframe src=\"https://<대상>/user/login\" width=\"1000\" height=\"600\"></iframe>",
      fix: [
        "웹서버(nginx) 전역 설정에 X-Frame-Options: SAMEORIGIN 을 추가한다. 같은 출처의 iframe 만 허용된다.",
        "CSP 를 적용할 때 frame-ancestors 'self' 를 함께 넣는다. 최신 브라우저는 frame-ancestors 를 우선 적용하며 두 헤더를 같이 두면 구형 브라우저까지 커버된다.",
        "제품이 다른 도메인에 정상적으로 iframe 으로 삽입되어야 한다면 그 도메인만 frame-ancestors 에 명시한다(ALLOW-FROM 은 폐기됨). " + NGINX_ALWAYS,
      ],
      fixCode:
"# nginx\n" +
"add_header X-Frame-Options \"SAMEORIGIN\" always;\n" +
"# CSP 와 함께 적용 시\n" +
"add_header Content-Security-Policy \"frame-ancestors 'self'\" always;",
      verify: [
        "iframe 테스트 페이지를 다시 열어 프레임이 비어 있고 브라우저 콘솔에 'Refused to display ... in a frame' 메시지가 찍히는지 확인한다.",
        "헤더 확인 명령에서 X-Frame-Options: SAMEORIGIN 이 출력되는지 확인한다.",
        "재스캔 시 해당 경보가 해소됐는지 확인한다.",
      ] },
  "Strict-Transport-Security Header Not Set":
    { ko: "HSTS 헤더 미설정", area: "웹서버 설정",
      desc: "Strict-Transport-Security(HSTS) 헤더가 없어 브라우저에 HTTPS 강제가 각인되지 않는다. 최초 접속이나 http 링크 클릭 시 평문 통신·중간자 공격에 노출될 여지가 있다.",
      impact: "사용자가 http:// 로 접속하거나 공격자가 다운그레이드를 유도하면 세션 쿠키·자격증명이 평문으로 흐를 수 있다.",
      note: "Strict-Transport-Security: max-age=31536000; includeSubDomains 추가로 HTTPS 강제.",
      manual: [
        "응답 헤더에 Strict-Transport-Security 가 있는지, max-age 가 충분히 큰지(최소 1년=31536000) 확인한다.",
        "http://<대상>/ 로 접속했을 때 https 로 301 리다이렉트되는지 확인한다.",
      ],
      manualCode: HDR_CHECK("strict-transport-security"),
      fix: [
        "HTTPS 서버 블록에 Strict-Transport-Security 헤더를 추가한다. 80 포트는 443 으로 301 리다이렉트만 한다.",
        "하위 도메인까지 HTTPS 가 보장될 때만 includeSubDomains 를 넣는다. preload 는 브라우저 목록 등록 전까지 넣지 않는다. " + NGINX_ALWAYS,
      ],
      fixCode:
"# nginx (443 server 블록)\n" +
"add_header Strict-Transport-Security \"max-age=31536000; includeSubDomains\" always;\n\n" +
"# nginx (80 server 블록)\n" +
"return 301 https://$host$request_uri;",
      verify: [
        "헤더 확인 명령에서 Strict-Transport-Security 가 출력되는지 확인한다.",
        "브라우저에서 http:// 접속 시 자동으로 https:// 로 전환되는지 확인한다.",
        "재스캔 시 해당 경보가 해소됐는지 확인한다.",
      ] },
  "X-Content-Type-Options Header Missing":
    { ko: "콘텐츠 타입 스니핑 방지 누락", area: "웹서버 설정",
      desc: "X-Content-Type-Options: nosniff 헤더가 없어 브라우저가 응답의 콘텐츠 타입을 임의로 추측(MIME 스니핑)할 수 있다. 이로 인해 파일이 의도와 다르게 해석될 위험이 있다.",
      impact: "업로드 파일이나 텍스트 응답이 스크립트로 해석되어 실행되는 경로가 열릴 수 있다.",
      note: "응답에 X-Content-Type-Options: nosniff 추가.",
      manual: [
        "응답 헤더에 X-Content-Type-Options: nosniff 가 있는지 확인한다. 정적 자산(js/css)과 API 응답 모두 확인한다.",
        F12,
      ],
      manualCode: HDR_CHECK("x-content-type-options"),
      fix: [
        "웹서버(nginx) 전역 설정에 X-Content-Type-Options: nosniff 를 추가한다.",
        "모든 응답에 올바른 Content-Type 이 설정되어 있는지 함께 점검한다(nosniff 는 Content-Type 이 정확할 때 의미가 있다). " + NGINX_ALWAYS,
      ],
      fixCode: "# nginx\nadd_header X-Content-Type-Options \"nosniff\" always;",
      verify: [
        "헤더 확인 명령에서 nosniff 가 출력되는지 확인한다.",
        "재스캔 시 해당 경보가 해소됐는지 확인한다.",
      ] },
  "Server Leaks Version Information via \"Server\" HTTP Response Header Field":
    { ko: "Server 헤더 버전 정보 노출", area: "웹서버 설정",
      desc: "응답의 Server 헤더에 웹서버 종류와 버전(예: nginx/1.31.7)이 그대로 포함되어 있다. 공격자가 해당 버전의 알려진 취약점을 바로 겨냥할 수 있다.",
      impact: "버전 특정 공격(CVE) 탐색이 쉬워진다. 그 자체로 침해는 아니지만 정찰 단계를 단축시킨다.",
      note: "웹서버 버전 노출 차단(nginx server_tokens off).",
      manual: [
        "응답 헤더의 Server 값에 버전 번호가 포함되어 있는지 확인한다. 'Server: nginx' 처럼 제품명만 나오면 양호하다.",
      ],
      manualCode: HDR_CHECK("server:"),
      fix: [
        "nginx 는 http 블록에 server_tokens off 를 설정한다. Apache 는 ServerTokens Prod, ServerSignature Off 를 설정한다.",
        "제품명까지 숨기려면 nginx 는 headers-more 모듈(more_clear_headers Server)이 필요하다. 버전만 제거해도 경보는 해소된다.",
      ],
      fixCode: "# nginx (http 블록)\nserver_tokens off;",
      verify: [
        "헤더 확인 명령에서 Server 값에 버전이 사라졌는지 확인한다.",
        "재스캔 시 해당 경보가 해소됐는지 확인한다.",
      ] },
  "Server Leaks Information via \"X-Powered-By\" HTTP Response Header Field(s)":
    { ko: "X-Powered-By 헤더 정보 노출", area: "웹서버 설정",
      desc: "응답에 X-Powered-By 헤더가 포함되어 서버 측 프레임워크·언어 정보가 노출된다.",
      impact: "프레임워크 특정 취약점 탐색이 쉬워진다.",
      note: "X-Powered-By 헤더 제거.",
      manual: ["응답 헤더에 X-Powered-By 가 있는지 확인한다."],
      manualCode: HDR_CHECK("x-powered-by"),
      fix: ["애플리케이션 서버에서 헤더 생성을 끄거나(예: Express app.disable('x-powered-by')), nginx 에서 proxy_hide_header X-Powered-By 로 제거한다."],
      fixCode: "# nginx (location 블록)\nproxy_hide_header X-Powered-By;",
      verify: ["헤더 확인 명령에서 X-Powered-By 가 출력되지 않는지 확인한다."] },

  // --- Passive Scan 계열: 쿠키 ---
  "Cookie without SameSite Attribute":
    { ko: "쿠키 SameSite 속성 미설정", area: "애플리케이션",
      desc: "Set-Cookie 에 SameSite 속성이 없어 다른 사이트에서 시작된 요청에도 쿠키가 함께 전송될 수 있다. CSRF 공격의 전제 조건이 된다.",
      impact: "외부 사이트에서 유도한 요청에 세션 쿠키가 실려 관리자 권한으로 요청이 처리될 수 있다.",
      note: "Set-Cookie 에 SameSite=Lax(또는 Strict) 추가.",
      manual: [
        "로그인 응답의 Set-Cookie 헤더에 SameSite 속성이 있는지 확인한다.",
        "브라우저 F12 → Application → Cookies → 대상 도메인에서 SameSite 열이 비어 있는 쿠키를 확인한다.",
      ],
      manualCode: COOKIE_CHECK,
      fix: [
        "세션·인증 쿠키를 발급하는 애플리케이션 설정에서 SameSite=Lax 를 기본으로 지정한다. 외부 사이트와 연동이 전혀 없으면 Strict 도 가능하다.",
        "애플리케이션 수정이 어려우면 nginx 의 proxy_cookie_flags 로 프록시 단에서 속성을 붙인다.",
      ],
      fixCode: COOKIE_NGINX,
      verify: [
        "로그인 후 Set-Cookie 헤더와 F12 Cookies 패널에서 SameSite 값이 표시되는지 확인한다.",
        "재스캔 시 해당 경보가 해소됐는지 확인한다.",
      ] },
  "Cookie Without Secure Flag":
    { ko: "쿠키 Secure 속성 미설정", area: "애플리케이션",
      desc: "Set-Cookie 에 Secure 속성이 없어 http 평문 요청에도 쿠키가 전송될 수 있다.",
      impact: "다운그레이드·중간자 상황에서 세션 쿠키가 평문으로 노출될 수 있다.",
      note: "Set-Cookie 에 Secure 속성 추가.",
      manual: [
        "로그인 응답의 Set-Cookie 헤더에 Secure 가 있는지 확인한다.",
        "브라우저 F12 → Application → Cookies 에서 Secure 열 체크 여부를 확인한다.",
      ],
      manualCode: COOKIE_CHECK,
      fix: [
        "세션·인증 쿠키 발급 시 Secure 속성을 지정한다. HTTPS 전용 서비스이므로 부작용이 없다.",
        "프록시 단 조치는 nginx proxy_cookie_flags 를 사용한다.",
      ],
      fixCode: COOKIE_NGINX,
      verify: ["Set-Cookie 에 Secure 가 포함되는지 확인하고 재스캔한다."] },
  "Cookie No HttpOnly Flag":
    { ko: "쿠키 HttpOnly 속성 미설정", area: "애플리케이션",
      desc: "Set-Cookie 에 HttpOnly 속성이 없어 자바스크립트(document.cookie)로 쿠키를 읽을 수 있다.",
      impact: "XSS 가 성립하면 스크립트로 세션 쿠키를 탈취할 수 있다.",
      note: "세션 쿠키에 HttpOnly 속성 추가.",
      manual: [
        "로그인 응답의 Set-Cookie 헤더에 HttpOnly 가 있는지 확인한다.",
        "브라우저 F12 → Console 에서 document.cookie 를 입력해 세션 쿠키가 출력되면 미설정이다.",
      ],
      manualCode: COOKIE_CHECK,
      fix: ["프론트엔드 스크립트가 읽을 필요가 없는 쿠키(세션·인증)에 HttpOnly 를 지정한다. 스크립트가 읽어야 하는 쿠키는 대상에서 제외한다."],
      fixCode: COOKIE_NGINX,
      verify: ["document.cookie 에 세션 쿠키가 더 이상 보이지 않는지 확인하고 재스캔한다."] },
  "Absence of Anti-CSRF Tokens":
    { ko: "CSRF 토큰 부재", area: "애플리케이션",
      desc: "상태를 변경하는 폼·요청에 CSRF 방지 토큰이 보이지 않는다. 쿠키 기반 세션만으로 인증한다면 외부 사이트에서 위조 요청이 가능하다.",
      impact: "관리자가 로그인된 상태에서 악성 페이지를 열면 정책 변경·삭제 요청이 대신 실행될 수 있다.",
      note: "CSRF 토큰 또는 SameSite 쿠키 + Authorization 헤더 인증 적용.",
      manual: [
        "상태 변경 요청(POST/PUT/DELETE)에 CSRF 토큰 파라미터·헤더가 포함되는지 F12 → Network 에서 확인한다.",
        "인증이 Authorization 헤더(Bearer 토큰) 방식이고 쿠키에 의존하지 않으면 CSRF 가 성립하지 않으므로 오탐으로 분류한다.",
      ],
      fix: [
        "쿠키 세션 기반이면 프레임워크의 CSRF 토큰 기능을 켜고 모든 상태 변경 요청에 토큰을 검증한다.",
        "세션 쿠키에 SameSite=Lax 이상을 적용한다(쿠키 항목 참고).",
      ],
      verify: ["토큰 없이 보낸 상태 변경 요청이 403 으로 거부되는지 확인하고 재스캔한다."], fp: true },

  // --- Passive Scan 계열: 정보 노출 ---
  "Private IP Disclosure":
    { ko: "사설 IP 노출", area: "검토",
      desc: "응답 본문 또는 URL에 사설 IP(10.x·172.x·192.168.x)가 포함되어 있다. 내부 시스템을 겨냥한 추가 공격에 힌트가 될 수 있다.",
      impact: "내부 네트워크 구조 추정에 활용될 수 있다. 다만 버전 번호·좌표 등 숫자 패턴을 오탐하는 경우가 많다.",
      note: "불필요하게 노출되는 내부 인프라 IP만 선별 검토.", fp: true,
      manual: [
        "ZAP 원본 리포트에서 경보의 Evidence(탐지된 문자열)를 확인한다. 실제 내부 서버·DB 주소인지, 라이브러리 버전·수치 데이터를 IP 로 오인한 것인지 구분한다.",
        "JS 번들(umi.*.js 등)에서 탐지됐다면 번들을 열어 해당 문자열의 문맥을 확인한다.",
      ],
      manualCode: "curl.exe -sk \"https://<대상>/<경보 URL 경로>\" | findstr /r \"10\\.[0-9]*\\.[0-9]*\\.[0-9]* 192\\.168\\. 172\\.[1-3][0-9]\\.\"",
      fix: [
        "실제 내부 IP 가 코드·설정에 하드코딩되어 있으면 제거하고 도메인명 또는 환경변수로 치환한다.",
        "오탐으로 확정된 항목은 FALSE_POSITIVES 에 등록한다.",
      ],
      verify: ["해당 URL 응답에서 내부 IP 문자열이 사라졌는지 확인하고 재스캔한다."] },
  "Timestamp Disclosure - Unix":
    { ko: "타임스탬프 노출(Unix)", area: "검토",
      desc: "응답 본문에서 Unix 타임스탬프로 보이는 값이 탐지되었다. 서버 내부 시각·처리 정보가 노출될 수 있으나, 정상 데이터·버전 값을 오탐하는 경우가 많다.",
      impact: "실제 서버 시각이라면 토큰 생성 시각 추정 등에 쓰일 수 있으나 대부분 오탐이다.",
      note: "서버 내부 시각이 불필요하게 노출되는지 표본 확인.", fp: true,
      manual: [
        "경보 URL 중 몇 개를 표본으로 골라 Evidence 값을 날짜로 변환해 본다(예: PowerShell [DateTimeOffset]::FromUnixTimeSeconds(값)). 현재와 동떨어진 값이면 오탐이다.",
        "JS 번들·해시 파일명에서 탐지된 건은 빌드 산출물의 숫자 패턴이므로 오탐으로 분류한다.",
      ],
      fix: [
        "API 응답에 불필요한 서버 내부 시각이 포함되어 있으면 제거하거나 ISO 8601 형식의 업무 시각만 남긴다.",
        "오탐으로 확정된 항목은 FALSE_POSITIVES 에 등록한다.",
      ],
      verify: ["표본 URL 재확인 후 재스캔한다."] },
  "Information Disclosure - Sensitive Information in URL":
    { ko: "URL 내 민감정보 노출", area: "애플리케이션",
      desc: "요청 URL(쿼리스트링)에 민감정보로 보이는 값이 포함되어 있다. URL은 서버 접근 로그·브라우저 히스토리·프록시에 평문으로 남아 유출 위험이 있다.",
      impact: "사용자 ID·이메일·토큰이 접근 로그와 히스토리에 남아 사후 유출로 이어질 수 있다.",
      note: "로그인/토큰 등 민감 값을 URL 쿼리스트링 대신 요청 본문(POST body)으로 전송.",
      manual: [
        "경보 URL 의 쿼리스트링에 어떤 파라미터(userId, email, token 등)가 걸렸는지 확인한다.",
        "F12 → Network 에서 같은 요청을 찾아 GET 인지, 본문으로 보낼 수 있는 요청인지 확인한다.",
        "웹서버 접근 로그에 해당 값이 그대로 기록되는지 확인한다.",
      ],
      fix: [
        "민감 값은 POST 본문 또는 Authorization 헤더로 옮긴다. 조회 API 라도 민감 식별자는 본문·헤더로 전달하도록 바꾼다.",
        "불가피하게 URL 에 남아야 하면 내부 식별자(불투명 ID)로 대체하고 접근 로그에서 쿼리스트링을 마스킹한다.",
      ],
      verify: ["F12 → Network 에서 해당 요청 URL 에 민감 값이 더 이상 없는지 확인하고 재스캔한다."] },
  "Re-examine Cache-control Directives":
    { ko: "캐시 제어 지시자 점검", area: "웹서버 설정",
      desc: "Cache-Control 지시자가 민감 정보 보호에 적절하지 않을 수 있다. 민감 페이지가 캐시에 남으면 공용 PC 등에서 노출될 수 있다.",
      impact: "공용 PC·프록시 캐시에 인증 후 화면이나 API 응답이 남을 수 있다.",
      note: "민감 페이지에 Cache-Control: no-store 적용 여부 점검.",
      manual: [
        "인증 후 API 응답과 HTML 문서의 Cache-Control 값을 확인한다. no-store 가 없거나 public 이면 개선 대상이다.",
        "정적 자산(js/css/이미지)은 캐시가 정상이므로 제외한다.",
      ],
      manualCode: HDR_CHECK("cache-control pragma"),
      fix: ["인증이 필요한 HTML·API 응답에 Cache-Control: no-store 를 적용한다. 정적 자산 경로는 기존 캐시 정책을 유지한다."],
      fixCode: "# nginx (API·HTML location 블록)\nadd_header Cache-Control \"no-store\" always;",
      verify: ["인증 후 API 응답 헤더에 no-store 가 포함되는지 확인하고 재스캔한다."] },
  "Application Error Disclosure":
    { ko: "애플리케이션 오류 정보 노출", area: "애플리케이션",
      desc: "응답 본문에 스택 트레이스·내부 경로·프레임워크 오류 메시지가 포함되어 있다.",
      impact: "내부 구조·사용 기술이 노출되어 후속 공격의 단서가 된다.",
      note: "운영 환경 상세 오류 비활성화, 일반 오류 페이지 적용.",
      manual: ["경보 URL 응답 본문에 Exception, stack trace, 내부 파일 경로가 포함되는지 확인한다."],
      fix: ["운영 환경의 디버그·상세 오류 출력을 끄고 일반 오류 페이지(500/404)를 적용한다. 상세 내용은 서버 로그에만 남긴다."],
      verify: ["동일 URL 에서 일반 오류 페이지만 반환되는지 확인하고 재스캔한다."] },
  "Information Disclosure - Suspicious Comments":
    { ko: "의심스러운 주석 노출", area: "검토",
      desc: "응답(HTML/JS)에 TODO·FIXME·admin·password 등 내부 정보를 암시하는 주석이 포함되어 있다.",
      impact: "내부 로직·미완성 기능·계정 힌트가 노출될 수 있다.",
      note: "빌드 시 주석 제거, 민감 주석 삭제.", fp: true,
      manual: ["경보 Evidence 의 주석 내용을 확인해 실제 민감 정보인지 판단한다. 라이브러리 주석이면 오탐이다."],
      fix: ["빌드 단계에서 주석을 제거(minify)하고 소스의 민감 주석은 삭제한다."],
      verify: ["재스캔 시 해당 경보가 해소됐는지 확인한다."] },
  "Vulnerable JS Library":
    { ko: "취약한 JS 라이브러리 사용", area: "애플리케이션",
      desc: "알려진 취약점이 있는 버전의 자바스크립트 라이브러리가 응답에 포함되어 있다(Retire.js 기준).",
      impact: "해당 라이브러리의 공개 취약점(XSS 등)이 그대로 적용된다.",
      note: "라이브러리를 패치 버전으로 업그레이드.",
      manual: ["경보 Evidence 의 라이브러리명·버전과 CVE 를 확인하고 package.json 의 버전과 대조한다."],
      fix: ["해당 라이브러리를 취약점이 수정된 버전으로 올리고 재빌드한다. 직접 의존이 아니면 상위 패키지를 함께 올린다."],
      verify: ["빌드 산출물에서 버전 문자열이 바뀌었는지 확인하고 재스캔한다."] },
  "Cross-Domain Misconfiguration":
    { ko: "CORS 설정 과다 허용", area: "웹서버 설정",
      desc: "Access-Control-Allow-Origin 이 * 등으로 과도하게 열려 있어 임의 출처의 스크립트가 응답을 읽을 수 있다.",
      impact: "인증 정보와 결합되면 외부 사이트가 API 응답을 탈취할 수 있다.",
      note: "허용 출처를 명시하고 와일드카드 제거.",
      manual: ["API 응답 헤더의 Access-Control-Allow-Origin 값과 Access-Control-Allow-Credentials 여부를 확인한다."],
      manualCode: HDR_CHECK("access-control-allow"),
      fix: ["허용 출처를 서비스 도메인으로 한정하고, 자격증명 허용 시 와일드카드를 쓰지 않는다."],
      verify: ["외부 출처 요청에 대해 Allow-Origin 이 반환되지 않는지 확인하고 재스캔한다."] },

  // --- 정보성 ---
  "Retrieved from Cache":
    { ko: "캐시에서 반환됨", area: "정보성",
      desc: "응답이 캐시에서 제공되었음을 나타내는 정보성 항목이다. 그 자체로 취약점은 아니다.",
      note: "정보성 — 캐시 응답 확인(조치 대체로 불필요)." },
  "Modern Web Application":
    { ko: "모던 웹 애플리케이션(SPA)", area: "정보성",
      desc: "대상이 자바스크립트로 화면을 렌더링하는 모던 웹 애플리케이션(SPA)임을 안내하는 정보성 항목이다.",
      note: "정보성 — SPA 특성 안내(조치 불필요)." },
  "Authentication Request Identified":
    { ko: "인증 요청 식별", area: "정보성",
      desc: "로그인 등 인증 요청 흐름이 식별되었음을 나타내는 정보성 항목이다.",
      note: "정보성 — 인증 요청 흐름 식별(정상)." },
  "Session Management Response Identified":
    { ko: "세션 관리 응답 식별", area: "정보성",
      desc: "세션 관리(세션 토큰 발급 등) 응답이 식별되었음을 나타내는 정보성 항목이다.",
      note: "정보성 — 세션 관리 응답 식별(정상)." },

  // --- Active Scan 계열 (공격 주입으로 탐지) — 수동 점검은 ZAP 증적 확인·차단 여부 재현에 한정 ---
  "Path Traversal":
    { ko: "경로 탐색(Path Traversal)", area: "애플리케이션",
      desc: "URL 파라미터에 '../' 같은 경로 이동 문자를 넣어 웹 공개 폴더 밖의 파일·디렉터리에 접근할 수 있는 취약점. %2e%2e%2f·유니코드·이중 인코딩 등으로 필터를 우회하기도 한다.",
      impact: "설정 파일·소스·자격증명 파일이 노출될 수 있다. 단, 파일 접근 기능이 없는 API 에서는 오탐이 잦다.",
      note: "입력을 허용 목록으로 검증, 파일명에 경로 구분자('/'·'\\\\') 제외·확장자 화이트리스트, 검증 전 경로 정규화(realpath), 사용자 입력 대신 ID→파일 매핑, 최소 권한·샌드박스(chroot 등). ※ Active Scan 오탐 잦음 → 실제 파일 노출 여부 재현 검증 필요.",
      manual: ACTIVE_MANUAL,
      fix: [
        "파일명·경로 입력은 허용 목록으로 검증하고 경로 구분자('/', '\\\\')와 상위 이동 문자를 거부한다.",
        "사용자 입력을 파일 경로에 직접 쓰지 않고 ID → 파일 매핑 테이블을 사용한다.",
        "검증 전에 경로를 정규화(realpath)해 기준 디렉터리 밖이면 거부한다. 프로세스는 최소 권한으로 실행한다.",
      ],
      verify: ACTIVE_VERIFY },
  "SQL Injection":
    { ko: "SQL 인젝션", area: "애플리케이션",
      desc: "입력값에 SQL 구문을 주입해 DB 쿼리를 조작하는 취약점. 인증 우회·데이터 유출·변조로 이어질 수 있다.",
      impact: "DB 전체 열람·변조·인증 우회. 파라미터 형식이 숫자로 강제되고 접근 검증에서 차단되면 오탐이다.",
      note: "파라미터화 쿼리(Prepared Statement)·ORM 바인딩 사용, 입력 검증, DB 계정 최소 권한, 에러 메시지 노출 차단.",
      manual: ACTIVE_MANUAL,
      fix: [
        "모든 쿼리를 파라미터 바인딩(Prepared Statement) 또는 ORM 으로 작성하고 문자열 연결을 제거한다.",
        "파라미터 형식(숫자·열거값)을 서버에서 강제하고 허용 목록으로 검증한다.",
        "DB 계정은 최소 권한으로 두고 상세 DB 오류 메시지를 응답에 노출하지 않는다.",
      ],
      verify: ACTIVE_VERIFY },
  "Cross Site Scripting (Reflected)":
    { ko: "반사형 XSS", area: "애플리케이션",
      desc: "요청 파라미터의 스크립트가 응답에 그대로 반사되어 피해자 브라우저에서 실행되는 취약점.",
      impact: "세션 탈취·화면 변조·관리자 권한 요청 위조.",
      note: "출력 인코딩(문맥별 escape), 입력 검증, CSP 적용, HttpOnly 쿠키.",
      manual: ACTIVE_MANUAL,
      fix: ["출력 시 문맥별 인코딩(HTML·속성·JS·URL)을 적용한다.", "입력은 허용 목록으로 검증한다.", "CSP 와 HttpOnly 쿠키로 영향 범위를 줄인다."],
      verify: ACTIVE_VERIFY },
  "Cross Site Scripting (Persistent)":
    { ko: "저장형 XSS", area: "애플리케이션",
      desc: "주입된 스크립트가 서버에 저장되어 이후 열람하는 모든 사용자 브라우저에서 실행되는 취약점(영향 범위가 넓음).",
      impact: "해당 데이터를 보는 모든 관리자에게 영향. 세션 탈취·권한 요청 위조.",
      note: "저장 시·출력 시 모두 인코딩/검증, CSP 적용, 위험 태그·속성 필터링.",
      manual: ACTIVE_MANUAL,
      fix: ["저장 시 입력 검증과 출력 시 인코딩을 모두 적용한다.", "리치 텍스트가 필요하면 허용 태그·속성 화이트리스트 기반 정화 라이브러리를 사용한다.", "CSP 를 적용한다."],
      verify: ACTIVE_VERIFY },
  "Remote OS Command Injection":
    { ko: "OS 명령 주입", area: "애플리케이션",
      desc: "입력값을 통해 서버 운영체제 명령을 실행할 수 있는 취약점. 서버 장악으로 이어질 수 있어 매우 위험.",
      impact: "서버 완전 장악.",
      note: "OS 명령 호출 회피(전용 API 사용), 불가피하면 인자 화이트리스트·이스케이프, 최소 권한 실행.",
      manual: ACTIVE_MANUAL,
      fix: ["OS 명령 호출 대신 언어 내장 API 를 사용한다.", "불가피하면 셸을 거치지 않는 인자 배열 방식으로 호출하고 인자를 허용 목록으로 검증한다.", "프로세스를 최소 권한으로 실행한다."],
      verify: ACTIVE_VERIFY },
  "Remote File Inclusion":
    { ko: "원격 파일 포함(RFI)", area: "애플리케이션",
      desc: "외부 URL의 파일을 서버가 포함·실행하도록 유도하는 취약점.",
      impact: "원격 코드 실행.",
      note: "원격 파일 포함 비활성화, 입력 검증, 포함 대상 화이트리스트.",
      manual: ACTIVE_MANUAL,
      fix: ["원격 파일 포함 기능을 비활성화한다.", "포함 대상을 고정 목록으로 제한하고 사용자 입력을 경로에 쓰지 않는다."],
      verify: ACTIVE_VERIFY },
  "Server Side Code Injection":
    { ko: "서버 사이드 코드 주입", area: "애플리케이션",
      desc: "입력값이 서버에서 코드로 해석·실행되는 취약점.",
      impact: "원격 코드 실행.",
      note: "동적 코드 실행(eval 등) 회피, 입력 검증, 샌드박스.",
      manual: ACTIVE_MANUAL,
      fix: ["eval 류 동적 코드 실행을 제거한다.", "템플릿 엔진에 사용자 입력을 템플릿으로 넘기지 않는다."],
      verify: ACTIVE_VERIFY },
  "CRLF Injection":
    { ko: "CRLF 인젝션", area: "애플리케이션",
      desc: "개행 문자(CR/LF)를 주입해 HTTP 헤더를 조작·분리하는 취약점(응답 분리·헤더 위조).",
      impact: "응답 분리·캐시 오염·쿠키 위조.",
      note: "입력의 개행 문자 제거·인코딩, 헤더에 사용자 입력 직접 반영 금지.",
      manual: ACTIVE_MANUAL,
      fix: ["헤더 값에 들어가는 입력에서 CR/LF 를 제거한다.", "사용자 입력을 헤더에 직접 반영하지 않는다."],
      verify: ACTIVE_VERIFY },
  "External Redirect":
    { ko: "오픈 리다이렉트", area: "애플리케이션",
      desc: "리다이렉트 대상 파라미터를 조작해 외부 악성 사이트로 이동시킬 수 있는 취약점(피싱에 악용).",
      impact: "신뢰 도메인 링크를 통한 피싱.",
      note: "리다이렉트 대상 화이트리스트, 외부 URL 허용 금지·상대경로만 허용.",
      manual: ACTIVE_MANUAL,
      fix: ["리다이렉트 대상을 상대 경로 또는 허용 목록 도메인으로만 제한한다."],
      verify: ACTIVE_VERIFY },
  "Format String Error":
    { ko: "포맷 스트링 오류", area: "애플리케이션",
      desc: "포맷 문자열 처리 결함으로 메모리 노출·오류를 유발할 수 있는 취약점.",
      impact: "메모리 정보 노출·서비스 오류.",
      note: "사용자 입력을 포맷 문자열로 사용 금지, 고정 포맷 사용.",
      manual: ACTIVE_MANUAL,
      fix: ["포맷 문자열은 상수로 고정하고 사용자 입력은 인자로만 넘긴다."],
      verify: ACTIVE_VERIFY },
  "Directory Browsing":
    { ko: "디렉터리 브라우징 노출", area: "웹서버 설정",
      desc: "디렉터리 인덱스가 활성화되어 폴더 내 파일 목록이 그대로 노출되는 설정 취약점.",
      impact: "백업·설정·업로드 파일 목록이 노출된다.",
      note: "웹서버 디렉터리 리스팅 비활성화, 인덱스 파일 배치.",
      manual: ["경보 URL(디렉터리 경로)을 브라우저로 열어 파일 목록이 표시되는지 확인한다."],
      fix: ["nginx 는 autoindex off, Apache 는 Options -Indexes 를 설정한다."],
      fixCode: "# nginx\nautoindex off;",
      verify: ["동일 URL 에서 403/404 가 반환되는지 확인하고 재스캔한다."] },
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
// 항목 형식
//   "경보명" 또는 "PluginID"                      → 그 경보 전체를 제외
//   { pluginId, params: [...], noEvidence: true }  → 해당 파라미터에서 난 경보만 제외 (범위를 좁힐 때)
//     noEvidence: ZAP 이 증거(Evidence)를 못 찾은 추정 경보만 제외한다. 실제 파일 내용이 응답에 나온 경보는 남는다.
//   { pluginId, exceptUrls: [/정규식/] }           → 그 경보를 제외하되, 정규식에 맞는 URL 의 경보는 남긴다
const FALSE_POSITIVES = [
  // Path Traversal(6) — sp_code / spCode 파라미터.
  // 2026-12-01 TTS_CC 에서 High 8건(getFunctionInfo, dashboard/AgentStatus 등)을 로그인 상태로 재현:
  //   "/엔드포인트명", "/없는이름", "/etc/passwd", "../../etc/passwd" 모두 HTTP 200 + code 9062 ACCESS_DENIED (데이터 없음).
  //   슬래시 없는 임의 값은 HTTP 500 UNKNOWN_ERROR → ZAP 이 이 차이를 "파일이 존재한다"로 오인한 것.
  { pluginId: "6", params: ["sp_code", "spCode"], noEvidence: true },
  // Timestamp Disclosure - Unix(10096) — 10자리 숫자를 Unix 시각으로 오인한 경보.
  // 2026-12-01 TTS_CC 에서 실제 응답으로 확인:
  //   JS 번들            1597334677 = 해시 계산용 곱셈 상수 (Math.imul(x^P,1597334677))
  //   dashboard/*DateSum issue_day "2026120109" = 연월일시(YYYYMMDDHH) 문자열
  //   realtime/info      entropy = 호출할 때마다 바뀌는 난수
  //   users/ntpinfo      실제 서버 현재 시각. 시각 제공이 용도이고 HTTP Date 헤더로도 공개되는 값 → 정보성, 조치 불필요
  // 확인한 대상이 모두 오탐·정보성이라 경보 전체를 제외한다. (다른 API 가 서버 시각을 노출해도 보고서에 나오지 않는다)
  "10096",
  // Private IP Disclosure(2) — 응답 본문의 사설 IP.
  // 2026-12-01 TTS_CC 에서 실제 응답으로 확인 (20건 모두 오탐):
  //   JS 번들   10.1.9.34 = 아이콘(SVG) 좌표 숫자열 / 192.168.10.0 · 10.10.136.92 = 입력란 placeholder 예시
  //   agent/list · endpoints/endpointslist · policy/listpolicy   ip · localIp = 에이전트 IP (현황 화면 표시용)
  //   log/totalIstatLogOpenSearch   local_ip · ip_addr · remote_ip = 로그에 기록된 IP
  //   console/user/info · user/list start_ip · end_ip · allow_ip_list = 관리자 접속 허용 IP 설정
  //   users/gettoken                ip = 이미 로그인된 세션의 접속 IP (중복 로그인 안내)
  // 모두 로그인한 관리자에게 보여주는 업무 데이터라 경보 전체를 제외한다. (실제 내부 주소가 노출돼도 보고서에 나오지 않는다)
  "2",
];
const FP_LIST = [
  ...FALSE_POSITIVES,
  ...(process.env.ZAP_FALSE_POSITIVES || "").split(",").map((s) => s.trim()).filter(Boolean),
];
const isFalsePositive = (a) =>
  FP_LIST.some((fp) => {
    if (typeof fp === "string") return fp === a.alert || fp === String(a.pluginId);
    if (fp.pluginId && String(fp.pluginId) !== String(a.pluginId)) return false;
    if (fp.alert && fp.alert !== a.alert) return false;
    if (fp.params && !fp.params.includes(String(a.param || ""))) return false;
    if (fp.noEvidence && String(a.evidence || "").trim()) return false;
    if (fp.exceptUrls && fp.exceptUrls.some((re) => re.test(String(a.url || "")))) return false;
    return true;
  });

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

  // ZAP 이 응답하지 않으면 끝없이 기다리지 않고 오류로 끝낸다
  const res = await fetch(url, { method: "GET", signal: AbortSignal.timeout(180000) });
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

// active scan 진행률이 100%가 될 때까지 폴링.
// 현재 실행 중인 규칙과 누적 요청 수를 함께 표시하고, 요청 수가 STALL_MIN 분 동안
// 늘지 않으면(장기 연결 URL 등으로 커넥션 풀이 막힌 상태) 해당 규칙을 skip 한다.
async function waitActiveScan(scanId) {
  let lastReq = -1;
  let lastChange = Date.now();
  let lastSkipped = "";
  for (;;) {
    const { scans } = await zap("/JSON/ascan/view/scans/");
    const me = (scans || []).find((x) => String(x.id) === String(scanId)) || {};
    const status = String(me.progress ?? "0");
    const req = Number(me.reqCount || 0);
    const state = me.state || "";

    // 현재 실행 중인 규칙 찾기
    let current = null;
    try {
      const { scanProgress } = await zap("/JSON/ascan/view/scanProgress/", { scanId });
      const hp = (scanProgress || []).find((x) => x && x.HostProcess);
      for (const p of (hp ? hp.HostProcess : [])) {
        const [name, id, , st] = p.Plugin || [];
        if (st && /%$/.test(st)) { current = { name, id, pct: st }; break; }
      }
    } catch { /* 조회 실패 시 생략 */ }

    if (req !== lastReq) { lastReq = req; lastChange = Date.now(); }
    const stalledMin = (Date.now() - lastChange) / 60000;
    const cur = current ? ` | 규칙: ${current.name}(${current.id}) ${current.pct}` : "";
    process.stdout.write(`\r  active scan 진행률: ${status}% | 요청 ${req.toLocaleString()}건${cur}` + " ".repeat(10));

    if (status === "100" || /FINISHED|STOPPED/i.test(state)) break;

    // 실행 중인 규칙이 없는데도 진행률이 100% 가 되지 않는 경우 — 끝난 것으로 보고 넘어간다
    if (!current && stalledMin >= STALL_MIN) {
      console.log(`\n  ⚠ ${STALL_MIN}분간 실행 중인 규칙도, 요청 수 변화도 없음 (진행률 ${status}%, 상태 ${state || "-"}) → active scan 대기를 끝냅니다`);
      break;
    }

    if (current && stalledMin >= STALL_MIN && lastSkipped !== current.id) {
      console.log(`\n  ⚠ ${STALL_MIN}분간 요청 수 변화 없음 → 규칙 ${current.name}(${current.id}) skip`);
      try { await zap("/JSON/ascan/action/skipScanner/", { scanId, scannerId: current.id }); } catch { /* 무시 */ }
      lastSkipped = current.id;
      lastChange = Date.now();
    }
    await sleep(3000);
  }
  process.stdout.write("\n");
}

// 대상 URL 이 env 로 주어지지 않으면 경보 URL 에서 가장 많이 등장한 호스트로 추정한다.
function deriveTarget(groups) {
  const cnt = {};
  for (const g of groups) for (const u of g.urls) {
    try { const x = new URL(u); const k = `${x.protocol}//${x.host}`; cnt[k] = (cnt[k] || 0) + 1; } catch { /* skip */ }
  }
  return Object.entries(cnt).sort((a, b) => b[1] - a[1])[0]?.[0] || "";
}

const fmtDate = (iso) => {
  const d = iso ? new Date(iso) : new Date();
  const p2 = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
};

// 스타일 한글 HTML 보고서 생성 (브라우저에서 열고 인쇄 시 PDF로 저장 가능)
//  - 표지(문서 정보·결재란) → 목차 → 요약 → 개요 → 위험도 기준 → 상세(설명·영향·수동 점검·조치·검증) → 조치 계획 → 부록
function buildStyledReport({ version, summary, groups, activeScan, generatedAt, coverage }) {
  const order = ["High", "Medium", "Low", "Informational"];
  const BADGE = { High: "b-high", Medium: "b-med", Low: "b-low", Informational: "b-info" };
  const RISK_KO = { High: "높음", Medium: "중간", Low: "낮음", Informational: "정보" };
  const AREA_ORDER = { "웹서버 설정": 0, "애플리케이션": 1, "검토": 2, "정보성": 3 };
  const sorted = [...groups].sort(
    (a, b) => RISK_ORDER[b.risk.toLowerCase()] - RISK_ORDER[a.risk.toLowerCase()] || b.count - a.count
  );
  const total = summary.High + summary.Medium + summary.Low + summary.Informational;
  const actionable = sorted.filter((g) => g.risk !== "Informational");
  const targetUrl = TARGET_URL || deriveTarget(groups);
  const targetHost = (() => { try { return new URL(targetUrl).host; } catch { return targetUrl; } })();
  const metaOf = (g) => ALERT_KO[g.name] || {};
  const titleOf = (g) => metaOf(g).ko || g.name;
  const areaOf = (g) => metaOf(g).area || (g.risk === "Informational" ? "정보성" : "검토");
  const idOf = (g) => `f-${(g.pluginId || g.name).toString().replace(/[^a-zA-Z0-9]+/g, "-")}`;
  const nfmt = (n) => (n == null ? null : Number(n).toLocaleString());
  const ol = (arr) => `<ol class="steps">${arr.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>`;
  const fill = (code) => (targetHost ? String(code).replace(/<대상>/g, targetHost) : code);
  const pre = (code) => (code ? `<pre class="code">${esc(fill(code))}</pre>` : "");

  // ---------- 1. 요약 ----------
  const pct = (n) => (total ? Math.max(0, Math.round((n / total) * 100)) : 0);
  const distBar = total
    ? `<div class="dist">${order.map((r) => summary[r] ? `<span class="d-${r.toLowerCase()}" style="width:${pct(summary[r])}%" title="${r} ${summary[r]}건"></span>` : "").join("")}</div>
       <div class="dist-legend">${order.map((r) => `<span><i class="sw d-${r.toLowerCase()}"></i>${r} ${nfmt(summary[r])}건 (${pct(summary[r])}%)</span>`).join("")}</div>`
    : "";

  const highN = actionable.filter((g) => g.risk === "High").length;
  const medN = actionable.filter((g) => g.risk === "Medium").length;
  const lowN = actionable.filter((g) => g.risk === "Low").length;
  const webSrvN = actionable.filter((g) => areaOf(g) === "웹서버 설정").length;
  const fpN = actionable.filter((g) => metaOf(g).fp).length;
  const opinion = [
    highN
      ? `<b>즉시 조치가 필요한 High 항목 ${highN}종</b>이 확인되었다. Active Scan 계열은 오탐이 잦으므로 수동 재현으로 실제 영향을 먼저 확정한다.`
      : `<b>즉시 조치가 필요한 High 항목은 없다.</b>`,
    medN ? `Medium ${medN}종, Low ${lowN}종은 대부분 <b>보안 응답 헤더·쿠키 속성 설정</b>으로 해결되는 항목이다.` : (lowN ? `Low ${lowN}종이 확인되었다.` : ""),
    webSrvN ? `${webSrvN}종은 <b>웹서버(nginx) 설정 한 곳</b>에서 일괄 조치할 수 있어 비용 대비 효과가 크다.` : "",
    fpN ? `${fpN}종은 오탐 가능성이 높은 항목으로 표본 확인 후 실제 노출만 대응한다.` : "",
    activeScan ? "" : "본 점검은 Passive Scan(트래픽 관찰)으로 수행되어 SQLi·XSS 등 주입형 취약점은 범위에 포함되지 않았다.",
  ].filter(Boolean).map((t) => `<li>${t}</li>`).join("");

  const keyRows = actionable.map((g, i) => `
    <tr>
      <td class="c">${i + 1}</td>
      <td><span class="badge ${BADGE[g.risk]}">${g.risk.toUpperCase()}</span></td>
      <td><a href="#${idOf(g)}">${esc(titleOf(g))}</a>${metaOf(g).fp ? ' <span class="tag">오탐 가능</span>' : ""}</td>
      <td class="c">${nfmt(g.count)}</td>
      <td class="c">${nfmt(g.urls.length)}</td>
      <td>${esc(areaOf(g))}</td>
    </tr>`).join("");

  // ---------- 2. 개요 ----------
  const ovRows = [
    ["점검 대상", `${esc(TARGET_NAME)}${targetUrl ? ` <span class="mono">(${esc(targetUrl)})</span>` : ""}`],
    ["점검 일시", esc(fmtDate(generatedAt))],
    ["점검 도구", `OWASP ZAP ${esc(version)} (Docker, daemon) · Cypress E2E 자동화`],
    ["점검 방식", `Cypress(E2E) → ZAP 프록시 체인 → ${activeScan ? "Active + Passive" : "Passive"} Scan`],
    coverage && nfmt(coverage.urlCount) && ["관찰 엔드포인트", `${nfmt(coverage.urlCount)}개 URL`],
    coverage && nfmt(coverage.messages) && ["관찰 요청 수", `${nfmt(coverage.messages)}건`],
    ["인증 상태", "관리자 로그인 세션 유지 — 로그인 이후 화면·API 포함"],
    ["분석 제외", "구글·안드로이드 등 외부 도메인 경보, 수동 재현으로 오탐 확정된 경보"],
    ["판정 기준", "OWASP ZAP 위험도(High/Medium/Low/Informational) · CWE 매핑"],
  ].filter(Boolean);
  const overview = `<table class="kv"><tbody>${ovRows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${v}</td></tr>`).join("")}</tbody></table>`;

  const method = `
    <div class="flow">
      <div class="step"><div class="n">1</div><b>트래픽 수집</b><p>Cypress E2E 스위트가 로그인부터 전 메뉴·팝업을 순회하며 인증된 요청을 생성</p></div>
      <div class="arrow">→</div>
      <div class="step"><div class="n">2</div><b>Passive Scan</b><p>ZAP 프록시가 지나가는 요청/응답을 관찰·분석. 서버에 추가 요청 없음</p></div>
      <div class="arrow">→</div>
      <div class="step${activeScan ? "" : " off"}"><div class="n">3</div><b>Active Scan</b><p>${activeScan ? "수집된 URL·파라미터에 공격 페이로드 주입" : "이번 점검 미수행 — 스테이징에서 별도 수행 권장"}</p></div>
      <div class="arrow">→</div>
      <div class="step"><div class="n">4</div><b>분석·보고</b><p>외부 도메인·오탐 제외, 위험도별 집계, 수동 점검·조치 방안 정리</p></div>
    </div>`;

  const riskTable = `
    <table class="grid">
      <thead><tr><th style="width:110px">위험도</th><th>정의</th><th style="width:150px">대응 기준</th></tr></thead>
      <tbody>
        <tr><td><span class="badge b-high">HIGH</span></td><td>인증 우회·데이터 유출·원격 실행 등 직접적인 침해로 이어질 수 있는 취약점</td><td>즉시 조치 (수동 재현 후 확정)</td></tr>
        <tr><td><span class="badge b-med">MEDIUM</span></td><td>단독으로는 침해가 어렵지만 다른 취약점과 결합 시 영향이 큰 항목(보안 헤더 누락, XSS 방어 부재 등)</td><td>우선 개선 (차기 배포)</td></tr>
        <tr><td><span class="badge b-low">LOW</span></td><td>정보 노출·설정 미흡 등 영향이 제한적인 항목</td><td>계획 수립 후 개선</td></tr>
        <tr><td><span class="badge b-info">INFO</span></td><td>취약점이 아닌 참고성 관찰 항목</td><td>기록</td></tr>
      </tbody>
    </table>`;

  // ---------- 3. 상세 ----------
  const findingCard = (g, idx) => {
    const meta = metaOf(g);
    const desc = meta.desc || (g.description || "").trim() || "—";
    const urls = [...g.urls];
    const showAll = RISK_ORDER[g.risk.toLowerCase()] >= RISK_ORDER.medium;
    const limit = showAll ? urls.length : 8;
    const shown = urls.slice(0, limit).map((u) => `<li>${esc(u)}</li>`).join("");
    const rest = urls.slice(limit);
    const more = rest.length
      ? `<details class="more"><summary>외 ${rest.length}건 더 보기</summary><ul class="urls">${rest.map((u) => `<li>${esc(u)}</li>`).join("")}</ul></details>`
      : "";
    const idBits = [g.cweid && `CWE-${esc(g.cweid)}`, g.pluginId && `ZAP ${esc(g.pluginId)}`].filter(Boolean).join(" · ");
    const manual = meta.manual ? ol(meta.manual) + pre(meta.manualCode) : "";
    const fix = meta.fix ? ol(meta.fix) + pre(meta.fixCode)
      : (meta.note || g.solution) ? `<p>${esc(meta.note || g.solution)}</p>` : "";
    const verify = meta.verify ? ol(meta.verify) : "";
    const isInfo = g.risk === "Informational";
    return `
    <article class="finding" id="${idOf(g)}">
      <header class="fh">
        <span class="fno">${idx}</span>
        <span class="badge ${BADGE[g.risk] || "b-info"}">${g.risk.toUpperCase()}</span>
        <span class="ft">${esc(titleOf(g))}</span>
        ${meta.fp ? '<span class="tag">오탐 가능성 높음</span>' : ""}
        <span class="fmeta">${idBits}</span>
      </header>
      <div class="fbody">
        <div class="row"><div class="lbl">설명</div><div>${esc(desc)}</div></div>
        ${meta.impact ? `<div class="row"><div class="lbl">영향</div><div>${esc(meta.impact)}</div></div>` : ""}
        <div class="row"><div class="lbl">영향 범위</div><div>${nfmt(g.count)}건 · ${nfmt(urls.length)}개 URL · 조치 영역 <b>${esc(areaOf(g))}</b></div></div>
        <div class="row"><div class="lbl">대상 URL</div><div><ul class="urls">${shown}</ul>${more}</div></div>
        ${!isInfo && manual ? `<div class="sec"><h4>수동 점검 방법</h4>${manual}</div>` : ""}
        ${!isInfo && fix ? `<div class="sec fix"><h4>조치 방법</h4>${fix}</div>` : ""}
        ${!isInfo && verify ? `<div class="sec"><h4>조치 후 검증</h4>${verify}</div>` : ""}
        ${isInfo ? `<div class="sec"><h4>판단</h4><p>${esc(meta.note || g.solution || "정보성 항목 — 조치 불필요")}</p></div>` : ""}
      </div>
    </article>`;
  };

  let seq = 0;
  const sections = order
    .filter((r) => sorted.some((g) => g.risk === r))
    .map((r) => {
      const cards = sorted.filter((g) => g.risk === r).map((g) => findingCard(g, `${r[0]}-${String(++seq).padStart(2, "0")}`)).join("");
      return `<h3 id="sec-${r.toLowerCase()}"><span class="badge ${BADGE[r]}">${r.toUpperCase()}</span> ${RISK_KO[r]} 위험 항목 ${sorted.filter((g) => g.risk === r).length}종</h3>${cards}`;
    })
    .join("");

  // ---------- 4. 조치 계획 ----------
  const planRows = [...actionable]
    .sort((a, b) => (AREA_ORDER[areaOf(a)] - AREA_ORDER[areaOf(b)]) || (RISK_ORDER[b.risk.toLowerCase()] - RISK_ORDER[a.risk.toLowerCase()]))
    .map((g, i) => `
      <tr>
        <td class="c">${i + 1}</td>
        <td>${esc(areaOf(g))}</td>
        <td><a href="#${idOf(g)}">${esc(titleOf(g))}</a></td>
        <td><span class="badge ${BADGE[g.risk]}">${g.risk.toUpperCase()}</span></td>
        <td class="c">${nfmt(g.count)}</td>
        <td>${esc(metaOf(g).note || g.solution || "")}</td>
        <td class="blank"></td><td class="blank"></td>
      </tr>`).join("");

  const isHeader = (n) => /header|CSP|Anti-clickjacking|Strict-Transport|X-Content-Type|Server Leaks/i.test(n);
  const headerGroups = sorted.filter((g) => isHeader(g.name) && g.risk !== "Informational");
  const cookieGroups = sorted.filter((g) => /^Cookie/i.test(g.name));
  const urlSensitive = sorted.find((g) => /Sensitive Information in URL/i.test(g.name));
  const fpGroups = actionable.filter((g) => metaOf(g).fp);
  const prio = [];
  if (headerGroups.length) prio.push(`<b>1순위 · 웹서버 설정</b> — 보안 응답 헤더 일괄 적용: ${esc(headerGroups.map(titleOf).join(", "))}. nginx 설정 한 곳에서 동시 해결되며 서비스 영향이 거의 없다(CSP 는 Report-Only 로 시작).`);
  if (cookieGroups.length) prio.push(`<b>${prio.length + 1}순위 · 애플리케이션/프록시</b> — 세션 쿠키 속성 보강: ${esc(cookieGroups.map(titleOf).join(", "))}. 애플리케이션 설정 또는 nginx proxy_cookie_flags 로 적용.`);
  if (urlSensitive) prio.push(`<b>${prio.length + 1}순위 · 애플리케이션</b> — 민감정보를 URL 쿼리스트링에서 요청 본문·헤더로 이전(API 변경 필요, 일정 협의).`);
  if (fpGroups.length) prio.push(`<b>${prio.length + 1}순위 · 검토</b> — ${esc(fpGroups.map(titleOf).join(", "))}는 오탐 가능성이 높으므로 표본 검토 후 실제 노출만 대응하고 나머지는 오탐 목록에 등록.`);
  const nextSteps = [
    "조치 적용 후 동일 절차(Cypress → ZAP Passive)로 재스캔하여 항목별 해소 여부를 확인하고 본 보고서와 비교한다.",
    !activeScan && "주입형 취약점(SQLi·XSS·경로 탐색 등)은 스테이징(TTSC_STG)에서 Active Scan(권장 정책: Dev CICD → QA Standard)을 별도 수행한다. 데이터 오염·부하가 있으므로 스캔 후 DB 복구.",
    "CI(GitHub Actions security-zap.yml)에 ZAP_FAIL_ON=High 게이트를 유지해 보안 회귀를 배포 전에 차단한다.",
  ].filter(Boolean);

  // ---------- 부록 ----------
  const appendix = `
    <h3 id="apx-a">A. 공통 수동 점검 절차</h3>
    <p>보안 응답 헤더 계열은 아래 한 줄로 대상 URL 의 헤더를 확인할 수 있다. 아무 줄도 출력되지 않으면 해당 헤더가 없는 것이다. 로그인 이후 화면은 브라우저 F12 → Network → Response Headers 로 확인한다.</p>
    <pre class="code">${esc(`curl.exe -sk -D - -o NUL "${targetUrl || "https://<대상>"}/user/login" | findstr /i "x-frame-options content-security-policy strict-transport x-content-type server: set-cookie"`)}</pre>
    <p>보고서의 대상 URL 을 한 번에 확인하려면 PowerShell 에서 경로 목록을 순회한다.</p>
    <pre class="code">${esc(`"/user/login","/","/organization/agentnow","/policy/agentPolicy","/log/agent","/settings/system/systemAdmin" | % { "== $_"; curl.exe -sk -D - -o NUL "${targetUrl || "https://<대상>"}$_" | findstr /i "x-frame-options content-security-policy strict-transport x-content-type" }`)}</pre>
    <p>클릭재킹은 로컬 HTML 파일에 iframe 으로 로그인 페이지를 넣어 열어 본다. 프레임 안에 화면이 그려지면 취약, 비어 있으면 방어 중이다.</p>

    <h3 id="apx-b">B. 오탐(False Positive) 처리 기준</h3>
    <ul class="plain">
      <li>Active Scan 계열(SQLi·경로 탐색 등)은 참/거짓 요청이 동일한 차단 응답(ACCESS_DENIED, 400)을 반환하면 오탐으로 판정한다.</li>
      <li>사설 IP·타임스탬프 노출은 Evidence 가 실제 내부 주소·서버 시각인 경우에만 취약점으로 본다. 버전·해시·수치 데이터는 오탐이다.</li>
      <li>오탐 확정 항목은 <span class="mono">scripts/zap-report.js</span> 의 FALSE_POSITIVES 배열 또는 실행 시 <span class="mono">ZAP_FALSE_POSITIVES</span> 로 등록해 이후 보고서에서 제외한다. 판정 근거는 조치 보고서에 남긴다.</li>
    </ul>

    <h3 id="apx-c">C. 용어</h3>
    <table class="grid">
      <tbody>
        <tr><th style="width:170px">Passive Scan</th><td>프록시를 지나는 요청/응답을 관찰만 하여 규칙과 대조하는 방식. 서버에 추가 요청을 보내지 않아 운영 환경에서도 안전하다.</td></tr>
        <tr><th>Active Scan</th><td>수집된 URL·파라미터에 공격 페이로드를 실제로 보내 응답 차이로 판정하는 방식. 데이터 오염·부하가 있어 스테이징에서만 수행한다.</td></tr>
        <tr><th>CSP</th><td>Content-Security-Policy. 스크립트·리소스의 허용 출처를 선언해 XSS 를 브라우저 단에서 차단하는 응답 헤더.</td></tr>
        <tr><th>HSTS</th><td>Strict-Transport-Security. 브라우저에 HTTPS 접속만 허용하도록 각인하는 응답 헤더.</td></tr>
        <tr><th>CWE</th><td>Common Weakness Enumeration. 취약점 유형의 표준 분류 번호.</td></tr>
        <tr><th>ZAP Plugin ID</th><td>OWASP ZAP 의 탐지 규칙 식별자. 오탐 등록 시 경보명 대신 사용할 수 있다.</td></tr>
      </tbody>
    </table>`;

  // ---------- CSS ----------
  const css = `
:root{--paper:#fff;--ground:#eef1f5;--ink:#15202b;--muted:#5b6b7c;--faint:#8a98a8;--line:#dfe5ec;--line-2:#c9d2dc;--brand:#17365d;--brand-2:#2a5a8c;--brand-soft:#e8eff8;--high:#b3261e;--med:#d9822b;--low:#c9a227;--info:#5a7d9a;--sans:"Pretendard","Segoe UI","Malgun Gothic",system-ui,-apple-system,sans-serif;--mono:"Cascadia Mono","Consolas","Menlo",monospace;}
@media(prefers-color-scheme:dark){:root{--paper:#161d27;--ground:#0f151d;--ink:#e7edf4;--muted:#a3b2c4;--faint:#6f8098;--line:#28323f;--line-2:#39485a;--brand:#9cc0ea;--brand-2:#6fa3dc;--brand-soft:#1c2a3b;}}
*{box-sizing:border-box;margin:0;padding:0}
html{scroll-behavior:smooth}
body{background:var(--ground);color:var(--ink);font-family:var(--sans);line-height:1.65;font-size:14px;padding:32px 16px;-webkit-font-smoothing:antialiased}
.page{max-width:960px;margin:0 auto;background:var(--paper);border:1px solid var(--line);border-radius:10px;padding:56px 64px;box-shadow:0 20px 60px -34px rgba(0,0,0,.45)}
a{color:var(--brand-2);text-decoration:none}a:hover{text-decoration:underline}
.mono{font-family:var(--mono);font-size:.92em}
.c{text-align:center}
/* 표지 */
.cover{padding-bottom:28px;margin-bottom:28px;border-bottom:3px solid var(--brand)}
.eyebrow{font-family:var(--mono);font-size:12px;letter-spacing:.22em;text-transform:uppercase;color:var(--brand-2);font-weight:700}
h1{font-size:30px;line-height:1.25;margin-top:12px;letter-spacing:-.02em;font-weight:800;color:var(--brand)}
.sub{margin-top:8px;color:var(--muted);font-size:15px}
.docinfo{display:grid;grid-template-columns:1fr 1fr;gap:0 32px;margin-top:22px;font-size:13.5px}
.docinfo div{display:flex;gap:10px;padding:7px 0;border-bottom:1px solid var(--line)}
.docinfo b{color:var(--muted);font-weight:600;min-width:84px}
.sign{width:100%;border-collapse:collapse;margin-top:22px;font-size:12.5px}
.sign th,.sign td{border:1px solid var(--line-2);padding:6px 10px;text-align:center}
.sign th{background:var(--brand-soft);color:var(--brand);font-weight:700;width:33%}
.sign td{height:46px;color:var(--faint)}
/* 목차 */
.toc{background:var(--brand-soft);border-radius:8px;padding:16px 22px;margin:0 0 30px;font-size:13.5px}
.toc b{display:block;color:var(--brand);margin-bottom:6px}
.toc ol{padding-left:20px;columns:2;column-gap:32px}
.toc li{padding:2px 0;break-inside:avoid}
/* 제목 */
h2{font-size:19px;margin:40px 0 14px;padding-bottom:8px;border-bottom:2px solid var(--brand);color:var(--brand);letter-spacing:-.01em}
h2 .num{font-family:var(--mono);margin-right:8px;color:var(--brand-2)}
h3{font-size:15.5px;margin:26px 0 10px;color:var(--ink)}
h4{font-size:13.5px;margin:0 0 6px;color:var(--brand)}
p{margin:6px 0}
/* 요약 */
.tiles{display:grid;grid-template-columns:repeat(5,1fr);gap:12px;margin:14px 0}
.tile{border:1px solid var(--line);border-radius:10px;padding:16px 12px;text-align:center;background:var(--ground)}
.tile .n{font-size:30px;font-weight:800;font-family:var(--mono);line-height:1}
.tile .l{font-size:12px;margin-top:7px;color:var(--muted)}
.tile.total .n{color:var(--brand)}.tile.high .n{color:var(--high)}.tile.med .n{color:var(--med)}.tile.low .n{color:var(--low)}.tile.info .n{color:var(--info)}
.dist{display:flex;height:14px;border-radius:7px;overflow:hidden;background:var(--line);margin:14px 0 6px}
.dist span{display:block;height:100%}
.d-high{background:var(--high)}.d-medium{background:var(--med)}.d-low{background:var(--low)}.d-informational{background:var(--info)}
.dist-legend{display:flex;flex-wrap:wrap;gap:6px 18px;font-size:12.5px;color:var(--muted)}
.sw{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:6px;vertical-align:-1px}
.callout{background:var(--brand-soft);border-left:4px solid var(--brand);border-radius:6px;padding:14px 18px;margin:16px 0;font-size:13.5px}
.callout b{color:var(--brand)}
.callout ul{padding-left:18px}.callout li{margin:3px 0}
/* 표 */
table.kv{width:100%;border-collapse:collapse;font-size:13.5px;margin:8px 0}
table.kv th{text-align:left;color:var(--muted);font-weight:600;width:140px;padding:8px 12px;border-bottom:1px solid var(--line);background:var(--ground);vertical-align:top}
table.kv td{padding:8px 12px;border-bottom:1px solid var(--line)}
table.grid{width:100%;border-collapse:collapse;font-size:13px;margin:10px 0}
table.grid th{background:var(--brand-soft);color:var(--brand);font-weight:700;text-align:left;padding:8px 10px;border:1px solid var(--line-2)}
table.grid td{padding:7px 10px;border:1px solid var(--line);vertical-align:top}
table.grid td.blank{background:var(--ground);min-width:64px}
.tag{display:inline-block;font-size:11px;color:var(--med);border:1px solid var(--med);border-radius:4px;padding:0 6px;margin-left:6px;vertical-align:1px}
/* 방법론 */
.flow{display:flex;align-items:stretch;gap:8px;margin:14px 0}
.flow .step{flex:1;border:1px solid var(--line);border-radius:8px;padding:12px 12px;background:var(--ground);font-size:12.5px}
.flow .step.off{opacity:.55;border-style:dashed}
.flow .step .n{width:22px;height:22px;border-radius:50%;background:var(--brand);color:#fff;font-weight:700;font-size:12px;display:flex;align-items:center;justify-content:center;margin-bottom:6px}
.flow .step b{display:block;margin-bottom:4px}
.flow .step p{margin:0;color:var(--muted);line-height:1.5}
.flow .arrow{align-self:center;color:var(--faint);font-size:18px}
/* 상세 */
.finding{border:1px solid var(--line);border-radius:10px;margin:14px 0;overflow:hidden;break-inside:avoid}
.fh{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:12px 18px;background:var(--ground);border-bottom:1px solid var(--line)}
.fno{font-family:var(--mono);font-size:12px;color:var(--faint);font-weight:700}
.ft{font-size:15.5px;font-weight:700}
.fmeta{font-family:var(--mono);font-size:11px;color:var(--faint);margin-left:auto}
.fbody{padding:14px 18px}
.row{display:grid;grid-template-columns:92px 1fr;gap:4px 14px;font-size:13.5px;padding:5px 0}
.row .lbl{color:var(--muted);font-weight:600}
.sec{margin-top:12px;padding:12px 14px;border:1px solid var(--line);border-radius:8px;font-size:13.5px}
.sec.fix{background:var(--brand-soft);border-color:transparent}
.steps{padding-left:22px}.steps li{margin:4px 0}
.urls{list-style:none;display:flex;flex-direction:column;gap:2px}
.urls li{font-family:var(--mono);font-size:12px;color:var(--muted);word-break:break-all}
details.more{margin-top:4px;font-size:12.5px}details.more summary{cursor:pointer;color:var(--brand-2)}
pre.code{margin:8px 0 0;padding:10px 12px;background:#0f1720;color:#dbe6f2;border-radius:6px;font-family:var(--mono);font-size:12px;line-height:1.55;white-space:pre-wrap;word-break:break-all}
.badge{display:inline-block;font-family:var(--mono);font-size:11px;font-weight:700;padding:2px 8px;border-radius:999px;color:#fff;white-space:nowrap}
.b-high{background:var(--high)}.b-med{background:var(--med)}.b-low{background:var(--low);color:#3b3209}.b-info{background:var(--info)}
ul.plain{margin:6px 0;padding:0;list-style:none;display:flex;flex-direction:column;gap:6px}
ul.plain li{font-size:13.5px;padding-left:17px;position:relative}
ul.plain li::before{content:"▪";color:var(--brand-2);position:absolute;left:0}
footer{margin-top:44px;padding-top:16px;border-top:1px solid var(--line);font-size:12px;color:var(--faint);font-family:var(--mono);display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px}
@media print{
  body{background:#fff;padding:0;font-size:12.5px}
  .page{box-shadow:none;border:none;border-radius:0;max-width:none;padding:18px 22px}
  h2{break-before:page}h2:first-of-type{break-before:auto}
  .finding,.tile,.sec,table{break-inside:avoid}
  details.more{display:none}
  a{color:inherit}
  pre.code{background:#f3f5f8;color:#15202b;border:1px solid #d7dde5}
}
@media(max-width:720px){.page{padding:28px 18px}.tiles{grid-template-columns:repeat(2,1fr)}.docinfo,.toc ol{grid-template-columns:1fr;columns:1}.row{grid-template-columns:1fr}.flow{flex-direction:column}.flow .arrow{transform:rotate(90deg)}h1{font-size:23px}}`;

  // ---------- HTML ----------
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(TARGET_NAME)} 보안 취약점 점검 보고서</title>
<style>${css}</style></head><body>
<div class="page">

  <section class="cover">
    <div class="eyebrow">Web Application Security Assessment</div>
    <h1>${esc(TARGET_NAME)}<br>보안 취약점 점검 보고서</h1>
    <div class="sub">Cypress E2E 자동화 트래픽 기반 OWASP ZAP ${activeScan ? "Active + Passive" : "Passive"} Scan 결과 및 조치 방안</div>
    <div class="docinfo">
      <div><b>점검 대상</b><span class="mono">${esc(targetHost || "-")}</span></div>
      <div><b>점검 일시</b><span>${esc(fmtDate(generatedAt))}</span></div>
      <div><b>점검 도구</b><span>OWASP ZAP ${esc(version)} · Cypress</span></div>
      <div><b>점검 방식</b><span>${activeScan ? "Active + Passive" : "Passive"} Scan (인증 세션 유지)</span></div>
      <div><b>발견 항목</b><span>${nfmt(total)}건 · ${sorted.length}종 (High ${nfmt(summary.High)} / Medium ${nfmt(summary.Medium)} / Low ${nfmt(summary.Low)} / Info ${nfmt(summary.Informational)})</span></div>
      <div><b>문서 구분</b><span>내부 보안 점검 결과 · 대외비</span></div>
    </div>
    <table class="sign"><thead><tr><th>작성</th><th>검토</th><th>승인</th></tr></thead><tbody><tr><td>QA 자동화</td><td>&nbsp;</td><td>&nbsp;</td></tr></tbody></table>
  </section>

  <nav class="toc"><b>목차</b>
    <ol>
      <li><a href="#s1">점검 결과 요약</a></li>
      <li><a href="#s2">점검 개요 및 방법</a></li>
      <li><a href="#s3">위험도 판정 기준</a></li>
      <li><a href="#s4">상세 점검 결과 (수동 점검·조치·검증)</a></li>
      <li><a href="#s5">조치 계획 및 우선순위</a></li>
      <li><a href="#s6">부록 — 공통 점검 절차·오탐 기준·용어</a></li>
    </ol>
  </nav>

  <h2 id="s1"><span class="num">1.</span>점검 결과 요약</h2>
  <div class="tiles">
    <div class="tile total"><div class="n">${nfmt(total)}</div><div class="l">전체 발견</div></div>
    <div class="tile high"><div class="n">${nfmt(summary.High)}</div><div class="l">High</div></div>
    <div class="tile med"><div class="n">${nfmt(summary.Medium)}</div><div class="l">Medium</div></div>
    <div class="tile low"><div class="n">${nfmt(summary.Low)}</div><div class="l">Low</div></div>
    <div class="tile info"><div class="n">${nfmt(summary.Informational)}</div><div class="l">Informational</div></div>
  </div>
  ${distBar}
  <div class="callout"><b>종합 의견</b><ul>${opinion}</ul></div>
  <h3>주요 발견 항목</h3>
  ${actionable.length ? `<table class="grid">
    <thead><tr><th class="c" style="width:36px">#</th><th style="width:88px">위험도</th><th>항목</th><th class="c" style="width:64px">건수</th><th class="c" style="width:64px">URL</th><th style="width:110px">조치 영역</th></tr></thead>
    <tbody>${keyRows}</tbody></table>` : '<div class="callout">조치가 필요한 항목이 없습니다.</div>'}

  <h2 id="s2"><span class="num">2.</span>점검 개요 및 방법</h2>
  ${overview}
  <h3>점검 절차</h3>
  ${method}
  <p>Cypress 가 <b>로그인 세션을 유지한 채</b> 전 메뉴를 순회하므로 로그인 이후 화면과 API 까지 점검 범위에 포함된다. 일반 크롤러 기반 스캐너가 놓치는 인증 영역을 커버하는 것이 이 방식의 핵심이다.</p>

  <h2 id="s3"><span class="num">3.</span>위험도 판정 기준</h2>
  ${riskTable}

  <h2 id="s4"><span class="num">4.</span>상세 점검 결과</h2>
  <p>항목별로 <b>설명 → 영향 → 대상 → 수동 점검 방법 → 조치 방법 → 조치 후 검증</b> 순으로 정리했다. 명령 예시의 <span class="mono">&lt;대상&gt;</span> 은 점검 대상 호스트${targetHost ? ` (<span class="mono">${esc(targetHost)}</span>)` : ""}로 바꿔 실행한다.</p>
  ${sections || '<div class="callout">발견된 경보가 없습니다.</div>'}

  <h2 id="s5"><span class="num">5.</span>조치 계획 및 우선순위</h2>
  ${prio.length ? `<h3>권고 조치 순서</h3><ul class="plain">${prio.map((t) => `<li>${t}</li>`).join("")}</ul>` : ""}
  <h3>조치 추적표</h3>
  ${actionable.length ? `<table class="grid">
    <thead><tr><th class="c" style="width:36px">#</th><th style="width:96px">조치 영역</th><th>항목</th><th style="width:88px">위험도</th><th class="c" style="width:60px">건수</th><th>조치 요약</th><th style="width:64px">담당</th><th style="width:72px">완료일</th></tr></thead>
    <tbody>${planRows}</tbody></table>` : ""}
  <h3>다음 단계</h3><ul class="plain">${nextSteps.map((t) => `<li>${t}</li>`).join("")}</ul>

  <h2 id="s6"><span class="num">6.</span>부록</h2>
  ${appendix}

  <footer>
    <span>OWASP ZAP ${esc(version)} · Cypress E2E 트래픽 기반 · scripts/zap-report.js 자동 생성</span>
    <span>${esc(generatedAt)}</span>
  </footer>
</div>
</body></html>`;
}

// 스타일 보고서를 타임스탬프 파일명으로 저장하고 파일명을 돌려준다.
// 파일명: OWASP_ZAP_관리자콘솔_취약점점검보고서_{작성시각}.html  (예: ..._20260709_011941.html)
function writeStyledReport(args) {
  const now = new Date();
  const p2 = (n) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}${p2(now.getMonth() + 1)}${p2(now.getDate())}_${p2(now.getHours())}${p2(now.getMinutes())}${p2(now.getSeconds())}`;
  const styledName = `OWASP_ZAP_관리자콘솔_취약점점검보고서_${stamp}.html`;
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, styledName), buildStyledReport(args));
  return styledName;
}

// --render [json]: ZAP 없이 기존 zap-report.json 으로 한글 보고서만 다시 만든다.
//   node scripts/zap-report.js --render                       (cypress/results/zap-report.json)
//   node scripts/zap-report.js --render path/to/zap-report.json
const RENDER_JSON = (() => {
  const i = process.argv.indexOf("--render");
  if (i < 0) return null;
  const next = process.argv[i + 1];
  return next && !next.startsWith("-") ? next : path.join(OUT_DIR, "zap-report.json");
})();

async function renderFromJson(file) {
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  const alerts = (data.alerts || []).filter((a) => !FP_LIST.some((fp) => fp === a.name || fp === String(a.pluginId || "")));
  const summary = { High: 0, Medium: 0, Low: 0, Informational: 0 };
  for (const a of alerts) summary[a.risk] = (summary[a.risk] || 0) + a.count;
  const styledName = writeStyledReport({
    version: data.zapVersion || "-",
    summary,
    groups: alerts.map((a) => ({ ...a, urls: a.urls || [] })),
    activeScan: !!data.activeScan,
    generatedAt: data.generatedAt || new Date().toISOString(),
    coverage: data.coverage || null,
  });
  console.log(`리포트 재생성(오프라인): ${OUT_DIR}/${styledName}  ← ${file}`);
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
    // 장기 연결(SSE/long-polling) URL 은 응답이 끝나지 않아 ZAP 커넥션 풀을 점유하고
    // 이후 모든 요청이 180초 타임아웃을 기다리게 되므로 스캔 대상에서 제외한다.
    for (const re of ACTIVE_EXCLUDE) {
      await zap("/JSON/ascan/action/excludeFromScan/", { regex: re });
      console.log(`  스캔 제외: ${re}`);
    }
    // 규칙·전체 시간 상한 — 어떤 규칙도 무한정 돌지 못하게 한다
    await zap("/JSON/ascan/action/setOptionMaxRuleDurationInMins/", { Integer: String(MAX_RULE_MIN) });
    await zap("/JSON/ascan/action/setOptionMaxScanDurationInMins/", { Integer: String(MAX_SCAN_MIN) });
    console.log(`  시간 상한: 규칙당 ${MAX_RULE_MIN}분 / 전체 ${MAX_SCAN_MIN}분 / 정체 ${STALL_MIN}분이면 규칙 skip`);
    const scanParams = { url: ACTIVE_TARGET, recurse: "true", inScopeOnly: "false" };
    if (policy) scanParams.scanPolicyName = policy; // 미지정 시 ZAP 기본 정책
    const { scan } = await zap("/JSON/ascan/action/scan/", scanParams);
    stamp("active scan 시작");
    await waitActiveScan(scan);
    stamp("active scan 종료");
  }

  // 3) passive scan 큐가 모두 처리될 때까지 대기
  //    큐가 줄지 않거나 너무 오래 걸리면 기다리기를 멈춘다. (2026-11-30 TTS_CC Active 점검에서
  //    공격 점검은 20분 만에 끝났는데 이후 12시간 넘게 작업이 끝나지 않았다)
  stamp("passive scan 큐 대기 시작");
  {
    const startedAt = Date.now(); let lowest = Infinity; let lowestAt = Date.now();
    for (;;) {
      const { recordsToScan } = await zap("/JSON/pscan/view/recordsToScan/");
      const left = Number(recordsToScan);
      if (left === 0) break;
      if (left < lowest) { lowest = left; lowestAt = Date.now(); }
      const waitedMin = (Date.now() - startedAt) / 60000;
      const stuckMin = (Date.now() - lowestAt) / 60000;
      if (waitedMin >= PSCAN_WAIT_MIN || stuckMin >= STALL_MIN) {
        console.log(`\n  ⚠ passive scan 큐가 비지 않습니다 (남은 레코드 ${left}, ${Math.round(waitedMin)}분 대기, ${Math.round(stuckMin)}분째 줄지 않음) → 기다리기를 멈추고 지금까지의 결과로 보고서를 만듭니다`);
        break;
      }
      process.stdout.write(`\r  passive scan 대기 중... 남은 레코드 ${left}   `);
      await sleep(1000);
    }
  }
  process.stdout.write("\n");
  stamp("passive scan 큐 대기 종료");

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

  // 스타일 한글 보고서 (표지·요약·상세·조치 계획·부록) 자동 생성
  const styledName = writeStyledReport({
    version,
    summary,
    groups: Object.values(byName),
    activeScan: DO_ACTIVE,
    generatedAt: new Date().toISOString(),
    coverage,
  });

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

(RENDER_JSON ? renderFromJson(RENDER_JSON) : main()).catch((err) => {
  console.error("ZAP 리포트 생성 실패:", err.message);
  process.exit(1);
});
