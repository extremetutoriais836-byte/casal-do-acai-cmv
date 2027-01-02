select pg_temp.confere((select count(*) from public.recusas_cartao) = 0, 'nenhuma recusa inventada');
insert into public.recusas_cartao (restaurante_id, status, codigo, motivo) values ('00000000-0000-0000-0000-00000000000a', 400, 'invalid_action', 'Transação não autorizada.');
\i :migracao
select pg_temp.confere((select count(*) from public.recusas_cartao) = 1, 'rodar de novo não apaga nem repete recusa');
select pg_temp.recusa($$insert into public.recusas_cartao (restaurante_id, motivo) values ('00000000-0000-0000-0000-00000000000a', '')$$, '23514', 'recusa sem motivo: não entra');
select pg_temp.confere(relrowsecurity, 'RLS ligada') from pg_class where oid = 'public.recusas_cartao'::regclass;
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select pg_temp.recusa($$select * from public.recusas_cartao$$, '42501', 'lojista não lê recusas, nem as dele');
select pg_temp.recusa($$insert into public.recusas_cartao (restaurante_id, motivo) values ('00000000-0000-0000-0000-00000000000a', 'x')$$, '42501', 'lojista não grava recusa');
reset role;
set role anon;
select pg_temp.recusa($$select * from public.recusas_cartao$$, '42501', 'anon não lê recusas');
reset role;
