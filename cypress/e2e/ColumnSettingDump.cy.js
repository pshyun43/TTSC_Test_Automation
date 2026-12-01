// =====================================================================
// 화면 데이터 수집 스펙 (검증 아님 / 데이터 수집 도구)
//
// 목적: 각 페이지에서 두 가지를 실제 화면에서 수집해 JSON 으로 저장한다.
//   1) 컬럼 — '컬럼 표시' 드롭다운을 열고 '초기화' 후 복원된 순서/체크 상태
//      → TTS_TTSC_Auto.cy.js 의 ...DEFAULT_COLUMNS 배열로 사용
//      → 상위 탭(기본 하위 탭)만 수집한다
//   2) 필터 — 필터 영역(.ant-pro-form-light-filter-container)의 칩 라벨
//      → cy.filltering 의 extraAllowed 목록으로 사용
//      → 상위 탭 + 모든 하위 탭을 수집한다
//
// 실행:
//   npx cypress run --spec cypress/e2e/ColumnSettingDump.cy.js
//   (현황만) --env dumpOnly=status
//   (로그만) --env dumpOnly=log
//   (소프트웨어 보안USB 만) --env dumpOnly=swusb   ← 현황·로그의 해당 메뉴만
//   (언어)   --env dumpLang=EN     ← 기본 KR. 필터 라벨은 4개 언어분이 필요하다.
//
// 결과:
//   cypress/results/column-setting-defaults.json   (컬럼 / 언어 무관)
//   cypress/results/page-filters-<LANG>.json       (필터 / 언어별로 파일 분리)
// =====================================================================

// 실행 모드 — --env mode=TTS|TTS_CC|TTSC|TTSC_STG 로 지정 (기본 TTS)
const MODE = String(Cypress.env('mode') || 'TTS').trim().toUpperCase();

// 수집한 컬럼명이 기대값 배열의 ko 라벨로 그대로 들어가므로 기본은 한국어다.
// (--env lang=... 은 본 스펙용이라 여기서는 참조하지 않는다)
const LANG = Cypress.env('dumpLang') || 'KR';

const MODE_CONFIG = {
  TTS: { loginCommand: 'loginTTS', id: 'admin01', password: '!Incasys1' },
  TTS_CC: { loginCommand: 'loginTTS_CC', id: 'admin01', password: '!Incasys0' }, // CC인증 형상 (엔드포인트 메뉴만 제공)
  TTSC: { loginCommand: 'loginTTSC', id: 'pshyun43@inca.co.kr', password: 'Kjs11211!!' },
  TTSC_STG: { loginCommand: 'loginTTSC_STG', id: 'pshyun43@inca.co.kr', password: '!Incasys0' },
};
if (!MODE_CONFIG[MODE]) {
  throw new Error(`알 수 없는 MODE: "${MODE}" — --env mode= 값은 'TTS' | 'TTS_CC' | 'TTSC' | 'TTSC_STG' 중 하나여야 합니다.`);
}

const isTTS = MODE === 'TTS';
const ONLY = Cypress.env('dumpOnly') || null;   // 'status' | 'log' | 'swusb' | null(전체)
// dumpOnly=swusb 이면 이름에 '소프트웨어 보안USB' 가 들어간 메뉴만 남긴다
const wanted = (tab) => ONLY !== 'swusb' || tab.name.includes('소프트웨어 보안USB');

const SETTING_BTN = '.ant-pro-table-list-toolbar-setting-items > :nth-child(2) > .anticon > svg';

// 필터 영역 — cy.filltering 이 검사하는 컨테이너와 그 안의 개별 필터 칩
const FILTER_CONTAINER = '.ant-pro-form-light-filter-container';
const FILTER_CHIP = `${FILTER_CONTAINER} .ant-pro-core-field-label`;

// 수집 결과 — describe 두 곳에서 공유하고 루트 after() 에서 한 번에 기록한다
const results = [];
const filterResults = [];

const loginByMode = () =>
  cy[MODE_CONFIG[MODE].loginCommand](
    MODE_CONFIG[MODE].id,
    MODE_CONFIG[MODE].password,
    { useSession: true, lang: LANG },
  );

// 현재 화면의 필터 칩 라벨 수집.
// antd Tabs 는 비활성 탭 패널을 DOM 에 남겨두므로 반드시 :visible 로 걸러야
// 이전 하위 탭의 필터가 섞이지 않는다.
const dumpFilters = (label) => {
  cy.get('body').then(($b) => {
    const $container = $b.find(FILTER_CONTAINER).filter(':visible');
    if (!$container.length) {
      cy.log(`${label}: 필터 영역 없음 → 스킵`);
      return;
    }
    const labels = $b.find(FILTER_CHIP).filter(':visible').toArray()
      .map((el) => (el.innerText || '').replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    // 칩 셀렉터가 안 맞는 화면을 대비해 컨테이너 원문도 함께 남긴다
    const rawText = ($container.first().text() || '').replace(/\s+/g, ' ').trim();

    cy.log(`${label} 필터 ${labels.length}개: ${labels.join(' / ')}`);
    filterResults.push({ label, filters: labels, rawText });
  });
};

// 현재 화면의 컬럼 표시 기본값 수집. 설정 버튼이 없는 페이지는 건너뛴다.
const dumpCurrent = (label) => {
  cy.get('body').then(($b) => {
    if (!$b.find(SETTING_BTN).filter(':visible').length) {
      cy.log(`${label}: 컬럼 표시 설정 버튼 없음 → 스킵`);
      return;
    }
    cy.dumpColumnSettingDefaults(label).then((r) => {
      if (!r || !Array.isArray(r.columns)) {
        cy.log(`${label}: 수집 결과 형태가 올바르지 않음 → 스킵`);
        return;
      }
      cy.log(`${label} 컬럼 ${r.columns.length}개 수집`);
      results.push(r);
    });
  });
};

// 좌측 조직도를 접어 하위 탭 영역의 가로 폭을 확보한다.
//
// EN/JP 처럼 라벨이 긴 언어에서는 하위 탭이 화면 밖으로 밀려 :visible 에 걸리지 않고
// "하위 탭 없음"으로 스킵된다(보안USB 의 관리번호/점검대장/원본파일 저장소가 그랬다).
// 기존 11-8 테스트가 같은 이유로 쓰는 방식이다.
//
// 각 it() 은 chooseVisit 으로 새로 진입하므로 조직도는 항상 펼쳐진 상태에서 시작한다.
// 따라서 한 번만 누르면 접힌다(두 번 누르면 다시 펼쳐지므로 테스트당 1회만 호출할 것).
const collapseOrgTree = () => {
  cy.get('body').then(($b) => {
    const btn = '.organization_tree_showbtn';
    if (!$b.find(btn).filter(':visible').length) {
      cy.log('조직도 접기 버튼 없음 → 스킵');
      return;
    }
    cy.get(btn).filter(':visible').first().click({ force: true });
    cy.wait(1000);
  });
};

// 하위 탭으로 이동한 뒤 필터를 수집한다.
// sub.nodeKey 가 있으면 [data-node-key] 로, sub.tabText 가 있으면 탭 텍스트로 찾는다.
const dumpSubTabFilters = (parentName, sub) => {
  const label = `${parentName} > ${sub.name}`;

  if (sub.nodeKey) {
    cy.get('body').then(($b) => {
      const sel = `[data-node-key="${sub.nodeKey}"]`;
      // :visible 을 요구하면 안 된다. 탭바가 넘칠 때 뒤쪽 탭은 '더보기'로 밀려
      // 숨은 상태가 되는데, force 로는 정상 클릭된다.
      // (EN/JP 에서 '원본파일 저장소'가 수집되지 않던 원인)
      if (!$b.find(sel).length) {
        cy.log(`${label}: 하위 탭(${sub.nodeKey}) 없음 → 스킵`);
        return;
      }
      cy.get(sel).first().click({ force: true });
      cy.wait(2500);

      // 실제로 전환됐는지 확인 — 안 바뀌었으면 엉뚱한 화면을 수집하지 않도록 건너뛴다
      cy.get('body').then(($b2) => {
        if (!$b2.find(`${sel}.ant-tabs-tab-active`).length) {
          cy.log(`${label}: 탭이 활성화되지 않음 → 수집 스킵`);
          return;
        }
        dumpFilters(label);
      });
    });
    return;
  }

  cy.get('body').then(($b) => {
    const $tabs = $b.find('[role="tab"]')
      .filter((i, el) => sub.tabText.test((el.innerText || '').trim()));
    if (!$tabs.length) {
      cy.log(`${label}: 하위 탭 없음 → 스킵`);
      return;
    }
    cy.wrap($tabs.first()).click({ force: true });
    cy.wait(2500);
    dumpFilters(label);
  });
};

// =====================================================================
// 1) 현황 — 2depth 메뉴 + 각 메뉴의 하위 탭
//    하위 탭 키(data-node-key)는 TTS_TTSC_Auto.cy.js 에서 그대로 가져왔다.
//    TTSC 는 자산관리 메뉴가 없어 6개다. 메뉴 셀렉터가 순서(order) 기반이라
//    order 를 고정값으로 두면 TTSC 에서 정책 화면이 '자산관리'로 수집되므로,
//    모드별 목록을 만든 뒤 순서대로 번호를 매긴다.
// =====================================================================
const STATUS_TABS = [
  { name: '현황 > 에이전트', subs: [] },
  {
    name: '현황 > 엔드포인트',
    subs: isTTS ? [{ nodeKey: 'quarantine', name: '검역소' }] : [], // TTSC 는 검역소 탭 없음
  },
  {
    name: '현황 > 매체제어',
    subs: [
      { nodeKey: 'mediaUseConnect', name: '매체 사용 신청' },
      { nodeKey: 'normalUSBUseconnect', name: '일반 USB 사용 신청' },
      { nodeKey: 'externalStorageException', name: '저장장치 관리' },
      { nodeKey: 'hIDKeyboardSetting', name: 'HID 장치 관리' },
    ],
  },
  {
    name: '현황 > 보안USB',
    subs: [
      { nodeKey: 'deviceInfo', name: '장치관리' },
      { nodeKey: 'sercurityUSBexportInfo', name: '보안 USB 반출' },
      { nodeKey: 'sercurityUSBImportInfo', name: '보안 USB 반입' },
      { nodeKey: 'sercurityUSBResetInfo', name: '보안 USB 비밀번호 재설정' },
      { nodeKey: 'sercurityUSBIssueRequest', name: '보안 USB 사전발급신청' },
      { nodeKey: 'manageNumberInfo', name: '관리번호' },
      { nodeKey: 'checkListInfo', name: '점검대장' },
    ],
  },
  // TTS 전용 메뉴. 보안USB 다음(order 4)에 있어 뒤의 자산관리·정책·명령전송이 한 칸씩 밀린다
  ...(isTTS ? [{
    name: '현황 > 소프트웨어 보안USB',
    wait: 6000, // 목록이 늦게 떠서 2초로는 필터·컬럼 설정이 아직 없다
    subs: [
      { nodeKey: 'sercurityUSBexportInfo', name: '보안 USB 반출' },
      { nodeKey: 'sercurityUSBImportInfo', name: '보안 USB 반입' },
      { nodeKey: 'sercurityUSBResetInfo', name: '보안 USB 비밀번호 재설정' },
      { nodeKey: 'sercurityUSBIssueRequest', name: '보안 USB 생성 신청' },
      { nodeKey: 'sercurityUSBDisuseInfo', name: '보안 USB 반납신청' },
      { nodeKey: 'manageNumberInfo', name: '관리번호' },
      { nodeKey: 'checkListInfo', name: '점검대장' },
    ],
  }] : []),
  ...(isTTS ? [{
    name: '현황 > 자산관리',
    subs: [
      { tabText: /시스템 반출|System Export|システム持ち出し|系统导出/, name: '시스템 반출' },
      { tabText: /시스템 반입|System Import|システム持ち込み|系统导入/, name: '시스템 반입' },
    ],
  }] : []),
  { name: '현황 > 정책', subs: [] },
  { name: '현황 > 명령전송', subs: [] },
].map((tab, order) => ({ ...tab, order })).filter(wanted);

const statusTabSelector = (order) =>
  `[style="opacity: 1; order: ${order};"] > .ant-menu-title-content > a`;

if (ONLY !== 'log') {
  describe('현황 - 컬럼/필터 수집', () => {
    beforeEach(() => {
      cy.viewport(1440, 900);
      loginByMode();
      cy.chooseVisit('/organization/agentnow');
      cy.wait(1000);
    });

    STATUS_TABS.forEach(({ order, name, subs, wait = 2000 }) => {
      it(`${name} 수집`, () => {
        cy.get('body').then(($body) => {
          if (!$body.find(statusTabSelector(order)).length) {
            cy.log(`${name} 탭 없음 → 스킵`);
            return;
          }
          cy.get(statusTabSelector(order)).click();
          cy.wait(wait);

          // 기본 하위 탭: 필터 + 컬럼
          dumpFilters(name);
          dumpCurrent(name);

          // 나머지 하위 탭: 필터만
          // 하위 탭이 잘려 안 보이는 언어가 있어 조직도를 접고 순회한다
          if (subs.length) collapseOrgTree();
          subs.forEach((sub) => dumpSubTabFilters(name, sub));
        });
      });
    });
  });
}

// =====================================================================
// 2) 로그 — 상위 탭 + 각 탭의 하위 탭
// =====================================================================
const LOG_TAB_LABEL = {
  agent: /에이전트|Agent|エージェント|代理/,
  endpoint: /엔드포인트|Endpoint|エンドポイント|端点/,
  firewall: /방화벽|Firewall|ファイアウォール|防火墙/,
  media: /매체제어|Media\s*Control|デバイス制御|媒体控制/,
  securityUsb: /보안\s*USB|Secure\s*USB|Security\s*USB|セキュリティUSB|安全USB/,
  selfProtect: /자체\s*보호|Self[-\s]*Protection|自己保護|自我保护/,
  assetManage: /자산관리|Asset\s*Management|資産管理|资产管理/,
  server: /서버|Server|サーバー|服务器/,
};

const LOG_TABS = [
  {
    key: 'agent',
    name: '로그 > 에이전트',
    subs: [
      { nodeKey: 'integrityLog', name: '무결성 검증' },
      { nodeKey: 'selfTestLog', name: '자체 검증' },
      { nodeKey: 'logCollection', name: '로그 수집' },
      { nodeKey: 'event', name: '이벤트' },
    ],
  },
  {
    key: 'endpoint',
    name: '로그 > 엔드포인트',
    subs: [
      { nodeKey: 'aptLog', name: '행위 기반' },
      { nodeKey: 'mbrLog', name: 'MBR 보호' },
      { nodeKey: 'ransomLog', name: '랜섬 웨어' },
      { nodeKey: 'medicLog', name: '악성 코드' },
      ...(isTTS ? [{ nodeKey: 'quarantineLog', name: '검역소' }] : []), // TTSC 는 검역소 탭 없음
    ],
  },
  {
    key: 'firewall',
    name: '로그 > 방화벽',
    subs: [
      { nodeKey: 'intrusionBlockLog', name: '침입 차단' },
      { nodeKey: 'intrusionPreventionLog', name: '침입 방지' },
      { nodeKey: 'sharedFolderBlock', name: '공유폴더 차단' },
      { nodeKey: 'siteBlock', name: '사이트 차단' },
      { nodeKey: 'stealthBlock', name: '스텔스 차단' },
      { nodeKey: 'abnormalPacketBlock', name: '이상 패킷 차단' },
      { nodeKey: 'programAuth', name: '프로그램 인증' },
    ],
  },
  {
    key: 'media',
    name: '로그 > 매체제어',
    subs: [
      { nodeKey: 'MediaLog', name: '매체 사용' },
      { nodeKey: 'GeneralUSbUSeRegister', name: 'USB 장치 사용' },
      { nodeKey: 'StorageDevice', name: '저장장치 관리' },
      { nodeKey: 'HIDKeyboardLog', name: 'HID 장치 관리' },
      { nodeKey: 'MediaEvent', name: '이벤트' },
    ],
  },
  {
    key: 'securityUsb',
    name: '로그 > 보안USB',
    subs: [
      { nodeKey: 'integrity', name: '무결성 검증' },
      { nodeKey: 'selfTest', name: '자체 검증' },
      { nodeKey: 'carryOut', name: '보안 USB 반출' },
      { nodeKey: 'carryIn', name: '보안 USB 반입' },
      { nodeKey: 'malware', name: '악성코드 검사' },
      { nodeKey: 'resetPassword', name: '보안 USB 비밀번호 재설정' },
      ...(isTTS ? [{ nodeKey: 'issueRequest', name: '보안 USB 사전발급신청' }] : []),
      { nodeKey: 'history', name: '사용 이력' },
      ...(isTTS ? [{ nodeKey: 'originalFileStorage', name: '원본파일 저장소' }] : []),
      { nodeKey: 'policyUsbEvent', name: '이벤트' },
    ],
  },
  // TTS 전용 메뉴. 라벨이 '보안USB' 정규식과 겹치므로 주소(href)로 찾는다
  ...(isTTS ? [{
    href: '/log/vmslog',
    name: '로그 > 소프트웨어 보안USB',
    subs: [
      { nodeKey: 'integrity', name: '무결성 검증' },
      { nodeKey: 'selfTest', name: '자체 검증' },
      { nodeKey: 'carryOut', name: '보안 USB 반출' },
      { nodeKey: 'carryIn', name: '보안 USB 반입' },
      { nodeKey: 'resetPassword', name: '보안 USB 비밀번호 재설정' },
      { nodeKey: 'issueRequest', name: '보안 USB 생성 신청' },
      { nodeKey: 'disuse', name: '보안 USB 반납신청' },
      { nodeKey: 'history', name: '사용 이력' },
      { nodeKey: 'originalFileStorage', name: '원본파일 저장소' },
      { nodeKey: 'policyUsbEvent', name: '이벤트' },
    ],
  }] : []),
  ...(isTTS ? [{
    key: 'assetManage',
    name: '로그 > 자산관리',
    subs: [
      { tabText: /시스템 반출|System Takeout|システム持ち出し|系统导出/, name: '시스템 반출' },
      { tabText: /시스템 반입|System Import|システム持ち込み|系统导入/, name: '시스템 반입' },
      { tabText: /무단 반출|Unauthorized Export|無断持ち出し|非法导出/, name: '무단 반출' },
      {
        tabText: /프로그램 실행 차단|Program Execution Block|プログラム実行ブロック|程序执行拦截/,
        name: '프로그램 실행 차단',
      },
    ],
  }] : []),
  { key: 'selfProtect', name: '로그 > 자체보호', subs: [] },
  {
    key: 'server',
    name: '로그 > 서버',
    subs: isTTS
      ? [
        { nodeKey: 'IntegrityLog', name: '무결성 검증' },
        { nodeKey: 'SelfTestLog', name: '자체 검증' },
        { nodeKey: 'Update', name: '업데이트' },
        { nodeKey: 'AdminWorkLog', name: '관리자 작업이력' },
        { nodeKey: 'commandSend', name: '명령전송' },
      ]
      : [],
  },
].filter(wanted);

if (ONLY !== 'status') {
  describe('로그 - 컬럼/필터 수집', () => {
    beforeEach(() => {
      cy.viewport(1440, 900);
      loginByMode();
      cy.chooseVisit('/log/agent');
      cy.wait(1500);
    });

    LOG_TABS.forEach(({ key, href, name, subs }) => {
      it(`${name} 수집`, () => {
        if (href) cy.get(`.ant-menu-title-content > a[href$="${href}"]`).click({ force: true });
        else cy.contains('.ant-menu-title-content > a', LOG_TAB_LABEL[key]).click({ force: true });
        cy.wait(2500);

        // 기본 하위 탭: 필터 + 컬럼
        dumpFilters(name);
        dumpCurrent(name);

        // 나머지 하위 탭: 필터만
        // 하위 탭이 잘려 안 보이는 언어가 있어 조직도를 접고 순회한다
        if (subs.length) collapseOrgTree();
        subs.forEach((sub) => dumpSubTabFilters(name, sub));
      });
    });
  });
}

// =====================================================================
// 결과 기록 — 모든 describe 가 끝난 뒤 한 번만 수행
// =====================================================================
after(() => {
  // 스펙에 그대로 붙여 넣을 수 있는 형태로 변환.
  // 라벨에 따옴표가 섞여도 안전하도록 JSON.stringify 로 인용한다.
  const columnSnippets = results
    .filter((r) => r && Array.isArray(r.columns))
    .map(({ label, columns }) => {
      const lines = columns
        .map((c) => `      { ko: ${JSON.stringify(c.title)}, checked: ${c.checked ? 'true ' : 'false'} },`)
        .join('\n');
      return `// ── ${label} (${columns.length}개) ──\nconst DEFAULT_COLUMNS = [\n${lines}\n];`;
    });

  const filterSnippets = filterResults.map(({ label, filters }) =>
    `// ── ${label} (${filters.length}개) ──\n`
    + `extraAllowed: [\n  ${filters.map((f) => JSON.stringify(f)).join(', ')},\n],`);

  // eslint-disable-next-line no-console
  console.log('\n===== 컬럼 =====\n' + columnSnippets.join('\n\n')
    + '\n\n===== 필터 =====\n' + filterSnippets.join('\n\n') + '\n');
  Cypress.log({
    name: 'DUMP',
    message: `컬럼 ${results.length}개 페이지 / 필터 ${filterResults.length}개 페이지`,
  });

  cy.writeFile('cypress/results/column-setting-defaults.json', {
    generatedAt: new Date().toISOString(),
    mode: MODE,
    lang: LANG,
    pageCount: results.length,
    pages: results,
    snippets: columnSnippets,
  });

  // 필터 라벨은 언어별로 다르므로 파일명에 언어를 붙여 4개 언어분이 쌓이도록 한다.
  cy.writeFile(`cypress/results/page-filters-${LANG}.json`, {
    generatedAt: new Date().toISOString(),
    mode: MODE,
    lang: LANG,
    pageCount: filterResults.length,
    pages: filterResults,
    snippets: filterSnippets,
  });
});
