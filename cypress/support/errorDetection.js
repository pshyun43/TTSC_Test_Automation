// =====================================================================
// 전역 에러 탐지 모듈
//
// 테스트 수행 중 발생하는 아래 항목을 자동으로 감시/수집한다.
//   1. HTTP 4xx/5xx 응답          → 허용 목록 외에는 즉시 테스트 실패
//   2. 페이지 JS 런타임 에러       → 허용 목록 외에는 테스트 실패 (uncaught:exception)
//   3. console.error / unhandledrejection → 수집 후 리포트 (기본은 경고만,
//      --env failOnConsoleError=true 로 실행하면 테스트 실패 처리)
//
// 모든 항목은 스펙 종료 시(after) 요약 리포트로 출력되고
// cypress/results/error-report.json 파일로 저장된다.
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
    reason: '중복 로그인 추정 (gettoken 400)',
    status: 400,
    urlIncludes: '/tachyon/api/users/gettoken',
  },
  {
    reason: 'FCM/C2DM 등록 과다 요청 (자동화 봇 특성상 간헐 발생)',
    status: 429,
    urlIncludes: 'android.clients.google.com/c2dm/register3',
  },
  // Edge SmartScreen 등 제품 외부 도메인은 상태코드와 무관하게 무시
  { reason: 'SmartScreen 외부 요청 (Edge 브라우저)', urlIncludes: 'smartscreen.microsoft.com' },
  { reason: '구글 푸시(C2DM) 외부 요청', urlIncludes: 'android.clients.google.com/c2dm' },
];

// 페이지 uncaught exception 중 무시할 메시지 (알려진 간헐 오류)
const IGNORED_UNCAUGHT_MESSAGES = [
  "Cannot read properties of undefined (reading 'code')",
  'AxiosError: Network Error',
  'Network Error',
  'ResizeObserver loop', // antd 차트/테이블 리사이즈 시 발생하는 브라우저 노이즈
];

// console.error 중 무시할 메시지
const IGNORED_CONSOLE_MESSAGES = [
  'ResizeObserver loop',
];

const failOnConsoleError = () => Cypress.env('failOnConsoleError') === true;

// ---------------------------------------------------------------
// 2. 에러 수집 버킷 (스펙 전체 누적)
// ---------------------------------------------------------------
const detectedErrors = {
  http: [],      // { test, status, method, url }
  uncaught: [],  // { test, message }
  console: [],   // { test, type, message }
};

let currentTest = '(hook)';

const isAllowedHttp = (req, res) =>
  ALLOWED_HTTP_RESPONSES.find((rule) =>
    (rule.status === undefined || rule.status === res.statusCode) &&
    req.url.includes(rule.urlIncludes)
  );

// ---------------------------------------------------------------
// 3. 페이지 JS 런타임 에러 (uncaught:exception)
// ---------------------------------------------------------------
Cypress.on('uncaught:exception', (err) => {
  const message = err.message || '';

  if (IGNORED_UNCAUGHT_MESSAGES.some((m) => message.includes(m))) {
    console.warn('[허용된 uncaught exception]', message);
    return false; // 테스트 실패시키지 않음
  }

  // 기록만 하고 Cypress 기본 동작(테스트 실패)에 맡긴다
  detectedErrors.uncaught.push({ test: currentTest, message });
});

// ---------------------------------------------------------------
// 4. 브라우저 콘솔 에러 / unhandledrejection 수집
// ---------------------------------------------------------------
Cypress.on('window:before:load', (win) => {
  const originalError = win.console.error;

  win.console.error = (...args) => {
    const message = args
      .map((a) => (a && a.stack) || String(a))
      .join(' ');

    if (!IGNORED_CONSOLE_MESSAGES.some((m) => message.includes(m))) {
      detectedErrors.console.push({ test: currentTest, type: 'console.error', message });
    }
    originalError.apply(win.console, args);
  };

  win.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason
      ? event.reason.message || String(event.reason)
      : 'unknown';
    detectedErrors.console.push({ test: currentTest, type: 'unhandledrejection', message: reason });
  });
});

// ---------------------------------------------------------------
// 5. HTTP 4xx/5xx 감시 — 모든 테스트에 자동 적용
// ---------------------------------------------------------------
beforeEach(function () {
  currentTest = this.currentTest ? this.currentTest.fullTitle() : '(unknown)';

  cy.intercept({ url: '**', middleware: true }, (req) => {
    req.on('response', (res) => {
      if (res.statusCode < 400) return;

      const allowed = isAllowedHttp(req, res);
      if (allowed) {
        console.warn(`[허용된 ${res.statusCode}] ${allowed.reason}:`, req.method, req.url);
        return;
      }

      detectedErrors.http.push({
        test: currentTest,
        status: res.statusCode,
        method: req.method,
        url: req.url,
      });

      // 허용 목록에 없는 4xx/5xx는 즉시 테스트 실패
      throw new Error(`[HTTP ${res.statusCode}] ${req.method} ${req.url}`);
    });
  });
});

// ---------------------------------------------------------------
// 6. 테스트 단위 콘솔 에러 리포트
// ---------------------------------------------------------------
afterEach(function () {
  const title = this.currentTest ? this.currentTest.fullTitle() : '';
  const consoleErrors = detectedErrors.console.filter((e) => e.test === title);

  if (consoleErrors.length === 0) return;

  Cypress.log({
    name: 'CONSOLE_ERRORS',
    message: `⚠ 콘솔 에러 ${consoleErrors.length}건 감지`,
    consoleProps: () => ({ consoleErrors }),
  });

  if (failOnConsoleError()) {
    throw new Error(
      `콘솔 에러 ${consoleErrors.length}건 감지:\n` +
      consoleErrors.map((e) => `- [${e.type}] ${e.message}`).join('\n')
    );
  }
});

// ---------------------------------------------------------------
// 7. 스펙 종료 후 누적 에러 요약 리포트 + JSON 저장
// ---------------------------------------------------------------
after(() => {
  const total =
    detectedErrors.http.length +
    detectedErrors.uncaught.length +
    detectedErrors.console.length;

  if (total === 0) {
    Cypress.log({ name: 'ERROR_SUMMARY', message: '✓ 전체 테스트에서 감지된 에러 없음' });
  } else {
    let summary = `❌❌❌ 전체 테스트 누적 에러 ${total}건\n`;

    if (detectedErrors.http.length) {
      summary += `\n[HTTP 에러 ${detectedErrors.http.length}건]\n` +
        detectedErrors.http
          .map((e) => `- (${e.test}) [${e.status}] ${e.method} ${e.url}`)
          .join('\n');
    }
    if (detectedErrors.uncaught.length) {
      summary += `\n\n[페이지 JS 에러 ${detectedErrors.uncaught.length}건]\n` +
        detectedErrors.uncaught
          .map((e) => `- (${e.test}) ${e.message}`)
          .join('\n');
    }
    if (detectedErrors.console.length) {
      summary += `\n\n[콘솔 에러 ${detectedErrors.console.length}건]\n` +
        detectedErrors.console
          .map((e) => `- (${e.test}) [${e.type}] ${e.message}`)
          .join('\n');
    }

    Cypress.log({
      name: 'ERROR_SUMMARY',
      message: summary,
      consoleProps: () => detectedErrors,
    });
  }

  // CI/사후 분석용 JSON 리포트 저장
  cy.writeFile('cypress/results/error-report.json', {
    generatedAt: new Date().toISOString(),
    totalCount: total,
    ...detectedErrors,
  });
});

export { detectedErrors };
