#!/usr/bin/env bash
# Publish the exact CI-built Rust binaries to the existing immutable release
# directory. The current catalogue service is health-checked and auto-rolled
# back before the dedicated Commerce process is installed.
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
NEXT="$ROOT/.current.$SHA"
ln -s "$RELEASE" "$NEXT"
mv -Tf "$NEXT" "$CURRENT"
rollback_both() {
  ROLLBACK="$ROOT/.rollback.$SHA"
  ln -s "$OLD" "$ROLLBACK"
  mv -Tf "$ROLLBACK" "$CURRENT"
  systemctl restart socthink-catalog.service || true
  systemctl restart socthink-commerce.service || true
}
wait_health() {
  URL="$1"
  for attempt in $(seq 1 30); do
    if curl -fsS --max-time 2 "$URL" >/dev/null 2>&1; then return 0; fi
    sleep 1
  done
  return 1
}
if ! systemctl restart socthink-catalog.service || ! wait_health http://127.0.0.1:37871/healthz; then
  rollback_both
  echo "RUST_CATALOG_HEALTH_FAILED_ROLLED_BACK" >&2
  exit 1
fi
# The catalogue and commerce binaries share the immutable release symlink,
# but systemd runs them as separate processes. Restart and health-check both.
if ! systemctl restart socthink-commerce.service || ! wait_health http://127.0.0.1:37872/internal/commerce/healthz; then
  rollback_both
  wait_health http://127.0.0.1:37871/healthz || true
  wait_health http://127.0.0.1:37872/internal/commerce/healthz || true
  echo "RUST_COMMERCE_HEALTH_FAILED_ROLLED_BACK" >&2
  exit 1
fi
rm -rf -- "$INCOMING"
echo "RUST_BINARIES_PUBLISHED=PASS sha=$SHA old=$(basename "$OLD") catalog=HEALTHY commerce=HEALTHY"
REMOTE
