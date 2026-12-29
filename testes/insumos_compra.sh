#!/usr/bin/env bash
# Testa schema_insumos_compra.sql num Postgres LOCAL e descartável.
# Nunca toca em banco remoto. Precisa dos binários do Postgres 15+.
#   bash testes/insumos_compra.sh
set -euo pipefail
cd "$(dirname "$0")/.."
BIN=${PGBIN:-/usr/lib/postgresql/16/bin}
D=$(mktemp -d /tmp/cmv-pg-XXXXXX)
COMO=(); if [ "$(id -u)" = 0 ]; then chown postgres "$D"; COMO=(runuser -u postgres --); fi
fim() { (cd /tmp && "${COMO[@]}" "$BIN/pg_ctl" -D "$D/data" -m immediate stop >/dev/null 2>&1) || true; rm -rf "$D"; }
trap fim EXIT
RAIZ=$PWD
cd /tmp
"${COMO[@]}" "$BIN/initdb" -D "$D/data" -U postgres -A trust --no-sync >/dev/null
"${COMO[@]}" "$BIN/pg_ctl" -D "$D/data" -o "-k $D -c listen_addresses='' -c fsync=off" -w -l "$D/log" start >/dev/null
SQL=("$BIN/psql" -X -q -v ON_ERROR_STOP=1 -h "$D" -U postgres postgres)
"${SQL[@]}" <<'SQL'
-- O mínimo do Supabase que a migração usa.
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth, public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
SQL
for f in schema.sql schema_rls.sql schema_mapeamentos.sql schema_pedidos.sql schema_multitenant.sql; do
  "${SQL[@]}" -f "$RAIZ/$f" 2>&1 | grep -v NOTICE || true
done
"${SQL[@]}" -f "$RAIZ/testes/insumos_compra_antes.sql"
"${SQL[@]}" -f "$RAIZ/schema_insumos_compra.sql" 2>&1 | grep -v NOTICE || true
"${SQL[@]}" -f "$RAIZ/schema_insumos_compra.sql" >/dev/null 2>&1   # idempotente
"${SQL[@]}" -f "$RAIZ/testes/insumos_compra_depois.sql"
echo "insumos_compra: ok"
