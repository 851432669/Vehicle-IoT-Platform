#!/usr/bin/env bash
set -euo pipefail

# 统一发布目录与持久化配置；生产凭据始终留在shared中。
load_release() {
  ROOT=$(realpath -m "$1")
  ID=$2
  [[ $ID =~ ^[a-f0-9]{40}-[0-9]+-[0-9]+$ ]] || { echo 'Invalid release ID' >&2; return 1; }
  RELEASE="$ROOT/releases/$ID"
  [[ -d $RELEASE && ! -L $RELEASE ]] || { echo 'Release directory missing' >&2; return 1; }
}

# 每次操作指定同一Compose项目名，保持数据库与文件卷不随版本变化。
compose_at() {
  local directory=$1
  shift
  local backend_image web_image
  backend_image=$(sed -n 's/^GBOS2_BACKEND_IMAGE=//p' "$directory/images.env")
  web_image=$(sed -n 's/^GBOS2_WEB_IMAGE=//p' "$directory/images.env")
  GBOS2_BACKEND_IMAGE="$backend_image" GBOS2_WEB_IMAGE="$web_image" \
  docker compose --project-name gbos-production --project-directory "$directory" \
    --env-file "$ROOT/shared/site.env" --env-file "$directory/images.env" \
    -f "$directory/compose.yml" -f "$directory/compose.https.yml" "$@"
}

# 校验发布包，拒绝浮动应用镜像标签与内容被改动的配置。
verify_release() {
  local directory=${1:-$RELEASE}
  local expected_id
  expected_id=$(basename "$directory")
  (cd "$directory" && sha256sum --quiet -c SHA256SUMS)
  [[ $(cat "$directory/commit.txt") == "${expected_id%%-*}" ]] || return 1
  [[ $(cat "$directory/release.id") == "$expected_id" ]] || return 1
  local backend_image web_image pattern
  backend_image=$(sed -n 's/^GBOS2_BACKEND_IMAGE=//p' "$directory/images.env")
  web_image=$(sed -n 's/^GBOS2_WEB_IMAGE=//p' "$directory/images.env")
  pattern='^[a-z0-9./_-]+@sha256:[a-f0-9]{64}$'
  [[ $backend_image =~ $pattern && $web_image =~ $pattern ]]
}

# 把独立持久配置关联到本次版本，不复制或重新生成密钥。
link_shared() {
  local name
  for name in private secrets tls acme; do
    [[ -d "$ROOT/shared/$name" ]] || { echo "Missing shared/$name" >&2; return 1; }
    if [[ -L "$RELEASE/$name" ]]; then
      [[ $(readlink -f "$RELEASE/$name") == "$ROOT/shared/$name" ]] || return 1
    elif [[ -e "$RELEASE/$name" ]]; then
      echo "Release must not contain $name" >&2; return 1
    else
      ln -s "$ROOT/shared/$name" "$RELEASE/$name"
    fi
  done
  [[ -f "$ROOT/shared/site.env" && -f "$RELEASE/private/backend.env" && -f "$RELEASE/private/web.env" ]]
}

# 主机锁与CI队列共同保证同一环境不会同时执行两次发布/回滚。
lock_deployment() {
  mkdir -p "$ROOT/shared/state"
  exec 9>"$ROOT/shared/state/deploy.lock"
  flock -n 9 || { echo 'Another deployment is running' >&2; return 1; }
}

# 检查完整HTTP链路、验证码Redis与数据库连接；不使用真实账号或写业务数据。
check_at() {
  local directory=$1
  compose_at "$directory" exec -T web node -e '
    (async()=>{
      for(const path of ["/login","/api/gbos/auth/code"]){
        const r=await fetch("http://127.0.0.1:3000"+path,{signal:AbortSignal.timeout(15000)});
        if(!r.ok)throw Error("HTTP check failed: "+path+" "+r.status);
        if(path.includes("/api/")){const j=await r.json();if(j.code!==200||!j.data?.uuid)throw Error("Captcha dependency check failed");}
      }
    })().catch(e=>{console.error(e.message);process.exit(1)});'
  compose_at "$directory" exec -T mysql sh -c \
    'MYSQL_PWD="$(cat /run/secrets/mysql_root_password)" mysql -uroot -Nse "SELECT 1" >/dev/null'
  compose_at "$directory" exec -T redis sh -c \
    'REDISCLI_AUTH="$(cat /run/secrets/GBOS2_REDIS_PASSWORD)" redis-cli ping | grep -q PONG'
  # 通过实际TLS入口验证证书与反向代理，URL来自独立部署配置。
  local url
  url=$(sed -n 's/^GBOS2_PUBLIC_URL=//p' "$ROOT/shared/site.env" | tail -1)
  [[ $url == https://* && $url != *[[:space:]]* ]] || { echo 'Configure GBOS2_PUBLIC_URL' >&2; return 1; }
  curl --fail --silent --show-error --max-time 20 "$url/login" >/dev/null
}

# 成功后才原子更新当前/上一版本指针，失败不会把坏版本标记为当前版本。
mark_current() {
  local previous=$1
  if [[ -n $previous && $previous != "$RELEASE" ]]; then
    ln -sfn "$previous" "$ROOT/previous.next"
    mv -Tf "$ROOT/previous.next" "$ROOT/previous"
  fi
  ln -sfn "$RELEASE" "$ROOT/current.next"
  mv -Tf "$ROOT/current.next" "$ROOT/current"
}
