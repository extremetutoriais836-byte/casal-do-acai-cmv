-- =====================================================================
--  SÓ LEITURA. Rodar ANTES e DEPOIS das migrações da Etapa 1 e comparar.
--  As duas saídas têm de ser iguais. Guarde a de antes: é também o que
--  permite devolver cada conta ao que era.
--
--  Rode as duas com pouco intervalo: se um cliente pagar, assinar ou editar
--  um ingrediente entre uma e outra, a diferença é dele, não da migração.
-- =====================================================================

-- 1. Uma impressão digital por tabela (muda se qualquer valor mudar).
select 'restaurantes' as tabela, count(*) as linhas, md5(string_agg(t, '|' order by t)) as digital
  from (select (to_jsonb(r) - 'link_teste' - 'feedback_pendente' - 'checkout_desde' - 'ultima_visita')::text t from public.restaurantes r) x
union all select 'compras', count(*), md5(string_agg(to_jsonb(c)::text, '|' order by c.id)) from public.compras c
union all select 'insumos', count(*), md5(string_agg(to_jsonb(i)::text, '|' order by i.id)) from public.insumos i
union all select 'fichas_tecnicas', count(*), md5(string_agg(to_jsonb(f)::text, '|' order by f.id)) from public.fichas_tecnicas f
union all select 'ingredientes_ficha', count(*), md5(string_agg(to_jsonb(g)::text, '|' order by g.id)) from public.ingredientes_ficha g
union all select 'custos_fixos', count(*), md5(string_agg(to_jsonb(u)::text, '|' order by u.id)) from public.custos_fixos u
union all select 'config_app', count(*), md5(string_agg(to_jsonb(k)::text, '|' order by k.chave)) from public.config_app k
order by 1;

-- 2. O que a regra manda preservar, conta a conta. Exportar e guardar.
select id, acesso, acesso_ate, acesso_liberado_em, bloqueado, assinatura_status, teste_ate,
       asaas_customer_id, asaas_assinatura_id, cartao_final, plano, trial_fim
  from public.restaurantes order by id;
