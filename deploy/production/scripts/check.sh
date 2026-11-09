#!/usr/bin/env bash
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/common.sh"
ROOT=$(realpath -m "${1:?deployment root}")
CURRENT=$(readlink -f "$ROOT/current")
load_release "$ROOT" "$(basename "$CURRENT")"
check_at "$RELEASE"
echo 'G-BOS HTTP, TLS, MySQL and Redis checks passed'
