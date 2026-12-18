// 인증 문서 수정 요청 목록
//
// 콘솔의 "수정 요청" 칸에 적은 요청을 파일에 쌓아 두고, Claude 데스크톱 앱에서 읽어 처리한다.
// 콘솔은 요청을 받기만 하고 문서를 고치지 않는다 (Claude API 를 쓰지 않는다).
//
//   node scripts/cert-requests.cjs list [--all]
//       대기 중인 요청을 보여 준다 (--all: 처리한 것까지)
//   node scripts/cert-requests.cjs done --id <번호> --result-file <txt> [--status done|hold]
//       처리 결과를 적는다. hold = 결정이 필요해 보류
//   node scripts/cert-requests.cjs log --text-file <txt> --result-file <txt> [--doc <문서 이름>] [--status done|hold]
//       콘솔을 거치지 않고 데스크톱 앱 대화에서 바로 처리한 일을 처리 결과와 함께 목록에 남긴다
//   node scripts/cert-requests.cjs start [--ids 1,2]   처리 시작 표시 (콘솔에 진행 막대) · unstart 로 되돌림
//   node scripts/cert-requests.cjs publish [--html <확인사항 정리 문서>] [--docs <수정본 폴더>]
//       데스크톱 앱에서 갱신한 정리 문서 · 수정본(docx)을 콘솔에서 열 수 있게 복사한다
//
//   → cypress/results/cert-doc/.requests.json , CC_문서_확인사항_정리.html
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = process.env.CERT_OUT_DIR || path.join(ROOT, 'cypress', 'results', 'cert-doc');
const FILE = path.join(OUT_DIR, '.requests.json');
const TEXT_MAX = 2000;
const RESULT_MAX = 4000;
const KEEP_MAX = 300;
const STATUS = ['pending', 'done', 'hold'];

const clean = (s, max) => String(s == null ? '' : s).replace(/\r\n?/g, '\n').replace(/[\x00-\x08\x0b-\x1f]/g, '').trim().slice(0, max);
const readAll = () => {
  try { const j = JSON.parse(fs.readFileSync(FILE, 'utf8')); return Array.isArray(j.requests) ? j.requests : []; } catch (e) { return []; }
};
// 쓰는 도중에 읽혀도 깨진 파일이 보이지 않게 임시 파일에 쓰고 바꿔치기한다
const writeAll = (requests) => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const tmp = `${FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ requests }, null, 1), 'utf8');
  fs.renameSync(tmp, FILE);
};
const list = () => readAll().slice().sort((a, b) => b.id - a.id);

const add = ({ doc, text }) => {
  const body = clean(text, TEXT_MAX + 1);
  if (!body) throw new Error('요청 내용을 적어 주세요');
  if (body.length > TEXT_MAX) throw new Error(`요청은 ${TEXT_MAX}자까지 적을 수 있습니다`);
  const all = readAll();
  const item = { id: all.reduce((m, r) => Math.max(m, r.id), 0) + 1, createdAt: new Date().toISOString(), doc: clean(doc, 200), text: body, status: 'pending', result: '', doneAt: '' };
  all.push(item);
  // 오래된 처리 완료 건부터 덜어 낸다 (대기 · 보류는 남긴다)
  while (all.length > KEEP_MAX) { const i = all.findIndex((r) => r.status === 'done'); if (i < 0) break; all.splice(i, 1); }
  writeAll(all);
  return item;
};
// 대기 중인 요청만 취소할 수 있다
const cancel = (id) => {
  const all = readAll(); const i = all.findIndex((r) => r.id === Number(id));
  if (i < 0) throw new Error('요청을 찾을 수 없습니다');
  if (all[i].status !== 'pending') throw new Error('이미 처리한 요청은 취소할 수 없습니다');
  if (all[i].startedAt) throw new Error('처리 중인 요청은 취소할 수 없습니다');
  all.splice(i, 1); writeAll(all);
};
// 대기 중인 요청만 고칠 수 있다 (등록 시각 · 번호는 그대로 두고 고친 시각을 적는다)
const edit = (id, { doc, text }) => {
  const body = clean(text, TEXT_MAX + 1);
  if (!body) throw new Error('요청 내용을 적어 주세요');
  if (body.length > TEXT_MAX) throw new Error(`요청은 ${TEXT_MAX}자까지 적을 수 있습니다`);
  const all = readAll(); const r = all.find((x) => x.id === Number(id));
  if (!r) throw new Error('요청을 찾을 수 없습니다');
  if (r.status !== 'pending') throw new Error('이미 처리한 요청은 고칠 수 없습니다');
  if (r.startedAt) throw new Error('처리 중인 요청은 고칠 수 없습니다');
  r.doc = clean(doc, 200); r.text = body; r.editedAt = new Date().toISOString();
  writeAll(all);
  return r;
};
// 처리를 시작한 요청에 표시를 남긴다 (콘솔이 진행 막대를 그린다). ids 가 비면 대기 중인 요청 전부.
// 같이 시작한 요청은 같은 batch 값을 가진다: 진행률 = 그 묶음에서 처리가 끝난 건수 / 묶음 전체
const start = (ids) => {
  const want = (ids || []).map(Number).filter(Boolean); const all = readAll(); const batch = Date.now(); const now = new Date().toISOString();
  const rows = all.filter((r) => r.status === 'pending' && (!want.length || want.includes(r.id)));
  rows.forEach((r) => { r.startedAt = now; r.batch = batch; });
  if (rows.length) writeAll(all);
  return rows;
};
// 처리를 멈췄을 때 표시를 지운다 (대기로 되돌림)
const unstart = () => {
  const all = readAll(); const rows = all.filter((r) => r.status === 'pending' && r.startedAt);
  rows.forEach((r) => { delete r.startedAt; delete r.batch; });
  if (rows.length) writeAll(all);
  return rows;
};
const finish = (id, status, result) => {
  if (!STATUS.includes(status) || status === 'pending') throw new Error('status 는 done 또는 hold');
  const all = readAll(); const r = all.find((x) => x.id === Number(id));
  if (!r) throw new Error(`요청 ${id} 을(를) 찾을 수 없습니다`);
  r.status = status; r.result = clean(result, RESULT_MAX); r.doneAt = new Date().toISOString();
  writeAll(all);
  return r;
};

// 콘솔에 등록하지 않고 데스크톱 앱 대화에서 바로 처리한 일을 목록에 남긴다 (via: 'desktop' 으로 구분)
const log = ({ doc, text, result, status }) => {
  const st = status || 'done';
  if (st !== 'done' && st !== 'hold') throw new Error('status 는 done 또는 hold');
  if (!clean(result, RESULT_MAX)) throw new Error('처리 결과를 적어 주세요');
  const item = add({ doc, text });
  const all = readAll(); const r = all.find((x) => x.id === item.id);
  r.via = 'desktop'; r.status = st; r.result = clean(result, RESULT_MAX); r.doneAt = new Date().toISOString();
  writeAll(all);
  return r;
};

// 데스크톱 앱에서 고쳐 쓰는 확인사항 정리 문서를 콘솔에서 열 수 있게 결과 폴더에 복사한다.
// 콘솔은 이 문서를 스크립트 없이 격리해서 보여 주므로, 스크립트가 든 파일은 받지 않는다.
const NOTES_NAME = 'CC_문서_확인사항_정리.html';
const publish = (src) => {
  if (!src || !/\.html$/i.test(src) || !fs.existsSync(src)) throw new Error('html 파일을 지정하세요');
  const html = fs.readFileSync(src, 'utf8');
  if (/<script\b/i.test(html)) throw new Error('스크립트가 든 문서는 올리지 않습니다');
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const dst = path.join(OUT_DIR, NOTES_NAME); const tmp = `${dst}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, html, 'utf8'); fs.renameSync(tmp, dst);
  return dst;
};
// 작업 폴더의 수정본(docx)을 콘솔 문서 폴더(docs/cert)에 맞춰 넣는다 → 콘솔의 "수정 중인 문서"에서 바로 열람.
// 콘솔에 "_수정본" 없는 이름으로 올라가 있는 문서는 그 이름을 그대로 쓴다. 바뀐 파일만 복사한다.
const DOC_DIR = path.join(ROOT, 'docs', 'cert');
const syncDocs = (dir) => {
  if (!dir || !fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) throw new Error('수정본이 있는 폴더를 지정하세요');
  fs.mkdirSync(DOC_DIR, { recursive: true });
  const copied = [];
  fs.readdirSync(dir).filter((n) => /_수정본\.docx$/i.test(n) && !n.startsWith('~$') && !n.startsWith('.')).forEach((n) => {
    const src = path.join(dir, n); const plain = path.join(DOC_DIR, n.replace(/_수정본(?=\.docx$)/i, ''));
    const dst = !fs.existsSync(path.join(DOC_DIR, n)) && fs.existsSync(plain) ? plain : path.join(DOC_DIR, n);
    const a = fs.statSync(src); const b = fs.existsSync(dst) ? fs.statSync(dst) : null;
    if (b && b.size === a.size && Math.abs(b.mtimeMs - a.mtimeMs) < 2000) return;
    const tmp = `${dst}.${process.pid}.tmp`;
    fs.copyFileSync(src, tmp); fs.utimesSync(tmp, a.atime, a.mtime); fs.renameSync(tmp, dst);
    copied.push(path.basename(dst));
  });
  return copied;
};

module.exports = { list, add, log, edit, cancel, start, unstart, finish, publish, syncDocs, FILE, TEXT_MAX, NOTES_NAME };

if (require.main === module) {
  const argv = process.argv.slice(2);
  const opt = (name) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : ''; };
  try {
    if (argv[0] === 'list') {
      const rows = list().filter((r) => argv.includes('--all') || r.status !== 'done').reverse();
      if (!rows.length) console.log('대기 중인 요청이 없습니다.');
      rows.forEach((r) => console.log(`#${r.id} [${r.status}] ${r.createdAt} | 문서: ${r.doc || '(전체)'}\n${r.text}${r.result ? `\n→ ${r.result}` : ''}\n`));
    } else if (argv[0] === 'log') {
      const rd = (name) => (opt(name) ? fs.readFileSync(opt(name), 'utf8') : '');
      const r = log({ doc: opt('doc'), text: rd('text-file'), result: rd('result-file'), status: opt('status') });
      console.log(`#${r.id} 기록 (${r.status})`);
    } else if (argv[0] === 'start') {
      const rows = start(String(opt('ids') || '').split(','));
      console.log(rows.length ? `처리 시작: ${rows.map((r) => `#${r.id}`).join(' ')}` : '대기 중인 요청이 없습니다.');
    } else if (argv[0] === 'unstart') {
      console.log(`대기로 되돌림: ${unstart().length}건`);
    } else if (argv[0] === 'done') {
      const file = opt('result-file');
      const r = finish(opt('id'), opt('status') || 'done', file ? fs.readFileSync(file, 'utf8') : '');
      console.log(`#${r.id} → ${r.status}`);
    } else if (argv[0] === 'publish') {
      if (opt('html')) console.log(`콘솔에 반영: ${publish(opt('html'))}`);
      if (opt('docs')) { const c = syncDocs(opt('docs')); console.log(`수정본 ${c.length}개 갱신${c.length ? `: ${c.join(', ')}` : ''}`); }
      if (!opt('html') && !opt('docs')) throw new Error('--html 또는 --docs 를 지정하세요');
    } else {
      console.log('사용법: cert-requests.cjs list [--all] | log --text-file <txt> --result-file <txt> [--doc <문서>] | start [--ids 1,2] | unstart | done --id <번호> --result-file <txt> [--status done|hold] | publish --html <정리 문서>');
      process.exit(1);
    }
  } catch (e) { console.error(`✖ ${e.message}`); process.exit(1); }
}
