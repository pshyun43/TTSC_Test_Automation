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
    //retries: 2, // 실패 시 2번까지 재시도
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

    supportFile: "cypress/support/commands.js",
    testIsolation: false,
    setupNodeEvents(on, config) {
      // === OWASP ZAP 연동 ===
      // ZAP_PROXY 환경변수가 설정되면 브라우저 트래픽을 ZAP 프록시로 통과시켜
      // 테스트 수행 중 발생하는 모든 요청이 ZAP의 passive scan 대상이 되게 한다.
      // 예) ZAP_PROXY=localhost:8090 npx cypress run
      // 평소 E2E 실행에는 영향 없음(변수 미설정 시 프록시 미적용).
      on("before:browser:launch", (browser = {}, launchOptions) => {
        const zapProxy = process.env.ZAP_PROXY;
        if (!zapProxy) return launchOptions;

        if (browser.family === "chromium") {
          launchOptions.args.push(`--proxy-server=http://${zapProxy}`);
          // ZAP이 중간에서 가로챈 HTTPS(자체 서명 인증서)를 통과시키기 위함
          launchOptions.args.push("--ignore-certificate-errors");
          // 주의: --proxy-bypass-list=<-loopback> 를 넣으면 Cypress가 브라우저를
          // 제어하는 내부 연결(127.0.0.1)까지 프록시로 가서 "browser never connected"
          // 로 실패한다. Chrome 기본값은 loopback을 프록시에서 제외(bypass)하므로,
          // 앱 트래픽(외부 도메인/내부망 IP)만 ZAP을 통과하고 Cypress 제어 채널은
          // 정상 동작한다 — 별도 bypass 설정 불필요.
        }
        return launchOptions;
      });

      on("task", {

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
