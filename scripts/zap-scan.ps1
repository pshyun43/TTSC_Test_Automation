<#
.SYNOPSIS
  Cypress + OWASP ZAP 취약점 점검을 한 번에 실행한다.

.DESCRIPTION
  ZAP 컨테이너 기동(또는 재사용) → 준비 대기 → Cypress 를 ZAP 프록시로 실행(Passive)
  → (선택) Active Scan → 한글 보고서 생성 → 보고서 열기 까지 한 명령으로 처리한다.

.EXAMPLE
  .\scripts\zap-scan.ps1                       # 옵션 없이 실행 → 번호 메뉴 (1 Passive / 2 +Active / 3 보고서만 / 4 상태 / 5 정지)
  .\scripts\zap-scan.ps1 -Active               # TTSC_STG, Passive + Active(QA Standard)
  .\scripts\zap-scan.ps1 -Active -Policy "Dev CICD"
  .\scripts\zap-scan.ps1 -Mode TTS             # TTS 운영, Passive 만
  .\scripts\zap-scan.ps1 -Mode TTS -Active    # 사내 테스트 서버(TTS · TTS_CC)에 Active
  .\scripts\zap-scan.ps1 -Mode TTSC -Active -Force  # TTSC 운영에 Active (금지 권장, 강제 시)
  .\scripts\zap-scan.ps1 -ReportOnly           # Cypress 생략, 현재 ZAP 세션으로 보고서만
  .\scripts\zap-scan.ps1 -ReportOnly -Active   # Cypress 생략, Active + 보고서
  .\scripts\zap-scan.ps1 -Fresh                # 컨테이너 재생성(세션 초기화) 후 전체 실행
  .\scripts\zap-scan.ps1 -Video                # 점검 중 도는 E2E 테스트 화면을 녹화
  .\scripts\zap-scan.ps1 -Stop                 # 돌고 있는 Active Scan 정지
  .\scripts\zap-scan.ps1 -Status               # ZAP 상태·진행 중 규칙 확인
#>
[CmdletBinding()]
param(
  [ValidateSet("TTS", "TTS_CC", "TTSC", "TTSC_STG")]
  [string]$Mode = "TTSC_STG",
  [string]$Lang = "",                # 비우면 스펙 기본값(JP)
  [string]$Spec = "",                # 특정 스펙만 실행
  [switch]$Active,                   # Active Scan 수행
  [string]$Policy = "QA Standard",   # Active 정책. "" 이면 ZAP Default Policy
  [string]$Exclude = "",             # 추가 스캔 제외 정규식(쉼표 구분). 비우면 스크립트 기본값
  [switch]$Force,                    # TTSC 운영에 Active 를 허용 (금지 권장)
  [switch]$ReportOnly,               # Cypress 생략, 현재 ZAP 세션으로 (Active+) 보고서만
  [switch]$Fresh,                    # 컨테이너 삭제 후 재생성 (세션 초기화)
  [switch]$Video,                    # Cypress 실행 화면 녹화 (cypress/videos/<스펙>.mp4)
  [switch]$Stop,                     # 실행 중 Active Scan 정지 후 종료
  [switch]$Status,                   # 상태만 출력 후 종료
  [switch]$NoOpen,                   # 끝나고 보고서 자동으로 열지 않음
  [ValidateSet("High", "Medium", "Low", "Off")]
  [string]$FailOn = "Off",
  [string]$ApiKey = "ttsc-zap-key",
  [int]$Port = 8090,
  [string]$Container = "ttsc-zap"
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot

# ---------- 옵션 없이 실행하면 번호 메뉴 ----------
if ($PSBoundParameters.Count -eq 0 -and [Environment]::UserInteractive) {
  Write-Host ""
  Write-Host "  Cypress + OWASP ZAP 취약점 점검" -ForegroundColor Cyan
  Write-Host "  ------------------------------------------"
  Write-Host "  1) Passive 점검 + 보고서            (안전, 운영 가능)"
  Write-Host "  2) Passive + Active 점검 + 보고서   (스테이징 · TTS · TTS_CC)"
  Write-Host "  3) 보고서만 다시 생성               (Cypress 생략)"
  Write-Host "  4) 진행 상태 확인"
  Write-Host "  5) 멈춘 Active Scan 정지"
  Write-Host "  q) 종료"
  Write-Host ""
  try { $pick = Read-Host "  번호 선택" }
  catch { Write-Host "  (입력을 받을 수 없는 환경입니다. 옵션을 붙여 실행하세요. 예: -Active, -Status)"; exit 2 }
  switch ($pick) {
    "1" { }
    "2" { $Active = $true }
    "3" { $ReportOnly = $true }
    "4" { $Status = $true }
    "5" { $Stop = $true }
    default { exit 0 }
  }
  if ($pick -eq "1" -or $pick -eq "3") {
    $m = Read-Host "  대상  [Enter]=스테이징(TTSC_STG)  1=TTS  2=TTSC 운영  3=TTS_CC"
    if ($m -eq "1") { $Mode = "TTS" } elseif ($m -eq "2") { $Mode = "TTSC" } elseif ($m -eq "3") { $Mode = "TTS_CC" }
  }
  if ($pick -eq "2") {
    $m = Read-Host "  대상  [Enter]=스테이징(TTSC_STG)  1=TTS  3=TTS_CC"
    if ($m -eq "1") { $Mode = "TTS" } elseif ($m -eq "3") { $Mode = "TTS_CC" }
  }
  Write-Host ""
}
$Api  = "http://localhost:$Port"
$Targets = @{
  TTS      = "https://10.10.138.230"
  TTS_CC   = "https://192.168.4.140"
  TTSC     = "https://ttsc.incacube.com"
  TTSC_STG = "https://stg-ttsc.incacube.com"
}
$Names = @{ TTS = "TTS 웹 콘솔"; TTS_CC = "TTS CC인증 형상 웹 콘솔"; TTSC = "TTSC 운영 웹 콘솔"; TTSC_STG = "TTSC 스테이징 웹 콘솔" }
# 품질 점검 콘솔에서 대상 URL 을 바꾼 경우 (Cypress 쪽은 CYPRESS_targetUrl 로 같은 값을 받는다)
if ($env:ZAP_TARGET_OVERRIDE) { $Targets[$Mode] = $env:ZAP_TARGET_OVERRIDE }

function Zap($path, $query = "") {
  $sep = if ($path.Contains("?")) { "&" } else { "?" }
  $url = "$Api/JSON/$path$sep" + "apikey=$ApiKey" + $(if ($query) { "&$query" } else { "" })
  return Invoke-RestMethod -Uri $url -TimeoutSec 15
}
function Step($msg) { Write-Host ""; Write-Host "==> $msg" -ForegroundColor Cyan }
function Warn($msg) { Write-Host "    ! $msg" -ForegroundColor Yellow }

function Wait-Zap {
  Step "ZAP 준비 대기 ($Api)"
  $deadline = (Get-Date).AddMinutes(5)
  while ($true) {
    try {
      $v = Zap "core/view/version/"
      Write-Host "    ZAP $($v.version) 준비됨"
      return
    } catch {
      if ((Get-Date) -gt $deadline) { throw "ZAP 이 5분 안에 응답하지 않습니다. docker logs $Container 를 확인하세요." }
      Write-Host -NoNewline "."
      Start-Sleep 3
    }
  }
}

function Ensure-Zap {
  $running = docker ps --filter "name=^$Container$" --format "{{.Names}}" 2>$null
  if ($Fresh -and $running) {
    Step "컨테이너 재생성 ($Container)"
    docker rm -f $Container | Out-Null
    $running = $null
  }
  if (-not $running) {
    $exists = docker ps -a --filter "name=^$Container$" --format "{{.Names}}" 2>$null
    if ($exists) { docker rm -f $Container | Out-Null }
    Step "ZAP 컨테이너 기동 ($Container, 포트 $Port)"
    docker run -d --name $Container -p "${Port}:8090" zaproxy/zap-stable `
      zap.sh -daemon -host 0.0.0.0 -port 8090 -config "api.key=$ApiKey" `
      -config "api.addrs.addr.name=.*" -config "api.addrs.addr.regex=true" | Out-Null
  } else {
    Step "기존 ZAP 컨테이너 재사용 ($Container)"
  }
  Wait-Zap
}

# ---------- -Status ----------
if ($Status) {
  $v = Zap "core/view/version/"
  $n = Zap "core/view/numberOfMessages/"
  Write-Host "ZAP $($v.version) / 수집 메시지 $($n.numberOfMessages)건"
  $scans = (Zap "ascan/view/scans/").scans
  if (-not $scans) { Write-Host "Active Scan 없음"; exit 0 }
  foreach ($s in $scans) {
    Write-Host "scan $($s.id): $($s.state) $($s.progress)% / 요청 $($s.reqCount)건 / 경보 $($s.alertCount)건"
    $sp = (Zap "ascan/view/scanProgress/" "scanId=$($s.id)").scanProgress
    foreach ($h in $sp) {
      if ($h.HostProcess) {
        foreach ($p in $h.HostProcess) {
          $pl = $p.Plugin
          if ($pl[3] -ne "Pending") { Write-Host ("  {0,-45} {1,-28} 요청 {2}" -f $pl[0], $pl[3], $pl[5]) }
        }
      }
    }
  }
  exit 0
}

# ---------- -Stop ----------
if ($Stop) {
  $scans = (Zap "ascan/view/scans/").scans
  if (-not $scans) { Write-Host "정지할 Active Scan 이 없습니다."; exit 0 }
  foreach ($s in $scans) {
    if ($s.state -eq "RUNNING" -or $s.state -eq "PAUSED") {
      Zap "ascan/action/stop/" "scanId=$($s.id)" | Out-Null
      Write-Host "scan $($s.id) 정지 요청 ($($s.progress)% 에서 중단)"
    }
  }
  exit 0
}

# ---------- 안전장치 ----------
# Active Scan 은 스테이징과 사내 테스트 서버(TTS · TTS_CC)에만 허용한다. TTSC 운영은 -Force 가 있어야 한다.
$ActiveModes = @("TTSC_STG", "TTS", "TTS_CC")
if ($Active -and $ActiveModes -notcontains $Mode -and -not $Force) {
  throw "Active Scan 은 $($ActiveModes -join ' · ') 에서만 실행합니다. '$Mode' 에 꼭 돌려야 하면 -Force 를 붙이세요."
}

Push-Location $Root
try {
  Ensure-Zap

  # ---------- Cypress (Passive) ----------
  if (-not $ReportOnly) {
    Step "Cypress 실행 (mode=$Mode, ZAP 프록시 경유)"
    $env:HTTP_PROXY  = $Api
    $env:HTTPS_PROXY = $Api
    $env:NODE_TLS_REJECT_UNAUTHORIZED = "0"
    $envArg = "failOnDetectedErrors=false,failOnConsoleError=false,mode=$Mode"
    if ($Lang) { $envArg += ",lang=$Lang" }
    $cyArgs = @("cypress", "run", "--env", $envArg)
    if ($Spec) { $cyArgs += @("--spec", $Spec) }
    if ($Video) { $cyArgs += @("--config", "video=true") }
    & npx @cyArgs
    if ($LASTEXITCODE -ne 0) { Warn "Cypress 가 실패 코드($LASTEXITCODE)로 끝났습니다. 수집된 트래픽으로 계속 진행합니다." }
    Remove-Item Env:HTTP_PROXY, Env:HTTPS_PROXY -ErrorAction SilentlyContinue
  }

  $n = (Zap "core/view/numberOfMessages/").numberOfMessages
  Step "ZAP 수집 메시지: $n 건"
  if ([int]$n -eq 0) { throw "ZAP 에 트래픽이 없습니다. 프록시 설정 또는 Cypress 실행을 확인하세요." }

  # ---------- 리포트 (+ Active) ----------
  $env:ZAP_API         = $Api
  $env:ZAP_API_KEY     = $ApiKey
  $env:ZAP_FAIL_ON     = $FailOn
  $env:ZAP_TARGET      = $Targets[$Mode]
  $env:ZAP_TARGET_NAME = $Names[$Mode]
  if ($Active) {
    $env:ZAP_ACTIVE_SCAN = "1"
    if ($Policy) { $env:ZAP_SCAN_POLICY = $Policy } else { Remove-Item Env:ZAP_SCAN_POLICY -ErrorAction SilentlyContinue }
    if ($Exclude) { $env:ZAP_EXCLUDE = ".*/api/webui/v1/realtime/.*,.*/testauto(/.*)?,$Exclude" }
    Step "Active Scan + 보고서 생성 (대상 $($Targets[$Mode]), 정책 $(if ($Policy) { $Policy } else { 'Default Policy' }))"
  } else {
    Remove-Item Env:ZAP_ACTIVE_SCAN -ErrorAction SilentlyContinue
    Step "보고서 생성 (Passive)"
  }
  & node scripts/zap-report.js
  $reportExit = $LASTEXITCODE

  $latest = Get-ChildItem "cypress/results/OWASP_ZAP_*취약점점검보고서_*.html" -ErrorAction SilentlyContinue |
            Sort-Object LastWriteTime -Descending | Select-Object -First 1
  if ($latest) {
    Step "보고서: $($latest.FullName)"
    if (-not $NoOpen) { Invoke-Item $latest.FullName }
  }
  exit $reportExit
}
finally {
  Pop-Location
}
