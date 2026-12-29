-- 1. Nada existente muda.
select pg_temp.confere(not exists (table public.foto_antes except table public.vw_cmv_ficha), 'custo de todas as fichas igual');
select pg_temp.confere((select bool_and(itens_cardapio is null and itens_cardapio_adiado_em is null) from public.restaurantes), 'contas antigas ficam sem número');
select pg_temp.confere((select (valor #>> '{}')::timestamptz <= now() from public.config_app where chave = 'itens_cardapio_desde'), 'data de corte gravada uma vez, legível');
select pg_temp.confere(not has_table_privilege('anon', 'public.itens_planejados', 'select'), 'anon não lê os planejados');
select pg_temp.confere(not has_table_privilege('authenticated', 'public.itens_planejados', 'delete'), 'ninguém apaga planejado: só descarta');

-- 2. Como a Loja A.
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
update public.restaurantes set itens_cardapio = 10 where id = auth.uid();
select pg_temp.confere((select itens_cardapio = 10 from public.restaurantes), 'a conta grava o próprio número');
select pg_temp.recusa($$update public.restaurantes set itens_cardapio = 0 where id = auth.uid()$$, '23514', 'zero itens: recusa');
select pg_temp.recusa($$update public.restaurantes set itens_cardapio = 301 where id = auth.uid()$$, '23514', 'mais de 300: recusa');
insert into public.itens_planejados (id, restaurante_id, nome) values ('40000000-0000-0000-0000-000000000001', auth.uid(), '400 ml');
select pg_temp.recusa($$insert into public.itens_planejados (restaurante_id, nome) values (auth.uid(), '  ')$$, '23514', 'nome vazio: recusa');
select pg_temp.recusa($$insert into public.itens_planejados (restaurante_id, nome) values ('00000000-0000-0000-0000-00000000000b', 'x')$$, '42501', 'não cria para outra loja');
reset role;
insert into public.fichas_tecnicas (id, restaurante_id, nome_prato, preco_venda) values
  ('20000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'Copo B', 0),
  ('20000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-00000000000a', 'Copo 400', 0);
set role authenticated;
select pg_temp.recusa($$update public.itens_planejados set ficha_id = '20000000-0000-0000-0000-00000000000b'$$, '42501', 'não liga a copo de outra loja');
update public.itens_planejados set ficha_id = '20000000-0000-0000-0000-000000000009';
delete from public.fichas_tecnicas where id = '20000000-0000-0000-0000-000000000009';
select pg_temp.confere((select ficha_id is null and not descartado from public.itens_planejados), 'apagou o copo: o item volta para a lista de espera');
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select pg_temp.confere((select count(*) = 0 from public.itens_planejados), 'outra loja não vê os planejados');
