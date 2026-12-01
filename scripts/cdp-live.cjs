// =====================================================================
// 실시간 화면 — 실행 중인 Cypress 브라우저 화면을 품질 점검 콘솔에서 보여 준다
//
// Cypress 가 띄운 브라우저(Electron·Chrome·Edge)는 CYPRESS_REMOTE_DEBUGGING_PORT 로 지정한
// 포트(127.0.0.1 전용)에 DevTools 프로토콜을 연다. 여기에 붙어 Page.startScreencast 로
// 화면 프레임(JPEG)을 받아 최신 한 장만 메모리에 들고 있는다.
//
//   - 누군가 화면을 보고 있을 때(watch() 호출)만 연결하고, 안 보면 몇 초 뒤 끊는다
//   - 보기만 한다. 페이지에 입력·이동 같은 명령은 보내지 않는다
//   - Node 20 에는 WebSocket 클라이언트가 없어 필요한 만큼만 직접 구현했다 (의존성 없음)
// =====================================================================
const http = require('http');
const net = require('net');
const crypto = require('crypto');

// ── 최소 WebSocket 클라이언트 (텍스트 프레임만) ───────────────────────
const wsConnect = (url, { onOpen, onMessage, onClose }) => {
  const u = new URL(url);
  const sock = net.connect(Number(u.port), u.hostname);
  let chunks = []; let size = 0; let upgraded = false; let closed = false; let parts = [];
  const close = () => { if (closed) return; closed = true; sock.destroy(); onClose(); };
  const take = () => { const b = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks, size); chunks = [b]; return b; };
  const drop = (b, n) => { const rest = b.subarray(n); chunks = rest.length ? [rest] : []; size = rest.length; };
  const frame = (opcode, payload) => {
    const len = payload.length; const mask = crypto.randomBytes(4);
    let head;
    if (len < 126) head = Buffer.from([0x80 | opcode, 0x80 | len]);
    else if (len < 65536) { head = Buffer.alloc(4); head[0] = 0x80 | opcode; head[1] = 0x80 | 126; head.writeUInt16BE(len, 2); }
    else { head = Buffer.alloc(10); head[0] = 0x80 | opcode; head[1] = 0x80 | 127; head.writeBigUInt64BE(BigInt(len), 2); }
    const body = Buffer.from(payload);
    for (let i = 0; i < len; i += 1) body[i] ^= mask[i % 4];
    if (!closed) sock.write(Buffer.concat([head, mask, body]));
  };
  const parse = () => {
    for (;;) {
      if (size < 2) return;
      const b = take();
      if (!upgraded) {
        const end = b.indexOf('\r\n\r\n');
        if (end < 0) return;
        if (!/^HTTP\/1\.1 101/.test(b.subarray(0, end).toString('latin1'))) { close(); return; }
        upgraded = true; drop(b, end + 4); onOpen();
        continue;
      }
      let len = b[1] & 0x7f; let off = 2;
      if (len === 126) { if (b.length < 4) return; len = b.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (b.length < 10) return; len = Number(b.readBigUInt64BE(2)); off = 10; }
      if (len > 64 * 1024 * 1024) { close(); return; }
      if (b.length < off + len) return;
      const fin = b[0] & 0x80; const opcode = b[0] & 0x0f;
      const payload = Buffer.from(b.subarray(off, off + len));
      drop(b, off + len);
      if (opcode === 8) { close(); return; }
      if (opcode === 9) { frame(10, payload); continue; }
      if (opcode === 1 || opcode === 0) {
        parts.push(payload);
        if (fin) { const text = Buffer.concat(parts).toString('utf8'); parts = []; onMessage(text); }
      }
    }
  };
  sock.on('connect', () => {
    sock.write(`GET ${u.pathname}${u.search} HTTP/1.1\r\nHost: ${u.host}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n`
      + `Sec-WebSocket-Key: ${crypto.randomBytes(16).toString('base64')}\r\nSec-WebSocket-Version: 13\r\n\r\n`);
  });
  sock.on('data', (d) => { chunks.push(d); size += d.length; try { parse(); } catch (e) { close(); } });
  sock.on('error', close);
  sock.on('close', close);
  return { send: (text) => frame(1, Buffer.from(text, 'utf8')), close };
};

const getJson = (url) => new Promise((resolve, reject) => {
  const req = http.get(url, { timeout: 1500 }, (res) => {
    let d = ''; res.setEncoding('utf8');
    res.on('data', (c) => { d += c; });
    res.on('end', () => { try { resolve(JSON.parse(d)); } catch (e) { reject(e); } });
  });
  req.on('timeout', () => req.destroy(new Error('timeout')));
  req.on('error', reject);
});

// 비어 있는 포트 하나를 고른다 (실행마다 새로 골라 다른 프로그램과 겹치지 않게)
const freePort = () => new Promise((resolve, reject) => {
  const s = net.createServer();
  s.unref();
  s.on('error', reject);
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

// ── 화면 받아 오기 ───────────────────────────────────────────────────
const IDLE_MS = 8000;   // 보는 사람이 없으면 이만큼 뒤에 연결을 끊는다
const live = { port: 0, ws: null, busy: false, frame: null, frameAt: 0, watchedAt: 0, seq: 0, retryAt: 0 };

const disconnect = () => { const w = live.ws; live.ws = null; if (w) w.close(); };

const connect = async () => {
  if (live.busy || live.ws || !live.port || Date.now() < live.retryAt) return;
  live.busy = true;
  try {
    const list = await getJson(`http://127.0.0.1:${live.port}/json/list`);
    const pages = list.filter((t) => t.type === 'page' && t.webSocketDebuggerUrl && !/^devtools:/.test(t.url));
    // Cypress 실행 화면(…/__/#/specs/runner…)을 고른다. 아직 없으면 다음에 다시
    const target = pages.find((t) => /\/__\//.test(t.url)) || pages.find((t) => /^https?:/.test(t.url));
    if (!target || !live.port) { live.retryAt = Date.now() + 1000; return; }
    const ws = wsConnect(target.webSocketDebuggerUrl, {
      onOpen: () => {
        live.seq += 1;
        ws.send(JSON.stringify({ id: live.seq, method: 'Page.startScreencast', params: { format: 'jpeg', quality: 55, maxWidth: 1280, maxHeight: 900, everyNthFrame: 2 } }));
      },
      onMessage: (text) => {
        let m; try { m = JSON.parse(text); } catch (e) { return; }
        if (m.method !== 'Page.screencastFrame') return;
        live.frame = Buffer.from(m.params.data, 'base64'); live.frameAt = Date.now();
        live.seq += 1;
        ws.send(JSON.stringify({ id: live.seq, method: 'Page.screencastFrameAck', params: { sessionId: m.params.sessionId } }));
      },
      onClose: () => { if (live.ws === ws) live.ws = null; live.retryAt = Date.now() + 1000; },
    });
    live.ws = ws;
  } catch (e) {
    live.retryAt = Date.now() + 1000; // 브라우저가 아직 안 떴거나 이미 닫혔다
  } finally { live.busy = false; }
};

setInterval(() => {
  if (!live.ws || Date.now() - live.watchedAt < IDLE_MS) return;
  live.seq += 1;
  try { live.ws.send(JSON.stringify({ id: live.seq, method: 'Page.stopScreencast' })); } catch (e) { /* 이미 끊김 */ }
  setTimeout(disconnect, 200);
}, 2000).unref();

module.exports = {
  freePort,
  // 실행 시작: 이 포트의 브라우저를 대상으로 삼는다
  start: (port) => { disconnect(); Object.assign(live, { port, frame: null, frameAt: 0, retryAt: 0 }); },
  // 실행 종료: 연결과 마지막 화면을 버린다
  stop: () => { live.port = 0; disconnect(); live.frame = null; },
  // 화면 요청이 올 때마다 부른다. 최신 프레임(없으면 null)을 돌려준다
  watch: () => { live.watchedAt = Date.now(); if (live.port && !live.ws) connect(); return live.frame ? { jpeg: live.frame, at: live.frameAt } : null; },
};
