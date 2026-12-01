<#
.SYNOPSIS
  품질 점검 콘솔과 SSH 터널을 켜 두고, 꺼지면 다시 켠다. (QA PC 용)

.DESCRIPTION
  15초마다 두 가지를 확인한다.
    1) 콘솔  : 포트 4780 이 안 열려 있으면 node scripts/console-server.cjs 를 띄운다
    2) 터널  : 서버(10.10.138.230)로 가는 역방향 터널이 없으면 ssh 를 띄운다
  PC 를 켜거나 절전에서 깨어나 연결이 끊겨도 1~2분 안에 스스로 복구된다.

  직접 실행할 일은 거의 없다. scripts\console-autostart-setup.ps1 이 로그인할 때 자동으로
  실행되도록 등록해 준다. 터널은 비밀번호 대신 전용 키(~\.ssh\testauto_tunnel)를 쓴다.

  로그: %LOCALAPPDATA%\testauto-console\  (autostart.log, console.log, tunnel.log)

.EXAMPLE
  .\scripts\console-autostart.ps1          # 계속 지켜보기 (Ctrl+C 로 종료)
  .\scripts\console-autostart.ps1 -Once    # 한 번만 확인하고 끝
#>
[CmdletBinding()]
param(
  [int]$Port = 4780,
  [string]$Server = "10.10.138.230",
  [int]$SshPort = 6422,
  [string]$User = "root",
  [string]$Key = (Join-Path $env:USERPROFILE ".ssh\testauto_tunnel"),
  [int]$Interval = 15,
  [switch]$Once
)

$ErrorActionPreference = "Continue"
$Root = Split-Path -Parent $PSScriptRoot
$LogDir = Join-Path $env:LOCALAPPDATA "testauto-console"
New-Item -ItemType Directory -Force $LogDir | Out-Null
$LogFile = Join-Path $LogDir "autostart.log"

function Log($msg) {
  $line = "{0}  {1}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $msg
  # 숨은 창으로 돌 때 로그 쓰기가 실패해도 감시 루프는 멈추지 않게 한다
  try { [System.IO.File]::AppendAllText($LogFile, $line + [Environment]::NewLine, (New-Object System.Text.UTF8Encoding($true))) } catch { }
  try { Write-Host $line } catch { }
}
# 로그가 너무 커지면 이전 것 하나만 남기고 새로 쓴다
function Trim-Log($path) {
  if ((Test-Path $path) -and (Get-Item $path).Length -gt 5MB) { Move-Item -Force $path "$path.old" }
}

# 같은 스크립트가 두 번 뜨지 않게 한다
$created = $false
$mutex = New-Object System.Threading.Mutex($true, "Local\testauto-console-autostart", [ref]$created)
if (-not $created) { Write-Host "이미 실행 중입니다."; exit 0 }

function Test-Console {
  return [bool](Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)
}
function Start-Console {
  $node = (Get-Command node -ErrorAction SilentlyContinue).Source
  if (-not $node) { Log "콘솔: node 를 찾지 못했습니다 (PATH 확인)"; return }
  Trim-Log (Join-Path $LogDir "console.log")
  Start-Process -FilePath $node -ArgumentList "scripts/console-server.cjs" -WorkingDirectory $Root -WindowStyle Hidden `
    -RedirectStandardOutput (Join-Path $LogDir "console.log") -RedirectStandardError (Join-Path $LogDir "console.err.log") | Out-Null
  Log "콘솔: 시작했습니다 (포트 $Port)"
}

$Forward = "127.0.0.1:${Port}:127.0.0.1:${Port}"
function Test-Tunnel {
  # 이 스크립트가 띄운 것이든 터미널에서 직접 띄운 것이든, 같은 터널이 있으면 그대로 둔다
  $p = Get-CimInstance Win32_Process -Filter "Name='ssh.exe'" -ErrorAction SilentlyContinue |
       Where-Object { $_.CommandLine -like "*$Forward*" }
  return [bool]$p
}
$script:keyWarned = $false
function Start-Tunnel {
  if (-not (Test-Path $Key)) {
    if (-not $script:keyWarned) { Log "터널: 키가 없습니다 ($Key). scripts\console-autostart-setup.ps1 을 먼저 실행하세요."; $script:keyWarned = $true }
    return
  }
  $ssh = (Get-Command ssh -ErrorAction SilentlyContinue).Source
  if (-not $ssh) { Log "터널: ssh 를 찾지 못했습니다 (Windows OpenSSH 클라이언트 필요)"; return }
  Trim-Log (Join-Path $LogDir "tunnel.log")
  $sshArgs = @(
    "-p", $SshPort, "-N", "-i", "`"$Key`"",
    "-o", "BatchMode=yes",              # 비밀번호를 묻지 않는다 (키가 안 맞으면 바로 실패)
    "-o", "IdentitiesOnly=yes",
    "-o", "ExitOnForwardFailure=yes",   # 터널을 못 열면 붙어 있지 말고 끝낸다 → 다음 주기에 다시 시도
    "-o", "ServerAliveInterval=30", "-o", "ServerAliveCountMax=3",   # 끊긴 연결을 90초 안에 알아챈다
    "-o", "StrictHostKeyChecking=accept-new",
    "-R", $Forward, "$User@$Server"
  )
  Start-Process -FilePath $ssh -ArgumentList $sshArgs -WindowStyle Hidden `
    -RedirectStandardOutput (Join-Path $LogDir "tunnel.out.log") -RedirectStandardError (Join-Path $LogDir "tunnel.log") | Out-Null
  Log "터널: 연결을 시도합니다 ($User@${Server}:$SshPort, $Forward)"
}

# 서버에 "죽은 터널"이 남아 포트를 잡고 있는지 (PC 재부팅·절전·네트워크 끊김 뒤에 생긴다)
function Test-StaleRemote {
  $f = Join-Path $LogDir "tunnel.log"
  if (-not (Test-Path $f)) { return $false }
  return [bool](Select-String -Path $f -Pattern "remote port forwarding failed" -Quiet -ErrorAction SilentlyContinue)
}
# 죽은 터널은 서버 sshd 가 그 연결로 뭔가 보내 봐야 끊긴 줄 안다. 콘솔 주소를 한 번 호출하면
# nginx → 서버 4780 → 죽은 연결로 전송이 일어나 서버가 포트를 놓는다 (가만히 두면 2시간 넘게 걸릴 수 있다).
$script:staleWarned = $false
function Clear-StaleRemote {
  $curl = (Get-Command curl.exe -ErrorAction SilentlyContinue).Source
  if (-not $curl) { return }
  if (-not $script:staleWarned) {
    Log "터널: 서버의 $Port 포트를 이전 연결이 잡고 있습니다. 놓을 때까지 콘솔 주소를 호출하며 다시 시도합니다 (보통 수 분, 길면 20분)."
    $script:staleWarned = $true
  }
  try { & $curl -sk -o NUL --max-time 5 "https://$Server/testauto/" 2>$null | Out-Null } catch { }
}

Trim-Log $LogFile
Log "자동 실행 시작 (프로젝트 $Root)"
$tunnelFails = 0; $tunnelUp = 0
try {
  while ($true) {
    if (-not (Test-Console)) { Start-Console; Start-Sleep 3 }
    if (Test-Tunnel) {
      if ($tunnelFails -gt 0 -and $tunnelUp -ge 2) { Log "터널: 연결됐습니다"; $tunnelFails = 0; $script:staleWarned = $false }
      $tunnelUp += 1
    }
    else {
      $tunnelUp = 0
      $stale = Test-StaleRemote
      if ($tunnelFails -gt 0 -and $stale) { Clear-StaleRemote }
      # 계속 실패하면(키 미등록·서버 꺼짐) 로그만 쌓이므로 시도 간격을 늘린다.
      # 서버에 죽은 터널이 남은 경우는 곧 풀리므로 30초마다, 그 밖에는 2분마다 다시 시도한다.
      if ($tunnelFails -lt 4 -or ($tunnelFails % $(if ($stale) { 2 } else { 8 })) -eq 0) { Start-Tunnel }
      $tunnelFails += 1
    }
    if ($Once) { break }
    Start-Sleep $Interval
  }
}
finally {
  $mutex.ReleaseMutex()
}
