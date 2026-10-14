// =====================================================================
// 화면 요소 커버리지 리포트
//
// CoverageScan.cy.js 가 수집한 실제 화면 요소와,
// TTS_TTSC_Auto.cy.js 가 실제로 다루는 요소를 대조해
// 테스트가 건드리지 않는 하위 탭과 버튼을 뽑는다.
//
// 실행:
//   node scripts/coverage-report.cjs            리포트만
//   node scripts/coverage-report.cjs --stubs    미검증 탭의 it() 뼈대까지 출력
//
// 정확도에 대해:
//   하위 탭은 data-node-key 라는 안정된 식별자가 있어 대조가 정확하다.
//   버튼은 스펙이 구조 셀렉터(:nth-child, inline style)로 누르는 경우가 많아
//   정적 대조로는 못 잡는다. 여기서는 CSS 모듈 클래스가 스펙에 등장하는지만
//   본다. 따라서 버튼 결과는 "확인이 필요한 후보"이지 확정된 누락이 아니다.
//   정확한 버튼 커버리지는 실행 중 클릭을 기록하는 방식이 필요하다.
// =====================================================================
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const INVENTORY = path.join(ROOT, 'cypress/results/coverage-inventory.json');
const SPEC = path.join(ROOT, 'cypress/e2e/TTS_TTSC_Auto.cy.js');

if (!fs.existsSync(INVENTORY)) {
  console.error(`인벤토리가 없습니다: ${INVENTORY}`);
  console.error('먼저 실행하세요: npx cypress run --spec cypress/e2e/CoverageScan.cy.js');
  process.exit(1);
}

const { screens, collectedAt } = JSON.parse(fs.readFileSync(INVENTORY, 'utf8'));
const spec = fs.readFileSync(SPEC, 'utf8');

// ── 스펙이 다루는 것 모으기 ──────────────────────────────────────────
// 하위 탭: openSubTab('x') / clickNodeAndCheck('x', ...) / [data-node-key="x"]
const coveredTabs = new Set();
const tabPatterns = [
  /openSubTab\(\s*'([^']+)'/g,
  /clickNodeAndCheck\(\s*'([^']+)'/g,
  /data-node-key="([^"]+)"/g,
];
tabPatterns.forEach((re) => {
  let m;
  while ((m = re.exec(spec)) !== null) coveredTabs.add(m[1]);
});

// 버튼: 스펙에 등장하는 CSS 모듈 클래스의 앞부분(해시 제외)
const coveredModuleClasses = new Set();
{
  const re = /([A-Za-z0-9_]+)___[A-Za-z0-9_-]+/g;
  let m;
  while ((m = re.exec(spec)) !== null) coveredModuleClasses.add(m[1]);
}

// ── 대조 ────────────────────────────────────────────────────────────
const missingTabs = [];
const candidateButtons = [];

screens.forEach(({ area, menu, tabs, buttons }) => {
  const gaps = tabs.filter((t) => !coveredTabs.has(t.nodeKey));
  if (gaps.length) missingTabs.push({ area, menu, tabs: gaps });

  // 텍스트도 아이콘도 없는 버튼은 사람이 판단할 수 없으므로 제외한다
  const named = buttons.filter((b) => b.text || b.icon);
  const gapsB = named.filter((b) => !b.moduleClass || !coveredModuleClasses.has(b.moduleClass));
  if (gapsB.length) candidateButtons.push({ area, menu, buttons: gapsB });
});

// ── 출력 ────────────────────────────────────────────────────────────
const totalTabs = screens.reduce((n, s) => n + s.tabs.length, 0);
const totalMissingTabs = missingTabs.reduce((n, s) => n + s.tabs.length, 0);
const totalButtons = screens.reduce((n, s) => n + s.buttons.length, 0);
const totalCandidateButtons = candidateButtons.reduce((n, s) => n + s.buttons.length, 0);

console.log('='.repeat(70));
console.log(`화면 요소 커버리지  (수집 ${collectedAt})`);
console.log('='.repeat(70));
console.log(`화면 ${screens.length}개 / 하위 탭 ${totalTabs}개 / 버튼 ${totalButtons}개`);
console.log(`스펙이 다루는 하위 탭 ${coveredTabs.size}개`);
console.log('');

console.log('─'.repeat(70));
console.log(`[1] 테스트가 진입하지 않는 하위 탭 — ${totalMissingTabs}개`);
console.log('─'.repeat(70));
if (!totalMissingTabs) {
  console.log('없음. 수집된 하위 탭을 모두 다루고 있습니다.');
} else {
  missingTabs.forEach(({ area, menu, tabs }) => {
    console.log(`\n  ${area} > ${menu}`);
    tabs.forEach((t) => console.log(`    - ${t.text || '(라벨 없음)'}   [data-node-key="${t.nodeKey}"]`));
  });
}

console.log('');
console.log('─'.repeat(70));
console.log(`[2] 스펙에서 못 찾은 버튼 (확인 필요 후보) — ${totalCandidateButtons}개`);
console.log('─'.repeat(70));
console.log('구조 셀렉터로 누르는 버튼은 여기 섞여 나옵니다. 확정 누락이 아닙니다.');
if (!totalCandidateButtons) {
  console.log('없음.');
} else {
  candidateButtons.forEach(({ area, menu, buttons }) => {
    console.log(`\n  ${area} > ${menu}`);
    buttons.forEach((b) => {
      const name = b.text || `(아이콘 ${b.icon})`;
      const cls = b.moduleClass ? `  .${b.moduleClass}___*` : '';
      const dis = b.disabled ? '  [비활성]' : '';
      console.log(`    - ${name}${cls}${dis}`);
    });
  });
}

// ── 테스트 케이스 뼈대 ──────────────────────────────────────────────
if (process.argv.includes('--stubs') && totalMissingTabs) {
  console.log('');
  console.log('='.repeat(70));
  console.log('미검증 하위 탭 테스트 케이스 뼈대');
  console.log('='.repeat(70));
  console.log('번호와 languagePack 라벨은 실제 위치에 맞게 손봐야 합니다.\n');

  missingTabs.forEach(({ area, menu, tabs }) => {
    tabs.forEach((t) => {
      const label = `${area} > ${menu} > ${t.text || t.nodeKey}`;
      console.log(`    it('X-Y) ${t.text || t.nodeKey} 페이지 확인, 필터링 항목 검증', () => {`);
      console.log(`      cy.openSubTab('${t.nodeKey}');`);
      console.log(`      cy.wait(1000);`);
      console.log(`      cy.languagePack('${label}');`);
      console.log(`      cy.assertPageFilters('${label}');`);
      console.log(`    });\n`);
    });
  });
}
