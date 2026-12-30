#!/usr/bin/env bash
# Encrypt and independently restore-verify the Rust/Next Commerce key ring.
# Off-host replication is deliberately not claimed by this local backup.
set -Eeuo pipefail
umask 077
RUST_ENV=/etc/socthink-commerce-rust.env
NEXT_ENV=/etc/socthink-math-commerce.env
BILLING_ENV=/etc/socthink-math-billing.env
PASSPHRASE=/etc/socthink/backup-passphrase
OUT=/var/backups/socthink-math/commerce-keys
[[ $EUID -eq 0 ]] || { echo "ROOT_REQUIRED"; exit 1; }
for file in "$RUST_ENV" "$NEXT_ENV" "$BILLING_ENV" "$PASSPHRASE"; do
  [[ -f "$file" && ! -L "$file" && -s "$file" && "$(stat -c '%a' "$file")" == "600" ]] || { echo "COMMERCE_KEY_BACKUP_INPUT_UNSAFE"; exit 1; }
done
for cmd in tar gpg sha256sum; do command -v "$cmd" >/dev/null; done
mkdir -p "$OUT"
chmod 0700 "$OUT"
DATE="$(date -u +%Y%m%dT%H%M%SZ)"
BASE="socthink-commerce-keys-$DATE.tar.gpg"
PARTIAL="$OUT/.$BASE.partial"
FINAL="$OUT/$BASE"
TMP="$(mktemp -d)"
chmod 0700 "$TMP"
cleanup() { rm -f -- "$PARTIAL"; rm -rf -- "$TMP"; }
trap cleanup EXIT
tar -C /etc -cf - socthink-commerce-rust.env socthink-math-commerce.env socthink-math-billing.env \
  | gpg --batch --quiet --yes --no-tty --pinentry-mode loopback \
      --passphrase-file "$PASSPHRASE" --symmetric --cipher-algo AES256 \
      --compress-algo none --output "$PARTIAL"
[[ -s "$PARTIAL" ]]
gpg --batch --quiet --yes --no-tty --pinentry-mode loopback \
  --passphrase-file "$PASSPHRASE" --decrypt "$PARTIAL" \
  | tar -xf - -C "$TMP"
cmp -s "$RUST_ENV" "$TMP/socthink-commerce-rust.env"
cmp -s "$NEXT_ENV" "$TMP/socthink-math-commerce.env"
cmp -s "$BILLING_ENV" "$TMP/socthink-math-billing.env"
mv -f -- "$PARTIAL" "$FINAL"
chmod 0600 "$FINAL"
sha256sum "$FINAL" > "$FINAL.sha256"
chmod 0600 "$FINAL.sha256"
ARCHIVE_SHA="$(sha256sum "$FINAL" | cut -d' ' -f1)"
ARCHIVE_BYTES="$(stat -c %s "$FINAL")"
cat > "$OUT/$BASE.receipt.json" <<EOF_RECEIPT
{
  "schemaVersion": 1,
  "status": "PASS",
  "archive": "$BASE",
  "archiveSha256": "$ARCHIVE_SHA",
  "sizeBytes": $ARCHIVE_BYTES,
  "restoreVerified": true,
  "scope": ["socthink-commerce-rust.env", "socthink-math-commerce.env", "socthink-math-billing.env"],
  "offHostReplica": "PENDING",
  "createdAtUtc": "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
}
EOF_RECEIPT
chmod 0600 "$OUT/$BASE.receipt.json"
echo "COMMERCE_KEYS_BACKUP=PASS RESTORE=PASS OFF_HOST=PENDING bytes=$ARCHIVE_BYTES"
