-- =====================================================================
--  Seed: cardapio padrao de acaiteria em `templates_ficha` (4 copos).
--
--  Cada registro carrega o MESMO `catalogo` (14 insumos, precos de
--  EXEMPLO) mais a lista de itens daquele copo. O importador deduplica
--  os insumos por nome, entao repetir o catalogo nao cria nada em
--  dobro -- e qualquer copo, sozinho, basta para montar a conta inteira.
--  O catalogo e escrito UMA vez aqui e replicado pelo proprio SQL, para
--  nao haver quatro copias para manter em sincronia.
--
--  GRAMATURAS -- o que e confirmado e o que e proposta:
--    300 ml = 160 g de acai  -> confirmado (metodo Casal do Acai)
--    1 L    = 800 g de acai  -> confirmado
--    500 ml = 280 g          -> PROPOSTA, confirmar antes do deploy final
--    700 ml = 400 g          -> PROPOSTA, confirmar antes do deploy final
--  A pacoca entra com menos gramas que os outros adicionais em todos os
--  tamanhos (e po, nao fruta): 20 g no copo de 300 ml e confirmado;
--  25 / 35 / 40 g nos outros tres seguem a mesma proporcao (2/3) e sao
--  proposta tambem.
--
--  Idempotente: ON CONFLICT (nicho, nome_prato_modelo) ATUALIZA o
--  payload, para a seed poder ser corrigida sem apagar nada.
--  Nenhum DROP, nenhum DELETE.
-- =====================================================================

with catalogo(c) as (
  values ('[
    {"nome":"Açaí (polpa)",        "preco":98.00,   "quantidade":10,   "unidade":"kg","como_compra":"caixa 10 kg"},
    {"nome":"Leite em pó",         "preco":27.50,   "quantidade":1,    "unidade":"kg","como_compra":"pacote 1 kg"},
    {"nome":"Creme de ninho",      "preco":221.00,  "quantidade":2.6,  "unidade":"kg","como_compra":"pote 2,6 kg"},
    {"nome":"Leite condensado",    "preco":9.50,    "quantidade":395,  "unidade":"g", "como_compra":"caixa 395 g"},
    {"nome":"Banana",              "preco":15.00,   "quantidade":1,    "unidade":"kg","como_compra":"kg"},
    {"nome":"Morango",             "preco":25.00,   "quantidade":1,    "unidade":"kg","como_compra":"kg"},
    {"nome":"Granola",             "preco":14.00,   "quantidade":1,    "unidade":"kg","como_compra":"pacote 1 kg"},
    {"nome":"Paçoca",              "preco":18.00,   "quantidade":1,    "unidade":"kg","como_compra":"pacote 1 kg"},
    {"nome":"Copo 300 ml + tampa", "preco":100.00,  "quantidade":100,  "unidade":"un","como_compra":"pacote 100 un"},
    {"nome":"Copo 500 ml + tampa", "preco":120.00,  "quantidade":100,  "unidade":"un","como_compra":"pacote 100 un"},
    {"nome":"Copo 700 ml + tampa", "preco":150.00,  "quantidade":100,  "unidade":"un","como_compra":"pacote 100 un"},
    {"nome":"Copo 1 L + tampa",    "preco":190.00,  "quantidade":100,  "unidade":"un","como_compra":"pacote 100 un"},
    {"nome":"Colher",              "preco":83.00,   "quantidade":500,  "unidade":"un","como_compra":"caixa 500 un"},
    {"nome":"Saco kraft",          "preco":1000.00, "quantidade":5000, "unidade":"un","como_compra":"fardo 5.000 un"}
  ]'::jsonb)
),

-- Um copo por linha: nome, volume, acai, leite em po, adicional comum,
-- pacoca, maximo de adicionais gratis, embalagem, ordem na tela e meta
-- de lucro sugerida (so o 300 ml traz sugestao, usada no onboarding).
copos(nome, ml, acai, leite, adic, pacoca, maxad, embalagem, ordem, meta) as (
  values
    ('Copo de açaí 300 ml',  300,  160, 10, 30, 20, 3, 'Copo 300 ml + tampa', 1, 5.00::numeric),
    ('Copo de açaí 500 ml',  500,  280, 15, 40, 25, 3, 'Copo 500 ml + tampa', 2, null::numeric),
    ('Copo de açaí 700 ml',  700,  400, 20, 50, 35, 4, 'Copo 700 ml + tampa', 3, null::numeric),
    ('Copo de açaí 1 litro', 1000, 800, 30, 60, 40, 4, 'Copo 1 L + tampa',    4, null::numeric)
)

insert into public.templates_ficha (nicho, nome_prato_modelo, insumos)
select
  'acaiteria',
  k.nome,
  jsonb_build_object(
    'tamanho_ml',            k.ml,
    'adicionais_gratis_max', k.maxad,
    'ordem',                 k.ordem,
    'meta_lucro_sugerida',   k.meta,
    'catalogo',              (select c from catalogo),
    'itens', jsonb_build_array(
      -- O QUE SEMPRE VAI
      jsonb_build_object('nome','Açaí (polpa)', 'quantidade',k.acai,  'tipo','base'),
      jsonb_build_object('nome','Leite em pó',  'quantidade',k.leite, 'tipo','base'),
      jsonb_build_object('nome',k.embalagem,    'quantidade',1,       'tipo','base'),
      jsonb_build_object('nome','Colher',       'quantidade',1,       'tipo','base'),
      jsonb_build_object('nome','Saco kraft',   'quantidade',1,       'tipo','base'),
      -- ADICIONAIS GRATIS (o motor conta os `maxad` mais caros)
      jsonb_build_object('nome','Creme de ninho',  'quantidade',k.adic,   'tipo','adicional_gratis'),
      jsonb_build_object('nome','Leite condensado','quantidade',k.adic,   'tipo','adicional_gratis'),
      jsonb_build_object('nome','Banana',          'quantidade',k.adic,   'tipo','adicional_gratis'),
      jsonb_build_object('nome','Morango',         'quantidade',k.adic,   'tipo','adicional_gratis'),
      jsonb_build_object('nome','Granola',         'quantidade',k.adic,   'tipo','adicional_gratis'),
      jsonb_build_object('nome','Paçoca',          'quantidade',k.pacoca, 'tipo','adicional_gratis')
    )
  )
from copos k
on conflict (nicho, nome_prato_modelo) do update
  set insumos = excluded.insumos;
