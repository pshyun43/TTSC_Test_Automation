// ***********************************************
// 커스텀 명령어 모음 (supportFile)
//
// 구성:
//   1. 로그인 명령 (환경별 설정 통합)
//   2. 페이지 이동/안정화 유틸
//   3. 언어팩 누락 검사
//   4. 필터/테이블 검증
//   5. 입력값 유효성 검증
//   6. 컨텍스트 메뉴 공용 동작
//
// 전역 에러 탐지(HTTP 4xx/5xx, JS 예외, 콘솔 에러)는
// ./errorDetection.js 에서 모든 스펙에 자동 적용된다.
// ***********************************************
import 'cypress-wait-until';
import 'cypress-real-events/support';
import './errorDetection';

// Cypress에서 테스트 스킵 기능 활성화
require('cypress-skip-test');

// 다운로드 관련 명령어 추가
require('cypress-downloadfile/lib/downloadFileCommand');

// =====================================================================
// 1. 로그인
// =====================================================================

// 환경별 접속 정보. 다른 서버로 전환할 때는 baseUrl만 바꾸면 된다.
const LOGIN_ENVIRONMENTS = {
  TTS: {
    baseUrl: 'https://10.10.138.230',
    handleDuplicateLogin: false,
  },
  TTSC: {
    baseUrl: 'https://ttsc.incacube.com',
    handleDuplicateLogin: true,
  },
  TTSC_STG: {
    baseUrl: 'http://10.10.138.61:8080',
    // baseUrl: 'https://stg-ttsc.incacube.com',
    // baseUrl: 'http://10.10.138.242:8080',
    handleDuplicateLogin: true,
    clearSessionStorage: true,
    waitBeforeType: 1000,
  },
  TTS_CC: {
    baseUrl: 'https://10.10.138.237',
    // baseUrl: 'https://192.168.4.140',
    handleDuplicateLogin: true,
  },
  TUMS: {
    baseUrl: 'https://192.168.4.141',
    handleDuplicateLogin: true,
  },
};

// 마지막으로 로그인한 환경의 baseUrl (chooseVisit에서 사용)
let baseUrl = null;

// 값이 있으면 입력, 없으면(undefined/'') 필드 클리어
const typeOrClear = (selector, value) => {
  if (value === '' || value === undefined) {
    cy.get(selector).clear();
  } else {
    cy.get(selector).type(value);
  }
};

// 중복 로그인 확인 팝업이 떠 있으면 [확인] 클릭
const dismissDuplicateLoginModal = () => {
  const confirmButton = '.ant-modal-footer > .ant-btn-primary';

  cy.get('body').then(($body) => {
    if ($body.find(confirmButton).length > 0) {
      cy.get(confirmButton).click();
    } else {
      cy.log('중복 로그인 상태 아님');
    }
  });
};

// 공통 로그인 절차
// 비밀번호 만료 팝업은 예외 처리하지 않았으므로, 뜨면 수동으로 비밀번호 변경 후 진행
const performLogin = (envKey, username, password) => {
  const env = LOGIN_ENVIRONMENTS[envKey];
  if (!env) {
    throw new Error(`알 수 없는 로그인 환경: ${envKey}`);
  }

  cy.viewport(1440, 900);
  cy.clearCookies();
  cy.clearLocalStorage();
  if (env.clearSessionStorage) {
    cy.clearAllSessionStorage();
  }

  baseUrl = env.baseUrl;
  cy.visit(`${env.baseUrl}/user/login`);

  if (env.waitBeforeType) {
    cy.wait(env.waitBeforeType);
  }

  typeOrClear('#user_id', username);
  typeOrClear('#password', password);

  if (env.handleDuplicateLogin) {
    cy.wait(1000);
    cy.get('.ant-btn').click(); // 로그인 버튼 클릭
    cy.wait(1000);
    dismissDuplicateLoginModal();
  } else {
    cy.get('.ant-btn').click(); // 로그인 버튼 클릭
  }
};

Cypress.Commands.add('login', (username, password) => performLogin('TTS', username, password));
Cypress.Commands.add('loginTTSC', (username, password) => performLogin('TTSC', username, password));
Cypress.Commands.add('loginTTSC_STG', (username, password) => performLogin('TTSC_STG', username, password));
Cypress.Commands.add('loginTTS_CC', (username, password) => performLogin('TTS_CC', username, password));
Cypress.Commands.add('loginTUMS', (username, password) => performLogin('TUMS', username, password));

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
// 2. 페이지 이동/안정화
// =====================================================================

// 마지막 로그인 환경 기준으로 경로 이동
Cypress.Commands.add('chooseVisit', (path) => {
  if (!baseUrl) {
    throw new Error('chooseVisit 호출 전에 로그인 명령(loginTTSC 등)이 먼저 실행되어야 합니다.');
  }
  cy.visit(`${baseUrl}${path}`);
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

// =====================================================================
// 3. 언어팩 누락 검사
// =====================================================================

// 언어팩 누락 후보 패턴 (dot / underscore 기반 key들)
const I18N_LEAK_REGEX =
  /\b(?:[a-zA-Z0-9_-]+\.)+[a-zA-Z0-9_-]+|\b[a-zA-Z0-9]+(?:_[a-zA-Z0-9]+){2,}\b/g;

// 언어팩 누락이 아닌 것으로 판단하는 예외 규칙들.
// 새 예외가 필요하면 여기에 {name, test} 한 줄만 추가하면 된다.
const I18N_EXCLUSION_RULES = [
  {
    name: '파일명(.exe/.dll/.sys/.bin/.ixd/.xlsx/.xls/.xlsm/.csv)',
    test: (s) => /^(?:[A-Za-z0-9_-]+\.)*[A-Za-z0-9_-]+\.(exe|dll|sys|bin|ixd|xlsx?|xlsm|csv)$/i.test(s),
  },
  {
    name: 'AMD INF 계열',
    test: (s) => s.toLowerCase().includes('.inf_amd64_'),
  },
  {
    name: 'NvContainer / NVDisplay.Container 계열',
    test: (s) => /nvcontainer|nvdisplay\.container/i.test(s),
  },
  {
    name: '악성코드 진단명 (Backdoor/Trojan/Variant.Applicat)',
    test: (s) => /^(Backdoor\.[A-Za-z0-9_.]+|Trojan\.[A-Za-z0-9_.]+|Variant\.Applicat\b)/i.test(s),
  },
  {
    name: 'IPv4 주소',
    test: (s) => /^\d{1,3}(\.\d{1,3}){3}$/.test(s),
  },
  {
    name: '숫자와 점만',
    test: (s) => /^[\d.]+$/.test(s),
  },
  {
    name: '12자 미만 노이즈',
    test: (s) => s.length < 12,
  },
  {
    name: 'UUID.zip (예: 3a79e653-....zip)',
    test: (s) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.zip$/i.test(s),
  },
  {
    name: '사용자명.inca (예: euncheol.inca)',
    test: (s) => /^[A-Za-z0-9._-]+\.inca$/i.test(s),
  },
  {
    name: '날짜형 버전 (예: 2025-11-17.1)',
    test: (s) => /^\d{4}-\d{2}-\d{2}\.\d+$/.test(s),
  },
  {
    name: '.tmp 파일 (예: EDGEMITMP_B46D6.tmp)',
    test: (s) => /\.tmp$/i.test(s),
  },
  {
    name: '.lic 파일 (예: TACHYON_Total_Security.lic)',
    test: (s) => /^[\w.\-()]+\.lic$/i.test(s),
  },
];

const languagePackIssues = [];

Cypress.Commands.add('languagePack', (pageName = '현재 페이지') => {
  return cy.document().then((doc) => {
    const text = doc.body.innerText;

    // 모든 후보 문자열 추출 후 예외 규칙에 걸리지 않는 것만 누락으로 판단
    const matches = text.match(I18N_LEAK_REGEX) || [];
    const offenders = matches.filter((t) => {
      const clean = t.trim();
      return !I18N_EXCLUSION_RULES.some((rule) => rule.test(clean));
    });

    if (offenders.length > 0) {
      // 테스트 파일 종료 후 일괄 출력할 수 있도록 PUSH
      languagePackIssues.push({
        page: `[${pageName}]`,
        offenders,
      });

      Cypress.log({
        name: `[${pageName}]`,
        message: `❌❌❌ 언어팩 처리 누락 발견 — ${offenders.length}건\n` +
          offenders.map((o) => `- ${o}`).join('\n'),
        consoleProps: () => ({
          count: offenders.length,
          offenders,
        }),
      });

      // 누락 발견 즉시 테스트를 실패시키려면 아래 주석 해제
      // throw new Error(`언어팩 처리 누락 ${offenders.length}건 발견 : ${offenders.join(', ')}`);
    }
  });
});

Cypress.Commands.add('getLanguagePackIssues', () => {
  return languagePackIssues;
});

// 스펙 종료 시 언어팩 누락 누적 요약 출력 (전 스펙 공통 적용)
after(() => {
  if (languagePackIssues.length === 0) {
    Cypress.log({
      name: 'LANGUAGE_PACK_SUMMARY',
      message: '✓ 전체 테스트에서 언어팩 누락 없음',
    });
    return;
  }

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
});

// =====================================================================
// 4. 필터/테이블 검증
// =====================================================================

Cypress.Commands.add('selectAndValidateFilter', (filterDropdownSelector, filterOptionSelector, tableCheckText) => {
  // 필터 열기 및 옵션 선택
  cy.get(filterDropdownSelector).click();
  cy.get(filterOptionSelector).click();
  cy.wait(2000);

  // 결과 요소 또는 '데이터 없음' 유무 판단
  cy.get('body').then(($body) => {
    const tableSelector = 'tbody.ant-table-tbody tr.ant-table-row.ant-table-row-level-0 td span.searchIconVisible';
    const emptySelector = '.ant-empty-description';

    const hasTableCells = $body.find(tableSelector).length > 0;
    const hasEmptyMessage = $body.find(emptySelector).length > 0;

    if (hasTableCells) {
      cy.get(tableSelector).then(($tableCells) => {
        const containsText = [...$tableCells].some((cell) =>
          cell.innerText.trim().includes(tableCheckText)
        );

        if (containsText) {
          cy.log(`"${tableCheckText}"이 테이블에 존재합니다.`);
        } else {
          throw new Error(`테이블에 "${tableCheckText}"이 포함되어 있지 않습니다.`);
        }
      });
    } else if (hasEmptyMessage) {
      cy.get(emptySelector).invoke('text').then((text) => {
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
      const allRequiredWords = requiredSets.flatMap((s) => s.words);
      const allAllowed = [...allRequiredWords, ...extraAllowed];

      // ================================
      // A. 필수 세트(ko/en/jp/cn) 중 "하나 이상"의 모든 단어가 포함되는지 검사
      // ================================
      const hasValidSet = requiredSets.some((set) =>
        set.words.every((word) => fullText.includes(word))
      );

      expect(hasValidSet, failMessage).to.be.true;

      // ================================
      // B. ❗ 필수 텍스트가 중복되면 에러
      // ================================
      requiredSets.forEach((set) => {
        set.words.forEach((word) => {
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
Cypress.Commands.add('getAllColumnTextsInTable', (colIdx) => {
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
    return cy.getAllColumnTextsInTable(colIdx).then((values) => {
      const validValues = values.filter((v) => v && v.trim() !== '-');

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
      cy.wait(2000);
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

// =====================================================================
// 5. 입력값 유효성 검증
// =====================================================================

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
      const found = messages.some((msg) => text.includes(msg));

      expect(
        found,
        `value="${value}" / expectedMessages=[${messages.join(' | ')}]`
      ).to.equal(shouldExist);
    });
  }
});

// =====================================================================
// 6. 컨텍스트 메뉴 공용 동작
// =====================================================================

// 현황 페이지 테이블의 기본 대상 셀 (2번째 행, 6번째 컬럼)
const DEFAULT_CONTEXT_CELL = '.ant-table-body tr:nth-child(2) td:nth-child(6)';

// 대상 셀 우클릭 → 서브메뉴 항목 클릭 → 언어팩 검사 → 팝업 닫기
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

    if (needLeftClick) {
      cy.get(cellSelector).click({ force: true });
    }

    cy.get(cellSelector).rightclick({ force: true });
    cy.wait(500);
    cy.get(menuItemSelector).eq(itemIndex).click({ force: true });

    cy.wait(1000);
    cy.languagePack(pageDesc);

    if (closeSelector) {
      cy.get(closeSelector).first().click({ force: true });
    }
  });
});

// 대상 셀 우클릭 → 1depth 메뉴 항목 클릭 → 언어팩 검사 → confirm 팝업 [취소] 클릭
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

    if (needLeftClick) {
      cy.get(cellSelector).click({ force: true });
    }

    cy.get(cellSelector).rightclick({ force: true });
    cy.get(itemSelector).click({ force: true });
    cy.wait(1000);
    cy.languagePack(pageDesc);
    cy.get(confirmSelector).click({ force: true });
  });
});
