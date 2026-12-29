#!/usr/bin/env bash
# Safely pause new Wuhan 2027 purchases without changing global item access
# or revoking any already-granted entitlement. Refuses while an order is pending.
set -Eeuo pipefail
ENV=/etc/socthink-math-commerce.env
DB=socthink_billing_prod
APP_URL=http://127.0.0.1:3000/api/release
EXAM_URL='https://socthink.cn/english/pronunciation/app/exam-simulator?paper=wuhan-2027'
BUY_URL=https://socthink.cn/assessments/english-speaking/wuhan-buyout

check() {
  [[ $EUID -eq 0 ]] || { echo ROOT_REQUIRED; return 1; }
  [[ -f "$ENV" && "$(stat -c '%a' "$ENV")" == 600 ]] || { echo COMMERCE_ENV_MISSING_OR_UNSAFE; return 1; }
  [[ ! -f /etc/systemd/system/socthink-math.service.d/98-wuhan-exam-buyout.conf ]] || { echo LEGACY_WUHAN_DROPIN_PRESENT; return 1; }
  pending="$(runuser -u postgres -- psql -d "$DB" -X -A -t -c "SELECT count(*) FROM billing_orders WHERE product_id='wuhan_2027_speaking_buyout_v1' AND provider='wechat_native' AND state='pending'")"
  [[ "$pending" == "0" ]] || { echo "PENDING_ORDERS_PRESENT count=$pending"; return 1; }
  echo WUHAN_ROLLBACK_PREFLIGHT=PASS
}

if [[ $# -eq 1 && "$1" == --check ]]; then check; exit; fi
if [[ $# -ne 2 || "$1" != --apply || "$2" != DISABLE_WUHAN_BUYOUT ]]; then
  echo "USAGE: sudo bash $0 --check | --apply DISABLE_WUHAN_BUYOUT" >&2
  exit 2
fi
check
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BACKUP="$ENV.pre-wuhan-rollback-$STAMP"
cp -a "$ENV" "$BACKUP"
rollback() {
  rc=$?
  trap - ERR
  cp -a "$BACKUP" "$ENV"
  chmod 0600 "$ENV"
  runuser -u postgres -- psql -d "$DB" -X -v ON_ERROR_STOP=1 -c "UPDATE billing_products SET enabled=true WHERE id='wuhan_2027_speaking_buyout_v1'" >/dev/null || true
  systemctl restart socthink-math.service || true
  echo "WUHAN_ROLLBACK_FAILED_RESTORED_ENABLED_STATE exit=$rc" >&2
  exit "$rc"
}
trap rollback ERR
python3 - "$ENV" <<'PY'
from pathlib import Path
import sys
p=Path(sys.argv[1])
lines=p.read_text().splitlines()
key='SOCTHINK_WUHAN_EXAM_DELIVERY_ENFORCED='
found=False
out=[]
for line in lines:
    if line.startswith(key):
        out.append(key+'0')
        found=True
    else:
        out.append(line)
if not found:
    out.append(key+'0')
p.write_text('\n'.join(out)+'\n')
PY
chmod 0600 "$ENV"
runuser -u postgres -- psql -d "$DB" -X -v ON_ERROR_STOP=1 -c "UPDATE billing_products SET enabled=false WHERE id='wuhan_2027_speaking_buyout_v1'" >/dev/null
systemctl restart socthink-math.service
READY=0
for attempt in $(seq 1 30); do
  if systemctl is-active --quiet socthink-math.service && curl -fsS --max-time 3 "$APP_URL" >/dev/null 2>&1; then READY=1; break; fi
  sleep 1
done
[[ "$READY" == 1 ]]
GUARD="$(curl -sS --max-time 5 -o /dev/null -w '%{http_code}' -H 'X-Socthink-Exam-Original-Uri: /english/pronunciation/app/exam-simulator?paper=wuhan-2027' https://socthink.cn/api/platform/billing/me)"
[[ "$GUARD" == 204 ]]
APP="$(curl -sS --max-time 5 -o /dev/null -w '%{http_code}' "$EXAM_URL")"
BUY="$(curl -sS --max-time 5 -o /tmp/wuhan-buyout-paused.html -w '%{http_code}' "$BUY_URL")"
[[ "$APP" == 200 && "$BUY" == 200 ]]
grep -q '暂未开放购买' /tmp/wuhan-buyout-paused.html
trap - ERR
echo WUHAN_BUYOUT_PAUSED=PASS
 echo "EXAM_PREVIEW_HTTP=$APP BUYOUT_HTTP=$BUY"
 echo "GLOBAL_ITEM_ACCESS=UNCHANGED"
 echo "EXISTING_ENTITLEMENTS=UNCHANGED"
 echo "ENV_BACKUP=$BACKUP"
