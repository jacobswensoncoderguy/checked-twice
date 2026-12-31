#!/bin/sh
# Tests the board's database on a throwaway local Postgres. Nothing here can reach the real board or the real database.
#   sh board-db/test.sh               install.sql, then the wall and the checks
#   sh board-db/test.sh new.sql ...   the same, then new.sql twice, before the checks: run this before installing a change
#   MAKE=1 sh board-db/test.sh        first writes install.sql again from the old migrations; only for looking back, the live database has moved on from it
set -eu
here=$(cd "$(dirname "$0")/.." && pwd); out="$here/board-db/install.sql"
bin=$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1); [ -n "$bin" ] || bin=$(dirname "$(command -v initdb)")
d=$(mktemp -d); as=''
if [ "$(id -u)" = 0 ]; then chown postgres "$d"; as='runuser -u postgres --'; fi
stop() { $as "$bin/pg_ctl" -D "$d/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$d"; }
trap stop EXIT
$as "$bin/initdb" -D "$d/data" -U postgres -A trust -E UTF8 --locale=C.UTF-8 >/dev/null
$as "$bin/pg_ctl" -D "$d/data" -l "$d/log" -w -o "-k $d -c listen_addresses= -c fsync=off" start >/dev/null
export PGOPTIONS='-c client_min_messages=warning'
run() { db=$1; shift; "$bin/psql" -h "$d" -U postgres -d "$db" -qAtX -v ON_ERROR_STOP=1 "$@"; }
if [ -n "${MAKE:-}" ]; then
  run postgres -c 'create database old'
  run old -f "$here/scripts/board/stand-ins.sql"
  for f in "$here"/supabase/migrations/*vestaboard.sql "$here"/supabase/migrations/*_board_*.sql; do run old -f "$f" >/dev/null || { echo "FAIL $f"; exit 1; }; done
  run old -1 -f "$here/board-db/build.sql"
  { cat "$here/board-db/head.sql"
    "$bin/pg_dump" -h "$d" -U postgres -d old -n vestaboard --no-owner --no-acl --inserts --rows-per-insert=500 \
      --exclude-table-data=vestaboard.config --exclude-table-data=vestaboard.read_link | grep -vE '^(SET |\\(un)?restrict|SELECT pg_catalog.set_config|--|$)'
    cat "$here/board-db/tail.sql"; } > "$out"
fi
run postgres -c 'create database new'
run new -c 'drop schema if exists private cascade' -f "$here/board-db/stand-ins.sql"
run new -1 -f "$out" >/dev/null
for f in "$@"; do run new -1 -f "$f" >/dev/null && run new -1 -f "$f" >/dev/null || { echo "FAIL $f"; exit 1; }; done
[ -z "${APP:-}" ] || { run new -f "$here/board-db/app-state.sql" > "$APP"; exit; }
run new -f "$here/board-db/wall.sql"
run new -f "$here/board-db/checks.sql"
