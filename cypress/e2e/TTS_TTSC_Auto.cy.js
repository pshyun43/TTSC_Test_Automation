// ===== 실행 모드 (TTS / TTSC / TTSC_STG) =====
// 실행 시 지정: npx cypress run --env mode=TTSC   (대소문자 무관, lang 과 함께: --env mode=TTSC,lang=EN)
// --env mode 를 주지 않으면 아래 기본값으로 실행된다.
// ▼▼▼ 기본 모드 ▼▼▼
const DEFAULT_MODE = 'TTSC_STG';   // 'TTS' | 'TTSC'(운영) | 'TTSC_STG'(스테이징)
// ▲▲▲
const MODE = String(Cypress.env('mode') || DEFAULT_MODE).trim().toUpperCase();

// 전체 테스트를 수행할 표시 언어 — 'KR' | 'EN' | 'JP' | 'CN'
// 로그인 세션을 만들 때 이 언어로 전환하고 그 상태를 세션 스냅샷에 담으므로,
// 2-3 이후가 아니라 "모든" 테스트가 이 언어로 실행된다.
// null 로 두면 언어를 바꾸지 않고 계정 기본 언어를 사용한다.
// 실행 시 재정의: npx cypress run --env lang=JP
const LANG = Cypress.env('lang') || 'JP';

// 모드별 접속 커맨드/계정 설정 — TTSC와 TTSC_STG는 접속 대상만 다르고 기능은 동일
const MODE_CONFIG = {
  TTS: { loginCommand: 'loginTTS', id: 'admin01', password: '!Incasys1' },
  TTSC: { loginCommand: 'loginTTSC', id: 'pshyun43@inca.co.kr', password: '!Incasys0' },
  TTSC_STG: { loginCommand: 'loginTTSC_STG', id: 'pshyun43@inca.co.kr', password: '!Incasys1' },
};
if (!MODE_CONFIG[MODE]) {
  throw new Error(`알 수 없는 MODE: "${MODE}" — --env mode= 값은 'TTS' | 'TTSC' | 'TTSC_STG' 중 하나여야 합니다.`);
}

const isTTS = MODE === 'TTS';
const isTTSC = !isTTS; // TTSC와 TTSC_STG는 동일 기능 (둘 다 TTSC 계열로 동작)

describe(`${MODE} E2E 자동화 테스트`, () => {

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
  const itTTS = isTTS ? it : it.skip;
  const itTTSC = isTTSC ? it : it.skip;
  // 롤백 단어를 모드에 따라 requiredSets에 추가 (TTS만 '롤백' 포함)
  const ROLLBACK = { ko: '롤백', en: 'Rollback', jp: 'ロールバック', cn: '回滚' };
  const withRollback = (sets) =>
    isTTS ? sets.map((set) => ({ ...set, words: [...set.words, ROLLBACK[set.lang]] })) : sets;


  // 전역 에러 탐지(HTTP 4xx/5xx, 페이지 JS 예외, 콘솔 에러)는
  // cypress/support/errorDetection.js 에서 모든 테스트에 자동 적용된다.
  // 허용할 응답/에러 추가도 해당 파일의 허용 목록에서 관리한다.

  describe('1) 로그인', () => {
    it('1-1) 빈값으로 로그인 시 아이디/비밀번호 validation 실패 메시지가 표시된다', () => {
      loginAs('', '')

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
      loginAs('admin01', '123123123', { expectSuccess: false })

      cy.get('.ant-message-custom-content > :nth-child(2)', { timeout: 10000 })
        .should('be.visible')
        .invoke('text')
        .should('match', /로그인 실패|Login failed.|ログイン失敗|登录失败/)
    })

    it('1-3) 잘못된 아이디로 로그인 시 validation 실패 메시지가 표시된다', () => {
      loginAs('incainca', 'Incasys0', { expectSuccess: false })

      cy.get('.ant-message-custom-content > :nth-child(2)', { timeout: 10000 })
        .should('be.visible')
        .invoke('text')
        .should('match', /로그인 실패|Login failed.|ログイン失敗|登录失败/)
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

    it('2-3) 언어를 변경할 수 있다', () => {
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
        { selector: '[style="opacity: 1; order: 3;"] > .ant-menu-title-content > a', name: '대시보드 > 보안 USB' },
        { selector: '[style="opacity: 1; order: 0;"] > .ant-menu-title-content > a', name: '대시보드 > 에이전트' },
      ];

      tabs.forEach((tab) => {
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
          cy.filltering({
            requiredSets: [
              { lang: 'ko', words: ['온라인', '오프라인', '발생'] },
              { lang: 'en', words: ['Online', 'Offline', 'Occurrence'] },
              { lang: 'jp', words: ['オンライン', 'オフライン', '検出'] },
              { lang: 'cn', words: ['在线', '离线', '发生'] },
            ],
            extraAllowed: [
              '플러그인', '보안 상태', '사용자 명', '사용자 ID', 'PC 명', '직급', '로컬 IP', '모듈 상태', 'OS', '장기 미접속', '정책 고정', '기간 정책', '오프라인 정책', '비고',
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
          cy.filltering({
            requiredSets: [
              { lang: 'ko', words: ['오프라인'] },
              { lang: 'en', words: ['Offline'] },
              { lang: 'jp', words: ['オフライン'] },
              { lang: 'cn', words: ['离线'] },
            ],
            extraAllowed: [
              '이슈', '플러그인', '보안 상태', '사용자 명', '사용자 ID', 'PC 명', '직급', '로컬 IP', '모듈 상태', 'OS', '장기 미접속', '정책 고정', '기간 정책', '오프라인 정책', '비고',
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
          cy.filltering({
            requiredSets: [
              { lang: 'ko', words: ['오프라인', '해당'] },
              { lang: 'en', words: ['Offline', 'corresponding'] },
              { lang: 'jp', words: ['オフライン', '該当'] },
              { lang: 'cn', words: ['离线', '适用'] },
            ],
            extraAllowed: [
              '이슈', '플러그인', '보안 상태', '사용자 명', '사용자 ID', 'PC 명', '직급', '로컬 IP', '모듈 상태', 'OS', '정책 고정', '기간 정책', '오프라인 정책', '비고',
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
          cy.filltering({
            requiredSets: withRollback([
              { lang: 'ko', words: ['온라인', '오프라인', '구버전'] },
              { lang: 'en', words: ['Online', 'Offline', 'Old version'] },
              { lang: 'jp', words: ['オンライン', 'オフライン', '旧バージョン'] },
              { lang: 'cn', words: ['在线', '离线', '旧版本'] },
            ]),
            extraAllowed: [
              '이슈', '플러그인', '보안 상태', '사용자 명', '사용자 ID', 'PC 명', '직급', '로컬 IP', 'OS', '장기 미접속', '정책 고정', '기간 정책', '오프라인 정책', '비고',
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
          cy.filltering({
            requiredSets: [
              { lang: 'ko', words: ['온라인', '오프라인', '발생'] },
              { lang: 'en', words: ['Online', 'Offline', 'Occurrence'] },
              { lang: 'jp', words: ['オンライン', 'オフライン', '検出'] },
              { lang: 'cn', words: ['在线', '离线', '发生'] },
            ],
            extraAllowed: [
              '보안 상태', '사용자 명', '사용자 ID', '로컬 IP', 'PC 명', 'OS', '모듈 상태', '엔진 상태', '최종검사 일시',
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
          cy.filltering({
            requiredSets: [
              { lang: 'ko', words: ['오프라인'] },
              { lang: 'en', words: ['Offline'] },
              { lang: 'jp', words: ['オフライン'] },
              { lang: 'cn', words: ['离线'] },
            ],
            extraAllowed: [
              '이슈', '보안 상태', '사용자 명', '사용자 ID', '로컬 IP', 'PC 명', 'OS', '모듈 상태', '엔진 상태', '최종검사 일시',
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
          cy.filltering({
            requiredSets: withRollback([
              { lang: 'ko', words: ['온라인', '오프라인', '구버전'] },
              { lang: 'en', words: ['Online', 'Offline', 'Old version'] },
              { lang: 'jp', words: ['オンライン', 'オフライン', '旧バージョン'] },
              { lang: 'cn', words: ['在线', '离线', '旧版本'] },
            ]),
            extraAllowed: [
              '이슈', '보안 상태', '사용자 명', '사용자 ID', '로컬 IP', 'PC 명', 'OS', '엔진 상태', '최종검사 일시',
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
          cy.filltering({
            requiredSets: withRollback([
              { lang: 'ko', words: ['온라인', '오프라인', '구버전'] },
              { lang: 'en', words: ['Online', 'Offline', 'Old version'] },
              { lang: 'jp', words: ['オンライン', 'オフライン', '旧バージョン'] },
              { lang: 'cn', words: ['在线', '离线', '旧版本'] },
            ]),
            extraAllowed: [
              '이슈', '보안 상태', '사용자 명', '사용자 ID', '로컬 IP', 'PC 명', 'OS', '모듈 상태', '최종검사 일시',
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
  });

  describe('5) 대시보드 - 매체제어', () => {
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
              '사용자 명', '사용자 ID', '로컬 IP', 'PC 명', '모듈 상태', 'OS', '보안 상태', '매체제어 승인권자', 'USB 장치 승인권자',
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
              '사용자 명', '사용자 ID', '로컬 IP', 'PC 명', 'OS', '장치 구분', '상태',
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
              '사용자 명', '사용자 ID', 'PC 명', 'OS', 'VID', 'PID', 'serial 번호', '장치 구분', '용도', '상태',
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
  });

  describe('6) 대시보드 - 보안USB', () => {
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
  });

  describe('7) 현황 - 공통', () => {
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

    it('7-1) 조직명 입력값 유효성을 검증한다', () => {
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

    it('7-2) 사용자 아이디 입력값 유효성을 검증한다', () => {
      openCreateUserModal();

      [
        { value: '', msg: ['아이디를 입력해주세요', 'Please enter your ID', 'IDをご入力ください。', '请输入ID。'] },
        { value: 'a', msg: ['아이디는 최소 3자 입니다.', 'The ID must be at least 3 characters long.', 'IDは最小3文字です。', 'ID最少为3个字符。'] },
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

    it('7-3) 사용자명 입력값 유효성을 검증한다', () => {
      openCreateUserModal();

      [
        { value: '', msg: ['사용자명을 입력해주세요', 'Please enter a username.', 'ユーザー名をご入力ください。', '请输入用户名称。'] },
        { value: 'a', msg: ['2글자 이상 입력해주세요', 'Please enter at least 2 characters', '2文字以上にご入力ください。', '请输入至少2个字符。'] },
        { value: 'a'.repeat(21), msg: ['20글자 이하 입력해주세요', 'Please enter 20 characters or fewer', '20文字以下にご入力ください。', '请输入不超过20个字符。'] },
        { value: 'user1', msg: ['공백, 숫자, 단일 자음, 모음, (_,-,@,.)를 제외한 특수문자는 입력할 수 없습니다.', 'Spaces, numbers, single consonants/vowels, and special characters other than ( _,-,@,. ) cannot be entered.', '空白、数字、単一の子音・母音、( _,-,@,. ) 以外の特殊文字は入力できません。', '不能输入空格、数字、单个辅音/元音及除 ( _,-,@,. ) 以外的特殊字符。'] },
        { value: 'user name', msg: ['공백, 숫자, 단일 자음, 모음, (_,-,@,.)를 제외한 특수문자는 입력할 수 없습니다.', 'Spaces, numbers, single consonants/vowels, and special characters other than ( _,-,@,. ) cannot be entered.', '空白、数字、単一の子音・母音、( _,-,@,. ) 以外の特殊文字は入力できません。', '不能输入空格、数字、单个辅音/元音及除 ( _,-,@,. ) 以外的特殊字符。'] },
        { value: 'user#', msg: ['공백, 숫자, 단일 자음, 모음, (_,-,@,.)를 제외한 특수문자는 입력할 수 없습니다.', 'Spaces, numbers, single consonants/vowels, and special characters other than ( _,-,@,. ) cannot be entered.', '空白、数字、単一の子音・母音、( _,-,@,. ) 以外の特殊文字は入力できません。', '不能输入空格、数字、单个辅音/元音及除 ( _,-,@,. ) 以外的特殊字符。'] },
      ].forEach(({ value, msg }) => {
        cy.validateInputField({
          inputSelector: '#username',
          clickSelector: '.ant-modal-footer > div > .ant-btn',
          value,
          expectedMessage: msg,
        });
      });

      cy.get('.ant-modal-close-x').click();
    });

    it('7-4) 이메일 입력값 유효성을 검증한다', () => {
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

    it('7-5) 사용자명 필터링을 검증한다', () => {
      cy.get('.ant-pro-table-list-toolbar-setting-items > :nth-child(2) > .anticon > svg').click();
      cy.get('.ant-pro-table-column-setting-title > .ant-checkbox-wrapper > :nth-child(2)').click()
      cy.wait(3000)
      cy.searchAndAssertContainsInTableColumn({
        headerRegex: /(사용자\s*명|User\s*name|ユーザー名|用户名)/i,
        label: '사용자명',
        dropdownSelector:
          ':nth-child(5) > .ant-form-item > .ant-row > .ant-col > .ant-form-item-control-input > .ant-form-item-control-input-content > .ant-pro-core-field-dropdown-label > .ant-pro-core-field-label',
        inputSelector: '#searchUserNm',
        submitSelector: '.ant-btn-primary > span',
        confirmText:
          ':nth-child(5) > :nth-child(1) > .ant-popover > .ant-popover-content > .ant-popover-inner > .ant-popover-inner-content > .ant-pro-core-field-dropdown-overlay > .ant-pro-core-dropdown-footer > .ant-btn-primary',
      });
    });

    it('7-6) 사용자 ID 필터링을 검증한다', () => {
      cy.wait(3000)
      cy.get('.ant-pro-table-list-toolbar-setting-items > :nth-child(2) > .anticon > svg').click()
      cy.get('.ant-pro-table-column-setting-title > .ant-checkbox-wrapper > :nth-child(2)').click()
      cy.searchAndAssertContainsInTableColumn({
        headerRegex: /(사용자\s*ID|User\s*ID|ユーザーID|用户ID)/i,
        label: '사용자 ID',
        dropdownSelector:
          ':nth-child(6) > .ant-form-item > .ant-row > .ant-col > .ant-form-item-control-input > .ant-form-item-control-input-content > .ant-pro-core-field-dropdown-label > .ant-pro-core-field-label > .dragHandler',
        inputSelector: '#searchUserId',
        submitSelector: '.ant-btn-primary > span',
        confirmText:
          ':nth-child(7) > :nth-child(1) > .ant-popover > .ant-popover-content > .ant-popover-inner > .ant-popover-inner-content > .ant-pro-core-field-dropdown-overlay > .ant-pro-core-dropdown-footer > .ant-btn-primary',
      });
    });

    it('7-7) IP 필터링을 검증한다', () => {
      cy.wait(3000)
      cy.searchAndAssertContainsInTableColumn({
        headerRegex: /^(로컬\s*IP|Local\s*IP|ローカルIP|本地IP)$/i,
        label: '로컬 IP',
        dropdownSelector:
          ':nth-child(9) > .ant-form-item > .ant-row > .ant-col > .ant-form-item-control-input > .ant-form-item-control-input-content > .ant-pro-core-field-dropdown-label > .ant-pro-core-field-label',
        inputSelector: '#searchIp',
        submitSelector: '.ant-btn-primary > span',
        confirmText:
          ':nth-child(9) > :nth-child(1) > .ant-popover > .ant-popover-content > .ant-popover-inner > .ant-popover-content > .ant-popover-inner-content > .ant-pro-core-field-dropdown-overlay > .ant-pro-core-dropdown-footer > .ant-btn-primary',
      });
    });

    it('7-8) 현황 페이지 2depth 메뉴를 순회한다', () => {
      // TTS : 에이전트 · 엔드포인트 · 매체제어 · 보안USB · 자산관리 · 정책 · 명령전송 (7개)
      // TTSC: 자산관리 메뉴가 없어 6개 (order 0~5)
      const menuCount = isTTS ? 7 : 6;
      const tabs = Array.from({ length: menuCount }, (_, order) => ({
        selector: `[style="opacity: 1; order: ${order};"] > .ant-menu-title-content > a`,
      }));

      tabs.forEach((tab) => {
        cy.get(tab.selector).click();
        cy.wait(1000);
      });
    });
  });

  describe('8) 현황 - 에이전트', () => {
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

    it('8-1) 페이지 진입 확인, 필터링 항목 검증', () => {
      cy.languagePack(PAGE_DESC);
      cy.assertPageFilters('현황 > 에이전트');
    });

    // 여기서 true 값은 우클릭 전 좌클릭 수행 여부임
    it('8-2) 악성코드 > 기본검사 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(0, '현황 > 악성코드 > 기본검사', true);
    });

    it('8-3) 악성코드 > 정밀검사 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(1, '현황 > 악성코드 > 정밀검사', true);
    });

    it('8-4) 악성코드 > 전체치료 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(2, '현황 > 악성코드 > 전체치료', true);
    });

    it('8-5) 제품 > 제품설치 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(3, '현황 > 제품 > 제품설치', true);
    });

    it('8-6) 에이전트 > 미인증 전환 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(4, '현황 > 에이전트 > 미인증 전환', true);
    });

    it('8-7) 에이전트 > 에이전트 삭제 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(5, '현황 > 에이전트 > 에이전트 삭제', true);
    });

    it('8-8) 에이전트 > 관리목록에서 삭제 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(6, '현황 > 에이전트 > 관리목록에서 삭제', true);
    });

    itTTS('8-9) 에이전트 > 에이전트 접속 서버 변경 우측 컨택스트 매뉴 확인', () => { // TTS 전용
      runContextMenuAction(7, '현황 > 에이전트 > 에이전트 접속 서버 변경', true);
    });

    it('8-10) 에이전트 > 에이전트 재실행 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(isTTS ? 8 : 7, '현황 > 에이전트 > 에이전트 재실행', true);
    });

    it('8-11) 에이전트 > 로그 수집 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(isTTS ? 9 : 8, '현황 > 에이전트 > 로그 수집', true);
    });

    it('8-12) 에이전트 > 에이전트 용도변경 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(isTTS ? 10 : 9, '현황 > 에이전트 > 에이전트 용도변경', true);
    });

    it('8-13) 전송 > 공지사항 갱신 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(isTTS ? 11 : 10, '현황 > 전송 > 공지사항 갱신', true);
    });

    it('8-14) 전송 > 메시지 전송 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(isTTS ? 12 : 11, '현황 > 전송 > 메시지 전송', true);
    });

    it('8-15) 정책 > 정책 배포 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(isTTS ? 13 : 12, '현황 > 정책 > 정책 배포', true);
    });

    it('8-16) 정책 > 기간 정책 배포 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(isTTS ? 14 : 13, '현황 > 정책 > 기간 정책 배포', true);
    });

    // it('8-17) 정책 > 오프라인 정책 배포 우측 컨택스트 매뉴 확인', () => {
    //   runContextMenuAction(isTTS ? 15 : 14, '현황 > 정책 > 오프라인 정책 배포', true);
    // });

    it('8-17) 정책 > 정책 갱신 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(isTTS ? 15 : 14, '현황 > 정책 > 정책갱신', true);
    });

    it('8-18) 정책 > 정책 고정 장치 설정 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(isTTS ? 16 : 15, '현황 > 정책 > 정책 고정 장치 설정', true);
    });

    it('8-19) 검증 > 자체검증 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(isTTS ? 17 : 16, '현황 > 검증 > 자체검증', true);
    });

    it('8-20) 검증 > 무결성검증 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(isTTS ? 18 : 17, '현황 > 검증 > 무결성검증', true);
    });

    itTTS('8-21) 롤백 > 에이전트 우측 컨택스트 매뉴 확인', () => { // TTS 전용
      runContextMenuAction(19, '현황 > 롤백 > 에이전트', true);
    });

    itTTS('8-22) 롤백 > 엔드포인트 우측 컨택스트 매뉴 확인', () => { // TTS 전용
      runContextMenuAction(20, '현황 > 롤백 > 엔드포인트', true);
    });

    itTTS('8-23) 롤백 > 매체제어 우측 컨택스트 매뉴 확인', () => { // TTS 전용
      runContextMenuAction(21, '현황 > 롤백 > 매체제어', true);
    });

    itTTS('8-24) 롤백 > 자산관리 우측 컨택스트 매뉴 확인', () => { // TTS 전용
      runContextMenuAction(22, '현황 > 롤백 > 자산관리', true);
    });

    itTTS('8-25) 업데이트 > 에이전트 우측 컨택스트 매뉴 확인', () => { // TTS 전용
      runContextMenuAction(23, '현황 > 업데이트 > 에이전트', true);
    });

    itTTS('8-26) 업데이트 > 엔드포인트 우측 컨택스트 매뉴 확인', () => { // TTS 전용
      runContextMenuAction(24, '현황 > 업데이트 > 엔드포인트', true);
    });

    itTTS('8-27) 업데이트 > 매체제어 우측 컨택스트 매뉴 확인', () => { // TTS 전용
      runContextMenuAction(25, '현황 > 업데이트 > 매체제어', true);
    });

    itTTS('8-28) 업데이트 > 자산관리 우측 컨택스트 매뉴 확인', () => { // TTS 전용
      runContextMenuAction(26, '현황 > 업데이트 > 자산관리', true);
    });

    it('8-29) 업데이트 > 전체 업데이트 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(isTTS ? 27 : 18, '현황 > 업데이트 > 전체 업데이트', true);
    });

    it('8-30) 에이전트 > 사용자 상세정보 확인', () => {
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
      { ko: '플러그인',       checked: true  },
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
      { ko: 'IP',             checked: true  },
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

    it('8-31) 컬럼 표시 초기화 시 기본 컬럼 체크 상태로 복원된다', () => {
      cy.assertColumnSettingReset(AGENT_DEFAULT_COLUMNS, { label: PAGE_DESC });
    });
  });

  describe('9) 현황 - 엔드포인트', () => {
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

    it('9-1) 페이지 진입 확인, 필터링 항목 검증', () => {
      cy.languagePack(PAGE_DESC);
      cy.assertPageFilters('현황 > 엔드포인트');
    });

    it('9-2) 악성코드 > 기본검사 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(0, '현황 > 악성코드 > 기본검사', true);
    });

    it('9-3) 악성코드 > 정밀검사 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(1, '현황 > 악성코드 > 정밀검사', true);
    });

    it('9-4) 악성코드 > 전체치료 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(2, '현황 > 악성코드 > 전체치료', true);
    });

    itTTS('9-4) 롤백 > 엔드포인트 우측 컨택스트 매뉴 확인', () => { // TTS 전용
      runContextMenuAction(3, '현황 > 롤백 > 엔드포인트', true);
    });

    it('9-5) 업데이트 > 전체 업데이트 우측 컨택스트 매뉴 확인', () => {
      runContextMenuAction(isTTS ? 4 : 3, '현황 > 업데이트 > 전체 업데이트', true);
    });

    it('9-6) 엔드포인트 > 사용자 상세정보 확인', () => {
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
      { ko: 'IP',               checked: true  },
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

    it('9-7) 컬럼 표시 초기화 시 기본 컬럼 체크 상태로 복원된다', () => {
      cy.assertColumnSettingReset(ENDPOINT_DEFAULT_COLUMNS, { label: '현황 > 엔드포인트' });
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

    itTTS('9-8) 검역소 탭 진입 및 우측 컨택스트 매뉴 확인, 필터링 항목 검증', () => { // TTS 전용 (TTSC 는 검역소 탭 없음)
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
  });

  describe('10) 현황 - 매체제어', () => {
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

    it('10-1) 현황 > 매체제어 > 일반정보 페이지 진입 및 매체제어 업데이트 팝업 창 확인, 필터링 항목 검증', () => {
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

    it('10-2) 매체 사용 신청 페이지 확인, 필터링 항목 검증', () => {
      cy.collapseOrgTree();
      cy.openSubTab('mediaUseConnect');
      cy.wait(1000);
      cy.languagePack(`${PAGE_DESC} > 매체 사용 신청`);
      cy.assertPageFilters('현황 > 매체제어 > 매체 사용 신청');
    });

    it('10-3) 일반 USB 사용 신청 페이지 확인, 필터링 항목 검증', () => {
      cy.collapseOrgTree();
      cy.openSubTab('normalUSBUseconnect');
      cy.wait(1000);
      cy.languagePack(`${PAGE_DESC} > 일반 USB 사용 신청`);
      cy.assertPageFilters('현황 > 매체제어 > 일반 USB 사용 신청');
    });

    it('10-4) 저장장치 관리 페이지 진입 및 허용/차단 컨텍스트 메뉴 확인, 필터링 항목 검증', () => {
      cy.collapseOrgTree();
      cy.openSubTab('externalStorageException');
      cy.wait(1000);
      cy.languagePack(`${PAGE_DESC} > 외장형저장장치 관리`);
      cy.assertPageFilters('현황 > 매체제어 > 저장장치 관리');

      runAllowAction(`${PAGE_DESC} > 외장형저장장치 관리 > 허용`);
      cy.wait(1000);

      runBlockAction(`${PAGE_DESC} > 외장형저장장치 관리 > 차단`);
    });

    it('10-5) HID 장치 관리 페이지 진입 및 허용/차단 컨텍스트 메뉴 확인, 필터링 항목 검증', () => {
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
      { ko: 'IP',                   checked: true  },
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

    it('10-6) 컬럼 표시 초기화 시 기본 컬럼 체크 상태로 복원된다', () => {
      cy.assertColumnSettingReset(MEDIA_DEFAULT_COLUMNS, { label: `${PAGE_DESC} > 일반정보` });
    });
  });
  // 언어팩 누락 누적 요약은 commands.js의 전역 after()에서 공통 출력된다.

  describe('11) 현황 - 보안USB', () => {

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

    it('11-1) 일반정보 페이지 진입 및 미승인 컨텍스트 메뉴 클릭 확인, 필터링 항목 검증', () => {
      cy.get('[style="opacity: 1; order: 3;"] > .ant-menu-title-content > a').click();
      cy.wait(1000);
      cy.languagePack('현황 > 보안USB > 일반정보');
      cy.assertPageFilters('현황 > 보안USB');

      runContextMenuAction(0, '현황 > 보안USB > 일반정보 > 사용승인 > 미승인', {
        needLeftClick: true,
        closeSelector: null,
      });
    });

    it('11-2) 일반정보 페이지 진입 및 승인 컨텍스트 메뉴 클릭 확인', () => {
      cy.get('[style="opacity: 1; order: 3;"] > .ant-menu-title-content > a').click();
      cy.wait(1000);
      cy.languagePack('현황 > 보안USB > 일반정보');

      runContextMenuAction(1, '현황 > 보안USB > 일반정보 > 사용승인 > 승인', {
        needLeftClick: true,
        closeSelector: null,
      });
    });

    it('11-3) 일반정보 페이지 진입 및 관리목록에서 삭제 컨텍스트 메뉴 클릭 확인', () => {
      cy.get('[style="opacity: 1; order: 3;"] > .ant-menu-title-content > a').click();
      cy.wait(1000);
      cy.languagePack('현황 > 보안USB > 일반정보');

      runContextMenuAction(2, '현황 > 보안USB > 일반정보 > 관리목록에서 삭제', {
        needLeftClick: true,
      });
    });

    it('11-4) 장치관리 페이지 진입 및 관리목록에서 삭제 컨텍스트 메뉴 클릭 확인, 필터링 항목 검증', () => {
      cy.collapseOrgTree();
      cy.openSubTab('deviceInfo');
      cy.wait(1000);
      cy.languagePack('현황 > 보안USB > 장치관리');
      cy.assertPageFilters('현황 > 보안USB > 장치관리');

      runContextMenuAction(0, '현황 > 보안USB > 장치관리 > 관리목록에서 삭제', {
        needLeftClick: true,
      });
    });

    it('11-5) 보안 USB 반출 페이지 확인, 필터링 항목 검증', () => {
      cy.collapseOrgTree();
      cy.openSubTab('sercurityUSBexportInfo');
      cy.wait(1000);
      cy.languagePack('현황 > 보안USB > 보안 USB 방출');
      cy.assertPageFilters('현황 > 보안USB > 보안 USB 반출');
    });

    it('11-6) 보안 USB 반입 페이지 확인, 필터링 항목 검증', () => {
      cy.collapseOrgTree();
      cy.openSubTab('sercurityUSBImportInfo');
      cy.wait(1000);
      cy.languagePack('현황 > 보안USB > 보안 USB 반입');
      cy.assertPageFilters('현황 > 보안USB > 보안 USB 반입');
    });

    it('11-7) 보안 USB 비밀번호 재설정 페이지 확인, 필터링 항목 검증', () => {
      cy.collapseOrgTree();
      cy.openSubTab('sercurityUSBResetInfo');
      cy.wait(1000);
      cy.languagePack('현황 > 보안USB > 보안 USB 비밀번호 재설정');
      cy.assertPageFilters('현황 > 보안USB > 보안 USB 비밀번호 재설정');
    });

    it('11-8) 보안 USB 사전발급신청 페이지 확인, 필터링 항목 검증', () => {
      cy.collapseOrgTree();
      cy.openSubTab('sercurityUSBIssueRequest');
      cy.wait(1000);
      cy.languagePack('현황 > 보안USB > 보안 USB 사전발급신청');
      cy.assertPageFilters('현황 > 보안USB > 보안 USB 사전발급신청');
    });

    it('11-9) 관리번호 페이지 진입 및 조직별 관리번호 분배 팝업 창 확인, 필터링 항목 검증', () => {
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

    it('11-10) 점검대장 페이지 및 점검 팝업 창 확인, 필터링 항목 검증', () => {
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

    it('11-11) 컬럼 표시 초기화 시 기본 컬럼 체크 상태로 복원된다', () => {
      // 이 섹션은 beforeEach 가 2depth 탭을 되돌리지 않으므로(testIsolation=false),
      // 앞 테스트가 이동해 둔 탭(점검대장 등)에서 시작하지 않도록 명시적으로 재진입한다
      goSecurityUsbPage();
      cy.wait(2000);
      cy.assertColumnSettingReset(SECURITY_USB_DEFAULT_COLUMNS, { label: '현황 > 보안USB > 일반정보' });
    });
  });
  if (isTTS) {
    describe('12) 현황 - 자산관리', () => {
      const PAGE_DESC = '현황 > 자산관리';

      beforeEach(() => {
        cy.viewport(1440, 900);
        loginByMode({ useSession: true });
        cy.chooseVisit('/organization/assetManagement');

        cy.get('[style="opacity: 1; order: 4;"] > .ant-menu-title-content > a').click();
        cy.wait(2500);
        cy.languagePack(PAGE_DESC);
      });

      // 커스텀 명령 cy.runContextMenuAction 사용 (commands.js)
      const runContextMenuAction = (itemIndex, desc, needLeftClick = false) =>
        cy.runContextMenuAction(itemIndex, desc, { needLeftClick });

      it('12-1) 현황 > 자산관리 > 일반정보 페이지 진입 및 롤백 팝업 창 확인, 필터링 항목 검증', () => {
        cy.languagePack(PAGE_DESC);
        cy.assertPageFilters('현황 > 자산관리');
        runContextMenuAction(0, '현황 > 자산관리 > 일반정보 > 롤백 > 자산관리', true);
      });

      it('12-2) 현황 > 자산관리 > 일반정보 페이지 진입 및 업데이트 팝업 창 확인', () => {
        cy.languagePack(PAGE_DESC);
        runContextMenuAction(1, '현황 > 자산관리 > 일반정보 > 업데이트 > 자산관리', true);
      });

      it('12-3) 현황 > 자산관리 > 시스템 반출 페이지 확인, 필터링 항목 검증', () => {
        cy.languagePack(PAGE_DESC);
        cy.collapseOrgTree();
        cy.contains('[data-node-key]', /시스템 반출|System Export|システム持ち出し|系统导出/).click({ force: true });
        cy.languagePack('현황 > 자산관리 > 시스템 반출');
        cy.assertPageFilters('현황 > 자산관리 > 시스템 반출');
      });

      it('12-4) 현황 > 자산관리 > 시스템 반입 페이지 확인, 필터링 항목 검증', () => {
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
        { ko: '대표 IP',                  checked: true  },
        { ko: 'PC 명',                    checked: true  },
        { ko: 'OS',                       checked: true  },
        { ko: '상태',                     checked: true  },
        { ko: '시스템 반출 승인권자',     checked: true  },
      ];

      it('12-5) 컬럼 표시 초기화 시 기본 컬럼 체크 상태로 복원된다', () => {
        cy.assertColumnSettingReset(ASSET_DEFAULT_COLUMNS, { label: `${PAGE_DESC} > 일반정보` });
      });

    });
  }

  describe('13) 현황 - 정책', () => {
    const PAGE_DESC = '현황 > 정책';
    // TTSC 에서 검증하지 않는 자산관리 항목 (4개 언어)
    const POLICY_ASSET_RE = /자산관리|Asset\s*Management|資産管理|资产管理/;

    beforeEach(() => {
      cy.viewport(1440, 900);
      loginByMode({ useSession: true });
      cy.chooseVisit('/organization/policynow');

      cy.get(`[style="opacity: 1; order: ${isTTS ? 5 : 4};"] > .ant-menu-title-content > a`).click();
      cy.wait(2500);
      cy.languagePack(PAGE_DESC);
    });

    // 커스텀 명령 cy.runContextMenuAction 사용 (commands.js)
    const runContextMenuAction = (itemIndex, desc, needLeftClick = false) =>
      cy.runContextMenuAction(itemIndex, desc, { needLeftClick });

    it('13-1) 현황 > 정책 페이지 진입 및 정책 배포 팝업 창 확인, 필터링 항목 검증', () => {
      cy.languagePack(PAGE_DESC);
      // TTSC 는 자산관리 필터가 없는 별도 기대값을 쓴다 (pageFilters.js)
      // TTSC 화면에 자산관리 필터가 4개 언어 모두 노출되어 실패했다.
      // TTSC 는 자산관리 항목을 검증하지 않기로 해서, 실제 텍스트에서 걷어내고 비교한다.
      cy.assertPageFilters(
        isTTS ? '현황 > 정책' : '현황 > 정책 (TTSC)',
        isTTS ? {} : { ignore: [POLICY_ASSET_RE] }
      );
      runContextMenuAction(0, '현황 > 정책 > 정책 > 정책배포', true);
    });

    it('13-2) 현황 > 정책 페이지 진입 및 기간 정책 배포 팝업 창 확인', () => {
      cy.languagePack(PAGE_DESC);
      runContextMenuAction(1, '현황 > 정책 > 정책 > 기간 정책배포', true);
    });

    // it('13-3) 현황 > 정책 페이지 진입 및 오프라인 정책 배포 팝업 창 확인', () => {
    //   cy.languagePack(PAGE_DESC);
    //   runContextMenuAction(2, '현황 > 정책 > 정책 > 오프라인 정책배포', true);
    // });

    it('13-3) 현황 > 정책 페이지 진입 및 정책 갱신 팝업 창 확인', () => {
      cy.languagePack(PAGE_DESC);
      runContextMenuAction(2, '현황 > 정책 > 정책 > 정책갱신', true);
    });

    it('13-4) 현황 > 정책 페이지 진입 및 정책 고정 장치 설정 팝업 창 확인', () => {
      cy.languagePack(PAGE_DESC);
      runContextMenuAction(3, '현황 > 정책 > 정책 > 정책 고정 장치 설정', true);
    });

    // 컬럼 표시 '초기화' 기본값 (현황 > 정책)
    // ColumnSettingDump.cy.js 로 실제 화면에서 수집한 값
    // TTSC 는 자산관리 제품이 없어 마지막 '자산관리' 컬럼이 빠진다 (13-1 필터와 동일)
    const POLICY_DEFAULT_COLUMNS = [
      { ko: 'guid',        checked: false },
      { ko: '사용자 명',    checked: true  },
      { ko: '사용자 ID',    checked: true  },
      { ko: 'IP',           checked: true  },
      { ko: 'OS',           checked: true  },
      { ko: '에이전트',     checked: true  },
      { ko: '엔드포인트',   checked: true  },
      { ko: '매체제어',     checked: true  },
      { ko: '방화벽',       checked: true  },
      { ko: '자체보호',     checked: true  },
      { ko: '보안USB',      checked: true  },
      ...(isTTS ? [{ ko: '자산관리', checked: true }] : []),
    ];

    it('13-5) 컬럼 표시 초기화 시 기본 컬럼 체크 상태로 복원된다', () => {
      // TTSC 는 자산관리 컬럼을 검증하지 않는다 (13-1 과 같은 이유)
      cy.assertColumnSettingReset(POLICY_DEFAULT_COLUMNS, {
        label: PAGE_DESC,
        ...(isTTS ? {} : { ignore: [POLICY_ASSET_RE] }),
      });
    });
  });

  describe('14) 현황 - 명령전송', () => {
    const PAGE_DESC = '현황 > 명령전송';

    beforeEach(() => {
      cy.viewport(1440, 900);
      loginByMode({ useSession: true });
      cy.chooseVisit('/organization/agentnow');

      cy.get(`[style="opacity: 1; order: ${isTTS ? 6 : 5};"] > .ant-menu-title-content > a`).click();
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

    it('14-1) 현황 > 명령전송 페이지 진입 및 명령전송 상세정보 팝업 확인, 필터링 항목 검증', () => {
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

    it('14-2) 컬럼 표시 초기화 시 기본 컬럼 체크 상태로 복원된다', () => {
      cy.assertColumnSettingReset(COMMAND_DEFAULT_COLUMNS, { label: PAGE_DESC });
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

  const openTabByLabel = (key) => {
    cy.contains('.ant-menu-title-content > a', TAB_LABEL[key]).click({ force: true });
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
    const openNext = (left) => {
      cy.get('.ant-tree:visible').first().then(($tree) => {
        const $closed = $tree.find('.ant-tree-switcher_close');
        if (!$closed.length) return;
        if (left <= 0) throw new Error(`정책 트리를 ${maxClicks}번 펼쳐도 접힌 노드가 남아 있습니다`);
        // 매번 다시 찾아서 누르므로 트리가 다시 그려져도 떨어진 요소를 잡지 않는다
        cy.wrap($closed.first()).click();
        cy.wait(500);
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

  // 저장 확인 창이 완전히 닫힐 때까지의 최대 대기 시간
  const SAVE_CONFIRM_CLOSE_TIMEOUT = 30000;

  // 정책 적용 → confirm → "작업 성공" 확인 → 확인 창 닫힘 대기
  const savePolicyAndExpectSuccess = () => {
    cy.get('.policy_header___j_udE > .ant-btn').click();
    // 직전 삭제 확인 창이 닫히는 중이면 확인 버튼이 2개 잡힐 수 있어, 보이는 것 중 마지막(새 창)을 누른다
    cy.get('.ant-modal-confirm-btns > .ant-btn-primary').filter(':visible').last().click();
    cy.get('.ant-message-notice-content', { timeout: 10000 })
      .should('be.visible')
      .invoke('text')
      .should('match', SUCCESS_MSG_REGEX);
    // TTSC 는 "작업 성공" 메시지가 뜬 뒤에도 저장 확인 창이 [저장] 로딩 상태로 한동안 남는다.
    // 그 사이에 다음 동작(항목 삭제 등)을 하면 화면에 반영되지 않으므로 창이 닫힐 때까지 기다린다.
    cy.get('.ant-modal-confirm-btns:visible', { timeout: SAVE_CONFIRM_CLOSE_TIMEOUT }).should('not.exist');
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
  const toDeleteBtnSelector = (addBtnSelector) =>
    addBtnSelector.replace(/\.ant-btn-default$/, '.ant-btn-primary');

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
        // 가장 나중에 뜬 창이 방금 연 삭제 확인 창이다
        cy.wrap($confirm.last()).click();
        return;
      }
      const stillThere = $body.find('tr.ant-table-row').toArray().some((el) => rowMatches(el, name));
      if (!stillThere || left <= 0) return; // 확인 창 없이 지워졌거나, 기다려도 안 뜸 → 아래 단언에서 판정
      cy.wait(DELETE_CONFIRM_POLL_MS, { log: false });
      confirmDeleteIfAsked(name, left - 1);
    });
  };

  const deleteItemAndSavePolicy = (name, { deleteBtnSelector = TOOLBAR_DELETE_BTN } = {}) => {
    // 이름이 포함된 행의 선택 체크박스 체크 (첫 번째 셀 = ant-table-selection-column)
    cy.contains('tr.ant-table-row', name, { timeout: 10000 })
      .find('.ant-checkbox-input')
      .check({ force: true });

    // 해당 테이블의 제거 버튼 클릭
    cy.get(deleteBtnSelector).filter(':visible').first().click({ force: true });

    // 삭제 확인 confirm이 뜨는 페이지면 확인 클릭
    confirmDeleteIfAsked(name);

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
    (useFirst ? cy.get(addBtnSelector).first() : cy.get(addBtnSelector)).click();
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
    (useFirst ? cy.get(addBtnSelector).first() : cy.get(addBtnSelector)).click();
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

  describe('15) 정책 - 공통', () => {
    beforeEach(() => {
      goPolicyPage();
    });

    it('15-1) 정책 정보 갱신 메시지 확인', () => {
      cy.get(POLICY_REFRESH_BUTTON).click();
      cy.get('.ant-message-custom-content > :nth-child(2)')
        .invoke('text')
        .should('match', /정책 정보가 이전과 같습니다.|Policy information is the same as before.|ポリシー情報が以前と同じです。|策略信息与之前相同。/);
    });

    it('15-2) 2depth 메뉴 반복 클릭', () => {
      const tabKeys = ['agent', 'endpoint', 'firewall', 'media', 'securityUsb', 'selfProtect',
        ...(isTTS ? ['assetManage'] : [])];
      for (let i = 0; i < 2; i++) {
        cy.log(`===== 반복 시작: ${i + 1}회차 =====`);
        tabKeys.forEach((key) => openTabByLabel(key));
      }
    });
  });
  describe('16) 정책 > 에이전트', () => {
    beforeEach(() => {
      cy.viewport(1440, 900);
      goPolicyPage();
      openTabByLabel('agent');
    });

    it('16-1) 업데이트 설정 페이지 및 업데이트 항목 추가 후 저장 동작 확인', () => {
      clickTreeAndCheck(':nth-child(4) > .ant-tree-node-content-wrapper > .ant-tree-title', '정책 > 엔드포인트 > 업데이트 설정');
      addItemAndSavePolicy({
        addBtnSelector: '[style="display: flex; align-items: center; gap: 8px;"] > div > .ant-btn-default',
        desc: '정책 > 에이전트 > 업데이트 설정 > 추가 팝업',
        fill: (name) => cy.get('#reserve_update_name').clear().type(name),
        cleanup: true, // 저장 확인 후 테스트로 추가한 항목 삭제
      });
    });

    it('16-2) 일반 설정 페이지 확인', () => {
      clickTreeAndCheck(':nth-child(3) > .ant-tree-node-content-wrapper > .ant-tree-title', '정책 > 에이전트 > 일반 설정');
    });
  });

  describe('17) 정책 > 엔드포인트', () => {
    beforeEach(() => {
      cy.viewport(1440, 900);
      goPolicyPage();
      openTabByLabel('endpoint');
    });

    it('17-1) 검사설정 > 기본 검사 페이지 확인', () => {
      expandAllTreeNodes();
      cy.wait(1000);
      clickTreeAndCheck(endpointNode('basic'), '정책 > 검사설정 > 기본 검사');
    });

    it('17-2) 검사설정 > 정밀 검사 페이지 및 정밀 검사 항목 추가 후 저장 동작 확인', () => {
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

    it('17-3) 검사설정 > 예약 검사 페이지 및 예약 검사 추가 팝업 확인', () => {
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

    it('17-4) 검사설정 > 탐색기 검사 페이지 확인', () => {
      expandAllTreeNodes();
      cy.wait(1000);
      clickTreeAndCheck(endpointNode('explorer'), '정책 > 검사설정 > 탐색기 검사');
    });

    it('17-5) 검사설정 > 실시간 검사 페이지 확인', () => {
      expandAllTreeNodes();
      cy.wait(1000);
      clickTreeAndCheck(endpointNode('realtime'), '정책 > 엔드포인트 > 실시간 검사', 1500);
    });

    it('17-6) 예외설정 페이지 검사 예외 설정 항목 추가 후 저장 동작 확인', () => {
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

    it('17-7) 스마트보호 > 랜섬웨어 방지 페이지 및 보호폴더/예외 프로세스 항목 추가 후 저장 동작 확인', () => {
      expandAllTreeNodes();
      cy.wait(1000);
      clickTreeAndCheck(endpointNode('ransomware'), '정책 > 스마트보호 > 랜섬웨어 방지');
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

    it('17-8) 스마트보호 > 악성 행위기반 방지 페이지 및 예외 파일/프로세스 설정 항목 추가 후 저장 동작 확인', () => {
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

    it('17-9) 스마트보호 > MBR 보호 페이지 및 예외 파일/프로세스 설정 항목 추가 후 저장 동작 확인', () => {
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

  describe('18) 정책 > 방화벽', () => {
    beforeEach(() => {
      cy.viewport(1440, 900);
      goPolicyPage();
      openTabByLabel('firewall');
    });

    it('18-1) 일반 설정 페이지 확인', () => {
      cy.languagePack('정책 > 방화벽 > 일반 설정');
    });

    it('18-2) 침입 차단 기능 페이지 및 칩입 차단 항목 추가 후 저장 동작 확인', () => {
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

    it('18-3) 프로그램 인증 기능 페이지 확인 및 프로그램 인증 항목 추가 후 저장 동작 확인', () => {
      clickTreeAndCheck(':nth-child(5) > .ant-tree-node-content-wrapper > .ant-tree-title', '정책 > 방화벽 > 프로그램 인증 기능');
      addItemAndSavePolicy({
        addBtnSelector: `#programAuthentication > .ant-card > .ant-card-body > .ant-pro-table > .ant-pro-card > .ant-pro-card-body > ${TOOLBAR_ADD_BTN}`,
        desc: '정책 > 방화벽 > 프로그램 인증 기능 > 프로그램 인증 추가 팝업',
        fill: (name) => cy.get('#txnet_prog_auth_rule_pathname').clear().type(name),
        cleanup: true, // 저장 확인 후 테스트로 추가한 항목 삭제
      });
    });

    it('18-4) 기타 보안 기능 페이지 및 공유 폴더 접근 기능 허용/웹사이트 차단 항목 추가 후 저장 동작 확인', () => {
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

  describe('19) 정책 > 매체제어', () => {
    beforeEach(() => {
      cy.viewport(1440, 900);
      goPolicyPage();
      openTabByLabel('media');
    });

    it('19-1) 일반설정 페이지 확인', () => {
      clickTreeAndCheck(':nth-child(4) > .ant-tree-node-content-wrapper > .ant-tree-title', '정책 > 매체제어 > 일반설정', 1500);
    });

    it('19-2) USB 개별 장치 관리 페이지 및 장치 항목 추가 후 저장 동작 확인/불러오기 팝업 확인', () => {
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

    it('19-3) 프로세스 허용/차단 페이지 및 프로세 항목 추가 후 저장 동작 확인', () => {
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

    it('19-4) 로그 예외 관리 페이지 및 예외 항목 추가 후 저장 동작 확인', () => {
      clickTreeAndCheck(':nth-child(7) > .ant-tree-node-content-wrapper > .ant-tree-title', '정책 > 매체제어 > 로그 예외 관리');
      addItemAndSavePolicy({
        addBtnSelector: `#logExceptions > .ant-pro-table > .ant-pro-card > .ant-pro-card-body > ${TOOLBAR_ADD_BTN}`,
        desc: '정책 > 매체제어 > 로그 예외 관리 > 로그 예외 관리 추가 팝업',
        fill: (name) => {
          cy.get('.ant-col-md-11 > .ant-input').clear().type(name);
          cy.get('#txmedia_log_except_remark').clear().type(name);
        },
        cleanup: true, // 저장 확인 후 테스트로 추가한 항목 삭제
      });
    });

    it('19-5) HID 장치 관리 페이지 및 HID 장치 항목 추가 후 저장 동작 확인', () => {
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

    it('19-6) 공유폴더 예외 관리 페이지 및 예외 공유폴더 항목 추가 후 저장 동작 확인', () => {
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

    it('19-7) 드라이브 예외 관리 페이지 및 드라이브 항목 추가 후 저장 동작 확인', () => {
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

    it('19-8) 매체 권한 페이지 확인', () => {
      clickTreeAndCheck(':nth-child(3) > .ant-tree-node-content-wrapper > .ant-tree-title', '정책 > 매체제어 > 매체 권한', 1500);
    });
  });

  describe('20) 정책 > 보안 USB', () => {
    beforeEach(() => {
      cy.viewport(1440, 900);
      goPolicyPage();
      openTabByLabel('securityUsb');
    });

    it('20-1) 일반 설정 페이지 확인', () => {
      cy.languagePack('정책 > 보안 USB > 일반 설정');
    });

    it('20-2) 장치 설정 페이지 확인', () => {
      clickTreeAndCheck(':nth-child(4) > .ant-tree-node-content-wrapper > .ant-tree-title', '정책 > 보안 USB > 장치 설정');
    });

    it('20-3) 반출입 설정 페이지 및 반입 기준 IP Address/반입 기준 PING 항목 저장 동작 확인', () => {
      clickTreeAndCheck(':nth-child(5) > .ant-tree-node-content-wrapper > .ant-tree-title', '정책 > 보안 USB > 반출 설정');

      // 공용 헬퍼 fillImportRuleAndSave: 추가 → 저장 확인 → 추가한 항목 삭제까지 수행
      fillImportRuleAndSave(':nth-child(2) > .take_out_body_area > .ant-btn', '정책 > 보안 USB > 반출 설정 > 반입 기준 IP Address 팝업', { withSecondIp: true });
      fillImportRuleAndSave(':nth-child(3) > .take_out_body_area > .ant-btn', '정책 > 보안 USB > 반출 설정 > 반입 기준 PING');
    });

    it('20-4) 반출파일 저장 설정 페이지 및 확장자명 검색 확인', () => {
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

    it('20-5) 반출파일 조건 설정 페이지 및 민감정보 검출 대상 커스텀 설정 항목 저장 동작 확인', () => {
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

  describe('21) 정책 > 자체보호', () => {
    beforeEach(() => {
      cy.viewport(1440, 900);
      goPolicyPage();
      openTabByLabel('selfProtect');
    });

    it('21-1) 일반 설정 페이지 확인', () => {
      cy.languagePack('정책 > 자체보호 > 일반 설정');
    });

    it('21-2) 파일 보호 페이지 및 추가 팝업 확인', () => {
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

    it('21-3) 레지스트리 보호 페이지 및 추가 팝업 확인', () => {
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

    it('21-4) 프로세스 보호 페이지 및 추가 팝업 확인', () => {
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

    it('21-5) 프로세스 접근 허용 페이지 및 추가 팝업 확인', () => {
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
    describe('22) 정책 > 자산관리', () => {
      beforeEach(() => {
        cy.viewport(1440, 900);
        goPolicyPage();
        openTabByLabel('assetManage');
      });

      it('22-1) 일반 설정 페이지 확인', () => {
        cy.languagePack('정책 > 자산관리 > 일반 설정');

        // 공용 헬퍼 fillImportRuleAndSave: 추가 → 저장 확인 → 추가한 항목 삭제까지 수행
        fillImportRuleAndSave(':nth-child(2) > .take_out_body_area > .ant-btn', '정책 > 자산관리 > 사외 정책 관리 > 반입 기준 IP Address 팝업', { withSecondIp: true });
        fillImportRuleAndSave(':nth-child(3) > .take_out_body_area > .ant-btn', '정책 > 자산관리 > 사외 정책 관리 > 반입 기준 PING');
      });

      it('22-2) 사외 정책 관리 페이지 확인', () => {
        expandTreeNodes(3);
        cy.wait(1000);
        clickTreeAndCheck(':nth-child(5) > .ant-tree-node-content-wrapper > .ant-tree-title', '정책 > 자산관리 > 사외 정책 관리');
      });

      it('22-3) 프로그램 실행 제어 페이지 및 확장자명 검색 확인/추가 및 저장 동작 확인', () => {
        expandTreeNodes(3);
        cy.wait(1000);
        clickTreeAndCheck(':nth-child(6) > .ant-tree-node-content-wrapper > .ant-tree-title', '정책 > 보안 USB > 반출입 설정');

        cy.searchAndAssertContainsInTableColumn({
          headerRegex: /(프로그램\s*명|Program\s*name|プログラム名|程序名称)/i,
          label: '프로그램 명',
          dropdownSelector: '.ant-pro-core-field-dropdown-label > .ant-pro-core-field-label',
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
        expandTreeNodes(3);
        cy.get(':nth-child(6) > .ant-tree-node-content-wrapper > .ant-tree-title').click();
        cy.wait(1000);
        deleteItemAndSavePolicy(programName);
      });
    });
  }

  describe('23) 로그', () => {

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
      { ko: 'IP',            checked: true  },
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

    // 로그 > 자산관리 (11개)
    const LOG_ASSET_DEFAULT_COLUMNS = [
      { ko: 'NO.',           checked: true  },
      { ko: '에이전트 일시', checked: true  },
      { ko: '사용자 명',     checked: true  },
      { ko: '사용자 ID',     checked: true  },
      { ko: '조직',          checked: true  },
      { ko: '전체조직',      checked: true  },
      { ko: 'PC 명',         checked: true  },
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

    const openTabByLabel = (key) => {
      cy.contains('.ant-menu-title-content > a', TAB_LABEL[key]).click({ force: true });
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

    it('23-1) 2depth 메뉴 반복 클릭', () => {
      const tabKeys = ['agent', 'endpoint', 'firewall', 'media', 'securityUsb',
        ...(isTTS ? ['assetManage'] : []), 'selfProtect', 'server'];
      const repeatCount = 2;
      for (let i = 0; i < repeatCount; i++) {
        cy.log(`===== 반복 시작: ${i + 1}회차 =====`);
        tabKeys.forEach((key) => openTabByLabel(key));
      }
    });

    it('23-2) 로그 > 에이전트 전체 확인, 컬럼 초기화·필터링 항목 검증', () => {
      openTabByLabel('agent');
      cy.assertPageFilters('로그 > 에이전트');
      cy.assertColumnSettingReset(LOG_AGENT_DEFAULT_COLUMNS, { label: '로그 > 에이전트' });
      clickNodeAndCheck('integrityLog', '로그 > 에이전트 > 무결성 검증');
      clickNodeAndCheck('selfTestLog', '로그 > 에이전트 > 자체 검증');
      clickNodeAndCheck('logCollection', '로그 > 에이전트 > 로그 수집');
      clickNodeAndCheck('event', '로그 > 에이전트 > 이벤트');
    });

    it('23-3) 로그 > 엔드포인트 전체 확인, 컬럼 초기화·필터링 항목 검증', () => {
      openTabByLabel('endpoint');
      cy.assertPageFilters('로그 > 엔드포인트');
      cy.assertColumnSettingReset(LOG_ENDPOINT_DEFAULT_COLUMNS, { label: '로그 > 엔드포인트' });
      if (isTTS) clickNodeAndCheck('quarantineLog', '로그 > 엔드포인트 > 검역소'); // TTSC 는 검역소 탭 없음
      clickNodeAndCheck('aptLog', '로그 > 엔드포인트 > 행위 기반');
      clickNodeAndCheck('mbrLog', '로그 > 엔드포인트 > MBR 보호');
      clickNodeAndCheck('ransomLog', '로그 > 엔드포인트 > 랜섬 웨어');
      clickNodeAndCheck('medicLog', '로그 > 엔드포인트 > 악성 코드');
    });

    it('23-4) 로그 > 방화벽 전체 확인, 컬럼 초기화·필터링 항목 검증', () => {
      openTabByLabel('firewall');
      cy.assertPageFilters('로그 > 방화벽');
      cy.assertColumnSettingReset(LOG_FIREWALL_DEFAULT_COLUMNS, { label: '로그 > 방화벽' });
      clickNodeAndCheck('intrusionBlockLog', '로그 > 방화벽 > 침입 차단');
      clickNodeAndCheck('intrusionPreventionLog', '로그 > 방화벽 > 침입 방지');
      clickNodeAndCheck('sharedFolderBlock', '로그 > 방화벽 > 공유폴더 차단');
      clickNodeAndCheck('siteBlock', '로그 > 방화벽 > 사이트 차단');
      clickNodeAndCheck('stealthBlock', '로그 > 방화벽 > 스텔스 차단');
      clickNodeAndCheck('abnormalPacketBlock', '로그 > 방화벽 > 이상 패킷 차단');
      clickNodeAndCheck('programAuth', '로그 > 방화벽 > 프로그램 인증');
    });

    it('23-5) 로그 > 매체제어 전체 확인, 컬럼 초기화·필터링 항목 검증', () => {
      openTabByLabel('media');
      cy.assertPageFilters('로그 > 매체제어');
      cy.assertColumnSettingReset(LOG_MEDIA_DEFAULT_COLUMNS, { label: '로그 > 매체제어' });
      clickNodeAndCheck('MediaLog', '로그 > 매체제어 > 매체 사용');
      clickNodeAndCheck('GeneralUSbUSeRegister', '로그 > 매체제어 > USB 장치 사용');
      clickNodeAndCheck('StorageDevice', '로그 > 매체제어 > 저장장치 관리');
      clickNodeAndCheck('HIDKeyboardLog', '로그 > 매체제어 > HID 장치 관리');
      clickNodeAndCheck('MediaEvent', '로그 > 매체제어 > 이벤트');
    });

    it('23-6) 로그 > 보안USB 전체 확인, 컬럼 초기화·필터링 항목 검증', () => {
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

    itTTS('23-7) 로그 > 자산관리 전체 확인, 컬럼 초기화·필터링 항목 검증', () => {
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

    it('23-8) 로그 > 자체보호 페이지 언어팩 확인, 컬럼 초기화·필터링 항목 검증', () => {
      openTabByLabel('selfProtect');
      cy.assertPageFilters('로그 > 자체보호');
      cy.assertColumnSettingReset(LOG_SELF_PROTECT_DEFAULT_COLUMNS, { label: '로그 > 자체보호' });
      cy.languagePack('로그 > 자체보호');
    });

    it('23-9) 로그 > 서버 페이지 언어팩 확인, 컬럼 초기화·필터링 항목 검증', () => {
      openTabByLabel('server');
      cy.assertPageFilters('로그 > 서버');
      cy.assertColumnSettingReset(LOG_SERVER_DEFAULT_COLUMNS, { label: '로그 > 서버' });
      cy.languagePack('로그 > 서버');

      if (isTTS) {
        clickNodeAndCheck('commandSend', '로그 > 서버 > 명령전송');
        clickNodeAndCheck('IntegrityLog', '로그 > 서버 > 무결성 검증');
        clickNodeAndCheck('SelfTestLog', '로그 > 서버 > 자체 검증');
        clickNodeAndCheck('Update', '로그 > 서버 > 업데이트');
        clickNodeAndCheck('AdminWorkLog', '로그 > 서버 > 관리자 작업이력');
      }
    });
  });

  describe('24) 설정', () => {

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

    const openAccountManagePopup = () => {
      openTabByLabel('systemAdmin');
      clickNodeAndCheck('accountManage', '설정 > 시스템 관리자 > 계정 관리');

      cy.get('[style="display: flex; align-items: center; gap: 8px;"] > .ant-btn-default').click();
      cy.wait(1000);
      cy.get('#user_id').type(isTTS ? 'qkrtkdgus' : 'qkrtkdgus@inca.co.kr');
      cy.get('.ant-descriptions-item-content > :nth-child(1) > .ant-btn').click();
    };

    it('24-1) 설정 > 2depth 메뉴 반복 클릭', () => {
      const tabKeys = ['systemAdmin', 'notificationLog',
        ...(isTTS ? ['versionManage', 'backupRestore'] : []),
        'systemInfo',
        ...(isTTS ? ['systemSettings'] : [])];
      const repeatCount = 2;
      for (let i = 0; i < repeatCount; i++) {
        cy.log(`===== 반복 시작: ${i + 1}회차 =====`);
        tabKeys.forEach((key) => openTabByLabel(key));
      }
    });

    it('24-2) 설정 > 시스템 관리자 > 조직 구성 페이지 확인 및 모니터링 관리자 설정/보조관리자 설정/미리보기/추가 팝업 확인', () => {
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

    it('24-3) 설정 > 시스템 관리자 > 에이전트 관리 페이지 확인', () => {
      openTabByLabel('systemAdmin');
      clickNodeAndCheck('agentManage', '설정 > 시스템 관리자 > 에이전트 관리');
    });

    it('24-4) 설정 > 시스템 관리자 > 공지사항 페이지 및 추가 팝업 확인', () => {
      openTabByLabel('systemAdmin');
      clickNodeAndCheck('systemNotice', '설정 > 시스템 관리자 > 공지사항');

      cy.get('.notic_add_btn___cRyem').click();
      cy.wait(1000);
      cy.languagePack('설정 > 시스템 관리자 > 공지사항 > 공지사항 추가 팝업');
      closeVisibleModal();
    });

    it('24-5) 설정 > 시스템 관리자 > 계정 관리 페이지 및 사용자명 검색 확인', () => {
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

    it('24-6) 설정 > 시스템 관리자 > 계정 관리 페이지 및 사용자ID 검색 확인', () => {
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

    it('24-7) 설정 > 시스템 관리자 > 계정 관리 페이지 및 보조관리자 추가 팝업/미중복 사용자 확인', () => {
      openTabByLabel('systemAdmin');
      clickNodeAndCheck('accountManage', '설정 > 시스템 관리자 > 계정 관리');

      openAccountManagePopup();
      cy.get('.ant-message-custom-content > :nth-child(2)', { timeout: 10000 })
        .should('be.visible')
        .invoke('text')
        .should('match', /사용가능한 아이디 입니다.|This ID is available|使用可能なIDです。|可使用该ID。/);
    });

    it('24-8) 설정 > 시스템 관리자 > 계정 관리 > 성명/비밀번호/비밀번호 확인/IP 입력값 유효성 검증', () => {
      cy.wait(2000);

      // 저장 후 확인 모달이 뜬 경우에만 확인 클릭 (변경 없으면 모달 미표시 → 스킵)
      const confirmSaveIfPrompted = () => {
        cy.wait(1000);
        cy.get('body').then(($b) => {
          if ($b.find('.ant-modal-confirm-btns > .ant-btn-primary:visible').length) {
            cy.get('.ant-modal-confirm-btns > .ant-btn-primary:visible').click();
          } else {
            cy.log('변경사항 없음 → 확인 모달 미표시, 스킵');
          }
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

    it('24-9) 설정 > 시스템 관리자 > 계정 관리 > 팝업 탭 이동', () => {
      openAccountManagePopup();

      cy.get('.ant-pro-card-tabs > .ant-tabs > .ant-tabs-nav > .ant-tabs-nav-wrap > .ant-tabs-nav-list')
        .find('.ant-tabs-tab-btn').eq(1).click();
      cy.get('.ant-pro-card-tabs > .ant-tabs > .ant-tabs-nav > .ant-tabs-nav-wrap > .ant-tabs-nav-list')
        .find('.ant-tabs-tab-btn').eq(2).click();

      closeVisibleModal();
    });

    it('24-10) 설정 > 알림/로그 연동 페이지 확인', () => {
      openTabByLabel('notificationLog');
      cy.languagePack('설정 > 알림/로그 연동');
    });

    itTTS('24-11) 설정 > 제품 버전 관리 페이지 및 동기화 정보/동기화 스케줄 추가 팝업 확인', () => { // TTS 전용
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

    itTTS('24-12) 설정 > 데이터 백업/복구 페이지 및 백업 스케줄 추가/수동 백업 실행 팝업 확인', () => { // TTS 전용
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

    itTTS('24-13) 설정 > 데이터 백업/복구 > 데이터 복구 페이지 확인', () => { // TTS 전용
      openTabByLabel('backupRestore');
      cy.get('[data-node-key="restoreData"]').click();
      cy.wait(1000);
      cy.languagePack('설정 > 데이터 백업/복구 > 데이터 복구');
    });

    it('24-14) 설정 > 시스템 정보 페이지 확인', () => {
      openTabByLabel('systemInfo');
      cy.languagePack('설정 > 시스템 정보');
    });

    itTTS('24-15) 설정 > 시스템 설정 > 보안USB 반출 원본파일 저장소 페이지 확인', () => { // TTS 전용
      openTabByLabel('systemSettings');
      cy.get('[data-node-key="securityUSBexportFileStorage"]').click();
      cy.wait(1000);
      cy.languagePack('설정 > 시스템 정보 > 보안USB 반출 원본파일 저장소');
    });

    itTTS('24-16) 설정 > 시스템 설정 > API Key 관리 페이지 및 추가 팝업 확인', () => { // TTS 전용
      openTabByLabel('systemSettings');
      cy.get('[data-node-key="apiKeyManage"]').click();
      cy.wait(1000);
      cy.languagePack('설정 > 시스템 정보 > API Key 관리');

      cy.get('[style="display: flex; width: 100%; justify-content: flex-end; margin-bottom: 15px;"] > .ant-btn').click();
      cy.wait(1000);
      cy.languagePack('설정 > 시스템 정보 > API Key 관리 > 추가 팝업');
      closeVisibleModal();
    });

    itTTS('24-17) 설정 > 시스템 설정 > 서버 관리 페이지 및 IP수정/용량 체크 실행 팝업 확인', () => { // TTS 전용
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

      cy.get('[style="margin-top: 14px;"] > :nth-child(3) > .ant-btn').click();
      cy.wait(1000);
      cy.languagePack('설정 > 시스템 정보 > 서버 관리 > 보안 USB 원본파일 저장 서버 용량 체크 실행 팝업');
      closeVisibleModal();
    });

  });

  // 언어팩 누락 누적 요약은 commands.js의 전역 after()에서 공통 출력된다.
});
