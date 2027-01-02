#!/usr/bin/env bash
# Publish the exact CI-built Rust binaries to the existing immutable release
# directory. Restart and health-check both services when Commerce is already
# installed; roll back both together on any failure.
set -Eeuo pipefail
if [[ $# -ne 2 ]]; then
  echo "USAGE: $0 ARTIFACT_DIR EXPECTED_40_CHAR_SHA" >&2
  exit 2
fi
ARTIFACT_DIR="$(cd "$1" && pwd)"
EXPECTED_SHA="$2"
REMOTE=root@socthink.cn
SSH_CONFIG="$HOME/.ssh/config"
[[ -f "$SSH_CONFIG" ]] || { echo "SSH_CONFIG_MISSING"; exit 1; }
[[ "$EXPECTED_SHA" =~ ^[0-9a-f]{40}$ ]] || { echo "INVALID_SHA"; exit 2; }
for file in socthink-catalog-api socthink-commerce-api sha256sum.txt source_sha.txt; do
  [[ -f "$ARTIFACT_DIR/$file" ]] || { echo "ARTIFACT_FILE_MISSING $file"; exit 1; }
done
[[ "$(cat "$ARTIFACT_DIR/source_sha.txt")" == "$EXPECTED_SHA" ]] || { echo "ARTIFACT_SOURCE_SHA_MISMATCH"; exit 1; }
(cd "$ARTIFACT_DIR" && sha256sum -c sha256sum.txt)

REMOTE_INCOMING="/opt/socthink-catalog/incoming/$EXPECTED_SHA"
ssh -F "$SSH_CONFIG" -o BatchMode=yes -o ConnectTimeout=10 "$REMOTE" "install -d -o root -g root -m 0700 '$REMOTE_INCOMING'"
scp -F "$SSH_CONFIG" -p "$ARTIFACT_DIR/socthink-catalog-api" "$ARTIFACT_DIR/socthink-commerce-api" \
  "$ARTIFACT_DIR/sha256sum.txt" "$ARTIFACT_DIR/source_sha.txt" "$REMOTE:$REMOTE_INCOMING/"

ssh -F "$SSH_CONFIG" -o BatchMode=yes -o ConnectTimeout=10 "$REMOTE" bash -s -- "$EXPECTED_SHA" <<'REMOTE'
set -Eeuo pipefail
SHA="$1"
ROOT=/opt/socthink-catalog
INCOMING="$ROOT/incoming/$SHA"
RELEASE="$ROOT/releases/$SHA"
CURRENT="$ROOT/current"
OLD="$(readlink -f "$CURRENT")"
test -d "$OLD"
test "$(cat "$INCOMING/source_sha.txt")" = "$SHA"
(cd "$INCOMING" && sha256sum -c sha256sum.txt)
if [ -e "$RELEASE" ]; then
  test -f "$RELEASE/source_sha.txt" && test "$(cat "$RELEASE/source_sha.txt")" = "$SHA"
else
  mkdir -m 0755 "$RELEASE"
  install -o root -g socthink-catalog -m 0755 "$INCOMING/socthink-catalog-api" "$RELEASE/socthink-catalog-api"
  install -o root -g socthink-catalog -m 0755 "$INCOMING/socthink-commerce-api" "$RELEASE/socthink-commerce-api"
  install -o root -g socthink-catalog -m 0644 "$INCOMING/sha256sum.txt" "$RELEASE/sha256sum.txt"
  install -o root -g socthink-catalog -m 0644 "$INCOMING/source_sha.txt" "$RELEASE/source_sha.txt"
fi
(
 cd "$RELEASE"
 sha256sum -c sha256sum.txt
)
# Fresh installs have no commerce service yet. Do not silently skip an
# existing but unhealthy service, and never enable a disabled unit here.
COMMERCE_ACTIVE=0
if systemctl is-active --quiet socthink-commerce.service; then
  COMMERCE_ACTIVE=1
elif [[ "$(systemctl show socthink-commerce.service -p LoadState --value)" == "loaded" ]]; then
  echo "EXISTING_COMMERCE_NOT_ACTIVE" >&2
  exit 1
fi

wait_healthy() {
  local url="$1"
  for attempt in $(seq 1 30); do
    if curl -fsS --max-time 2 "$url" >/dev/null 2>&1; then return 0; fi
    sleep 1
  done
  return 1
}

rollback() {
  local reason="$1" rollback_ok=1 rollback_link="$ROOT/.rollback.$SHA.$$"
  trap - ERR
  set +e
  ln -s "$OLD" "$rollback_link" && mv -Tf "$rollback_link" "$CURRENT" || rollback_ok=0
  systemctl restart socthink-catalog.service || rollback_ok=0
  wait_healthy http://127.0.0.1:37871/healthz || rollback_ok=0
  if [[ "$COMMERCE_ACTIVE" == "1" ]]; then
    systemctl restart socthink-commerce.service || rollback_ok=0
    wait_healthy http://127.0.0.1:37872/internal/commerce/healthz || rollback_ok=0
  fi
  if [[ "$rollback_ok" == "1" ]]; then
    echo "${reason}_ROLLED_BACK" >&2
  else
    echo "${reason}_ROLLBACK_HEALTH_FAILED_OPERATOR_REQUIRED" >&2
  fi
  exit 1
}

NEXT="$ROOT/.current.$SHA.$$"
ln -s "$RELEASE" "$NEXT"
mv -Tf "$NEXT" "$CURRENT"
trap 'rollback RUST_UNEXPECTED_FAILURE' ERR
systemctl restart socthink-catalog.service || rollback RUST_CATALOG_RESTART_FAILED
wait_healthy http://127.0.0.1:37871/healthz || rollback RUST_CATALOG_HEALTH_FAILED
if [[ "$COMMERCE_ACTIVE" == "1" ]]; then
  systemctl restart socthink-commerce.service || rollback RUST_COMMERCE_RESTART_FAILED
  wait_healthy http://127.0.0.1:37872/internal/commerce/healthz || rollback RUST_COMMERCE_HEALTH_FAILED
fi
trap - ERR
rm -rf -- "$INCOMING"
echo "RUST_BINARIES_PUBLISHED=PASS sha=$SHA old=$(basename "$OLD")"
REMOTE
