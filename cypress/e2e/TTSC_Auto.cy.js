// =====================================================================
// TTSC 페이지 전환 동작 자동화 테스트
//  - 페이지 이동 / 팝업 열고 닫기 + 언어팩 누락 검사 (cy.languagePack)
//  - 에러 탐지: uncaught exception / console.error / HTTP 4xx·5xx / 화면 에러 UI
//    (탐지 로직은 cypress/support/commands.js 의 "에러 탐지" 섹션 참고)
//  - 실행 옵션(환경변수):
//      failOnUncaughtException=false : 앱 JS 에러 발생 시 기록만 하고 계속 진행
//      failOnDetectedErrors=true     : 탐지된 에러가 있으면 해당 테스트 실패 처리
// =====================================================================

// === 계정 (환경변수로 덮어쓰기 가능: --env TTSC_ID=...,TTSC_PW=...) ===
const ACCOUNT = {
  id: Cypress.env('TTSC_ID') || 'pshyun43@inca.co.kr',
  pw: Cypress.env('TTSC_PW') || '!Incasys0',
};

// === 대기 시간 상수 ===
const WAIT = {
  SHORT: 1000,
  MEDIUM: 1500,
  LONG: 2000,
  TABLE: 2500, // 전체 체크박스 선택 후 테이블 갱신 대기
};

// === 공통 셀렉터 ===
const SEL = {
  // 2depth 메뉴 탭 (order 값으로 구분)
  menuTab: (order) => `[style="opacity: 1; order: ${order};"] > .ant-menu-title-content > a`,
  // 좌측 트리 메뉴 n번째 노드
  treeNode: (nth) => `:nth-child(${nth}) > .ant-tree-node-content-wrapper > .ant-tree-title`,
  // data-node-key 기반 탭
  dataTab: (key) => `[data-node-key="${key}"]`,
  // 현황 페이지 전체 선택 체크박스
  statusCheckbox: '[style="display: flex; align-items: center; gap: 8px;"] > .ant-checkbox-wrapper > .ant-checkbox > .ant-checkbox-input',
  // 언어 선택 드롭다운
  languageSelect: '.ant-row > .ant-select > .ant-select-selector > .ant-select-selection-item',
  // 도움말 버튼
  helpButton: '.icon_btn____ARMy',
};

// ProTable 우측 툴바의 버튼 영역 (추가/불러오기 팝업 열기용 공통 셀렉터)
const TOOLBAR_BTN_AREA =
  '.ant-pro-card > .ant-pro-card-body > .ant-pro-table-list-toolbar > .ant-pro-table-list-toolbar-container > .ant-pro-table-list-toolbar-right > [style="display: flex; align-items: center; gap: 8px;"] > div';
const addBtn = (prefix, btn = '.ant-btn-default') => `${prefix} > ${TOOLBAR_BTN_AREA} > ${btn}`;

// =====================================================================
// 공통 동작 헬퍼
// =====================================================================

// 현재 화면에 보이는 모달 닫기 (닫힌 모달이 DOM에 남아있어도 안전)
const closeVisibleModal = () =>
  cy.get('.ant-modal-wrap:visible').find('.ant-modal-close-x').click();

// 2depth 메뉴 탭 순회 (name이 있으면 언어팩 검사 수행)
const cycleMenuTabs = (tabs, repeatCount = 1) => {
  for (let i = 0; i < repeatCount; i++) {
    cy.log(`===== 반복 시작: ${i + 1}회차 =====`);
    tabs.forEach(({ order, name }) => {
      cy.get(SEL.menuTab(order)).click();
      cy.wait(WAIT.SHORT);
      if (name) cy.languagePack(name);
    });
  }
};

// order 배열을 cycleMenuTabs 입력 형태로 변환
const orders = (...nums) => nums.map((order) => ({ order }));

// 요소가 화면에 있을 때만 클릭 (데이터 유무에 따라 표시되는 ⧁ 링크/팝업 버튼용)
const clickIfExists = (selector, desc, { goBack = false, closeModal = false } = {}) => {
  cy.get('body').then(($body) => {
    const $el = $body.find(selector);
    if (!$el.length) {
      cy.log(`${desc}: 대상 요소 없어 클릭하지 않음`);
      return;
    }
    cy.wrap($el.first()).click();
    if (goBack) cy.go('back');
    if (closeModal) closeVisibleModal();
  });
};

// 언어 전환 (CN / EN / JP / KR)
const switchLanguage = (lang) => {
  cy.get(SEL.languageSelect).click();
  cy.get('.ant-select-item-option-content').contains(lang).click();
  cy.wait(WAIT.SHORT);
};

// 팝업 열기 → (언어팩 검사) → 닫기
// waitMs = 0 이면 대기 없이 즉시 언어팩 검사
const openPopup = (selector, name, waitMs = WAIT.SHORT) => {
  cy.get(selector).click();
  if (name) {
    if (waitMs) cy.wait(waitMs);
    cy.languagePack(name);
  }
  closeVisibleModal();
};

// 트리 노드 클릭 → 대기 → (언어팩 검사)
const clickTreeNode = (nth, name, waitMs = WAIT.SHORT) => {
  cy.get(SEL.treeNode(nth)).click();
  cy.wait(waitMs);
  if (name) cy.languagePack(name);
};

// 도움말 가이드 단계 진행 (다음 버튼을 누르며 단계별 언어팩 검사)
const runHelpGuide = (itemIndex, label, steps = 4) => {
  cy.get(`.ant-list-items > :nth-child(${itemIndex})`).click();
  for (let step = 1; step <= steps; step++) {
    cy.wait(WAIT.SHORT);
    cy.languagePack(`${label}${step}`);
    cy.get('.ant-btn-primary').click();
  }
};

describe('TTSC 페이지 전환 동작 자동화 테스트', () => {

  // 실패한 테스트는 화면 캡처 저장
  afterEach(function () {
    if (this.currentTest.state === 'failed') {
      cy.screenshot(`${this.currentTest.title} (failed)`, { capture: 'runner' });
    }
  });

  it('1) 대시보드', () => {
    cy.loginTTSC_STG(ACCOUNT.id, ACCOUNT.pw);
    //cy.loginTTSC(ACCOUNT.id, ACCOUNT.pw);

    cy.wait(WAIT.SHORT);
    cy.document().then((doc) => {
      Cypress.log({ name: '에이전트 대시보드', message: doc.body.innerText });
    });
    cy.languagePack(); // 처리되지 않은 언어팩 확인 및 리스트 출력

    // 사용자명 > 사용자 정보 > 팝업
    cy.get('.name___kZtlh').click();
    cy.wait(WAIT.SHORT);
    cy.get('.ant-dropdown-menu-title-content').contains('사용자 정보').click();
    closeVisibleModal();

    // 언어 페이지 전환 (언어팩 처리 검사할 언어만 주석 해제하세요)
    // switchLanguage('CN'); // 중국어
    switchLanguage('EN');    // 영어
    // switchLanguage('JP'); // 일본어
    // switchLanguage('KR'); // 한국어

    // 대시보드 페이지 2depth 메뉴 순회 (repeatCount로 반복 횟수 설정)
    cycleMenuTabs([
      { order: 1, name: '대시보드 > 엔드포인트' },
      { order: 2, name: '대시보드 > 매체제어' },
      { order: 3, name: '대시보드 > 보안 USB' },
      { order: 0, name: '대시보드 > 에이전트' },
    ], 1);

    // 데이터가 있을 때만 노출되는 ⧁ 링크들 (클릭 후 뒤로가기)
    clickIfExists('.now_card___CN2yS > .ant-card > .ant-card-body > .status_p_style___WBLKZ > a > img', '미해결 이슈', { goBack: true });
    cy.wait(WAIT.SHORT);
    clickIfExists('.status_progress_card_inner___dXSwo > .status_p_style > a > img', '오프라인', { goBack: true });
    cy.wait(WAIT.SHORT);
    clickIfExists('.online_card_link___mZduZ > img', '장기 미접속 에이전트', { goBack: true });
    cy.wait(WAIT.SHORT);
    clickIfExists('.ant-card-body > .status_p_style > a > img', '업데이트 필요', { goBack: true });
    cy.wait(WAIT.SHORT);

    // 기간 라디오 버튼 전환
    const radioGroup = (prefix) =>
      `${prefix} > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .data_btns_box___B_yub > .ant-radio-group`;

    // 이슈 발생 추이 (7일 → 30일 → 24시간)
    const issueTrend = radioGroup(':nth-child(1)');
    cy.get(`${issueTrend} > :nth-child(2) > :nth-child(2)`).click();
    cy.get(`${issueTrend} > :nth-child(3)`).click();
    cy.get(`${issueTrend} > :nth-child(1)`).click();

    // 최근 진행 명령 (7일 → 30일 → 오늘)
    const recentCmd = radioGroup('.ant-col-xxl-16');
    [2, 3, 1].forEach((n) => cy.get(`${recentCmd} > :nth-child(${n})`).click());

    // 최근 진행 명령 팝업 (데이터 있을 때만)
    clickIfExists('.ant-btn > img', '최근 진행 명령 팝업', { closeModal: true });

    cy.wait(WAIT.MEDIUM);
    // 대기 중인 명령 (7일 → 30일 → 오늘)
    const pendingCmd = radioGroup('.ant-col-xxl-8');
    [2, 3, 1].forEach((n) => cy.get(`${pendingCmd} > :nth-child(${n})`).click());

    // 도움말 > 조직도.사용자정보 업로드 방법 (4단계)
    cy.get(SEL.helpButton).click();
    cy.wait(WAIT.SHORT);
    cy.languagePack('대시보드 > 도움말');
    runHelpGuide(1, '대시보드 > 조직도.사용자정보 업로드 방법');

    // 도움말 > 에이전트 미 설치 사용자에게 설치 재요청 방법 (4단계)
    cy.wait(WAIT.SHORT);
    cy.get(SEL.helpButton).click();
    runHelpGuide(2, '대시보드 > 도움말 > 에이전트 미 설치 사용자에게 설치 재요청 방법');
  });

  it('2) 현황', () => {
    cy.viewport(1440, 900);
    cy.wait(WAIT.SHORT);
    cy.chooseVisit('/organization/agentnow');
    cy.wait(WAIT.SHORT);

    // 현황 페이지 2depth 메뉴 순회
    cycleMenuTabs(orders(0, 1, 2, 3, 4, 5), 1);

    // 전체 선택 체크박스 클릭 → 테이블 갱신 대기 → 언어팩 검사
    const checkAndScan = (name, checkbox = SEL.statusCheckbox) => {
      cy.wait(WAIT.SHORT);
      cy.get(checkbox).check();
      cy.wait(WAIT.TABLE);
      cy.languagePack(name);
    };

    // 현황 > 에이전트
    cy.get(SEL.menuTab(0)).click();
    checkAndScan('현황 > 에이전트');

    // 현황 > 엔드포인트
    cy.get(SEL.menuTab(1)).click();
    checkAndScan('현황 > 엔드포인트');

    // 현황 > 매체제어
    cy.get(SEL.menuTab(2)).click();
    checkAndScan('현황 > 매체제어 > 일반정보');
    [
      { key: 'mediaUseConnect', name: '현황 > 매체제어 > 매체 사용 신청' },
      { key: 'normalUSBUseconnect', name: '현황 > 매체제어 > 일반 USB 사용 신청' },
      { key: 'externalStorageException', name: '현황 > 매체제어 > 외장형저장장치 관리' },
      { key: 'hIDKeyboardSetting', name: '현황 > 매체제어 > HID 장치 관리' },
    ].forEach(({ key, name }) => {
      cy.get(SEL.dataTab(key)).click();
      checkAndScan(name);
    });

    // 현황 > 보안USB
    cy.get(SEL.menuTab(3)).click();
    checkAndScan('현황 > 보안USB > 일반정보');
    [
      { key: 'deviceInfo', name: '현황 > 보안USB > 장치관리' },
      { key: 'sercurityUSBexportInfo', name: '현황 > 보안USB > 보안 USB 방출' },
      { key: 'sercurityUSBImportInfo', name: '현황 > 보안USB > 보안 USB 반입' },
      { key: 'manageNumberInfo', name: '현황 > 보안USB > 관리번호', checkbox: '.ant-checkbox-input' },
      { key: 'checkListInfo', name: '현황 > 보안USB > 점검대장' },
    ].forEach(({ key, name, checkbox }) => {
      cy.get(SEL.dataTab(key)).click();
      checkAndScan(name, checkbox);
    });

    // 현황 > 정책
    cy.get(SEL.menuTab(4)).click();
    checkAndScan('현황 > 정책');

    // 현황 > 명령전송
    cy.get(SEL.menuTab(5)).click();
    cy.wait(WAIT.SHORT);
    cy.languagePack('현황 > 명령전송');
  });

  it('3) 정책', () => {
    cy.viewport(1440, 900);
    cy.wait(WAIT.SHORT);
    cy.chooseVisit('/policy/agentPolicy');
    cy.wait(WAIT.SHORT);

    // 정책 페이지 2depth 메뉴 순회
    cycleMenuTabs(orders(0, 1, 2, 3, 4, 5), 2);

    // 정책 > 에이전트
    cy.get(SEL.menuTab(0)).click();
    cy.wait(WAIT.SHORT);
    clickTreeNode(5, '정책 > 엔드포인트 > 업데이트 설정', WAIT.MEDIUM);
    cy.wait(WAIT.MEDIUM);
    openPopup('[style="display: flex; align-items: center; gap: 8px;"] > div > .ant-btn-default',
      '정책 > 에이전트 > 업데이트 설정 > 추가 팝업', WAIT.MEDIUM); // 예약 업데이트 추가 팝업
    cy.wait(WAIT.SHORT);
    cy.get(SEL.treeNode(4)).click(); // 일반 설정

    // 정책 > 엔드포인트
    cy.get(SEL.menuTab(1)).click();
    cy.wait(WAIT.SHORT);
    clickTreeNode(7, '정책 > 검사설정 > 기본 검사');
    clickTreeNode(8, '정책 > 검사설정 > 정밀 검사');
    cy.wait(WAIT.SHORT);
    openPopup(addBtn(':nth-child(4) > .ant-card-body > .ant-pro-table')); // 정밀 검사 추가 팝업
    clickTreeNode(9, '정책 > 검사설정 > 예약 검사');
    cy.wait(WAIT.SHORT);
    openPopup(addBtn('#window_threat_reserved > .ant-card > .ant-card-body > .ant-pro-table')); // 예약 검사 추가 팝업
    clickTreeNode(10, '정책 > 검사설정 > 탐색기 검사');
    clickTreeNode(6, '정책 > 엔드포인트 > 실시간 검사', WAIT.MEDIUM);
    clickTreeNode(11); // 예외설정
    openPopup(addBtn(':nth-child(2) > .ant-card > .ant-card-body > .ant-pro-table')); // 예외 설정 추가 팝업
    cy.get(':nth-child(12) > .ant-tree-switcher').click(); // 스마트보호 펼치기
    clickTreeNode(13, '정책 > 스마트보호 > 랜섬웨어 방지');
    openPopup(addBtn('#window_smartProtect_ransom > :nth-child(3) > .ant-card-body > :nth-child(4)'),
      '정책 > 스마트보호 > 랜섬웨어 방지 > 보호폴더 추가 팝업');
    openPopup(addBtn('#window_smartProtect_ransom > :nth-child(3) > .ant-card-body > :nth-child(7)'),
      '정책 > 스마트보호 > 랜섬웨어 방지 > 예외 프로세스 추가 팝업');
    clickTreeNode(14, '정책 > 스마트보호 > 악성 행위기반 방지');
    openPopup(addBtn('#window_smartProtect_malwareBehaviorBasedProtect > :nth-child(3) > .ant-card-body > :nth-child(4)'),
      '정책 > 스마트보호 > 악성 행위기반 방지 > 예외 파일 설정 추가 팝업');
    openPopup(addBtn('#window_smartProtect_malwareBehaviorBasedProtect > :nth-child(3) > .ant-card-body > :nth-child(7)'),
      '정책 > 스마트보호 > 악성 행위기반 방지 > 예외 프로세스 설정 추가 팝업');
    clickTreeNode(15, '정책 > 스마트보호 > MBR 보호');
    openPopup(addBtn(':nth-child(2) > .ant-card-body > .ant-pro-table'),
      '정책 > 스마트보호 > MBR 보호 > 예외 설정 드라이브 추가 팝업');
    openPopup(addBtn('#window_smartProtect_smartProtect\\.mbrProtect > :nth-child(3) > .ant-card-body > .ant-pro-table'),
      '정책 > 스마트보호 > MBR 보호 > 예외 설정 프로세스 추가 팝업');

    // 정책 > 방화벽
    cy.get(SEL.menuTab(2)).click(); // 일반 설정
    cy.wait(WAIT.SHORT);
    cy.languagePack('정책 > 방화벽 > 일반 설정');
    clickTreeNode(4, '정책 > 방화벽 > 침입 차단 기능');
    openPopup(addBtn('#pages\\/fireWallPolicy\\/TxnetIps > .ant-card > .ant-card-body > .ant-pro-table'),
      '정책 > 방화벽 > 침입 차단 기능 > 침입 차단 추가 팝업');
    clickTreeNode(5, '정책 > 방화벽 > 프로그램 인증 기능');
    openPopup(addBtn('#pages\\/fireWallPolicy\\/AccessControl > .ant-card > .ant-card-body > .ant-pro-table'),
      '정책 > 방화벽 > 프로그램 인증 기능 > 프로그램 인증 추가 팝업');
    clickTreeNode(6, '정책 > 방화벽 > 기타 보안 기능');
    openPopup(addBtn(':nth-child(2) > .ant-card-body > .ant-pro-table'),
      '정책 > 방화벽 > 기타 보안 기능 > 공유 폴더 접근 기능 허용 팝업', 0); // 공유폴더 접근 허용 추가 팝업
    cy.wait(WAIT.SHORT);
    openPopup(addBtn(':nth-child(5) > .ant-card-body > .ant-pro-table'),
      '정책 > 방화벽 > 기타 보안 기능 > 웹사이트 차단 추가 팝업');

    // 정책 > 매체제어
    cy.get(SEL.menuTab(3)).click();
    cy.wait(WAIT.SHORT);
    clickTreeNode(4, '정책 > 매체제어 > 일반설정', WAIT.MEDIUM);
    cy.wait(WAIT.SHORT);
    clickTreeNode(5, '정책 > 매체제어 > USB 개별 장치 관리', WAIT.MEDIUM);
    cy.wait(WAIT.SHORT);
    openPopup(addBtn('#pages\\/mediaControlPolicy\\/usb\\/USBDeviceManage > .ant-pro-table', '.addButton'),
      '정책 > 매체제어 > USB 개별 장치 관리 > USB 개발 장치 관리 추가 팝업');
    openPopup('[style="display: flex; align-items: center; gap: 8px;"] > div > :nth-child(3)',
      '정책 > 매체제어 > USB 개별 장치 관리 > 목록 불러오기');
    clickTreeNode(6, '정책 > 매체제어 > 프로세스 허용/차단', WAIT.MEDIUM);
    cy.wait(WAIT.SHORT);
    openPopup(addBtn('#pages\\/mediaControlPolicy\\/process\\/ProcessPermission > .ant-pro-table'),
      '정책 > 매체제어 > 프로세스 허용/차단 > 프로세스 허용/차단 추가 팝업');
    clickTreeNode(7, '정책 > 매체제어 > 로그 예외 관리');
    openPopup(addBtn('#pages\\/mediaControlPolicy\\/logManagement\\/LogExceptionManagement > .ant-pro-table'),
      '정책 > 매체제어 > 로그 예외 관리 > 로그 예외 관리 추가 팝업');
    clickTreeNode(8, '정책 > 매체제어 > HID 장치 관리');
    openPopup(addBtn('#pages\\/mediaControlPolicy\\/HIDKeyboard\\/HIDKeyboardMain > .ant-pro-table'),
      '정책 > 매체제어 > HID 장치 관리 > HID 장치 관리 추가 팝업');
    clickTreeNode(9, '정책 > 매체제어 > 공유폴더 예외 관리');
    openPopup(addBtn('#pages\\/mediaControlPolicy\\/ShareFolder > .ant-pro-table'),
      '정책 > 매체제어 > 공유폴더 예외 관리 > 공유폴더 예외 관리 추가 팝업');
    clickTreeNode(10, '정책 > 매체제어 > 드라이브 예외 관리');
    openPopup(addBtn('#pages\\/mediaControlPolicy\\/VirtualDisk > .ant-pro-table'),
      '정책 > 매체제어 > 드라이브 예외 관리 > 드라이브 예외 관리 추가 팝업');
    clickTreeNode(3, '정책 > 매체제어 > 매체 권한', WAIT.MEDIUM);

    // 정책 > 보안 USB
    cy.get(SEL.menuTab(4)).click(); // 일반 설정
    cy.wait(WAIT.SHORT);
    cy.languagePack('정책 > 보안 USB > 일반 설정');
    clickTreeNode(4, '정책 > 보안 USB > 장치 설정');
    clickTreeNode(5, '정책 > 보안 USB > 반출 설정'); // 반출입 설정
    openPopup(':nth-child(2) > .take_out_body_area > .ant-btn',
      '정책 > 보안 USB > 반출 설정 > 반입 기준 IP Address 팝업');
    openPopup(':nth-child(3) > .take_out_body_area > .ant-btn',
      '정책 > 보안 USB > 반출 설정 > 반입 기준 PING');

    // 정책 > 자체보호
    cy.get(SEL.menuTab(5)).click(); // 일반 설정
    cy.wait(WAIT.SHORT);
    cy.languagePack('정책 > 자체보호 > 일반 설정');
    clickTreeNode(4, '정책 > 자체보호 > 파일 보호');
    openPopup(addBtn('#pages\\/executionEnvironmentPolicy\\/FileProtect > .ant-pro-table'),
      '정책 > 자체보호 > 파일 보호 > 파일 보호 추가 팝업');
    clickTreeNode(5, '정책 > 자체보호 > 레지스트리 보호');
    openPopup(addBtn('#pages\\/executionEnvironmentPolicy\\/RegistryProtect > .ant-pro-table'),
      '정책 > 자체보호 > 레지스트리 보호 > 레지스토리 보호 추가 팝업');
    clickTreeNode(6, '정책 > 자체보호 > 프로세스 보호');
    openPopup(addBtn('#pages\\/executionEnvironmentPolicy\\/ProcessProtect > .ant-pro-table'),
      '정책 > 자체보호 > 프로세스 보호 > 프로세스 보호 추가 팝업', 0);
    clickTreeNode(7, '정책 > 자체보호 > 프로세스 접근 허용');
    openPopup(addBtn('#pages\\/executionEnvironmentPolicy\\/ProcessAllow > .ant-pro-table'),
      '정책 > 자체보호 > 프로세스 접근 허용 > 프로세스 접근 허용 추가 팝업');
  });

  it('4) 로그', () => {
    cy.viewport(1440, 900);
    cy.wait(WAIT.SHORT);
    cy.chooseVisit('/log/agent');
    cy.wait(WAIT.SHORT);

    // 로그 페이지 2depth 메뉴 순회
    cycleMenuTabs(orders(0, 1, 2, 3, 4, 5, 6), 2);

    // 메뉴 진입 후 하위 탭 순회 (하위 탭이 없으면 메뉴 자체만 검사)
    const visitLogMenu = (order, menuName, tabs = []) => {
      cy.get(SEL.menuTab(order)).click();
      cy.wait(WAIT.LONG);
      if (!tabs.length) cy.languagePack(menuName);
      tabs.forEach(({ key, name }) => {
        cy.get(SEL.dataTab(key)).click();
        cy.wait(WAIT.LONG);
        cy.languagePack(`${menuName} > ${name}`);
      });
    };

    visitLogMenu(0, '로그 > 에이전트', [
      { key: 'integrityLog', name: '무결성 검증' },
      { key: 'selfTestLog', name: '자체 검증' },
      { key: 'logCollection', name: '로그 수집' },
      { key: 'event', name: '이벤트' },
    ]);

    visitLogMenu(1, '로그 > 엔드포인트', [
      { key: 'aptLog', name: '행위 기반' },
      { key: 'mbrLog', name: 'MBR 보호' },
      { key: 'ransomLog', name: '랜섬 웨어' },
      { key: 'medicLog', name: '악성 코드' },
    ]);

    visitLogMenu(2, '로그 > 방화벽', [
      { key: 'intrusionBlockLog', name: '침입 차단' },
      { key: 'intrusionPreventionLog', name: '침입 방지' },
      { key: 'sharedFolderBlock', name: '공유폴더 차단' },
      { key: 'siteBlock', name: '사이트 차단' },
      { key: 'programAuth', name: '프로그램 인증' },
    ]);

    visitLogMenu(3, '로그 > 매체제어', [
      { key: 'MediaLog', name: '매체 사용' },
      { key: 'GeneralUSbUSeRegister', name: '일반 USB 사용' },
      { key: 'HIDKeyboardLog', name: 'HID 장치 관리' },
      { key: 'MediaEvent', name: '이벤트' },
    ]);

    visitLogMenu(4, '로그 > 보안USB', [
      { key: 'integrity', name: '무결성 검증' },
      { key: 'selfTest', name: '자체 검증' },
      { key: 'carryOut', name: '보안 USB 반출' },
      { key: 'carryIn', name: '보안 USB 반입' },
      { key: 'history', name: '사용 이력' },
      { key: 'policyUsbEvent', name: '이벤트' },
    ]);

    visitLogMenu(5, '로그 > 자체보호');
    visitLogMenu(6, '로그 > 서버');
  });

  it('5) 설정', () => {
    cy.viewport(1440, 900);
    cy.wait(WAIT.SHORT);
    cy.chooseVisit('/settings/system/systemAdmin');
    cy.wait(WAIT.SHORT);

    // 설정 페이지 2depth 메뉴 순회
    cycleMenuTabs(orders(0, 1, 2), 2);

    // 시스템 관리자 > 조직 구성
    cy.get(SEL.menuTab(0)).click();
    cy.get(SEL.dataTab('systemInsaDB')).click();
    cy.wait(WAIT.SHORT);
    cy.languagePack('설정 > 시스템 관리자 > 조직 구성');
    cy.get('[style="margin-bottom: 10px; display: flex; justify-content: space-between;"] > :nth-child(2) > .ant-btn > span')
      .first().click(); // 보조관리자 설정 팝업
    cy.wait(WAIT.SHORT);
    cy.languagePack('설정 > 시스템 관리자 > 조직 구성 > 보조관리자 설정 팝업');
    closeVisibleModal();
    openPopup('.system_insa_table_btn_area___nydUe > .ant-btn-default',
      '설정 > 시스템 관리자 > 조직 구성 > 미리보기 팝업');
    openPopup('.system_insa_table_btn_area___nydUe > :nth-child(2)',
      '설정 > 시스템 관리자 > 조직 구성 > 인사DB 추가 팝업');

    // 시스템 관리자 > 에이전트 관리
    cy.get(SEL.dataTab('agentManage')).click();
    cy.wait(WAIT.SHORT);
    cy.languagePack('설정 > 시스템 관리자 > 에이전트 관리');

    // 시스템 관리자 > 공지사항
    cy.get(SEL.dataTab('systemNotice')).click();
    cy.wait(WAIT.SHORT);
    cy.languagePack('설정 > 시스템 관리자 > 공지사항');
    openPopup('.notic_add_btn___cRyem', '설정 > 시스템 관리자 > 공지사항 > 공지사항 추가 팝업');

    // 시스템 관리자 > 계정 관리
    cy.get(SEL.dataTab('accountManage')).click();
    cy.wait(WAIT.SHORT);
    cy.languagePack('설정 > 시스템 관리자 > 계정 관리');
    cy.wait(WAIT.SHORT);
    cy.get('[style="display: flex; align-items: center; gap: 8px;"] > .ant-btn-default').click();
    cy.wait(WAIT.SHORT);
    const accountTabList = '.ant-pro-card-tabs > .ant-tabs > .ant-tabs-nav > .ant-tabs-nav-wrap > .ant-tabs-nav-list';
    cy.get(accountTabList).find('.ant-tabs-tab-btn').eq(1).click(); // 두번째 탭
    cy.get(accountTabList).find('.ant-tabs-tab-btn').eq(2).click(); // 세번째 탭
    closeVisibleModal();

    // 설정 > 알림/로그 연동
    cy.get(SEL.menuTab(1)).click();
    cy.wait(WAIT.SHORT);
    cy.languagePack('설정 > 알림/로그 연동');

    // 설정 > 시스템 정보
    cy.get(SEL.menuTab(2)).click();
    cy.wait(WAIT.SHORT);
    cy.languagePack('설정 > 시스템 정보');
  });

  after(() => {
    // 1) 언어팩 누락 누적 요약
    cy.getLanguagePackIssues().then((issues) => {
      if (issues.length === 0) {
        Cypress.log({
          name: 'LANGUAGE_PACK_SUMMARY',
          message: '✓ 전체 테스트에서 언어팩 누락 없음',
        });
        return;
      }

      let summary = `❌❌❌ 전체 테스트 누적 언어팩 누락 목록 (${issues.length}개 페이지)\n`;
      issues.forEach((issue) => {
        summary +=
          `\n\n❌❌[${issue.page}] 누락 ${issue.offenders.length}건\n` +
          issue.offenders.map((o) => ` ${o}`).join('\n');
      });

      Cypress.log({
        name: 'LANGUAGE_PACK_SUMMARY',
        message: summary,
        consoleProps: () => ({ summary, issues }),
      });
    });

    // 2) 에러 탐지 누적 요약 (uncaught / console.error / HTTP / 화면 에러 UI)
    cy.getDetectedErrors().then((errors) => {
      if (errors.length === 0) {
        Cypress.log({
          name: 'ERROR_SUMMARY',
          message: '✓ 전체 테스트에서 탐지된 에러 없음',
        });
        return;
      }

      let summary = `⚠⚠⚠ 전체 테스트 누적 에러 목록 (${errors.length}건)\n`;
      errors.forEach((e) => {
        summary += `\n[${e.test}] (${e.type}) ${e.message}`;
      });

      Cypress.log({
        name: 'ERROR_SUMMARY',
        message: summary,
        consoleProps: () => ({ errors }),
      });
    });
  });

});
