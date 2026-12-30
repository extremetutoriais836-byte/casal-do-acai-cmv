select pg_temp.confere(not exists (select to_jsonb(c) - 'desconto_pct' from public.canais_venda c except select j from public.foto_canais_3d) and (select count(*) from public.canais_venda) = (select count(*) from public.foto_canais_3d), 'nenhum canal mudou');
select pg_temp.confere((select bool_and(desconto_pct = 0) from public.canais_venda), 'todos sem desconto');
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-0000000000c1';
update public.canais_venda set desconto_pct = 20 where canal = 'ifood';
select pg_temp.recusa($$update public.canais_venda set desconto_pct = 60$$, '23514', 'mais de 50 %: recusa');
select pg_temp.recusa($$update public.canais_venda set desconto_pct = -1$$, '23514', 'negativo: recusa');
reset role;
select pg_temp.confere((select count(*) = 1 from public.canais_venda where desconto_pct = 20), 'mudou só o próprio canal');
