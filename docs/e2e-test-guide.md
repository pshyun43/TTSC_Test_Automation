# E2E 자동화 테스트 설명서 (TTS / TTSC)

Cypress로 관리자 콘솔의 로그인부터 대시보드, 현황, 정책, 로그, 설정 화면까지
순회하며 페이지 전환, 필터 항목, 팝업, 컨텍스트 메뉴, 입력값 검증, 정책 저장을
확인한다. 실행이 끝나면 HTML/Excel 결과 보고서를 만들고 Teams 채널로 결과를 보낸다.

```
npm run test:e2e
   │
   ├─ TTS_TTSC_Auto.cy.js 실행 (24개 섹션, 188개 테스트)
   │     ├─ errorDetection.js : HTTP 4xx/5xx · JS 오류 · 화면 에러 감시
   │     └─ languagePack.js   : 미처리 언어팩 코드 탐지
   │
   └─ after:run (cypress.config.js)
         ├─ cypress/results/run-results.json   실행 결과 저장
         ├─ scripts/test-report.cjs            HTML / Excel 보고서 생성
         │     └─ scripts/failure-triage.cjs   실패 건 1차 분류 (오탐 / 확인 필요 / 실제 이슈 / 환경)
         └─ scripts/teams-notify.cjs           Teams 채널로 결과 카드 전송

실패가 있으면 → Claude Code 에서 /analyze-failures  (스크린샷·코드까지 보고 판정, 오탐은 테스트 수정)
```

## 목차

1. [빠른 시작](#빠른-시작)
2. [자동화 테스트 실행](#1-자동화-테스트-실행) — 명령어 구성, 모드/언어 지정
3. [브라우저 설정](#브라우저-설정) — headed 실행 주의사항 포함
4. [테스트 보고서 작성](#2-테스트-보고서-작성)
5. [Teams 알림 전송](#3-teams-알림-전송)
6. [프로젝트 구조](#프로젝트-구조)
7. [테스트 구성](#테스트-구성)
8. [공통 검증 기능](#공통-검증-기능)
9. [기대값 관리 (필터 / 컬럼)](#기대값-관리-필터--컬럼)
10. [실패 분석 (오탐인지 실제 이슈인지)](#실패-분석-오탐인지-실제-이슈인지) — 1차 분류, Claude 분석·수정
11. [실패 메시지 읽는 법](#실패-메시지-읽는-법)
12. [문제 해결](#문제-해결)

---

## 빠른 시작

모든 명령은 프로젝트 폴더에서 실행한다.

```bash
cd C:\Users\pshyun43\Cypress_local
```

| 하고 싶은 것 | 명령 | 비고 |
|---|---|---|
| 테스트 + 보고서 + Teams 전송 | `npm run test:e2e` | 보통은 이것만 실행 |
| 보고서만 다시 만들기 | `npm run test:report` | GUI로 실행했을 때 |
| Teams로 다시 보내기 | `npm run test:notify` | 미리보기는 `--dry-run` |
| 실패 1차 분류 보기 | `npm run test:triage` | 오탐 / 확인 필요 / 실제 이슈 / 환경 |
| 실패 분석 + 테스트 수정 | Claude Code에서 `/analyze-failures` | 아래 "실패 분석" 참고 |
| Cypress GUI로 실행 | `npm run test:open` | 보고서·Teams 자동 처리 안 됨 |

---

## 1. 자동화 테스트 실행

### 준비

특정 테스트만 돌리려고 붙여 둔 `it.only`가 남아 있으면 `it`으로 되돌린다.
남아 있으면 그 테스트만 실행된다.

### 실행

```bash
npm run test:e2e
```

### 명령어 구성

옵션을 붙일 때는 아래 형태를 지킨다. 한 부분이라도 빠지면 **오류 없이 다른 조건으로 실행**되므로 주의한다.

```
npm run test:e2e  --  --browser chrome  --headed  --env mode=TTS,lang=CN
└──── ① ────┘  └②┘  └───── ③ ─────┘  └─ ④ ─┘  └──────── ⑤ ────────┘
```

| 번호 | 부분 | 뜻 | 빠뜨리면 |
|---|---|---|---|
| ① | `npm run test:e2e` | `package.json`의 스크립트 = `cypress run --spec cypress/e2e/TTS_TTSC_Auto.cy.js` | — |
| ② | `--` | 뒤의 옵션을 npm 이 아니라 Cypress 에 넘기라는 구분자 | 옵션이 Cypress 에 전달되지 않음 |
| ③ | `--browser chrome` | 실행 브라우저 (생략 시 Electron) | Electron 으로 실행 |
| ④ | `--headed` | 브라우저 창을 띄움 (생략 시 창 없이 실행) | 창 없이 실행 |
| ⑤ | `--env mode=TTS,lang=CN` | 실행 모드와 표시 언어. **`--env` 뒤에 쉼표로, 공백 없이** | 스펙의 기본 모드/언어로 실행 |

자주 하는 실수:

| 잘못된 예 | 문제 | 올바른 예 |
|---|---|---|
| `npm run test:e2e --env mode=TTS` | `--` 가 없어 `--env` 가 npm 에 먹힘 | `npm run test:e2e -- --env mode=TTS` |
| `npm run test:e2e -- lang=CN mode=TTS` | `--env` 가 없어 그냥 무시됨 | `npm run test:e2e -- --env lang=CN,mode=TTS` |
| `npm run test:e2e -- --env mode=TTS --env lang=CN` | `--env` 를 두 번 써서 앞의 값이 사라질 수 있음 | `npm run test:e2e -- --env mode=TTS,lang=CN` |
| `--env mode=TTS, lang=CN` | 쉼표 뒤 공백 때문에 `lang` 이 끊김 | `--env mode=TTS,lang=CN` |

실행 직후 터미널 첫머리나 보고서 상단의 **모드 / 언어 / 브라우저** 표시로 의도한 조건인지 확인한다.
보고서 파일명(`테스트결과보고서_TTS_CN_…`)에도 모드와 언어가 들어간다.

### 모드 지정 (`--env mode=`)

모드(실행 환경)를 지정하려면 `--env mode=`를 붙인다. 대소문자는 구분하지 않는다.

```bash
npm run test:e2e -- --env mode=TTS
```

```bash
npm run test:e2e -- --env mode=TTSC
```

```bash
npm run test:e2e -- --env mode=TTSC_STG
```

| 모드 | 대상 | 계정 | 모드에 따라 달라지는 것 |
|---|---|---|---|
| `TTS` | 설치형 | `admin01` | 자산관리·검역소·롤백 등 TTS 전용 테스트 실행, 현황 메뉴 7개 |
| `TTSC` | 클라우드 운영 | 회사 메일 계정 | TTS 전용 테스트는 스킵, 도움말 가이드 등 TTSC 전용 실행, 현황 메뉴 6개 |
| `TTSC_STG` | 클라우드 스테이징 | 회사 메일 계정 | TTSC 와 동일 (접속 주소만 다름) |

- 모드는 **로그인 명령·계정·화면 구성 차이(메뉴 개수, 트리 순번, 기대값)** 를 한 번에 결정한다.
  TTSC 를 TTS 로 돌리면 로그인부터 실패하고, 반대로 TTS 를 TTSC 로 돌리면 자산관리 등이 전부 스킵된다.
- `--env mode`를 주지 않으면 `TTS_TTSC_Auto.cy.js` 상단의 `DEFAULT_MODE` 값으로 실행된다.
  기본값을 바꾸려면 그 한 줄만 고친다.
- 잘못된 값을 주면 테스트 시작 전에 `알 수 없는 MODE` 오류로 멈춘다 (엉뚱한 모드로 40분 도는 일은 없다).
- 기대값 수집 도구(`ColumnSettingDump.cy.js`)와 커버리지 도구(`CoverageScan.cy.js`)도 같은 `--env mode`를 받는다 (이 둘의 기본값은 `TTS`).

### 언어 지정 (`--env lang=`)

표시 언어를 바꿔 실행하려면 `lang=`을 쓴다 (KR / EN / JP / CN). 모드와 같이 줄 때는 쉼표로 잇는다.

```bash
npm run test:e2e -- --env mode=TTSC,lang=EN
```

로그인 세션을 만들 때 이 언어로 전환하고 세션에 저장하므로, 모든 테스트가 같은 언어로 실행된다.
필터·검증 메시지 기대값은 4개 언어를 모두 갖고 있어 어느 언어로 돌려도 같은 테스트가 통과해야 한다.
한 언어에서만 실패하면 그 언어의 언어팩 문구가 바뀌었을 가능성이 크다 (실패 메시지에 기대/실제 문구가 나온다).

### 결과

- 약 25~40분 걸린다.
- 끝나면 **보고서 생성(2단계)과 Teams 전송(3단계)이 자동으로 이어서 실행**된다.
  Teams 전송은 웹훅 URL이 설정돼 있을 때만 한다.
- 터미널 마지막에 아래와 같은 요약과 보고서 경로가 출력된다.

  ```
  [결과 보고서] 전체 188 · 성공 186 · 실패 0 · 스킵 2 · 성공률 100%
    HTML : ...\cypress\results\report\테스트결과보고서_TTS_KR_20261013_114928.html
    Excel: ...\cypress\results\report\테스트결과보고서_TTS_KR_20261013_114928.xlsx
  ```

### 실행 옵션 (`--env`)

| 옵션 | 기본값 | 설명 |
|---|---|---|
| `mode=TTS\|TTSC\|TTSC_STG` | 스펙의 `DEFAULT_MODE` | 실행 환경 |
| `lang=KR\|EN\|JP\|CN` | 스펙의 기본값 | 표시 언어 |
| `failOnDetectedErrors=true` | 꺼짐 | HTTP/JS/화면 오류가 감지되면 해당 테스트를 실패 처리 (기본은 기록만) |
| `failOnConsoleError=true` | 꺼짐 | `console.error` / 처리 안 된 Promise 거부도 실패 처리 |
| `failOnUncaughtException=false` | 켜짐 | 앱 JS 예외를 기록만 하고 테스트는 계속 진행 |

여러 개를 줄 때는 쉼표로 잇는다.

```bash
npm run test:e2e -- --env mode=TTSC,lang=JP,failOnDetectedErrors=true
```

> `npm run test:open`(Cypress GUI)으로 실행하면 `after:run` 이벤트가 발생하지 않아
> 보고서와 Teams 전송이 자동으로 되지 않는다. 이때는 2, 3단계를 직접 실행한다.

---

## 브라우저 설정

### 사용 가능한 브라우저 확인

```bash
npx cypress info
```

PC에 설치된 브라우저 중 Cypress가 찾은 목록이 나온다. 2026-10 기준 이 PC에서 찾은 브라우저:

| 이름 (`--browser` 값) | 버전 | 비고 |
|---|---|---|
| `electron` | Cypress 내장 | **기본값.** 별도 설치 불필요. 지금까지의 실행·기대값이 이 브라우저 기준 |
| `chrome` | 154 | 권장 대안 |
| `edge` | 120 | 버전이 오래됨. 쓰려면 먼저 Edge를 업데이트 |
| `firefox` | 143 | 아래 "브라우저별 주의사항" 참고 |

### 브라우저 지정해서 실행

`--browser` 옵션을 붙인다. 지정하지 않으면 Electron으로 실행된다.

```bash
npm run test:e2e -- --browser chrome
```

```bash
npm run test:e2e -- --browser edge
```

```bash
npm run test:e2e -- --browser firefox
```

언어 등 다른 옵션과 같이 쓸 수 있다.

```bash
npm run test:e2e -- --browser chrome --env lang=EN
```

설치 경로가 특이한 브라우저는 실행 파일 경로를 직접 줄 수도 있다.

```bash
npm run test:e2e -- --browser "C:\Program Files\Google\Chrome\Application\chrome.exe"
```

실행한 브라우저 이름과 버전은 결과 보고서 상단의 "브라우저" 항목에 기록된다.

### 화면 보면서 실행 (headed)

`cypress run`은 기본적으로 브라우저 창을 띄우지 않는다(headless). 진행 과정을 보려면 `--headed`를 붙인다.

```bash
npm run test:e2e -- --browser chrome --headed
```

GUI(`npm run test:open`)에서는 실행 화면 오른쪽 위 브라우저 드롭다운에서 고른다.
이 경우 보고서와 Teams 전송은 자동으로 되지 않는다.

> **headed 로 실행한 창은 끝날 때까지 화면 맨 앞에 두어야 한다.**
>
> 테스트 창을 **최소화하거나, 다른 창 뒤로 보내거나, 다른 모니터의 가상 데스크톱으로 옮기거나, 화면을 잠그면**
> 테스트가 제대로 진행되지 않는다. 브라우저가 보이지 않는 창의 타이머와 렌더링을 늦추기 때문에
> 클릭이 먹지 않거나, 요소를 기다리다 시간 초과로 실패하거나, 드롭다운·팝업이 열리지 않는다.
> 이렇게 난 실패는 앱 문제가 아니므로 보고서 결과를 믿을 수 없다.
>
> - 실행 중에 다른 작업을 해야 하면 **headed 를 빼고(headless) 실행**한다. 창이 없어도 스크린샷과 보고서는 똑같이 나온다.
> - 꼭 화면을 보면서 다른 일도 해야 하면 **두 번째 모니터**에 테스트 창을 두고 가리지 않는다.
> - 25~40분 동안 자리를 비우면 화면 보호기/절전으로 창이 가려질 수 있다. headless 로 돌리거나 절전을 잠시 끈다.
> - 결과가 이상하게 많이 실패했고 실행 중 창을 가린 기억이 있으면, 분석하지 말고 headless 로 다시 돌린다.
>
> GUI(`npm run test:open`)로 실행할 때도 마찬가지다. Cypress 앱 창과 브라우저 창 모두 가리지 않는다.

### 기본 브라우저를 고정하고 싶을 때

Cypress 설정 파일에는 실행 브라우저를 고정하는 항목이 없다.
늘 같은 브라우저로 돌리려면 `package.json`의 스크립트에 옵션을 넣는다.

```json
"test:e2e": "cypress run --spec cypress/e2e/TTS_TTSC_Auto.cy.js --browser chrome",
```

### 화면 크기 (viewport)

각 섹션의 `beforeEach`에서 `cy.viewport(1440, 900)`으로 맞춘다. 브라우저와 무관하게 같은 크기로 실행된다.
크기를 바꾸면 하위 탭이 화면 밖으로 밀리거나 레이아웃이 달라져 셀렉터가 깨질 수 있으니, 바꿀 때는 전체를 한 번 돌려 확인한다.

### 스크린샷과 영상

| 항목 | 기본값 | 바꾸는 법 |
|---|---|---|
| 실패 스크린샷 | 켜짐 (`cypress/screenshots/`) | 보고서 "실패 상세"에 자동 삽입됨 |
| 실행 영상 | 꺼짐 | `--config video=true` (저장 위치 `cypress/videos/`, 실행 시간이 늘어남) |

```bash
npm run test:e2e -- --browser chrome --config video=true
```

### 브라우저별 주의사항

- **Electron / Chrome / Edge**: 모두 Chromium 계열이라 동작이 같다. `cypress.config.js`의 `chromeWebSecurity: false`(인증서 검증 완화)도 이 계열에만 적용된다.
- **Firefox**: `chromeWebSecurity` 설정이 적용되지 않는다. 서버 인증서 문제로 접속이 안 되거나, 우클릭 메뉴·드롭다운 타이밍이 달라 일부 테스트가 실패할 수 있다.
  Firefox로 처음 돌릴 때는 실패 건이 앱 문제인지 브라우저 차이인지 Chrome 결과와 비교해서 판단한다.
- **Cypress 전용 프로필**: Cypress는 브라우저마다 별도 프로필(`%AppData%\Cypress\cy\...\browsers`)로 실행한다. 평소 쓰던 로그인 상태, 확장 프로그램, 즐겨찾기는 쓰지 않는다. 실행 중 평소 쓰는 Chrome 창을 닫을 필요도 없다.
- **보안 스캔과 같이 쓸 때**: ZAP 프록시 연동은 `docs/security-scan.md`를 따른다. 브라우저 `--proxy-server`를 직접 지정하지 않는다.

---

## 2. 테스트 보고서 작성

마지막 실행 결과로 보고서를 다시 만들 때 쓴다. 1단계를 CLI로 실행했다면 이미 만들어져 있다.

```bash
npm run test:report
```

### 입력

| 파일 | 만드는 곳 | 내용 |
|---|---|---|
| `cypress/results/run-results.json` | `cypress.config.js` (after:run) | 테스트별 성공/실패/소요시간/오류 |
| `cypress/results/error-report.json` | `support/errorDetection.js` | 감지된 HTTP/JS/콘솔/화면 오류 |
| `cypress/results/language-pack-report.json` | `support/languagePack.js` | 언어팩 누락 페이지 |
| `docs/테스트 자동화 케이스_TTS_TTSC.xlsx` | 수기 관리 | 비고의 `스펙 ID: N-M`으로 분류/화면/케이스 No.를 결과에 붙임 |

`run-results.json`이 없으면(테스트를 한 번도 CLI로 안 돌렸으면) 오류가 난다.

### 출력 (`cypress/results/report/`)

- `테스트결과보고서_<모드>_<언어>_<날짜시각>.html`: 공유용 단일 파일. 브라우저로 열면 되고 서버가 필요 없다.
- `테스트결과보고서_<모드>_<언어>_<날짜시각>.xlsx`: `요약` / `테스트 결과` / `오류 감지` / `언어팩 누락` 시트
- `latest.html`, `latest.xlsx`: 항상 가장 최근 보고서 (같은 내용의 복사본)

### HTML 보고서 읽는 법

위에서부터 아래 순서로 본다.

| 영역 | 내용 | 볼 것 |
|---|---|---|
| 머리 | `PASS` / `FAIL` 배지, 모드·언어·스펙·브라우저, 시작·종료·소요 시간 | **모드와 언어가 의도한 조건인지** 먼저 확인 |
| 성공률 도넛 + KPI 카드 | 전체 / 성공 / 실패 / 스킵 / 감지 오류·언어팩 누락 수 | 스킵은 대부분 다른 모드 전용 테스트라 정상 |
| 가장 오래 걸린 테스트 TOP 5 | 소요 시간 순 | 갑자기 길어진 테스트는 대기 시간 초과가 반복된 것일 수 있음 |
| 섹션별 결과 | 24개 섹션의 성공/실패/스킵과 비율 막대 | 특정 섹션에 실패가 몰려 있으면 그 화면 자체가 바뀐 것 |
| **실패 상세** | 실패 건마다 아래 항목 | 분석의 출발점 |
| 감지된 오류 | HTTP 4xx/5xx, JS 예외, 콘솔 오류, 화면 오류 메시지 | 실패하지 않은 테스트에서 난 오류도 여기 남는다 |
| 언어팩 누락 | 미처리 언어팩 코드가 노출된 페이지 | 테스트는 통과시키지만 언어팩 담당자에게 전달 |
| 전체 테스트 결과 | 188건 목록. 성공/실패/스킵 버튼으로 거르고 스펙 ID·테스트명·화면으로 검색 | 케이스 엑셀의 분류·화면이 같이 붙음 |

**실패 상세** 한 건에는 다음이 들어 있다.

```
[1] [17-3] 검사설정 > 예약 검사 페이지 …   [테스트 오탐 가능성 · 셀렉터/화면 구조]   17) 정책 > 엔드포인트
    근거       셀렉터가 가리키는 요소가 없거나 여러 개 — 화면 구조 변경, 모드별 차이, 순번 셀렉터일 가능성
    다음 조치  스크린샷으로 요소가 실제로 있는지 본다. 있으면 셀렉터를 이름 기반으로 …
    위치       TTS_TTSC_Auto.cy.js:2136 · commands.js:812
    같이 감지된 오류  [http] [HTTP 500] POST …   (있을 때만)
    ┌ 오류 메시지 (스택 트레이스는 제외하고 사람이 읽을 부분만)
    └ 실패 순간 스크린샷
```

| 항목 | 뜻 |
|---|---|
| 색 배지 | 규칙 기반 **1차 분류**. 빨강 = 실제 이슈 가능성, 노랑 = 확인 필요, 파랑 = 테스트 오탐 가능성, 회색 = 환경/미분류 |
| 근거 / 다음 조치 | 그 분류로 본 이유와 먼저 해 볼 일 |
| 위치 | 실패가 난 스펙 줄과 공용 명령 줄. 실패 메시지를 만드는 헬퍼가 아니라 **실제로 검사한 줄**을 가리킨다 |
| 같이 감지된 오류 | 같은 테스트 도중 기록된 HTTP/JS 오류. 5xx 가 있으면 실제 이슈 쪽 근거 |
| 오류 메시지 | `at …` 스택 줄은 빠져 있다. 호출 경로가 필요하면 `npm run test:triage -- --json` 의 `errorRaw` 를 본다 |

실패 상세 머리의 분류별 건수(예: `실제 이슈 1 · 확인 필요 1 · 오탐(타이밍) 3`)로 전체 그림을 잡고,
빨강 → 노랑 → 파랑 순서로 본다. 분류 기준과 그다음 단계는 [실패 분석](#실패-분석-오탐인지-실제-이슈인지) 참고.

### Excel 보고서

| 시트 | 내용 |
|---|---|
| `요약` | 모드·언어·브라우저·시각·소요, 전체/성공/실패/스킵/성공률, 섹션별 한 줄 요약 |
| `테스트 결과` | 188행. 스펙 ID, 케이스 No., 분류, 화면/메뉴, 섹션, 테스트, 결과, 소요, **실패 분류(1차) / 근거 / 다음 조치**, 오류, 스크린샷 경로. 실패 행은 빨간 글씨 |
| `오류 감지` | 유형 / 테스트 / 메시지 / 상세 |
| `언어팩 누락` | 페이지 / 누락 코드 |

`테스트 결과` 시트는 케이스 엑셀(`docs/테스트 자동화 케이스_TTS_TTSC.xlsx`)과 스펙 ID 로 이어지므로,
결과를 케이스 문서에 옮겨 적을 때 `케이스 No.` 열을 기준으로 붙이면 된다.

### 옵션

```bash
node scripts/test-report.cjs --cases "D:\케이스.xlsx"   # 테스트 케이스 엑셀 지정
node scripts/test-report.cjs --out "D:\보고서"          # 저장 폴더 지정
```

실패한 테스트가 있으면 종료 코드 1을 돌려준다(CI에서 실패로 표시하기 위한 정상 동작).
보고서 생성 자체가 실패하면 종료 코드 2.

---

## 3. Teams 알림 전송

### 최초 1회 설정

1. Teams에서 결과를 받을 채널의 `···` 메뉴 → **워크플로** 선택
2. 템플릿 검색창에 `웹후크` 입력 → **"채널에 웹후크 알림 보내기"** 선택
   - "채팅에 …", "특정 사용자가 보낸 …", "조직 내 사람들이 보낸 …" 템플릿은 쓰지 않는다.
     뒤의 두 개는 Microsoft 계정 인증을 요구해서 스크립트 요청이 거부된다.
3. 팀과 채널을 고르고 만들기
4. 마지막 화면의 URL(`https://prod-xx...logic.azure.com/workflows/...`)을 복사한다.
   창을 닫으면 다시 볼 수 없다.
5. `scripts/teams.config.json`을 열어 `webhookUrl`에 붙여넣고 저장한다.

   ```json
   {
     "webhookUrl": "https://prod-xx.westus.logic.azure.com:443/workflows/...",
     "shareDir": "",
     "baseUrl": "",
     "notifyOn": "always"
   }
   ```

   파일이 없으면 `scripts/teams.config.example.json`을 복사해 만든다.

> 웹훅 URL만 알면 누구나 그 채널에 글을 올릴 수 있다. `teams.config.json`은
> `.gitignore`에 등록돼 있으니 커밋하거나 채팅에 붙여넣지 않는다.

### 설정 항목

| 항목 | 환경변수 (우선) | 설명 |
|---|---|---|
| `webhookUrl` | `TEAMS_WEBHOOK_URL` | 필수. Teams 워크플로 URL |
| `notifyOn` | `TEAMS_NOTIFY_ON` | `always`(기본) 또는 `failure`(실패가 있을 때만 전송) |
| `shareDir` | `REPORT_SHARE_DIR` | 선택. 보고서 파일을 복사해 둘 공유 폴더 (NAS, SharePoint 동기화 폴더 등) |
| `baseUrl` | `REPORT_BASE_URL` | 선택. `shareDir`의 웹 주소. 지정하면 카드에 "HTML 보고서 열기 / Excel 보고서" 버튼이 생김 |

웹훅은 파일 첨부를 지원하지 않는다. `shareDir`/`baseUrl`이 없으면 카드에 로컬 파일 경로만 표시된다.

### 미리보기 (보내지 않음)

```bash
node scripts/teams-notify.cjs --dry-run
```

보낼 카드 JSON을 출력한다.

### 전송

```bash
npm run test:notify
```

- 마지막 실행 결과를 카드로 보낸다. 보고서가 없으면 먼저 만든다.
- 성공하면 `Teams 전송 완료`가 출력된다.
- 카드 내용: PASS/FAIL 헤더, 성공·실패·스킵 수, 성공률, 환경, 실행 시각·소요,
  감지 오류·언어팩 누락, 실패 섹션, 실패 테스트(최대 10건, 오류 첫 줄 포함)

---

## 프로젝트 구조

```
Cypress_local/
├─ cypress.config.js              Cypress 설정 · after:run (결과 저장 / 보고서 / Teams)
├─ package.json                   npm 스크립트
├─ cypress/
│  ├─ e2e/
│  │  ├─ TTS_TTSC_Auto.cy.js      본 테스트 스펙 (24개 섹션)
│  │  ├─ ColumnSettingDump.cy.js  필터 / 컬럼 기대값 수집 도구 (검증 아님)
│  │  └─ CoverageScan.cy.js       화면 요소 인벤토리 수집 도구 (검증 아님)
│  ├─ support/
│  │  ├─ commands.js              커스텀 명령 (로그인, 필터 검증, 컨텍스트 메뉴 등)
│  │  ├─ errorDetection.js        전역 오류 감지
│  │  ├─ languagePack.js          언어팩 누락 탐지
│  │  └─ pageFilters.js           페이지별 필터 영역 기대값 (KR/EN/JP/CN)
│  └─ results/                    실행 결과·보고서 (git 제외)
├─ scripts/
│  ├─ test-report.cjs             결과 보고서 생성
│  ├─ failure-triage.cjs          실패 1차 분류 (보고서에 자동 반영, npm run test:triage)
│  ├─ teams-notify.cjs            Teams 전송
│  ├─ teams.config.json           Teams 웹훅 설정 (git 제외)
│  ├─ coverage-report.cjs         커버리지 리포트
│  └─ zap-report.js               보안 스캔 리포트 (docs/security-scan.md 참고)
├─ .claude/skills/
│  └─ analyze-failures/SKILL.md   Claude Code 스킬 — 실패 분석·테스트 수정 절차
└─ docs/
   ├─ e2e-test-guide.md           이 문서
   ├─ security-scan.md            보안 취약점 스캔 가이드
   └─ 테스트 자동화 케이스_TTS_TTSC.xlsx   테스트 케이스 (스펙 it() 와 1:1)
```

---

## 테스트 구성

테스트 제목의 번호(`5-4)` 등)가 테스트 케이스 엑셀 비고의 `스펙 ID`와 1:1로 대응한다.

| 섹션 | 주요 검증 내용 |
|---|---|
| 1) 로그인 | 빈값 / 잘못된 ID / 잘못된 PW 실패 메시지, 정상 로그인 |
| 2) 대시보드 - 공통 | 언어팩, 사용자 정보 팝업, 언어 전환, 2depth 메뉴 순회, 도움말 가이드(TTSC) |
| 3) 대시보드 - 에이전트 | ⧁버튼 → 현황 페이지 이동 및 필터 항목, 기간 전환, 최근 진행 명령 팝업 |
| 4) 대시보드 - 엔드포인트 | ⧁버튼 → 필터 항목, 기간 전환, 악성코드 TOP5 팝업 |
| 5) 대시보드 - 매체제어 | ⧁버튼 → 필터 항목, 매체 종류 전환, 차단 TOP5 팝업 |
| 6) 대시보드 - 보안USB | ⧁버튼 → 페이지 이동, 기간 전환, 사용량 TOP5 팝업 |
| 7) 현황 - 공통 | 조직/사용자 추가 입력값 검증, 사용자명/ID/IP 검색, 2depth 메뉴 순회 |
| 8) 현황 - 에이전트 | 필터 항목, 우클릭 메뉴 28종 팝업, 사용자 상세정보, 컬럼 초기화 |
| 9) 현황 - 엔드포인트 | 필터 항목, 우클릭 메뉴, 사용자 상세정보, 컬럼 초기화, 검역소(TTS 전용) |
| 10) 현황 - 매체제어 | 일반정보 / 매체 사용 신청 / 일반 USB 사용 신청 / 저장장치 / HID 장치 |
| 11) 현황 - 보안USB | 일반정보 / 장치관리 / 반출 / 반입 / 비밀번호 재설정 / 사전발급 / 관리번호 / 점검대장 |
| 12) 현황 - 자산관리 | 일반정보, 시스템 반출 / 반입 (TTS 전용) |
| 13) 현황 - 정책 | 필터 항목, 정책 배포·갱신 팝업, 컬럼 초기화 |
| 14) 현황 - 명령전송 | 필터 항목, 명령전송 상세정보 팝업, 컬럼 초기화 |
| 15) 정책 - 공통 | 정책 정보 갱신 메시지, 2depth 메뉴 반복 |
| 16~22) 정책 하위 | 각 페이지 확인, 항목 추가 → 정책 저장 → **추가 항목 삭제(원상 복구)** |
| 23) 로그 | 2depth 메뉴 반복, 상위/하위 탭 필터 항목, 컬럼 초기화 |
| 24) 설정 | 시스템 관리자(조직 구성 / 계정 관리 / 공지사항), 비밀번호 정책 입력값 검증, 각 설정 팝업 |

### 모드별 차이

- `itTTS(...)` / `itTTSC(...)`로 선언된 테스트는 해당 모드가 아니면 **스킵**된다.
  보고서의 "스킵" 수는 대부분 이것이다.
- TTS 전용: 롤백/업데이트 컨텍스트 메뉴, 자산관리, 검역소 탭(현황 9-8, 로그 23-3), 조직 트리 메뉴의 검역소 파일 동기화, 제품 버전 관리, 데이터 백업/복구, 시스템 설정 등
- TTSC 전용: 도움말 가이드(2-5, 2-6), 이메일 유효성 추가 검증(7-4)

### 데이터가 없을 때

⧁버튼, 전체보기 팝업, IP 링크, 목록 행처럼 데이터에 따라 화면에 없을 수 있는 요소는
`cy.clickIfExists`로 처리한다. 없으면 실패시키지 않고 로그만 남기고 넘어간다.

### 데이터 변경 정책

- **컨텍스트 메뉴 / confirm 팝업**: 팝업만 열고 확인(실행) 버튼은 누르지 않는다. 실제 명령이 전송되지 않는다.
- **정책 추가 테스트**: 저장 성공을 확인한 뒤 추가한 항목을 삭제하고 다시 저장해 원상 복구한다.
  테스트가 중간에 실패하면 `AutoTesting_NNNN` / `TestAuto_NNNN` 이름의 항목이 남을 수 있으니 수동으로 지운다.
- **24-8 비밀번호 정책**: 비밀번호 복잡도 설정을 켜고 저장한다(이미 켜져 있으면 건드리지 않음).

---

## 공통 검증 기능

### 오류 감지 (`support/errorDetection.js`)

모든 테스트에 자동 적용된다. 테스트 코드에 따로 넣을 필요 없다.

| 유형 | 감지 대상 |
|---|---|
| `http` | HTTP 4xx / 5xx 응답 |
| `uncaught` | 앱의 JS 런타임 예외 |
| `console` | `console.error`, 처리 안 된 Promise 거부 |
| `ui` | 화면에 표시된 에러 메시지/알림/결과 화면 (`cy.languagePack` 호출 시 함께 검사) |

- 기본 동작은 **기록만** 하고 테스트는 통과시킨다. 실패로 처리하려면 `--env failOnDetectedErrors=true`.
- 버그가 아닌 응답은 파일 상단의 허용 목록에서 관리한다.
  - `ALLOWED_HTTP_RESPONSES`: 중복 로그인(401), 구글 푸시 등록(429), SmartScreen 외부 요청 등
  - `NON_FAILING_MESSAGES`: 기록은 하되 실패시키지 않을 메시지 (`ResizeObserver loop` 등)
  - `RECORD_SKIP_MESSAGES`: 기록에서도 제외할 노이즈

### 언어팩 누락 (`support/languagePack.js`)

`cy.languagePack('페이지명')` 호출 시 화면 전체 텍스트에서 `common.button.save`,
`user_list_title` 같은 미처리 언어팩 키 패턴을 찾는다. 발견 건은 누적됐다가 보고서와
`language-pack-report.json`에 남는다. 테스트를 실패시키지는 않는다.
오탐은 파일의 `NOISE_RULES`에 패턴을 추가해 제외한다.

### 필터 영역 검증

| 명령 | 방식 | 사용처 |
|---|---|---|
| `cy.assertPageFilters('라벨')` | 필터 영역 전체 텍스트를 `pageFilters.js` 기대값(KR/EN/JP/CN 중 하나)과 **정확히** 비교. 화면 언어가 아닌 문자가 섞여도 실패 | 현황/로그 각 페이지 |
| `cy.filltering({ requiredSets, extraAllowed })` | 필수 항목 세트가 있는지, 허용 목록 외 텍스트가 없는지 확인 | 대시보드 ⧁버튼으로 이동한 페이지 |

날짜 토큰은 실행 시점 기준으로 바뀐다.

| 토큰 | 의미 |
|---|---|
| `{TODAY_TIME_RANGE}` | 당일 00:00 ~ 당일 23:59 (로그 화면) |
| `{WEEK_RANGE}` | 7일 전 ~ 오늘 (현황 화면) |
| `{ANY_TIME_RANGE}` / `{ANY_DATE_RANGE}` | 날짜 값은 보지 않고 형식만 확인 |

### 컬럼 표시 초기화 (`cy.assertColumnSettingReset`)

컬럼 설정 드롭다운을 열어 첫 컬럼 체크를 반전 → "초기화" 클릭 → 전체 컬럼의
순서와 체크 상태가 기본값 배열(`..._DEFAULT_COLUMNS`)과 같은지 확인한다.
순서와 체크 여부만 비교하므로 표시 언어와 무관하다.

### 컨텍스트 메뉴 (`cy.runContextMenuAction` / `cy.runConfirmContextMenuAction`)

목록 행 좌클릭 → 우클릭 → 메뉴 항목 클릭 → 팝업 언어팩 확인 → 닫기(또는 confirm 취소).
메뉴가 안 뜨면 우클릭을 최대 3회 재시도한다.

---

## 기대값 관리 (필터 / 컬럼)

화면의 필터 항목이나 컬럼 구성이 바뀌면 기대값을 다시 수집한다.

### 1) 수집 스펙 실행

```bash
npx cypress run --spec cypress/e2e/ColumnSettingDump.cy.js --env dumpLang=KR
```

- 필터 라벨은 언어별로 필요하므로 `dumpLang=EN`, `JP`, `CN`으로도 각각 실행한다.
- 일부 영역만: `--env dumpOnly=status` (현황) / `dumpOnly=log` (로그)
- 모드 지정: `--env mode=TTSC,dumpLang=KR` (기본 TTS). TTSC 기대값은 `'현황 > 정책 (TTSC)'`처럼
  모드별 키로 넣어야 하므로, 수집 결과를 그대로 덮어쓰지 말고 TTS 값과 비교해 차이만 반영한다.

### 2) 결과 반영

| 수집 결과 | 반영 위치 |
|---|---|
| `cypress/results/page-filters-<LANG>.json` | `cypress/support/pageFilters.js`의 해당 페이지 KR/EN/JP/CN 값 |
| `cypress/results/column-setting-defaults.json` | `TTS_TTSC_Auto.cy.js`의 `..._DEFAULT_COLUMNS` 배열 |

### 3) 테스트 케이스 엑셀 갱신

테스트를 추가·삭제했으면 `docs/테스트 자동화 케이스_TTS_TTSC.xlsx`에도 반영하고,
비고에 `스펙 ID: N-M`을 적는다. 보고서가 이 값으로 케이스를 매칭한다.

### 커버리지 확인 (선택)

테스트가 다루지 않는 하위 탭/버튼 후보를 찾는다.

```bash
npx cypress run --spec cypress/e2e/CoverageScan.cy.js
```

TTSC 화면을 조사하려면 `--env mode=TTSC`를 붙인다 (기본 TTS).

```bash
node scripts/coverage-report.cjs
```

`--stubs`를 붙이면 빠진 탭의 `it()` 뼈대까지 출력한다.

---

## 실패 분석 (오탐인지 실제 이슈인지)

실패가 나면 두 단계로 본다.

### 1) 규칙 기반 1차 분류 — 자동

보고서를 만들 때 실패 건마다 `scripts/failure-triage.cjs`가 오류 메시지와 오류 감지 기록을 보고
아래 중 하나로 표시한다. HTML 보고서의 "실패 상세" 머리에 분류별 건수와 각 건의 근거·다음 조치가 붙고,
Excel `테스트 결과` 시트에도 `실패 분류(1차) / 근거 / 다음 조치` 열이 들어간다.

| 분류 | 뜻 | 예 |
|---|---|---|
| 실제 이슈 가능성 높음 | 같은 테스트에서 HTTP 5xx·앱 JS 예외 감지, 저장 실패, 언어팩 누락 | "작업 성공" 대신 "작업 실패", `[HTTP 500]` |
| 확인 필요 · 기대값 vs 화면 변경 | 필터/컬럼/검증 메시지가 기대값과 다름. 의도된 변경인지 사람이 판단 | `기대에만 있음: "요청일자: …"` |
| 테스트 오탐 가능성 · 전환 실패 | 다른 페이지의 기대값과 정확히 일치 → 탭이 안 바뀜 | `실제 화면은 "… 장치관리" 입니다` |
| 테스트 오탐 가능성 · 타이밍 | 요소가 다시 그려지는 중, 확인 창이 늦게 뜸, 입력칸 비활성 | `page updated while this command was executing` |
| 테스트 오탐 가능성 · 셀렉터 | 순번 기반 셀렉터가 다른 요소를 가리킴, 요소 없음 | `Expected to find element … but never found it` |
| 환경/인프라 | 서버 접속·로그인·네트워크 실패 | `ERR_CONNECTION_REFUSED` |

터미널에서 바로 보려면:

```bash
npm run test:triage
```

**1차 분류는 출발점이지 판정이 아니다.** 같은 메시지라도 스크린샷을 보면 원인이 다른 경우가 있다.

### 2) Claude로 분석하고 수정 — `/analyze-failures`

Claude Code(데스크톱 앱 또는 `claude` CLI)에서 **이 프로젝트 폴더(`Cypress_local`)를 연 뒤** 입력한다.

```
/analyze-failures
```

다른 폴더를 열면 스킬이 목록에 나오지 않는다. 스킬은 `.claude/skills/analyze-failures/SKILL.md` 에 있고 git 에 포함돼 있어 팀원 누구나 같은 절차로 쓸 수 있다.

#### 스킬이 하는 일

1. `node scripts/failure-triage.cjs --json`으로 실패 목록과 1차 분류를 받는다.
2. 실패마다 다음을 **모두** 본다. 한 가지만 보고 판정하지 않는다.
   - 오류 메시지 전문 (`기대에만 있음 / 실제에만 있음 / 실제 표시` 줄)
   - **실패 순간 스크린샷** — 모달·확인 창·로딩·트리 상태가 메시지보다 원인을 더 잘 보여 주는 경우가 많다
   - 스펙(`TTS_TTSC_Auto.cy.js`)과 공용 명령(`commands.js`)의 해당 줄 앞뒤 코드
   - 같은 테스트에서 감지된 HTTP/JS 오류
   - 실행 모드와 언어 (TTS 에서 통과하던 것이 TTSC 에서만 실패하면 제품 구성 차이부터 의심)
3. 아래 다섯 가지 중 하나로 판정한다. **애매하면 실제 이슈 쪽으로** 둔다.

   | 판정 | 처리 |
   |---|---|
   | 테스트 오탐 | 테스트 코드 수정 |
   | 기대값 갱신 필요 | 의도된 화면 변경인지 **사용자에게 먼저 묻고** 기대값 수정 |
   | 실제 이슈 | 코드를 건드리지 않고 현상·재현 절차·기대 동작을 정리 |
   | 환경 문제 | 재실행 권고 |
   | 판정 불가 | 무엇을 더 봐야 하는지 적음 |

4. 오탐은 **이 프로젝트의 기존 패턴**으로 고치고, 고친 이유를 코드 주석으로 남긴다.
   `cy.wait` 숫자를 늘려서 넘기지 않고, 조건이 갖춰질 때까지 기다리는 방식으로 바꾼다.

   | 증상 | 쓰는 패턴 |
   |---|---|
   | 트리 노드 순번이 모드마다 다름 | `expandAllTreeNodes()` 로 전부 펼친 뒤 이름 상수로 클릭 |
   | 숨은 탭/닫힌 드롭다운 요소가 같이 잡힘 | `.filter(':visible')` |
   | 확인 창이 늦게 뜸 | 폴링 (`confirmDeleteIfAsked`) |
   | 저장 성공 뒤에도 확인 창이 남음 | 창이 사라질 때까지 `should('not.exist')` |
   | 설정 화면 서버값 재로딩으로 체크가 풀림 | 켠 뒤 재확인, 풀렸으면 다시 켬 |
   | 메뉴 개수·항목 순번이 모드별로 다름 | `isTTS ? … : …` 분기, 모드별 기대값 키 |
   | 하위 탭이 화면 밖으로 밀림 | 탭 클릭 전 `cy.collapseOrgTree()` |

5. 결과를 `cypress/results/report/failure-analysis.md`에 저장하고 채팅에 요약 표를 보여 준다.
   파일에는 실패별 판정·근거·수정 내용·영향 범위, 실제 이슈로 보고할 항목(재현 절차 포함),
   사용자 확인이 필요한 항목, 실패로 남은 테스트 데이터(`AutoTesting_NNNN` 등) 목록이 들어간다.
6. **커밋은 하지 않는다.** 수정 내용을 확인한 뒤 직접 커밋한다.

#### 쓰는 방법

```
/analyze-failures
```
만 입력하면 마지막 실행의 실패 전체를 본다. 특정 건만 보거나 추가 정보를 주려면 같이 적는다.

```
/analyze-failures 17-3 만 봐줘. TTSC 트리는 처음부터 펼쳐져 있음
```

캡처한 화면을 붙여 주면 그 이미지를 우선 근거로 쓴다. Cypress 실행 화면의 실패 스크린샷(Cypress 앱 왼쪽 로그 + 오른쪽 브라우저)이 가장 유용하다.

#### 결과를 받은 뒤

1. 채팅 요약 표에서 **실제 이슈** 항목은 개발팀에 전달한다. `failure-analysis.md` 의 재현 절차를 그대로 붙이면 된다.
2. **기대값 갱신** 항목은 Claude 가 물어본 "의도된 변경인가?" 에 답한다. 모르면 개발팀에 확인한 뒤 답한다.
   기대값을 고쳐서 실패를 없애면 버그를 놓친다.
3. **수정된 테스트**는 실제 실행으로 검증되지 않은 상태다. 해당 테스트만 `it.only` 로 돌려 확인하고, 확인 후 `it` 으로 되돌린다.
4. 남은 테스트 데이터가 있으면 화면에서 직접 지운다.
5. 이상 없으면 커밋한다.

#### 자동으로 고치게 두지 않는 이유

테스트 실행 → 실패 → Claude 가 확인 없이 코드를 고쳐 커밋하는 흐름은 일부러 넣지 않았다.
기대값을 고치면 실패는 사라지지만 버그도 같이 사라지고, 1차 분류가 틀리는 경우도 있다
(예: "타이밍" 으로 분류된 실패의 실제 원인이 트리 초기 상태 차이였던 경우).
그래서 분석은 사람이 호출하고, 수정은 사람이 보고 커밋한다.

---

## 실패 메시지 읽는 법

필터 검증 실패는 아래 형식으로 나온다.

```
[필터 검증 실패] 현황 > 매체제어 > 매체 사용 신청 — 필터 항목이 기대값(한국어 KR 기준)과 다릅니다
  ▶ 원인(추정) : 필터 항목이 추가/삭제/변경됨 (앞 26자까지 일치)
  ▶ 차이 위치 : …용자 명사용자 ID로컬 IPPC 명 OS 상태【 여기 】 장치 구분…
  ▶ 기대에만 있음 : "요청일자: 2026-10-05 ~ 2026-10-12"
  ▶ 실제에만 있음 : (없음)
  ▶ 기대 전체 : "..."
  ▶ 실제 전체 : "..."
  ▶ 조치 : 화면 변경이 맞으면 ColumnSettingDump.cy.js 로 pageFilters.js 기대값을 다시 수집하세요
```

| 항목 | 보는 법 |
|---|---|
| 기대에만 있음 | 화면에서 **사라진** 필터 항목 |
| 실제에만 있음 | 화면에 **새로 생긴** 필터 항목 |
| 원인(추정)에 다른 페이지 이름 | 탭 전환이 안 돼서 이전 화면을 검증한 것. 앱 문제가 아니라 클릭 타이밍 문제일 가능성이 큼 |

판단 기준:
- **의도된 화면 변경**이면 기대값을 다시 수집한다(위 "기대값 관리").
- **의도하지 않은 변경**이면 버그로 보고한다. 기대값을 고치면 버그를 놓치게 된다.

입력값 검증 실패는 아래 형식이다.

```
[입력값 검증 실패] 비밀번호 — 기대한 오류 메시지가 표시되지 않습니다
  ▶ 입력값 : "Ab1!abzd"
  ▶ 기대 메시지 (언어별, 하나만 맞으면 통과) :
      KR "비밀번호는 최소 10자 입니다."
      EN "Password must be at least 10 characters long."
      JP "パスワードは最小10文字です。"
      CN "密码最少为10个字符。"
  ▶ 실제 표시 : "密码至少需要10个字符。"
  ▶ 원인(추정) : 다른 메시지가 표시됨 — 문구 변경이거나 다른 검증 규칙이 먼저 걸림
```

| 실제 표시 | 뜻 |
|---|---|
| 기대와 **비슷한 다른 문구** | 언어팩 문구가 바뀜. 검증은 동작함 → 의도된 변경이면 스펙의 기대 메시지 갱신 |
| **전혀 다른 규칙**의 문구 | 다른 검증이 먼저 걸림 (예: 길이보다 특수문자 규칙이 먼저) → 입력값이나 설정값 확인 |
| `(없음)` | 오류 메시지가 아예 안 뜸 → 검증 미동작(실제 이슈) 또는 저장/중복확인 버튼이 눌리지 않음 |

---

## 문제 해결

| 증상 | 원인 / 조치 |
|---|---|
| 일부 테스트만 실행됨 | 스펙에 `it.only`가 남아 있음 → `it`으로 되돌림 |
| 보고서가 안 만들어짐 | GUI(`test:open`)로 실행함 → `npm run test:report` 실행 |
| `실행 결과가 없습니다` | `run-results.json` 없음 → CLI로 테스트를 한 번 실행 |
| `TEAMS_WEBHOOK_URL 이 설정되지 않았습니다` | `scripts/teams.config.json`의 `webhookUrl` 확인 |
| `Teams 전송 실패: HTTP 401/403` | 인증이 필요한 템플릿을 고름 → "채널에 웹후크 알림 보내기"로 다시 만들기 |
| `Teams 전송 실패: HTTP 404` | 워크플로가 삭제/비활성화됨 → Teams 워크플로 앱에서 상태 확인 |
| 필터 검증 실패에 다른 페이지 이름이 나옴 | 하위 탭이 화면 밖으로 밀려 클릭이 안 먹음 → 해당 테스트 앞에 `cy.collapseOrgTree()` 확인 |
| 정책 화면에 `AutoTesting_` 항목이 남아 있음 | 테스트가 저장 후 삭제 전에 실패함 → 수동 삭제 |
| 스킵 수가 많음 | 정상. `itTTS`/`itTTSC` 테스트는 다른 모드에서 스킵됨 |
| 지정한 모드/언어로 안 돌아감 | `--` 또는 `--env` 누락, `--env` 두 번 사용 → "명령어 구성" 표대로 다시 입력 |
| `알 수 없는 MODE` | `--env mode=` 값 오타 → `TTS` / `TTSC` / `TTSC_STG` 중 하나 |
| headed 실행 중 갑자기 여러 테스트가 시간 초과 | 테스트 창이 최소화되거나 다른 창에 가려짐 → headless 로 다시 실행 |
| `/analyze-failures` 가 목록에 없음 | 다른 폴더를 열었거나 세션이 오래됨 → `Cypress_local` 폴더로 새 세션 |
| `Browser not found` | `--browser` 이름 오타 또는 미설치 → `npx cypress info`로 이름 확인 |
| Chrome에서는 통과, Firefox에서만 실패 | 브라우저 차이 가능성 → "브라우저별 주의사항" 참고, Chrome 결과 기준으로 판단 |
| Edge 실행 시 바로 종료되거나 경고 | Edge 버전이 오래됨 → Edge 업데이트 후 재실행 |
