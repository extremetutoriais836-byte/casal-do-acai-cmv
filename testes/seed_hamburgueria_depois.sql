select pg_temp.confere(not exists (select nicho, nome_prato_modelo, insumos from public._antes_seed except select nicho, nome_prato_modelo, insumos from public.templates_ficha), 'nenhum cardápio modelo anterior mudou');
select pg_temp.confere((select count(*) = 2 from public.templates_ficha where nicho = 'hamburgueria' and jsonb_typeof(insumos) = 'object'), 'dois lanches no formato novo, sem repetir');
select pg_temp.confere((select bool_and(exists (select 1 from jsonb_array_elements(t.insumos -> 'catalogo') c where c ->> 'nome' = i ->> 'nome'))
  from public.templates_ficha t, jsonb_array_elements(t.insumos -> 'itens') i where t.nicho = 'hamburgueria' and jsonb_typeof(t.insumos) = 'object'), 'todo item está no catálogo');
