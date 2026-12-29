select pg_temp.confere(not exists (table public.restaurantes except table public.foto_lojas) and not exists (table public.foto_lojas except table public.restaurantes), 'nenhuma loja mudou');
select pg_temp.confere((select count(*) from public.canais_venda) = 2 * (select count(*) from public.restaurantes), 'cada loja: um app e o balcão, mesmo rodando duas vezes');
select pg_temp.confere((select array_agg(canal || ' ' || taxa_pct order by restaurante_id) from public.canais_venda where canal <> 'balcao' and restaurante_id::text like '%c_') = array['ifood 15.5', 'ifood 28', '99food 12.1'], 'a taxa é a que a conta já usava');
select pg_temp.confere((select bool_and(ativo and custo_por_pedido = 0 and itens_por_pedido = 1) from public.canais_venda), 'tudo ligado, sem custo de entrega inventado');
select pg_temp.confere(not has_table_privilege('anon', 'public.canais_venda', 'select') and not has_table_privilege('authenticated', 'public.canais_venda', 'delete'), 'anon não lê e ninguém apaga');
-- Conta criada depois não vira "antiga" se a migração rodar de novo.
insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000c4');
insert into public.restaurantes (id, nome) values ('00000000-0000-0000-0000-0000000000c4', 'Nova');
\i :migracao
select pg_temp.confere(not exists (select 1 from public.canais_venda where restaurante_id = '00000000-0000-0000-0000-0000000000c4'), 'rodar de novo não mexe em conta nova');
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c4';
select pg_temp.confere((select count(*) = 0 from public.canais_venda), 'não vê os canais de outra loja');
insert into public.canais_venda (restaurante_id, canal, ativo, modelo, taxa_pct, custo_por_pedido, itens_por_pedido)
  values ('00000000-0000-0000-0000-0000000000c4', '99food', true, 'plataforma', 12.1, 8.5, 1)
  on conflict (restaurante_id, canal) do update set itens_por_pedido = excluded.itens_por_pedido;
insert into public.canais_venda (restaurante_id, canal, ativo, modelo, taxa_pct, custo_por_pedido, itens_por_pedido)
  values ('00000000-0000-0000-0000-0000000000c4', '99food', true, 'plataforma', 12.1, 8.5, 2)
  on conflict (restaurante_id, canal) do update set itens_por_pedido = excluded.itens_por_pedido;
select pg_temp.confere((select count(*) = 1 and min(itens_por_pedido) = 2 from public.canais_venda), 'grava e regrava os próprios');
select pg_temp.recusa($$insert into public.canais_venda (restaurante_id, canal, ativo) values ('00000000-0000-0000-0000-0000000000c1', 'keeta', true)$$, '42501', 'gravar em outra loja: recusa');
select pg_temp.recusa($$update public.canais_venda set canal = 'rappi'$$, '23514', 'canal desconhecido: recusa');
select pg_temp.recusa($$update public.canais_venda set itens_por_pedido = 0$$, '23514', 'zero itens por pedido: recusa');
select pg_temp.recusa($$update public.canais_venda set taxa_pct = 100$$, '23514', 'taxa de 100 %: recusa');
reset role;
