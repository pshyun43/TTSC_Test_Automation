// 인증 문서(docx)를 콘솔에서 바로 읽을 수 있게 HTML 로 옮긴다
//
// 본문 글자 · 제목 · 표 · 그림을 문서에 나온 순서대로 옮긴다. 굵은 글씨 · 가운데 정렬 · 표 칸 색도 옮긴다.
// 그림은 HTML 에 넣지 않고 주소(…/img/<문서>/<그림 파일>)로 걸어, 콘솔이 docx 안에서 꺼내 준다.
// 제목 · 목록의 자동 번호는 numbering.xml 규칙으로 다시 센다. 쪽 나눔 · 머리글 · 세부 서식은 옮기지 않는다. 정확한 모양은 docx 를 받아서 본다.
//
//   node scripts/cert-view.cjs <docx> [out.html]      # 직접 만들어 볼 때 (그림은 콘솔에서 열어야 보인다)
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { Zip, esc, PAGE_CSS } = require('./cert-doc.cjs');

const unesc = (s) => String(s).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

// 같은 파일(크기 · 고친 시각)은 한 번만 읽는다. 그림을 하나씩 꺼낼 때마다 수십 MB 를 다시 읽지 않게 한다
const zips = new Map();
const openZip = (file) => {
  const st = fs.statSync(file); const key = `${st.size}|${st.mtimeMs}`; const hit = zips.get(file);
  if (hit && hit.key === key) return hit;
  const zip = new Zip(fs.readFileSync(file));
  if (!zip.has('word/document.xml')) throw new Error('Word 문서(docx)가 아닙니다');
  const item = { key, zip, st, html: '' };
  zips.delete(file); zips.set(file, item);
  if (zips.size > 3) zips.delete(zips.keys().next().value);
  return item;
};

const headingLevels = (zip) => {
  const map = new Map();
  if (!zip.has('word/styles.xml')) return map;
  (zip.text('word/styles.xml').match(/<w:style [\s\S]*?<\/w:style>/g) || []).forEach((st) => {
    const id = (/w:styleId="([^"]+)"/.exec(st) || [])[1];
    const name = (/<w:name w:val="([^"]+)"/.exec(st) || [])[1] || '';
    const lvl = /<w:outlineLvl w:val="(\d)"/.exec(st);
    const hm = /^(?:heading|제목)\s*(\d)/i.exec(name);
    if (id && (hm || lvl)) map.set(id, hm ? Number(hm[1]) : Number(lvl[1]) + 1);
  });
  return map;
};
// ── 자동 번호 (제목 · 목록) ──────────────────────────────────────────
// Word 는 번호를 글자로 저장하지 않고 numbering.xml 의 규칙으로 그때그때 만든다. 같은 규칙으로 다시 센다.
const attrVal = (s, tag) => { const m = new RegExp(`<w:${tag}(?: [^>]*?)? w:val="([^"]*)"`).exec(s); return m ? m[1] : undefined; };
const ROMAN = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
const roman = (n) => { let s = ''; let v = Math.min(Math.max(n, 1), 3999); ROMAN.forEach(([k, r]) => { while (v >= k) { s += r; v -= k; } }); return s; };
const letter = (n) => { const c = String.fromCharCode(65 + ((n - 1) % 26)); return c.repeat(Math.floor((n - 1) / 26) + 1); };
const fmtNum = (n, fmt) => {
  switch (fmt) {
    case 'none': return '';
    case 'decimalZero': return n < 10 ? `0${n}` : String(n);
    case 'upperLetter': return letter(n);
    case 'lowerLetter': return letter(n).toLowerCase();
    case 'upperRoman': return roman(n);
    case 'lowerRoman': return roman(n).toLowerCase();
    case 'ganada': return '가나다라마바사아자차카타파하'[(n - 1) % 14];
    case 'chosung': return 'ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎ'[(n - 1) % 14];
    case 'decimalEnclosedCircle': return n >= 1 && n <= 20 ? String.fromCharCode(0x2460 + n - 1) : String(n);
    default: return String(n);
  }
};
const readLevels = (xml) => {
  const map = new Map();
  (xml.match(/<w:lvl [\s\S]*?<\/w:lvl>/g) || []).forEach((l) => {
    const i = Number((/w:ilvl="(\d+)"/.exec(l) || [])[1]);
    const start = attrVal(l, 'start'); const text = attrVal(l, 'lvlText');
    map.set(i, { start: start === undefined ? 1 : Number(start), fmt: attrVal(l, 'numFmt') || 'decimal', text: unesc(text || ''), pStyle: attrVal(l, 'pStyle'), lgl: /<w:isLgl\/>/.test(l), suff: attrVal(l, 'suff') || 'tab' });
  });
  return map;
};
const readNumbering = (zip) => {
  const nums = new Map(); const styles = new Map();
  if (zip.has('word/styles.xml')) {
    (zip.text('word/styles.xml').match(/<w:style [\s\S]*?<\/w:style>/g) || []).forEach((st) => {
      const id = (/w:styleId="([^"]+)"/.exec(st) || [])[1]; if (!id) return;
      const np = (/<w:numPr>([\s\S]*?)<\/w:numPr>/.exec(st) || [])[1];
      styles.set(id, { basedOn: attrVal(st, 'basedOn'), numId: np ? attrVal(np, 'numId') : undefined, ilvl: np ? attrVal(np, 'ilvl') : undefined });
    });
  }
  if (zip.has('word/numbering.xml')) {
    const x = zip.text('word/numbering.xml'); const abs = new Map(); const byStyleLink = new Map();
    (x.match(/<w:abstractNum [\s\S]*?<\/w:abstractNum>/g) || []).forEach((a) => {
      const id = (/w:abstractNumId="(\d+)"/.exec(a) || [])[1];
      const item = { id, levels: readLevels(a), link: attrVal(a, 'numStyleLink') };
      abs.set(id, item); const sl = attrVal(a, 'styleLink'); if (sl) byStyleLink.set(sl, item);
    });
    (x.match(/<w:num [\s\S]*?<\/w:num>/g) || []).forEach((n) => {
      const numId = (/w:numId="(\d+)"/.exec(n) || [])[1]; let a = abs.get(attrVal(n, 'abstractNumId'));
      if (a && a.link && !a.levels.size && byStyleLink.get(a.link)) a = byStyleLink.get(a.link);
      if (!numId || !a) return;
      const over = new Map();
      (n.match(/<w:lvlOverride [\s\S]*?<\/w:lvlOverride>/g) || []).forEach((o) => {
        const i = Number((/w:ilvl="(\d+)"/.exec(o) || [])[1]); const so = attrVal(o, 'startOverride');
        over.set(i, { start: so === undefined ? undefined : Number(so), level: readLevels(o).get(i) });
      });
      nums.set(numId, { abs: a, over });
    });
  }
  const counters = new Map(); const started = new Set(); // 번호 규칙(abstractNum)마다 수준별 현재 값
  // 문단의 번호 지정(직접 지정이 스타일보다 먼저) → 번호 글자. 번호가 없으면 ''
  const label = (ppr, styleId) => {
    let numId; let ilvl;
    const np = (/<w:numPr>([\s\S]*?)<\/w:numPr>/.exec(ppr) || [])[1];
    if (np) { numId = attrVal(np, 'numId'); ilvl = attrVal(np, 'ilvl'); }
    let fromStyle = '';
    for (let s = styleId, guard = 0; s && guard < 12 && (numId === undefined || ilvl === undefined); guard += 1) {
      const st = styles.get(s); if (!st) break;
      if (numId === undefined && st.numId !== undefined) { numId = st.numId; fromStyle = s; }
      if (ilvl === undefined && st.ilvl !== undefined) ilvl = st.ilvl;
      s = st.basedOn;
    }
    if (numId === undefined || numId === '0') return '';
    const num = nums.get(numId); if (!num) return '';
    const levelOf = (i) => (num.over.get(i) && num.over.get(i).level) || num.abs.levels.get(i);
    if (ilvl === undefined) {
      // 스타일이 번호 규칙만 가리키면, 그 규칙에서 이 스타일에 묶인 수준을 쓴다
      let found = 0; num.abs.levels.forEach((l, i) => { if (l.pStyle && (l.pStyle === fromStyle || l.pStyle === styleId)) found = i; });
      ilvl = found;
    }
    const lv = Number(ilvl); const def = levelOf(lv); if (!def) return '';
    if (!counters.has(num.abs.id)) counters.set(num.abs.id, []);
    const c = counters.get(num.abs.id);
    for (let i = 0; i < lv; i += 1) if (c[i] === undefined) c[i] = (levelOf(i) || { start: 1 }).start; // 건너뛴 윗수준은 시작값으로 본다
    // 시작값 바꾸기(startOverride)는 이 수준에만 적용된다: 그 번호 목록을 이 수준에서 처음 쓸 때 다시 시작하고,
    // 윗수준이 넘어가 다시 셀 때도 그 값에서 시작한다
    const o = num.over.get(lv); const k = `${numId}|${lv}`; const first = o && o.start !== undefined ? o.start : def.start;
    if (o && o.start !== undefined && !started.has(k)) { started.add(k); c[lv] = first; }
    else c[lv] = c[lv] === undefined ? first : c[lv] + 1;
    c.length = lv + 1; // 아랫수준은 다시 센다
    if (def.fmt === 'bullet') return def.text.replace(/[-]/g, '•') || '•';
    return def.text.replace(/%(\d)/g, (_, d) => { const i = Number(d) - 1; const l = levelOf(i); return c[i] === undefined || !l ? '' : fmtNum(c[i], def.lgl ? 'decimal' : l.fmt); }).trim();
  };
  return { label };
};

// 그림 관계: rId → word/media 안의 파일 이름
const IMG_NAME = /^[A-Za-z0-9_.-]+\.(png|jpe?g|gif|bmp|emf|wmf)$/i;
const imageRels = (zip) => {
  const map = new Map(); const name = 'word/_rels/document.xml.rels';
  if (!zip.has(name)) return map;
  (zip.text(name).match(/<Relationship [^>]*>/g) || []).forEach((r) => {
    const id = (/ Id="([^"]+)"/.exec(r) || [])[1]; const target = (/ Target="([^"]+)"/.exec(r) || [])[1] || '';
    if (/TargetMode="External"/.test(r)) return;
    const file = path.posix.basename(target);
    if (id && /(^|\/)media\//.test(target) && IMG_NAME.test(file)) map.set(id, file);
  });
  return map;
};

// 문단 하나: 글자 조각(run)을 차례로 읽는다. 지운 글자(<w:delText>) · 필드 코드는 읽지 않는다
const RUN_RE = /<w:r[ >][\s\S]*?<\/w:r>/g;
const PART_RE = /<w:t(?:\s[^>]*)?(?<!\/)>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:br(?:\s[^>]*)?\/>|<w:noBreakHyphen\/>|<w:drawing>[\s\S]*?<\/w:drawing>|<w:pict>[\s\S]*?<\/w:pict>|<w:object[ >][\s\S]*?<\/w:object>/g;
const renderPara = (pxml, ctx) => {
  let html = ''; let text = ''; let m; RUN_RE.lastIndex = 0;
  while ((m = RUN_RE.exec(pxml))) {
    const run = m[0]; const rpr = (/<w:rPr>[\s\S]*?<\/w:rPr>/.exec(run) || [''])[0];
    const bold = /<w:b(?:\s+w:val="(?:1|true|on)")?\/>/.test(rpr);
    let piece = ''; let p; PART_RE.lastIndex = 0;
    while ((p = PART_RE.exec(run))) {
      const t = p[0];
      if (p[1] !== undefined) { const s = unesc(p[1]); text += s; piece += esc(s); }
      else if (t.startsWith('<w:tab')) { text += ' '; piece += ' &nbsp; '; }
      else if (t.startsWith('<w:br')) { text += '\n'; piece += '<br>'; }
      else if (t.startsWith('<w:noBreak')) { text += '-'; piece += '-'; }
      else {
        // 그림: DrawingML(<a:blip r:embed>) 또는 예전 방식(<v:imagedata r:id>)
        // 묶은 그림에는 그림이 여러 장 들어 있을 수 있다
        const files = [...t.matchAll(/<a:blip [^>]*r:embed="([^"]+)"|<v:imagedata [^>]*r:id="([^"]+)"/g)].map((x) => ctx.rels.get(x[1] || x[2])).filter(Boolean);
        if (!files.length) {
          // 그림이 아닌 도형(강조 상자 · 화살표 · 글상자): 안의 글자만 옮긴다. 그림 위에 겹쳐 그린 표시는 옮기지 못한다
          const inner = (t.match(/<w:t(?:\s[^>]*)?(?<!\/)>([\s\S]*?)<\/w:t>/g) || []).map((x) => unesc(x.replace(/<[^>]+>/g, ''))).join(' ');
          text += inner; piece += esc(inner); if (!inner) ctx.shapes += 1;
          continue;
        }
        let w = 0;
        const ext = /<wp:extent cx="(\d+)"/.exec(t); const pt = /width:([\d.]+)pt/.exec(t);
        if (files.length === 1) { if (ext) w = Math.round(Number(ext[1]) / 9525); else if (pt) w = Math.round(Number(pt[1]) * 96 / 72); }
        files.forEach((file) => {
          ctx.figures += 1; text += ' ';
          piece += `<img loading="lazy" alt="그림" src="${ctx.imgBase}${encodeURIComponent(file)}${ctx.ver}"${w > 0 && w < 4000 ? ` width="${w}"` : ''}>`;
        });
      }
    }
    html += bold && piece ? `<b>${piece}</b>` : piece;
  }
  const jc = (/<w:pPr>[\s\S]*?<\/w:pPr>/.exec(pxml) || [''])[0].match(/<w:jc w:val="(center|right|end)"/);
  return { html: html.replace(/<\/b><b>/g, ''), text: text.trim(), align: jc ? (jc[1] === 'center' ? 'center' : 'right') : '' };
};

// 표 · 행 · 칸 · 문단을 문서에 나온 순서대로 읽는다. 빈 문단(<w:p …/>)을 먼저 걸러야 다음 문단과 붙지 않는다
const TOKEN_RE = /<w:p(?:\s[^>]*)?\/>|<w:p[ >][\s\S]*?<\/w:p>|<w:tbl>|<\/w:tbl>|<w:tr[ >]|<\/w:tr>|<w:tc>|<\/w:tc>|<w:gridSpan w:val="(\d+)"|<w:shd [^>]*w:fill="([0-9A-Fa-f]{6})"/g;
const renderBody = (zip, imgBase, ver) => {
  // 글상자는 같은 내용이 대체 표현(Fallback)으로 한 번 더 들어 있다
  const xml = zip.text('word/document.xml').replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>/g, '');
  const levels = headingLevels(zip);
  const numbering = readNumbering(zip);
  const ctx = { rels: imageRels(zip), imgBase, ver, figures: 0, shapes: 0 };
  const out = []; const cells = []; // cells: 열려 있는 칸 { at: <td 위치, span, fill, fresh: 아직 문단이 안 나옴 }
  const openTd = (c) => `<td${c.span > 1 ? ` colspan="${Math.min(c.span, 60)}"` : ''}${c.fill ? ` style="background:#${c.fill}"` : ''}>`;
  let m; let paras = 0; TOKEN_RE.lastIndex = 0;
  while ((m = TOKEN_RE.exec(xml))) {
    const t = m[0]; const cell = cells[cells.length - 1];
    if (t === '<w:tbl>') { if (cell) cell.fresh = false; out.push('<table>'); }
    else if (t === '</w:tbl>') out.push('</table>');
    else if (t.startsWith('<w:tr')) out.push('<tr>');
    else if (t === '</w:tr>') out.push('</tr>');
    else if (t === '<w:tc>') { cells.push({ at: out.length, span: 1, fill: '', fresh: true }); out.push('<td>'); }
    else if (t === '</w:tc>') { cells.pop(); out.push('</td>'); }
    else if (m[1]) { if (cell && cell.fresh) { cell.span = Number(m[1]); out[cell.at] = openTd(cell); } }
    else if (m[2]) { if (cell && cell.fresh && !/^(ffffff|auto)$/i.test(m[2])) { cell.fill = m[2]; out[cell.at] = openTd(cell); } } // 칸 속성의 바탕색만 (표 전체 · 문단 바탕색은 건너뛴다)
    else if (t.endsWith('/>') && !t.includes('</w:p>')) { if (cell) cell.fresh = false; }
    else {
      if (cell) cell.fresh = false;
      const p = renderPara(t, ctx);
      const ppr = (/<w:pPr>[\s\S]*?<\/w:pPr>/.exec(t) || [''])[0];
      const styleId = (/<w:pStyle w:val="([^"]+)"/.exec(ppr) || [])[1];
      // 번호는 빈 문단도 하나씩 차지하므로 건너뛰기 전에 센다
      const no = numbering.label(ppr, styleId);
      if (!p.html) continue;
      paras += 1;
      const level = (styleId && levels.get(styleId)) || 0;
      const al = p.align ? ` class="${p.align}"` : '';
      const body = `${no ? `<span class="num">${esc(no)}</span> ` : ''}${p.html}`;
      if (level && p.text && !cells.length) { const h = Math.min(level + 1, 5); out.push(`<h${h}${al}>${body}</h${h}>`); } else out.push(`<p${al}>${body}</p>`);
    }
  }
  return { html: out.join('\n'), figures: ctx.figures, shapes: ctx.shapes, paras };
};

const VIEW_CSS = `${PAGE_CSS}html{background:#e5e7eb}body{max-width:860px;background:#fff;margin:20px auto;padding:36px 56px 60px;box-shadow:0 1px 6px rgba(15,23,42,.18)}p{margin:5px 0;overflow-wrap:anywhere}h2,h3,h4,h5{margin:24px 0 8px}h2{font-size:18px}h3{font-size:15.5px}h4,h5{font-size:14px}table{border-collapse:collapse;margin:10px 0;width:100%;font-size:13px}td{border:1px solid #94a3b8;padding:4px 8px;vertical-align:top}td p{margin:2px 0}img{max-width:100%;height:auto;vertical-align:middle}.num{margin-right:2px}p>.num{color:#334155}.center{text-align:center}.right{text-align:right}.fig{color:#64748b;background:#f1f5f9;border-radius:3px;padding:0 5px;font-size:12px}.top{background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:10px 14px;font-size:13px;color:#475569;margin-bottom:18px}@media(max-width:900px){body{padding:20px 18px 40px;margin:0 auto}}`;
const pad = (n) => String(n).padStart(2, '0');
const when = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };

// imgBase: 그림 주소 앞부분 (끝에 그림 파일 이름이 붙는다)
const renderDocx = (file, imgBase = 'img/') => {
  const item = openZip(file);
  if (item.html && item.imgBase === imgBase) return item.html;
  const name = path.basename(file); const ver = `?v=${Math.round(item.st.mtimeMs)}`;
  const r = renderBody(item.zip, imgBase, ver);
  item.imgBase = imgBase;
  item.html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(name)}</title><style>${VIEW_CSS}</style></head><body>
<h1>${esc(name)}</h1>
<div class="top">고친 시각 ${when(item.st.mtimeMs)} · 문단 ${r.paras}개 · 그림 ${r.figures}개. 본문 · 표 · 그림을 옮긴 열람용 화면입니다. 제목 · 목록 번호는 문서의 번호 규칙으로 다시 계산한 값입니다. 쪽 나눔 · 머리글 · 세부 서식은 docx 를 받아 Word 에서 확인하세요.</div>
${r.html}
</body></html>`;
  return item.html;
};

// ── 그림 꺼내기 ──────────────────────────────────────────────────────
const TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.bmp': 'image/bmp' };
const EMF_DIR = path.join(os.tmpdir(), 'testauto-cert-img');
// EMF · WMF 는 브라우저가 그리지 못한다 → Windows 의 System.Drawing 으로 PNG 로 바꿔 둔다 (같은 그림은 한 번만)
const metafileToPng = (data) => new Promise((resolve, reject) => {
  if (process.platform !== 'win32') return reject(new Error('EMF 변환은 Windows 에서만 됩니다'));
  fs.mkdirSync(EMF_DIR, { recursive: true });
  const id = crypto.createHash('sha1').update(data).digest('hex');
  const src = path.join(EMF_DIR, `${id}.emf`); const dst = path.join(EMF_DIR, `${id}.png`);
  if (fs.existsSync(dst)) return resolve(fs.readFileSync(dst));
  fs.writeFileSync(src, data);
  const ps = "Add-Type -AssemblyName System.Drawing; $i=[System.Drawing.Image]::FromFile($env:EMF_SRC); $w=[Math]::Min([Math]::Max($i.Width,1),2400); $h=[int][Math]::Max($i.Height*$w/[Math]::Max($i.Width,1),1); $b=New-Object System.Drawing.Bitmap($w,$h); $g=[System.Drawing.Graphics]::FromImage($b); $g.Clear([System.Drawing.Color]::White); $g.InterpolationMode='HighQualityBicubic'; $g.DrawImage($i,0,0,$w,$h); $g.Dispose(); $i.Dispose(); $b.Save($env:EMF_DST,[System.Drawing.Imaging.ImageFormat]::Png); $b.Dispose()";
  return execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { env: { ...process.env, EMF_SRC: src, EMF_DST: `${dst}.tmp` }, windowsHide: true, timeout: 30000 }, (err) => {
    fs.unlink(src, () => {});
    if (err || !fs.existsSync(`${dst}.tmp`)) return reject(new Error('그림을 변환하지 못했습니다'));
    fs.renameSync(`${dst}.tmp`, dst);
    return resolve(fs.readFileSync(dst));
  });
});
// docx 안의 그림 하나 → { type, data }. 이름은 word/media 바로 아래의 그림 파일만 받는다
const readImage = async (file, rawName) => {
  const name = String(rawName || '');
  if (!IMG_NAME.test(name)) throw new Error('그림 이름이 맞지 않습니다');
  const e = openZip(file).zip.find(`word/media/${name}`);
  if (!e) throw new Error('그림이 없습니다');
  const data = e.method === 0 ? e.raw : zlib.inflateRawSync(e.raw);
  const ext = path.extname(name).toLowerCase();
  if (ext === '.emf' || ext === '.wmf') return { type: 'image/png', data: await metafileToPng(data) };
  return { type: TYPES[ext], data };
};

module.exports = { renderDocx, readImage };

if (require.main === module) {
  const [src, dst] = process.argv.slice(2);
  if (!src) { console.log('사용법: cert-view.cjs <docx> [out.html]'); process.exit(1); }
  const t = Date.now(); const html = renderDocx(src);
  if (dst) fs.writeFileSync(dst, html, 'utf8');
  console.log(`${path.basename(src)}: ${html.length} 글자, ${Date.now() - t}ms`);
}
