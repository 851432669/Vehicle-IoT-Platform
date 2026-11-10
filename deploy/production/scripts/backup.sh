#!/usr/bin/env bash
set -euo pipefail
umask 077
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/common.sh"
ROOT=$(realpath -m "${1:?deployment root}")
MODE=${2:-full}
[[ $MODE == full || $MODE == database ]] || { echo 'Use full or database' >&2; exit 1; }
CURRENT=$(readlink -f "$ROOT/current")
load_release "$ROOT" "$(basename "$CURRENT")"
DEST="$ROOT/shared/backups/$(date -u +%Y%m%dT%H%M%SZ)-$$"
mkdir -p "$DEST"
# 只导出应用库，不覆盖云端MySQL系统用户、权限或其他数据库。
compose_at "$RELEASE" exec -T mysql sh -c \
  'MYSQL_PWD="$(cat /run/secrets/mysql_root_password)" mysqldump -uroot --single-transaction --routines --events --no-tablespaces --set-gtid-purged=OFF "$MYSQL_DATABASE"' \
  | gzip > "$DEST/database.sql.gz.partial"
gzip -t "$DEST/database.sql.gz.partial"
mv "$DEST/database.sql.gz.partial" "$DEST/database.sql.gz"
if [[ $MODE == full ]]; then
  compose_at "$RELEASE" exec -T web tar -C /app/data -czf - avatars simulation > "$DEST/web-data.tar.gz.partial"
  tar -tzf "$DEST/web-data.tar.gz.partial" >/dev/null
  mv "$DEST/web-data.tar.gz.partial" "$DEST/web-data.tar.gz"
fi
cp "$RELEASE/commit.txt" "$RELEASE/images.env" "$DEST/"
(cd "$DEST"; sha256sum database.sql.gz > SHA256SUMS; if [[ -f web-data.tar.gz ]]; then sha256sum web-data.tar.gz >> SHA256SUMS; fi)
# 保留备份，不自动删除；异地复制及保留期限由运维配置。
echo "Backup verified: $DEST"
