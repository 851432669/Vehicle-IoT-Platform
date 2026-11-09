#!/usr/bin/env bash
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/common.sh"
load_release "${1:?deployment root}" "${2:?release ID}"
[[ ! -e "$ROOT/current" ]] || { echo 'Already deployed: use the release update flow' >&2; exit 1; }
verify_release
link_shared
compose_at "$RELEASE" config --quiet
# 仅首次准备依赖；数据导入与SQL审阅仍由操作者单独完成。
compose_at "$RELEASE" pull mysql redis gateway
compose_at "$RELEASE" up -d --wait mysql redis
echo 'Dependencies ready. Import the application database and review V017 before starting applications.'
