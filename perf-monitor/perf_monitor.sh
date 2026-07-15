#!/usr/bin/env bash
#===============================================================================
# perf_monitor.sh - 리눅스 서버 성능 측정 도구
#
# CPU, 메모리, 디스크, 네트워크, 로드 애버리지 등 서버 성능 지표를 측정합니다.
# 외부 패키지 의존성 없이 /proc 파일시스템 기반으로 동작합니다.
#
# 사용법:
#   ./perf_monitor.sh                     # 1회 성능 리포트 출력
#   ./perf_monitor.sh -i 5                # 5초 간격으로 계속 모니터링
#   ./perf_monitor.sh -i 5 -c 12          # 5초 간격 12회 (총 1분) 측정
#   ./perf_monitor.sh -i 5 -c 12 -o log.csv   # 결과를 CSV 파일로 저장
#   ./perf_monitor.sh --json              # JSON 형식으로 1회 출력
#   ./perf_monitor.sh -t 80               # CPU/메모리 80% 초과 시 경고 표시
#===============================================================================

set -u

#------------------------------------------------------------------------------
# 기본 설정
#------------------------------------------------------------------------------
INTERVAL=0          # 측정 간격(초). 0이면 1회만 실행
COUNT=0             # 측정 횟수. 0이면 무한 반복
CSV_FILE=""         # CSV 출력 파일 경로
JSON_MODE=0         # JSON 출력 모드
THRESHOLD=0         # 경고 임계치(%). 0이면 비활성화
TOP_N=5             # 상위 프로세스 표시 개수
NO_COLOR=0          # 색상 출력 비활성화

#------------------------------------------------------------------------------
# 색상 정의
#------------------------------------------------------------------------------
setup_colors() {
    if [[ $NO_COLOR -eq 1 || ! -t 1 ]]; then
        C_RESET="" C_BOLD="" C_RED="" C_GREEN="" C_YELLOW="" C_CYAN=""
    else
        C_RESET=$'\033[0m'  C_BOLD=$'\033[1m'
        C_RED=$'\033[31m'   C_GREEN=$'\033[32m'
        C_YELLOW=$'\033[33m' C_CYAN=$'\033[36m'
    fi
}

usage() {
    cat <<EOF
사용법: $0 [옵션]

리눅스 서버 성능 측정 도구 (CPU / 메모리 / 디스크 / 네트워크 / 로드)

옵션:
  -i <초>       측정 간격(초). 지정하지 않으면 1회만 측정
  -c <횟수>     측정 횟수. -i 와 함께 사용 (0 = 무한)
  -o <파일>     결과를 CSV 파일로 저장
  -t <임계치>   CPU/메모리 사용률 경고 임계치 %% (예: 80)
  -n <개수>     상위 프로세스 표시 개수 (기본: 5)
  --json        JSON 형식으로 출력 (1회 측정)
  --no-color    색상 출력 비활성화
  -h, --help    도움말 표시

예시:
  $0                          # 1회 리포트
  $0 -i 5 -c 12               # 5초 간격 12회 측정 (총 1분)
  $0 -i 10 -o perf_log.csv    # 10초 간격 무한 측정, CSV 저장
  $0 --json                   # JSON 출력 (다른 도구 연동용)
EOF
    exit 0
}

#------------------------------------------------------------------------------
# 인자 파싱
#------------------------------------------------------------------------------
parse_args() {
    while [[ $# -gt 0 ]]; do
        case "$1" in
            -i) INTERVAL="${2:?-i 옵션에 값이 필요합니다}"; shift 2 ;;
            -c) COUNT="${2:?-c 옵션에 값이 필요합니다}"; shift 2 ;;
            -o) CSV_FILE="${2:?-o 옵션에 값이 필요합니다}"; shift 2 ;;
            -t) THRESHOLD="${2:?-t 옵션에 값이 필요합니다}"; shift 2 ;;
            -n) TOP_N="${2:?-n 옵션에 값이 필요합니다}"; shift 2 ;;
            --json) JSON_MODE=1; shift ;;
            --no-color) NO_COLOR=1; shift ;;
            -h|--help) usage ;;
            *) echo "알 수 없는 옵션: $1 (도움말: $0 -h)" >&2; exit 1 ;;
        esac
    done
}

#------------------------------------------------------------------------------
# CPU 사용률 측정 (/proc/stat 을 두 번 읽어 델타 계산)
#   결과: CPU_USAGE (전체 %), CPU_CORE_USAGE (코어별 % 문자열)
#------------------------------------------------------------------------------
read_cpu_snapshot() {
    # 인자: 결과를 담을 연관배열 이름
    local -n _snap=$1
    while read -r cpu user nice system idle iowait irq softirq steal _; do
        [[ $cpu == cpu* ]] || break
        local total=$((user + nice + system + idle + iowait + irq + softirq + steal))
        local busy=$((total - idle - iowait))
        _snap["$cpu.total"]=$total
        _snap["$cpu.busy"]=$busy
    done < /proc/stat
}

measure_cpu() {
    declare -A snap1 snap2
    read_cpu_snapshot snap1
    sleep 1
    read_cpu_snapshot snap2

    CPU_USAGE="0.0"
    CPU_CORE_USAGE=""
    local key core
    for key in "${!snap2[@]}"; do
        [[ $key == *.total ]] || continue
        core=${key%.total}
        local dt=$(( snap2["$core.total"] - snap1["$core.total"] ))
        local db=$(( snap2["$core.busy"]  - snap1["$core.busy"]  ))
        local pct="0.0"
        [[ $dt -gt 0 ]] && pct=$(awk "BEGIN {printf \"%.1f\", $db * 100 / $dt}")
        if [[ $core == "cpu" ]]; then
            CPU_USAGE=$pct
        else
            CPU_CORE_USAGE+="${core}:${pct}% "
        fi
    done
    # 코어 번호 순 정렬
    CPU_CORE_USAGE=$(echo "$CPU_CORE_USAGE" | tr ' ' '\n' | sort -t u -k3 -V | tr '\n' ' ')
}

#------------------------------------------------------------------------------
# 메모리 사용량 측정 (/proc/meminfo)
#------------------------------------------------------------------------------
measure_memory() {
    local mem_total mem_avail swap_total swap_free
    mem_total=$(awk '/^MemTotal:/     {print $2}' /proc/meminfo)
    mem_avail=$(awk '/^MemAvailable:/ {print $2}' /proc/meminfo)
    swap_total=$(awk '/^SwapTotal:/   {print $2}' /proc/meminfo)
    swap_free=$(awk '/^SwapFree:/     {print $2}' /proc/meminfo)

    MEM_TOTAL_MB=$((mem_total / 1024))
    MEM_USED_MB=$(( (mem_total - mem_avail) / 1024 ))
    MEM_USAGE=$(awk "BEGIN {printf \"%.1f\", ($mem_total - $mem_avail) * 100 / $mem_total}")

    SWAP_TOTAL_MB=$((swap_total / 1024))
    SWAP_USED_MB=$(( (swap_total - swap_free) / 1024 ))
    if [[ $swap_total -gt 0 ]]; then
        SWAP_USAGE=$(awk "BEGIN {printf \"%.1f\", ($swap_total - $swap_free) * 100 / $swap_total}")
    else
        SWAP_USAGE="0.0"
    fi
}

#------------------------------------------------------------------------------
# 로드 애버리지 및 프로세스 수 (/proc/loadavg)
#------------------------------------------------------------------------------
measure_load() {
    read -r LOAD_1 LOAD_5 LOAD_15 procs _ < /proc/loadavg
    PROC_RUNNING=${procs%/*}
    PROC_TOTAL=${procs#*/}
    CPU_CORES=$(nproc 2>/dev/null || grep -c ^processor /proc/cpuinfo)
}

#------------------------------------------------------------------------------
# 디스크 사용량 (df) 및 디스크 I/O (/proc/diskstats 델타)
#------------------------------------------------------------------------------
measure_disk_usage() {
    # 실제 파일시스템만 대상 (tmpfs, devtmpfs, overlay 특수영역 제외)
    DISK_USAGE_TABLE=$(df -h -x tmpfs -x devtmpfs -x squashfs -x efivarfs 2>/dev/null \
        | awk 'NR==1 || $1 ~ /^\/dev|^overlay/')
    # 루트(/) 파티션 사용률 (CSV/JSON 용)
    ROOT_DISK_USAGE=$(df / | awk 'NR==2 {gsub("%",""); print $5}')
}

measure_disk_io() {
    # 섹터(512B) 단위 읽기/쓰기 델타를 1초 측정
    local before after
    before=$(awk '$3 ~ /^(sd[a-z]+|vd[a-z]+|xvd[a-z]+|nvme[0-9]+n[0-9]+|mmcblk[0-9]+)$/ \
        {r+=$6; w+=$10} END {print r+0, w+0}' /proc/diskstats)
    sleep 1
    after=$(awk '$3 ~ /^(sd[a-z]+|vd[a-z]+|xvd[a-z]+|nvme[0-9]+n[0-9]+|mmcblk[0-9]+)$/ \
        {r+=$6; w+=$10} END {print r+0, w+0}' /proc/diskstats)

    local r1 w1 r2 w2
    read -r r1 w1 <<< "$before"
    read -r r2 w2 <<< "$after"
    DISK_READ_KBS=$(awk "BEGIN {printf \"%.1f\", ($r2 - $r1) * 512 / 1024}")
    DISK_WRITE_KBS=$(awk "BEGIN {printf \"%.1f\", ($w2 - $w1) * 512 / 1024}")
}

#------------------------------------------------------------------------------
# 네트워크 송수신량 (/proc/net/dev 델타, lo 제외)
#------------------------------------------------------------------------------
measure_network() {
    local before after
    before=$(awk -F'[: ]+' 'NR>2 && $2 != "lo" {rx+=$3; tx+=$11} END {print rx+0, tx+0}' /proc/net/dev)
    sleep 1
    after=$(awk -F'[: ]+' 'NR>2 && $2 != "lo" {rx+=$3; tx+=$11} END {print rx+0, tx+0}' /proc/net/dev)

    local rx1 tx1 rx2 tx2
    read -r rx1 tx1 <<< "$before"
    read -r rx2 tx2 <<< "$after"
    NET_RX_KBS=$(awk "BEGIN {printf \"%.1f\", ($rx2 - $rx1) / 1024}")
    NET_TX_KBS=$(awk "BEGIN {printf \"%.1f\", ($tx2 - $tx1) / 1024}")
}

#------------------------------------------------------------------------------
# 상위 프로세스 (CPU / 메모리 기준)
#------------------------------------------------------------------------------
measure_top_processes() {
    TOP_CPU_PROCS=$(ps -eo pid,comm,%cpu,%mem --sort=-%cpu --no-headers 2>/dev/null | head -n "$TOP_N")
    TOP_MEM_PROCS=$(ps -eo pid,comm,%cpu,%mem --sort=-%mem --no-headers 2>/dev/null | head -n "$TOP_N")
}

#------------------------------------------------------------------------------
# 업타임
#------------------------------------------------------------------------------
measure_uptime() {
    local up_sec
    up_sec=$(awk '{print int($1)}' /proc/uptime)
    local days=$((up_sec / 86400))
    local hours=$(( (up_sec % 86400) / 3600 ))
    local mins=$(( (up_sec % 3600) / 60 ))
    UPTIME_STR="${days}일 ${hours}시간 ${mins}분"
}

#------------------------------------------------------------------------------
# 전체 지표 수집 (병렬로 1초 델타 측정 → 총 소요 약 1초)
#------------------------------------------------------------------------------
collect_metrics() {
    TIMESTAMP=$(date '+%Y-%m-%d %H:%M:%S')

    # 1초 델타가 필요한 측정을 백그라운드 병렬 실행
    local tmpdir
    tmpdir=$(mktemp -d)
    ( measure_cpu
      printf 'CPU_USAGE=%q\nCPU_CORE_USAGE=%q\n' "$CPU_USAGE" "$CPU_CORE_USAGE" > "$tmpdir/cpu" ) &
    ( measure_disk_io
      printf 'DISK_READ_KBS=%q\nDISK_WRITE_KBS=%q\n' "$DISK_READ_KBS" "$DISK_WRITE_KBS" > "$tmpdir/disk" ) &
    ( measure_network
      printf 'NET_RX_KBS=%q\nNET_TX_KBS=%q\n' "$NET_RX_KBS" "$NET_TX_KBS" > "$tmpdir/net" ) &

    # 즉시 측정 가능한 지표
    measure_memory
    measure_load
    measure_disk_usage
    measure_top_processes
    measure_uptime

    wait
    source "$tmpdir/cpu"
    source "$tmpdir/disk"
    source "$tmpdir/net"
    rm -rf "$tmpdir"
}

#------------------------------------------------------------------------------
# 사용률에 따른 색상 선택
#------------------------------------------------------------------------------
usage_color() {
    local val=${1%.*}
    if   [[ $val -ge 90 ]]; then echo "$C_RED"
    elif [[ $val -ge 70 ]]; then echo "$C_YELLOW"
    else echo "$C_GREEN"; fi
}

#------------------------------------------------------------------------------
# 게이지 바 생성 (예: [████████░░░░░░░░░░░░] 40.0%)
#------------------------------------------------------------------------------
gauge_bar() {
    local pct=${1%.*} width=20
    local filled=$((pct * width / 100))
    [[ $filled -gt $width ]] && filled=$width
    local bar=""
    local i
    for ((i = 0; i < width; i++)); do
        if [[ $i -lt $filled ]]; then bar+="█"; else bar+="░"; fi
    done
    echo "$bar"
}

#------------------------------------------------------------------------------
# 임계치 경고 확인
#------------------------------------------------------------------------------
check_threshold() {
    [[ $THRESHOLD -le 0 ]] && return
    local cpu_int=${CPU_USAGE%.*} mem_int=${MEM_USAGE%.*}
    if [[ $cpu_int -ge $THRESHOLD ]]; then
        echo "${C_RED}${C_BOLD}⚠ 경고: CPU 사용률 ${CPU_USAGE}% (임계치 ${THRESHOLD}% 초과)${C_RESET}"
    fi
    if [[ $mem_int -ge $THRESHOLD ]]; then
        echo "${C_RED}${C_BOLD}⚠ 경고: 메모리 사용률 ${MEM_USAGE}% (임계치 ${THRESHOLD}% 초과)${C_RESET}"
    fi
}

#------------------------------------------------------------------------------
# 리포트 출력 (사람이 읽는 형식)
#------------------------------------------------------------------------------
print_report() {
    local cpu_c mem_c swap_c
    cpu_c=$(usage_color "$CPU_USAGE")
    mem_c=$(usage_color "$MEM_USAGE")
    swap_c=$(usage_color "$SWAP_USAGE")

    echo ""
    echo "${C_BOLD}${C_CYAN}══════════════════════════════════════════════════════════════${C_RESET}"
    echo "${C_BOLD}  서버 성능 리포트  |  $TIMESTAMP  |  $(hostname)${C_RESET}"
    echo "${C_BOLD}${C_CYAN}══════════════════════════════════════════════════════════════${C_RESET}"
    echo "  업타임      : $UPTIME_STR"
    echo ""
    echo "${C_BOLD}[ CPU ]${C_RESET} (${CPU_CORES}코어)"
    echo "  전체 사용률 : ${cpu_c}$(gauge_bar "$CPU_USAGE") ${CPU_USAGE}%${C_RESET}"
    echo "  코어별      : ${CPU_CORE_USAGE}"
    echo "  로드 평균   : ${LOAD_1} (1분) / ${LOAD_5} (5분) / ${LOAD_15} (15분)"
    echo "  프로세스    : 실행 중 ${PROC_RUNNING} / 전체 ${PROC_TOTAL}"
    echo ""
    echo "${C_BOLD}[ 메모리 ]${C_RESET}"
    echo "  RAM         : ${mem_c}$(gauge_bar "$MEM_USAGE") ${MEM_USAGE}%${C_RESET}  (${MEM_USED_MB}MB / ${MEM_TOTAL_MB}MB)"
    echo "  Swap        : ${swap_c}$(gauge_bar "$SWAP_USAGE") ${SWAP_USAGE}%${C_RESET}  (${SWAP_USED_MB}MB / ${SWAP_TOTAL_MB}MB)"
    echo ""
    echo "${C_BOLD}[ 디스크 ]${C_RESET}"
    echo "$DISK_USAGE_TABLE" | sed 's/^/  /'
    echo "  I/O         : 읽기 ${DISK_READ_KBS} KB/s  |  쓰기 ${DISK_WRITE_KBS} KB/s"
    echo ""
    echo "${C_BOLD}[ 네트워크 ]${C_RESET} (lo 제외 전체 인터페이스 합계)"
    echo "  수신(RX)    : ${NET_RX_KBS} KB/s"
    echo "  송신(TX)    : ${NET_TX_KBS} KB/s"
    echo ""
    echo "${C_BOLD}[ 상위 프로세스 - CPU ]${C_RESET}"
    printf "  %-8s %-20s %8s %8s\n" "PID" "COMMAND" "CPU%" "MEM%"
    echo "$TOP_CPU_PROCS" | awk '{printf "  %-8s %-20s %8s %8s\n", $1, $2, $3, $4}'
    echo ""
    echo "${C_BOLD}[ 상위 프로세스 - 메모리 ]${C_RESET}"
    printf "  %-8s %-20s %8s %8s\n" "PID" "COMMAND" "CPU%" "MEM%"
    echo "$TOP_MEM_PROCS" | awk '{printf "  %-8s %-20s %8s %8s\n", $1, $2, $3, $4}'
    echo ""
    check_threshold
    echo "${C_CYAN}──────────────────────────────────────────────────────────────${C_RESET}"
}

#------------------------------------------------------------------------------
# JSON 출력
#------------------------------------------------------------------------------
print_json() {
    cat <<EOF
{
  "timestamp": "$TIMESTAMP",
  "hostname": "$(hostname)",
  "uptime": "$UPTIME_STR",
  "cpu": {
    "cores": $CPU_CORES,
    "usage_percent": $CPU_USAGE,
    "load_1m": $LOAD_1,
    "load_5m": $LOAD_5,
    "load_15m": $LOAD_15
  },
  "memory": {
    "usage_percent": $MEM_USAGE,
    "used_mb": $MEM_USED_MB,
    "total_mb": $MEM_TOTAL_MB,
    "swap_usage_percent": $SWAP_USAGE,
    "swap_used_mb": $SWAP_USED_MB,
    "swap_total_mb": $SWAP_TOTAL_MB
  },
  "disk": {
    "root_usage_percent": $ROOT_DISK_USAGE,
    "read_kbs": $DISK_READ_KBS,
    "write_kbs": $DISK_WRITE_KBS
  },
  "network": {
    "rx_kbs": $NET_RX_KBS,
    "tx_kbs": $NET_TX_KBS
  },
  "processes": {
    "running": $PROC_RUNNING,
    "total": $PROC_TOTAL
  }
}
EOF
}

#------------------------------------------------------------------------------
# CSV 기록
#------------------------------------------------------------------------------
write_csv_header() {
    [[ -n $CSV_FILE && ! -s $CSV_FILE ]] && \
        echo "timestamp,cpu_usage_pct,load_1m,load_5m,load_15m,mem_usage_pct,mem_used_mb,mem_total_mb,swap_usage_pct,root_disk_usage_pct,disk_read_kbs,disk_write_kbs,net_rx_kbs,net_tx_kbs,proc_running,proc_total" > "$CSV_FILE"
}

write_csv_row() {
    [[ -n $CSV_FILE ]] && \
        echo "$TIMESTAMP,$CPU_USAGE,$LOAD_1,$LOAD_5,$LOAD_15,$MEM_USAGE,$MEM_USED_MB,$MEM_TOTAL_MB,$SWAP_USAGE,$ROOT_DISK_USAGE,$DISK_READ_KBS,$DISK_WRITE_KBS,$NET_RX_KBS,$NET_TX_KBS,$PROC_RUNNING,$PROC_TOTAL" >> "$CSV_FILE"
}

#------------------------------------------------------------------------------
# 메인
#------------------------------------------------------------------------------
main() {
    parse_args "$@"
    setup_colors

    if [[ ! -r /proc/stat ]]; then
        echo "오류: /proc 파일시스템을 읽을 수 없습니다. 리눅스 환경에서 실행해주세요." >&2
        exit 1
    fi

    write_csv_header

    local iteration=0
    while :; do
        collect_metrics

        if [[ $JSON_MODE -eq 1 ]]; then
            print_json
        else
            print_report
        fi
        write_csv_row

        iteration=$((iteration + 1))
        # 종료 조건: 간격 미지정(1회 실행) 또는 지정 횟수 도달
        [[ $INTERVAL -le 0 ]] && break
        [[ $COUNT -gt 0 && $iteration -ge $COUNT ]] && break

        # 측정 자체에 약 1초가 소요되므로 간격에서 차감
        local wait_sec=$((INTERVAL - 1))
        [[ $wait_sec -gt 0 ]] && sleep "$wait_sec"
    done

    if [[ -n $CSV_FILE ]]; then
        echo ""
        echo "CSV 로그 저장 완료: $CSV_FILE (${iteration}회 측정)"
    fi
}

main "$@"
