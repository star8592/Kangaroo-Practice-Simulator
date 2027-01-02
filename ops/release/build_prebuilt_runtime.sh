#!/usr/bin/env bash
set -Eeuo pipefail

ROOT="${ROOT:-$(cd "$(dirname "$0")/../.." && pwd)}"
OUT="${OUT:-$ROOT/.release/prebuilt}"
TARGET_SHA="${TARGET_SHA:-$(git -C "$ROOT" rev-parse HEAD)}"
VERSION="${VERSION:-$(git -C "$ROOT" show "$TARGET_SHA:VERSION" 2>/dev/null | tr -d '\r\n' || true)}"
[ -n "$VERSION" ] || VERSION=dev

log(){ printf '\n[prebuilt] %s\n' "$*"; }
die(){ echo "[prebuilt] ERROR: $*" >&2; exit 1; }

cd "$ROOT"
log "build standalone runtime for $VERSION @ $TARGET_SHA"
npm ci
NEXT_STANDALONE_BUILD=1 npx next build --webpack

test -f .next/standalone/server.js || die "standalone server.js missing"

python3 - "$OUT" <<'PY'
import shutil,sys
shutil.rmtree(sys.argv[1],ignore_errors=True)
PY
mkdir -p "$OUT/runtime/.next" "$OUT/runtime/public"

cp -a .next/standalone/. "$OUT/runtime/"
# Next standalone copies may contain a plain-file .git worktree pointer,
# not a directory. rmtree(ignore_errors=True) silently left those in releases.
python3 "$ROOT/ops/release/sanitize_prebuilt_runtime.py" "$OUT/runtime"
cp -a .next/static "$OUT/runtime/.next/static"

# Keep only Git-tracked public assets inside the immutable release. Large
# mutable datasets remain outside the artifact and are mounted at runtime.
while IFS= read -r -d '' file; do
  case "$file" in
    public/local-assets/*|public/generated-solutions/*) continue ;;
  esac
  mkdir -p "$OUT/runtime/$(dirname "$file")"
  cp -a "$file" "$OUT/runtime/$file"
done < <(git ls-files -z public)

mkdir -p "$OUT/runtime/.release" "$OUT/runtime/scripts"
printf '%s\n' "$TARGET_SHA" > "$OUT/runtime/.release/deployed_sha"
printf '%s\n' "$VERSION" > "$OUT/runtime/.release/deployed_version"
date -Iseconds > "$OUT/runtime/.release/deployed_at"
printf '%s\n' "$VERSION" > "$OUT/runtime/VERSION"
cp scripts/smoke_test.py "$OUT/runtime/scripts/"
# Classroom audio expiry must follow the immutable deployed SHA, not depend on Git checkout state.
cp scripts/cleanup_classroom_recordings.py "$OUT/runtime/scripts/"
python3 -c "import ast,pathlib,sys; ast.parse(pathlib.Path(sys.argv[1]).read_text())" "$OUT/runtime/scripts/cleanup_classroom_recordings.py"
# Independent SEO monitoring probe: read-only public URLs; daily history stored outside releases.
cp scripts/seo_monitor_daily.mjs "$OUT/runtime/scripts/"
cp scripts/smoke_exam_access_live.mjs "$OUT/runtime/scripts/"
cp scripts/test_pre_a_grade1_ready.py "$OUT/runtime/scripts/"
cp scripts/render_arithmetic_pdf_runtime.mjs "$OUT/runtime/scripts/"
cp scripts/render_diagnostic_pdf_runtime.mjs "$OUT/runtime/scripts/"

# Payment reconciliation runs outside Next.js. Bundle its TypeScript source
# into the same immutable runtime; the standalone file tracer does not include
# command-line tsx, so running the source directly would fail in production.
# Third-party "pg" is already provided by the traced Next server runtime.
./node_modules/.bin/esbuild scripts/reconcile_wechat_native_orders.ts \
  --bundle --platform=node --format=cjs --target=node20 \
  --packages=external --alias:@=./src \
  --outfile="$OUT/runtime/scripts/reconcile_wechat_native_orders.cjs" \
  --log-level=warning
node --check "$OUT/runtime/scripts/reconcile_wechat_native_orders.cjs"

# No private/runtime user data or Git worktree metadata in the release.
for forbidden in private .git .github; do
  if [ -e "$OUT/runtime/$forbidden" ] || [ -L "$OUT/runtime/$forbidden" ]; then
    die "unwanted private or Git path remained in prebuilt runtime: $forbidden"
  fi
done
if [ -e "$OUT/runtime/private" ]; then
  die "private data leaked into prebuilt runtime"
fi
if find "$OUT/runtime" -type f -path '*/private/*' -print -quit | grep -q .; then
  die "private files leaked into prebuilt runtime"
fi

tar -C "$OUT/runtime" -czf "$OUT/runtime.tar.gz" .
sha256sum "$OUT/runtime.tar.gz" | awk '{print $1}' > "$OUT/runtime.tar.gz.sha256"

RUNTIME_BYTES="$(stat -c %s "$OUT/runtime.tar.gz")"
RUNTIME_SHA="$(cat "$OUT/runtime.tar.gz.sha256")"
printf 'sha256  %s\nbytes  %s\nversion  %s\ncommit  %s\n'   "$RUNTIME_SHA" "$RUNTIME_BYTES" "$VERSION" "$TARGET_SHA" > "$OUT/runtime.txt"

log "artifact ready"
printf 'PREBUILT_RUNTIME=PASS sha=%s bytes=%s commit=%s\n' "$RUNTIME_SHA" "$RUNTIME_BYTES" "$TARGET_SHA"