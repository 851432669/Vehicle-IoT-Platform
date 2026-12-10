#!/usr/bin/env bash
set -Eeuo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
source "$HERE/common.sh"
load_release "${1:?deployment root}" "${2:?release ID}"
lock_deployment
verify_release
link_shared
[[ -s "$RELEASE/tls/fullchain.pem" && -s "$RELEASE/tls/privkey.pem" ]] || { echo "Install the HTTPS certificate first" >&2; exit 1; }
compose_at "$RELEASE" config --quiet
# 首次初始化/SQL导入单独人工执行；应用发布不迁移数据库、不重建数据容器。
compose_at "$RELEASE" exec -T mysql sh -c \
  'MYSQL_PWD="$(cat /run/secrets/mysql_root_password)" mysql -uroot -Nse "SELECT 1" >/dev/null'
INDEX_READY=$(compose_at "$RELEASE" exec -T mysql sh -c \
  'MYSQL_PWD="$(cat /run/secrets/mysql_root_password)" mysql -uroot -N "$MYSQL_DATABASE"' <<'SQL'
SELECT COUNT(DISTINCT INDEX_NAME)
FROM information_schema.statistics
WHERE table_schema=DATABASE()
  AND table_name='sys_user'
  AND index_name='uk_sys_user_active_name';
SQL
)
[[ $INDEX_READY == 1 ]] || { echo 'Review and apply V017 before deployment' >&2; exit 1; }
CAN_SCHEMA_READY=$(compose_at "$RELEASE" exec -T mysql sh -c \
  'MYSQL_PWD="$(cat /run/secrets/mysql_root_password)" mysql -uroot -N "$MYSQL_DATABASE"' <<'SQL'
SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()
AND table_name IN ('gb2_can_frame','gb2_vehicle_reception');
SQL
)
[[ $CAN_SCHEMA_READY == 2 ]] || { echo 'Review and apply V018 before deployment' >&2; exit 1; }
MESSAGE_SCHEMA_READY=$(compose_at "$RELEASE" exec -T mysql sh -c \
  'MYSQL_PWD=$(cat /run/secrets/mysql_root_password) mysql -uroot -N "$MYSQL_DATABASE"' <<'SQL'
SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE()
  AND table_name='gb2_direct_message' AND column_name='agent_reply';
SQL
)
[[ $MESSAGE_SCHEMA_READY == 1 ]] || { echo 'Review and apply V024 before deployment' >&2; exit 1; }
PREVIOUS=$(readlink -f "$ROOT/current" 2>/dev/null || true)
[[ -d $PREVIOUS ]] || PREVIOUS=''
if [[ -n $PREVIOUS ]]; then verify_release "$PREVIOUS"; fi
REPAIR_SCHEMA_READY=$(compose_at "$RELEASE" exec -T mysql sh -c \
  'MYSQL_PWD="$(cat /run/secrets/mysql_root_password)" mysql -uroot -N "$MYSQL_DATABASE"' <<'SQL'
SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()
  AND table_name IN ('gb2_repair_work_order','gb2_repair_work_log','gb2_repair_vehicle_access');
SQL
)
[[ $REPAIR_SCHEMA_READY == 3 ]] || { echo 'Review and apply V025 before deployment' >&2; exit 1; }
DESKTOP_SCHEMA_READY=$(compose_at "$RELEASE" exec -T mysql sh -c \
  'MYSQL_PWD="$(cat /run/secrets/mysql_root_password)" mysql -uroot -N "$MYSQL_DATABASE"' <<'SQL'
SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE()
  AND table_type='BASE TABLE'
  AND table_name IN ('gb2_flash_record','gb2_account_application','gb2_support_ticket','gb2_support_reply');
SQL
)
[[ $DESKTOP_SCHEMA_READY == 4 ]] || { echo 'Review and apply V026 to V028 before deployment' >&2; exit 1; }
VEHICLE_HISTORY_SCHEMA_READY=$(compose_at "$RELEASE" exec -T mysql sh -c \
  'MYSQL_PWD="$(cat /run/secrets/mysql_root_password)" mysql -uroot -N "$MYSQL_DATABASE"' <<'SQL'
SELECT (
  (SELECT COUNT(*) FROM information_schema.tables WHERE table_schema=DATABASE() AND table_type='BASE TABLE'
     AND table_name IN ('gb2_original_signal_minute','gb2_original_daily_report','gb2_vehicle_organization',
                        'gb2_vehicle_organization_reader','gb2_vehicle_organization_transfer')) = 5
  AND (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE()
     AND ((table_name='gb2_vehicle' AND column_name='vehicle_org_id')
       OR (table_name='gb2_vehicle_organization' AND column_name='parent_id'))) = 2
  AND (SELECT COUNT(DISTINCT index_name) FROM information_schema.statistics WHERE table_schema=DATABASE()
     AND ((table_name='gb2_vehicle' AND index_name='ix_vehicle_organization_membership')
       OR (table_name='gb2_vehicle_organization' AND index_name='uq_vehicle_organization_sibling'))) = 2
  AND NOT EXISTS (SELECT 1 FROM information_schema.statistics WHERE table_schema=DATABASE()
     AND table_name='gb2_vehicle_organization' AND index_name='uq_vehicle_organization_name')
);
SQL
)
[[ $VEHICLE_HISTORY_SCHEMA_READY == 1 ]] || { echo 'Review and apply V029 to V032 before deployment' >&2; exit 1; }
ORIGINAL_COS_SCHEMA_READY=$(compose_at "$RELEASE" exec -T mysql sh -c \
  'MYSQL_PWD="$(cat /run/secrets/mysql_root_password)" mysql -uroot -N "$MYSQL_DATABASE"' <<'SQL'
SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE()
  AND table_name='gb2_original_signal_minute'
  AND column_name IN ('cos_key','payload_sha256');
SQL
)
[[ $ORIGINAL_COS_SCHEMA_READY == 2 ]] || { echo 'Review and apply V033 before deployment' >&2; exit 1; }
RECOVERY_SCHEMA_READY=$(compose_at "$RELEASE" exec -T mysql sh -c \
  'MYSQL_PWD="$(cat /run/secrets/mysql_root_password)" mysql -uroot -N "$MYSQL_DATABASE"' <<'SQL'
SELECT COUNT(DISTINCT index_name)
FROM information_schema.statistics
WHERE table_schema=DATABASE() AND table_name='gb2_account_recovery'
  AND index_name='uk_account_recovery_pending' AND non_unique=0;
SQL
)
[[ $RECOVERY_SCHEMA_READY == 1 ]] || { echo 'Review and apply V034 before deployment' >&2; exit 1; }
FIRMWARE_SCHEMA_READY=$(compose_at "$RELEASE" exec -T mysql sh -c \
  'MYSQL_PWD="$(cat /run/secrets/mysql_root_password)" mysql -uroot -N "$MYSQL_DATABASE"' <<'SQL'
SELECT GROUP_CONCAT(column_name ORDER BY seq_in_index SEPARATOR ',')
FROM information_schema.statistics
WHERE table_schema=DATABASE() AND table_name='gb2_firmware_library'
  AND index_name='uk_firmware_version' AND non_unique=0
  AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema=DATABASE() AND table_name='gb2_firmware_organization' AND column_name='parent_id'
  )
  AND EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema=DATABASE() AND table_name='gb2_firmware_library' AND column_name='organization_id'
  );
SQL
)
[[ $FIRMWARE_SCHEMA_READY == tenant_id,device_model,firmware_version ]] || {
  echo 'Review and apply V035 before deployment' >&2; exit 1;
}
# 在改变应用前完成拉取；拉取失败时原服务保持运行。
compose_at "$RELEASE" pull backend web
if [[ -n $PREVIOUS && $PREVIOUS != "$RELEASE" ]]; then
  bash "$HERE/backup.sh" "$ROOT" database
fi
# 发布失败恢复应用镜像和网关配置，不自动恢复或倒序执行SQL。
restore_previous() {
  local code=$?
  trap - ERR
  if [[ -n $PREVIOUS && $PREVIOUS != "$RELEASE" ]]; then
    echo 'Release failed; restoring previous application images' >&2
    compose_at "$PREVIOUS" up -d --wait --no-deps backend web && \
      compose_at "$PREVIOUS" up -d --wait --no-deps --force-recreate gateway && \
      check_at "$PREVIOUS" || echo 'Rollback failed: operator intervention required' >&2
  else
    echo 'First deployment failed; inspect logs before retrying' >&2
  fi
  exit "$code"
}
trap restore_previous ERR
compose_at "$RELEASE" up -d --wait --no-deps backend web
compose_at "$RELEASE" up -d --wait --no-deps --force-recreate gateway
check_at "$RELEASE"
mark_current "$PREVIOUS"
trap - ERR
printf '%s deploy %s\n' "$(date -u +%FT%TZ)" "$ID" >> "$ROOT/shared/state/history.log"
echo "Deployment verified: $ID"
