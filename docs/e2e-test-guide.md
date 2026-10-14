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
         └─ scripts/teams-notify.cjs           Teams 채널로 결과 카드 전송
```

## 목차

1. [빠른 시작](#빠른-시작)
2. [자동화 테스트 실행](#1-자동화-테스트-실행)
3. [브라우저 설정](#브라우저-설정)
4. [테스트 보고서 작성](#2-테스트-보고서-작성)
5. [Teams 알림 전송](#3-teams-알림-전송)
6. [프로젝트 구조](#프로젝트-구조)
7. [테스트 구성](#테스트-구성)
8. [공통 검증 기능](#공통-검증-기능)
9. [기대값 관리 (필터 / 컬럼)](#기대값-관리-필터--컬럼)
10. [실패 메시지 읽는 법](#실패-메시지-읽는-법)
11. [문제 해결](#문제-해결)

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
| Cypress GUI로 실행 | `npm run test:open` | 보고서·Teams 자동 처리 안 됨 |

---

## 1. 자동화 테스트 실행

### 준비

1. `cypress/e2e/TTS_TTSC_Auto.cy.js` 3번째 줄의 `MODE`를 실행할 환경으로 맞춘다.

   ```js
   const MODE = 'TTS';   // 'TTS' | 'TTSC'(운영) | 'TTSC_STG'(스테이징)
   ```

2. 특정 테스트만 돌리려고 붙여 둔 `it.only`가 남아 있으면 `it`으로 되돌린다.
   남아 있으면 그 테스트만 실행된다.

### 실행

```bash
npm run test:e2e
```

표시 언어를 바꿔 실행하려면 (KR / EN / JP / CN, 기본값 KR):

```bash
npm run test:e2e -- --env lang=EN
```

로그인 세션을 만들 때 이 언어로 전환하고 세션에 저장하므로, 모든 테스트가 같은 언어로 실행된다.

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
| `lang=KR\|EN\|JP\|CN` | `KR` | 표시 언어 |
| `failOnDetectedErrors=true` | 꺼짐 | HTTP/JS/화면 오류가 감지되면 해당 테스트를 실패 처리 (기본은 기록만) |
| `failOnConsoleError=true` | 꺼짐 | `console.error` / 처리 안 된 Promise 거부도 실패 처리 |
| `failOnUncaughtException=false` | 켜짐 | 앱 JS 예외를 기록만 하고 테스트는 계속 진행 |

여러 개를 줄 때는 쉼표로 잇는다.

```bash
npm run test:e2e -- --env lang=JP,failOnDetectedErrors=true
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

- `테스트결과보고서_<모드>_<언어>_<날짜시각>.html`: 공유용 단일 파일
  - PASS/FAIL 배지, 성공률 도넛 차트, KPI 카드, 가장 오래 걸린 테스트 TOP 5
  - 섹션별 결과와 성공/실패 비율 막대
  - 실패 상세 (오류 메시지 + 실패 스크린샷)
  - 감지된 오류, 언어팩 누락
  - 전체 결과 목록 (성공/실패/스킵 필터, 검색)
- `테스트결과보고서_<모드>_<언어>_<날짜시각>.xlsx`: `요약` / `테스트 결과` / `오류 감지` / `언어팩 누락` 시트
- `latest.html`, `latest.xlsx`: 항상 가장 최근 보고서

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
│  ├─ teams-notify.cjs            Teams 전송
│  ├─ teams.config.json           Teams 웹훅 설정 (git 제외)
│  ├─ coverage-report.cjs         커버리지 리포트
│  └─ zap-report.js               보안 스캔 리포트 (docs/security-scan.md 참고)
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
| 9) 현황 - 엔드포인트 | 필터 항목, 우클릭 메뉴, 사용자 상세정보, 컬럼 초기화, 검역소 |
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
- TTS 전용: 롤백/업데이트 컨텍스트 메뉴, 자산관리, 제품 버전 관리, 데이터 백업/복구, 시스템 설정 등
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

```bash
node scripts/coverage-report.cjs
```

`--stubs`를 붙이면 빠진 탭의 `it()` 뼈대까지 출력한다.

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
| `Browser not found` | `--browser` 이름 오타 또는 미설치 → `npx cypress info`로 이름 확인 |
| Chrome에서는 통과, Firefox에서만 실패 | 브라우저 차이 가능성 → "브라우저별 주의사항" 참고, Chrome 결과 기준으로 판단 |
| Edge 실행 시 바로 종료되거나 경고 | Edge 버전이 오래됨 → Edge 업데이트 후 재실행 |
