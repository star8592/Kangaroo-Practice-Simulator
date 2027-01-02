from pathlib import Path

unit = Path("ops/systemd/socthink-commerce.service").read_text()
installer = Path("ops/payment/install_commerce_runtime.sh").read_text()
rust = Path("backend/socthink-core/src/commerce_api.rs").read_text()
proxy = Path("src/lib/commerce-rust-proxy.ts").read_text()
migration = Path("ops/payment/apply_commerce_migrations.sh").read_text()
publisher = Path("ops/payment/publish_rust_commerce_binaries.sh").read_text()
key_backup = Path("ops/payment/backup_commerce_keys.sh").read_text()

assert "SOCTHINK_RUST_BIND=127.0.0.1:37872" in unit
assert "SOCTHINK_COMMERCE_REQUIRED=1" in unit
assert "EnvironmentFile=/etc/socthink-math-billing.env" in unit
assert "EnvironmentFile=/etc/socthink-commerce-rust.env" in unit
assert "ProtectSystem=strict" in unit and "NoNewPrivileges=true" in unit
assert "MemoryDenyWriteExecute=true" in unit and "ProtectKernelTunables=true" in unit
assert "WorkingDirectory=/" in unit
assert "ExecStart=/opt/socthink-catalog/current/socthink-commerce-api" in unit
assert "0.0.0.0" not in unit and "[::]" not in unit

for flag in (
    "SOCTHINK_ACTIVATION_ISSUANCE_ENABLED=0",
    "SOCTHINK_ACTIVATION_REDEMPTION_ENABLED=0",
    "SOCTHINK_ACTIVATION_REVOCATION_ENABLED=0",
    "SOCTHINK_ACTIVATION_TEST_ENABLED=0",
    "SOCTHINK_ACTIVATION_GIFT_ENABLED=0",
):
    assert flag in installer, flag
assert "openssl rand -hex 32" in installer
assert "chmod 0600" in installer
assert "INSTALL_SOCTHINK_COMMERCE_RUNTIME" in installer
assert "COMMERCE_RUNTIME_ROLLED_BACK" in installer
assert "SOCTHINK_RELEASE_ROOT" in installer and "NEXT_READY=0" in installer
assert "systemctl disable --now socthink-commerce.service" in installer
assert "SOCTHINK_COMMERCE_REQUIRED" in rust
assert "return Err(reason.into())" in rust
assert "127.0.0.1" in proxy and "37872" in installer
assert "APPLY_SOCTHINK_COMMERCE_MIGRATIONS" in migration
assert "BILLING_BACKUP=PASS ISOLATED_RESTORE=PASS" in migration
assert "SKU_SEED=NOT_APPLIED" in migration
assert "COMMERCE_MIGRATIONS_021_024=PASS" in migration
assert "024_gift_activation_codes.sql" in migration
assert "commerce_activation_gift_codes" in migration
assert "billing_gift_item_entitlements" in migration
assert "023_admin_test_activation_codes.sql" in migration
assert "commerce_activation_test_codes" in migration
assert "billing_test_item_entitlements" in migration
assert 'runuser -u postgres -- psql -d "$BILLING_DB_NAME"' in migration
assert "MIGRATION_EXECUTOR=postgres" in migration
assert "COMMERCE_SCHEMA_021_024_NOT_READY" in installer
assert "commerce_activation_test_codes" in installer and "billing_test_item_entitlements" in installer
assert "rollback RUST_CATALOG_HEALTH_FAILED" in publisher
assert "rollback RUST_COMMERCE_HEALTH_FAILED" in publisher
assert "systemctl restart socthink-commerce.service" in publisher
assert "ROLLBACK_HEALTH_FAILED_OPERATOR_REQUIRED" in publisher
assert "socthink-commerce-api" in publisher and "sha256sum -c" in publisher
assert "COMMERCE_KEYS_BACKUP=PASS RESTORE=PASS" in key_backup
assert "offHostReplica" in key_backup and "NOT_CONFIGURED" in key_backup
assert 'backup_commerce_keys.sh' in installer
assert "socthink-commerce-api" in unit
assert "/internal/commerce/healthz" in installer
assert "COMMERCE_SCHEMA_021_024_NOT_READY" in installer
assert "commerce_activation_batches" in installer and "payment_evidence" in installer
print("COMMERCE_RUNTIME_INSTALL_CONTRACT=PASS")
