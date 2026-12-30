from pathlib import Path

pull = Path("ops/backup/pull_offsite_commerce_encrypted.sh").read_text()
restore = Path("ops/backup/verify_offsite_commerce_restore_tpm.sh").read_text()
service = Path("ops/backup/socthink-offsite-backup-pull.service").read_text()
installer = Path("ops/backup/install_offsite_pull.sh").read_text()
key_backup = Path("ops/payment/backup_commerce_keys.sh").read_text()
general_pull = Path("ops/backup/pull_offsite_encrypted.sh").read_text()

assert "/var/backups/socthink-math/commerce-keys" in pull
assert "/var/backups/socthink-billing" in pull
assert "key_transfer=NONE" not in pull
assert "encrypted_only=YES" in pull
assert "archiveSha256" in pull and "isolatedRestore" in pull
assert "socthink-math-billing.env" in pull
assert "systemd-creds decrypt" in restore
assert "pg_restore --list" in restore
assert "commerce_activation_codes" in restore
assert "/dev/shm" in restore and "values=withheld" in restore
assert "pull_offsite_commerce_encrypted.sh" in service
assert "pull_offsite_commerce_encrypted.sh" in installer
assert "verify_offsite_commerce_restore_tpm.sh" in installer
assert "socthink-math-billing.env" in key_backup
assert "sort -r | head -1" in general_pull
print("OFFSITE_COMMERCE_BACKUP_CONTRACT=PASS")
