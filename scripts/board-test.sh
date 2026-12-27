#!/bin/sh
# Tests the board's database code on a throwaway local Postgres. Nothing here can reach the real board or the real database.
#   sh scripts/board-test.sh              every board migration in order, then scripts/board/checks.sql
#   sh scripts/board-test.sh new.sql ...  the same, then new.sql twice, before the checks: run this before installing a change
#   PRINTS=file sh scripts/board-test.sh  also writes a fingerprint of every function, to compare with the live database
set -eu
here=$(cd "$(dirname "$0")/.." && pwd)
bin=$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1); [ -n "$bin" ] || bin=$(dirname "$(command -v initdb)")
d=$(mktemp -d); as=''
if [ "$(id -u)" = 0 ]; then chown postgres "$d"; as='runuser -u postgres --'; fi
stop() { $as "$bin/pg_ctl" -D "$d/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$d"; }
trap stop EXIT
$as "$bin/initdb" -D "$d/data" -U postgres -A trust -E UTF8 --locale=C.UTF-8 >/dev/null
$as "$bin/pg_ctl" -D "$d/data" -l "$d/log" -w -o "-k $d -c listen_addresses= -c fsync=off" start >/dev/null
run() { "$bin/psql" -h "$d" -U postgres -qAtX -v ON_ERROR_STOP=1 "$@"; }
export PGOPTIONS='-c client_min_messages=warning'
run -f "$here/scripts/board/stand-ins.sql"
for f in "$here"/supabase/migrations/*vestaboard.sql "$here"/supabase/migrations/*_board_*.sql; do run -f "$f" >/dev/null || { echo "FAIL $f"; exit 1; }; done
for f in "$@"; do run -1 -f "$f" >/dev/null && run -1 -f "$f" >/dev/null || { echo "FAIL $f"; exit 1; }; done
[ -z "${PRINTS:-}" ] || run -f "$here/scripts/board/prints.sql" > "$PRINTS"
[ -z "${APP:-}" ] || { run -f "$here/scripts/board/app-state.sql" > "$APP"; exit; }
run -f "$here/scripts/board/checks.sql"
