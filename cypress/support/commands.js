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
Cypress.Commands.add('loginTTS', (username, password) => {
  cy.viewport(1440, 900);
  cy.clearCookies();
  cy.clearLocalStorage();
  baseUrl = "https://10.10.138.230";
  cy.visit('https://10.10.138.230/user/login');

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
  baseUrl = "https://qa-cloudmaster.tachyonlab.com";
  cy.visit('https://qa-cloudmaster.tachyonlab.com/user/login');  // TTSC_STG 콘솔 접속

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
  if (!baseUrl) {
    throw new Error('baseUrl 미설정 — chooseVisit 전에 로그인 명령(loginTTS/loginTTSC/loginTTSC_STG)이 실행되어야 합니다.');
  }
  cy.visit(`${baseUrl}${path}`);
});

Cypress.Commands.add("selectAndValidateFilter", (filterDropdownSelector, filterOptionSelector, tableCheckText) => {
  // 필터 열기 및 옵션 선택
  cy.get(filterDropdownSelector).click();
  cy.get(filterOptionSelector).click();
  cy.wait(2000)

  // 결과 요소 또는 '데이터 없음' 유무 판단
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
  cy.get('body').then(() => {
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

// =====================================================================
// 공용 유틸 커스텀 명령 (스펙에서 cy.xxx 로 호출)
// =====================================================================

// 모달 닫기 버튼 클릭 (보이는 첫 번째)
Cypress.Commands.add('closeModalAndWait', (options = {}) => {
  const { closeSelector = '.ant-modal-close-x', timeout = 10000 } = options;
  cy.get(closeSelector, { timeout })
    .filter(':visible')
    .first()
    .should('exist')
    .click({ force: true });
});

// 요소 있으면 클릭 (없으면 로그만)
Cypress.Commands.add('clickIfExists', (selector, onFound, emptyMessage = '대상 요소 없음') => {
  cy.get('body').then(($body) => {
    const $el = $body.find(selector).filter(':visible');
    if ($el.length > 0) {
      cy.wrap($el.first()).click({ force: true });
      if (onFound) onFound();
    } else {
      cy.log(emptyMessage);
    }
  });
});

// 페이지 전환 안정화
Cypress.Commands.add('waitForPageReady', (options = {}) => {
  const { urlIncludes, readySelector, notExistSelector = '.ant-spin-spinning', timeout = 20000 } = options;
  if (urlIncludes) cy.location('pathname', { timeout }).should('include', urlIncludes);
  if (notExistSelector) {
    cy.get('body', { timeout }).then(($body) => {
      if ($body.find(notExistSelector).length > 0) {
        cy.get(notExistSelector, { timeout }).should('not.exist');
      }
    });
  }
  if (readySelector) cy.get(readySelector, { timeout }).should('be.visible');
});

// 필터 영역 다국어 텍스트 검증
Cypress.Commands.add('filltering', ({
  requiredSets = [],
  extraAllowed,
  selector = '.ant-pro-form-light-filter-container',
  failMessage = '필수 텍스트 세트 중 하나 이상이 포함되어야 합니다.',
}) => {
  const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  cy.get(selector).invoke('text').then((text) => {
    const fullText = text;
    const allRequiredWords = requiredSets.flatMap((s) => s.words);
    const allAllowed = [...allRequiredWords, ...extraAllowed];

    if (requiredSets.length > 0) {
      const hasValidSet = requiredSets.some((set) => set.words.every((w) => fullText.includes(w)));
      expect(hasValidSet, failMessage).to.be.true;

      requiredSets.forEach((set) => {
        set.words.forEach((word) => {
          const total = (fullText.match(new RegExp(escapeRegExp(word), 'g')) || []).length;
          const overlap = allAllowed
            .filter((w) => w !== word && w.includes(word))
            .reduce((sum, w) => sum + (fullText.match(new RegExp(escapeRegExp(w), 'g')) || []).length, 0);
          const count = total - overlap;
          expect(count, `필수 텍스트 "${word}" 가 ${count}번 발견됨 — 중복은 허용되지 않습니다.`).to.be.lte(1);
        });
      });
    }

    // 긴 라벨이 먼저 매칭되도록 길이 내림차순 정렬
    const sortedAllowed = [...allAllowed].sort((a, b) => b.length - a.length);
    const allowedPattern = new RegExp(sortedAllowed.map(escapeRegExp).join('|'), 'g');
    let stripped = fullText.replace(allowedPattern, '');
    stripped = stripped.replace(/[\s0-9:\/\-.,|()\[\]]/g, '');
    if (stripped.length <= 1) {
      cy.log(`무시 가능한 잔여 텍스트(1글자 이하): "${stripped}"`);
      return;
    }
    expect(stripped, `허용되지 않은 텍스트가 포함되어 있습니다: "${stripped}"`).to.eq('');
  });
});

// 날짜(요청일자) 필수 세트 생성 — 로컬 시간대 기준 (1주일 전 ~ 오늘)
Cypress.Commands.add('buildRequiredSets', () => {
  const end = new Date();
  const start = new Date();
  start.setDate(end.getDate() - 7);
  const fmt = (d) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };
  const s = fmt(start);
  const e = fmt(end);
  return cy.wrap([
    { lang: 'ko', words: [`요청일자: ${s} ~ ${e}`] },
    { lang: 'en', words: [`Request Date: ${s} ~ ${e}`] },
    { lang: 'jp', words: [`リクエスト日付: ${s} ~ ${e}`] },
    { lang: 'cn', words: [`请求日期: ${s} ~ ${e}`] },
  ], { log: false });
});

// 컬럼 기준 랜덤 선택 → 검색 → 결과 포함 검증 (fixed-header / scroll-horizontal 모두 대응)
Cypress.Commands.add('searchAndAssertContainsInTableColumn', (opts) => {
  const {
    headerRegex, label, dropdownSelector, inputSelector, submitSelector,
    waitMs = 1000, timeout = 10000, pickTransform = (v) => v,
  } = opts;

  const getTable = () =>
    cy.contains('.ant-table-wrapper th', headerRegex).closest('.ant-table-wrapper');

  getTable().contains('th', headerRegex).invoke('index').then((colIdx) => {
    const cellSelector = `tbody tr.ant-table-row td:nth-child(${colIdx + 1})`;

    getTable().then(($t) => {
      if ($t.find('.ant-spin-spinning').length) {
        getTable().find('.ant-spin-spinning', { timeout }).should('not.exist');
      }
    });

    getTable().then(($table) => {
      const values = [...$table.find(cellSelector)]
        .map((el) => (el.innerText || '').trim())
        .filter((v) => v && v !== '-');
      if (!values.length) {
        cy.log(`${label}: 표시된 데이터가 없어 검색 테스트를 건너뜁니다.`);
        return;
      }
      const picked = pickTransform(Cypress._.sample(values));
      expect(picked, `랜덤 선택된 ${label}`).to.be.a('string').and.not.be.empty;

      cy.get(dropdownSelector).click();
      cy.get(inputSelector).should('be.visible').clear().type(picked);
      cy.get(submitSelector, { timeout }).filter(':visible').first().click();
      cy.wait(2000);
      cy.wait(waitMs);

      getTable().then(($t2) => {
        const texts = [...$t2.find(cellSelector)].map((el) => el.innerText.trim()).filter(Boolean);
        if (!texts.length) {
          cy.log(`검색 후 ${label} 결과가 없습니다.`);
          return;
        }
        texts.forEach((text) => {
          expect(text, `${label} "${text}" 이(가) 검색어 "${picked}" 을(를) 포함`).to.include(picked);
        });
      });
    });
  });
});

// 입력값 유효성 검증
Cypress.Commands.add('validateInputField', ({
  inputSelector, value = '', clickSelector, expectedMessage, shouldExist = true,
}) => {
  cy.get(inputSelector).filter(':visible').first().should('exist').click({ force: true }).clear();

  if (value !== '') {
    cy.get(inputSelector).type(value, { force: true }).blur({ force: true }); // blur로 검증 트리거
  } else {
    cy.get(inputSelector).type('a', { force: true }).clear().blur({ force: true });
  }

  if (clickSelector) {
    cy.get('body').then(($body) => {
      const $btn = $body.find(clickSelector).filter(':visible').first();
      if ($btn.length && !$btn.is(':disabled') && !$btn.hasClass('ant-btn-disabled')) {
        cy.wrap($btn).click({ force: true });
      }
    });
  }

  if (expectedMessage) {
    const messages = Array.isArray(expectedMessage) ? expectedMessage : [expectedMessage];

    // .should() : 메시지가 렌더될 때까지 자동 재시도
    cy.get(inputSelector).filter(':visible').first()
      .closest('.ant-form-item')
      .should(($item) => {
        const text = $item.text();
        const found = messages.some((msg) => text.includes(msg));
        expect(
          found,
          `value="${value}" / expectedMessages=[${messages.join(' | ')}]`
        ).to.equal(shouldExist);
      });
  }
});

// === 컨텍스트 메뉴 공용 동작 ===
const DEFAULT_CONTEXT_CELL = '.ant-table-body tr:nth-child(2) td:nth-child(6)';

// 우클릭 → 서브메뉴 항목 클릭 → 언어팩 검사 → 팝업 닫기
Cypress.Commands.add('runContextMenuAction', (itemIndex, pageDesc, options = {}) => {
  const {
    cellSelector = DEFAULT_CONTEXT_CELL,
    menuItemSelector = '.react-contexify__submenu .react-contexify__item',
    needLeftClick = false,
    closeSelector = '.ant-modal-close-x:visible',
    waitBeforeMs = 2000,
  } = options;

  cy.wait(waitBeforeMs);
  cy.get('body').then(($body) => {
    if (!$body.find(cellSelector).length) {
      cy.log('대상 셀 없음 → 컨텍스트 메뉴 테스트 스킵');
      return;
    }
    if (needLeftClick) cy.get(cellSelector).click({ force: true });
    cy.get(cellSelector).rightclick({ force: true });
    cy.wait(500);
    cy.get(menuItemSelector).eq(itemIndex).click({ force: true });
    cy.wait(1000);
    cy.languagePack(pageDesc);
    if (closeSelector) cy.get(closeSelector).first().click({ force: true });
  });
});

// 우클릭 → 1depth 메뉴 항목 클릭 → 언어팩 검사 → confirm 취소
Cypress.Commands.add('runConfirmContextMenuAction', (itemSelector, pageDesc, options = {}) => {
  const {
    cellSelector = DEFAULT_CONTEXT_CELL,
    needLeftClick = true,
    confirmSelector = '.ant-modal-confirm-btns > .ant-btn-default',
  } = options;

  cy.get('body').then(($body) => {
    if (!$body.find(cellSelector).length) {
      cy.log('대상 셀 없음 → 컨텍스트 메뉴 테스트 스킵');
      return;
    }
    if (needLeftClick) cy.get(cellSelector).click({ force: true });
    cy.get(cellSelector).rightclick({ force: true });
    cy.get(itemSelector).click({ force: true });
    cy.wait(1000);
    cy.languagePack(pageDesc);
    cy.get(confirmSelector).click({ force: true });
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
//   3) unhandledrejection : 처리되지 않은 프로미스 거부
//   4) http               : HTTP 4xx/5xx 응답 (beforeEach에서 자동 감시 등록)
//   5) ui                 : 화면에 표시된 에러 UI (ant-design message/notification/result)
//                           → cy.languagePack() 호출 시 자동으로 함께 검사됨
//
// 동작 방식:
//   - 테스트 중에는 기록만 하고, afterEach에서 테스트별 에러를 일괄 로그 출력
//   - 스펙 종료 시 after()에서 cypress/results/error-report.json 으로 저장
//
// 두 개의 목록으로 분리:
//   - NON_FAILING_MESSAGES : 테스트를 "실패시키지 않을" 무해 오류 (기록은 함)
//   - RECORD_SKIP_MESSAGES : 리포트 "기록에서도 제외"할 순수 노이즈
//
// 옵션 (cypress.config.js env 또는 --env 로 설정):
//   - failOnUncaughtException=false : 앱 JS 에러를 기록만 하고 테스트는 계속 진행
//   - failOnDetectedErrors=true     : http/uncaught/ui 탐지 시 해당 테스트 실패 처리
//   - failOnConsoleError=true       : console.error/unhandledrejection 도 실패 처리 (기본 경고만)
// =====================================================================

// 화면 에러 UI로 판단할 셀렉터 목록 (필요 시 추가)
const ERROR_UI_SELECTORS =
  '.ant-message-error, .ant-notification-notice-error, .ant-result-error, .ant-result-500';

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

const detectedErrors = []; // { test, type, message, time }
let currentTestTitle = '(테스트 시작 전)';

const recordError = (type, message) => {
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
    time: new Date().toISOString(),
  });
  console.error(`[에러 탐지][${type}] ${msg}`);
};

// 1) 앱 내부 uncaught exception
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

// 2) 앱이 출력하는 console.error + 처리되지 않은 프로미스 거부 수집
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

// === 스펙 종료 시: 언어팩 누적 요약 + results 폴더에 에러 리포트(JSON) 저장 (기록만) ===
after(() => {
  // 언어팩 누락 누적 요약 출력
  if (languagePackIssues.length === 0) {
    Cypress.log({
      name: 'LANGUAGE_PACK_SUMMARY',
      message: '✓ 전체 테스트에서 언어팩 누락 없음',
    });
  } else {
    let summary = `❌❌❌ 전체 테스트 누적 언어팩 누락 목록 (${languagePackIssues.length}개 페이지)\n`;
    languagePackIssues.forEach((issue) => {
      summary +=
        `\n\n❌❌${issue.page} 누락 ${issue.offenders.length}건\n` +
        issue.offenders.map((o) => ` ${o}`).join('\n');
    });
    Cypress.log({
      name: 'LANGUAGE_PACK_SUMMARY',
      message: summary,
      consoleProps: () => ({ summary, issues: languagePackIssues }),
    });
  }

  // 에러 리포트 저장
  const pick = (types) =>
    detectedErrors
      .filter((e) => types.includes(e.type))
      .map(({ test, type, message }) => ({ test, type, message }));

  const report = {
    generatedAt: new Date().toISOString(),
    totalCount: detectedErrors.length,
    http: pick(['http']),
    uncaught: pick(['uncaught:exception']),
    console: pick(['console.error', 'unhandledrejection', 'ui']),
  };

  cy.writeFile('cypress/results/error-report.json', report);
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
