<#
.SYNOPSIS
  품질 점검 콘솔 + SSH 터널을 로그인할 때 자동으로 켜지게 설정한다. (QA PC 에서 한 번만)

.DESCRIPTION
  1) 터널 전용 SSH 키를 만든다            ~\.ssh\testauto_tunnel  (없을 때만)
  2) 그 키를 서버에 등록한다              이때 한 번만 서버 비밀번호를 직접 입력한다
       - 등록되는 키는 "127.0.0.1:4780 역방향 터널"만 할 수 있게 제한된다 (셸·명령 실행 불가)
  3) 시작프로그램에 바로가기를 넣는다      로그인하면 scripts\console-autostart.ps1 이 숨은 창으로 실행
  4) 지금 바로 한 번 실행한다

  관리자 권한은 필요 없다.

.EXAMPLE
  .\scripts\console-autostart-setup.ps1            # 설정
  .\scripts\console-autostart-setup.ps1 -Status    # 지금 상태 보기
  .\scripts\console-autostart-setup.ps1 -Remove    # 자동 실행 해제 (키는 남는다)
#>
[CmdletBinding()]
param(
  [int]$Port = 4780,
  [string]$Server = "10.10.138.230",
  [int]$SshPort = 6422,
  [string]$User = "root",
  [string]$Key = (Join-Path $env:USERPROFILE ".ssh\testauto_tunnel"),
  [switch]$Status,
  [switch]$Remove
)

$ErrorActionPreference = "Stop"
$Watch = Join-Path $PSScriptRoot "console-autostart.ps1"
$Startup = [Environment]::GetFolderPath("Startup")
$Link = Join-Path $Startup "TestAuto Console.lnk"
$LogDir = Join-Path $env:LOCALAPPDATA "testauto-console"
$Forward = "127.0.0.1:${Port}:127.0.0.1:${Port}"

function Step($msg) { Write-Host ""; Write-Host "==> $msg" -ForegroundColor Cyan }
function Get-Watchers {
  Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -like "*console-autostart.ps1*" -and $_.ProcessId -ne $PID }
}
function Show-Status {
  $console = [bool](Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)
  $tunnel = [bool](Get-CimInstance Win32_Process -Filter "Name='ssh.exe'" | Where-Object { $_.CommandLine -like "*$Forward*" })
  Write-Host ("  자동 실행 등록 : {0}" -f $(if (Test-Path $Link) { "됨" } else { "안 됨" }))
  Write-Host ("  지켜보는 중    : {0}" -f $(if (Get-Watchers) { "예" } else { "아니오" }))
  Write-Host ("  콘솔 (포트 $Port) : {0}" -f $(if ($console) { "켜짐" } else { "꺼짐" }))
  Write-Host ("  터널           : {0}" -f $(if ($tunnel) { "연결됨" } else { "끊김" }))
  Write-Host "  로그           : $LogDir"
}

if ($Status) { Show-Status; exit 0 }

if ($Remove) {
  Step "자동 실행 해제"
  if (Test-Path $Link) { Remove-Item $Link -Force; Write-Host "  시작프로그램에서 뺐습니다." } else { Write-Host "  등록되어 있지 않습니다." }
  Get-Watchers | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Write-Host "  지금 켜져 있는 콘솔과 터널은 그대로 둡니다. 끄려면 작업 관리자에서 node / ssh 를 종료하세요."
  Write-Host "  서버에 등록한 키를 지우려면 서버의 ~/.ssh/authorized_keys 에서 'testauto-tunnel' 줄을 삭제하세요."
  exit 0
}

# ---------- 1) 키 ----------
Step "터널 전용 SSH 키"
if (-not (Get-Command ssh -ErrorAction SilentlyContinue)) { throw "ssh 가 없습니다. Windows 설정 > 선택적 기능에서 'OpenSSH 클라이언트'를 설치하세요." }
if (Test-Path $Key) { Write-Host "  이미 있습니다: $Key" }
else {
  New-Item -ItemType Directory -Force (Split-Path -Parent $Key) | Out-Null
  & ssh-keygen -q -t ed25519 -f $Key -N '""' -C "testauto-tunnel"
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path $Key)) { throw "키를 만들지 못했습니다." }
  Write-Host "  만들었습니다: $Key"
}

# ---------- 2) 서버 등록 ----------
Step "서버에 키 등록 ($User@${Server}:$SshPort)"
# 키로 접속되는지 조용히 확인한다. (등록 전에는 실패하는 것이 정상이므로 ssh 의 오류 출력은 끈다)
function Test-KeyLogin {
  $probe = @("-p", $SshPort, "-i", $Key, "-o", "BatchMode=yes", "-o", "IdentitiesOnly=yes", "-o", "ConnectTimeout=8",
             "-o", "StrictHostKeyChecking=accept-new", "-o", "LogLevel=QUIET", "$User@$Server", "true")
  $ErrorActionPreference = "Continue"
  & ssh @probe | Out-Null
  return ($LASTEXITCODE -eq 0)
}
if (Test-KeyLogin) { Write-Host "  이미 등록되어 있습니다." }
else {
  $pub = (Get-Content "$Key.pub" -Raw).Trim()
  # 이 키로는 지정한 역방향 터널만 열 수 있다. 셸·명령·다른 포트 전달은 막는다
  $entry = "restrict,port-forwarding,permitlisten=`"127.0.0.1:$Port`",command=`"echo tunnel-only`" $pub"
  Write-Host "  서버 비밀번호를 한 번 입력하세요. (이번 한 번뿐입니다)" -ForegroundColor Yellow
  $entry | & ssh -p $SshPort -o StrictHostKeyChecking=accept-new "$User@$Server" "umask 077; mkdir -p ~/.ssh; tr -d '\r' >> ~/.ssh/authorized_keys"
  if ($LASTEXITCODE -ne 0) { throw "키 등록에 실패했습니다. 비밀번호와 서버 접속을 확인한 뒤 다시 실행하세요." }
  if (-not (Test-KeyLogin)) { throw "키를 올렸지만 키로 접속되지 않습니다. 서버의 sshd 설정(PubkeyAuthentication, PermitRootLogin)을 확인하세요." }
  Write-Host "  등록했습니다. 이제 비밀번호 없이 터널이 열립니다."
}

# ---------- 3) 시작프로그램 ----------
Step "로그인할 때 자동 실행"
$ws = New-Object -ComObject WScript.Shell
$sc = $ws.CreateShortcut($Link)
$sc.TargetPath = (Get-Command powershell.exe).Source
$sc.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$Watch`""
$sc.WorkingDirectory = (Split-Path -Parent $PSScriptRoot)
$sc.WindowStyle = 7
$sc.Description = "품질 점검 콘솔 + SSH 터널 자동 실행"
$sc.Save()
Write-Host "  등록했습니다: $Link"

# ---------- 4) 지금 실행 ----------
Step "지금 실행"
if (Get-Watchers) { Write-Host "  이미 지켜보는 중입니다." }
else { Start-Process -FilePath $sc.TargetPath -ArgumentList $sc.Arguments -WorkingDirectory $sc.WorkingDirectory -WindowStyle Hidden }
Write-Host "  터미널에서 직접 띄워 둔 터널(ssh)이 있으면 그대로 써도 되고, 닫아도 자동으로 다시 연결됩니다."
Start-Sleep 8
Show-Status
Write-Host ""
Write-Host "접속: https://$Server/testauto/" -ForegroundColor Green
