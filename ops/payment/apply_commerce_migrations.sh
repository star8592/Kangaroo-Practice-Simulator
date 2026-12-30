#!/usr/bin/env bash
# Apply commerce migrations 021-024 to the dedicated production billing database.
# Requires a fresh encrypted backup plus isolated restore verification first.
set -Eeuo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
BILLING_ENV=/etc/socthink-math-billing.env

check() {
  [[ $EUID -eq 0 ]] || { echo "ROOT_REQUIRED"; return 1; }
  [[ -f "$BILLING_ENV" ]] || { echo "BILLING_ENV_MISSING"; return 1; }
  [[ "$(stat -c '%a' "$BILLING_ENV")" == "600" ]] || { echo "BILLING_ENV_MODE_MUST_BE_0600"; return 1; }
  command -v runuser >/dev/null || { echo "RUNUSER_REQUIRED"; return 1; }
  for migration in 021_commerce_activation_codes.sql 022_activation_order_evidence.sql 023_admin_test_activation_codes.sql 024_gift_activation_codes.sql; do
    [[ -f "$ROOT/ops/db/$migration" ]] || { echo "MIGRATION_FILE_MISSING=$migration"; return 1; }
  done
  systemctl is-active --quiet postgresql || { echo "POSTGRES_NOT_ACTIVE"; return 1; }
  set -a
  . "$BILLING_ENV"
  set +a
  base_state="$(psql "$SOCTHINK_BILLING_DATABASE_URL" -X -A -t -c "SELECT (to_regclass('public.commerce_activation_batches') IS NOT NULL)::text || '|' || (to_regclass('public.commerce_activation_codes') IS NOT NULL)::text || '|' || (EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='commerce_activation_batches' AND column_name='external_order_id'))::text || '|' || (EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='commerce_activation_batches' AND column_name='payment_evidence'))::text")"
  test_state="$(psql "$SOCTHINK_BILLING_DATABASE_URL" -X -A -t -c "SELECT (to_regclass('public.commerce_activation_test_codes') IS NOT NULL)::text || '|' || (to_regclass('public.billing_test_item_entitlements') IS NOT NULL)::text")"
  gift_state="$(psql "$SOCTHINK_BILLING_DATABASE_URL" -X -A -t -c "SELECT (to_regclass('public.commerce_activation_gift_codes') IS NOT NULL)::text || '|' || (to_regclass('public.billing_gift_item_entitlements') IS NOT NULL)::text")"
  unset SOCTHINK_BILLING_DATABASE_URL
  case "$gift_state" in
    "false|false"|"true|true") ;;
    *) echo "PARTIAL_GIFT_COMMERCE_SCHEMA_REQUIRES_OPERATOR_RECONCILIATION"; return 1 ;;
  esac
  case "$test_state" in
    "false|false"|"true|true") ;;
    *) echo "PARTIAL_TEST_COMMERCE_SCHEMA_REQUIRES_OPERATOR_RECONCILIATION"; return 1 ;;
  esac
  if [[ "$base_state" == "true|true|true|true" && "$test_state" == "true|true" && "$gift_state" == "true|true" ]]; then
    echo "COMMERCE_MIGRATIONS_ALREADY_PRESENT"
    return 2
  fi
  case "$base_state" in
    "false|false|false|false"|"true|true|false|false"|"true|true|true|false"|"true|true|false|true"|"true|true|true|true") ;;
    *) echo "PARTIAL_COMMERCE_SCHEMA_REQUIRES_OPERATOR_RECONCILIATION"; return 1 ;;
  esac
  [[ "$test_state" == "false|false" || "$test_state" == "true|true" ]] || { echo "TEST_SCHEMA_PARTIAL"; return 1; }
  [[ "$gift_state" == "false|false" || "$gift_state" == "true|true" ]] || { echo "GIFT_SCHEMA_PARTIAL"; return 1; }
  echo "COMMERCE_MIGRATION_PREFLIGHT=PASS"
}

if [[ $# -eq 1 && "$1" == "--check" ]]; then check; exit; fi
if [[ $# -ne 2 || "$1" != "--apply" || "$2" != "APPLY_SOCTHINK_COMMERCE_MIGRATIONS" ]]; then
  echo "USAGE: sudo bash $0 --check | --apply APPLY_SOCTHINK_COMMERCE_MIGRATIONS" >&2
  exit 2
fi
check

# A new encrypted dump is not enough: the established service also restores
# it into an isolated database and validates all current tables before success.
systemctl start socthink-billing-backup.service
[[ "$(systemctl show socthink-billing-backup.service -p Result --value)" == "success" ]] || { echo "FRESH_BACKUP_FAILED"; exit 1; }
journalctl -u socthink-billing-backup.service --since "-10 minutes" --no-pager | grep -F 'BILLING_BACKUP=PASS ISOLATED_RESTORE=PASS' >/dev/null || { echo "BACKUP_RESTORE_EVIDENCE_MISSING"; exit 1; }

set -a
. "$BILLING_ENV"
set +a
BILLING_DB_NAME="$(psql "$SOCTHINK_BILLING_DATABASE_URL" -X -A -t -c "SELECT current_database()")"
[[ "$BILLING_DB_NAME" =~ ^[A-Za-z0-9_]+$ ]] || { echo "INVALID_BILLING_DATABASE_NAME"; exit 1; }
unset SOCTHINK_BILLING_DATABASE_URL
# The service role intentionally has no CREATE privilege on public. Execute
# schema migrations as the PostgreSQL database owner without widening it.
runuser -u postgres -- psql -d "$BILLING_DB_NAME" -X -v ON_ERROR_STOP=1 -f "$ROOT/ops/db/021_commerce_activation_codes.sql" >/dev/null
runuser -u postgres -- psql -d "$BILLING_DB_NAME" -X -v ON_ERROR_STOP=1 -f "$ROOT/ops/db/022_activation_order_evidence.sql" >/dev/null
runuser -u postgres -- psql -d "$BILLING_DB_NAME" -X -v ON_ERROR_STOP=1 -f "$ROOT/ops/db/023_admin_test_activation_codes.sql" >/dev/null
runuser -u postgres -- psql -d "$BILLING_DB_NAME" -X -v ON_ERROR_STOP=1 -f "$ROOT/ops/db/024_gift_activation_codes.sql" >/dev/null
set -a
. "$BILLING_ENV"
set +a
verified="$(psql "$SOCTHINK_BILLING_DATABASE_URL" -X -A -t -c "SELECT (to_regclass('public.commerce_activation_batches') IS NOT NULL AND to_regclass('public.commerce_activation_codes') IS NOT NULL AND to_regclass('public.commerce_activation_test_codes') IS NOT NULL AND to_regclass('public.billing_test_item_entitlements') IS NOT NULL AND to_regclass('public.commerce_activation_gift_codes') IS NOT NULL AND to_regclass('public.billing_gift_item_entitlements') IS NOT NULL AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='commerce_activation_batches' AND column_name='external_order_id') AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='commerce_activation_batches' AND column_name='payment_evidence') AND has_table_privilege('socthink_billing','public.commerce_activation_codes','SELECT') AND has_table_privilege('socthink_billing','public.commerce_activation_codes','INSERT') AND has_table_privilege('socthink_billing','public.commerce_activation_test_codes','SELECT') AND has_table_privilege('socthink_billing','public.commerce_activation_test_codes','INSERT') AND has_table_privilege('socthink_billing','public.commerce_activation_test_codes','UPDATE') AND has_table_privilege('socthink_billing','public.billing_test_item_entitlements','SELECT') AND has_table_privilege('socthink_billing','public.billing_test_item_entitlements','INSERT') AND has_table_privilege('socthink_billing','public.billing_test_item_entitlements','UPDATE') AND has_table_privilege('socthink_billing','public.commerce_activation_gift_codes','SELECT') AND has_table_privilege('socthink_billing','public.commerce_activation_gift_codes','INSERT') AND has_table_privilege('socthink_billing','public.commerce_activation_gift_codes','UPDATE') AND has_table_privilege('socthink_billing','public.billing_gift_item_entitlements','SELECT') AND has_table_privilege('socthink_billing','public.billing_gift_item_entitlements','INSERT') AND has_table_privilege('socthink_billing','public.billing_gift_item_entitlements','UPDATE'))::text")"
unset SOCTHINK_BILLING_DATABASE_URL
[[ "$verified" == "true" ]] || { echo "COMMERCE_MIGRATION_POSTCHECK_FAILED"; exit 1; }
echo "COMMERCE_MIGRATIONS_021_024=PASS"
echo "MIGRATION_EXECUTOR=postgres"
echo "FRESH_ENCRYPTED_BACKUP_AND_ISOLATED_RESTORE=PASS"
echo "SKU_SEED=NOT_APPLIED"
echo "ACTIVATION_FLAGS=UNCHANGED"
