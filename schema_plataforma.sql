-- =====================================================================
--  Migração: em qual app a loja vende (iFood, 99Food, Keeta) e qual plano.
--  Rode no SQL Editor do Supabase, DEPOIS do schema_entrega.sql. Idempotente.
--
--  A taxa que entra no preço continua em taxa_plataforma (com
--  modelo_entrega = 'plataforma'). Estas colunas guardam de onde ela veio,
--  para a tela dizer "seu preço no 99Food" e marcar o plano escolhido.
--
--  plataforma       = id do catálogo (lib/plataformas.ts ou config_app.plataformas)
--  plano_plataforma = id do plano dentro do app; null = taxa digitada à mão
--
--  Contas antigas ficam com plataforma = null e o app lê como iFood,
--  exatamente como antes. Nada muda no preço delas.
-- =====================================================================

alter table public.restaurantes
  add column if not exists plataforma       text,
  add column if not exists plano_plataforma text;

comment on column public.restaurantes.plataforma       is 'app de venda: ifood | 99food | keeta (ou id do catalogo em config_app.plataformas); null = ifood legado';
comment on column public.restaurantes.plano_plataforma is 'id do plano dentro do app; null = taxa digitada pelo lojista';

-- Sem check de valores: o catálogo é editável em config_app.plataformas,
-- então um app novo não pode exigir migração. A RLS da tabela já vale
-- para estas colunas (o dono só altera a própria linha).
