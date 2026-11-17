#!/usr/bin/env bash
set -euo pipefail
REPOSITORY=${1:?repository}
RUN_ID=${2:?successful release run ID}
DESTINATION=${3:?new release directory}
[[ $REPOSITORY =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ && $RUN_ID =~ ^[0-9]+$ ]] || exit 1
[[ ! -e $DESTINATION ]] || { echo 'Use a new release directory' >&2; exit 1; }
TEMP=$(mktemp -d)
trap 'rm -f "$TEMP/run.json" "$TEMP/release.zip" "$TEMP/release.log"; rmdir "$TEMP"' EXIT

# 发布附件与成功工作流的来源、提交及运行次数绑定，不信任附件自行声明的摘要。
gh api "repos/$REPOSITORY/actions/runs/$RUN_ID" > "$TEMP/run.json"
jq -e '.conclusion == "success" and .event == "workflow_dispatch" and .head_branch == "master" and .path == ".github/workflows/release.yml"' "$TEMP/run.json" >/dev/null || {
  echo 'Require a successful approved master release workflow' >&2; exit 1;
}
COMMIT=$(jq -r .head_sha "$TEMP/run.json")
ATTEMPT=$(jq -r .run_attempt "$TEMP/run.json")
[[ $COMMIT =~ ^[a-f0-9]{40}$ && $ATTEMPT =~ ^[1-9][0-9]*$ ]] || exit 1
VERSION=$(gh api "repos/$REPOSITORY/contents/VERSION?ref=$COMMIT" --jq .content | base64 -d | tr -d '\r\n')
[[ $VERSION =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || exit 1
gh release download "v$VERSION" --repo "$REPOSITORY" --pattern "gbos-release-$RUN_ID-$ATTEMPT.zip" --output "$TEMP/release.zip"
gh run view "$RUN_ID" --repo "$REPOSITORY" --log > "$TEMP/release.log"
DIGEST=$(sed -nE 's/^.*GBOS_RELEASE_BUNDLE_SHA256=([a-f0-9]{64})[[:space:]]*$/\1/p' "$TEMP/release.log")
[[ $DIGEST =~ ^[a-f0-9]{64}$ ]] || { echo 'Missing or ambiguous trusted release digest' >&2; exit 1; }
printf '%s  %s\n' "$DIGEST" "$TEMP/release.zip" | sha256sum --check --status || {
  echo 'Release archive digest mismatch' >&2; exit 1;
}
mkdir -p -- "$DESTINATION"
unzip -q "$TEMP/release.zip" -d "$DESTINATION"
test "$(cat "$DESTINATION/commit.txt")" = "$COMMIT"
(cd "$DESTINATION" && sha256sum --quiet -c SHA256SUMS)
echo "Verified release bundle: $COMMIT-$RUN_ID-$ATTEMPT"
