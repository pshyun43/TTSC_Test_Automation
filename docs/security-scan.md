# 보안 취약점 스캔 (Cypress + OWASP ZAP)

Cypress E2E 테스트가 로그인부터 전 화면·팝업을 순회하며 발생시킨 트래픽을
OWASP ZAP 프록시가 가로채 취약점을 분석한다. 인증된 화면까지 커버하므로
로그인 뒤를 못 보는 일반 스캐너보다 커버리지가 넓다.

> 연결 방식: 브라우저 프록시를 덮어쓰지 않고 **업스트림 프록시 체인**을 쓴다 —
> `브라우저 → Cypress(자체 프록시) → ZAP → 서버`. Cypress가 기본 지원하는
> `HTTP_PROXY`/`HTTPS_PROXY` 환경변수로 Cypress의 상류 트래픽만 ZAP으로 보낸다.
> (브라우저 `--proxy-server`를 ZAP으로 덮으면 Cypress 제어 채널이 끊겨
> "browser never connected"로 실패하므로 그 방식은 쓰지 않는다.)

```
Cypress 브라우저 ──▶ Cypress 프록시 ──▶ ZAP 데몬 ──▶ TTS/TTSC_STG 서버
                                 ├─ Passive Scan: 지나가는 트래픽 실시간 분석 (안전)
                                 ├─ Active Scan: 공격 페이로드 주입 (스테이징 전용)
                                 └─ HTML/JSON 리포트 → cypress/results/
```

## 로컬 실행

### macOS / Linux (bash)

```bash
ZAP_API_KEY=ttsc-zap-key npm run zap:start   # 1) ZAP 데몬 기동
npm run test:security                        # 2) 프록시 체인으로 실행 + 리포트
open cypress/results/zap-report.html         # 3) 결과 확인
npm run zap:stop                             # 4) 종료
```

### Windows (PowerShell)

**한 번에 실행 (권장)** — `scripts/zap-scan.ps1` 을 옵션 없이 실행하면 번호 메뉴가 뜬다
(1 Passive, 2 Passive+Active, 3 보고서만, 4 상태, 5 정지). 번호를 고르면 ZAP 기동·대기·
Cypress 프록시 실행·보고서 생성·열기까지 자동으로 진행된다. 메뉴 없이 쓰려면 `-Active`,
`-ReportOnly`, `-Status`, `-Stop`, `-Mode TTS` 등 옵션을 붙인다(전체 옵션은 스크립트 상단 주석).
npm 별칭: `zap:scan`, `zap:scan:active`, `zap:status`, `zap:stop-scan`.

```powershell
.\scripts\zap-scan.ps1
```

**수동 실행** — 단계를 직접 제어하려면 아래처럼 지정한다. `npm run` 스크립트의 인라인
환경변수 문법은 PowerShell에서 안 먹으므로 `$env:` 로 직접 지정한다:

```powershell
# 1) ZAP 데몬 (Docker 직접 실행)
docker run -d --name ttsc-zap -p 8090:8090 zaproxy/zap-stable zap.sh -daemon `
  -host 0.0.0.0 -port 8090 -config api.key=ttsc-zap-key `
  -config api.addrs.addr.name=.* -config api.addrs.addr.regex=true

# 2) Cypress를 ZAP으로 체인시켜 실행
$env:HTTP_PROXY="http://localhost:8090"
$env:HTTPS_PROXY="http://localhost:8090"
$env:NODE_TLS_REJECT_UNAUTHORIZED="0"
npx cypress run

# 3) 트래픽이 잡혔는지 확인 (0이 아니어야 함)
curl "http://localhost:8090/JSON/core/view/numberOfMessages/?apikey=ttsc-zap-key"

# 4) 리포트 생성
$env:ZAP_API="http://localhost:8090"; $env:ZAP_API_KEY="ttsc-zap-key"
node scripts/zap-report.js

# 5) 종료
docker rm -f ttsc-zap
```

핵심은 **`HTTP_PROXY`/`HTTPS_PROXY`를 ZAP으로 지정**하는 것이다. Cypress가
자기 상류 트래픽을 ZAP으로 흘려보내므로 브라우저 제어 채널은 그대로 유지된다.
자체 서명 인증서 때문에 `NODE_TLS_REJECT_UNAUTHORIZED=0`이 필요하다.

## 생성되는 리포트

`node scripts/zap-report.js` 실행 시 `cypress/results/`에 세 파일이 자동 저장된다.

| 파일 | 용도 |
|---|---|
| `OWASP_ZAP_관리자콘솔_취약점점검보고서_{작성시각}.html` | **한글 점검 보고서** — 표지(문서 정보·결재란) → 목차 → 요약(위험도 타일·분포·종합 의견·주요 항목) → 개요·절차 → 위험도 기준 → 항목별 상세(설명·영향·대상·**수동 점검 방법·조치 방법·조치 후 검증**) → 조치 계획(우선순위·추적표) → 부록(공통 점검 절차·오탐 기준·용어). 인쇄(Ctrl+P)로 PDF 저장. 작성시각은 `YYYYMMDD_HHMMSS` |
| `zap-report.html` | ZAP 원본 상세 리포트 |
| `zap-report.json` | CI/사후 분석용 기계 판독 데이터 |

한글 보고서는 경보명을 `scripts/zap-report.js`의 `ALERT_KO` 사전으로 한글화하고
항목별 수동 점검(`manual`/`manualCode`)·조치(`fix`/`fixCode`)·검증(`verify`) 절차를 붙인다.
사전에 없는 새 경보는 ZAP 원문(영문 설명·조치)으로 자동 대체되므로, 자주 나오는 항목만
사전에 추가하면 된다. 명령 예시의 `<대상>` 은 경보 URL 에서 추정한 호스트로 자동 치환된다.

스캔을 다시 하지 않고 마지막 `zap-report.json` 으로 한글 보고서만 다시 만들 때(사전 문구
수정 후 재생성 등)는 ZAP 없이 아래를 실행한다:

```powershell
node scripts/zap-report.js --render                      # cypress/results/zap-report.json 사용
node scripts/zap-report.js --render path\to\zap-report.json
```

표지 문구는 env로 조정한다:

```
ZAP_TARGET_NAME="TTS 웹 콘솔"   # 보고서 제목의 대상 이름
ZAP_TARGET="https://10.10.138.230"  # 표지에 표시할 대상 URL
```

## GitHub Actions 실행

`.github/workflows/security-zap.yml` (self-hosted 러너, 내부망 접근).

- **수동 실행**: Actions 탭 → "Security Scan" → `fail_on`(위험도 임계값),
  `active_scan`(active scan 여부) 선택 후 실행
- **정기 실행**: 매주 일요일 18:00 UTC (월요일 새벽 KST)
- 결과는 `zap-security-report` 아티팩트로 업로드
- Secret 필요: `ZAP_API_KEY`

## 환경변수

| 변수 | 설명 | 기본값 |
|---|---|---|
| `HTTP_PROXY` / `HTTPS_PROXY` | 설정 시 Cypress 상류 트래픽이 이 프록시(ZAP)를 통과 | (미설정) |
| `NODE_TLS_REJECT_UNAUTHORIZED` | `0` 이면 ZAP 자체 서명 인증서를 통과 (스캔 시 필요) | (미설정) |
| `ZAP_FALSE_POSITIVES` | 오탐 확정 경보를 리포트에서 제외 (경보명 또는 Plugin ID, 쉼표 구분) | (없음) |
| `ZAP_API` | 리포트 스크립트가 호출할 ZAP 데몬 주소 | `http://localhost:8090` |
| `ZAP_API_KEY` | ZAP api.key | (없음) |
| `ZAP_FAIL_ON` | 이 위험도 이상 발견 시 종료코드 1 (High/Medium/Low/Off) | `Off` |
| `ZAP_ACTIVE_SCAN` | `1` 이면 active scan 수행 | (미설정) |
| `ZAP_TARGET` | active scan 대상 base URL | (없음) |
| `ZAP_SCAN_POLICY` | active scan 정책 이름 (예: `Dev CICD`, `QA Standard`) | (ZAP Default Policy) |
| `ZAP_EXCLUDE` | active scan 제외 URL 정규식(쉼표 구분). SSE/long-polling 등 응답이 끝나지 않는 엔드포인트는 반드시 제외 | `.*/api/webui/v1/realtime/.*,.*/testauto(/.*)?` |
| `ZAP_MAX_RULE_MIN` | 규칙 하나당 최대 실행 시간(분) | `15` |
| `ZAP_MAX_SCAN_MIN` | active scan 전체 최대 시간(분) | `180` |
| `ZAP_STALL_MIN` | 요청 수가 이 시간(분) 동안 늘지 않으면 현재 규칙을 자동 skip | `10` |
| `ZAP_PSCAN_WAIT_MIN` | passive scan 큐가 비기를 기다리는 최대 시간(분). 남은 레코드가 `ZAP_STALL_MIN` 분 동안 줄지 않아도 기다리기를 멈추고 보고서를 만든다 | `30` |

## Active scan 이 멈춘 것처럼 보일 때

진행률이 수십 분 이상 그대로이면 ZAP 컨테이너 로그에 아래 경고가 반복되는지 본다.

```
WARN HostProcess - Failed to obtain the HTTP response for href [... /api/webui/v1/realtime/...]:
  Timeout deadline: 180000 MILLISECONDS
org.apache.hc.core5.http.ConnectionRequestTimeoutException ... acquireEndpoint
```

실시간 갱신용 long-polling/SSE 엔드포인트는 응답이 끝나지 않아 ZAP 의 HTTP 커넥션 풀을
점유하고, 이후 모든 요청이 커넥션을 얻기 위해 180초씩 대기한다(대상 서버 자체는 정상).
`zap-report.js` 는 이런 URL 을 `ZAP_EXCLUDE` 로 스캔에서 제외하고, 규칙·전체 시간 상한과
정체 감지(요청 수 무변화 시 규칙 skip)를 적용한다. 이미 돌고 있는 스캔은 아래로 정지한 뒤
다시 실행한다.

```powershell
curl.exe "http://localhost:8090/JSON/ascan/action/stop/?apikey=ttsc-zap-key&scanId=0"
```

## 오탐(False Positive) 제외

데몬(headless) 모드는 ZAP GUI의 "Mark as False Positive"를 쓸 수 없다. 수동 재현으로
오탐 확정된 경보는 `scripts/zap-report.js`의 `FALSE_POSITIVES` 배열에 추가하거나
실행 시 `ZAP_FALSE_POSITIVES` 로 지정해 리포트에서 제외한다(경보명 또는 Plugin ID).
스크립트에 기록하므로 스캔을 새로 해도(컨테이너 재생성 후에도) 유지된다.

```powershell
# 일회성 — 이번 실행만 제외
$env:ZAP_FALSE_POSITIVES="Path Traversal,6"
node scripts/zap-report.js
```
영구 제외는 `FALSE_POSITIVES` 배열에 항목을 추가하고 커밋한다. 경보 전체가 아니라 특정 파라미터에서 난
경보만 제외하려면 `{ pluginId: "6", params: ["sp_code", "spCode"], noEvidence: true }` 형태로 적는다
(`noEvidence`: ZAP 이 증거를 찾지 못한 추정 경보만 제외). 현재 Path Traversal 의 `sp_code`/`spCode` 가 이 방식으로
등록돼 있다 (2026-12-01 TTS_CC 재현 결과 모두 `ACCESS_DENIED`).

경보를 제외하되 특정 URL 만 남기려면 `{ pluginId: "…", exceptUrls: [/정규식/] }` 형태로 적는다.

Timestamp Disclosure - Unix(10096)는 경보 전체가 제외돼 있다 (2026-12-01 TTS_CC 확인). JS 번들의 해시 상수, 대시보드
`issue_day`(연월일시 문자열), `realtime/info` 의 `entropy`(난수)는 오탐이고, `/tachyon/api/users/ntpinfo` 는 실제 서버 시각이지만
시각 제공이 용도라 정보성으로 분류했다.

Private IP Disclosure(2)도 경보 전체가 제외돼 있다 (2026-12-01 TTS_CC 확인, 20건 모두 오탐). JS 번들의 값은 아이콘 좌표와
입력란 예시 문구였고, API 응답의 값은 에이전트 IP · 로그의 IP · 관리자 접속 허용 IP 등 화면에 보여주는 업무 데이터였다.

경보 전체를 제외하면 이후 실제 노출이 생겨도 보고서에 나오지 않는다. 화면·API 가 크게 바뀐 뒤에는
`ZAP 원본 리포트(zap-report.html)` 에서 이 두 경보의 Evidence 를 한 번씩 다시 확인한다.

## 주의사항

- **Active scan은 스테이징(TTSC_STG)과 사내 테스트 서버(TTS · TTS_CC)에서만.** 실제 공격
  페이로드를 폼에 주입하므로 데이터가 오염되고 서버 부하가 크다. TTSC 운영에는 절대 사용 금지
  (스크립트는 `-Force` 없이는 거부하고, 콘솔에서는 고를 수 없다).
- Active scan 후에는 대상 DB를 스냅샷에서 복구하는 것을 권장한다. TTS · TTS_CC 는 E2E 테스트가
  쓰는 서버라, 복구하지 않으면 이후 E2E 실행이 오염된 데이터 때문에 실패할 수 있다.
- TTS_CC 는 로그인 5회 실패 시 계정이 5분 잠긴다. Active scan 이 로그인 요청을 변조해 보내는
  동안 관리자 계정이 잠길 수 있다.
- TTS 서버의 `/testauto`(품질 점검 콘솔)는 Active scan 대상에서 제외돼 있다 (`ZAP_EXCLUDE` 기본값).
- 스캔 모드에서는 `errorDetection` 모듈이 스캔 트래픽의 4xx/5xx를 오탐으로 잡지
  않도록 `--env failOnDetectedErrors=false` 로 실행한다 (워크플로우에 기본 적용됨).
- 이 앱은 자체 서명 인증서를 쓰므로 프록시 경유 시 `--ignore-certificate-errors`
  가 자동 적용된다 (`cypress.config.js`).
