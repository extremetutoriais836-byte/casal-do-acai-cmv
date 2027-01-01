select pg_temp.confere(not exists (table public.foto_cmv_6 except table public.vw_cmv_ficha), 'custo de todas as fichas igual');
select pg_temp.confere(not exists (select to_jsonb(f) from public.foto_insumos_6 f except select to_jsonb(i) - 'receita' from public.insumos i), 'nenhum ingrediente mudou');
select pg_temp.confere((select bool_and(not receita) from public.insumos) and (select bool_and(regra_combo = 'soma') from public.fichas_tecnicas), 'ninguém vira receita nem meio a meio sozinho');
select pg_temp.confere(not has_table_privilege('anon', 'public.itens_receita', 'select') and not has_function_privilege('anon', 'public.salvar_receita(uuid,uuid,text,numeric,text,text,jsonb)', 'execute'), 'anon não lê nem grava receita');
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into public.insumos (id, restaurante_id, nome, preco_pago, quantidade_embalagem, unidade_medida) values
  ('60000000-0000-0000-0000-000000000001', auth.uid(), 'Farinha', 5, 1, 'kg'), ('60000000-0000-0000-0000-000000000002', auth.uid(), 'Ovo', 12, 12, 'un'),
  ('60000000-0000-0000-0000-000000000003', auth.uid(), 'Massa pronta', 8, 1, 'kg');
insert into public.fichas_tecnicas (id, restaurante_id, nome_prato, preco_venda) values ('60000000-0000-0000-0000-0000000000f1', auth.uid(), 'Pizza', 0);
insert into public.ingredientes_ficha (ficha_tecnica_id, insumo_id, quantidade_utilizada) values ('60000000-0000-0000-0000-0000000000f1', '60000000-0000-0000-0000-000000000003', 0.35);
create function pg_temp.salvar(id text, itens text, un text default 'kg', rende numeric default 1.5) returns uuid language sql as $$
  select public.salvar_receita(nullif(id, '')::uuid, '00000000-0000-0000-0000-00000000000a', 'Massa da casa', rende, un, 'pao', itens::jsonb) $$;
select pg_temp.salvar('', '[{"insumo_id":"60000000-0000-0000-0000-000000000001","quantidade":1000,"unidade":"g"},{"insumo_id":"60000000-0000-0000-0000-000000000002","quantidade":2,"unidade":"un"}]');
select pg_temp.confere((select receita and preco_pago = 7 and quantidade_embalagem = 1.5 from public.insumos where nome = 'Massa da casa') and (select count(*) = 2 from public.itens_receita), 'receita nova: custa 7 e guarda os itens');
select pg_temp.confere((select pg_temp.salvar('60000000-0000-0000-0000-000000000003', '[{"insumo_id":"60000000-0000-0000-0000-000000000001","quantidade":500,"unidade":"g"}]') is not null), 'comprado pronto vira receita');
select pg_temp.confere((select receita and preco_pago = 2.5 from public.insumos where id = '60000000-0000-0000-0000-000000000003') and (select count(*) = 1 from public.ingredientes_ficha where insumo_id = '60000000-0000-0000-0000-000000000003' and quantidade_utilizada = 0.35), 'e a pizza continua ligada, com a mesma quantidade');
select pg_temp.confere((select antes -> 'insumo' ->> 'preco_pago' = '8.00' from public.historico_cadastro where motivo = 'virou_receita'), 'o preço de antes fica no histórico');
select pg_temp.recusa($$select pg_temp.salvar('60000000-0000-0000-0000-000000000003', '[{"insumo_id":"60000000-0000-0000-0000-000000000001","quantidade":1,"unidade":"g"}]', 'g')$$, 'P0001', 'trocar a unidade de uma receita em uso: recusa');
select pg_temp.recusa($$select pg_temp.salvar('', '[{"insumo_id":"60000000-0000-0000-0000-000000000003","quantidade":1,"unidade":"g"}]')$$, 'P0001', 'receita dentro de receita: recusa');
select pg_temp.recusa($$select pg_temp.salvar('60000000-0000-0000-0000-000000000001', '[{"insumo_id":"60000000-0000-0000-0000-000000000002","quantidade":1,"unidade":"un"}]')$$, 'P0001', 'ingrediente de receita não vira receita');
select pg_temp.recusa($$select pg_temp.salvar('', '[{"insumo_id":"60000000-0000-0000-0000-000000000001","quantidade":1,"unidade":"un"}]')$$, 'P0001', 'medida errada: recusa');
select pg_temp.recusa($$select pg_temp.salvar('', '[{"insumo_id":"10000000-0000-0000-0000-000000000003","quantidade":1,"unidade":"g"}]')$$, 'P0001', 'ingrediente de outra loja: recusa');
select pg_temp.recusa($$select pg_temp.salvar('', '[]')$$, '22023', 'receita vazia: recusa');
select pg_temp.recusa($$select public.salvar_receita(null, '00000000-0000-0000-0000-00000000000b', 'x', 1, 'kg', null, '[{"insumo_id":"10000000-0000-0000-0000-000000000003","quantidade":1,"unidade":"g"}]')$$, 'P0001', 'não cria receita em outra loja');
select pg_temp.recusa($$delete from public.insumos where id = '60000000-0000-0000-0000-000000000001'$$, '23503', 'apagar ingrediente de receita: recusa');
select pg_temp.recusa($$update public.insumos set oculto = true where id = '60000000-0000-0000-0000-000000000001'$$, 'P0001', 'esconder ingrediente de receita: recusa');
select pg_temp.recusa($$update public.fichas_tecnicas set regra_combo = 'x'$$, '23514', 'regra desconhecida: recusa');
delete from public.insumos where nome = 'Massa da casa' and id <> '60000000-0000-0000-0000-000000000003';
select pg_temp.confere((select count(*) = 1 from public.itens_receita) and exists (select 1 from public.insumos where nome = 'Farinha'), 'apagar a receita não apaga os ingredientes');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select pg_temp.confere((select count(*) = 0 from public.itens_receita), 'outra loja não vê a receita');
reset role;
