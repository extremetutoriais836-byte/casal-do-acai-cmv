select pg_temp.confere((select bool_and(alertas_confirmados = '{}') from public.fichas_tecnicas), 'copos antigos sem nada confirmado');
select pg_temp.confere(not has_function_privilege('anon', 'public.trocar_insumo(uuid,uuid,jsonb,text)', 'execute'), 'anon não executa');
create table public.foto_troca as table public.ingredientes_ficha;
insert into public.insumos (id, restaurante_id, nome, preco_pago, quantidade_embalagem, unidade_medida) values
  ('10000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-00000000000a', 'Banana prata', 8, 1, 'kg');
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select pg_temp.recusa($$select public.trocar_insumo('10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000003','[{"id":"30000000-0000-0000-0000-000000000001","quantidade":1}]')$$, 'P0002', 'ingrediente de outra loja: recusa');
select pg_temp.recusa($$select public.trocar_insumo('10000000-0000-0000-0000-000000000009','10000000-0000-0000-0000-000000000001','[{"id":"30000000-0000-0000-0000-000000000001","quantidade":1}]')$$, 'P0001', 'copo que não usa mais o ingrediente: recusa');
select pg_temp.recusa($$select public.trocar_insumo('10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000009','[{"id":"30000000-0000-0000-0000-000000000001","quantidade":1},{"id":"30000000-0000-0000-0000-000000000001","quantidade":2}]')$$, 'P0001', 'copo repetido: recusa');
select pg_temp.recusa($$select public.trocar_insumo('10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000009','[{"id":"30000000-0000-0000-0000-000000000001","quantidade":0}]')$$, '23514', 'quantidade zero: recusa');
select pg_temp.recusa($$select public.trocar_insumo('10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000009','[]')$$, '22023', 'lista vazia: recusa');
select pg_temp.confere(not exists (table public.ingredientes_ficha except table public.foto_troca), 'recusa não muda copo nenhum') from (select 1) x where has_table_privilege('public.foto_troca', 'select');
select public.trocar_insumo('10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000009','[{"id":"30000000-0000-0000-0000-000000000001","quantidade":0.03},{"id":"30000000-0000-0000-0000-000000000002","quantidade":0.05}]') is not null as ok \gset
select pg_temp.confere((select count(*) = 2 and sum(quantidade_utilizada) = 0.08 from public.ingredientes_ficha where insumo_id = '10000000-0000-0000-0000-000000000009'), 'trocou nos dois copos, com a quantidade nova');
-- Desfazer = a volta, com o "antes".
select public.trocar_insumo((antes #>> '{troca,para}')::uuid, (antes #>> '{troca,de}')::uuid, antes -> 'itens', 'desfazer') is not null as ok
  from public.historico_cadastro where motivo = 'troca' \gset
reset role;
select pg_temp.confere(not exists (table public.ingredientes_ficha except table public.foto_troca) and not exists (table public.foto_troca except table public.ingredientes_ficha), 'desfazer a troca devolve os copos exatos');
