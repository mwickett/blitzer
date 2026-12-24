#!/bin/sh
# Runs every test against a throwaway Postgres built from the app's own migrations.
# Needs `blood` and the Postgres server binaries (set PGBIN when they are not on the PATH).
set -eu
cd "$(dirname "$0")"
bin=${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | tail -1)}
[ -n "$bin" ] && PATH="$bin:$PATH"
dir=$(mktemp -d)
port=${PGPORT:-55432}
# Postgres refuses to run as root, which containers often are.
as() { if [ "$(id -u)" = 0 ]; then su postgres -s /bin/sh -c "PATH='$PATH' $1"; else sh -c "$1"; fi; }
[ "$(id -u)" = 0 ] && chown postgres "$dir"
trap 'as "pg_ctl -D $dir/data -m immediate stop" >/dev/null 2>&1 || true; rm -rf "$dir"' EXIT
as "initdb -D $dir/data -U blitzer --auth=trust" >/dev/null
as "pg_ctl -D $dir/data -o '-p $port -k $dir -c listen_addresses=127.0.0.1' -l $dir/log -w start" >/dev/null
url="postgres://blitzer@127.0.0.1:$port/blitzer_test"
createdb -h 127.0.0.1 -p "$port" -U blitzer blitzer_test
for m in ../src/server/db/migrations/*/migration.sql; do
  psql -q -v ON_ERROR_STOP=1 "$url" -f "$m" >/dev/null 2>&1 || { echo "migration failed: $m" >&2; exit 1; }
done
BLITZER_TEST_DATABASE_URL="$url" blood test "$@"
