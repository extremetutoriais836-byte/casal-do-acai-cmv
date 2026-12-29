select pg_temp.confere((select bool_and(lembrete_adiado_ate is null) from public.restaurantes), 'nenhuma loja com lembrete adiado');
select pg_temp.confere((select count(*) from public.contatos_cs) = 0, 'nenhum contato inventado');
select pg_temp.confere((select valor = 'true'::jsonb from public.config_app where chave = 'lembretes_ativos'), 'lembrete ligado na config');
update public.config_app set valor = 'false' where chave = 'lembretes_ativos';
\i :migracao
select pg_temp.confere((select valor = 'false'::jsonb from public.config_app where chave = 'lembretes_ativos'), 'rodar de novo não religa o lembrete');
insert into public.contatos_cs (restaurante_id, por, motivo) values ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b', 'chamada');
select pg_temp.recusa($$insert into public.contatos_cs (restaurante_id, por, motivo) values ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b', 'outra')$$, '23514', 'motivo desconhecido: recusa');
select pg_temp.confere(relrowsecurity, 'RLS ligada') from pg_class where oid = 'public.contatos_cs'::regclass;
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select pg_temp.recusa($$select * from public.contatos_cs$$, '42501', 'lojista não lê contatos, nem os dele');
select pg_temp.recusa($$insert into public.contatos_cs (restaurante_id, por, motivo) values ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000a', 'chamada')$$, '42501', 'lojista não grava contato');
update public.restaurantes set lembrete_adiado_ate = '2027-01-01' where id in ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b');
reset role;
select pg_temp.confere((select count(*) = 1 from public.restaurantes where lembrete_adiado_ate is not null), 'cada um adia só o próprio lembrete');
set role anon;
select pg_temp.recusa($$select * from public.contatos_cs$$, '42501', 'anon não lê contatos');
reset role;
