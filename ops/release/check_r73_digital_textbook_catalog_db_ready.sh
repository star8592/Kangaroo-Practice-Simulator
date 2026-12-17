#!/usr/bin/env bash
set -Eeuo pipefail
DB="${1:-accent_lab}"
SQL="SELECT
 (SELECT count(*) FROM accent.digital_textbooks WHERE id IN ('kids-box-second-edition-1','power-up-pupil-1'))::int || '|' ||
 (SELECT count(*) FROM accent.digital_textbook_units)::int || '|' ||
 (SELECT count(*) FROM accent.digital_textbook_items WHERE kind='vocabulary')::int || '|' ||
 CASE WHEN EXISTS (SELECT 1 FROM pg_roles WHERE rolname='accentclass') AND
  (SELECT bool_and(has_table_privilege('accentclass',t,'SELECT')) FROM unnest(ARRAY['accent.digital_textbooks','accent.digital_textbook_units','accent.digital_textbook_items']) AS x(t))
 THEN '1' ELSE '0' END;"
if [[ -n "${SOCTHINK_DIGITAL_BOOKS_DATABASE_URL:-}" ]]; then
  ACTUAL="$(psql -X -v ON_ERROR_STOP=1 -At -F '|' "$SOCTHINK_DIGITAL_BOOKS_DATABASE_URL" -c "$SQL")"
else
  command -v runuser >/dev/null
  ACTUAL="$(runuser -u postgres -- psql -X -v ON_ERROR_STOP=1 -d "$DB" -At -F '|' -c "$SQL")"
fi
EXPECTED='2|22|309|1'
if [[ "$ACTUAL" != "$EXPECTED" ]]; then
  echo "DIGITAL_TEXTBOOK_DB_NOT_READY expected=$EXPECTED actual=${ACTUAL:-missing}" >&2
  exit 1
fi
echo "R73_DIGITAL_TEXTBOOK_DB_GATE_PASS books=2 units=22 vocabulary=309 accentclass_select=yes"
