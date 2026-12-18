// =====================================================================
// 실행 영상용 민감 정보 가리기  —  --env maskSensitive=true 일 때만 동작
//
// 영상을 밖에 보여 줄 때 쓰는 옵션이다. 화면의 글자는 바꾸지 않고(검증에 영향 없음)
// 해당 요소에 CSS blur 만 건다.
//   - 제품 화면 : IP · MAC · 메일 · PC 이름 패턴, 그리고 사용자 명/ID · IP · MAC 같은 열의 셀
//   - Cypress 화면(주소창 · 명령 로그) : 서버 주소, API 경로, 쿼리 문자열, DB 조회문
// 평소 실행(옵션 없음)에는 아무 영향이 없다.
// =====================================================================
if (Cypress.env('maskSensitive')) {
  const BLUR = 'blur(6px)';
  const VALUE = /\b\d{1,3}(?:\.\d{1,3}){3}\b|\b[0-9A-Fa-f]{2}(?:[:-][0-9A-Fa-f]{2}){3,}|[\w.+-]+@[\w-]+\.[\w.-]+|\b(?:DESKTOP|LAPTOP|WIN)-[A-Z0-9]{4,}/;
  // 명령 로그에 지나가는 것: 주소, API 경로, 쿼리 문자열, DB 조회
  const LOG = /https?:\/\/|\/tachyon\/|sp_code|user_id|group_cd|SELECT\s|queryDatabase|connectionconfig|password|\.xlsx|[?&][\w.]+=/i;
  // 이 이름의 열 · 항목은 값 전체를 가린다 (KR / EN / JP / CN)
  const COLS = ['사용자 명', '사용자명', '사용자 ID', '사용자ID', 'PC 명', 'PC명', '로컬 IP', '공인 IP', 'IP', 'MAC', '이메일', '연락처', '전화번호', '휴대폰',
    '요청자', '승인자', '신청자', '관리자 ID', '관리자 명', '작업자', '계정', 'ID', '이름', '시리얼', 'serial 번호', '관리번호',
    'User Name', 'User ID', 'PC Name', 'Local IP', 'Public IP', 'E-mail', 'Email', 'Requester', 'Approver', 'ユーザー名', 'ユーザーID', 'PC名', '用户名', '用户ID'];
  const isCol = (text) => { const t = String(text || '').replace(/\s+/g, ' ').trim(); return t.length > 0 && t.length < 24 && COLS.includes(t); };
  // 로그인 화면에서 입력한 계정 ID 는 기억해 두었다가, 같은 글자가 화면(오른쪽 위 계정 표시, 명령 로그)에 나오면 가린다
  const learned = new Set();
  const ID_INPUT = /user|login|account|아이디|사용자|id/i;
  const isIdInput = (el) => ID_INPUT.test(`${el.id} ${el.name} ${el.placeholder} ${el.getAttribute('autocomplete') || ''}`);
  const blur = (el) => { if (el && el.style && el.style.filter !== BLUR) el.style.filter = BLUR; };

  // 글자 검사: root 아래의 글자만 본다 (새로 그려진 부분만 넘겨받는다)
  const scanText = (doc, root, pattern) => {
    if (root.nodeType === 3) { checkText(root, pattern); return; }
    const walker = doc.createTreeWalker(root, 4 /* SHOW_TEXT */);
    let node;
    while ((node = walker.nextNode())) checkText(node, pattern);
  };
  const checkText = (node, pattern) => {
    const text = node.nodeValue;
    if (!text || text.length < 4) return;
    if (!pattern.test(text) && !learned.has(text.trim())) return;
    const parent = node.parentElement;
    if (parent && !/^(SCRIPT|STYLE|TEXTAREA)$/.test(parent.tagName)) blur(parent);
  };
  const checkInput = (doc, el, pattern) => {
    if (el.type === 'password' || el.type === 'checkbox' || el.type === 'radio' || !el.value) return;
    if (isIdInput(el)) { blur(el); if (el.value.trim().length >= 4 && /login/i.test(doc.location.pathname)) learned.add(el.value.trim()); return; }
    if (pattern.test(el.value) || learned.has(el.value.trim())) blur(el);
  };

  // 표의 민감한 열: 열 번호를 표 틀에 적어 두고 CSS 로 가린다 → 행 · 셀이 다시 그려져도 지연 없이 가려진다
  const MAX_COL = 60;
  const columnCss = () => Array.from({ length: MAX_COL }, (_, k) => `[data-mask-cols~="c${k + 1}"] tbody tr:not([aria-hidden="true"]) > td:nth-child(${k + 1})`).join(',\n') + ` { filter: ${BLUR}; }`;
  const markColumns = (doc) => {
    if (!doc.head) return;
    if (!doc.getElementById('mask-sensitive-css')) { const st = doc.createElement('style'); st.id = 'mask-sensitive-css'; st.textContent = columnCss(); doc.head.appendChild(st); }
    doc.querySelectorAll('table').forEach((table) => {
      const heads = table.querySelectorAll('thead tr:last-child th');
      if (!heads.length) return;
      const cols = []; heads.forEach((th, i) => { if (isCol(th.textContent)) cols.push(`c${i + 1}`); });
      // antd 는 머리와 본문을 다른 table 로 나눠 그리기도 한다 → 둘을 감싼 틀에 적는다
      const wrap = table.closest('.ant-table') || table;
      const value = cols.join(' ');
      if ((wrap.getAttribute('data-mask-cols') || '') !== value) { if (value) wrap.setAttribute('data-mask-cols', value); else wrap.removeAttribute('data-mask-cols'); }
    });
    // 상세 정보(이름 : 값) 표
    doc.querySelectorAll('.ant-descriptions-item-label').forEach((label) => {
      if (!isCol(label.textContent)) return;
      const value = label.nextElementSibling || (label.parentElement && label.parentElement.querySelector('.ant-descriptions-item-content'));
      if (value) blur(value);
    });
  };

  // 화면이 바뀌는 그 자리에서(그려지기 전에) 새로 생긴 부분만 검사한다.
  // MutationObserver 는 화면을 그리기 전에 불리므로 가려지지 않은 채 한 장면이라도 찍히는 일이 없다.
  // 문서 전체를 다시 훑지 않으므로 테스트 속도에는 영향이 없다.
  const watch = (win, pattern, structure) => {
    if (!win || win.__maskSensitive) return;
    win.__maskSensitive = true;
    const doc = win.document;
    const onRecords = (records) => {
      let tableChanged = false;
      for (const rec of records) {
        try {
          if (rec.type === 'characterData') { checkText(rec.target, pattern); if (structure) tableChanged = true; continue; }
          if (rec.type === 'attributes') { if (structure) checkInput(doc, rec.target, pattern); continue; }
          rec.addedNodes.forEach((n) => {
            if (n.nodeType === 3) { checkText(n, pattern); if (structure) tableChanged = true; return; }
            if (n.nodeType !== 1 || !n.isConnected) return;
            scanText(doc, n, pattern);
            if (!structure) return;
            if (/^(INPUT|TEXTAREA)$/.test(n.tagName)) checkInput(doc, n, pattern); else n.querySelectorAll('input, textarea').forEach((el) => checkInput(doc, el, pattern));
            if (!tableChanged && (/^(TABLE|THEAD|TBODY|TR|TH)$/.test(n.tagName) || n.closest('thead') || n.querySelector('th, .ant-descriptions-item-label'))) tableChanged = true;
          });
        } catch (e) { /* 가리기 실패가 테스트를 막지 않게 */ }
      }
      if (tableChanged) { try { markColumns(doc); } catch (e) { /* 무시 */ } }
    };
    try {
      new win.MutationObserver(onRecords).observe(doc, structure
        ? { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['value'] }
        : { subtree: true, childList: true, characterData: true });
    } catch (e) { /* 무시 */ }
    // 이미 그려져 있는 것 + 입력값처럼 DOM 변화 없이 바뀌는 것 대비 (가벼운 검사만, 1초 간격)
    const sweep = () => {
      try {
        if (!doc.body) return;
        if (structure) { doc.querySelectorAll('input, textarea').forEach((el) => checkInput(doc, el, pattern)); markColumns(doc); }
      } catch (e) { /* 무시 */ }
    };
    try { if (doc.body) scanText(doc, doc.body, pattern); } catch (e) { /* 무시 */ }
    sweep();
    if (structure) win.setInterval(sweep, 1000);
  };

  // 제품 화면: 새 문서가 만들어지는 순간(앱 코드가 돌기 전)에 건다
  Cypress.on('window:before:load', (win) => watch(win, VALUE, true));
  Cypress.on('window:load', (win) => watch(win, VALUE, true));
  // Cypress 화면(주소창 · 명령 로그)
  try { watch(window.top, new RegExp(`${VALUE.source}|${LOG.source}`, 'i'), false); } catch (e) { /* 무시 */ }
}
