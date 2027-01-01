-- =====================================================================
--  Seed: cardápios modelo de marmita (P, M, G) e pizza (broto e grande,
--  três sabores) em `templates_ficha`.
--
--  Mesmo formato dos outros. `compra` aparece na comida que muda de peso
--  no preparo: 1 kg de arroz cru rende 2,5 kg pronto, então `quantidade`
--  é o que rende e as receitas usam o peso PRONTO.
--
--  GRAMATURAS e rendimentos: proposta aprovada em 30/12/2026. Os preços
--  são de EXEMPLO. As receitas antigas de pizza continuam na tabela, no
--  formato que o app ignora.
--
--  Idempotente: ON CONFLICT atualiza só estes nove. Nenhum DROP, nenhum DELETE.
-- =====================================================================

with catalogos(nicho, c) as (
  values
  ('marmitaria', '[
    {"nome":"Arroz",              "preco":6.00,   "quantidade":2.5,  "unidade":"kg","como_compra":"kg","categoria":"grao",   "compra":{"quantidade":1,"unidade":"kg"}},
    {"nome":"Feijão",             "preco":8.00,   "quantidade":2.2,  "unidade":"kg","como_compra":"kg","categoria":"grao",   "compra":{"quantidade":1,"unidade":"kg"}},
    {"nome":"Macarrão",           "preco":8.00,   "quantidade":2.2,  "unidade":"kg","como_compra":"kg","categoria":"grao",   "compra":{"quantidade":1,"unidade":"kg"}},
    {"nome":"Carne",              "preco":40.00,  "quantidade":0.75, "unidade":"kg","como_compra":"kg","categoria":"carne",  "compra":{"quantidade":1,"unidade":"kg"}},
    {"nome":"Salada",             "preco":12.00,  "quantidade":1,    "unidade":"kg","como_compra":"kg","categoria":"verdura"},
    {"nome":"Marmitex P",         "preco":60.00,  "quantidade":100,  "unidade":"un","como_compra":"pacote 100 un","categoria":"embalagem"},
    {"nome":"Marmitex M",         "preco":80.00,  "quantidade":100,  "unidade":"un","como_compra":"pacote 100 un","categoria":"embalagem"},
    {"nome":"Marmitex G",         "preco":110.00, "quantidade":100,  "unidade":"un","como_compra":"pacote 100 un","categoria":"embalagem"},
    {"nome":"Talher descartável", "preco":25.00,  "quantidade":100,  "unidade":"un","como_compra":"pacote 100 un","categoria":"embalagem"},
    {"nome":"Sacola kraft",       "preco":50.00,  "quantidade":100,  "unidade":"un","como_compra":"pacote 100 un","categoria":"embalagem"}
  ]'::jsonb),
  ('pizzaria', '[
    {"nome":"Massa de pizza",        "preco":8.00,   "quantidade":1,   "unidade":"kg","como_compra":"kg","categoria":"pao"},
    {"nome":"Molho de tomate",       "preco":12.00,  "quantidade":1,   "unidade":"kg","como_compra":"kg","categoria":"molho"},
    {"nome":"Orégano",               "preco":50.00,  "quantidade":1,   "unidade":"kg","como_compra":"kg","categoria":"seco"},
    {"nome":"Mussarela",             "preco":38.00,  "quantidade":1,   "unidade":"kg","como_compra":"kg","categoria":"queijo"},
    {"nome":"Calabresa",             "preco":30.00,  "quantidade":1,   "unidade":"kg","como_compra":"kg","categoria":"carne"},
    {"nome":"Cebola",                "preco":6.00,   "quantidade":1,   "unidade":"kg","como_compra":"kg","categoria":"verdura"},
    {"nome":"Peito de frango",       "preco":24.00,  "quantidade":0.7, "unidade":"kg","como_compra":"kg","categoria":"carne","compra":{"quantidade":1,"unidade":"kg"}},
    {"nome":"Requeijão",             "preco":30.00,  "quantidade":1,   "unidade":"kg","como_compra":"kg","categoria":"queijo"},
    {"nome":"Caixa de pizza broto",  "preco":160.00, "quantidade":100, "unidade":"un","como_compra":"pacote 100 un","categoria":"embalagem"},
    {"nome":"Caixa de pizza grande", "preco":260.00, "quantidade":100, "unidade":"un","como_compra":"pacote 100 un","categoria":"embalagem"}
  ]'::jsonb)
),
-- nicho, nome, ordem e o que vai: {"ingrediente": quantidade em g ou un}
receitas(nicho, nome, ordem, vai) as (
  values
  ('marmitaria', 'Marmita P', 1, '{"Arroz":150,"Feijão":100,"Carne":100,"Macarrão":60,"Salada":40,"Marmitex P":1,"Talher descartável":1,"Sacola kraft":1}'::jsonb),
  ('marmitaria', 'Marmita M', 2, '{"Arroz":220,"Feijão":140,"Carne":130,"Macarrão":90,"Salada":70,"Marmitex M":1,"Talher descartável":1,"Sacola kraft":1}'::jsonb),
  ('marmitaria', 'Marmita G', 3, '{"Arroz":300,"Feijão":200,"Carne":180,"Macarrão":130,"Salada":90,"Marmitex G":1,"Talher descartável":1,"Sacola kraft":1}'::jsonb),
  ('pizzaria', 'Mussarela broto',  1, '{"Massa de pizza":180,"Molho de tomate":50,"Orégano":1,"Mussarela":130,"Caixa de pizza broto":1}'::jsonb),
  ('pizzaria', 'Calabresa broto',  2, '{"Massa de pizza":180,"Molho de tomate":50,"Orégano":1,"Mussarela":60,"Calabresa":75,"Cebola":20,"Caixa de pizza broto":1}'::jsonb),
  ('pizzaria', 'Frango broto',     3, '{"Massa de pizza":180,"Molho de tomate":50,"Orégano":1,"Mussarela":40,"Peito de frango":90,"Requeijão":60,"Caixa de pizza broto":1}'::jsonb),
  ('pizzaria', 'Mussarela grande', 4, '{"Massa de pizza":350,"Molho de tomate":100,"Orégano":2,"Mussarela":250,"Caixa de pizza grande":1}'::jsonb),
  ('pizzaria', 'Calabresa grande', 5, '{"Massa de pizza":350,"Molho de tomate":100,"Orégano":2,"Mussarela":120,"Calabresa":150,"Cebola":40,"Caixa de pizza grande":1}'::jsonb),
  ('pizzaria', 'Frango grande',    6, '{"Massa de pizza":350,"Molho de tomate":100,"Orégano":2,"Mussarela":80,"Peito de frango":180,"Requeijão":120,"Caixa de pizza grande":1}'::jsonb)
)
insert into public.templates_ficha (nicho, nome_prato_modelo, insumos)
select
  r.nicho,
  r.nome,
  jsonb_build_object(
    'tamanho_ml',            null,
    'adicionais_gratis_max', 0,
    'ordem',                 r.ordem,
    'meta_lucro_sugerida',   null,
    'catalogo',              c.c,
    'itens',                 (select jsonb_agg(jsonb_build_object('nome', i ->> 'nome', 'quantidade', (r.vai ->> (i ->> 'nome'))::numeric, 'tipo', 'base') order by n)
                              from jsonb_array_elements(c.c) with ordinality as x(i, n) where r.vai ? (i ->> 'nome'))
  )
from receitas r
join catalogos c on c.nicho = r.nicho
on conflict (nicho, nome_prato_modelo) do update
  set insumos = excluded.insumos;
