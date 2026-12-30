#!/usr/bin/env bash
# Install an isolated loopback Rust Commerce process and disabled-by-default
# Next.js proxy configuration. Does not migrate DB, seed products, or enable sales.
set -Eeuo pipefail
ROOT="${SOCTHINK_RELEASE_ROOT:-$(cd "$(dirname "$0")/../.." && pwd)}"
BILLING_ENV=/etc/socthink-math-billing.env
RUST_ENV=/etc/socthink-commerce-rust.env
NEXT_ENV=/etc/socthink-math-commerce.env
UNIT=/etc/systemd/system/socthink-commerce.service
DROPIN_DIR=/etc/systemd/system/socthink-math.service.d
DROPIN=$DROPIN_DIR/50-commerce.conf

check() {
  [[ $EUID -eq 0 ]] || { echo "ROOT_REQUIRED"; return 1; }
  [[ -f "$BILLING_ENV" ]] || { echo "BILLING_ENV_MISSING"; return 1; }
  [[ -x /opt/socthink-catalog/current/socthink-commerce-api ]] || { echo "COMMERCE_RUST_BINARY_MISSING"; return 1; }
  [[ ! -e "$RUST_ENV" && ! -e "$NEXT_ENV" && ! -e "$UNIT" && ! -e "$DROPIN" ]] || { echo "EXISTING_COMMERCE_RUNTIME_REQUIRES_OPERATOR_RECONCILIATION"; return 1; }
  ! ss -lnt | grep -qE '127\.0\.0\.1:37872[[:space:]]' || { echo "COMMERCE_PORT_ALREADY_IN_USE"; return 1; }
  command -v openssl >/dev/null
  command -v systemctl >/dev/null
  systemctl is-active --quiet postgresql || { echo "POSTGRES_NOT_ACTIVE"; return 1; }
  [[ "$(stat -c '%a' "$BILLING_ENV")" == "600" ]] || { echo "BILLING_ENV_MODE_MUST_BE_0600"; return 1; }
  [[ -s /etc/socthink/backup-passphrase && "$(stat -c '%a' /etc/socthink/backup-passphrase)" == "600" ]] || { echo "BACKUP_PASSPHRASE_MISSING_OR_UNSAFE"; return 1; }
  command -v gpg >/dev/null
  command -v tar >/dev/null
  set -a
  . "$BILLING_ENV"
  set +a
  schema_ready="$(psql "$SOCTHINK_BILLING_DATABASE_URL" -X -A -t -c "SELECT to_regclass('public.billing_products') IS NOT NULL AND to_regclass('public.billing_item_entitlements') IS NOT NULL AND to_regclass('public.commerce_activation_batches') IS NOT NULL AND to_regclass('public.commerce_activation_codes') IS NOT NULL AND to_regclass('public.commerce_activation_test_codes') IS NOT NULL AND to_regclass('public.billing_test_item_entitlements') IS NOT NULL AND to_regclass('public.commerce_activation_gift_codes') IS NOT NULL AND to_regclass('public.billing_gift_item_entitlements') IS NOT NULL AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='commerce_activation_batches' AND column_name='external_order_id') AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='commerce_activation_batches' AND column_name='payment_evidence')")"
  unset SOCTHINK_BILLING_DATABASE_URL
  [[ "$schema_ready" == "t" ]] || { echo "COMMERCE_SCHEMA_021_024_NOT_READY"; return 1; }
  echo "COMMERCE_RUNTIME_PREFLIGHT=PASS"
}

if [[ $# -eq 1 && "$1" == "--check" ]]; then check; exit; fi
if [[ $# -ne 2 || "$1" != "--apply" || "$2" != "INSTALL_SOCTHINK_COMMERCE_RUNTIME" ]]; then
  echo "USAGE: sudo bash $0 --check | --apply INSTALL_SOCTHINK_COMMERCE_RUNTIME" >&2
  exit 2
fi
check
created_user=0
if ! id socthink-commerce >/dev/null 2>&1; then
  useradd --system --no-create-home --shell /usr/sbin/nologin --user-group socthink-commerce
  created_user=1
fi

rollback() {
  rc=$?
  trap - ERR
  set +e
  systemctl disable --now socthink-commerce.service >/dev/null 2>&1
  rm -f -- "$DROPIN" "$UNIT" "$RUST_ENV" "$NEXT_ENV"
  systemctl daemon-reload
  systemctl restart socthink-math.service
  if [[ "$created_user" == "1" ]]; then userdel socthink-commerce >/dev/null 2>&1; fi
  echo "COMMERCE_RUNTIME_ROLLED_BACK exit=$rc" >&2
  exit "$rc"
}
trap rollback ERR

tmp_rust="$(mktemp /etc/socthink-commerce-rust.env.XXXXXX)"
tmp_next="$(mktemp /etc/socthink-math-commerce.env.XXXXXX)"
cleanup() { rm -f -- "$tmp_rust" "$tmp_next"; }
trap cleanup EXIT
umask 077
hmac="$(openssl rand -hex 32)"
{
  printf 'SOCTHINK_COMMERCE_INTERNAL_HMAC_KEY=%s\n' "$hmac"
  printf 'SOCTHINK_ACTIVATION_CURRENT_KEY_VERSION=1\n'
  for version in 1 2 3 4; do
    printf 'SOCTHINK_ACTIVATION_ENCRYPTION_KEY_V%s=%s\n' "$version" "$(openssl rand -hex 32)"
    printf 'SOCTHINK_ACTIVATION_LOOKUP_KEY_V%s=%s\n' "$version" "$(openssl rand -hex 32)"
  done
  printf 'SOCTHINK_ACTIVATION_ISSUANCE_ENABLED=0\n'
  printf 'SOCTHINK_ACTIVATION_REDEMPTION_ENABLED=0\n'
  printf 'SOCTHINK_ACTIVATION_REVOCATION_ENABLED=0\n'
  printf 'SOCTHINK_ACTIVATION_TEST_ENABLED=0
SOCTHINK_ACTIVATION_GIFT_ENABLED=0\n'
} > "$tmp_rust"
{
  printf 'SOCTHINK_COMMERCE_INTERNAL_HMAC_KEY=%s\n' "$hmac"
  printf 'SOCTHINK_RUST_COMMERCE_INTERNAL_URL=http://127.0.0.1:37872\n'
  printf 'SOCTHINK_ACTIVATION_ISSUANCE_ENABLED=0\n'
  printf 'SOCTHINK_ACTIVATION_REDEMPTION_ENABLED=0\n'
  printf 'SOCTHINK_ACTIVATION_REVOCATION_ENABLED=0\n'
  printf 'SOCTHINK_ACTIVATION_TEST_ENABLED=0
SOCTHINK_ACTIVATION_GIFT_ENABLED=0\n'
} > "$tmp_next"
unset hmac
chmod 0600 "$tmp_rust" "$tmp_next"
chown root:root "$tmp_rust" "$tmp_next"
mv -T "$tmp_rust" "$RUST_ENV"
mv -T "$tmp_next" "$NEXT_ENV"
bash "$ROOT/ops/payment/backup_commerce_keys.sh"
install -o root -g root -m 0644 "$ROOT/ops/systemd/socthink-commerce.service" "$UNIT"
install -d -o root -g root -m 0755 "$DROPIN_DIR"
cat > "$DROPIN" <<'DROPIN_EOF'
[Service]
EnvironmentFile=/etc/socthink-math-commerce.env
DROPIN_EOF
chmod 0644 "$DROPIN"
systemctl daemon-reload
systemctl enable --now socthink-commerce.service
for attempt in $(seq 1 20); do
  if curl -fsS --max-time 2 http://127.0.0.1:37872/internal/commerce/healthz >/dev/null 2>&1; then break; fi
  sleep 1
done
curl -fsS --max-time 5 http://127.0.0.1:37872/internal/commerce/healthz >/dev/null
journalctl -u socthink-commerce.service -n 40 --no-pager | grep -q 'SOCTHINK_COMMERCE_API_READY'
systemctl restart socthink-math.service
NEXT_READY=0
for attempt in $(seq 1 30); do
  if systemctl is-active --quiet socthink-math.service && curl -fsS --max-time 3 http://127.0.0.1:3000/api/release >/dev/null 2>&1; then
    NEXT_READY=1
    break
  fi
  sleep 1
done
[[ "$NEXT_READY" == "1" ]] || { echo "NEXT_HEALTH_FAILED"; false; }
echo "COMMERCE_RUNTIME_INSTALLED=YES"
echo "COMMERCE_BIND=127.0.0.1:37872"
echo "ACTIVATION_ISSUANCE=OFF REDEMPTION=OFF REVOCATION=OFF TEST=OFF"
echo "WUHAN_SALES=UNCHANGED"
