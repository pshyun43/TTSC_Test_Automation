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
import './maskSensitive'; // 실행 영상용 민감 정보 가리기 (--env maskSensitive=true 일 때만)

// 페이지별 필터 영역 기대 텍스트 (ColumnSettingDump.cy.js 로 생성한 데이터)
import { PAGE_FILTERS as PAGE_FILTERS_DEFAULT, PAGE_FILTERS_CC, PAGE_FILTERS_TTSC } from './pageFilters';

// =====================================================================
// 로그인 / 페이지 이동
// =====================================================================

// 환경별 base URL — 새 환경 추가 시 여기에 항목만 추가
//
// ⚠ 반드시 "https://호스트" 까지만 적는다. 뒤에 /user/login 같은 경로를 붙이면
//   - 로그인은 `${baseUrl}/user/login` 으로 가서 되는 듯 보이지만
//   - 세션 검증(validateSession)이 baseUrl = 로그인 페이지를 방문해 로그인 폼이 보이므로
//     "세션 무효"로 판정 → 매번 재로그인 → beforeEach 에서 실패해 섹션 전체가 스킵되고
//   - chooseVisit 도 `/user/login/organization/...` 처럼 깨진 경로로 이동한다.
//   (실수로 붙여도 아래 login() 에서 걷어내지만, 여기에는 호스트만 적는다)
const ENVIRONMENTS = {
  TTS: 'https://10.10.138.230',
  TTS_CC: 'https://192.168.4.140', // CC인증 형상 (엔드포인트 메뉴만 제공)
  TTSC: 'https://ttsc.incacube.com',
  TTSC_STG: 'https://stg-ttsc.incacube.com',
};

// 관리자 계정 (--env adminId=...,adminPassword=... 로 재정의 가능)
const ADMIN = {
  id: Cypress.env('adminId') || 'admin01',
  password: Cypress.env('adminPassword') || '!Incasys0',
};

const LOGIN_PATH = '/user/login';

// CC인증 형상: 테스트 시작 시 세션이 이 시간(초) 이하로 남았으면 미리 재로그인한다 (가장 긴 테스트가 1분 안팎)
const CC_SESSION_MIN_REMAIN_SEC = 100;

// 화면 우상단 언어 선택기 — 표시 언어(KR/EN/JP/CN) 전환에 사용
const LANG_SELECT = '.ant-row > .ant-select > .ant-select-selector > .ant-select-selection-item';

// 표시 언어 변경.
// 이 앱은 선택한 언어를 브라우저 스토리지에 저장하는데, cy.session 이 매 테스트마다
// "로그인 직후 스냅샷"을 복원하면서 그 값을 덮어써 언어가 되돌아간다.
// 그래서 로그인 절차(performLogin) 안에서 호출해 스냅샷 자체에 언어를 포함시킨다.
// → 이후 모든 테스트가 세션 복원만으로 같은 언어를 유지한다.
// 언어 코드 별칭 — 앱의 선택 옵션은 KR/EN/JP/CN 이지만 KO/JA/ZH 등으로 적는 실수가 잦다
const LANG_ALIASES = {
  KR: 'KR', KO: 'KR', KOR: 'KR', KOREAN: 'KR',
  EN: 'EN', ENG: 'EN', ENGLISH: 'EN',
  JP: 'JP', JA: 'JP', JPN: 'JP', JAPANESE: 'JP',
  CN: 'CN', ZH: 'CN', CHN: 'CN', CHINESE: 'CN',
};

const applyLanguage = (rawLang) => {
  const lang = LANG_ALIASES[String(rawLang).trim().toUpperCase()];
  if (!lang) {
    // 세션 생성 중에 터지면 스위트 전체가 스킵되므로, 원인을 바로 알 수 있게 명시한다
    throw new Error(
      `지원하지 않는 언어 코드 "${rawLang}" — 'KR' | 'EN' | 'JP' | 'CN' 중 하나여야 합니다.`
    );
  }

  cy.get('body', { timeout: 15000 }).then(($body) => {
    if (!$body.find(LANG_SELECT).length) {
      cy.log(`언어 선택기를 찾지 못함 → 언어 변경 스킵 (요청: ${lang})`);
      return;
    }
    cy.get(LANG_SELECT).first().click();
    cy.get('.ant-select-item-option-content', { timeout: 10000 })
      .should('have.length.greaterThan', 0);

    // .contains(lang) 대신 실제 옵션 목록에서 찾는다 — 못 찾으면 어떤 옵션이 있는지 알려준다
    cy.get('.ant-select-item-option-content').then(($opts) => {
      const texts = $opts.toArray().map((el) => (el.innerText || '').trim());
      const idx = texts.findIndex((t) => t.toUpperCase().includes(lang));
      if (idx < 0) {
        throw new Error(
          `언어 옵션 "${lang}" 을 찾지 못했습니다. 선택 가능한 옵션: ${texts.join(' / ')}`
        );
      }
      cy.wrap($opts.eq(idx)).click();
    });
    cy.wait(1000);
    cy.log(`표시 언어를 "${lang}" 로 변경`);
  });
};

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

// 중복 로그인 확인 창 — "이미 로그인 되어 있습니다 … 기존 사용자의 세션을 종료하고 로그인 하시겠습니까?"
const DUPLICATE_LOGIN_TEXT = /이미 로그인|already logged|既にログイン|已登录|已经登录/;
const DUPLICATE_LOGIN_POLL_MS = 500;
const DUPLICATE_LOGIN_POLLS = 10; // 기본 약 5초 (로그인에서는 로그인 제한 시간만큼 기다린다)

const confirmDuplicateLoginIfAsked = (left = DUPLICATE_LOGIN_POLLS) => {
  cy.get('body', { log: false }).then(($body) => {
    const $modal = $body.find('.ant-modal-confirm:visible, .ant-modal:visible')
      .filter((i, el) => DUPLICATE_LOGIN_TEXT.test(el.innerText || ''));
    if ($modal.length) {
      cy.log('⚠ 중복 로그인 확인 창 → 기존 세션 종료하고 로그인');
      cy.wrap($modal.first()).find('.ant-btn-primary').filter(':visible').first().click();
      return;
    }
    // 이미 로그인 페이지를 벗어났으면 창이 뜰 일이 없다
    const onLoginPage = ($body[0].ownerDocument.location.pathname || '').includes(LOGIN_PATH);
    if (!onLoginPage || left <= 0) return;
    cy.wait(DUPLICATE_LOGIN_POLL_MS, { log: false });
    confirmDuplicateLoginIfAsked(left - 1);
  });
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
    // 로그인 직후 전환할 표시 언어 ('KR' | 'EN' | 'JP' | 'CN').
    // null 이면 변경하지 않고 계정 기본 언어를 그대로 사용한다.
    lang = null,
  } = options;

  if (!ENVIRONMENTS[envKey]) {
    throw new Error(`알 수 없는 환경 키: "${envKey}" — commands.js 의 ENVIRONMENTS 에 없습니다.`);
  }
  // 호스트만 남긴다 — 끝의 '/' 나 실수로 붙인 로그인 경로(/user/login)를 걷어낸다
  // --env targetUrl=https://호스트 (또는 환경변수 CYPRESS_targetUrl) 로 대상 주소를 바꿀 수 있다
  baseUrl = String(Cypress.env('targetUrl') || ENVIRONMENTS[envKey]).trim().replace(/\/+$/, '').replace(new RegExp(`${LOGIN_PATH}$`), '');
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
      // 같은 계정이 다른 곳(브라우저/이전 실행)에 로그인돼 있으면 서버가 gettoken 을 400/401 로
      // 거절하고 "[IP] 주소에서 이미 로그인 되어 있습니다. 기존 사용자의 세션을 종료하고
      // 로그인 하시겠습니까?" 확인 창을 띄운다. [확인]을 눌러야 로그인이 이어진다.
      // 창이 늦게 뜰 수 있어 잠시 폴링하고, 페이지가 이미 넘어갔으면(정상 로그인) 그냥 지나간다.
      // 로그인 페이지를 벗어나면 바로 끝나므로 정상 로그인에서는 기다리지 않는다. 응답이 느린 환경
      // (ZAP 프록시 경유 등)에서는 확인 창이 5초 넘어 뜨기도 해서, 로그인 제한 시간만큼 지켜본다.
      // (2026-11-30 TTS_CC ZAP 점검: 창이 늦게 떠 [확인]을 못 눌러 18-2 · 20-3 · 27-13 이 로그인 단계에서 실패)
      confirmDuplicateLoginIfAsked(Math.ceil(timeout / DUPLICATE_LOGIN_POLL_MS));

      // 로그인 처리(토큰 발급 + 리다이렉트)가 끝난 뒤에야 다음 명령 진행
      cy.location('pathname', { timeout }).should('not.include', LOGIN_PATH);
      // 토큰/쿠키 저장이 완전히 끝난 뒤 세션 스냅샷이 찍히도록 정착 대기
      // (이게 없으면 불완전한 세션이 캐시되어 복원할 때마다 로그인 화면으로 튕김)
      cy.wait(1000);

      // 언어 전환도 스냅샷 이전에 끝내야 이후 테스트들이 같은 언어로 실행된다
      if (lang) applyLanguage(lang);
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
      // CC인증 형상은 로그인 세션 유지 시간이 5분이고(설정 > 계정 관리), 테스트 도중 만료되면 그 테스트가 실패한다.
      // 헤더의 남은 시간(mm:ss)이 얼마 안 남았으면 세션을 무효로 보고 테스트 시작 전에 다시 로그인한다.
      if (envKey === 'TTS_CC') {
        // 화면이 뜬 직후에는 남은 시간이 00:00 으로 보이다가 서버 응답 뒤에 실제 값으로 바뀐다.
        // .should(콜백) 재시도로 값이 채워지기를 기다리고, 끝까지 기준 이하면 세션 무효로 판정한다.
        cy.get('.ant-pro-global-header', { timeout: 10000 }).should(($h) => {
          const m = /^\s*(\d{2}):(\d{2})/.exec($h.text().replace(/\s+/g, ' '));
          expect(m, '헤더의 세션 남은 시간(mm:ss) 표시').to.not.equal(null);
          expect(Number(m[1]) * 60 + Number(m[2]), 'CC 세션 남은 시간(초)').to.be.greaterThan(CC_SESSION_MIN_REMAIN_SEC);
        });
      }
    };

    // 최초 1회만 실제 로그인, 이후에는 저장된 세션(쿠키/스토리지) 복원
    const rev = hashSource(performLogin.toString() + validateSession.toString());
    cy.session(['login', envKey, username, lang || 'default', rev], performLogin, {
      cacheAcrossSpecs: true,
      validate: validateSession,
    });
    return;
  }
  performLogin();
};

// 로그인 동작 재사용 (TTS / TTS_CC / TTSC / TTSC_STG)
Cypress.Commands.add('loginTTS', (username, password, options) => login('TTS', username, password, options));
Cypress.Commands.add('loginTTS_CC', (username, password, options) => login('TTS_CC', username, password, options));
Cypress.Commands.add('loginTTSC', (username, password, options) => login('TTSC', username, password, options));
Cypress.Commands.add('loginTTSC_STG', (username, password, options) =>
  login('TTSC_STG', username, password, { waitBeforeSubmitMs: 1000, ...options }));

// 표시 언어 변경 (스펙에서 직접 호출용) — 'KR' | 'EN' | 'JP' | 'CN'
Cypress.Commands.add('setLanguage', (lang) => applyLanguage(lang));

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
// 대시보드 카드의 ⧁링크 옆 숫자를 읽는다 (예: "미해결 이슈 2 ⧁" → 2). 숫자 요소가 없으면 null.
// 링크(img → a)에서 위로 3단계까지 올라가며 숫자 전용 요소(.num___xxx, .pi_uninst_num 등)를 찾는다.
const CARD_NUM_SELECTOR = '[class*="num___"], [class*="_num"]';
const readCardCount = (el) => {
  let node = el;
  for (let i = 0; node && i < 3; i += 1) {
    node = node.parentElement;
    const num = node && node.querySelector(CARD_NUM_SELECTOR);
    if (num) {
      const digits = String(num.textContent || '').replace(/[^0-9]/g, '');
      return digits ? Number(digits) : null;
    }
  }
  return null;
};
// 같은 카드 아래의 "Desktop N / Server M" 표시를 읽는다. 없으면 null.
const readCardSplit = (el) => {
  const body = el && el.closest('.ant-card-body');
  const bottom = body && body.querySelector('[class*="card_bottom"]');
  const m = bottom && /Desktop[^0-9]*([0-9]+)[^0-9]+Server[^0-9]*([0-9]+)/.exec(String(bottom.textContent || ''));
  return m ? { desktop: Number(m[1]), server: Number(m[2]) } : null;
};

// 대시보드 숫자 ↔ 이동한 목록의 건수 정합성 검증.
//   expected : cy.clickIfExists 의 onFound(count) 로 받은 대시보드 숫자 (null 이면 건너뜀)
//   목록 건수 : 표 위의 "총 N" 표시(.total_len_bar___xxx). 없으면 화면에 보이는 행 수로 센다.
// 필터가 적용돼 목록이 다시 그려질 때까지 재시도한다.
Cypress.Commands.add('assertListCount', (expected, label = '목록', options = {}) => {
  const { timeout = 20000, split = null, maxRows = 30 } = options;
  if (expected === null || expected === undefined) {
    cy.log(`[${label}] 대시보드 숫자를 읽지 못해 건수 비교를 건너뜁니다.`);
    return;
  }
  cy.get('.ant-spin-spinning', { timeout }).should('not.exist');
  cy.get('body', { timeout }).should(($body) => {
    const bar = $body.find('[class*="total_len_bar"]').filter(':visible').first();
    const digits = bar.length ? String(bar.text()).replace(/[^0-9]/g, '') : '';
    const actual = digits ? Number(digits) : $body.find('.ant-table-tbody tr.ant-table-row').filter(':visible').length;
    const source = digits ? `목록의 "${String(bar.text()).trim()}" 표시` : '목록에 보이는 행 수';
    if (actual !== expected) {
      failWith(`[건수 불일치] ${label} — 대시보드 숫자와 이동한 목록의 건수가 다릅니다`, [
        `  ▶ 대시보드 숫자 : ${expected}`,
        `  ▶ 목록 건수 : ${actual} (${source})`,
        '  ▶ 확인 : 대시보드 집계와 목록 필터 조건이 같은 기준인지, 목록에 필터가 제대로 걸렸는지',
      ]);
    }
  });
  cy.log(`[${label}] 대시보드 ${expected}건 = 목록 ${expected}건`);

  // ── Desktop / Server 구분 비교 ────────────────────────────────────────────
  // 목록에는 Desktop/Server 컬럼이 없다. OS 컬럼(아이콘)에 마우스를 올리면 뜨는 OS 이름에
  // "Server" 가 들어 있으면 Server, 아니면 Desktop 으로 센다 (예: "WINDOW Server 2022 (x64)").
  if (!split) return;
  if (split.desktop + split.server !== expected) {
    failWith(`[건수 불일치] ${label} — 대시보드의 Desktop + Server 합이 표시된 숫자와 다릅니다`, [
      `  ▶ 대시보드 숫자 : ${expected}`,
      `  ▶ Desktop ${split.desktop} + Server ${split.server} = ${split.desktop + split.server}`,
    ]);
  }
  if (expected === 0) return;
  // "총 N" 이 먼저 바뀌고 행은 조금 늦게 그려진다 → 행 수가 맞을 때까지 잠깐(최대 5초) 기다린다
  const waitRows = (left) => cy.get('body', { log: false }).then(($b) => {
    const n = $b.find('.ant-table-wrapper').filter(':visible').first().find('.ant-table-tbody tr.ant-table-row').filter(':visible').length;
    if (n !== expected && left > 0) { cy.wait(500, { log: false }); waitRows(left - 1); }
  });
  waitRows(10);
  cy.get('body').then(($body) => {
    const $table = $body.find('.ant-table-wrapper').filter(':visible').first();
    const osIdx = $table.find('.ant-table-thead th').toArray().findIndex((th) => String(th.innerText || '').trim() === 'OS');
    const rows = $table.find('.ant-table-tbody tr.ant-table-row').filter(':visible').toArray();
    if (osIdx < 0 || rows.length !== expected || rows.length > maxRows) {
      cy.log(`[${label}] Desktop/Server 구분 비교 건너뜀 — ${osIdx < 0 ? 'OS 컬럼이 꺼져 있음' : `목록 ${rows.length}행이 한 화면에 다 보이지 않거나 ${maxRows}행 초과`}`);
      return;
    }
    const found = { desktop: 0, server: 0, unknown: 0 }; const names = [];
    rows.forEach((tr) => {
      const icon = tr.children[osIdx] && tr.children[osIdx].querySelector('img, svg');
      if (!icon) { found.unknown += 1; names.push('(OS 표시 없음)'); return; }
      cy.wrap(icon, { log: false }).trigger('mouseover', { force: true });
      cy.get('.ant-tooltip:visible .ant-tooltip-inner', { timeout: 5000 }).last().invoke('text').then((t) => {
        const name = String(t).trim(); names.push(name);
        if (/server/i.test(name)) found.server += 1; else found.desktop += 1;
      });
      cy.wrap(icon, { log: false }).trigger('mouseout', { force: true });
      cy.get('.ant-tooltip:visible', { timeout: 5000 }).should('not.exist');
    });
    cy.then(() => {
      if (found.unknown) { cy.log(`[${label}] OS 표시가 없는 행 ${found.unknown}건 → Desktop/Server 구분 비교 건너뜀`); return; }
      if (found.desktop !== split.desktop || found.server !== split.server) {
        failWith(`[건수 불일치] ${label} — 대시보드의 Desktop / Server 숫자와 목록의 OS 기준 건수가 다릅니다`, [
          `  ▶ 대시보드 : Desktop ${split.desktop} / Server ${split.server}`,
          `  ▶ 목록(OS 기준) : Desktop ${found.desktop} / Server ${found.server}`,
          `  ▶ 목록의 OS : ${names.join(', ')}`,
          '  ▶ 기준 : OS 이름에 "Server" 가 있으면 Server 로 센다. 제품의 분류 기준이 다르면 이 검증을 조정해야 한다',
        ]);
      }
      cy.log(`[${label}] Desktop ${found.desktop} / Server ${found.server} 일치`);
    });
  });
});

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
        // 클릭 전에 카드에 적힌 숫자를 읽어 둔다 → onFound(count) 로 넘겨 이동한 목록의 건수와 비교할 수 있다
        const cardEl = $body.find(selector).filter(':visible')[0];
        const count = readCardCount(cardEl);
        const split = readCardSplit(cardEl); // { desktop, server } 또는 null
        cy.get(selector).filter(':visible').first().click({ force: true });
        if (onFound) onFound(count, split);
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

// =====================================================================
// 필터 검증 실패 메시지 유틸
//
// chai 의 expect(x, msg) 는 메시지 뒤에 "expected false to be true" 같은
// 꼬리를 붙여 읽기 어렵다. 필터 검증은 비교 결과를 직접 정리한 메시지로
// Error 를 던진다. (.should 콜백 안에서 던져도 Cypress 가 재시도한다)
// =====================================================================
const LANG_LABEL = { ko: '한국어', en: '영어', jp: '일본어', cn: '중국어', KR: '한국어', EN: '영어', JP: '일본어', CN: '중국어' };

// 두 문자열의 공통 앞/뒤를 걷어내고 서로 다른 가운데 부분만 돌려준다.
//   "…OS 상태요청일자: 2026-10-05 ~ 2026-10-12 장치 구분"
//   "…OS 상태 장치 구분"
//   → 기대에만 있음 "요청일자: 2026-10-05 ~ 2026-10-12", 실제에만 있음 ""
const diffText = (expected, actual) => {
  let head = 0;
  while (head < expected.length && head < actual.length && expected[head] === actual[head]) head += 1;
  let tail = 0;
  while (
    tail < expected.length - head && tail < actual.length - head
    && expected[expected.length - 1 - tail] === actual[actual.length - 1 - tail]
  ) tail += 1;
  return {
    before: expected.slice(Math.max(0, head - 25), head),
    expectedOnly: expected.slice(head, expected.length - tail),
    actualOnly: actual.slice(head, actual.length - tail),
    after: expected.slice(expected.length - tail, expected.length - tail + 25),
  };
};

const quote = (s) => (s === '' ? '(없음)' : `"${s}"`);

// 차이 요약 블록. 앞뒤 문맥 + 기대/실제에만 있는 조각을 한눈에 보이게 한다.
const formatDiff = (expected, actual) => {
  const d = diffText(expected, actual);
  return [
    `  ▶ 차이 위치 : …${d.before}【 여기 】${d.after}…`,
    `  ▶ 기대에만 있음 : ${quote(d.expectedOnly)}`,
    `  ▶ 실제에만 있음 : ${quote(d.actualOnly)}`,
  ].join('\n');
};

const failWith = (title, lines) => {
  throw new Error(`${title}\n${lines.filter(Boolean).join('\n')}`);
};

// 필터 영역 다국어 텍스트 검증
Cypress.Commands.add('filltering', ({
  requiredSets = [],
  extraAllowed = [],
  selector = '.ant-pro-form-light-filter-container',
  failMessage = '필수 텍스트 세트 중 하나 이상이 포함되어야 합니다.',
  timeout = 20000, // 페이지 전환 후 필터 영역 렌더까지 대기
}) => {
  const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  cy.get(selector, { timeout }).invoke('text').then((rawText) => {
    const fullText = String(rawText);
    const shown = fullText.replace(/\s+/g, ' ').trim();
    const allRequiredWords = requiredSets.flatMap((s) => s.words);
    const allAllowed = [...allRequiredWords, ...extraAllowed];

    if (requiredSets.length > 0) {
      // 언어 세트별로 어떤 단어가 있고 없는지 정리한다
      const checked = requiredSets.map((set) => {
        const found = set.words.filter((w) => fullText.includes(w));
        const missing = set.words.filter((w) => !fullText.includes(w));
        return { lang: set.lang, found, missing };
      });
      const hasValidSet = checked.some((c) => c.missing.length === 0);

      if (!hasValidSet) {
        // 가장 많이 맞은 언어를 화면 언어로 보고, 그 언어에서 빠진 단어를 보여준다
        const closest = checked.reduce((a, b) => (b.found.length > a.found.length ? b : a), checked[0]);
        const closestName = LANG_LABEL[closest.lang] || closest.lang;
        failWith(`[필터 검증 실패] 필수 필터 항목이 없습니다 — ${failMessage}`, [
          `  ▶ 화면 언어(추정) : ${closestName} (${closest.found.length}/${closest.found.length + closest.missing.length} 항목 일치)`,
          `  ▶ 없는 항목 : ${closest.missing.map((w) => `"${w}"`).join(', ')}`,
          closest.found.length ? `  ▶ 있는 항목 : ${closest.found.map((w) => `"${w}"`).join(', ')}` : '',
          `  ▶ 실제 필터 텍스트 : "${shown}"`,
          '  ▶ 언어별 결과 : ' + checked
            .map((c) => `${LANG_LABEL[c.lang] || c.lang} ${c.missing.length === 0 ? '✓' : `✗(누락 ${c.missing.length})`}`)
            .join(' / '),
        ]);
      }

      requiredSets.forEach((set) => {
        set.words.forEach((word) => {
          const total = (fullText.match(new RegExp(escapeRegExp(word), 'g')) || []).length;
          const overlap = allAllowed
            .filter((w) => w !== word && w.includes(word))
            .reduce((sum, w) => sum + (fullText.match(new RegExp(escapeRegExp(w), 'g')) || []).length, 0);
          const count = total - overlap;
          if (count > 1) {
            failWith(`[필터 검증 실패] 필수 항목 "${word}" 이(가) 중복 표시됩니다`, [
              `  ▶ 발견 횟수 : ${count}회 (허용 1회)`,
              `  ▶ 실제 필터 텍스트 : "${shown}"`,
            ]);
          }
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
    failWith('[필터 검증 실패] 허용 목록에 없는 필터 항목이 표시됩니다', [
      `  ▶ 허용되지 않은 텍스트 : "${stripped}"`,
      `  ▶ 실제 필터 텍스트 : "${shown}"`,
      '  ▶ 조치 : 새로 생긴 필터면 extraAllowed 에 라벨(4개 언어)을 추가하세요',
    ]);
  });
});

// 좌측 조직도를 접어 하위 탭 영역의 가로 폭을 확보한다.
//
// EN/JP 처럼 라벨이 긴 언어에서는 하위 탭이 탭바 밖으로 밀린다. 이때 Cypress 의
// click() 은 "성공"하지만 antd 가 탭을 바꾸지 않아, 이전 탭 화면 그대로 검증하게 된다.
// (12-8 이 같은 이유로 조직도 닫기 버튼을 먼저 누르고 있다)
//
// 토글 버튼이라 두 번 누르면 다시 펼쳐지므로, 조직 트리가 보일 때만 누른다.
Cypress.Commands.add('collapseOrgTree', () => {
  const BTN = '.organization_tree_showbtn';
  const TREE_NODE = '.ant-tree-node-content-wrapper';

  cy.get('body').then(($b) => {
    if (!$b.find(BTN).filter(':visible').length) {
      cy.log('조직도 접기 버튼 없음 → 스킵');
      return;
    }
    if (!$b.find(TREE_NODE).filter(':visible').length) {
      cy.log('조직도가 이미 접혀 있음 → 스킵');
      return;
    }
    cy.get(BTN).filter(':visible').first().click({ force: true });
    cy.wait(800);
  });
});

// antd Tabs 의 하위 탭으로 이동한다 ([data-node-key] 기준).
//
// 그냥 .click() 하면 실패하는 경우가 있다. 탭바가 가로로 넘칠 때 Cypress 는 대상을
// 보이게 하려고 scrollIntoView 를 하는데, rc-tabs 는 transform 으로 위치를 따로
// 보정한다. 둘이 어긋나면 클릭이 옆 탭에 떨어지고, Cypress 는 "클릭 성공"으로
// 처리하므로 이전 탭 화면을 그대로 검증하게 된다.
//   → force 로 스크롤 없이 해당 요소에 직접 이벤트를 보낸다.
//   → 클릭 후 활성 클래스를 확인해, 전환이 안 되면 이 지점에서 명확히 실패시킨다.
Cypress.Commands.add('openSubTab', (nodeKey, options = {}) => {
  const { timeout = 10000 } = options;
  const sel = `[data-node-key="${nodeKey}"]`;

  cy.get(sel, { timeout }).click({ force: true });
  cy.get(sel, { timeout })
    .should('have.class', 'ant-tabs-tab-active');
});

// 언어별로 필터 영역에 나오면 안 되는 문자 계열.
// 예) 영어 화면에 한글이 남아 있으면 언어팩 누락이다.
const FOREIGN_SCRIPTS = {
  KR: [['일본어 가나', /[぀-ヿ]/g], ['한자', /[一-鿿]/g]],
  EN: [['한글', /[가-힣]/g], ['일본어 가나', /[぀-ヿ]/g], ['한자', /[一-鿿]/g]],
  JP: [['한글', /[가-힣]/g]],
  CN: [['한글', /[가-힣]/g], ['일본어 가나', /[぀-ヿ]/g]],
};

// 언어와 무관하게 화면에 그대로 노출되는 제품 약어.
// 비영어 화면의 "영어 잔존" 검사에서 이 단어들은 제외한다.
const LATIN_TERMS = ['Serial', 'serial', 'PORT', 'HASH', 'USB', 'VID', 'PID', 'HID', 'MAC',
  'MBR', 'APT', 'OS', 'IP', 'PC', 'ID', 'ML'];

// 라틴 문자 덩어리에서 허용 약어를 모두 걷어낸 나머지를 돌려준다.
// 남는 게 있으면 번역되지 않은 영어 단어로 본다. (예: "Security USB Status" → "SecurityStatus")
const stripLatinTerms = (run) => {
  let s = run;
  let changed = true;
  while (changed) {
    changed = false;
    for (const t of LATIN_TERMS) {
      const i = s.toLowerCase().indexOf(t.toLowerCase());
      if (i >= 0) { s = s.slice(0, i) + s.slice(i + t.length); changed = true; break; }
    }
  }
  return s;
};

// 화면 언어에 맞지 않는 텍스트를 찾아낸다.
const findForeignText = (lang, text) => {
  const hits = [];
  (FOREIGN_SCRIPTS[lang] || []).forEach(([name, re]) => {
    const m = text.match(re);
    if (m) hits.push(`${name} "${[...new Set(m)].join('')}"`);
  });
  if (lang !== 'EN') {
    (text.match(/[A-Za-z][A-Za-z/ ]*[A-Za-z]|[A-Za-z]/g) || []).forEach((run) => {
      const left = stripLatinTerms(run).replace(/[\s/]/g, '');
      if (left.length >= 3) hits.push(`번역 안 된 영어 "${left}"`);
    });
  }
  return hits;
};

// 페이지별 필터 영역 검증. 두 단계로 확인한다.
//   1) .ant-pro-form-light-filter-container 의 전체 텍스트가 pageFilters.js 의
//      기대값(KR/EN/JP/CN) 중 하나와 정확히 일치하는지
//      → cy.filltering 의 허용목록 방식보다 엄격해서 라벨 누락·오탈자를 모두 잡는다.
//   2) 그 화면 언어에 맞지 않는 텍스트가 섞여 있지 않은지
//      → 기대값에 오염이 그대로 담겨 있어도 여기서 실패하므로, 언어팩 버그가 드러난다.
//
// 날짜 토큰은 실행 시점 기준으로 치환한다.
//   {TODAY_TIME_RANGE} → 당일 00:00 ~ 당일 23:59  (로그 화면)
//   {WEEK_RANGE}       → 7일 전 ~ 오늘            (현황 화면)
//
// options.ignore: [RegExp] — 실제 텍스트에서 지우고 비교할 항목.
//   TTSC 현황 > 정책 에 자산관리 필터가 4개 언어 모두 노출되어 실패했다.
//   TTSC 는 자산관리 항목을 검증하지 않기로 해서, 있든 없든 걷어내고 비교한다.
Cypress.Commands.add('assertPageFilters', (label, options = {}) => {
  const { selector = '.ant-pro-form-light-filter-container', timeout = 20000, ignore = [] } = options;

  // CC인증 형상(mode=TTS_CC)은 화면 구성이 달라 전용 기대값 표를 쓴다
  const MODE_NAME = String(Cypress.env('mode') || '').toUpperCase();
  const PAGE_FILTERS = MODE_NAME === 'TTS_CC' ? PAGE_FILTERS_CC : PAGE_FILTERS_DEFAULT;
  // TTSC 계열은 TTS 보다 빌드가 늦어 이전 필터 구성일 수 있다 → 전용 표(PAGE_FILTERS_TTSC)가 있으면 그것을 기준으로 하고,
  // 공통 표(새 구성)와 맞아도 통과시킨다.
  const ttscExpected = MODE_NAME.startsWith('TTSC') ? PAGE_FILTERS_TTSC[label] : null;
  const expectedByLang = ttscExpected || PAGE_FILTERS[label];
  const alsoAccept = ttscExpected ? PAGE_FILTERS[label] : null;
  if (!expectedByLang) {
    // optional: 여러 페이지를 공통 헬퍼로 훑을 때, 아직 수집하지 않은 페이지에서
    // 테스트를 깨뜨리지 않고 넘어가기 위한 옵션
    if (options.optional) {
      cy.log(`[${label}] pageFilters.js 에 기대값 없음 → 필터 검증 스킵`);
      return;
    }
    throw new Error(
      `pageFilters.js 에 "${label}" 기대값이 없습니다. `
      + 'ColumnSettingDump.cy.js 를 돌려 수집한 뒤 갱신하세요.'
    );
  }

  const pad = (n) => String(n).padStart(2, '0');
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = new Date();
  const weekAgo = new Date();
  weekAgo.setDate(weekAgo.getDate() - 7);

  // 기대값의 날짜 토큰 처리.
  //  - 당일/7일 범위는 실제 날짜로 바꿔 정확히 비교한다.
  //  - {ANY_*}는 페이지마다 기준이 다른 범위(예: 로그 > 서버 > 명령전송 은 89일)라
  //    날짜 값은 검증하지 않고 형식만 맞는지 본다.
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, (m) => `\\${m}`);
  const TOKEN_RE = {
    '{TODAY_TIME_RANGE}': () => esc(`${ymd(today)} 00:00 ~ ${ymd(today)} 23:59`),
    '{WEEK_RANGE}': () => esc(`${ymd(weekAgo)} ~ ${ymd(today)}`),
    '{ANY_TIME_RANGE}': () => '\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2} ~ \\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2}',
    '{ANY_DATE_RANGE}': () => '\\d{4}-\\d{2}-\\d{2} ~ \\d{4}-\\d{2}-\\d{2}',
  };
  const toRegex = (t) => {
    const body = t.split(/(\{[A-Z_]+\})/)
      .map((p) => (TOKEN_RE[p] ? TOKEN_RE[p]() : esc(p)))
      .join('');
    return new RegExp(`^${body}$`);
  };

  // 실패 메시지에 보여줄 사람이 읽는 형태
  const resolve = (t) => t
    .replace(/\{TODAY_TIME_RANGE\}/g, `${ymd(today)} 00:00 ~ ${ymd(today)} 23:59`)
    .replace(/\{WEEK_RANGE\}/g, `${ymd(weekAgo)} ~ ${ymd(today)}`)
    .replace(/\{ANY_TIME_RANGE\}/g, 'YYYY-MM-DD HH:MM ~ YYYY-MM-DD HH:MM')
    .replace(/\{ANY_DATE_RANGE\}/g, 'YYYY-MM-DD ~ YYYY-MM-DD');

  // .should(콜백) 은 통과할 때까지 재시도한다.
  //  - 하위 탭을 막 클릭한 직후에는 이전 탭의 필터가 잠깐 남아 있어(렌더 지연)
  //    한 번만 읽으면 엉뚱한 탭의 텍스트를 검사하게 된다.
  //  - antd Tabs 는 비활성 탭 패널을 DOM 에 남기므로 :visible 로 걸러야
  //    숨어 있는 이전 탭의 필터가 섞이지 않는다.
  cy.get(selector, { timeout }).filter(':visible').first().should(($el) => {
    const actual = ignore
      .reduce((t, re) => t.replace(new RegExp(re.source, 'g'), ' '), String($el.text()))
      .replace(/\s+/g, ' ').trim();
    const langs = Object.keys(expectedByLang);
    const matched = langs.find((l) => toRegex(expectedByLang[l]).test(actual)
      || (alsoAccept && alsoAccept[l] && toRegex(alsoAccept[l]).test(actual)));

    if (matched) {
      // 일치했더라도 그 화면 언어에 맞지 않는 텍스트가 섞여 있으면 실패시킨다.
      // (Cypress 의 chai 에는 expect.fail 이 없으므로 일반 단언으로 표현한다)
      const foreign = findForeignText(matched, actual);
      if (foreign.length) {
        failWith(`[필터 검증 실패] ${label} — ${LANG_LABEL[matched]}(${matched}) 화면에 다른 언어 텍스트가 섞여 있습니다`, [
          `  ▶ 섞인 텍스트 : ${foreign.join(' / ')}`,
          `  ▶ 실제 필터 텍스트 : "${actual}"`,
        ]);
      }
      return;
    }

    // 어느 언어와도 안 맞으면, 가장 비슷한 언어를 골라 차이를 보여준다
    const score = (l) => {
      const e = resolve(expectedByLang[l]);
      let i = 0;
      while (i < e.length && i < actual.length && e[i] === actual[i]) i += 1;
      return i;
    };
    const closest = langs.reduce((a, b) => (score(b) > score(a) ? b : a), langs[0]);
    const at = score(closest);

    // 실제 텍스트가 "다른 페이지"의 기대값과 정확히 일치하는지 찾아본다.
    // 탭 전환이 안 돼서 이전 화면을 검증하는 경우가 잦은데, 이 한 줄이면 바로 드러난다.
    let actuallyOn = null;
    Object.keys(PAGE_FILTERS).some((otherLabel) => Object.keys(PAGE_FILTERS[otherLabel])
      .some((l) => {
        if (!toRegex(PAGE_FILTERS[otherLabel][l]).test(actual)) return false;
        actuallyOn = `${otherLabel} (${l})`;
        return true;
      }));

    const expected = resolve(expectedByLang[closest]);
    failWith(`[필터 검증 실패] ${label} — 필터 항목이 기대값(${LANG_LABEL[closest]} ${closest} 기준)과 다릅니다`, [
      actuallyOn
        ? `  ▶ 원인(추정) : 실제 화면은 "${actuallyOn}" 입니다 — 탭/페이지 전환이 안 된 것으로 보입니다`
        : `  ▶ 원인(추정) : 필터 항목이 추가/삭제/변경됨 (앞 ${at}자까지 일치)`,
      formatDiff(expected, actual),
      `  ▶ 기대 전체 : "${expected}"`,
      `  ▶ 실제 전체 : "${actual}"`,
      '  ▶ 조치 : 화면 변경이 맞으면 ColumnSettingDump.cy.js 로 pageFilters.js 기대값을 다시 수집하세요',
    ]);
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
    // 스펙은 기대 메시지를 KR / EN / JP / CN 순서로 넘긴다
    const LANG_TAGS = ['KR', 'EN', 'JP', 'CN'];
    const expectedLines = messages.map((m, i) =>
      `      ${messages.length === 4 ? `${LANG_TAGS[i]} ` : '- '}"${m}"`);

    // .should() : 메시지가 렌더될 때까지 자동 재시도
    // (실패 시 chai 의 "expected false to equal true" 대신 정리된 메시지로 Error 를 던진다.
    //  콜백 안에서 던져도 재시도 동작은 같다)
    cy.get(inputSelector).filter(':visible').first()
      .closest('.ant-form-item')
      .should(($item) => {
        const text = $item.text();
        const found = messages.some((msg) => text.includes(msg));
        if (found === shouldExist) return;

        const fieldLabel = ($item.find('.ant-form-item-label').first().text() || '').trim() || inputSelector;
        const shown = $item.find('.ant-form-item-explain-error, .ant-form-item-explain')
          .toArray()
          .map((el) => (el.innerText || '').trim())
          .filter(Boolean);
        const shownText = shown.length ? [...new Set(shown)].map((s) => `"${s}"`).join(', ') : '(없음)';
        const inputText = value === '' ? '(빈값)' : `"${value}"`;

        if (shouldExist) {
          failWith(`[입력값 검증 실패] ${fieldLabel} — 기대한 오류 메시지가 표시되지 않습니다`, [
            `  ▶ 입력값 : ${inputText}`,
            '  ▶ 기대 메시지 (언어별, 하나만 맞으면 통과) :',
            ...expectedLines,
            `  ▶ 실제 표시 : ${shownText}`,
            shown.length
              ? '  ▶ 원인(추정) : 다른 메시지가 표시됨 — 문구 변경이거나 다른 검증 규칙이 먼저 걸림'
              : '  ▶ 원인(추정) : 오류 메시지가 아예 없음 — 검증 미동작이거나 저장/중복확인 버튼이 눌리지 않음',
          ]);
        }
        failWith(`[입력값 검증 실패] ${fieldLabel} — 표시되면 안 되는 오류 메시지가 있습니다`, [
          `  ▶ 입력값 : ${inputText}`,
          `  ▶ 실제 표시 : ${shownText}`,
        ]);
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

// =====================================================================
// 컬럼 표시(ProTable ColumnSetting) 드롭다운 유틸
//
//  목록은 rc-virtual-list 가상 스크롤이라 화면에 보이는 노드만 DOM에 존재하고
//  DOM 순서와 화면 표시 순서도 다를 수 있다. 그래서 스크롤하며 세로 좌표 기준으로
//  수집한다. 검증은 순서(index)와 체크 여부만 비교하므로 표시 언어와 무관하다.
// =====================================================================

// 좌측 조직 트리에도 .ant-tree-treenode 가 있으므로, 체크박스를 가진 노드만 =
// 컬럼 표시 드롭다운의 트리 노드로 한정한다.
//
// :visible 이 반드시 필요하다. antd 는 드롭다운을 닫아도 오버레이를 DOM 에 남겨두고
// display:none 으로만 감추기 때문에, :visible 없이는 "닫힌 드롭다운의 옛 노드"가
// 그대로 잡힌다. 그러면 (1) 열림 확인이 무조건 통과하고 (2) 닫힘 감지가 실패해
// 재오픈을 건너뛰며 (3) 숨은 노드는 크기가 0이라 스크롤도 먹지 않는다.
// → 항상 같은 개수만 수집되고 스크롤이 무의미해진다.
const COLUMN_NODES = '.ant-tree-treenode:has(.ant-tree-checkbox):visible';
const COLUMN_SETTING_DEFAULTS = {
  settingButton: '.ant-pro-table-list-toolbar-setting-items > :nth-child(2) > .anticon > svg',
  resetButton: '.ant-space-item > .ant-typography',
  scrollStep: 60,
  scrollTimes: 20,
};

const colChecked = ($node) =>
  $node.find('.ant-tree-checkbox').hasClass('ant-tree-checkbox-checked');
const colTitle = ($node) =>
  ($node.find('.ant-tree-title').text() || '').replace(/\s+/g, ' ').trim();

// 설정 버튼 클릭.
// antd Tabs 는 비활성 탭 패널을 DOM 에 남겨두므로(destroyInactiveTabPane 기본 false),
// 하위 탭을 오갈수록 숨은 테이블의 설정 버튼이 누적되어 셀렉터가 여러 개를 잡는다.
// → cy.click() 이 "can only be called on a single element" 로 실패한다.
// 보이는 것만 남기고, 그래도 여러 개면 첫 번째를 쓰고 경고를 남긴다.
const clickSettingButton = (settingButton) => {
  cy.get(settingButton).filter(':visible').then(($btns) => {
    if ($btns.length > 1) {
      cy.log(`컬럼 표시 설정 버튼이 ${$btns.length}개 보임 → 첫 번째 사용`);
    }
    cy.wrap($btns.first()).click();
  });
};

// 설정 버튼 클릭 → 드롭다운 열기
const openColumnSetting = (settingButton) => {
  clickSettingButton(settingButton);
  // 보이는 트리 노드가 나타날 때까지 대기 (숨은 잔여 노드로는 통과하지 않는다)
  cy.get(COLUMN_NODES, { timeout: 10000 }).should('have.length.greaterThan', 0);
  cy.wait(500);
};

// 목록을 위 → 아래로 스크롤하며 처음 등장한 노드를 순서대로 collected 에 채운다.
// 컬럼명은 중복 수집을 막는 식별자로만 쓴다.
const collectColumnStates = (collected, { scrollStep, scrollTimes }) => {
  const seen = new Set();

  const captureVisible = () =>
    cy.get(COLUMN_NODES).then(($nodes) => {
      // 가상 목록은 DOM 순서와 화면 표시 순서가 다를 수 있어 세로 좌표로 정렬한다
      $nodes.toArray()
        .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
        .forEach((el) => {
          const $node = Cypress.$(el);
          const title = colTitle($node);
          if (!title || seen.has(title)) return;
          seen.add(title);
          collected.push({ title, checked: colChecked($node) });
        });
    });

  // 트리의 조상 중 실제로 스크롤되는 요소(가상 목록 holder)를 찾아 스크롤한다.
  // body/html 도 스크롤 가능할 수 있으므로 가장 안쪽(depth 큰) 요소를 고른다.
  const domDepth = (el) => {
    let d = 0;
    for (let cur = el; cur.parentElement; cur = cur.parentElement) d += 1;
    return d;
  };
  // 스크롤 대상을 못 찾으면(= 목록이 숨어 있거나 스크롤이 없으면) 알 수 있게 기록해 둔다
  const scrollInfo = { found: false, scrollHeight: 0, clientHeight: 0 };
  const scrollListTo = (y) =>
    cy.get(COLUMN_NODES).first().parents().then(($parents) => {
      const scroller = $parents.toArray()
        .filter((el) => el.scrollHeight > el.clientHeight + 5)
        .sort((a, b) => domDepth(b) - domDepth(a))[0];
      if (!scroller) return;
      scrollInfo.found = true;
      scrollInfo.scrollHeight = scroller.scrollHeight;
      scrollInfo.clientHeight = scroller.clientHeight;
      cy.wrap(scroller).scrollTo(0, y, { ensureScrollable: false });
    });

  scrollListTo(0);
  captureVisible();
  Array.from({ length: scrollTimes }, (_, i) => (i + 1) * scrollStep).forEach((y) => {
    scrollListTo(y);
    cy.wait(100);
    captureVisible();
  });

  // 고정 스텝(scrollStep * scrollTimes)이 목록 높이보다 짧을 수 있으므로
  // 마지막에 끝까지 내려 남은 항목을 반드시 수집한다
  scrollListTo(1000000);
  cy.wait(200);
  captureVisible();

  cy.then(() => {
    if (!scrollInfo.found) {
      cy.log('스크롤 가능한 목록 컨테이너를 찾지 못함 '
        + '→ 드롭다운이 닫혀 있거나 항목이 모두 보이는 상태일 수 있음');
    } else {
      cy.log(`목록 스크롤 영역: scrollHeight=${scrollInfo.scrollHeight}, `
        + `clientHeight=${scrollInfo.clientHeight}`);
    }
  });
};

// '초기화' 클릭. 초기화 링크는 '컬럼 표시' 제목 줄 안에 있는데, 같은 클래스 조합이
// 화면 다른 곳에도 있을 수 있어 제목 영역으로 한정하고 없을 때만 기본 셀렉터로 돌아간다.
// 초기화 시 테이블이 다시 그려지며 드롭다운이 닫히는 경우가 있어, 닫혔으면 다시 연다.
const clickColumnSettingReset = ({ settingButton, resetButton }, label) => {
  cy.get('body').then(($body) => {
    const scoped = `.ant-pro-table-column-setting-title ${resetButton}`;
    const sel = $body.find(scoped).filter(':visible').length ? scoped : resetButton;
    cy.get(sel).filter(':visible').last().click();
  });
  cy.wait(1000);

  cy.get('body').then(($body) => {
    if (!$body.find(COLUMN_NODES).length) {
      cy.log(`[${label}] 초기화 후 드롭다운이 닫힘 → 설정 버튼 재클릭`);
      clickSettingButton(settingButton);
      cy.wait(500);
    }
  });
  cy.get(COLUMN_NODES, { timeout: 10000 }).should('have.length.greaterThan', 0);
};

// 드롭다운 닫기.
// 좌표 클릭은 Cypress 의 actionability 검사에 걸려 "element is being covered by
// another element" 로 실패할 수 있다(앱이 전체 화면 레이아웃이라 (0,0)이 항상 덮여 있음).
// 닫기는 검증 대상이 아니므로 force 로 통과시키고, Escape 도 함께 보낸다.
const closeColumnSetting = () => {
  cy.get('body').type('{esc}', { force: true });
  cy.get('body').click(0, 0, { force: true });
};

// ---------------------------------------------------------------------
// 컬럼 표시 '초기화' 동작 검증
//   설정 버튼 → 드롭다운 열기 → 첫 노드 체크 반전 → 초기화 → 전체 컬럼 상태 비교
//   expectedStates: [{ ko: '컬럼명', checked: true|false }, ...]  (ko 는 실패 메시지용)
//   options.ignore: [RegExp] — 제목이 일치하는 컬럼은 수집 결과에서 빼고 비교한다
//     (TTSC 현황 > 정책 의 자산관리 컬럼처럼 검증하지 않기로 한 항목)
// ---------------------------------------------------------------------
Cypress.Commands.add('assertColumnSettingReset', (allExpectedStates, options = {}) => {
  // notInTTSC 표시가 있는 컬럼은 TTSC 계열(TTSC · TTSC_STG)에 아직 없는 컬럼이다 (예: 2026-11 TTS 빌드에서 추가된 MAC)
  const isTtscMode = String(Cypress.env('mode') || '').toUpperCase().startsWith('TTSC');
  const expectedStates = allExpectedStates.filter((c) => !(isTtscMode && c.notInTTSC));
  const opts = { ...COLUMN_SETTING_DEFAULTS, ...options };
  const label = options.label || '컬럼 표시';

  openColumnSetting(opts.settingButton);

  // 초기화가 실제로 되돌리는지 확인하기 위해 목록 첫 노드의 체크 상태를 반전시킨다.
  // 가상 스크롤이라 DOM 첫 노드가 항상 목록 1번은 아니므로, 특정 컬럼을 가정하지 않고
  // 클릭 직전 상태를 기록해 두고 반전 여부만 비교한다.
  const toggled = {};
  cy.get(COLUMN_NODES).eq(0).then(($node) => {
    toggled.title = colTitle($node);
    toggled.before = colChecked($node);
    cy.log(`[${label}] 반전 대상 컬럼: "${toggled.title}" (클릭 전 ${toggled.before ? '체크' : '해제'})`);
  });
  cy.get(COLUMN_NODES).eq(0).find('.ant-tree-checkbox-inner').click();
  cy.get(COLUMN_NODES).eq(0).should(($node) => {
    expect(colTitle($node), '반전 대상 컬럼이 클릭 후에도 첫 노드인지').to.eq(toggled.title);
    expect(colChecked($node), `"${toggled.title}" 체크 상태가 클릭으로 반전됨`)
      .to.eq(!toggled.before);
  });

  clickColumnSettingReset(opts, label);

  const collected = [];
  collectColumnStates(collected, opts);

  cy.then(() => {
    const ignore = options.ignore || [];
    const skipped = collected.filter((c) => ignore.some((re) => re.test(c.title)));
    if (skipped.length) {
      cy.log(`[${label}] 검증 제외 컬럼: ${skipped.map((c) => c.title).join(' / ')}`);
      collected.splice(0, collected.length, ...collected.filter((c) => !skipped.includes(c)));
    }
    cy.log(`[${label}] 수집된 컬럼 ${collected.length}개: `
      + collected.map((c, i) => `${i + 1}.${c.title}[${c.checked ? 'V' : '-'}]`).join(' '));
    expect(
      collected.length,
      `${label} 목록 항목 수 (수집됨: ${collected.map((c) => c.title).join(' / ')})`
    ).to.eq(expectedStates.length);

    expectedStates.forEach(({ ko, checked }, i) => {
      expect(
        collected[i].checked,
        `${i + 1}번째 컬럼 "${ko}"(화면 표기 "${collected[i].title}") 은(는) `
          + `초기화 후 ${checked ? '체크' : '해제'} 상태여야 함`
      ).to.eq(checked);
    });
  });

  closeColumnSetting();
});

// ---------------------------------------------------------------------
// 컬럼 표시 '초기화' 직후의 기본 상태를 수집만 해서 반환 (검증 없음)
//   기대값 배열을 손으로 적는 대신 실제 화면에서 뽑아내기 위한 용도.
//   cy.dumpColumnSettingDefaults('현황 > 에이전트').then((cols) => ...)
// ---------------------------------------------------------------------
Cypress.Commands.add('dumpColumnSettingDefaults', (label, options = {}) => {
  const opts = { ...COLUMN_SETTING_DEFAULTS, ...options };

  openColumnSetting(opts.settingButton);
  clickColumnSettingReset(opts, label);

  const collected = [];
  collectColumnStates(collected, opts);

  closeColumnSetting();

  // 주의: 값을 반환하는 cy.then 안에서 다시 cy.* 를 큐에 넣으면 Cypress 는
  // 반환값이 아니라 마지막 큐 명령의 결과를 넘긴다. 그러면 .then((r) => ...) 이
  // 수집 결과 대신 DOM 요소를 받게 되므로, 여기서는 순수하게 값만 반환한다.
  return cy.then(() => ({ label, columns: collected }));
});
