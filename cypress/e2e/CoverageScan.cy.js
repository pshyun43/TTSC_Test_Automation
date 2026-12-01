// =====================================================================
// 화면 요소 인벤토리 수집 스펙 (검증 아님 / 커버리지 조사 도구)
//
// 목적: 제품 화면에 실제로 존재하는 메뉴 · 하위 탭 · 버튼을 DOM 에서 발견해
//       JSON 으로 남긴다. 이후 scripts/coverage-report.cjs 가 이 목록과
//       TTS_TTSC_Auto.cy.js 가 실제로 다루는 요소를 대조해
//       "테스트가 건드리지 않는 화면/버튼" 을 뽑아낸다.
//
// ColumnSettingDump.cy.js 와의 차이:
//   덤프 스펙의 하위 탭 목록은 TTS_TTSC_Auto.cy.js 에서 손으로 복사한 것이라
//   스펙이 모르는 탭은 덤프도 모른다. 이 스펙은 목록을 받지 않고 DOM 을 읽는다.
//   그래서 제품에 새로 생긴 탭이 여기서 드러난다.
//
// 이 스펙은 아무 버튼도 누르지 않는다(메뉴 이동 제외). 데이터가 바뀌지 않는다.
//
// 실행:
//   npx cypress run --spec cypress/e2e/CoverageScan.cy.js
//   (일부 영역만) --env scanOnly=status   ← status | log | policy | settings
//
// 결과:
//   cypress/results/coverage-inventory.json
// =====================================================================

// 실행 모드 — --env mode=TTS|TTS_CC|TTSC|TTSC_STG 로 지정 (기본 TTS)
const MODE = String(Cypress.env('mode') || 'TTS').trim().toUpperCase();

// 화면 라벨을 사람이 읽기 위한 수집이므로 한국어로 고정한다.
const LANG = 'KR';

const MODE_CONFIG = {
  TTS: { loginCommand: 'loginTTS', id: 'admin01', password: '!Incasys1' },
  TTS_CC: { loginCommand: 'loginTTS_CC', id: 'admin01', password: '!Incasys0' }, // CC인증 형상 (엔드포인트 메뉴만 제공)
  TTSC: { loginCommand: 'loginTTSC', id: 'pshyun43@inca.co.kr', password: 'Kjs11211!!' },
  TTSC_STG: { loginCommand: 'loginTTSC_STG', id: 'pshyun43@inca.co.kr', password: '!Incasys0' },
};
if (!MODE_CONFIG[MODE]) {
  throw new Error(`알 수 없는 MODE: "${MODE}" — --env mode= 값은 'TTS' | 'TTS_CC' | 'TTSC' | 'TTSC_STG' 중 하나여야 합니다.`);
}

const ONLY = Cypress.env('scanOnly') || null;

// 2depth 메뉴 링크. 4개 영역 모두 같은 구조라 영역별 분기가 필요 없다.
const MENU_LINK = '.ant-menu-title-content > a';

const AREAS = [
  { key: 'status',   name: '현황', url: '/organization/agentnow',      hrefPrefix: '/organization/' },
  { key: 'log',      name: '로그', url: '/log/agent',                  hrefPrefix: '/log/' },
  { key: 'policy',   name: '정책', url: '/policy/agentPolicy',         hrefPrefix: '/policy/' },
  { key: 'settings', name: '설정', url: '/settings/system/systemAdmin', hrefPrefix: '/settings/' },
];

const inventory = [];

const loginByMode = () =>
  cy[MODE_CONFIG[MODE].loginCommand](
    MODE_CONFIG[MODE].id,
    MODE_CONFIG[MODE].password,
    { useSession: true, lang: LANG },
  );

const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();

// CSS 모듈 클래스(disk_size_check_btn___dsxZQ)에서 해시를 뗀 앞부분.
// 해시는 빌드마다 바뀌므로 앞부분만 식별자로 쓴다.
const moduleClassBase = (className) => {
  const token = (className || '').split(/\s+/).find((c) => c.includes('___'));
  return token ? token.split('___')[0] : null;
};

// 좌측 조직도를 접어 하위 탭이 화면 밖으로 밀리는 것을 막는다.
// 밀린 탭은 숨김 처리되지만 [data-node-key] 는 DOM 에 남아 수집에는 영향이 없다.
// 그래도 접어두면 버튼 가시성 판정이 실제 사용 상태에 가까워진다.
const collapseOrgTree = () => {
  cy.get('body').then(($b) => {
    const btn = '.organization_tree_showbtn';
    if ($b.find(btn).filter(':visible').length) {
      cy.get(btn).filter(':visible').first().click({ force: true });
      cy.wait(500);
    }
  });
};

// 현재 화면의 하위 탭과 버튼을 수집한다.
//
// 하위 탭: :visible 을 걸지 않는다. 탭이 넘쳐 가려져도 화면에는 존재하는 것이고,
//          가려진 탭이야말로 테스트가 놓치기 쉬운 대상이다.
// 버튼:    반대로 :visible 을 건다. antd 는 닫힌 모달/드롭다운을 DOM 에 남겨두므로
//          거르지 않으면 현재 화면에 없는 버튼까지 섞인다.
const scanCurrentScreen = (area, menuName, menuHref) => {
  cy.get('body').then(($b) => {
    const tabs = $b.find('[data-node-key]').toArray().map((el) => ({
      nodeKey: el.getAttribute('data-node-key'),
      text: clean(el.innerText),
      active: el.classList.contains('ant-tabs-tab-active'),
    }));

    const buttons = $b.find('.ant-btn').filter(':visible').toArray().map((el) => ({
      text: clean(el.innerText),
      moduleClass: moduleClassBase(el.className),
      disabled: el.disabled === true || el.classList.contains('ant-btn-disabled'),
      // 아이콘만 있는 버튼은 텍스트가 없으므로 아이콘 종류로 구분한다
      icon: clean((el.querySelector('.anticon') || {}).className || '')
        .split(' ').find((c) => c.startsWith('anticon-')) || null,
    }));

    cy.log(`${area} > ${menuName}: 탭 ${tabs.length} / 버튼 ${buttons.length}`);
    inventory.push({ area, menu: menuName, href: menuHref, tabs, buttons });
  });
};

AREAS.filter(({ key }) => !ONLY || ONLY === key).forEach(({ key, name, url, hrefPrefix }) => {
  describe(`${name} - 화면 요소 수집`, () => {
    beforeEach(() => {
      cy.viewport(1440, 900);
      loginByMode();
      cy.chooseVisit(url);
      cy.wait(1500);
    });

    it(`${name} 메뉴 전체 스캔`, () => {
      // 메뉴를 먼저 href 로 확정해 둔다.
      // 클릭할 때마다 화면이 다시 그려져 인덱스로 잡으면 어긋날 수 있다.
      // 영역 밖으로 나가는 링크(상단 대시보드 등)는 hrefPrefix 로 걸러낸다.
      cy.get(MENU_LINK).then(($links) => {
        const menus = $links.toArray()
          .map((el) => ({ text: clean(el.innerText), href: el.getAttribute('href') || '' }))
          .filter((m) => m.href.startsWith(hrefPrefix));

        cy.log(`${name} 메뉴 ${menus.length}개 발견: ${menus.map((m) => m.text).join(' / ')}`);

        menus.forEach(({ text, href }) => {
          cy.get(`${MENU_LINK}[href="${href}"]`).first().click({ force: true });
          cy.wait(2000);
          collapseOrgTree();
          scanCurrentScreen(name, text, href);
        });
      });
    });
  });
});

after(() => {
  const totalTabs = inventory.reduce((n, p) => n + p.tabs.length, 0);
  const totalButtons = inventory.reduce((n, p) => n + p.buttons.length, 0);

  cy.log(`수집 완료: ${inventory.length}개 화면 / 탭 ${totalTabs} / 버튼 ${totalButtons}`);

  cy.writeFile('cypress/results/coverage-inventory.json', {
    collectedAt: new Date().toISOString(),
    mode: MODE,
    lang: LANG,
    screens: inventory,
  }, { log: true });
});
