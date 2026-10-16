// =====================================================================
// 실패 테스트 1차 분류 (규칙 기반)
//
// 실패 메시지와 오류 감지 기록을 보고 "테스트 오탐 / 확인 필요 / 실제 이슈 / 환경"
// 중 어디에 가까운지 추정한다. 사람(또는 Claude 의 /analyze-failures 스킬)이
// 들여다보기 전에 어디부터 볼지 정하는 용도이지, 최종 판정이 아니다.
//
// 사용:
//   node scripts/failure-triage.cjs            표 형태로 출력
//   node scripts/failure-triage.cjs --json     스킬이 읽는 JSON (실패별 분류 + 참고 파일 경로)
//
// test-report.cjs 가 보고서를 만들 때도 이 분류를 붙인다.
// =====================================================================
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SPEC = 'cypress/e2e/TTS_TTSC_Auto.cy.js';

// 분류 정의. order 는 보고서 요약에서 보여 주는 순서(심각한 것부터).
const CATEGORIES = {
  app_issue: { label: '실제 이슈 가능성 높음', short: '실제 이슈', tone: 'ng', order: 0 },
  expected_review: { label: '확인 필요 · 기대값 vs 화면 변경', short: '확인 필요', tone: 'warn', order: 1 },
  test_navigation: { label: '테스트 오탐 가능성 · 탭/페이지 전환 실패', short: '오탐(전환)', tone: 'info', order: 2 },
  test_timing: { label: '테스트 오탐 가능성 · 타이밍/대기', short: '오탐(타이밍)', tone: 'info', order: 3 },
  test_selector: { label: '테스트 오탐 가능성 · 셀렉터/화면 구조', short: '오탐(셀렉터)', tone: 'info', order: 4 },
  environment: { label: '환경/인프라 문제', short: '환경', tone: 'dim', order: 5 },
  unknown: { label: '분류 불가 · 수동 확인', short: '미분류', tone: 'dim', order: 6 },
};

// 규칙: 위에서부터 첫 번째로 맞는 것을 쓴다. (오류 감지 기록은 규칙보다 먼저 본다)
const RULES = [
  {
    category: 'environment', confidence: 'high',
    test: /로그인 실패|Login failed|gettoken|Network Error|ECONNREFUSED|ENOTFOUND|ESOCKETTIMEDOUT|cy\.visit\(\) failed|could not verify that this server|Browser not found|net::ERR_/i,
    reason: '서버 접속/로그인/네트워크 단계에서 실패',
    nextStep: '서버 상태와 계정, VPN 연결을 확인하고 다시 실행한다. 반복되면 환경 담당자에게 전달.',
  },
  {
    category: 'test_navigation', confidence: 'high',
    test: /실제 화면은 "[^"]+" 입니다|탭\/페이지 전환이 안 된/,
    reason: '검증한 필터 텍스트가 다른 페이지의 기대값과 정확히 일치 → 탭/페이지가 전환되지 않은 채 검증함',
    nextStep: '탭 클릭 전 cy.collapseOrgTree() 호출 여부, openSubTab 의 활성 탭 확인, 전환 후 대기 시간을 점검한다.',
  },
  {
    category: 'test_timing', confidence: 'high',
    test: /page updated while this command was executing|detached from (the )?DOM|element has detached/i,
    reason: '클릭 대상이 다시 그려지는 중에 요소를 잡음 (렌더 타이밍)',
    nextStep: '요소를 매번 다시 찾도록 체인을 끊거나, 선행 동작이 끝났는지(스피너 사라짐 등) 확인한 뒤 클릭한다.',
  },
  {
    category: 'test_timing', confidence: 'medium',
    test: /to be 'enabled'|to be 'visible'|to be 'checked'|to have class|is being covered by another element|was covered by|not visible because/i,
    reason: '요소 상태(활성/표시/체크)가 기대 시점에 갖춰지지 않음 — 비동기 로딩이나 앞선 모달이 남아 있을 가능성',
    nextStep: '스크린샷에서 모달/로딩 상태를 확인한다. 설정 화면이면 서버값 재로딩으로 되돌아갔는지(24-8 패턴) 본다.',
  },
  {
    category: 'test_timing', confidence: 'medium',
    test: /Expected not to find content: .* but continuously found it/i,
    reason: '삭제/제거 후에도 행이 남아 있음 — 삭제 확인 창이 늦게 떠서 [확인]을 못 눌렀거나 저장 확인 창이 화면을 덮고 있었을 가능성',
    nextStep: '스크린샷에 확인 창이 떠 있는지 본다. deleteItemAndSavePolicy / savePolicyAndExpectSuccess 의 대기 로직을 점검한다.',
  },
  {
    category: 'expected_review', confidence: 'medium',
    test: /\[필터 검증 실패\][\s\S]*(기대에만 있음|실제에만 있음|필수 필터 항목이 없습니다|허용 목록에 없는)/,
    reason: '필터 영역 텍스트가 pageFilters.js / extraAllowed 기대값과 다름',
    nextStep: '"기대에만 있음 / 실제에만 있음"을 보고 의도된 화면 변경이면 기대값을 갱신(ColumnSettingDump), 아니면 실제 이슈로 보고한다. TTSC 는 자산관리 등 모드별 차이도 의심.',
  },
  {
    category: 'app_issue', confidence: 'medium',
    test: /다른 언어 텍스트가 섞여|언어팩 처리 누락/,
    reason: '화면 언어와 다른 문자가 섞여 있음 — 언어팩 누락/오번역',
    nextStep: '해당 화면과 언어를 적어 언어팩 담당자에게 전달한다. 기대값을 고쳐서 넘기지 않는다.',
  },
  {
    category: 'expected_review', confidence: 'medium',
    test: /초기화 후 .* 상태여야 함|목록 항목 수/,
    reason: '컬럼 표시 초기화 기본값이 기대 배열과 다름 (컬럼 추가/삭제/순서 변경 또는 모드별 차이)',
    nextStep: '실패 메시지의 수집 목록과 ..._DEFAULT_COLUMNS 를 비교한다. 의도된 변경이면 배열 갱신, 아니면 실제 이슈.',
  },
  {
    category: 'expected_review', confidence: 'medium',
    test: /\[입력값 검증 실패\]|expectedMessages=\[/,
    reason: '입력값 검증 메시지가 기대 문구와 다르거나 표시되지 않음',
    nextStep: '"실제 표시"가 (없음)이면 실제 이슈(검증 미동작) 또는 버튼 클릭 실패, 다른 문구면 문구 변경인지 확인 후 기대 메시지 갱신.',
  },
  {
    category: 'app_issue', confidence: 'medium',
    test: /작업 성공|Operation successful|作業成功|操作成功/,
    reason: '정책 저장 후 "작업 성공" 메시지가 나오지 않음 — 저장 실패 또는 오류 메시지 표시',
    nextStep: '스크린샷의 메시지 내용을 확인한다. 오류 메시지가 보이면 재현 절차와 함께 보고한다.',
  },
  {
    category: 'test_selector', confidence: 'medium',
    test: /Expected to find element: .* but never found it|can only be called on a single element|Expected to find content/i,
    reason: '셀렉터가 가리키는 요소가 없거나 여러 개 — 화면 구조 변경, 모드(TTS/TTSC)별 차이, 순번(nth-child) 기반 셀렉터일 가능성',
    nextStep: '스크린샷으로 요소가 실제로 있는지 본다. 있으면 셀렉터를 이름/role 기반으로 바꾸고, 없으면 기능 삭제인지 확인한다.',
  },
  {
    category: 'test_timing', confidence: 'low',
    test: /Timed out retrying/i,
    reason: '시간 초과 — 느린 응답이거나 전제 조건이 갖춰지지 않음',
    nextStep: '같은 테스트를 단독으로 다시 돌려 재현되는지 본다. 재현되지 않으면 대기 보강, 재현되면 메시지를 더 읽어 분류한다.',
  },
];

const specLineOf = (error) => {
  const m = /TTS_TTSC_Auto\.cy\.js:(\d+)/.exec(error || '');
  return m ? Number(m[1]) : null;
};
// 실패 메시지를 만드는 헬퍼(failWith) 프레임은 건너뛰고, 실제로 검사한 줄을 가리킨다
const supportLineOf = (error) => {
  const line = (error || '').split('\n')
    .find((l) => /commands\.js:\d+/.test(l) && !/\bfailWith\b/.test(l));
  const m = line && /commands\.js:(\d+)/.exec(line);
  return m ? Number(m[1]) : null;
};

// 오류 감지 기록(error-report.json)에서 이 테스트 것만 추린다
const relatedErrors = (test, errors) => {
  const out = [];
  ['http', 'uncaught', 'console', 'ui'].forEach((type) => {
    (errors[type] || []).forEach((e) => {
      if (e.test && test.name && e.test.includes(test.name)) out.push({ type, message: e.message, detail: e.detail });
    });
  });
  return out;
};

// 한 테스트의 실패를 분류한다
const triage = (test, errors = {}) => {
  // 스택이 남아 있는 원문으로 판정해야 코드 위치(specLine/supportLine)를 뽑을 수 있다
  const error = test.errorRaw || test.error || '';
  const related = relatedErrors(test, errors);
  const http5xx = related.filter((e) => e.type === 'http' && /\[HTTP 5\d\d\]/.test(e.message));
  const uncaught = related.filter((e) => e.type === 'uncaught');

  let result;
  if (http5xx.length) {
    result = {
      category: 'app_issue', confidence: 'high',
      reason: `같은 테스트에서 서버 오류 응답 ${http5xx.length}건 감지 (${http5xx[0].message.slice(0, 120)})`,
      nextStep: '서버 로그와 함께 개발팀에 전달한다. 테스트 코드 수정으로 덮지 않는다.',
    };
  } else if (uncaught.length) {
    result = {
      category: 'app_issue', confidence: 'medium',
      reason: `같은 테스트에서 앱 JS 예외 감지 (${uncaught[0].message.slice(0, 120)})`,
      nextStep: '예외 메시지와 재현 절차를 개발팀에 전달한다. 테스트 실패 원인이 이 예외인지 스크린샷으로 확인.',
    };
  } else {
    const rule = RULES.find((r) => r.test.test(error));
    result = rule
      ? { category: rule.category, confidence: rule.confidence, reason: rule.reason, nextStep: rule.nextStep }
      : {
        category: 'unknown', confidence: 'low',
        reason: '알려진 패턴과 맞지 않음',
        nextStep: '오류 메시지 전문과 스크린샷을 직접 확인한다.',
      };
  }

  return {
    ...result,
    label: CATEGORIES[result.category].label,
    short: CATEGORIES[result.category].short,
    tone: CATEGORIES[result.category].tone,
    specLine: specLineOf(error),
    supportLine: supportLineOf(error),
    // 보고서에 보여 줄 코드 위치 (스펙 줄과 공용 명령 줄 중 있는 것만)
    location: [
      specLineOf(error) && `TTS_TTSC_Auto.cy.js:${specLineOf(error)}`,
      supportLineOf(error) && `commands.js:${supportLineOf(error)}`,
    ].filter(Boolean).join(' · '),
    relatedErrors: related,
  };
};

// 분류별 건수 (보고서 요약용). 심각한 것부터 정렬.
const summarizeTriage = (tests) => {
  const counts = {};
  tests.filter((t) => t.state === 'failed' && t.triage).forEach((t) => {
    counts[t.triage.category] = (counts[t.triage.category] || 0) + 1;
  });
  return Object.keys(counts)
    .sort((a, b) => CATEGORIES[a].order - CATEGORIES[b].order)
    .map((c) => ({ category: c, ...CATEGORIES[c], count: counts[c] }));
};

module.exports = { triage, summarizeTriage, CATEGORIES };

// ── CLI ──────────────────────────────────────────────────────────────
if (require.main === module) {
  const { collect } = require('./test-report.cjs');
  const asJson = process.argv.includes('--json');
  let data;
  try {
    data = collect();
  } catch (e) {
    console.error(e.message);
    process.exit(2);
  }
  const failed = data.tests.filter((t) => t.state === 'failed').map((t) => ({
    id: t.id, section: t.section, name: t.name, screen: t.screen || '', category: t.category || '',
    // error: 스택을 걷어낸 메시지, errorRaw: 원문 (스킬이 호출 경로를 볼 때 사용)
    error: t.error, errorRaw: t.errorRaw, screenshots: t.screenshots,
    triage: t.triage || triage(t, data.errors),
  }));

  if (asJson) {
    console.log(JSON.stringify({
      meta: data.meta,
      summary: { total: data.sum.total, passed: data.sum.passed, failed: data.sum.failed, skipped: data.sum.pending + data.sum.skipped },
      files: {
        spec: path.join(ROOT, SPEC),
        commands: path.join(ROOT, 'cypress/support/commands.js'),
        pageFilters: path.join(ROOT, 'cypress/support/pageFilters.js'),
        errorReport: path.join(ROOT, 'cypress/results/error-report.json'),
        runResults: path.join(ROOT, 'cypress/results/run-results.json'),
        report: path.join(ROOT, 'cypress/results/report/latest.html'),
      },
      failed,
    }, null, 2));
    process.exit(0);
  }

  console.log(`[${data.meta.mode}/${data.meta.lang}] 실패 ${failed.length}건 (전체 ${data.sum.total})\n`);
  if (!failed.length) process.exit(0);
  failed.forEach((f, i) => {
    const tr = f.triage;
    console.log(`${i + 1}. [${f.id || '-'}] ${f.name}`);
    console.log(`   분류   : ${tr.label} (확신 ${tr.confidence})`);
    console.log(`   근거   : ${tr.reason}`);
    console.log(`   조치   : ${tr.nextStep}`);
    if (tr.location) console.log(`   위치   : ${tr.location}`);
    if (f.screenshots.length) console.log(`   스크린샷: ${f.screenshots[0]}`);
    console.log(`   오류   : ${(f.error || '').split('\n')[0].slice(0, 160)}\n`);
  });
  const sum = summarizeTriage(data.tests.map((t) => (t.state === 'failed' ? { ...t, triage: t.triage || triage(t, data.errors) } : t)));
  console.log('요약: ' + sum.map((s) => `${s.short} ${s.count}`).join(' · '));
  console.log('\n자세한 분석과 코드 수정은 Claude Code 에서 /analyze-failures 를 실행하세요.');
}
