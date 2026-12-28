#!/usr/bin/env bash
# Applies the migrations to a throwaway PostgreSQL cluster and runs the security tests.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
bin="${PG_BIN:-$(pg_config --bindir)}"
for tool in initdb pg_ctl psql; do
  if [ ! -x "$bin/$tool" ]; then
    echo "PostgreSQL test prerequisite missing: $bin/$tool" >&2
    exit 127
  fi
done
work="$(mktemp -d)"
cp "$here"/*.sql "$here"/../migrations/*.sql "$work"/
run=()
if [ "$(id -u)" = 0 ]; then
  if ! id postgres >/dev/null 2>&1; then
    echo "Cannot initialize PostgreSQL as root: create/use an unprivileged postgres account or run this script as a non-root user." >&2
    exit 1
  fi
  chown -R postgres "$work"
  run=(runuser -u postgres --)
fi
cd "$work"
"${run[@]}" "$bin/initdb" -D "$work/db" -A trust >/dev/null
"${run[@]}" "$bin/pg_ctl" -D "$work/db" -o "-k $work -c listen_addresses=''" -l "$work/log" -w start >/dev/null
trap '"${run[@]}" "$bin/pg_ctl" -D "$work/db" -m immediate stop >/dev/null; rm -rf "$work"' EXIT
psql_() { "${run[@]}" psql -h "$work" -d postgres -v ON_ERROR_STOP=1 -qX "$@"; }
psql_ -f 00_supabase_stub.sql
for m in "$here"/../migrations/*.sql; do psql_ -f "$(basename "$m")"; done
for test_file in 01_foundation_test.sql 02_asset_identity_test.sql 03_provider_network_test.sql 05_monetization_removed_test.sql; do
  if [ -f "$here/$test_file" ]; then
    psql_ -o /dev/null -f "$here/$test_file" 2>&1 | sed -E 's/^psql:[^ ]+ NOTICE:  //'
  fi
done
