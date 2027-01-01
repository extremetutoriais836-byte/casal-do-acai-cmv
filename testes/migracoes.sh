#!/usr/bin/env bash
# Testa as migrações num Postgres LOCAL e descartável.
# Nunca toca em banco remoto. Precisa dos binários do Postgres 15+.
#   bash testes/migracoes.sh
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
for f in schema.sql schema_rls.sql schema_mapeamentos.sql schema_pedidos.sql schema_multitenant.sql schema_config.sql schema_entrega.sql schema_plataformas.sql; do
  "${SQL[@]}" -f "$RAIZ/$f" 2>&1 | grep -v NOTICE || true
done
"${SQL[@]}" -f "$RAIZ/testes/insumos_compra_antes.sql"
# Cada migração roda duas vezes: tem de ser idempotente.
for m in insumos_compra itens_cardapio etapas_em_ordem revisao canais lembretes regra_cmv desconto_canal ajuda combo receita recusas_cartao; do
  [ -f "$RAIZ/testes/${m}_antes.sql" ] && [ "$m" != insumos_compra ] && "${SQL[@]}" -f "$RAIZ/testes/${m}_antes.sql"
  "${SQL[@]}" -f "$RAIZ/schema_$m.sql" 2>&1 | grep -v NOTICE || true
  "${SQL[@]}" -f "$RAIZ/schema_$m.sql" >/dev/null 2>&1
  { cat "$RAIZ/testes/_ajuda.sql" "$RAIZ/testes/${m}_depois.sql"; } | "${SQL[@]}" -v migracao="$RAIZ/schema_$m.sql" -f -
done
# Cardápios modelo: os novos não podem encostar no de açaí nem nas receitas antigas.
for s in schema_templates_nicho.sql seed_cardapio_acaiteria.sql testes/seed_cardapios_antes.sql seed_cardapio_hamburgueria.sql seed_cardapio_hamburgueria.sql seed_cardapio_marmita_pizza.sql seed_cardapio_marmita_pizza.sql; do
  "${SQL[@]}" -f "$RAIZ/$s" 2>&1 | grep -v NOTICE || true
done
{ cat "$RAIZ/testes/_ajuda.sql" "$RAIZ/testes/seed_cardapios_depois.sql"; } | "${SQL[@]}" -f -
echo "migracoes: ok"
