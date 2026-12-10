#!/usr/bin/env bash
set -euo pipefail
SOURCE=$(cd "$(dirname "$0")/.." && pwd)
TEMP=$(mktemp -d)
trap 'rm -rf "$TEMP"' EXIT
export PATH="$TEMP/bin:$PATH"
export MOCK_LOG="$TEMP/commands.log"
mkdir -p "$TEMP/bin" "$TEMP/root/releases" "$TEMP/root/shared/"{private,secrets,tls,acme,state}
ROOT="$TEMP/root"
printf 'GBOS2_PUBLIC_URL=https://example.test\n' > "$ROOT/shared/site.env"
touch "$ROOT/shared/private/backend.env" "$ROOT/shared/private/web.env"
printf 'test certificate' > "$ROOT/shared/tls/fullchain.pem"
printf 'test key' > "$ROOT/shared/tls/privkey.pem"
# 模拟Docker与HTTP，只验证发布编排；不会创建容器或接触数据库。
cat > "$TEMP/bin/docker" <<'SH'
#!/usr/bin/env bash
printf '%s\n' "$*" >> "$MOCK_LOG"
if [[ $* == *'mysql -uroot -N '* ]]; then
  sql=$(cat)
  if [[ $sql == *gb2_firmware_library* ]]; then
    printf '%s\n' "${FIRMWARE_SCHEMA_READY:-tenant_id,device_model,firmware_version}"
  elif [[ $sql == *gb2_account_recovery* ]]; then
    printf '%s\n' "${RECOVERY_SCHEMA_READY:-1}"
  elif [[ $sql == *cos_key* ]]; then
    printf '%s\n' "${ORIGINAL_COS_SCHEMA_READY:-2}"
  elif [[ $sql == *gb2_original_signal_minute* ]]; then
    printf '%s\n' "${VEHICLE_HISTORY_SCHEMA_READY:-1}"
  elif [[ $sql == *gb2_flash_record* ]]; then
    printf '%s\n' "${DESKTOP_SCHEMA_READY:-4}"
  elif [[ $sql == *gb2_repair_work_order* ]]; then
    printf '%s\n' "${REPAIR_SCHEMA_READY:-3}"
  elif [[ $sql == *gb2_can_frame* ]]; then
    printf '%s\n' "${CAN_SCHEMA_READY:-2}"
  elif [[ $sql == *gb2_direct_message* ]]; then
    printf '%s\n' "${MESSAGE_SCHEMA_READY:-1}"
  else
    printf '1\n'
  fi
fi
if [[ $* == *mysqldump* ]]; then printf 'SQL backup fixture\n'; fi
if [[ ${FAIL_ON_ID:-} != '' && $* == *"$FAIL_ON_ID"* && $* == *'up -d --wait --no-deps backend web'* ]]; then exit 31; fi
SH
printf '#!/usr/bin/env bash\nexit 0\n' > "$TEMP/bin/curl"
chmod +x "$TEMP/bin/"*
# 为测试创建两个完整且各自独立的发布包。
make_release() {
 local char=$1
 local commit
 commit=$(printf '%040d' 0 | tr 0 "$char")
 local id="$commit-100-1"
 GBOS2_RELEASE_SHA="$commit" GBOS2_RELEASE_ID="$id" \
 GBOS2_BACKEND_IMAGE="ghcr.io/example/backend@sha256:$(printf '%064d' 1)" \
 GBOS2_WEB_IMAGE="ghcr.io/example/web@sha256:$(printf '%064d' 2)" \
 node "$SOURCE/package-release.mjs" "$ROOT/releases/$id"
 printf '%s' "$id"
}
FIRST=$(make_release a)
SECOND=$(make_release b)
if CAN_SCHEMA_READY=1 bash "$SOURCE/scripts/deploy.sh" "$ROOT" "$FIRST"; then echo 'Expected V018 rejection' >&2; exit 1; fi
if REPAIR_SCHEMA_READY=2 bash "$SOURCE/scripts/deploy.sh" "$ROOT" "$FIRST"; then echo 'Expected V025 rejection' >&2; exit 1; fi
if MESSAGE_SCHEMA_READY=0 bash "$SOURCE/scripts/deploy.sh" "$ROOT" "$FIRST"; then echo 'Expected V024 rejection' >&2; exit 1; fi
if ORIGINAL_COS_SCHEMA_READY=1 bash "$SOURCE/scripts/deploy.sh" "$ROOT" "$FIRST"; then echo 'Expected V033 rejection' >&2; exit 1; fi
if DESKTOP_SCHEMA_READY=3 bash "$SOURCE/scripts/deploy.sh" "$ROOT" "$FIRST"; then echo 'Expected V026 to V028 rejection' >&2; exit 1; fi
if VEHICLE_HISTORY_SCHEMA_READY=0 bash "$SOURCE/scripts/deploy.sh" "$ROOT" "$FIRST"; then echo 'Expected V029 to V032 rejection' >&2; exit 1; fi
if RECOVERY_SCHEMA_READY=0 bash "$SOURCE/scripts/deploy.sh" "$ROOT" "$FIRST"; then echo 'Expected V034 rejection' >&2; exit 1; fi
if FIRMWARE_SCHEMA_READY=0 bash "$SOURCE/scripts/deploy.sh" "$ROOT" "$FIRST"; then echo 'Expected V035 rejection' >&2; exit 1; fi
[[ ! -e "$ROOT/current" ]]
bash "$SOURCE/scripts/deploy.sh" "$ROOT" "$FIRST"
[[ $(basename "$(readlink -f "$ROOT/current")") == "$FIRST" ]]
# 新版本失败时保留当前指针，并调用上一版镜像恢复。
if FAIL_ON_ID="$SECOND" bash "$SOURCE/scripts/deploy.sh" "$ROOT" "$SECOND"; then echo 'Expected deployment failure' >&2; exit 1; fi
[[ $(basename "$(readlink -f "$ROOT/current")") == "$FIRST" ]]
grep -q "$FIRST.*up -d --wait --no-deps backend web" "$MOCK_LOG"
! grep -qE 'down|volume rm|mysql.* <' "$MOCK_LOG"
# 成功部署后支持显式回滚，校验当前/上一版本指针切换。
bash "$SOURCE/scripts/deploy.sh" "$ROOT" "$SECOND"
[[ $(basename "$(readlink -f "$ROOT/current")") == "$SECOND" ]]
bash "$SOURCE/scripts/rollback.sh" "$ROOT"
[[ $(basename "$(readlink -f "$ROOT/current")") == "$FIRST" ]]
# 发布锁被占用时拒绝另一发布，不改变当前服务。
exec 8>"$ROOT/shared/state/deploy.lock"
flock -n 8
if bash "$SOURCE/scripts/deploy.sh" "$ROOT" "$SECOND"; then echo 'Expected deployment lock rejection' >&2; exit 1; fi
flock -u 8
# 发布包被改动时在更新应用前拒绝。
printf '\n# unexpected change\n' >> "$ROOT/releases/$SECOND/compose.yml"
if bash "$SOURCE/scripts/deploy.sh" "$ROOT" "$SECOND"; then echo 'Expected checksum rejection' >&2; exit 1; fi
echo 'Deployment, automatic recovery, explicit rollback and tampering checks passed'
