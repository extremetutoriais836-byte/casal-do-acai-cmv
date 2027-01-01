-- =====================================================================
--  Seed: cardápio modelo de hamburgueria em `templates_ficha` (2 lanches).
--
--  Mesmo formato do de açaiteria: `catalogo` (9 ingredientes, preços de
--  EXEMPLO) + `itens`. `categoria` diz se é comida ou embalagem.
--
--  GRAMATURAS: proposta aprovada em 30/12/2026 (peso cru):
--    carne 150 g, queijo 30 g, alface 15 g, tomate 25 g, molho 20 g,
--    bacon 30 g no segundo. O combo com batata entra na Etapa 5B.
--
--  As receitas antigas (X-Burger, X-Salada, X-Bacon) continuam na tabela,
--  no formato antigo, que o app ignora.
--
--  Idempotente: ON CONFLICT atualiza só estes dois. Nenhum DROP, nenhum DELETE.
-- =====================================================================

with catalogo(c) as (
  values ('[
    {"nome":"Pão de hambúrguer",   "preco":18.00, "quantidade":10,  "unidade":"un","como_compra":"pacote 10 un",  "categoria":"pao"},
    {"nome":"Carne do hambúrguer", "preco":38.00, "quantidade":1,   "unidade":"kg","como_compra":"kg",            "categoria":"carne"},
    {"nome":"Queijo mussarela",    "preco":42.00, "quantidade":1,   "unidade":"kg","como_compra":"kg",            "categoria":"queijo"},
    {"nome":"Alface",              "preco":12.00, "quantidade":1,   "unidade":"kg","como_compra":"kg",            "categoria":"verdura"},
    {"nome":"Tomate",              "preco":8.00,  "quantidade":1,   "unidade":"kg","como_compra":"kg",            "categoria":"verdura"},
    {"nome":"Molho da casa",       "preco":25.00, "quantidade":1,   "unidade":"kg","como_compra":"kg",            "categoria":"molho"},
    {"nome":"Bacon",               "preco":45.00, "quantidade":1,   "unidade":"kg","como_compra":"kg",            "categoria":"carne"},
    {"nome":"Caixa de hambúrguer", "preco":90.00, "quantidade":100, "unidade":"un","como_compra":"pacote 100 un", "categoria":"embalagem"},
    {"nome":"Sacola kraft",        "preco":50.00, "quantidade":100, "unidade":"un","como_compra":"pacote 100 un", "categoria":"embalagem"}
  ]'::jsonb)
),
comum(i) as (
  values ('[
    {"nome":"Pão de hambúrguer",   "quantidade":1,   "tipo":"base"},
    {"nome":"Carne do hambúrguer", "quantidade":150, "tipo":"base"},
    {"nome":"Queijo mussarela",    "quantidade":30,  "tipo":"base"},
    {"nome":"Alface",              "quantidade":15,  "tipo":"base"},
    {"nome":"Tomate",              "quantidade":25,  "tipo":"base"},
    {"nome":"Molho da casa",       "quantidade":20,  "tipo":"base"},
    {"nome":"Caixa de hambúrguer", "quantidade":1,   "tipo":"base"},
    {"nome":"Sacola kraft",        "quantidade":1,   "tipo":"base"}
  ]'::jsonb)
),
lanches(nome, ordem, extra) as (
  values
    ('Hambúrguer simples',   1, '[]'::jsonb),
    ('Hambúrguer com bacon', 2, '[{"nome":"Bacon","quantidade":30,"tipo":"base"}]'::jsonb)
)
insert into public.templates_ficha (nicho, nome_prato_modelo, insumos)
select
  'hamburgueria',
  l.nome,
  jsonb_build_object(
    'tamanho_ml',            null,
    'adicionais_gratis_max', 0,
    'ordem',                 l.ordem,
    'meta_lucro_sugerida',   null,
    'catalogo',              (select c from catalogo),
    'itens',                 (select i from comum) || l.extra
  )
from lanches l
on conflict (nicho, nome_prato_modelo) do update
  set insumos = excluded.insumos;
