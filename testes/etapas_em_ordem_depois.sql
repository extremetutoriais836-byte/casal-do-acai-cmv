-- 1. Nada existente muda.
select pg_temp.confere(not exists (table public.foto_antes except table public.vw_cmv_ficha), 'custo de todas as fichas igual');
select pg_temp.confere((select bool_and(insumos_concluidos_em is null) from public.restaurantes) and (select bool_and(not oculto) from public.insumos), 'colunas novas sem nada marcado');
select pg_temp.confere((select (valor #>> '{}')::timestamptz <= now() from public.config_app where chave = 'etapas_em_ordem_desde'), 'data de corte gravada, legível');
select pg_temp.confere(not has_function_privilege('anon', 'public.ocultar_insumo(uuid)', 'execute'), 'anon não executa');

-- 2. "Não uso". Copo 300 veio do cardápio padrão; Copo 500 é do lojista.
update public.fichas_tecnicas set origem_template = 'Copo 300' where id = '20000000-0000-0000-0000-000000000001';
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select pg_temp.recusa($$select public.ocultar_insumo('10000000-0000-0000-0000-000000000001')$$, 'P0001', 'está em copo do lojista: recusa');
select pg_temp.confere((select count(*) = 3 from public.ingredientes_ficha), 'recusa não tira nada de copo nenhum');
select pg_temp.recusa($$select public.ocultar_insumo('10000000-0000-0000-0000-000000000003')$$, 'P0002', 'ingrediente de outra loja: não acha');
select public.ocultar_insumo('10000000-0000-0000-0000-000000000002') is not null as ok \gset
select pg_temp.confere((select oculto and preco_pago = 98 from public.insumos where nome = 'Açaí'), 'escondido, sem apagar o ingrediente');
select pg_temp.confere((select count(*) = 2 from public.ingredientes_ficha), 'saiu só dos copos do cardápio padrão');
select pg_temp.confere((select antes #>> '{itens,0,quantidade}' = '0.1600' and depois -> 'itens' = '[]' from public.historico_cadastro where motivo = 'nao_uso'), 'histórico guarda o que saiu');
-- corrigir_insumo segue funcionando com a coluna nova.
select public.corrigir_insumo('10000000-0000-0000-0000-000000000002', '{"preco_pago": 99}') is not null as ok \gset
select pg_temp.confere((select oculto and preco_pago = 99 from public.insumos where nome = 'Açaí'), 'corrigir_insumo não mexe no oculto');
update public.restaurantes set insumos_concluidos_em = now() where id = auth.uid();
select pg_temp.confere((select insumos_concluidos_em is not null from public.restaurantes), 'a conta conclui a própria etapa 1');
