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
import "cypress-real-events/support";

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

  cy.wait(1000)
  cy.get('.ant-btn').click();  // 로그인 버튼 클릭
  cy.wait(1000)

  // 중복 로그인 처리
  const login = '.ant-modal-footer > .ant-btn-primary';
  cy.get('body').then($body => {
    const $img = $body.find(login);

    if ($img.length > 0) {
      // 요소가 있을 때만 cy.get()으로 정식으로 가져와서 클릭
      cy.get(login).click();
    } else {
      cy.log('중복 로그인 상태 아님');
    }
  });
});

//로그인 동작 재사용(TTSC_STG)
Cypress.Commands.add('loginTTSC_STG', (username, password) => {
  cy.viewport(1440, 900);  // 화면 크기 설정
  cy.clearCookies();
  cy.clearLocalStorage();
  cy.clearAllSessionStorage();
  baseUrl = "http://10.10.138.61:8080";
  cy.visit('http://10.10.138.61:8080/user/login');  // TTSC_STG 콘솔 접속
  // baseUrl = "https://stg-ttsc.incacube.com";
  // cy.visit('https://stg-ttsc.incacube.com/user/login');  // TTSC_STG 콘솔 접속
  // baseUrl = "http://10.10.138.242:8080";
  // cy.visit('http://10.10.138.242:8080');  // TTSC_STG 콘솔 접속
  cy.wait(1000)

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
  cy.wait(1000)

  // 중복 로그인 처리
  const login = '.ant-modal-footer > .ant-btn-primary';
  cy.get('body').then($body => {
    const $img = $body.find(login);

    if ($img.length > 0) {
      // 요소가 있을 때만 cy.get()으로 정식으로 가져와서 클릭
      cy.get(login).click();
    } else {
      cy.log('중복 로그인 상태 아님');
    }
  });
});

//로그인 동작 재사용(TTS_CC인증)
Cypress.Commands.add('loginTTS_CC', (username, password) => {
  cy.viewport(1440, 900);  // 화면 크기 설정
  cy.clearCookies();
  cy.clearLocalStorage();
  baseUrl = "https://10.10.138.237";
  cy.visit('https://10.10.138.237/user/login');  // TTS_CC 콘솔 접속
  // baseUrl = "https://192.168.4.140";
  // cy.visit('https://192.168.4.140/user/login');  // TTS_CC 콘솔 접속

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
  cy.wait(1000)

  // 중복 로그인 처리
  const login = '.ant-modal-footer > .ant-btn-primary';
  cy.get('body').then($body => {
    const $img = $body.find(login);

    if ($img.length > 0) {
      // 요소가 있을 때만 cy.get()으로 정식으로 가져와서 클릭
      cy.get(login).click();
    } else {
      cy.log('중복 로그인 상태 아님');
    }
  });
});

//로그인 동작 재사용(TUMS인증)
Cypress.Commands.add('loginTUMS', (username, password) => {
  cy.viewport(1440, 900);  // 화면 크기 설정
  cy.clearCookies();
  cy.clearLocalStorage();
  baseUrl = "https://192.168.4.141";
  cy.visit('https://192.168.4.141/user/login');  // TUMS 콘솔 접속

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
  cy.wait(1000)

  // 중복 로그인 처리
  const login = '.ant-modal-footer > .ant-btn-primary';
  cy.get('body').then($body => {
    const $img = $body.find(login);

    if ($img.length > 0) {
      // 요소가 있을 때만 cy.get()으로 정식으로 가져와서 클릭
      cy.get(login).click();
    } else {
      cy.log('중복 로그인 상태 아님');
    }
  });
});

Cypress.Commands.add("chooseVisit", (path) => {
  cy.visit(`${baseUrl}${path}`);
});

Cypress.Commands.add("selectAndValidateFilter", (filterDropdownSelector, filterOptionSelector, tableCheckText) => {
  // 필터 열기 및 옵션 선택
  cy.get(filterDropdownSelector).click();
  cy.openFilterDropdownByLabel(filterLabelRegex);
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

// .lic 확장자 파일 형태 (예: TACHYON_Total_Security.lic)
const LIC_FILE_REGEX = /^[\w.\-()]+\.lic$/i;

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

      // 1) 파일명(.exe/.dll/.sys/.bin/.ixd/.xlsx/.xls/.xlsm/.csv 등)
      if (FILE_NAME_REGEX.test(clean)) return false;

      // 2) AMD INF 계열
      if (clean.toLowerCase().includes(AMD_INF_FRAGMENT)) return false;

      // 3) NvContainer / NVDisplay.Container 계열
      if (NVCONTAINER_REGEX.test(clean)) return false;

      // 4) 악성코드 진단명
      if (MALWARE_NAME_REGEX.test(clean)) return false;

      // 5) IPv4 주소
      if (IPV4_REGEX.test(clean)) return false;

      // 6) 숫자 + 점만
      if (NUM_DOTS_ONLY.test(clean)) return false;

      // 7) 너무 짧으면 노이즈
      if (clean.length < 12) return false;

      // 8) UUID.zip
      if (UUID_ZIP_REGEX.test(clean)) return false;

      // 9) 사용자명.inca
      if (USER_INCA_REGEX.test(clean)) return false;

      // 10) yyyy-mm-dd.# 날짜 버전 패턴
      if (DATE_VERSION_REGEX.test(clean)) return false;

      // 11) .tmp 확장자
      if (TMP_FILE_REGEX.test(clean)) return false;

      // 12) .lic 파일 (예: TACHYON_Total_Security.lic)
      if (LIC_FILE_REGEX.test(clean)) return false;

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

Cypress.Commands.add('filltering', ({
  requiredSets,
  extraAllowed,
  selector = '.ant-pro-form-light-filter-container',
  failMessage = '필수 텍스트 세트 중 하나 이상이 포함되어야 합니다.',
}) => {

  cy.get(selector)
    .invoke('text')
    .then((text) => {

      // 텍스트 전체
      const fullText = text;

      // 1) 필수 + 예외 리스트 정리
      const allRequiredWords = requiredSets.flatMap(s => s.words);
      const allAllowed = [...allRequiredWords, ...extraAllowed];

      // ================================
      // A. 필수 세트(ko/en/jp/cn) 중 "하나 이상"의 모든 단어가 포함되는지 검사
      // ================================
      const hasValidSet = requiredSets.some(set =>
        set.words.every(word => fullText.includes(word))
      );

      expect(
        hasValidSet,
        failMessage
      ).to.be.true;


      // ================================
      // B. ❗ 필수 텍스트가 중복되면 에러
      // ================================
      requiredSets.forEach(set => {
        set.words.forEach(word => {
          const count = (fullText.match(new RegExp(word, 'g')) || []).length;

          expect(
            count,
            `필수 텍스트 "${word}" 가 ${count}번 발견됨 — 중복은 허용되지 않습니다.`
          ).to.be.lte(1);     // 0 또는 1만 허용
        });
      });


      // ================================
      // C. 허용된 단어 외의 문자열이 남아있는지 검사
      // ================================
      const allowedPattern = new RegExp(allAllowed.join('|'), 'g');

      // 허용된 단어 제거
      let stripped = fullText.replace(allowedPattern, '');

      // 공백/숫자/특수문자 제거
      stripped = stripped.replace(/[\s0-9:\/\-.,|()\[\]]/g, '');

      // 🔥 1글자 이하는 노이즈로 무시
      if (stripped.length <= 1) {
        cy.log(`무시 가능한 잔여 텍스트(1글자 이하): "${stripped}"`);
        return;
      }

      expect(
        stripped,
        `허용되지 않은 텍스트가 포함되어 있습니다: "${stripped}"`
      ).to.eq('');
    });
});

// 날짜 + 언어별 필수 텍스트 세트 자동 생성 함수
const buildRequiredSetsFn = () => {
  const end = new Date();
  const start = new Date();
  start.setDate(end.getDate() - 7);

  const fmt = (d) => d.toISOString().substring(0, 10);
  const s = fmt(start);
  const e = fmt(end);

  return [
    { lang: 'ko', words: [`요청일자: ${s} ~ ${e}`] },
    { lang: 'en', words: [`Request Date: ${s} ~ ${e}`] },
    { lang: 'jp', words: [`リクエスト日付: ${s} ~ ${e}`] },
    { lang: 'cn', words: [`请求日期: ${s} ~ ${e}`] },
  ];
};

// 🌟 Cypress 커스텀 명령으로 등록 → 테스트 파일에서 import 없이 사용 가능
Cypress.Commands.add('buildRequiredSets', () => {
  return buildRequiredSetsFn();
});

// 1) 헤더 텍스트(정규식)로 컬럼 인덱스 찾기
Cypress.Commands.add('getColumnIndexByHeader', (headerRegex) => {
  return cy.contains('th', headerRegex).invoke('index');
});

// 2) 특정 컬럼의 모든 셀 텍스트 수집
Cypress.Commands.add('getAllColumnTextsInTable', (colIdx, labelForMsg) => {
  return cy.get('tbody tr').then(($rows) => {
    if ($rows.length === 0) {
      return [];
    }

    const values = [...$rows]
      .map((row) => {
        const cell = row.querySelectorAll('td')[colIdx];
        return (cell?.innerText || '').trim();
      })
      .filter(Boolean);

    return values;
  });
});

// 3) 컬럼 기준 랜덤 선택 → 검색 → 결과 검증(부분 포함)
Cypress.Commands.add('searchAndAssertContainsInTableColumn', (opts) => {
  const {
    headerRegex,
    label,
    dropdownSelector,
    inputSelector,
    submitSelector,
    waitMs = 1000,
    timeout = 10000,
    pickTransform = (v) => v,
  } = opts;

  return cy.getColumnIndexByHeader(headerRegex).then((colIdx) => {
    return cy.getAllColumnTextsInTable(colIdx, label).then((values) => {
      const validValues = values.filter(v => v && v.trim() !== '-');

      // 유효한 값이 없으면 로그만 남기고 종료
      if (!validValues.length) {
        cy.log(`${label}에서 유효한 값이 없어 테스트를 건너뜁니다.`);
        return;
      }

      const pickedRaw = Cypress._.sample(validValues);
      const picked = pickTransform(pickedRaw);

      expect(picked, `랜덤 선택된 ${label}`)
        .to.be.a('string')
        .and.not.be.empty;

      cy.get(dropdownSelector).click();
      cy.get(inputSelector).should('be.visible').clear().type(picked);

      cy.get(submitSelector, { timeout })
        .filter(':visible')
        .should('have.length.greaterThan', 0)
        .first()
        .click();
      cy.wait(2000)
      cy.wait(waitMs);

      cy.get(`.ant-table-body tbody tr td:nth-child(${colIdx + 1})`, { timeout }).then(($tds) => {
        const texts = [...$tds]
          .map((el) => el.innerText.trim())
          .filter(Boolean);

        if (!texts.length) {
          cy.log(`검색 후 ${label} 결과가 없습니다.`);
          return;
        }

        texts.forEach((text) => {
          expect(
            text,
            `${label} "${text}" 이(가) 검색어 "${picked}" 을(를) 포함`
          ).to.include(picked);
        });
      });
    });
  });
});

// 입력값 유효성 검증
Cypress.Commands.add('validateInputField', ({
  inputSelector,
  value = '',
  clickSelector,
  expectedMessage,
  shouldExist = true,
}) => {

  cy.get(inputSelector).filter(':visible').first().should('exist').click({ force: true }).clear();

  if (value !== '') {
    cy.get(inputSelector).type(value, { force: true });
  } else {
    // 빈값 검증할때 이렇게 해야됨
    cy.get(inputSelector).type('a', { force: true }).clear().blur({ force: true });
  }

  // 버튼 클릭 (validation 강제 트리거)
  if (clickSelector) {
    cy.get('body').then(($body) => {
      const $btn = $body.find(clickSelector).filter(':visible').first();

      if ($btn.length && !$btn.is(':disabled') && !$btn.hasClass('ant-btn-disabled')) {
        cy.wrap($btn).click({ force: true });
      }
    });
  }

  if (expectedMessage) {
    const messages = Array.isArray(expectedMessage)
      ? expectedMessage
      : [expectedMessage];

    cy.get(inputSelector).filter(':visible').first().closest('.ant-form-item').should('be.visible').then(($item) => {
      const text = $item.text();
      const found = messages.some(msg => text.includes(msg));

      expect(
        found,
        `value="${value}" / expectedMessages=[${messages.join(' | ')}]`
      ).to.equal(shouldExist);
    });
  }
});

// 요소 있으면 클릭 함수
Cypress.Commands.add('clickIfExists', (selector, onFound, emptyMessage = '대상 요소 없음') => {
  cy.get('body').then(($body) => {
    const $el = $body.find(selector).filter(':visible');

    if ($el.length > 0) {
      cy.wrap($el.first()).click({ force: true });
      onFound();
    } else {
      cy.log(emptyMessage);
    }
  });
});

// 페이지 전환 안정화 함수
Cypress.Commands.add('waitForPageReady', (options = {}) => {
  const {
    urlIncludes,
    readySelector,
    notExistSelector = '.ant-spin-spinning',
    timeout = 20000,
  } = options;

  if (urlIncludes) {
    cy.location('pathname', { timeout }).should('include', urlIncludes);
  }

  if (notExistSelector) {
    cy.get('body', { timeout }).then(($body) => {
      if ($body.find(notExistSelector).length > 0) {
        cy.get(notExistSelector, { timeout }).should('not.exist');
      }
    });
  }

  if (readySelector) {
    cy.get(readySelector, { timeout }).should('be.visible');
  }
});

Cypress.Commands.add('closeModalAndWait', (options = {}) => {
  const {
    closeSelector = '.ant-modal-close-x',
    timeout = 10000,
  } = options;

  // 닫기 버튼 클릭만 수행
  cy.get(closeSelector, { timeout })
    .filter(':visible')
    .first()
    .should('exist')
    .click({ force: true });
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