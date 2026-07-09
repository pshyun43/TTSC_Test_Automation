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

`npm run` 스크립트의 인라인 환경변수 문법은 PowerShell에서 안 먹으므로,
`$env:`로 직접 지정한 뒤 실행한다:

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
| `OWASP_ZAP_관리자콘솔_취약점점검보고서_{작성시각}.html` | **한글 요약 보고서** — 위험도 타일 + 개요 + 항목별 조치 + 우선순위. 인쇄(Ctrl+P)로 PDF 저장. 작성시각은 `YYYYMMDD_HHMMSS` (예: `..._20260709_011941.html`) |
| `zap-report.html` | ZAP 원본 상세 리포트 |
| `zap-report.json` | CI/사후 분석용 기계 판독 데이터 |

한글 보고서는 경보명을 `scripts/zap-report.js`의 `ALERT_KO` 사전으로 한글화하고
조치 문구를 붙인다. 사전에 없는 새 경보는 ZAP 원문(영문)으로 자동 대체되므로,
자주 나오는 항목만 사전에 추가하면 된다. 표지 문구는 env로 조정한다:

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
영구 제외는 `FALSE_POSITIVES` 배열에 항목을 추가하고 커밋한다.

## 주의사항

- **Active scan은 스테이징(TTSC_STG)에서만.** 실제 공격 페이로드를 폼에 주입하므로
  데이터가 오염되고 서버 부하가 크다. 운영(TTS/TTSC)에는 절대 사용 금지.
- Active scan 후에는 스테이징 DB를 스냅샷에서 복구하는 것을 권장한다.
- 스캔 모드에서는 `errorDetection` 모듈이 스캔 트래픽의 4xx/5xx를 오탐으로 잡지
  않도록 `--env failOnDetectedErrors=false` 로 실행한다 (워크플로우에 기본 적용됨).
- 이 앱은 자체 서명 인증서를 쓰므로 프록시 경유 시 `--ignore-certificate-errors`
  가 자동 적용된다 (`cypress.config.js`).
