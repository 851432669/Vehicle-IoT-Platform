#!/usr/bin/env bash
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/common.sh"
ROOT=$(realpath -m "${1:?deployment root}")
MODE=${2:?issue or renew}
[[ $(id -u) == 0 ]] || { echo 'Run with sudo' >&2; exit 1; }
command -v certbot >/dev/null
umask 077
lock_deployment
CONFIG="$ROOT/shared/letsencrypt"
OPTIONS=(--config-dir "$CONFIG" --work-dir "$ROOT/shared/certbot-work" --logs-dir "$ROOT/shared/certbot-logs")
mkdir -p "$ROOT/shared/tls" "$ROOT/shared/acme" "$CONFIG"

# 首次申请只临时提供ACME验证目录，不启动应用或暴露私有配置。
if [[ $MODE == issue ]]; then
  DOMAIN=${3:?public domain}
  CONTACT=${4:?email or --no-email}
  [[ $DOMAIN =~ ^[A-Za-z0-9.-]+$ && $DOMAIN == *.* ]] || exit 1
  [[ ! -e "$ROOT/current" && ! -e "$CONFIG/live/gbos" ]] || { echo 'Existing installation: use renew' >&2; exit 1; }
  if ss -H -ltn 'sport = :80' | grep -q .; then echo 'Port 80 is already in use' >&2; exit 1; fi
  if [[ $CONTACT == --no-email ]]; then
    CONTACT_OPTIONS=(--register-unsafely-without-email)
  else
    CONTACT_OPTIONS=(--email "$CONTACT")
  fi
  python3 -m http.server 80 --bind 0.0.0.0 --directory "$ROOT/shared/acme" >"$ROOT/shared/certbot-http.log" 2>&1 &
  SERVER=$!
  trap 'kill "$SERVER" 2>/dev/null || true; wait "$SERVER" 2>/dev/null || true' EXIT
  # 短暂就绪检查避免证书请求先于验证端口启动。
  for attempt in {1..20}; do
    if curl --fail --silent http://127.0.0.1/ >/dev/null; then break; fi
    kill -0 "$SERVER"
    sleep 0.2
  done
  certbot "${OPTIONS[@]}" certonly --non-interactive --agree-tos "${CONTACT_OPTIONS[@]}" \
    --cert-name gbos --webroot -w "$ROOT/shared/acme" -d "$DOMAIN"
elif [[ $MODE == renew ]]; then
  [[ -e "$ROOT/current" ]] || { echo 'Deploy the first release before automatic renewal' >&2; exit 1; }
  # 首次申请保存的webroot参数由续期复用，Nginx始终保持运行。
  certbot "${OPTIONS[@]}" renew --non-interactive --cert-name gbos
else
  echo 'Expected issue or renew' >&2; exit 1
fi

CERT="$CONFIG/live/gbos/fullchain.pem"
KEY="$CONFIG/live/gbos/privkey.pem"
# 检查公钥匹配；证书未变时不重复写文件。
CERT_KEY=$(openssl x509 -in "$CERT" -pubkey -noout | openssl pkey -pubin -outform DER | sha256sum)
PRIVATE_KEY=$(openssl pkey -in "$KEY" -pubout -outform DER | sha256sum)
[[ $CERT_KEY == "$PRIVATE_KEY" ]] || { echo 'Certificate key mismatch' >&2; exit 1; }
if ! cmp -s "$CERT" "$ROOT/shared/tls/fullchain.pem" || ! cmp -s "$KEY" "$ROOT/shared/tls/privkey.pem"; then
  install -m 0644 "$CERT" "$ROOT/shared/tls/fullchain.pem.next"
  install -m 0600 "$KEY" "$ROOT/shared/tls/privkey.pem.next"
  mv -f "$ROOT/shared/tls/fullchain.pem.next" "$ROOT/shared/tls/fullchain.pem"
  mv -f "$ROOT/shared/tls/privkey.pem.next" "$ROOT/shared/tls/privkey.pem"
fi
if [[ $MODE == renew ]]; then
  # 先检查再平滑重载；即使上次重载失败，下次检查也会重试。
  RELEASE=$(readlink -f "$ROOT/current")
  compose_at "$RELEASE" exec -T gateway nginx -t
  compose_at "$RELEASE" exec -T gateway nginx -s reload
fi
echo 'Certificate installed'
