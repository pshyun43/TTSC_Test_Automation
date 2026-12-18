// =====================================================================
// 인증 문서 · Claude 본문 검토 — 문서 본문을 Claude API 로 검토하고 정리 문서(html)를 만든다
//
//   node scripts/cert-ai.cjs review --doc "docs/cert/설명서.docx" --type cc [--refs "a.docx,b.docx"]
//       본문의 오탈자 · 문서 안의 모순 · (참고 문서를 주면) 문서 사이의 불일치를 찾는다.
//       → cypress/results/cert-doc/<문서>__검토_AI_<시각>.json / .html
//       결과 형식은 화면 대조 검토(cert-doc.cjs check)와 같아서 "골라서 반영"(apply)을 그대로 쓴다.
//
//   node scripts/cert-ai.cjs summary
//       문서별 최신 본문 검토와 수정 내역을 모아 정리 문서를 다시 만든다.
//       → cypress/results/cert-doc/인증문서_정리.html   (review · apply 가 끝날 때마다 자동으로 다시 만든다)
//
//   node scripts/cert-ai.cjs dump --doc "docs/cert/설명서.docx" --out 본문.txt
//   node scripts/cert-ai.cjs import --doc "docs/cert/설명서.docx" --items 항목.json [--refs "a.docx,b.docx"]
//       API 키 없이 쓰는 길. Claude 데스크톱 앱이 dump 한 본문을 읽고 검토한 항목을 import 로 넣으면
//       review 와 같은 결과 파일 · 정리 문서가 만들어진다 (추가 요금 없음).
//
// 인증:  환경변수 ANTHROPIC_API_KEY, 또는 scripts/claude.config.json (git 제외)
//        { "apiKey": "...", "model": "claude-opus-5-5", "effort": "high" }
//
// 주의:  문서 본문(글자)이 Anthropic API 로 전송된다. 그림은 보내지 않는다.
//        Claude 가 낸 "수정 제안"도 사람이 골라야 문서에 반영된다. 원본은 바꾸지 않는다.
// =====================================================================
const fs = require('fs');
const path = require('path');
const cert = require('./cert-doc.cjs');

const { ROOT, OUT_DIR, TYPES, readDocx, esc, clean, stamp, fmtTime, PAGE_CSS } = cert;
const CONFIG_FILE = path.join(__dirname, 'claude.config.json');
const SUMMARY_NAME = '인증문서_정리.html';
const COMMON_NAME = '정리_공통.json';
const DEFAULT_MODEL = 'claude-opus-5-5';
// 거절(refusal) 시 서버가 다른 모델로 이어서 처리하는 기능을 받는 모델
const FALLBACK_MODELS = new Set(['claude-fable-5-2', 'claude-fable-5-1', 'claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5']);
const CHUNK_CHARS = 80000;   // 한 번에 자세히 볼 본문 분량 (문서 전체는 매번 함께 보낸다)
const MAX_INPUT_CHARS = 600000; // 검토 문서 + 참고 문서 글자 수 상한 (넘으면 참고 문서를 줄이라고 안내한다)

const argv = process.argv.slice(2);
const opt = (name) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : undefined; };
const die = (msg) => { console.error(`✖ ${msg}`); process.exit(1); };

const loadConfig = () => { try { return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')); } catch (e) { return {}; } };
// 키 값은 어디에도 찍지 않는다. 설정됐는지만 알려 준다.
const aiStatus = () => {
  const cfg = loadConfig();
  return { ready: Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || cfg.apiKey), model: cfg.model || DEFAULT_MODEL };
};

// ── 프롬프트 ─────────────────────────────────────────────────────────
const SYSTEM = `당신은 정보보호제품 인증(CC 인증 · GS 인증) 제출 문서를 검토하는 QA 담당자를 돕습니다.
제출 전에 문서의 오류를 찾아, 바로 고쳐도 되는 것과 사람이 결정 · 확인해야 하는 것을 나눠 주는 일입니다.
검토 결과는 담당자가 하나씩 읽고 문서에 반영하므로, 틀린 지적 하나가 맞는 지적 여러 개의 신뢰를 깎습니다. 확신이 없는 것은 고치자고 하지 말고 확인 항목으로 내세요.

## 입력
- "검토 문서"는 Word 문서의 문단을 차례로 옮긴 것입니다. 각 줄은 "[문단번호] 본문"이고, 제목 문단은 "[문단번호] ## 제목"입니다.
- 표는 칸마다 한 줄로 풀려 있습니다. 줄이 짧게 이어지는 구간은 표로 보면 됩니다.
- 그림은 없습니다. 그림 안의 글자와 그림 내용은 판단하지 마세요.
- "참고 문서"가 있으면 같은 제품의 다른 제출 문서입니다. 검토 문서와 서로 어긋나는 내용(버전, 파일명, 담당자 · 부서, 약칭, 절차, 수치)을 찾는 데만 쓰고, 참고 문서 자체의 오류는 보고하지 마세요.

## 찾을 것
1. 오탈자, 조사 · 띄어쓰기 · 문장부호의 명백한 오류, 깨진 문장
2. 문서 안의 모순: 같은 대상을 두 곳에서 다르게 적은 것(조건, 수치, 버전, 이름, 절차 순서)
3. 용어 · 표기 혼용: 같은 기능 · 제품을 여러 이름으로 적은 것
4. 구조 문제: 목차와 본문 제목이 다름, 그림 · 표 번호가 건너뛰거나 겹침, 참조 번호가 가리키는 대상이 없음, 같은 문단의 중복, 제목 중복
5. 문서 식별 정보: 문서 버전 · 작성일 · 변경 이력이 본문과 맞지 않음
6. 현재 제품과 맞지 않아 보이는 낡은 서술(옛 제품명, 옛 조직명, 옛 도구)
7. 참고 문서와 어긋나는 내용

## 구분 (category)
- "fix": 누가 봐도 틀렸고 고칠 글자가 하나로 정해지는 것. 오탈자, 조사, 문장부호, 그리고 문서의 다른 모든 곳과 다르게 한 곳만 잘못 적힌 표기가 여기에 해당합니다.
- "check": 틀렸을 가능성이 높지만 어느 쪽이 맞는지 문서만으로는 알 수 없는 것. 두 곳이 서로 다른데 정답을 모르는 경우, 실제 화면 · 제품 · 조직을 확인해야 하는 경우입니다.
- "discuss": 방향을 정해야 하는 것. 용어를 무엇으로 통일할지, 절을 합칠지, 낡은 서술을 어떻게 정리할지, 문서 사이의 불일치를 어느 문서 기준으로 맞출지 등입니다.

## fix 를 낼 때의 규칙
- "para"는 고칠 글자가 있는 문단번호입니다.
- "old"는 그 문단에서 글자 그대로 복사한 부분입니다. 공백과 기호까지 똑같아야 하고, 그 문단 안에서 한 번만 나오도록 앞뒤 글자를 조금 붙이되 가능한 한 짧게 잡으세요.
- "new"는 "old"를 바꿔 넣을 글자입니다.
- 같은 오류가 여러 문단에 있으면 문단마다 따로 내세요.
- 다음은 fix 로 내지 마세요: 대괄호 · 따옴표로 적힌 화면 문구(실제 화면이 그렇게 적혀 있을 수 있음), 문체 · 어감의 취향 차이, 고유한 파일명 · 경로 · 명령어, 한 문장을 통째로 다시 쓰는 수정.

## check · discuss 를 낼 때의 규칙
- "para"는 가장 관련이 깊은 문단번호 하나, "old"와 "new"는 빈 문자열입니다.
- "title"에 무엇이 문제인지 한 줄로, "detail"에 어느 곳과 어느 곳이 어떻게 다른지, 무엇을 확인 · 결정해야 하는지를 적으세요. 다른 위치를 가리킬 때는 절 제목이나 표 · 그림 번호로 적으세요.
- 같은 종류의 문제가 여러 곳에 있으면 한 항목으로 묶으세요.

## 공통
- "kind"는 다음 가운데 하나입니다: 오탈자, 문서 내 불일치, 문서 간 불일치, 용어 · 표기, 구조 · 번호, 문서 정보, 낡은 서술, 내용 확인
- 사람 이름, 전화번호, 전자우편 주소, IP 주소, 내부 URL, 라이선스 키는 "title"과 "detail"에 옮겨 적지 마세요. "담당자 이름", "서버 주소"처럼 무엇인지만 적고 위치로 가리키세요. (fix 의 "old" · "new"는 문서 글자를 그대로 써야 하므로 예외입니다.)
- 문제가 없으면 빈 목록을 내세요. 건수를 채우려고 사소한 것을 만들어 내지 마세요.`;

const SCHEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          category: { type: 'string', enum: ['fix', 'check', 'discuss'] },
          kind: { type: 'string', enum: ['오탈자', '문서 내 불일치', '문서 간 불일치', '용어 · 표기', '구조 · 번호', '문서 정보', '낡은 서술', '내용 확인'] },
          para: { type: 'integer' },
          old: { type: 'string' },
          new: { type: 'string' },
          title: { type: 'string' },
          detail: { type: 'string' },
        },
        required: ['category', 'kind', 'para', 'old', 'new', 'title', 'detail'],
        additionalProperties: false,
      },
    },
  },
  required: ['items'],
  additionalProperties: false,
};

// 문단 → "[번호] 본문" 줄. 빈 문단은 뺀다.
const docLines = (doc) => doc.paras.filter((p) => clean(p.text)).map((p) => ({ index: p.index, line: `[${p.index}] ${p.isHeading ? '## ' : ''}${p.text.replace(/\s*\n\s*/g, ' ')}` }));

// 본문을 CHUNK_CHARS 안팎의 구간으로 나눈다 (제목 문단에서 끊는 것을 우선한다)
const splitRanges = (doc, lines) => {
  const ranges = []; let start = 0; let size = 0;
  lines.forEach((l, i) => {
    const heading = doc.paras[l.index].isHeading;
    if (i > start && (size >= CHUNK_CHARS * 1.3 || (size >= CHUNK_CHARS && heading))) { ranges.push([start, i - 1]); start = i; size = 0; }
    size += l.line.length;
  });
  if (lines.length) ranges.push([start, lines.length - 1]);
  return ranges.map(([a, b]) => ({ from: lines[a].index, to: lines[b].index }));
};

// ── 쪽 번호 ──────────────────────────────────────────────────────────
// 문서의 임시 사본에 문단마다 책갈피(cp_<문단번호>)를 넣고, Word 로 열어 책갈피가 있는 쪽을 읽는다.
// 이 PC 에 Word 가 없거나 읽지 못하면 쪽 번호 없이 진행한다(null). 원본 · 올린 문서는 건드리지 않는다.
const pageNumbers = async (docPath, paraIdxs) => {
  const ids = [...new Set(paraIdxs.filter((n) => Number.isInteger(n) && n >= 0))].sort((a, b) => a - b);
  if (process.platform !== 'win32' || !ids.length) return null;
  const os = require('os'); const { spawnSync } = require('child_process');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'certpg-'));
  const tmpDoc = path.join(dir, 'doc.docx'); const outFile = path.join(dir, 'pages.txt');
  try {
    const doc = await readDocx(docPath);
    let xml = doc.xml;
    // 뒤 문단부터 넣어야 앞 문단의 위치가 밀리지 않는다
    [...ids].reverse().forEach((pi) => {
      const p = doc.paras[pi]; if (!p) return;
      const pxml = xml.slice(p.start, p.end);
      const open = /^<w:p(?:\s[^>]*)?>/.exec(pxml); if (!open) return;
      const rest = pxml.slice(open[0].length);
      const ppr = /^\s*(?:<w:pPr\/>|<w:pPr>[\s\S]*?<\/w:pPr>)/.exec(rest); // 책갈피는 문단 속성 뒤에 와야 한다
      const at = p.start + open[0].length + (ppr ? ppr[0].length : 0);
      xml = `${xml.slice(0, at)}<w:bookmarkStart w:id="${900000 + pi}" w:name="cp_${pi}"/><w:bookmarkEnd w:id="${900000 + pi}"/>${xml.slice(at)}`;
    });
    doc.zip.set('word/document.xml', xml);
    fs.writeFileSync(tmpDoc, doc.zip.toBuffer());
    const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'cert-pages.ps1'), '-doc', tmpDoc, '-ids', ids.join(','), '-out', outFile],
      { encoding: 'utf8', timeout: 600000, windowsHide: true });
    if (!fs.existsSync(outFile)) { console.log(`쪽 번호: 읽지 못했습니다 (${r.error ? r.error.message : 'Word 를 실행하지 못했습니다'})`); return null; }
    const pages = new Map(); let total = 0;
    fs.readFileSync(outFile, 'utf8').split(/\r?\n/).forEach((line) => {
      const [k, v] = line.split('\t'); const n = Number(v);
      if (k === 'TOTAL') total = n; else if (k && Number.isInteger(n) && n > 0) pages.set(Number(k), n);
    });
    if (!total || !pages.size) { console.log('쪽 번호: 읽지 못했습니다 (이 PC 에 Word 가 없거나, 다른 Word 작업 중입니다)'); return null; }
    return { total, pages };
  } catch (e) {
    console.log(`쪽 번호: 읽지 못했습니다 (${e.message})`); return null;
  } finally {
    [tmpDoc, outFile].forEach((f) => { try { fs.unlinkSync(f); } catch (e) { /* 없음 */ } });
    try { fs.rmdirSync(dir); } catch (e) { /* 남아 있어도 임시 폴더 */ }
  }
};
// 검토 결과의 각 항목에 쪽 번호(page)를 붙인다
const addPages = async (result) => {
  const got = await pageNumbers(result.docPath, [...result.suggestions.map((s) => s.paras[0]), ...result.notes.map((n) => n.para)]);
  if (!got) return false;
  result.pages = got.total;
  result.suggestions.forEach((s) => { s.page = got.pages.get(s.paras[0]) || null; });
  // 직접 준 쪽(글자, 예: "226, 228")은 그대로 두고, Word 로 읽은 쪽(숫자)만 다시 붙인다
  result.notes.forEach((n) => { if (typeof n.page !== 'string') n.page = got.pages.get(n.para) || null; });
  return true;
};
const pg = (x) => (x && x.page ? `${x.page}` : '–');

// ── 검토 ─────────────────────────────────────────────────────────────
const review = async () => {
  const type = String(opt('type') || 'cc').toLowerCase();
  if (!TYPES[type]) die('--type 은 cc | gs 중 하나여야 합니다');
  const docPath = path.resolve(ROOT, opt('doc') || die('--doc 으로 문서 경로를 지정하세요'));
  const refPaths = String(opt('refs') || '').split(',').map((s) => s.trim()).filter(Boolean)
    .map((r) => path.resolve(path.dirname(docPath), path.basename(r)))
    .filter((r) => path.resolve(r) !== docPath);

  const cfg = loadConfig();
  const model = opt('model') || cfg.model || DEFAULT_MODEL;
  const effort = cfg.effort || 'high';
  let Anthropic;
  try { Anthropic = require('@anthropic-ai/sdk'); } catch (e) { die('@anthropic-ai/sdk 가 설치돼 있지 않습니다. 프로젝트 폴더에서 npm install 을 실행하세요.'); }
  Anthropic = Anthropic.default || Anthropic;
  let client;
  try { client = cfg.apiKey ? new Anthropic({ apiKey: cfg.apiKey }) : new Anthropic(); } catch (e) {
    die('Claude API 키가 설정되지 않았습니다. 환경변수 ANTHROPIC_API_KEY 를 지정하거나 scripts/claude.config.json 에 "apiKey" 를 넣으세요.');
  }

  const doc = await readDocx(docPath);
  const lines = docLines(doc);
  if (!lines.length) die('문서에서 본문을 읽지 못했습니다.');
  const docText = lines.map((l) => l.line).join('\n');
  const refs = [];
  for (const rp of refPaths) {
    const rd = await readDocx(rp);
    refs.push({ name: path.basename(rp), text: rd.paras.filter((p) => clean(p.text)).map((p) => `${p.isHeading ? '## ' : ''}${p.text.replace(/\s*\n\s*/g, ' ')}`).join('\n') });
  }
  const total = docText.length + refs.reduce((n, r) => n + r.text.length, 0);
  if (total > MAX_INPUT_CHARS) die(`보낼 본문이 너무 깁니다 (${total.toLocaleString()}자, 상한 ${MAX_INPUT_CHARS.toLocaleString()}자). 함께 대조할 참고 문서를 줄여 주세요.`);

  const ranges = splitRanges(doc, lines);
  console.log(`문서   : ${path.basename(docPath)} (문단 ${lines.length}개 · ${docText.length.toLocaleString()}자)`);
  if (refs.length) console.log(`참고   : ${refs.map((r) => r.name).join(', ')}`);
  console.log(`모델   : ${model} · 검토 강도 ${effort} · ${ranges.length}개 구간`);
  console.log('[인증 문서] 본문 검토 시작 — 문서 본문(글자)을 Claude API 로 보냅니다. 그림은 보내지 않습니다.');

  // 앞부분(참고 문서 + 검토 문서)은 구간마다 같으므로 캐시된다. 바뀌는 것은 마지막 지시뿐이다.
  const prefix = [];
  refs.forEach((r) => prefix.push({ type: 'text', text: `<참고 문서 이름="${r.name}">\n${r.text}\n</참고 문서>` }));
  prefix.push({ type: 'text', text: `<검토 문서 이름="${path.basename(docPath)}" 종류="${TYPES[type]}">\n${docText}\n</검토 문서>`, cache_control: { type: 'ephemeral' } });

  const usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
  const warnings = []; const raw = [];
  for (let i = 0; i < ranges.length; i += 1) {
    const r = ranges[i];
    const ask = ranges.length === 1
      ? '검토 문서 전체를 검토해 결과를 내세요.'
      : `검토 문서의 문단 [${r.from}]부터 [${r.to}]까지를 자세히 검토해 결과를 내세요. 문서 전체를 근거로 쓰되, 보고하는 항목의 "para"는 이 구간 안의 문단이어야 합니다. 문서 전체에 걸친 구조 · 용어 문제는 그 문제가 처음 나타나는 구간에서만 한 번 보고하세요.`;
    const params = {
      model, max_tokens: 64000,
      thinking: { type: 'adaptive' },
      output_config: { effort, format: { type: 'json_schema', schema: SCHEMA } },
      system: SYSTEM,
      messages: [{ role: 'user', content: [...prefix, { type: 'text', text: ask }] }],
    };
    let message;
    try {
      const stream = FALLBACK_MODELS.has(model)
        ? client.beta.messages.stream({ ...params, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' })
        : client.messages.stream(params);
      message = await stream.finalMessage();
    } catch (e) {
      if (!aiStatus().ready) die('Claude API 키가 설정되지 않았습니다. 환경변수 ANTHROPIC_API_KEY 를 지정하거나 scripts/claude.config.json 에 "apiKey" 를 넣으세요.');
      if (e instanceof Anthropic.AuthenticationError) die('Claude API 키가 올바르지 않습니다. 키를 확인하세요.');
      if (e instanceof Anthropic.PermissionDeniedError) die(`이 키로는 ${model} 모델을 쓸 수 없습니다: ${e.message}`);
      if (e instanceof Anthropic.RateLimitError) die('Claude API 사용 한도에 걸렸습니다. 잠시 뒤 다시 실행하세요.');
      if (e instanceof Anthropic.BadRequestError) die(`Claude API 가 요청을 받지 않았습니다: ${e.message}`);
      if (e instanceof Anthropic.APIConnectionError) die('Claude API 에 연결하지 못했습니다. 이 PC 에서 api.anthropic.com 으로 나가는 연결(프록시 · 방화벽)을 확인하세요.');
      if (e instanceof Anthropic.APIError) die(`Claude API 오류 (${e.status}): ${e.message}`);
      throw e;
    }
    const u = message.usage || {};
    usage.input += u.input_tokens || 0; usage.output += u.output_tokens || 0;
    usage.cacheRead += u.cache_read_input_tokens || 0; usage.cacheWrite += u.cache_creation_input_tokens || 0;
    const label = `${i + 1}/${ranges.length} 구간 (문단 ${r.from}~${r.to})`;
    if (message.stop_reason === 'refusal') { warnings.push(`${label}: 모델이 검토를 거절했습니다. 이 구간은 결과가 없습니다.`); console.log(`  ${label} — 거절됨`); continue; }
    if (message.stop_reason === 'max_tokens') { warnings.push(`${label}: 응답이 길어 중간에 끊겼습니다. 이 구간은 결과가 없습니다.`); console.log(`  ${label} — 응답이 끊김`); continue; }
    const text = message.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    let items;
    try { items = JSON.parse(text).items; } catch (e) { warnings.push(`${label}: 응답을 읽지 못했습니다. 이 구간은 결과가 없습니다.`); console.log(`  ${label} — 응답 형식 오류`); continue; }
    raw.push(...(Array.isArray(items) ? items : []));
    console.log(`  ${label} — ${items.length}건`);
  }
  if (!raw.length && warnings.length === ranges.length) die(`검토 결과를 하나도 받지 못했습니다.\n  ${warnings.join('\n  ')}`);
  await finish({ doc, docPath, type, raw, model, refs: refs.map((r) => r.name), usage, warnings, paragraphs: lines.length });
};

// 검토 항목(raw) → 검토 결과 파일 · 검토서 · 정리 문서. API 검토(review)와 가져오기(import)가 함께 쓴다.
const finish = async ({ doc, docPath, type, raw, model, refs, usage, warnings, paragraphs, extra = {} }) => {
  // ── 결과 정리: fix 는 문서에서 글자를 실제로 찾은 것만 "수정 제안"으로 올린다 ──
  const heading = (pi) => (doc.paras[pi] && (doc.paras[pi].heading || (doc.paras[pi].isHeading ? clean(doc.paras[pi].text).slice(0, 60) : ''))) || '';
  const locate = (pi, old) => {
    const has = (k) => doc.paras[k] && doc.paras[k].text.includes(old);
    if (has(pi)) return pi;
    const near = []; for (let k = pi - 3; k <= pi + 3; k += 1) if (k !== pi && has(k)) near.push(k);
    return near.length === 1 ? near[0] : -1; // 번호가 한두 칸 어긋난 경우만 받아 준다
  };
  const seen = new Set(); const suggestions = []; const notes = [];
  const CAT = { check: '확인', discuss: '논의', redo: '재작업' };
  const RANK = { 논의: 0, 확인: 1, 재작업: 2 };
  raw.forEach((it) => {
    if (!it || typeof it !== 'object') return;
    const pi = Number.isInteger(it.para) && it.para >= 0 && it.para < doc.paras.length ? it.para : -1;
    const title = clean(it.title); const detail = clean(it.detail);
    if (it.category === 'fix') {
      const old = String(it.old || ''); const neu = String(it.new || '');
      const at = old && old !== neu && pi >= 0 ? locate(pi, old) : -1;
      if (at >= 0) {
        const key = `f${at}\u0001${old}\u0001${neu}`; if (seen.has(key)) return; seen.add(key);
        const t = doc.paras[at].text; const i = t.indexOf(old);
        suggestions.push({ kind: it.kind, conf: '높음', old, new: neu, note: [title, detail].filter(Boolean).join(' — '), count: 1, paras: [at], where: [heading(at)].filter(Boolean), context: clean(t.slice(Math.max(0, i - 30), i + old.length + 30)) });
        return;
      }
      // 글자를 찾지 못한 수정 제안은 버리지 않고 확인 항목으로 남긴다
      const key = `n${title}`; if (seen.has(key)) return; seen.add(key);
      notes.push({ category: '확인', kind: it.kind, title: title || '수정 제안 (위치를 찾지 못함)', detail: `${detail}${detail ? ' ' : ''}제안: "${old}" → "${neu}" (문서에서 같은 글자를 찾지 못해 자동으로 반영할 수 없습니다)`, para: pi, where: pi >= 0 ? heading(pi) : '' });
      return;
    }
    if (!title && !detail) return;
    const key = `n${title}\u0001${title ? '' : detail}`; if (seen.has(key)) return; seen.add(key);
    // 가져오기(import)에서는 위치 · 쪽을 직접 줄 수 있다 (이미 사람이 확인한 값)
    const note = { category: CAT[it.category] || '확인', kind: it.kind || '', title, detail, para: pi, where: clean(it.where) || (pi >= 0 ? heading(pi) : '') };
    if (it.page) note.page = String(it.page);
    notes.push(note);
  });
  suggestions.sort((a, b) => a.paras[0] - b.paras[0]).forEach((s, i) => { s.id = i + 1; });
  notes.sort((a, b) => (RANK[a.category] - RANK[b.category]) || (a.para - b.para)).forEach((n, i) => { n.id = i + 1; });

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const stem = path.basename(docPath).replace(/\.docx$/i, '');
  const base = `${stem}__검토_AI_${stamp()}`;
  const now = new Date().toISOString();
  const result = {
    engine: 'ai', model, doc: path.basename(docPath), docPath, docSha1: doc.sha1, mode: 'AI', type, scanAt: now, createdAt: now,
    refs, usage, warnings,
    stats: { paragraphs, matched: 0, suggestions: suggestions.length, high: suggestions.length, unknown: 0, missing: 0,
      discuss: notes.filter((n) => n.category === '논의').length, check: notes.filter((n) => n.category === '확인').length, redo: notes.filter((n) => n.category === '재작업').length },
    suggestions, notes, unknown: [], missing: [],
    // 이미 문서에 반영해 둔 수정(설명만 있는 것) — 정리 문서의 "수정한 것"에 함께 나온다
    doneRows: (extra.done || []).map((d) => ({ page: String(d.page || ''), where: clean(d.where), detail: clean(d.detail) })),
  };
  if (extra.pages) result.pages = extra.pages;
  if ([...suggestions, ...notes].some((x) => !x.page && (x.paras ? x.paras[0] : x.para) >= 0)) {
    console.log('쪽 번호: Word 로 문서를 열어 읽는 중…');
    if (await addPages(result)) console.log(`쪽 번호: 전체 ${result.pages}쪽 기준으로 붙였습니다`);
  }
  fs.writeFileSync(path.join(OUT_DIR, `${base}.json`), JSON.stringify(result, null, 1), 'utf8');
  fs.writeFileSync(path.join(OUT_DIR, `${base}.html`), reviewHtml(result), 'utf8');
  writeSummary();
  console.log(`결과   : 수정 제안 ${suggestions.length}건 · 논의 ${result.stats.discuss}건 · 확인 ${result.stats.check}건${result.stats.redo ? ` · 재작업 ${result.stats.redo}건` : ''}${result.doneRows.length ? ` · 이미 수정한 것 ${result.doneRows.length}건` : ''}`);
  if (usage.input || usage.output) console.log(`사용량 : 입력 ${usage.input.toLocaleString()} · 캐시 읽기 ${usage.cacheRead.toLocaleString()} · 캐시 쓰기 ${usage.cacheWrite.toLocaleString()} · 출력 ${usage.output.toLocaleString()} 토큰`);
  warnings.forEach((w) => console.log(`주의   : ${w}`));
  console.log(`검토서 : ${path.join(OUT_DIR, `${base}.html`)}`);
  console.log(`[인증 문서] 본문 검토 완료 → ${base}.json · 정리 문서 갱신`);
};

const TAG_CLASS = { 논의: 'c', 확인: 'c', 재작업: 'c' };
const noteBody = (n) => `${n.title ? `<b>${esc(n.title)}</b><br>` : ''}${esc(n.detail)}`;
const reviewHtml = (r) => {
  const rows = r.suggestions.map((s) => `<tr><td>${s.id}</td><td>${esc(s.kind)}</td><td><del>${esc(s.old)}</del></td><td><ins>${esc(s.new)}</ins></td><td>${s.page ? `${s.page}쪽 · ` : ''}${esc(s.where.join(' / ') || '-')}<br><small>…${esc(s.context)}…</small></td><td><small>${esc(s.note || '')}</small></td></tr>`).join('');
  const noteRows = (cat) => r.notes.filter((n) => n.category === cat).map((n) => `<tr><td><span class="tag ${TAG_CLASS[cat]}">${cat}</span></td><td>${esc(n.kind)}</td><td>${n.page ? `${n.page}쪽 · ` : ''}${esc(n.where || '-')}</td><td>${noteBody(n)}</td></tr>`).join('');
  const table = (body) => (body ? `<table><tr><th>구분</th><th>유형</th><th>위치</th><th>내용</th></tr>${body}</table>` : '<p class="dim">없습니다.</p>');
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>본문 검토 — ${esc(r.doc)}</title><style>${PAGE_CSS}</style></head><body>
<h1>${esc(TYPES[r.type])} 문서 검토 — Claude 본문 검토</h1>
<table><tr><th>문서</th><td>${esc(r.doc)}</td><th>검토 시각</th><td>${esc(fmtTime(r.createdAt))}</td></tr><tr><th>모델</th><td>${esc(r.model)}</td><th>함께 대조한 문서</th><td>${esc(r.refs.join(', ') || '없음')}</td></tr></table>
<div class="k"><div><small>수정 제안</small><b>${r.stats.suggestions}</b></div><div><small>논의</small><b>${r.stats.discuss}</b></div><div><small>확인</small><b>${r.stats.check}</b></div></div>
<div class="note"><b>읽는 법</b><br>· Claude 가 문서 본문을 읽고 낸 결과입니다. 틀린 지적이 섞일 수 있으니 반영하기 전에 문서에서 확인하세요.<br>· "수정 제안"은 고칠 글자가 정해진 것(오탈자 등)이며, 콘솔에서 골라야 수정본에 반영됩니다.<br>· 그림 안의 글자와 실제 화면 · 제품 동작은 검토하지 않았습니다.</div>
${r.warnings.length ? `<div class="note"><b>검토하지 못한 구간</b><br>${r.warnings.map(esc).join('<br>')}</div>` : ''}
<h2>1. 수정 제안 (${r.suggestions.length}건)</h2>
${rows ? `<table><tr><th>No.</th><th>유형</th><th>수정 전</th><th>수정 후</th><th>위치 · 앞뒤 문맥</th><th>근거</th></tr>${rows}</table>` : '<p class="dim">없습니다.</p>'}
<h2>2. 결정이 필요한 것 (${r.stats.discuss}건)</h2>
${table(noteRows('논의'))}
<h2>3. 확인이 필요한 것 (${r.stats.check}건)</h2>
${table(noteRows('확인'))}
${r.stats.redo ? `<h2>4. 재작업이 필요한 것 (${r.stats.redo}건)</h2>${table(noteRows('재작업'))}` : ''}
${(r.doneRows || []).length ? `<h2>이미 수정한 것 (${r.doneRows.length}건)</h2><table><tr><th>쪽</th><th>위치</th><th>내용</th></tr>${r.doneRows.map((d) => `<tr><td>${esc(d.page || '–')}</td><td>${esc(d.where)}</td><td>${esc(d.detail)}</td></tr>`).join('')}</table>` : ''}
</body></html>`;
};

// ── 정리 문서 ────────────────────────────────────────────────────────
// 문서별 최신 본문 검토 + 그 검토로 만든 최신 수정 내역을 모은다. 스크립트 없이 만든다(콘솔이 격리해서 보여 준다).
const SUMMARY_CSS = `:root{--ink:#17212b;--sub:#5d6b78;--line:#e3e8ee;--bg:#f3f5f8;--card:#fff;--navy:#12233d;--navy2:#1d3a63;--accent:#2f6fde;--disc:#b4530a;--disc-bg:#fff0dc;--chk:#1d5fa8;--chk-bg:#e4effc;--fix:#6b4fb3;--fix-bg:#ede8fa;--done:#1c7c4a;--done-bg:#e3f4ea}
*{box-sizing:border-box}html{scroll-behavior:smooth;scroll-padding-top:64px}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.65 "Pretendard","Malgun Gothic","맑은 고딕",system-ui,sans-serif;-webkit-font-smoothing:antialiased}
.hero{background:linear-gradient(135deg,var(--navy) 0%,var(--navy2) 60%,#2a5596 100%);color:#fff;padding:44px 20px 84px}
.hero-in,main{max-width:1120px;margin:0 auto}
.eyebrow{display:inline-block;font-size:12.5px;letter-spacing:.08em;font-weight:700;color:#bcd3f5;border:1px solid rgba(255,255,255,.28);border-radius:999px;padding:3px 12px;margin-bottom:14px}
h1{font-size:32px;line-height:1.3;margin:0 0 10px;letter-spacing:-.02em;text-wrap:balance}
.lead{color:#cfdcf0;margin:0;font-size:15.5px}
.chips{display:flex;flex-wrap:wrap;gap:8px;margin-top:18px}.chip{background:rgba(255,255,255,.12);border-radius:6px;padding:4px 11px;font-size:13px;color:#e8f0fb}
main{padding:0 20px 72px}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:14px;margin-top:-52px}
.card{background:var(--card);border-radius:12px;padding:16px 16px 14px;box-shadow:0 6px 22px rgba(18,35,61,.10);text-decoration:none;color:var(--ink);border:1px solid transparent;display:block}
.card:hover{border-color:var(--accent)}
.card .no{font-size:12px;font-weight:800;color:var(--accent);letter-spacing:.06em}.card .nm{font-weight:800;font-size:15px;margin:2px 0;overflow-wrap:anywhere}
.card .pg0{color:var(--sub);font-size:12.5px}.card .big{display:flex;align-items:baseline;gap:6px;margin:10px 0 8px}
.card .big b{font-size:28px;line-height:1;font-variant-numeric:tabular-nums}.card .big span{color:var(--sub);font-size:12.5px}
.bar{display:flex;height:7px;border-radius:99px;overflow:hidden;background:var(--line)}.bar i{display:block;height:100%}
.bar .d{background:#e08a2e}.bar .c{background:#4d8fe0}.bar .f{background:#8a6fd1}.bar .r{background:#d9566a}
.cnt{display:flex;flex-wrap:wrap;gap:4px 10px;margin-top:8px;font-size:12.5px;color:var(--sub);font-variant-numeric:tabular-nums}.cnt b{color:var(--ink)}
.note{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px 18px;margin:22px 0 14px;display:grid;gap:6px}
.note ul{margin:0;padding-left:18px;color:var(--sub);font-size:14px}.note b{color:var(--ink)}
.legend{margin:4px 0 0;font-size:13.5px;color:var(--sub);display:flex;flex-wrap:wrap;gap:6px 18px}
nav{position:sticky;top:0;z-index:5;display:flex;flex-wrap:wrap;gap:6px;margin:0 -20px 22px;padding:10px 20px;background:rgba(243,245,248,.92);backdrop-filter:blur(8px);border-bottom:1px solid var(--line)}
nav a{border-radius:999px;padding:5px 14px;color:var(--sub);text-decoration:none;font-size:13.5px;font-weight:600}nav a:hover{background:#fff;color:var(--accent)}
section{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:24px 26px 20px;margin:0 0 24px;box-shadow:0 2px 10px rgba(18,35,61,.04)}
h2{font-size:20px;margin:0 0 4px;display:flex;align-items:center;gap:12px;letter-spacing:-.01em;overflow-wrap:anywhere}
h2 .badge{flex:none;width:34px;height:34px;border-radius:10px;background:linear-gradient(135deg,var(--navy2),var(--accent));color:#fff;font-size:16px;display:grid;place-items:center}
.meta{color:var(--sub);font-size:13px;margin:2px 0 0 46px}
h3{font-size:14.5px;margin:26px 0 8px;font-weight:800;display:flex;align-items:center;gap:8px}
h3::before{content:"";width:4px;height:16px;border-radius:2px;background:var(--accent)}h3.h-done::before{background:var(--done)}
.tw{overflow-x:auto;border:1px solid var(--line);border-radius:10px}
table{width:100%;min-width:760px;border-collapse:collapse;font-size:14px}
th,td{padding:9px 12px;text-align:left;vertical-align:top;border-bottom:1px solid var(--line)}tr:last-child td{border-bottom:none}
th{background:#f1f4f8;font-weight:700;font-size:12.5px;color:var(--sub);letter-spacing:.03em;white-space:nowrap}
table.done th{background:var(--done-bg);color:var(--done)}
td.pg{width:64px;font-weight:700;font-variant-numeric:tabular-nums;color:var(--navy2);font-size:13.5px;white-space:nowrap}
td.loc{width:230px;color:#33414f;font-weight:600;font-size:13.5px}td.tg{width:78px;white-space:nowrap}td.kd{width:120px;color:var(--sub);font-size:13px}
.tag{display:inline-block;border-radius:999px;padding:1px 10px;font-size:12px;font-weight:800}
.t-disc{color:var(--disc);background:var(--disc-bg)}.t-chk{color:var(--chk);background:var(--chk-bg)}.t-fix{color:var(--fix);background:var(--fix-bg)}.t-redo{color:#b02a37;background:#fde7ea}
del{color:#b91c1c;background:#fee2e2;text-decoration:none;padding:0 3px;border-radius:3px}ins{color:#166534;background:#dcfce7;text-decoration:none;padding:0 3px;border-radius:3px}
.empty{color:var(--sub);font-size:14px;margin:6px 0 0}small{color:var(--sub)}
footer{color:var(--sub);font-size:12.5px;text-align:center;margin-top:8px}
@media (max-width:720px){h1{font-size:25px}section{padding:18px 16px}td.loc{width:auto}.meta{margin-left:0}}
@media print{.hero{background:none;color:#000;padding:0 0 12px}.lead,.chip,.eyebrow{color:#333;border-color:#999;background:none}.cards{margin-top:12px}.card{box-shadow:none;border:1px solid #ccc}nav{display:none}body{background:#fff}section{box-shadow:none;border:none;padding:0}tr{break-inside:avoid}h3{break-after:avoid}}`;

const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } };
const writeSummary = () => {
  if (!fs.existsSync(OUT_DIR)) return null;
  const names = fs.readdirSync(OUT_DIR);
  // 문서별 최신 본문 검토
  const latest = new Map();
  names.filter((n) => /__검토_AI_\d{8}_\d{6}\.json$/.test(n)).forEach((n) => {
    const r = readJson(path.join(OUT_DIR, n)); if (!r || r.engine !== 'ai') return;
    const cur = latest.get(r.doc); if (!cur || cur.r.createdAt < r.createdAt) latest.set(r.doc, { name: n, r });
  });
  // 그 검토로 만든 최신 수정 내역
  const applied = new Map();
  names.filter((n) => /_수정내역_\d{8}_\d{6}\.json$/.test(n)).forEach((n) => {
    const a = readJson(path.join(OUT_DIR, n)); if (!a || !a.review) return;
    const cur = applied.get(a.review); if (!cur || cur.createdAt < a.createdAt) applied.set(a.review, a);
  });
  const docs = [...latest.values()].sort((a, b) => a.r.doc.localeCompare(b.r.doc, 'ko'));
  const out = path.join(OUT_DIR, SUMMARY_NAME);
  const tag = (c) => `<span class="tag ${c === '논의' ? 't-disc' : c === '확인' ? 't-chk' : c === '재작업' ? 't-redo' : 't-fix'}">${c}</span>`;
  const tot = { fix: 0, disc: 0, chk: 0, redo: 0, done: 0 };
  const cards = []; const sections = []; const nav = []; const common = [];
  // 여러 문서에 걸친 결정 사항을 따로 적어 둔 파일(선택): [{ category, text, where }]
  (readJson(path.join(OUT_DIR, COMMON_NAME)) || []).forEach((c) => common.push(`<tr><td class="tg">${tag(c.category)}</td><td>${esc(c.text)}</td><td class="loc">${esc(c.where || '–')}</td></tr>`));
  docs.forEach(({ name, r }, i) => {
    const a = applied.get(name);
    const doneIds = new Set(a ? a.items.filter((x) => x.count > 0).map((x) => x.id) : []);
    const done = r.suggestions.filter((s) => doneIds.has(s.id));
    const pending = r.suggestions.filter((s) => !doneIds.has(s.id));
    const disc = r.notes.filter((n) => n.category === '논의'); const chk = r.notes.filter((n) => n.category === '확인'); const redo = r.notes.filter((n) => n.category === '재작업');
    const doneRows = r.doneRows || []; const doneCount = done.length + doneRows.length;
    tot.fix += pending.length; tot.disc += disc.length; tot.chk += chk.length; tot.redo += redo.length; tot.done += doneCount;
    const open = pending.length + disc.length + chk.length + redo.length; const pct = (n) => (open ? ((100 * n) / open).toFixed(1) : '0');
    const id = `d${i + 1}`; const stem = r.doc.replace(/\.docx$/i, '');
    cards.push(`<a class="card" href="#${id}"><div class="no">${String(i + 1).padStart(2, '0')}</div><div class="nm">${esc(stem)}</div><div class="pg0">${r.pages ? `전체 ${r.pages}쪽 · ` : ''}검토 ${esc(fmtTime(r.createdAt))} · 수정 ${doneCount}건</div><div class="big"><b>${open}</b><span>건 남음</span></div><div class="bar"><i class="d" style="width:${pct(disc.length)}%"></i><i class="c" style="width:${pct(chk.length)}%"></i><i class="r" style="width:${pct(redo.length)}%"></i><i class="f" style="width:${pct(pending.length)}%"></i></div><div class="cnt"><span>논의 <b>${disc.length}</b></span><span>확인 <b>${chk.length}</b></span>${redo.length ? `<span>재작업 <b>${redo.length}</b></span>` : ''}${pending.length ? `<span>미반영 수정 <b>${pending.length}</b></span>` : ''}</div></a>`);
    nav.push(`<a href="#${id}">${i + 1}. ${esc(stem)}</a>`);
    r.notes.filter((n) => n.kind === '문서 간 불일치').forEach((n) => common.push(`<tr><td class="tg">${tag(n.category)}</td><td>${noteBody(n)}</td><td class="loc">${esc(stem)}${n.page ? ` ${n.page}쪽` : ''}${n.where ? ` · ${esc(n.where)}` : ''}</td></tr>`));
    const fixRow = (s) => `<tr><td class="pg">${pg(s)}</td><td class="loc">${esc(s.where.join(' / ') || '-')}</td><td class="kd">${esc(s.kind)}</td><td><del>${esc(s.old)}</del> → <ins>${esc(s.new)}</ins>${s.note ? `<br><small>${esc(s.note)}</small>` : ''}</td></tr>`;
    const noteRow = (n) => `<tr><td class="pg">${pg(n)}</td><td class="loc">${esc(n.where || '-')}</td><td class="kd">${esc(n.kind)}</td><td>${noteBody(n)}</td><td class="tg">${tag(n.category)}</td></tr>`;
    const doneRow = (d) => `<tr><td class="pg">${esc(d.page || '–')}</td><td class="loc">${esc(d.where || '-')}</td><td class="kd"></td><td>${esc(d.detail)}</td></tr>`;
    const block = (title, cls, head, body, empty) => `<h3${cls ? ` class="${cls}"` : ''}>${title}</h3>${body ? `<div class="tw"><table${cls === 'h-done' ? ' class="done"' : ''}><tr>${head}</tr>${body}</table></div>` : `<p class="empty">${empty}</p>`}`;
    sections.push(`<section id="${id}"><h2><span class="badge">${i + 1}</span>${esc(stem)}</h2>
<p class="meta">${r.pages ? `전체 ${r.pages}쪽 · ` : ''}본문 검토 ${esc(fmtTime(r.createdAt))} · ${esc(r.model)}${r.refs.length ? ` · 함께 대조: ${esc(r.refs.join(', '))}` : ''}${a ? ` · 수정본 ${esc(a.outDoc)}` : ' · 수정본 없음'}</p>
${r.warnings.length ? `<p class="empty">검토하지 못한 구간이 있습니다: ${r.warnings.map(esc).join(' / ')}</p>` : ''}
${block(`수정한 것 (${doneCount}건)`, 'h-done', '<th>쪽</th><th>위치</th><th>유형</th><th>내용</th>', doneRows.map(doneRow).join('') + done.map(fixRow).join(''), '아직 수정본에 반영한 항목이 없습니다.')}
${block(`결정이 필요한 것 (${disc.length}건)`, '', '<th>쪽</th><th>위치</th><th>유형</th><th>내용</th><th>구분</th>', disc.map(noteRow).join(''), '없습니다.')}
${block(`확인이 필요한 것 (${chk.length}건)`, '', '<th>쪽</th><th>위치</th><th>유형</th><th>내용</th><th>구분</th>', chk.map(noteRow).join(''), '없습니다.')}
${redo.length ? block(`재작업이 필요한 것 (${redo.length}건)`, '', '<th>쪽</th><th>위치</th><th>유형</th><th>내용</th><th>구분</th>', redo.map(noteRow).join(''), '') : ''}
${block(`아직 반영하지 않은 수정 제안 (${pending.length}건)`, '', '<th>쪽</th><th>위치</th><th>유형</th><th>내용</th>', pending.map(fixRow).join(''), '없습니다.')}
</section>`);
  });
  const html = `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>인증 문서 수정 내역 및 확인·논의 사항</title><style>${SUMMARY_CSS}</style></head><body>
<header class="hero"><div class="hero-in"><span class="eyebrow">인증 제출 문서 점검</span><h1>문서 수정 내역 및 확인·논의 사항</h1>
<p class="lead">문서별 최신 Claude 본문 검토와 수정본 반영 내역</p>
<div class="chips"><span class="chip">${esc(fmtTime(new Date().toISOString()))} 기준</span><span class="chip">문서 ${docs.length}종</span><span class="chip">수정 ${tot.done}건 반영</span><span class="chip">논의 ${tot.disc} · 확인 ${tot.chk} · 재작업 ${tot.redo} · 미반영 수정 ${tot.fix}</span></div></div></header>
<main>
${docs.length ? `<div class="cards">${cards.join('')}</div>` : ''}
<div class="note"><ul>
<li>문서마다 <b>가장 최근 본문 검토</b> 한 건과, 그 검토에서 골라 만든 <b>가장 최근 수정본</b>을 기준으로 정리했습니다.</li>
<li><b>쪽 번호는 검토한 문서(docx)를 Word 인쇄 모양으로 열었을 때의 쪽</b>입니다. 수정본과는 1~2쪽 다를 수 있습니다. 위치는 해당 문단이 속한 절 제목입니다.</li>
<li>"–"는 쪽을 읽지 못한 항목입니다(검토한 PC 에 Word 가 없거나, 문단을 특정하지 못한 경우).</li>
<li>Claude 가 문서 본문을 읽고 낸 결과이므로 틀린 지적이 섞일 수 있습니다. 그림 안의 글자와 실제 화면 · 제품 동작은 검토하지 않았습니다.</li></ul>
<p class="legend"><span>${tag('논의')} 방향 결정이 필요</span><span>${tag('확인')} 사실 확인이 필요</span><span>${tag('재작업')} 재시험 · 재캡처 · 재작성이 필요</span><span><del>수정 전</del> → <ins>수정 후</ins></span></p></div>
${docs.length ? `<nav>${common.length ? '<a href="#common">여러 문서에 걸친 것</a>' : ''}${nav.join('')}</nav>` : '<section><p class="empty">아직 본문 검토 결과가 없습니다. 콘솔에서 문서를 올리고 "Claude 본문 검토"를 실행하세요.</p></section>'}
${common.length ? `<section id="common"><h2><span class="badge">★</span>여러 문서에 걸친 것</h2><div class="tw" style="margin-top:14px"><table><tr><th>구분</th><th>항목</th><th>나온 문서 · 위치</th></tr>${common.join('')}</table></div></section>` : ''}
${sections.join('\n')}
<footer>TTS 자동화 콘솔 · 인증 문서 정리</footer></main></body></html>`;
  fs.writeFileSync(out, html, 'utf8');
  return out;
};

// ── API 없이 쓰는 길: Claude 데스크톱 앱이 검토하고 결과만 넣는다 ─────────────────
// dump   : 문서를 "[문단번호] 본문" 줄로 풀어 파일에 쓴다 (검토자가 읽고 문단번호로 위치를 가리킨다)
// import : 검토 항목(json: { items: [...] }, 형식은 위 SCHEMA)을 받아 API 검토와 같은 결과 파일을 만든다
const dump = async () => {
  const docPath = path.resolve(ROOT, opt('doc') || die('--doc 으로 문서 경로를 지정하세요'));
  const out = path.resolve(opt('out') || die('--out 으로 본문을 쓸 파일을 지정하세요'));
  const doc = await readDocx(docPath); const lines = docLines(doc);
  fs.writeFileSync(out, lines.map((l) => l.line).join('\n'), 'utf8');
  console.log(`본문 : 문단 ${lines.length}개 → ${out}`);
};
const importItems = async () => {
  const type = String(opt('type') || 'cc').toLowerCase();
  if (!TYPES[type]) die('--type 은 cc | gs 중 하나여야 합니다');
  const docPath = path.resolve(ROOT, opt('doc') || die('--doc 으로 문서 경로를 지정하세요'));
  const data = readJson(path.resolve(opt('items') || die('--items 로 검토 항목(json)을 지정하세요')));
  const raw = Array.isArray(data) ? data : data && data.items;
  if (!Array.isArray(raw)) die('검토 항목 파일은 { "items": [...] } 형식이어야 합니다');
  const doc = await readDocx(docPath);
  const refs = String(opt('refs') || '').split(',').map((s) => s.trim()).filter(Boolean);
  await finish({ doc, docPath, type, raw, model: opt('model') || 'Claude 데스크톱', refs, usage: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 }, warnings: [], paragraphs: docLines(doc).length,
    extra: Array.isArray(data) ? {} : { done: data.done, pages: Number(data.pages) || 0 } });
};

const main = async () => {
  const command = argv[0];
  if (command === 'review') return review();
  if (command === 'dump') return dump();
  if (command === 'import') return importItems();
  if (command === 'pages') { // 이미 만든 본문 검토에 쪽 번호만 다시 붙인다
    const f = path.resolve(ROOT, opt('review') || die('--review 로 본문 검토 결과(json)를 지정하세요'));
    const r = readJson(f); if (!r || r.engine !== 'ai') die('본문 검토 결과(json)가 아닙니다');
    if (!(await addPages(r))) process.exit(1);
    fs.writeFileSync(f, JSON.stringify(r, null, 1), 'utf8'); fs.writeFileSync(f.replace(/\.json$/, '.html'), reviewHtml(r), 'utf8'); writeSummary();
    console.log(`쪽 번호: 전체 ${r.pages}쪽 기준으로 붙였습니다 · 정리 문서 갱신`); return null;
  }
  if (command === 'summary') { const f = writeSummary(); console.log(f ? `정리 문서 : ${f}` : '결과 폴더가 없습니다.'); return null; }
  console.log('사용법: node scripts/cert-ai.cjs <review|summary> [옵션]  — 파일 맨 위 설명 참고');
  process.exit(command ? 1 : 0);
  return null;
};
module.exports = { writeSummary, aiStatus, splitRanges, docLines, SUMMARY_NAME };
if (require.main === module) main().catch((e) => die(e.stack || e.message));
