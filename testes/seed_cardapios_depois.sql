select pg_temp.confere(not exists (select nicho, nome_prato_modelo, insumos from public._antes_seed except select nicho, nome_prato_modelo, insumos from public.templates_ficha), 'nenhum cardápio modelo anterior mudou');
create temp view novos as select * from public.templates_ficha where nicho in ('hamburgueria', 'marmitaria', 'pizzaria') and jsonb_typeof(insumos) = 'object';
select pg_temp.confere((select string_agg(n::text, ',' order by nicho) = '3,3,6' from (select nicho, count(*) n from novos group by nicho) x), '3 lanches, 3 marmitas e 6 pizzas, sem repetir');
select pg_temp.confere((select bool_and(exists (select 1 from jsonb_array_elements(t.insumos -> 'catalogo') c where c ->> 'nome' = i ->> 'nome'))
  from novos t, jsonb_array_elements(t.insumos -> 'itens') i), 'todo item está no catálogo');
-- O custo aprovado, pelo próprio SQL: preço / rende / (1000 quando é kg) x quantidade.
create temp view custo as select t.nome_prato_modelo nome, round(sum((c ->> 'preco')::numeric / (c ->> 'quantidade')::numeric / case when c ->> 'unidade' = 'kg' then 1000 else 1 end * (i ->> 'quantidade')::numeric), 2) v
  from novos t, jsonb_array_elements(t.insumos -> 'itens') i join lateral jsonb_array_elements(t.insumos -> 'catalogo') c on c ->> 'nome' = i ->> 'nome' group by 1;
select pg_temp.confere((select jsonb_object_agg(nome, v) = '{"Hambúrguer simples":11.04,"Hambúrguer com bacon":12.39,"Combo com batata":2.88,"Marmita P":8.11,"Marmita M":10.69,"Marmita G":14.45,
  "Mussarela broto":8.63,"Calabresa broto":8.34,"Frango broto":10.10,"Mussarela grande":16.20,"Calabresa grande":16.00,"Frango grande":19.51}'::jsonb from custo), 'custos iguais aos aprovados (o combo soma o hambúrguer simples: 13,92)');
