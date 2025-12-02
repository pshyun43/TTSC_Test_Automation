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