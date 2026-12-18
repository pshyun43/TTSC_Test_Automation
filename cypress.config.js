//Cypress 환경 설정 및 Node 이벤트 처리를 담당하며, MySQL 연동, 파일 다운로드, 엑셀 파일 읽기 및 검증 기능을 포함하고 있음

const { defineConfig } = require("cypress");

const mysql = require("mysql");
const fs = require("fs");
const XLSX = require("xlsx");
const XLSXStyle = require("xlsx-style"); // 스타일 적용
const https = require("https"); // HTTP 요청 모듈
const path = require("path");


module.exports = defineConfig({
  projectId: "4zo5ec",
  e2e: {
    testIsolation: true,  // 매우 강력 — 테스트 간 세션 공유 X
    // 실행 모드(cypress run)에서는 실패한 테스트를 1번 다시 시도한다.
    // beforeEach(세션 복원 · 페이지 진입)가 한 번 삐끗하면 그 섹션의 남은 테스트가 전부 스킵되기 때문이다.
    // (2026-12-04 TTS KR: 일시적 실패 14건 때문에 53건이 스킵됨 — 같은 14건은 단독 재실행에서 모두 통과)
    // 재시도로 통과한 테스트는 보고서의 '시도' 열에 2로 남는다.
    retries: { runMode: 1, openMode: 0 },
    env: {
      //연동하는 DB의 정보
      db: {
        host: "10.10.138.230",
        user: "root",
        password: "!Incasys0",
        database: "00184NJ3R9",
        port: 13603
      }
    },
    // 엑셀 파일 저장 시 파일을 다운로드하려는 서버의 SSL/TLS 인증서가 만료되는 것을 방지
    chromeWebSecurity: false, // SSL 인증서 검증 비활성화
    defaultCommandTimeout: 10000, // 타임아웃 증가
    // 한 스펙이 화면 하나로 20~40분을 돌기 때문에 뒤쪽 테스트로 갈수록 브라우저 메모리가 쌓인다.
    // 테스트 사이에 브라우저 메모리를 정리하게 한다 (Chromium 계열 · Electron 에서 동작).
    // 참고: numTestsKeptInMemory 는 cypress run 에서 이미 0 이 기본이라 따로 두지 않는다
    //       (0 으로 고정하면 cypress open 의 지난 테스트 화면 되돌려 보기가 안 된다).
    experimentalMemoryManagement: true,

    supportFile: "cypress/support/commands.js",
    testIsolation: false,
    setupNodeEvents(on, config) {
      // === OWASP ZAP 연동 ===
      // ZAP 스캔은 "업스트림 프록시 체인"으로 연결한다:
      //   브라우저 → Cypress(자체 프록시) → ZAP → 서버
      // 브라우저의 --proxy-server를 ZAP으로 덮어쓰면 Cypress가 브라우저를 제어하는
      // 통로까지 뺏겨 "browser never connected"로 실패한다. 대신 Cypress가 기본
      // 지원하는 HTTP_PROXY / HTTPS_PROXY 환경변수로 Cypress의 상류 트래픽만
      // ZAP으로 보낸다. (자체 서명 인증서는 NODE_TLS_REJECT_UNAUTHORIZED=0 로 통과)
      //
      // 실행 예)
      //   PowerShell:  $env:HTTP_PROXY="http://localhost:8090"; $env:HTTPS_PROXY="http://localhost:8090"; $env:NODE_TLS_REJECT_UNAUTHORIZED="0"; npx cypress run
      //   bash:        HTTP_PROXY=http://localhost:8090 HTTPS_PROXY=http://localhost:8090 NODE_TLS_REJECT_UNAUTHORIZED=0 npx cypress run
      // 변수 미설정 시 평소 E2E 실행에는 아무 영향 없음.

      // === 실행 영상 화질 ===
      // 창 없이(headless) 돌리면 브라우저 창이 1280x720 이라, 왼쪽 명령 로그를 빼고 남은
      // 자리에 1440x900 화면이 절반 이하로 줄어들어 녹화된다(글자가 뭉개짐).
      // 영상을 녹화할 때만 창을 키워 화면이 줄어들지 않고 그대로 찍히게 한다.
      // 창 크기는 테스트 동작(cy.viewport)에는 영향이 없다. 영상 파일은 그만큼 커진다.
      const VIDEO_WINDOW = { width: 2048, height: 1152 };
      on("before:browser:launch", (browser = {}, launchOptions) => {
        if (!config.video || !browser.isHeadless) return launchOptions;
        const { width, height } = VIDEO_WINDOW;
        if (browser.name === "electron") {
          launchOptions.preferences.width = width;
          launchOptions.preferences.height = height;
        } else if (browser.family === "chromium") {
          launchOptions.args.push(`--window-size=${width},${height}`, "--force-device-scale-factor=1");
        } else if (browser.family === "firefox") {
          launchOptions.args.push(`--width=${width}`, `--height=${height}`);
        }
        return launchOptions;
      });

      // === 실행 결과 저장 + 결과 보고서 자동 생성 ===
      // cypress run 이 모두 끝나면(after:run) 테스트별 결과를 run-results.json 으로
      // 남기고 scripts/test-report.cjs 로 HTML/Excel 보고서를 만든다.
      // (cypress open 에서는 after:run 이 발생하지 않는다 — 그때는 아래 명령으로 생성)
      //   node scripts/test-report.cjs
      // === 정책 저장 대기 시간 기록 ===
      // 스펙의 savePolicyAndExpectSuccess 가 저장할 때마다 걸린 시간을 보내 온다(task: recordSaveWait).
      // 실행이 느렸을 때 PC 탓인지 서버 탓인지 가리려는 것 — 서버가 느리면 이 값이 커진다.
      //   msgMs   : [확인] 클릭 → "작업 성공" 메시지
      //   closeMs : [확인] 클릭 → 저장 확인 창이 닫힘 (한도 30초)
      const saveWaits = [];
      on("before:run", () => { saveWaits.length = 0; });
      const summarizeSaveWaits = () => {
        if (!saveWaits.length) return null;
        const closes = saveWaits.map((w) => w.closeMs).sort((a, b) => a - b);
        const avg = (arr) => Math.round(arr.reduce((s, v) => s + v, 0) / arr.length);
        return {
          count: saveWaits.length,
          avgCloseMs: avg(closes),
          medianCloseMs: closes[Math.floor(closes.length / 2)],
          maxCloseMs: closes[closes.length - 1],
          avgMsgMs: avg(saveWaits.map((w) => w.msgMs)),
          over15s: closes.filter((v) => v >= 15000).length, // 한도(30초)의 절반을 넘긴 횟수
          slowest: [...saveWaits].sort((a, b) => b.closeMs - a.closeMs).slice(0, 5),
        };
      };
      // 실행 직전 PC 상태 (scripts/run-e2e.cjs 가 남긴다). 래퍼 없이 돌렸거나 오래된 파일이면 쓰지 않는다.
      const readPreflight = (startedAt) => {
        try {
          const pf = JSON.parse(fs.readFileSync(path.join(__dirname, "cypress/results/preflight.json"), "utf8"));
          const gap = new Date(startedAt).getTime() - new Date(pf.checkedAt).getTime();
          return gap >= 0 && gap < 10 * 60 * 1000 ? pf : null;
        } catch (e) { return null; }
      };

      on("after:run", (results) => {
        if (!results || !results.runs) return; // 실행 자체가 실패한 경우(브라우저 미기동 등)
        // 인증 문서용 화면 스캔(DocScan)은 테스트가 아니다 → E2E 결과 · 보고서를 덮어쓰지 않는다
        if (results.runs.length && results.runs.every((run) => /DocScan\.cy\.js$/.test(run.spec.relative))) return;

        const resultsDir = path.join(__dirname, "cypress/results");
        fs.mkdirSync(resultsDir, { recursive: true });

        const slim = {
          generatedAt: new Date().toISOString(),
          lang: config.env.lang || "KR",
          cypressVersion: results.cypressVersion,
          browserName: results.browserName,
          browserVersion: results.browserVersion,
          startedTestsAt: results.startedTestsAt,
          endedTestsAt: results.endedTestsAt,
          totalDuration: results.totalDuration,
          totalTests: results.totalTests,
          totalPassed: results.totalPassed,
          totalFailed: results.totalFailed,
          totalPending: results.totalPending,
          totalSkipped: results.totalSkipped,
          pc: readPreflight(results.startedTestsAt),   // 실행 직전 PC 상태 (없으면 null)
          saveWaits: summarizeSaveWaits(),             // 정책 저장 대기 시간 요약 (저장이 없었으면 null)
          runs: results.runs.map((run) => ({
            spec: { relative: run.spec.relative, name: run.spec.name },
            stats: run.stats,
            screenshots: (run.screenshots || []).map((s) => ({ name: s.name, path: s.path })),
            tests: (run.tests || []).map((t) => ({
              title: t.title,
              state: t.state,
              duration: t.duration,
              displayError: t.displayError,
              attempts: (t.attempts || []).map((a) => ({ state: a.state })),
            })),
          })),
        };
        fs.writeFileSync(path.join(resultsDir, "run-results.json"), JSON.stringify(slim, null, 2), "utf8");
        if (slim.saveWaits) {
          const s = slim.saveWaits;
          const sec = (ms) => (ms / 1000).toFixed(1);
          console.log(`\n[정책 저장 대기] ${s.count}회 · 평균 ${sec(s.avgCloseMs)}초 · 중간 ${sec(s.medianCloseMs)}초 · 최대 ${sec(s.maxCloseMs)}초 (한도 30초) · 15초 이상 ${s.over15s}회`);
        }

        let reportFiles = null;
        try {
          const { generate } = require("./scripts/test-report.cjs");
          const { htmlPath, xlsxPath, sum } = generate();
          reportFiles = { htmlPath, xlsxPath };
          console.log(`\n[결과 보고서] 전체 ${sum.total} · 성공 ${sum.passed} · 실패 ${sum.failed} · 스킵 ${sum.pending + sum.skipped} · 성공률 ${sum.passRate}%`);
          console.log(`  HTML : ${htmlPath}`);
          console.log(`  Excel: ${xlsxPath}\n`);
        } catch (e) {
          // 보고서 생성 실패가 테스트 실행 결과를 가리지 않도록 경고만 남긴다
          console.error(`[결과 보고서] 생성 실패: ${e.message}`);
        }

        // Teams 웹훅이 설정돼 있으면 결과 카드를 채널로 보낸다 (scripts/teams-notify.cjs 참고)
        const teams = require("./scripts/teams-notify.cjs");
        // 품질 점검 콘솔에서 실행하면 자동 전송하지 않는다 → 화면의 "Teams 로 보내기" 버튼으로만 보낸다
        if (process.env.TEAMS_AUTO_NOTIFY === "off") { console.log("[Teams] 자동 전송 안 함 (콘솔의 'Teams 로 보내기' 버튼으로 전송)"); return; }
        if (!teams.isConfigured()) return;
        return teams.notify({ reportFiles })
          .then((r) => console.log(r.sent ? `[Teams] 전송 완료` : `[Teams] 전송 안 함: ${r.reason}`))
          .catch((e) => console.error(`[Teams] 전송 실패: ${e.message}`));
      });

      on("task", {

        // 정책 저장 1회에 걸린 시간 기록 (위 "정책 저장 대기 시간 기록" 참고)
        recordSaveWait({ test, msgMs, closeMs }) {
          saveWaits.push({ test, msgMs, closeMs });
          return null;
        },

        // 테스트 결과를 엑셀 파일에 "단일 결과"만 저장 (덮어쓰기)
        writeExcelFile({ filePath, data }) {
          return new Promise((resolve, reject) => {
            try {
              const fs = require("fs");
              const XLSX = require("xlsx");
              const XLSXStyle = require("xlsx-style");

              // 기존 테스트 결과 파일이 존재하면 삭제
              if (fs.existsSync(filePath)) {
                try {
                  fs.unlinkSync(filePath);
                  console.log(`기존 엑셀 파일 삭제 완료: ${filePath}`);
                } catch (err) {
                  console.error(`기존 파일 삭제 실패: ${err.message}`);
                  return reject(err);
                }
              }

              // 새로운 데이터에 인덱스 추가
              const newData = data.map((item, index) => ({
                Index: index + 1, // 1부터 시작하는 인덱스 추가
                ...item,
              }));

              const workbook = XLSX.utils.book_new(); // 새 엑셀 파일 생성
              const worksheet = XLSX.utils.json_to_sheet(newData); // JSON 데이터를 시트로 변환

              // 첫 행(헤더 row) 스타일 설정
              const range = XLSX.utils.decode_range(worksheet["!ref"]);
              const headerRow = range.s.r;

              for (let R = range.s.r; R <= range.e.r; ++R) {
                for (let C = range.s.c; C <= range.e.c; ++C) {
                  const cellAddress = XLSX.utils.encode_cell({ r: R, c: C });
                  if (!worksheet[cellAddress]) continue;

                  if (R === headerRow) {
                    // 헤더 스타일 적용
                    worksheet[cellAddress].s = {
                      font: { bold: true },
                      fill: { fgColor: { rgb: "D7DCE3" } }, // 배경색 (RGB 215, 220, 227)
                      alignment: { horizontal: "center", vertical: "center" },
                      border: {
                        top: { style: "medium", color: { rgb: "000000" } },
                        bottom: { style: "medium", color: { rgb: "000000" } },
                        left: { style: "medium", color: { rgb: "000000" } },
                        right: { style: "medium", color: { rgb: "000000" } },
                      },
                    };
                  } else {
                    // 데이터 셀 스타일 적용
                    const statusColumnIndex = Object.keys(newData[0]).indexOf("Status");
                    const statusCell = XLSX.utils.encode_cell({ r: R, c: statusColumnIndex });

                    let cellStyle = {
                      border: {
                        top: { style: "thin", color: { rgb: "000000" } },
                        bottom: { style: "thin", color: { rgb: "000000" } },
                        left: { style: "thin", color: { rgb: "000000" } },
                        right: { style: "thin", color: { rgb: "000000" } },
                      },
                    };

                    // `Status`가 `"Failed"`이면 빨간색 글씨
                    if (worksheet[statusCell] && worksheet[statusCell].v === "Failed") {
                      cellStyle.font = { color: { rgb: "FF0000" } };
                    }

                    worksheet[cellAddress].s = cellStyle; // 스타일 적용
                  }
                }
              }

              // 열 너비 자동 조정
              const columnWidths = Object.keys(newData[0]).map((key) => ({
                wch: Math.max(
                  key.length * 2, // 한글 포함 가중치 증가
                  ...newData.map((row) =>
                    row[key]
                      ? row[key].toString().split("").reduce((acc, char) => acc + (char.match(/[가-힣]/) ? 2 : 1), 0)
                      : 0
                  )
                ),
              }));
              worksheet["!cols"] = columnWidths;

              // 시트 추가
              XLSX.utils.book_append_sheet(workbook, worksheet, "TestResults");

              // 엑셀 파일 저장 (Promise 반환)
              XLSXStyle.writeFile(workbook, filePath, { bookType: "xlsx", cellStyles: true });

              console.log(`엑셀 파일 저장 완료: ${filePath}`);
              resolve(`엑셀 파일 저장 성공: ${filePath}`);
            } catch (error) {
              console.error(`엑셀 파일 저장 오류: ${error.message}`);
              reject(error);
            }
          });
        },

        //Cypress는 기본적으로 브라우저 내에서 실행되기 때문에 직접적으로 데이터베이스(MySQL)와 통신할 수 없음
        //하지만, Cypress의 task() 기능을 사용하면 Node.js 환경에서 실행되는 코드를 정의하고 실행할 수 있다

        // MySQL 쿼리 실행
        queryDatabase({ query, connectionConfig }) {
          const connection = mysql.createConnection(connectionConfig);

          return new Promise((resolve, reject) => {
            connection.query(query, (error, results) => {
              if (error) {
                reject(error);
              } else {
                resolve(results);
              }
              connection.end();
            });
          });
        },

        // 기존 엑셀 파일 정리
        deleteFile(filePath) {
          if (fs.existsSync(filePath)) {
            fs.unlinkSync(filePath); // 파일 삭제
            console.log(`존재하는 파일을 삭제합니다 : ${filePath}`);
          }
          return null;
        },

        // 엑셀 파일 읽기
        readExcelFile(filePath) {
          const workbook = XLSX.readFile(filePath);
          return workbook;
        },

        // 파일 다운로드
        downloadFile({ url, downloadFolder, fileName }) {
          const filePath = path.join(downloadFolder, fileName);

          return new Promise((resolve, reject) => {
            const file = fs.createWriteStream(filePath);
            https
              .get(url, (response) => {
                if (response.statusCode !== 200) {
                  return reject(
                    new Error(`파일 다운로드 실패 : ${response.statusCode}`)
                  );
                }
                response.pipe(file);
                file.on("finish", () => {
                  file.close();
                  resolve(filePath);
                });
              })
              .on("error", (error) => {
                fs.unlink(filePath, () => reject(error));
              });
          });
        },

        // 엑셀 G열 데이터 읽기 추가
        readExcelColumn: ({ filePath, column }) => {
          if (!fs.existsSync(filePath)) {
            throw new Error(`파일을 찾을 수 없음 : ${filePath}`);
          }
          const workbook = XLSX.readFile(filePath);
          const sheet = workbook.Sheets[workbook.SheetNames[0]];
          const jsonData = XLSX.utils.sheet_to_json(sheet, { header: 1 });

          // G열 (7번째 컬럼 = index 6) 데이터 추출
          return jsonData.map((row) => row[column]).slice(1); // 첫 번째 행(헤더) 제외
        },

      });

      return config;
    },
  },
});
