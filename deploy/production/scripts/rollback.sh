#!/usr/bin/env bash
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/common.sh"
ROOT=$(realpath -m "${1:?deployment root}")
TARGET=$(readlink -f "$ROOT/previous")
CURRENT=$(readlink -f "$ROOT/current")
[[ -d $TARGET && -d $CURRENT ]] || { echo 'No previous release' >&2; exit 1; }
load_release "$ROOT" "$(basename "$TARGET")"
lock_deployment
verify_release
link_shared
compose_at "$RELEASE" pull backend web
compose_at "$RELEASE" up -d --wait --no-deps backend web
compose_at "$RELEASE" up -d --wait --no-deps --force-recreate gateway
check_at "$RELEASE"
mark_current "$CURRENT"
printf '%s rollback %s\n' "$(date -u +%FT%TZ)" "$ID" >> "$ROOT/shared/state/history.log"
echo "Rollback verified: $ID"
