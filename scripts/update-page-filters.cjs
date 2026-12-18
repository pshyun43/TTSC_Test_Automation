// =====================================================================
// 필터 기대값 갱신 — ColumnSettingDump 수집 결과 → cypress/support/pageFilters.js
//
// ColumnSettingDump.cy.js 가 남긴 cypress/results/page-filters-<LANG>.json 의
// rawText 를 pageFilters.js 의 해당 언어 값과 비교해 차이를 보여 주고,
// --apply 를 주면 pageFilters.js 를 고쳐 쓴다.
//
//   node scripts/update-page-filters.cjs EN            차이만 출력 (변경 없음)
//   node scripts/update-page-filters.cjs EN --apply    pageFilters.js 갱신
//   node scripts/update-page-filters.cjs EN --apply --only "로그 > 방화벽"   라벨 앞부분이 맞는 페이지만
//
// 날짜 범위는 수집 당시 값이 들어 있으므로 pageFilters.js 와 같은 토큰으로 바꾼다.
//   당일 00:00 ~ 당일 23:59          → {TODAY_TIME_RANGE}
//   7일 전 ~ 오늘                     → {WEEK_RANGE}
//   그 밖의 "YYYY-MM-DD HH:MM ~ …"    → {ANY_TIME_RANGE}
//   그 밖의 "YYYY-MM-DD ~ YYYY-MM-DD" → {ANY_DATE_RANGE}
//
// 기존 값이 {ANY_*} 토큰이면 수집값이 날짜만 다른 경우 "변경 없음"으로 본다
// (명령전송처럼 기간 기준이 페이지마다 다른 화면을 매번 고치지 않기 위해).
//
// 주의
//  - TTSC 모드로 수집한 결과를 그대로 넣지 않는다. pageFilters.js 의 기본 키는 TTS 화면
//    기준이고 TTSC 차이는 '현황 > 정책 (TTSC)' 처럼 별도 키로 둔다. 수집 파일의 mode 가
//    TTS 가 아니면 --apply 를 거부한다 (--force-mode 로 넘길 수 있음).
//  - 적용 전에 차이 목록을 보고, 의도된 화면 변경인지 확인한다. 기대값을 고치면 그 차이는
//    더 이상 실패로 잡히지 않는다.
// =====================================================================
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PAGE_FILTERS = path.join(ROOT, 'cypress/support/pageFilters.js');
const LANGS = ['KR', 'EN', 'JP', 'CN'];

const args = process.argv.slice(2);
const lang = (args.find((a) => !a.startsWith('--')) || '').toUpperCase();
const apply = args.includes('--apply');
const forceMode = args.includes('--force-mode');
const onlyIdx = args.indexOf('--only');
const only = onlyIdx >= 0 ? args[onlyIdx + 1] : null;

if (!LANGS.includes(lang)) {
  console.error(`언어를 지정하세요: node scripts/update-page-filters.cjs KR|EN|JP|CN [--apply] [--only "라벨"]`);
  process.exit(2);
}

const dumpPath = path.join(ROOT, `cypress/results/page-filters-${lang}.json`);
if (!fs.existsSync(dumpPath)) {
  console.error(`수집 파일이 없습니다: ${dumpPath}\n먼저 실행: npx cypress run --spec cypress/e2e/ColumnSettingDump.cy.js --env mode=TTS,dumpLang=${lang}`);
  process.exit(2);
}
const dump = JSON.parse(fs.readFileSync(dumpPath, 'utf8'));
if (dump.mode && dump.mode !== 'TTS' && apply && !forceMode) {
  console.error(`수집 파일의 모드가 ${dump.mode} 입니다. pageFilters.js 기본 키는 TTS 화면 기준이라 그대로 적용하지 않습니다.`
    + '\nTTSC 차이는 "(TTSC)" 키로 따로 넣으세요. 그래도 적용하려면 --force-mode.');
  process.exit(2);
}

// ── 날짜 → 토큰 ──────────────────────────────────────────────────────
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
// 수집 시각 기준으로 "당일"과 "7일 전"을 계산한다 (수집일과 오늘이 다를 수 있으므로)
const collectedAt = dump.generatedAt ? new Date(dump.generatedAt) : new Date();
const today = ymd(collectedAt);
const weekAgo = ymd(new Date(collectedAt.getTime() - 7 * 24 * 3600 * 1000));

const tokenize = (text) => String(text)
  .replace(/\s+/g, ' ').trim()
  .replace(new RegExp(`${today} 00:00 ~ ${today} 23:59`, 'g'), '{TODAY_TIME_RANGE}')
  .replace(new RegExp(`${weekAgo} ~ ${today}`, 'g'), '{WEEK_RANGE}')
  .replace(/\d{4}-\d{2}-\d{2} \d{2}:\d{2} ~ \d{4}-\d{2}-\d{2} \d{2}:\d{2}/g, '{ANY_TIME_RANGE}')
  .replace(/\d{4}-\d{2}-\d{2} ~ \d{4}-\d{2}-\d{2}/g, '{ANY_DATE_RANGE}');

// 기존 값이 {ANY_*} 면 수집값의 날짜 토큰 종류 차이는 무시하고 비교한다
const comparable = (expected, actual) => {
  let a = actual;
  if (/\{ANY_TIME_RANGE\}/.test(expected)) a = a.replace(/\{TODAY_TIME_RANGE\}/g, '{ANY_TIME_RANGE}');
  if (/\{ANY_DATE_RANGE\}/.test(expected)) a = a.replace(/\{WEEK_RANGE\}/g, '{ANY_DATE_RANGE}');
  return a;
};

// ── pageFilters.js 읽기 (라벨 → { lang: { value, line } }) ─────────────
const src = fs.readFileSync(PAGE_FILTERS, 'utf8');
const lines = src.split('\n');
const entries = {}; // label -> { [lang]: { value, lineIdx } }
// pageFilters.js 에는 PAGE_FILTERS(TTS 기준) 뒤에 PAGE_FILTERS_CC · PAGE_FILTERS_TTSC 가 같은 라벨로 이어진다.
// 기본 블록만 읽는다 — 뒤 블록까지 읽으면 같은 라벨이 덮여 TTSC 기대값과 비교 · 수정하게 된다.
let current = null;
let inBase = false;
let baseDone = false;
lines.forEach((line, i) => {
  if (/^export const PAGE_FILTERS = \{/.test(line)) { inBase = true; return; }
  if (inBase && /^\};/.test(line)) { inBase = false; baseDone = true; current = null; return; }
  if (!inBase || baseDone) return;
  const label = /^  "([^"]+)": \{/.exec(line);
  if (label) { current = label[1]; entries[current] = entries[current] || {}; return; }
  const kv = /^    (KR|EN|JP|CN): "((?:[^"\\]|\\.)*)",/.exec(line);
  if (kv && current) entries[current][kv[1]] = { value: JSON.parse(`"${kv[2]}"`), lineIdx: i };
});

// ── 비교 ────────────────────────────────────────────────────────────
const changes = []; // { label, before, after, lineIdx }
const missing = []; // 수집은 됐는데 pageFilters.js 에 없는 라벨
const same = [];
const skipped = [];
dump.pages.forEach(({ label, rawText }) => {
  if (only && !label.startsWith(only)) return;
  const entry = entries[label];
  const after = tokenize(rawText);
  if (!entry || !entry[lang]) { missing.push({ label, after }); return; }
  const before = entry[lang].value;
  if (before === comparable(before, after) || before === after) { same.push(label); return; }
  if (!after) { skipped.push({ label, reason: '수집된 필터 텍스트가 비어 있음' }); return; }
  changes.push({ label, before, after, lineIdx: entry[lang].lineIdx });
});

// 공통 앞/뒤를 걷어내고 다른 부분만 (commands.js 의 실패 메시지와 같은 방식)
const diffMiddle = (a, b) => {
  let h = 0;
  while (h < a.length && h < b.length && a[h] === b[h]) h += 1;
  let t = 0;
  while (t < a.length - h && t < b.length - h && a[a.length - 1 - t] === b[b.length - 1 - t]) t += 1;
  return { ctx: a.slice(Math.max(0, h - 15), h), onlyBefore: a.slice(h, a.length - t), onlyAfter: b.slice(h, b.length - t) };
};

console.log(`[${lang}] 수집 ${dump.pages.length}개 페이지 (${dump.mode || '?'}, ${dump.generatedAt || '시각 없음'})`
  + ` → 변경 ${changes.length} · 동일 ${same.length} · 기대값 없음 ${missing.length} · 건너뜀 ${skipped.length}\n`);

changes.forEach(({ label, before, after }) => {
  const d = diffMiddle(before, after);
  console.log(`■ ${label}`);
  console.log(`   …${d.ctx}【 여기 】`);
  console.log(`   기존에만 : ${d.onlyBefore === '' ? '(없음)' : JSON.stringify(d.onlyBefore)}`);
  console.log(`   화면에만 : ${d.onlyAfter === '' ? '(없음)' : JSON.stringify(d.onlyAfter)}`);
});
if (missing.length) {
  console.log('\n[pageFilters.js 에 없는 페이지 — 새 항목으로 직접 추가하거나 무시]');
  missing.forEach(({ label, after }) => console.log(`   ${label}: ${JSON.stringify(after)}`));
}
if (skipped.length) {
  console.log('\n[건너뜀]');
  skipped.forEach(({ label, reason }) => console.log(`   ${label}: ${reason}`));
}

if (!changes.length) {
  console.log('\n변경할 것이 없습니다.');
  process.exit(0);
}
if (!apply) {
  console.log(`\n적용하려면: node scripts/update-page-filters.cjs ${lang} --apply${only ? ` --only "${only}"` : ''}`);
  process.exit(0);
}

// ── 적용 ────────────────────────────────────────────────────────────
changes.forEach(({ lineIdx, after }) => {
  lines[lineIdx] = lines[lineIdx].replace(/: "(?:[^"\\]|\\.)*",/, `: ${JSON.stringify(after)},`);
});
fs.writeFileSync(PAGE_FILTERS, lines.join('\n'), 'utf8');
console.log(`\n${PAGE_FILTERS} 에 ${changes.length}개 값(${lang})을 갱신했습니다. git diff 로 확인하세요.`);
