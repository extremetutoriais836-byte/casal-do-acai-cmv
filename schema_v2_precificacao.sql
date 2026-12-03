-- =====================================================================
--  v2 da precificacao. Migracao ADITIVA: so ADD COLUMN / CREATE POLICY /
--  CREATE INDEX. Nenhum DROP, nenhum DELETE, nenhuma coluna renomeada.
--
--  Contas que ja existem continuam abrindo sem refazer nada, porque toda
--  coluna nova tem default ou aceita nulo. Duas consequencias visiveis,
--  de proposito:
--    - `folga_pct` nasce em 10, entao o custo mostrado sobe 10% para quem
--      ja usava o app. A tela de copos tem o interruptor para desligar.
--    - `adicionais_gratis_max` nasce em 0 e `tipo` nasce 'base', ou seja,
--      ninguem ganha custo de adicional sem antes cadastrar os seus.
--
--  Rode no SQL Editor do Supabase. Idempotente.
-- =====================================================================

-- ---------------------------------------------------------------- --
--  restaurantes: folga, estimativa de copos/mes, meta mensal e qual
--  copo e o principal na tela de resultado.
-- ---------------------------------------------------------------- --
alter table public.restaurantes
  add column if not exists folga_pct      numeric not null default 10
    check (folga_pct >= 0 and folga_pct <= 50),
  add column if not exists copos_mes      integer
    check (copos_mes is null or copos_mes > 0),
  add column if not exists meta_mensal    numeric
    check (meta_mensal is null or meta_mensal >= 0),
  add column if not exists copo_principal uuid references public.fichas_tecnicas(id);

comment on column public.restaurantes.folga_pct is
  'percentual de folga para sobra/pesagem, aplicado sobre o custo dos ingredientes';
comment on column public.restaurantes.copos_mes is
  'estimativa de copos vendidos por mes (rateio do custo fixo)';
comment on column public.restaurantes.meta_mensal is
  'quanto o lojista quer tirar por mes, em reais';
comment on column public.restaurantes.copo_principal is
  'ficha destacada no dashboard; null = a primeira por ordem';

-- ---------------------------------------------------------------- --
--  fichas_tecnicas: tamanho, limite de adicionais gratis, meta por
--  copo, ordem de exibicao e de qual template o copo veio.
-- ---------------------------------------------------------------- --
alter table public.fichas_tecnicas
  add column if not exists tamanho_ml            integer,
  add column if not exists adicionais_gratis_max integer not null default 0
    check (adicionais_gratis_max between 0 and 10),
  add column if not exists meta_lucro            numeric
    check (meta_lucro is null or meta_lucro >= 0),
  add column if not exists ordem                 integer not null default 0,
  add column if not exists origem_template       text;

comment on column public.fichas_tecnicas.tamanho_ml is
  'volume do copo em ml; usado para ordenar e nomear';
comment on column public.fichas_tecnicas.adicionais_gratis_max is
  'quantos adicionais gratis o cliente pode escolher neste copo';
comment on column public.fichas_tecnicas.meta_lucro is
  'override da meta de lucro da loja para este copo (R$)';
comment on column public.fichas_tecnicas.origem_template is
  'nome_prato_modelo do template que gerou a ficha; garante import idempotente';

-- ---------------------------------------------------------------- --
--  ingredientes_ficha: o que sempre vai no copo x o que o cliente
--  escolhe de graca. Default 'base' preserva o significado das linhas
--  que ja existem.
-- ---------------------------------------------------------------- --
alter table public.ingredientes_ficha
  add column if not exists tipo text not null default 'base'
    check (tipo in ('base','adicional_gratis'));

comment on column public.ingredientes_ficha.tipo is
  'base = sempre vai no copo | adicional_gratis = o cliente escolhe (conta os N mais caros)';

-- ---------------------------------------------------------------- --
--  templates_ficha: o cardapio padrao precisa ser legivel pelo app.
--  Leitura liberada para usuario autenticado; escrita so service role
--  (sem policy de insert/update/delete, de proposito).
-- ---------------------------------------------------------------- --
alter table public.templates_ficha enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename  = 'templates_ficha'
      and policyname = 'templates_leitura'
  ) then
    create policy templates_leitura on public.templates_ficha
      for select to authenticated using (true);
  end if;
end $$;

-- Import idempotente depende de achar a ficha pelo template de origem.
create index if not exists idx_fichas_origem_template
  on public.fichas_tecnicas (restaurante_id, origem_template);
