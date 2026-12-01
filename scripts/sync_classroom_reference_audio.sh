#!/usr/bin/env bash
# Z890 worker: the published assignment table is the durable generation queue.
# Reads only approved assigned sentence text, never student identity/recordings.
set -Eeuo pipefail
umask 077
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CACHE="${CLASSROOM_REFERENCE_WORKER_CACHE:-$HOME/.cache/socthink-classroom-reference-v1}"
HOST="${CLASSROOM_REFERENCE_SSH_HOST:-root@8.166.137.232}"
PY="${CLASSROOM_REFERENCE_PYTHON:-/mnt/disk1/Models/english-leap-pronunciation/.venv/bin/python}"
export PYTHONPATH="${CLASSROOM_REFERENCE_VENDOR:-/mnt/disk1/Models/accent-evidence-lab/kokoro-v36-vendor}"
export HF_HUB_OFFLINE=1 CUDA_VISIBLE_DEVICES='' OMP_NUM_THREADS=2
SSH=(ssh -F "$HOME/.ssh/config" -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=8 "$HOST")
REMOTE=/var/lib/socthink/accent-classroom/reference-v1
mkdir -p "$CACHE/audio"
exec 9>"$CACHE/worker.lock"; flock -n 9 || exit 0
TMP=$(mktemp -d "$CACHE/run.XXXXXX"); trap 'rm -rf "$TMP"' EXIT
# Only a read transaction; production is never modified by SQL.
"${SSH[@]}" 'runuser -u postgres -- psql -X -qAt -v ON_ERROR_STOP=1 -d accent_lab' > "$TMP/input.json" <<'SQL'
BEGIN READ ONLY;
SELECT coalesce(json_agg(english_text),'[]'::json) FROM (
 SELECT DISTINCT b.english_text FROM accent.class_assignments a
 JOIN accent.class_assignment_items i ON i.tenant_id=a.tenant_id AND i.assignment_id=a.id
 JOIN accent.sentence_items b ON b.tenant_id=i.tenant_id AND b.id=i.sentence_id
 JOIN accent.sentence_sets s ON s.tenant_id=b.tenant_id AND s.id=b.set_id
 WHERE a.lifecycle='published' AND s.content_status='approved'
 AND (s.permission_scope='project_original' OR (s.permission_scope='commercial_training' AND s.owner_id=a.assigned_by))
 ORDER BY b.english_text LIMIT 5000
) q;
COMMIT;
SQL
# Fetch only missing generation jobs: an idle poll must not load Torch/Kokoro.
"${SSH[@]}" "install -d -m 0700 '$REMOTE'; find '$REMOTE' -maxdepth 1 -type f -name '*.mp3' -size +999c -size -1048577c -printf '%f\\n'" > "$TMP/remote-files"
"$PY" - "$TMP/input.json" "$TMP/remote-files" "$TMP/missing.json" <<'PYMISSING'
import hashlib,json,sys
from pathlib import Path
rows=json.loads(Path(sys.argv[1]).read_text());remote=set(Path(sys.argv[2]).read_text().splitlines());missing=[]
for s in rows:
 if not isinstance(s,str):raise ValueError('invalid queue row')
 name=hashlib.sha256(b'kokoro-af_heart-v1\0'+s.strip().encode()).hexdigest()+'.mp3'
 if name not in remote:missing.append(s)
Path(sys.argv[3]).write_text(json.dumps(missing,ensure_ascii=False))
print('CLASSROOM_REFERENCE_PENDING=%d READY=%d'%(len(missing),len(rows)-len(missing)))
PYMISSING
GEN=0
if [[ $(cat "$TMP/missing.json") != '[]' ]]; then
 set +e
 "$PY" "$ROOT/scripts/generate_classroom_reference_audio.py" --input "$TMP/missing.json" --output "$CACHE/audio" > "$TMP/generation.log" 2>&1
 GEN=$?
 set -e
 # Only emit aggregate results, not raw sentences or model logs.
 "$PY" - "$TMP/generation.log" <<'PYLOG'
import json,sys
from pathlib import Path
lines=Path(sys.argv[1]).read_text().splitlines()
for line in reversed(lines):
 try:
  x=json.loads(line)
  if isinstance(x,dict) and set(x)=={'generated','cached','skipped','failed','input'}:print(json.dumps(x));break
 except ValueError:pass
else: print('GENERATION_FAILED_NO_RECEIPT')
PYLOG
fi
# Only upload the currently approved assigned clips; no private text is sent back.
"$PY" - "$TMP/input.json" "$TMP/remote-files" "$CACHE/audio" <<'PYLIST' > "$TMP/upload-list"
import hashlib,json,sys
from pathlib import Path
remote=set(Path(sys.argv[2]).read_text().splitlines());root=Path(sys.argv[3]);keys=set()
for s in json.loads(Path(sys.argv[1]).read_text()):
 if not isinstance(s,str):continue
 name=hashlib.sha256(b'kokoro-af_heart-v1\0'+s.strip().encode()).hexdigest()+'.mp3'
 if (root/name).is_file() and name not in remote:keys.add(name)
for name in sorted(keys):print(name)
PYLIST
uploaded=0
while IFS= read -r name; do
 [[ "$name" =~ ^[a-f0-9]{64}\.mp3$ ]] || exit 1
 hash=$(sha256sum "$CACHE/audio/$name" | cut -d' ' -f1)
 "${SSH[@]}" "set -e; umask 077; tmp=\$(mktemp '$REMOTE/.incoming.XXXXXX'); trap 'rm -f \"\$tmp\"' EXIT; cat > \"\$tmp\"; printf '%s  %s\n' '$hash' \"\$tmp\" | sha256sum -c --status; chmod 600 \"\$tmp\"; mv -f \"\$tmp\" '$REMOTE/$name'" < "$CACHE/audio/$name"
 uploaded=$((uploaded+1))
done < "$TMP/upload-list"
printf 'CLASSROOM_REFERENCE_UPLOAD=%d GENERATOR_EXIT=%d\n' "$uploaded" "$GEN"
exit "$GEN"
