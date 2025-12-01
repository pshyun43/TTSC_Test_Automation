describe('TTSC 페이지 전환 동작 자동화 테스트', () => {

  // === 전역 에러 핸들러 & 실패 캡처 ===
  Cypress.on('uncaught:exception', (err) => {
    console.error('Uncaught exception:', err.message);
    // return false; // ← 에러를 무시하고 계속 진행하려면 주석 해제 (권장 X)
  });

  afterEach(function () {
    if (this.currentTest.state === 'failed') {
      cy.screenshot(`${this.currentTest.title} (failed)`, { capture: 'runner' });
    }
  });

  before(() => {
    // HTTP 4xx/5xx도 실패 처리하고 싶을 때만 사용
    cy.intercept({ url: '**', middleware: true }, (req) => {
      req.on('response', (res) => {
        if (res.statusCode >= 400) {
          //throw new Error(`[HTTP ${res.statusCode}] ${req.method} ${req.url}`);
        }
      });
    });
  });

  it('1) 대시보드', () => {

    cy.loginTTSC("pshyun43@inca.co.kr", "!Incasys1");
    //cy.loginTTSC_STG("pshyun43@inca.co.kr", "!Incasys0");
    //TEST
    cy.wait(1000)
    cy.document().then((doc) => { const text = doc.body.innerText; Cypress.log({ name: '에이전트 대시보드', message: text, }); });
    cy.languagePack(); // 처리되지 않은 언어팩 확인 및 리스트 출력

    // 사용자명 > 사용자 정보 > 팝업
    cy.get('.name___kZtlh').click()
    cy.wait(1000)
    cy.get('.ant-dropdown-menu-title-content').contains('사용자 정보').click()
    cy.get('.ant-modal-close-x').click()

    // 언어 페이지 전환 (언어팩 처리 검사할 언어 있는 경우 해당 부분만 주석 해제하세요)

    // [중국어(CN)]
    // cy.get('.ant-row > .ant-select > .ant-select-selector > .ant-select-selection-item').click()
    // cy.get('.ant-select-item-option-content').contains('CN').click()
    // cy.wait(1000)

    // [영어(EN)]
    cy.get('.ant-row > .ant-select > .ant-select-selector > .ant-select-selection-item').click()
    cy.get('.ant-select-item-option-content').contains('EN').click()
    cy.wait(1000)

    // [일본어(JP)]
    // cy.get('.ant-row > .ant-select > .ant-select-selector > .ant-select-selection-item').click()
    // cy.get('.ant-select-item-option-content').contains('JP').click()
    // cy.wait(1000)

    // [한국어(KR)]
    // cy.get('.ant-row > .ant-select > .ant-select-selector > .ant-select-selection-item').click()
    // cy.get('.ant-select-item-option-content').contains('KR').click()
    // cy.wait(1000)

    // 대시보드 페이지 2depth 매뉴 3회 반복
    const tabs = [
      { selector: '[style="opacity: 1; order: 1;"] > .ant-menu-title-content > a', name: "대시보드 > 엔드포인트" },
      { selector: '[style="opacity: 1; order: 2;"] > .ant-menu-title-content > a', name: "대시보드 > 매체제어" },
      { selector: '[style="opacity: 1; order: 3;"] > .ant-menu-title-content > a', name: "대시보드 > 보안 USB" },
      { selector: '[style="opacity: 1; order: 0;"] > .ant-menu-title-content > a', name: "대시보드 > 에이전트" }
    ];

    const repeatCount = 1;  // 원하는 반복 횟수 설정 (예: 3회)

    for (let i = 0; i < repeatCount; i++) {
      cy.log(`===== 반복 시작: ${i + 1}회차 =====`);

      tabs.forEach(tab => {
        cy.get(tab.selector).click();
        cy.wait(1000);
        cy.languagePack(tab.name);   // languagePack 수행
      });
    }


    // 미해결 이슈 ⧁
    const unresolved = '.now_card___CN2yS > .ant-card > .ant-card-body > .status_p_style___WBLKZ > a > img';
    cy.get('body').then($body => {
      const $img = $body.find(unresolved);

      if ($img.length > 0) {
        // 요소가 있을 때만 cy.get()으로 정식으로 가져와서 클릭
        cy.get(unresolved).click();
        cy.go('back')
      } else {
        cy.log('이미지 요소가 없어 클릭하지 않음');
      }
    });

    cy.wait(1000)
    // 오프라인 ⧁
    const offline = '.status_progress_card_inner___dXSwo > .status_p_style > a > img';
    cy.get('body').then($body => {
      const $img = $body.find(offline);

      if ($img.length > 0) {
        // 요소가 있을 때만 cy.get()으로 정식으로 가져와서 클릭
        cy.get(offline).click();
        cy.go('back')
      } else {
        cy.log('이미지 요소가 없어 클릭하지 않음');
      }
    });

    cy.wait(1000)
    // 장기 미접속 에이전트 ⧁
    const absence = '.online_card_link___mZduZ > img';
    cy.get('body').then($body => {
      const $img = $body.find(absence);

      if ($img.length > 0) {
        // 요소가 있을 때만 cy.get()으로 정식으로 가져와서 클릭
        cy.get(absence).click();
        cy.go('back')
      } else {
        cy.log('이미지 요소가 없어 클릭하지 않음');
      }
    });

    cy.wait(1000)
    // 업데이트 필요 ⧁
    const update = '.ant-card-body > .status_p_style > a > img';

    cy.get(update).then(($els) => {
      if ($els.length) {
        cy.wrap($els.first()).click();   // 1개만 클릭하도록 안전 처리
        cy.go('back')
      } else {
        cy.log('업데이트 필요 없음 (아이콘 없음)');
      }
    });

    cy.wait(1000)
    cy.get(':nth-child(1) > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .data_btns_box___B_yub > .ant-radio-group > :nth-child(2) > :nth-child(2)').click() // 이슈 발생 추이 (7일)
    cy.get(':nth-child(1) > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .data_btns_box___B_yub > .ant-radio-group > :nth-child(3)').click() // 이슈 발생 추이 (30일)
    cy.get(':nth-child(1) > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .data_btns_box___B_yub > .ant-radio-group > :nth-child(1)').click() // 이슈 발생 추이 (24시간)

    cy.get('.ant-col-xxl-16 > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .data_btns_box___B_yub > .ant-radio-group > :nth-child(2)').click()  // 최근 진행 명령 (7일)
    cy.get('.ant-col-xxl-16 > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .data_btns_box___B_yub > .ant-radio-group > :nth-child(3)').click()  // 최근 진행 명령 (30일)
    cy.get('.ant-col-xxl-16 > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .data_btns_box___B_yub > .ant-radio-group > :nth-child(1)').click()  // 최근 진행 명령 (오늘)

    // 최근 진행 명령 팝업
    const popupSelector = '.ant-btn > img';

    cy.get('body').then($body => {
      const $popup = $body.find(popupSelector);

      if ($popup.length) {
        cy.wrap($popup.first()).click();       // 팝업 버튼 클릭
        cy.get('.ant-modal-close-x').click();  // 모달 닫기
      } else {
        cy.log('최근 진행 명령 팝업 없음');
      }
    });

    cy.wait(1500)
    cy.get('.ant-col-xxl-8 > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .data_btns_box___B_yub > .ant-radio-group > :nth-child(2)').click() // 대기 중인 명령 (7일)
    cy.get('.ant-col-xxl-8 > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .data_btns_box___B_yub > .ant-radio-group > :nth-child(3)').click() // 대기 중인 명령 (30일)
    cy.get('.ant-col-xxl-8 > .ant-card > .ant-card-head > .ant-card-head-wrapper > .ant-card-head-title > .data_btns_box___B_yub > .ant-radio-group > :nth-child(1)').click() // 대기 중인 명령 (오늘)

    cy.get('.icon_btn____ARMy').click() // 도움말
    cy.wait(1000)
    cy.languagePack("대시보드 > 도움말");
    cy.get('.ant-list-items > :nth-child(1)').click() // 조직도.사용자정보 업로드 방법
    cy.wait(1000)
    cy.languagePack("대시보드 > 조직도.사용자정보 업로드 방법1");
    cy.get('.ant-btn-primary').click()
    cy.wait(1000)
    cy.languagePack("대시보드 > 조직도.사용자정보 업로드 방법2");
    cy.get('.ant-btn-primary').click()
    cy.wait(1000)
    cy.languagePack("대시보드 > 조직도.사용자정보 업로드 방법3");
    cy.get('.ant-btn-primary').click()
    cy.wait(1000)
    cy.languagePack("대시보드 > 조직도.사용자정보 업로드 방법4");
    cy.get('.ant-btn-primary').click()

    cy.wait(1000)
    cy.get('.icon_btn____ARMy').click() // 도움말
    cy.get('.ant-list-items > :nth-child(2)').click() // 에이전트 미 설치 사용자에게 설치 재요청 방법
    cy.wait(1000)
    cy.languagePack("대시보드 > 도움말 > 에이전트 미 설치 사용자에게 설치 재요청 방법1");
    cy.get('.ant-btn-primary').click()
    cy.wait(1000)
    cy.languagePack("대시보드 > 도움말 > 에이전트 미 설치 사용자에게 설치 재요청 방법2");
    cy.get('.ant-btn-primary').click()
    cy.wait(1000)
    cy.languagePack("대시보드 > 도움말 > 에이전트 미 설치 사용자에게 설치 재요청 방법3");
    cy.get('.ant-btn-primary').click()
    cy.wait(1000)
    cy.languagePack("대시보드 > 도움말 > 에이전트 미 설치 사용자에게 설치 재요청 방법4");
    cy.get('.ant-btn-primary').click()

  })

  it('2) 현황', () => {
    //cy.loginTTSC("pshyun43@inca.co.kr", "!Incasys1");
    cy.viewport(1440, 900);

    cy.wait(1000)
    cy.visit('https://ttsc.incacube.com/organization/agentnow')
    //cy.visit('http://10.10.138.242:8080/organization/agentnow')
    cy.wait(1000)

    // 현황 페이지 2depth 매뉴 2회 반복
    const tabs = [
      { selector: '[style="opacity: 1; order: 0;"] > .ant-menu-title-content > a' },
      { selector: '[style="opacity: 1; order: 1;"] > .ant-menu-title-content > a' },
      { selector: '[style="opacity: 1; order: 2;"] > .ant-menu-title-content > a' },
      { selector: '[style="opacity: 1; order: 3;"] > .ant-menu-title-content > a' },
      { selector: '[style="opacity: 1; order: 4;"] > .ant-menu-title-content > a' },
      { selector: '[style="opacity: 1; order: 5;"] > .ant-menu-title-content > a' }
    ]

    const repeatCount = 1;  // 원하는 반복 횟수 설정 (예: 3회)

    for (let i = 0; i < repeatCount; i++) {
      cy.log(`===== 반복 시작: ${i + 1}회차 =====`);

      tabs.forEach(tab => {
        cy.get(tab.selector).click();
        cy.wait(1000);
      });
    }

    // 현황 > 에이전트
    cy.get('[style="opacity: 1; order: 0;"] > .ant-menu-title-content > a').click()
    cy.wait(1000)
    cy.get('[style="display: flex; align-items: center; gap: 8px;"] > .ant-checkbox-wrapper > .ant-checkbox > .ant-checkbox-input').check()
    cy.wait(2500)
    cy.languagePack("현황 > 에이전트");


    // 현황 > 엔드포인트
    cy.get('[style="opacity: 1; order: 1;"] > .ant-menu-title-content > a').click()
    cy.wait(1000)
    cy.get('[style="display: flex; align-items: center; gap: 8px;"] > .ant-checkbox-wrapper > .ant-checkbox > .ant-checkbox-input').check()
    cy.wait(2500)
    cy.languagePack("현황 > 엔드포인트");

    // 현황 > 매체제어
    cy.get('[style="opacity: 1; order: 2;"] > .ant-menu-title-content > a').click() // 일반정보
    cy.wait(1000)
    cy.get('[style="display: flex; align-items: center; gap: 8px;"] > .ant-checkbox-wrapper > .ant-checkbox > .ant-checkbox-input').check()
    cy.wait(2500)
    cy.languagePack("현황 > 매체제어 > 일반정보");
    cy.get('[data-node-key="mediaUseConnect"]').click() // 매체 사용 신청
    cy.wait(1000)
    cy.get('[style="display: flex; align-items: center; gap: 8px;"] > .ant-checkbox-wrapper > .ant-checkbox > .ant-checkbox-input').check()
    cy.wait(2500)
    cy.languagePack("현황 > 매체제어 > 매체 사용 신청");
    cy.get('[data-node-key="normalUSBUseconnect"]').click() // 일반 USB 사용 신청
    cy.wait(1000)
    cy.get('[style="display: flex; align-items: center; gap: 8px;"] > .ant-checkbox-wrapper > .ant-checkbox > .ant-checkbox-input').check()
    cy.wait(2500)
    cy.languagePack("현황 > 매체제어 > 일반 USB 사용 신청");
    cy.get('[data-node-key="externalStorageException"]').click() // 외장형저장장치 관리
    cy.wait(1000)
    cy.get('[style="display: flex; align-items: center; gap: 8px;"] > .ant-checkbox-wrapper > .ant-checkbox > .ant-checkbox-input').check()
    cy.wait(2500)
    cy.languagePack("현황 > 매체제어 > 외장형저장장치 관리");
    cy.get('[data-node-key="hIDKeyboardSetting"]').click() // HID 장치 관리
    cy.wait(1000)
    cy.get('[style="display: flex; align-items: center; gap: 8px;"] > .ant-checkbox-wrapper > .ant-checkbox > .ant-checkbox-input').check()
    cy.wait(2500)
    cy.languagePack("현황 > 매체제어 > HID 장치 관리");

    // 현황 > 보안USB
    cy.get('[style="opacity: 1; order: 3;"] > .ant-menu-title-content > a').click() // 일반정보
    cy.wait(1000)
    cy.get('[style="display: flex; align-items: center; gap: 8px;"] > .ant-checkbox-wrapper > .ant-checkbox > .ant-checkbox-input').check()
    cy.wait(2500)
    cy.languagePack("현황 > 보안USB > 일반정보");
    cy.get('[data-node-key="deviceInfo"]').click()// 장치관리
    cy.wait(1000)
    cy.get('[style="display: flex; align-items: center; gap: 8px;"] > .ant-checkbox-wrapper > .ant-checkbox > .ant-checkbox-input').check()
    cy.wait(2500)
    cy.languagePack("현황 > 보안USB > 장치관리");
    cy.get('[data-node-key="sercurityUSBexportInfo"]').click() // 보안 USB 방출
    cy.wait(1000)
    cy.get('[style="display: flex; align-items: center; gap: 8px;"] > .ant-checkbox-wrapper > .ant-checkbox > .ant-checkbox-input').check()
    cy.wait(2500)
    cy.languagePack("현황 > 보안USB > 보안 USB 방출");
    cy.get('[data-node-key="sercurityUSBImportInfo"]').click()// 보안 USB 반입
    cy.wait(1000)
    cy.get('[style="display: flex; align-items: center; gap: 8px;"] > .ant-checkbox-wrapper > .ant-checkbox > .ant-checkbox-input').check()
    cy.wait(2500)
    cy.languagePack("현황 > 보안USB > 보안 USB 반입");
    cy.get('[data-node-key="manageNumberInfo"]').click() // 관리번호
    cy.wait(1000)
    cy.get('.ant-checkbox-input').check()
    cy.wait(2500)
    cy.languagePack("현황 > 보안USB > 관리번호");
    cy.get('[data-node-key="checkListInfo"]').click() // 점검대장
    cy.wait(1000)
    cy.get('[style="display: flex; align-items: center; gap: 8px;"] > .ant-checkbox-wrapper > .ant-checkbox > .ant-checkbox-input').check()
    cy.wait(2500)
    cy.languagePack("현황 > 보안USB > 점검대장");

    // 현황 > 정책
    cy.get('[style="opacity: 1; order: 4;"] > .ant-menu-title-content > a').click()
    cy.wait(1000)
    cy.get('[style="display: flex; align-items: center; gap: 8px;"] > .ant-checkbox-wrapper > .ant-checkbox > .ant-checkbox-input').check()
    cy.wait(2500)
    cy.languagePack("현황 > 정책");

    // 현황 > 명령전송
    cy.get('[style="opacity: 1; order: 5;"] > .ant-menu-title-content > a').click()
    cy.wait(1000)
    cy.languagePack("현황 > 명령전송");

  })

  it('3) 정책', () => {
    //cy.loginTTSC("pshyun43@inca.co.kr", "!Incasys1");
    cy.viewport(1440, 900);
    cy.wait(1000)
    cy.visit('https://ttsc.incacube.com/policy/agentPolicy')
    //cy.visit('http://10.10.138.242:8080/policy/agentPolicy')
    cy.wait(1000)

    // 정책 페이지 2depth 매뉴 2회 반복
    const tabs = [
      { selector: '[style="opacity: 1; order: 0;"] > .ant-menu-title-content > a' },
      { selector: '[style="opacity: 1; order: 1;"] > .ant-menu-title-content > a' },
      { selector: '[style="opacity: 1; order: 2;"] > .ant-menu-title-content > a' },
      { selector: '[style="opacity: 1; order: 3;"] > .ant-menu-title-content > a' },
      { selector: '[style="opacity: 1; order: 4;"] > .ant-menu-title-content > a' },
      { selector: '[style="opacity: 1; order: 5;"] > .ant-menu-title-content > a' }
    ]

    const repeatCount = 2;  // 원하는 반복 횟수 설정 (예: 3회)

    for (let i = 0; i < repeatCount; i++) {
      cy.log(`===== 반복 시작: ${i + 1}회차 =====`);

      tabs.forEach(tab => {
        cy.get(tab.selector).click();
        cy.wait(1000);
      });
    }

    // 정책 > 에이전트
    cy.get('[style="opacity: 1; order: 0;"] > .ant-menu-title-content > a').click()
    cy.wait(1000)
    cy.get(':nth-child(5) > .ant-tree-node-content-wrapper > .ant-tree-title').click() // 업데이트 설정
    cy.wait(1500)
    cy.languagePack("정책 > 엔드포인트 > 업데이트 설정");
    cy.wait(1500)
    cy.get('[style="display: flex; align-items: center; gap: 8px;"] > div > .ant-btn-default').click() // 예약 업데이트 추가 팝업
    cy.wait(1500)
    cy.languagePack("정책 > 에이전트 > 업데이트 설정 > 추가 팝업");
    cy.get('.ant-modal-close-x').click()
    cy.wait(1000)
    cy.get(':nth-child(4) > .ant-tree-node-content-wrapper > .ant-tree-title').click() // 일반 설정

    // 정책 > 엔드포인트
    cy.get('[style="opacity: 1; order: 1;"] > .ant-menu-title-content > a').click()
    cy.wait(1000)
    cy.get(':nth-child(7) > .ant-tree-node-content-wrapper > .ant-tree-title').click() // 검사설정 > 기본 검사
    cy.wait(1000)
    cy.languagePack("정책 > 검사설정 > 기본 검사");
    cy.get(':nth-child(8) > .ant-tree-node-content-wrapper > .ant-tree-title').click() // 검사설정 > 정밀 검사
    cy.wait(1000)
    cy.languagePack("정책 > 검사설정 > 정밀 검사");
    cy.wait(1000)
    cy.get(':nth-child(4) > .ant-card-body > .ant-pro-table > .ant-pro-card > .ant-pro-card-body > .ant-pro-table-list-toolbar > .ant-pro-table-list-toolbar-container > .ant-pro-table-list-toolbar-right > [style="display: flex; align-items: center; gap: 8px;"] > div > .ant-btn-default').click() // 정밀 검사 추가 팝업
    cy.get('.ant-modal-close-x').click()
    cy.get(':nth-child(9) > .ant-tree-node-content-wrapper > .ant-tree-title').click() // 검사설정 > 예약 검사
    cy.wait(1000)
    cy.languagePack("정책 > 검사설정 > 예약 검사");
    cy.wait(1000)
    cy.get('#window_threat_reserved > .ant-card > .ant-card-body > .ant-pro-table > .ant-pro-card > .ant-pro-card-body > .ant-pro-table-list-toolbar > .ant-pro-table-list-toolbar-container > .ant-pro-table-list-toolbar-right > [style="display: flex; align-items: center; gap: 8px;"] > div > .ant-btn-default').click() // 예약 검사 추가 팝업
    cy.get('.ant-modal-close-x').click()
    cy.get(':nth-child(10) > .ant-tree-node-content-wrapper > .ant-tree-title').click() // 검사설정 > 탐색기 검사
    cy.wait(1000)
    cy.languagePack("정책 > 검사설정 > 탐색기 검사");
    cy.get(':nth-child(6) > .ant-tree-node-content-wrapper > .ant-tree-title').click()  // 검사설정 > 실시간 검사
    cy.wait(1500)
    cy.languagePack("정책 > 엔드포인트 > 실시간 검사");
    cy.get(':nth-child(11) > .ant-tree-node-content-wrapper > .ant-tree-title').click() // 예외설정
    cy.wait(1000)
    cy.get(':nth-child(2) > .ant-card > .ant-card-body > .ant-pro-table > .ant-pro-card > .ant-pro-card-body > .ant-pro-table-list-toolbar > .ant-pro-table-list-toolbar-container > .ant-pro-table-list-toolbar-right > [style="display: flex; align-items: center; gap: 8px;"] > div > .ant-btn-default').click() // 예외 설정 추가 팝업
    cy.get('.ant-modal-close-x').click()
    cy.get(':nth-child(12) > .ant-tree-switcher').click()
    cy.get(':nth-child(13) > .ant-tree-node-content-wrapper > .ant-tree-title').click() // 스마트보호 > 랜섬웨어 방지
    cy.wait(1000)
    cy.languagePack("정책 > 스마트보호 > 랜섬웨어 방지");
    cy.get('#window_smartProtect_ransom > :nth-child(3) > .ant-card-body > :nth-child(4) > .ant-pro-card > .ant-pro-card-body > .ant-pro-table-list-toolbar > .ant-pro-table-list-toolbar-container > .ant-pro-table-list-toolbar-right > [style="display: flex; align-items: center; gap: 8px;"] > div > .ant-btn-default').click() // 보호 폴더 추가 팝업
    cy.wait(1000)
    cy.languagePack("정책 > 스마트보호 > 랜섬웨어 방지 > 보호폴더 추가 팝업");
    cy.get('.ant-modal-close-x').click()
    cy.get('#window_smartProtect_ransom > :nth-child(3) > .ant-card-body > :nth-child(7) > .ant-pro-card > .ant-pro-card-body > .ant-pro-table-list-toolbar > .ant-pro-table-list-toolbar-container > .ant-pro-table-list-toolbar-right > [style="display: flex; align-items: center; gap: 8px;"] > div > .ant-btn-default').click() // 예외 프로세스 추가 팝업
    cy.wait(1000)
    cy.languagePack("정책 > 스마트보호 > 랜섬웨어 방지 > 예외 프로세스 추가 팝업");
    cy.get('.ant-modal-close-x').click()
    cy.get(':nth-child(14) > .ant-tree-node-content-wrapper > .ant-tree-title').click() // 스마트보호 > 악성 행위기반 방지
    cy.wait(1000)
    cy.languagePack("정책 > 스마트보호 > 악성 행위기반 방지");
    cy.get('#window_smartProtect_malwareBehaviorBasedProtect > :nth-child(3) > .ant-card-body > :nth-child(4) > .ant-pro-card > .ant-pro-card-body > .ant-pro-table-list-toolbar > .ant-pro-table-list-toolbar-container > .ant-pro-table-list-toolbar-right > [style="display: flex; align-items: center; gap: 8px;"] > div > .ant-btn-default').click() // 예외 파일 설정 추가 팝업
    cy.wait(1000)
    cy.languagePack("정책 > 스마트보호 > 악성 행위기반 방지 > 예외 파일 설정 추가 팝업");
    cy.get('.ant-modal-close-x').click()
    cy.get('#window_smartProtect_malwareBehaviorBasedProtect > :nth-child(3) > .ant-card-body > :nth-child(7) > .ant-pro-card > .ant-pro-card-body > .ant-pro-table-list-toolbar > .ant-pro-table-list-toolbar-container > .ant-pro-table-list-toolbar-right > [style="display: flex; align-items: center; gap: 8px;"] > div > .ant-btn-default').click() // 예외 프로세스 설정 추가 팝업
    cy.wait(1000)
    cy.languagePack("정책 > 스마트보호 > 악성 행위기반 방지 > 예외 프로세스 설정 추가 팝업");
    cy.get('.ant-modal-close-x').click()
    cy.get(':nth-child(15) > .ant-tree-node-content-wrapper > .ant-tree-title').click() // 스마트보호 > MBR 보호
    cy.wait(1000)
    cy.languagePack("정책 > 스마트보호 > MBR 보호");
    cy.get(':nth-child(2) > .ant-card-body > .ant-pro-table > .ant-pro-card > .ant-pro-card-body > .ant-pro-table-list-toolbar > .ant-pro-table-list-toolbar-container > .ant-pro-table-list-toolbar-right > [style="display: flex; align-items: center; gap: 8px;"] > div > .ant-btn-default').click() // 예외 드라이브 설정 추가 팝업
    cy.wait(1000)
    cy.languagePack("정책 > 스마트보호 > MBR 보호 > 예외 설정 드라이브 추가 팝업");
    cy.get('.ant-modal-close-x').click()
    cy.get('#window_smartProtect_smartProtect\\.mbrProtect > :nth-child(3) > .ant-card-body > .ant-pro-table > .ant-pro-card > .ant-pro-card-body > .ant-pro-table-list-toolbar > .ant-pro-table-list-toolbar-container > .ant-pro-table-list-toolbar-right > [style="display: flex; align-items: center; gap: 8px;"] > div > .ant-btn-default').click() // 예외 프로세스 설정 추가 팝업
    cy.wait(1000)
    cy.languagePack("정책 > 스마트보호 > MBR 보호 > 예외 설정 프로세스 추가 팝업");
    cy.get('.ant-modal-close-x').click()

    // 정책 > 방화벽
    cy.get('[style="opacity: 1; order: 2;"] > .ant-menu-title-content > a').click() // 일반 설정
    cy.wait(1000)
    cy.languagePack("정책 > 방화벽 > 일반 설정");
    cy.get(':nth-child(4) > .ant-tree-node-content-wrapper > .ant-tree-title').click() // 침입 차단 기능
    cy.wait(1000)
    cy.languagePack("정책 > 방화벽 > 침입 차단 기능");
    cy.get('#pages\\/fireWallPolicy\\/TxnetIps > .ant-card > .ant-card-body > .ant-pro-table > .ant-pro-card > .ant-pro-card-body > .ant-pro-table-list-toolbar > .ant-pro-table-list-toolbar-container > .ant-pro-table-list-toolbar-right > [style="display: flex; align-items: center; gap: 8px;"] > div > .ant-btn-default').click() // 침입 차단 추가 팝업
    cy.wait(1000)
    cy.languagePack("정책 > 방화벽 > 침입 차단 기능 > 침입 차단 추가 팝업");
    cy.get('.ant-modal-close-x').click()
    cy.get(':nth-child(5) > .ant-tree-node-content-wrapper > .ant-tree-title').click() // 프로그램 인증 기능
    cy.wait(1000)
    cy.languagePack("정책 > 방화벽 > 프로그램 인증 기능");
    cy.get('#pages\\/fireWallPolicy\\/AccessControl > .ant-card > .ant-card-body > .ant-pro-table > .ant-pro-card > .ant-pro-card-body > .ant-pro-table-list-toolbar > .ant-pro-table-list-toolbar-container > .ant-pro-table-list-toolbar-right > [style="display: flex; align-items: center; gap: 8px;"] > div > .ant-btn-default').click() // 프로그램 인증 추가 팝업
    cy.wait(1000)
    cy.languagePack("정책 > 방화벽 > 프로그램 인증 기능 > 프로그램 인증 추가 팝업");
    cy.get('.ant-modal-close-x').click()
    cy.get(':nth-child(6) > .ant-tree-node-content-wrapper > .ant-tree-title').click() // 기타 보안 기능
    cy.wait(1000)
    cy.languagePack("정책 > 방화벽 > 기타 보안 기능");
    cy.get(':nth-child(2) > .ant-card-body > .ant-pro-table > .ant-pro-card > .ant-pro-card-body > .ant-pro-table-list-toolbar > .ant-pro-table-list-toolbar-container > .ant-pro-table-list-toolbar-right > [style="display: flex; align-items: center; gap: 8px;"] > div > .ant-btn-default').click() // 공유폴더 접근 허용 추가 팝업
    cy.languagePack("정책 > 방화벽 > 기타 보안 기능 > 공유 폴더 접근 기능 허용 팝업");
    cy.get('.ant-modal-close-x').click()
    cy.wait(1000)
    cy.get(':nth-child(5) > .ant-card-body > .ant-pro-table > .ant-pro-card > .ant-pro-card-body > .ant-pro-table-list-toolbar > .ant-pro-table-list-toolbar-container > .ant-pro-table-list-toolbar-right > [style="display: flex; align-items: center; gap: 8px;"] > div > .ant-btn-default').click() // 웹사이트 차단 팝업 추가
    cy.wait(1000)
    cy.languagePack("정책 > 방화벽 > 기타 보안 기능 > 웹사이트 차단 추가 팝업");
    cy.get('.ant-modal-close-x').click()

    // 정책 > 매체제어
    cy.get('[style="opacity: 1; order: 3;"] > .ant-menu-title-content > a').click()
    cy.wait(1000)
    cy.get(':nth-child(4) > .ant-tree-node-content-wrapper > .ant-tree-title').click() // 일반 설정
    cy.wait(1500)
    cy.languagePack("정책 > 매체제어 > 일반설정");
    cy.wait(1000)
    cy.get(':nth-child(5) > .ant-tree-node-content-wrapper > .ant-tree-title').click() // USB 개별 장치 관리
    cy.wait(1500)
    cy.languagePack("정책 > 매체제어 > USB 개별 장치 관리");
    cy.wait(1000)
    cy.get('#pages\\/mediaControlPolicy\\/usb\\/USBDeviceManage > .ant-pro-table > .ant-pro-card > .ant-pro-card-body > .ant-pro-table-list-toolbar > .ant-pro-table-list-toolbar-container > .ant-pro-table-list-toolbar-right > [style="display: flex; align-items: center; gap: 8px;"] > div > .addButton').click() // USB 개발 장치 관리 추가 팝업
    cy.wait(1000)
    cy.languagePack("정책 > 매체제어 > USB 개별 장치 관리 > USB 개발 장치 관리 추가 팝업");
    cy.get('.ant-modal-close-x').click()
    cy.get('[style="display: flex; align-items: center; gap: 8px;"] > div > :nth-child(3)').click() // 목록 불러오기
    cy.wait(1000)
    cy.languagePack("정책 > 매체제어 > USB 개별 장치 관리 > 목록 불러오기");
    cy.get('.ant-modal-close-x').click()
    cy.get(':nth-child(6) > .ant-tree-node-content-wrapper > .ant-tree-title').click() // 프로세스 허용/차단
    cy.wait(1500)
    cy.languagePack("정책 > 매체제어 > 프로세스 허용/차단");
    cy.wait(1000)
    cy.get('#pages\\/mediaControlPolicy\\/process\\/ProcessPermission > .ant-pro-table > .ant-pro-card > .ant-pro-card-body > .ant-pro-table-list-toolbar > .ant-pro-table-list-toolbar-container > .ant-pro-table-list-toolbar-right > [style="display: flex; align-items: center; gap: 8px;"] > div > .ant-btn-default').click() // 프로세스 허용.차단 추가 팝업
    cy.wait(1000)
    cy.languagePack("정책 > 매체제어 > 프로세스 허용/차단 > 프로세스 허용/차단 추가 팝업");
    cy.get(':nth-child(4) > .ant-modal-root > .ant-modal-wrap > .ant-modal > .ant-modal-content > .ant-modal-close > .ant-modal-close-x').click()
    cy.get(':nth-child(7) > .ant-tree-node-content-wrapper > .ant-tree-title').click() // 로그 예외 관리
    cy.wait(1000)
    cy.languagePack("정책 > 매체제어 > 로그 예외 관리");
    cy.get('#pages\\/mediaControlPolicy\\/logManagement\\/LogExceptionManagement > .ant-pro-table > .ant-pro-card > .ant-pro-card-body > .ant-pro-table-list-toolbar > .ant-pro-table-list-toolbar-container > .ant-pro-table-list-toolbar-right > [style="display: flex; align-items: center; gap: 8px;"] > div > .ant-btn-default').click() // 로그 예외 관리 추가 팝업
    cy.wait(1000)
    cy.languagePack("정책 > 매체제어 > 로그 예외 관리 > 로그 예외 관리 추가 팝업");
    cy.get('.ant-modal-wrap:visible').find('.ant-modal-close-x').click()
    cy.get(':nth-child(8) > .ant-tree-node-content-wrapper > .ant-tree-title').click() // HID 장치 관리
    cy.wait(1000)
    cy.languagePack("정책 > 매체제어 > HID 장치 관리");
    cy.get('#pages\\/mediaControlPolicy\\/HIDKeyboard\\/HIDKeyboardMain > .ant-pro-table > .ant-pro-card > .ant-pro-card-body > .ant-pro-table-list-toolbar > .ant-pro-table-list-toolbar-container > .ant-pro-table-list-toolbar-right > [style="display: flex; align-items: center; gap: 8px;"] > div > .ant-btn-default').click() // HID 장치 관리 추가 팝업
    cy.wait(1000)
    cy.languagePack("정책 > 매체제어 > HID 장치 관리 > HID 장치 관리 추가 팝업");
    cy.get('.ant-modal-wrap:visible').find('.ant-modal-close-x').click()
    cy.get(':nth-child(9) > .ant-tree-node-content-wrapper > .ant-tree-title').click() // 공유폴더 예외 관리
    cy.wait(1000)
    cy.languagePack("정책 > 매체제어 > 공유폴더 예외 관리");
    cy.get('#pages\\/mediaControlPolicy\\/ShareFolder > .ant-pro-table > .ant-pro-card > .ant-pro-card-body > .ant-pro-table-list-toolbar > .ant-pro-table-list-toolbar-container > .ant-pro-table-list-toolbar-right > [style="display: flex; align-items: center; gap: 8px;"] > div > .ant-btn-default').click() // 공유폴더 예외 관리 추가 팝업
    cy.wait(1000)
    cy.languagePack("정책 > 매체제어 > 공유폴더 예외 관리 > 공유폴더 예외 관리 추가 팝업");
    cy.get('.ant-modal-wrap:visible').find('.ant-modal-close-x').click()
    cy.get(':nth-child(10) > .ant-tree-node-content-wrapper > .ant-tree-title').click() // 드라이브 예외 관리
    cy.wait(1000)
    cy.languagePack("정책 > 매체제어 > 드라이브 예외 관리");
    cy.get('#pages\\/mediaControlPolicy\\/VirtualDisk > .ant-pro-table > .ant-pro-card > .ant-pro-card-body > .ant-pro-table-list-toolbar > .ant-pro-table-list-toolbar-container > .ant-pro-table-list-toolbar-right > [style="display: flex; align-items: center; gap: 8px;"] > div > .ant-btn-default').click() // 드라이브 예외 관리 추가 팝업
    cy.wait(1000)
    cy.languagePack("정책 > 매체제어 > 드라이브 예외 관리 > 드라이브 예외 관리 추가 팝업");
    cy.get('.ant-modal-wrap:visible').find('.ant-modal-close-x').click()
    cy.get(':nth-child(3) > .ant-tree-node-content-wrapper > .ant-tree-title').click() // 매체 권한
    cy.wait(1500)
    cy.languagePack("정책 > 매체제어 > 매체 권한");

    // 정책 > 보안 USB
    cy.get('[style="opacity: 1; order: 4;"] > .ant-menu-title-content > a').click() // 일반 설정
    cy.wait(1000)
    cy.languagePack("정책 > 보안 USB > 일반 설정");
    cy.get(':nth-child(4) > .ant-tree-node-content-wrapper > .ant-tree-title').click() // 장치 설정
    cy.wait(1000)
    cy.languagePack("정책 > 보안 USB > 장치 설정");
    cy.get(':nth-child(5) > .ant-tree-node-content-wrapper > .ant-tree-title').click() // 반출입 설정
    cy.wait(1000)
    cy.languagePack("정책 > 보안 USB > 반출 설정");
    cy.get(':nth-child(2) > .take_out_body_area > .ant-btn').click() // 반입 기준 IP Address 팝업
    cy.wait(1000)
    cy.languagePack("정책 > 보안 USB > 반출 설정 > 반입 기준 IP Address 팝업");
    cy.get('.ant-modal-close-x').click()
    cy.get(':nth-child(3) > .take_out_body_area > .ant-btn').click() // 반입 기준 PING
    cy.wait(1000)
    cy.languagePack("정책 > 보안 USB > 반출 설정 > 반입 기준 PING");
    cy.get('.ant-modal-close-x').click()

    // 정책 > 자체보호
    cy.get('[style="opacity: 1; order: 5;"] > .ant-menu-title-content > a').click() // 일반 설정
    cy.wait(1000)
    cy.languagePack("정책 > 자체보호 > 일반 설정");
    cy.get(':nth-child(4) > .ant-tree-node-content-wrapper > .ant-tree-title').click() // 파일 보호
    cy.wait(1000)
    cy.languagePack("정책 > 자체보호 > 파일 보호");
    cy.get('#pages\\/executionEnvironmentPolicy\\/FileProtect > .ant-pro-table > .ant-pro-card > .ant-pro-card-body > .ant-pro-table-list-toolbar > .ant-pro-table-list-toolbar-container > .ant-pro-table-list-toolbar-right > [style="display: flex; align-items: center; gap: 8px;"] > div > .ant-btn-default').click() // 파일 보호 추가 팝업
    cy.wait(1000)
    cy.languagePack("정책 > 자체보호 > 파일 보호 > 파일 보호 추가 팝업");
    cy.get('.ant-modal-close-x').click()
    cy.get(':nth-child(5) > .ant-tree-node-content-wrapper > .ant-tree-title').click() // 레지스트리 보호
    cy.wait(1000)
    cy.languagePack("정책 > 자체보호 > 레지스트리 보호");
    cy.get('#pages\\/executionEnvironmentPolicy\\/RegistryProtect > .ant-pro-table > .ant-pro-card > .ant-pro-card-body > .ant-pro-table-list-toolbar > .ant-pro-table-list-toolbar-container > .ant-pro-table-list-toolbar-right > [style="display: flex; align-items: center; gap: 8px;"] > div > .ant-btn-default').click() // 레지스트리 보호 추가 팝업
    cy.wait(1000)
    cy.languagePack("정책 > 자체보호 > 레지스트리 보호 > 레지스토리 보호 추가 팝업");
    cy.get('.ant-modal-close-x').click()
    cy.get(':nth-child(6) > .ant-tree-node-content-wrapper > .ant-tree-title').click() // 프로세스 보호
    cy.wait(1000)
    cy.languagePack("정책 > 자체보호 > 프로세스 보호");
    cy.get('#pages\\/executionEnvironmentPolicy\\/ProcessProtect > .ant-pro-table > .ant-pro-card > .ant-pro-card-body > .ant-pro-table-list-toolbar > .ant-pro-table-list-toolbar-container > .ant-pro-table-list-toolbar-right > [style="display: flex; align-items: center; gap: 8px;"] > div > .ant-btn-default').click() // 프로세스 보호 추가 팝업
    cy.languagePack("정책 > 자체보호 > 프로세스 보호 > 프로세스 보호 추가 팝업");
    cy.get('.ant-modal-close-x').click()
    cy.get(':nth-child(7) > .ant-tree-node-content-wrapper > .ant-tree-title').click() // 프로세스 접근 허용
    cy.wait(1000)
    cy.languagePack("정책 > 자체보호 > 프로세스 접근 허용");
    cy.get('#pages\\/executionEnvironmentPolicy\\/ProcessAllow > .ant-pro-table > .ant-pro-card > .ant-pro-card-body > .ant-pro-table-list-toolbar > .ant-pro-table-list-toolbar-container > .ant-pro-table-list-toolbar-right > [style="display: flex; align-items: center; gap: 8px;"] > div > .ant-btn-default').click() // 프로세스 접근 허용 추가 팝업
    cy.wait(1000)
    cy.languagePack("정책 > 자체보호 > 프로세스 접근 허용 > 프로세스 접근 허용 추가 팝업");
    cy.get('.ant-modal-close-x').click()
  })

  it('4) 로그', () => {

    //cy.loginTTSC("pshyun43@inca.co.kr", "!Incasys1");
    cy.viewport(1440, 900);
    cy.wait(1000)
    cy.visit('https://ttsc.incacube.com/log/agent')
    //cy.visit('http://10.10.138.242:8080/log/agent')
    cy.wait(1000)

    // 로그 페이지 2depth 매뉴 2회 반복
    const tabs = [
      { selector: '[style="opacity: 1; order: 0;"] > .ant-menu-title-content > a' },
      { selector: '[style="opacity: 1; order: 1;"] > .ant-menu-title-content > a' },
      { selector: '[style="opacity: 1; order: 2;"] > .ant-menu-title-content > a' },
      { selector: '[style="opacity: 1; order: 3;"] > .ant-menu-title-content > a' },
      { selector: '[style="opacity: 1; order: 4;"] > .ant-menu-title-content > a' },
      { selector: '[style="opacity: 1; order: 5;"] > .ant-menu-title-content > a' },
      { selector: '[style="opacity: 1; order: 6;"] > .ant-menu-title-content > a' }
    ]

    const repeatCount = 2;  // 원하는 반복 횟수 설정 (예: 3회)

    for (let i = 0; i < repeatCount; i++) {
      cy.log(`===== 반복 시작: ${i + 1}회차 =====`);

      tabs.forEach(tab => {
        cy.get(tab.selector).click();
        cy.wait(1000);
      });
    }

    // 로그 > 에이전트
    cy.get('[style="opacity: 1; order: 0;"] > .ant-menu-title-content > a').click()
    cy.wait(2000)
    cy.get('[data-node-key="integrityLog"]').click() // 무결성 검증
    cy.wait(2000)
    cy.languagePack("로그 > 에이전트 > 무결성 검증");
    cy.get('[data-node-key="selfTestLog"]').click() // 자체 검증
    cy.wait(2000)
    cy.languagePack("로그 > 에이전트 > 자체 검증");
    cy.get('[data-node-key="logCollection"]').click() // 로그 수집
    cy.wait(2000)
    cy.languagePack("로그 > 에이전트 > 로그 수집");
    cy.get('[data-node-key="event"]').click() // 이벤트
    cy.wait(2000)
    cy.languagePack("로그 > 에이전트 > 이벤트");

    // 로그 > 엔드포인트
    cy.get('[style="opacity: 1; order: 1;"] > .ant-menu-title-content > a').click()
    cy.wait(2000)
    cy.get('[data-node-key="aptLog"]').click() // 행위 기반
    cy.wait(2000)
    cy.languagePack("로그 > 엔드포인트 > 행위 기반");
    cy.get('[data-node-key="mbrLog"]').click() // MBR 보호
    cy.wait(2000)
    cy.languagePack("로그 > 엔드포인트 > MBR 보호");
    cy.get('[data-node-key="ransomLog"]').click() // 랜섬 웨어
    cy.wait(2000)
    cy.languagePack("로그 > 엔드포인트 > 랜섬 웨어");
    cy.get('[data-node-key="medicLog"]').click() // 악성 코드
    cy.wait(2000)
    cy.languagePack("로그 > 엔드포인트 > 악성 코드");

    // 로그 > 방화벽
    cy.get('[style="opacity: 1; order: 2;"] > .ant-menu-title-content > a').click()
    cy.wait(2000)
    cy.get('[data-node-key="intrusionBlockLog"]').click() // 침입 차단
    cy.wait(2000)
    cy.languagePack("로그 > 방화벽 > 침입 차단");
    cy.get('[data-node-key="intrusionPreventionLog"]').click() // 침입 방지
    cy.wait(2000)
    cy.languagePack("로그 > 방화벽 > 침입 방지");
    cy.get('[data-node-key="sharedFolderBlock"]').click() // 공유폴더 차단
    cy.wait(2000)
    cy.languagePack("로그 > 방화벽 > 공유폴더 차단");
    cy.get('[data-node-key="siteBlock"]').click() // 사이트 차단
    cy.wait(2000)
    cy.languagePack("로그 > 방화벽 > 사이트 차단");
    cy.get('[data-node-key="programAuth"]').click() // 프로그램 인증
    cy.wait(2000)
    cy.languagePack("로그 > 방화벽 > 프로그램 인증");

    // 로그 > 매체제어
    cy.get('[style="opacity: 1; order: 3;"] > .ant-menu-title-content > a').click()
    cy.wait(2000)
    cy.get('[data-node-key="MediaLog"]').click() // 매체 사용
    cy.wait(2000)
    cy.languagePack("로그 > 매체제어 > 매체 사용");
    cy.get('[data-node-key="GeneralUSbUSeRegister"]').click() // 일반 USB 사용
    cy.wait(2000)
    cy.languagePack("로그 > 매체제어 > 일반 USB 사용");
    cy.get('[data-node-key="HIDKeyboardLog"]').click() // HID 장치 관리
    cy.wait(2000)
    cy.languagePack("로그 > 매체제어 > HID 장치 관리");
    cy.get('[data-node-key="MediaEvent"]').click() // 이벤트
    cy.wait(2000)
    cy.languagePack("로그 > 매체제어 > 이벤트");

    // 로그 > 보안USB
    cy.get('[style="opacity: 1; order: 4;"] > .ant-menu-title-content > a').click()
    cy.wait(2000)
    cy.get('[data-node-key="integrity"]').click() // 무결성 검증
    cy.wait(2000)
    cy.languagePack("로그 > 보안USB > 무결성 검증");
    cy.get('[data-node-key="selfTest"]').click() // 자체 검증
    cy.wait(2000)
    cy.languagePack("로그 > 보안USB > 자체 검증");
    cy.get('[data-node-key="carryOut"]').click() // 보안 USB 반출
    cy.wait(2000)
    cy.languagePack("로그 > 보안USB > 보안 USB 반출");
    cy.get('[data-node-key="carryIn"]').click() // 보안 USB 반입
    cy.wait(2000)
    cy.languagePack("로그 > 보안USB > 보안 USB 반입");
    cy.get('[data-node-key="history"]').click() // 사용 이력
    cy.wait(2000)
    cy.languagePack("로그 > 보안USB > 사용 이력");
    cy.get('[data-node-key="policyUsbEvent"]').click() // 이벤트
    cy.wait(2000)
    cy.languagePack("로그 > 보안USB > 이벤트");

    // 로그 > 자체보호
    cy.get('[style="opacity: 1; order: 5;"] > .ant-menu-title-content > a').click()
    cy.wait(2000)
    cy.languagePack("로그 > 자체보호");

    // 로그 > 서버
    cy.get('[style="opacity: 1; order: 6;"] > .ant-menu-title-content > a').click()
    cy.wait(2000)
    cy.languagePack("로그 > 서버");

  })

  it('5) 설정', () => {

    //cy.loginTTSC("pshyun43@inca.co.kr", "!Incasys1");
    cy.viewport(1440, 900);
    cy.wait(1000)
    cy.visit('https://ttsc.incacube.com/settings/system/systemAdmin')
    //cy.visit('http://10.10.138.242:8080/settings/system/systemAdmin')
    cy.wait(1000)

    // 설정 페이지 2depth 매뉴 2회 반복
    const tabs = [
      { selector: '[style="opacity: 1; order: 0;"] > .ant-menu-title-content > a' },
      { selector: '[style="opacity: 1; order: 1;"] > .ant-menu-title-content > a' },
      { selector: '[style="opacity: 1; order: 2;"] > .ant-menu-title-content > a' }
    ]

    const repeatCount = 2;  // 원하는 반복 횟수 설정 (예: 3회)

    for (let i = 0; i < repeatCount; i++) {
      cy.log(`===== 반복 시작: ${i + 1}회차 =====`);

      tabs.forEach(tab => {
        cy.get(tab.selector).click();
        cy.wait(1000);
      });
    }

    // 시스템 관리자 > 조직 구성
    cy.get('[style="opacity: 1; order: 0;"] > .ant-menu-title-content > a').click()
    cy.get('[data-node-key="systemInsaDB"]').click()
    cy.wait(1000)
    cy.languagePack("설정 > 시스템 관리자 > 조직 구성");
    cy.get('[style="margin-bottom: 10px; display: flex; justify-content: space-between;"] > :nth-child(2) > .ant-btn > span').first().click() // 보조관리자 설정 팝업
    cy.wait(1000)
    cy.languagePack("설정 > 시스템 관리자 > 조직 구성 > 보조관리자 설정 팝업");
    cy.get('.ant-modal-wrap:visible').find('.ant-modal-close-x').click()
    // cy.get('.system_insa_table_btn_area___nydUe > .ant-btn-default').click() // 미리보기 팝업
    // cy.wait(1000)
    // cy.languagePack("설정 > 시스템 관리자 > 조직 구성 > 미리보기 팝업");
    // cy.get('.ant-modal-wrap:visible').find('.ant-modal-close-x').click()
    cy.get('.system_insa_table_btn_area___nydUe > :nth-child(2)').click() // 인사DB 추가 팝업
    cy.wait(1000)
    cy.languagePack("설정 > 시스템 관리자 > 조직 구성 > 인사DB 추가 팝업");
    cy.get('.ant-modal-wrap:visible').find('.ant-modal-close-x').click()

    cy.get('[data-node-key="agentManage"]').click() // 에이전트 관리
    cy.wait(1000)
    cy.languagePack("설정 > 시스템 관리자 > 에이전트 관리");

    // 시스템 관리자 > 공지사항
    cy.get('[data-node-key="systemNotice"]').click()
    cy.wait(1000)
    cy.languagePack("설정 > 시스템 관리자 > 공지사항");
    cy.get('.notic_add_btn___cRyem').click() // 공지사항 추가 팝업
    cy.wait(1000)
    cy.languagePack("설정 > 시스템 관리자 > 공지사항 > 공지사항 추가 팝업");
    cy.get('.ant-modal-wrap:visible').find('.ant-modal-close-x').click()

    // 시스템 관리자 > 계정 관리
    cy.get('[data-node-key="accountManage"]').click()
    cy.wait(1000)
    cy.languagePack("설정 > 시스템 관리자 > 계정 관리");
    cy.wait(1000)
    cy.get('[style="display: flex; align-items: center; gap: 8px;"] > .ant-btn-default').click()
    cy.wait(1000)
    cy.get('.ant-pro-card-tabs > .ant-tabs > .ant-tabs-nav > .ant-tabs-nav-wrap > .ant-tabs-nav-list').find('.ant-tabs-tab-btn').eq(1).click(); // 두번째 탭
    cy.get('.ant-pro-card-tabs > .ant-tabs > .ant-tabs-nav > .ant-tabs-nav-wrap > .ant-tabs-nav-list').find('.ant-tabs-tab-btn').eq(2).click(); // 세번째 탭
    cy.get('.ant-modal-wrap:visible').find('.ant-modal-close-x').click()

    // 설정 > 알림/로그 연동
    cy.get('[style="opacity: 1; order: 1;"] > .ant-menu-title-content > a').click()
    cy.wait(1000)
    cy.languagePack("설정 > 알림/로그 연동");

    // 설정 > 시스템 정보
    cy.get('[style="opacity: 1; order: 2;"] > .ant-menu-title-content > a').click()
    cy.wait(1000)
    cy.languagePack("설정 > 시스템 정보");

  })

  after(() => {
    cy.getLanguagePackIssues().then((issues) => {
      if (issues.length === 0) {
        Cypress.log({
          name: "LANGUAGE_PACK_SUMMARY",
          message: "✓ 전체 테스트에서 언어팩 누락 없음",
        });
        return;
      }

      let summary = `❌❌❌ 전체 테스트 누적 언어팩 누락 목록 (${issues.length}개 페이지)\n`;

      issues.forEach(issue => {
        summary +=
          `\n\n❌❌[${issue.page}] 누락 ${issue.offenders.length}건\n` +    // ⬅⬅⬅ 여기 한 줄 추가
          issue.offenders.map(o => ` ${o}`).join("\n")
      });

      Cypress.log({
        name: "LANGUAGE_PACK_SUMMARY",
        message: summary,
        consoleProps: () => ({ summary, issues })
      });
    });
  });

})