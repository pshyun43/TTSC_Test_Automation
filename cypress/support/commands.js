// ***********************************************
// This example commands.js shows you how to
// create various custom commands and overwrite
// existing commands.
//
// For more comprehensive examples of custom
// commands please read more here:
// https://on.cypress.io/custom-commands
// ***********************************************
//
//
// -- This is a parent command --
// 반복적인 테스트 동작을 캡슐화하여 cy.명령어() 형식으로 쉽게 호출할 수 있도록 만드는 역할
import 'cypress-wait-until';

// Cypress에서 테스트 스킵 기능 활성화
require('cypress-skip-test');

// 다운로드 관련 명령어 추가
require('cypress-downloadfile/lib/downloadFileCommand');

let baseUrl = null;

//로그인 동작 재사용(TTS)
Cypress.Commands.add('login', (username, password) => {
  cy.viewport(1440, 900);  // 화면 크기 설정
  cy.clearCookies();
  cy.clearLocalStorage();
  cy.visit('https://10.10.138.230/user/login');  // TTS 콘솔 접속

  // username이 undefined이면 빈 문자열로 처리, 빈 문자열이면 필드를 클리어
  if (username === '' || username === undefined) {
    cy.get('#user_id').clear();
  } else {
    cy.get('#user_id').type(username);
  }

  // password가 undefined이면 빈 문자열로 처리, 빈 문자열이면 필드를 클리어
  if (password === '' || password === undefined) {
    cy.get('#password').clear();
  } else {
    cy.get('#password').type(password);
  }

  cy.get('.ant-btn').click();  // 로그인 버튼 클릭
});

//로그인 동작 재사용(TTSC)
Cypress.Commands.add('loginTTSC', (username, password) => {
  cy.viewport(1440, 900);  // 화면 크기 설정
  cy.clearCookies();
  cy.clearLocalStorage();
  baseUrl = "https://ttsc.incacube.com";
  cy.visit('https://ttsc.incacube.com/user/login');  // TTSC 콘솔 접속

  // username이 undefined이면 빈 문자열로 처리, 빈 문자열이면 필드를 클리어
  if (username === '' || username === undefined) {
    cy.get('#user_id').clear();
  } else {
    cy.get('#user_id').type(username);
  }

  // password가 undefined이면 빈 문자열로 처리, 빈 문자열이면 필드를 클리어
  if (password === '' || password === undefined) {
    cy.get('#password').clear();
  } else {
    cy.get('#password').type(password);
  }

  cy.get('.ant-btn').click();  // 로그인 버튼 클릭
});

//로그인 동작 재사용(TTSC_STG)
Cypress.Commands.add('loginTTSC_STG', (username, password) => {
  cy.viewport(1440, 900);  // 화면 크기 설정
  cy.clearCookies();
  cy.clearLocalStorage();
  baseUrl = "http://10.10.138.242:8080";
  cy.visit('http://10.10.138.242:8080/user/login');  // TTSC_STG 콘솔 접속

  // username이 undefined이면 빈 문자열로 처리, 빈 문자열이면 필드를 클리어
  if (username === '' || username === undefined) {
    cy.get('#user_id').clear();
  } else {
    cy.get('#user_id').type(username);
  }

  // password가 undefined이면 빈 문자열로 처리, 빈 문자열이면 필드를 클리어
  if (password === '' || password === undefined) {
    cy.get('#password').clear();
  } else {
    cy.get('#password').type(password);
  }
  cy.wait(1000)
  cy.get('.ant-btn').click();  // 로그인 버튼 클릭
});

Cypress.Commands.add("chooseVisit", (path) => {
  cy.visit(`${baseUrl}${path}`);
});

Cypress.Commands.add("selectAndValidateFilter", (filterDropdownSelector, filterOptionSelector, tableCheckText) => {
  // 필터 열기 및 옵션 선택
  cy.get(filterDropdownSelector).click();
  cy.get(filterOptionSelector).click();
  cy.wait(2000)

  // 걀과 요소 또는 '데이터 없음' 유무 판단
  cy.get('body').then(($body) => {
    const tableSelector = 'tbody.ant-table-tbody tr.ant-table-row.ant-table-row-level-0 td span.searchIconVisible';
    const emptySelector = '.ant-empty-description';

    const hasTableCells = $body.find(tableSelector).length > 0;
    const hasEmptyMessage = $body.find(emptySelector).length > 0;

    if (hasTableCells) {
      cy.get(tableSelector).then(($tableCells) => {
        const containsText = [...$tableCells].some(cell =>
          cell.innerText.trim().includes(tableCheckText)
        );

        if (containsText) {
          cy.log(`"${tableCheckText}"이 테이블에 존재합니다.`);
        } else {
          throw new Error(`테이블에 "${tableCheckText}"이 포함되어 있지 않습니다.`);
        }
      });
    } else if (hasEmptyMessage) {
      cy.get(emptySelector).invoke('text').then(text => {
        if (text.includes('데이터 없음')) {
          cy.log('필터링 결과 없음 -> "데이터 없음" 메시지 확인');
        } else {
          throw new Error('필터링 결과 없는데 "데이터 없음" 문구도 존재하지 않음');
        }
      });
    } else {
      throw new Error('테이블 셀도 없고 "데이터 없음" 메시지도 없음 - 비정상 상태');
    }
  });

  // 필터 해제
  cy.get(filterOptionSelector).click();
  cy.get(filterDropdownSelector).click();
});

// 로그인 후 쿠키 저장하기
Cypress.Commands.add('saveSession', () => {
  cy.visit('https://10.10.138.230');  // 로그인 페이지로 이동
  cy.get('#user_id').type('admin01');
  cy.get('#password').type('!Incasys0');
  cy.get('.ant-btn').click();  // 로그인 버튼 클릭

  // 로그인 후 쿠키 저장
  cy.getCookies().then((cookies) => {
    window.localStorage.setItem('userCookies', JSON.stringify(cookies));  // 쿠키를 localStorage에 저장
  });
});

// 쿠키를 불러와서 로그인 생략하기
Cypress.Commands.add('restoreSession', () => {
  cy.get('body').then((body) => {
    const cookies = JSON.parse(window.localStorage.getItem('userCookies')); // localStorage에서 쿠키 읽기
    if (cookies) {
      cookies.forEach((cookie) => {
        cy.setCookie(cookie.name, cookie.value);  // 쿠키 설정
      });
    }
  });
});

Cypress.Commands.add('loginSession', () => {
  cy.session('admin-login', () => {
    cy.visit('https://10.10.138.230');
    cy.get('#user_id').type('admin01');
    cy.get('#password').type('!Incasys0');
    cy.get('.ant-btn').click();
    cy.url().should('not.include', '/login'); // 로그인 성공 확인
  });
});

// 언어팩 누락 후보 패턴 (dot / underscore 기반 key들)
const I18N_LEAK_REGEX =
  /\b(?:[a-zA-Z0-9_-]+\.)+[a-zA-Z0-9_-]+|\b[a-zA-Z0-9]+(?:_[a-zA-Z0-9]+){2,}\b/g;

// 파일명(.exe/.dll/.sys/.bin/.ixd/.xlsx/.xls/.xlsm/.csv)
const FILE_NAME_REGEX =
  /^(?:[A-Za-z0-9_-]+\.)*[A-Za-z0-9_-]+\.(exe|dll|sys|bin|ixd|xlsx?|xlsm|csv)$/i;

// AMD INF 계열
const AMD_INF_FRAGMENT = '.inf_amd64_';

// NvContainer 계열
const NVCONTAINER_REGEX = /nvcontainer|nvdisplay\.container/i;

// 백도어/트로이/Variant.Applicat 계열 (앞에서 이미 쓰던 것들)
const MALWARE_NAME_REGEX =
  /^(Backdoor\.[A-Za-z0-9_.]+|Trojan\.[A-Za-z0-9_.]+|Variant\.Applicat\b)/i;

// UUID.zip 형태 (예: 3a79e653-2943-4a2b-a08f-15871efcaba7.zip)
const UUID_ZIP_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.zip$/i;

// 사용자명.inca 형태 (예: euncheol.inca)
const USER_INCA_REGEX = /^[A-Za-z0-9._-]+\.inca$/i;

// 날짜형 문자열 + 버전 번호 형태 (예: 2025-11-17.1)
const DATE_VERSION_REGEX = /^\d{4}-\d{2}-\d{2}\.\d+$/;

// .tmp 확장자 파일 형태 (예: EDGEMITMP_B46D6.tmp)
const TMP_FILE_REGEX = /\.tmp$/i;

const IPV4_REGEX = /^\d{1,3}(\.\d{1,3}){3}$/;
const NUM_DOTS_ONLY = /^[\d.]+$/;

const languagePackIssues = [];

Cypress.Commands.add('languagePack', (pageName = "현재 페이지") => {
  // 페이지 스캔 시 화면에 표시된 에러 UI도 함께 감지
  cy.checkUiErrors(pageName);

  return cy.document().then((doc) => {
    const text = doc.body.innerText;

    // 모든 후보 문자열 추출
    const matches = text.match(I18N_LEAK_REGEX) || [];

    const offenders = matches.filter(t => {
      const clean = t.trim();

      // 1) 파일명(.exe/.dll/.sys/.bin/.ixd/.xlsx/.xls/.xlsm/.csv, 이름 안에 . 포함)
      if (FILE_NAME_REGEX.test(clean)) return false;

      // 2) AMD INF 계열 (...inf_amd64_...)
      if (clean.toLowerCase().includes(AMD_INF_FRAGMENT)) return false;

      // 3) NvContainer / NVDisplay.Container 계열
      if (NVCONTAINER_REGEX.test(clean)) return false;

      // 4) 악성코드 진단명 (Backdoor.*, Trojan.*, Variant.Applicat*)
      if (MALWARE_NAME_REGEX.test(clean)) return false;

      // 5) IPv4 주소
      if (IPV4_REGEX.test(clean)) return false;

      // 6) 숫자+점만
      if (NUM_DOTS_ONLY.test(clean)) return false;

      // 7) 너무 짧으면 노이즈로 간주
      if (clean.length < 12) return false;

      // 8) UUID.zip 형태 (예: 3a79e653-2943-4a2b-a08f-15871efcaba7.zip)
      if (UUID_ZIP_REGEX.test(clean)) return false;     // UUID.zip 파일

      // 9) 사용자명.inca 형태 (예: euncheol.inca)
      if (USER_INCA_REGEX.test(clean)) return false;    // user.inca 파일

      // 10) 2025-11-17.1 같은 날짜 + 버전
      if (DATE_VERSION_REGEX.test(clean)) return false; 

      // 11) EDGEMITMP_B46D6.tmp 같은 .tmp 확장자
      if (TMP_FILE_REGEX.test(clean)) return false;


      return true;
    });

    if (offenders.length > 0) {

      // 테스트 파일 종료 후 일괄 출력할 수 있도록 PUSH
      languagePackIssues.push({
        page: `[${pageName}]`,
        offenders
      });

      // 로그 출력 (테스트는 실패)
      Cypress.log({
        name: `[${pageName}]`,
        message: `❌❌❌ 언어팩 처리 누락 발견 — ${offenders.length}건\n` +
          offenders.map(o => `- ${o}`).join("\n"),
        consoleProps: () => ({
          count: offenders.length,
          offenders
        })
      });

      // ===테스트 실패 발생 ===
      //throw new Error(`언어팩 처리 누락 ${offenders.length}건 발견 : ${offenders.join(', ')}`);
    }

  });
});

Cypress.Commands.add('getLanguagePackIssues', () => {
  return languagePackIssues;
});

// =====================================================================
// 에러 탐지 (Error Detection)
//
// 수집 항목:
//   1) uncaught:exception : 테스트 대상 앱 내부에서 발생한 JS 런타임 에러
//   2) console.error      : 앱이 브라우저 콘솔에 출력한 에러
//   3) http               : HTTP 4xx/5xx 응답 (beforeEach에서 자동 감시 등록)
//   4) ui                 : 화면에 표시된 에러 UI (ant-design message/notification/result)
//                           → cy.languagePack() 호출 시 자동으로 함께 검사됨
//
// 동작 방식:
//   - 테스트 중에는 기록만 하고, afterEach에서 테스트별 에러를 일괄 로그 출력
//   - 스펙 파일의 after()에서 cy.getDetectedErrors()로 전체 누적 목록 출력 가능
//
// 옵션 (cypress.config.js env 또는 --env 로 설정):
//   - failOnUncaughtException=false : 앱 JS 에러를 기록만 하고 테스트는 계속 진행
//                                     (기본값: Cypress 기본 동작 = 테스트 실패)
//   - failOnDetectedErrors=true     : 탐지된 에러가 1건이라도 있으면 해당 테스트 실패 처리
//                                     (기본값: 기록/로그만 남김)
// =====================================================================

// 화면 에러 UI로 판단할 셀렉터 목록 (필요 시 추가)
const ERROR_UI_SELECTORS =
  '.ant-message-error, .ant-notification-notice-error, .ant-result-error, .ant-result-500';

const detectedErrors = []; // { test, type, message, time }
let currentTestTitle = '(테스트 시작 전)';

const recordError = (type, message) => {
  const msg = String(message).slice(0, 500); // 너무 긴 메시지는 잘라서 기록

  // 같은 테스트 내 동일 에러 중복 기록 방지
  const duplicated = detectedErrors.some(
    (e) => e.test === currentTestTitle && e.type === type && e.message === msg
  );
  if (duplicated) return;

  detectedErrors.push({
    test: currentTestTitle,
    type,
    message: msg,
    time: new Date().toISOString(),
  });
  console.error(`[에러 탐지][${type}] ${msg}`);
};

// 1) 앱 내부 uncaught exception 기록
Cypress.on('uncaught:exception', (err) => {
  recordError('uncaught:exception', err.message);

  // failOnUncaughtException=false 면 기록만 하고 테스트는 계속 진행
  if (Cypress.env('failOnUncaughtException') === false) {
    return false;
  }
  // 기본값: Cypress 기본 동작 유지 (테스트 실패)
});

// 2) 앱이 출력하는 console.error 수집
Cypress.on('window:before:load', (win) => {
  const originalError = win.console.error;
  win.console.error = (...args) => {
    recordError(
      'console.error',
      args.map((a) => (a instanceof Error ? a.message : String(a))).join(' ')
    );
    originalError.apply(win.console, args);
  };
});

// 3) HTTP 4xx/5xx 응답 감시 (intercept는 테스트마다 초기화되므로 beforeEach에서 등록해야 함)
Cypress.Commands.add('monitorHttpErrors', () => {
  cy.intercept({ url: '**', middleware: true }, (req) => {
    req.on('response', (res) => {
      if (res.statusCode >= 400) {
        recordError('http', `[HTTP ${res.statusCode}] ${req.method} ${req.url}`);
      }
    });
  });
});

// 4) 화면에 표시된 에러 UI 감지 (languagePack에서 자동 호출, 단독 호출도 가능)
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

// === 전역 훅: 모든 테스트에 에러 감시 자동 적용 ===
beforeEach(function () {
  currentTestTitle = this.currentTest.title;
  cy.monitorHttpErrors();
});

afterEach(function () {
  const errors = detectedErrors.filter((e) => e.test === this.currentTest.title);
  if (errors.length === 0) return;

  Cypress.log({
    name: 'ERROR_DETECTION',
    message:
      `⚠ [${this.currentTest.title}] 탐지된 에러 ${errors.length}건\n` +
      errors.map((e) => `- (${e.type}) ${e.message}`).join('\n'),
    consoleProps: () => ({ errors }),
  });

  // 옵션이 켜져 있으면 에러 탐지 시 테스트 실패 처리
  if (Cypress.env('failOnDetectedErrors') && this.currentTest.state !== 'failed') {
    throw new Error(
      `에러 탐지 ${errors.length}건: ` +
      errors.map((e) => `(${e.type}) ${e.message}`).join(' / ')
    );
  }
});

//
//
// -- This is a child command --
// Cypress.Commands.add('drag', { prevSubject: 'element'}, (subject, options) => { ... })
//
//
// -- This is a dual command --
// Cypress.Commands.add('dismiss', { prevSubject: 'optional'}, (subject, options) => { ... })
//
//
// -- This will overwrite an existing command --
// Cypress.Commands.overwrite('visit', (originalFn, url, options) => { ... })