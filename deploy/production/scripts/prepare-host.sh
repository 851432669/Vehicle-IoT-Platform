#!/usr/bin/env bash
set -euo pipefail
ROOT=$(realpath -m "${1:-/opt/gbos}")
ACCOUNT=${2:?deployment Linux account}
[[ $(id -u) == 0 && $ROOT == /opt/gbos ]] || { echo 'Run with sudo, target /opt/gbos' >&2; exit 1; }
id "$ACCOUNT" >/dev/null
command -v docker >/dev/null
docker compose version
[[ ! -e "$ROOT/current" ]] || { echo 'Existing installation: do not reinitialize' >&2; exit 1; }
# 首次只准备发布目录，不改变用户组、账号凭据或数据库。
GROUP=$(id -gn "$ACCOUNT")
install -d -o "$ACCOUNT" -g "$GROUP" -m 0750 "$ROOT" "$ROOT/releases" "$ROOT/shared"
[[ ! -e "$ROOT/shared/secrets" ]] || { echo "Existing secrets: preserve them and use the upgrade flow" >&2; exit 1; }
for item in private tls state backups; do
  install -d -o "$ACCOUNT" -g "$GROUP" -m 0700 "$ROOT/shared/$item"
done
install -d -o "$ACCOUNT" -g "$GROUP" -m 0755 "$ROOT/shared/acme"
echo 'Host directories prepared. Use existing sudo privileges for Docker operations.'
