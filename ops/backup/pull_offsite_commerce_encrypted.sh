#!/usr/bin/env bash
# Pull encrypted commerce database/key backups to the separate Z890 data volume.
# Never transfers the production backup passphrase or decrypts secrets.
set -Eeuo pipefail
umask 077
OUT="${SOCTHINK_OFFSITE_DIR:-/mnt/disk1/master_data/secure/socthink-backups}/commerce"
REMOTE="root@socthink.cn"
KEY_SOURCE="/var/backups/socthink-math/commerce-keys"
DB_SOURCE="/var/backups/socthink-billing"
[[ "$OUT" == /* && ! -L "$OUT" ]] || { echo "COMMERCE_OFFSITE=BLOCKED reason=bad_destination" >&2; exit 2; }
mkdir -p "$OUT/keys" "$OUT/billing"
chmod 0700 "$OUT" "$OUT/keys" "$OUT/billing"
[[ "$(findmnt -T "$OUT" -n -o TARGET)" != "/" ]] || { echo "COMMERCE_OFFSITE=BLOCKED reason=separate_data_volume_required" >&2; exit 2; }
for tool in ssh rsync python3 sha256sum flock; do command -v "$tool" >/dev/null || { echo "COMMERCE_OFFSITE=BLOCKED reason=missing_$tool" >&2; exit 2; }; done
exec 9>"$OUT/.pull.lock"
flock -n 9 || { echo "COMMERCE_OFFSITE=BLOCKED reason=already_running" >&2; exit 3; }
SSH=(ssh -F /dev/null -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=10 -o ServerAliveInterval=40)
KEY_RECEIPTS="$("${SSH[@]}" "$REMOTE" "find '$KEY_SOURCE' -maxdepth 1 -type f -name 'socthink-commerce-keys-*.tar.gpg.receipt.json' -printf '%f\\n' | sort | tail -1")"
DB_RECEIPTS="$("${SSH[@]}" "$REMOTE" "find '$DB_SOURCE' -maxdepth 1 -type f -name 'billing-*.dump.gpg.receipt.json' -printf '%f\\n' | sort")"
[[ -n "$KEY_RECEIPTS" && -n "$DB_RECEIPTS" ]] || { echo "COMMERCE_OFFSITE=BLOCKED reason=source_receipts_missing" >&2; exit 1; }
copy_group() {
  local source="$1" destination="$2" receipts="$3" kind="$4"
  local copied=0 skipped=0 staging receipt archive suffix
  while IFS= read -r receipt; do
    [[ -n "$receipt" ]] || continue
    case "$kind" in
      keys) [[ "$receipt" =~ ^socthink-commerce-keys-[0-9]{8}T[0-9]{6}Z\.tar\.gpg\.receipt\.json$ ]] || { echo "COMMERCE_OFFSITE=BLOCKED reason=bad_key_receipt_name" >&2; return 1; };;
      billing) [[ "$receipt" =~ ^billing-[0-9]{8}T[0-9]{6}Z-[0-9]+\.dump\.gpg\.receipt\.json$ ]] || { echo "COMMERCE_OFFSITE=BLOCKED reason=bad_billing_receipt_name" >&2; return 1; };;
    esac
    archive="${receipt%.receipt.json}"
    if [[ -f "$destination/$receipt" ]]; then
      python3 - "$destination" "$archive" "$kind" <<'PY' >/dev/null || { echo "COMMERCE_OFFSITE=FAIL reason=existing_replica_corrupt" >&2; return 1; }
import hashlib,json,sys
from pathlib import Path
root=Path(sys.argv[1]); name=sys.argv[2]; kind=sys.argv[3]
a=root/name; r=json.loads((root/(name+".receipt.json")).read_text())
assert a.is_file() and not a.is_symlink()
assert r.get("archive")==name
digest=hashlib.sha256(a.read_bytes()).hexdigest()
if kind=="keys":
 assert r.get("status")=="PASS" and r.get("restoreVerified") is True
 assert r.get("archiveSha256")==digest and r.get("sizeBytes")==a.stat().st_size
 assert (root/(name+".sha256")).is_file()
else:
 assert r.get("result")=="PASS" and r.get("isolatedRestore")=="PASS"
 assert r.get("encryptedBytes")==a.stat().st_size
 text=(root/(name+".sha256")).read_text().strip()
 assert text.split()[0]==digest
PY
      skipped=$((skipped+1)); continue
    fi
    staging="$(mktemp -d "$destination/.incoming.XXXXXXXX")"
    if [[ "$kind" == "keys" ]]; then
      for suffix in "" ".receipt.json"; do
        rsync --archive --delay-updates --chmod=F600 --timeout=900 --bwlimit=16384 --protect-args \
          -e "ssh -F /dev/null -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=10 -o ServerAliveInterval=40" \
          -- "$REMOTE:$source/$archive$suffix" "$staging/" || { rm -rf "$staging"; echo "COMMERCE_OFFSITE=FAIL reason=rsync_failed" >&2; return 1; }
      done
    else
      for suffix in "" ".sha256" ".receipt.json"; do
        rsync --archive --delay-updates --chmod=F600 --timeout=900 --bwlimit=16384 --protect-args \
          -e "ssh -F /dev/null -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=10 -o ServerAliveInterval=40" \
          -- "$REMOTE:$source/$archive$suffix" "$staging/" || { rm -rf "$staging"; echo "COMMERCE_OFFSITE=FAIL reason=rsync_failed" >&2; return 1; }
      done
    fi
    python3 - "$staging" "$archive" "$kind" <<'PY'
import hashlib,json,sys
from pathlib import Path
root=Path(sys.argv[1]); name=sys.argv[2]; kind=sys.argv[3]
a=root/name; r=json.loads((root/(name+".receipt.json")).read_text())
assert a.is_file() and not a.is_symlink() and r.get("archive")==name
digest=hashlib.sha256(a.read_bytes()).hexdigest()
if kind=="keys":
 assert r.get("status")=="PASS" and r.get("restoreVerified") is True
 assert r.get("archiveSha256")==digest and r.get("sizeBytes")==a.stat().st_size
 (root/(name+".sha256")).write_text(digest+"  "+name+"\n")
 if r.get("scope"):
  assert set(r.get("scope",[]))=={"socthink-commerce-rust.env","socthink-math-commerce.env","socthink-math-billing.env"}
else:
 assert r.get("result")=="PASS" and r.get("isolatedRestore")=="PASS"
 assert r.get("encryptedBytes")==a.stat().st_size
 text=(root/(name+".sha256")).read_text().strip()
 assert text.split()[0]==digest
PY
    mv -- "$staging/$archive" "$destination/$archive"
    mv -- "$staging/$archive.sha256" "$destination/$archive.sha256"
    mv -- "$staging/$receipt" "$destination/$receipt"
    chmod 0600 "$destination/$archive" "$destination/$archive.sha256" "$destination/$receipt"
    rmdir "$staging"
    copied=$((copied+1))
  done <<< "$receipts"
  echo "$kind copied=$copied previously_verified=$skipped"
}
copy_group "$KEY_SOURCE" "$OUT/keys" "$KEY_RECEIPTS" keys
copy_group "$DB_SOURCE" "$OUT/billing" "$DB_RECEIPTS" billing
echo "COMMERCE_OFFSITE=PASS encrypted_only=YES plaintext_transfer=NO"
