// =====================================================================
// 품질 점검 콘솔 — E2E 자동화 테스트와 취약점 점검(OWASP ZAP)을 브라우저에서 실행하고 결과를 본다
//
//   npm run console            → http://localhost:4780 (브라우저 자동 열림)
//   node scripts/console-server.cjs [--open] [--port 4780]
//
// 하는 일
//   - 화면(scripts/console/index.html) 제공
//   - 실행: 기존 스크립트를 그대로 호출한다 (새 실행 로직 없음)
//       E2E      → node scripts/run-e2e.cjs mode=… lang=… [--browser …] [--config=video=true]
//       보고서    → node scripts/test-report.cjs / failure-triage.cjs / teams-notify.cjs
//       취약점    → powershell scripts/zap-scan.ps1 -Mode … [-Active] [-ReportOnly] [-Status] [-Stop]
//   - 실행 로그를 모아 화면에 실시간으로 넘겨 준다 (한 번에 한 작업만)
//   - 최근 결과 요약(run-results.json, zap-report.json)과 보고서 파일 목록·열람
//
// 안전장치
//   - 127.0.0.1 에만 바인딩한다. 같은 PC 에서만 접속된다.
//   - 실행 옵션은 모두 허용 목록으로 검사하고, 쉘을 거치지 않고 인자 배열로 실행한다.
//   - 실행 요청(POST)은 이 화면에서 보낸 것만 받는다 (Host/Origin/전용 헤더 검사).
//   - Active Scan 은 스테이징(TTSC_STG)과 사내 테스트 서버(TTS · TTS_CC)에서만 받는다. TTSC 운영 강제(-Force)는 여기서 제공하지 않는다.
//   - 보고서 파일은 sandbox CSP 로 열어, 보고서 안의 스크립트가 콘솔 API 를 호출할 수 없게 한다.
// =====================================================================
const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn, execFile, execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const argv = process.argv.slice(2);
const argVal = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
const PORT = Number(argVal('--port') || process.env.CONSOLE_PORT || 4780);
const HOST = '127.0.0.1';
const OPEN = argv.includes('--open');

// ── 서버 주소 뒤에 붙여 쓰기 (예: https://10.10.138.230/testauto) ──────
// scripts/console.config.json (git 제외) 또는 환경변수로 설정한다.
//   publicOrigin  외부에서 접속하는 주소의 출처   예) "https://10.10.138.230"
//   basePath      붙일 경로                        예) "/testauto"
//   password      접속 비밀번호 (publicOrigin 을 쓰면 필수, 8자 이상)
// publicOrigin 이 없으면 지금까지처럼 이 PC 에서만 쓰는 로컬 콘솔로 동작한다.
const crypto = require('crypto');
const fileCfg = (() => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, 'console.config.json'), 'utf8')); } catch (e) { return {}; } })();
const PUBLIC_ORIGIN = String(argVal('--public-origin') || process.env.CONSOLE_PUBLIC_ORIGIN || fileCfg.publicOrigin || '').replace(/\/+$/, '');
const BASE = (() => {
  const b = String(argVal('--base') || process.env.CONSOLE_BASE || fileCfg.basePath || (PUBLIC_ORIGIN ? '/testauto' : '')).replace(/\/+$/, '');
  return b && !b.startsWith('/') ? `/${b}` : b;
})();
const PASSWORD = String(process.env.CONSOLE_PASSWORD || fileCfg.password || '');
if (PUBLIC_ORIGIN && PASSWORD.length < 8) {
  console.error('✖ publicOrigin 을 설정하면 접속 비밀번호(8자 이상)가 필요합니다.');
  console.error('  scripts/console.config.json 의 "password" 또는 환경변수 CONSOLE_PASSWORD 로 지정하세요.');
  process.exit(1);
}
const AUTH = PASSWORD.length > 0;

const SPEC = 'cypress/e2e/TTS_TTSC_Auto.cy.js';
const RESULTS_DIR = path.join(ROOT, 'cypress', 'results');
const REPORT_DIR = path.join(RESULTS_DIR, 'report');
const VIDEO_DIR = path.join(ROOT, 'cypress', 'videos');
const PAGE = path.join(__dirname, 'console', 'index.html');
// 인증 문서 (CC · GS): 올린 문서 / 화면 스캔 / 검토 · 수정본 · 초안
const CERT_DOC_DIR = path.join(ROOT, 'docs', 'cert');
const CERT_SCAN_DIR = path.join(RESULTS_DIR, 'doc-scan');
const CERT_OUT_DIR = path.join(RESULTS_DIR, 'cert-doc');
const CERT_SCRIPT = path.join('scripts', 'cert-doc.cjs');
const CERT_AI_SCRIPT = path.join('scripts', 'cert-ai.cjs');
const certAi = require('./cert-ai.cjs'); // aiStatus(키 설정 여부만) · SUMMARY_NAME
const certReq = require('./cert-requests.cjs'); // 수정 요청 목록 (받아 두기만 한다 · 처리는 Claude 데스크톱 앱에서)
const CERT_TYPES = ['cc', 'gs'];
const CERT_UPLOAD_MAX = 300 * 1024 * 1024;

const MODES = ['TTS', 'TTS_CC', 'TTSC', 'TTSC_STG'];
// Active Scan(공격 요청)을 허용하는 대상. TTSC 운영은 넣지 않는다.
const ACTIVE_MODES = ['TTSC_STG', 'TTS', 'TTS_CC'];
const LANGS = ['KR', 'EN', 'JP', 'CN'];

// ── 브라우저 · 버전 목록 ─────────────────────────────────────────────
//   - 이 PC 에 설치된 브라우저: `cypress info` 결과를 읽는다 (시작할 때, 그 뒤 10분마다)
//   - 추가로 받아 둔 버전: <프로젝트>/browsers/<chrome|firefox>/<플랫폼>-<버전>/… 의 실행 파일
//       예) npx @puppeteer/browsers install chrome@131 --path browsers
// 실행 요청은 여기 목록의 id 만 받는다 (임의 경로 실행 차단)
const BROWSER_NAMES = { electron: 'Electron', chrome: 'Chrome', edge: 'Edge', firefox: 'Firefox' };
const EXTRA_BROWSER_DIR = path.join(ROOT, 'browsers');
const installed = { list: null, at: 0, busy: false };
const detectBrowsers = () => {
  if (installed.busy) return;
  installed.busy = true;
  const bin = path.join(ROOT, 'node_modules', 'cypress', 'bin', 'cypress');
  execFile(process.execPath, [bin, 'info'], { cwd: ROOT, timeout: 90000, windowsHide: true, env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0' } }, (err, stdout) => {
    installed.busy = false; installed.at = Date.now();
    if (err || !stdout) return;
    const found = [];
    String(stdout).split(/\r?\n(?=\d+\. )/).forEach((block) => {
      const get = (k) => { const m = new RegExp(`- ${k}: (.+)`).exec(block); return m ? m[1].trim() : ''; };
      const name = get('Name'); const channel = get('Channel') || 'stable';
      if (BROWSER_NAMES[name] && name !== 'electron') found.push({ name, channel, version: get('Version') });
    });
    installed.list = found;
  });
};
detectBrowsers();

const findExe = (dir, exe, depth) => {
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return ''; }
  const hit = entries.find((e) => e.isFile() && e.name.toLowerCase() === exe);
  if (hit) return path.join(dir, hit.name);
  if (depth <= 0) return '';
  for (const e of entries) { if (e.isDirectory()) { const f = findExe(path.join(dir, e.name), exe, depth - 1); if (f) return f; } }
  return '';
};
const extraCache = { list: [], at: 0 };
const extraBrowsers = () => {
  if (Date.now() - extraCache.at < 15000) return extraCache.list;
  const out = [];
  ['chrome', 'firefox'].forEach((name) => {
    let dirs = [];
    try { dirs = fs.readdirSync(path.join(EXTRA_BROWSER_DIR, name), { withFileTypes: true }).filter((e) => e.isDirectory()); } catch (e) { return; }
    dirs.forEach((d) => {
      const version = d.name.replace(/^[a-z0-9_]+-/i, '').replace(/^stable_/, '');
      if (!/^[\w.]+$/.test(version)) return;
      const exe = findExe(path.join(EXTRA_BROWSER_DIR, name, d.name), name + (process.platform === 'win32' ? '.exe' : ''), 3);
      if (exe) out.push({ name, version, exe });
    });
  });
  extraCache.list = out; extraCache.at = Date.now();
  return out;
};
const verKey = (v) => String(v).split('.').map((n) => String(parseInt(n, 10) || 0).padStart(6, '0')).join('.');
// 화면에 주는 목록 + 실행할 때 쓰는 인자(arg). arg 는 화면으로 내보내지 않는다
const browserCatalog = () => {
  if (Date.now() - installed.at > 600000) detectBrowsers();
  const groups = new Map(Object.keys(BROWSER_NAMES).map((n) => [n, []]));
  groups.get('electron').push({ id: 'electron', version: '', note: 'Cypress 내장', arg: '' });
  // 아직 확인 전이거나 확인에 실패하면 이름만으로 고를 수 있게 둔다
  (installed.list || ['chrome', 'edge', 'firefox'].map((name) => ({ name, channel: 'stable', version: '' }))).forEach((b) => {
    const id = b.channel === 'stable' ? b.name : `${b.name}:${b.channel}`;
    groups.get(b.name).push({ id, version: b.version, note: b.channel === 'stable' ? '설치됨' : `설치됨 · ${b.channel}`, arg: id });
  });
  extraBrowsers().forEach((b) => groups.get(b.name).push({ id: `${b.name}@${b.version}`, version: b.version, note: '추가 버전', arg: b.exe, extra: true }));
  return [...groups].filter(([, v]) => v.length).map(([name, versions]) => ({
    name, label: BROWSER_NAMES[name],
    versions: versions.sort((a, b) => (a.extra ? 1 : 0) - (b.extra ? 1 : 0) || (verKey(b.version) > verKey(a.version) ? 1 : -1)),
  }));
};
const browserOptions = () => browserCatalog().map((g) => ({ name: g.name, label: g.label, versions: g.versions.map(({ id, version, note }) => ({ id, version, note })) }));
const findBrowser = (id) => {
  for (const g of browserCatalog()) { const v = g.versions.find((x) => x.id === id); if (v) return { ...v, name: g.name, label: g.label }; }
  throw new Error(`브라우저 값이 올바르지 않습니다: ${JSON.stringify(id)} — 목록을 새로 고친 뒤 다시 고르세요.`);
};
// ZAP 2.17 에 들어 있는 Active 정책 중 콘솔에서 고를 수 있는 것 ('' = Default Policy). 설명은 화면(index.html)의 툴팁
const ZAP_POLICIES = ['Dev CICD', 'Dev Standard', 'QA CICD', 'QA Standard', 'Dev Full', 'QA Full', 'Pen Test', ''];
const ZAP_API = 'http://localhost:8090';
const ZAP_KEY = process.env.ZAP_API_KEY || 'ttsc-zap-key';
const ZAP_CONTAINER = 'ttsc-zap';

// 스펙의 기본 모드/언어 (화면 초기값)
const specDefaults = () => {
  try {
    const src = fs.readFileSync(path.join(ROOT, SPEC), 'utf8');
    const pick = (re, fb) => { const m = re.exec(src); return m ? m[1] : fb; };
    return {
      mode: pick(/const DEFAULT_MODE = '([^']+)'/, 'TTSC_STG'),
      lang: pick(/const LANG = Cypress\.env\('lang'\) \|\| '([^']+)'/, 'KR'),
    };
  } catch (e) { return { mode: 'TTSC_STG', lang: 'KR' }; }
};

// ── 대상 환경 설정 (모드별 URL · 관리자 계정) ────────────────────────
// 화면에서 바꾼 값은 scripts/console.targets.json (git 제외) 에 저장하고,
// 실행할 때 환경변수(CYPRESS_targetUrl / CYPRESS_adminId / CYPRESS_adminPassword)로 넘긴다.
// 명령줄 인자로 넘기지 않으므로 비밀번호가 실행 로그에 남지 않는다. 비밀번호는 화면으로 돌려주지 않는다.
const TARGETS_FILE = path.join(__dirname, 'console.targets.json');
const FALLBACK_URLS = { TTS: 'https://10.10.138.230', TTS_CC: 'https://192.168.4.140', TTSC: 'https://ttsc.incacube.com', TTSC_STG: 'https://stg-ttsc.incacube.com' };
const defaultUrls = () => {
  const out = { ...FALLBACK_URLS };
  try {
    const src = fs.readFileSync(path.join(ROOT, 'cypress', 'support', 'commands.js'), 'utf8');
    MODES.forEach((m) => { const r = new RegExp(`^\\s*${m}:\\s*'(https?://[^']+)'`, 'm').exec(src); if (r) out[m] = r[1]; });
  } catch (e) { /* 기본값 사용 */ }
  return out;
};
let targets = (() => { try { return JSON.parse(fs.readFileSync(TARGETS_FILE, 'utf8')) || {}; } catch (e) { return {}; } })();
const targetOf = (mode) => (targets[mode] && typeof targets[mode] === 'object' ? targets[mode] : {});
const targetsView = () => {
  const def = defaultUrls();
  return Object.fromEntries(MODES.map((m) => {
    const t = targetOf(m);
    return [m, { url: t.url || def[m], defaultUrl: def[m], custom: Boolean(t.url && t.url !== def[m]), adminId: t.adminId || '', hasPassword: Boolean(t.adminPassword) }];
  }));
};
const saveTarget = (body) => {
  if (!MODES.includes(body.mode)) throw new Error('모드 값이 올바르지 않습니다.');
  const mode = body.mode;
  const next = { ...targetOf(mode) };
  const rawUrl = String(body.url == null ? '' : body.url).trim();
  if (!rawUrl || rawUrl.replace(/\/+$/, '') === defaultUrls()[mode]) delete next.url;
  else {
    if (rawUrl.length > 200) throw new Error('URL 이 너무 깁니다.');
    let u;
    try { u = new URL(rawUrl); } catch (e) { throw new Error('URL 형식이 올바르지 않습니다. 예) https://10.10.138.230'); }
    if (!/^https?:$/.test(u.protocol) || u.username || u.password) throw new Error('URL 은 http:// 또는 https:// 로 시작하는 주소만 쓸 수 있습니다.');
    if ((u.pathname && u.pathname !== '/') || u.search || u.hash) throw new Error('URL 은 호스트까지만 적습니다. 예) https://10.10.138.230 (뒤에 /user/login 등을 붙이지 않음)');
    next.url = u.origin;
  }
  const id = String(body.adminId == null ? '' : body.adminId).trim();
  if (id.length > 64 || /[\s\x00-\x1f]/.test(id)) throw new Error('관리자 아이디에 공백을 넣을 수 없고 64자를 넘을 수 없습니다.');
  if (id) next.adminId = id; else delete next.adminId;
  const pw = String(body.adminPassword == null ? '' : body.adminPassword);
  if (pw.length > 128 || /[\x00-\x1f]/.test(pw)) throw new Error('비밀번호는 128자를 넘을 수 없습니다.');
  if (body.clearPassword) delete next.adminPassword;
  else if (pw) next.adminPassword = pw; // 비워 두면 기존 값 유지
  const all = { ...targets };
  if (Object.keys(next).length) all[mode] = next; else delete all[mode];
  fs.writeFileSync(TARGETS_FILE, JSON.stringify(all, null, 2), { encoding: 'utf8', mode: 0o600 });
  targets = all;
};
// 실행할 작업에 넘길 환경변수. 설정하지 않은 값은 스펙의 기본값을 쓴다.
const targetEnv = (mode) => {
  const t = targetOf(mode); const env = {};
  if (t.url) { env.CYPRESS_targetUrl = t.url; env.ZAP_TARGET_OVERRIDE = t.url; }
  if (t.adminId) env.CYPRESS_adminId = t.adminId;
  if (t.adminPassword) env.CYPRESS_adminPassword = t.adminPassword;
  return env;
};
const targetNote = (mode) => { const t = targetOf(mode); return t.url ? ` · ${new URL(t.url).host}` : ''; };

// ── 작업 관리 (한 번에 하나) ─────────────────────────────────────────
const MAX_LINES = 6000;
let job = null;
const history = [];
let jobSeq = 0;

const stripAnsi = (s) => s.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '');
const MAX_LINE_CHARS = 4000;       // 로그 한 줄의 최대 길이
const CR_PROGRESS_MS = 30000;      // \r 진행률을 로그에 한 줄로 남기는 간격
// "aaa\rbbb\rccc" → "ccc" (줄 끝의 \r 은 CRLF 의 일부이므로 뗀다)
const lastSegment = (s) => { const t = s.replace(/\r+$/, ''); return t.slice(t.lastIndexOf('\r') + 1); };

// ── 진행률 ───────────────────────────────────────────────────────────
// 작업 종류별 단계와, 전체 막대에서 각 단계가 차지하는 구간(%)
const STAGE_LABEL = { prep: 'ZAP 준비', e2e: 'E2E 테스트', ascan: '공격 요청 점검', report: '분석 · 보고서' };
const STAGE_SPAN = {
  e2e: { e2e: [0, 100] },
  passive: { prep: [0, 3], e2e: [3, 92], report: [92, 100] },
  active: { prep: [0, 2], e2e: [2, 50], ascan: [50, 95], report: [95, 100] },
  reportOnly: { report: [0, 100] },
};
// 모드마다 실행되는 테스트 수가 다르다 → 끝까지 돈 실행의 건수를 모드별로 기억해 다음 실행의 분모로 쓴다
const TOTALS_FILE = path.join(RESULTS_DIR, 'test-totals.json');
const readTotals = () => { try { return JSON.parse(fs.readFileSync(TOTALS_FILE, 'utf8')) || {}; } catch (e) { return {}; } };
const expectedTotal = (mode) => {
  const learned = Number(readTotals()[mode]);
  if (learned > 0) return learned;
  try { const s = e2eSummary(); if (s && s.meta && s.meta.mode === mode && s.sum && s.sum.total > 0) return s.sum.total; } catch (e) { /* 결과 없음 */ }
  try { return specTests().length; } catch (e) { return 0; }
};
const rememberTotal = (j) => {
  const p = j.progress;
  if (!p || !p.tests || !p.summaryStarted || !j.mode || j.state === 'stopped') return;
  const n = p.passed + p.failed + p.skipped;
  if (n <= 0) return;
  try { fs.mkdirSync(RESULTS_DIR, { recursive: true }); fs.writeFileSync(TOTALS_FILE, JSON.stringify({ ...readTotals(), [j.mode]: n }, null, 2)); } catch (e) { /* 기록 실패는 무시 */ }
};
const progressView = (j) => {
  const p = j.progress;
  if (!p) return null;
  const out = { tests: p.tests, passed: p.passed, failed: p.failed, skipped: p.skipped, current: p.current };
  if (!p.plan) return out;
  const spans = STAGE_SPAN[p.plan]; const names = Object.keys(spans);
  const done = p.passed + p.failed + p.skipped;
  let f = 0; let note = '';
  if (p.stage === 'e2e') {
    f = p.summaryStarted ? 1 : (p.total ? Math.min(done / p.total, 0.99) : 0);
    note = p.total ? `${Math.min(done, p.total)} / ${p.total}건` : `${done}건`;
  } else if (p.stage === 'ascan') { f = p.scanPct / 100; note = `${p.scanPct}%`; }
  const span = spans[p.stage] || [0, 0];
  const percent = j.state === 'done' ? 100 : Math.round(span[0] + (span[1] - span[0]) * f);
  return {
    ...out, plan: p.plan, percent, note,
    stage: p.stage, stageLabel: STAGE_LABEL[p.stage], stageIndex: names.indexOf(p.stage) + 1, stageCount: names.length,
    // 얼마나 걸릴지 알 수 없는 단계(ZAP 준비 · 보고서 생성)는 움직이는 막대로 보여 준다
    busy: p.stage === 'prep' || p.stage === 'report',
  };
};

const pushLine = (j, raw) => {
  // \r 로 같은 줄을 덮어쓰는 진행률 출력은 마지막 내용만 남긴다. 그대로 이어 붙이면 줄바꿈 없는
  // 수백 KB~MB 짜리 한 줄이 되어, 화면(실행 로그)이 그 줄을 그리다 브라우저가 멈춘다.
  let line = lastSegment(stripAnsi(raw));
  if (line.length > MAX_LINE_CHARS) line = `${line.slice(0, MAX_LINE_CHARS)} … (${line.length.toLocaleString()}자 중 앞부분만 표시)`;
  j.lines.push(line);
  if (j.lines.length > MAX_LINES) { j.lines.shift(); j.base += 1; }

  const p = j.progress;
  if (!p) return;
  // 취약점 점검은 출력의 단계 표시로 지금 어느 단계인지 알아낸다
  if (p.plan && p.plan !== 'e2e') {
    if (/^==> Cypress 실행/.test(line)) p.stage = 'e2e';
    else if (/^==> ZAP 수집 메시지/.test(line)) p.stage = p.plan === 'active' ? 'ascan' : 'report';
    else if (/active scan 종료|passive scan 큐 대기 시작/.test(line)) p.stage = 'report';
  }
  // Cypress(mocha spec) 출력에서 진행 상황을 센다. 끝의 실패 요약은 다시 세지 않는다.
  if (!p.tests || p.summaryStarted) return;
  if (/^\s+\d+ passing\b/.test(line)) { p.summaryStarted = true; return; }
  if (/^\s+[√✓✔]\s/.test(line)) { p.passed += 1; p.current = line.trim().replace(/^[√✓✔]\s*/, ''); return; }
  // 실패 줄은 "1) 26-4) 제목" 처럼 순번 뒤에 테스트 ID 가 온다. "24) 정책 > 자체보호" 같은 섹션 제목은 세지 않는다.
  if (/^\s+\d+\)\s+(\d+-\d+|"(before|after))/.test(line)) { p.failed += 1; p.current = line.trim(); return; }
  if (/^\s+-\s\S/.test(line)) { p.skipped += 1; }
};

const liveView = require('./cdp-live.cjs');

const startJob = ({ kind, label, cmd, args, env = {}, trackTests = false, live = false, livePort = 0, plan = '', mode = '', video = false }) => {
  jobSeq += 1;
  // 실시간 화면: 브라우저가 이 포트(127.0.0.1 전용)에 DevTools 프로토콜을 열게 한다.
  // 브라우저 종류에 맞는 설정 하나만 준다. 둘 다 주면 Cypress 본체(Electron)와 Chrome·Edge 가 같은 포트를 두고 부딪힌다.
  if (live && livePort) {
    env = { ...env, ...(live === 'electron' ? { ELECTRON_EXTRA_LAUNCH_ARGS: `--remote-debugging-port=${livePort}` } : { CYPRESS_REMOTE_DEBUGGING_PORT: String(livePort) }) };
    liveView.start(livePort);
  } else liveView.stop();
  const j = {
    id: jobSeq, kind, label, command: `${path.basename(cmd)} ${args.join(' ')}`,
    startedAt: Date.now(), endedAt: null, exitCode: null, state: 'running',
    lines: [], base: 0, partial: '', live: Boolean(live && livePort),
    mode, video: Boolean(video), plan,
    progress: (trackTests || (plan && !plan.startsWith('cert'))) ? {
      tests: trackTests, passed: 0, failed: 0, skipped: 0, current: '', summaryStarted: false,
      plan, stage: plan === 'e2e' ? 'e2e' : plan === 'reportOnly' ? 'report' : 'prep', scanPct: 0,
      total: trackTests && plan ? expectedTotal(mode) : 0,
    } : null,
  };
  const child = spawn(cmd, args, {
    cwd: ROOT, windowsHide: true,
    // Linux/macOS: 별도 프로세스 그룹으로 띄워 중지할 때 자식(Cypress·브라우저)까지 한 번에 끈다
    detached: process.platform !== 'win32',
    // 콘솔에서 돌린 테스트는 끝나도 Teams 로 자동 전송하지 않는다 ("Teams 로 보내기" 버튼으로만 전송)
    env: { ...process.env, NO_COLOR: '1', FORCE_COLOR: '0', TEAMS_AUTO_NOTIFY: 'off', ...env },
  });
  j.child = child;
  const onData = (buf) => {
    const text = j.partial + buf.toString('utf8');
    // active scan 진행률은 \r 로 덮어쓰는 출력이라 줄로 남기 전에 여기서 읽는다
    if (j.progress && j.progress.plan === 'active') {
      const ms = text.match(/active scan 진행률: \d+%/g);
      if (ms) { j.progress.stage = 'ascan'; j.progress.scanPct = Math.min(100, parseInt(ms[ms.length - 1].replace(/\D+/g, ''), 10) || 0); }
    }
    const parts = text.split('\n');
    j.partial = parts.pop();
    parts.forEach((l) => pushLine(j, l));
    // 줄바꿈 없이 \r 로만 갱신되는 진행률(예: active scan 진행률): 덮어쓴 앞부분은 버리고,
    // 진행 상황이 보이도록 일정 간격으로 한 줄씩만 로그에 남긴다.
    const cr = j.partial.lastIndexOf('\r', j.partial.length - 2);
    if (cr >= 0) {
      j.partial = j.partial.slice(cr + 1);
      const shown = j.partial.replace(/\r+$/, '').trimEnd();
      if (shown.trim() && Date.now() - (j.crAt || 0) >= CR_PROGRESS_MS) { j.crAt = Date.now(); pushLine(j, shown); }
    }
    if (j.partial.length > MAX_LINE_CHARS * 4) j.partial = j.partial.slice(-MAX_LINE_CHARS);
  };
  child.stdout.on('data', onData);
  child.stderr.on('data', onData);
  child.on('error', (err) => { pushLine(j, `[콘솔] 실행 실패: ${err.message}`); finish(j, 1); });
  child.on('close', (code) => finish(j, code));
  pushLine(j, `[콘솔] ${label} 시작 — ${j.command}`);
  job = j;
  return j;
};

function finish(j, code) {
  if (j.state !== 'running' && j.state !== 'stopping') return;
  if (j.partial) { pushLine(j, j.partial); j.partial = ''; }
  if (j === job) liveView.stop();
  j.endedAt = Date.now();
  j.exitCode = code;
  j.state = j.state === 'stopping' ? 'stopped' : (code === 0 ? 'done' : 'failed');
  pushLine(j, `[콘솔] ${j.label} ${j.state === 'done' ? '완료' : j.state === 'stopped' ? '중지됨' : `종료 (코드 ${code})`}`);
  history.unshift({ id: j.id, kind: j.kind, label: j.label, startedAt: j.startedAt, endedAt: j.endedAt, state: j.state, exitCode: j.exitCode });
  history.splice(10);
  summaryCache.e2e = null; // 결과 파일이 바뀌었을 수 있다
  // 화면 스캔을 강제로 끄면 스캔 스크립트가 E2E 결과 파일을 되돌리지 못한다 → 여기서 되돌린다
  if (j.kind === 'cert' && j.plan === 'certScan' && j.state !== 'done') {
    try { execFileSync(process.execPath, [CERT_SCRIPT, 'restore'], { cwd: ROOT, windowsHide: true }); } catch (e) { pushLine(j, `[콘솔] E2E 결과 파일 되돌리기 실패: ${e.message}`); }
  }
  rememberTotal(j);
  markVideo(j);
}

const stopJob = () => {
  if (!job || job.state !== 'running') return false;
  job.state = 'stopping';
  pushLine(job, '[콘솔] 중지 요청 — 실행 중인 프로세스를 종료합니다');
  const pid = job.child.pid;
  if (process.platform === 'win32') {
    execFile('taskkill', ['/PID', String(pid), '/T', '/F'], () => {});
  } else {
    const killGroup = (sig) => { try { process.kill(-pid, sig); } catch (e) { try { job.child.kill(sig); } catch (e2) { /* 이미 종료 */ } } };
    const j = job;
    killGroup('SIGTERM');
    setTimeout(() => { if (j.state === 'stopping') killGroup('SIGKILL'); }, 5000).unref();
  }
  return true;
};

const jobView = (j) => j && {
  id: j.id, kind: j.kind, label: j.label, command: j.command, state: j.state,
  startedAt: j.startedAt, endedAt: j.endedAt, exitCode: j.exitCode, live: j.live,
  lineCount: j.base + j.lines.length, progress: progressView(j),
};

// ── 실행 요청 → 명령 만들기 (모든 값은 허용 목록으로 검사) ─────────────
const oneOf = (v, list, name) => {
  if (!list.includes(v)) throw new Error(`${name} 값이 올바르지 않습니다: ${JSON.stringify(v)}`);
  return v;
};

const psQuote = (s) => `'${String(s).replace(/'/g, "''")}'`;
const zapScanCommand = (flags) => {
  // PowerShell 출력(한글)을 UTF-8 로 받기 위해 -Command 로 감싼다
  const script = path.join(ROOT, 'scripts', 'zap-scan.ps1');
  const command = `[Console]::OutputEncoding=[Text.Encoding]::UTF8; & ${psQuote(script)} ${flags.join(' ')}; exit $LASTEXITCODE`;
  // Windows 는 기본 PowerShell, 그 밖(Linux 서버)은 PowerShell 7(pwsh)
  if (process.platform !== 'win32') return { cmd: 'pwsh', args: ['-NoProfile', '-Command', command] };
  return { cmd: 'powershell.exe', args: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', command] };
};

const buildJob = (body) => {
  const action = String(body.action || '');
  switch (action) {
    case 'e2e': {
      const mode = oneOf(body.mode, MODES, '모드');
      const lang = oneOf(body.lang, LANGS, '언어');
      const browser = findBrowser(String(body.browser || 'electron'));
      const args = [path.join('scripts', 'run-e2e.cjs'), `mode=${mode}`, `lang=${lang}`];
      if (browser.arg) args.push('--browser', browser.arg);
      const browserNote = browser.name === 'electron' ? '' : ` · ${browser.label}${browser.version ? ` ${browser.version.split('.')[0]}` : ''}`;
      if (body.failOnDetectedErrors) args.push('failOnDetectedErrors=true');
      // 실행 영상 녹화 (cypress/videos/<스펙>.mp4, 다음 실행 때 Cypress 가 지운다)
      if (body.video) args.push('--config=video=true');
      return { kind: 'e2e', label: `E2E 테스트 · ${mode} · ${lang}${browserNote}${body.video ? ' · 영상 녹화' : ''}${targetNote(mode)}`, cmd: process.execPath, args, env: targetEnv(mode), trackTests: true, plan: 'e2e', mode, video: Boolean(body.video), live: browser.name === 'electron' ? 'electron' : browser.name === 'firefox' ? false : 'chromium' };
    }
    case 'report':
      return { kind: 'report', label: '결과 보고서 다시 만들기', cmd: process.execPath, args: [path.join('scripts', 'test-report.cjs')] };
    case 'triage':
      return { kind: 'triage', label: '실패 1차 분류', cmd: process.execPath, args: [path.join('scripts', 'failure-triage.cjs')] };
    case 'notify':
      return { kind: 'notify', label: 'Teams 로 결과 보내기', cmd: process.execPath, args: [path.join('scripts', 'teams-notify.cjs')] };
    case 'zap': {
      const scan = oneOf(body.scan, ['passive', 'active', 'reportOnly'], '점검 종류');
      const mode = oneOf(body.mode, MODES, '대상');
      if (scan === 'active' && !ACTIVE_MODES.includes(mode)) {
        throw new Error(`Active Scan 은 ${ACTIVE_MODES.join(' · ')} 에서만 실행할 수 있습니다.`);
      }
      // 주소를 바꿔 둔 대상에는 공격 요청을 보내지 않는다 (엉뚱한 서버를 공격하지 않도록)
      if (scan === 'active' && targetOf(mode).url && targetOf(mode).url !== defaultUrls()[mode]) {
        throw new Error(`Active Scan 은 기본 주소에서만 실행합니다. 대상 환경 설정에서 ${mode} 의 URL 을 기본값으로 되돌리세요.`);
      }
      const flags = ['-Mode', mode, '-NoOpen'];
      if (scan === 'reportOnly') flags.push('-ReportOnly');
      else {
        flags.push('-Spec', psQuote(SPEC));
        if (body.lang) flags.push('-Lang', oneOf(body.lang, LANGS, '언어'));
        if (body.fresh) flags.push('-Fresh');
        // 점검 중 도는 E2E 테스트 화면 녹화 (cypress/videos/<스펙>.mp4)
        if (body.video) flags.push('-Video');
      }
      const video = scan !== 'reportOnly' && Boolean(body.video);
      if (scan === 'active') {
        const policy = oneOf(body.policy === undefined ? 'QA Standard' : body.policy, ZAP_POLICIES, '정책');
        flags.push('-Active', '-Policy', psQuote(policy));
      }
      const names = { passive: 'Passive 점검', active: 'Passive + Active 점검', reportOnly: '취약점 보고서 다시 만들기' };
      return { kind: 'zap', label: `${names[scan]} · ${mode}${video ? ' · 영상 녹화' : ''}${targetNote(mode)}`, ...zapScanCommand(flags), env: targetEnv(mode), trackTests: scan !== 'reportOnly', plan: scan, mode, video, live: scan !== 'reportOnly' && 'electron' };
    }
    case 'certScan': {
      const mode = oneOf(body.mode, MODES, '대상');
      return { kind: 'cert', plan: 'certScan', label: `인증 문서 · 화면 스캔 · ${mode}${targetNote(mode)}`, cmd: process.execPath, args: [CERT_SCRIPT, 'scan', '--mode', mode], env: targetEnv(mode), mode };
    }
    case 'certCheck': {
      const mode = oneOf(body.mode, MODES, '대조 기준');
      const type = oneOf(body.type, CERT_TYPES, '문서 종류');
      const doc = certDocName(body.doc);
      return { kind: 'cert', plan: 'certCheck', label: `인증 문서 · 대조 검토 · ${doc}`, cmd: process.execPath, args: [CERT_SCRIPT, 'check', '--doc', path.join(CERT_DOC_DIR, doc), '--mode', mode, '--type', type] };
    }
    case 'certAi': {
      // Claude 본문 검토: 문서 본문(글자)을 Claude API 로 보낸다. 함께 대조할 문서는 올린 문서 가운데서만 고른다.
      const type = oneOf(body.type, CERT_TYPES, '문서 종류');
      const doc = certDocName(body.doc);
      const refs = [...new Set((Array.isArray(body.refs) ? body.refs : []).slice(0, 10).map(certDocName))].filter((n) => n !== doc);
      const args = [CERT_AI_SCRIPT, 'review', '--doc', path.join(CERT_DOC_DIR, doc), '--type', type];
      if (refs.length) args.push('--refs', refs.join(','));
      return { kind: 'cert', plan: 'certAi', label: `인증 문서 · Claude 본문 검토 · ${doc}${refs.length ? ` (+참고 ${refs.length}종)` : ''}`, cmd: process.execPath, args };
    }
    case 'certApply': {
      const review = path.basename(String(body.review || ''));
      if (!/__검토_.+\.json$/.test(review) || !fs.existsSync(path.join(CERT_OUT_DIR, review))) throw new Error('검토 결과를 찾을 수 없습니다');
      const ids = (Array.isArray(body.ids) ? body.ids : []).map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 3000);
      if (!ids.length) throw new Error('반영할 항목을 고르세요');
      const idsFile = path.join(CERT_OUT_DIR, '.apply-ids.txt');
      fs.writeFileSync(idsFile, ids.join(','));
      return { kind: 'cert', plan: 'certApply', label: `인증 문서 · 수정본 만들기 · ${ids.length}개 항목`, cmd: process.execPath, args: [CERT_SCRIPT, 'apply', '--review', path.join(CERT_OUT_DIR, review), '--ids-file', idsFile] };
    }
    case 'certDraft': {
      const mode = oneOf(body.mode, MODES, '대상');
      const type = oneOf(body.type, CERT_TYPES, '문서 종류');
      return { kind: 'cert', plan: 'certDraft', label: `인증 문서 · ${type.toUpperCase()} 초안 만들기 · ${mode}`, cmd: process.execPath, args: [CERT_SCRIPT, 'draft', '--type', type, '--mode', mode] };
    }
    case 'zapStatus':
      return { kind: 'zap', label: 'ZAP 진행 상태', ...zapScanCommand(['-Status']) };
    case 'zapStopScan':
      return { kind: 'zap', label: 'Active Scan 정지', ...zapScanCommand(['-Stop']) };
    case 'zapDown':
      return { kind: 'zap', label: 'ZAP 컨테이너 종료', cmd: 'docker', args: ['rm', '-f', ZAP_CONTAINER] };
    default:
      throw new Error(`알 수 없는 실행 요청: ${action}`);
  }
};

// ── 결과 요약 ────────────────────────────────────────────────────────
const summaryCache = { e2e: null, e2eMtime: 0, zap: null, zapMtime: 0 };
const mtime = (p) => { try { return fs.statSync(p).mtimeMs; } catch (e) { return 0; } };

const e2eSummary = () => {
  const file = path.join(RESULTS_DIR, 'run-results.json');
  const mt = mtime(file);
  if (!mt) return null;
  if (summaryCache.e2e && summaryCache.e2eMtime === mt) return summaryCache.e2e;
  try {
    const { meta, sum, sections, tests, errors } = require('./test-report.cjs').collect();
    // 실행 직전 PC 상태 · 정책 저장 대기 시간 (cypress.config.js 의 after:run 이 남긴다. 예전 결과에는 없다)
    let perf = { pc: null, saveWaits: null };
    try { const raw = JSON.parse(fs.readFileSync(file, 'utf8')); perf = { pc: raw.pc || null, saveWaits: raw.saveWaits || null }; } catch (e) { /* 없으면 표시 안 함 */ }
    summaryCache.e2e = {
      meta, sum, pc: perf.pc, saveWaits: perf.saveWaits,
      errorCount: (errors && errors.totalCount) || 0,
      sections: sections.map((s) => ({
        section: s.section, passed: s.passed, failed: s.failed, skipped: (s.pending || 0) + (s.skipped || 0),
      })),
      failed: tests.filter((t) => t.state === 'failed').map((t) => ({
        id: t.id, name: t.name, section: t.section, error: String(t.error || '').slice(0, 600),
        triage: t.triage ? { label: t.triage.label, tone: t.triage.tone, reason: t.triage.reason, nextStep: t.triage.nextStep, location: t.triage.location } : null,
      })),
    };
    summaryCache.e2eMtime = mt;
    return summaryCache.e2e;
  } catch (e) {
    return { error: e.message.split('\n')[0] };
  }
};

// ── 테스트 케이스 (docs 의 엑셀 + 스펙 + 최근 실행 결과) ───────────────
const CASES_FILE = path.join(ROOT, 'docs', '테스트 자동화 케이스_TTS_TTSC.xlsx');
const casesCache = { key: '', data: null };
// 스펙의 it 래퍼 → 전용 모드 (itNoCC · itOnPrem 은 여러 모드에서 돌므로 엑셀 비고의 'OOO 전용' 을 따른다)
const SPEC_HELPER_MODE = { itTTS: 'TTS', itTTSC: 'TTSC', itCC: 'TTS_CC' };
// 두 모드에서만 도는 래퍼. '공통' 으로 보이면 빠지는 모드에서 스킵된 이유를 알 수 없으므로 따로 표시한다
const SPEC_HELPER_GROUP = { itNoCC: 'NO_CC', itOnPrem: 'ONPREM' };
// 케이스의 실행 모드 표시(mode)가 실제 실행 모드(runMode)의 대상인지. TTSC_STG 는 TTSC 와 같은 계열이다
const runsIn = (mode, runMode) => {
  const fam = runMode === 'TTSC_STG' ? 'TTSC' : runMode;
  if (!mode || !fam) return true;
  if (mode === 'NO_CC') return fam !== 'TTS_CC';
  if (mode === 'ONPREM') return fam !== 'TTSC';
  return mode === fam;
};
const specTests = () => {
  const out = [];
  const src = fs.readFileSync(path.join(ROOT, SPEC), 'utf8');
  // 묶음(describe) 단위 조건도 따른다: describeNoCC(...) 와 `if (isTTS) {` 로 감싼 describe.
  // 그 안의 it 은 래퍼가 없어도 해당 모드에서만 돈다
  const IF_MODE = { isTTS: 'TTS', isTTSC: 'TTSC', isCC: 'TTS_CC' };
  let scope = { mode: '', group: '' }; let prev = '';
  src.split(/\r?\n/).forEach((l, i) => {
    const d = /^\s*(describe\w*)(?:\.only|\.skip)?\(/.exec(l);
    if (d) {
      const cond = /^\s*if\s*\(\s*(isTTS|isTTSC|isCC)\s*\)\s*\{\s*$/.exec(prev);
      // describeSecurityUsb: 보안USB 메뉴가 있는 형상(TTS)에서만 도는 묶음
      scope = { mode: cond ? IF_MODE[cond[1]] : (d[1] === 'describeSecurityUsb' ? 'TTS' : ''), group: d[1] === 'describeNoCC' ? 'NO_CC' : '' };
    }
    const m = /^\s*(it|itTTS|itTTSC|itNoCC|itCC|itOnPrem)(?:\.only|\.skip)?\(\s*['"`]((\d+-\d+(?:\([A-Z]+\))?)\)\s*[^'"`]*)['"`]/.exec(l);
    if (m) {
      const mode = SPEC_HELPER_MODE[m[1]] || scope.mode;
      out.push({ id: m[3], title: m[2].replace(/^\S+\)\s*/, ''), mode, group: mode ? '' : (SPEC_HELPER_GROUP[m[1]] || scope.group), line: i + 1 });
    }
    if (l.trim()) prev = l;
  });
  return out;
};
const casesData = () => {
  const resultsFile = path.join(RESULTS_DIR, 'run-results.json');
  const key = [mtime(CASES_FILE), mtime(path.join(ROOT, SPEC)), mtime(resultsFile)].join('|');
  if (casesCache.data && casesCache.key === key) return casesCache.data;
  if (!mtime(CASES_FILE)) return { error: '테스트 케이스 엑셀이 없습니다: docs/테스트 자동화 케이스_TTS_TTSC.xlsx' };
  try {
    const XLSX = require('xlsx');
    const wb = XLSX.readFile(CASES_FILE);
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
    const spec = specTests(); const specById = new Map(spec.map((t) => [t.id, t]));
    // 최근 실행 결과 (없어도 케이스 조회는 된다)
    const resultById = new Map(); let run = null;
    try {
      const r = require('./test-report.cjs').collect();
      r.tests.forEach((t) => resultById.set(t.id, t.state));
      run = { mode: r.meta.mode, lang: r.meta.lang, endedAt: r.meta.endedAt };
    } catch (e) { /* 실행 결과 없음 */ }
    const str = (v) => String(v == null ? '' : v).replace(/\r\n/g, '\n').trim();
    const seen = new Set();
    const cases = rows.map((r) => {
      const note = str(r['비고']);
      const m = /스펙 ID:\s*([^\s\n]+)/.exec(note);
      const id = m ? m[1] : '';
      const st = id ? specById.get(id) : null;
      if (id) seen.add(id);
      // 스펙의 래퍼가 실제 실행 조건이므로 엑셀 비고보다 먼저 따른다 (비고가 'TTS 전용' 이어도 itOnPrem 이면 TTS_CC 에서도 돈다)
      const mode = (st && (st.mode || st.group)) || (/(^|\n)\s*TTS_CC 전용/.test(note) ? 'TTS_CC' : /(^|\n)\s*TTSC 전용/.test(note) ? 'TTSC' : /(^|\n)\s*TTS 전용/.test(note) ? 'TTS' : '') || (st && st.group) || '';
      return {
        no: r['No.'], category: str(r['분류']), screen: str(r['화면/메뉴']), scenario: str(r['테스트 시나리오']),
        pre: str(r['사전조건']), data: str(r['테스트 데이터']), steps: str(r['테스트 단계']), expected: str(r['기대 결과']),
        type: str(r['테스트 유형']), auto: str(r['자동화여부']), cycle: str(r['실행주기']), priority: str(r['우선순위']),
        status: str(r['상태']), owner: str(r['담당자']), note,
        specId: id, mode, specTitle: st ? st.title : '', specLine: st ? st.line : 0,
        // `if (isTTS) { describe(...) }` 안의 테스트는 다른 모드에서 아예 등록되지 않아 결과가 없다.
        // 최근 실행 모드의 대상이 아니면 '스킵'으로 보여 준다 (결과 없음 '-' 은 대상인데 안 돈 경우에만 남긴다)
        inSpec: id ? Boolean(st) : null, result: (id && resultById.get(id)) || (id && st && run && !runsIn(mode, run.mode) ? 'skipped' : ''),
      };
    });
    const guide = wb.SheetNames[1] ? XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[1]], { header: 1, defval: '' }).slice(1).map((g) => [str(g[0]), str(g[1])]).filter((g) => g[0]) : [];
    casesCache.data = {
      file: path.basename(CASES_FILE), updatedAt: mtime(CASES_FILE), cases, guide, run,
      sync: {
        specCount: spec.length, mapped: cases.filter((c) => c.inSpec).length,
        specOnly: spec.filter((t) => !seen.has(t.id)).map((t) => `${t.id}) ${t.title}`),
        xlsxOnly: cases.filter((c) => c.inSpec === false).map((c) => `No.${c.no} · 스펙 ID ${c.specId}`),
      },
    };
    casesCache.key = key;
    return casesCache.data;
  } catch (e) {
    return { error: `테스트 케이스를 읽지 못했습니다: ${e.message.split('\n')[0]}` };
  }
};

const RISK_RANK = { High: 3, Medium: 2, Low: 1, Informational: 0 };
const zapSummary = () => {
  const file = path.join(RESULTS_DIR, 'zap-report.json');
  const mt = mtime(file);
  if (!mt) return null;
  if (summaryCache.zap && summaryCache.zapMtime === mt) return summaryCache.zap;
  try {
    const z = JSON.parse(fs.readFileSync(file, 'utf8'));
    const hosts = new Set();
    (z.alerts || []).forEach((a) => (a.urls || []).slice(0, 3).forEach((u) => { try { hosts.add(new URL(u).host); } catch (e) { /* 무시 */ } }));
    summaryCache.zap = {
      generatedAt: z.generatedAt, zapVersion: z.zapVersion, activeScan: Boolean(z.activeScan),
      summary: { High: 0, Medium: 0, Low: 0, Informational: 0, ...(z.summary || {}) },
      // 위험도별 경보 "종류" 수. summary 는 발견 위치 수라 같은 항목이 화면마다 잡히면 크게 부풀어 보인다
      kinds: (z.alerts || []).reduce((m, a) => { if (a.risk in m) m[a.risk] += 1; return m; }, { High: 0, Medium: 0, Low: 0, Informational: 0 }),
      hosts: [...hosts].slice(0, 3),
      alerts: (z.alerts || [])
        .map((a) => ({ risk: a.risk, name: a.name, count: a.count || (a.urls || []).length }))
        .sort((a, b) => (RISK_RANK[b.risk] - RISK_RANK[a.risk]) || (b.count - a.count))
        .slice(0, 40),
    };
    summaryCache.zapMtime = mt;
    return summaryCache.zap;
  } catch (e) {
    return { error: e.message };
  }
};

const listFiles = (dir, test) => {
  try {
    return fs.readdirSync(dir).filter(test).map((name) => {
      const st = fs.statSync(path.join(dir, name));
      return { name, mtime: st.mtimeMs, size: st.size };
    }).sort((a, b) => b.mtime - a.mtime);
  } catch (e) { return []; }
};

const reportList = () => {
  const e2eFiles = listFiles(REPORT_DIR, (n) => /^테스트결과보고서_.+\.(html|xlsx)$/.test(n));
  const byStem = new Map();
  e2eFiles.forEach((f) => {
    const stem = f.name.replace(/\.(html|xlsx)$/, '');
    const row = byStem.get(stem) || { stem, mtime: f.mtime };
    row[f.name.endsWith('.html') ? 'html' : 'xlsx'] = f.name;
    row.mtime = Math.max(row.mtime, f.mtime);
    byStem.set(stem, row);
  });
  return {
    e2e: [...byStem.values()].sort((a, b) => b.mtime - a.mtime).slice(0, 300),
    zap: listFiles(RESULTS_DIR, (n) => /^OWASP_ZAP_.+\.html$/.test(n)).slice(0, 300),
    zapRaw: fs.existsSync(path.join(RESULTS_DIR, 'zap-report.html')),
  };
};

// 최근 실행 영상 (녹화 옵션을 켠 실행만 남는다). 어느 작업(E2E · 취약점 점검)이 남긴 영상인지 함께 적어 둔다.
const VIDEO_MARK = path.join(RESULTS_DIR, 'video-source.json');
const latestVideo = () => listFiles(VIDEO_DIR, (n) => /\.mp4$/.test(n))[0] || null;
function markVideo(j) {
  if (!j.video) return;
  const f = latestVideo();
  if (!f || f.mtime < j.startedAt) return; // 이번 실행에서 만든 영상이 아님
  try { fs.mkdirSync(RESULTS_DIR, { recursive: true }); fs.writeFileSync(VIDEO_MARK, JSON.stringify({ name: f.name, mtime: f.mtime, kind: j.kind, label: j.label })); } catch (e) { /* 기록 실패는 무시 */ }
}
const videoInfo = () => {
  const f = latestVideo();
  if (!f) return null;
  let mark = {}; try { mark = JSON.parse(fs.readFileSync(VIDEO_MARK, 'utf8')) || {}; } catch (e) { /* 표시 없음 */ }
  const mine = mark.name === f.name && mark.mtime === f.mtime;
  return { name: f.name, mtime: f.mtime, size: f.size, kind: mine ? mark.kind : 'e2e', label: mine ? mark.label : '' };
};

// 수집 메시지 수(numberOfMessages)는 ZAP 이 기록 전체를 읽어서 세므로 DB 가 커지면 수십 초가 걸린다.
// 화면이 10초마다 물으면 ZAP 안에 조회가 쌓여(요청을 끊어도 ZAP 쪽 조회는 계속 돈다) 경보 조회·passive scan 까지
// 막힌다 (2026-12-01 Active 점검: 조회 160건이 쌓여 보고서 생성이 시간 초과로 실패).
// → 한 번에 하나만, 끝난 뒤 1분이 지나야 다시 묻고, 그 사이에는 마지막 값을 돌려준다.
const zapCount = { value: null, at: 0, busy: false };
const refreshZapCount = () => {
  if (zapCount.busy || Date.now() - zapCount.at < 60000) return;
  zapCount.busy = true;
  fetch(`${ZAP_API}/JSON/core/view/numberOfMessages/?apikey=${encodeURIComponent(ZAP_KEY)}`, { signal: AbortSignal.timeout(600000) })
    .then((r) => r.json())
    .then((n) => { zapCount.value = Number(n.numberOfMessages) || 0; })
    .catch(() => { /* 다음 차례에 다시 묻는다 */ })
    .finally(() => { zapCount.busy = false; zapCount.at = Date.now(); });
};
const zapDaemon = async () => {
  try {
    const q = `?apikey=${encodeURIComponent(ZAP_KEY)}`;
    const v = await (await fetch(`${ZAP_API}/JSON/core/view/version/${q}`, { signal: AbortSignal.timeout(1500) })).json();
    refreshZapCount();
    return { up: true, version: v.version, messages: zapCount.value };
  } catch (e) {
    zapCount.value = null;
    return { up: false };
  }
};

// ── HTTP ─────────────────────────────────────────────────────────────
const ALLOWED_HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);
const ALLOWED_ORIGINS = new Set([`http://127.0.0.1:${PORT}`, `http://localhost:${PORT}`]);
if (PUBLIC_ORIGIN) {
  ALLOWED_HOSTS.add(new URL(PUBLIC_ORIGIN).host);
  ALLOWED_ORIGINS.add(PUBLIC_ORIGIN);
}

// ── 로그인 (비밀번호가 설정된 경우에만) ──────────────────────────────
const SESSION_MS = 12 * 3600 * 1000;
const COOKIE = 'qc_session';
const sessions = new Map(); // token → 만료 시각
const loginFails = { count: 0, lockedUntil: 0 };

const sha = (v) => crypto.createHash('sha256').update(String(v)).digest();
const passwordOk = (pw) => crypto.timingSafeEqual(sha(pw), sha(PASSWORD));
const sessionToken = (req) => {
  const m = /(?:^|;\s*)qc_session=([a-f0-9]{64})/.exec(req.headers.cookie || '');
  return m ? m[1] : '';
};
const loggedIn = (req) => {
  if (!AUTH) return true;
  const t = sessionToken(req);
  const exp = sessions.get(t);
  if (!exp) return false;
  if (exp < Date.now()) { sessions.delete(t); return false; }
  return true;
};
const cookieHeader = (req, token, maxAgeSec) => {
  const secure = req.headers['x-forwarded-proto'] === 'https';
  return `${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=${BASE || ''}/; Max-Age=${maxAgeSec}${secure ? '; Secure' : ''}`;
};

const LOGIN_PAGE = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>품질 점검 콘솔 로그인</title><link rel="icon" href="assets/mark.png"><style>
:root{--bg:#eef3f9;--surface:#fff;--ink:#14202e;--muted:#5a6b7d;--line:#d6e0ea;--accent:#1565c0;--accent2:#3d9be9;--ng:#d03a3a}
@media (prefers-color-scheme:dark){:root{--bg:#0c131b;--surface:#151e29;--ink:#e5ebf1;--muted:#9aa7b4;--line:#263340;--accent:#4a9df0;--accent2:#7fc0ff;--ng:#f07070;color-scheme:dark}}
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:16px;color:var(--ink);font:14px/1.5 "Pretendard","Segoe UI","Malgun Gothic",system-ui,sans-serif;
background:radial-gradient(900px 480px at 50% -10%,color-mix(in srgb,var(--accent2) 22%,transparent),transparent 70%),var(--bg)}
form{width:min(360px,100%);background:var(--surface);border:1px solid var(--line);border-radius:14px;padding:28px 26px;display:flex;flex-direction:column;gap:12px;box-shadow:0 18px 50px -24px rgba(13,60,120,.45)}
.logo{align-self:center;background:#fff;border-radius:10px;padding:8px 14px;margin-bottom:4px}.logo img{display:block;height:34px;width:auto}
h1{font-size:18px;margin:0;text-align:center;letter-spacing:-.01em}p{margin:0 0 4px;color:var(--muted);font-size:12.5px;text-align:center}
input{font:inherit;color:inherit;padding:10px 12px;border:1px solid var(--line);border-radius:8px;background:var(--surface)}
input:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
button{font:inherit;font-weight:700;padding:11px;border:0;border-radius:8px;background:linear-gradient(135deg,#0d4ea6,#2f8fe3);color:#fff;cursor:pointer}
button:hover{filter:brightness(1.07)}
#msg{color:var(--ng);font-size:12.5px;min-height:1.4em;text-align:center}</style></head><body>
<form id="f"><div class="logo"><img src="assets/logo.png" alt="TACHYON"></div><h1>품질 점검 콘솔</h1><p>테스트와 취약점 점검을 실행할 수 있는 화면입니다. 접속 비밀번호를 입력하세요.</p>
<label for="pw" style="font-size:12px;font-weight:600;color:var(--muted)">비밀번호</label>
<input id="pw" type="password" autocomplete="current-password" autofocus required>
<button type="submit">들어가기</button><div id="msg" role="alert"></div></form>
<script>document.getElementById('f').addEventListener('submit',async(e)=>{e.preventDefault();const m=document.getElementById('msg');m.textContent='';
try{const r=await fetch('api/login',{method:'POST',headers:{'Content-Type':'application/json','X-Console':'1'},body:JSON.stringify({password:document.getElementById('pw').value})});
const d=await r.json().catch(()=>({}));if(r.ok){location.reload();}else{m.textContent=d.error||'로그인하지 못했습니다';}}catch(err){m.textContent='서버에 연결하지 못했습니다';}});</script></body></html>`;

const send = (res, status, body, headers = {}) => {
  const data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': typeof body === 'string' || Buffer.isBuffer(body) ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8',
    'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers,
  });
  res.end(data);
};

// ── 인증 문서 (CC · GS) ──────────────────────────────────────────────
// 올린 문서 이름: 폴더 구분자를 떼고 docx 만 받는다
const certSafeName = (raw) => path.basename(String(raw || '')).replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').trim();
const certDocName = (raw) => {
  const name = certSafeName(raw);
  if (!/\.docx$/i.test(name) || name.startsWith('~$') || name.startsWith('.')) throw new Error('docx 문서를 고르세요');
  if (!fs.existsSync(path.join(CERT_DOC_DIR, name))) throw new Error(`문서를 찾을 수 없습니다: ${name}`);
  return name;
};
// CC 인증 제출 문서 현황: scripts/cert-checklist.cc.json 의 목록을 docs/cert 의 문서와 맞춰 본다
// state — have: 콘솔(docs/cert)에 있음 · held: 콘솔 밖에 보관(목록에 적힌 위치) · need: 앞으로 필요
const CERT_CHECKLIST_FILE = path.join(__dirname, 'cert-checklist.cc.json');
const certChecklist = (docs) => {
  let def; try { def = JSON.parse(fs.readFileSync(CERT_CHECKLIST_FILE, 'utf8')); } catch (e) { return null; }
  const items = (def.items || []).map((it) => {
    let file = '';
    if (it.match) { try { const re = new RegExp(it.match); const hit = docs.find((d) => re.test(d.name)); if (hit) file = hit.name; } catch (e) { /* 잘못된 패턴은 없는 것으로 본다 */ } }
    return { group: it.group || '', sar: it.sar || '', name: it.name || '', cite: it.cite || '', note: it.note || '', state: file ? 'have' : it.held ? 'held' : 'need', file, held: file ? '' : (it.held || '') };
  });
  const count = (st) => items.filter((x) => x.state === st).length;
  return { title: def.title || '', basis: def.basis || '', updated: def.updated || '', items, have: count('have'), held: count('held'), need: count('need') };
};
const certState = () => {
  const scans = MODES.map((mode) => {
    const f = path.join(CERT_SCAN_DIR, `scan-${mode}.json`);
    if (!fs.existsSync(f)) return { mode, exists: false };
    try { const s = JSON.parse(fs.readFileSync(f, 'utf8')); return { mode, exists: true, collectedAt: s.collectedAt, screens: (s.screens || []).length, note: s.source || '' }; } catch (e) { return { mode, exists: false }; }
  });
  const docs = listFiles(CERT_DOC_DIR, (n) => /\.docx$/i.test(n) && !n.startsWith('~$') && !n.startsWith('.'));
  const out = listFiles(CERT_OUT_DIR, (n) => /\.(docx|html|json)$/i.test(n) && !n.startsWith('.'));
  const reviews = out.filter((f) => /__검토_.+\.json$/.test(f.name)).slice(0, 40).map((f) => {
    try { const r = JSON.parse(fs.readFileSync(path.join(CERT_OUT_DIR, f.name), 'utf8')); return { name: f.name, html: f.name.replace(/\.json$/, '.html'), doc: r.doc, mode: r.mode, type: r.type, createdAt: r.createdAt, stats: r.stats }; } catch (e) { return null; }
  }).filter(Boolean);
  const notesFile = out.find((f) => f.name === certReq.NOTES_NAME);
  const kindOf = (n) => (n === certAi.SUMMARY_NAME ? '정리 문서' : n === certReq.NOTES_NAME ? '확인사항 정리' : /__검토_AI_/.test(n) ? '본문 검토서' : /__검토_/.test(n) ? '검토서' : /_수정본_/.test(n) ? '수정본' : /_수정내역_/.test(n) ? '수정 내역' : /_초안_/.test(n) ? '초안' : '기타');
  const outputs = out.filter((f) => !f.name.endsWith('.json')).slice(0, 200).map((f) => ({ ...f, kind: kindOf(f.name) }));
  return { scans, docs, reviews, outputs, requests: certReq.list().slice(0, 100), requestMax: certReq.TEXT_MAX, notes: notesFile ? { name: notesFile.name, mtime: notesFile.mtime } : null, types: CERT_TYPES,
    // 수정 중인 문서 목록에 함께 보여 줄 별첨 등 docx 가 아닌 파일 (원본 그대로만 열 수 있다)
    attach: listFiles(CERT_DOC_DIR, (n) => !/\.docx$/i.test(n) && !!CERT_ORIG_TYPES[((n.match(/\.([a-z0-9]+)$/i) || [])[1] || '').toLowerCase()] && !n.startsWith('~$') && !n.startsWith('.')),
    checklist: certChecklist(listFiles(CERT_DOC_DIR, (n) => !n.startsWith('~$') && !n.startsWith('.'))), ai: certAi.aiStatus(), summary: out.some((f) => f.name === certAi.SUMMARY_NAME) ? certAi.SUMMARY_NAME : '' };
};
const certReview = (rawName) => {
  const name = path.basename(String(rawName || ''));
  const file = path.join(CERT_OUT_DIR, name);
  if (!/__검토_.+\.json$/.test(name) || !fs.existsSync(file)) return null;
  const r = JSON.parse(fs.readFileSync(file, 'utf8'));
  return { name, doc: r.doc, mode: r.mode, type: r.type, scanAt: r.scanAt, createdAt: r.createdAt, stats: r.stats, suggestions: r.suggestions, missing: (r.missing || []).slice(0, 300), unknown: (r.unknown || []).slice(0, 300),
    engine: r.engine || 'scan', model: r.model || '', refs: r.refs || [], notes: (r.notes || []).slice(0, 500), warnings: r.warnings || [] };
};
const serveCertFile = (res, rawName) => {
  const name = path.basename(decodeURIComponent(rawName));
  const file = path.join(CERT_OUT_DIR, name);
  if (!/\.(html|docx)$/i.test(name) || name.startsWith('.') || !fs.existsSync(file)) return send(res, 404, '파일이 없습니다');
  const isHtml = /\.html$/i.test(name);
  res.writeHead(200, {
    'Content-Type': isHtml ? 'text/html; charset=utf-8' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
    // 검토서 · 수정 내역에는 문서에서 옮긴 글자가 들어 있다 → 스크립트 없이 격리해서 보여 준다
    ...(isHtml ? { 'Content-Security-Policy': "sandbox; default-src 'none'; style-src 'unsafe-inline'" }
      : { 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}` }),
  });
  return fs.createReadStream(file).pipe(res);
};
// 수정 중인 문서(docs/cert) 열람: view 면 본문 글자 · 표를 옮긴 HTML, 아니면 docx 그대로 내려 준다
const certView = require('./cert-view.cjs');
const serveCertDoc = (res, rawName, view) => {
  let name;
  try { name = certDocName(decodeURIComponent(rawName)); } catch (e) { return send(res, 404, '파일이 없습니다'); }
  const file = path.join(CERT_DOC_DIR, name);
  if (!view) {
    res.writeHead(200, { 'Content-Type': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}` });
    return fs.createReadStream(file).pipe(res);
  }
  let html;
  try { html = certView.renderDocx(file, `../img/${encodeURIComponent(name)}/`); } catch (e) { return send(res, 500, `문서를 열 수 없습니다: ${e.message}`); }
  // 문서에서 옮긴 글자와 그림만 들어 있다 → 스크립트 · 폼 · 외부 자원은 막고, 그림은 이 콘솔에서만 받는다
  // (그림 요청에 로그인 쿠키가 실려야 해서 sandbox 는 쓰지 않는다)
  return send(res, 200, html, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'" });
};
// 제출 문서 현황의 파일명: docs/cert 에 있는 지금 파일을 원본 그대로 준다 (docx · 별첨 pdf/xlsx/pptx 등). pdf 는 브라우저에서 바로 연다
const CERT_ORIG_TYPES = { docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', doc: 'application/msword', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', xls: 'application/vnd.ms-excel', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', ppt: 'application/vnd.ms-powerpoint', pdf: 'application/pdf', hwp: 'application/x-hwp', hwpx: 'application/hwp+zip' };
const serveCertOrig = (res, rawName) => {
  let name; try { name = path.basename(decodeURIComponent(rawName)); } catch (e) { return send(res, 404, '파일이 없습니다'); }
  const ext = (name.match(/\.([a-z0-9]+)$/i) || [])[1]; const type = ext && CERT_ORIG_TYPES[ext.toLowerCase()];
  const file = path.join(CERT_DOC_DIR, name);
  if (!type || name.startsWith('~$') || name.startsWith('.') || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, '파일이 없습니다');
  res.writeHead(200, { 'Content-Type': type, 'Content-Length': fs.statSync(file).size, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': `${ext.toLowerCase() === 'pdf' ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(name)}` });
  return fs.createReadStream(file).pipe(res);
};
// 수정 중인 문서 전부를 zip 하나로: docx 는 이미 압축돼 있어 그대로 담는다(무압축 저장). 파일을 하나씩 읽어 흘려보낸다
const zipCrcTable = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const zipCrc = (buf) => { let c = 0xFFFFFFFF; for (let i = 0; i < buf.length; i++) c = zipCrcTable[(c ^ buf[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
const zipDosTime = (ms) => { const d = new Date(ms); return { time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date: ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() }; };
const serveCertDocZip = async (res) => {
  // docx 와 함께 별첨(pdf · xlsx · pptx 등)도 담는다
  const docs = listFiles(CERT_DOC_DIR, (n) => !!CERT_ORIG_TYPES[((n.match(/\.([a-z0-9]+)$/i) || [])[1] || '').toLowerCase()] && !n.startsWith('~$') && !n.startsWith('.')).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  if (!docs.length) return send(res, 404, '올린 문서가 없습니다');
  if (docs.reduce((n, d) => n + d.size, 0) > 0xF0000000 || docs.length > 60000) return send(res, 413, '문서가 너무 커서 한 번에 묶을 수 없습니다');
  const pad = (n) => String(n).padStart(2, '0'); const now = new Date();
  const zipName = `CC인증문서_수정본_${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}.zip`;
  res.writeHead(200, { 'Content-Type': 'application/zip', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(zipName)}` });
  const write = (buf) => new Promise((resolve, reject) => { if (res.destroyed) return reject(new Error('연결이 끊겼습니다')); if (res.write(buf)) resolve(); else res.once('drain', resolve); });
  const central = []; let offset = 0;
  try {
    for (const d of docs) {
      const data = await fs.promises.readFile(path.join(CERT_DOC_DIR, d.name));
      const name = Buffer.from(d.name, 'utf8'); const crc = zipCrc(data); const t = zipDosTime(d.mtime);
      const lh = Buffer.alloc(30);
      lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(0, 8); lh.writeUInt16LE(t.time, 10); lh.writeUInt16LE(t.date, 12);
      lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(name.length, 26); lh.writeUInt16LE(0, 28);
      const ch = Buffer.alloc(46);
      ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(0, 10); ch.writeUInt16LE(t.time, 12); ch.writeUInt16LE(t.date, 14);
      ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(offset, 42);
      central.push(ch, name);
      await write(lh); await write(name); await write(data);
      offset += 30 + name.length + data.length;
    }
    const cd = Buffer.concat(central); const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(docs.length, 8); end.writeUInt16LE(docs.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
    await write(cd); res.end(end);
  } catch (e) { res.destroy(); } // 머리글을 이미 보냈으므로 중간에 실패하면 연결을 끊어 받는 쪽이 깨진 파일임을 알게 한다
};
// 문서 안의 그림 하나: /files/cert-doc/img/<문서>/<그림 파일>
const serveCertDocImage = async (res, rest) => {
  const cut = rest.lastIndexOf('/');
  let name;
  try { name = certDocName(decodeURIComponent(rest.slice(0, cut))); } catch (e) { return send(res, 404, '파일이 없습니다'); }
  try {
    const img = await certView.readImage(path.join(CERT_DOC_DIR, name), decodeURIComponent(rest.slice(cut + 1)));
    return send(res, 200, img.data, { 'Content-Type': img.type, 'Cache-Control': 'private, max-age=3600' });
  } catch (e) { return send(res, 404, '그림이 없습니다'); }
};
// 문서 올리기: 파일을 조각으로 나눠 보낸다 (앞단 nginx 의 본문 크기 제한 기본 1MB 에 걸리지 않게).
// 조각을 임시 파일에 차례로 이어 붙이고, 마지막 조각에서 docx(zip) 인지 확인한 뒤 옮긴다.
const CERT_PART_MAX = 4 * 1024 * 1024;
const receiveCertDoc = (req, q) => new Promise((resolve, reject) => {
  const name = certSafeName(q.get('name'));
  const id = String(q.get('id') || '');
  const offset = Number(q.get('offset'));
  const last = q.get('last') === '1';
  const bad = (msg) => { reject(new Error(msg)); req.resume(); };
  if (!/\.docx$/i.test(name) || name.startsWith('~$') || name.startsWith('.') || name.length > 150) return bad('docx 파일만 올릴 수 있습니다');
  if (!/^[a-f0-9]{16}$/.test(id) || !Number.isSafeInteger(offset) || offset < 0) return bad('올리기 요청 형식이 맞지 않습니다');
  fs.mkdirSync(CERT_DOC_DIR, { recursive: true });
  const tmp = path.join(CERT_DOC_DIR, `.upload-${id}`);
  if (offset === 0) {
    // 끊긴 올리기가 남긴 임시 파일(1시간 지난 것)을 치운다
    for (const f of fs.readdirSync(CERT_DOC_DIR)) {
      if (!/^\.upload-[a-f0-9]+$/.test(f)) continue;
      const full = path.join(CERT_DOC_DIR, f);
      try { if (Date.now() - fs.statSync(full).mtimeMs > 3600e3) fs.unlinkSync(full); } catch (e) { /* 무시 */ }
    }
  }
  const have = offset === 0 ? 0 : (fs.existsSync(tmp) ? fs.statSync(tmp).size : -1);
  if (have !== offset) return bad('올리기가 중간에 끊겼습니다. 다시 올려 주세요');
  const chunks = []; let size = 0; let failed = false;
  const fail = (err) => { if (failed) return; failed = true; fs.unlink(tmp, () => {}); reject(err); };
  req.on('data', (c) => {
    if (failed) return;
    size += c.length;
    if (size > CERT_PART_MAX || offset + size > CERT_UPLOAD_MAX) { fail(new Error('파일이 너무 큽니다 (최대 300MB)')); req.destroy(); return; }
    chunks.push(c);
  });
  req.on('error', fail);
  req.on('end', () => {
    if (failed) return;
    try {
      const buf = Buffer.concat(chunks);
      if (offset === 0) {
        if (buf.length < 4 || buf.readUInt32LE(0) !== 0x04034b50) throw new Error('Word 문서(docx)가 아닙니다');
        fs.writeFileSync(tmp, buf);
      } else fs.appendFileSync(tmp, buf);
      const total = offset + buf.length;
      if (!last) return resolve({ name, received: total, done: false });
      fs.renameSync(tmp, path.join(CERT_DOC_DIR, name));
      return resolve({ name, size: total, done: true });
    } catch (e) { return fail(e); }
  });
});

const readBody = (req) => new Promise((resolve, reject) => {
  let size = 0; const chunks = [];
  req.on('data', (c) => { size += c.length; if (size > 20000) { reject(new Error('요청이 너무 큽니다')); req.destroy(); } else chunks.push(c); });
  req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch (e) { reject(new Error('JSON 형식이 아닙니다')); } });
  req.on('error', reject);
});

const serveFile = (res, dir, rawName) => {
  const name = path.basename(decodeURIComponent(rawName)); // 하위 경로·상위 경로 차단
  const file = path.join(dir, name);
  if (!/\.(html|xlsx)$/.test(name) || !fs.existsSync(file)) return send(res, 404, '파일이 없습니다');
  const isHtml = name.endsWith('.html');
  res.writeHead(200, {
    'Content-Type': isHtml ? 'text/html; charset=utf-8' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
    // 보고서 안의 스크립트는 별도 출처로 격리 → 콘솔 API 를 호출할 수 없다
    ...(isHtml ? { 'Content-Security-Policy': 'sandbox allow-scripts allow-popups allow-modals allow-downloads' }
      : { 'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}` }),
  });
  fs.createReadStream(file).pipe(res);
};

// 영상은 크기가 커서 구간 요청(Range)을 받아야 재생 위치를 옮길 수 있다
const serveVideo = (req, res, rawName) => {
  const name = path.basename(decodeURIComponent(rawName));
  const file = path.join(VIDEO_DIR, name);
  if (!/\.mp4$/.test(name) || !fs.existsSync(file)) return send(res, 404, '파일이 없습니다');
  const size = fs.statSync(file).size;
  const head = { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || ''));
  if (m && (m[1] || m[2])) {
    let start = m[1] ? Number(m[1]) : Math.max(size - Number(m[2]), 0);
    let end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    if (start >= size || start > end) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); return res.end(); }
    res.writeHead(206, { ...head, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1 });
    return fs.createReadStream(file, { start, end }).pipe(res);
  }
  res.writeHead(200, { ...head, 'Content-Length': size });
  return fs.createReadStream(file).pipe(res);
};

const server = http.createServer(async (req, res) => {
  try {
    if (!ALLOWED_HOSTS.has(req.headers.host)) return send(res, 403, '허용되지 않은 호스트');
    const url = new URL(req.url, `http://${req.headers.host}`);
    let p = url.pathname;
    // 프록시가 접두사를 떼지 않고 넘긴 경우(/testauto/api/…)도 받는다
    if (BASE && p === BASE) { res.writeHead(301, { Location: `${BASE}/` }); return res.end(); }
    if (BASE && p.startsWith(`${BASE}/`)) p = p.slice(BASE.length);

    // 로고 이미지 (로그인 화면에서도 쓴다)
    if (req.method === 'GET' && (p === '/assets/logo.png' || p === '/assets/mark.png')) {
      const img = path.join(__dirname, 'console', path.basename(p));
      if (!fs.existsSync(img)) return send(res, 404, '파일이 없습니다');
      return send(res, 200, fs.readFileSync(img), { 'Content-Type': 'image/png', 'Cache-Control': 'max-age=3600' });
    }

    // 로그인하지 않은 요청은 로그인 화면과 로그인 API 만 받는다
    if (!loggedIn(req)) {
      if (req.method === 'GET' && (p === '/' || p === '/index.html')) {
        return send(res, 200, LOGIN_PAGE, {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Security-Policy': "default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src 'self'; frame-ancestors 'none'",
        });
      }
      if (!(req.method === 'POST' && p === '/api/login')) return send(res, 401, { error: '로그인이 필요합니다' });
    }

    if (req.method === 'GET') {
      if (p === '/' || p === '/index.html') {
        return send(res, 200, fs.readFileSync(PAGE), {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Security-Policy': "default-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'",
        });
      }
      if (p === '/api/state') {
        return send(res, 200, {
          job: jobView(job), history, defaults: specDefaults(), auth: AUTH,
          e2e: e2eSummary(), zap: zapSummary(), reports: reportList(), video: videoInfo(), targets: targetsView(),
          options: { modes: MODES, langs: LANGS, browsers: browserOptions(), policies: ZAP_POLICIES },
        });
      }
      if (p === '/api/log') {
        if (!job) return send(res, 200, { from: 0, next: 0, lines: [] });
        const from = Math.max(Number(url.searchParams.get('from')) || 0, job.base);
        const lines = job.lines.slice(from - job.base, from - job.base + 800);
        return send(res, 200, { id: job.id, from, next: from + lines.length, lines });
      }
      if (p === '/api/live.jpg') {
        // 실행 중인 브라우저의 최신 화면 한 장. 아직 없으면 204 (화면에서 잠시 뒤 다시 요청)
        const running = job && job.live && (job.state === 'running' || job.state === 'stopping');
        const f = running ? liveView.watch() : null;
        if (!f) { res.writeHead(204, { 'Cache-Control': 'no-store' }); return res.end(); }
        res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': f.jpeg.length, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
        return res.end(f.jpeg);
      }
      if (p === '/api/zap-daemon') return send(res, 200, await zapDaemon());
      if (p === '/api/cases') return send(res, 200, casesData());
      if (p === '/api/cert') return send(res, 200, certState());
      if (p === '/api/cert/review') { const r = certReview(url.searchParams.get('name')); return r ? send(res, 200, r) : send(res, 404, { error: '검토 결과를 찾을 수 없습니다' }); }
      if (p === '/files/cert-doc-zip') return serveCertDocZip(res);
      if (p.startsWith('/files/cert-doc/img/')) return serveCertDocImage(res, p.slice('/files/cert-doc/img/'.length));
      if (p.startsWith('/files/cert-doc/orig/')) return serveCertOrig(res, p.slice('/files/cert-doc/orig/'.length));
      if (p.startsWith('/files/cert-doc/view/')) return serveCertDoc(res, p.slice('/files/cert-doc/view/'.length), true);
      if (p.startsWith('/files/cert-doc/')) return serveCertDoc(res, p.slice('/files/cert-doc/'.length), false);
      if (p.startsWith('/files/cert/')) return serveCertFile(res, p.slice('/files/cert/'.length));
      if (p === '/files/cases.xlsx') {
        if (!fs.existsSync(CASES_FILE)) return send(res, 404, '파일이 없습니다');
        res.writeHead(200, {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
          'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(path.basename(CASES_FILE))}`,
        });
        return fs.createReadStream(CASES_FILE).pipe(res);
      }
      if (p.startsWith('/files/video/')) return serveVideo(req, res, p.slice('/files/video/'.length));
      if (p.startsWith('/files/e2e/')) return serveFile(res, REPORT_DIR, p.slice('/files/e2e/'.length));
      if (p.startsWith('/files/zap/')) return serveFile(res, RESULTS_DIR, p.slice('/files/zap/'.length));
      return send(res, 404, '없는 주소');
    }

    if (req.method === 'POST') {
      const origin = req.headers.origin;
      const okOrigin = !origin || ALLOWED_ORIGINS.has(origin);
      const okType = String(req.headers['content-type'] || '').startsWith('application/json');
      // 인증 문서 올리기만 파일 본문(octet-stream)을 받는다. 출처 · 전용 헤더 검사는 다른 요청과 같다.
      if (p === '/api/cert/upload') {
        if (!okOrigin || req.headers['x-console'] !== '1' || !String(req.headers['content-type'] || '').startsWith('application/octet-stream')) return send(res, 403, { error: '이 화면에서 보낸 요청이 아닙니다' });
        if (job && (job.state === 'running' || job.state === 'stopping') && job.kind === 'cert') return send(res, 409, { error: '인증 문서 작업이 끝난 뒤에 올려 주세요' });
        try { const up = await receiveCertDoc(req, url.searchParams); return send(res, 200, up.done ? { uploaded: up, cert: certState() } : { uploaded: up }); } catch (e) { return send(res, 400, { error: e.message }); }
      }
      if (!okOrigin || !okType || req.headers['x-console'] !== '1') return send(res, 403, { error: '이 화면에서 보낸 요청이 아닙니다' });

      if (p === '/api/login') {
        if (!AUTH) return send(res, 200, { ok: true });
        if (loginFails.lockedUntil > Date.now()) {
          return send(res, 429, { error: `로그인 시도가 너무 많습니다. ${Math.ceil((loginFails.lockedUntil - Date.now()) / 60000)}분 뒤에 다시 시도하세요` });
        }
        let body;
        try { body = await readBody(req); } catch (e) { return send(res, 400, { error: e.message }); }
        if (!passwordOk(body.password || '')) {
          loginFails.count += 1;
          if (loginFails.count >= 5) { loginFails.count = 0; loginFails.lockedUntil = Date.now() + 10 * 60000; }
          return send(res, 401, { error: '비밀번호가 맞지 않습니다' });
        }
        loginFails.count = 0;
        const token = crypto.randomBytes(32).toString('hex');
        sessions.set(token, Date.now() + SESSION_MS);
        return send(res, 200, { ok: true }, { 'Set-Cookie': cookieHeader(req, token, SESSION_MS / 1000) });
      }
      if (p === '/api/logout') {
        sessions.delete(sessionToken(req));
        return send(res, 200, { ok: true }, { 'Set-Cookie': cookieHeader(req, 'x', 0) });
      }
      if (p === '/api/run') {
        if (job && (job.state === 'running' || job.state === 'stopping')) {
          return send(res, 409, { error: `이미 실행 중입니다: ${job.label}` });
        }
        let spec;
        try {
          const body = await readBody(req);
          // ZAP 이 꺼져 있으면 상태 조회·정지·보고서 재생성은 할 수 없다 → 스크립트 오류 대신 안내
          const needsZap = ['zapStatus', 'zapStopScan'].includes(body.action) || (body.action === 'zap' && body.scan === 'reportOnly');
          if (needsZap && !(await zapDaemon()).up) {
            return send(res, 400, { error: 'ZAP 이 꺼져 있습니다. 먼저 Passive 점검을 실행하면 ZAP 이 함께 켜집니다.' });
          }
          spec = buildJob(body);
        } catch (e) { return send(res, 400, { error: e.message }); }
        if (spec.live) { try { spec.livePort = await liveView.freePort(); } catch (e) { spec.livePort = 0; } }
        return send(res, 200, { job: jobView(startJob(spec)) });
      }
      if (p === '/api/targets') {
        try { saveTarget(await readBody(req)); } catch (e) { return send(res, 400, { error: e.message }); }
        return send(res, 200, { targets: targetsView() });
      }
      // 인증 문서 수정 요청: 목록 파일에 적어 두기만 한다
      if (p === '/api/cert/request') {
        try {
          const body = await readBody(req);
          certReq.add({ doc: body.doc ? certDocName(body.doc) : '', text: body.text });
        } catch (e) { return send(res, 400, { error: e.message }); }
        return send(res, 200, { cert: certState() });
      }
      if (p === '/api/cert/request/edit') {
        try {
          const body = await readBody(req);
          certReq.edit(body.id, { doc: body.doc ? certDocName(body.doc) : '', text: body.text });
        } catch (e) { return send(res, 400, { error: e.message }); }
        return send(res, 200, { cert: certState() });
      }
      if (p === '/api/cert/request/cancel') {
        try { certReq.cancel((await readBody(req)).id); } catch (e) { return send(res, 400, { error: e.message }); }
        return send(res, 200, { cert: certState() });
      }
      if (p === '/api/stop') return send(res, 200, { stopped: stopJob() });
      return send(res, 404, { error: '없는 주소' });
    }
    return send(res, 405, '지원하지 않는 메서드');
  } catch (e) {
    return send(res, 500, { error: e.message });
  }
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`✖ 포트 ${PORT} 가 이미 사용 중입니다. 콘솔이 이미 떠 있는지 확인하거나 --port 로 다른 포트를 지정하세요.`);
  } else {
    console.error(`✖ 콘솔 서버 오류: ${err.message}`);
  }
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  const url = `http://localhost:${PORT}`;
  console.log(`품질 점검 콘솔: ${url}  (종료: Ctrl+C)`);
  if (PUBLIC_ORIGIN) console.log(`외부 주소      : ${PUBLIC_ORIGIN}${BASE}/  (비밀번호 로그인 필요)`);
  if (OPEN && process.platform === 'win32') execFile('cmd', ['/c', 'start', '', url], () => {});
});

// 콘솔을 끄면 돌던 작업도 같이 끈다
const shutdown = () => { stopJob(); setTimeout(() => process.exit(0), 300); };
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
