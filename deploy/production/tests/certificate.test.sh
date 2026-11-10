#!/usr/bin/env bash
set -euo pipefail
SOURCE=$(cd "$(dirname "$0")/.." && pwd)
TEMP=$(mktemp -d)
trap 'rm -rf "$TEMP"' EXIT
ROOT="$TEMP/root"
export PATH="$TEMP/bin:$PATH" MOCK_LOG="$TEMP/commands.log"
mkdir -p "$TEMP/bin" "$ROOT/shared/letsencrypt/live/gbos" "$ROOT/shared/tls" "$ROOT/shared/state" "$ROOT/releases/test"
ln -s "$ROOT/releases/test" "$ROOT/current"
printf 'GBOS2_BACKEND_IMAGE=backend\nGBOS2_WEB_IMAGE=web\n' > "$ROOT/releases/test/images.env"
printf 'certificate fixture' > "$ROOT/shared/letsencrypt/live/gbos/fullchain.pem"
printf 'key fixture' > "$ROOT/shared/letsencrypt/live/gbos/privkey.pem"
# 使用命令替身核查证书部署顺序，不访问CA、不占用端口。
printf '#!/usr/bin/env bash\nprintf "0\\n"\n' > "$TEMP/bin/id"
cat > "$TEMP/bin/certbot" <<'SH'
#!/usr/bin/env bash
printf 'certbot %s\n' "$*" >> "$MOCK_LOG"
SH
cat > "$TEMP/bin/openssl" <<'SH'
#!/usr/bin/env bash
if [[ $1 == x509 ]]; then
  printf 'public key'
elif [[ $* == *-pubin* ]]; then
  cat
else
  printf '%s' "${MOCK_PRIVATE_PUBLIC_KEY:-public key}"
fi
SH
cat > "$TEMP/bin/docker" <<'SH'
#!/usr/bin/env bash
printf 'docker %s\n' "$*" >> "$MOCK_LOG"
SH
chmod +x "$TEMP/bin/"*
bash "$SOURCE/scripts/certificate.sh" "$ROOT" renew
cmp "$ROOT/shared/tls/fullchain.pem" "$ROOT/shared/letsencrypt/live/gbos/fullchain.pem"
[[ $(stat -c %a "$ROOT/shared/tls/privkey.pem") == 600 ]]
grep -q 'nginx -t' "$MOCK_LOG"
grep -q 'nginx -s reload' "$MOCK_LOG"
# 证书与私钥不匹配时，不覆盖旧文件、不重载运行中的Nginx。
printf 'invalid new certificate' > "$ROOT/shared/letsencrypt/live/gbos/fullchain.pem"
: > "$MOCK_LOG"
if MOCK_PRIVATE_PUBLIC_KEY=different bash "$SOURCE/scripts/certificate.sh" "$ROOT" renew; then
  echo 'Expected key mismatch rejection' >&2; exit 1
fi
[[ $(cat "$ROOT/shared/tls/fullchain.pem") == 'certificate fixture' ]]
! grep -q 'nginx -s reload' "$MOCK_LOG"
echo 'Certificate renewal and mismatched-key rejection checks passed'
