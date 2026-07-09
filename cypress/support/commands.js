// =====================================================================
// 커스텀 명령어 모음 (supportFile 진입점)
//
// 구성:
//   - commands.js       : 로그인/이동/공용 UI 유틸 커스텀 명령 (이 파일)
//   - errorDetection.js : HTTP/JS/콘솔/화면 에러 자동 감시 + 리포트
//   - languagePack.js   : 언어팩(i18n) 누락 탐지 + 리포트
//
// 참고: https://on.cypress.io/custom-commands
// =====================================================================
import 'cypress-wait-until';

// Cypress에서 테스트 스킵 기능 활성화
require('cypress-skip-test');

// 다운로드 관련 명령어 추가
require('cypress-downloadfile/lib/downloadFileCommand');

// 전역 에러 탐지 / 언어팩 누락 탐지 자동 적용
import './errorDetection';
import './languagePack';

// =====================================================================
// 로그인 / 페이지 이동
// =====================================================================

// 환경별 base URL — 새 환경 추가 시 여기에 항목만 추가
const ENVIRONMENTS = {
  TTS: 'https://10.10.138.230',
  TTSC: 'https://ttsc.incacube.com',
  TTSC_STG: 'https://qa-cloudmaster.tachyonlab.com',
};

// 관리자 계정 (--env adminId=...,adminPassword=... 로 재정의 가능)
const ADMIN = {
  id: Cypress.env('adminId') || 'admin01',
  password: Cypress.env('adminPassword') || '!Incasys0',
};

const LOGIN_PATH = '/user/login';

// cy.session 식별자에 로그인 절차 코드의 해시를 포함하기 위한 간단한 문자열 해시.
// 로그인/validate 로직이 바뀌면 식별자도 바뀌어, 이전 코드로 캐시된 세션과의
// 충돌("This session already exists" 에러)을 방지한다.
const hashSource = (str) => {
  let h = 0;
  for (let i = 0; i < str.length; i += 1) h = ((h * 31) + str.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
};

let baseUrl = null;
let lastLogin = null; // chooseVisit에서 세션 끊김 감지 시 자동 재로그인에 사용

// 값이 있으면 입력, 없으면(undefined/'') 필드 클리어만 수행
const typeOrClear = (selector, value) => {
  if (value === '' || value === undefined) {
    cy.get(selector).clear();
  } else {
    cy.get(selector).clear().type(value);
  }
};

// 공통 로그인 절차 — 환경 키로 접속 대상만 바꿔서 재사용
//
// options:
//   - expectSuccess (기본: 계정/비밀번호 둘 다 입력된 경우 true)
//       로그인 페이지를 벗어날 때까지 대기 — 토큰 발급 전에 다음 방문이
//       실행되어 로그인 화면으로 튕기는 레이스를 차단한다.
//       로그인 실패를 검증하는 네거티브 테스트는 { expectSuccess: false }.
//   - useSession (기본 false)
//       cy.session 으로 로그인 상태를 캐시 — 스펙에서 beforeEach마다 호출해도
//       실제 UI 로그인은 최초 1회만 수행되고 이후에는 쿠키/스토리지 복원.
//       세션이 만료되면 chooseVisit이 감지해 캐시를 버리고 자동 재로그인한다.
const login = (envKey, username, password, options = {}) => {
  const {
    waitBeforeSubmitMs = 0,
    expectSuccess = Boolean(username && password),
    timeout = 20000,
    useSession = false,
  } = options;

  baseUrl = ENVIRONMENTS[envKey];
  cy.viewport(1440, 900);

  const performLogin = () => {
    cy.clearCookies();
    cy.clearLocalStorage();
    cy.visit(`${baseUrl}${LOGIN_PATH}`);

    typeOrClear('#user_id', username);
    typeOrClear('#password', password);

    if (waitBeforeSubmitMs) cy.wait(waitBeforeSubmitMs);
    cy.get('.ant-btn').click(); // 로그인 버튼 클릭

    if (expectSuccess) {
      // 로그인 처리(토큰 발급 + 리다이렉트)가 끝난 뒤에야 다음 명령 진행
      cy.location('pathname', { timeout }).should('not.include', LOGIN_PATH);
      // 토큰/쿠키 저장이 완전히 끝난 뒤 세션 스냅샷이 찍히도록 정착 대기
      // (이게 없으면 불완전한 세션이 캐시되어 복원할 때마다 로그인 화면으로 튕김)
      cy.wait(1000);
    }
  };

  if (expectSuccess) {
    lastLogin = { envKey, username, password, options };
  }

  if (expectSuccess && useSession) {
    // 복원한 세션이 실제로 유효한지 확인 — 무효면 cy.session이 setup(실제 로그인)을
    // 자동으로 다시 수행한다. (러너 로그: (restored)=캐시 사용, (recreated)=재로그인)
    //
    // 주의: 이 앱은 루트(/) 경로에서도 로그인 화면을 렌더링하므로 pathname 검사로는
    // 판별 불가 — 실제 렌더 결과(로그인 폼 vs 인증 후 헤더)로 판단한다.
    const validateSession = () => {
      cy.visit(baseUrl);
      // 로그인 폼(#user_id) 또는 인증 후 헤더 로고 중 하나가 렌더될 때까지 대기
      cy.get('#user_id, .ant-pro-global-header-logo', { timeout: 15000 }).should('exist');
      // 로그인 폼이 보이면 세션 무효 → validate 실패 → 재로그인
      cy.get('#user_id', { timeout: 1000 }).should('not.exist');
    };

    // 최초 1회만 실제 로그인, 이후에는 저장된 세션(쿠키/스토리지) 복원
    const rev = hashSource(performLogin.toString() + validateSession.toString());
    cy.session(['login', envKey, username, rev], performLogin, {
      cacheAcrossSpecs: true,
      validate: validateSession,
    });
    return;
  }
  performLogin();
};

// 로그인 동작 재사용 (TTS / TTSC / TTSC_STG)
Cypress.Commands.add('loginTTS', (username, password, options) => login('TTS', username, password, options));
Cypress.Commands.add('loginTTSC', (username, password, options) => login('TTSC', username, password, options));
Cypress.Commands.add('loginTTSC_STG', (username, password, options) =>
  login('TTSC_STG', username, password, { waitBeforeSubmitMs: 1000, ...options }));

// 방문 후 인증 확인(user/info) 결과에 따른 리다이렉트까지 기다렸다가,
// 로그인 화면으로 튕긴 경우(세션 만료/중복 로그인 킥) 재로그인 후 재시도
const visitWithAuthRetry = (path, attemptsLeft) => {
  cy.visit(`${baseUrl}${path}`);
  cy.wait(1000); // 앱이 인증 확인 후 로그인 화면으로 리다이렉트할 시간 확보
  cy.location('pathname', { log: false }).then((pathname) => {
    if (!pathname.includes(LOGIN_PATH)) return; // 정상 진입

    if (!lastLogin || attemptsLeft <= 0) {
      throw new Error(
        `"${path}" 진입 실패 — 로그인 화면으로 리다이렉트됨 (세션 만료/중복 로그인 추정)`
      );
    }
    cy.log(`⚠ 세션 끊김 감지 → 재로그인 후 "${path}" 재방문 (남은 시도 ${attemptsLeft}회)`);
    if (lastLogin.options && lastLogin.options.useSession) {
      // 만료된 캐시 세션을 폐기해야 cy.session이 실제 로그인을 다시 수행함
      cy.wrap(Cypress.session.clearAllSavedSessions(), { log: false });
    }
    login(lastLogin.envKey, lastLogin.username, lastLogin.password, lastLogin.options);
    visitWithAuthRetry(path, attemptsLeft - 1);
  });
};

// 마지막 로그인 환경 기준 상대경로 이동 (세션 끊김 시 자동 재로그인)
Cypress.Commands.add('chooseVisit', (path, options = {}) => {
  const { retries = 2 } = options;
  if (!baseUrl) {
    throw new Error('baseUrl 미설정 — chooseVisit 전에 로그인 명령(loginTTS/loginTTSC/loginTTSC_STG)이 실행되어야 합니다.');
  }
  visitWithAuthRetry(path, retries);
});

// cy.session 기반 관리자 로그인 (동일 스펙 내 반복 로그인 생략)
Cypress.Commands.add('loginSession', (envKey = 'TTS') => {
  cy.session(`admin-login-${envKey}`, () => {
    cy.visit(ENVIRONMENTS[envKey]);
    cy.get('#user_id').type(ADMIN.id);
    cy.get('#password').type(ADMIN.password);
    cy.get('.ant-btn').click();
    cy.url().should('not.include', '/login'); // 로그인 성공 확인
  });
});

// =====================================================================
// 공용 유틸 커스텀 명령 (스펙에서 cy.xxx 로 호출)
// =====================================================================

// 필터 선택 → 결과 검증 → 필터 해제
Cypress.Commands.add('selectAndValidateFilter', (filterDropdownSelector, filterOptionSelector, tableCheckText) => {
  // 필터 열기 및 옵션 선택
  cy.get(filterDropdownSelector).click();
  cy.get(filterOptionSelector).click();
  cy.wait(2000);

  // 결과 요소 또는 '데이터 없음' 유무 판단
  cy.get('body').then(($body) => {
    const tableSelector = 'tbody.ant-table-tbody tr.ant-table-row.ant-table-row-level-0 td span.searchIconVisible';
    const emptySelector = '.ant-empty-description';

    if ($body.find(tableSelector).length > 0) {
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
    } else if ($body.find(emptySelector).length > 0) {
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
//
// 주의: 대시보드 ⧁ 아이콘처럼 "데이터 로드 후에야 렌더되는" 요소를 한 번만
// 검사하면, 로딩 중에 판정해 실제로 있는 요소를 없다고 스킵하게 된다.
// → 로딩 스피너가 끝날 때까지 기다린 뒤, appearTimeout 동안 재시도하며 판정한다.
Cypress.Commands.add('clickIfExists', (selector, onFound, emptyMessage = '대상 요소 없음', options = {}) => {
  const { appearTimeout = 4000, interval = 500, spinnerTimeout = 20000 } = options;

  // 1) 화면 로딩(스피너)이 진행 중이면 끝날 때까지 대기
  cy.get('body', { log: false }).then(($body) => {
    if ($body.find('.ant-spin-spinning').length) {
      cy.get('.ant-spin-spinning', { timeout: spinnerTimeout }).should('not.exist');
    }
  });

  // 2) appearTimeout 동안 요소 등장을 재시도하며 확인 — 끝까지 없으면 스킵 처리
  const tryFind = (attemptsLeft) => {
    cy.get('body', { log: false }).then(($body) => {
      if ($body.find(selector).filter(':visible').length > 0) {
        // 찾아둔 노드가 아니라 다시 조회한 최신 노드를 클릭 (detached 클릭 방지)
        cy.get(selector).filter(':visible').first().click({ force: true });
        if (onFound) onFound();
      } else if (attemptsLeft > 0) {
        cy.wait(interval, { log: false });
        tryFind(attemptsLeft - 1);
      } else {
        cy.log(emptyMessage);
      }
    });
  };
  tryFind(Math.ceil(appearTimeout / interval));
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
  extraAllowed = [],
  selector = '.ant-pro-form-light-filter-container',
  failMessage = '필수 텍스트 세트 중 하나 이상이 포함되어야 합니다.',
  timeout = 20000, // 페이지 전환 후 필터 영역 렌더까지 대기
}) => {
  const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  cy.get(selector, { timeout }).invoke('text').then((fullText) => {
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
// opts:
//   - headerRegex/label/dropdownSelector/inputSelector/submitSelector : 필수
//   - confirmSelector : (선택) 검색 실행 후 추가로 클릭할 확인 버튼 (팝오버 footer 등)
//   - headerTimeout   : 컬럼 헤더 렌더 대기 시간 (기본 20초 — 컬럼 설정을 서버에서
//                       불러오는 페이지는 헤더가 늦게 렌더될 수 있음)
Cypress.Commands.add('searchAndAssertContainsInTableColumn', (opts) => {
  const {
    headerRegex, label, dropdownSelector, inputSelector, submitSelector,
    confirmSelector = opts.confirmText, // confirmText 로 넘겨도 동작 (별칭)
    waitMs = 2000, timeout = 10000, headerTimeout = 20000, pickTransform = (v) => v,
  } = opts;

  // 테이블 로딩(스피너)이 끝날 때까지 먼저 대기 — 로딩 중에는 헤더가 없을 수 있음
  cy.get('.ant-spin-spinning', { timeout: headerTimeout }).should('not.exist');

  const getTable = () =>
    cy.contains('.ant-table-wrapper th', headerRegex, { timeout: headerTimeout })
      .closest('.ant-table-wrapper');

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
      if (confirmSelector) {
        cy.get('body').then(($body) => {
          const $confirm = $body.find(confirmSelector).filter(':visible');
          if ($confirm.length) cy.wrap($confirm.first()).click({ force: true });
        });
      }
      cy.wait(waitMs);

      getTable().then(($t2) => {
        const texts = [...$t2.find(cellSelector)].map((el) => el.innerText.trim()).filter(Boolean);
        if (!texts.length) {
          cy.log(`검색 후 ${label} 결과가 없습니다.`);
          return;
        }
        // 서버 검색이 대소문자를 구분하지 않아 결과에 대문자/소문자 표기가 섞일 수 있으므로
        // (예: 검색어 "Snagit" → 결과 "SnagIt"/"SNAGIT") 대소문자 무시로 포함 여부 검증
        const pickedLower = picked.toLowerCase();
        texts.forEach((text) => {
          expect(
            text.toLowerCase(),
            `${label} "${text}" 이(가) 검색어 "${picked}" 을(를) 포함(대소문자 무시)`
          ).to.include(pickedLower);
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

// =====================================================================
// 컨텍스트 메뉴 공용 동작
// =====================================================================
const DEFAULT_CONTEXT_CELL = '.ant-table-body tr:nth-child(2) td:nth-child(6)';

// 우클릭 → 메뉴 항목(menuItemSelector)이 DOM에 나타날 때까지 재시도.
// 테이블 리렌더 타이밍에 우클릭이 무효가 되어 메뉴가 안 뜨는 간헐 실패 대응.
const openContextMenuWithRetry = (cellSelector, menuItemSelector, { needLeftClick = false, attempts = 3 } = {}) => {
  const tryOpen = (attemptsLeft) => {
    if (needLeftClick) cy.get(cellSelector).click({ force: true });
    cy.get(cellSelector).rightclick({ force: true });
    cy.wait(500);
    cy.get('body', { log: false }).then(($body) => {
      if ($body.find(menuItemSelector).length > 0) return; // 메뉴 표시됨
      if (attemptsLeft <= 0) return; // 재시도 소진 → 이후 cy.get에서 명확히 실패
      cy.log(`컨텍스트 메뉴 미표시 → 우클릭 재시도 (남은 시도 ${attemptsLeft}회)`);
      cy.wait(500);
      tryOpen(attemptsLeft - 1);
    });
  };
  tryOpen(attempts);
};

// 우클릭 → 서브메뉴 항목 클릭 → 언어팩 검사 → 팝업 닫기
Cypress.Commands.add('runContextMenuAction', (itemIndex, pageDesc, options = {}) => {
  const {
    cellSelector = DEFAULT_CONTEXT_CELL,
    menuItemSelector = '.react-contexify__submenu .react-contexify__item',
    needLeftClick = false,
    closeSelector = '.ant-modal-close-x:visible',
    waitBeforeMs = 1000,
  } = options;

  cy.wait(waitBeforeMs);
  cy.get('body').then(($body) => {
    if (!$body.find(cellSelector).length) {
      cy.log('대상 셀 없음 → 컨텍스트 메뉴 테스트 스킵');
      return;
    }
    openContextMenuWithRetry(cellSelector, menuItemSelector, { needLeftClick });
    cy.get(menuItemSelector, { timeout: 10000 }).eq(itemIndex).click({ force: true });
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
    openContextMenuWithRetry(cellSelector, itemSelector, { needLeftClick });
    cy.get(itemSelector, { timeout: 10000 }).click({ force: true });
    cy.wait(1000);
    cy.languagePack(pageDesc);
    cy.get(confirmSelector).click({ force: true });
  });
});
