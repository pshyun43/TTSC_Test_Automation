# 품질 점검 콘솔 서버 배포 — `https://10.10.138.230/testauto`

품질 점검 콘솔을 TTS 서버 주소 아래에서 열 수 있게 하는 절차다. 방식은 두 가지다.

| 방식 | 테스트가 도는 곳 | 특징 |
|---|---|---|
| A. 서버에서 직접 실행 | 10.10.138.230 서버 | 항상 열려 있다. 단, 서버에서는 TTSC 접속이 막혀 있어(403) TTS 모드만 된다 |
| **B. QA PC + SSH 터널** (현재 사용) | QA PC | TTS · TTSC 모두 된다. 서버에 아무것도 설치하지 않는다. PC 의 콘솔과 터널이 켜져 있을 때만 열린다 |

nginx 설정(공통 단계)은 두 방식이 같다.

---

## 공통 — nginx 설정 (1회)

1. `deploy/testauto.nginx.conf` 를 서버의 `/usr/local/TACHYON/TTS40/nginx/conf/conf.d/testauto.conf` 로 저장한다.
2. `nginx.conf` 의 443 `server { … }` 블록 **안**, `include …/conf.d/default.conf;` 바로 윗줄에 한 줄을 넣는다.

   ```nginx
   include /usr/local/TACHYON/TTS40/nginx/conf/conf.d/testauto.conf;
   ```

3. 문법 검사를 통과했을 때만 반영한다.

   ```bash
   cp nginx.conf nginx.conf.bak-testauto
   /usr/local/TACHYON/TTS40/nginx/sbin/nginx -t && /usr/local/TACHYON/TTS40/nginx/sbin/nginx -s reload
   ```

- `nginx -t` 가 실패하면 reload 하지 말고 백업으로 되돌린다. 제품 콘솔이 같은 nginx 를 쓴다.
- nginx 실행 파일 경로가 다르면 `ps -ef | grep nginx` 로 확인한다.
- **제품을 업데이트하면 nginx 설정이 초기화될 수 있다.** 그때는 이 단계를 다시 한다.

---

## A. 서버에서 직접 실행

확인된 서버 사양: Ubuntu 22.04 (x86_64), 4코어, 메모리 62GB, 디스크 여유 189GB, 외부 통신(npm) 가능.

### A-1) QA PC — 프로젝트 묶어서 보내기

프로젝트 폴더의 상위 폴더에서 실행한다. `node_modules`, 결과물, git 이력은 뺀다.

```bash
tar -czf testauto.tgz --exclude=node_modules --exclude=.git --exclude=cypress/results --exclude=cypress/videos --exclude=cypress/screenshots --exclude=cypress/downloads --exclude=scripts/console.config.json Cypress_local
```

```bash
scp -P 6422 testauto.tgz <계정>@10.10.138.230:/tmp/
```

> 묶음에는 테스트 계정 정보가 들어 있는 스펙과 `scripts/teams.config.json`(Teams 웹훅)이 포함된다.
> 서버 밖으로 옮기지 않는다.

### A-2) 서버 — Node · Cypress 실행 환경 설치 (root, 1회)

```bash
apt-get update && apt-get install -y libgtk2.0-0 libgtk-3-0 libgbm-dev libnotify-dev libnss3 libxss1 libasound2 libxtst6 xauth xvfb fonts-noto-cjk
```

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && apt-get install -y nodejs
```

- 첫 줄은 Cypress 가 화면 없이 브라우저를 띄우는 데 필요한 라이브러리와 한글 글꼴이다.
- Ubuntu 기본 `apt install nodejs` 는 버전이 낮아(12) Cypress 15 가 돌지 않는다. Node 20 이상이 필요하다.

### A-3) 서버 — 프로젝트 풀기 · 의존성 설치 (root, 1회)

전용 계정 `testauto` 로 실행한다(root 로 브라우저를 띄우지 않기 위함).

```bash
useradd -r -d /opt/testauto -s /usr/sbin/nologin testauto; mkdir -p /opt/testauto && tar -xzf /tmp/testauto.tgz -C /opt/testauto --strip-components=1 && chown -R testauto: /opt/testauto && rm /tmp/testauto.tgz
```

```bash
cd /opt/testauto && sudo -u testauto -H env CYPRESS_CACHE_FOLDER=/opt/testauto/.cache/Cypress npm ci
```

```bash
cd /opt/testauto && sudo -u testauto -H env CYPRESS_CACHE_FOLDER=/opt/testauto/.cache/Cypress npx cypress verify
```

`✔ Verified Cypress!` 가 나오면 실행 환경이 갖춰진 것이다. 라이브러리가 빠졌으면 여기서 이름이 나온다.

### A-4) 서버 — 콘솔 설정 · 서비스 등록 (root, 1회)

```bash
cp /opt/testauto/scripts/console.config.example.json /opt/testauto/scripts/console.config.json && vi /opt/testauto/scripts/console.config.json
```

`password` 를 8자 이상으로 직접 정한다. 그다음:

```bash
chown testauto: /opt/testauto/scripts/console.config.json && chmod 600 /opt/testauto/scripts/console.config.json && cp /opt/testauto/deploy/testauto.service /etc/systemd/system/ && systemctl daemon-reload && systemctl enable --now testauto
```

```bash
systemctl status testauto --no-pager; curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:4780/
```

`active (running)` 과 `200` 이 나오면 `https://10.10.138.230/testauto` 로 접속된다.

### A-5) (선택) 취약점 점검 — Docker · PowerShell

E2E 만 쓸 거면 건너뛴다. 취약점 점검(ZAP)은 Docker 컨테이너와 `zap-scan.ps1`(PowerShell)을 쓴다.

```bash
apt-get install -y docker.io && usermod -aG docker testauto && snap install powershell --classic && systemctl restart testauto
```

- Docker 는 서버에 가상 네트워크와 방화벽(iptables) 규칙을 추가한다. **제품 서버의 네트워크 구성에 영향을 줄 수 있으므로**
  서버 담당자와 확인한 뒤 설치한다.
- `docker` 그룹 권한은 사실상 root 권한이다.

### 코드를 고친 뒤 다시 올릴 때

A-1 로 다시 묶어 보낸 뒤 서버에서:

```bash
tar -xzf /tmp/testauto.tgz -C /opt/testauto --strip-components=1 && chown -R testauto: /opt/testauto && rm /tmp/testauto.tgz && systemctl restart testauto
```

`package.json` 의 의존성이 바뀌었을 때만 A-3 의 `npm ci` 를 다시 한다. `console.config.json` 은 묶음에서 빠져 있어 그대로 남는다.

### 서버 방식에서 알아 둘 것

- **TTSC 모드는 지금 서버에서 안 된다.** 서버에서 `https://ttsc.incacube.com` 을 호출하면 `403` 이 온다(QA PC 에서는 `200`).
  접속 IP 제한으로 보이며, 서버의 외부 IP 를 허용 목록에 넣어야 TTSC / TTSC_STG 를 돌릴 수 있다. TTS 모드는 영향 없다.
- "브라우저 창 띄우기"는 서버에 화면이 없어 숨겨진다. 브라우저는 기본(Electron)만 된다. Chrome 등을 쓰려면 서버에 따로 설치한다.
- 테스트 대상과 테스트 도구가 같은 서버에서 돈다. Cypress 실행 중에는 CPU 를 많이 써서 제품 응답이 느려질 수 있다.
  시간 초과 실패가 늘면 B 방식이나 별도 장비를 검토한다.
- Teams 알림은 서버에서 웹훅 주소로 나가는 통신이 돼야 한다.
- 로그: `journalctl -u testauto -f` / 중지: `systemctl stop testauto` / 제거: 서비스 비활성화 후 `/opt/testauto` 삭제.

---

## B. QA PC + SSH 터널

```
브라우저 ──https──▶ 10.10.138.230 nginx ──/testauto/──▶ 서버의 127.0.0.1:4780
                                                            │  (SSH 역방향 터널)
                                                            ▼
                                              QA PC 의 콘솔 (127.0.0.1:4780)
```

A 방식의 서비스가 떠 있으면 포트가 겹치므로 먼저 `systemctl stop testauto` 한다.

1. QA PC 에서 `scripts/console.config.example.json` 을 `scripts/console.config.json` 으로 복사하고 비밀번호(8자 이상)를 정한다.
2. 터미널 1 — 콘솔:

   ```bash
   npm run console
   ```

3. 터미널 2 — 터널 (비밀번호는 여기서 직접 입력):

   ```bash
   ssh -p 6422 -N -R 127.0.0.1:4780:127.0.0.1:4780 <계정>@10.10.138.230
   ```

### 자동 실행 (권장) — 터미널을 띄워 두지 않아도 되게

위 2·3번을 매번 손으로 하는 대신, QA PC 에서 한 번만 설정한다. 관리자 권한은 필요 없다.

```powershell
powershell -ExecutionPolicy Bypass -File scripts\console-autostart-setup.ps1
```

- 터널 전용 SSH 키(`~\.ssh\testauto_tunnel`)를 만들고 서버에 등록한다. **이때 한 번만** 서버 비밀번호를 입력한다.
  등록되는 키는 `127.0.0.1:4780` 역방향 터널만 열 수 있게 제한된다(셸·명령 실행 불가).
- 시작프로그램에 바로가기를 넣어, 로그인하면 `scripts\console-autostart.ps1` 이 숨은 창으로 실행된다.
- 이 스크립트는 15초마다 콘솔과 터널을 확인해 꺼져 있으면 다시 켠다. 재부팅·절전 뒤에도 1~2분 안에 복구된다.

| 하려는 일 | 명령 |
|---|---|
| 상태 보기 | `powershell -ExecutionPolicy Bypass -File scripts\console-autostart-setup.ps1 -Status` |
| 자동 실행 해제 | `powershell -ExecutionPolicy Bypass -File scripts\console-autostart-setup.ps1 -Remove` |
| 로그 보기 | `%LOCALAPPDATA%\testauto-console\` 의 `autostart.log`, `console.log`, `tunnel.log` |

콘솔 코드를 고친 뒤에는 작업 관리자에서 `node`(console-server)를 끝내면 15초 안에 새 코드로 다시 뜬다.
PC 에 로그인해 있어야 동작한다(로그아웃 상태에서는 뜨지 않는다).

---

## 증상별 조치

| 증상 | 원인 / 조치 |
|---|---|
| 제품 로그인 화면이 나옴 | nginx 에 `testauto.conf` include 가 반영되지 않음 → 공통 단계 확인, reload |
| `502 Bad Gateway` | 콘솔이 꺼짐 → A: `systemctl status testauto`, B: 콘솔·터널 다시 켜기 |
| 서비스가 바로 죽음 | `journalctl -u testauto -n 30`. 비밀번호가 없거나 8자 미만이면 시작되지 않는다 |
| `허용되지 않은 호스트` | `console.config.json` 의 `publicOrigin` 이 접속 주소와 다름 |
| 로그인 5회 실패 후 안 됨 | 10분간 잠김 |
| E2E 가 시작 직후 실패 (`Xvfb`, `missing library`) | A-2 의 라이브러리 설치 확인 → `npx cypress verify` |
| 취약점 점검이 `pwsh` / `docker` 를 못 찾음 | A-5 미설치, 또는 설치 후 `systemctl restart testauto` 를 안 함 |
| (B) 터널이 `remote port forwarding failed` | 서버 4780 포트를 이미 다른 프로세스가 쓰는 중. PC 재부팅·절전·네트워크 끊김 뒤라면 서버에 **이전 터널이 죽은 채 남은 것**이다. 감시 스크립트가 콘솔 주소를 호출해 서버가 포트를 놓게 한 뒤 30초마다 다시 붙는다(수 분~20분). 바로 풀려면 서버에서 `ss -ltnp | grep 4780` 으로 나온 `sshd` PID 를 종료한다. 재발을 막으려면 서버 `/etc/ssh/sshd_config` 에 `ClientAliveInterval 30`, `ClientAliveCountMax 3` 을 넣고 `systemctl reload sshd`(Ubuntu 는 `ssh`) — 끊긴 터널을 서버가 90초 안에 정리한다 |

## 공통으로 알아 둘 것

- 로그인은 12시간 유지된다. 콘솔을 다시 시작하면 모두 로그아웃된다.
- 한 번에 한 작업만 실행된다. 다른 사람이 실행 중이면 버튼이 잠기고 같은 로그가 보인다.
- 보고서에는 내부 주소와 화면 캡처가 들어 있다. 비밀번호는 필요한 사람에게만 알린다.
- Active 점검은 스테이징(TTSC_STG)과 사내 테스트 서버(TTS · TTS_CC)에서만 실행된다. TTSC 운영은 고를 수 없다.
