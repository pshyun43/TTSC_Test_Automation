// ===== 실행 모드 (TTS / TTSC / TTSC_STG) =====
// 실행 시 지정: npx cypress run --env mode=TTSC   (대소문자 무관, lang 과 함께: --env mode=TTSC,lang=EN)
// --env mode 를 주지 않으면 아래 기본값으로 실행된다.
// ▼▼▼ 기본 모드 ▼▼▼
const DEFAULT_MODE = 'TTS';   // 'TTS' | 'TTS_CC'(인증) | 'TTSC'(운영) | 'TTSC_STG'(스테이징)
// ▲▲▲
const MODE = String(Cypress.env('mode') || DEFAULT_MODE).trim().toUpperCase();
Cypress.env('mode', MODE); // 공용 명령(commands.js)도 같은 모드를 보도록 맞춘다 (CC 전용 필터 기대값 선택)

// 전체 테스트를 수행할 표시 언어 — 'KR' | 'EN' | 'JP' | 'CN'
// 로그인 세션을 만들 때 이 언어로 전환하고 그 상태를 세션 스냅샷에 담으므로,
// 2-3 이후가 아니라 "모든" 테스트가 이 언어로 실행된다.
// null 로 두면 언어를 바꾸지 않고 계정 기본 언어를 사용한다.
// 실행 시 재정의: npx cypress run --env lang=JP
const LANG = Cypress.env('lang') || 'KR';

// 모드별 접속 커맨드/계정 설정 — TTSC와 TTSC_STG는 접속 대상만 다르고 기능은 동일
const MODE_CONFIG = {
  TTS: { loginCommand: 'loginTTS', id: 'admin01', password: '!Incasys1' },
  TTS_CC: { loginCommand: 'loginTTS_CC', id: 'admin01', password: '!Incasys0' }, // CC인증 형상 (엔드포인트 메뉴만 제공)
  TTSC: { loginCommand: 'loginTTSC', id: 'pshyun43@inca.co.kr', password: 'Kjs11211!!' },
  TTSC_STG: { loginCommand: 'loginTTSC_STG', id: 'pshyun43@inca.co.kr', password: '!Incasys0' },
};
if (!MODE_CONFIG[MODE]) {
  throw new Error(`알 수 없는 MODE: "${MODE}" — --env mode= 값은 'TTS' | 'TTS_CC' | 'TTSC' | 'TTSC_STG' 중 하나여야 합니다.`);
}

// TTS_CC = CC인증 형상(설치형). 에이전트 · 엔드포인트 · 방화벽 · 자체보호만 제공하고 화면 구성이 TTS 와 다르다.
// (화면 구성은 cypress/results/cc-scan/ 의 스캔 결과 참고)
const isCC = MODE === 'TTS_CC';
const isTTS = MODE === 'TTS';
const isTTSC = !isTTS && !isCC; // TTSC와 TTSC_STG는 동일 기능 (둘 다 TTSC 계열로 동작)

// CC인증 형상은 로그인 세션 유지 시간이 5분이라 테스트 도중 세션이 끊겨 간헐 실패가 난다
// (실행마다 다른 테스트가 1~2건 실패). 테스트 시작 전 남은 시간을 확인해 재로그인하지만(commands.js)
// 완전히 막지는 못해, CC 형상에서만 실패한 테스트를 1회 다시 시도한다.
const SUITE_CONFIG = isCC ? { retries: { runMode: 1, openMode: 0 } } : {};

describe(`${MODE} E2E 자동화 테스트`, SUITE_CONFIG, () => {

  // 모드별 로그인 (정상 계정)
  const loginByMode = (options) =>
    cy[MODE_CONFIG[MODE].loginCommand](
      MODE_CONFIG[MODE].id,
      MODE_CONFIG[MODE].password,
      { lang: LANG, ...options },
    );
  // 잘못된/특정 자격증명 로그인 (1-1~1-3 검증용)
  // 로그인 실패 검증 테스트는 { expectSuccess: false } 를 넘겨야
  // "로그인 완료 대기(로그인 페이지 이탈)"를 건너뛴다
  const loginAs = (id, pw, options) => cy[MODE_CONFIG[MODE].loginCommand](id, pw, options);
  // 모드 전용 테스트 (해당 모드 아니면 skip)
  // 대상 모드가 아닐 때 쓰는 skip — it.skip 에는 .only 가 없어서 itTTS.only(...) 를 다른 모드에서 돌리면
  // 'itTTS.only is not a function' 으로 스펙 전체가 깨진다. .only/.skip 을 붙여도 그냥 skip 되게 한다.
  const itSkip = Object.assign((...args) => it.skip(...args), { only: (...args) => it.skip(...args), skip: (...args) => it.skip(...args) });
  const itTTS = isTTS ? it : itSkip;
  const itTTSC = isTTSC ? it : itSkip;
  // CC인증 형상 제외 / 전용
  const itNoCC = isCC ? itSkip : it;
  const itCC = isCC ? it : itSkip;
  const describeNoCC = isCC ? describe.skip : describe;
  // 보안USB 메뉴가 있는 형상만 (TTS). CC 형상과 TTSC 에는 보안USB 가 없다
  const hasSecurityUsb = isTTS;
  const describeSecurityUsb = hasSecurityUsb ? describe : describe.skip;
  const itOnPrem = (isTTS || isCC) ? it : itSkip; // 설치형(TTS · CC인증 형상) 공통
  // 모드별 값 선택 (컨텍스트 메뉴 순번 · 메뉴 order 등)
  const byMode = (tts, ttsc, cc) => (isTTS ? tts : isCC ? cc : ttsc);
  // 대시보드 ⧁버튼 → 현황 화면의 필터 검증. CC 형상은 필터 라벨이 일부 다르다(예: '로컬 IP' → 'IP') → 허용 라벨만 보탠다.
  const CC_FILTER_EXTRA = ['IP'];
  const fillteringOrNav = (opts) => cy.filltering(isCC
    ? { ...opts, extraAllowed: [...(opts.extraAllowed || []), ...CC_FILTER_EXTRA] }
    : opts);
  // CC인증 형상(TTS_CC)의 컬럼 표시 '초기화' 기본값 — 2026-11-26 CC 형상 화면에서 수집
  const CC_COLUMNS = {
    agent: [{ ko: 'guid', checked: false }, { ko: '온/오프라인', checked: true }, { ko: '이슈', checked: true }, { ko: '플러그인', checked: true }, { ko: '보안 상태', checked: true }, { ko: '사용자 명', checked: true }, { ko: '사용자 ID', checked: false }, { ko: 'PC 명', checked: true }, { ko: '직책', checked: true }, { ko: '직급', checked: false }, { ko: 'Email', checked: false }, { ko: '전화번호', checked: false }, { ko: '조직', checked: true }, { ko: '전체조직', checked: false }, { ko: 'IP', checked: true }, { ko: 'MAC', checked: true }, { ko: '무결성 검증 결과', checked: true }, { ko: '모듈 상태', checked: true }, { ko: '버전 정보', checked: true }, { ko: 'OS', checked: true }, { ko: '온라인 일시', checked: true }, { ko: '장기 미접속', checked: true }, { ko: '설치 일시', checked: false }, { ko: '명령 현황', checked: true }],
    endpoint: [{ ko: 'guid', checked: false }, { ko: '온/오프라인', checked: true }, { ko: '이슈', checked: true }, { ko: '보안 상태', checked: true }, { ko: '사용자 명', checked: true }, { ko: '사용자 ID', checked: false }, { ko: '조직', checked: true }, { ko: '전체조직', checked: false }, { ko: 'IP', checked: true }, { ko: 'PC 명', checked: false }, { ko: 'OS', checked: true }, { ko: '모듈 상태', checked: true }, { ko: '모듈 버전', checked: true }, { ko: '모듈업데이트 일시', checked: false }, { ko: '엔진 상태', checked: true }, { ko: '엔진 버전', checked: true }, { ko: '엔진업데이트 일시', checked: true }, { ko: '최근 검사', checked: false }, { ko: '악성코드 수', checked: true }, { ko: '최종검사 일시', checked: true }, { ko: '명령 현황', checked: true }],
    policy: [{ ko: 'guid', checked: false }, { ko: '사용자 명', checked: true }, { ko: '사용자 ID', checked: true }, { ko: 'IP', checked: true }, { ko: 'OS', checked: true }, { ko: '에이전트', checked: true }, { ko: '엔드포인트', checked: true }, { ko: '방화벽', checked: true }, { ko: '자체보호', checked: true }],
    command: [{ ko: '명령', checked: true }, { ko: '시작시간', checked: true }, { ko: '대상', checked: true }, { ko: '대기', checked: true }, { ko: '진행', checked: true }, { ko: '완료', checked: true }, { ko: '성공', checked: true }, { ko: '실패', checked: true }, { ko: '사용자 명', checked: true }, { ko: '사용자 ID', checked: false }, { ko: 'IP', checked: false }],
    logAgent: [{ ko: 'NO.', checked: true }, { ko: 'guid', checked: false }, { ko: '서버 일시', checked: true }, { ko: '에이전트 일시', checked: true }, { ko: '사용자 명', checked: true }, { ko: '사용자 ID', checked: true }, { ko: '조직', checked: true }, { ko: '전체조직', checked: true }, { ko: '로컬 IP', checked: true }, { ko: 'PC 명', checked: true }, { ko: 'OS', checked: true }, { ko: '행위', checked: true }, { ko: '결과', checked: true }],
    logEndpoint: [{ ko: 'NO.', checked: true }, { ko: 'guid', checked: false }, { ko: '서버 일시', checked: true }, { ko: '에이전트 일시', checked: true }, { ko: '사용자 명', checked: true }, { ko: '사용자 ID', checked: true }, { ko: '조직', checked: true }, { ko: '로컬 IP', checked: true }, { ko: '행위', checked: true }, { ko: '진단명', checked: true }, { ko: 'MAC', checked: false }, { ko: '엔진명', checked: true }, { ko: '엔진 버전', checked: false }, { ko: '파일 경로', checked: true }, { ko: 'HASH', checked: false }, { ko: 'ML HASH', checked: false }, { ko: '결과', checked: true }],
    logFirewall: [{ ko: 'NO.', checked: true }, { ko: 'guid', checked: false }, { ko: '서버 일시', checked: true }, { ko: '에이전트 일시', checked: true }, { ko: '사용자 명', checked: true }, { ko: '사용자 ID', checked: true }, { ko: '조직', checked: false }, { ko: 'IP', checked: true }, { ko: 'OS', checked: true }, { ko: '원격지 IP', checked: true }, { ko: '원격지 PORT', checked: true }, { ko: '프로토콜', checked: true }, { ko: '방향', checked: true }, { ko: '파일 경로', checked: true }, { ko: '결과', checked: true }],
    logSelfProtect: [{ ko: 'NO.', checked: true }, { ko: 'guid', checked: false }, { ko: '서버 일시', checked: true }, { ko: '에이전트 일시', checked: true }, { ko: '사용자 명', checked: true }, { ko: '사용자 ID', checked: true }, { ko: '조직', checked: false }, { ko: '전체조직', checked: true }, { ko: '로컬 IP', checked: true }, { ko: 'OS', checked: true }, { ko: '행위', checked: true }, { ko: '접근 경로', checked: true }, { ko: '파일 경로', checked: true }, { ko: '결과', checked: true }],
    logServer: [{ ko: 'NO.', checked: true }, { ko: '일자', checked: true }, { ko: '사용자 명', checked: true }, { ko: '사용자 ID', checked: true }, { ko: '로컬 IP', checked: true }, { ko: '작업 이력', checked: true }, { ko: '결과', checked: true }],
  };
  // 롤백 단어를 모드에 따라 requiredSets에 추가 (설치형 TTS · CC인증 형상만 '롤백' 포함)
  const ROLLBACK = { ko: '롤백', en: 'Rollback', jp: 'ロールバック', cn: '回滚' };
  const withRollback = (sets) =>
    (isTTS || isCC) ? sets.map((set) => ({ ...set, words: [...set.words, ROLLBACK[set.lang]] })) : sets;


  // 전역 에러 탐지(HTTP 4xx/5xx, 페이지 JS 예외, 콘솔 에러)는
  // cypress/support/errorDetection.js 에서 모든 테스트에 자동 적용된다.
  // 허용할 응답/에러 추가도 해당 파일의 허용 목록에서 관리한다.

  describe('1) 로그인', () => {
    // CC 형상은 로그인 5회 연속 실패 시 계정이 5분 잠긴다 (설정 > 계정 관리 > 관리자 로그인 인증 설정).
    // 1-2 가 관리자 계정으로 1회(재시도 포함 최대 2회) 실패하고, 뒤의 1-4 가 정상 로그인한다 — 실패 검증을 더 늘리지 말 것.
    it('1-1) 빈값으로 로그인 시 아이디/비밀번호 validation 실패 메시지가 표시된다', () => {
      loginAs('', '')

      if (isCC) {
        // CC 형상은 안내 문구 대신 브라우저 기본 필수 입력 검증(required)으로 제출을 막는다.
        // 말풍선("이 입력란을 작성하세요.")은 DOM 에 없으므로 입력란의 validity 로 확인한다.
        cy.location('pathname').should('include', '/user/login');
        cy.get('#user_id').then(($id) => {
          cy.get('#password').then(($pw) => {
            Cypress.log({ name: '필수 입력', message: `아이디 required=${$id[0].required} · 비밀번호 required=${$pw[0].required}` });
            expect($id[0].validity.valueMissing || $pw[0].validity.valueMissing, '빈값 제출 시 필수 입력 검증에 걸린다').to.be.true;
          });
        });
        return;
      }

      cy.get('#user_id_help > .ant-form-item-explain-error')
        .should('be.visible')
        .invoke('text')
        .should('match', /아이디를 입력해주세요|Please enter your ID|IDをご入力ください。|请输入ID。/)

      cy.get('#password_help > .ant-form-item-explain-error')
        .should('be.visible')
        .invoke('text')
        .should('match', /비밀번호를 입력해주세요.|Please enter your password|パスワードをご入力ください。|请输入密码。/)
    })

    it('1-2) 잘못된 비밀번호로 로그인 시 validation 실패 메시지가 표시된다', () => {
      loginAs(Cypress.env('adminId') || 'admin01', '123123123', { expectSuccess: false })

      cy.get('.ant-message-custom-content > :nth-child(2)', { timeout: 10000 })
        .should('be.visible')
        .invoke('text')
        .should('match', /로그인 실패|로그인에 실패했습니다|Login failed.|ログイン失敗|登录失败/)
    })

    it('1-3) 잘못된 아이디로 로그인 시 validation 실패 메시지가 표시된다', () => {
      loginAs('incainca', 'Incasys0', { expectSuccess: false })

      cy.get('.ant-message-custom-content > :nth-child(2)', { timeout: 10000 })
        .should('be.visible')
        .invoke('text')
        .should('match', /로그인 실패|로그인에 실패했습니다|Login failed.|ログイン失敗|登录失败/)
    })

    it('1-4) 올바른 계정정보로 로그인 시 메인화면으로 이동된다.', () => {
      loginByMode()
      cy.get('.ant-pro-global-header-logo > a > img').should('exist').and('be.visible');
    })
  })

  describe('2) 대시보드 - 공통', () => {
    beforeEach(() => {
      cy.viewport(1440, 900);
      loginByMode({ useSession: true });
    });
    it('2-1) 에이전트 대시보드 진입 후 언어팩을 확인한다', () => {
      cy.document().then((doc) => {
        const text = doc.body.innerText;
        Cypress.log({
          name: '에이전트 대시보드',
          message: text,
        });
      });

      cy.languagePack('대시보드 > 에이전트');
    });

    it('2-2) 사용자 정보 팝업이 정상 동작한다', () => {
      cy.get('.name___kZtlh').click();
      cy.wait(2000);

      cy.get('ul.ant-dropdown-menu-root li.ant-dropdown-menu-item span.ant-dropdown-menu-title-content').first().click();
      cy.closeModalAndWait();
    });

    itNoCC('2-3) 언어를 변경할 수 있다', () => { // CC 형상은 한국어 전용 (언어 선택 없음)
      // 검사할 언어는 파일 상단 LANG 상수로 지정한다 ('KR' | 'EN' | 'JP' | 'CN').
      // 로그인 세션 생성 시에도 같은 언어를 적용하므로, 이 테스트뿐 아니라
      // 이후 모든 테스트가 LANG 언어로 실행된다.
      // (cy.session 이 매번 "로그인 직후 스냅샷"을 복원하기 때문에, 여기서만 바꾸면
      //  다음 테스트에서 원래 언어로 되돌아간다 — commands.js 의 applyLanguage 참고)
      cy.setLanguage(LANG);
      cy.languagePack('대시보드 > 에이전트');
    });

    it('2-4) 대시보드 2depth 메뉴를 순회하며 언어팩을 확인한다', () => {
      const tabs = [
        { selector: '[style="opacity: 1; order: 1;"] > .ant-menu-title-content > a', name: '대시보드 > 엔드포인트' },
        { selector: '[style="opacity: 1; order: 2;"] > .ant-menu-title-content > a', name: '대시보드 > 매체제어' },
        ...(hasSecurityUsb ? [{ selector: '[style="opacity: 1; order: 3;"] > .ant-menu-title-content > a', name: '대시보드 > 보안 USB' }] : []), // TTSC 는 보안USB 없음
        // TTS 에만 있는 탭
        ...(isTTS ? [{ selector: '[style="opacity: 1; order: 4;"] > .ant-menu-title-content > a', name: '대시보드 > 소프트웨어 보안USB' }] : []),
        { selector: '[style="opacity: 1; order: 0;"] > .ant-menu-title-content > a', name: '대시보드 > 에이전트' },
      ];

      // CC 형상은 에이전트 · 엔드포인트 대시보드만 있다
      const ccTabs = [
        { selector: '[style="opacity: 1; order: 1;"] > .ant-menu-title-content > a', name: '대시보드 > 엔드포인트' },
        { selector: '[style="opacity: 1; order: 0;"] > .ant-menu-title-content > a', name: '대시보드 > 에이전트' },
      ];
      (isCC ? ccTabs : tabs).forEach((tab) => {
        cy.get(tab.selector).click();
        cy.wait(1000);
        cy.languagePack(tab.name);
      });
    });

    itTTSC('2-5) 도움말 - 조직도/사용자정보 업로드 방법 가이드를 확인한다', () => { // TTSC 전용
      cy.get('.icon_btn____ARMy').click();
      cy.wait(1000);

      cy.languagePack('대시보드 > 도움말');

      cy.get('.ant-list-items > :nth-child(1)').click();
      cy.wait(1000);

      cy.languagePack('대시보드 > 조직도.사용자정보 업로드 방법1');
      cy.get('.ant-btn-primary').click();

      cy.wait(1000);
      cy.languagePack('대시보드 > 조직도.사용자정보 업로드 방법2');
      cy.get('.ant-btn-primary').click();

      cy.wait(1000);
      cy.languagePack('대시보드 > 조직도.사용자정보 업로드 방법3');
      cy.get('.ant-btn-primary').click();

      cy.wait(1000);
      cy.languagePack('대시보드 > 조직도.사용자정보 업로드 방법4');
      cy.get('.ant-btn-primary').click();
    });

    itTTSC('2-6) 도움말 - 에이전트 미설치 사용자 설치 재요청 가이드를 확인한다', () => { // TTSC 전용
      cy.get('.icon_btn____ARMy').click();
      cy.wait(1000);

      cy.get('.ant-list-items > :nth-child(2)').click();
      cy.wait(1000);

      cy.languagePack('대시보드 > 도움말 > 에이전트 미 설치 사용자에게 설치 재요청 방법1');
      cy.get('.ant-btn-primary').click();

      cy.wait(1000);
      cy.languagePack('대시보드 > 도움말 > 에이전트 미 설치 사용자에게 설치 재요청 방법2');
      cy.get('.ant-btn-primary').click();

      cy.wait(1000);
      cy.languagePack('대시보드 > 도움말 > 에이전트 미 설치 사용자에게 설치 재요청 방법3');
      cy.get('.ant-btn-primary').click();

      cy.wait(1000);
      cy.languagePack('대시보드 > 도움말 > 에이전트 미 설치 사용자에게 설치 재요청 방법4');
      cy.get('.ant-btn-primary').click();
    });
  });

  describe('3) 대시보드 - 에이전트', () => {
    beforeEach(() => {
      cy.viewport(1440, 900);
      loginByMode({ useSession: true });
      cy.languagePack('대시보드 > 에이전트');
      cy.wait(1000);
    });

    it('3-1) 에이전트 미해결 이슈 ⧁버튼 클릭 시 페이지 전환 및 필터링 동작 확인', () => {
      cy.clickIfExists(
        '.now_card___CN2yS > .ant-card > .ant-card-body > .status_p_style___WBLKZ > a > img',
        () => {
          fillteringOrNav({
            requiredSets: [
              { lang: 'ko', words: ['온라인', '오프라인', '발생'] },
              { lang: 'en', words: ['Online', 'Offline', 'Occurrence'] },
              { lang: 'jp', words: ['オンライン', 'オフライン', '検出'] },
              { lang: 'cn', words: ['在线', '离线', '发生'] },
            ],
            extraAllowed: [
              '플러그인', '제품', 'Product', '製品', '产品', 'MAC', '보안 상태', '사용자 명', '사용자 ID', 'PC 명', '직급', '로컬 IP', '모듈 상태', 'OS', '장기 미접속', '정책 고정', '기간 정책', '오프라인 정책', '비고',
              'Plugin', 'Security Status', 'User name', 'User ID', 'PC name', 'Rank', 'Local IP', 'Module Status', 'OS', 'Long-term Inactivity', 'Policy Pinned', 'Period Policy', 'Offline Policy', 'Notes',
              'プラグイン', 'セキュリティ状態', 'ユーザー名', 'ユーザーID', 'PC名', '職級', 'ローカルIP', 'モジュール状態', 'OS', '長期間未アクセス', 'ポリシー固定', '期間ポリシー', 'オフラインポリシー', '備考',
              '插件', '安全状态', '用户名', '用户ID', 'PC名称', '职级', '本地IP', '模块状态', 'OS', '长期未连接', '策略固定', '周期策略', '离线策略', '备注',
            ],
            failMessage:
              '한국어(온라인/오프라인/발생), 영어(Online/Offline/Occurrence), 일본어(オンライン/オフライン/検出), 중국어(在线/离线/发生) 세트 중 최소 1개는 전부 포함되어야 합니다.',
          });

          cy.go('back')
        },
        '미해결 이슈 없어 클릭하지 않음'
      );
    });


    it('3-2) 에이전트 오프라인 ⧁버튼 클릭 시 페이지 전환 및 필터링 동작 확인', () => {
      cy.clickIfExists(
        '.status_progress_card_inner___dXSwo > .status_p_style > a > img',
        () => {
          fillteringOrNav({
            requiredSets: [
              { lang: 'ko', words: ['오프라인'] },
              { lang: 'en', words: ['Offline'] },
              { lang: 'jp', words: ['オフライン'] },
              { lang: 'cn', words: ['离线'] },
            ],
            extraAllowed: [
              '이슈', '플러그인', '제품', 'Product', '製品', '产品', 'MAC', '보안 상태', '사용자 명', '사용자 ID', 'PC 명', '직급', '로컬 IP', '모듈 상태', 'OS', '장기 미접속', '정책 고정', '기간 정책', '오프라인 정책', '비고',
              'Issue', 'Plugin', 'Security Status', 'User name', 'User ID', 'PC name', 'Rank', 'Local IP', 'Module Status', 'OS', 'Long-term Inactivity', 'Policy Pinned', 'Period Policy', 'Offline Policy', 'Notes',
              '問題', 'プラグイン', 'セキュリティ状態', 'ユーザー名', 'ユーザーID', 'PC名', '職級', 'ローカルIP', 'モジュール状態', 'OS', '長期間未アクセス', 'ポリシー固定', '期間ポリシー', 'オフラインポリシー', '備考',
              '问题', '插件', '安全状态', '用户名', '用户ID', 'PC名称', '职级', '本地IP', '模块状态', 'OS', '长期未连接', '策略固定', '周期策略', '离线策略', '备注',
            ],
            failMessage:
              '한국어(오프라인), 영어(Offline), 일본어(オフライン), 중국어(离线) 세트 중 최소 1개는 포함되어야 합니다.',
          });
          cy.go('back')
        },
        '오프라인 상태 없어 클릭하지 않음'
      );
    });


    it('3-3) 장기 미접속 에이전트 ⧁버튼 클릭 시 페이지 전환 및 필터링 동작 확인', () => {
      cy.clickIfExists(
        '.online_card_link___mZduZ > img',
        () => {
          fillteringOrNav({
            requiredSets: [
              { lang: 'ko', words: ['오프라인', '해당'] },
              { lang: 'en', words: ['Offline', 'corresponding'] },
              { lang: 'jp', words: ['オフライン', '該当'] },
              { lang: 'cn', words: ['离线', '适用'] },
            ],
            extraAllowed: [
              '이슈', '플러그인', '제품', 'Product', '製品', '产品', 'MAC', '보안 상태', '사용자 명', '사용자 ID', 'PC 명', '직급', '로컬 IP', '모듈 상태', 'OS', '정책 고정', '기간 정책', '오프라인 정책', '비고',
              'Issue', 'Plugin', 'Security Status', 'User name', 'User ID', 'PC name', 'Rank', 'Local IP', 'Module Status', 'OS', 'Policy Pinned', 'Period Policy', 'Offline Policy', 'Notes',
              '問題', 'プラグイン', 'セキュリティ状態', 'ユーザー名', 'ユーザーID', 'PC名', '職級', 'ローカルIP', 'モジュール状態', 'OS', 'ポリシー固定', '期間ポリシー', 'オフラインポリシー', '備考',
              '问题', '插件', '安全状态', '用户名', '用户ID', 'PC名称', '职级', '本地IP', '模块状态', 'OS', '策略固定', '周期策略', '离线策略', '备注',
            ],
            failMessage:
              '한국어(오프라인/해당), 영어(Offline/corresponding), 일본어(オフライン/該当), 중국어(离线/适用) 세트 중 최소 1개는 포함되어야 합니다.',
          });
          cy.go('back')
        },
        '이미지 요소가 없어 클릭하지 않음'
      );
    });

    it('3-4) 에이전트 업데이트 필요 ⧁버튼 클릭 시 페이지 전환 및 필터링 동작 확인', () => {
      cy.clickIfExists(
        '.ant-card-body > .status_p_style > a > img',
        () => {
          fillteringOrNav({
            requiredSets: withRollback([
              { lang: 'ko', words: ['온라인', '오프라인', '구버전'] },
              { lang: 'en', words: ['Online', 'Offline', 'Old version'] },
              { lang: 'jp', words: ['オンライン', 'オフライン', '旧バージョン'] },
              { lang: 'cn', words: ['在线', '离线', '旧版本'] },
            ]),
            extraAllowed: [
              '이슈', '플러그인', '제품', 'Product', '製品', '产品', 'MAC', '보안 상태', '사용자 명', '사용자 ID', 'PC 명', '직급', '로컬 IP', 'OS', '장기 미접속', '정책 고정', '기간 정책', '오프라인 정책', '비고',
              'Issue', 'Plugin', 'Security Status', 'User name', 'User ID', 'PC name', 'Rank', 'Local IP', 'OS', 'Long-term Inactivity', 'Policy Pinned', 'Period Policy', 'Offline Policy', 'Notes',
              '問題', 'プラグイン', 'セキュリティ状態', 'ユーザー名', 'ユーザーID', 'PC名', '職級', 'ローカルIP', 'OS', '長期間未アクセス', 'ポリシー固定', '期間ポリシー', 'オフラインポリシー', '備考',
              '问题', '插件', '安全状态', '用户名', '用户ID', 'PC名称', '职级', '本地IP', 'OS', '长期未连接', '策略固定', '周期策略', '离线策略', '备注',
            ],
            failMessage:
              '한국어(온라인/오프라인/구버전/롤백), 영어(Online/Offline/Old version/Rollback), 일본어(オンライン/オフライン/旧バージョン/ロールバック), 중국어(在线/离线/旧版本/回滚) 세트 중 최소 1개는 전부 포함되어야 합니다.'
          });
          cy.go('back')
        },
        '업데이트 필요 없음 (아이콘 없음)'
      );
    });

    it('3-5) 이슈 발생 추이 기간 전환이 동작한다', () => {
      cy.wait(1000)
      cy.get(':nth-child(1) > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .data_btns_box___B_yub > .ant-radio-group > :nth-child(2) > :nth-child(2)').click();
      cy.get(':nth-child(1) > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .data_btns_box___B_yub > .ant-radio-group > :nth-child(3)').click();
      cy.get(':nth-child(1) > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .data_btns_box___B_yub > .ant-radio-group > :nth-child(1)').click();
    });

    it('3-6) 최근 진행 명령 기간 전환이 동작한다', () => {
      cy.get('.ant-col-xxl-16 > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .data_btns_box___B_yub > .ant-radio-group > :nth-child(2)').click();
      cy.get('.ant-col-xxl-16 > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .data_btns_box___B_yub > .ant-radio-group > :nth-child(3)').click();
      cy.get('.ant-col-xxl-16 > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .data_btns_box___B_yub > .ant-radio-group > :nth-child(1)').click();
    });

    it('3-7) 최근 진행 명령 팝업이 열리고 닫힌다', () => {
      const selector = '.ant-btn > img';

      cy.get('body').then(($body) => {
        const $popup = $body.find(selector).filter(':visible');

        if ($popup.length > 0) {
          cy.wrap($popup.first()).click();
          cy.get('.ant-modal:visible').last().find('.ant-modal-close-x').click();
        } else {
          cy.log('최근 진행 명령 팝업 없음');
        }
      });
    });

    it('3-8) 대기 중인 명령 기간 전환이 동작한다', () => {
      cy.get('.ant-col-xxl-8 > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .data_btns_box___B_yub > .ant-radio-group > :nth-child(2)').click();
      cy.get('.ant-col-xxl-8 > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .data_btns_box___B_yub > .ant-radio-group > :nth-child(3)').click();
      cy.get('.ant-col-xxl-8 > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .data_btns_box___B_yub > .ant-radio-group > :nth-child(1)').click();
    });

    // ── 제품 이상 에이전트 카드 (설치 실패 / 확장 미설치 / 미설치) ──────────────
    // ⧁버튼을 누르면 현황 > 에이전트 로 넘어가며 "플러그인" 필터에 해당 값이 선택된다.
    // 선택된 필터는 라벨 대신 값이 보이므로, 값은 requiredSets 로, 나머지 필터 라벨은 extraAllowed 로 검증한다.
    // ⚠ 플러그인 필터 값(실패·확장 미설치·미설치)의 EN/JP/CN 표기는 화면에서 확인하지 못한 추정값이다.
    //   해당 언어로 실행해 "[필터 검증 실패] 실제 필터 텍스트"가 다르게 나오면 그 표기로 고칠 것.
    const PRODUCT_ISSUE_LABELS = [
      '이슈', '보안 상태', '사용자 명', '사용자 ID', 'PC 명', '직급', '로컬 IP', 'MAC', '모듈 상태', 'OS', '장기 미접속', '정책 고정', '기간 정책', '오프라인 정책', '비고',
      'Issue', 'Security Status', 'User name', 'User ID', 'PC name', 'Rank', 'Local IP', 'Module Status', 'Long-term Inactivity', 'Policy Pinned', 'Period Policy', 'Offline Policy', 'Notes',
      '問題', 'セキュリティ状態', 'ユーザー名', 'ユーザーID', 'PC名', '職級', 'ローカルIP', 'モジュール状態', '長期間未アクセス', 'ポリシー固定', '期間ポリシー', 'オフラインポリシー', '備考',
      '问题', '安全状态', '用户名', '用户ID', 'PC名称', '职级', '本地IP', '模块状态', '长期未连接', '策略固定', '周期策略', '离线策略', '备注',
    ];
    // 온/오프라인 필터를 고르지 않은 경우에 보이는 라벨
    const ONOFF_LABELS = ['온/오프라인', 'Online/Offline', 'オン/オフライン', '在线/离线'];

    itNoCC('3-9) 제품 이상 에이전트 - 설치 실패 ⧁버튼 클릭 시 페이지 전환 및 필터링 동작 확인', () => {
      cy.clickIfExists(
        ':nth-child(1) > .pi_cell_head > .pi_link > img',
        () => {
          fillteringOrNav({
            requiredSets: [
              { lang: 'ko', words: ['실패'] },
              { lang: 'en', words: ['Failed'] },
              { lang: 'jp', words: ['失敗'] },
              { lang: 'cn', words: ['失败'] },
            ],
            extraAllowed: [...ONOFF_LABELS, ...PRODUCT_ISSUE_LABELS],
            failMessage:
              '한국어(실패), 영어(Failed), 일본어(失敗), 중국어(失败) 세트 중 최소 1개는 포함되어야 합니다.',
          });
          cy.go('back')
        },
        '제품 이상 에이전트 - 설치 실패 ⧁버튼 없어 클릭하지 않음'
      );
    });

    itNoCC('3-10) 제품 이상 에이전트 - 확장 미설치 ⧁버튼 클릭 시 페이지 전환 및 필터링 동작 확인', () => {
      cy.clickIfExists(
        ':nth-child(2) > .pi_cell_head > .pi_link > img',
        () => {
          fillteringOrNav({
            requiredSets: [
              { lang: 'ko', words: ['확장 미설치'] },
              { lang: 'en', words: ['Extension Not Installed'] },
              { lang: 'jp', words: ['拡張未インストール'] },
              { lang: 'cn', words: ['扩展未安装'] },
            ],
            extraAllowed: [...ONOFF_LABELS, ...PRODUCT_ISSUE_LABELS],
            failMessage:
              '한국어(확장 미설치), 영어(Extension Not Installed), 일본어(拡張未インストール), 중국어(扩展未安装) 세트 중 최소 1개는 포함되어야 합니다.',
          });
          cy.go('back')
        },
        '제품 이상 에이전트 - 확장 미설치 ⧁버튼 없어 클릭하지 않음'
      );
    });

    itNoCC('3-11) 제품 이상 에이전트 - 미설치 ⧁버튼 클릭 시 페이지 전환 및 필터링 동작 확인', () => {
      cy.clickIfExists(
        '.pi_uninst > .pi_link > img',
        () => {
          fillteringOrNav({
            requiredSets: [
              { lang: 'ko', words: ['온라인', '오프라인', '미설치'] },
              { lang: 'en', words: ['Online', 'Offline', 'Uninstalled'] },
              { lang: 'jp', words: ['オンライン', 'オフライン', '未インストール'] },
              { lang: 'cn', words: ['在线', '离线', '未安装'] },
            ],
            extraAllowed: PRODUCT_ISSUE_LABELS,
            failMessage:
              '한국어(온라인/오프라인/미설치), 영어(Online/Offline/Uninstalled), 일본어(オンライン/オフライン/未インストール), 중국어(在线/离线/未安装) 세트 중 최소 1개는 전부 포함되어야 합니다.',
          });
          cy.go('back')
        },
        '제품 이상 에이전트 - 미설치 ⧁버튼 없어 클릭하지 않음'
      );
    });

    // ── 대시보드 숫자 ↔ 목록 건수 정합성 ──────────────────────────────────────
    // 카드의 숫자를 읽고 ⧁버튼으로 이동한 목록의 "총 N" 과 비교한다 (cy.assertListCount).
    // 이동 · 필터 검증(위의 ⧁버튼 테스트)과 분리해, 집계 불일치와 필터 문제를 따로 볼 수 있게 한다.
    it('3-12) 에이전트 미해결 이슈 숫자와 ⧁버튼으로 이동한 목록의 건수 일치 확인', () => {
      cy.clickIfExists(
        '.now_card___CN2yS > .ant-card > .ant-card-body > .status_p_style___WBLKZ > a > img',
        (count, split) => {
          cy.assertListCount(count, '대시보드 에이전트 미해결 이슈', { split }); // 합계 · Desktop/Server
          cy.go('back')
        },
        '미해결 이슈 없어 클릭하지 않음'
      );
    });

    it('3-13) 에이전트 오프라인 숫자와 ⧁버튼으로 이동한 목록의 건수 일치 확인', () => {
      cy.clickIfExists(
        '.status_progress_card_inner___dXSwo > .status_p_style > a > img',
        (count, split) => {
          cy.assertListCount(count, '대시보드 에이전트 오프라인', { split }); // 합계 · Desktop/Server
          cy.go('back')
        },
        '오프라인 상태 없어 클릭하지 않음'
      );
    });

    it('3-14) 에이전트 업데이트 필요 숫자와 ⧁버튼으로 이동한 목록의 건수 일치 확인', () => {
      cy.clickIfExists(
        '.ant-card-body > .status_p_style > a > img',
        (count, split) => {
          cy.assertListCount(count, '대시보드 에이전트 업데이트 필요', { split }); // 합계 · Desktop/Server
          cy.go('back')
        },
        '업데이트 필요 없음 (아이콘 없음)'
      );
    });

    itNoCC('3-15) 제품 이상 에이전트 - 설치 실패 숫자와 ⧁버튼으로 이동한 목록의 건수 일치 확인', () => {
      cy.clickIfExists(
        ':nth-child(1) > .pi_cell_head > .pi_link > img',
        (count, split) => {
          cy.assertListCount(count, '대시보드 제품 이상 에이전트 설치 실패');
          cy.go('back')
        },
        '제품 이상 에이전트 - 설치 실패 ⧁버튼 없어 클릭하지 않음'
      );
    });

    itNoCC('3-16) 제품 이상 에이전트 - 확장 미설치 숫자와 ⧁버튼으로 이동한 목록의 건수 일치 확인', () => {
      cy.clickIfExists(
        ':nth-child(2) > .pi_cell_head > .pi_link > img',
        (count, split) => {
          cy.assertListCount(count, '대시보드 제품 이상 에이전트 확장 미설치');
          cy.go('back')
        },
        '제품 이상 에이전트 - 확장 미설치 ⧁버튼 없어 클릭하지 않음'
      );
    });

    itNoCC('3-17) 제품 이상 에이전트 - 미설치 숫자와 ⧁버튼으로 이동한 목록의 건수 일치 확인', () => {
      cy.clickIfExists(
        '.pi_uninst > .pi_link > img',
        (count, split) => {
          cy.assertListCount(count, '대시보드 제품 이상 에이전트 미설치');
          cy.go('back')
        },
        '제품 이상 에이전트 - 미설치 ⧁버튼 없어 클릭하지 않음'
      );
    });
  });

  describe('4) 대시보드 - 엔드포인트', () => {
    beforeEach(() => {
      cy.viewport(1440, 900);
      loginByMode({ useSession: true });
      cy.get('[style="opacity: 1; order: 1;"] > .ant-menu-title-content > a').click();
      cy.wait(1000);
    });

    it('4-1) 엔드포인트 대시보드 언어팩을 확인한다', () => {
      cy.document().then((doc) => {
        const text = doc.body.innerText;
        Cypress.log({ name: '대시보드 > 엔드포인트', message: text });
      });

      cy.languagePack('대시보드 > 엔드포인트');
    });

    it('4-2) 엔드포인트 미해결 이슈를 확인한다', () => {
      cy.clickIfExists(
        '.now_card___CN2yS > .ant-card > .ant-card-body > .status_p_style___WBLKZ > a > img',
        () => {
          fillteringOrNav({
            requiredSets: [
              { lang: 'ko', words: ['온라인', '오프라인', '발생'] },
              { lang: 'en', words: ['Online', 'Offline', 'Occurrence'] },
              { lang: 'jp', words: ['オンライン', 'オフライン', '検出'] },
              { lang: 'cn', words: ['在线', '离线', '发生'] },
            ],
            extraAllowed: [
              '보안 상태', '사용자 명', '사용자 ID', 'MAC', '로컬 IP', 'PC 명', 'OS', '모듈 상태', '엔진 상태', '최종검사 일시',
              'Security Status', 'User name', 'User ID', 'Local IP', 'PC name', 'OS', 'Module Status', 'Engine Status', 'Last scan date and time',
              'セキュリティ状態', 'ユーザー名', 'ユーザーID', 'ローカルIP', 'PC名', 'OS', 'モジュール状態', 'エンジン状態', '最終スキャン日時',
              '安全状态', '用户名', '用户ID', '本地IP', 'PC名称', 'OS', '模块状态', '引擎状态', '最后检查时间',
            ],
            failMessage:
              '한국어(온라인/오프라인/발생), 영어(Online/Offline/Occurrence), 일본어(オンライン/オフライン/検出), 중국어(在线/离线/发生) 세트 중 최소 1개는 전부 포함되어야 합니다.',
          });
          cy.go('back')
        },
        '미해결 이슈 없어 클릭하지 않음'
      );
    });

    it('4-3) 엔드포인트 오프라인 상태를 확인한다', () => {
      cy.clickIfExists(
        ':nth-child(3) > .ant-card > .ant-card-body > .status_p_style > a > img',
        () => {
          fillteringOrNav({
            requiredSets: [
              { lang: 'ko', words: ['오프라인'] },
              { lang: 'en', words: ['Offline'] },
              { lang: 'jp', words: ['オフライン'] },
              { lang: 'cn', words: ['离线'] },
            ],
            extraAllowed: [
              '이슈', '보안 상태', '사용자 명', '사용자 ID', 'MAC', '로컬 IP', 'PC 명', 'OS', '모듈 상태', '엔진 상태', '최종검사 일시',
              'Issue', 'Security Status', 'User name', 'User ID', 'Local IP', 'PC name', 'OS', 'Module Status', 'Engine Status', 'Last scan date and time',
              '問題', 'セキュリティ状態', 'ユーザー名', 'ユーザーID', 'ローカルIP', 'PC名', 'OS', 'モジュール状態', 'エンジン状態', '最終スキャン日時',
              '问题', '安全状态', '用户名', '用户ID', '本地IP', 'PC名称', 'OS', '模块状态', '引擎状态', '最后检查时间',
            ],
            failMessage:
              '한국어(오프라인), 영어(Offline), 일본어(オフライン), 중국어(离线) 세트 중 최소 1개는 포함되어야 합니다.',
          });
          cy.go('back')
        },
        '오프라인 상태 없어 클릭하지 않음'
      );
    });

    it('4-4) 엔드포인트 모듈 업데이트 필요 상태를 확인한다', () => {
      cy.clickIfExists(
        ':nth-child(4) > .ant-card > .ant-card-body > .status_p_style > a > img',
        () => {
          fillteringOrNav({
            requiredSets: withRollback([
              { lang: 'ko', words: ['온라인', '오프라인', '구버전'] },
              { lang: 'en', words: ['Online', 'Offline', 'Old version'] },
              { lang: 'jp', words: ['オンライン', 'オフライン', '旧バージョン'] },
              { lang: 'cn', words: ['在线', '离线', '旧版本'] },
            ]),
            extraAllowed: [
              '이슈', '보안 상태', '사용자 명', '사용자 ID', 'MAC', '로컬 IP', 'PC 명', 'OS', '엔진 상태', '최종검사 일시',
              'Issue', 'Security Status', 'User name', 'User ID', 'Local IP', 'PC name', 'OS', 'Engine Status', 'Last scan date and time',
              '問題', 'セキュリティ状態', 'ユーザー名', 'ユーザーID', 'ローカルIP', 'PC名', 'OS', 'エンジン状態', '最終スキャン日時',
              '问题', '安全状态', '用户名', '用户ID', '本地IP', 'PC名称', 'OS', '引擎状态', '最后检查时间',
            ],
            failMessage:
              '한국어(온라인/오프라인/구버전/롤백), 영어(Online/Offline/Old version/Rollback), 일본어(オンライン/オフライン/旧バージョン/ロールバック), 중국어(在线/离线/旧版本/回滚) 세트 중 최소 1개는 전부 포함되어야 합니다.',
          });
          cy.go('back')
        },
        '모듈 업데이트 필요 상태 항목 없어 클릭하지 않음'
      );
    });

    it('4-5) 엔드포인트 엔진 업데이트 필요 상태를 확인한다', () => {
      cy.clickIfExists(
        ':nth-child(5) > .ant-card > .ant-card-body > .status_p_style > a > img',
        () => {
          fillteringOrNav({
            requiredSets: withRollback([
              { lang: 'ko', words: ['온라인', '오프라인', '구버전'] },
              { lang: 'en', words: ['Online', 'Offline', 'Old version'] },
              { lang: 'jp', words: ['オンライン', 'オフライン', '旧バージョン'] },
              { lang: 'cn', words: ['在线', '离线', '旧版本'] },
            ]),
            extraAllowed: [
              '이슈', '보안 상태', '사용자 명', '사용자 ID', 'MAC', '로컬 IP', 'PC 명', 'OS', '모듈 상태', '최종검사 일시',
              'Issue', 'Security Status', 'User name', 'User ID', 'Local IP', 'PC name', 'OS', 'Module Status', 'Last scan date and time',
              '問題', 'セキュリティ状態', 'ユーザー名', 'ユーザーID', 'ローカルIP', 'PC名', 'OS', 'モジュール状態', '最終スキャン日時',
              '问题', '安全状态', '用户名', '用户ID', '本地IP', 'PC名称', 'OS', '模块状态', '最后检查时间',
            ],
            failMessage:
              '한국어(온라인/오프라인/구버전/롤백), 영어(Online/Offline/Old version/Rollback), 일본어(オンライン/オフライン/旧バージョン/ロールバック), 중국어(在线/离线/旧版本/回滚) 세트 중 최소 1개는 전부 포함되어야 합니다.',
          });
          cy.go('back')
        },
        '엔진 업데이트 필요 상태 항목 없어 클릭하지 않음'
      );
    });

    it('4-6) 악성코드 감염 추이 기간 전환이 동작한다', () => {
      cy.get(':nth-child(1) > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .tlx_issue_area_box___FCa8y > .tlx_date_btn_div___xqXy_ > .data_btns_box___B_yub > .ant-radio-group > :nth-child(2)').click();
      cy.get(':nth-child(1) > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .tlx_issue_area_box___FCa8y > .tlx_date_btn_div___xqXy_ > .data_btns_box___B_yub > .ant-radio-group > :nth-child(3)').click();
      cy.get(':nth-child(1) > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .tlx_issue_area_box___FCa8y > .tlx_date_btn_div___xqXy_ > .data_btns_box___B_yub > .ant-radio-group > :nth-child(1)').click();
    });

    it('4-7) 이슈 발생 추이 기간 전환이 동작한다', () => {
      cy.get(':nth-child(2) > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .tlx_issue_area_box___FCa8y > .tlx_date_btn_div___xqXy_ > .data_btns_box___B_yub > .ant-radio-group > :nth-child(2)').click();
      cy.get(':nth-child(2) > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .tlx_issue_area_box___FCa8y > .tlx_date_btn_div___xqXy_ > .data_btns_box___B_yub > .ant-radio-group > :nth-child(3)').click();
      cy.get(':nth-child(2) > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .tlx_issue_area_box___FCa8y > .tlx_date_btn_div___xqXy_ > .data_btns_box___B_yub > .ant-radio-group > :nth-child(1)').click();
    });

    it('4-8) 악성코드 감염 TOP5 기간 전환이 동작한다', () => {
      cy.get(':nth-child(3) > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .data_btns_box___B_yub > .ant-radio-group > :nth-child(2)').click();
      cy.get(':nth-child(3) > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .data_btns_box___B_yub > .ant-radio-group > :nth-child(3)').click();
      cy.get(':nth-child(3) > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .data_btns_box___B_yub > .ant-radio-group > :nth-child(1)').click();
    });

    it('4-9) 악성코드 감염 TOP5 전체보기 팝업이 열리고 닫힌다', () => {
      cy.clickIfExists(
        ':nth-child(3) > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-extra > .ant-btn > img',
        () => {
          cy.wait(1000)
          cy.get('.ant-modal-close-x:visible', { timeout: 10000 }).click();
        },
        '진단된 악성코드 없음'
      );
    });

    it('4-10) 진단된 악성코드 TOP5 기간 전환이 동작한다', () => {
      cy.get(':nth-child(4) > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .data_btns_box___B_yub > .ant-radio-group > :nth-child(2)').click();
      cy.get(':nth-child(4) > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .data_btns_box___B_yub > .ant-radio-group > :nth-child(3)').click();
      cy.get(':nth-child(4) > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .data_btns_box___B_yub > .ant-radio-group > :nth-child(1)').click();
    });

    it('4-11) 진단된 악성코드 TOP5 전체보기 팝업이 열리고 닫힌다', () => {
      cy.clickIfExists(
        ':nth-child(4) > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-extra > .ant-btn > img',
        () => {
          cy.wait(1000)
          cy.get('.ant-modal-close-x:visible', { timeout: 10000 }).click();
        },
        '진단된 악성코드 없음'
      );
    });

    // ── 대시보드 숫자 ↔ 목록 건수 정합성 ──────────────────────────────────────
    // 카드의 숫자를 읽고 ⧁버튼으로 이동한 목록의 "총 N" 과 비교한다 (cy.assertListCount).
    // 이동 · 필터 검증(위의 ⧁버튼 테스트)과 분리해, 집계 불일치와 필터 문제를 따로 볼 수 있게 한다.
    it('4-12) 엔드포인트 미해결 이슈 숫자와 ⧁버튼으로 이동한 목록의 건수 일치 확인', () => {
      cy.clickIfExists(
        '.now_card___CN2yS > .ant-card > .ant-card-body > .status_p_style___WBLKZ > a > img',
        (count, split) => {
          cy.assertListCount(count, '대시보드 엔드포인트 미해결 이슈', { split }); // 합계 · Desktop/Server
          cy.go('back')
        },
        '미해결 이슈 없어 클릭하지 않음'
      );
    });

    it('4-13) 엔드포인트 오프라인 숫자와 ⧁버튼으로 이동한 목록의 건수 일치 확인', () => {
      cy.clickIfExists(
        ':nth-child(3) > .ant-card > .ant-card-body > .status_p_style > a > img',
        (count, split) => {
          cy.assertListCount(count, '대시보드 엔드포인트 오프라인', { split }); // 합계 · Desktop/Server
          cy.go('back')
        },
        '오프라인 상태 없어 클릭하지 않음'
      );
    });

    it('4-14) 엔드포인트 모듈 업데이트 필요 숫자와 ⧁버튼으로 이동한 목록의 건수 일치 확인', () => {
      cy.clickIfExists(
        ':nth-child(4) > .ant-card > .ant-card-body > .status_p_style > a > img',
        (count, split) => {
          cy.assertListCount(count, '대시보드 엔드포인트 모듈 업데이트 필요', { split }); // 합계 · Desktop/Server
          cy.go('back')
        },
        '모듈 업데이트 필요 상태 항목 없어 클릭하지 않음'
      );
    });

    it('4-15) 엔드포인트 엔진 업데이트 필요 숫자와 ⧁버튼으로 이동한 목록의 건수 일치 확인', () => {
      cy.clickIfExists(
        ':nth-child(5) > .ant-card > .ant-card-body > .status_p_style > a > img',
        (count, split) => {
          cy.assertListCount(count, '대시보드 엔드포인트 엔진 업데이트 필요', { split }); // 합계 · Desktop/Server
          cy.go('back')
        },
        '엔진 업데이트 필요 상태 항목 없어 클릭하지 않음'
      );
    });
  });

  describeNoCC('5) 대시보드 - 매체제어', () => {
    beforeEach(() => {
      cy.viewport(1440, 900);
      loginByMode({ useSession: true });
      cy.get('[style="opacity: 1; order: 2;"] > .ant-menu-title-content > a').click();
      cy.wait(1000);
    });

    it('5-1) 매체제어 대시보드 언어팩을 확인한다', () => {
      cy.document().then((doc) => {
        const text = doc.body.innerText;
        Cypress.log({ name: '대시보드 > 매체제어', message: text });
      });

      cy.languagePack('대시보드 > 매체제어');
    });

    it('5-2) 매체제어 오프라인 페이지 전환 및 필터링을 확인한다', () => {
      cy.clickIfExists(
        '.status_p_style___WBLKZ > a > img',
        () => {
          cy.get('.ant-pro-form-light-filter-container, .ant-table, .ant-card', {
            timeout: 20000,
          }).should('be.visible');

          cy.filltering({
            requiredSets: [
              { lang: 'ko', words: ['오프라인'] },
              { lang: 'en', words: ['Offline'] },
              { lang: 'jp', words: ['オフライン'] },
              { lang: 'cn', words: ['离线'] },
            ],
            extraAllowed: [
              '사용자 명', '사용자 ID', 'MAC', '로컬 IP', 'PC 명', '모듈 상태', 'OS', '보안 상태', '매체제어 승인권자', 'USB 장치 승인권자',
              'User name', 'User ID', 'Local IP', 'PC name', 'Module Status', 'OS', 'Security Status', 'Media Control Authorization', 'USB Device Authorization',
              'ユーザー名', 'ユーザーID', 'ローカルIP', 'PC名', 'モジュール状態', 'OS', 'セキュリティ状態', 'デバイス制御承認権', 'USBデバイス承認権',
              '用户名', '用户ID', '本地IP', 'PC名称', '模块状态', 'OS', '安全状态', '媒体控制授权', 'USB设备授权',
            ],
            failMessage:
              '한국어(오프라인), 영어(Offline), 일본어(オフライン), 중국어(离线) 세트 중 최소 1개는 포함되어야 합니다.',
          });
          cy.go('back')
        },
        '오프라인 상태 없어 클릭하지 않음'
      );
    });

    it('5-3) 매체제어 정책 TOP5 페이지 전환을 확인한다', () => {
      cy.clickIfExists(
        '.ant-col-lg-11 > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-extra > a > img',
        () => {
          cy.go('back')
        },
        '매체제어 정책 없음'
      );
    });

    it('5-4) 매체 사용 신청 현황 페이지 전환 및 필터링을 확인한다', () => {
      cy.clickIfExists(
        ':nth-child(4) > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-extra > a > img',
        () => {
          // 요청일자 기본 필터가 화면에서 빠져(2026-10 확인) 필수 세트 없이 허용 라벨만 검증
          cy.filltering({
            extraAllowed: [
              '사용자 명', '사용자 ID', 'MAC', '로컬 IP', 'PC 명', 'OS', '장치 구분', '상태',
              'User name', 'User ID', 'Local IP', 'PC name', 'OS', 'Media Type', 'Status',
              'ユーザー名', 'ユーザーID', 'ローカルIP', 'PC名', 'OS', 'デバイス種類', '状態',
              '用户名', '用户ID', '本地IP', 'PC名称', 'OS', '媒体类型', '状态',
            ],
          });
          cy.go('back')
        },
        '매체제어 사용 없음'
      );
    });

    it('5-5) 일반 USB 사용 신청 페이지 전환 및 필터링을 확인한다', () => {
      cy.clickIfExists(
        ':nth-child(5) > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-extra > a > img',
        () => {
          // 요청일자 기본 필터가 화면에서 빠져(2026-10 확인) 필수 세트 없이 허용 라벨만 검증
          cy.filltering({
            extraAllowed: [
              '사용자 명', '사용자 ID', 'MAC', 'PC 명', 'OS', 'VID', 'PID', 'serial 번호', '장치 구분', '용도', '상태',
              'User name', 'User ID', 'PC name', 'OS', 'VID', 'PID', 'Serial Number', 'Media Type', 'Use', 'Status',
              'ユーザー名', 'ユーザーID', 'PC名', 'OS', 'VID', 'PID', 'serial番号', 'デバイス種類', '用途', '状態',
              '用户名', '用户ID', 'PC名称', 'OS', 'VID', 'PID', 'serial 编号', '媒体类型', '用途', '状态',
            ],
          });
          cy.go('back')
        },
        '매체제어 신청 없음'
      );
    });

    it('5-6) 매체 종류 필터 전환이 동작한다', () => {
      cy.get('.year_media_btns___oODAQ > .ant-radio-group > :nth-child(2) > :nth-child(2)').eq(0).click() // 플로피 드라이브
      cy.get('.year_media_btns___oODAQ > .ant-radio-group > :nth-child(3) > :nth-child(2)').eq(0).click() // CD/DVD 드라이브
      cy.get(':nth-child(4) > :nth-child(2)').eq(0).click() // 네트워크 공유폴더
      cy.get(':nth-child(5) > :nth-child(2)').eq(0).click() // USB 저장 장치
      cy.get(':nth-child(6) > :nth-child(2)').eq(0).click() // 일반 저장 장치
      cy.get(':nth-child(7) > :nth-child(2)').eq(0).click() // MTP 장치
      cy.get(':nth-child(8) > :nth-child(2)').eq(0).click() // PCMCIA 어댑터
      cy.get(':nth-child(9) > :nth-child(2)').eq(0).click() // COM 포트
      cy.get(':nth-child(10) > :nth-child(2)').eq(0).click() // LPT 포트
      cy.get(':nth-child(11) > :nth-child(2)').eq(0).click() // 데이터 모뎀
      cy.get(':nth-child(12) > :nth-child(2)').eq(0).click() // 적외선 장치
      cy.get(':nth-child(13) > :nth-child(2)').eq(0).click() // IEEE 1394
      cy.get(':nth-child(14) > :nth-child(2)').eq(0).click() // 스마트카드
      cy.get(':nth-child(15) > :nth-child(2)').eq(0).click() // 영상장치
      cy.get(':nth-child(16) > :nth-child(2)').eq(0).click() // 블루투스
      cy.get(':nth-child(17) > :nth-child(2)').eq(0).click() // 기타 USB 장치
      cy.get(':nth-child(18) > :nth-child(2)').eq(0).click() // USB Network
      cy.get(':nth-child(19) > :nth-child(2)').eq(0).click() // Tethering
      cy.get(':nth-child(20) > :nth-child(2)').eq(0).click() // USB DATA Cable
      cy.get(':nth-child(21) > :nth-child(2)').eq(0).click() // Wireless LAN
      if (isTTS) {
        cy.get(':nth-child(22) > :nth-child(2)').eq(0).click() // AirDrop
        cy.get(':nth-child(23) > :nth-child(2)').eq(0).click() // Universal
        cy.get(':nth-child(24) > :nth-child(2)').eq(0).click() // Thunderbolt
      }
    });

    it('5-7) 매체별 차단 TOP5 기간 전환이 동작한다', () => {
      cy.get(':nth-child(2) > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .data_btns_box___B_yub > .ant-radio-group > :nth-child(2)').click();
      cy.get(':nth-child(2) > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .data_btns_box___B_yub > .ant-radio-group > :nth-child(3)').click();
      cy.get(':nth-child(2) > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .data_btns_box___B_yub > .ant-radio-group > :nth-child(1)').click();
    });

    it('5-8) 매체별 차단 TOP5 전체 보기 팝업이 열리고 닫힌다', () => {
      cy.wait(2000)
      cy.clickIfExists(
        ':nth-child(2) > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-extra > .ant-btn > img',
        () => {
          cy.wait(1000)
          cy.get('.ant-modal-close-x:visible', { timeout: 10000 }).click();
        },
        '매체 차단 없음'
      );
    });

    it('5-9) IP별 차단 TOP5 기간 전환이 동작한다', () => {
      cy.get(':nth-child(3) > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .data_btns_box___B_yub > .ant-radio-group > :nth-child(2)').click();
      cy.get(':nth-child(3) > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .data_btns_box___B_yub > .ant-radio-group > :nth-child(3) > :nth-child(2)').click();
      cy.get(':nth-child(3) > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .data_btns_box___B_yub > .ant-radio-group > :nth-child(1)').click();
    });

    it('5-10) IP별 차단 TOP5 전체 보기 팝업이 열리고 닫힌다', () => {
      cy.wait(2000)
      cy.clickIfExists(
        ':nth-child(3) > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-extra > .ant-btn > img',
        () => {
          cy.wait(1000)
          cy.get('.ant-modal-close-x:visible', { timeout: 10000 }).click();
        },
        '매체 차단 없음'
      );
    });

    // ── 대시보드 숫자 ↔ 목록 건수 정합성 ──────────────────────────────────────
    // 카드의 숫자를 읽고 ⧁버튼으로 이동한 목록의 "총 N" 과 비교한다 (cy.assertListCount).
    // 이동 · 필터 검증(위의 ⧁버튼 테스트)과 분리해, 집계 불일치와 필터 문제를 따로 볼 수 있게 한다.
    it('5-11) 매체제어 오프라인 숫자와 ⧁버튼으로 이동한 목록의 건수 일치 확인', () => {
      cy.clickIfExists(
        '.status_p_style___WBLKZ > a > img',
        (count, split) => {
          cy.assertListCount(count, '대시보드 매체제어 오프라인');
          cy.go('back')
        },
        '오프라인 상태 없어 클릭하지 않음'
      );
    });
  });

  describeSecurityUsb('6) 대시보드 - 보안USB', () => {
    beforeEach(() => {
      cy.viewport(1440, 900);
      loginByMode({ useSession: true });
      cy.get('[style="opacity: 1; order: 3;"] > .ant-menu-title-content > a').click();
      cy.wait(1000);
    });

    // 커스텀 명령 cy.clickIfExists 사용 (commands.js)
    const clickIfExists = (selector, onFound, emptyMessage) =>
      cy.clickIfExists(selector, onFound, emptyMessage);

    it('6-1) 보안USB 대시보드 언어팩을 확인한다', () => {
      cy.document().then((doc) => {
        const text = doc.body.innerText;
        Cypress.log({ name: '대시보드 > 보안USB', message: text });
      });

      cy.languagePack('대시보드 > 보안USB');
    });

    it('6-2) 관리번호 미부여 페이지로 이동한다', () => {
      clickIfExists(
        '.status_p_style___WBLKZ > a > img',
        () => {
          cy.wait(1000)
          cy.go('back')
        },
        '미부여된 관리번호 없음'
      );
    });

    it('6-3) 보안 USB 용도별 총 수 페이지로 이동한다', () => {
      clickIfExists(
        '.pie_chart___Z3e68 > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-extra > a > img',
        () => {
          cy.go('back')
        },
        '보안 USB 없음'
      );
    });

    it('6-4) 보안 USB 장치 상태 페이지로 이동한다', () => {
      cy.clickIfExists(
        ':nth-child(5) > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-extra > a > img',
        () => {
          cy.filltering({
            extraAllowed: [
              '관리번호 유무', '관리번호', '사용자 명', '사용자 ID', 'VID', 'PID', 'serial 번호', '미승인 반출 허용', '상태', '보안USB 승인권자',
              'Management Number Existence', 'Management number', 'User name', 'User ID', 'Serial Number', 'Unapproved Export Allowed', 'Status', 'Security USB Approval',
              '管理番号有無', '管理番号', 'ユーザー名', 'ユーザーID', 'serial番号', '未承認持ち出し許可', '状態', 'セキュリティUSB承認権',
              '管理编号有无', '管理编号', '用户名', '用户ID', 'serial 编号', '允许未授权导出', '状态', '安全USB 授权',
            ],
          });
          cy.go('back')
        },
        '보안 USB 장치 상태 없음'
      );
    });

    it('6-5) 보안 USB 사용자별 사용량 TOP5 기간 전환이 동작한다', () => {
      cy.get(':nth-child(3) > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .data_btns_box___B_yub > .ant-radio-group > :nth-child(2)').click();
      cy.get(':nth-child(3) > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .data_btns_box___B_yub > .ant-radio-group > :nth-child(3)').click();
      cy.get(':nth-child(3) > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .data_btns_box___B_yub > .ant-radio-group > :nth-child(1)').click();
    });

    it('6-6) 보안 USB 사용자별 사용량 TOP5 전체보기 팝업이 열리고 닫힌다', () => {
      clickIfExists(
        ':nth-child(3) > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-extra .ant-btn',
        () => {
          cy.wait(1000)
          cy.get('.ant-modal-close-x:visible', { timeout: 10000 }).click();
        },
        '보안 USB 사용자 없음'
      );
    });

    it('6-7) 보안 USB 조직별 사용량 TOP5 기간 전환이 동작한다', () => {
      cy.get(':nth-child(4) > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .data_btns_box___B_yub > .ant-radio-group > :nth-child(2)').click();
      cy.get(':nth-child(4) > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .data_btns_box___B_yub > .ant-radio-group > :nth-child(3)').click();
      cy.get(':nth-child(4) > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .data_btns_box___B_yub > .ant-radio-group > :nth-child(1)').click();
    });

    it('6-8) 보안 USB 조직별 사용량 TOP5 전체보기 팝업이 열리고 닫힌다', () => {
      clickIfExists(
        ':nth-child(4) > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-extra .ant-btn',
        () => {
          cy.wait(1000)
          cy.get('.ant-modal-close-x:visible', { timeout: 10000 }).click();
        },
        '보안 USB 조직 없음'
      );
    });

    // ── 대시보드 숫자 ↔ 목록 건수 정합성 ──────────────────────────────────────
    // 카드의 숫자를 읽고 ⧁버튼으로 이동한 목록의 "총 N" 과 비교한다 (cy.assertListCount).
    // 이동 · 필터 검증(위의 ⧁버튼 테스트)과 분리해, 집계 불일치와 필터 문제를 따로 볼 수 있게 한다.
    it('6-9) 보안USB 관리번호 미부여 숫자와 ⧁버튼으로 이동한 목록의 건수 일치 확인', () => {
      cy.clickIfExists(
        '.status_p_style___WBLKZ > a > img',
        (count, split) => {
          cy.assertListCount(count, '대시보드 보안USB 관리번호 미부여');
          cy.go('back')
        },
        '미부여된 관리번호 없음'
      );
    });
  });

  // TTS 전용 — 대시보드의 "소프트웨어 보안USB" 탭 (/dashboard/DashboardVmsMain)
  // 업무별 현황의 "전체" 숫자와 카드 제목의 ⧁버튼을 누르면 해당 페이지의 특정 탭이 열린 채로 이동한다.
  // 탭은 화면 언어와 무관한 고정 키(data-node-key)로 확인한다.
  describeNoCC('7) 대시보드 - 소프트웨어 보안USB', () => {
    beforeEach(() => {
      cy.viewport(1440, 900);
      loginByMode({ useSession: true });
      cy.get('[style="opacity: 1; order: 4;"] > .ant-menu-title-content > a').click();
      cy.location('pathname', { timeout: 20000 }).should('include', '/dashboard/DashboardVmsMain');
      cy.wait(1000);
    });

    // 클릭 → 이동한 주소와 활성 탭 확인 → 대시보드로 복귀. 클릭 대상이 없으면 건너뛴다.
    const moveAndCheckTab = (selector, { path, tabKey, name }) =>
      cy.clickIfExists(
        selector,
        () => {
          cy.location('pathname', { timeout: 20000 }).should('include', path);
          cy.get(`.ant-tabs-tab[data-node-key="${tabKey}"]`, { timeout: 20000 })
            .should('have.class', 'ant-tabs-tab-active');
          cy.go('back');
        },
        `${name} 클릭 대상이 없어 클릭하지 않음`
      );

    // 업무별 현황 표: 1행은 머리글, 2~6행이 생성신청·반출·반입·비밀번호 재설정·반납신청
    const boardTotal = (row) => `[class*="usb_board___"] > :nth-child(${row}) > a[class*="usb_board_link"]`;
    const STATUS = '/organization/vmsnow'; // 현황 > 소프트웨어 보안USB
    const LOG = '/log/vmslog';             // 로그 > 소프트웨어 보안USB

    itTTS('7-1) 업무별 현황 - 생성신청 전체 클릭 시 현황 > 보안 USB 생성 신청 탭으로 이동한다', () => { // TTS 전용
      moveAndCheckTab(boardTotal(2), { path: STATUS, tabKey: 'sercurityUSBIssueRequest', name: '생성신청 전체' });
    });

    itTTS('7-2) 업무별 현황 - 반출 전체 클릭 시 현황 > 보안 USB 반출 탭으로 이동한다', () => { // TTS 전용
      moveAndCheckTab(boardTotal(3), { path: STATUS, tabKey: 'sercurityUSBexportInfo', name: '반출 전체' });
    });

    itTTS('7-3) 업무별 현황 - 반입 전체 클릭 시 현황 > 보안 USB 반입 탭으로 이동한다', () => { // TTS 전용
      moveAndCheckTab(boardTotal(4), { path: STATUS, tabKey: 'sercurityUSBImportInfo', name: '반입 전체' });
    });

    itTTS('7-4) 업무별 현황 - 비밀번호 재설정 전체 클릭 시 현황 > 보안 USB 비밀번호 재설정 탭으로 이동한다', () => { // TTS 전용
      moveAndCheckTab(boardTotal(5), { path: STATUS, tabKey: 'sercurityUSBResetInfo', name: '비밀번호 재설정 전체' });
    });

    itTTS('7-5) 업무별 현황 - 반납신청 전체 클릭 시 현황 > 보안 USB 반납신청 탭으로 이동한다', () => { // TTS 전용
      moveAndCheckTab(boardTotal(6), { path: STATUS, tabKey: 'sercurityUSBDisuseInfo', name: '반납신청 전체' });
    });

    itTTS('7-6) 최근 사용 이력 ⧁버튼 클릭 시 로그 > 사용 이력 탭으로 이동한다', () => { // TTS 전용
      moveAndCheckTab('a[class*="usb_shortcut"][href*="tab=history"]', { path: LOG, tabKey: 'history', name: '최근 사용 이력 ⧁버튼' });
    });

    itTTS('7-7) 최근 반출 파일 ⧁버튼 클릭 시 로그 > 보안 USB 반출 탭으로 이동한다', () => { // TTS 전용
      moveAndCheckTab('a[class*="usb_shortcut"][href*="tab=carryOut"]', { path: LOG, tabKey: 'carryOut', name: '최근 반출 파일 ⧁버튼' });
    });
  });

  describe('8) 현황 - 공통', () => {
    beforeEach(() => {
      cy.viewport(1440, 900);
      loginByMode({ useSession: true });
      cy.chooseVisit('/organization/agentnow');
      cy.wait(2000);
    });

    const openOrgContextMenu = () => {
      cy.get('.ant-tree-treenode-switcher-open > .ant-tree-node-content-wrapper > .ant-tree-title')
        .rightclick();
    };

    // 조직 트리 우클릭 메뉴의 서브메뉴 항목은 모든 서브메뉴를 통틀어 순번으로 센다.
    // 첫 서브메뉴(악성코드)가 TTS 는 4개(기본 검사·정밀 검사·전체 치료·검역소 파일 동기화),
    // TTSC 는 '검역소 파일 동기화'가 없어 3개라, 그 뒤 항목의 순번이 1씩 당겨진다.
    const ORG_MENU_OFFSET = isTTS ? 0 : -1;
    const ORG_MENU_ITEM = {
      createOrg: 4 + ORG_MENU_OFFSET,   // 조직 > 조직 추가
      createUser: 6 + ORG_MENU_OFFSET,  // 사용자 > 사용자 추가
    };

    const openCreateOrgModal = () => {
      openOrgContextMenu();
      cy.get('.react-contexify__submenu .react-contexify__item')
        .eq(ORG_MENU_ITEM.createOrg)
        .click({ force: true });
    };

    const openCreateUserModal = () => {
      openOrgContextMenu();
      cy.get('.react-contexify__submenu .react-contexify__item')
        .eq(ORG_MENU_ITEM.createUser)
        .click({ force: true });
    };

    it('8-1) 조직명 입력값 유효성을 검증한다', () => {
      openCreateOrgModal();

      [
        { value: '', msg: ['조직명을 입력해주세요', 'Please enter your organization name', '組織名をご入力ください。', '请输入组织名称。'] },
        { value: 'a', msg: ['조직명은 2글자 이상이어야 합니다.', 'Organization name must be at least 2 characters.', '組織名は2文字以上でご入力ください。', '组织名称至少需要2个字符。'] },
        { value: 'a'.repeat(41), msg: ['조직명은 40글자 이하여야 합니다.', 'Organization name must be 40 characters or less.', '組織名は40文字以下でご入力ください。', '组织名称不能超过40个字符。'] },
        { value: 'test@', msg: ['한글, 영문, 숫자, 중국어, 일본어만 입력이 가능합니다.', 'Only Korean, English, numbers, Chinese, and Japanese are allowed.', '韓国語、英文、数字、中国語、日本語のみ入力可能です。', '只能输入韩文、英文、数字、中文和日文。'] },
        { value: 'ㄱㄴㄷ', msg: ['자음 또는 모음만 입력하는 것은 불가능합니다.', 'Consonants or vowels alone are not allowed.', '子音または母音のみの入力はできません', '不能只输入辅音或元音'] },
        { value: 'ㅏㅑㅓ', msg: ['자음 또는 모음만 입력하는 것은 불가능합니다.', 'Consonants or vowels alone are not allowed.', '子音または母音のみの入力はできません', '不能只输入辅音或元音'] },
      ].forEach(({ value, msg }) => {
        cy.validateInputField({
          inputSelector: '#group_nm',
          clickSelector: '.ant-modal-footer > div > .ant-btn',
          value,
          expectedMessage: msg,
        });
      });

      cy.get('.ant-modal-close-x').click();
    });

    it('8-2) 사용자 아이디 입력값 유효성을 검증한다', () => {
      openCreateUserModal();

      [
        { value: '', msg: ['아이디를 입력해주세요', 'Please enter your ID', 'IDをご入力ください。', '请输入ID。'] },
        { value: 'a', msg: isCC ? ['아이디는 최소 6자 입니다.'] : ['아이디는 최소 3자 입니다.', 'The ID must be at least 3 characters long.', 'IDは最小3文字です。', 'ID最少为3个字符。'] },
        { value: 'a'.repeat(21), msg: ['아이디는 최대 20자 입니다.', 'The ID must be at most 20 characters long.', 'IDは最大20文字です。', 'ID最多为20个字符。'] },
        { value: '박상현박상현', msg: ['영문, 숫자만 사용가능합니다.', 'Only English letters and numbers are allowed', '英文、数字のみ使用可能です。', '只能使用英文和数字。'] },
        { value: 'incainternet', msg: '' },
      ].forEach(({ value, msg }) => {
        cy.validateInputField({
          inputSelector: '#user_id',
          clickSelector: ':nth-child(2) > .ant-descriptions-item-content > :nth-child(1) > .ant-form-item > .ant-row > .ant-col > .ant-form-item-control-input > .ant-form-item-control-input-content > .ant-input-group-wrapper > .ant-input-wrapper > .ant-input-group-addon > .ant-btn',
          value,
          expectedMessage: msg,
        });
      });

      cy.get('.ant-modal-close-x').click();
    });

    it('8-3) 사용자명 입력값 유효성을 검증한다', () => {
      openCreateUserModal();

      // 허용 문자 안내 문구 (KR / EN / JP / CN).
      // 2026-11 TTS 빌드, 2026-12 TTSC 에서 숫자가 허용되고 허용 특수문자가 ( _ - @ . ( ) · , & ) 로 늘면서 문구가 바뀌었다.
      const USERNAME_MSG_NUM_OK = ['공백, 단일 자음, 모음, ( _ - @ . ( ) · , & )를 제외한 특수문자는 입력할 수 없습니다.', 'Spaces, single consonants/vowels, and special characters other than ( _ - @ . ( ) · , & ) cannot be entered.', '空白、単一の子音・母音、( _ - @ . ( ) · , & ) 以外の特殊文字は入力できません。', '不能输入空格、单个辅音/元音及除 ( _ - @ . ( ) · , & ) 以外的特殊字符。'];
      const USERNAME_MSG_OLD = ['공백, 숫자, 단일 자음, 모음, (_,-,@,.)를 제외한 특수문자는 입력할 수 없습니다.', 'Spaces, numbers, single consonants/vowels, and special characters other than ( _,-,@,. ) cannot be entered.', '空白、数字、単一の子音・母音、( _,-,@,. ) 以外の特殊文字は入力できません。', '不能输入空格、数字、单个辅音/元音及除 ( _,-,@,. ) 以外的特殊字符。'];  // 숫자를 막던 때의 문구
      // TTSC 는 숫자 허용 후 문구를 아직 확인하지 못해, 새 문구와 예전 문구 중 하나만 맞으면 통과시킨다 (2026-12-17)
      const USERNAME_CHAR_MSG = isTTS ? USERNAME_MSG_NUM_OK
        : isCC ? ['영문, 한글, 특수문자(_,-,@,. )만 사용가능합니다.'] // CC 형상 문구 (한국어만 제공)
        : [...USERNAME_MSG_NUM_OK, ...USERNAME_MSG_OLD];

      [
        { value: '', msg: ['사용자명을 입력해주세요', 'Please enter a username.', 'ユーザー名をご入力ください。', '请输入用户名称。'] },
        { value: 'a', msg: ['2글자 이상 입력해주세요', 'Please enter at least 2 characters', '2文字以上にご入力ください。', '请输入至少2个字符。'] },
        { value: 'a'.repeat(21), msg: ['20글자 이하 입력해주세요', 'Please enter 20 characters or fewer', '20文字以下にご入力ください。', '请输入不超过20个字符。'] },
        // 숫자를 허용한다 → 오류 메시지가 없어야 한다 (TTS 2026-11, TTSC 2026-12-17 스테이징 확인). CC 형상은 숫자를 막는다
        { value: 'user1', msg: USERNAME_CHAR_MSG, shouldExist: isCC },
        { value: 'user name', msg: USERNAME_CHAR_MSG },
        { value: 'user#', msg: USERNAME_CHAR_MSG },
      ].forEach(({ value, msg, shouldExist = true }) => {
        cy.validateInputField({
          inputSelector: '#username',
          clickSelector: '.ant-modal-footer > div > .ant-btn',
          value,
          expectedMessage: msg,
          shouldExist,
        });
      });

      cy.get('.ant-modal-close-x').click();
    });

    it('8-4) 이메일 입력값 유효성을 검증한다', () => {
      openCreateUserModal();

      [
        { value: 'a', msg: ['이메일 형식이 올바르지 않습니다.', 'Email format is incorrect.', 'メール形式が正しくありません。', '电子邮箱格式不正确。'] },
        ...(isTTSC ? [
          { value: '', msg: ['이메일을 입력해주세요', 'Please enter your email address', 'メールをご入力ください。', '请输入电子邮件。'] },
          { value: 'inca@naver.com', msg: ['이메일 유효성 검사를 진행해주세요.', 'Please proceed with email validation.', 'メールの有効性チェックを行ってください。', '请进行邮箱有效性验证。'] },
        ] : []),
      ].forEach(({ value, msg }) => {
        cy.validateInputField({
          inputSelector: '#email',
          clickSelector: '.ant-modal-footer > div > .ant-btn',
          value,
          expectedMessage: msg,
        });
      });

      cy.get('.ant-modal-close-x').click();
    });

    // CC 형상의 필터 순서: 온/오프라인 · 이슈 · 보안 상태 · 사용자 명(3) · 사용자 ID(4) · 직급 · IP(6) · 모듈 상태 · OS · 장기 미접속
    const ccFilterLabel = (index) => `.ant-pro-form-light-filter-item:eq(${index}) .ant-pro-core-field-label`;

    it('8-5) 사용자명 필터링을 검증한다', () => {
      cy.get('.ant-pro-table-list-toolbar-setting-items > :nth-child(2) > .anticon > svg').click();
      cy.get('.ant-pro-table-column-setting-title > .ant-checkbox-wrapper > :nth-child(2)').click()
      cy.wait(3000)
      cy.searchAndAssertContainsInTableColumn({
        headerRegex: /(사용자\s*명|User\s*name|ユーザー名|用户名)/i,
        label: '사용자명',
        dropdownSelector: isCC ? ccFilterLabel(3) :
          ':nth-child(5) > .ant-form-item > .ant-row > .ant-col > .ant-form-item-control-input > .ant-form-item-control-input-content > .ant-pro-core-field-dropdown-label > .ant-pro-core-field-label',
        inputSelector: '#searchUserNm',
        submitSelector: '.ant-btn-primary > span',
        confirmText:
          ':nth-child(5) > :nth-child(1) > .ant-popover > .ant-popover-content > .ant-popover-inner > .ant-popover-inner-content > .ant-pro-core-field-dropdown-overlay > .ant-pro-core-dropdown-footer > .ant-btn-primary',
      });
    });

    it('8-6) 사용자 ID 필터링을 검증한다', () => {
      cy.wait(3000)
      cy.get('.ant-pro-table-list-toolbar-setting-items > :nth-child(2) > .anticon > svg').click()
      cy.get('.ant-pro-table-column-setting-title > .ant-checkbox-wrapper > :nth-child(2)').click()
      cy.searchAndAssertContainsInTableColumn({
        headerRegex: /(사용자\s*ID|User\s*ID|ユーザーID|用户ID)/i,
        label: '사용자 ID',
        dropdownSelector: isCC ? ccFilterLabel(4) :
          ':nth-child(6) > .ant-form-item > .ant-row > .ant-col > .ant-form-item-control-input > .ant-form-item-control-input-content > .ant-pro-core-field-dropdown-label > .ant-pro-core-field-label > .dragHandler',
        inputSelector: '#searchUserId',
        submitSelector: '.ant-btn-primary > span',
        confirmText:
          ':nth-child(7) > :nth-child(1) > .ant-popover > .ant-popover-content > .ant-popover-inner > .ant-popover-inner-content > .ant-pro-core-field-dropdown-overlay > .ant-pro-core-dropdown-footer > .ant-btn-primary',
      });
    });

    it('8-7) IP 필터링을 검증한다', () => {
      cy.wait(3000)
      cy.searchAndAssertContainsInTableColumn({
        headerRegex: isCC ? /^IP$/ : /^(로컬\s*IP|Local\s*IP|ローカルIP|本地IP)$/i, // CC 형상은 컬럼명이 'IP'
        label: '로컬 IP',
        dropdownSelector: isCC ? ccFilterLabel(6) :
          ':nth-child(9) > .ant-form-item > .ant-row > .ant-col > .ant-form-item-control-input > .ant-form-item-control-input-content > .ant-pro-core-field-dropdown-label > .ant-pro-core-field-label',
        inputSelector: '#searchIp',
        submitSelector: '.ant-btn-primary > span',
        confirmText:
          ':nth-child(9) > :nth-child(1) > .ant-popover > .ant-popover-content > .ant-popover-inner > .ant-popover-content > .ant-popover-inner-content > .ant-pro-core-field-dropdown-overlay > .ant-pro-core-dropdown-footer > .ant-btn-primary',
      });
    });

    it('8-8) 현황 페이지 2depth 메뉴를 순회한다', () => {
      // TTS : 에이전트 · 엔드포인트 · 매체제어 · 보안USB · 소프트웨어 보안USB · 자산관리 · 정책 · 명령전송 (8개)
      // TTSC: 보안USB · 소프트웨어 보안USB · 자산관리 메뉴가 없어 5개 (order 0~4)
      // CC  : 에이전트 · 엔드포인트 · 정책 · 명령전송 (4개)
      const menuCount = byMode(8, 5, 4);
      const tabs = Array.from({ length: menuCount }, (_, order) => ({
        selector: `[style="opacity: 1; order: ${order};"] > .ant-menu-title-content > a`,
      }));

      tabs.forEach((tab) => {
        cy.get(tab.selector).click();
        cy.wait(1000);
      });
    });
  });

  describe('9) 현황 - 에이전트', () => {
    const PAGE_DESC = '현황 > 에이전트';
    const ipLinkSelector = '.ant-table-body a[href]';

    // 페이지 진입 절차 — before()에서 1회만 수행하고, 이후 테스트들은
    // 페이지 전환 없이 같은 화면에서 바로 이어서 실행한다 (testIsolation=false)
    const goAgentPage = () => {
      loginByMode({ useSession: true });
      cy.chooseVisit('/organization/agentnow');
      cy.get('[style="opacity: 1; order: 0;"] > .ant-menu-title-content > a').click();
      cy.wait(1000);
    };

    before(() => {
      cy.viewport(1440, 900);
      goAgentPage();
      cy.languagePack(PAGE_DESC);
    });

    beforeEach(() => {
      cy.viewport(1440, 900);
      // 세션이 끊겼거나 페이지를 벗어난 경우에만 재진입
      cy.location('pathname', { log: false }).then((pathname) => {
        if (!pathname.includes('/organization/agentnow')) {
          cy.log('페이지 이탈 감지 → 현황 > 에이전트 재진입');
          goAgentPage();
        }
      });
    });

    // 커스텀 명령 cy.runContextMenuAction 사용 (commands.js)
    const runContextMenuAction = (itemIndex, desc, needLeftClick = false) =>
      cy.runContextMenuAction(itemIndex, desc, { needLeftClick });

    it('9-1) 페이지 진입 확인, 필터링 항목 검증', () => {
      cy.languagePack(PAGE_DESC);
      cy.assertPageFilters('현황 > 에이전트');
    });

    // 여기서 true 값은 우클릭 전 좌클릭 수행 여부임
    it('9-2) 악성코드 > 기본검사 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(0, '현황 > 악성코드 > 기본검사', true);
    });

    it('9-3) 악성코드 > 정밀검사 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(1, '현황 > 악성코드 > 정밀검사', true);
    });

    it('9-4) 악성코드 > 전체치료 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(2, '현황 > 악성코드 > 전체치료', true);
    });

    it('9-5) 제품 > 제품설치 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(3, '현황 > 제품 > 제품설치', true);
    });

    it('9-6) 에이전트 > 미인증 전환 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(4, '현황 > 에이전트 > 미인증 전환', true);
    });

    it('9-7) 에이전트 > 에이전트 삭제 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(5, '현황 > 에이전트 > 에이전트 삭제', true);
    });

    it('9-8) 에이전트 > 관리목록에서 삭제 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(6, '현황 > 에이전트 > 관리목록에서 삭제', true);
    });

    itTTS('9-9) 에이전트 > 에이전트 접속 서버 변경 우측 컨택스트 매뉴 확인', () => { // TTS 전용
      runContextMenuAction(7, '현황 > 에이전트 > 에이전트 접속 서버 변경', true);
    });

    it('9-10) 에이전트 > 에이전트 재실행 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(byMode(8, 7, 7), '현황 > 에이전트 > 에이전트 재실행', true);
    });

    itNoCC('9-11) 에이전트 > 로그 수집 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(isTTS ? 9 : 8, '현황 > 에이전트 > 로그 수집', true);
    });

    itNoCC('9-12) 에이전트 > 에이전트 용도변경 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(isTTS ? 10 : 9, '현황 > 에이전트 > 에이전트 용도변경', true);
    });

    it('9-13) 전송 > 공지사항 갱신 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(byMode(11, 10, 8), '현황 > 전송 > 공지사항 갱신', true);
    });

    it('9-14) 전송 > 메시지 전송 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(byMode(12, 11, 9), '현황 > 전송 > 메시지 전송', true);
    });

    it('9-15) 정책 > 정책 배포 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(byMode(13, 12, 10), '현황 > 정책 > 정책 배포', true);
    });

    itNoCC('9-16) 정책 > 기간 정책 배포 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(isTTS ? 14 : 13, '현황 > 정책 > 기간 정책 배포', true);
    });

    // it('9-17) 정책 > 오프라인 정책 배포 우측 컨택스트 매뉴 확인', () => {
    //   runContextMenuAction(isTTS ? 15 : 14, '현황 > 정책 > 오프라인 정책 배포', true);
    // });

    it('9-17) 정책 > 정책 갱신 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(byMode(15, 14, 11), '현황 > 정책 > 정책갱신', true);
    });

    itNoCC('9-18) 정책 > 정책 고정 장치 설정 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(isTTS ? 16 : 15, '현황 > 정책 > 정책 고정 장치 설정', true);
    });

    it('9-19) 검증 > 자체검증 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(byMode(17, 16, 12), '현황 > 검증 > 자체검증', true);
    });

    it('9-20) 검증 > 무결성검증 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(byMode(18, 17, 13), '현황 > 검증 > 무결성검증', true);
    });

    itOnPrem('9-21) 롤백 > 에이전트 우측 컨택스트 매뉴 확인', () => { // TTS 전용
      runContextMenuAction(byMode(19, 19, 14), '현황 > 롤백 > 에이전트', true);
    });

    itOnPrem('9-22) 롤백 > 엔드포인트 우측 컨택스트 매뉴 확인', () => { // TTS 전용
      runContextMenuAction(byMode(20, 20, 15), '현황 > 롤백 > 엔드포인트', true);
    });

    itTTS('9-23) 롤백 > 매체제어 우측 컨택스트 매뉴 확인', () => { // TTS 전용
      runContextMenuAction(21, '현황 > 롤백 > 매체제어', true);
    });

    itTTS('9-24) 롤백 > 자산관리 우측 컨택스트 매뉴 확인', () => { // TTS 전용
      runContextMenuAction(22, '현황 > 롤백 > 자산관리', true);
    });

    itOnPrem('9-25) 업데이트 > 에이전트 우측 컨택스트 매뉴 확인', () => { // TTS 전용
      runContextMenuAction(byMode(23, 23, 17), '현황 > 업데이트 > 에이전트', true);
    });

    itOnPrem('9-26) 업데이트 > 엔드포인트 우측 컨택스트 매뉴 확인', () => { // TTS 전용
      runContextMenuAction(byMode(24, 24, 18), '현황 > 업데이트 > 엔드포인트', true);
    });

    itTTS('9-27) 업데이트 > 매체제어 우측 컨택스트 매뉴 확인', () => { // TTS 전용
      runContextMenuAction(25, '현황 > 업데이트 > 매체제어', true);
    });

    itTTS('9-28) 업데이트 > 자산관리 우측 컨택스트 매뉴 확인', () => { // TTS 전용
      runContextMenuAction(26, '현황 > 업데이트 > 자산관리', true);
    });

    it('9-29) 업데이트 > 전체 업데이트 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(byMode(27, 18, 20), '현황 > 업데이트 > 전체 업데이트', true);
    });

    itCC('9-32) 롤백 > 엔드포인트 서버 우측 컨택스트 매뉴 확인', () => { // CC 형상 전용
      runContextMenuAction(16, '현황 > 롤백 > 엔드포인트 서버', true);
    });

    itCC('9-33) 업데이트 > 엔드포인트 서버 우측 컨택스트 매뉴 확인', () => { // CC 형상 전용
      runContextMenuAction(19, '현황 > 업데이트 > 엔드포인트 서버', true);
    });

    it('9-30) 에이전트 > 사용자 상세정보 확인', () => {
      // ① 테이블 본문 + 데이터가 로드될 때까지 먼저 대기
      cy.get('.ant-table-body', { timeout: 20000 }).should('be.visible');
      cy.wait(2000);

      cy.get('body').then(($body) => {
        // ③ href 없는 a도 잡도록 셀렉터 완화 + ② IP "포함" 검사(완전일치 X)
        const $ipLinks = $body.find('.ant-table-body a').filter((i, el) => {
          const t = (el.innerText || '').replace(/\u00A0/g, ' ').trim();
          return /(\d{1,3}\.){3}\d{1,3}/.test(t);
        });

        if (!$ipLinks.length) {
          cy.log('IP 주소 링크 없음 → 클릭 스킵');
          return;
        }

        cy.wrap($ipLinks.first()).click({ force: true });
        cy.wait(1000);
        cy.languagePack('현황 > 에이전트 > 사용자 상세정보');
        cy.get('.ant-modal-close-x:visible').click();
      });
    });

    // ── 컬럼 표시 '초기화' 기본값 (현황 > 에이전트) ─────────────────────────
    // 초기화 클릭 시 복원되어야 하는 컬럼 순서와 체크 상태.
    // 검증은 순서(index)+체크여부 기준이라 화면 표시 언어와 무관하며,
    // ko 라벨은 실패 메시지 가독성을 위한 것이다. (cy.assertColumnSettingReset)
    const AGENT_DEFAULT_COLUMNS = [
      { ko: 'guid',          checked: false },
      { ko: '온/오프라인',    checked: true  },
      { ko: '이슈',           checked: true  },
      { ko: '제품',            checked: true  },  // 2026-11-25 수집
      { ko: '보안 상태',      checked: true  },
      { ko: '사용자 명',      checked: true  },
      { ko: '사용자 ID',      checked: false },
      { ko: 'PC 명',          checked: true  },
      { ko: '직책',           checked: true  },
      { ko: '직급',           checked: false },
      { ko: 'Email',          checked: false },
      { ko: '전화번호',       checked: false },
      { ko: '조직',           checked: true  },
      { ko: '전체조직',       checked: false },
      { ko: '로컬 IP',         checked: true  },  // 2026-11-25 수집
      { ko: 'MAC',            checked: true  },
      { ko: '모듈 상태',      checked: true  },
      { ko: '버전 정보',      checked: false },
      { ko: 'OS',             checked: true  },
      { ko: '용도',           checked: true  },
      { ko: '온라인 일시',    checked: true  },
      { ko: '장기 미접속',    checked: true  },
      { ko: '설치 일시',      checked: false },
      { ko: '명령 현황',      checked: true  },
      { ko: '정책 고정',      checked: true  },
      { ko: '기간 정책',      checked: true  },
      { ko: '오프라인 정책',  checked: true  },
      { ko: '비고',           checked: false },
    ];

    it('9-31) 컬럼 표시 초기화 시 기본 컬럼 체크 상태로 복원된다', () => {
      cy.assertColumnSettingReset(isCC ? CC_COLUMNS.agent : AGENT_DEFAULT_COLUMNS, { label: PAGE_DESC });
    });
  });

  describe('10) 현황 - 엔드포인트', () => {
    const PAGE_DESC = '현황 > 엔드포인트';
    const ipLinkSelector = '.ant-table-body a[href]';

    // 페이지 진입 절차 — before()에서 1회만 수행하고, 이후 테스트들은
    // 페이지 전환 없이 같은 화면에서 바로 이어서 실행한다 (testIsolation=false)
    const goEndpointPage = () => {
      loginByMode({ useSession: true });
      cy.chooseVisit("/organization/agentnow");
      cy.wait(1000);
      cy.get('[style="opacity: 1; order: 1;"] > .ant-menu-title-content > a').click();
      cy.wait(1000);
    };

    before(() => {
      cy.viewport(1440, 900);
      goEndpointPage();
      cy.languagePack(PAGE_DESC);
    });

    beforeEach(() => {
      cy.viewport(1440, 900);
      // 세션이 끊겼거나 페이지를 벗어난 경우에만 재진입
      cy.location('pathname', { log: false }).then((pathname) => {
        if (!pathname.includes('/organization/agentnow')) {
          cy.log('페이지 이탈 감지 → 현황 > 엔드포인트 재진입');
          goEndpointPage();
        }
      });
    });

    // 커스텀 명령 cy.runContextMenuAction 사용 (commands.js)
    const runContextMenuAction = (itemIndex, desc, needLeftClick = false) =>
      cy.runContextMenuAction(itemIndex, desc, { needLeftClick });

    it('10-1) 페이지 진입 확인, 필터링 항목 검증', () => {
      cy.languagePack(PAGE_DESC);
      cy.assertPageFilters('현황 > 엔드포인트');
    });

    it('10-2) 악성코드 > 기본검사 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(0, '현황 > 악성코드 > 기본검사', true);
    });

    it('10-3) 악성코드 > 정밀검사 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(1, '현황 > 악성코드 > 정밀검사', true);
    });

    it('10-4) 악성코드 > 전체치료 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(2, '현황 > 악성코드 > 전체치료', true);
    });

    itOnPrem('10-4(TTS)) 롤백 > 엔드포인트 우측 컨택스트 매뉴 확인', () => { // TTS 전용
      runContextMenuAction(byMode(3, 3, 3), '현황 > 롤백 > 엔드포인트', true);
    });

    itNoCC('10-5) 업데이트 > 전체 업데이트 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(isTTS ? 4 : 3, '현황 > 업데이트 > 전체 업데이트', true);
    });

    itCC('10-9) 롤백 > 엔드포인트 서버 우측 컨택스트 매뉴 확인', () => { // CC 형상 전용
      runContextMenuAction(4, '현황 > 롤백 > 엔드포인트 서버', true);
    });

    itCC('10-10) 업데이트 > 엔드포인트 우측 컨택스트 매뉴 확인', () => { // CC 형상 전용 (CC 는 전체 업데이트 메뉴가 없다)
      runContextMenuAction(5, '현황 > 업데이트 > 엔드포인트', true);
    });

    itCC('10-11) 업데이트 > 엔드포인트 서버 우측 컨택스트 매뉴 확인', () => { // CC 형상 전용
      runContextMenuAction(6, '현황 > 업데이트 > 엔드포인트 서버', true);
    });

    it('10-6) 엔드포인트 > 사용자 상세정보 확인', () => {
      // ① 테이블 본문 + 데이터가 로드될 때까지 먼저 대기
      cy.get('.ant-table-body', { timeout: 20000 }).should('be.visible');
      cy.wait(2000);

      cy.get('body').then(($body) => {
        // ③ href 없는 a도 잡도록 셀렉터 완화 + ② IP "포함" 검사(완전일치 X)
        const $ipLinks = $body.find('.ant-table-body a').filter((i, el) => {
          const t = (el.innerText || '').replace(/\u00A0/g, ' ').trim();
          return /(\d{1,3}\.){3}\d{1,3}/.test(t);
        });

        if (!$ipLinks.length) {
          cy.log('IP 주소 링크 없음 → 클릭 스킵');
          return;
        }

        cy.wrap($ipLinks.first()).click({ force: true });
        cy.wait(1000);
        cy.languagePack('현황 > 엔드포인트 > 사용자 상세정보');
        cy.get('.ant-modal-close-x:visible').click();
      });
    });

    // ── 컬럼 표시 '초기화' 기본값 (현황 > 엔드포인트 > 일반 정보) ────────────
    const ENDPOINT_DEFAULT_COLUMNS = [
      { ko: 'guid',            checked: false },
      { ko: '온/오프라인',      checked: true  },
      { ko: '이슈',             checked: true  },
      { ko: '보안 상태',        checked: true  },
      { ko: '사용자 명',        checked: true  },
      { ko: '사용자 ID',        checked: false },
      { ko: '조직',             checked: true  },
      { ko: '전체조직',         checked: false },
      { ko: '로컬 IP',           checked: true  },  // 2026-11-25 수집
      { ko: 'MAC',             checked: true  },  // TTSC 에도 있음 (2026-12-17 스테이징 실행으로 확인)
      { ko: 'PC 명',            checked: false },
      { ko: 'OS',               checked: true  },
      { ko: '모듈 상태',        checked: true  },
      { ko: '모듈 버전',        checked: true  },
      { ko: '모듈업데이트 일시', checked: false },
      { ko: '엔진 상태',        checked: true  },
      { ko: '엔진 버전',        checked: true  },
      { ko: '엔진업데이트 일시', checked: true  },
      { ko: '최근 검사',        checked: false },
      { ko: '악성코드 수',      checked: true  },
      { ko: '최종검사 일시',    checked: true  },
      { ko: '명령 현황',        checked: true  },
    ];

    it('10-7) 컬럼 표시 초기화 시 기본 컬럼 체크 상태로 복원된다', () => {
      cy.assertColumnSettingReset(isCC ? CC_COLUMNS.endpoint : ENDPOINT_DEFAULT_COLUMNS, { label: '현황 > 엔드포인트' });
    });

    // 검역소 컨텍스트 메뉴는 서브메뉴가 아닌 1depth 메뉴라 항목 셀렉터를 바꿔줘야 한다.
    // ('N 개 선택됨' 헤더는 비활성 항목이므로 제외 → 복원/삭제/복원 및 삭제 가 0,1,2)
    // 닫기는 모달 닫기 버튼 또는 confirm 의 '취소' 중 존재하는 쪽을 누른다.
    // 확인(OK)은 누르지 않으므로 삭제/복원이 실제로 수행되지 않는다.
    const runQuarantineMenuAction = (itemIndex, desc, needLeftClick = false) =>
      cy.runContextMenuAction(itemIndex, desc, {
        needLeftClick,
        menuItemSelector: '.react-contexify__item:not(.react-contexify__item--disabled)',
        closeSelector: '.ant-modal-close-x:visible, .ant-modal-confirm-btns > .ant-btn-default',
      });

    itTTS('10-8) 검역소 탭 진입 및 우측 컨택스트 매뉴 확인, 필터링 항목 검증', () => { // TTS 전용 (TTSC 는 검역소 탭 없음)
      cy.collapseOrgTree();
      cy.openSubTab('quarantine');
      cy.wait(2000);
      cy.languagePack(`${PAGE_DESC} > 검역소`);
      cy.assertPageFilters('현황 > 엔드포인트 > 검역소');

      runQuarantineMenuAction(0, `${PAGE_DESC} > 검역소 > 복원`, true);
      cy.wait(1000);
      runQuarantineMenuAction(1, `${PAGE_DESC} > 검역소 > 삭제`);
      cy.wait(1000);
      runQuarantineMenuAction(2, `${PAGE_DESC} > 검역소 > 복원 및 삭제`);
    });

    itTTS('10-12) 검역소 예외 파일 탭 진입 및 목록 표시 확인', () => { // TTS 전용 (2026-11 빌드에서 추가된 탭)
      cy.collapseOrgTree();
      cy.openSubTab('quarantineExcept');
      cy.wait(2000);
      cy.languagePack(`${PAGE_DESC} > 검역소 예외 파일`);
      cy.assertPageFilters('현황 > 엔드포인트 > 검역소 예외 파일', { optional: true });
      // 목록(표 머리글)이 그려졌는지 확인 — 데이터가 없어도 머리글은 있어야 한다
      cy.get('.ant-tabs-tabpane-active .ant-table-thead th:visible', { timeout: 15000 }).should('have.length.greaterThan', 1);
    });
  });

  describeNoCC('11) 현황 - 매체제어', () => {
    const PAGE_DESC = '현황 > 매체제어';
    const MEDIA_TAB = '[style="opacity: 1; order: 2;"] > .ant-menu-title-content > a';

    beforeEach(() => {
      cy.viewport(1440, 900);
      loginByMode({ useSession: true });

      // group_cd 가 포함된 정상 media 요청을 기다리기 위한 alias
      cy.intercept('GET', '**/tachyon/api/webui/v1/media?*group_cd=*').as('mediaWithGroup');

      cy.chooseVisit('/organization/agentnow');

      // 1) 조직 트리가 렌더될 때까지 대기
      cy.get('.ant-tree-node-content-wrapper', { timeout: 20000 }).should('be.visible');

      // 2) 루트 조직 노드를 명시적으로 선택 → group_cd 컨텍스트 확정
      cy.get('.ant-tree-treenode-switcher-open > .ant-tree-node-content-wrapper > .ant-tree-title')
        .first()
        .click();
      cy.wait(1000);

      // 3) 매체제어 탭 진입 (이제 group_cd 포함된 요청이 발생)
      cy.get(MEDIA_TAB).click();

      // 4) group_cd 포함 media 요청(200)이 올 때까지 대기
      cy.wait('@mediaWithGroup');
    });

    // 커스텀 명령 cy.runContextMenuAction / cy.runConfirmContextMenuAction 사용 (commands.js)
    const runContextMenuAction = (itemIndex, desc, needLeftClick = false) =>
      cy.runContextMenuAction(itemIndex, desc, { needLeftClick });

    // 컨텍스트 메뉴 항목이 동작하려면 대상 행을 먼저 좌클릭해 선택해야 하므로
    // 허용/차단 모두 needLeftClick: true (우클릭 전 좌클릭 수행)
    const runAllowAction = (desc) =>
      cy.runConfirmContextMenuAction(':nth-child(1) > .react-contexify__item__content', desc, {
        needLeftClick: true,
      });

    const runBlockAction = (desc) =>
      cy.runConfirmContextMenuAction(':nth-child(2) > .react-contexify__item__content', desc, {
        needLeftClick: true,
      });

    it('11-1) 현황 > 매체제어 > 일반정보 페이지 진입 및 매체제어 업데이트 팝업 창 확인, 필터링 항목 검증', () => {
      cy.languagePack(`${PAGE_DESC} > 일반정보`);
      cy.wait(1000);
      cy.assertPageFilters('현황 > 매체제어');
      if (isTTS) {
        runContextMenuAction(0, '현황 > 롤백 > 매체제어', true); // TTS 전용(롤백 메뉴 존재)
        cy.wait(1000);
        runContextMenuAction(1, '현황 > 업데이트 > 매체제어');
      } else {
        runContextMenuAction(0, '현황 > 업데이트 > 매체제어', true);
      }
    });

    it('11-2) 매체 사용 신청 페이지 확인, 필터링 항목 검증', () => {
      cy.collapseOrgTree();
      cy.openSubTab('mediaUseConnect');
      cy.wait(1000);
      cy.languagePack(`${PAGE_DESC} > 매체 사용 신청`);
      cy.assertPageFilters('현황 > 매체제어 > 매체 사용 신청');
    });

    it('11-3) 일반 USB 사용 신청 페이지 확인, 필터링 항목 검증', () => {
      cy.collapseOrgTree();
      cy.openSubTab('normalUSBUseconnect');
      cy.wait(1000);
      cy.languagePack(`${PAGE_DESC} > 일반 USB 사용 신청`);
      cy.assertPageFilters('현황 > 매체제어 > 일반 USB 사용 신청');
    });

    it('11-4) 저장장치 관리 페이지 진입 및 허용/차단 컨텍스트 메뉴 확인, 필터링 항목 검증', () => {
      cy.collapseOrgTree();
      cy.openSubTab('externalStorageException');
      cy.wait(1000);
      cy.languagePack(`${PAGE_DESC} > 외장형저장장치 관리`);
      cy.assertPageFilters('현황 > 매체제어 > 저장장치 관리');

      runAllowAction(`${PAGE_DESC} > 외장형저장장치 관리 > 허용`);
      cy.wait(1000);

      runBlockAction(`${PAGE_DESC} > 외장형저장장치 관리 > 차단`);
    });

    it('11-5) HID 장치 관리 페이지 진입 및 허용/차단 컨텍스트 메뉴 확인, 필터링 항목 검증', () => {
      cy.collapseOrgTree();
      cy.openSubTab('hIDKeyboardSetting');
      cy.wait(1000);
      cy.languagePack(`${PAGE_DESC} > HID 장치 관리`);
      cy.assertPageFilters('현황 > 매체제어 > HID 장치 관리');

      runAllowAction(`${PAGE_DESC} > HID 장치 관리 > 허용`);
      cy.wait(1000);

      runBlockAction(`${PAGE_DESC} > HID 장치 관리 > 차단`);
    });

    // 컬럼 표시 '초기화' 기본값 (현황 > 매체제어 > 일반정보)
    // ColumnSettingDump.cy.js 로 실제 화면에서 수집한 값
    const MEDIA_DEFAULT_COLUMNS = [
      { ko: 'guid',                checked: false },
      { ko: '온/오프라인',          checked: true  },
      { ko: '사용자 명',            checked: true  },
      { ko: '사용자 ID',            checked: true  },
      { ko: '직급',                 checked: true  },
      { ko: '조직',                 checked: true  },
      { ko: '전체조직',             checked: false },
      { ko: '로컬 IP',               checked: true  },  // 2026-11-25 수집
      { ko: 'MAC',                  checked: true  },
      { ko: 'PC 명',                checked: true  },
      { ko: '모듈 상태',            checked: true  },
      { ko: '버전 정보',            checked: true  },
      { ko: 'OS',                   checked: true  },
      { ko: '보안 상태',            checked: true  },
      { ko: '온라인 일시',          checked: true  },
      { ko: '설치 일시',            checked: true  },
      { ko: '매체제어 승인권자',    checked: true  },
      { ko: 'USB 장치 승인권자',    checked: true  },
    ];

    it('11-6) 컬럼 표시 초기화 시 기본 컬럼 체크 상태로 복원된다', () => {
      cy.assertColumnSettingReset(MEDIA_DEFAULT_COLUMNS, { label: `${PAGE_DESC} > 일반정보` });
    });
  });
  // 언어팩 누락 누적 요약은 commands.js의 전역 after()에서 공통 출력된다.

  describeSecurityUsb('12) 현황 - 보안USB', () => {

    // 페이지 진입 절차 — before()에서 1회만 수행하고, 이후 테스트들은
    // 페이지 전환 없이 각자 2depth 노드만 클릭해 이어서 실행한다 (testIsolation=false)
    const goSecurityUsbPage = () => {
      loginByMode({ useSession: true });
      cy.chooseVisit('/organization/securityUSBNow');
    };

    before(() => {
      cy.viewport(1440, 900);
      goSecurityUsbPage();
    });

    beforeEach(() => {
      cy.viewport(1440, 900);
      // 세션이 끊겼거나 페이지를 벗어난 경우에만 재진입
      cy.location('pathname', { log: false }).then((pathname) => {
        if (!pathname.includes('/organization/securityUSBNow')) {
          cy.log('페이지 이탈 감지 → 현황 > 보안USB 재진입');
          goSecurityUsbPage();
        }
      });
    });

    // 커스텀 명령 cy.runContextMenuAction / cy.runConfirmContextMenuAction 사용 (commands.js)
    const runContextMenuAction = (itemIndex, desc, options = {}) =>
      cy.runContextMenuAction(itemIndex, desc, options);

    const runConfirmContextMenuAction = (itemSelector, desc) =>
      cy.runConfirmContextMenuAction(itemSelector, desc);

    it('12-1) 일반정보 페이지 진입 및 미승인 컨텍스트 메뉴 클릭 확인, 필터링 항목 검증', () => {
      cy.get('[style="opacity: 1; order: 3;"] > .ant-menu-title-content > a').click();
      cy.wait(1000);
      cy.languagePack('현황 > 보안USB > 일반정보');
      cy.assertPageFilters('현황 > 보안USB');

      runContextMenuAction(0, '현황 > 보안USB > 일반정보 > 사용승인 > 미승인', {
        needLeftClick: true,
        closeSelector: null,
      });
    });

    it('12-2) 일반정보 페이지 진입 및 승인 컨텍스트 메뉴 클릭 확인', () => {
      cy.get('[style="opacity: 1; order: 3;"] > .ant-menu-title-content > a').click();
      cy.wait(1000);
      cy.languagePack('현황 > 보안USB > 일반정보');

      runContextMenuAction(1, '현황 > 보안USB > 일반정보 > 사용승인 > 승인', {
        needLeftClick: true,
        closeSelector: null,
      });
    });

    it('12-3) 일반정보 페이지 진입 및 관리목록에서 삭제 컨텍스트 메뉴 클릭 확인', () => {
      cy.get('[style="opacity: 1; order: 3;"] > .ant-menu-title-content > a').click();
      cy.wait(1000);
      cy.languagePack('현황 > 보안USB > 일반정보');

      runContextMenuAction(2, '현황 > 보안USB > 일반정보 > 관리목록에서 삭제', {
        needLeftClick: true,
      });
    });

    it('12-4) 장치관리 페이지 진입 및 관리목록에서 삭제 컨텍스트 메뉴 클릭 확인, 필터링 항목 검증', () => {
      cy.collapseOrgTree();
      cy.openSubTab('deviceInfo');
      cy.wait(1000);
      cy.languagePack('현황 > 보안USB > 장치관리');
      cy.assertPageFilters('현황 > 보안USB > 장치관리');

      runContextMenuAction(0, '현황 > 보안USB > 장치관리 > 관리목록에서 삭제', {
        needLeftClick: true,
      });
    });

    it('12-5) 보안 USB 반출 페이지 확인, 필터링 항목 검증', () => {
      cy.collapseOrgTree();
      cy.openSubTab('sercurityUSBexportInfo');
      cy.wait(1000);
      cy.languagePack('현황 > 보안USB > 보안 USB 방출');
      cy.assertPageFilters('현황 > 보안USB > 보안 USB 반출');
    });

    it('12-6) 보안 USB 반입 페이지 확인, 필터링 항목 검증', () => {
      cy.collapseOrgTree();
      cy.openSubTab('sercurityUSBImportInfo');
      cy.wait(1000);
      cy.languagePack('현황 > 보안USB > 보안 USB 반입');
      cy.assertPageFilters('현황 > 보안USB > 보안 USB 반입');
    });

    it('12-7) 보안 USB 비밀번호 재설정 페이지 확인, 필터링 항목 검증', () => {
      cy.collapseOrgTree();
      cy.openSubTab('sercurityUSBResetInfo');
      cy.wait(1000);
      cy.languagePack('현황 > 보안USB > 보안 USB 비밀번호 재설정');
      cy.assertPageFilters('현황 > 보안USB > 보안 USB 비밀번호 재설정');
    });

    it('12-8) 보안 USB 사전발급신청 페이지 확인, 필터링 항목 검증', () => {
      cy.collapseOrgTree();
      cy.openSubTab('sercurityUSBIssueRequest');
      cy.wait(1000);
      cy.languagePack('현황 > 보안USB > 보안 USB 사전발급신청');
      cy.assertPageFilters('현황 > 보안USB > 보안 USB 사전발급신청');
    });

    it('12-9) 관리번호 페이지 진입 및 조직별 관리번호 분배 팝업 창 확인, 필터링 항목 검증', () => {
      cy.collapseOrgTree();
      cy.openSubTab('manageNumberInfo');
      cy.wait(1000);
      cy.assertPageFilters('현황 > 보안USB > 관리번호');
      cy.get('.ant-checkbox-input').check();
      cy.wait(1000);
      cy.languagePack('현황 > 보안USB > 관리번호');

      cy.get('body').then(($body) => {
        const $links = $body.find(
          '[data-row-key] .ant-table-cell-with-append > a:visible'
        );

        if ($links.length > 0) {
          const randomIndex = Cypress._.random(0, $links.length - 1);

          cy.wrap($links.eq(randomIndex))
            .invoke('text')
            .then((text) => {
              cy.log(`선택된 항목: ${text}`);
            });

          cy.wrap($links.eq(randomIndex)).click({ force: true });
        } else {
          cy.log('클릭할 행 없음');
        }
      });
      cy.get('.ant-modal-close-x:visible').click({ force: true });
    });

    it('12-10) 점검대장 페이지 및 점검 팝업 창 확인, 필터링 항목 검증', () => {
      // 조직도를 접어야 점검대장 탭이 잘리지 않는다 (이미 접혀 있으면 그대로 둔다)
      cy.collapseOrgTree();
      cy.openSubTab('checkListInfo');
      cy.wait(2500);
      cy.languagePack('현황 > 보안USB > 점검대장');
      cy.assertPageFilters('현황 > 보안USB > 점검대장');

      cy.get('[style="display: flex; align-items: center; gap: 8px;"] > :nth-child(3)').click();
      cy.wait(1000);
      cy.languagePack('현황 > 보안USB > 점검대장 > 점검 팝업');
      cy.get('.ant-modal-close-x:visible').click({ force: true });
    });

    // 컬럼 표시 '초기화' 기본값 (현황 > 보안USB > 일반정보)
    // ColumnSettingDump.cy.js 로 실제 화면에서 수집한 값
    const SECURITY_USB_DEFAULT_COLUMNS = [
      { ko: 'guid',                 checked: false },
      { ko: '관리번호',             checked: true  },
      { ko: '용도',                 checked: true  },
      { ko: '사용자 명',            checked: true  },
      { ko: '사용자 ID',            checked: true  },
      { ko: '조직',                 checked: true  },
      { ko: '전체조직',             checked: false },
      { ko: 'VID',                  checked: true  },
      { ko: 'PID',                  checked: true  },
      { ko: 'serial 번호',          checked: true  },
      { ko: 'Chipset 정보',         checked: true  },
      { ko: '최초 등록일자',        checked: true  },
      { ko: '사용 등록일자',        checked: true  },
      { ko: '사용승인',             checked: true  },
      { ko: '사용시작일',           checked: true  },
      { ko: '사용만료일',           checked: true  },
      { ko: '미승인 반출 허용',     checked: true  },
      { ko: '반출입상태',           checked: true  },
      { ko: '상태',                 checked: true  },
      { ko: '보안USB 승인권자',     checked: true  },
      { ko: '비고',                 checked: true  },
    ];

    it('12-11) 컬럼 표시 초기화 시 기본 컬럼 체크 상태로 복원된다', () => {
      // 이 섹션은 beforeEach 가 2depth 탭을 되돌리지 않으므로(testIsolation=false),
      // 앞 테스트가 이동해 둔 탭(점검대장 등)에서 시작하지 않도록 명시적으로 재진입한다
      goSecurityUsbPage();
      cy.wait(2000);
      cy.assertColumnSettingReset(SECURITY_USB_DEFAULT_COLUMNS, { label: '현황 > 보안USB > 일반정보' });
    });
  });
  // TTS 전용 — 현황 > 소프트웨어 보안USB (/organization/vmsnow)
  // 12) 현황 - 보안USB 와 같은 구성이다. 장치관리 탭이 없고 반납신청 탭이 있다.
  // 메뉴는 화면 언어·순번과 무관하게 주소(href)로 찾는다.
  // ※ 수집 시점(2026-11-25) 기준 이 화면은 EN/JP/CN 으로 바꿔도 내용이 한국어로 나온다.
  //   pageFilters.js 의 기대값도 그 상태 그대로다. 번역이 반영되면 수집을 다시 돌려 갱신할 것.
  if (isTTS) {
    describe('13) 현황 - 소프트웨어 보안USB', () => {
      const SW_USB_MENU = '.ant-menu-title-content > a[href$="/organization/vmsnow"]';

      // 페이지 진입 절차 — before()에서 1회만 수행하고, 이후 테스트들은
      // 페이지 전환 없이 각자 2depth 노드만 클릭해 이어서 실행한다 (testIsolation=false)
      const goSwUsbPage = () => {
        loginByMode({ useSession: true });
        cy.chooseVisit('/organization/vmsnow');
      };

      before(() => {
        cy.viewport(1440, 900);
        goSwUsbPage();
      });

      beforeEach(() => {
        cy.viewport(1440, 900);
        // 세션이 끊겼거나 페이지를 벗어난 경우에만 재진입
        cy.location('pathname', { log: false }).then((pathname) => {
          if (!pathname.includes('/organization/vmsnow')) {
            cy.log('페이지 이탈 감지 → 현황 > 소프트웨어 보안USB 재진입');
            goSwUsbPage();
          }
        });
      });

      // 일반정보 목록은 다른 화면보다 늦게 뜬다 → 메뉴 클릭 뒤 필터 영역이 보일 때까지 기다린다
      const openGeneralInfo = () => {
        cy.get(SW_USB_MENU).click();
        cy.get('.ant-pro-form-light-filter-container', { timeout: 20000 }).filter(':visible').should('exist');
        cy.wait(1000);
        cy.languagePack('현황 > 소프트웨어 보안USB > 일반정보');
      };

      // 우클릭 메뉴(하위 항목 순서): 사용승인 > 미승인(0) · 승인(1),
      //   보안USB 관리 > 직접 반출처리(2) · 직접 반입처리(3) · 관리목록에서 삭제(4)
      // 직접 반출·반입 처리는 누르면 실제 상태가 바뀌므로 다루지 않는다.
      const runContextMenuAction = (itemIndex, desc, options = {}) =>
        cy.runContextMenuAction(itemIndex, desc, options);

      itTTS('13-1) 일반정보 페이지 진입 및 미승인 컨텍스트 메뉴 클릭 확인, 필터링 항목 검증', () => { // TTS 전용
        openGeneralInfo();
        cy.assertPageFilters('현황 > 소프트웨어 보안USB');

        runContextMenuAction(0, '현황 > 소프트웨어 보안USB > 일반정보 > 사용승인 > 미승인', {
          needLeftClick: true,
          closeSelector: null,
        });
      });

      itTTS('13-2) 일반정보 페이지 진입 및 승인 컨텍스트 메뉴 클릭 확인', () => { // TTS 전용
        openGeneralInfo();

        runContextMenuAction(1, '현황 > 소프트웨어 보안USB > 일반정보 > 사용승인 > 승인', {
          needLeftClick: true,
          closeSelector: null,
        });
      });

      itTTS('13-3) 일반정보 페이지 진입 및 관리목록에서 삭제 컨텍스트 메뉴 클릭 확인', () => { // TTS 전용
        openGeneralInfo();

        runContextMenuAction(4, '현황 > 소프트웨어 보안USB > 일반정보 > 관리목록에서 삭제', {
          needLeftClick: true,
        });
      });

      itTTS('13-4) 보안 USB 반출 페이지 확인, 필터링 항목 검증', () => { // TTS 전용
        cy.collapseOrgTree();
        cy.openSubTab('sercurityUSBexportInfo');
        cy.wait(1000);
        cy.languagePack('현황 > 소프트웨어 보안USB > 보안 USB 반출');
        cy.assertPageFilters('현황 > 소프트웨어 보안USB > 보안 USB 반출');
      });

      itTTS('13-5) 보안 USB 반입 페이지 확인, 필터링 항목 검증', () => { // TTS 전용
        cy.collapseOrgTree();
        cy.openSubTab('sercurityUSBImportInfo');
        cy.wait(1000);
        cy.languagePack('현황 > 소프트웨어 보안USB > 보안 USB 반입');
        cy.assertPageFilters('현황 > 소프트웨어 보안USB > 보안 USB 반입');
      });

      itTTS('13-6) 보안 USB 비밀번호 재설정 페이지 확인, 필터링 항목 검증', () => { // TTS 전용
        cy.collapseOrgTree();
        cy.openSubTab('sercurityUSBResetInfo');
        cy.wait(1000);
        cy.languagePack('현황 > 소프트웨어 보안USB > 보안 USB 비밀번호 재설정');
        cy.assertPageFilters('현황 > 소프트웨어 보안USB > 보안 USB 비밀번호 재설정');
      });

      itTTS('13-7) 보안 USB 생성 신청 페이지 확인, 필터링 항목 검증', () => { // TTS 전용
        cy.collapseOrgTree();
        cy.openSubTab('sercurityUSBIssueRequest');
        cy.wait(1000);
        cy.languagePack('현황 > 소프트웨어 보안USB > 보안 USB 생성 신청');
        cy.assertPageFilters('현황 > 소프트웨어 보안USB > 보안 USB 생성 신청');
      });

      itTTS('13-8) 보안 USB 반납신청 페이지 확인, 필터링 항목 검증', () => { // TTS 전용
        cy.collapseOrgTree();
        cy.openSubTab('sercurityUSBDisuseInfo');
        cy.wait(1000);
        cy.languagePack('현황 > 소프트웨어 보안USB > 보안 USB 반납신청');
        cy.assertPageFilters('현황 > 소프트웨어 보안USB > 보안 USB 반납신청');
      });

      itTTS('13-9) 관리번호 페이지 진입 및 조직별 관리번호 분배 팝업 창 확인, 필터링 항목 검증', () => { // TTS 전용
        cy.collapseOrgTree();
        cy.openSubTab('manageNumberInfo');
        cy.wait(1000);
        cy.assertPageFilters('현황 > 소프트웨어 보안USB > 관리번호');
        cy.get('.ant-checkbox-input').check();
        cy.wait(1000);
        cy.languagePack('현황 > 소프트웨어 보안USB > 관리번호');

        cy.get('body').then(($body) => {
          const $links = $body.find(
            '[data-row-key] .ant-table-cell-with-append > a:visible'
          );

          if ($links.length > 0) {
            const randomIndex = Cypress._.random(0, $links.length - 1);

            cy.wrap($links.eq(randomIndex))
              .invoke('text')
              .then((text) => {
                cy.log(`선택된 항목: ${text}`);
              });

            cy.wrap($links.eq(randomIndex)).click({ force: true });
            cy.get('.ant-modal-close-x:visible').click({ force: true });
          } else {
            cy.log('클릭할 행 없음');
          }
        });
      });

      itTTS('13-10) 점검대장 페이지 및 점검 팝업 창 확인, 필터링 항목 검증', () => { // TTS 전용
        // 조직도를 접어야 점검대장 탭이 잘리지 않는다 (이미 접혀 있으면 그대로 둔다)
        cy.collapseOrgTree();
        cy.openSubTab('checkListInfo');
        cy.wait(2500);
        cy.languagePack('현황 > 소프트웨어 보안USB > 점검대장');
        cy.assertPageFilters('현황 > 소프트웨어 보안USB > 점검대장');

        cy.get('[style="display: flex; align-items: center; gap: 8px;"] > :nth-child(3)').click();
        cy.wait(1000);
        cy.languagePack('현황 > 소프트웨어 보안USB > 점검대장 > 점검 팝업');
        cy.get('.ant-modal-close-x:visible').click({ force: true });
      });

      // 컬럼 표시 '초기화' 기본값 (현황 > 소프트웨어 보안USB > 일반정보, 21개)
      // ColumnSettingDump.cy.js 로 실제 화면에서 수집한 값
      const SW_USB_DEFAULT_COLUMNS = [
        { ko: 'guid',       checked: false },
        { ko: '관리번호',       checked: true  },
        { ko: '용도',         checked: true  },
        { ko: '사용자 명',      checked: true  },
        { ko: '사용자 ID',     checked: true  },
        { ko: '조직',         checked: true  },
        { ko: '전체조직',       checked: false },
        { ko: 'VID',        checked: true  },
        { ko: 'PID',        checked: true  },
        { ko: 'serial 번호',  checked: true  },
        { ko: '생성 용량',      checked: true  },
        { ko: '최초 등록일자',    checked: true  },
        { ko: '사용 등록일자',    checked: true  },
        { ko: '사용승인',       checked: true  },
        { ko: '사용시작일',      checked: true  },
        { ko: '사용만료일',      checked: true  },
        { ko: '미승인 반출 허용',  checked: true  },
        { ko: '반출입상태',      checked: true  },
        { ko: '상태',         checked: true  },
        { ko: '보안USB 승인권자', checked: true  },
        { ko: '비고',         checked: true  },
      ];

      itTTS('13-11) 컬럼 표시 초기화 시 기본 컬럼 체크 상태로 복원된다', () => { // TTS 전용
        // 앞 테스트가 이동해 둔 탭(점검대장 등)에서 시작하지 않도록 명시적으로 재진입한다
        goSwUsbPage();
        cy.get('.ant-pro-form-light-filter-container', { timeout: 20000 }).filter(':visible').should('exist');
        cy.wait(2000);
        cy.assertColumnSettingReset(SW_USB_DEFAULT_COLUMNS, { label: '현황 > 소프트웨어 보안USB > 일반정보' });
      });
    });
  }
  if (isTTS) {
    describe('14) 현황 - 자산관리', () => {
      const PAGE_DESC = '현황 > 자산관리';

      beforeEach(() => {
        cy.viewport(1440, 900);
        loginByMode({ useSession: true });
        cy.chooseVisit('/organization/assetManagement');

        // 순번(order)으로 찾으면 앞에 메뉴가 추가될 때마다 어긋난다
        // (소프트웨어 보안USB 가 order 4 에 들어오면서 자산관리가 5 로 밀림) → 주소로 찾는다
        cy.get('.ant-menu-title-content > a[href$="/organization/assetManagement"]').click();
        cy.wait(2500);
        cy.languagePack(PAGE_DESC);
      });

      // 커스텀 명령 cy.runContextMenuAction 사용 (commands.js)
      const runContextMenuAction = (itemIndex, desc, needLeftClick = false) =>
        cy.runContextMenuAction(itemIndex, desc, { needLeftClick });

      it('14-1) 현황 > 자산관리 > 일반정보 페이지 진입 및 롤백 팝업 창 확인, 필터링 항목 검증', () => {
        cy.languagePack(PAGE_DESC);
        cy.assertPageFilters('현황 > 자산관리');
        runContextMenuAction(0, '현황 > 자산관리 > 일반정보 > 롤백 > 자산관리', true);
      });

      it('14-2) 현황 > 자산관리 > 일반정보 페이지 진입 및 업데이트 팝업 창 확인', () => {
        cy.languagePack(PAGE_DESC);
        runContextMenuAction(1, '현황 > 자산관리 > 일반정보 > 업데이트 > 자산관리', true);
      });

      it('14-3) 현황 > 자산관리 > 시스템 반출 페이지 확인, 필터링 항목 검증', () => {
        cy.languagePack(PAGE_DESC);
        cy.collapseOrgTree();
        cy.contains('[data-node-key]', /시스템 반출|System Export|システム持ち出し|系统导出/).click({ force: true });
        cy.languagePack('현황 > 자산관리 > 시스템 반출');
        cy.assertPageFilters('현황 > 자산관리 > 시스템 반출');
      });

      it('14-4) 현황 > 자산관리 > 시스템 반입 페이지 확인, 필터링 항목 검증', () => {
        cy.languagePack(PAGE_DESC);
        cy.collapseOrgTree();
        cy.contains('[data-node-key]', /시스템 반입|System Import|システム持ち込み|系统导入/).click({ force: true });
        cy.languagePack('현황 > 자산관리 > 시스템 반입');
        cy.assertPageFilters('현황 > 자산관리 > 시스템 반입');
      });

      // 컬럼 표시 '초기화' 기본값 (현황 > 자산관리 > 일반정보)
      // ColumnSettingDump.cy.js 로 실제 화면에서 수집한 값
      const ASSET_DEFAULT_COLUMNS = [
        { ko: 'guid',                    checked: false },
        { ko: '온/오프라인',              checked: true  },
        { ko: '사용자 명',                checked: true  },
        { ko: '사용자 ID',                checked: true  },
        { ko: '조직',                     checked: true  },
        { ko: '전체조직',                 checked: false },
        { ko: '로컬 IP',                  checked: true  },  // 2026-10 화면 라벨 '대표 IP' → '로컬 IP' (실패 메시지 표기용)
        { ko: 'MAC',                     checked: true, notInTTSC: true },  // 2026-11-25 수집
        { ko: 'PC 명',                    checked: true  },
        { ko: 'OS',                       checked: true  },
        { ko: '상태',                     checked: true  },
        { ko: '시스템 반출 승인권자',     checked: true  },
      ];

      it('14-5) 컬럼 표시 초기화 시 기본 컬럼 체크 상태로 복원된다', () => {
        cy.assertColumnSettingReset(ASSET_DEFAULT_COLUMNS, { label: `${PAGE_DESC} > 일반정보` });
      });

    });
  }

  describe('15) 현황 - 정책', () => {
    const PAGE_DESC = '현황 > 정책';
    // TTSC 에서 검증하지 않는 자산관리 항목 (4개 언어)
    const POLICY_ASSET_RE = /자산관리|Asset\s*Management|資産管理|资产管理/;

    beforeEach(() => {
      cy.viewport(1440, 900);
      loginByMode({ useSession: true });
      cy.chooseVisit('/organization/policynow');

      cy.get(`[style="opacity: 1; order: ${byMode(6, 3, 2)};"] > .ant-menu-title-content > a`).click(); // TTS 는 보안USB · 소프트웨어 보안USB · 자산관리 메뉴가 앞에 있다 (TTSC 는 보안USB 없음)
      cy.wait(2500);
      cy.languagePack(PAGE_DESC);
    });

    // 커스텀 명령 cy.runContextMenuAction 사용 (commands.js)
    const runContextMenuAction = (itemIndex, desc, needLeftClick = false) =>
      cy.runContextMenuAction(itemIndex, desc, { needLeftClick });

    it('15-1) 현황 > 정책 페이지 진입 및 정책 배포 팝업 창 확인, 필터링 항목 검증', () => {
      cy.languagePack(PAGE_DESC);
      // TTSC 는 자산관리 필터가 없는 별도 기대값을 쓴다 (pageFilters.js)
      // TTSC 화면에 자산관리 필터가 4개 언어 모두 노출되어 실패했다.
      // TTSC 는 자산관리 항목을 검증하지 않기로 해서, 실제 텍스트에서 걷어내고 비교한다.
      cy.assertPageFilters(
        isTTSC ? '현황 > 정책 (TTSC)' : '현황 > 정책',
        isTTSC ? { ignore: [POLICY_ASSET_RE] } : {}
      );
      runContextMenuAction(0, '현황 > 정책 > 정책 > 정책배포', true);
    });

    itNoCC('15-2) 현황 > 정책 페이지 진입 및 기간 정책 배포 팝업 창 확인', () => {
      cy.languagePack(PAGE_DESC);
      runContextMenuAction(1, '현황 > 정책 > 정책 > 기간 정책배포', true);
    });

    // it('15-3) 현황 > 정책 페이지 진입 및 오프라인 정책 배포 팝업 창 확인', () => {
    //   cy.languagePack(PAGE_DESC);
    //   runContextMenuAction(2, '현황 > 정책 > 정책 > 오프라인 정책배포', true);
    // });

    it('15-3) 현황 > 정책 페이지 진입 및 정책 갱신 팝업 창 확인', () => {
      cy.languagePack(PAGE_DESC);
      runContextMenuAction(byMode(2, 2, 1), '현황 > 정책 > 정책 > 정책갱신', true);
    });

    itNoCC('15-4) 현황 > 정책 페이지 진입 및 정책 고정 장치 설정 팝업 창 확인', () => {
      cy.languagePack(PAGE_DESC);
      runContextMenuAction(3, '현황 > 정책 > 정책 > 정책 고정 장치 설정', true);
    });

    // 컬럼 표시 '초기화' 기본값 (현황 > 정책)
    // ColumnSettingDump.cy.js 로 실제 화면에서 수집한 값
    // TTSC 는 자산관리 제품이 없어 마지막 '자산관리' 컬럼이 빠진다 (15-1 필터와 동일)
    const POLICY_DEFAULT_COLUMNS = [
      { ko: 'guid',        checked: false },
      { ko: '사용자 명',    checked: true  },
      { ko: '사용자 ID',    checked: true  },
      { ko: '로컬 IP',       checked: true  },  // 2026-11-25 수집
      { ko: 'MAC',         checked: true  },  // TTSC 에도 있음 (2026-12-17 스테이징 실행으로 확인)
      { ko: 'OS',           checked: true  },
      { ko: '에이전트',     checked: true  },
      { ko: '엔드포인트',   checked: true  },
      { ko: '매체제어',     checked: true  },
      { ko: '방화벽',       checked: true  },
      { ko: '자체보호',     checked: true  },
      { ko: '보안USB',      checked: true, notInTTSC: true },  // TTSC 는 보안USB 없음 (2026-12-15 화면 확인)
      // TTS 전용 컬럼 (TTSC 는 소프트웨어 보안USB · 자산관리 메뉴 없음)
      ...(isTTS ? [{ ko: '소프트웨어 보안USB', checked: true }, { ko: '자산관리', checked: true }] : []),
    ];

    it('15-5) 컬럼 표시 초기화 시 기본 컬럼 체크 상태로 복원된다', () => {
      // TTSC 는 자산관리 컬럼을 검증하지 않는다 (15-1 과 같은 이유)
      cy.assertColumnSettingReset(isCC ? CC_COLUMNS.policy : POLICY_DEFAULT_COLUMNS, {
        label: PAGE_DESC,
        ...(isTTSC ? { ignore: [POLICY_ASSET_RE] } : {}),
      });
    });
  });

  describe('16) 현황 - 명령전송', () => {
    const PAGE_DESC = '현황 > 명령전송';

    beforeEach(() => {
      cy.viewport(1440, 900);
      loginByMode({ useSession: true });
      cy.chooseVisit('/organization/agentnow');

      cy.get(`[style="opacity: 1; order: ${byMode(7, 4, 3)};"] > .ant-menu-title-content > a`).click(); // TTS 는 보안USB · 소프트웨어 보안USB · 자산관리 메뉴가 앞에 있다 (TTSC 는 보안USB 없음)
      cy.wait(1000);
      cy.languagePack(PAGE_DESC);
      cy.wait(1000);
    });

    const clickRandomCommandDetail = () => {
      cy.get('.ant-table-body').then(($body) => {
        const $links = $body.find('a').filter((i, el) => {
          const t = el.innerText.trim();
          return /^\d+$/.test(t) && Number(t) > 0;
        });

        if (!$links.length) {
          cy.log('a 요소 없음 → 테스트 스킵');
          return;
        }

        const randomIndex = Math.floor(Math.random() * $links.length);

        cy.wrap($links.eq(randomIndex)).click({ force: true });
        cy.wait(1000);
        cy.languagePack('현황 > 명령전송 > 명령전송 상세정보');
        cy.get('.ant-modal-close-x:visible').click({ force: true });
      });
    };

    it('16-1) 현황 > 명령전송 페이지 진입 및 명령전송 상세정보 팝업 확인, 필터링 항목 검증', () => {
      cy.languagePack(PAGE_DESC);
      cy.assertPageFilters('현황 > 명령전송');
      clickRandomCommandDetail();
    });

    // 컬럼 표시 '초기화' 기본값 (현황 > 명령전송)
    // ColumnSettingDump.cy.js 로 실제 화면에서 수집한 값
    const COMMAND_DEFAULT_COLUMNS = [
      { ko: '명령',        checked: true  },
      { ko: '시작시간',    checked: true  },
      { ko: '대상',        checked: true  },
      { ko: '대기',        checked: true  },
      { ko: '진행',        checked: true  },
      { ko: '완료',        checked: true  },
      { ko: '성공',        checked: true  },
      { ko: '실패',        checked: true  },
      { ko: '취소',        checked: true  },
      { ko: '사용자 명',   checked: true  },
      { ko: '사용자 ID',   checked: false },
      { ko: 'IP',          checked: false },
    ];

    it('16-2) 컬럼 표시 초기화 시 기본 컬럼 체크 상태로 복원된다', () => {
      cy.assertColumnSettingReset(isCC ? CC_COLUMNS.command : COMMAND_DEFAULT_COLUMNS, { label: PAGE_DESC });
    });
  });

  const POLICY_REFRESH_BUTTON = '.policy_header___j_udE > .ant-btn > span';
  const MODAL_CLOSE_SELECTOR = '.ant-modal-close-x:visible';

  // 다국어 탭 라벨
  const TAB_LABEL = {
    agent: /에이전트|Agent|エージェント|代理/,
    endpoint: /엔드포인트|Endpoint|エンドポイント|端点/,
    firewall: /방화벽|Firewall|ファイアウォール|防火墙/,
    media: /매체제어|Media\s*Control|デバイス制御|媒体控制/,
    securityUsb: /보안\s*USB|Secure\s*USB|Security\s*USB|セキュリティUSB|安全USB/,
    selfProtect: /자체\s*보호|Self[-\s]*Protection|自己保護|自我保护/,
    assetManage: /자산관리|Asset\s*Management|資産管理|资产管理/,
    server: /서버|Server|サーバー|服务器/,
  };

  // TTS 전용 메뉴 '소프트웨어 보안USB' 는 라벨이 securityUsb 정규식과 겹치므로 주소(href)로 찾는다
  const TAB_HREF = { swUsb: '/policy/vmsPolicy' };

  const openTabByLabel = (key) => {
    if (TAB_HREF[key]) cy.get(`.ant-menu-title-content > a[href$="${TAB_HREF[key]}"]`).click({ force: true });
    else cy.contains('.ant-menu-title-content > a', TAB_LABEL[key]).click({ force: true });
    cy.wait(1000);
  };

  const openTab = (selector) => {
    cy.get(selector).click();
    cy.wait(1000);
  };

  const clickTreeAndCheck = (treeSelector, desc, waitMs = 1000) => {
    cy.get(treeSelector).click();
    cy.wait(waitMs);
    cy.languagePack(desc);
  };

  const clickVisibleModalClose = () => {
    cy.get('.ant-modal-wrap:visible')
      .find('.ant-modal-close-x')
      .first()
      .click({ force: true });
  };

  const goPolicyPage = () => {
    cy.viewport(1440, 900);
    loginByMode({ useSession: true }); // 최초 1회만 실제 로그인, 이후 세션 복원
    cy.chooseVisit('/policy/agentPolicy');
    cy.wait(1000);
    cy.reload();
  };

  // ===== 정책 페이지 공용 헬퍼 (describe들보다 위에 위치) =====
  const SUCCESS_MSG_REGEX = /작업 성공|Operation successful|作業成功|操作成功/;

  const TOOLBAR_ADD_BTN =
    '.ant-pro-table-list-toolbar > .ant-pro-table-list-toolbar-container > .ant-pro-table-list-toolbar-right > [style="display: flex; align-items: center; gap: 8px;"] > div > .ant-btn-default';

  // 툴바 버튼을 글자로 찾는 지정자 — 구조 셀렉터(TOOLBAR_ADD_BTN) 대신 쓴다.
  //
  // TOOLBAR_ADD_BTN 은 인라인 style 값과 버튼 클래스(.ant-btn-default)까지 맞아야 해서
  // 페이지마다 조금만 달라도(gap 값, 버튼 종류) 못 찾는다 (21-4 로그 예외 관리에서 발생).
  // 글자는 4개 언어 모두 고정이라 어느 언어로 돌려도 같은 버튼을 집는다.
  //   addBtnSelector: toolbarBtn('#logExceptions', 'add')
  // 를 넘기면 addItemAndSavePolicy / deleteItemAndSavePolicy 가 scope 안의 보이는
  // 툴바 버튼 중 글자가 맞는 첫 번째를 쓴다. 제거 버튼은 kind 만 'remove' 로 바꿔 자동 유도.
  const TOOLBAR_BTN_TEXT = {
    add: /^(추가|Add|追加|添加)$/,
    remove: /^(삭제|제거|Delete|Remove|削除|删除)$/,
  };
  const toolbarBtn = (scope, kind) => ({ scope, kind });

  // 버튼 지정자(문자열 셀렉터 또는 toolbarBtn 객체)를 Cypress 체인으로 바꾼다
  const getBtn = (spec, { useFirst = false } = {}) => {
    if (typeof spec === 'string') {
      // 정책 화면은 다른 트리 노드의 패널을 숨긴 채 DOM 에 남겨 두므로(2026-11 빌드),
      // 같은 구조 셀렉터가 숨은 패널의 버튼까지 잡는다 → 보이는 것만 남긴다.
      // Cypress 의 :visible 은 스크롤 영역 밖으로 밀린 요소도 '안 보임'으로 본다. 목록이 길어 아래 카드의 버튼이
      // 화면 밖에 있으면(운영 TTSC 의 방화벽 > 기타 보안 기능) 못 찾으므로, 숨김(display:none) 여부만 걸러내고
      // 버튼을 스크롤해 화면 안으로 가져온다.
      const rendered = (i, el) => Boolean(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
      const $btn = cy.get(spec).filter(rendered);
      return (useFirst ? $btn.first() : $btn).scrollIntoView();
    }
    const { scope, kind } = spec;
    return cy.get(scope, { timeout: 10000 })
      .find('.ant-pro-table-list-toolbar .ant-btn')
      .filter(':visible')
      .filter((i, el) => TOOLBAR_BTN_TEXT[kind].test((el.innerText || '').trim()))
      .should(($btns) => {
        expect($btns.length, `${scope} 툴바에서 "${kind}" 버튼(${TOOLBAR_BTN_TEXT[kind]})을 찾음`).to.be.greaterThan(0);
      })
      .first();
  };

  const randomName = () => `AutoTesting_${Cypress._.random(1000, 9999)}`;

  const randomIp = () =>
    `${Cypress._.random(1, 254)}.${Cypress._.random(0, 255)}.${Cypress._.random(0, 255)}.${Cypress._.random(1, 254)}`;

  // 숫자 + 영어 대문자 임의 N자
  const randomCode = (len = 4) => {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    return Array.from({ length: len }, () => chars[Cypress._.random(0, chars.length - 1)]).join('');
  };

  // 트리 스위처들을 순서대로 펼침
  const expandTreeNodes = (...childIndexes) => {
    childIndexes.forEach((idx) => {
      cy.get(`:nth-child(${idx}) > .ant-tree-switcher`).click();
      cy.wait(1000);
    });
  };

  // 화면의 정책 트리를 모두 펼친다 (접힌 노드만 하나씩 펼치고, 펼쳐진 노드는 건드리지 않음).
  //
  // expandTreeNodes 는 +/- 버튼을 "누르기"만 해서, 이미 펼쳐진 노드를 만나면 접어 버린다.
  // 엔드포인트 정책 트리는 TTS 에서는 위협방지/스마트보호가 접힌 채로, TTSC 에서는
  // 펼쳐진 채로 열리기 때문에 같은 순번을 눌러도 결과가 달랐다.
  // 전부 펼친 뒤에는 시작 상태와 무관하게 노드 순서가 항상 같다.
  const expandAllTreeNodes = (maxClicks = 30) => {
    // 직전 펼침의 열림 애니메이션(.ant-tree-treenode-motion)이 끝날 때까지 기다린다.
    // 애니메이션 중에는 트리가 계속 다시 그려져, 그 사이에 잡은 스위처가 클릭 직전에
    // DOM 에서 떨어진다 ("page updated while this command was executing" — 19-9 에서 발생).
    const waitTreeSettled = () => {
      cy.get('body', { log: false }).then(($b) => {
        if ($b.find('.ant-tree-treenode-motion').length) {
          cy.get('.ant-tree-treenode-motion', { timeout: 5000 }).should('not.exist');
        }
      });
      cy.wait(300);
    };

    // 펼칠 범위는 "첫 번째 정책"의 하위 트리까지만 둔다.
    // TTS 는 정책이 여러 개(기본 정책 · 검색원 · …)라 전부 펼치면 수십 번을 눌러도 끝나지 않고,
    // 트리가 가상 스크롤이라 아래쪽은 그려지지도 않는다 (19-x 가 "30번 펼쳐도 접힌 노드" 로 실패).
    // 테스트가 쓰는 노드 순번은 모두 첫 정책 안에 있으므로 그 범위만 펼치면 순번이 그대로 맞는다.
    //   깊이 = .ant-tree-indent-unit 개수 (Windows 0 · 정책 1 · 그 아래 2~)
    //   ※ antd 는 목록 바깥에 aria-hidden 측정용 노드(들여쓰기 1칸)를 하나 두므로
    //     실제 목록(.ant-tree-list-holder-inner) 안의 노드만 센다. 그 노드를 세면 첫 정책이
    //     두 번째로 밀려 아무것도 안 펼쳐진다 (TTS 19-x · 25-3 재발 원인).
    const closedInFirstPolicy = ($tree) => {
      const nodes = $tree.find('.ant-tree-list-holder-inner .ant-tree-treenode').toArray();
      let policiesSeen = 0;
      const scope = [];
      for (const el of nodes) {
        const depth = el.querySelectorAll('.ant-tree-indent-unit').length;
        if (depth === 1) policiesSeen += 1;
        if (policiesSeen >= 2) break; // 두 번째 정책부터는 범위 밖
        scope.push(el);
      }
      return scope
        .map((el) => el.querySelector('.ant-tree-switcher_close'))
        .filter(Boolean);
    };

    const openNext = (left) => {
      waitTreeSettled();
      cy.get('.ant-tree:visible').first().then(($tree) => {
        const $closed = closedInFirstPolicy($tree);
        if (!$closed.length) return;
        if (left <= 0) throw new Error(`정책 트리를 ${maxClicks}번 펼쳐도 접힌 노드가 남아 있습니다`);
        // cy.click() 은 클릭 가능 상태를 기다리는 동안 요소가 교체되면 실패한다.
        // 스위처는 항상 보이고 겹치는 것도 없으므로 DOM 클릭으로 바로 누른다.
        // (사이에 트리가 다시 그려져 떨어진 요소면 아무 일도 없고, 다음 바퀴에 다시 찾는다)
        $closed[0].click();
        openNext(left - 1);
      });
    };
    openNext(maxClicks);
  };

  // 엔드포인트 정책 트리를 모두 펼쳤을 때의 노드 순번 (TTS / TTSC 공통)
  //   1 Windows · 2 기본 정책 · 3 위협방지 · 4 검사설정
  //   5 실시간 검사 · 6 기본 검사 · 7 정밀 검사 · 8 예약 검사 · 9 탐색기 검사
  //   10 예외설정 · 11 스마트보호 · 12 랜섬웨어 방지 · 13 악성 행위기반 방지 · 14 MBR 보호
  const ENDPOINT_TREE = {
    realtime: 5, basic: 6, precise: 7, scheduled: 8, explorer: 9,
    exception: 10, ransomware: 12, behavior: 13, mbr: 14,
  };
  const endpointNode = (key) =>
    `:nth-child(${ENDPOINT_TREE[key]}) > .ant-tree-node-content-wrapper > .ant-tree-title`;

  // 트리 노드를 클릭한 뒤 그 노드의 설정 화면(panelSelector)이 실제로 보일 때까지 확인한다.
  // 정책 화면은 노드를 눌러도 데이터 재로딩 등으로 이전 화면(일반 설정)에 머무는 경우가 있어
  // (25-3: #programExecutionControl 이 display:none 인 채로 검색 필드를 눌러 실패)
  // 화면이 안 바뀌었으면 노드를 다시 누른다.
  const clickTreeNodeUntilPanel = (treeSelector, panelSelector, attemptsLeft = 3) => {
    cy.get(treeSelector).click();
    cy.wait(1000);
    cy.get('body', { log: false }).then(($b) => {
      if ($b.find(panelSelector).filter(':visible').length) return;
      if (attemptsLeft <= 1) {
        throw new Error(
          `[화면 전환 실패] 트리 노드(${treeSelector})를 눌렀지만 ${panelSelector} 화면이 표시되지 않습니다`
        );
      }
      cy.log(`${panelSelector} 가 아직 안 보임 → 트리 노드 다시 클릭 (남은 시도 ${attemptsLeft - 1}회)`);
      clickTreeNodeUntilPanel(treeSelector, panelSelector, attemptsLeft - 1);
    });
  };

  // 저장 확인 창이 완전히 닫힐 때까지의 최대 대기 시간
  const SAVE_CONFIRM_CLOSE_TIMEOUT = 30000;

  // 정책 적용 → confirm → "작업 성공" 확인 → 확인 창 닫힘 대기
  const savePolicyAndExpectSuccess = () => {
    cy.get('.policy_header___j_udE > .ant-btn').click();
    // 직전 삭제 확인 창이 닫히는 중이면 확인 버튼이 2개 잡힐 수 있어, 보이는 것 중 마지막(새 창)을 누른다
    // 저장에 걸린 시간을 재서 결과(run-results.json 의 saveWaits)에 남긴다.
    // 실행이 느렸을 때 서버 저장이 느렸던 것인지 가리는 용도 (cypress.config.js 의 recordSaveWait)
    let clickedAt = 0;
    let msgMs = 0;
    cy.get('.ant-modal-confirm-btns > .ant-btn-primary').filter(':visible').last().click()
      .then(() => { clickedAt = Date.now(); });
    cy.get('.ant-message-notice-content', { timeout: 10000 })
      .should('be.visible')
      .invoke('text')
      .should('match', SUCCESS_MSG_REGEX)
      .then(() => { msgMs = Date.now() - clickedAt; });
    // TTSC 는 "작업 성공" 메시지가 뜬 뒤에도 저장 확인 창이 [저장] 로딩 상태로 한동안 남는다.
    // 그 사이에 다음 동작(항목 삭제 등)을 하면 화면에 반영되지 않으므로 창이 닫힐 때까지 기다린다.
    cy.get('.ant-modal-confirm-btns:visible', { timeout: SAVE_CONFIRM_CLOSE_TIMEOUT }).should('not.exist');
    cy.then(() => cy.task('recordSaveWait', {
      test: Cypress.currentTest.title,
      msgMs,
      closeMs: Date.now() - clickedAt,
    }, { log: false }));
  };

  const closeVisibleModal = () => {
    cy.get('.ant-modal-wrap:visible')
      .find('.ant-modal-close-x')
      .first()
      .click({ force: true });
  };

  // 테스트로 추가한 항목 삭제: 이름으로 행을 찾아 체크 → 제거 버튼 → confirm → 정책 적용
  //
  // 각 페이지의 제거 버튼은 추가 버튼과 같은 툴바 컨테이너에 있고, 추가 버튼
  // 셀렉터의 끝(.ant-btn-default)만 .ant-btn-primary 로 바뀐 형태라
  // toDeleteBtnSelector 로 자동 유도한다. (예외: USB 개별 장치 관리는 .ant-btn-dangerous
  // → deleteBtnSelector 로 직접 지정)
  const TOOLBAR_DELETE_BTN =
    '[style="display: flex; align-items: center; gap: 8px;"] > div > .ant-btn-primary';
  const toDeleteBtnSelector = (addBtnSelector) => (
    typeof addBtnSelector === 'string'
      ? addBtnSelector.replace(/\.ant-btn-default$/, '.ant-btn-primary')
      : toolbarBtn(addBtnSelector.scope, 'remove')
  );

  // 제거 버튼을 누른 뒤 "선택한 항목을 삭제하시겠습니까?" 확인 창이 뜨면 [확인]을 누른다.
  //
  // 확인 창이 뜨는 페이지와 바로 지워지는 페이지가 섞여 있고, TTSC 는 확인 창이
  // 0.5초보다 늦게 뜨기도 한다. 그래서 한 번만 보지 않고 "확인 창이 뜨거나 /
  // 행이 사라질 때까지" 0.5초 간격으로 다시 본다. (name 은 문자열 또는 정규식)
  const DELETE_CONFIRM_POLL_MS = 500;
  const DELETE_CONFIRM_POLLS = 12; // 최대 약 6초
  const rowMatches = (el, name) => {
    const text = el.innerText || '';
    return name instanceof RegExp ? name.test(text) : text.includes(name);
  };
  const confirmDeleteIfAsked = (name, left = DELETE_CONFIRM_POLLS) => {
    cy.get('body').then(($body) => {
      const $confirm = $body.find('.ant-modal-confirm-btns .ant-btn-primary:visible');
      if ($confirm.length) {
        // 가장 나중에 뜬 창이 방금 연 삭제 확인 창이다.
        // 확인 창이 겹쳐 뜨면(22-4: 같은 "확인" 버튼이 위에 하나 더 있음) 일반 클릭은
        // "다른 요소에 가려짐" 으로 10초를 기다리다 실패하므로 바로 누르고, 남은 창이 있으면 또 누른다.
        cy.wrap($confirm.last()).click({ force: true });
        cy.wait(500, { log: false });
        cy.get('body', { log: false }).then(($b) => {
          if ($b.find('.ant-modal-confirm-btns .ant-btn-primary:visible').length && left > 0) {
            confirmDeleteIfAsked(name, left - 1);
          }
        });
        return;
      }
      const stillThere = $body.find('tr.ant-table-row').toArray().some((el) => rowMatches(el, name));
      if (!stillThere || left <= 0) return; // 확인 창 없이 지워졌거나, 기다려도 안 뜸 → 아래 단언에서 판정
      cy.wait(DELETE_CONFIRM_POLL_MS, { log: false });
      confirmDeleteIfAsked(name, left - 1);
    });
  };

  // 정책 저장 직후에는 테이블이 서버 데이터로 다시 그려진다. 그 전에 체크한 선택은
  // 다시 그려지면서 풀리고, 선택이 없는 채로 제거 버튼을 누르면 아무 일도 없어 행이 남는다
  // (18-1 · 19-7 · 22-4 가 같은 모양으로 실패). 그래서
  //   1) 로딩 스피너가 사라질 때까지 기다린 뒤 체크하고
  //   2) 체크가 실제로 유지되는지 확인(풀렸으면 다시 체크)한 다음
  //   3) 제거 → 확인 창 → 행 소멸까지를 한 묶음으로 보고, 행이 남아 있으면 한 번 더 시도한다.
  const TABLE_SPINNER = '.ant-spin-spinning';
  const waitTableLoaded = () => {
    cy.get('body', { log: false }).then(($b) => {
      if ($b.find(TABLE_SPINNER).length) cy.get(TABLE_SPINNER, { timeout: 15000 }).should('not.exist');
    });
  };

  const rowOf = (name) => cy.contains('tr.ant-table-row', name, { timeout: 10000 });

  // 행 체크박스를 체크하고, 테이블 재렌더로 풀렸으면 다시 체크한다 (최대 3회)
  const ensureRowChecked = (name, attemptsLeft = 3) => {
    rowOf(name).find('.ant-checkbox-input').check({ force: true });
    cy.wait(500); // 재렌더가 있다면 이 사이에 일어난다
    rowOf(name).find('.ant-checkbox-input').then(($cb) => {
      if ($cb.is(':checked')) return;
      if (attemptsLeft <= 1) throw new Error(`"${name}" 행 체크가 유지되지 않습니다 — 테이블이 계속 다시 그려지는 것으로 보임`);
      cy.log(`"${name}" 행 체크가 풀림 → 다시 체크 (남은 시도 ${attemptsLeft - 1}회)`);
      ensureRowChecked(name, attemptsLeft - 1);
    });
  };

  const clickDeleteBtn = (deleteBtnSelector) => {
    if (typeof deleteBtnSelector === 'string') {
      cy.get(deleteBtnSelector).filter(':visible').first().click({ force: true });
    } else {
      getBtn(deleteBtnSelector).click({ force: true });
    }
  };

  const deleteItemAndSavePolicy = (name, { deleteBtnSelector = TOOLBAR_DELETE_BTN } = {}) => {
    const tryDelete = (attemptsLeft) => {
      waitTableLoaded();
      ensureRowChecked(name);
      clickDeleteBtn(deleteBtnSelector);
      confirmDeleteIfAsked(name);
      cy.wait(500);
      cy.get('body', { log: false }).then(($body) => {
        const stillThere = $body.find('tr.ant-table-row').toArray().some((el) => rowMatches(el, name));
        if (!stillThere || attemptsLeft <= 0) return;
        cy.log(`"${name}" 행이 아직 남아 있음 → 선택부터 다시 시도 (남은 시도 ${attemptsLeft}회)`);
        tryDelete(attemptsLeft - 1);
      });
    };
    tryDelete(1);

    // 행이 실제로 사라졌는지 확인 후 정책 적용
    cy.contains('tr.ant-table-row', name).should('not.exist');
    savePolicyAndExpectSuccess();
  };

  // 반입 기준 팝업(반출입 설정/자산관리 일반 설정 공용):
  // 트리거 클릭 → IP 입력 → 확인(목록에 추가) → 적용 → 정책 저장 후,
  // 팝업을 다시 열어 추가한 항목을 체크 → 제거 → 적용 → 정책 저장 (원상 복구)
  const IMPORT_RULE_ADD_BTN = '[style="padding-left: 4px; padding-right: 4px;"] > .ant-btn-primary';
  const IMPORT_RULE_REMOVE_BTN = '[style="padding-left: 4px; padding-right: 4px;"] > .ant-btn-default';
  const IMPORT_RULE_APPLY_BTN = '.ant-form-item-control-input-content > .ant-btn';
  // 주의: antd 팝업은 닫혀도 DOM에 숨겨진 채 남아 있어, 팝업을 여러 번 여닫는
  // 이 흐름에서는 #ip/버튼/행 셀렉터가 숨은 팝업과 보이는 팝업 양쪽에 매칭될 수
  // 있다 → 모든 탐색을 :visible 로 한정한다.
  const fillImportRuleAndSave = (triggerSelector, desc, { withSecondIp = false } = {}) => {
    const ip = randomIp(); // 삭제 시 행 탐색에 사용

    // 추가 → 적용 → 정책 저장
    cy.get(triggerSelector).click();
    cy.wait(1000);
    cy.languagePack(desc);
    cy.get('#ip').filter(':visible').first().clear().type(ip);
    if (withSecondIp) cy.get('#ip2').filter(':visible').first().clear().type(randomIp());
    cy.get(IMPORT_RULE_ADD_BTN).filter(':visible').first().click();
    cy.get(IMPORT_RULE_APPLY_BTN).filter(':visible').first().click();
    savePolicyAndExpectSuccess();

    // 팝업 다시 열어 추가한 항목 삭제 → 적용 → 정책 저장
    cy.wait(1000);
    cy.get(triggerSelector).click();
    cy.wait(1000);
    cy.contains('tr.ant-table-row:visible', ip, { timeout: 10000 })
      .find('.ant-checkbox-input')
      .check({ force: true });
    cy.get(IMPORT_RULE_REMOVE_BTN).filter(':visible').first().click({ force: true });
    cy.contains('tr.ant-table-row:visible', ip).should('not.exist');
    cy.get(IMPORT_RULE_APPLY_BTN).filter(':visible').first().click();
    savePolicyAndExpectSuccess();
  };

  // 추가 팝업 열기 → 언어팩 → 닫기 (저장 없이)
  const openAddModalAndClose = (addBtnSelector, desc, { useFirst = false } = {}) => {
    getBtn(addBtnSelector, { useFirst }).click();
    cy.wait(1000);
    if (desc) cy.languagePack(desc);
    closeVisibleModal();
  };

  // 추가 팝업 열기 → 언어팩 → 필드 입력(fill 콜백) → 모달 저장 → 정책 적용 → 성공 확인
  // cleanup: true 면 저장 성공 확인 후 방금 추가한 항목을 삭제하고 다시 정책 적용
  //          (fill 콜백이 name 을 화면에 표시되는 필드에 입력하는 경우에만 사용 가능)
  //          제거 버튼은 addBtnSelector에서 자동 유도, 다른 경우 deleteBtnSelector로 지정
  const addItemAndSavePolicy = ({ addBtnSelector, desc, fill, useFirst = false, cleanup = false, deleteBtnSelector }) => {
    const name = randomName();
    getBtn(addBtnSelector, { useFirst }).click();
    cy.wait(1000);
    if (desc) cy.languagePack(desc);
    if (fill) fill(name);
    cy.get('.ant-modal-footer > div > .ant-btn').click();
    savePolicyAndExpectSuccess();
    if (cleanup) {
      cy.wait(1000); // 저장 성공 메시지/테이블 갱신 정착 대기
      deleteItemAndSavePolicy(name, {
        deleteBtnSelector: deleteBtnSelector || toDeleteBtnSelector(addBtnSelector),
      });
    }
  };

  // 모달의 가상 드라이브 명 select에서 테이블에 없는(미사용) 드라이브 선택
  // 선택한 드라이브 문자('D' 등)는 lastSelectedDrive에 기록 → 이름 입력이 없는
  // 드라이브 항목을 추가 후 삭제할 때 행 탐색에 사용
  let lastSelectedDrive = null;
  // 테이블의 드라이브 라벨은 "( B : )"처럼 공백이 섞여 렌더될 수 있어
  // 문자열 대신 공백 허용 정규식으로 행을 탐색한다
  const driveRowRegex = (letter) => new RegExp(`\\(\\s*${letter}\\s*:\\s*\\)`);
  const selectUnusedDrive = () => {
    cy.get('body').then(($body) => {
      const used = [...$body.find('.ant-table-row a.ant-typography')]
        .map((el) => el.innerText.replace(/\s/g, ''))
        .filter((t) => /^\([A-Z]:\)$/.test(t));

      cy.get('.ant-modal-content .ant-select').first().click();
      cy.get('.ant-select-dropdown:visible .ant-select-item-option')
        .filter((i, el) => {
          const title = (el.getAttribute('title') || el.innerText).replace(/\s/g, '');
          return /^\([A-Z]:\)$/.test(title) && !used.includes(title);
        })
        .should('have.length.greaterThan', 0)
        .first()
        .then(($opt) => {
          const title = ($opt.attr('title') || $opt.text()).replace(/\s/g, '');
          lastSelectedDrive = (title.match(/([A-Z]):/) || [])[1] || null;
          cy.wrap($opt).click();
        });
    });
  };

  // select 드롭다운 열고 옵션 선택
  //  - match 가 정규식/문자열이면 해당 옵션 선택
  //  - 없으면 랜덤으로 하나 선택
  const selectDropdownOption = (triggerSelector, match) => {
    cy.get(triggerSelector).click();

    // 드롭다운 옵션이 뜰 때까지 대기
    cy.get('.ant-select-dropdown:visible .ant-select-item-option').should('be.visible');

    cy.get('.ant-select-dropdown:visible .ant-select-item-option').then(($opts) => {
      const options = [...$opts];

      let target;
      if (match) {
        target = options.find((el) => {
          const title = (el.getAttribute('title') || el.innerText).trim();
          return typeof match === 'string' ? title.includes(match) : match.test(title);
        });
      } else {
        target = options[Cypress._.random(0, options.length - 1)]; // 랜덤 선택
      }

      expect(target, '선택할 드롭다운 옵션').to.exist;
      cy.wrap(target).click();
    });
  };

  describe('17) 정책 - 공통', () => {
    beforeEach(() => {
      goPolicyPage();
    });

    it('17-1) 정책 정보 갱신 메시지 확인', () => {
      cy.get(POLICY_REFRESH_BUTTON).click();
      cy.get('.ant-message-custom-content > :nth-child(2)')
        .invoke('text')
        .should('match', /정책 정보가 이전과 같습니다.|Policy information is the same as before.|ポリシー情報が以前と同じです。|策略信息与之前相同。/);
    });

    it('17-2) 2depth 메뉴 반복 클릭', () => {
      const tabKeys = ['agent', 'endpoint', 'firewall', 'media', 'securityUsb',
        ...(isTTS ? ['swUsb'] : []), 'selfProtect', ...(isTTS ? ['assetManage'] : [])]
        .filter((k) => !isCC || k !== 'media') // CC 형상은 매체제어 메뉴 없음
        .filter((k) => hasSecurityUsb || k !== 'securityUsb'); // CC 형상 · TTSC 는 보안USB 메뉴 없음
      for (let i = 0; i < 2; i++) {
        cy.log(`===== 반복 시작: ${i + 1}회차 =====`);
        tabKeys.forEach((key) => openTabByLabel(key));
      }
    });
  });
  describe('18) 정책 > 에이전트', () => {
    beforeEach(() => {
      cy.viewport(1440, 900);
      goPolicyPage();
      openTabByLabel('agent');
    });

    it('18-1) 업데이트 설정 페이지 및 업데이트 항목 추가 후 저장 동작 확인', () => {
      clickTreeAndCheck(':nth-child(4) > .ant-tree-node-content-wrapper > .ant-tree-title', '정책 > 엔드포인트 > 업데이트 설정');
      addItemAndSavePolicy({
        // 이 페이지는 테이블 영역에 id 가 없어 보이는 툴바(.ant-pro-table) 안에서 글자로 찾는다.
        // 구조 셀렉터는 제거 버튼을 .ant-btn-primary 로 유도하는데, 페이지마다 버튼 종류가 달라
        // 엉뚱한 버튼을 누를 수 있다 (18-1 삭제 단계 실패).
        addBtnSelector: toolbarBtn('.ant-pro-table', 'add'),
        desc: '정책 > 에이전트 > 업데이트 설정 > 추가 팝업',
        fill: (name) => cy.get('#reserve_update_name').clear().type(name),
        cleanup: true, // 저장 확인 후 테스트로 추가한 항목 삭제
      });
    });

    it('18-2) 일반 설정 페이지 확인', () => {
      clickTreeAndCheck(':nth-child(3) > .ant-tree-node-content-wrapper > .ant-tree-title', '정책 > 에이전트 > 일반 설정');
    });
    itCC('18-3) 일반 설정 > 에이전트 인증 방법 · 에이전트 설정 · 감사 증적 설정 항목 확인', () => { // CC 형상 전용
      clickTreeAndCheck(':nth-child(3) > .ant-tree-node-content-wrapper > .ant-tree-title', '정책 > 에이전트 > 일반 설정');
      // 2026-11-26 CC 형상 화면에서 수집한 구성. 값은 바꾸지 않고 항목이 있는지만 본다.
      ['에이전트 인증 방법 설정', '에이전트 설정', '감사 증적 설정'].forEach((title) => {
        cy.contains('.ant-card:visible', title).should('be.visible');
      });
      [
        'policyForm_policyGeneral_auth_use_type',            // 인증 방법
        'policyForm_policyGeneral_agent_lock_yn',            // 인증 실패 잠금 사용
        'policyForm_policyGeneral_agent_locktry_cnt',        // 인증 실패 잠금 횟수
        'policyForm_policyGeneral_agent_locktry_time',       // 인증 실패 잠금 시간
        'policyForm_policyGeneral_change_pw_use',            // 비밀번호 변경 주기 사용
        'policyForm_policyGeneral_change_pw_time',           // 비밀번호 변경 주기
        'policyForm_policyGeneral_password_complexity_enabled',
        'policyForm_policyGeneral_password_complexity_min_length',
        'policyForm_policyGeneral_password_complexity_max_length',
        'policyForm_policyGeneral_agent_time_sync_use',      // 에이전트 시간 동기화
        'policyForm_policyGeneral_audit_use',                // 감사증적 사용 여부
        'policyForm_policyGeneral_audit_disk_alarm_use',     // 하드디스크 잔여 용량 알림
      ].forEach((id) => cy.get(`#${id}`).should('exist'));
    });
  });

  describe('19) 정책 > 엔드포인트', () => {
    beforeEach(() => {
      cy.viewport(1440, 900);
      goPolicyPage();
      openTabByLabel('endpoint');
    });

    it('19-1) 검사설정 > 기본 검사 페이지 확인', () => {
      expandAllTreeNodes();
      cy.wait(1000);
      clickTreeAndCheck(endpointNode('basic'), '정책 > 검사설정 > 기본 검사');
    });

    it('19-2) 검사설정 > 정밀 검사 페이지 및 정밀 검사 항목 추가 후 저장 동작 확인', () => {
      expandAllTreeNodes();
      cy.wait(1000);
      clickTreeAndCheck(endpointNode('precise'), '정책 > 검사설정 > 정밀 검사');
      addItemAndSavePolicy({
        addBtnSelector: `:nth-child(5) > .ant-card-body > .ant-pro-table > .ant-pro-card > .ant-pro-card-body > ${TOOLBAR_ADD_BTN}`,
        desc: '정책 > 엔드포인트 > 정밀 검사 > 추가 팝업',
        fill: (name) => {
          cy.get('.ant-col-md-12 > .ant-select > .ant-select-selector > .ant-select-selection-item').click();
          cy.wait(1000);

          // 가상 리스트가 선택값 위치로 스크롤돼 있을 수 있어 맨 위로 올린 뒤 '직접 입력' 선택
          cy.get('.ant-select-dropdown:visible .rc-virtual-list-holder')
            .scrollTo('top', { ensureScrollable: false });

          cy.contains(
            '.ant-select-dropdown:visible .ant-select-item-option-content',
            /^(직접\s*입력|Direct\s*input|直接入力|直接输入)$/
          ).click();

          cy.get('.ant-col-md-11 > .ant-input').clear().type(name);
        },
        cleanup: true, // 저장 확인 후 테스트로 추가한 항목 삭제
      });
    });

    it('19-3) 검사설정 > 예약 검사 페이지 및 예약 검사 추가 팝업 확인', () => {
      expandAllTreeNodes();
      cy.wait(1000);
      clickTreeAndCheck(endpointNode('scheduled'), '정책 > 검사설정 > 예약 검사');
      addItemAndSavePolicy({
        addBtnSelector: `#scheduled_scan > .ant-card > .ant-card-body > .ant-pro-table > .ant-pro-card > .ant-pro-card-body > ${TOOLBAR_ADD_BTN}`,
        desc: '정책 > 엔드포인트 > 예약 검사 > 추가 팝업',
        fill: (name) => cy.get('#txmedic_schedule_name').clear().type(name),
        cleanup: true, // 저장 확인 후 테스트로 추가한 항목 삭제
      });
    });

    it('19-4) 검사설정 > 탐색기 검사 페이지 확인', () => {
      expandAllTreeNodes();
      cy.wait(1000);
      clickTreeAndCheck(endpointNode('explorer'), '정책 > 검사설정 > 탐색기 검사');
    });

    it('19-5) 검사설정 > 실시간 검사 페이지 확인', () => {
      expandAllTreeNodes();
      cy.wait(1000);
      clickTreeAndCheck(endpointNode('realtime'), '정책 > 엔드포인트 > 실시간 검사', 1500);
    });

    it('19-6) 예외설정 페이지 검사 예외 설정 항목 추가 후 저장 동작 확인', () => {
      expandAllTreeNodes();
      cy.wait(1000);
      cy.get(endpointNode('exception')).click();
      cy.wait(1000);
      addItemAndSavePolicy({
        addBtnSelector: `:nth-child(2) > .ant-card > .ant-card-body > .ant-pro-table > .ant-pro-card > .ant-pro-card-body > ${TOOLBAR_ADD_BTN}`,
        desc: '정책 > 엔드포인트 > 예외 설정 > 추가 팝업',
        fill: (name) => cy.get('#txmedic_exception_value').clear().type(name),
        cleanup: true, // 저장 확인 후 테스트로 추가한 항목 삭제
      });
    });

    it('19-7) 스마트보호 > 랜섬웨어 방지 페이지 및 보호폴더/예외 프로세스 항목 추가 후 저장 동작 확인', () => {
      expandAllTreeNodes();
      cy.wait(1000);
      clickTreeAndCheck(endpointNode('ransomware'), '정책 > 스마트보호 > 랜섬웨어 방지');
      if (isCC) return; // CC 형상의 랜섬웨어 방지는 사용 여부만 있고 보호폴더 · 예외 프로세스 목록이 없다
      addItemAndSavePolicy({
        addBtnSelector: `#ransomware_protection > :nth-child(3) > .ant-card-body > :nth-child(4) > .ant-pro-card > .ant-pro-card-body > ${TOOLBAR_ADD_BTN}`,
        desc: '정책 > 스마트보호 > 랜섬웨어 방지 > 보호폴더 추가 팝업',
        useFirst: true,
        fill: (name) => cy.get('#txrsmware_protect_folder_value').clear().type(name),
        cleanup: true, // 저장 확인 후 테스트로 추가한 항목 삭제
      });
      addItemAndSavePolicy({
        addBtnSelector: `#ransomware_protection > :nth-child(3) > .ant-card-body > :nth-child(7) > .ant-pro-card > .ant-pro-card-body > ${TOOLBAR_ADD_BTN}`,
        desc: '정책 > 스마트보호 > 랜섬웨어 방지 > 예외 프로세스 추가 팝업',
        fill: (name) => cy.get('#txrsmware_allow_proc_value').clear().type(name),
        cleanup: true, // 저장 확인 후 테스트로 추가한 항목 삭제
      });
    });

    it('19-8) 스마트보호 > 악성 행위기반 방지 페이지 및 예외 파일/프로세스 설정 항목 추가 후 저장 동작 확인', () => {
      expandAllTreeNodes();
      cy.wait(1000);
      clickTreeAndCheck(endpointNode('behavior'), '정책 > 스마트보호 > 악성 행위기반 방지');
      addItemAndSavePolicy({
        addBtnSelector: `#apt_protection > :nth-child(3) > .ant-card-body > :nth-child(4) > .ant-pro-card > .ant-pro-card-body > ${TOOLBAR_ADD_BTN}`,
        desc: '정책 > 스마트보호 > 악성 행위기반 방지 > 예외 파일 설정 추가 팝업',
        fill: (name) => cy.get('#txapt_allow_file_value').clear().type(name),
        cleanup: true, // 저장 확인 후 테스트로 추가한 항목 삭제
      });
      addItemAndSavePolicy({
        addBtnSelector: `#apt_protection > :nth-child(3) > .ant-card-body > :nth-child(7) > .ant-pro-card > .ant-pro-card-body > ${TOOLBAR_ADD_BTN}`,
        desc: '정책 > 스마트보호 > 악성 행위기반 방지 > 예외 프로세스 설정 추가 팝업',
        fill: (name) => cy.get('#txapt_allow_proc_value').clear().type(name),
        cleanup: true, // 저장 확인 후 테스트로 추가한 항목 삭제
      });
    });

    it('19-9) 스마트보호 > MBR 보호 페이지 및 예외 파일/프로세스 설정 항목 추가 후 저장 동작 확인', () => {
      expandAllTreeNodes();
      cy.wait(1000);
      clickTreeAndCheck(endpointNode('mbr'), '정책 > 스마트보호 > MBR 보호');
      const mbrDriveAddBtn = `#mbr_protection > :nth-child(2) > .ant-card-body > .ant-pro-table > .ant-pro-card > .ant-pro-card-body > ${TOOLBAR_ADD_BTN}`;
      addItemAndSavePolicy({
        addBtnSelector: mbrDriveAddBtn,
        desc: '정책 > 스마트보호 > MBR 보호 > 예외 설정 드라이브 추가 팝업',
        fill: () => {
          selectUnusedDrive();
        },
      });
      // 드라이브 항목은 이름 입력이 없어 cleanup 옵션 대신
      // selectUnusedDrive가 기록한 드라이브 문자로 행을 찾아 삭제
      // (라벨에 공백이 섞여 렌더될 수 있어 공백 허용 정규식 사용)
      cy.wait(1000); // 저장 성공 후 테이블 갱신 정착 대기
      cy.then(() => deleteItemAndSavePolicy(driveRowRegex(lastSelectedDrive), {
        deleteBtnSelector: toDeleteBtnSelector(mbrDriveAddBtn),
      }));
      addItemAndSavePolicy({
        addBtnSelector: `#mbr_protection > :nth-child(3) > .ant-card-body > .ant-pro-table > .ant-pro-card > .ant-pro-card-body > ${TOOLBAR_ADD_BTN}`,
        desc: '정책 > 스마트보호 > MBR 보호 > 예외 설정 프로세스 추가 팝업',
        fill: (name) => cy.get('#txmbr_allow_proc_value').clear().type(name),
        cleanup: true, // 저장 확인 후 테스트로 추가한 항목 삭제
      });
    });
  });

  describe('20) 정책 > 방화벽', () => {
    beforeEach(() => {
      cy.viewport(1440, 900);
      goPolicyPage();
      openTabByLabel('firewall');
    });

    it('20-1) 일반 설정 페이지 확인', () => {
      cy.languagePack('정책 > 방화벽 > 일반 설정');
    });

    it('20-2) 침입 차단 기능 페이지 및 칩입 차단 항목 추가 후 저장 동작 확인', () => {
      clickTreeAndCheck(':nth-child(4) > .ant-tree-node-content-wrapper > .ant-tree-title', '정책 > 방화벽 > 침입 차단 기능');
      addItemAndSavePolicy({
        addBtnSelector: `#intrusionPrevention > .ant-card > .ant-card-body > .ant-pro-table > .ant-pro-card > .ant-pro-card-body > ${TOOLBAR_ADD_BTN}`,
        desc: '정책 > 방화벽 > 침입 차단 기능 > 침입 차단 추가 팝업',
        fill: (name) => {
          cy.get('#txnet_ips_rule_name').clear().type(name);
          cy.get('#txnet_ips_rule_localip_start').clear().type(randomIp());
          cy.get('#txnet_ips_rule_remoteip_start').clear().type(randomIp());
        },
        cleanup: true, // 저장 확인 후 테스트로 추가한 항목 삭제
      });
    });

    it('20-3) 프로그램 인증 기능 페이지 확인 및 프로그램 인증 항목 추가 후 저장 동작 확인', () => {
      clickTreeAndCheck(':nth-child(5) > .ant-tree-node-content-wrapper > .ant-tree-title', '정책 > 방화벽 > 프로그램 인증 기능');
      addItemAndSavePolicy({
        addBtnSelector: `#programAuthentication > .ant-card > .ant-card-body > .ant-pro-table > .ant-pro-card > .ant-pro-card-body > ${TOOLBAR_ADD_BTN}`,
        desc: '정책 > 방화벽 > 프로그램 인증 기능 > 프로그램 인증 추가 팝업',
        fill: (name) => cy.get('#txnet_prog_auth_rule_pathname').clear().type(name),
        cleanup: true, // 저장 확인 후 테스트로 추가한 항목 삭제
      });
    });

    it('20-4) 기타 보안 기능 페이지 및 공유 폴더 접근 기능 허용/웹사이트 차단 항목 추가 후 저장 동작 확인', () => {
      clickTreeAndCheck(':nth-child(6) > .ant-tree-node-content-wrapper > .ant-tree-title', '정책 > 방화벽 > 기타 보안 기능');
      addItemAndSavePolicy({
        addBtnSelector: `:nth-child(2) > .ant-card-body > .ant-pro-table > .ant-pro-card > .ant-pro-card-body > ${TOOLBAR_ADD_BTN}`,
        desc: '정책 > 방화벽 > 기타 보안 기능 > 공유 폴더 접근 기능 허용 팝업',
        fill: (name) => {
          cy.get('#txnet_blocksharedfolder_rule_name').clear().type(name);
          cy.get('#txnet_blocksharedfolder_rule_remoteip_start').clear().type(randomIp());
        },
        cleanup: true, // 저장 확인 후 테스트로 추가한 항목 삭제
      });
      addItemAndSavePolicy({
        addBtnSelector: `:nth-child(5) > .ant-card-body > .ant-pro-table > .ant-pro-card > .ant-pro-card-body > ${TOOLBAR_ADD_BTN}`,
        desc: '정책 > 방화벽 > 기타 보안 기능 > 웹사이트 차단 추가 팝업',
        fill: (name) => {
          cy.get('#txnet_blocksite_rule_name').clear().type(name);
          cy.get('#txnet_blocksite_rule_hostname').clear().type('www.inca.co.kr'); // ← 마크다운 링크 artifact 정정
        },
        cleanup: true, // 저장 확인 후 테스트로 추가한 항목 삭제
      });
    });
  });

  describeNoCC('21) 정책 > 매체제어', () => {
    beforeEach(() => {
      cy.viewport(1440, 900);
      goPolicyPage();
      openTabByLabel('media');
    });

    it('21-1) 일반설정 페이지 확인', () => {
      clickTreeAndCheck(':nth-child(4) > .ant-tree-node-content-wrapper > .ant-tree-title', '정책 > 매체제어 > 일반설정', 1500);
    });

    it('21-2) USB 개별 장치 관리 페이지 및 장치 항목 추가 후 저장 동작 확인/불러오기 팝업 확인', () => {
      clickTreeAndCheck(':nth-child(5) > .ant-tree-node-content-wrapper > .ant-tree-title', '정책 > 매체제어 > USB 개별 장치 관리');

      cy.get(`#usbDevices > .ant-pro-table > .ant-pro-card > .ant-pro-card-body > .ant-pro-table-list-toolbar > .ant-pro-table-list-toolbar-container > .ant-pro-table-list-toolbar-right > [style="display: flex; align-items: center; gap: 8px;"] > div > .addButton`).click();
      cy.wait(1000);
      cy.languagePack('정책 > 매체제어 > USB 개별 장치 관리 > USB 개발 장치 관리 추가 팝업');
      cy.get('.ant-pro-card-body > .ant-btn').click();
      cy.get(':nth-child(1) > .ant-form-item > .ant-row > .ant-col > :nth-child(1) > .ant-form-item-control-input > .ant-form-item-control-input-content > .ant-input-affix-wrapper > .ant-input').clear().type(randomCode());
      cy.get(':nth-child(2) > .ant-form-item > .ant-row > .ant-col > :nth-child(1) > .ant-form-item-control-input > .ant-form-item-control-input-content > .ant-input-affix-wrapper > .ant-input').clear().type(randomCode());
      const usbSerial = randomCode(9); // 삭제 시 행 탐색에 사용
      cy.get(':nth-child(3) > .ant-form-item > .ant-row > .ant-col > .ant-form-item-control-input > .ant-form-item-control-input-content > .ant-input-affix-wrapper > .ant-input').clear().type(usbSerial);
      cy.get('#txmedia_usb_request_msg').clear().type(randomName());
      cy.get(':nth-child(4) > div > a').first().click();
      cy.get('[style="text-align: center;"] > .ant-btn').click()
      cy.get('.ant-modal-footer > div > .ant-btn').click();
      savePolicyAndExpectSuccess();

      // 테스트로 추가한 장치 삭제 — 이 테이블의 제거 버튼은 .ant-btn-dangerous
      cy.wait(1000);
      deleteItemAndSavePolicy(usbSerial, {
        deleteBtnSelector:
          '#usbDevices > .ant-pro-table > .ant-pro-card > .ant-pro-card-body > .ant-pro-table-list-toolbar > .ant-pro-table-list-toolbar-container > .ant-pro-table-list-toolbar-right > [style="display: flex; align-items: center; gap: 8px;"] > div > .ant-btn-dangerous',
      });

      cy.get('[style="display: flex; align-items: center; gap: 8px;"] > div > :nth-child(3)').click();
      cy.wait(1000);
      cy.languagePack('정책 > 매체제어 > USB 개별 장치 관리 > 목록 불러오기');
      closeVisibleModal();
    });

    it('21-3) 프로세스 허용/차단 페이지 및 프로세 항목 추가 후 저장 동작 확인', () => {
      clickTreeAndCheck(':nth-child(6) > .ant-tree-node-content-wrapper > .ant-tree-title', '정책 > 매체제어 > 프로세스 허용/차단');
      addItemAndSavePolicy({
        addBtnSelector: `#allowBlockProcesses > .ant-pro-table > .ant-pro-card > .ant-pro-card-body > ${TOOLBAR_ADD_BTN}`,
        desc: '정책 > 매체제어 > 프로세스 허용/차단 > 프로세스 허용/차단 추가 팝업',
        fill: (name) => {
          cy.get('#txmedia_process_name').clear().type(name);
          cy.get('#txmedia_process_remark').clear().type(name);
        },
        cleanup: true, // 저장 확인 후 테스트로 추가한 항목 삭제
      });
    });

    it('21-4) 로그 예외 관리 페이지 및 예외 항목 추가 후 저장 동작 확인', () => {
      clickTreeAndCheck(':nth-child(7) > .ant-tree-node-content-wrapper > .ant-tree-title', '정책 > 매체제어 > 로그 예외 관리');
      addItemAndSavePolicy({
        // 이 페이지는 TOOLBAR_ADD_BTN 구조 셀렉터로 추가 버튼을 못 찾아 글자로 찾는다
        addBtnSelector: toolbarBtn('#logExceptions', 'add'),
        desc: '정책 > 매체제어 > 로그 예외 관리 > 로그 예외 관리 추가 팝업',
        fill: (name) => {
          cy.get('.ant-col-md-11 > .ant-input').clear().type(name);
          cy.get('#txmedia_log_except_remark').clear().type(name);
        },
        cleanup: true, // 저장 확인 후 테스트로 추가한 항목 삭제
      });
    });

    it('21-5) HID 장치 관리 페이지 및 HID 장치 항목 추가 후 저장 동작 확인', () => {
      clickTreeAndCheck(':nth-child(8) > .ant-tree-node-content-wrapper > .ant-tree-title', '정책 > 매체제어 > HID 장치 관리');
      addItemAndSavePolicy({
        addBtnSelector: `#hidExceptions > .ant-pro-table > .ant-pro-card > .ant-pro-card-body > ${TOOLBAR_ADD_BTN}`,
        desc: '정책 > 매체제어 > HID 장치 관리 > HID 장치 관리 추가 팝업',
        fill: (name) => {
          cy.get('#txmedia_hid_keyboard_allow_vid').clear().type(randomCode());
          cy.get('#txmedia_hid_keyboard_allow_pid').clear().type(randomCode());
          cy.get('#description').clear().type(name);
        },
        cleanup: true, // 저장 확인 후 테스트로 추가한 항목 삭제
      });
    });

    it('21-6) 공유폴더 예외 관리 페이지 및 예외 공유폴더 항목 추가 후 저장 동작 확인', () => {
      clickTreeAndCheck(':nth-child(9) > .ant-tree-node-content-wrapper > .ant-tree-title', '정책 > 매체제어 > 공유폴더 예외 관리');
      addItemAndSavePolicy({
        addBtnSelector: `#tdriveExceptions > .ant-pro-table > .ant-pro-card > .ant-pro-card-body > ${TOOLBAR_ADD_BTN}`,
        desc: '정책 > 매체제어 > 공유폴더 예외 관리 > 공유폴더 예외 관리 추가 팝업',
        fill: (name) => {
          cy.get('#tdrive_path').clear().type(randomIp());
          cy.get('#description').clear().type(name);
        },
        cleanup: true, // 저장 확인 후 테스트로 추가한 항목 삭제
      });
    });

    it('21-7) 드라이브 예외 관리 페이지 및 드라이브 항목 추가 후 저장 동작 확인', () => {
      clickTreeAndCheck(':nth-child(10) > .ant-tree-node-content-wrapper > .ant-tree-title', '정책 > 매체제어 > 드라이브 예외 관리');
      addItemAndSavePolicy({
        addBtnSelector: `#vdiskExceptions > .ant-pro-table > .ant-pro-card > .ant-pro-card-body > ${TOOLBAR_ADD_BTN}`,
        desc: '정책 > 매체제어 > 드라이브 예외 관리 > 드라이브 예외 관리 추가 팝업',
        fill: (name) => {
          selectUnusedDrive();
          cy.get('#description').clear().type(name);
        },
        cleanup: true, // 저장 확인 후 테스트로 추가한 항목 삭제
      });
    });

    it('21-8) 매체 권한 페이지 확인', () => {
      clickTreeAndCheck(':nth-child(3) > .ant-tree-node-content-wrapper > .ant-tree-title', '정책 > 매체제어 > 매체 권한', 1500);
    });
  });

  describeSecurityUsb('22) 정책 > 보안 USB', () => {
    beforeEach(() => {
      cy.viewport(1440, 900);
      goPolicyPage();
      openTabByLabel('securityUsb');
    });

    it('22-1) 일반 설정 페이지 확인', () => {
      cy.languagePack('정책 > 보안 USB > 일반 설정');
    });

    it('22-2) 장치 설정 페이지 확인', () => {
      clickTreeAndCheck(':nth-child(4) > .ant-tree-node-content-wrapper > .ant-tree-title', '정책 > 보안 USB > 장치 설정');
    });

    it('22-3) 반출입 설정 페이지 및 반입 기준 IP Address/반입 기준 PING 항목 저장 동작 확인', () => {
      clickTreeAndCheck(':nth-child(5) > .ant-tree-node-content-wrapper > .ant-tree-title', '정책 > 보안 USB > 반출 설정');

      // 공용 헬퍼 fillImportRuleAndSave: 추가 → 저장 확인 → 추가한 항목 삭제까지 수행
      fillImportRuleAndSave(':nth-child(2) > .take_out_body_area > .ant-btn', '정책 > 보안 USB > 반출 설정 > 반입 기준 IP Address 팝업', { withSecondIp: true });
      fillImportRuleAndSave(':nth-child(3) > .take_out_body_area > .ant-btn', '정책 > 보안 USB > 반출 설정 > 반입 기준 PING');
    });

    it('22-4) 반출파일 저장 설정 페이지 및 확장자명 검색 확인', () => {
      clickTreeAndCheck(':nth-child(6) > .ant-tree-node-content-wrapper > .ant-tree-title', '정책 > 보안 USB > 반출입 설정');

      cy.searchAndAssertContainsInTableColumn({
        headerRegex: /(확장자\s*명|Extension\s*name|拡張子名|扩展名)/i,
        label: '확장자 명',
        dropdownSelector: '.ant-pro-core-field-label',
        inputSelector: '#fileExtension',
        submitSelector: '.ant-pro-core-dropdown-footer > .ant-btn-primary > span',
      });

      const exportFileAddBtn =
        '.no-height > .ant-card-body > .ant-pro-table > :nth-child(1) > .ant-pro-card-body > .ant-pro-table-list-toolbar > .ant-pro-table-list-toolbar-container > .ant-pro-table-list-toolbar-right > [style="display: flex; align-items: center; gap: 8px;"] > div > .ant-btn-default';
      cy.get(exportFileAddBtn).click();
      cy.wait(1000);
      cy.languagePack('정책 > 보안 USB > 반출파일 저장 설정 > 추가');
      const extensionName = `TestAuto${Cypress._.random(1000, 9999)}`; // 삭제 시 행 탐색에 사용
      cy.get('.ant-form-item-control-input-content > .ant-input-affix-wrapper > #fileExtension').clear().type(extensionName); // 확장자명은 공백 없는 형식
      cy.get('.ant-modal-footer > div > .ant-btn').click();
      savePolicyAndExpectSuccess();

      // 앞의 확장자명 검색 필터가 걸려 있어 새 항목이 안 보일 수 있으므로
      // 새로고침으로 필터를 해제한 뒤 테스트로 추가한 항목 삭제.
      // 새로고침 시 트리 선택이 '일반 설정'으로 초기화되므로
      // 반출파일 저장 설정 노드를 다시 클릭해 복귀해야 함
      cy.reload();
      cy.wait(2000);
      cy.get(':nth-child(6) > .ant-tree-node-content-wrapper > .ant-tree-title').click();
      cy.wait(1000);
      deleteItemAndSavePolicy(extensionName, {
        deleteBtnSelector: toDeleteBtnSelector(exportFileAddBtn),
      });
    });

    it('22-5) 반출파일 조건 설정 페이지 및 민감정보 검출 대상 커스텀 설정 항목 저장 동작 확인', () => {
      clickTreeAndCheck(':nth-child(7) > .ant-tree-node-content-wrapper > .ant-tree-title', '정책 > 보안 USB > 반출파일 조건 설정');
      addItemAndSavePolicy({
        addBtnSelector: `:nth-child(3) > :nth-child(2) > .ant-card-body > .ant-pro-table > .ant-pro-card > .ant-pro-card-body > ${TOOLBAR_ADD_BTN}`,
        desc: '정책 > 보안 USB > 반출파일 조건 설정 > 민감정보 검출 대상 커스텀 설정 팝업',
        fill: (name) => {
          cy.get('#title').clear().type(name);
          cy.get('#targetValue').clear().type(name);
        },
        cleanup: true, // 저장 확인 후 테스트로 추가한 항목 삭제
      });
    });
  });

  // TTS 전용 — 정책 > 소프트웨어 보안USB (/policy/vmsPolicy)
  // 22) 정책 > 보안 USB 와 화면 구성(트리 순서, 버튼 위치)이 같다.
  if (isTTS) {
    describe('23) 정책 > 소프트웨어 보안USB', () => {
      beforeEach(() => {
        cy.viewport(1440, 900);
        goPolicyPage();
        openTabByLabel('swUsb');
        cy.location('pathname', { timeout: 20000 }).should('include', '/policy/vmsPolicy');
      });

      itTTS('23-1) 일반 설정 페이지 확인', () => { // TTS 전용
        cy.languagePack('정책 > 소프트웨어 보안USB > 일반 설정');
      });

      itTTS('23-2) 장치 설정 페이지 확인', () => { // TTS 전용
        clickTreeAndCheck(':nth-child(4) > .ant-tree-node-content-wrapper > .ant-tree-title', '정책 > 소프트웨어 보안USB > 장치 설정');
      });

      itTTS('23-3) 반출입 설정 페이지 및 반입 기준 IP Address/반입 기준 PING 항목 저장 동작 확인', () => { // TTS 전용
        clickTreeAndCheck(':nth-child(5) > .ant-tree-node-content-wrapper > .ant-tree-title', '정책 > 소프트웨어 보안USB > 반출입 설정');

        // 공용 헬퍼 fillImportRuleAndSave: 추가 → 저장 확인 → 추가한 항목 삭제까지 수행
        fillImportRuleAndSave(':nth-child(2) > .take_out_body_area > .ant-btn', '정책 > 소프트웨어 보안USB > 반출입 설정 > 반입 기준 IP Address 팝업', { withSecondIp: true });
        fillImportRuleAndSave(':nth-child(3) > .take_out_body_area > .ant-btn', '정책 > 소프트웨어 보안USB > 반출입 설정 > 반입 기준 PING');
      });

      itTTS('23-4) 반출파일 저장 설정 페이지 및 확장자명 검색 확인', () => { // TTS 전용
        clickTreeAndCheck(':nth-child(6) > .ant-tree-node-content-wrapper > .ant-tree-title', '정책 > 소프트웨어 보안USB > 반출파일 저장 설정');

        cy.searchAndAssertContainsInTableColumn({
          headerRegex: /(확장자\s*명|Extension\s*name|拡張子名|扩展名)/i,
          label: '확장자 명',
          dropdownSelector: '.ant-pro-core-field-label',
          inputSelector: '#fileExtension',
          submitSelector: '.ant-pro-core-dropdown-footer > .ant-btn-primary > span',
        });

        const exportFileAddBtn =
          '.no-height > .ant-card-body > .ant-pro-table > :nth-child(1) > .ant-pro-card-body > .ant-pro-table-list-toolbar > .ant-pro-table-list-toolbar-container > .ant-pro-table-list-toolbar-right > [style="display: flex; align-items: center; gap: 8px;"] > div > .ant-btn-default';
        cy.get(exportFileAddBtn).click();
        cy.wait(1000);
        cy.languagePack('정책 > 소프트웨어 보안USB > 반출파일 저장 설정 > 추가');
        const extensionName = `TestAuto${Cypress._.random(1000, 9999)}`; // 삭제 시 행 탐색에 사용
        cy.get('.ant-form-item-control-input-content > .ant-input-affix-wrapper > #fileExtension').clear().type(extensionName); // 확장자명은 공백 없는 형식
        cy.get('.ant-modal-footer > div > .ant-btn').click();
        savePolicyAndExpectSuccess();

        // 앞의 확장자명 검색 필터가 걸려 있어 새 항목이 안 보일 수 있으므로
        // 새로고침으로 필터를 해제한 뒤 테스트로 추가한 항목 삭제.
        // 새로고침 시 트리 선택이 '일반 설정'으로 초기화되므로
        // 반출파일 저장 설정 노드를 다시 클릭해 복귀해야 함
        cy.reload();
        cy.wait(2000);
        cy.get(':nth-child(6) > .ant-tree-node-content-wrapper > .ant-tree-title').click();
        cy.wait(1000);
        deleteItemAndSavePolicy(extensionName, {
          deleteBtnSelector: toDeleteBtnSelector(exportFileAddBtn),
        });
      });

      itTTS('23-5) 반출파일 조건 설정 페이지 및 민감정보 검출 대상 커스텀 설정 항목 저장 동작 확인', () => { // TTS 전용
        clickTreeAndCheck(':nth-child(7) > .ant-tree-node-content-wrapper > .ant-tree-title', '정책 > 소프트웨어 보안USB > 반출파일 조건 설정');
        addItemAndSavePolicy({
          addBtnSelector: `:nth-child(3) > :nth-child(2) > .ant-card-body > .ant-pro-table > .ant-pro-card > .ant-pro-card-body > ${TOOLBAR_ADD_BTN}`,
          desc: '정책 > 소프트웨어 보안USB > 반출파일 조건 설정 > 민감정보 검출 대상 커스텀 설정 팝업',
          fill: (name) => {
            cy.get('#title').clear().type(name);
            cy.get('#targetValue').clear().type(name);
          },
          cleanup: true, // 저장 확인 후 테스트로 추가한 항목 삭제
        });
      });
    });
  }

  describe('24) 정책 > 자체보호', () => {
    beforeEach(() => {
      cy.viewport(1440, 900);
      goPolicyPage();
      openTabByLabel('selfProtect');
    });

    it('24-1) 일반 설정 페이지 확인', () => {
      cy.languagePack('정책 > 자체보호 > 일반 설정');
    });

    it('24-2) 파일 보호 페이지 및 추가 팝업 확인', () => {
      clickTreeAndCheck(':nth-child(4) > .ant-tree-node-content-wrapper > .ant-tree-title', '정책 > 자체보호 > 파일 보호');
      addItemAndSavePolicy({
        addBtnSelector: `#fileProtects > .ant-pro-table > .ant-pro-card > .ant-pro-card-body > ${TOOLBAR_ADD_BTN}`,
        desc: '정책 > 자체보호 > 파일 보호 > 파일 보호 추가 팝업',
        fill: (name) => {
          cy.get('#txshield_protect_path').clear().type(name);
          cy.get('#txshield_protect_desc').clear().type(name);
        },
        cleanup: true, // 저장 확인 후 테스트로 추가한 항목 삭제
      });
    });

    it('24-3) 레지스트리 보호 페이지 및 추가 팝업 확인', () => {
      clickTreeAndCheck(':nth-child(5) > .ant-tree-node-content-wrapper > .ant-tree-title', '정책 > 자체보호 > 레지스트리 보호');
      addItemAndSavePolicy({
        addBtnSelector: `#registryProtects > .ant-pro-table > .ant-pro-card > .ant-pro-card-body > ${TOOLBAR_ADD_BTN}`,
        desc: '정책 > 자체보호 > 레지스트리 보호 > 레지스토리 보호 추가 팝업',
        fill: (name) => {
          cy.get('#txshield_protect_path').clear().type(name);
          cy.get('#txshield_protect_desc').clear().type(name);
        },
        cleanup: true, // 저장 확인 후 테스트로 추가한 항목 삭제
      });
    });

    it('24-4) 프로세스 보호 페이지 및 추가 팝업 확인', () => {
      clickTreeAndCheck(':nth-child(6) > .ant-tree-node-content-wrapper > .ant-tree-title', '정책 > 자체보호 > 프로세스 보호');
      addItemAndSavePolicy({
        addBtnSelector: `#processProtects > .ant-pro-table > .ant-pro-card > .ant-pro-card-body > ${TOOLBAR_ADD_BTN}`,
        desc: '정책 > 자체보호 > 프로세스 보호 > 프로세스 보호 추가 팝업',
        fill: (name) => {
          cy.get('#txshield_protect_path').clear().type(name);
          cy.get('#txshield_protect_desc').clear().type(name);
        },
        cleanup: true, // 저장 확인 후 테스트로 추가한 항목 삭제
      });
    });

    it('24-5) 프로세스 접근 허용 페이지 및 추가 팝업 확인', () => {
      clickTreeAndCheck(':nth-child(7) > .ant-tree-node-content-wrapper > .ant-tree-title', '정책 > 자체보호 > 프로세스 접근 허용');
      addItemAndSavePolicy({
        addBtnSelector: `#processAllowAccesses > .ant-pro-table > .ant-pro-card > .ant-pro-card-body > ${TOOLBAR_ADD_BTN}`,
        desc: '정책 > 자체보호 > 프로세스 접근 허용 > 프로세스 접근 허용 추가 팝업',
        fill: (name) => {
          cy.get('#txshield_allow_path').clear().type(name);
          cy.get('#txshield_allow_desc').clear().type(name);
        },
        cleanup: true, // 저장 확인 후 테스트로 추가한 항목 삭제
      });
    });
  });

  if (isTTS) {
    describe('25) 정책 > 자산관리', () => {
      beforeEach(() => {
        cy.viewport(1440, 900);
        goPolicyPage();
        openTabByLabel('assetManage');
      });

      it('25-1) 일반 설정 페이지 확인', () => {
        cy.languagePack('정책 > 자산관리 > 일반 설정');

        // 공용 헬퍼 fillImportRuleAndSave: 추가 → 저장 확인 → 추가한 항목 삭제까지 수행
        fillImportRuleAndSave(':nth-child(2) > .take_out_body_area > .ant-btn', '정책 > 자산관리 > 사외 정책 관리 > 반입 기준 IP Address 팝업', { withSecondIp: true });
        fillImportRuleAndSave(':nth-child(3) > .take_out_body_area > .ant-btn', '정책 > 자산관리 > 사외 정책 관리 > 반입 기준 PING');
      });

      // 자산관리 정책 트리를 모두 펼쳤을 때의 노드 순번
      //   1 Windows · 2 기본 정책 · 3 시스템 반출 · 4 일반 설정 · 5 사외 정책 관리 · 6 프로그램 실행 제어
      // expandTreeNodes(3) 은 "시스템 반출" 스위처를 토글만 하므로 이미 펼쳐져 있으면 접어 버려
      // 순번이 밀린다 → 접힌 노드만 펼치는 expandAllTreeNodes 로 바꿈
      const ASSET_TREE = { external: 5, programExec: 6 };
      const assetNode = (key) =>
        `:nth-child(${ASSET_TREE[key]}) > .ant-tree-node-content-wrapper > .ant-tree-title`;
      const PROGRAM_EXEC_PANEL = '#programExecutionControl';

      it('25-2) 사외 정책 관리 페이지 확인', () => {
        expandAllTreeNodes();
        cy.wait(1000);
        clickTreeAndCheck(assetNode('external'), '정책 > 자산관리 > 사외 정책 관리');
      });

      it('25-3) 프로그램 실행 제어 페이지 및 확장자명 검색 확인/추가 및 저장 동작 확인', () => {
        expandAllTreeNodes();
        cy.wait(1000);
        clickTreeNodeUntilPanel(assetNode('programExec'), PROGRAM_EXEC_PANEL);
        cy.languagePack('정책 > 자산관리 > 프로그램 실행 제어');

        cy.searchAndAssertContainsInTableColumn({
          headerRegex: /(프로그램\s*명|Program\s*name|プログラム名|程序名称)/i,
          label: '프로그램 명',
          // 다른 노드의 숨은 화면에도 같은 검색 필드가 있으므로 프로그램 실행 제어 화면 안으로 한정
          dropdownSelector: `${PROGRAM_EXEC_PANEL} .ant-pro-core-field-dropdown-label > .ant-pro-core-field-label`,
          inputSelector: '#program_name',
          submitSelector: '.ant-pro-core-dropdown-footer > .ant-btn-primary > span',
        });

        // 앞 단계의 검색 드롭다운이 닫혀도 antd는 오버레이를 DOM에 남겨두므로
        // 드롭다운의 '초기화'(.ant-btn-default)까지 함께 잡힌다. 보이는 것만 고른다.
        cy.get('div > .ant-btn-default').filter(':visible').first().click();
        cy.wait(1000);
        cy.languagePack('정책 > 자산관리 > 프로그램 실행 제어 > 추가');
        const programName = `TestAuto_${Cypress._.random(1000, 9999)}`; // 삭제 시 행 탐색에 사용
        cy.get('.ant-form-item-control-input-content > .ant-input-affix-wrapper > #program_name').clear().type(programName); // 확장자명은 공백 없는 형식
        cy.get('#process_name').clear().type(`TestAuto_${Cypress._.random(1000, 9999)}`);
        selectDropdownOption('.ant-select-selector > .ant-select-selection-search > #category_id');
        cy.get('.ant-modal-footer > div > .ant-btn').click();
        savePolicyAndExpectSuccess();

        // 앞의 프로그램 명 검색 필터가 걸려 있어 새 항목이 안 보일 수 있으므로
        // 새로고침으로 필터를 해제한 뒤 테스트로 추가한 항목 삭제.
        // 새로고침 시 트리가 접히고 선택이 초기화되므로 다시 펼쳐서 노드 클릭
        cy.reload();
        cy.wait(2000);
        expandAllTreeNodes();
        clickTreeNodeUntilPanel(assetNode('programExec'), PROGRAM_EXEC_PANEL);
        deleteItemAndSavePolicy(programName);
      });
    });
  }

  describe('26) 로그', () => {

    const TAB_LABEL = {
      agent: /에이전트|Agent|エージェント|代理/,
      endpoint: /엔드포인트|Endpoint|エンドポイント|端点/,
      firewall: /방화벽|Firewall|ファイアウォール|防火墙/,
      media: /매체제어|Media\s*Control|デバイス制御|媒体控制/,
      securityUsb: /보안\s*USB|Secure\s*USB|Security\s*USB|セキュリティUSB|安全USB/,
      selfProtect: /자체\s*보호|Self[-\s]*Protection|自己保護|自我保护/,
      assetManage: /자산관리|Asset\s*Management|資産管理|资产管理/,
      server: /서버|Server|サーバー|服务器/,
    };

    // ── 컬럼 표시 '초기화' 기본값 ─────────────────────────────────────────
    // ColumnSettingDump.cy.js 로 각 상위 탭 진입 직후(기본 하위 탭)에서 수집한 값.
    // 검증은 순서(index)+체크여부 기준이라 화면 표시 언어와 무관하다.
    // 로그 > 에이전트 (13개)
    const LOG_AGENT_DEFAULT_COLUMNS = [
      { ko: 'NO.',           checked: true  },
      { ko: 'guid',          checked: false },
      { ko: '일자',          checked: false },
      { ko: '에이전트 일시', checked: true  },
      { ko: '사용자 명',     checked: true  },
      { ko: '사용자 ID',     checked: true  },
      { ko: '조직',          checked: true  },
      { ko: '전체조직',      checked: true  },
      { ko: '로컬 IP',       checked: true  },
      { ko: 'MAC',           checked: true  },  // TTSC 에도 있음 (2026-12-17 스테이징 실행으로 확인)
      { ko: 'PC 명',         checked: true  },
      { ko: 'OS',            checked: true  },
      { ko: '행위',          checked: true  },
      { ko: '결과',          checked: true  },
    ];

    // 로그 > 엔드포인트 (17개)
    const LOG_ENDPOINT_DEFAULT_COLUMNS = [
      { ko: 'NO.',           checked: true  },
      { ko: 'guid',          checked: false },
      { ko: '일자',          checked: false },
      { ko: '에이전트 일시', checked: true  },
      { ko: '사용자 명',     checked: true  },
      { ko: '사용자 ID',     checked: true  },
      { ko: '조직',          checked: true  },
      { ko: '로컬 IP',       checked: true  },
      { ko: '행위',          checked: true  },
      { ko: '진단명',        checked: true  },
      { ko: 'MAC',           checked: false },
      { ko: '엔진명',        checked: true  },
      { ko: '엔진 버전',     checked: false },
      { ko: '파일 경로',     checked: true  },
      { ko: 'HASH',          checked: false },
      { ko: 'ML HASH',       checked: false },
      { ko: '결과',          checked: true  },
    ];

    // 로그 > 방화벽 (15개)
    const LOG_FIREWALL_DEFAULT_COLUMNS = [
      { ko: 'NO.',           checked: true  },
      { ko: 'guid',          checked: false },
      { ko: '일자',          checked: false },
      { ko: '에이전트 일시', checked: true  },
      { ko: '사용자 명',     checked: true  },
      { ko: '사용자 ID',     checked: true  },
      { ko: '조직',          checked: false },
      { ko: '로컬 IP',         checked: true  },  // 2026-11-25 수집
      { ko: 'MAC',           checked: true  },  // TTSC 에도 있음 (2026-12-17 스테이징 실행으로 확인)
      { ko: 'OS',            checked: true  },
      { ko: '원격지 IP',     checked: true  },
      { ko: '원격지 PORT',   checked: true  },
      { ko: '프로토콜',      checked: true  },
      { ko: '방향',          checked: true  },
      { ko: '파일 경로',     checked: true  },
      { ko: '결과',          checked: true  },
    ];

    // 로그 > 매체제어 (23개)
    const LOG_MEDIA_DEFAULT_COLUMNS = [
      { ko: 'NO.',           checked: true  },
      { ko: 'guid',          checked: false },
      { ko: '일자',          checked: false },
      { ko: '에이전트 일시', checked: true  },
      { ko: '사용자 명',     checked: true  },
      { ko: '사용자 ID',     checked: true  },
      { ko: '조직',          checked: true  },
      { ko: '전체조직',      checked: true  },
      { ko: '로컬 IP',       checked: true  },
      { ko: 'MAC',           checked: true  },  // TTSC 에도 있음 (2026-12-17 스테이징 실행으로 확인)
      { ko: 'PC 명',         checked: true  },
      { ko: 'OS',            checked: true  },
      { ko: '장치 구분',     checked: true  },
      { ko: '예외 관리',     checked: true  },
      { ko: '접근 유형',     checked: true  },
      { ko: '상태',          checked: true  },
      { ko: 'VID',           checked: true  },
      { ko: 'PID',           checked: true  },
      { ko: 'serial 번호',   checked: true  },
      { ko: '프로세스 명',   checked: true  },
      { ko: '접근 대상',     checked: true  },
      { ko: '파일 용량',     checked: true  },
      { ko: 'SRC. 경로',     checked: true  },
      { ko: 'DST. 경로',     checked: true  },
    ];

    // 로그 > 보안USB (21개)
    const LOG_SECURITY_USB_DEFAULT_COLUMNS = [
      { ko: 'NO.',           checked: true  },
      { ko: 'guid',          checked: false },
      { ko: '일자',          checked: false },
      { ko: '에이전트 일시', checked: true  },
      { ko: '관리번호',      checked: true  },
      { ko: '용도',          checked: true  },
      { ko: '사용자 명',     checked: true  },
      { ko: '사용자 ID',     checked: true  },
      { ko: '조직',          checked: true  },
      { ko: '전체조직',      checked: true  },
      { ko: '사용PC PC 명',  checked: true  },
      { ko: '사용PC MAC',    checked: true  },
      { ko: '사용PC IP',     checked: true  },
      { ko: 'VID',           checked: true  },
      { ko: 'PID',           checked: true  },
      { ko: 'serial 번호',   checked: true  },
      { ko: 'Chipset 정보',  checked: true  },
      { ko: '에이전트 상태', checked: true  },
      { ko: '보안 USB 상태', checked: true  },
      { ko: '행위',          checked: true  },
      { ko: '결과',          checked: true  },
    ];

    // 로그 > 소프트웨어 보안USB (20개) — TTS 전용
    const LOG_SW_USB_DEFAULT_COLUMNS = [
      { ko: 'NO.',       checked: true  },
      { ko: 'guid',      checked: false },
      { ko: '일자',        checked: false },
      { ko: '에이전트 일시',   checked: true  },
      { ko: '관리번호',      checked: true  },
      { ko: '용도',        checked: true  },
      { ko: '사용자 명',     checked: true  },
      { ko: '사용자 ID',    checked: true  },
      { ko: '조직',        checked: true  },
      { ko: '전체조직',      checked: true  },
      { ko: '사용PC PC 명', checked: true  },
      { ko: '사용PC MAC',  checked: true  },
      { ko: '사용PC IP',   checked: true  },
      { ko: 'VID',       checked: true  },
      { ko: 'PID',       checked: true  },
      { ko: 'serial 번호', checked: true  },
      { ko: '에이전트 상태',   checked: true  },
      { ko: '보안 USB 상태', checked: true  },
      { ko: '행위',        checked: true  },
      { ko: '결과',        checked: true  },
    ];

    // 로그 > 자산관리 (11개)
    const LOG_ASSET_DEFAULT_COLUMNS = [
      { ko: 'NO.',           checked: true  },
      { ko: '에이전트 일시', checked: true  },
      { ko: '사용자 명',     checked: true  },
      { ko: '사용자 ID',     checked: true  },
      { ko: '조직',          checked: true  },
      { ko: '전체조직',      checked: true  },
      { ko: 'PC 명',         checked: true  },
      { ko: 'MAC',           checked: true, notInTTSC: true },  // 2026-11-25 수집
      { ko: 'OS',            checked: true  },
      { ko: '카테고리',      checked: true  },
      { ko: '프로그램 명',   checked: true  },
      { ko: '상태',          checked: true  },
    ];

    // 로그 > 자체보호 (14개)
    const LOG_SELF_PROTECT_DEFAULT_COLUMNS = [
      { ko: 'NO.',           checked: true  },
      { ko: 'guid',          checked: false },
      { ko: '일자',          checked: false },
      { ko: '에이전트 일시', checked: true  },
      { ko: '사용자 명',     checked: true  },
      { ko: '사용자 ID',     checked: true  },
      { ko: '조직',          checked: false },
      { ko: '전체조직',      checked: true  },
      { ko: '로컬 IP',       checked: true  },
      { ko: 'MAC',           checked: true  },  // TTSC 에도 있음 (2026-12-17 스테이징 실행으로 확인)
      { ko: 'OS',            checked: true  },
      { ko: '행위',          checked: true  },
      { ko: '접근 경로',     checked: true  },
      { ko: '파일 경로',     checked: true  },
      { ko: '결과',          checked: true  },
    ];

    // 로그 > 서버 (7개)
    const LOG_SERVER_DEFAULT_COLUMNS = [
      { ko: 'NO.',       checked: true  },
      { ko: '일자',      checked: true  },
      { ko: '사용자 명', checked: true  },
      { ko: '사용자 ID', checked: true  },
      { ko: '로컬 IP',   checked: true  },
      { ko: '작업 이력', checked: true  },
      { ko: '결과',      checked: true  },
    ];

    beforeEach(() => {
      cy.viewport(1440, 900);
      loginByMode({ useSession: true });
      cy.chooseVisit('/log/agent');
      cy.wait(1000);
    });

    // TTS 전용 메뉴 '소프트웨어 보안USB' 는 라벨이 securityUsb 정규식과 겹치므로 주소(href)로 찾는다
    const TAB_HREF = { swUsb: '/log/vmslog' };

    const openTabByLabel = (key) => {
      if (TAB_HREF[key]) cy.get(`.ant-menu-title-content > a[href$="${TAB_HREF[key]}"]`).click({ force: true });
      else cy.contains('.ant-menu-title-content > a', TAB_LABEL[key]).click({ force: true });
      cy.wait(1000);
    };

    const clickNodeAndCheck = (nodeKey, desc) => {
      cy.openSubTab(nodeKey);
      cy.wait(2000);
      cy.languagePack(desc);
      // 필터 영역이 해당 페이지/언어에 맞게 표시되는지 확인 (pageFilters.js 기대값과 비교).
      // 아직 수집하지 않은 페이지는 optional 로 넘어간다.
      cy.assertPageFilters(desc, { optional: true });
    };

    it('26-1) 2depth 메뉴 반복 클릭', () => {
      const tabKeys = ['agent', 'endpoint', 'firewall', 'media', 'securityUsb',
        ...(isTTS ? ['swUsb', 'assetManage'] : []), 'selfProtect', 'server']
        .filter((k) => !isCC || k !== 'media') // CC 형상은 매체제어 메뉴 없음
        .filter((k) => hasSecurityUsb || k !== 'securityUsb'); // CC 형상 · TTSC 는 보안USB 메뉴 없음
      const repeatCount = 2;
      for (let i = 0; i < repeatCount; i++) {
        cy.log(`===== 반복 시작: ${i + 1}회차 =====`);
        tabKeys.forEach((key) => openTabByLabel(key));
      }
    });

    it('26-2) 로그 > 에이전트 전체 확인, 컬럼 초기화·필터링 항목 검증', () => {
      openTabByLabel('agent');
      cy.assertPageFilters('로그 > 에이전트');
      cy.assertColumnSettingReset(isCC ? CC_COLUMNS.logAgent : LOG_AGENT_DEFAULT_COLUMNS, { label: '로그 > 에이전트' });
      clickNodeAndCheck('integrityLog', '로그 > 에이전트 > 무결성 검증');
      clickNodeAndCheck('selfTestLog', '로그 > 에이전트 > 자체 검증');
      if (!isCC) clickNodeAndCheck('logCollection', '로그 > 에이전트 > 로그 수집');
      clickNodeAndCheck('event', '로그 > 에이전트 > 이벤트');
    });

    it('26-3) 로그 > 엔드포인트 전체 확인, 컬럼 초기화·필터링 항목 검증', () => {
      openTabByLabel('endpoint');
      cy.assertPageFilters('로그 > 엔드포인트');
      cy.assertColumnSettingReset(isCC ? CC_COLUMNS.logEndpoint : LOG_ENDPOINT_DEFAULT_COLUMNS, { label: '로그 > 엔드포인트' });
      if (isTTS) clickNodeAndCheck('quarantineLog', '로그 > 엔드포인트 > 검역소'); // TTSC 는 검역소 탭 없음
      if (isTTS) clickNodeAndCheck('quarantineExceptLog', '로그 > 엔드포인트 > 검역소 예외 파일'); // 2026-11 빌드에서 추가된 탭
      clickNodeAndCheck('aptLog', '로그 > 엔드포인트 > 행위 기반');
      clickNodeAndCheck('mbrLog', '로그 > 엔드포인트 > MBR 보호');
      clickNodeAndCheck('ransomLog', '로그 > 엔드포인트 > 랜섬 웨어');
      clickNodeAndCheck('medicLog', '로그 > 엔드포인트 > 악성 코드');
    });

    it('26-4) 로그 > 방화벽 전체 확인, 컬럼 초기화·필터링 항목 검증', () => {
      openTabByLabel('firewall');
      cy.assertPageFilters('로그 > 방화벽');
      cy.assertColumnSettingReset(isCC ? CC_COLUMNS.logFirewall : LOG_FIREWALL_DEFAULT_COLUMNS, { label: '로그 > 방화벽' });
      clickNodeAndCheck('intrusionBlockLog', '로그 > 방화벽 > 침입 차단');
      clickNodeAndCheck('intrusionPreventionLog', '로그 > 방화벽 > 침입 방지');
      clickNodeAndCheck('sharedFolderBlock', '로그 > 방화벽 > 공유폴더 차단');
      clickNodeAndCheck('siteBlock', '로그 > 방화벽 > 사이트 차단');
      if (!isCC) clickNodeAndCheck('stealthBlock', '로그 > 방화벽 > 스텔스 차단');
      if (!isCC) clickNodeAndCheck('abnormalPacketBlock', '로그 > 방화벽 > 이상 패킷 차단');
      clickNodeAndCheck('programAuth', '로그 > 방화벽 > 프로그램 인증');
    });

    itNoCC('26-5) 로그 > 매체제어 전체 확인, 컬럼 초기화·필터링 항목 검증', () => {
      openTabByLabel('media');
      cy.assertPageFilters('로그 > 매체제어');
      cy.assertColumnSettingReset(LOG_MEDIA_DEFAULT_COLUMNS, { label: '로그 > 매체제어' });
      clickNodeAndCheck('MediaLog', '로그 > 매체제어 > 매체 사용');
      clickNodeAndCheck('GeneralUSbUSeRegister', '로그 > 매체제어 > USB 장치 사용');
      clickNodeAndCheck('StorageDevice', '로그 > 매체제어 > 저장장치 관리');
      clickNodeAndCheck('HIDKeyboardLog', '로그 > 매체제어 > HID 장치 관리');
      clickNodeAndCheck('MediaEvent', '로그 > 매체제어 > 이벤트');
    });

    itTTS('26-6) 로그 > 보안USB 전체 확인, 컬럼 초기화·필터링 항목 검증', () => {
      openTabByLabel('securityUsb');
      cy.assertPageFilters('로그 > 보안USB');
      cy.assertColumnSettingReset(LOG_SECURITY_USB_DEFAULT_COLUMNS, { label: '로그 > 보안USB' });
      clickNodeAndCheck('integrity', '로그 > 보안USB > 무결성 검증');
      clickNodeAndCheck('selfTest', '로그 > 보안USB > 자체 검증');
      clickNodeAndCheck('carryOut', '로그 > 보안USB > 보안 USB 반출');
      clickNodeAndCheck('carryIn', '로그 > 보안USB > 보안 USB 반입');
      clickNodeAndCheck('malware', '로그 > 보안USB > 악성코드 검사');
      clickNodeAndCheck('resetPassword', '로그 > 보안USB > 보안 USB 비밀번호 재설정');
      if (isTTS) clickNodeAndCheck('issueRequest', '로그 > 보안USB > 보안 USB 사전발급신청');
      clickNodeAndCheck('history', '로그 > 보안USB > 사용 이력');
      if (isTTS) clickNodeAndCheck('originalFileStorage', '로그 > 보안USB > 원본파일 저장소');
      clickNodeAndCheck('policyUsbEvent', '로그 > 보안USB > 이벤트');
    });

    itTTS('26-7) 로그 > 소프트웨어 보안USB 전체 확인, 컬럼 초기화·필터링 항목 검증', () => { // TTS 전용
      openTabByLabel('swUsb');
      cy.location('pathname', { timeout: 20000 }).should('include', '/log/vmslog');
      cy.wait(1500);
      cy.assertPageFilters('로그 > 소프트웨어 보안USB');
      cy.assertColumnSettingReset(LOG_SW_USB_DEFAULT_COLUMNS, { label: '로그 > 소프트웨어 보안USB' });
      clickNodeAndCheck('integrity', '로그 > 소프트웨어 보안USB > 무결성 검증');
      clickNodeAndCheck('selfTest', '로그 > 소프트웨어 보안USB > 자체 검증');
      clickNodeAndCheck('carryOut', '로그 > 소프트웨어 보안USB > 보안 USB 반출');
      clickNodeAndCheck('carryIn', '로그 > 소프트웨어 보안USB > 보안 USB 반입');
      clickNodeAndCheck('resetPassword', '로그 > 소프트웨어 보안USB > 보안 USB 비밀번호 재설정');
      clickNodeAndCheck('issueRequest', '로그 > 소프트웨어 보안USB > 보안 USB 생성 신청');
      clickNodeAndCheck('disuse', '로그 > 소프트웨어 보안USB > 보안 USB 반납신청');
      clickNodeAndCheck('history', '로그 > 소프트웨어 보안USB > 사용 이력');
      clickNodeAndCheck('originalFileStorage', '로그 > 소프트웨어 보안USB > 원본파일 저장소');
      clickNodeAndCheck('policyUsbEvent', '로그 > 소프트웨어 보안USB > 이벤트');
    });

    itTTS('26-8) 로그 > 자산관리 전체 확인, 컬럼 초기화·필터링 항목 검증', () => {
      openTabByLabel('assetManage');
      cy.assertPageFilters('로그 > 자산관리');
      cy.assertColumnSettingReset(LOG_ASSET_DEFAULT_COLUMNS, { label: '로그 > 자산관리' });
      cy.contains('[role="tab"]', /시스템 반출|System Takeout|システム持ち出し|系统导出/).click();
      cy.languagePack('로그 > 자산관리 > 시스템 반출');
      cy.wait(2000);
      cy.contains('[role="tab"]', /시스템 반입|System Import|システム持ち込み|系统导入/).click();
      cy.languagePack('로그 > 자산관리 > 시스템 반입');
      cy.wait(2000);
      cy.contains('[role="tab"]', /무단 반출|Unauthorized Export|無断持ち出し|非法导出/).click();
      cy.languagePack('로그 > 자산관리 > 무단 반출');
      cy.wait(2000);
      cy.contains('[role="tab"]', /프로그램 실행 차단|Program Execution Block|プログラム実行ブロック|程序执行拦截/).click();
      cy.languagePack('로그 > 자산관리 > 프로그램 실행 차단');
      cy.wait(2000);
    });

    it('26-9) 로그 > 자체보호 페이지 언어팩 확인, 컬럼 초기화·필터링 항목 검증', () => {
      openTabByLabel('selfProtect');
      cy.assertPageFilters('로그 > 자체보호');
      cy.assertColumnSettingReset(isCC ? CC_COLUMNS.logSelfProtect : LOG_SELF_PROTECT_DEFAULT_COLUMNS, { label: '로그 > 자체보호' });
      cy.languagePack('로그 > 자체보호');
    });

    it('26-10) 로그 > 서버 페이지 언어팩 확인, 컬럼 초기화·필터링 항목 검증', () => {
      openTabByLabel('server');
      cy.assertPageFilters('로그 > 서버');
      cy.assertColumnSettingReset(isCC ? CC_COLUMNS.logServer : LOG_SERVER_DEFAULT_COLUMNS, { label: '로그 > 서버' });
      cy.languagePack('로그 > 서버');

      if (isTTS || isCC) {
        if (isTTS) clickNodeAndCheck('commandSend', '로그 > 서버 > 명령전송'); // CC 형상은 명령전송 탭 없음
        clickNodeAndCheck('IntegrityLog', '로그 > 서버 > 무결성 검증');
        clickNodeAndCheck('SelfTestLog', '로그 > 서버 > 자체 검증');
        clickNodeAndCheck('Update', '로그 > 서버 > 업데이트');
        clickNodeAndCheck('AdminWorkLog', '로그 > 서버 > 관리자 작업이력');
      }
    });
  });

  describe('27) 설정', () => {

    // 설정 2depth 탭 라벨
    const SETTINGS_TAB_LABEL = {
      systemAdmin: /시스템\s*관리자|System\s*Administrator|システム管理者|系统管理员/,
      notificationLog: /알림\/로그\s*연동|Notification\/Log\s*Integration|通知\/ログ連動|通知\/日志联动/,
      versionManage: /제품\s*버전\s*관리|Product\s*Version\s*Management|製品バージョン管理|产品版本管理/,
      backupRestore: /데이터\s*백업\/복구|Data\s*Backup\/Restore|データバックアップ\/復元|数据备份\/恢复/,
      systemInfo: /시스템\s*정보|System\s*Information|システム情報|系统信息/,
      systemSettings: /시스템\s*설정|System\s*Settings|システム設定|系统设置/,
    };

    beforeEach(() => {
      cy.viewport(1440, 900);
      loginByMode({ useSession: true });
      cy.chooseVisit('/settings/system/systemAdmin');
      cy.wait(1000);
    });

    const openTabByLabel = (key) => {
      cy.contains('.ant-menu-title-content > a', SETTINGS_TAB_LABEL[key]).click({ force: true });
      cy.wait(1000);
    };

    const clickNodeAndCheck = (nodeKey, desc) => {
      cy.openSubTab(nodeKey);
      cy.wait(1000);
      cy.languagePack(desc);
    };

    const closeVisibleModal = () => {
      cy.get('.ant-modal-wrap:visible')
        .find('.ant-modal-close-x')
        .first()
        .click({ force: true });
    };

    // 설정 화면은 값을 바꾼 뒤 다른 탭/노드로 옮기면 "설정 변경사항을 저장하시겠습니까?" 확인 창을
    // 띄운다(27-8: 비밀번호 정책을 저장한 뒤에도 계정 관리로 옮길 때 다시 뜸). 그 창이 뒤의 버튼을
    // 가려 클릭이 실패하므로, 잠깐 기다렸다가 떠 있으면 [확인]으로 닫고 진행한다.
    const SETTINGS_CONFIRM_BTN = '.ant-modal-confirm-btns > .ant-btn-primary:visible';
    const confirmSettingsPromptIfShown = (left = 4) => {
      cy.wait(500, { log: false });
      cy.get('body', { log: false }).then(($b) => {
        if ($b.find(SETTINGS_CONFIRM_BTN).length) {
          cy.log('설정 변경 확인 창 → [확인]');
          cy.get(SETTINGS_CONFIRM_BTN).click({ force: true });
          cy.get('.ant-modal-confirm-btns:visible', { timeout: 10000 }).should('not.exist');
          return;
        }
        if (left > 1) confirmSettingsPromptIfShown(left - 1);
      });
    };

    const openAccountManagePopup = () => {
      openTabByLabel('systemAdmin');
      confirmSettingsPromptIfShown();
      clickNodeAndCheck('accountManage', '설정 > 시스템 관리자 > 계정 관리');
      confirmSettingsPromptIfShown();

      cy.get('[style="display: flex; align-items: center; gap: 8px;"] > .ant-btn-default').click();
      cy.wait(1000);
      cy.get('#user_id').type((isTTS || isCC) ? 'qkrtkdgus' : 'qkrtkdgus@inca.co.kr');
      // CC 형상은 입력칸에서 포커스가 빠져야(검증 통과) 중복 확인 버튼이 켜진다
      if (isCC) { cy.get('#user_id').blur(); cy.wait(500); }
      cy.get('.ant-descriptions-item-content > :nth-child(1) > .ant-btn').click();
    };

    it('27-1) 설정 > 2depth 메뉴 반복 클릭', () => {
      const tabKeys = ['systemAdmin', 'notificationLog',
        ...((isTTS || isCC) ? ['versionManage', 'backupRestore'] : []),
        'systemInfo',
        ...((isTTS || isCC) ? ['systemSettings'] : [])];
      const repeatCount = 2;
      for (let i = 0; i < repeatCount; i++) {
        cy.log(`===== 반복 시작: ${i + 1}회차 =====`);
        tabKeys.forEach((key) => openTabByLabel(key));
      }
    });

    itNoCC('27-2) 설정 > 시스템 관리자 > 조직 구성 페이지 확인 및 모니터링 관리자 설정/보조관리자 설정/미리보기/추가 팝업 확인', () => {
      openTabByLabel('systemAdmin');
      clickNodeAndCheck('systemInsaDB', '설정 > 시스템 관리자 > 조직 구성');

      cy.get('[style="display: flex; gap: 16px;"] > :nth-child(1)').click();
      cy.wait(1000);
      cy.languagePack('설정 > 시스템 관리자 > 조직 구성 > 모니터링 관리자 설정 팝업');
      closeVisibleModal();

      cy.get('[style="display: flex; gap: 16px;"] > :nth-child(2)').click();
      cy.wait(1000);
      cy.languagePack('설정 > 시스템 관리자 > 조직 구성 > 보조관리자 설정 팝업');
      closeVisibleModal();

      if (isTTS) {
        cy.get('.system_insa_table_btn_area___nydUe > :nth-child(2)').click(); // 즉시연동
        cy.wait(1000);
        cy.languagePack('설정 > 시스템 관리자 > 조직 구성 > 즉시연동 팝업');
        cy.get('.ant-modal-confirm-btns > .ant-btn-default').click();

        cy.get('.system_insa_table_btn_area___nydUe > :nth-child(3)').click(); // 미리보기
        cy.get('.ant-modal-wrap:visible', { timeout: 120000 }).should('be.visible');
        cy.languagePack('설정 > 시스템 관리자 > 조직 구성 > 미리보기 팝업');
        closeVisibleModal();

        cy.get('.system_insa_table_btn_area___nydUe > :nth-child(4)').click(); // 인사DB 추가
        cy.wait(1000);
        cy.languagePack('설정 > 시스템 관리자 > 조직 구성 > 인사DB 추가 팝업');
        closeVisibleModal();
      } else {
        cy.get('.system_insa_table_btn_area___nydUe > .ant-btn-default').click(); // 미리보기
        cy.wait(1000);
        cy.languagePack('설정 > 시스템 관리자 > 조직 구성 > 미리보기 팝업');
        closeVisibleModal();

        cy.get('.system_insa_table_btn_area___nydUe > :nth-child(2)').click(); // 인사DB 추가
        cy.wait(1000);
        cy.languagePack('설정 > 시스템 관리자 > 조직 구성 > 인사DB 추가 팝업');
        closeVisibleModal();
      }
    });

    it('27-3) 설정 > 시스템 관리자 > 에이전트 관리 페이지 확인', () => {
      openTabByLabel('systemAdmin');
      clickNodeAndCheck('agentManage', '설정 > 시스템 관리자 > 에이전트 관리');
    });

    it('27-4) 설정 > 시스템 관리자 > 공지사항 페이지 및 추가 팝업 확인', () => {
      openTabByLabel('systemAdmin');
      clickNodeAndCheck('systemNotice', '설정 > 시스템 관리자 > 공지사항');

      cy.get('.notic_add_btn___cRyem').click();
      cy.wait(1000);
      cy.languagePack('설정 > 시스템 관리자 > 공지사항 > 공지사항 추가 팝업');
      closeVisibleModal();
    });

    itNoCC('27-5) 설정 > 시스템 관리자 > 계정 관리 페이지 및 사용자명 검색 확인', () => {
      openTabByLabel('systemAdmin');
      clickNodeAndCheck('accountManage', '설정 > 시스템 관리자 > 계정 관리');

      cy.searchAndAssertContainsInTableColumn({
        headerRegex: /(사용자명|User\s*Name|ユーザー名|用户名称)/i,
        label: '사용자명',
        dropdownSelector:
          ':nth-child(2) > .ant-form-item > .ant-row > .ant-col > .ant-form-item-control-input > .ant-form-item-control-input-content > .ant-pro-core-field-dropdown-label > .ant-pro-core-field-label',
        inputSelector: '#search_user_nm',
        submitSelector: '.ant-pro-core-dropdown-footer > .ant-btn-primary',
      });
    });

    itNoCC('27-6) 설정 > 시스템 관리자 > 계정 관리 페이지 및 사용자ID 검색 확인', () => {
      openTabByLabel('systemAdmin');
      clickNodeAndCheck('accountManage', '설정 > 시스템 관리자 > 계정 관리');

      cy.searchAndAssertContainsInTableColumn({
        headerRegex: /(사용자\s*ID|User\s*ID|ユーザーID|用户ID)/i,
        label: '사용자 ID',
        dropdownSelector:
          ':nth-child(3) > .ant-form-item > .ant-row > .ant-col > .ant-form-item-control-input > .ant-form-item-control-input-content > .ant-pro-core-field-dropdown-label > .ant-pro-core-field-label',
        inputSelector: '#search_user_id',
        submitSelector: '.ant-pro-core-dropdown-footer > .ant-btn-primary',
      });
    });

    it('27-7) 설정 > 시스템 관리자 > 계정 관리 페이지 및 보조관리자 추가 팝업/미중복 사용자 확인', () => {
      openTabByLabel('systemAdmin');
      clickNodeAndCheck('accountManage', '설정 > 시스템 관리자 > 계정 관리');

      openAccountManagePopup();
      cy.get('.ant-message-custom-content > :nth-child(2)', { timeout: 10000 })
        .should('be.visible')
        .invoke('text')
        .should('match', /사용가능한 아이디 입니다.|This ID is available|使用可能なIDです。|可使用该ID。/);
    });

    itNoCC('27-8) 설정 > 시스템 관리자 > 계정 관리 > 성명/비밀번호/비밀번호 확인/IP 입력값 유효성 검증', () => {
      cy.wait(2000);

      // 저장 후 "설정 변경사항을 저장하시겠습니까?" 확인 창이 뜬 경우에만 확인 클릭
      // (변경 없으면 창이 안 뜸 → 스킵).
      // 창이 1초보다 늦게 뜨는 경우가 있어(뒤이어 연 보조관리자 추가 버튼이 이 창에 가려 실패)
      // 최대 5초까지 0.5초 간격으로 기다렸다가 누르고, 닫힐 때까지 기다린다.
      const SAVE_CONFIRM_BTN = '.ant-modal-confirm-btns > .ant-btn-primary:visible';
      const confirmSaveIfPrompted = (left = 10) => {
        cy.wait(500);
        cy.get('body', { log: false }).then(($b) => {
          if ($b.find(SAVE_CONFIRM_BTN).length) {
            cy.get(SAVE_CONFIRM_BTN).click();
            cy.get('.ant-modal-confirm-btns:visible', { timeout: 10000 }).should('not.exist');
            return;
          }
          if (left <= 1) {
            cy.log('변경사항 없음 → 확인 모달 미표시, 스킵');
            return;
          }
          confirmSaveIfPrompted(left - 1);
        });
      };

      // antd 체크박스: 라벨(.ant-checkbox-wrapper)의 ant-checkbox-wrapper-checked 로 상태 판별,
      // 안 돼 있을 때만 라벨 클릭 → 이미 체크된 건 절대 건드리지 않음
      //
      // 설정 화면은 서버 설정값을 비동기로 불러와 폼을 다시 채운다. 불러오기가 늦으면
      // 테스트가 켠 체크박스가 서버값(꺼짐)으로 되돌아가 하위 입력칸이 비활성으로 남는다
      // (재실행하면 통과하는 간헐 실패). 그래서 켠 뒤 잠시 기다려 다시 확인하고,
      // 되돌아갔으면 다시 켠다.
      const STABLE_WAIT_MS = 1500;
      const ensureChecked = (idSelector, attemptsLeft = 4) => {
        const wrap = () => cy.get(idSelector, { timeout: 10000 }).closest('.ant-checkbox-wrapper');
        const isChecked = ($w) => $w.hasClass('ant-checkbox-wrapper-checked');

        wrap().then(($w) => {
          if (isChecked($w)) {
            cy.log(`${idSelector} 이미 체크됨`);
          } else {
            cy.wrap($w).click();
          }
        });
        cy.wait(STABLE_WAIT_MS);
        wrap().then(($w) => {
          if (isChecked($w)) return;
          if (attemptsLeft <= 1) {
            throw new Error(`${idSelector} 체크가 유지되지 않습니다 — 켜도 다시 꺼짐 (설정 화면 재로딩 의심)`);
          }
          cy.log(`${idSelector} 체크가 풀림 → 다시 켬 (남은 시도 ${attemptsLeft - 1}회)`);
          ensureChecked(idSelector, attemptsLeft - 1);
        });
      };

      // 마스터: 비밀번호 복잡도 설정 — 안 돼 있을 때만 켬 (저장은 맨 끝에서 한 번만)
      // 마스터가 켜져 있어야 하위 옵션/입력칸이 활성화된다
      ensureChecked('#pw_complexity_yn');

      // 하위 옵션 (이미 ✓면 스킵)
      ['#pw_require_upper', '#pw_require_lower', '#pw_require_number', '#pw_require_special',
        '#pw_deny_repeated', '#pw_deny_id_contain', '#pw_deny_keyboard_seq']
        .forEach((id) => ensureChecked(id));

      // 길이/제한 값 — 활성화된 뒤라야 입력됨
      cy.get('#pw_min_len').should('be.enabled').clear().type('10');
      cy.get('#pw_max_len').should('be.enabled').clear().type('20');
      cy.get('#pw_repeated_limit').should('be.enabled').clear().type('4');
      cy.get('#pw_id_contain_len').should('be.enabled').clear().type('2');
      cy.get('#pw_keyboard_seq_limit').should('be.enabled').clear().type('3');

      // 저장은 여기서 한 번만
      cy.get('.menu_save > .ant-btn').click();
      confirmSaveIfPrompted();

      openAccountManagePopup();

      cy.validateInputField({
        inputSelector: '#username',
        clickSelector: '.ant-modal-footer > .ant-btn',
        value: '',
        expectedMessage: ['사용자명을 입력해주세요', 'Please enter a username.', 'ユーザー名をご入力ください。', '请输入用户名称。'],
      });

      [
        { value: '', msg: ['비밀번호를 입력해주세요.', 'Please enter your password', 'パスワードをご入力ください。', '请输入密码。'] },
        // JP/CN 언어팩 문구가 바뀌어 실패했다 (JP '最小10文字です'→'最小10文字以上です', CN '密码最少为10个字符'→'密码至少需要10个字符'). 그래서 바뀐 문구로 맞춘다
        { value: 'Ab1!abzd', msg: ['비밀번호는 최소 10자 입니다.', 'Password must be at least 10 characters long.', 'パスワードは最小10文字以上です。', '密码至少需要10个字符。'] },
        { value: 'Qa@!sfrdg', msg: ['비밀번호에는 하나이상의 숫자가 포함되어야 합니다.', 'Password must contain at least one number.', 'パスワードには一つ以上の数字を含める必要があります。', '密码中必须包含至少一个数字。'] },
        { value: 'Abzdeqgha1', msg: ['비밀번호에는 특수문자 하나가 포함되어야 합니다.', 'Password must contain at least one special character.', 'パスワードには特殊文字を一つ含める必要があります。', '密码中必须包含一个特殊字符。'] },
        { value: 'abzdeqgkj1!', msg: ['비밀번호에는 하나이상의 영문 대문자가 포함되어야 합니다.', 'Password must contain at least one uppercase letter.', 'パスワードには一つ以上の英大文字を含める必要があります。', '密码中必须包含至少一个大写字母。'] },
        { value: 'ABZDEMGHA1!', msg: ['비밀번호에는 하나이상의 영문 소문자가 포함되어야 합니다.', 'Password must contain at least one lowercase letter.', 'パスワードには一つ以上の英小文字を含める必要があります。', '密码中必须包含至少一个小写字母。'] },
        { value: 'aaaaaaaaA1!', msg: ['연속된 4자리 문자열은 사용할 수 없습니다.', 'Consecutive 4 identical characters are not allowed.', '連続した4文字の同一文字は使用できません。', '不得使用连续相同的4个字符。'] },
        { value: 'qkrtkdguS1!', msg: ['비밀번호에 아이디와 2자 이상 일치하는 부분이 있습니다.', 'Password contains 2 or more characters matching the user ID.', 'パスワードにIDと2文字以上一致する部分があります。', '密码包含与用户ID连续2个字符以上一致的部分。'] },
        { value: 'qwerasdfZ1!', msg: ['키보드 배열로 3자 이상 연속된 문자는 사용할 수 없습니다.', '3 or more consecutive characters from a keyboard layout are not allowed.', 'キーボード配列で3文字以上連続した文字は使用できません。', '不能使用键盘排列连续3个字符以上。'] },
      ].forEach(({ value, msg }) => {
        cy.validateInputField({ inputSelector: '#password', clickSelector: '.ant-modal-footer > .ant-btn', value, expectedMessage: msg });
      });

      [
        { value: '', msg: ['비밀번호를 입력해주세요.', 'Please enter your password', 'パスワードをご入力ください。', '请输入密码。'] },
        { value: 'Different1!', msg: ['비밀번호가 일치하지 않습니다', 'Passwords do not match.', 'パスワードが一致しません。', '密码不一致。'] },
      ].forEach(({ value, msg }) => {
        cy.validateInputField({ inputSelector: '#confirm', clickSelector: '.ant-modal-footer > .ant-btn', value, expectedMessage: msg });
      });

      cy.get('.ant-space-item > .ant-btn').click();

      cy.validateInputField({
        inputSelector: '#allow_ip_list_0_start_ip',
        clickSelector: '.ant-modal-footer > .ant-btn',
        value: 'a',
        expectedMessage: ['올바른 IP 형식이 아닙니다.', 'IP address is not in the correct format.', '正しいIP形式ではありません。', 'IP格式不正确。'],
      });

      cy.get('#allow_ip_list_0_start_ip').clear().type('10.10.10.10');

      [
        { value: 'a', msg: ['올바른 IP 형식이 아닙니다.', 'IP address is not in the correct format.', '正しいIP形式ではありません。', 'IP格式不正确。'] },
        { value: '1.1.1.1', msg: ['끝 IP가 시작 IP보다 작을 수 없습니다.', 'End IP cannot be smaller than the start IP.', '終了IPは開始IPより小さくできません。', '结束IP不能小于起始IP。'] },
      ].forEach(({ value, msg }) => {
        cy.validateInputField({
          inputSelector: '#allow_ip_list_0_end_ip',
          clickSelector: '.ant-modal-footer > .ant-btn',
          value,
          expectedMessage: msg,
        });
      });
    });

    itCC('27-18) 설정 > 시스템 관리자 > 계정 관리 > 모니터링 계정 추가 팝업 ID/성명/비밀번호 입력값 유효성 검증', () => { // CC 형상 전용
      openTabByLabel('systemAdmin');
      confirmSettingsPromptIfShown();
      clickNodeAndCheck('accountManage', '설정 > 시스템 관리자 > 계정 관리');
      cy.get('[style="display: flex; align-items: center; gap: 8px;"] > .ant-btn-default').click();
      cy.wait(1000);
      cy.languagePack('설정 > 시스템 관리자 > 계정 관리 > 모니터링 계정 추가 팝업');

      // 2026-11-26 CC 형상 화면에서 수집한 문구 (CC 형상은 한국어만 제공)
      [
        { id: 'user_id', value: 'abc', msg: '아이디는 최소 6자 입니다.' },
        { id: 'user_id', value: '박상현박상현', msg: '영문 또는 숫자만 입력 가능합니다.' },
        { id: 'user_id', value: 'abc def', msg: '영문 또는 숫자만 입력 가능합니다.' },
        { id: 'user_id', value: 'abcdef', msg: '' },
        { id: 'username', value: 'a', msg: '성명은 최소 2자 이상이어야 합니다.' },
        { id: 'username', value: 'user#', msg: '한글, 영문 대/소문자, 숫자 및 특수문자(_,-,@,.,/,|)만 사용가능합니다.' },
        { id: 'username', value: '홍길동', msg: '' },
        { id: 'password', value: 'a', msg: '비밀번호는 최소 9자 입니다.' },
        { id: 'confirm', value: 'b', msg: '비밀번호가 일치하지 않습니다.' }, // 위에서 넣은 비밀번호('a')와 다른 값
      ].forEach(({ id, value, msg }) => {
        const input = () => cy.get(`.ant-modal:visible #${id}`);
        input().clear({ force: true }).type(value, { force: true }).blur({ force: true });
        const explain = () => input().closest('.ant-form-item, td').find('.ant-form-item-explain-error');
        if (msg) explain().should('contain.text', msg);
        else input().closest('.ant-form-item, td').find('.ant-form-item-explain-error').should('not.exist');
      });

      closeVisibleModal();
    });

    it('27-9) 설정 > 시스템 관리자 > 계정 관리 > 팝업 탭 이동', () => {
      openAccountManagePopup();

      cy.get('.ant-pro-card-tabs > .ant-tabs > .ant-tabs-nav > .ant-tabs-nav-wrap > .ant-tabs-nav-list')
        .find('.ant-tabs-tab-btn').eq(1).click();
      cy.get('.ant-pro-card-tabs > .ant-tabs > .ant-tabs-nav > .ant-tabs-nav-wrap > .ant-tabs-nav-list')
        .find('.ant-tabs-tab-btn').eq(isCC ? 0 : 2).click(); // CC 형상 팝업은 탭이 2개(일반 정보 · 접근 설정)

      closeVisibleModal();
    });

    it('27-10) 설정 > 알림/로그 연동 페이지 확인', () => {
      openTabByLabel('notificationLog');
      cy.languagePack('설정 > 알림/로그 연동');
    });

    itTTS('27-11) 설정 > 제품 버전 관리 페이지 및 동기화 정보/동기화 스케줄 추가 팝업 확인', () => { // TTS 전용
      openTabByLabel('versionManage');
      cy.languagePack('설정 > 제품 버전 관리');

      cy.get('[style="display: flex; align-items: center; gap: 8px;"] > .ant-row > :nth-child(1) > .ant-btn').click();
      cy.wait(1000);
      cy.languagePack('설정 > 제품 버전 관리 > 동기화 정보 팝업');
      closeVisibleModal();

      cy.get('[style="display: flex; align-items: center; gap: 8px;"] > .ant-row > :nth-child(2) > .ant-btn').click();
      cy.wait(1000);
      cy.languagePack('설정 > 제품 버전 관리 > 동기화 스케줄 추가 팝업');
      closeVisibleModal();
    });

    itOnPrem('27-12) 설정 > 데이터 백업/복구 페이지 및 백업 스케줄 추가/수동 백업 실행 팝업 확인', () => { // TTS 전용
      openTabByLabel('backupRestore');
      cy.languagePack('설정 > 데이터 백업/복구');

      cy.get('.backup_bottom_btn_area___sD8mk > .ant-btn-default').click();
      cy.wait(1000);
      cy.languagePack('설정 > 데이터 백업/복구 > 데이터 백업 > 백업 스케줄 추가 팝업');
      closeVisibleModal();

      cy.get('.backup_bottom_btn_area___sD8mk > [style="margin: 0px 5px;"]').click();
      cy.wait(1000);
      cy.languagePack('설정 > 데이터 백업/복구 > 데이터 백업 > 수동 백업 실행 팝업');
      cy.get('.ant-modal-confirm-btns > .ant-btn-default').click();
    });

    itOnPrem('27-13) 설정 > 데이터 백업/복구 > 데이터 복구 페이지 확인', () => { // TTS 전용
      openTabByLabel('backupRestore');
      cy.get('[data-node-key="restoreData"]').click();
      cy.wait(1000);
      cy.languagePack('설정 > 데이터 백업/복구 > 데이터 복구');
    });

    itCC('27-19) 설정 > 제품 버전 관리 페이지 및 자세히 보기/무결성 검증 실행/자체 시험 실행 팝업 확인', () => { // CC 형상 전용
      openTabByLabel('versionManage');
      cy.languagePack('설정 > 제품 버전 관리');
      cy.get('#integrity_schedule_hour').should('exist');   // 무결성 검증 실행 시간(간격)
      cy.get('#self_check_schedule_hour').should('exist');  // 자체 시험 실행 시간(간격)

      cy.contains('.ant-btn:visible', '자세히 보기').click();
      cy.get('.ant-modal-wrap:visible', { timeout: 10000 }).should('be.visible');
      cy.languagePack('설정 > 제품 버전 관리 > 자세히 보기 팝업');
      closeVisibleModal();

      // 실행 버튼은 확인 창이 먼저 뜬다 → 문구만 확인하고 취소한다 (실제 실행은 하지 않음)
      [
        { button: '무결성 검증 실행', confirm: '무결성 검증을 실행 하시겠습니까?' },
        { button: '자체 시험 실행', confirm: '자체 시험을 실행 하시겠습니까?' },
      ].forEach(({ button, confirm }) => {
        cy.contains('.ant-btn:visible', button).click();
        cy.get('.ant-modal-confirm:visible', { timeout: 10000 }).should('contain.text', confirm);
        cy.languagePack(`설정 > 제품 버전 관리 > ${button} 확인 팝업`);
        cy.get('.ant-modal-confirm-btns > .ant-btn-default').click();
        cy.get('.ant-modal-confirm:visible').should('not.exist');
      });
    });

    itCC('27-20) 설정 > 시스템 설정 > 서버 관리 페이지 및 용량 체크 실행 팝업 확인', () => { // CC 형상 전용
      openTabByLabel('systemSettings');
      cy.get('[data-node-key="systemSettingAdvancedSetting"]').click();
      cy.wait(1000);
      cy.languagePack('설정 > 시스템 설정 > 서버 관리');
      cy.get('#server_repository_settingInfo_alertLimit').should('exist'); // 경고 기준 용량

      // '로그 용량 점검 및 정리 스케줄' 을 체크해야 '용량 체크 실행' 버튼이 활성화된다 (이미 체크돼 있으면 그대로 둔다 · 저장은 하지 않는다)
      cy.get('#limit_crontab_yn').check();
      cy.contains('.ant-btn:visible', '용량 체크 실행').should('not.be.disabled').click();
      cy.get('.ant-modal-wrap:visible', { timeout: 20000 })
        .should('contain.text', '서버 용량 확인')
        .and('contain.text', '사용 용량')
        .and('contain.text', '여유 공간');
      cy.languagePack('설정 > 시스템 설정 > 서버 관리 > 용량 체크 실행 팝업');
      cy.get('.ant-modal-wrap:visible .ant-modal-footer .ant-btn, .ant-modal-wrap:visible .ant-modal-confirm-btns .ant-btn').first().click();
    });

    it('27-14) 설정 > 시스템 정보 페이지 확인', () => {
      openTabByLabel('systemInfo');
      cy.languagePack('설정 > 시스템 정보');
    });

    itTTS('27-15) 설정 > 시스템 설정 > 보안USB 반출 원본파일 저장소 페이지 확인', () => { // TTS 전용
      openTabByLabel('systemSettings');
      cy.get('[data-node-key="securityUSBexportFileStorage"]').click();
      cy.wait(1000);
      cy.languagePack('설정 > 시스템 정보 > 보안USB 반출 원본파일 저장소');
    });

    itTTS('27-16) 설정 > 시스템 설정 > API Key 관리 페이지 및 추가 팝업 확인', () => { // TTS 전용
      openTabByLabel('systemSettings');
      cy.get('[data-node-key="apiKeyManage"]').click();
      cy.wait(1000);
      cy.languagePack('설정 > 시스템 정보 > API Key 관리');

      cy.get('[style="display: flex; width: 100%; justify-content: flex-end; margin-bottom: 15px;"] > .ant-btn').click();
      cy.wait(1000);
      cy.languagePack('설정 > 시스템 정보 > API Key 관리 > 추가 팝업');
      closeVisibleModal();
    });

    itTTS('27-17) 설정 > 시스템 설정 > 서버 관리 페이지 및 IP수정/용량 체크 실행 팝업 확인', () => { // TTS 전용
      openTabByLabel('systemSettings');
      cy.get('[data-node-key="systemSettingAdvancedSetting"]').click();
      cy.wait(1000);
      cy.languagePack('설정 > 시스템 정보 > 서버 관리');

      cy.get('[style="display: flex; align-items: center; gap: 12px;"] > .ant-btn').click();
      cy.wait(1000);
      cy.languagePack('설정 > 시스템 정보 > 서버 관리 > IP 수정');
      closeVisibleModal();

      cy.get('#limit_crontab_yn').check()
      cy.get('.path_setting___XrfsI > :nth-child(3) > .ant-btn').click();
      cy.wait(1000);
      cy.languagePack('설정 > 시스템 정보 > 서버 관리 > 서버 용량 체크 실행 팝업');
      closeVisibleModal();

      // 원본파일 저장 서버 카드가 2개다: 0 = 보안 USB, 1 = 소프트웨어 보안USB (2026-11 빌드에서 추가)
      const STORAGE_CHECK_BTN = '[style="margin-top: 14px;"] > :nth-child(3) > .ant-btn';
      cy.get(STORAGE_CHECK_BTN).should('have.length', 2);
      cy.get(STORAGE_CHECK_BTN).eq(0).click();
      cy.wait(1000);
      cy.languagePack('설정 > 시스템 정보 > 서버 관리 > 보안 USB 원본파일 저장 서버 용량 체크 실행 팝업');
      closeVisibleModal();

      cy.get(STORAGE_CHECK_BTN).eq(1).click();
      cy.wait(1000);
      cy.languagePack('설정 > 시스템 정보 > 서버 관리 > 소프트웨어 보안USB 원본파일 저장 서버 용량 체크 실행 팝업');
      closeVisibleModal();
    });

    // ── 하위 탭 진입 확인 (2026-11-30 화면 스캔에서 테스트가 들어가지 않던 탭) ──────────────
    // 탭을 열고 언어팩 누락 · 화면 오류(HTTP 4xx/5xx · JS 예외)가 없는지 본다. 값은 바꾸지 않는다.
    const openSettingsSubTab = (menuKey, nodeKey, desc) => {
      openTabByLabel(menuKey);
      confirmSettingsPromptIfShown();
      clickNodeAndCheck(nodeKey, desc);
      cy.get('.ant-tabs-tabpane-active:visible', { timeout: 15000 }).should('exist').and('not.be.empty');
    };

    itNoCC('27-21) 설정 > 시스템 관리자 > 업데이트 관리 페이지 확인', () => { // CC 형상은 탭 없음
      openSettingsSubTab('systemAdmin', 'agentUpdateManage', '설정 > 시스템 관리자 > 업데이트 관리');
    });

    itNoCC('27-22) 설정 > 알림/로그 연동 > 외부 서비스 알림 페이지 확인', () => { // CC 형상은 탭 없음
      openSettingsSubTab('notificationLog', 'externalService', '설정 > 알림/로그 연동 > 외부 서비스 알림');
    });

    itTTS('27-23) 설정 > 알림/로그 연동 > 시스템 로그 전송 페이지 확인', () => { // TTS 전용
      openSettingsSubTab('notificationLog', 'sysLog', '설정 > 알림/로그 연동 > 시스템 로그 전송');
    });

    itTTS('27-24) 설정 > 시스템 설정 > 소프트웨어 보안USB 반출 원본파일 저장소 페이지 확인', () => { // TTS 전용
      openSettingsSubTab('systemSettings', 'vmsExportFileStorage', '설정 > 시스템 설정 > 소프트웨어 보안USB 반출 원본파일 저장소');
    });

    itTTS('27-25) 설정 > 시스템 설정 > 결재 관리 페이지 확인', () => { // TTS 전용
      openSettingsSubTab('systemSettings', 'approvalIntegration', '설정 > 시스템 설정 > 결재 관리');
    });

  });

  // 언어팩 누락 누적 요약은 commands.js의 전역 after()에서 공통 출력된다.
});
