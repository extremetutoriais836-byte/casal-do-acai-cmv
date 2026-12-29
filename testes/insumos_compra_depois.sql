\set VERBOSITY terse
create function pg_temp.confere(ok boolean, o_que text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FALHOU: %', o_que; end if; raise info 'ok: %', o_que; end $$;
-- Roda um comando que TEM de falhar com o código esperado.
create function pg_temp.recusa(cmd text, codigo text, o_que text) returns void language plpgsql as $$
begin
  begin execute cmd; exception when others then
    if sqlstate = codigo then raise info 'ok: %', o_que; return; end if;
    raise exception 'FALHOU: % (veio % %)', o_que, sqlstate, sqlerrm;
  end;
  raise exception 'FALHOU: % (foi aceito)', o_que;
end $$;

-- 1. Nada existente muda.
select pg_temp.confere(not exists ((table public.foto_antes except table public.vw_cmv_ficha) union all (table public.vw_cmv_ficha except table public.foto_antes)), 'custo de todas as fichas igual antes e depois');
select pg_temp.confere(not exists (select id, nome, como_compra, preco_pago, quantidade_embalagem, unidade_medida, custo_por_unidade, updated_at from public.foto_insumos
  except select id, nome, como_compra, preco_pago, quantidade_embalagem, unidade_medida, custo_por_unidade, updated_at from public.insumos), 'ingredientes antigos iguais');
select pg_temp.confere((select bool_and(categoria is null and compra_quantidade is null and compra_unidade is null and rendimento_origem is null and conferido_em is null and alertas_confirmados = '{}') from public.insumos), 'colunas novas nascem vazias');

-- 2. anon não executa nem lê.
select pg_temp.confere(not has_function_privilege('anon', 'public.corrigir_insumo(uuid,jsonb,jsonb)', 'execute'), 'anon não executa');
select pg_temp.confere(has_function_privilege('authenticated', 'public.corrigir_insumo(uuid,jsonb,jsonb)', 'execute'), 'quem está logado executa');
select pg_temp.confere(not has_table_privilege('anon', 'public.historico_cadastro', 'select'), 'anon não lê o histórico');
select pg_temp.confere(not (has_table_privilege('authenticated', 'public.historico_cadastro', 'update') or has_table_privilege('authenticated', 'public.historico_cadastro', 'delete')), 'histórico não se altera nem se apaga');

-- 3. Como a Loja A.
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';

select pg_temp.recusa($$select public.corrigir_insumo('10000000-0000-0000-0000-000000000001', '{"preco_pago": 1}', '[{"id":"30000000-0000-0000-0000-000000000001"}]')$$, 'P0001', 'faltou um copo na lista: recusa');
select pg_temp.recusa($$select public.corrigir_insumo('10000000-0000-0000-0000-000000000001', '{"preco_pago": 1}', '[{"id":"30000000-0000-0000-0000-000000000001"},{"id":"30000000-0000-0000-0000-000000000003"}]')$$, 'P0001', 'copo de outro ingrediente na lista: recusa');
select pg_temp.recusa($$select public.corrigir_insumo('10000000-0000-0000-0000-000000000001', '{"preco_pago": 1}', '[{"id":"30000000-0000-0000-0000-000000000001"},{"id":"30000000-0000-0000-0000-000000000001"}]')$$, 'P0001', 'copo repetido na lista: recusa');
select pg_temp.recusa($$select public.corrigir_insumo('10000000-0000-0000-0000-000000000001', '{"unidade_medida": "kg", "quantidade_embalagem": 0.9}', '[{"id":"30000000-0000-0000-0000-000000000001","quantidade":0.04},{"id":"30000000-0000-0000-0000-000000000002"}]')$$, 'P0001', 'mudou a unidade sem a quantidade de um copo: recusa');
select pg_temp.recusa($$select public.corrigir_insumo('10000000-0000-0000-0000-000000000001', '{"preco_pago": 1}', '[{"id":"30000000-0000-0000-0000-000000000001","quantidade":0},{"id":"30000000-0000-0000-0000-000000000002"}]')$$, '23514', 'quantidade zero no copo: recusa');
select pg_temp.recusa($$select public.corrigir_insumo('10000000-0000-0000-0000-000000000003', '{"preco_pago": 1}')$$, 'P0002', 'ingrediente de outra loja: não acha');
select pg_temp.confere((select preco_pago = 9.99 and quantidade_embalagem = 12 from public.insumos where nome = 'Banana') and (select count(*) = 0 from public.historico_cadastro), 'recusa não grava nada');

-- Banana errada -> certa: 12 un, R$ 9,99, 900 g; copos com 40 g e 50 g.
select public.corrigir_insumo('10000000-0000-0000-0000-000000000001',
  '{"unidade_medida":"kg","quantidade_embalagem":0.9,"compra_quantidade":12,"compra_unidade":"un","rendimento_origem":"medido","categoria":"fruta","alertas_confirmados":["a|1"],"conferido_em":"2026-12-29T12:00:00Z","restaurante_id":"00000000-0000-0000-0000-00000000000b"}',
  '[{"id":"30000000-0000-0000-0000-000000000001","quantidade":0.04},{"id":"30000000-0000-0000-0000-000000000002","quantidade":0.05}]') is not null as gravou \gset
select pg_temp.confere((select custo_por_unidade = 11.10 and restaurante_id = '00000000-0000-0000-0000-00000000000a' and nome = 'Banana' and compra_quantidade = 12 and alertas_confirmados = '{a|1}' from public.insumos where nome = 'Banana'), 'banana corrigida: R$ 11,10 o quilo');
select pg_temp.confere((select round(sum(f.quantidade_utilizada * i.custo_por_unidade), 4) = 0.444 from public.ingredientes_ficha f join public.insumos i on i.id = f.insumo_id where f.id = '30000000-0000-0000-0000-000000000001'), '40 g de banana = R$ 0,444');

-- Desfazer com o "antes" do histórico devolve os valores exatos.
select public.corrigir_insumo('10000000-0000-0000-0000-000000000001', (antes -> 'insumo') || '{"motivo":"desfazer"}', antes -> 'itens') is not null as desfez
  from public.historico_cadastro order by criado_em desc limit 1 \gset
reset role;
select pg_temp.confere(not exists (select nome, preco_pago, quantidade_embalagem, unidade_medida, custo_por_unidade from public.foto_insumos
  except select nome, preco_pago, quantidade_embalagem, unidade_medida, custo_por_unidade from public.insumos), 'desfazer devolve o ingrediente exato');
select pg_temp.confere((select compra_quantidade is null and compra_unidade is null and rendimento_origem is null and conferido_em is null and alertas_confirmados = '{}' from public.insumos where nome = 'Banana'), 'desfazer limpa as colunas novas');
select pg_temp.confere(not exists (table public.foto_antes except table public.vw_cmv_ficha), 'desfazer devolve o custo dos copos');

-- 4. A Loja B não vê o histórico da A.
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select pg_temp.confere((select count(*) = 0 from public.historico_cadastro), 'outra loja não vê o histórico');
select pg_temp.recusa($$insert into public.historico_cadastro (restaurante_id, motivo, antes, depois) values ('00000000-0000-0000-0000-00000000000a', 'x', '{}', '{}')$$, '42501', 'outra loja não insere no histórico');
-- Ingrediente sem copo: lista vazia.
select public.corrigir_insumo('10000000-0000-0000-0000-000000000003', '{"preco_pago": 15}') is not null as semcopo \gset
select pg_temp.confere((select preco_pago = 15 and nome = 'Granola' from public.insumos), 'ingrediente sem copo edita só o que veio');
