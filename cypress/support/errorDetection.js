// =====================================================================
// 전역 에러 탐지 모듈
//
// 테스트 수행 중 발생하는 아래 항목을 자동으로 감시/수집한다.
//   1) http               : HTTP 4xx/5xx 응답 (beforeEach에서 자동 감시 등록)
//   2) uncaught:exception : 테스트 대상 앱 내부에서 발생한 JS 런타임 에러
//   3) console.error      : 앱이 브라우저 콘솔에 출력한 에러
//   4) unhandledrejection : 처리되지 않은 프로미스 거부
//   5) ui                 : 화면에 표시된 에러 UI (ant-design message/notification/result)
//                           → cy.languagePack() 호출 시 자동으로 함께 검사됨
//
// 동작 방식:
//   - 테스트 중에는 기록만 하고, afterEach에서 테스트별 에러를 일괄 로그 출력
//   - 스펙 종료 시 after()에서 cypress/results/error-report.json 으로 저장
//
// 허용/노이즈 목록:
//   - ALLOWED_HTTP_RESPONSES : 버그가 아니라고 판단한 HTTP 에러 응답 (기록도 제외)
//   - NON_FAILING_MESSAGES   : 테스트를 "실패시키지 않을" 무해 오류 (기록은 함)
//   - RECORD_SKIP_MESSAGES   : 리포트 "기록에서도 제외"할 순수 노이즈
//
// 옵션 (cypress.config.js env 또는 --env 로 설정):
//   - failOnUncaughtException=false : 앱 JS 에러를 기록만 하고 테스트는 계속 진행
//   - failOnDetectedErrors=true     : http/uncaught/ui 탐지 시 해당 테스트 실패 처리
//   - failOnConsoleError=true       : console.error/unhandledrejection 도 실패 처리 (기본 경고만)
//
// 사용법: supportFile(commands.js)에서 import './errorDetection' 한 줄로
//         모든 스펙에 자동 적용된다. 스펙 파일에 별도 코드 불필요.
// =====================================================================

// ---------------------------------------------------------------
// 1. 허용(예외) 목록 — 버그가 아니라고 판단되는 항목은 여기에 추가
// ---------------------------------------------------------------

// HTTP 응답 허용 규칙 (status 생략 시 모든 상태코드 허용)
const ALLOWED_HTTP_RESPONSES = [
  {
    reason: '중복 로그인 추정 (gettoken 401)',
    status: 401,
    urlIncludes: '/tachyon/api/users/gettoken',
  },
  {
    // TTSC 는 같은 계정이 다른 곳에 로그인돼 있으면 400 과 함께 "기존 세션을 종료하고
    // 로그인하시겠습니까?" 확인 창을 띄운다. login() 이 [확인]을 눌러 이어 가므로 오류가 아니다.
    reason: '중복 로그인 확인 창 (gettoken 400)',
    status: 400,
    urlIncludes: '/tachyon/api/users/gettoken',
  },
  {
    reason: 'FCM/C2DM 등록 과다 요청 (자동화 봇 특성상 간헐 발생)',
    status: 429,
    urlIncludes: 'android.clients.google.com/c2dm/register3',
  },
  // 제품 외부 도메인은 상태코드와 무관하게 무시
  { reason: 'SmartScreen 외부 요청 (Edge 브라우저)', urlIncludes: 'smartscreen.microsoft.com' },
  { reason: '구글 푸시(C2DM) 외부 요청', urlIncludes: 'android.clients.google.com/c2dm' },
];

// ZAP 프록시가 서버 응답을 제때 읽지 못했거나 연결하지 못했을 때 스스로 만들어 돌려주는 응답 본문.
// 예) 504 "Failed to read https://… within 20 seconds, … consider adjusting ZAP's read time out …", 502 "ZAP Error [java.net.…]"
const ZAP_PROXY_ERROR = /adjusting ZAP's read time ?out|^\s*"?ZAP Error\b/i;

// 테스트를 "실패시키지 않을" 무해 오류 (리포트에는 기록됨)
const NON_FAILING_MESSAGES = [
  'ResizeObserver loop',                                   // 리사이즈 시 나는 브라우저 노이즈
  "Cannot read properties of undefined (reading 'code')",  // 화면 전환 중 취소된 요청 간헐 오류
  'AxiosError: Network Error',
  'Network Error',
];

// 리포트 "기록에서도 제외"할 순수 노이즈 (실패도 X, 기록도 X)
const RECORD_SKIP_MESSAGES = [
  'ResizeObserver loop',
];

// 화면 에러 UI로 판단할 셀렉터 목록 (필요 시 추가)
const ERROR_UI_SELECTORS =
  '.ant-message-error, .ant-notification-notice-error, .ant-result-error, .ant-result-500';

// ---------------------------------------------------------------
// 2. 에러 수집 버킷 (스펙 전체 누적)
// ---------------------------------------------------------------
const detectedErrors = []; // { test, type, message, detail?, time }
let currentTestTitle = '(테스트 시작 전)';

const stringify = (v) => {
  if (v === undefined || v === null) return '';
  if (typeof v === 'string') return v;
  try { return JSON.stringify(v); } catch (e) { return String(v); }
};

const recordError = (type, message, detail) => {
  const msg = String(message).slice(0, 500); // 너무 긴 메시지는 잘라서 기록

  // 순수 노이즈는 기록 자체를 스킵
  if (RECORD_SKIP_MESSAGES.some((m) => msg.includes(m))) return;

  // 같은 테스트 내 동일 에러 중복 기록 방지
  const duplicated = detectedErrors.some(
    (e) => e.test === currentTestTitle && e.type === type && e.message === msg
  );
  if (duplicated) return;

  detectedErrors.push({
    test: currentTestTitle,
    type,
    message: msg,
    ...(detail ? { detail } : {}),
    time: new Date().toISOString(),
  });
  console.error(`[에러 탐지][${type}] ${msg}`);
};

// ---------------------------------------------------------------
// 3. 앱 내부 uncaught exception
// ---------------------------------------------------------------
Cypress.on('uncaught:exception', (err) => {
  const message = err.message || '';

  recordError('uncaught:exception', message); // (RECORD_SKIP 이면 내부에서 스킵)

  // 무해 오류는 테스트 실패시키지 않음
  if (NON_FAILING_MESSAGES.some((m) => message.includes(m))) {
    return false;
  }
  // failOnUncaughtException=false 면 기록만 하고 계속 진행
  if (Cypress.env('failOnUncaughtException') === false) {
    return false;
  }
  // 기본값: Cypress 기본 동작 유지 (테스트 실패)
});

// ---------------------------------------------------------------
// 4. 브라우저 console.error / unhandledrejection 수집
// ---------------------------------------------------------------
Cypress.on('window:before:load', (win) => {
  const originalError = win.console.error;
  win.console.error = (...args) => {
    const message = args.map((a) => (a instanceof Error ? a.message : String(a))).join(' ');
    recordError('console.error', message);
    originalError.apply(win.console, args);
  };

  win.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    const message = reason ? (reason.message || String(reason)) : 'unknown';
    recordError('unhandledrejection', message);
  });
});

// ---------------------------------------------------------------
// 5. HTTP 4xx/5xx 감시 (intercept는 테스트마다 초기화되므로 beforeEach에서 등록)
// ---------------------------------------------------------------
const isAllowedHttp = (req, res) =>
  ALLOWED_HTTP_RESPONSES.find((rule) =>
    (rule.status === undefined || rule.status === res.statusCode) &&
    req.url.includes(rule.urlIncludes)
  );

Cypress.Commands.add('monitorHttpErrors', () => {
  cy.intercept({ url: '**', middleware: true }, (req) => {
    req.on('response', (res) => {
      if (res.statusCode < 400) return;

      const allowed = isAllowedHttp(req, res);
      if (allowed) {
        console.warn(`[허용된 ${res.statusCode}] ${allowed.reason}:`, req.method, req.url);
        return;
      }

      // 취약점 점검(ZAP 프록시 경유) 때 프록시가 스스로 만든 오류 응답은 제품 오류가 아니다 (기록도 제외)
      if (ZAP_PROXY_ERROR.test(stringify(res.body).slice(0, 500))) {
        console.warn(`[ZAP 프록시 오류 ${res.statusCode}] 제품 응답 아님:`, req.method, req.url);
        return;
      }

      // 요청/응답 본문은 디버깅용으로 함께 기록 (서버의 거부 사유 확인)
      recordError('http', `[HTTP ${res.statusCode}] ${req.method} ${req.url}`, {
        payload: stringify(req.body).slice(0, 500),
        response: stringify(res.body).slice(0, 500),
      });
    });
  });
});

// ---------------------------------------------------------------
// 6. 화면에 표시된 에러 UI 감지 (languagePack에서 자동 호출, 단독 호출도 가능)
// ---------------------------------------------------------------
Cypress.Commands.add('checkUiErrors', (pageName = '현재 페이지') => {
  cy.get('body', { log: false }).then(($body) => {
    const $err = $body.find(ERROR_UI_SELECTORS).filter(':visible');
    if ($err.length) {
      recordError('ui', `[${pageName}] 화면 에러 표시 ${$err.length}건: ${$err.text().trim().slice(0, 200)}`);
    }
  });
});

// 누적된 에러 목록 반환 (스펙의 after() 요약용)
Cypress.Commands.add('getDetectedErrors', () => {
  return cy.wrap(detectedErrors, { log: false });
});

// ---------------------------------------------------------------
// 7. 전역 훅: 모든 테스트에 에러 감시 자동 적용
// ---------------------------------------------------------------
beforeEach(function () {
  currentTestTitle = this.currentTest.fullTitle();
  cy.monitorHttpErrors();
});

afterEach(function () {
  const title = this.currentTest.fullTitle();
  const errors = detectedErrors.filter((e) => e.test === title);
  if (errors.length === 0) return;

  // 탐지된 에러는 항상 경고 로그로 출력
  Cypress.log({
    name: 'ERROR_DETECTION',
    message:
      `⚠ [${title}] 탐지된 에러 ${errors.length}건\n` +
      errors.map((e) => `- (${e.type}) ${e.message}`).join('\n'),
    consoleProps: () => ({ errors }),
  });

  if (this.currentTest.state === 'failed') return;

  // 실패 판정 대상 결정
  //  - console.error / unhandledrejection : 기본 "경고만". failOnConsoleError=true 일 때만 실패
  //  - 그 외(http/uncaught/ui) : failOnDetectedErrors 옵션을 따름
  const failable = errors.filter((e) =>
    (e.type === 'console.error' || e.type === 'unhandledrejection')
      ? Cypress.env('failOnConsoleError') === true
      : Cypress.env('failOnDetectedErrors') === true
  );

  if (failable.length) {
    throw new Error(
      `에러 탐지 ${failable.length}건: ` +
      failable.map((e) => `(${e.type}) ${e.message}`).join(' / ')
    );
  }
});

// ---------------------------------------------------------------
// 8. 스펙 종료 시: 누적 에러 요약 출력 + JSON 리포트 저장
// ---------------------------------------------------------------
after(() => {
  const pick = (types) =>
    detectedErrors
      .filter((e) => types.includes(e.type))
      .map(({ test, type, message, detail }) => ({ test, type, message, ...(detail ? { detail } : {}) }));

  const report = {
    generatedAt: new Date().toISOString(),
    totalCount: detectedErrors.length,
    http: pick(['http']),
    uncaught: pick(['uncaught:exception']),
    console: pick(['console.error', 'unhandledrejection']),
    ui: pick(['ui']),
  };

  if (detectedErrors.length === 0) {
    Cypress.log({ name: 'ERROR_SUMMARY', message: '✓ 전체 테스트에서 감지된 에러 없음' });
  } else {
    const section = (label, items) =>
      items.length
        ? `\n[${label} ${items.length}건]\n` +
          items.map((e) => `- (${e.test}) ${e.message}`).join('\n') + '\n'
        : '';

    Cypress.log({
      name: 'ERROR_SUMMARY',
      message:
        `❌❌❌ 전체 테스트 누적 에러 ${detectedErrors.length}건\n` +
        section('HTTP 에러', report.http) +
        section('페이지 JS 에러', report.uncaught) +
        section('콘솔 에러', report.console) +
        section('화면 에러 UI', report.ui),
      consoleProps: () => report,
    });
  }

  // CI/사후 분석용 JSON 리포트 저장
  cy.writeFile('cypress/results/error-report.json', report);
});

export { detectedErrors };
