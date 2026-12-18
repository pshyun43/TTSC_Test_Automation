// =====================================================================
// E2E 실행 래퍼 — npm run test:e2e 가 이 파일을 거쳐 cypress run 을 띄운다
//
// 옵션 적는 방식이 자주 틀려서(--env 누락, 두 번 사용, 쉼표 뒤 공백) 기본값으로
// 조용히 돌아가는 일이 반복됐다. 이 래퍼는 아래를 모두 같은 뜻으로 받는다.
//
//   npm run test:e2e -- --env mode=TTSC,lang=KR
//   npm run test:e2e -- mode=TTSC lang=KR
//   npm run test:e2e -- --env mode=TTSC --env lang=KR
//   npm run test:e2e -- --browser chrome --headed mode=TTS lang=EN
//
// 그리고 실행 전에 "모드 / 언어 / 브라우저"를 화면에 찍어 의도한 조건인지 바로 보이게 한다.
// mode·lang 값이 잘못됐으면 Cypress 를 띄우기 전에 멈춘다.
//
//   --dry-run   실제로 띄우지 않고 최종 cypress 명령만 출력
// =====================================================================
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const SPEC = 'cypress/e2e/TTS_TTSC_Auto.cy.js';
const MODES = ['TTS', 'TTS_CC', 'TTSC', 'TTSC_STG'];
const LANGS = ['KR', 'EN', 'JP', 'CN'];

// 스펙의 기본값을 읽어 "미지정 시 무엇으로 도는지" 보여 준다
const specSrc = fs.readFileSync(path.join(ROOT, SPEC), 'utf8');
const specDefault = (re) => { const m = re.exec(specSrc); return m ? m[1] : '?'; };
const DEFAULT_MODE = specDefault(/const DEFAULT_MODE = '([^']+)'/);
const DEFAULT_LANG = specDefault(/const LANG = Cypress\.env\('lang'\) \|\| '([^']+)'/);

// ── 인자 해석 ────────────────────────────────────────────────────────
const argv = process.argv.slice(2);
const env = {};          // --env 로 넘길 key=value
const passthrough = [];  // 나머지는 그대로 cypress 에
let dryRun = false;

const addPairs = (text) => {
  text.split(',').forEach((pair) => {
    const p = pair.trim();
    if (!p) return;
    const i = p.indexOf('=');
    if (i < 0) { env[p] = true; return; }
    env[p.slice(0, i).trim()] = p.slice(i + 1).trim();
  });
};

for (let i = 0; i < argv.length; i += 1) {
  const a = argv[i];
  if (a === '--dry-run') { dryRun = true; continue; }
  if (a === '--env') { addPairs(argv[i + 1] || ''); i += 1; continue; }
  if (a.startsWith('--env=')) { addPairs(a.slice(6)); continue; }
  // "mode=TTSC" 처럼 -- 없이 적은 key=value 는 --env 로 취급
  if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(a)) { addPairs(a); continue; }
  passthrough.push(a);
}

// 모드/언어 정리 (대소문자·공백 무시) 와 검사
if (env.mode !== undefined) {
  env.mode = String(env.mode).trim().toUpperCase();
  if (!MODES.includes(env.mode)) {
    console.error(`✖ mode 값이 잘못됐습니다: "${env.mode}" — ${MODES.join(' | ')} 중 하나`);
    process.exit(2);
  }
}
if (env.lang !== undefined) {
  env.lang = String(env.lang).trim().toUpperCase();
  if (!LANGS.includes(env.lang)) {
    console.error(`✖ lang 값이 잘못됐습니다: "${env.lang}" — ${LANGS.join(' | ')} 중 하나`);
    process.exit(2);
  }
}

// ── 최종 명령 ────────────────────────────────────────────────────────
const envArg = Object.entries(env).map(([k, v]) => (v === true ? k : `${k}=${v}`)).join(',');
const cypressArgs = ['run', '--spec', SPEC, ...passthrough, ...(envArg ? ['--env', envArg] : [])];

const browserIdx = passthrough.indexOf('--browser');
const browser = browserIdx >= 0 ? passthrough[browserIdx + 1] : 'electron (기본)';
const headed = passthrough.includes('--headed') ? '창 표시(headed)' : '창 없음(headless)';

// 터미널에서 한글·한자는 2칸을 차지하므로 표시 폭 기준으로 선 길이를 맞춘다
const displayWidth = (s) => Array.from(s).reduce((w, ch) => {
  const c = ch.codePointAt(0);
  const wide = (c >= 0x1100 && c <= 0x115F) || (c >= 0x2E80 && c <= 0xA4CF) || (c >= 0xAC00 && c <= 0xD7A3)
    || (c >= 0xF900 && c <= 0xFAFF) || (c >= 0xFE30 && c <= 0xFE4F) || (c >= 0xFF00 && c <= 0xFF60) || (c >= 0xFFE0 && c <= 0xFFE6);
  return w + (wide ? 2 : 1);
}, 0);

const rows = [
  `모드     : ${env.mode || `${DEFAULT_MODE} (미지정 → 스펙 기본값)`}`,
  `언어     : ${env.lang || `${DEFAULT_LANG} (미지정 → 스펙 기본값)`}`,
  `브라우저 : ${browser} · ${headed}`,
];
const extra = Object.keys(env).filter((k) => !['mode', 'lang'].includes(k));
if (extra.length) rows.push(`기타 env : ${extra.map((k) => `${k}=${env[k]}`).join(', ')}`);
rows.push(`명령     : cypress ${cypressArgs.join(' ')}`);

const title = '─ E2E 실행 조건 ';
const inner = Math.max(displayWidth(title), ...rows.map((r) => displayWidth(r) + 2));
console.log(`┌${title}${'─'.repeat(inner - displayWidth(title))}┐`);
rows.forEach((r) => console.log(`│ ${r}${' '.repeat(inner - displayWidth(r) - 1)}│`));
console.log(`└${'─'.repeat(inner)}┘`);
if (!env.mode || !env.lang) {
  console.log('  ※ 모드/언어를 지정하려면: npm run test:e2e -- mode=TTSC lang=KR');
}

// ── 실행 전 PC 상태 점검 ─────────────────────────────────────────────
// PC 를 오래 켜 두거나 메모리가 빠듯하면 테스트가 느려져 시간 초과 실패(오탐)가 늘어난다.
// 막지는 않고 경고만 한다. 결과는 cypress/results/preflight.json 에 남겨
// 실행 결과(run-results.json 의 pc)에 같이 기록되게 한다 → 느렸던 실행이 PC 탓인지 나중에 볼 수 있다.
const os = require('os');
const WARN_FREE_GB = 4;      // 남은 메모리가 이보다 적으면 경고
const WARN_FREE_RATIO = 0.15; // 또는 전체의 15% 미만
const WARN_UPTIME_DAYS = 3;  // 켜 둔 지 이보다 오래면 경고

const countProcess = (imageName) => {
  if (process.platform !== 'win32') return null;
  try {
    const out = spawnSync('tasklist', ['/FI', `IMAGENAME eq ${imageName}`, '/FO', 'CSV', '/NH'], { encoding: 'utf8' }).stdout || '';
    return out.split(/\r?\n/).filter((l) => l.toLowerCase().startsWith(`"${imageName.toLowerCase()}"`)).length;
  } catch (e) { return null; }
};

const gb = (bytes) => Math.round((bytes / 1024 ** 3) * 10) / 10;
const preflight = {
  checkedAt: new Date().toISOString(),
  uptimeDays: Math.round((os.uptime() / 86400) * 10) / 10,
  memTotalGB: gb(os.totalmem()),
  memFreeGB: gb(os.freemem()),
  cypressProcesses: countProcess('Cypress.exe'), // 이전 실행이 남긴 것 또는 열려 있는 cypress open
  warnings: [],
};
if (preflight.memFreeGB < WARN_FREE_GB || preflight.memFreeGB / preflight.memTotalGB < WARN_FREE_RATIO) {
  preflight.warnings.push(`남은 메모리가 적습니다 (${preflight.memFreeGB}GB / ${preflight.memTotalGB}GB) — 브라우저 탭 · 안 쓰는 프로그램을 닫고 실행하세요`);
}
if (preflight.uptimeDays >= WARN_UPTIME_DAYS) {
  preflight.warnings.push(`PC 를 켠 지 ${preflight.uptimeDays}일 됐습니다 — "다시 시작" 후 실행을 권합니다 (종료 후 켜기는 빠른 시작 때문에 초기화되지 않음)`);
}
if (preflight.cypressProcesses) {
  preflight.warnings.push(`Cypress 프로세스가 ${preflight.cypressProcesses}개 떠 있습니다 — 다른 실행이 진행 중이거나 이전 실행이 남은 것일 수 있습니다`);
}
console.log(`  PC 상태  : 켠 지 ${preflight.uptimeDays}일 · 남은 메모리 ${preflight.memFreeGB}GB / ${preflight.memTotalGB}GB · Cypress 프로세스 ${preflight.cypressProcesses ?? '?'}개`);
preflight.warnings.forEach((w) => console.log(`  ⚠ ${w}`));

if (dryRun) process.exit(0);

try {
  const resultsDir = path.join(ROOT, 'cypress', 'results');
  fs.mkdirSync(resultsDir, { recursive: true });
  fs.writeFileSync(path.join(resultsDir, 'preflight.json'), JSON.stringify(preflight, null, 2), 'utf8');
} catch (e) {
  console.log(`  (PC 상태 기록 실패: ${e.message})`);
}

// Windows 에서 npx.cmd 를 거치지 않도록 cypress 의 bin 을 node 로 직접 실행한다.
// (cypress 패키지는 "exports" 로 내부 경로를 막아 두어 require.resolve 로는 못 찾는다 → 경로를 직접 만든다)
const cypressBin = path.join(ROOT, 'node_modules', 'cypress', 'bin', 'cypress');
let result;
if (fs.existsSync(cypressBin)) {
  result = spawnSync(process.execPath, [cypressBin, ...cypressArgs], { cwd: ROOT, stdio: 'inherit' });
} else {
  // 설치 구조가 다르면 npx 로 (쉘 경유)
  result = spawnSync('npx', ['cypress', ...cypressArgs], { cwd: ROOT, stdio: 'inherit', shell: true });
}
process.exit(result.status === null ? 1 : result.status);
