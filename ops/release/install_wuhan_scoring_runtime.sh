#!/usr/bin/env bash
set -Eeuo pipefail
if [[ ${EUID:-$(id -u)} -ne 0 ]]; then echo 'Run as root' >&2; exit 1; fi
root=/opt/socthink-wuhan-scoring
release=$root/releases/r98
cfg=/etc/socthink/wuhan-scoring
units=/etc/systemd/system
fail(){ echo "Wuhan scoring runtime preflight failed: $*" >&2; exit 1; }
source "$(dirname "$0")/wuhan-scoring-release-link.sh"
for f in "$release/wuhan_archive_api" "$release/worker.cjs" "$cfg/archive.env" "$cfg/worker.env" "$cfg/archive-db-url" "$cfg/worker-db-url" "$cfg/archive.key" "$cfg/stage.key" /etc/socthink/wuhan-r92-private/rpc.key /etc/socthink-math-wuhan-scoring.env; do
 [[ -f "$f" ]] || fail "missing required file: $f"
 [[ $(stat -c '%U:%G:%a' "$f") == root:root:600 ]] || fail "file must be root:root 0600: $f"
done
[[ -x "$release/wuhan_archive_api" ]] || fail 'archive binary is not executable'
(cd "$release" && sha256sum -c SHA256SUMS >/dev/null) || fail 'release checksum mismatch'
grep -q '"public_ingress":"disabled"' "$release/release.json" || fail 'release manifest does not keep ingress disabled'
node --check "$release/worker.cjs" || fail 'worker bundle syntax check failed'
grep -qx 'SOCTHINK_WUHAN_ARCHIVE_DB_FILE=/etc/socthink/wuhan-scoring/archive-db-url' "$cfg/archive.env" || fail 'archive DB credential path mismatch'
grep -qx 'SOCTHINK_WUHAN_ARCHIVE_KEY_FILE=/etc/socthink/wuhan-scoring/archive.key' "$cfg/archive.env" || fail 'archive key path mismatch'
grep -qx 'SOCTHINK_USER_DATA_DIR=/opt/socthink-math/private/users' "$cfg/archive.env" || fail 'existing identity store path mismatch'
grep -qx 'SOCTHINK_WUHAN_WORKER_DB_FILE=/etc/socthink/wuhan-scoring/worker-db-url' "$cfg/worker.env" || fail 'worker DB credential path mismatch'
grep -qx 'SOCTHINK_WUHAN_STAGE_KEY_FILE=/etc/socthink/wuhan-scoring/stage.key' "$cfg/worker.env" || fail 'worker stage key path mismatch'
grep -qx 'SOCTHINK_WUHAN_PRIVATE_KEY_FILE=/etc/socthink/wuhan-r92-private/rpc.key' "$cfg/worker.env" || fail 'worker RPC key path mismatch'
grep -qx 'SOCTHINK_WUHAN_ARCHIVE_KEY_FILE=/etc/socthink/wuhan-scoring/archive.key' "$cfg/worker.env" || fail 'worker archive key path mismatch'
node --version | grep -Eq '^v(20|22|2[4-9])\.' || fail 'Node 20+ required'
systemctl is-active --quiet postgresql@18-main.service || fail 'PostgreSQL 18 is not active'
systemctl is-active --quiet socthink-wuhan-scoring-cleanup.timer || fail 'scoring cleanup timer is not active'
curl -fsS --max-time 4 http://127.0.0.1:18798/healthz >/dev/null || fail 'private Z890 scoring tunnel is not healthy'
if ss -H -ltn 'sport = :37873' | grep -q .; then fail 'archive loopback port 37873 is already occupied'; fi
for role in wuhan_scoring_ingress_runtime wuhan_scoring_worker_runtime wuhan_scoring_archive_runtime wuhan_scoring_reader_runtime; do
 login=$(runuser -u postgres -- psql -X -Atqc "SELECT rolcanlogin FROM pg_roles WHERE rolname='$role'")
 [[ "$login" == t ]] || fail "$role is not provisioned for runtime login"
done
privileges=$(runuser -u postgres -- psql -X -Atqc "SELECT
 has_function_privilege('wuhan_scoring_ingress_runtime','exam_access_draft.issue_research_ticket(text,bigint,text,bigint)','EXECUTE')
 AND has_function_privilege('wuhan_scoring_ingress_runtime','exam_access_draft.stage_research_scoring(text,text,text,text,bytea)','EXECUTE')
 AND NOT has_function_privilege('wuhan_scoring_ingress_runtime','exam_access_draft.load_research_scoring(text,uuid)','EXECUTE')
 AND has_function_privilege('wuhan_scoring_worker_runtime','exam_access_draft.load_research_scoring(text,uuid)','EXECUTE')
 AND has_function_privilege('wuhan_scoring_worker_runtime','exam_access_draft.renew_scoring_lease(text,uuid)','EXECUTE')
 AND NOT has_table_privilege('wuhan_scoring_worker_runtime','exam_access_draft.research_scoring_stage','SELECT')
 AND NOT has_function_privilege('wuhan_scoring_worker_runtime','exam_access_draft.complete_research_scoring(text,text,uuid,text,jsonb)','EXECUTE')
 AND has_function_privilege('wuhan_scoring_archive_runtime','exam_access_draft.complete_research_scoring(text,text,uuid,text,jsonb)','EXECUTE')
 AND has_function_privilege('wuhan_scoring_archive_runtime','exam_access_draft.inspect_scoring_stage_access(text,uuid)','EXECUTE')
 AND NOT has_function_privilege('wuhan_scoring_archive_runtime','exam_access_draft.claim_research_scoring()','EXECUTE')
 AND NOT has_table_privilege('wuhan_scoring_archive_runtime','exam_access_draft.research_scoring_stage','SELECT')
 AND has_function_privilege('wuhan_scoring_reader_runtime','exam_access_draft.read_research_report(text,text)','EXECUTE')
 AND NOT has_function_privilege('wuhan_scoring_reader_runtime','exam_access_draft.claim_research_scoring()','EXECUTE')
 AND NOT has_table_privilege('wuhan_scoring_reader_runtime','exam_access_draft.research_scoring_stage','SELECT')")
[[ "$privileges" == t ]] || fail 'database role privilege matrix does not match R96'
grep -qx 'SOCTHINK_WUHAN_ASYNC_SCORING=0' /etc/socthink-math-wuhan-scoring.env || fail 'public ingress must remain disabled during private runtime rollout'
grep -qx 'SOCTHINK_WUHAN_PRIVATE_ARCHIVE=1' "$cfg/archive.env" || fail 'private archive flag missing'
grep -qx 'SOCTHINK_WUHAN_ARCHIVE_MODE=production' "$cfg/archive.env" || fail 'archive production mode missing'
grep -qx 'SOCTHINK_WUHAN_ARCHIVE_BIND=127.0.0.1:37873' "$cfg/archive.env" || fail 'archive must bind loopback only'
grep -qx 'SOCTHINK_WUHAN_WORKER_ENABLED=1' "$cfg/worker.env" || fail 'worker flag missing'
grep -qx 'SOCTHINK_WUHAN_PRIVATE_ORIGIN=http://127.0.0.1:18798' "$cfg/worker.env" || fail 'private RPC must use loopback tunnel'
grep -qx 'SOCTHINK_WUHAN_ARCHIVE_ORIGIN=http://127.0.0.1:37873' "$cfg/worker.env" || fail 'archive origin must use loopback'
grep -qx 'SOCTHINK_WUHAN_PRIVATE_REVISION=2943538092627b9ed121132221ff11b0d09618579200a5a7f9183f889b15fc8f' "$cfg/worker.env" || fail 'pinned machine-rule revision mismatch'
for key in "$cfg/stage.key" "$cfg/archive.key" /etc/socthink/wuhan-r92-private/rpc.key; do
 tr -d '
' < "$key" | grep -Eq '^[a-f0-9]{64}$' || fail "invalid private key file: $key"
done
cmp -s "$cfg/stage.key" "$cfg/archive.key" && fail 'stage and archive keys must differ'
cmp -s "$cfg/stage.key" /etc/socthink/wuhan-r92-private/rpc.key && fail 'stage and RPC keys must differ'
cmp -s "$cfg/archive.key" /etc/socthink/wuhan-r92-private/rpc.key && fail 'archive and RPC keys must differ'
previous_link=$(wuhan_capture_current_link "$root") || fail 'current path exists but is not a symlink'
install -d -m 0755 "$root"
wuhan_switch_current_link "$root" "$release"
install -m 0644 "$(dirname "$0")/../systemd/socthink-wuhan-scoring-archive.service" "$units/socthink-wuhan-scoring-archive.service"
install -m 0644 "$(dirname "$0")/../systemd/socthink-wuhan-scoring-worker.service" "$units/socthink-wuhan-scoring-worker.service"
install -d -m 0755 "$units/socthink-math.service.d"
install -m 0644 "$(dirname "$0")/../systemd/socthink-math-wuhan-scoring.conf" "$units/socthink-math.service.d/wuhan-scoring.conf"
systemd-analyze verify "$units/socthink-wuhan-scoring-archive.service" "$units/socthink-wuhan-scoring-worker.service" socthink-math.service
systemctl daemon-reload
rollback(){
 systemctl disable --now socthink-wuhan-scoring-worker.service >/dev/null 2>&1 || true
 systemctl disable --now socthink-wuhan-scoring-archive.service >/dev/null 2>&1 || true
 wuhan_restore_current_link "$root" "$previous_link"
}
trap rollback ERR
systemctl enable --now socthink-wuhan-scoring-archive.service
for _ in $(seq 1 20); do curl -fsS --max-time 2 http://127.0.0.1:37873/healthz >/dev/null && break; sleep 1; done
curl -fsS --max-time 3 http://127.0.0.1:37873/healthz >/dev/null || fail 'private archive health check failed'
systemctl enable --now socthink-wuhan-scoring-worker.service
for _ in $(seq 1 20); do journalctl -u socthink-wuhan-scoring-worker.service --since '-2 min' --no-pager | grep -q 'WUHAN_SCORING_WORKER_READY' && break; sleep 1; done
journalctl -u socthink-wuhan-scoring-worker.service --since '-2 min' --no-pager | grep -q 'WUHAN_SCORING_WORKER_READY' || fail 'worker did not reach ready state'
systemctl is-active --quiet socthink-wuhan-scoring-archive.service
systemctl is-active --quiet socthink-wuhan-scoring-worker.service
trap - ERR
echo 'PRIVATE_SCORING_RUNTIME_READY; PUBLIC_INGRESS_REMAINS_DISABLED'
