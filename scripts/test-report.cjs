// =====================================================================
// E2E 자동화 테스트 결과 보고서 생성
//
// cypress run 이 끝나면 cypress.config.js 의 after:run 이벤트가 이 모듈을
// 호출해 자동으로 보고서를 만든다. 직접 다시 만들 수도 있다:
//
//   node scripts/test-report.cjs                      마지막 실행 결과로 생성
//   node scripts/test-report.cjs --cases <xlsx 경로>  테스트 케이스 엑셀 지정
//   node scripts/test-report.cjs --out <폴더>         저장 폴더 지정
//
// 입력 (cypress/results/):
//   run-results.json          after:run 이 저장한 실행 결과 (테스트별 성공/실패/소요시간/오류)
//   error-report.json         errorDetection.js 가 저장한 HTTP/JS/UI 오류
//   language-pack-report.json languagePack.js 가 저장한 언어팩 누락
//   docs/테스트 자동화 케이스_TTS_TTSC.xlsx (선택) — 비고의 "스펙 ID: N-M" 으로
//                             분류/화면/시나리오/우선순위를 결과에 붙인다
//
// 출력 (cypress/results/report/):
//   테스트결과보고서_<MODE>_<LANG>_<YYYYMMDD_HHmmss>.html   공유용 (단일 파일, 실패 스크린샷 포함)
//   테스트결과보고서_<MODE>_<LANG>_<YYYYMMDD_HHmmss>.xlsx   요약 / 테스트 결과 / 오류 감지 / 언어팩 누락
//   latest.html, latest.xlsx                              가장 최근 보고서 복사본
// =====================================================================
const fs = require('fs');
const path = require('path');
const XLSX = require('xlsx');
const XLSXStyle = require('xlsx-style');
// 순환 참조 주의: failure-triage.cjs 는 CLI 로 실행될 때만 이 모듈을 require 한다
const { triage, summarizeTriage } = require('./failure-triage.cjs');

const ROOT = path.resolve(__dirname, '..');
const RESULTS_DIR = path.join(ROOT, 'cypress/results');
const RUN_RESULTS = path.join(RESULTS_DIR, 'run-results.json');
const ERROR_REPORT = path.join(RESULTS_DIR, 'error-report.json');
const LANG_REPORT = path.join(RESULTS_DIR, 'language-pack-report.json');
const DEFAULT_CASES = path.join(ROOT, 'docs/테스트 자동화 케이스_TTS_TTSC.xlsx');
const DEFAULT_OUT = path.join(RESULTS_DIR, 'report');

// 스크린샷은 이 크기까지만 HTML 에 직접 넣는다 (보고서 파일이 너무 커지지 않도록)
const MAX_EMBED_BYTES = 1.5 * 1024 * 1024;

const readJson = (p, fallback) => {
  if (!fs.existsSync(p)) return fallback;
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return fallback; }
};

// 테스트 제목 "5-4) 매체 사용 ..." → 스펙 ID "5-4"
const specIdOf = (title) => {
  const m = /^\s*(\d+-\d+(?:\([A-Z]+\))?)\)/.exec(title || '');
  return m ? m[1] : '';
};

const fmtMs = (ms) => {
  const s = Math.round((ms || 0) / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h ? `${h}시간 ${m}분 ${sec}초` : m ? `${m}분 ${sec}초` : `${sec}초`;
};

const fmtDate = (iso) => {
  if (!iso) return '-';
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};

const stamp = (iso) => {
  const d = iso ? new Date(iso) : new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
};

const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const STATE_KO = { passed: '성공', failed: '실패', pending: '스킵', skipped: '미실행' };

// ── 테스트 케이스 엑셀 (선택) ─────────────────────────────────────────
// 비고 열의 "스펙 ID: N-M" 으로 행을 찾아 분류/화면/시나리오/우선순위를 붙인다.
const loadCases = (casesPath) => {
  const map = {};
  if (!casesPath || !fs.existsSync(casesPath)) return map;
  const wb = XLSX.readFile(casesPath);
  const ws = wb.Sheets[wb.SheetNames[0]];
  XLSX.utils.sheet_to_json(ws, { defval: '' }).forEach((row) => {
    const m = /스펙 ID:\s*([^\s\n]+)/.exec(String(row['비고'] || ''));
    if (!m) return;
    map[m[1]] = {
      no: row['No.'], category: row['분류'], screen: row['화면/메뉴'],
      scenario: row['테스트 시나리오'], priority: row['우선순위'],
    };
  });
  return map;
};

// ── 실행 결과 정규화 ──────────────────────────────────────────────────
// 오류 메시지에서 스택 트레이스("    at failWith (webpack:///…)", "    at tryCatcher (https://…/cypress_runner.js…)")
// 줄을 걷어낸다. 보고서·Teams 에는 사람이 읽을 메시지만 보이고,
// 코드 위치는 1차 분류가 원문(errorRaw)에서 뽑아 "위치" 로 따로 보여 준다.
const stripStack = (msg) => String(msg || '')
  .split('\n')
  .filter((line) => !/^\s*at\s+\S/.test(line))
  .join('\n')
  .replace(/\s+$/, '');

const normalize = (run, cases) => {
  const tests = [];
  (run.runs || []).forEach((r) => {
    const shots = r.screenshots || [];
    (r.tests || []).forEach((t) => {
      const titles = Array.isArray(t.title) ? t.title : [String(t.title)];
      const name = titles[titles.length - 1];
      const section = titles.length >= 2 ? titles[titles.length - 2] : '';
      const id = specIdOf(name);
      const idToken = id ? `${id})` : null;
      const screenshots = shots
        .filter((s) => s.path && (idToken ? s.path.includes(idToken) : s.path.includes(name)))
        .map((s) => s.path);
      tests.push({
        spec: r.spec && r.spec.relative, section, id, name,
        state: t.state, duration: t.duration || 0,
        error: stripStack(t.displayError),
        errorRaw: t.displayError || '',
        attempts: (t.attempts || []).length,
        screenshots,
        ...(cases[id] || {}),
      });
    });
  });
  return tests;
};

const summarize = (tests) => {
  const count = (st) => tests.filter((t) => t.state === st).length;
  const total = tests.length;
  const passed = count('passed');
  const failed = count('failed');
  const pending = count('pending');
  const skipped = count('skipped');
  const executed = passed + failed;
  return {
    total, passed, failed, pending, skipped, executed,
    passRate: executed ? Math.round((passed / executed) * 1000) / 10 : 0,
  };
};

const bySection = (tests) => {
  const order = [];
  const map = {};
  tests.forEach((t) => {
    if (!map[t.section]) { map[t.section] = []; order.push(t.section); }
    map[t.section].push(t);
  });
  return order.map((s) => ({ section: s, tests: map[s], ...summarize(map[s]) }));
};

// ── HTML ─────────────────────────────────────────────────────────────
const imgTag = (p) => {
  const abs = path.isAbsolute(p) ? p : path.join(ROOT, p);
  if (fs.existsSync(abs) && fs.statSync(abs).size <= MAX_EMBED_BYTES) {
    const b64 = fs.readFileSync(abs).toString('base64');
    return `<img src="data:image/png;base64,${b64}" alt="${esc(path.basename(p))}">`;
  }
  return `<a href="${esc('file:///' + abs.replace(/\\/g, '/'))}">${esc(path.basename(p))}</a>`;
};

const buildHtml = ({ meta, sum, sections, tests, errors, langIssues }) => {
  const failedTests = tests.filter((t) => t.state === 'failed');
  const skippedCount = sum.pending + sum.skipped;
  const errCount = errors.totalCount || 0;
  const langCount = (langIssues.issues || []).length;
  const verdict = sum.failed === 0 ? 'PASS' : 'FAIL';
  const verdictText = sum.failed === 0 ? '전체 통과' : `${sum.failed}건 실패`;
  const slowest = [...tests].filter((t) => t.state !== 'pending').sort((a, b) => b.duration - a.duration).slice(0, 5);

  // 도넛 차트 (SVG) — 성공/실패/스킵 비율
  const donut = (() => {
    const total = sum.total || 1;
    const r = 54; const c = 2 * Math.PI * r;
    const parts = [['#22a06b', sum.passed], ['#e5484d', sum.failed], ['#9aa4b2', skippedCount]];
    let offset = 0;
    const circles = parts.map(([color, n]) => {
      const len = (n / total) * c;
      const el = `<circle r="${r}" cx="70" cy="70" fill="none" stroke="${color}" stroke-width="16"
        stroke-dasharray="${len} ${c - len}" stroke-dashoffset="${-offset}" transform="rotate(-90 70 70)"/>`;
      offset += len;
      return el;
    }).join('');
    return `<svg viewBox="0 0 140 140" class="donut">${circles}
      <text x="70" y="66" text-anchor="middle" class="donut-v">${sum.passRate}%</text>
      <text x="70" y="84" text-anchor="middle" class="donut-l">성공률</text></svg>`;
  })();

  const sectionRows = sections.map((s) => {
    const st = s.failed ? 'ng' : (s.executed ? 'ok' : 'na');
    const icon = s.failed ? '✖' : (s.executed ? '✔' : '－');
    return `
    <tr>
      <td><span class="dot ${st}">${icon}</span>${esc(s.section)}</td>
      <td class="num">${s.total}</td>
      <td class="num ok">${s.passed}</td>
      <td class="num ${s.failed ? 'ng' : 'dim'}">${s.failed}</td>
      <td class="num dim">${s.pending + s.skipped}</td>
      <td class="num"><b>${s.passRate}%</b></td>
      <td class="barcell"><div class="bar"><span class="p" style="width:${s.executed ? (s.passed / s.executed) * 100 : 0}%"></span><span class="f" style="width:${s.executed ? (s.failed / s.executed) * 100 : 0}%"></span></div></td>
    </tr>`;
  }).join('');

  // 실패 1차 분류 요약 (실제 이슈 → 확인 필요 → 오탐 → 환경 순)
  const triageSummary = summarizeTriage(tests);
  const triageBar = triageSummary.length ? `
    <div class="triage-bar">${triageSummary.map((s) => `<span class="triage ${s.tone}">${esc(s.short)} <b>${s.count}</b></span>`).join('')}
      <span class="hint">규칙 기반 1차 분류입니다. 자세한 판정과 수정은 Claude Code 에서 <code>/analyze-failures</code></span></div>` : '';

  const failBlocks = failedTests.length ? failedTests.map((t, i) => {
    const tr = t.triage;
    return `
    <article class="fail">
      <header><span class="idx">${i + 1}</span><span class="tag">${esc(t.id || '-')}</span><strong>${esc(t.name)}</strong>
        ${tr ? `<span class="triage ${tr.tone}" title="확신 ${esc(tr.confidence)}">${esc(tr.label)}</span>` : ''}
        <span class="crumb">${esc(t.section)}${t.screen ? ' › ' + esc(t.screen) : ''}</span></header>
      ${tr ? `<div class="why"><div><b>근거</b> ${esc(tr.reason)}</div><div><b>다음 조치</b> ${esc(tr.nextStep)}</div>
        ${tr.location ? `<div><b>위치</b> <span class="mono">${esc(tr.location)}</span></div>` : ''}
        ${tr.relatedErrors.length ? `<div><b>같이 감지된 오류</b> ${tr.relatedErrors.map((e) => `<span class="pill type">${esc(e.type)}</span> ${esc(e.message.slice(0, 140))}`).join('<br>')}</div>` : ''}
      </div>` : ''}
      <pre>${esc(t.error)}</pre>
      ${t.screenshots.length ? `<div class="shots">${t.screenshots.map(imgTag).join('')}</div>` : ''}
    </article>`;
  }).join('') : '<div class="empty ok-bg">✔ 실패한 테스트가 없습니다.</div>';

  const testRows = tests.map((t) => `
    <tr class="st-${t.state}" data-state="${t.state}" data-text="${esc((t.id + ' ' + t.name + ' ' + (t.screen || '') + ' ' + (t.category || '')).toLowerCase())}">
      <td class="mono">${esc(t.id || '')}</td>
      <td>${esc(t.category || '')}</td>
      <td>${esc(t.screen || t.section)}</td>
      <td>${esc(t.name)}</td>
      <td><span class="pill ${t.state}">${STATE_KO[t.state] || t.state}</span></td>
      <td class="num mono">${(t.duration / 1000).toFixed(1)}s</td>
      <td class="err">${esc((t.error || '').split('\n')[0])}</td>
    </tr>`).join('');

  const errRows = ['http', 'uncaught', 'console', 'ui'].flatMap((type) => (errors[type] || []).map((e) => `
    <tr><td><span class="pill type">${esc(type)}</span></td><td>${esc(e.test)}</td><td class="err">${esc(e.message)}</td></tr>`)).join('');
  const langRows = (langIssues.issues || []).map((i) => `
    <tr><td>${esc(i.page)}</td><td class="err">${esc((i.offenders || []).join(', '))}</td></tr>`).join('');
  const slowRows = slowest.map((t) => `
    <li><span class="mono">${((t.duration) / 1000).toFixed(1)}s</span> <span class="tag">${esc(t.id || '-')}</span> ${esc(t.name)}</li>`).join('');

  return `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>E2E 테스트 결과 보고서 · ${esc(meta.mode)} · ${esc(fmtDate(meta.startedAt))}</title>
<style>
  :root{--navy:#1F4E78;--navy2:#2d6ea8;--ok:#22a06b;--ng:#e5484d;--dim:#9aa4b2;--bg:#f3f5f8;--card:#fff;--line:#e4e8ee;--txt:#1f2933;--sub:#5f6b7a}
  *{box-sizing:border-box} body{margin:0;background:var(--bg);color:var(--txt);font-family:"Segoe UI","Malgun Gothic","맑은 고딕",system-ui,sans-serif;font-size:14px;line-height:1.5}
  .hero{background:linear-gradient(120deg,var(--navy) 0%,var(--navy2) 70%,#3b8ac4 100%);color:#fff;padding:32px 0 28px}
  .wrap{max-width:1180px;margin:0 auto;padding:0 24px}
  .hero h1{margin:0;font-size:26px;font-weight:700;letter-spacing:-.3px;display:flex;align-items:center;gap:14px;flex-wrap:wrap}
  .verdict{display:inline-flex;align-items:center;gap:8px;padding:6px 16px;border-radius:999px;font-size:15px;font-weight:800;color:#fff;letter-spacing:.5px;box-shadow:0 2px 6px rgba(0,0,0,.2)}
  .verdict.PASS{background:var(--ok)} .verdict.FAIL{background:var(--ng)}
  .verdict small{font-weight:600;opacity:.95;letter-spacing:0}
  .meta{display:flex;flex-wrap:wrap;gap:8px 24px;margin-top:14px;font-size:13px;opacity:.95}
  .meta span b{font-weight:600;margin-left:4px}
  .grid{display:grid;grid-template-columns:260px 1fr;gap:18px;margin-top:-18px}
  .card{background:var(--card);border-radius:12px;box-shadow:0 2px 10px rgba(16,24,40,.06);padding:18px 20px}
  .donut{width:150px;height:150px;display:block;margin:0 auto}
  .donut-v{font-size:22px;font-weight:800;fill:var(--txt)} .donut-l{font-size:10px;fill:var(--sub)}
  .legend{display:flex;justify-content:center;gap:14px;font-size:12px;color:var(--sub);margin-top:4px}
  .legend i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:4px;vertical-align:-1px}
  .kpis{display:grid;grid-template-columns:repeat(5,1fr);gap:12px}
  .kpi{background:var(--card);border-radius:12px;padding:16px 18px;box-shadow:0 2px 10px rgba(16,24,40,.06);border-top:4px solid var(--navy)}
  .kpi small{color:var(--sub);font-size:12px} .kpi b{display:block;font-size:30px;font-weight:800;line-height:1.2;margin-top:2px}
  .kpi.ok{border-top-color:var(--ok)} .kpi.ok b{color:var(--ok)} .kpi.ng{border-top-color:var(--ng)} .kpi.ng b{color:var(--ng)}
  .kpi.dim{border-top-color:var(--dim)} .kpi.dim b{color:var(--dim)} .kpi.warn{border-top-color:#f0a020}
  .slow{margin-top:12px;font-size:12px;color:var(--sub)} .slow ul{margin:6px 0 0;padding-left:0;list-style:none} .slow li{padding:3px 0;border-top:1px dashed var(--line)}
  h2{font-size:17px;margin:34px 0 12px;display:flex;align-items:center;gap:10px}
  h2::before{content:"";width:5px;height:18px;background:var(--navy);border-radius:2px}
  h2 .count{font-size:12px;font-weight:600;color:var(--sub);background:#e9eef5;padding:2px 10px;border-radius:999px}
  table{width:100%;border-collapse:separate;border-spacing:0;background:var(--card);border-radius:12px;overflow:hidden;box-shadow:0 2px 10px rgba(16,24,40,.06);font-size:13px}
  th{background:#eef2f7;color:#344054;padding:10px 12px;text-align:left;font-weight:700;font-size:12px;letter-spacing:.2px;border-bottom:1px solid var(--line)}
  td{padding:9px 12px;border-bottom:1px solid var(--line);vertical-align:top} tr:last-child td{border-bottom:0} tbody tr:hover td{background:#f8fafc}
  td.num{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums} .ok{color:var(--ok)} .ng{color:var(--ng);font-weight:700} .dim{color:var(--dim)}
  .mono{font-family:Consolas,"Cascadia Mono",monospace;font-size:12px}
  .dot{display:inline-block;width:20px;height:20px;border-radius:50%;color:#fff;font-size:11px;line-height:20px;text-align:center;margin-right:8px}
  .dot.ok{background:var(--ok)} .dot.ng{background:var(--ng)} .dot.na{background:var(--dim)}
  .barcell{width:180px} .bar{display:flex;height:10px;border-radius:5px;overflow:hidden;background:#e9eef5} .bar .p{background:var(--ok)} .bar .f{background:var(--ng)}
  .pill{display:inline-block;padding:2px 10px;border-radius:999px;font-size:12px;font-weight:700;white-space:nowrap}
  .pill.passed{background:#e3f6ec;color:#15803d} .pill.failed{background:#fde8e8;color:#b91c1c} .pill.pending,.pill.skipped{background:#eef1f5;color:#6b7280} .pill.type{background:#e9eef5;color:var(--navy)}
  tr.st-failed td{background:#fff7f7} tr.st-pending td,tr.st-skipped td{color:#8a94a3}
  td.err{font-family:Consolas,"Cascadia Mono",monospace;font-size:12px;color:#9f1239;word-break:break-all}
  .fail{background:var(--card);border:1px solid #f5c2c7;border-left:5px solid var(--ng);border-radius:12px;padding:14px 16px;margin-bottom:14px;box-shadow:0 2px 10px rgba(16,24,40,.05)}
  .fail header{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px}
  .idx{background:var(--ng);color:#fff;border-radius:50%;width:22px;height:22px;display:inline-flex;align-items:center;justify-content:center;font-size:12px;font-weight:700}
  .tag{background:var(--navy);color:#fff;border-radius:4px;padding:1px 7px;font-size:12px;font-family:Consolas,monospace}
  .crumb{color:var(--sub);font-size:12px;margin-left:auto}
  .triage{display:inline-flex;align-items:center;gap:4px;padding:2px 10px;border-radius:999px;font-size:12px;font-weight:700;white-space:nowrap}
  .triage.ng{background:#fde8e8;color:#b91c1c} .triage.warn{background:#fff4d6;color:#9a6700} .triage.info{background:#e3edf8;color:#1F4E78} .triage.dim{background:#eef1f5;color:#6b7280}
  .triage-bar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:0 0 12px} .triage-bar .hint{font-size:12px;color:var(--sub);margin-left:auto} .triage-bar code{background:#eef1f5;padding:1px 6px;border-radius:4px}
  .why{background:#f8fafc;border:1px solid var(--line);border-radius:8px;padding:10px 12px;margin:6px 0 8px;font-size:13px;display:grid;gap:4px} .why b{color:var(--navy);margin-right:6px}
  pre{background:#1e1f26;color:#f8d7da;padding:12px 14px;border-radius:8px;white-space:pre-wrap;font-size:12px;line-height:1.55;margin:6px 0;font-family:Consolas,"Cascadia Mono",monospace}
  .shots img{max-width:100%;border:1px solid var(--line);border-radius:8px;margin-top:10px}
  .empty{padding:18px;border-radius:12px;background:var(--card);box-shadow:0 2px 10px rgba(16,24,40,.06);font-weight:600}
  .empty.ok-bg{color:var(--ok)}
  .toolbar{display:flex;gap:8px;align-items:center;margin:0 0 10px;flex-wrap:wrap}
  .toolbar button{border:1px solid var(--line);background:#fff;padding:5px 12px;border-radius:999px;cursor:pointer;font-size:12px;font-weight:600;color:var(--sub)}
  .toolbar button.on{background:var(--navy);color:#fff;border-color:var(--navy)}
  .toolbar input{margin-left:auto;border:1px solid var(--line);border-radius:8px;padding:6px 10px;font-size:13px;min-width:240px}
  footer{color:var(--sub);font-size:12px;margin:30px 0 20px;text-align:center}
  @media (max-width:900px){.grid{grid-template-columns:1fr}.kpis{grid-template-columns:repeat(2,1fr)}}
  @media print{.hero{-webkit-print-color-adjust:exact;print-color-adjust:exact}.toolbar{display:none}body{background:#fff}}
</style></head><body>
<div class="hero"><div class="wrap">
  <h1>E2E 자동화 테스트 결과 보고서 <span class="verdict ${verdict}">${verdict} <small>· ${verdictText}</small></span></h1>
  <div class="meta">
    <span>모드<b>${esc(meta.mode)}</b></span><span>언어<b>${esc(meta.lang)}</b></span>
    <span>스펙<b>${esc(meta.specs.join(', '))}</b></span><span>브라우저<b>${esc(meta.browser)}</b></span>
    <span>Cypress<b>${esc(meta.cypressVersion)}</b></span>
    <span>시작<b>${fmtDate(meta.startedAt)}</b></span><span>종료<b>${fmtDate(meta.endedAt)}</b></span><span>소요<b>${fmtMs(meta.duration)}</b></span>
  </div>
</div></div>

<div class="wrap">
  <div class="grid">
    <div class="card">${donut}
      <div class="legend"><span><i style="background:var(--ok)"></i>성공 ${sum.passed}</span><span><i style="background:var(--ng)"></i>실패 ${sum.failed}</span><span><i style="background:var(--dim)"></i>스킵 ${skippedCount}</span></div>
    </div>
    <div>
      <div class="kpis">
        <div class="kpi"><small>전체 테스트</small><b>${sum.total}</b></div>
        <div class="kpi ok"><small>성공</small><b>${sum.passed}</b></div>
        <div class="kpi ${sum.failed ? 'ng' : 'ok'}"><small>실패</small><b>${sum.failed}</b></div>
        <div class="kpi dim"><small>스킵 (모드 미해당)</small><b>${skippedCount}</b></div>
        <div class="kpi ${errCount || langCount ? 'warn' : ''}"><small>감지 오류 / 언어팩 누락</small><b>${errCount} / ${langCount}</b></div>
      </div>
      <div class="card slow"><b>가장 오래 걸린 테스트 TOP 5</b><ul>${slowRows}</ul></div>
    </div>
  </div>

  <h2>섹션별 결과 <span class="count">${sections.length}개 섹션</span></h2>
  <table><thead><tr><th>섹션</th><th class="num">전체</th><th class="num">성공</th><th class="num">실패</th><th class="num">스킵</th><th class="num">성공률</th><th>성공 / 실패 비율</th></tr></thead>
  <tbody>${sectionRows}</tbody></table>

  <h2>실패 상세 <span class="count">${failedTests.length}건</span></h2>
  ${triageBar}
  ${failBlocks}

  <h2>감지된 오류 (HTTP / JS / 콘솔 / 화면) <span class="count">${errCount}건</span></h2>
  ${errRows ? `<table><thead><tr><th>유형</th><th>테스트</th><th>메시지</th></tr></thead><tbody>${errRows}</tbody></table>` : '<div class="empty ok-bg">✔ 감지된 오류가 없습니다.</div>'}

  <h2>언어팩 누락 <span class="count">${langCount}개 페이지</span></h2>
  ${langRows ? `<table><thead><tr><th>페이지</th><th>누락 코드</th></tr></thead><tbody>${langRows}</tbody></table>` : '<div class="empty ok-bg">✔ 언어팩 누락이 없습니다.</div>'}

  <h2>전체 테스트 결과 <span class="count">${tests.length}건</span></h2>
  <div class="toolbar">
    <button class="on" data-f="all">전체 ${tests.length}</button>
    <button data-f="passed">성공 ${sum.passed}</button>
    <button data-f="failed">실패 ${sum.failed}</button>
    <button data-f="pending">스킵 ${skippedCount}</button>
    <input id="q" type="search" placeholder="스펙 ID / 테스트명 / 화면 검색">
  </div>
  <table id="all"><thead><tr><th>스펙 ID</th><th>분류</th><th>화면/메뉴</th><th>테스트</th><th>결과</th><th class="num">소요</th><th>오류</th></tr></thead>
  <tbody>${testRows}</tbody></table>

  <footer>생성 ${fmtDate(new Date().toISOString())} · scripts/test-report.cjs · 케이스 매핑: docs/테스트 자동화 케이스_TTS_TTSC.xlsx</footer>
</div>
<script>
(function(){
  var f='all', q='';
  var rows=[].slice.call(document.querySelectorAll('#all tbody tr'));
  function apply(){rows.forEach(function(r){var s=r.getAttribute('data-state');var okF=f==='all'||s===f||(f==='pending'&&s==='skipped');var okQ=!q||r.getAttribute('data-text').indexOf(q)>=0;r.style.display=okF&&okQ?'':'none';});}
  [].forEach.call(document.querySelectorAll('.toolbar button'),function(b){b.onclick=function(){f=b.getAttribute('data-f');[].forEach.call(document.querySelectorAll('.toolbar button'),function(x){x.classList.remove('on');});b.classList.add('on');apply();};});
  document.getElementById('q').oninput=function(e){q=e.target.value.trim().toLowerCase();apply();};
})();
</script>
</body></html>`;
};

// ── Excel ────────────────────────────────────────────────────────────
const HEAD_STYLE = {
  font: { bold: true, color: { rgb: 'FFFFFF' } },
  fill: { fgColor: { rgb: '1F4E78' } },
  alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
  border: { top: { style: 'thin' }, bottom: { style: 'thin' }, left: { style: 'thin' }, right: { style: 'thin' } },
};
const CELL_STYLE = {
  alignment: { vertical: 'center', wrapText: true },
  border: { top: { style: 'thin' }, bottom: { style: 'thin' }, left: { style: 'thin' }, right: { style: 'thin' } },
};

const styledSheet = (rows, widths, { stateCol } = {}) => {
  const ws = XLSX.utils.json_to_sheet(rows);
  const range = XLSX.utils.decode_range(ws['!ref'] || 'A1:A1');
  for (let R = range.s.r; R <= range.e.r; R += 1) {
    for (let C = range.s.c; C <= range.e.c; C += 1) {
      const addr = XLSX.utils.encode_cell({ r: R, c: C });
      if (!ws[addr]) ws[addr] = { t: 's', v: '' };
      if (R === 0) { ws[addr].s = HEAD_STYLE; continue; }
      ws[addr].s = { ...CELL_STYLE };
      if (stateCol !== undefined) {
        const st = ws[XLSX.utils.encode_cell({ r: R, c: stateCol })];
        if (st && st.v === '실패') ws[addr].s = { ...CELL_STYLE, font: { color: { rgb: 'D64545' }, bold: C === stateCol } };
        if (st && st.v === '성공' && C === stateCol) ws[addr].s = { ...CELL_STYLE, font: { color: { rgb: '2E9E5B' } } };
      }
    }
  }
  ws['!cols'] = widths.map((wch) => ({ wch }));
  return ws;
};

const buildXlsx = ({ meta, sum, sections, tests, errors, langIssues }, outPath) => {
  const wb = XLSX.utils.book_new();

  const summaryRows = [
    { 항목: '실행 모드', 값: meta.mode }, { 항목: '표시 언어', 값: meta.lang },
    { 항목: '스펙', 값: meta.specs.join(', ') }, { 항목: '브라우저', 값: meta.browser },
    { 항목: '시작 시각', 값: fmtDate(meta.startedAt) }, { 항목: '종료 시각', 값: fmtDate(meta.endedAt) },
    { 항목: '소요 시간', 값: fmtMs(meta.duration) },
    { 항목: '전체', 값: sum.total }, { 항목: '성공', 값: sum.passed }, { 항목: '실패', 값: sum.failed },
    { 항목: '스킵(모드 미해당)', 값: sum.pending + sum.skipped }, { 항목: '성공률(실행 기준)', 값: `${sum.passRate}%` },
    { 항목: '감지된 오류', 값: errors.totalCount || 0 }, { 항목: '언어팩 누락 페이지', 값: (langIssues.issues || []).length },
    { 항목: '', 값: '' },
    ...sections.map((s) => ({ 항목: `[섹션] ${s.section}`, 값: `성공 ${s.passed} / 실패 ${s.failed} / 스킵 ${s.pending + s.skipped} (${s.passRate}%)` })),
  ];
  XLSX.utils.book_append_sheet(wb, styledSheet(summaryRows, [34, 70]), '요약');

  const testRows = tests.map((t, i) => ({
    'No.': i + 1, '스펙 ID': t.id, '케이스 No.': t.no || '', 분류: t.category || '', '화면/메뉴': t.screen || '',
    섹션: t.section, 테스트: t.name, 결과: STATE_KO[t.state] || t.state,
    '소요(초)': Math.round(t.duration / 100) / 10, 시도: t.attempts,
    '실패 분류(1차)': t.triage ? t.triage.label : '', 근거: t.triage ? t.triage.reason : '', '다음 조치': t.triage ? t.triage.nextStep : '',
    오류: t.error, 스크린샷: t.screenshots.join('\n'),
  }));
  XLSX.utils.book_append_sheet(wb, styledSheet(testRows, [6, 9, 9, 12, 30, 22, 60, 8, 9, 6, 28, 50, 60, 70, 50], { stateCol: 7 }), '테스트 결과');

  const errRows = ['http', 'uncaught', 'console', 'ui'].flatMap((type) => (errors[type] || []).map((e) => ({
    유형: type, 테스트: e.test, 메시지: e.message, 상세: e.detail ? JSON.stringify(e.detail) : '',
  })));
  XLSX.utils.book_append_sheet(wb, styledSheet(errRows.length ? errRows : [{ 유형: '', 테스트: '', 메시지: '감지된 오류 없음', 상세: '' }], [12, 50, 90, 50]), '오류 감지');

  const langRows = (langIssues.issues || []).map((i) => ({ 페이지: i.page, '누락 코드': (i.offenders || []).join(', ') }));
  XLSX.utils.book_append_sheet(wb, styledSheet(langRows.length ? langRows : [{ 페이지: '', '누락 코드': '언어팩 누락 없음' }], [50, 100]), '언어팩 누락');

  XLSXStyle.writeFile(wb, outPath, { bookType: 'xlsx', cellStyles: true });
};

// ── 진입점 ───────────────────────────────────────────────────────────
// 마지막 실행 결과 + 오류/언어팩 리포트를 읽어 보고서용 데이터로 정리한다
const collect = ({ casesPath = DEFAULT_CASES } = {}) => {
  const run = readJson(RUN_RESULTS, null);
  if (!run) {
    throw new Error(`실행 결과가 없습니다: ${RUN_RESULTS}\n먼저 실행하세요: npx cypress run --spec cypress/e2e/TTS_TTSC_Auto.cy.js`);
  }
  const cases = loadCases(casesPath);
  const tests = normalize(run, cases);
  const sum = summarize(tests);
  const sections = bySection(tests);
  const errors = readJson(ERROR_REPORT, { totalCount: 0 });
  const langIssues = readJson(LANG_REPORT, { issues: [] });

  // 실패 건에 규칙 기반 1차 분류를 붙인다 (scripts/failure-triage.cjs)
  tests.forEach((t) => { if (t.state === 'failed') t.triage = triage(t, errors); });

  // 루트 describe 제목이 "<MODE> E2E 자동화 테스트" 라 여기서 모드를 읽는다
  const rootTitle = (((run.runs || [])[0] || {}).tests || [])[0];
  const mode = rootTitle && Array.isArray(rootTitle.title) ? (rootTitle.title[0].split(' ')[0] || '-') : '-';
  const meta = {
    mode, lang: run.lang || 'KR',
    specs: (run.runs || []).map((r) => path.basename(r.spec.relative || r.spec.name || '')),
    browser: `${run.browserName || ''} ${run.browserVersion || ''}`.trim(),
    cypressVersion: run.cypressVersion || '',
    startedAt: run.startedTestsAt, endedAt: run.endedTestsAt, duration: run.totalDuration,
  };

  return { meta, sum, sections, tests, errors, langIssues };
};

// 마지막 실행 결과를 보고서 파일로 만든다 (HTML + Excel)
const generate = ({ casesPath = DEFAULT_CASES, outDir = DEFAULT_OUT } = {}) => {
  const data = collect({ casesPath });
  const { meta, sum } = data;

  fs.mkdirSync(outDir, { recursive: true });
  const base = `테스트결과보고서_${meta.mode}_${meta.lang}_${stamp(meta.startedAt)}`;
  const htmlPath = path.join(outDir, `${base}.html`);
  const xlsxPath = path.join(outDir, `${base}.xlsx`);

  fs.writeFileSync(htmlPath, buildHtml(data), 'utf8');
  buildXlsx(data, xlsxPath);
  fs.copyFileSync(htmlPath, path.join(outDir, 'latest.html'));
  fs.copyFileSync(xlsxPath, path.join(outDir, 'latest.xlsx'));

  return { htmlPath, xlsxPath, sum, meta, data };
};

module.exports = { collect, generate, fmtDate, fmtMs, STATE_KO };

if (require.main === module) {
  const args = process.argv.slice(2);
  const opt = (flag) => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] : undefined; };
  try {
    const { htmlPath, xlsxPath, sum, meta } = generate({ casesPath: opt('--cases'), outDir: opt('--out') });
    console.log(`[${meta.mode}/${meta.lang}] 전체 ${sum.total} · 성공 ${sum.passed} · 실패 ${sum.failed} · 스킵 ${sum.pending + sum.skipped} · 성공률 ${sum.passRate}%`);
    console.log(`HTML : ${htmlPath}`);
    console.log(`Excel: ${xlsxPath}`);
    process.exit(sum.failed ? 1 : 0);
  } catch (e) {
    console.error(e.message);
    process.exit(2);
  }
}
