// =====================================================================
// 테스트 결과를 Microsoft Teams 채널로 전송
//
// Teams 의 "Workflows" 앱이 제공하는 수신 웹훅(Incoming Webhook)으로
// Adaptive Card 를 보낸다. cypress run 이 끝나면 after:run 에서 자동 호출되고,
// 직접 보낼 수도 있다:
//
//   node scripts/teams-notify.cjs            마지막 실행 결과 전송
//   node scripts/teams-notify.cjs --dry-run  보낼 카드 JSON 만 출력 (전송 안 함)
//
// 설정 (둘 중 하나, 환경변수가 우선):
//   1) 환경변수
//        TEAMS_WEBHOOK_URL   Teams Workflows 웹훅 URL (필수)
//        REPORT_SHARE_DIR    보고서 HTML/XLSX 를 복사해 둘 공유 폴더 (선택, 예: \\nas\qa\e2e-report)
//        REPORT_BASE_URL     카드의 "보고서 열기" 링크 앞부분 (선택, 예: https://sharepoint.../e2e-report)
//        TEAMS_NOTIFY_ON     always(기본) | failure  — failure 면 실패가 있을 때만 전송
//   2) scripts/teams.config.json  (git 에 올라가지 않음)
//        { "webhookUrl": "...", "shareDir": "...", "baseUrl": "...", "notifyOn": "always" }
//
// 웹훅 URL 만드는 법 (Teams):
//   채널 ··· 메뉴 → 워크플로 → "웹후크 요청을 받으면 채널에 게시" 템플릿 → 채널 선택 → 생성
//   → 표시되는 URL 을 TEAMS_WEBHOOK_URL 에 넣는다.
//
// 웹훅은 파일 첨부를 지원하지 않는다. 보고서 파일은 REPORT_SHARE_DIR 로 복사하고
// REPORT_BASE_URL 로 링크를 만든다. 둘 다 없으면 로컬 경로만 카드에 적는다.
// =====================================================================
const fs = require('fs');
const path = require('path');
const { collect, generate, fmtDate, fmtMs } = require('./test-report.cjs');

const ROOT = path.resolve(__dirname, '..');
const CONFIG_FILE = path.join(__dirname, 'teams.config.json');
const REPORT_DIR = path.join(ROOT, 'cypress/results/report');
const MAX_FAILS_IN_CARD = 10;

const loadConfig = () => {
  const file = fs.existsSync(CONFIG_FILE) ? JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')) : {};
  return {
    webhookUrl: process.env.TEAMS_WEBHOOK_URL || file.webhookUrl || '',
    shareDir: process.env.REPORT_SHARE_DIR || file.shareDir || '',
    baseUrl: process.env.REPORT_BASE_URL || file.baseUrl || '',
    notifyOn: (process.env.TEAMS_NOTIFY_ON || file.notifyOn || 'always').toLowerCase(),
  };
};

const isConfigured = () => Boolean(loadConfig().webhookUrl);

// 보고서 파일을 공유 폴더로 복사하고, 카드에 넣을 링크/경로를 돌려준다
const publishReport = ({ htmlPath, xlsxPath }, { shareDir, baseUrl }) => {
  let html = htmlPath;
  let xlsx = xlsxPath;
  if (shareDir) {
    fs.mkdirSync(shareDir, { recursive: true });
    html = path.join(shareDir, path.basename(htmlPath));
    xlsx = path.join(shareDir, path.basename(xlsxPath));
    fs.copyFileSync(htmlPath, html);
    fs.copyFileSync(xlsxPath, xlsx);
  }
  const link = (p) => (baseUrl ? `${baseUrl.replace(/\/$/, '')}/${encodeURIComponent(path.basename(p))}` : null);
  return { htmlPath: html, xlsxPath: xlsx, htmlUrl: link(html), xlsxUrl: link(xlsx) };
};

// Adaptive Card 본문
const buildCard = ({ meta, sum, sections, tests, errors, langIssues }, files) => {
  const failed = tests.filter((t) => t.state === 'failed');
  const skipped = sum.pending + sum.skipped;
  const pass = sum.failed === 0;
  const failedSections = sections.filter((s) => s.failed);

  const facts = [
    { title: '결과', value: `✅ ${sum.passed} 성공  ·  ❌ ${sum.failed} 실패  ·  ⏭ ${skipped} 스킵  (전체 ${sum.total})` },
    { title: '성공률', value: `${sum.passRate}%` },
    { title: '환경', value: `${meta.mode} / ${meta.lang} / ${meta.browser}` },
    { title: '실행', value: `${fmtDate(meta.startedAt)} ~ ${fmtDate(meta.endedAt)} (${fmtMs(meta.duration)})` },
    { title: '감지 오류 / 언어팩 누락', value: `${errors.totalCount || 0}건 / ${(langIssues.issues || []).length}개 페이지` },
  ];

  const body = [
    {
      type: 'Container',
      style: pass ? 'good' : 'attention',
      bleed: true,
      items: [{
        type: 'TextBlock', size: 'Large', weight: 'Bolder', wrap: true,
        text: `${pass ? '✅ PASS' : '❌ FAIL'}  E2E 자동화 테스트 결과 — ${meta.mode} (${meta.lang})`,
      }],
    },
    { type: 'FactSet', facts },
  ];

  if (failedSections.length) {
    body.push({ type: 'TextBlock', weight: 'Bolder', text: '실패 섹션', spacing: 'Medium' });
    body.push({
      type: 'TextBlock', wrap: true,
      text: failedSections.map((s) => `• ${s.section} — 실패 ${s.failed}/${s.executed}`).join('\n'),
    });
  }

  if (failed.length) {
    body.push({ type: 'TextBlock', weight: 'Bolder', text: `실패 테스트 (${failed.length}건)`, spacing: 'Medium' });
    const lines = failed.slice(0, MAX_FAILS_IN_CARD).map((t) => {
      const firstLine = (t.error || '').split('\n')[0].slice(0, 160);
      return `• **${t.id || '-'}** ${t.name}\n  ${firstLine}`;
    });
    if (failed.length > MAX_FAILS_IN_CARD) lines.push(`… 외 ${failed.length - MAX_FAILS_IN_CARD}건은 보고서 참조`);
    body.push({ type: 'TextBlock', wrap: true, text: lines.join('\n\n') });
  }

  body.push({
    type: 'TextBlock', size: 'Small', isSubtle: true, wrap: true, spacing: 'Medium',
    text: files.htmlUrl ? '' : `보고서 파일: ${files.htmlPath}`,
  });

  const actions = [];
  if (files.htmlUrl) actions.push({ type: 'Action.OpenUrl', title: '📄 HTML 보고서 열기', url: files.htmlUrl });
  if (files.xlsxUrl) actions.push({ type: 'Action.OpenUrl', title: '📊 Excel 보고서', url: files.xlsxUrl });

  return {
    type: 'message',
    attachments: [{
      contentType: 'application/vnd.microsoft.card.adaptive',
      contentUrl: null,
      content: {
        $schema: 'http://adaptivecards.io/schemas/adaptive-card.json',
        type: 'AdaptiveCard',
        version: '1.4',
        msteams: { width: 'Full' },
        body: body.filter((b) => b.text !== ''),
        ...(actions.length ? { actions } : {}),
      },
    }],
  };
};

const post = async (webhookUrl, payload) => {
  const res = await fetch(webhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Teams 전송 실패: HTTP ${res.status} ${text.slice(0, 300)}`);
  }
};

// 마지막 실행 결과를 Teams 로 보낸다.
//   reportFiles: generate() 가 돌려준 { htmlPath, xlsxPath } — 없으면 latest.* 를 쓴다
const notify = async ({ reportFiles, dryRun = false } = {}) => {
  const cfg = loadConfig();
  if (!cfg.webhookUrl && !dryRun) {
    throw new Error('TEAMS_WEBHOOK_URL 이 설정되지 않았습니다. (환경변수 또는 scripts/teams.config.json)');
  }

  const data = collect();
  if (cfg.notifyOn === 'failure' && data.sum.failed === 0) {
    return { sent: false, reason: 'TEAMS_NOTIFY_ON=failure 이고 실패가 없어 전송하지 않음' };
  }

  const srcFiles = reportFiles || {
    htmlPath: path.join(REPORT_DIR, 'latest.html'),
    xlsxPath: path.join(REPORT_DIR, 'latest.xlsx'),
  };
  if (!fs.existsSync(srcFiles.htmlPath)) {
    // 보고서가 아직 없으면 먼저 만든다
    const g = generate();
    srcFiles.htmlPath = g.htmlPath;
    srcFiles.xlsxPath = g.xlsxPath;
  }

  const files = dryRun && !cfg.shareDir ? { ...srcFiles, htmlUrl: null, xlsxUrl: null } : publishReport(srcFiles, cfg);
  const card = buildCard(data, files);

  if (dryRun) return { sent: false, reason: 'dry-run', card };
  await post(cfg.webhookUrl, card);
  return { sent: true, files };
};

module.exports = { notify, isConfigured };

if (require.main === module) {
  const dryRun = process.argv.includes('--dry-run');
  notify({ dryRun })
    .then((r) => {
      if (r.card) console.log(JSON.stringify(r.card, null, 2));
      console.log(r.sent ? `Teams 전송 완료 (${r.files.htmlUrl || r.files.htmlPath})` : `전송 안 함: ${r.reason}`);
    })
    .catch((e) => { console.error(e.message); process.exit(2); });
}
