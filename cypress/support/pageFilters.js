// =====================================================================
// 페이지별 필터 영역 기대 텍스트 (언어별)
//
// ColumnSettingDump.cy.js 로 KR/EN/JP/CN 4개 언어에서 수집한
// .ant-pro-form-light-filter-container 의 전체 텍스트다.
// 공백은 하나로 정규화되어 있고, 날짜 범위는 아래 토큰으로 치환되어 있다.
//   {TODAY_TIME_RANGE} → 당일 00:00 ~ 당일 23:59   (정확히 비교)
//   {WEEK_RANGE}       → 7일 전 ~ 오늘             (정확히 비교)
//   {ANY_TIME_RANGE}   → 임의의 날짜시각 범위      (날짜는 검증하지 않음)
//   {ANY_DATE_RANGE}   → 임의의 날짜 범위          (날짜는 검증하지 않음)
//
// cy.assertPageFilters(label) 가 토큰을 정규식으로 바꿔 비교하고,
// 4개 언어 중 하나와 일치하면 이어서 "언어 오염" 검사를 수행한다.
//
// ⚠ 표시가 붙은 항목은 수집 시점에 다른 언어 문자가 섞여 있던 것이다.
//   기대값에는 현재 화면 그대로 담겨 있으므로 일치 비교는 통과하지만,
//   언어 오염 검사에서 실패한다 (= 앱의 언어팩 버그를 드러내는 것이 목적).
//
// 이 파일은 생성물이다. 화면이 바뀌면 덤프를 다시 돌려 갱신할 것.
// =====================================================================

export const PAGE_FILTERS = {
  "현황 > 에이전트": {
    KR: "온/오프라인이슈 제품 보안 상태사용자 명사용자 IDPC 명직급로컬 IPMAC 모듈 상태 OS장기 미접속정책 고정기간 정책오프라인 정책비고",
    EN: "Online/OfflineIssue Product Security StatusUser nameUser IDPC nameRankLocal IPMAC Module Status OSLong-term InactivityPolicy PinnedPeriod PolicyOffline PolicyNotes",
    JP: "オン/オフライン問題 製品 セキュリティ状態ユーザー名ユーザーIDPC名職級ローカルIPMAC モジュール状態 OS長期間未アクセスポリシー固定期間ポリシーオフラインポリシー備考",
    CN: "在线/离线问题 产品 安全状态用户名用户IDPC名称职级本地IPMAC 模块状态 OS长期未连接策略固定周期策略离线策略备注",
  },
  "현황 > 엔드포인트": {
    KR: "온/오프라인이슈 보안 상태사용자 명사용자 ID로컬 IPMACPC 명 OS 모듈 상태 엔진 상태최종검사 일시",
    EN: "Online/OfflineIssue Security StatusUser nameUser IDLocal IPMACPC name OS Module Status Engine StatusLast scan date and time",
    JP: "オン/オフライン問題 セキュリティ状態ユーザー名ユーザーIDローカルIPMACPC名 OS モジュール状態 エンジン状態最終スキャン日時",
    CN: "在线/离线问题 安全状态用户名用户ID本地IPMACPC名称 OS 模块状态 引擎状态最后检查时间",
  },
  "현황 > 엔드포인트 > 검역소": {
    KR: "사용자 명사용자 ID조직로컬 IPMAC진단명 엔진명파일명검역 일시",
    EN: "User nameUser IDOrganizationLocal IPMACDiagnosis Name Engine NameFile nameQuarantine date",
    JP: "ユーザー名ユーザーID組織ローカルIPMAC診断名 エンジン名ファイル名検疫日時",
    CN: "用户名用户ID组织本地IPMAC诊断名称 引擎名称文件名隔离时间",
  },
  "현황 > 매체제어": {
    KR: "온/오프라인사용자 명사용자 ID로컬 IPMACPC 명 모듈 상태 OS 보안 상태 매체제어 승인권자 USB 장치 승인권자",
    EN: "Online/OfflineUser nameUser IDLocal IPMACPC name Module Status OS Security Status Media Control Authorization USB Device Authorization",
    JP: "オン/オフラインユーザー名ユーザーIDローカルIPMACPC名 モジュール状態 OS セキュリティ状態 デバイス制御承認権 USBデバイス承認権",
    CN: "在线/离线用户名用户ID本地IPMACPC名称 模块状态 OS 安全状态 媒体控制授权 USB设备授权",
  },
  "현황 > 매체제어 > 매체 사용 신청": {
    KR: "사용자 명사용자 ID로컬 IPMACPC 명 OS 상태 장치 구분",
    EN: "User nameUser IDLocal IPMACPC name OS Status Media Type",
    JP: "ユーザー名ユーザーIDローカルIPMACPC名 OS 状態 デバイス種類",
    CN: "用户名用户ID本地IPMACPC名称 OS 状态 媒体类型",
  },
  "현황 > 매체제어 > 일반 USB 사용 신청": {
    KR: "사용자 명사용자 IDMACPC 명 OS 상태VIDPIDserial 번호 장치 구분 용도",
    EN: "User nameUser IDMACPC name OS StatusVIDPIDSerial Number Media Type Use",
    JP: "ユーザー名ユーザーIDMACPC名 OS 状態VIDPIDserial番号 デバイス種類 用途",
    CN: "用户名用户IDMACPC名称 OS 状态VIDPIDserial 编号 媒体类型 用途",
  },
  "현황 > 매체제어 > 저장장치 관리": {
    KR: "사용자 명사용자 ID로컬 IPMACPC 명 OS상태수집일자: {WEEK_RANGE}",
    EN: "User nameUser IDLocal IPMACPC name OSStatusCollection Date: {WEEK_RANGE}",
    JP: "ユーザー名ユーザーIDローカルIPMACPC名 OS状態収集日付: {WEEK_RANGE}",
    CN: "用户名用户ID本地IPMACPC名称 OS状态收集日期: {WEEK_RANGE}",
  },
  "현황 > 매체제어 > HID 장치 관리": {
    KR: "사용자 명사용자 ID로컬 IPMACPC 명 HID타입VIDPIDserial 번호상태",
    EN: "User nameUser IDLocal IPMACPC name HID TypeVIDPIDSerial NumberStatus",
    JP: "ユーザー名ユーザーIDローカルIPMACPC名 HIDタイプVIDPIDserial番号状態",
    CN: "用户名用户ID本地IPMACPC名称 HID类型VIDPIDserial 编号状态",
  },
  "현황 > 보안USB": {
    KR: "관리번호 용도사용자 명사용자 IDVIDPIDserial 번호사용승인미승인 반출 허용반출입상태 상태 보안USB 승인권자",
    EN: "Management number UseUser nameUser IDVIDPIDSerial NumberUse ApprovalUnapproved Export AllowedIn/Out Status Status Security USB Approval",
    JP: "管理番号 用途ユーザー名ユーザーIDVIDPIDserial番号使用承認未承認持ち出し許可持ち出し・持ち込み状態 状態 セキュリティUSB承認権",
    CN: "管理编号 用途用户名用户IDVIDPIDserial 编号使用授权允许未授权导出导出导入状态 状态 安全USB 授权",
  },
  "현황 > 보안USB > 장치관리": {
    KR: "관리번호 유무관리번호사용자 명사용자 IDVIDPIDserial 번호미승인 반출 허용 상태 보안USB 승인권자",
    EN: "Management Number ExistenceManagement numberUser nameUser IDVIDPIDSerial NumberUnapproved Export Allowed Status Security USB Approval",
    JP: "管理番号有無管理番号ユーザー名ユーザーIDVIDPIDserial番号未承認持ち出し許可 状態 セキュリティUSB承認権",
    CN: "管理编号有无管理编号用户名用户IDVIDPIDserial 编号允许未授权导出 状态 安全USB 授权",
  },
  "현황 > 보안USB > 보안 USB 반출": {
    KR: "관리번호 용도사용자 명사용자 ID 상태PC 명사용PC MACVIDPIDserial 번호",
    EN: "Management number UseUser NameUser ID StatusPC nameUser PC MAC AddressVIDPIDSerial Number",
    JP: "管理番号 用途ユーザー名ユーザーID 状態PC名使用PC MACアドレスVIDPIDserial番号",
    CN: "管理编号 用途用户名用户ID 状态PC名称使用电脑MAC地址VIDPIDserial 编号",
  },
  "현황 > 보안USB > 보안 USB 반입": {
    KR: "관리번호 용도사용자 명사용자 ID 상태PC 명사용PC MACVIDPIDserial 번호",
    EN: "Management number UseUser NameUser ID StatusPC nameUser PC MAC AddressVIDPIDSerial Number",
    JP: "管理番号 用途ユーザー名ユーザーID 状態PC名使用PC MACアドレスVIDPIDserial番号",
    CN: "管理编号 用途用户名用户ID 状态PC名称使用电脑MAC地址VIDPIDserial 编号",
  },
  "현황 > 보안USB > 보안 USB 비밀번호 재설정": {
    KR: "관리번호 용도사용자 명사용자 ID 상태PC 명사용PC MACVIDPIDserial 번호",
    EN: "Management number UseUser NameUser ID StatusPC nameUser PC MAC AddressVIDPIDSerial Number",
    JP: "管理番号 用途ユーザー名ユーザーID 状態PC名使用PC MACアドレスVIDPIDserial番号",
    CN: "管理编号 用途用户名用户ID 状态PC名称使用电脑MAC地址VIDPIDserial 编号",
  },
  "현황 > 보안USB > 보안 USB 사전발급신청": {
    KR: "용도사용자 명사용자 IDPC 명사용PC MAC 상태",
    EN: "UseUser NameUser IDPC nameUser PC MAC Address Status",
    JP: "用途ユーザー名ユーザーIDPC名使用PC MACアドレス 状態",
    CN: "用途用户名用户IDPC名称使用电脑MAC地址 状态",
  },
  "현황 > 보안USB > 관리번호": {
    KR: "관리번호 용도사용자 명사용자 ID 상태",
    EN: "Management number UseUser nameUser ID Status",
    JP: "管理番号 用途ユーザー名ユーザーID 状態",
    CN: "管理编号 用途用户名用户ID 状态",
  },
  "현황 > 보안USB > 점검대장": {
    KR: "점검일시: {WEEK_RANGE}",
    EN: "Inspection Date/Time: {WEEK_RANGE}",
    JP: "点検日付: {WEEK_RANGE}",
    CN: "检查的日期: {WEEK_RANGE}",
  },
  // ── 소프트웨어 보안USB (TTS 전용) ──
  // ⚠ 수집 시점(2026-11-25)에 이 화면은 EN/JP/CN 으로 바꿔도 필터가 한국어로 나왔다.
  //   EN/JP/CN 값이 KR 과 같은 것은 그 때문이다. 번역이 반영되면 다시 수집해 갱신할 것.
  "현황 > 소프트웨어 보안USB": {
    KR: "관리번호 유무관리번호 용도사용자 명사용자 IDVIDPIDserial 번호사용승인사용만료일미승인 반출 허용반출입상태 상태 보안USB 승인권자",
    EN: "관리번호 유무관리번호 용도사용자 명사용자 IDVIDPIDserial 번호사용승인사용만료일미승인 반출 허용반출입상태 상태 보안USB 승인권자",
    JP: "관리번호 유무관리번호 용도사용자 명사용자 IDVIDPIDserial 번호사용승인사용만료일미승인 반출 허용반출입상태 상태 보안USB 승인권자",
    CN: "관리번호 유무관리번호 용도사용자 명사용자 IDVIDPIDserial 번호사용승인사용만료일미승인 반출 허용반출입상태 상태 보안USB 승인권자",
  },
  "현황 > 소프트웨어 보안USB > 보안 USB 반출": {
    KR: "관리번호 용도사용자 명사용자 ID 상태PC 명MACVIDPIDserial 번호",
    EN: "관리번호 용도사용자 명사용자 ID 상태PC 명MACVIDPIDserial 번호",
    JP: "관리번호 용도사용자 명사용자 ID 상태PC 명MACVIDPIDserial 번호",
    CN: "관리번호 용도사용자 명사용자 ID 상태PC 명MACVIDPIDserial 번호",
  },
  "현황 > 소프트웨어 보안USB > 보안 USB 반입": {
    KR: "관리번호 용도사용자 명사용자 ID 상태PC 명MACVIDPIDserial 번호",
    EN: "관리번호 용도사용자 명사용자 ID 상태PC 명MACVIDPIDserial 번호",
    JP: "관리번호 용도사용자 명사용자 ID 상태PC 명MACVIDPIDserial 번호",
    CN: "관리번호 용도사용자 명사용자 ID 상태PC 명MACVIDPIDserial 번호",
  },
  "현황 > 소프트웨어 보안USB > 보안 USB 비밀번호 재설정": {
    KR: "관리번호 용도사용자 명사용자 ID 상태PC 명MACVIDPIDserial 번호",
    EN: "관리번호 용도사용자 명사용자 ID 상태PC 명MACVIDPIDserial 번호",
    JP: "관리번호 용도사용자 명사용자 ID 상태PC 명MACVIDPIDserial 번호",
    CN: "관리번호 용도사용자 명사용자 ID 상태PC 명MACVIDPIDserial 번호",
  },
  "현황 > 소프트웨어 보안USB > 보안 USB 생성 신청": {
    KR: "사용자 명사용자 IDPC 명MAC 상태",
    EN: "사용자 명사용자 IDPC 명MAC 상태",
    JP: "사용자 명사용자 IDPC 명MAC 상태",
    CN: "사용자 명사용자 IDPC 명MAC 상태",
  },
  "현황 > 소프트웨어 보안USB > 보안 USB 반납신청": {
    KR: "관리번호 용도사용자 명사용자 ID 상태PC 명MACVIDPIDserial 번호",
    EN: "관리번호 용도사용자 명사용자 ID 상태PC 명MACVIDPIDserial 번호",
    JP: "관리번호 용도사용자 명사용자 ID 상태PC 명MACVIDPIDserial 번호",
    CN: "관리번호 용도사용자 명사용자 ID 상태PC 명MACVIDPIDserial 번호",
  },
  "현황 > 소프트웨어 보안USB > 관리번호": {
    KR: "관리번호 용도사용자 명사용자 ID 상태",
    EN: "관리번호 용도사용자 명사용자 ID 상태",
    JP: "관리번호 용도사용자 명사용자 ID 상태",
    CN: "관리번호 용도사용자 명사용자 ID 상태",
  },
  "현황 > 소프트웨어 보안USB > 점검대장": {
    KR: "점검일시: {WEEK_RANGE}",
    EN: "점검일시: {WEEK_RANGE}",
    JP: "점검일시: {WEEK_RANGE}",
    CN: "점검일시: {WEEK_RANGE}",
  },
  "현황 > 자산관리": {
    KR: "사용자 명사용자 ID로컬 IPMACPC 명 OS 상태 시스템 반출 승인권자",
    EN: "User nameUser IDLocal IPMACPC name OS Status System Export Authorization",
    JP: "ユーザー名ユーザーIDローカルIPMACPC名 OS 状態 システム持ち出し承認権",
    CN: "用户名用户ID本地IPMACPC名称 OS 状态 系统导出授权",
  },
  "현황 > 자산관리 > 시스템 반출": {
    KR: "사용자 명사용자 ID로컬 IPMACPC 명 OS 상태요청일자반출 예정일자반입 예정일자",
    EN: "User nameUser IDLocal IPMACPC name OS StatusRequest DateExpected export dateExpected import date",
    JP: "ユーザー名ユーザーIDローカルIPMACPC名 OS 状態リクエスト日付持ち出し予定日付持ち込み予定日付",
    CN: "用户名用户ID本地IPMACPC名称 OS 状态请求日期预计导出日期预计导入日期",
  },
  "현황 > 자산관리 > 시스템 반입": {
    KR: "사용자 명사용자 ID로컬 IPMACPC 명 OS요청일자반출 예정일자반입 예정일자 상태",
    EN: "User nameUser IDLocal IPMACPC name OSRequest DateExpected export dateExpected import date Status",
    JP: "ユーザー名ユーザーIDローカルIPMACPC名 OSリクエスト日付持ち出し予定日付持ち込み予定日付 状態",
    CN: "用户名用户ID本地IPMACPC名称 OS请求日期预计导出日期预计导入日期 状态",
  },
  "현황 > 정책": {
    KR: "사용자 명사용자 ID로컬 IPMAC OS기간 정책 여부 에이전트 엔드포인트 매체제어 방화벽 자체보호 보안USB 자산관리",
    EN: "User nameUser IDLocal IPMAC OSPeriod Policy Status Agent Endpoint Media Control Firewall Self Protection Security USB Asset Management",
    JP: "ユーザー名ユーザーIDローカルIPMAC OS期間ポリシー有無 エージェント エンドポイント デバイス制御 ファイアウォール 自己保護 セキュリティUSB 資産管理",
    CN: "用户名用户ID本地IPMAC OS周期策略有无 代理 端点 媒体控制 防火墙 自身保护 安全USB 资产管理",
  },
  // TTSC 는 자산관리 제품이 없어 마지막 '자산관리' 필터가 빠진다
  "현황 > 정책 (TTSC)": {
    KR: "사용자 명사용자 ID로컬 IPMAC OS기간 정책 여부 에이전트 엔드포인트 매체제어 방화벽 자체보호",
    EN: "User nameUser IDLocal IPMAC OSPeriod Policy Status Agent Endpoint Media Control Firewall Self Protection",
    JP: "ユーザー名ユーザーIDローカルIPMAC OS期間ポリシー有無 エージェント エンドポイント デバイス制御 ファイアウォール 自己保護",
    CN: "用户名用户ID本地IPMAC OS周期策略有无 代理 端点 媒体控制 防火墙 自身保护",
  },
  "현황 > 명령전송": {
    KR: "선택해 주세요명령시작시간: {WEEK_RANGE}",
    EN: "Please selectCommandStart Time: {WEEK_RANGE}",
    JP: "選択してくださいコマンド開始時間: {WEEK_RANGE}",
    CN: "请选择命令开始时间: {WEEK_RANGE}",
  },
  "로그 > 에이전트": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IPMACPC 명 OS 행위결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationLocal IPMACPC name OS actionResult",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織ローカルIPMACPC名 OS 振る舞い結果",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织本地IPMACPC名称 OS 行为结果",
  },
  "로그 > 에이전트 > 무결성 검증": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IPMACPC 명 OS파일 경로결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationLocal IPMACPC name OSFile PathResult",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織ローカルIPMACPC名 OSファイルパス結果",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织本地IPMACPC名称 OS文件路径结果",
  },
  "로그 > 에이전트 > 자체 검증": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IPMACPC 명 OS파일 경로결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationLocal IPMACPC name OSFile PathResult",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織ローカルIPMACPC名 OSファイルパス結果",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织本地IPMACPC名称 OS文件路径结果",
  },
  "로그 > 에이전트 > 로그 수집": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IPMAC OS파일 경로결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationLocal IPMAC OSFile PathResult",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織ローカルIPMAC OSファイルパス結果",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织本地IPMAC OS文件路径结果",
  },
  "로그 > 에이전트 > 이벤트": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IPMACPC 명 OS 행위결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationLocal IPMACPC name OS actionResult",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織ローカルIPMACPC名 OS 振る舞い結果",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织本地IPMACPC名称 OS 行为结果",
  },
  "로그 > 엔드포인트": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IP 행위진단명MAC 엔진명파일 경로 결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationLocal IP actionDiagnosis NameMAC Engine NameFile Path Result",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織ローカルIP 振る舞い診断名MAC エンジン名ファイルパス 結果",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织本地IP 行为诊断名称MAC 引擎名称文件路径 结果",
  },
  "로그 > 엔드포인트 > 행위 기반": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IPMAC파일 경로 결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationLocal IPMACFile Path Result",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織ローカルIPMACファイルパス 結果",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织本地IPMAC文件路径 结果",
  },
  "로그 > 엔드포인트 > MBR 보호": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IPMAC파일 경로 결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationLocal IPMACFile Path Result",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織ローカルIPMACファイルパス 結果",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织本地IPMAC文件路径 结果",
  },
  "로그 > 엔드포인트 > 랜섬 웨어": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IPMAC파일 경로 결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationLocal IPMACFile Path Result",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織ローカルIPMACファイルパス 結果",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织本地IPMAC文件路径 结果",
  },
  "로그 > 엔드포인트 > 악성 코드": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IP 행위진단명MAC 엔진명파일 경로 결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationLocal IP actionDiagnosis NameMAC Engine NameFile Path Result",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織ローカルIP 振る舞い診断名MAC エンジン名ファイルパス 結果",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织本地IP 行为诊断名称MAC 引擎名称文件路径 结果",
  },
  "로그 > 엔드포인트 > 검역소": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IPMACPC 명진단명파일명 행위 결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationLocal IPMACPC nameDiagnosis NameFile name action Result",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織ローカルIPMACPC名診断名ファイル名 振る舞い 結果",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织本地IPMACPC名称诊断名称文件名 行为 结果",
  },
  "로그 > 방화벽": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IPMAC OS원격지 IP원격지 PORT 프로토콜 방향파일 경로결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationLocal IPMAC OSRemote IPRemote PORT Protocol directionFile PathResult",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織ローカルIPMAC OSリモートIPリモートPORT プロトコル 方向ファイルパス結果",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织本地IPMAC OS远程IP远程PORT 协议 方向文件路径结果",
  },
  "로그 > 방화벽 > 침입 차단": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IPMAC OS원격지 IP원격지 PORT 프로토콜 방향결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationLocal IPMAC OSRemote IPRemote PORT Protocol directionResult",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織ローカルIPMAC OSリモートIPリモートPORT プロトコル 方向結果",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织本地IPMAC OS远程IP远程PORT 协议 方向结果",
  },
  "로그 > 방화벽 > 침입 방지": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IPMAC OS원격지 IP원격지 PORT 프로토콜 방향결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationLocal IPMAC OSRemote IPRemote PORT Protocol directionResult",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織ローカルIPMAC OSリモートIPリモートPORT プロトコル 方向結果",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织本地IPMAC OS远程IP远程PORT 协议 方向结果",
  },
  "로그 > 방화벽 > 공유폴더 차단": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IPMAC OS원격지 IP원격지 PORT 프로토콜 방향결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationLocal IPMAC OSRemote IPRemote PORT Protocol directionResult",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織ローカルIPMAC OSリモートIPリモートPORT プロトコル 方向結果",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织本地IPMAC OS远程IP远程PORT 协议 方向结果",
  },
  "로그 > 방화벽 > 사이트 차단": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IPMAC OS프로세스결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationLocal IPMAC OSprocessResult",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織ローカルIPMAC OSプロセス結果",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织本地IPMAC OS进程结果",
  },
  "로그 > 방화벽 > 스텔스 차단": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IPMAC OS원격지 IP원격지 PORT 방향결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationLocal IPMAC OSRemote IPRemote PORT directionResult",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織ローカルIPMAC OSリモートIPリモートPORT 方向結果",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织本地IPMAC OS远程IP远程PORT 方向结果",
  },
  "로그 > 방화벽 > 이상 패킷 차단": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IPMAC OS원격지 IP원격지 PORT 방향결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationLocal IPMAC OSRemote IPRemote PORT directionResult",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織ローカルIPMAC OSリモートIPリモートPORT 方向結果",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织本地IPMAC OS远程IP远程PORT 方向结果",
  },
  "로그 > 방화벽 > 프로그램 인증": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IPMAC OS원격지 IP원격지 PORT 프로토콜 방향파일 경로결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationLocal IPMAC OSRemote IPRemote PORT Protocol directionFile PathResult",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織ローカルIPMAC OSリモートIPリモートPORT プロトコル 方向ファイルパス結果",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织本地IPMAC OS远程IP远程PORT 协议 方向文件路径结果",
  },
  "로그 > 매체제어": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IPMACPC 명 OS 장치 구분 예외 관리 접근 유형상태VIDPIDserial 번호",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationLocal IPMACPC name OS Media Type Exception Management Access TypeStatusVIDPIDSerial Number",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織ローカルIPMACPC名 OS デバイス種類 例外管理 アクセス種別状態VIDPIDserial番号",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织本地IPMACPC名称 OS 媒体类型 异常管理 访问类型状态VIDPIDserial 编号",
  },
  "로그 > 매체제어 > 매체 사용": {
    KR: "사용자 명사용자 ID조직로컬 IPMAC OS 상태요청일자: {ANY_TIME_RANGE} 장치 구분",
    EN: "User nameUser IDOrganizationLocal IPMAC OS StatusRequest Date: {ANY_TIME_RANGE} Media Type",
    JP: "ユーザー名ユーザーID組織ローカルIPMAC OS 状態リクエスト日付: {ANY_TIME_RANGE} デバイス種類",
    CN: "用户名用户ID组织本地IPMAC OS 状态请求日期: {ANY_TIME_RANGE} 媒体类型",
  },
  "로그 > 매체제어 > USB 장치 사용": {
    KR: "사용자 명사용자 ID조직PC 명MAC OS 상태VIDPIDserial 번호 장치 구분요청일자: {ANY_TIME_RANGE}",
    EN: "User nameUser IDOrganizationPC nameMAC OS StatusVIDPIDSerial Number Media TypeRequest Date: {ANY_TIME_RANGE}",
    JP: "ユーザー名ユーザーID組織PC名MAC OS 状態VIDPIDserial番号 デバイス種類リクエスト日付: {ANY_TIME_RANGE}",
    CN: "用户名用户ID组织PC名称MAC OS 状态VIDPIDserial 编号 媒体类型请求日期: {ANY_TIME_RANGE}",
  },
  "로그 > 매체제어 > 저장장치 관리": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID로컬 IPMACPC 명 OS 구분상태",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDLocal IPMACPC name OS TypeStatus",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーIDローカルIPMACPC名 OS イベント種類状態",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID本地IPMACPC名称 OS 事件类型状态",
  },
  "로그 > 매체제어 > HID 장치 관리": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IPMACPC 명 OS HID타입VIDPIDserial 번호",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationLocal IPMACPC name OS HID TypeVIDPIDSerial Number",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織ローカルIPMACPC名 OS HIDタイプVIDPIDserial番号",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织本地IPMACPC名称 OS HID类型VIDPIDserial 编号",
  },
  "로그 > 매체제어 > 이벤트": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IPMACPC 명 OS 장치 구분 예외 관리 접근 유형상태VIDPIDserial 번호",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationLocal IPMACPC name OS Media Type Exception Management Access TypeStatusVIDPIDSerial Number",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織ローカルIPMACPC名 OS デバイス種類 例外管理 アクセス種別状態VIDPIDserial番号",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织本地IPMACPC名称 OS 媒体类型 异常管理 访问类型状态VIDPIDserial 编号",
  },
  "로그 > 보안USB": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}관리번호 용도사용자 명사용자 ID조직사용PC MAC사용PC IPVIDPIDserial 번호 에이전트 상태 보안 USB 상태 행위결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}Management number UseUser nameUser IDOrganizationUser PC MAC AddressUser PC IP AddressVIDPIDSerial Number Agent Status Security USB Status actionResult",
    JP: "エージェント日時: {TODAY_TIME_RANGE}管理番号 用途ユーザー名ユーザーID組織使用PC MACアドレス使用PC IPアドレスVIDPIDserial番号 エージェント状態 セキュリティUSB状態 振る舞い結果",
    CN: "代理时间: {TODAY_TIME_RANGE}管理编号 用途用户名用户ID组织使用电脑MAC地址使用电脑IP地址VIDPIDserial 编号 代理状态 安全USB 状态 行为结果",
  },
  "로그 > 보안USB > 무결성 검증": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}관리번호사용자 명사용자 ID조직사용PC MAC사용PC IPVIDPIDserial 번호파일 경로결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}Management numberUser nameUser IDOrganizationUser PC MAC AddressUser PC IP AddressVIDPIDSerial NumberFile PathResult",
    JP: "エージェント日時: {TODAY_TIME_RANGE}管理番号ユーザー名ユーザーID組織使用PC MACアドレス使用PC IPアドレスVIDPIDserial番号ファイルパス結果",
    CN: "代理时间: {TODAY_TIME_RANGE}管理编号用户名用户ID组织使用电脑MAC地址使用电脑IP地址VIDPIDserial 编号文件路径结果",
  },
  "로그 > 보안USB > 자체 검증": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}관리번호사용자 명사용자 ID조직사용PC MAC사용PC IPVIDPIDserial 번호파일 경로결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}Management numberUser nameUser IDOrganizationUser PC MAC AddressUser PC IP AddressVIDPIDSerial NumberFile PathResult",
    JP: "エージェント日時: {TODAY_TIME_RANGE}管理番号ユーザー名ユーザーID組織使用PC MACアドレス使用PC IPアドレスVIDPIDserial番号ファイルパス結果",
    CN: "代理时间: {TODAY_TIME_RANGE}管理编号用户名用户ID组织使用电脑MAC地址使用电脑IP地址VIDPIDserial 编号文件路径结果",
  },
  "로그 > 보안USB > 보안 USB 반출": {
    KR: "요청일자: {ANY_TIME_RANGE}관리번호 용도사용자 명사용자 ID조직처리 구분처리자 상태MACVIDPIDserial 번호반출 예정일자반입 예정일자",
    EN: "Request Date: {ANY_TIME_RANGE}Management number UseUser NameUser IDOrganizationProcess TypeHandler StatusMACVIDPIDSerial NumberExpected export dateExpected import date",
    JP: "リクエスト日付: {ANY_TIME_RANGE}管理番号 用途ユーザー名ユーザーID組織処理区分処理者 状態MACVIDPIDserial番号持ち出し予定日付持ち込み予定日付",
    CN: "请求日期: {ANY_TIME_RANGE}管理编号 用途用户名用户ID组织处理类型处理人 状态MACVIDPIDserial 编号预计导出日期预计导入日期",
  },
  "로그 > 보안USB > 보안 USB 반입": {
    KR: "요청일자: {ANY_TIME_RANGE}관리번호 용도사용자 명사용자 ID조직처리 구분처리자상태MACVIDPIDserial 번호",
    EN: "Request Date: {ANY_TIME_RANGE}Management number UseUser nameUser IDOrganizationProcess TypeHandlerStatusMACVIDPIDSerial Number",
    JP: "リクエスト日付: {ANY_TIME_RANGE}管理番号 用途ユーザー名ユーザーID組織処理区分処理者状態MACVIDPIDserial番号",
    CN: "请求日期: {ANY_TIME_RANGE}管理编号 用途用户名用户ID组织处理类型处理人状态MACVIDPIDserial 编号",
  },
  "로그 > 보안USB > 악성코드 검사": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}관리번호사용자 명사용자 ID조직사용PC MAC사용PC IPVIDPIDserial 번호파일 경로진단명 엔진명 결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}Management numberUser nameUser IDOrganizationUser PC MAC AddressUser PC IP AddressVIDPIDSerial NumberFile PathDiagnosis Name Engine Name Result",
    JP: "エージェント日時: {TODAY_TIME_RANGE}管理番号ユーザー名ユーザーID組織使用PC MACアドレス使用PC IPアドレスVIDPIDserial番号ファイルパス診断名 エンジン名 結果",
    CN: "代理时间: {TODAY_TIME_RANGE}管理编号用户名用户ID组织使用电脑MAC地址使用电脑IP地址VIDPIDserial 编号文件路径诊断名称 引擎名称 结果",
  },
  "로그 > 보안USB > 보안 USB 비밀번호 재설정": {
    KR: "요청일자: {ANY_TIME_RANGE}관리번호 용도사용자 명사용자 ID조직 상태MACVIDPIDserial 번호",
    EN: "Request Date: {ANY_TIME_RANGE}Management number UseUser NameUser IDOrganization StatusMACVIDPIDSerial Number",
    JP: "リクエスト日付: {ANY_TIME_RANGE}管理番号 用途ユーザー名ユーザーID組織 状態MACVIDPIDserial番号",
    CN: "请求日期: {ANY_TIME_RANGE}管理编号 用途用户名用户ID组织 状态MACVIDPIDserial 编号",
  },
  "로그 > 보안USB > 보안 USB 사전발급신청": {
    KR: "용도사용자 명사용자 IDPC 명MAC 상태요청일자: {ANY_TIME_RANGE}",
    EN: "UseUser NameUser IDPC nameMAC StatusRequest Date: {ANY_TIME_RANGE}",
    JP: "用途ユーザー名ユーザーIDPC名MAC 状態リクエスト日付: {ANY_TIME_RANGE}",
    CN: "用途用户名用户IDPC名称MAC 状态请求日期: {ANY_TIME_RANGE}",
  },
  "로그 > 보안USB > 사용 이력": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}관리번호 용도사용자 명사용자 ID조직로컬 IPMAC사용PC MACVIDPIDserial 번호 에이전트 상태 보안 USB 상태파일명",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}Management number UseUser nameUser IDOrganizationLocal IPMACUsed PC MACVIDPIDSerial Number Agent Status Security USB StatusFile Name",
    JP: "エージェント日時: {TODAY_TIME_RANGE}管理番号 用途ユーザー名ユーザーID組織ローカルIPMAC使用PC MACVIDPIDserial番号 エージェント状態 セキュリティUSB状態ファイル名",
    CN: "代理时间: {TODAY_TIME_RANGE}管理编号 用途用户名用户ID组织本地IPMAC使用PC MACVIDPIDserial 编号 代理状态 安全USB 状态文件名",
  },
  "로그 > 보안USB > 원본파일 저장소": {
    KR: "일자: {TODAY_TIME_RANGE} 위치사용자 명사용자 ID로컬 IPMAC파일 명신청자 명신청자 ID파일 저장일시 행위결과",
    EN: "Date: {TODAY_TIME_RANGE} LocationUser nameUser IDLocal IPMACFile nameApplicant nameApplicant IDFile Save Date/Time actionResult",
    JP: "日時: {TODAY_TIME_RANGE} 場所ユーザー名ユーザーIDローカルIPMACファイル名申請者名申請者IDファイル保存日時 振る舞い結果",
    CN: "日期: {TODAY_TIME_RANGE} 位置用户名用户ID本地IPMAC文件名称申请人姓名申请人ID文件保存日期 行为结果",
  },
  "로그 > 보안USB > 이벤트": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}관리번호 용도사용자 명사용자 ID조직사용PC MAC사용PC IPVIDPIDserial 번호 에이전트 상태 보안 USB 상태 행위결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}Management number UseUser nameUser IDOrganizationUser PC MAC AddressUser PC IP AddressVIDPIDSerial Number Agent Status Security USB Status actionResult",
    JP: "エージェント日時: {TODAY_TIME_RANGE}管理番号 用途ユーザー名ユーザーID組織使用PC MACアドレス使用PC IPアドレスVIDPIDserial番号 エージェント状態 セキュリティUSB状態 振る舞い結果",
    CN: "代理时间: {TODAY_TIME_RANGE}管理编号 用途用户名用户ID组织使用电脑MAC地址使用电脑IP地址VIDPIDserial 编号 代理状态 安全USB 状态 行为结果",
  },
  // ── 소프트웨어 보안USB (TTS 전용) ──
  // ⚠ 수집 시점(2026-11-25)에 이 화면은 EN/JP/CN 으로 바꿔도 필터가 한국어로 나왔다.
  //   EN/JP/CN 값이 KR 과 같은 것은 그 때문이다. 번역이 반영되면 다시 수집해 갱신할 것.
  "로그 > 소프트웨어 보안USB": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}관리번호 용도사용자 명사용자 ID조직사용PC MAC사용PC IPVIDPIDserial 번호 에이전트 상태 보안 USB 상태 행위결과",
    EN: "에이전트 일시: {TODAY_TIME_RANGE}관리번호 용도사용자 명사용자 ID조직사용PC MAC사용PC IPVIDPIDserial 번호 에이전트 상태 보안 USB 상태 행위결과",
    JP: "에이전트 일시: {TODAY_TIME_RANGE}관리번호 용도사용자 명사용자 ID조직사용PC MAC사용PC IPVIDPIDserial 번호 에이전트 상태 보안 USB 상태 행위결과",
    CN: "에이전트 일시: {TODAY_TIME_RANGE}관리번호 용도사용자 명사용자 ID조직사용PC MAC사용PC IPVIDPIDserial 번호 에이전트 상태 보안 USB 상태 행위결과",
  },
  "로그 > 소프트웨어 보안USB > 무결성 검증": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}관리번호사용자 명사용자 ID조직사용PC MAC사용PC IPVIDPIDserial 번호파일 경로결과",
    EN: "에이전트 일시: {TODAY_TIME_RANGE}관리번호사용자 명사용자 ID조직사용PC MAC사용PC IPVIDPIDserial 번호파일 경로결과",
    JP: "에이전트 일시: {TODAY_TIME_RANGE}관리번호사용자 명사용자 ID조직사용PC MAC사용PC IPVIDPIDserial 번호파일 경로결과",
    CN: "에이전트 일시: {TODAY_TIME_RANGE}관리번호사용자 명사용자 ID조직사용PC MAC사용PC IPVIDPIDserial 번호파일 경로결과",
  },
  "로그 > 소프트웨어 보안USB > 자체 검증": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}관리번호사용자 명사용자 ID조직사용PC MAC사용PC IPVIDPIDserial 번호파일 경로결과",
    EN: "에이전트 일시: {TODAY_TIME_RANGE}관리번호사용자 명사용자 ID조직사용PC MAC사용PC IPVIDPIDserial 번호파일 경로결과",
    JP: "에이전트 일시: {TODAY_TIME_RANGE}관리번호사용자 명사용자 ID조직사용PC MAC사용PC IPVIDPIDserial 번호파일 경로결과",
    CN: "에이전트 일시: {TODAY_TIME_RANGE}관리번호사용자 명사용자 ID조직사용PC MAC사용PC IPVIDPIDserial 번호파일 경로결과",
  },
  "로그 > 소프트웨어 보안USB > 보안 USB 반출": {
    KR: "요청일자: {ANY_TIME_RANGE}관리번호 용도사용자 명사용자 ID조직처리 구분처리자 상태MACVIDPIDserial 번호반출 예정일자반입 예정일자",
    EN: "요청일자: {ANY_TIME_RANGE}관리번호 용도사용자 명사용자 ID조직처리 구분처리자 상태MACVIDPIDserial 번호반출 예정일자반입 예정일자",
    JP: "요청일자: {ANY_TIME_RANGE}관리번호 용도사용자 명사용자 ID조직처리 구분처리자 상태MACVIDPIDserial 번호반출 예정일자반입 예정일자",
    CN: "요청일자: {ANY_TIME_RANGE}관리번호 용도사용자 명사용자 ID조직처리 구분처리자 상태MACVIDPIDserial 번호반출 예정일자반입 예정일자",
  },
  "로그 > 소프트웨어 보안USB > 보안 USB 반입": {
    KR: "요청일자: {ANY_TIME_RANGE}관리번호 용도사용자 명사용자 ID조직처리 구분처리자 상태MACVIDPIDserial 번호",
    EN: "요청일자: {ANY_TIME_RANGE}관리번호 용도사용자 명사용자 ID조직처리 구분처리자 상태MACVIDPIDserial 번호",
    JP: "요청일자: {ANY_TIME_RANGE}관리번호 용도사용자 명사용자 ID조직처리 구분처리자 상태MACVIDPIDserial 번호",
    CN: "요청일자: {ANY_TIME_RANGE}관리번호 용도사용자 명사용자 ID조직처리 구분처리자 상태MACVIDPIDserial 번호",
  },
  "로그 > 소프트웨어 보안USB > 보안 USB 비밀번호 재설정": {
    KR: "요청일자: {ANY_TIME_RANGE}관리번호 용도사용자 명사용자 ID조직 상태MACVIDPIDserial 번호",
    EN: "요청일자: {ANY_TIME_RANGE}관리번호 용도사용자 명사용자 ID조직 상태MACVIDPIDserial 번호",
    JP: "요청일자: {ANY_TIME_RANGE}관리번호 용도사용자 명사용자 ID조직 상태MACVIDPIDserial 번호",
    CN: "요청일자: {ANY_TIME_RANGE}관리번호 용도사용자 명사용자 ID조직 상태MACVIDPIDserial 번호",
  },
  "로그 > 소프트웨어 보안USB > 보안 USB 생성 신청": {
    KR: "요청일자: {ANY_TIME_RANGE}사용자 명사용자 IDPC 명MAC 상태",
    EN: "요청일자: {ANY_TIME_RANGE}사용자 명사용자 IDPC 명MAC 상태",
    JP: "요청일자: {ANY_TIME_RANGE}사용자 명사용자 IDPC 명MAC 상태",
    CN: "요청일자: {ANY_TIME_RANGE}사용자 명사용자 IDPC 명MAC 상태",
  },
  "로그 > 소프트웨어 보안USB > 보안 USB 반납신청": {
    KR: "요청일자: {ANY_TIME_RANGE}관리번호 용도사용자 명사용자 ID조직 상태MACVIDPIDserial 번호",
    EN: "요청일자: {ANY_TIME_RANGE}관리번호 용도사용자 명사용자 ID조직 상태MACVIDPIDserial 번호",
    JP: "요청일자: {ANY_TIME_RANGE}관리번호 용도사용자 명사용자 ID조직 상태MACVIDPIDserial 번호",
    CN: "요청일자: {ANY_TIME_RANGE}관리번호 용도사용자 명사용자 ID조직 상태MACVIDPIDserial 번호",
  },
  "로그 > 소프트웨어 보안USB > 사용 이력": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}관리번호 용도사용자 명사용자 ID조직로컬 IPMAC사용PC MACVIDPIDserial 번호 에이전트 상태 보안 USB 상태파일명",
    EN: "에이전트 일시: {TODAY_TIME_RANGE}관리번호 용도사용자 명사용자 ID조직로컬 IPMAC사용PC MACVIDPIDserial 번호 에이전트 상태 보안 USB 상태파일명",
    JP: "에이전트 일시: {TODAY_TIME_RANGE}관리번호 용도사용자 명사용자 ID조직로컬 IPMAC사용PC MACVIDPIDserial 번호 에이전트 상태 보안 USB 상태파일명",
    CN: "에이전트 일시: {TODAY_TIME_RANGE}관리번호 용도사용자 명사용자 ID조직로컬 IPMAC사용PC MACVIDPIDserial 번호 에이전트 상태 보안 USB 상태파일명",
  },
  "로그 > 소프트웨어 보안USB > 원본파일 저장소": {
    KR: "일자: {TODAY_TIME_RANGE} 위치사용자 명사용자 ID로컬 IP파일 명신청자 명신청자 ID파일 저장일시 행위결과",
    EN: "일자: {TODAY_TIME_RANGE} 위치사용자 명사용자 ID로컬 IP파일 명신청자 명신청자 ID파일 저장일시 행위결과",
    JP: "일자: {TODAY_TIME_RANGE} 위치사용자 명사용자 ID로컬 IP파일 명신청자 명신청자 ID파일 저장일시 행위결과",
    CN: "일자: {TODAY_TIME_RANGE} 위치사용자 명사용자 ID로컬 IP파일 명신청자 명신청자 ID파일 저장일시 행위결과",
  },
  "로그 > 소프트웨어 보안USB > 이벤트": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}관리번호 용도사용자 명사용자 ID조직사용PC MAC사용PC IPVIDPIDserial 번호 에이전트 상태 보안 USB 상태 행위결과",
    EN: "에이전트 일시: {TODAY_TIME_RANGE}관리번호 용도사용자 명사용자 ID조직사용PC MAC사용PC IPVIDPIDserial 번호 에이전트 상태 보안 USB 상태 행위결과",
    JP: "에이전트 일시: {TODAY_TIME_RANGE}관리번호 용도사용자 명사용자 ID조직사용PC MAC사용PC IPVIDPIDserial 번호 에이전트 상태 보안 USB 상태 행위결과",
    CN: "에이전트 일시: {TODAY_TIME_RANGE}관리번호 용도사용자 명사용자 ID조직사용PC MAC사용PC IPVIDPIDserial 번호 에이전트 상태 보안 USB 상태 행위결과",
  },
  "로그 > 자산관리": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직PC 명MAC OS 카테고리프로그램 명상태",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationPC nameMAC OS CategoryProgram NameStatus",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織PC名MAC OS カテゴリプログラム名ステータス",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织PC名称MAC OS 类别程序名称状态",
  },
  "로그 > 자산관리 > 시스템 반출": {
    KR: "사용자 명사용자 ID조직로컬 IPMACPC 명 OS 상태요청일자: {ANY_TIME_RANGE}반출 예정일자반입 예정일자",
    EN: "User nameUser IDOrganizationLocal IPMACPC name OS StatusRequest Date: {ANY_TIME_RANGE}Expected export dateExpected import date",
    JP: "ユーザー名ユーザーID組織ローカルIPMACPC名 OS 状態リクエスト日付: {ANY_TIME_RANGE}持ち出し予定日付持ち込み予定日付",
    CN: "用户名用户ID组织本地IPMACPC名称 OS 状态请求日期: {ANY_TIME_RANGE}预计导出日期预计导入日期",
  },
  "로그 > 자산관리 > 시스템 반입": {
    KR: "사용자 명사용자 ID조직로컬 IPMACPC 명 OS요청일자: {ANY_TIME_RANGE}반출 예정일자반입 예정일자반입일자",
    EN: "User nameUser IDOrganizationLocal IPMACPC name OSRequest Date: {ANY_TIME_RANGE}Expected export dateExpected import dateImport date",
    JP: "ユーザー名ユーザーID組織ローカルIPMACPC名 OSリクエスト日付: {ANY_TIME_RANGE}持ち出し予定日付持ち込み予定日付持ち込み日付",
    CN: "用户名用户ID组织本地IPMACPC名称 OS请求日期: {ANY_TIME_RANGE}预计导出日期预计导入日期导入日期",
  },
  "로그 > 자산관리 > 무단 반출": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IPMACPC 명 OS",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationLocal IPMACPC name OS",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織ローカルIPMACPC名 OS",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织本地IPMACPC名称 OS",
  },
  "로그 > 자산관리 > 프로그램 실행 차단": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직PC 명MAC OS 카테고리프로그램 명상태",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationPC nameMAC OS CategoryProgram NameStatus",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織PC名MAC OS カテゴリプログラム名ステータス",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织PC名称MAC OS 类别程序名称状态",
  },
  "로그 > 자체보호": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IPMAC OS 행위접근 경로파일 경로결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationLocal IPMAC OS actionAccess PathFile PathResult",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織ローカルIPMAC OS 振る舞いアクセスパスファイルパス結果",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织本地IPMAC OS 行为访问路径文件路径结果",
  },
  "로그 > 서버": {
    KR: "일자: {TODAY_TIME_RANGE}사용자 명사용자 ID로컬 IP 작업 이력결과",
    EN: "Date: {TODAY_TIME_RANGE}User nameUser IDLocal IP Job HistoryResult",
    JP: "日時: {TODAY_TIME_RANGE}ユーザー名ユーザーIDローカルIP 作業履歴結果",
    CN: "日期: {TODAY_TIME_RANGE}用户名用户ID本地IP 操作历史结果",
  },
  "로그 > 서버 > 무결성 검증": {
    KR: "일자: {TODAY_TIME_RANGE}사용자 명사용자 ID로컬 IP결과",
    EN: "Date: {TODAY_TIME_RANGE}User nameUser IDLocal IPResult",
    JP: "日時: {TODAY_TIME_RANGE}ユーザー名ユーザーIDローカルIP結果",
    CN: "日期: {TODAY_TIME_RANGE}用户名用户ID本地IP结果",
  },
  "로그 > 서버 > 자체 검증": {
    KR: "일자: {TODAY_TIME_RANGE}사용자 명사용자 ID로컬 IP결과",
    EN: "Date: {TODAY_TIME_RANGE}User nameUser IDLocal IPResult",
    JP: "日時: {TODAY_TIME_RANGE}ユーザー名ユーザーIDローカルIP結果",
    CN: "日期: {TODAY_TIME_RANGE}用户名用户ID本地IP结果",
  },
  "로그 > 서버 > 업데이트": {
    KR: "일자: {TODAY_TIME_RANGE}사용자 명사용자 ID로컬 IP결과",
    EN: "Date: {TODAY_TIME_RANGE}User nameUser IDLocal IPResult",
    JP: "日時: {TODAY_TIME_RANGE}ユーザー名ユーザーIDローカルIP結果",
    CN: "日期: {TODAY_TIME_RANGE}用户名用户ID本地IP结果",
  },
  "로그 > 서버 > 관리자 작업이력": {
    KR: "일자: {TODAY_TIME_RANGE}사용자 명사용자 ID로컬 IP 작업 이력결과",
    EN: "Date: {TODAY_TIME_RANGE}User nameUser IDLocal IP Job HistoryResult",
    JP: "日時: {TODAY_TIME_RANGE}ユーザー名ユーザーIDローカルIP 作業履歴結果",
    CN: "日期: {TODAY_TIME_RANGE}用户名用户ID本地IP 操作历史结果",
  },
  "로그 > 서버 > 명령전송": {
    KR: "선택해 주세요명령시작시간: {ANY_TIME_RANGE}",
    EN: "Please selectCommandStart Time: {ANY_TIME_RANGE}",
    JP: "選択してくださいコマンド開始時間: {ANY_TIME_RANGE}",
    CN: "请选择命令开始时间: {ANY_TIME_RANGE}",
  },
};

// =====================================================================
// CC인증 형상(TTS_CC) 전용 기대값 — 2026-11-26 CC 형상 화면에서 수집.
// CC 형상은 표시 언어 전환이 없어 한국어(KR)만 둔다. 메뉴 구성과 필터 항목이 TTS 와 달라 별도 표를 쓴다
// (예: 로그 기간 라벨이 "서버 일시", MAC 필터 없음). cy.assertPageFilters 가 mode=TTS_CC 일 때 이 표를 본다.
// =====================================================================
export const PAGE_FILTERS_CC = {
  "현황 > 에이전트": { KR: "온/오프라인이슈 보안 상태사용자 명사용자 ID직급IP 모듈 상태 OS장기 미접속" },
  "현황 > 엔드포인트": { KR: "온/오프라인이슈 보안 상태사용자 명사용자 IDIPPC 명 OS 모듈 상태 엔진 상태최종검사 일시" },
  "현황 > 정책": { KR: "사용자 명사용자 IDIP 에이전트 엔드포인트 방화벽 자체보호" },
  "현황 > 명령전송": { KR: "선택해 주세요명령시작시간: {WEEK_RANGE}" },
  "로그 > 에이전트": { KR: "서버 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IPPC 명 OS 행위결과" },
  "로그 > 에이전트 > 이벤트": { KR: "서버 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IPPC 명 OS 행위결과" },
  "로그 > 에이전트 > 무결성 검증": { KR: "서버 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IPPC 명 OS파일 경로결과" },
  "로그 > 에이전트 > 자체 검증": { KR: "서버 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IPPC 명 OS파일 경로결과" },
  "로그 > 엔드포인트": { KR: "서버 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IP 행위진단명 엔진명파일 경로 결과" },
  "로그 > 엔드포인트 > 악성 코드": { KR: "서버 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IP 행위진단명 엔진명파일 경로 결과" },
  "로그 > 엔드포인트 > 행위 기반": { KR: "서버 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IP 행위파일 경로 결과" },
  "로그 > 엔드포인트 > MBR 보호": { KR: "서버 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IP 행위파일 경로 결과" },
  "로그 > 엔드포인트 > 랜섬 웨어": { KR: "서버 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IP 행위파일 경로 결과" },
  "로그 > 방화벽": { KR: "서버 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직IP OS원격지 IP원격지 PORT 프로토콜 방향파일 경로결과" },
  "로그 > 방화벽 > 프로그램 인증": { KR: "서버 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직IP OS원격지 IP원격지 PORT 프로토콜 방향파일 경로결과" },
  "로그 > 방화벽 > 침입 차단": { KR: "서버 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직IP OS원격지 IP원격지 PORT 프로토콜 방향결과" },
  "로그 > 방화벽 > 침입 방지": { KR: "서버 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직IP OS원격지 IP원격지 PORT 프로토콜 방향결과" },
  "로그 > 방화벽 > 공유폴더 차단": { KR: "서버 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직IP OS원격지 IP원격지 PORT 프로토콜 방향결과" },
  "로그 > 방화벽 > 사이트 차단": { KR: "서버 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직IP OS프로세스결과" },
  "로그 > 자체보호": { KR: "서버 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IP OS 행위접근 경로파일 경로결과" },
  "로그 > 서버": { KR: "일자: {TODAY_TIME_RANGE}사용자 명사용자 ID로컬 IP 작업 이력결과" },
  "로그 > 서버 > 관리자 작업이력": { KR: "일자: {TODAY_TIME_RANGE}사용자 명사용자 ID로컬 IP 작업 이력결과" },
  "로그 > 서버 > 무결성 검증": { KR: "일자: {TODAY_TIME_RANGE}사용자 명사용자 ID로컬 IP 종류결과" },
  "로그 > 서버 > 자체 검증": { KR: "일자: {TODAY_TIME_RANGE}사용자 명사용자 ID로컬 IP 종류결과" },
  "로그 > 서버 > 업데이트": { KR: "일자: {TODAY_TIME_RANGE}사용자 명사용자 ID로컬 IP 작업 이력결과" },
};

// =====================================================================
// TTSC 계열(TTSC · TTSC_STG) 전용 기대값.
// 2026-11 TTS 빌드에서 MAC 필터가 추가되고 "플러그인" 이 "제품" 으로 바뀌었는데, TTSC 에는 아직 반영되지 않았다
// (2026-11-30 운영 · 스테이징 모두 확인). 그래서 TTSC 는 아래의 이전 문구도 정답으로 본다.
// cy.assertPageFilters 는 mode 가 TTSC 계열이면 "이 표 또는 PAGE_FILTERS" 중 하나와 맞으면 통과시킨다
// → TTSC 에 새 빌드가 올라와도 테스트가 깨지지 않는다. 그때 이 표의 해당 항목을 지우면 된다.
// =====================================================================
export const PAGE_FILTERS_TTSC = {
  "현황 > 에이전트": {
    KR: "온/오프라인이슈 플러그인 보안 상태사용자 명사용자 IDPC 명직급로컬 IP 모듈 상태 OS장기 미접속정책 고정기간 정책오프라인 정책비고",
    EN: "Online/OfflineIssue Plugin Security StatusUser nameUser IDPC nameRankLocal IP Module Status OSLong-term InactivityPolicy PinnedPeriod PolicyOffline PolicyNotes",
    JP: "オン/オフライン問題 プラグイン セキュリティ状態ユーザー名ユーザーIDPC名職級ローカルIP モジュール状態 OS長期間未アクセスポリシー固定期間ポリシーオフラインポリシー備考",
    CN: "在线/离线问题 插件 安全状态用户名用户IDPC名称职级本地IP 模块状态 OS长期未连接策略固定周期策略离线策略备注",
  },
  "현황 > 엔드포인트": {
    KR: "온/오프라인이슈 보안 상태사용자 명사용자 ID로컬 IPPC 명 OS 모듈 상태 엔진 상태최종검사 일시",
    EN: "Online/OfflineIssue Security StatusUser nameUser IDLocal IPPC name OS Module Status Engine StatusLast scan date and time",
    JP: "オン/オフライン問題 セキュリティ状態ユーザー名ユーザーIDローカルIPPC名 OS モジュール状態 エンジン状態最終スキャン日時",
    CN: "在线/离线问题 安全状态用户名用户ID本地IPPC名称 OS 模块状态 引擎状态最后检查时间",
  },
  "현황 > 매체제어": {
    KR: "온/오프라인사용자 명사용자 ID로컬 IPPC 명 모듈 상태 OS 보안 상태 매체제어 승인권자 USB 장치 승인권자",
    EN: "Online/OfflineUser nameUser IDLocal IPPC name Module Status OS Security Status Media Control Authorization USB Device Authorization",
    JP: "オン/オフラインユーザー名ユーザーIDローカルIPPC名 モジュール状態 OS セキュリティ状態 デバイス制御承認権 USBデバイス承認権",
    CN: "在线/离线用户名用户ID本地IPPC名称 模块状态 OS 安全状态 媒体控制授权 USB设备授权",
  },
  "현황 > 매체제어 > 매체 사용 신청": {
    KR: "사용자 명사용자 ID로컬 IPPC 명 OS 상태 장치 구분",
    EN: "User nameUser IDLocal IPPC name OS Status Media Type",
    JP: "ユーザー名ユーザーIDローカルIPPC名 OS 状態 デバイス種類",
    CN: "用户名用户ID本地IPPC名称 OS 状态 媒体类型",
  },
  "현황 > 매체제어 > 일반 USB 사용 신청": {
    KR: "사용자 명사용자 IDPC 명 OS 상태VIDPIDserial 번호 장치 구분 용도",
    EN: "User nameUser IDPC name OS StatusVIDPIDSerial Number Media Type Use",
    JP: "ユーザー名ユーザーIDPC名 OS 状態VIDPIDserial番号 デバイス種類 用途",
    CN: "用户名用户IDPC名称 OS 状态VIDPIDserial 编号 媒体类型 用途",
  },
  "현황 > 매체제어 > 저장장치 관리": {
    KR: "사용자 명사용자 ID로컬 IPPC 명 OS상태수집일자: {WEEK_RANGE}",
    EN: "User nameUser IDLocal IPPC name OSStatusCollection Date: {WEEK_RANGE}",
    JP: "ユーザー名ユーザーIDローカルIPPC名 OS状態収集日付: {WEEK_RANGE}",
    CN: "用户名用户ID本地IPPC名称 OS状态收集日期: {WEEK_RANGE}",
  },
  "현황 > 매체제어 > HID 장치 관리": {
    KR: "사용자 명사용자 ID로컬 IPPC 명 HID타입VIDPIDserial 번호상태",
    EN: "User nameUser IDLocal IPPC name HID TypeVIDPIDSerial NumberStatus",
    JP: "ユーザー名ユーザーIDローカルIPPC名 HIDタイプVIDPIDserial番号状態",
    CN: "用户名用户ID本地IPPC名称 HID类型VIDPIDserial 编号状态",
  },
  "현황 > 보안USB > 보안 USB 반출": {
    KR: "관리번호 용도사용자 명사용자 ID 상태PC 명VIDPIDserial 번호",
    EN: "Management number UseUser NameUser ID StatusPC nameVIDPIDSerial Number",
    JP: "管理番号 用途ユーザー名ユーザーID 状態PC名VIDPIDserial番号",
    CN: "管理编号 用途用户名用户ID 状态PC名称VIDPIDserial 编号",
  },
  "현황 > 보안USB > 보안 USB 반입": {
    KR: "관리번호 용도사용자 명사용자 ID 상태PC 명VIDPIDserial 번호",
    EN: "Management number UseUser NameUser ID StatusPC nameVIDPIDSerial Number",
    JP: "管理番号 用途ユーザー名ユーザーID 状態PC名VIDPIDserial番号",
    CN: "管理编号 用途用户名用户ID 状态PC名称VIDPIDserial 编号",
  },
  "현황 > 보안USB > 보안 USB 비밀번호 재설정": {
    KR: "관리번호 용도사용자 명사용자 ID 상태PC 명VIDPIDserial 번호",
    EN: "Management number UseUser NameUser ID StatusPC nameVIDPIDSerial Number",
    JP: "管理番号 用途ユーザー名ユーザーID 状態PC名VIDPIDserial番号",
    CN: "管理编号 用途用户名用户ID 状态PC名称VIDPIDserial 编号",
  },
  "현황 > 보안USB > 보안 USB 사전발급신청": {
    KR: "용도사용자 명사용자 IDPC 명 상태",
    EN: "UseUser NameUser IDPC name Status",
    JP: "用途ユーザー名ユーザーIDPC名 状態",
    CN: "用途用户名用户IDPC名称 状态",
  },
  "현황 > 정책": {
    KR: "사용자 명사용자 ID로컬 IP OS기간 정책 여부 에이전트 엔드포인트 매체제어 방화벽 자체보호 보안USB 자산관리",
    EN: "User nameUser IDLocal IP OSPeriod Policy Status Agent Endpoint Media Control Firewall Self Protection Security USB Asset Management",
    JP: "ユーザー名ユーザーIDローカルIP OS期間ポリシー有無 エージェント エンドポイント デバイス制御 ファイアウォール 自己保護 セキュリティUSB 資産管理",
    CN: "用户名用户ID本地IP OS周期策略有无 代理 端点 媒体控制 防火墙 自身保护 安全USB 资产管理",
  },
  "로그 > 에이전트": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IPPC 명 OS 행위결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationLocal IPPC name OS actionResult",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織ローカルIPPC名 OS 振る舞い結果",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织本地IPPC名称 OS 行为结果",
  },
  "로그 > 에이전트 > 무결성 검증": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IPPC 명 OS파일 경로결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationLocal IPPC name OSFile PathResult",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織ローカルIPPC名 OSファイルパス結果",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织本地IPPC名称 OS文件路径结果",
  },
  "로그 > 에이전트 > 자체 검증": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IPPC 명 OS파일 경로결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationLocal IPPC name OSFile PathResult",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織ローカルIPPC名 OSファイルパス結果",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织本地IPPC名称 OS文件路径结果",
  },
  "로그 > 에이전트 > 로그 수집": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IP OS파일 경로결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationLocal IP OSFile PathResult",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織ローカルIP OSファイルパス結果",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织本地IP OS文件路径结果",
  },
  "로그 > 에이전트 > 이벤트": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IPPC 명 OS 행위결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationLocal IPPC name OS actionResult",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織ローカルIPPC名 OS 振る舞い結果",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织本地IPPC名称 OS 行为结果",
  },
  "로그 > 엔드포인트": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IP 행위진단명 엔진명파일 경로 결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationLocal IP actionDiagnosis Name Engine NameFile Path Result",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織ローカルIP 振る舞い診断名 エンジン名ファイルパス 結果",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织本地IP 行为诊断名称 引擎名称文件路径 结果",
  },
  "로그 > 엔드포인트 > 행위 기반": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IP 행위파일 경로 결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationLocal IP actionFile Path Result",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織ローカルIP 振る舞いファイルパス 結果",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织本地IP 行为文件路径 结果",
  },
  "로그 > 엔드포인트 > MBR 보호": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IP 행위파일 경로 결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationLocal IP actionFile Path Result",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織ローカルIP 振る舞いファイルパス 結果",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织本地IP 行为文件路径 结果",
  },
  "로그 > 엔드포인트 > 랜섬 웨어": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IP 행위파일 경로 결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationLocal IP actionFile Path Result",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織ローカルIP 振る舞いファイルパス 結果",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织本地IP 行为文件路径 结果",
  },
  "로그 > 엔드포인트 > 악성 코드": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IP 행위진단명 엔진명파일 경로 결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationLocal IP actionDiagnosis Name Engine NameFile Path Result",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織ローカルIP 振る舞い診断名 エンジン名ファイルパス 結果",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织本地IP 行为诊断名称 引擎名称文件路径 结果",
  },
  "로그 > 방화벽": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IP OS원격지 IP원격지 PORT 프로토콜 방향파일 경로결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationLocal IP OSRemote IPRemote PORT Protocol directionFile PathResult",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織ローカルIP OSリモートIPリモートPORT プロトコル 方向ファイルパス結果",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织本地IP OS远程IP远程PORT 协议 方向文件路径结果",
  },
  "로그 > 방화벽 > 침입 차단": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직IP OS원격지 IP원격지 PORT 프로토콜 방향결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationIP OSRemote IPRemote PORT Protocol directionResult",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織IP OSリモートIPリモートPORT プロトコル 方向結果",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织IP OS远程IP远程PORT 协议 方向结果",
  },
  "로그 > 방화벽 > 침입 방지": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직IP OS원격지 IP원격지 PORT 프로토콜 방향결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationIP OSRemote IPRemote PORT Protocol directionResult",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織IP OSリモートIPリモートPORT プロトコル 方向結果",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织IP OS远程IP远程PORT 协议 方向结果",
  },
  "로그 > 방화벽 > 공유폴더 차단": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IP OS원격지 IP원격지 PORT 프로토콜 방향결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationLocal IP OSRemote IPRemote PORT Protocol directionResult",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織ローカルIP OSリモートIPリモートPORT プロトコル 方向結果",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织本地IP OS远程IP远程PORT 协议 方向结果",
  },
  "로그 > 방화벽 > 사이트 차단": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직IP OS프로세스결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationIP OSprocessResult",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織IP OSプロセス結果",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织IP OS进程结果",
  },
  "로그 > 방화벽 > 스텔스 차단": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직IP OS원격지 IP원격지 PORT 방향결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationIP OSRemote IPRemote PORT directionResult",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織IP OSリモートIPリモートPORT 方向結果",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织IP OS远程IP远程PORT 方向结果",
  },
  "로그 > 방화벽 > 이상 패킷 차단": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직IP OS원격지 IP원격지 PORT 방향결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationIP OSRemote IPRemote PORT directionResult",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織IP OSリモートIPリモートPORT 方向結果",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织IP OS远程IP远程PORT 方向结果",
  },
  "로그 > 방화벽 > 프로그램 인증": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IP OS원격지 IP원격지 PORT 프로토콜 방향파일 경로결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationLocal IP OSRemote IPRemote PORT Protocol directionFile PathResult",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織ローカルIP OSリモートIPリモートPORT プロトコル 方向ファイルパス結果",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织本地IP OS远程IP远程PORT 协议 方向文件路径结果",
  },
  "로그 > 매체제어": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IPPC 명 OS 장치 구분 예외 관리 접근 유형상태VIDPIDserial 번호",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationLocal IPPC name OS Media Type Exception Management Access TypeStatusVIDPIDSerial Number",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織ローカルIPPC名 OS デバイス種類 例外管理 アクセス種別状態VIDPIDserial番号",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织本地IPPC名称 OS 媒体类型 异常管理 访问类型状态VIDPIDserial 编号",
  },
  "로그 > 매체제어 > 매체 사용": {
    KR: "사용자 명사용자 ID조직로컬 IP OS 상태요청일자: {TODAY_TIME_RANGE} 장치 구분",
    EN: "User nameUser IDOrganizationLocal IP OS StatusRequest Date: {TODAY_TIME_RANGE} Media Type",
    JP: "ユーザー名ユーザーID組織ローカルIP OS 状態リクエスト日付: {TODAY_TIME_RANGE} デバイス種類",
    CN: "用户名用户ID组织本地IP OS 状态请求日期: {TODAY_TIME_RANGE} 媒体类型",
  },
  "로그 > 매체제어 > USB 장치 사용": {
    KR: "사용자 명사용자 ID조직PC 명 OS 상태VIDPIDserial 번호 장치 구분요청일자: {TODAY_TIME_RANGE}",
    EN: "User nameUser IDOrganizationPC name OS StatusVIDPIDSerial Number Media TypeRequest Date: {TODAY_TIME_RANGE}",
    JP: "ユーザー名ユーザーID組織PC名 OS 状態VIDPIDserial番号 デバイス種類リクエスト日付: {TODAY_TIME_RANGE}",
    CN: "用户名用户ID组织PC名称 OS 状态VIDPIDserial 编号 媒体类型请求日期: {TODAY_TIME_RANGE}",
  },
  "로그 > 매체제어 > 저장장치 관리": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID로컬 IPPC 명 OS 구분상태",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDLocal IPPC name OS TypeStatus",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーIDローカルIPPC名 OS イベント種類状態",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID本地IPPC名称 OS 事件类型状态",
  },
  "로그 > 매체제어 > HID 장치 관리": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IPPC 명 OS HID타입VIDPIDserial 번호",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationLocal IPPC name OS HID TypeVIDPIDSerial Number",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織ローカルIPPC名 OS HIDタイプVIDPIDserial番号",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织本地IPPC名称 OS HID类型VIDPIDserial 编号",
  },
  "로그 > 매체제어 > 이벤트": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IPPC 명 OS 장치 구분 예외 관리 접근 유형상태VIDPIDserial 번호",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationLocal IPPC name OS Media Type Exception Management Access TypeStatusVIDPIDSerial Number",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織ローカルIPPC名 OS デバイス種類 例外管理 アクセス種別状態VIDPIDserial番号",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织本地IPPC名称 OS 媒体类型 异常管理 访问类型状态VIDPIDserial 编号",
  },
  "로그 > 보안USB": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}관리번호 용도사용자 명사용자 ID조직사용PC IPVIDPIDserial 번호 에이전트 상태 보안 USB 상태 행위결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}Management number UseUser nameUser IDOrganizationUser PC IP AddressVIDPIDSerial Number Agent Status Security USB Status actionResult",
    JP: "エージェント日時: {TODAY_TIME_RANGE}管理番号 用途ユーザー名ユーザーID組織使用PC IPアドレスVIDPIDserial番号 エージェント状態 セキュリティUSB状態 振る舞い結果",
    CN: "代理时间: {TODAY_TIME_RANGE}管理编号 用途用户名用户ID组织使用电脑IP地址VIDPIDserial 编号 代理状态 安全USB 状态 行为结果",
  },
  "로그 > 보안USB > 무결성 검증": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}관리번호사용자 명사용자 ID조직사용PC IPVIDPIDserial 번호파일 경로결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}Management numberUser nameUser IDOrganizationUser PC IP AddressVIDPIDSerial NumberFile PathResult",
    JP: "エージェント日時: {TODAY_TIME_RANGE}管理番号ユーザー名ユーザーID組織使用PC IPアドレスVIDPIDserial番号ファイルパス結果",
    CN: "代理时间: {TODAY_TIME_RANGE}管理编号用户名用户ID组织使用电脑IP地址VIDPIDserial 编号文件路径结果",
  },
  "로그 > 보안USB > 자체 검증": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}관리번호사용자 명사용자 ID조직사용PC IPVIDPIDserial 번호파일 경로결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}Management numberUser nameUser IDOrganizationUser PC IP AddressVIDPIDSerial NumberFile PathResult",
    JP: "エージェント日時: {TODAY_TIME_RANGE}管理番号ユーザー名ユーザーID組織使用PC IPアドレスVIDPIDserial番号ファイルパス結果",
    CN: "代理时间: {TODAY_TIME_RANGE}管理编号用户名用户ID组织使用电脑IP地址VIDPIDserial 编号文件路径结果",
  },
  "로그 > 보안USB > 보안 USB 반출": {
    KR: "요청일자: {TODAY_TIME_RANGE}관리번호 용도사용자 명사용자 ID조직처리 구분처리자 상태VIDPIDserial 번호반출 예정일자반입 예정일자",
    EN: "Request Date: {TODAY_TIME_RANGE}Management number UseUser NameUser IDOrganizationProcess TypeHandler StatusVIDPIDSerial NumberExpected export dateExpected import date",
    JP: "リクエスト日付: {TODAY_TIME_RANGE}管理番号 用途ユーザー名ユーザーID組織処理区分処理者 状態VIDPIDserial番号持ち出し予定日付持ち込み予定日付",
    CN: "请求日期: {TODAY_TIME_RANGE}管理编号 用途用户名用户ID组织处理类型处理人 状态VIDPIDserial 编号预计导出日期预计导入日期",
  },
  "로그 > 보안USB > 보안 USB 반입": {
    KR: "요청일자: {TODAY_TIME_RANGE}관리번호 용도사용자 명사용자 ID조직처리 구분처리자상태VIDPIDserial 번호",
    EN: "Request Date: {TODAY_TIME_RANGE}Management number UseUser nameUser IDOrganizationProcess TypeHandlerStatusVIDPIDSerial Number",
    JP: "リクエスト日付: {TODAY_TIME_RANGE}管理番号 用途ユーザー名ユーザーID組織処理区分処理者状態VIDPIDserial番号",
    CN: "请求日期: {TODAY_TIME_RANGE}管理编号 用途用户名用户ID组织处理类型处理人状态VIDPIDserial 编号",
  },
  "로그 > 보안USB > 악성코드 검사": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}관리번호사용자 명사용자 ID조직사용PC IPVIDPIDserial 번호파일 경로진단명 엔진명 결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}Management numberUser nameUser IDOrganizationUser PC IP AddressVIDPIDSerial NumberFile PathDiagnosis Name Engine Name Result",
    JP: "エージェント日時: {TODAY_TIME_RANGE}管理番号ユーザー名ユーザーID組織使用PC IPアドレスVIDPIDserial番号ファイルパス診断名 エンジン名 結果",
    CN: "代理时间: {TODAY_TIME_RANGE}管理编号用户名用户ID组织使用电脑IP地址VIDPIDserial 编号文件路径诊断名称 引擎名称 结果",
  },
  "로그 > 보안USB > 보안 USB 비밀번호 재설정": {
    KR: "요청일자: {TODAY_TIME_RANGE}관리번호 용도사용자 명사용자 ID조직 상태VIDPIDserial 번호",
    EN: "Request Date: {TODAY_TIME_RANGE}Management number UseUser NameUser IDOrganization StatusVIDPIDSerial Number",
    JP: "リクエスト日付: {TODAY_TIME_RANGE}管理番号 用途ユーザー名ユーザーID組織 状態VIDPIDserial番号",
    CN: "请求日期: {TODAY_TIME_RANGE}管理编号 用途用户名用户ID组织 状态VIDPIDserial 编号",
  },
  "로그 > 보안USB > 보안 USB 사전발급신청": {
    KR: "용도사용자 명사용자 IDPC 명 상태요청일자: {TODAY_TIME_RANGE}",
    EN: "UseUser NameUser IDPC name StatusRequest Date: {TODAY_TIME_RANGE}",
    JP: "用途ユーザー名ユーザーIDPC名 状態リクエスト日付: {TODAY_TIME_RANGE}",
    CN: "用途用户名用户IDPC名称 状态请求日期: {TODAY_TIME_RANGE}",
  },
  "로그 > 보안USB > 사용 이력": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}관리번호 용도사용자 명사용자 ID조직로컬 IPVIDPIDserial 번호 에이전트 상태 보안 USB 상태파일명",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}Management number UseUser nameUser IDOrganizationLocal IPVIDPIDSerial Number Agent Status Security USB StatusFile Name",
    JP: "エージェント日時: {TODAY_TIME_RANGE}管理番号 用途ユーザー名ユーザーID組織ローカルIPVIDPIDserial番号 エージェント状態 セキュリティUSB状態ファイル名",
    CN: "代理时间: {TODAY_TIME_RANGE}管理编号 用途用户名用户ID组织本地IPVIDPIDserial 编号 代理状态 安全USB 状态文件名",
  },
  "로그 > 보안USB > 이벤트": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}관리번호 용도사용자 명사용자 ID조직사용PC IPVIDPIDserial 번호 에이전트 상태 보안 USB 상태 행위결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}Management number UseUser nameUser IDOrganizationUser PC IP AddressVIDPIDSerial Number Agent Status Security USB Status actionResult",
    JP: "エージェント日時: {TODAY_TIME_RANGE}管理番号 用途ユーザー名ユーザーID組織使用PC IPアドレスVIDPIDserial番号 エージェント状態 セキュリティUSB状態 振る舞い結果",
    CN: "代理时间: {TODAY_TIME_RANGE}管理编号 用途用户名用户ID组织使用电脑IP地址VIDPIDserial 编号 代理状态 安全USB 状态 行为结果",
  },
  "로그 > 자체보호": {
    KR: "에이전트 일시: {TODAY_TIME_RANGE}사용자 명사용자 ID조직로컬 IP OS 행위접근 경로파일 경로결과",
    EN: "Agent Date/Time: {TODAY_TIME_RANGE}User nameUser IDOrganizationLocal IP OS actionAccess PathFile PathResult",
    JP: "エージェント日時: {TODAY_TIME_RANGE}ユーザー名ユーザーID組織ローカルIP OS 振る舞いアクセスパスファイルパス結果",
    CN: "代理时间: {TODAY_TIME_RANGE}用户名用户ID组织本地IP OS 行为访问路径文件路径结果",
  },
  "로그 > 서버 > 업데이트": {
    KR: "일자: {TODAY_TIME_RANGE}사용자 명사용자 ID로컬 IP 작업 이력결과",
    EN: "Date: {TODAY_TIME_RANGE}User nameUser IDLocal IP Job HistoryResult",
    JP: "日時: {TODAY_TIME_RANGE}ユーザー名ユーザーIDローカルIP 作業履歴結果",
    CN: "日期: {TODAY_TIME_RANGE}用户名用户ID本地IP 操作历史结果",
  },
};
