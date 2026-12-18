// =====================================================================
// 인증 문서 도구 — 화면 스캔 결과로 CC · GS 인증 문서(docx)를 대조 · 수정하고 초안을 만든다
//
//   node scripts/cert-doc.cjs scan  --mode TTS_CC
//       관리자 콘솔 화면 문구를 수집한다 (cypress/e2e/DocScan.cy.js, 읽기 전용).
//       → cypress/results/doc-scan/scan-<MODE>.json
//
//   node scripts/cert-doc.cjs check --doc "docs/cert/설명서.docx" --mode TTS_CC --type cc
//       문서의 메뉴 경로 · [버튼] · '화면 문구' 를 스캔 결과와 대조한다.
//       → cypress/results/cert-doc/<문서>__검토_<MODE>_<시각>.html / .json
//
//   node scripts/cert-doc.cjs apply --review "<검토 json>" --ids 1,2,5   (또는 --all-high)
//       검토에서 고른 항목만 문서에 반영해 "수정본"을 새 파일로 만든다. 원본은 건드리지 않는다.
//       → cypress/results/cert-doc/<문서>_수정본_<시각>.docx / _수정내역_<시각>.html
//
//   node scripts/cert-doc.cjs draft --type cc --mode TTS_CC
//       스캔 결과로 화면 설명 초안(docx)을 만든다. cc=운영 설명서용, gs=제품 설명서 · 사용자 취급 설명서용.
//       → cypress/results/cert-doc/<종류>_화면설명_초안_<MODE>_<시각>.docx
//
// 한계 (스캔이 읽지 못하는 것 — 문서에서 사람이 확인해야 한다):
//   팝업 · 우클릭 메뉴 안의 문구, 실행해야 뜨는 확인 · 결과 메시지, 드롭다운 선택값,
//   PC 쪽 에이전트 화면, 서버 구성 요소 버전.
//   → "스캔에 없는 문구"는 틀렸다는 뜻이 아니다. 대조할 근거가 없다는 뜻이다.
//
// 시험서(ATE)의 증적 그림은 이 도구가 바꾸지 않는다. 본문 문구만 다룬다.
// =====================================================================
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const zlib = require('zlib');

const ROOT = path.resolve(__dirname, '..');
const RESULTS_DIR = path.join(ROOT, 'cypress', 'results');
const SCAN_DIR = path.join(RESULTS_DIR, 'doc-scan');
const OUT_DIR = process.env.CERT_OUT_DIR || path.join(RESULTS_DIR, 'cert-doc'); // 환경변수는 점검용 (결과를 다른 폴더에 만든다)
const MODES = ['TTS', 'TTS_CC', 'TTSC', 'TTSC_STG'];
const TYPES = { cc: 'CC 인증', gs: 'GS 인증' };
const AREA_NAMES = ['대시보드', '현황', '정책', '로그', '설정'];

// ── 공통 ─────────────────────────────────────────────────────────────
const argv = process.argv.slice(2);
const command = argv[0];
const opt = (name) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : undefined; };
const flag = (name) => argv.includes(`--${name}`);
const die = (msg) => { console.error(`✖ ${msg}`); process.exit(1); };
const pad = (n) => String(n).padStart(2, '0');
const stamp = (d = new Date()) => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
const fmtTime = (iso) => { const d = new Date(iso); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const unesc = (s) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
// 비교용: 띄어쓰기 · 구분 기호 · 대소문자를 무시한다
const norm = (s) => clean(s).toLowerCase().replace(/[\s·ㆍ/\-_()[\]'"‘’“”.,:]/g, '');
const needMode = () => { const m = String(opt('mode') || '').toUpperCase(); if (!MODES.includes(m)) die(`--mode 는 ${MODES.join(' | ')} 중 하나여야 합니다`); return m; };
const needType = () => { const t = String(opt('type') || 'cc').toLowerCase(); if (!TYPES[t]) die('--type 은 cc | gs 중 하나여야 합니다'); return t; };

const levenshtein = (a, b) => {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 2) return 3; // 2 넘는 차이는 쓰지 않는다
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const cur = [i];
    for (let j = 1; j <= b.length; j += 1) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
};

// ── zip (docx) 읽기 · 쓰기 ───────────────────────────────────────────
// 외부 모듈 없이 Node 의 zlib 만 쓴다. 바꾸지 않은 항목(그림 등)은 압축된 바이트를 그대로 옮긴다.
const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n += 1) { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (buf) => { if (zlib.crc32) return zlib.crc32(buf) >>> 0; let c = 0xFFFFFFFF; for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
class Zip {
  constructor(buf) {
    this.entries = [];
    if (!buf) return;
    let eocd = -1;
    for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i -= 1) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('zip 형식이 아닙니다');
    const count = buf.readUInt16LE(eocd + 10); let off = buf.readUInt32LE(eocd + 16);
    if (count === 0xFFFF || off === 0xFFFFFFFF) throw new Error('4GB 를 넘는 문서(zip64)는 다룰 수 없습니다');
    for (let n = 0; n < count; n += 1) {
      if (buf.readUInt32LE(off) !== 0x02014b50) throw new Error('zip 목록이 손상됐습니다');
      const flags = buf.readUInt16LE(off + 8); const method = buf.readUInt16LE(off + 10);
      const time = buf.readUInt16LE(off + 12); const date = buf.readUInt16LE(off + 14);
      const crc = buf.readUInt32LE(off + 16); const csize = buf.readUInt32LE(off + 20); const usize = buf.readUInt32LE(off + 24);
      const nlen = buf.readUInt16LE(off + 28); const elen = buf.readUInt16LE(off + 30); const clen = buf.readUInt16LE(off + 32);
      const lho = buf.readUInt32LE(off + 42);
      const name = buf.slice(off + 46, off + 46 + nlen).toString('utf8');
      const start = lho + 30 + buf.readUInt16LE(lho + 26) + buf.readUInt16LE(lho + 28);
      this.entries.push({ name, flags: flags & 0x0800, method, time, date, crc, usize, raw: buf.slice(start, start + csize) });
      off += 46 + nlen + elen + clen;
    }
  }
  find(name) { return this.entries.find((e) => e.name === name); }
  has(name) { return Boolean(this.find(name)); }
  text(name) { const e = this.find(name); return (e.method === 0 ? e.raw : zlib.inflateRawSync(e.raw)).toString('utf8'); }
  set(name, content) {
    const data = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
    const d = new Date();
    const fresh = { name, flags: 0x0800, method: 8, time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(), crc: crc32(data), usize: data.length, raw: zlib.deflateRawSync(data) };
    const i = this.entries.findIndex((e) => e.name === name);
    if (i >= 0) this.entries[i] = fresh; else this.entries.push(fresh);
  }
  toBuffer() {
    const parts = []; const central = []; let off = 0;
    this.entries.forEach((e) => {
      const nm = Buffer.from(e.name, 'utf8');
      const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(e.flags, 6); lh.writeUInt16LE(e.method, 8);
      lh.writeUInt16LE(e.time, 10); lh.writeUInt16LE(e.date, 12); lh.writeUInt32LE(e.crc, 14); lh.writeUInt32LE(e.raw.length, 18); lh.writeUInt32LE(e.usize, 22); lh.writeUInt16LE(nm.length, 26);
      const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(e.flags, 8); ch.writeUInt16LE(e.method, 10);
      ch.writeUInt16LE(e.time, 12); ch.writeUInt16LE(e.date, 14); ch.writeUInt32LE(e.crc, 16); ch.writeUInt32LE(e.raw.length, 20); ch.writeUInt32LE(e.usize, 24); ch.writeUInt16LE(nm.length, 28); ch.writeUInt32LE(off, 42);
      parts.push(lh, nm, e.raw); central.push(ch, nm); off += 30 + nm.length + e.raw.length;
    });
    const cd = Buffer.concat(central);
    const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(this.entries.length, 8); end.writeUInt16LE(this.entries.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
    return Buffer.concat([...parts, cd, end]);
  }
}

// ── 스캔 결과 읽기 ───────────────────────────────────────────────────
const scanFile = (mode) => path.join(SCAN_DIR, `scan-${mode}.json`);
const loadScan = (mode) => {
  const f = scanFile(mode);
  if (!fs.existsSync(f)) die(`${mode} 화면 스캔 결과가 없습니다. 먼저 스캔을 실행하세요: node scripts/cert-doc.cjs scan --mode ${mode}`);
  const scan = JSON.parse(fs.readFileSync(f, 'utf8'));
  if (!scan.screens || !scan.screens.length) die(`${mode} 스캔 결과에 화면이 없습니다. 스캔을 다시 실행하세요.`);
  return scan;
};

// 탭 이름 뒤의 건수 "(3)" 처럼 화면마다 바뀌는 꼬리는 뗀다
const term = (s) => clean(s).replace(/\s*\(\d+(?:\s*\/\s*\d+)?\)$/, '').replace(/\s*[:：]$/, '').replace(/^\*\s*|\s*\*$/g, '');

// 스캔 → 문구 사전(vocab)과 메뉴 구조(tree)
const buildIndex = (scan) => {
  const vocab = new Map(); // 문구 → { kinds:Set, where:Set }
  const add = (text, kind, where) => {
    const t = term(text);
    if (!t || t.length > 40 || /^\d+$/.test(t)) return;
    const v = vocab.get(t) || { kinds: new Set(), where: new Set() };
    v.kinds.add(kind); if (where) v.where.add(where);
    vocab.set(t, v);
  };
  const tree = new Map(); // 영역 → Map(메뉴 → Set(하위 탭 · 정책 항목))
  AREA_NAMES.forEach((a) => add(a, '영역', ''));
  scan.screens.forEach((s) => {
    const where = [s.area, s.menu, s.tab || s.node].filter(Boolean).join(' > ');
    add(s.area, '영역', '');
    add(s.menu, '메뉴', s.area);
    if (!tree.has(s.area)) tree.set(s.area, new Map());
    if (!tree.get(s.area).has(term(s.menu))) tree.get(s.area).set(term(s.menu), new Set());
    const subs = tree.get(s.area).get(term(s.menu));
    (s.tabs || []).forEach((t) => { add(t, '하위 탭', `${s.area} > ${s.menu}`); subs.add(term(t)); });
    if (s.node) { add(s.node, '정책 항목', `${s.area} > ${s.menu}`); subs.add(term(s.node)); }
    (s.tree || []).forEach((t) => add(t, '정책 트리', `${s.area} > ${s.menu}`));
    (s.titles || []).forEach((t) => add(t, '화면 제목', where));
    (s.filters || []).forEach((t) => add(t, '검색 조건', where));
    (s.columns || []).forEach((t) => add(t, '목록 열', where));
    (s.buttons || []).forEach((t) => add(t, '버튼', where));
    (s.labels || []).forEach((t) => add(t, '설정 항목', where));
    // 우클릭 메뉴 · 팝업
    (s.contextMenus || []).forEach((m) => m.items.forEach((i) => {
      add(i.name, '우클릭 메뉴', `${where} · ${m.target}`);
      i.children.forEach((c) => add(c, '우클릭 메뉴', `${where} · ${m.target} > ${i.name}`));
    }));
    (s.popups || []).forEach((pp) => {
      const pw = `${where} · 팝업 ${pp.title || pp.opener}`;
      add(pp.title, '팝업 제목', where);
      (pp.tabs || []).forEach((t) => add(t, '팝업 탭', pw));
      (pp.labels || []).forEach((t) => add(t, '팝업 항목', pw));
      (pp.columns || []).forEach((t) => add(t, '팝업 항목', pw));
      (pp.buttons || []).forEach((t) => add(t, '팝업 버튼', pw));
      (pp.placeholders || []).forEach((t) => add(t, '입력 안내', pw));
      (pp.message || []).forEach((t) => add(t, '안내 문구', pw));
    });
  });
  const byNorm = new Map(); // 정규화 문구 → [원문...]
  vocab.forEach((_, t) => { const n = norm(t); if (!n) return; if (!byNorm.has(n)) byNorm.set(n, []); byNorm.get(n).push(t); });
  return { vocab, tree, byNorm };
};

// 문구 하나를 후보 목록과 비교한다 → { status: 'ok' | 'spacing' | 'similar' | 'unknown', to }
const matchTerm = (text, candidates) => {
  const t = term(text); const n = norm(t);
  if (!n) return { status: 'ok' };
  if (candidates.includes(t)) return { status: 'ok' };
  const same = candidates.filter((c) => norm(c) === n);
  if (same.length === 1) return { status: 'spacing', to: same[0] };
  if (same.length > 1) return { status: 'ok' }; // 표기가 여러 가지로 쓰이는 문구는 건드리지 않는다
  if (n.length < 5) return { status: 'unknown' }; // 짧은 문구는 한 글자만 달라도 다른 말이다 (설정 관리 ↔ 계정 관리)
  const limit = n.length >= 8 ? 2 : 1;
  let best = null; let bestD = limit + 1; let tie = false;
  candidates.forEach((c) => {
    const cn = norm(c);
    if (cn.length < 4) return;
    // 숫자만 다른 문구(7일 ↔ 30일)는 서로 다른 항목이다
    if (n.replace(/\d/g, '') === cn.replace(/\d/g, '') && n !== cn) return;
    const d = levenshtein(n, cn);
    if (d < bestD) { best = c; bestD = d; tie = false; } else if (d === bestD && best && norm(best) !== cn) tie = true;
  });
  if (best && bestD <= limit && !tie) return { status: 'similar', to: best };
  return { status: 'unknown' };
};

// ── docx 읽기 ────────────────────────────────────────────────────────
// 문단(<w:p>) 단위로 다룬다. 글상자 안에 문단이 겹쳐 있으면 조각이 어긋나지만,
// 글자(<w:t>)만 읽고 바꾸므로 XML 구조는 깨지지 않는다.
const P_RE = /<w:p[ >][\s\S]*?<\/w:p>/g;
const T_RE = /<w:t(?:\s[^>]*)?(?<!\/)>([\s\S]*?)<\/w:t>/g;
const paraRuns = (pxml) => {
  const runs = []; let m; T_RE.lastIndex = 0;
  while ((m = T_RE.exec(pxml))) {
    const innerStart = m.index + m[0].indexOf('>') + 1;
    runs.push({ tagStart: m.index, innerStart, innerEnd: innerStart + m[1].length, text: unesc(m[1]) });
  }
  return runs;
};
const paraText = (pxml) => paraRuns(pxml).map((r) => r.text).join('');

const readDocx = async (file) => {
  if (!fs.existsSync(file)) die(`문서를 찾을 수 없습니다: ${file}`);
  if (!/\.docx$/i.test(file)) die('docx 파일만 다룰 수 있습니다 (hwp · pdf 는 Word 로 변환한 뒤 사용하세요)');
  const buf = fs.readFileSync(file);
  let zip;
  try { zip = new Zip(buf); } catch (e) { die(`docx 를 열 수 없습니다: ${e.message}`); }
  if (!zip.has('word/document.xml')) die('word/document.xml 이 없습니다. Word 문서(docx)가 맞는지 확인하세요.');
  const xml = zip.text('word/document.xml');
  // 제목 스타일: 이름이 heading/제목 으로 시작하거나 개요 수준이 있는 스타일
  const headingStyles = new Map();
  if (zip.has('word/styles.xml')) {
    const sx = zip.text('word/styles.xml');
    (sx.match(/<w:style [\s\S]*?<\/w:style>/g) || []).forEach((st) => {
      const id = (/w:styleId="([^"]+)"/.exec(st) || [])[1];
      const name = (/<w:name w:val="([^"]+)"/.exec(st) || [])[1] || '';
      const lvl = /<w:outlineLvl w:val="(\d)"/.exec(st);
      const hm = /^(?:heading|제목)\s*(\d)/i.exec(name);
      if (id && (hm || lvl)) headingStyles.set(id, hm ? Number(hm[1]) : Number(lvl[1]) + 1);
    });
  }
  const paras = []; let heading = ''; let m; P_RE.lastIndex = 0;
  while ((m = P_RE.exec(xml))) {
    const text = paraText(m[0]);
    const styleId = (/<w:pStyle w:val="([^"]+)"/.exec(m[0]) || [])[1];
    const level = (styleId && headingStyles.get(styleId)) || (/<w:outlineLvl w:val="(\d)"/.test(m[0]) ? 1 : 0);
    if (level && clean(text)) heading = clean(text).slice(0, 60);
    paras.push({ index: paras.length, start: m.index, end: m.index + m[0].length, text, heading: level ? '' : heading, isHeading: Boolean(level) });
  }
  return { zip, xml, paras, sha1: crypto.createHash('sha1').update(buf).digest('hex'), size: buf.length };
};

// ── 대조 ─────────────────────────────────────────────────────────────
const SEP = '(?:>|＞|→|▶|-&gt;|->)';
const SEG = '(?:\\[[^\\[\\]\\n]{1,30}\\]|[가-힣A-Za-z0-9/·ㆍ ]{1,30})';
const PATH_RE = new RegExp(`${SEG}(?:\\s*${SEP}\\s*${SEG})+`, 'g');
const TOKEN_RES = [/\[([^[\]\n]{1,40})\]/g, /‘([^‘’\n]{2,30})’/g, /“([^“”\n]{2,30})”/g, /「([^「」\n]{2,30})」/g, /'([^'\n]{2,30})'/g, /"([^"\n]{2,30})"/g];
// 화면 문구가 아닌 것: 그림 · 표 번호, 시험 ID, 숫자, 참조 표기
const NOT_UI = /^(?:그림|표|figure|table|참고|주|별첨|부록)\s*\d|^\d+(?:\.\d+)*\.?\s|^[A-Z]{2,6}[_-][A-Z0-9_.-]+$|^[\d\s.,~%-]+$|^(?:https?:|www\.)|^[a-z]:\\/i;

// 경로의 한 칸을 후보(메뉴 · 탭 이름)와 맞춰 본다.
// 마지막 칸은 뒤 문장이 딸려 온다 ("에이전트의 사용자 리스트에…") → 앞 낱말부터 늘려 가며, 조사를 떼어 가며 맞춘다.
const PARTICLE = /(?:에서는|에서|에는|으로|의|에|을|를|은|는|이|가|로|와|과|도|만)$/;
const resolveSeg = (seg, candidates, isLast) => {
  const words = seg.text.split(' ');
  const bases = seg.bracket || !isLast ? [seg.text] : words.map((_, i) => words.slice(0, i + 1).join(' ')).reverse();
  const variants = [];
  bases.forEach((b) => { variants.push(b); const st = b.replace(PARTICLE, ''); if (st !== b && st.length >= 2) variants.push(st); });
  for (const t of variants) { const r = matchTerm(t, candidates); if (r.status === 'ok' || r.status === 'spacing') return { t, r }; }
  // 비슷한 문구 제안은 칸 전체가 짧을 때만 (문장이 딸려 온 칸에서는 오탐이 난다)
  if (seg.bracket || words.length <= 2) {
    const t = seg.bracket ? seg.text : seg.text.replace(PARTICLE, '') || seg.text;
    const r = matchTerm(t, candidates); if (r.status === 'similar') return { t, r };
  }
  return null;
};

const check = async () => {
  const mode = needMode(); const type = needType();
  const docPath = path.resolve(ROOT, opt('doc') || die('--doc 으로 문서 경로를 지정하세요'));
  const scan = loadScan(mode); const { vocab, tree, byNorm } = buildIndex(scan);
  const allTerms = [...vocab.keys()];
  const doc = await readDocx(docPath);
  console.log(`문서   : ${path.basename(docPath)} (문단 ${doc.paras.length}개)`);
  console.log(`스캔   : ${mode} · ${fmtTime(scan.collectedAt)} · 화면 ${scan.screens.length}개 · 문구 ${allTerms.length}개`);

  const found = new Map();   // old|new → 제안
  const unknown = new Map(); // 스캔에 없는 문구 → { count, where }
  let okCount = 0;
  const suggest = (kind, conf, oldRaw, newRaw, p, note) => {
    if (oldRaw === newRaw) return;
    const key = `${oldRaw}\u0001${newRaw}`;
    const s = found.get(key) || { kind, conf, old: oldRaw, new: newRaw, note, paras: [], where: new Set(), context: '' };
    if (!s.paras.includes(p.index)) s.paras.push(p.index);
    if (p.heading) s.where.add(p.heading);
    if (!s.context) { const i = p.text.indexOf(oldRaw); s.context = clean(p.text.slice(Math.max(0, i - 30), i + oldRaw.length + 30)); }
    found.set(key, s);
  };
  const noteUnknown = (text, p) => {
    const u = unknown.get(text) || { count: 0, where: new Set() };
    u.count += 1; if (p.heading) u.where.add(p.heading);
    unknown.set(text, u);
  };
  const kindsOf = (t) => [...(vocab.get(t) || { kinds: [] }).kinds].join(' · ');

  doc.paras.forEach((p) => {
    if (!p.text || p.text.length < 2) return;
    const pathSpans = [];

    // (1) 메뉴 경로:  현황 > 에이전트 > 일반정보
    let m; PATH_RE.lastIndex = 0;
    while ((m = PATH_RE.exec(p.text))) {
      const raw = m[0];
      const parts = raw.split(new RegExp(`(\\s*${SEP}\\s*)`)); // 홀수 칸 = 구분자
      const segs = parts.filter((_, i) => i % 2 === 0).map((sRaw) => {
        const br = /^\s*\[(.*)\]\s*$/.exec(sRaw);
        return { raw: sRaw, text: clean(br ? br[1] : sRaw), bracket: Boolean(br) };
      });
      // 첫 칸은 앞 문장이 딸려 온다 ("관리자는 현황") → 끝 낱말이 영역 이름인지 본다
      const first = segs[0]; const firstWords = first.text.split(' ');
      const areaName = AREA_NAMES.find((a) => norm(firstWords[firstWords.length - 1]) === norm(a) || norm(first.text) === norm(a));
      if (!areaName || !tree.has(areaName)) continue; // 영역으로 시작하지 않는 '>' 는 경로가 아니다
      pathSpans.push([m.index, m.index + raw.length]);
      const fixed = segs.map((s) => s.raw);
      const menus = [...tree.get(areaName).keys()];
      let menuName = null;
      if (segs[1]) {
        const hit = resolveSeg(segs[1], menus, segs.length === 2);
        if (!hit) noteUnknown(`${areaName} > ${segs[1].text}`, p);
        else {
          menuName = hit.r.status === 'ok' ? term(hit.t) : hit.r.to;
          if (hit.r.status === 'ok') okCount += 1;
          else fixed[1] = segs[1].raw.replace(hit.t, hit.r.to);
        }
      }
      if (menuName && segs[2]) {
        const subs = [...(tree.get(areaName).get(menuName) || [])];
        const hit = resolveSeg(segs[2], subs, segs.length === 3);
        if (!hit) { if (subs.length) noteUnknown(`${areaName} > ${menuName} > ${segs[2].text}`, p); } else if (hit.r.status === 'ok') okCount += 1;
        else fixed[2] = segs[2].raw.replace(hit.t, hit.r.to);
      }
      const newRaw = parts.map((x, i) => (i % 2 === 0 ? fixed[i / 2] : x)).join('');
      if (newRaw !== raw) suggest('메뉴 경로', '확인 필요', raw.trim(), newRaw.trim(), p, '화면의 메뉴 · 탭 이름과 다릅니다');
    }

    // (2) [버튼] · '화면 문구'
    TOKEN_RES.forEach((re) => {
      re.lastIndex = 0; let t;
      while ((t = re.exec(p.text))) {
        if (pathSpans.some(([a, b]) => t.index >= a && t.index < b)) continue; // 경로 안의 칸은 (1)에서 봤다
        const inner = clean(t[1]);
        if (!inner || NOT_UI.test(inner) || !/[가-힣A-Za-z]/.test(inner)) continue;
        const r = matchTerm(inner, allTerms);
        if (r.status === 'ok') { okCount += 1; continue; }
        if (r.status === 'unknown') { noteUnknown(inner, p); continue; }
        const newRaw = t[0].replace(t[1], t[1].replace(inner, r.to));
        // 띄어쓰기만 다르면 바로 반영 가능, 기호(- . 괄호)까지 다르면 사람이 확인한다
        const spaceOnly = inner.replace(/\s/g, '') === r.to.replace(/\s/g, '');
        if (r.status === 'spacing') suggest('표기 차이', spaceOnly ? '높음' : '확인 필요', t[0], newRaw, p, `화면 표기: ${kindsOf(r.to)}`);
        // 입력 안내 문구끼리는 한두 글자만 달라도 다른 항목이다 (예약명을… ↔ 정책명을…) → 비슷하다고 제안하지 않는다
        else if ([...vocab.get(r.to).kinds].every((k) => k === '입력 안내' || k === '안내 문구')) noteUnknown(inner, p);
        else suggest('유사 문구', '확인 필요', t[0], newRaw, p, `화면에 비슷한 문구가 있습니다: ${kindsOf(r.to)}`);
      }
    });
  });

  // (2-1) 괄호 · 따옴표 없이 본문에 쓰인 화면 문구 가운데 띄어쓰기만 다른 것 (관리자 작업 이력 ↔ 관리자 작업이력)
  // 흔한 낱말 조합일 수도 있으므로 모두 "확인 필요"로 낸다. 화면 이름(메뉴 · 탭 · 정책 트리 · 버튼 · 제목)만 본다.
  const NAME_KINDS = ['메뉴', '하위 탭', '정책 항목', '정책 트리', '버튼', '화면 제목', '우클릭 메뉴', '팝업 제목'];
  // 화면 이름과 글자는 같지만 본문에서는 보통 낱말로 쓰는 표현 (명령 전송 결과, 명령 전송 로그 …) → 본문 표기 차이로 내지 않는다.
  // 괄호 · 따옴표로 화면 이름임을 밝힌 자리([명령 전송])는 앞 단계에서 그대로 잡는다.
  const PLAIN_PHRASES = new Set(['명령 전송']);
  const flexSrc = (t) => [...t.replace(/\s+/g, '')].map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join(' ?');
  const flexTerms = allTerms.filter((t) => {
    const n = norm(t);
    return n.length >= 4 && n.length <= 20 && /[가-힣]/.test(t) && (byNorm.get(n) || []).length === 1
      && NAME_KINDS.some((k) => vocab.get(t).kinds.has(k));
  }).map((t) => {
    return { t, re: new RegExp(`(?<![가-힣A-Za-z0-9])${flexSrc(t)}`, 'g') };
  });
  // 더 긴 화면 문구의 일부로 쓰인 자리는 건드리지 않는다 (랜섬웨어 방지 안의 "랜섬웨어", 악성 행위기반 방지 안의 "행위기반")
  flexTerms.forEach((ft) => {
    const n = norm(ft.t);
    ft.longer = allTerms.filter((o) => norm(o).length > n.length && norm(o).includes(n)).map((o) => new RegExp(flexSrc(o), 'g'));
  });
  const insideLonger = (text, start, end, longer) => longer.some((re) => {
    re.lastIndex = 0; let m;
    while ((m = re.exec(text))) { if (m.index <= start && m.index + m[0].length >= end) return true; if (!m[0].length) re.lastIndex += 1; }
    return false;
  });
  doc.paras.forEach((p) => {
    if (!p.text || p.text.length < 4) return;
    flexTerms.forEach(({ t, re, longer }) => {
      re.lastIndex = 0; let m;
      while ((m = re.exec(p.text))) {
        if (m[0] === t || vocab.has(m[0])) continue;
        if (PLAIN_PHRASES.has(m[0].replace(/\s+/g, ' '))) continue;
        if (insideLonger(p.text, m.index, m.index + m[0].length, longer)) continue;
        // 괄호 · 따옴표 · 경로 안의 문구는 앞에서 이미 봤다
        const before = p.text[m.index - 1] || ''; const after = p.text[m.index + m[0].length] || '';
        if (/[[‘“「'"]/.test(before) && /[\]’”」'"]/.test(after)) continue;
        suggest('표기 차이', '확인 필요', m[0], t, p, `본문 표기가 화면과 다릅니다: ${kindsOf(t)}`);
      }
    });
  });

  // (3) 문서에 나오지 않는 화면 (설명 누락 후보)
  const docNorm = norm(doc.paras.map((p) => p.text).join('\n'));
  const missing = [];
  tree.forEach((menus, area) => menus.forEach((subs, menu) => {
    if (!docNorm.includes(norm(menu))) missing.push({ path: `${area} > ${menu}`, level: '메뉴' });
    subs.forEach((sub) => { if (norm(sub).length >= 2 && !docNorm.includes(norm(sub))) missing.push({ path: `${area} > ${menu} > ${sub}`, level: '하위 탭 · 정책 항목' }); });
  }));

  const order = { '메뉴 경로': 0, '표기 차이': 1, '유사 문구': 2 };
  const suggestions = [...found.values()]
    .sort((a, b) => order[a.kind] - order[b.kind] || a.paras[0] - b.paras[0])
    .map((s, i) => ({ id: i + 1, kind: s.kind, conf: s.conf, old: s.old, new: s.new, note: s.note, count: s.paras.length, paras: s.paras, where: [...s.where].slice(0, 3), context: s.context }));
  const unknownList = [...unknown.entries()].sort((a, b) => b[1].count - a[1].count)
    .map(([text, u]) => ({ text, count: u.count, where: [...u.where].slice(0, 2) }));

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const stem = path.basename(docPath).replace(/\.docx$/i, '');
  const base = `${stem}__검토_${mode}_${stamp()}`;
  const review = {
    doc: path.basename(docPath), docPath, docSha1: doc.sha1, mode, type, scanAt: scan.collectedAt, createdAt: new Date().toISOString(),
    stats: { paragraphs: doc.paras.length, matched: okCount, suggestions: suggestions.length, high: suggestions.filter((s) => s.conf === '높음').length, unknown: unknownList.length, missing: missing.length },
    suggestions, unknown: unknownList, missing,
  };
  fs.writeFileSync(path.join(OUT_DIR, `${base}.json`), JSON.stringify(review, null, 1), 'utf8');
  fs.writeFileSync(path.join(OUT_DIR, `${base}.html`), reviewHtml(review), 'utf8');
  console.log(`결과   : 화면과 일치 ${okCount}곳 · 수정 제안 ${suggestions.length}건(바로 반영 가능 ${review.stats.high}건) · 스캔에 없는 문구 ${unknownList.length}종 · 문서에 없는 화면 ${missing.length}개`);
  console.log(`검토서 : ${path.join(OUT_DIR, `${base}.html`)}`);
  console.log(`[인증 문서] 검토 완료 → ${base}.json`);
};

const PAGE_CSS = 'body{font-family:"Malgun Gothic","맑은 고딕",sans-serif;max-width:1080px;margin:28px auto;padding:0 18px;color:#1f2937;line-height:1.55}h1{font-size:22px}h2{font-size:16px;margin-top:30px;border-bottom:2px solid #e5e7eb;padding-bottom:6px}table{border-collapse:collapse;width:100%;margin:10px 0;font-size:13px}th,td{border:1px solid #e5e7eb;padding:6px 9px;text-align:left;vertical-align:top}th{background:#f3f4f6;white-space:nowrap}.k{display:flex;gap:10px;flex-wrap:wrap;margin:14px 0}.k div{border:1px solid #e5e7eb;border-radius:8px;padding:8px 14px}.k b{display:block;font-size:20px}small,.dim{color:#6b7280}.note{background:#eff6ff;border:1px solid #bfdbfe;border-radius:8px;padding:10px 14px;margin:12px 0;font-size:13px}del{color:#b91c1c;background:#fee2e2;text-decoration:none;padding:0 2px}ins{color:#166534;background:#dcfce7;text-decoration:none;padding:0 2px}.tag{display:inline-block;border-radius:10px;padding:0 8px;font-size:12px;background:#e5e7eb}.tag.h{background:#dcfce7;color:#166534}.tag.c{background:#fef3c7;color:#92400e}';

const reviewHtml = (r) => {
  const rows = r.suggestions.map((s) => `<tr><td>${s.id}</td><td>${esc(s.kind)}<br><span class="tag ${s.conf === '높음' ? 'h' : 'c'}">${s.conf === '높음' ? '바로 반영 가능' : '확인 필요'}</span></td><td><del>${esc(s.old)}</del></td><td><ins>${esc(s.new)}</ins></td><td>${s.count}</td><td>${esc(s.where.join(' / ') || '-')}<br><small>…${esc(s.context)}…</small></td><td><small>${esc(s.note || '')}</small></td></tr>`).join('');
  const unk = r.unknown.slice(0, 400).map((u) => `<tr><td>${esc(u.text)}</td><td>${u.count}</td><td><small>${esc(u.where.join(' / ') || '-')}</small></td></tr>`).join('');
  const miss = r.missing.map((x) => `<tr><td>${esc(x.path)}</td><td>${esc(x.level)}</td></tr>`).join('');
  return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>문서 검토 — ${esc(r.doc)}</title><style>${PAGE_CSS}</style></head><body>
<h1>${esc(TYPES[r.type])} 문서 검토 — 화면 스캔 대조</h1>
<table><tr><th>문서</th><td>${esc(r.doc)}</td><th>대조 기준</th><td>${esc(r.mode)} 화면 스캔 (${esc(fmtTime(r.scanAt))})</td></tr><tr><th>검토 시각</th><td>${esc(fmtTime(r.createdAt))}</td><th>문단 수</th><td>${r.stats.paragraphs}</td></tr></table>
<div class="k"><div><small>화면과 일치</small><b>${r.stats.matched}</b></div><div><small>수정 제안</small><b>${r.stats.suggestions}</b></div><div><small>바로 반영 가능</small><b>${r.stats.high}</b></div><div><small>스캔에 없는 문구</small><b>${r.stats.unknown}</b></div><div><small>문서에 없는 화면</small><b>${r.stats.missing}</b></div></div>
<div class="note"><b>읽는 법</b><br>· 대조 대상은 문서의 메뉴 경로(현황 &gt; 에이전트), [대괄호], '따옴표' 로 적힌 화면 문구입니다. 설명 문장의 내용이 맞는지는 판단하지 않습니다.<br>· "바로 반영 가능"은 띄어쓰기 · 기호만 다른 경우입니다. "확인 필요"는 비슷한 화면 문구를 찾은 것이라 사람이 보고 골라야 합니다.<br>· "스캔에 없는 문구"는 틀렸다는 뜻이 아닙니다. 팝업 · 메시지 · 드롭다운 값 · PC 쪽 화면은 스캔이 읽지 못해 대조할 근거가 없습니다.</div>
<h2>1. 수정 제안 (${r.suggestions.length}건)</h2>
${rows ? `<table><tr><th>No.</th><th>유형</th><th>문서 표현</th><th>화면 표현</th><th>곳</th><th>위치 · 앞뒤 문맥</th><th>근거</th></tr>${rows}</table>` : '<p class="dim">제안할 수정이 없습니다.</p>'}
<h2>2. 문서에 없는 화면 (${r.missing.length}개)</h2>
<p class="dim">화면에는 있는데 문서 어디에도 이름이 나오지 않는 메뉴 · 탭입니다. 설명이 빠졌는지 확인하세요.</p>
${miss ? `<table><tr><th>화면</th><th>구분</th></tr>${miss}</table>` : '<p class="dim">없습니다.</p>'}
<h2>3. 스캔에 없는 문구 (${r.unknown.length}종${r.unknown.length > 400 ? ', 많이 나온 400종만 표시' : ''})</h2>
<p class="dim">문서에는 있는데 스캔한 화면에서 찾지 못한 문구입니다. 화면에서 직접 확인하세요.</p>
${unk ? `<table><tr><th>문구</th><th>횟수</th><th>위치</th></tr>${unk}</table>` : '<p class="dim">없습니다.</p>'}
</body></html>`;
};

// ── 반영 (수정본 만들기) ─────────────────────────────────────────────
// 문단 안에서 old → new 로 바꾼다. 글자가 여러 조각(<w:t>)에 나뉘어 있어도 첫 조각에 새 글자를 넣고
// 나머지 조각에서는 해당 글자만 지워, 글꼴 · 굵기 같은 서식은 그대로 둔다.
const replaceInPara = (pxml, oldText, newText) => {
  const runs = paraRuns(pxml);
  const full = runs.map((r) => r.text).join('');
  const hits = []; let from = 0; let i;
  while ((i = full.indexOf(oldText, from)) >= 0) { hits.push(i); from = i + oldText.length; }
  if (!hits.length) return { xml: pxml, count: 0 };
  const texts = runs.map((r) => r.text);
  const offsets = []; let acc = 0; runs.forEach((r) => { offsets.push(acc); acc += r.text.length; });
  const touched = new Set();
  hits.reverse().forEach((start) => {
    const end = start + oldText.length; let placed = false;
    for (let k = 0; k < runs.length; k += 1) {
      const a = offsets[k]; const b = a + runs[k].text.length; // 원래 글자 기준 구간
      if (b <= start || a >= end) continue;
      // 뒤에서부터 바꾸므로, 같은 조각의 더 뒤쪽이 이미 바뀌었어도 s·e(원래 위치)는 그대로 쓸 수 있다
      const cur = texts[k];
      const s = Math.max(start, a) - a; const e = Math.min(end, b) - a;
      texts[k] = cur.slice(0, s) + (placed ? '' : newText) + cur.slice(e);
      placed = true; touched.add(k);
    }
  });
  let out = pxml;
  [...touched].sort((x, y) => y - x).forEach((k) => {
    const r = runs[k];
    out = out.slice(0, r.innerStart) + esc(texts[k]).replace(/&quot;/g, '"') + out.slice(r.innerEnd);
    // 앞뒤 공백이 사라지지 않게 한다
    const tag = out.slice(r.tagStart, r.innerStart);
    if (!/xml:space=/.test(tag)) out = `${out.slice(0, r.tagStart)}<w:t xml:space="preserve">${out.slice(r.innerStart)}`;
  });
  return { xml: out, count: hits.length };
};

const apply = async () => {
  const reviewPath = path.resolve(ROOT, opt('review') || die('--review 로 검토 결과(json)를 지정하세요'));
  if (!fs.existsSync(reviewPath)) die(`검토 결과를 찾을 수 없습니다: ${reviewPath}`);
  const review = JSON.parse(fs.readFileSync(reviewPath, 'utf8'));
  let ids;
  if (flag('all-high')) ids = review.suggestions.filter((s) => s.conf === '높음').map((s) => s.id);
  else {
    const raw = opt('ids-file') ? fs.readFileSync(path.resolve(ROOT, opt('ids-file')), 'utf8') : opt('ids');
    if (!raw) die('--ids 1,2,3 또는 --all-high 로 반영할 항목을 지정하세요');
    ids = String(raw).split(/[\s,]+/).filter(Boolean).map(Number);
  }
  const picked = review.suggestions.filter((s) => ids.includes(s.id));
  if (!picked.length) die('반영할 항목이 없습니다');
  const doc = await readDocx(review.docPath);
  if (doc.sha1 !== review.docSha1) die('검토한 뒤 문서가 바뀌었습니다. 대조 검토를 다시 실행하세요.');

  // 문단은 뒤에서부터 바꿔야 앞 문단의 위치가 밀리지 않는다
  const byPara = new Map();
  picked.forEach((s) => s.paras.forEach((pi) => { if (!byPara.has(pi)) byPara.set(pi, []); byPara.get(pi).push(s); }));
  const done = new Map(picked.map((s) => [s.id, 0]));
  let xml = doc.xml;
  [...byPara.keys()].sort((a, b) => b - a).forEach((pi) => {
    const p = doc.paras[pi]; let pxml = xml.slice(p.start, p.end);
    // 긴 문구부터: 짧은 문구가 긴 문구의 일부를 먼저 바꿔 버리지 않게 한다
    byPara.get(pi).sort((a, b) => b.old.length - a.old.length).forEach((s) => {
      const r = replaceInPara(pxml, s.old, s.new); pxml = r.xml; done.set(s.id, done.get(s.id) + r.count);
    });
    xml = xml.slice(0, p.start) + pxml + xml.slice(p.end);
  });

  doc.zip.set('word/document.xml', xml);
  const out = doc.zip.toBuffer();
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const stem = review.doc.replace(/\.docx$/i, ''); const ts = stamp();
  const outDoc = path.join(OUT_DIR, `${stem}_수정본_${ts}.docx`);
  fs.writeFileSync(outDoc, out);
  const rows = picked.map((s) => `<tr><td>${s.id}</td><td>${esc(s.kind)}</td><td><del>${esc(s.old)}</del></td><td><ins>${esc(s.new)}</ins></td><td>${done.get(s.id)}${done.get(s.id) ? '' : ' <span class="tag c">반영 못 함</span>'}</td><td>${esc(s.where.join(' / ') || '-')}</td></tr>`).join('');
  const total = [...done.values()].reduce((a, b) => a + b, 0);
  const failed = picked.filter((s) => !done.get(s.id)).length;
  fs.writeFileSync(path.join(OUT_DIR, `${stem}_수정내역_${ts}.html`), `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>수정 내역 — ${esc(review.doc)}</title><style>${PAGE_CSS}</style></head><body>
<h1>문서 수정 내역</h1>
<table><tr><th>원본</th><td>${esc(review.doc)}</td><th>수정본</th><td>${esc(path.basename(outDoc))}</td></tr><tr><th>대조 기준</th><td>${esc(review.mode)} 화면 스캔 (${esc(fmtTime(review.scanAt))})</td><th>반영</th><td>${picked.length - failed}개 항목 · ${total}곳</td></tr></table>
<div class="note">원본 파일은 바꾸지 않았습니다. 본문 글자만 바꿨고 그림 · 표 구조 · 서식은 그대로입니다. 목차 · 쪽 번호는 Word 에서 수정본을 열어 갱신하세요.</div>
<table><tr><th>No.</th><th>유형</th><th>수정 전</th><th>수정 후</th><th>반영한 곳</th><th>위치</th></tr>${rows}</table></body></html>`, 'utf8');
  // 정리 문서(인증문서_정리.html)가 "수정한 것"을 채우는 데 쓰는 기록
  fs.writeFileSync(path.join(OUT_DIR, `${stem}_수정내역_${ts}.json`), JSON.stringify({
    review: path.basename(reviewPath), doc: review.doc, outDoc: path.basename(outDoc), createdAt: new Date().toISOString(),
    items: picked.map((s) => ({ id: s.id, kind: s.kind, old: s.old, new: s.new, count: done.get(s.id) })),
  }, null, 1), 'utf8');
  if (review.engine === 'ai') { try { require('./cert-ai.cjs').writeSummary(); console.log('정리   : 인증문서_정리.html 갱신'); } catch (e) { console.error(`정리 문서 갱신 실패: ${e.message}`); } }
  console.log(`반영   : ${picked.length - failed}개 항목 · ${total}곳${failed ? ` (반영 못 함 ${failed}개 — 수정 내역 참고)` : ''}`);
  console.log(`수정본 : ${outDoc}`);
  console.log('[인증 문서] 수정본 생성 완료 — 원본은 그대로입니다');
};

// ── 초안 만들기 ──────────────────────────────────────────────────────
const W = (t, { bold = false, size = 0, color = '' } = {}) => `<w:r><w:rPr><w:rFonts w:ascii="맑은 고딕" w:eastAsia="맑은 고딕" w:hAnsi="맑은 고딕"/>${bold ? '<w:b/>' : ''}${size ? `<w:sz w:val="${size}"/>` : ''}${color ? `<w:color w:val="${color}"/>` : ''}</w:rPr><w:t xml:space="preserve">${esc(t)}</w:t></w:r>`;
const P = (t, o = {}) => `<w:p>${o.style ? `<w:pPr><w:pStyle w:val="${o.style}"/></w:pPr>` : ''}${W(t, o)}</w:p>`;
const H = (level, t) => P(t, { style: `Heading${level}` });
const TABLE = (rows, widths, header = true) => {
  const border = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map((b) => `<w:${b} w:val="single" w:sz="4" w:space="0" w:color="999999"/>`).join('');
  const body = rows.map((cells, ri) => `<w:tr>${cells.map((c, ci) => `<w:tc><w:tcPr><w:tcW w:w="${widths[ci]}" w:type="dxa"/>${header && ri === 0 ? '<w:shd w:val="clear" w:color="auto" w:fill="EDEDED"/>' : ''}</w:tcPr>${String(c).split('\n').map((line) => P(line, { bold: header && ri === 0, size: 18 })).join('')}</w:tc>`).join('')}</w:tr>`).join('');
  return `<w:tbl><w:tblPr><w:tblW w:w="${widths.reduce((a, b) => a + b, 0)}" w:type="dxa"/><w:tblBorders>${border}</w:tblBorders></w:tblPr>${body}</w:tbl>${P('')}`;
};
const TODO = '(작성 필요)';
const list = (a) => ((a && a.length) ? a.join(', ') : '-');

const draft = async () => {
  const mode = needMode(); const type = needType();
  const scan = loadScan(mode);
  const areas = new Map();
  scan.screens.forEach((s) => {
    if (!areas.has(s.area)) areas.set(s.area, new Map());
    if (!areas.get(s.area).has(s.menu)) areas.get(s.area).set(s.menu, []);
    areas.get(s.area).get(s.menu).push(s);
  });
  const title = type === 'cc' ? 'CC 인증 운영 설명서 — 관리자 콘솔 화면 설명 초안' : 'GS 인증 제품 설명서 · 사용자 취급 설명서 — 화면 설명 초안';
  const b = [];
  b.push(P(title, { bold: true, size: 36 }));
  b.push(TABLE([['대상 형상', mode], ['화면 스캔 시각', fmtTime(scan.collectedAt)], ['초안 작성 시각', fmtTime(new Date().toISOString())], ['수집 화면 수', String(scan.screens.length)]], [2600, 6400], false));
  b.push(P('이 문서는 자동화 테스트의 화면 스캔으로 만든 초안입니다. 메뉴 구조와 화면 항목 이름은 실제 화면에서 읽은 값이고, 기능 설명 · 절차 · 주의 사항은 비어 있습니다("(작성 필요)").', { color: 'B45309' }));
  b.push(P('우클릭 메뉴는 항목 이름만, 팝업은 "추가 · 등록 · 자세히 보기"로 여는 것만 들어 있습니다. 실행해야 뜨는 메시지, 드롭다운 선택값, 확인을 눌러야 뜨는 창, PC 쪽 에이전트 화면은 스캔에 포함되지 않으니 직접 확인해 추가해야 합니다.', { color: 'B45309' }));

  // 1. 메뉴 구성 / 기능 목록
  if (type === 'cc') {
    b.push(H(1, '1. 관리자 콘솔 메뉴 구성'));
    const rows = [['영역', '메뉴', '하위 탭 · 정책 항목']];
    areas.forEach((menus, area) => menus.forEach((screens, menu) => {
      const subs = [...new Set(screens.map((s) => s.tab || s.node).filter(Boolean))];
      rows.push([area, menu, list(subs)]);
    }));
    b.push(TABLE(rows, [1500, 2300, 5200]));
  } else {
    b.push(H(1, '1. 기능 목록'));
    const rows = [['대분류', '중분류', '소분류', '화면 항목', '기능 설명']];
    areas.forEach((menus, area) => menus.forEach((screens, menu) => screens.forEach((s) => {
      const items = [...(s.columns || []).slice(0, 8), ...(s.buttons || []).slice(0, 6)];
      rows.push([area, menu, s.tab || s.node || '-', list(items), TODO]);
    })));
    b.push(TABLE(rows, [1100, 1500, 1700, 3000, 1700]));
  }

  // 2. 화면별 설명
  b.push(H(1, type === 'cc' ? '2. 화면별 설명' : '2. 화면별 사용 방법'));
  let an = 0;
  areas.forEach((menus, area) => {
    an += 1; b.push(H(2, `2.${an} ${area}`));
    let mn = 0;
    menus.forEach((screens, menu) => {
      mn += 1; b.push(H(3, `2.${an}.${mn} ${menu}`));
      screens.forEach((s) => {
        const sub = s.tab || s.node;
        if (sub) b.push(P(`■ ${sub}`, { bold: true }));
        const rows = [['항목', '내용'], ['경로', [area, menu, sub].filter(Boolean).join(' > ')]];
        if (!sub && s.tabs && s.tabs.length) rows.push(['하위 탭', list(s.tabs)]);
        if (s.titles && s.titles.length) rows.push(['화면 구성', list(s.titles)]);
        if (s.filters && s.filters.length) rows.push(['검색 조건', list(s.filters)]);
        if (s.columns && s.columns.length) rows.push(['목록 항목', list(s.columns)]);
        if (s.labels && s.labels.length) rows.push(['설정 항목', list(s.labels)]);
        if (s.buttons && s.buttons.length) rows.push(['버튼', list(s.buttons)]);
        (s.contextMenus || []).forEach((m) => rows.push([`우클릭 메뉴 (${m.target})`, m.items.map((i) => (i.children.length ? `${i.name} > ${i.children.join(' · ')}` : i.name)).join(' / ')]));
        b.push(TABLE(rows, [1800, 7200]));
        (s.popups || []).forEach((pp) => {
          b.push(P(`□ 팝업: ${pp.title || pp.opener}  (여는 방법: ${pp.opener})`, { bold: true }));
          const pr = [['항목', '내용']];
          if (pp.tabs && pp.tabs.length) pr.push(['탭', list(pp.tabs)]);
          if (pp.labels && pp.labels.length) pr.push(['입력 항목', list(pp.labels.map(term))]);
          if (pp.columns && pp.columns.length) pr.push(['목록 항목', list(pp.columns)]);
          if (pp.placeholders && pp.placeholders.length) pr.push(['입력 안내', list(pp.placeholders)]);
          if (pp.buttons && pp.buttons.length) pr.push(['버튼', list(pp.buttons)]);
          b.push(TABLE(pr, [1800, 7200]));
        });
        if (type === 'cc') {
          b.push(P(`기능 설명: ${TODO}`));
          b.push(P(`관련 보안 기능 · 주의 사항: ${TODO}`));
        } else {
          b.push(P(`사용 방법: ${TODO}`));
          if (s.buttons && s.buttons.length) b.push(TABLE([['버튼', '동작'], ...s.buttons.slice(0, 20).map((x) => [x, TODO])], [2600, 6400]));
        }
      });
    });
  });

  const heading = (n, sz) => `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="${360 - n * 60}" w:after="120"/><w:outlineLvl w:val="${n - 1}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${sz}"/></w:rPr></w:style>`;
  const zip = new Zip();
  zip.set('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>');
  zip.set('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.set('word/_rels/document.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
  zip.set('word/styles.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="맑은 고딕" w:eastAsia="맑은 고딕" w:hAnsi="맑은 고딕"/><w:sz w:val="20"/><w:lang w:val="en-US" w:eastAsia="ko-KR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="80"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>${heading(1, 30)}${heading(2, 26)}${heading(3, 22)}</w:styles>`);
  zip.set('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${b.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1300" w:bottom="1440" w:left="1300" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`);
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const outFile = path.join(OUT_DIR, `${type.toUpperCase()}_화면설명_초안_${mode}_${stamp()}.docx`);
  fs.writeFileSync(outFile, zip.toBuffer());
  console.log(`스캔   : ${mode} · ${fmtTime(scan.collectedAt)} · 화면 ${scan.screens.length}개`);
  console.log(`초안   : ${outFile}`);
  console.log('[인증 문서] 초안 생성 완료 — 기능 설명은 "(작성 필요)"로 비어 있습니다');
};

// ── 화면 스캔 실행 ───────────────────────────────────────────────────
// 스캔 스펙도 Cypress 공용 훅을 타므로 오류 · 언어팩 보고 파일을 덮어쓴다.
// E2E 결과가 바뀌지 않도록 실행 전에 보관했다가 끝나면 되돌린다. (중간에 꺼졌으면 다음 실행 때 되돌린다)
const KEEP = ['run-results.json', 'error-report.json', 'language-pack-report.json'];
const BACKUP_DIR = path.join(OUT_DIR, '.scan-backup');
const restoreKept = () => {
  if (!fs.existsSync(BACKUP_DIR)) return;
  const had = JSON.parse(fs.readFileSync(path.join(BACKUP_DIR, 'had.json'), 'utf8'));
  KEEP.forEach((f) => {
    const target = path.join(RESULTS_DIR, f);
    if (had.includes(f)) fs.copyFileSync(path.join(BACKUP_DIR, f), target);
    else if (fs.existsSync(target)) fs.unlinkSync(target); // 스캔이 새로 만든 파일
  });
  KEEP.forEach((f) => { const b = path.join(BACKUP_DIR, f); if (fs.existsSync(b)) fs.unlinkSync(b); });
  fs.unlinkSync(path.join(BACKUP_DIR, 'had.json')); fs.rmdirSync(BACKUP_DIR);
};
const scan = () => {
  const mode = needMode();
  restoreKept(); // 지난 스캔이 중간에 꺼졌다면 먼저 되돌린다
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const had = KEEP.filter((f) => fs.existsSync(path.join(RESULTS_DIR, f)));
  had.forEach((f) => fs.copyFileSync(path.join(RESULTS_DIR, f), path.join(BACKUP_DIR, f)));
  fs.writeFileSync(path.join(BACKUP_DIR, 'had.json'), JSON.stringify(had));
  const before = fs.existsSync(scanFile(mode)) ? fs.statSync(scanFile(mode)).mtimeMs : 0;
  const args = [path.join('node_modules', 'cypress', 'bin', 'cypress'), 'run', '--spec', 'cypress/e2e/DocScan.cy.js',
    '--config', 'video=false,screenshotOnRunFailure=false,trashAssetsBeforeRuns=false,retries=0', '--env', `mode=${mode}`];
  if (opt('only')) args[args.length - 1] += `,scanOnly=${opt('only')}`;
  console.log(`[인증 문서] 화면 스캔 시작 · ${mode} (읽기 전용 — 메뉴 · 탭 이동만 합니다)`);
  const child = spawn(process.execPath, args, { cwd: ROOT, stdio: 'inherit', env: { ...process.env, TEAMS_AUTO_NOTIFY: 'off' } });
  const finish = (code) => {
    try { restoreKept(); } catch (e) { console.error(`결과 파일 되돌리기 실패: ${e.message}`); }
    const ok = fs.existsSync(scanFile(mode)) && fs.statSync(scanFile(mode)).mtimeMs > before;
    if (ok) {
      const s = JSON.parse(fs.readFileSync(scanFile(mode), 'utf8'));
      console.log(`[인증 문서] 화면 스캔 완료 · ${mode} · 화면 ${s.screens.length}개 → ${scanFile(mode)}`);
      if (code) console.log('일부 영역은 수집하지 못했습니다. 위 로그의 실패 항목을 확인하세요.');
    } else console.error('✖ 스캔 결과가 만들어지지 않았습니다. 위 로그를 확인하세요.');
    process.exit(ok ? 0 : (code || 1));
  };
  child.on('exit', finish);
  ['SIGINT', 'SIGTERM'].forEach((sig) => process.on(sig, () => { try { child.kill(); } catch (e) { /* 이미 종료 */ } }));
};

const main = async () => {
  if (command === 'scan') return scan();
  if (command === 'check') return check();
  if (command === 'apply') return apply();
  if (command === 'draft') return draft();
  if (command === 'restore') { restoreKept(); return null; } // 스캔이 강제로 꺼졌을 때 콘솔이 부른다
  console.log('사용법: node scripts/cert-doc.cjs <scan|check|apply|draft> [옵션]  — 파일 맨 위 설명 참고');
  process.exit(command ? 1 : 0);
  return null;
};
module.exports = { Zip, replaceInPara, paraText, matchTerm, buildIndex, norm, readDocx, esc, clean, stamp, fmtTime, PAGE_CSS, ROOT, OUT_DIR, TYPES };
if (require.main === module) main().catch((e) => die(e.stack || e.message));
