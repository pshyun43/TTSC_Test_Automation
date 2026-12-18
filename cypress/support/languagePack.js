// =====================================================================
// 언어팩(i18n) 누락 탐지 모듈
//
// 페이지 본문 텍스트에서 dot/underscore 기반 i18n 키 패턴(예: common.button.save,
// user_list_title 등)을 찾아 언어팩 처리 누락 후보로 수집한다.
//
// 동작 방식:
//   - cy.languagePack('페이지명') 호출 시 현재 화면 스캔 (에러 UI 검사도 자동 수행)
//   - 발견 건은 스펙 전체로 누적되고, after()에서 요약 출력 +
//     cypress/results/language-pack-report.json 으로 저장
//
// 오탐(노이즈) 제외 규칙은 NOISE_RULES 배열로 관리 — 새 패턴은 항목 추가만 하면 됨.
// =====================================================================

// 언어팩 누락 후보 패턴 (dot / underscore 기반 key들)
const I18N_LEAK_REGEX =
  /\b(?:[a-zA-Z0-9_-]+\.)+[a-zA-Z0-9_-]+|\b[a-zA-Z0-9]+(?:_[a-zA-Z0-9]+){2,}\b/g;

// ---------------------------------------------------------------
// 오탐 제외 패턴 정의
// ---------------------------------------------------------------

// 파일명(.exe/.dll/.sys/.bin/.ixd/.xlsx/.xls/.xlsm/.csv)
const FILE_NAME_REGEX =
  /^(?:[A-Za-z0-9_-]+\.)*[A-Za-z0-9_-]+\.(exe|dll|sys|bin|ixd|xlsx?|xlsm|csv)$/i;

// NvContainer / NVDisplay.Container 계열
const NVCONTAINER_REGEX = /nvcontainer|nvdisplay\.container/i;

// 악성코드 진단명 (Backdoor.*, Trojan.*, Variant.Applicat*)
const MALWARE_NAME_REGEX =
  /^(Backdoor\.[A-Za-z0-9_.]+|Trojan\.[A-Za-z0-9_.]+|Variant\.Applicat\b)/i;

// 악성코드 진단명 (W32.Agent.32423.A, Win32.Gen.123 등 엔진 진단 포맷)
const AV_DETECTION_REGEX =
  /^(?:W(?:in)?(?:32|64)|MSIL|JS|VBS|HTML|Gen)(?:\.[A-Za-z0-9_-]+)+$/i;

// UUID.zip 형태 (예: 3a79e653-2943-4a2b-a08f-15871efcaba7.zip)
const UUID_ZIP_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.zip$/i;

// 사용자명.inca 형태 (예: euncheol.inca)
const USER_INCA_REGEX = /^[A-Za-z0-9._-]+\.inca$/i;

// 날짜형 문자열 + 버전 번호 형태 (예: 2025-11-17.1)
const DATE_VERSION_REGEX = /^\d{4}-\d{2}-\d{2}\.\d+$/;

// .tmp / .ixp 확장자 파일 형태 (예: EDGEMITMP_B46D6.tmp, ixUpdCfg.ixp)
const TMP_FILE_REGEX = /\.tmp$/i;
const IXP_FILE_REGEX = /\.ixp$/i;

// 웹사이트/도메인 (www.nate.com, supdate.tachyonlab.com 등)
const WEBSITE_REGEX = /^(?:[a-z0-9-]+\.)+(?:com|net|org|io|dev|cloud|co\.kr|kr)$/i;

// local로 시작하는 시스템 문자열 (local.host, local.domain 등)
const LOCAL_PREFIX_REGEX = /^local\./i;

// 서버 스크립트 · 웹 리소스 파일명 (서버 무결성 검증 로그의 대상 파일: allServiceCheck.sh, umi.c8f3c631.js, …chunk.css)
const SERVER_FILE_REGEX = /^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*\.(sh|js|css|jar|war|so|py)$/i;

// 버전-제품명 문자열 (시스템 정보의 DB 버전: 10.11.19-MariaDB-log)
const VERSION_SUFFIX_REGEX = /^\d+(?:\.\d+)+-[A-Za-z][A-Za-z0-9.-]*$/;

const IPV4_REGEX =/^\d{1,3}(\.\d{1,3}){3}$/;
const NUM_DOTS_ONLY = /^[\d.]+$/;

// 노이즈 판별 규칙 목록 — 하나라도 해당하면 언어팩 누락 후보에서 제외
const NOISE_RULES = [
  { reason: '12자 미만 짧은 문자열',      test: (s) => s.length < 12 },
  { reason: '실행/문서 파일명',           test: (s) => FILE_NAME_REGEX.test(s) },
  { reason: 'AMD INF 드라이버 경로',      test: (s) => s.toLowerCase().includes('.inf_amd64_') },
  { reason: 'NVIDIA 컨테이너 프로세스',   test: (s) => NVCONTAINER_REGEX.test(s) },
  { reason: '악성코드 진단명',            test: (s) => MALWARE_NAME_REGEX.test(s) || AV_DETECTION_REGEX.test(s) },
  { reason: 'IPv4 주소',                  test: (s) => IPV4_REGEX.test(s) },
  { reason: '숫자와 점만으로 구성',       test: (s) => NUM_DOTS_ONLY.test(s) },
  { reason: 'UUID.zip 파일명',            test: (s) => UUID_ZIP_REGEX.test(s) },
  { reason: '사용자명.inca 파일',         test: (s) => USER_INCA_REGEX.test(s) },
  { reason: '날짜+버전 문자열',           test: (s) => DATE_VERSION_REGEX.test(s) },
  { reason: '.tmp 임시 파일',             test: (s) => TMP_FILE_REGEX.test(s) },
  { reason: '.ixp 설정 파일',             test: (s) => IXP_FILE_REGEX.test(s) },
  { reason: '웹사이트 도메인',            test: (s) => WEBSITE_REGEX.test(s) },
  { reason: 'local.* 시스템 문자열',      test: (s) => LOCAL_PREFIX_REGEX.test(s) },
  { reason: '서버 스크립트/웹 리소스 파일명', test: (s) => SERVER_FILE_REGEX.test(s) },
  { reason: '버전-제품명 문자열',         test: (s) => VERSION_SUFFIX_REGEX.test(s) },
];

const isNoise = (value) => NOISE_RULES.some((rule) => rule.test(value));

// ---------------------------------------------------------------
// 수집 버킷 (스펙 전체 누적)
// ---------------------------------------------------------------
const languagePackIssues = []; // { page, offenders }

Cypress.Commands.add('languagePack', (pageName = '현재 페이지') => {
  // 페이지 스캔 시 화면에 표시된 에러 UI도 함께 감지 (errorDetection 모듈)
  cy.checkUiErrors(pageName);

  return cy.document({ log: false }).then((doc) => {
    const matches = doc.body.innerText.match(I18N_LEAK_REGEX) || [];

    // 페이지 내 중복 제거 후 노이즈 필터링
    const offenders = [...new Set(matches.map((t) => t.trim()))].filter((t) => !isNoise(t));

    if (offenders.length === 0) return;

    // 스펙 종료 후 일괄 출력할 수 있도록 누적
    languagePackIssues.push({
      page: `[${pageName}]`,
      offenders,
    });

    Cypress.log({
      name: `[${pageName}]`,
      message:
        `❌❌❌ 언어팩 처리 누락 발견 — ${offenders.length}건\n` +
        offenders.map((o) => `- ${o}`).join('\n'),
      consoleProps: () => ({ count: offenders.length, offenders }),
    });

    // 누락 발견 즉시 테스트를 실패시키려면 아래 주석 해제
    // throw new Error(`언어팩 처리 누락 ${offenders.length}건 발견 : ${offenders.join(', ')}`);
  });
});

// 누적된 언어팩 누락 목록 반환 (스펙의 after() 요약용)
Cypress.Commands.add('getLanguagePackIssues', () => {
  return cy.wrap(languagePackIssues, { log: false });
});

// ---------------------------------------------------------------
// 스펙 종료 시: 누적 요약 출력 + JSON 리포트 저장
// ---------------------------------------------------------------
after(() => {
  if (languagePackIssues.length === 0) {
    Cypress.log({ name: 'LANGUAGE_PACK_SUMMARY', message: '✓ 전체 테스트에서 언어팩 누락 없음' });
  } else {
    const summary =
      `❌❌❌ 전체 테스트 누적 언어팩 누락 목록 (${languagePackIssues.length}개 페이지)\n` +
      languagePackIssues
        .map((issue) =>
          `\n\n❌❌${issue.page} 누락 ${issue.offenders.length}건\n` +
          issue.offenders.map((o) => ` ${o}`).join('\n')
        )
        .join('');

    Cypress.log({
      name: 'LANGUAGE_PACK_SUMMARY',
      message: summary,
      consoleProps: () => ({ summary, issues: languagePackIssues }),
    });
  }

  // CI/사후 분석용 JSON 리포트 저장
  cy.writeFile('cypress/results/language-pack-report.json', {
    generatedAt: new Date().toISOString(),
    pageCount: languagePackIssues.length,
    issues: languagePackIssues,
  });
});

export { languagePackIssues };
