#!/usr/bin/env bash
# Offline recovery drill for the Commerce DB dump and key ring.
# Requires a separately TPM-sealed backup passphrase; plaintext exists only in
# process-substitution FDs and extracted key files exist only on tmpfs.
set -Eeuo pipefail
umask 077
OUT="${SOCTHINK_OFFSITE_DIR:-/mnt/disk1/master_data/secure/socthink-backups}/commerce"
CRED="${SOCTHINK_TPM_RECOVERY_CREDENTIAL:-/mnt/disk1/master_data/secure/socthink-backups/recovery/backup-passphrase.tpm.cred}"
NAME="socthink-production-backup-recovery-20261010"
RAM="/dev/shm"
[[ -d "$OUT/keys" && -d "$OUT/billing" && -f "$CRED" && ! -L "$CRED" ]] || {
  echo "COMMERCE_RESTORE_DRILL=BLOCKED reason=offsite_replica_or_tpm_credential_missing" >&2; exit 2;
}
[[ "$(stat -c '%a' "$CRED")" == 600 ]] || { echo "COMMERCE_RESTORE_DRILL=BLOCKED reason=unsafe_tpm_credential_mode" >&2; exit 2; }
[[ "$(findmnt -T "$RAM" -n -o FSTYPE)" == tmpfs ]] || { echo "COMMERCE_RESTORE_DRILL=BLOCKED reason=tmpfs_required" >&2; exit 2; }
for tool in systemd-creds gpg pg_restore tar python3; do command -v "$tool" >/dev/null || { echo "COMMERCE_RESTORE_DRILL=BLOCKED reason=missing_$tool" >&2; exit 2; }; done
KEY_RECEIPT="$(find "$OUT/keys" -maxdepth 1 -type f -name 'socthink-commerce-keys-*.tar.gpg.receipt.json' -printf '%f\\n' | sort -r | head -1)"
DB_RECEIPT="$(find "$OUT/billing" -maxdepth 1 -type f -name 'billing-*.dump.gpg.receipt.json' -printf '%f\\n' | sort -r | head -1)"
[[ -n "$KEY_RECEIPT" && -n "$DB_RECEIPT" ]] || { echo "COMMERCE_RESTORE_DRILL=BLOCKED reason=verified_receipts_missing" >&2; exit 2; }
KEY_ARCHIVE="${KEY_RECEIPT%.receipt.json}"
DB_ARCHIVE="${DB_RECEIPT%.receipt.json}"
python3 - "$OUT/keys" "$KEY_ARCHIVE" keys <<'PY'
import hashlib,json,sys
from pathlib import Path
root=Path(sys.argv[1]); name=sys.argv[2]; a=root/name; r=json.loads((root/(name+".receipt.json")).read_text())
assert a.is_file() and not a.is_symlink() and r.get("status")=="PASS" and r.get("restoreVerified") is True
assert r.get("archive")==name and r.get("archiveSha256")==hashlib.sha256(a.read_bytes()).hexdigest()
assert r.get("sizeBytes")==a.stat().st_size
assert set(r.get("scope",[]))=={"socthink-commerce-rust.env","socthink-math-commerce.env","socthink-math-billing.env"}
PY
python3 - "$OUT/billing" "$DB_ARCHIVE" <<'PY'
import hashlib,json,sys
from pathlib import Path
root=Path(sys.argv[1]); name=sys.argv[2]; a=root/name; r=json.loads((root/(name+".receipt.json")).read_text())
assert a.is_file() and not a.is_symlink() and r.get("result")=="PASS" and r.get("isolatedRestore")=="PASS"
assert r.get("archive")==name and r.get("encryptedBytes")==a.stat().st_size
assert (root/(name+".sha256")).read_text().split()[0]==hashlib.sha256(a.read_bytes()).hexdigest()
PY
AVAILABLE="$(df -Pk "$RAM" | awk 'NR==2{print $4}')"
(( AVAILABLE > 100000 )) || { echo "COMMERCE_RESTORE_DRILL=BLOCKED reason=insufficient_tmpfs" >&2; exit 2; }
TMP="$(mktemp -d "$RAM/socthink-commerce-restore.XXXXXXXX")"
trap 'rm -rf -- "$TMP"' EXIT
# The PostgreSQL custom archive must be decryptable and enumerate the voucher
# tables. The source receipt separately proves a full isolated DB restore.
gpg --batch --quiet --yes --no-tty --pinentry-mode loopback \
  --passphrase-file <(systemd-creds decrypt --name="$NAME" "$CRED" -) \
  --decrypt "$OUT/billing/$DB_ARCHIVE" | pg_restore --list > "$TMP/billing.list"
grep -q 'commerce_activation_codes' "$TMP/billing.list"
grep -q 'commerce_activation_batches' "$TMP/billing.list"
# Decrypt the key ring only into tmpfs; compare its internal scope and shape.
gpg --batch --quiet --yes --no-tty --pinentry-mode loopback \
  --passphrase-file <(systemd-creds decrypt --name="$NAME" "$CRED" -) \
  --decrypt "$OUT/keys/$KEY_ARCHIVE" | tar -xf - -C "$TMP"
python3 - "$TMP" <<'PY'
import re,sys
from pathlib import Path
root=Path(sys.argv[1])
expected={
 "socthink-commerce-rust.env":{
  "SOCTHINK_COMMERCE_INTERNAL_HMAC_KEY":64,
  "SOCTHINK_ACTIVATION_ENCRYPTION_KEY_V1":64,
  "SOCTHINK_ACTIVATION_LOOKUP_KEY_V1":64,
 },
 "socthink-math-commerce.env":{
  "SOCTHINK_COMMERCE_INTERNAL_HMAC_KEY":64,
  "SOCTHINK_RUST_COMMERCE_INTERNAL_URL":None,
 },
 "socthink-math-billing.env":{
  "SOCTHINK_BILLING_DATABASE_URL":None,
 },
}
for filename,keys in expected.items():
 p=root/filename
 assert p.is_file() and not p.is_symlink()
 values={}
 for line in p.read_text().splitlines():
  if "=" in line:
   k,v=line.split("=",1); values[k]=v
 for key,length in keys.items():
  value=values.get(key,"").strip()
  assert value
  if length is not None: assert re.fullmatch(r"[a-fA-F0-9]{64}",value)
assert (root/"socthink-commerce-rust.env").stat().st_size>500
print("COMMERCE_KEY_RING_RESTORE=PASS files=3 secrets=present values=withheld")
PY
echo "COMMERCE_OFFSITE_RESTORE_DRILL=PASS billing_archive=DECRYPTABLE commerce_tables=VERIFIED key_ring=RESTORED_IN_TMPFS"
