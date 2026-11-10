#!/usr/bin/env bash
set -euo pipefail
BUNDLE=${1:?release directory}
ID=$(cat "$BUNDLE/release.id")
[[ $ID =~ ^[a-f0-9]{40}-[0-9]+-[0-9]+$ ]] || exit 1
: "${DEPLOY_HOST:?Configure deployment host}"
: "${DEPLOY_USER:?Configure deployment user}"
: "${DEPLOY_SSH_KEY:?Configure deployment SSH key}"
: "${DEPLOY_KNOWN_HOSTS:?Configure verified host public key}"
: "${DEPLOY_HOST_KEY_FINGERPRINT:?Configure verified host fingerprint}"
PORT=${DEPLOY_PORT:-22}
[[ $DEPLOY_HOST =~ ^[A-Za-z0-9.-]+$ && $DEPLOY_USER =~ ^[a-z_][a-z0-9_-]*$ && $PORT =~ ^[0-9]+$ ]] || exit 1
# 凭据仅写临时目录；不关闭主机校验，不把私钥输出到日志。
umask 077
TEMP=$(mktemp -d)
trap 'rm -f "$TEMP/key" "$TEMP/known_hosts"; rmdir "$TEMP"' EXIT
printf '%s\n' "$DEPLOY_SSH_KEY" > "$TEMP/key"
printf '%s\n' "$DEPLOY_KNOWN_HOSTS" > "$TEMP/known_hosts"
ACTUAL=$(ssh-keygen -lf "$TEMP/known_hosts" -E sha256 | awk '{print $2}')
[[ $ACTUAL == "$DEPLOY_HOST_KEY_FINGERPRINT" ]] || { echo 'Host fingerprint mismatch' >&2; exit 1; }
OPTIONS=(-i "$TEMP/key" -o BatchMode=yes -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile="$TEMP/known_hosts" -o ConnectTimeout=15)
TARGET="$DEPLOY_USER@$DEPLOY_HOST"
# 同一run/attempt复用相同的已校验包，便于连接中断后重试；新构建使用新版本ID。
ssh "${OPTIONS[@]}" -p "$PORT" "$TARGET" "mkdir -p '/opt/gbos/releases/$ID'"
scp "${OPTIONS[@]}" -P "$PORT" -r "$BUNDLE/." "$TARGET:/opt/gbos/releases/$ID/"
ssh "${OPTIONS[@]}" -p "$PORT" "$TARGET" "sudo -n bash '/opt/gbos/releases/$ID/scripts/deploy.sh' '/opt/gbos' '$ID'"
