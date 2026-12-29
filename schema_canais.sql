-- =====================================================================
--  Etapa 3C: preço por canal (iFood, 99Food, Keeta e balcão).
--
--  ADITIVA: CREATE TABLE/POLICY e INSERT só na tabela nova. As colunas
--  `plataforma`, `modelo_entrega`, `taxa_plataforma` e `taxa_entrega` de
--  `restaurantes` ficam como estão. Idempotente.
--
--  Conta que já existe entra com o canal que usa hoje e a MESMA taxa que o
--  app já aplica (regra de lib/calculo.ts, `taxaEntrega`), para o preço não
--  mudar um centavo; o balcão entra ligado, com taxa 0. Conta criada depois
--  não tem linha aqui até mexer na tela: o app usa as taxas de referência.
--
--  Rodar DEPOIS de schema_multitenant.sql e ANTES de publicar o app.
-- =====================================================================

create table if not exists public.canais_venda (
  restaurante_id   uuid not null references public.restaurantes(id) on delete cascade,
  canal            text not null check (canal in ('balcao', 'ifood', '99food', 'keeta')),
  ativo            boolean not null default false,
  modelo           text check (modelo in ('propria', 'plataforma')),
  taxa_pct         numeric check (taxa_pct >= 0 and taxa_pct < 100),
  custo_por_pedido numeric not null default 0 check (custo_por_pedido >= 0 and custo_por_pedido <= 100),
  itens_por_pedido numeric not null default 1 check (itens_por_pedido >= 1 and itens_por_pedido <= 100),
  primary key (restaurante_id, canal)
);

comment on table  public.canais_venda                  is 'onde a loja vende e quanto cada lugar fica de cada venda';
comment on column public.canais_venda.modelo           is 'quem entrega: propria | plataforma; null no balcão';
comment on column public.canais_venda.taxa_pct         is 'total que o canal fica de cada venda, em %; null = o lojista ainda não digitou';
comment on column public.canais_venda.custo_por_pedido is 'entrega cobrada da loja por pedido (99Food com entrega da 99)';
comment on column public.canais_venda.itens_por_pedido is 'média de itens por pedido, para dividir o custo da entrega';

alter table public.canais_venda enable row level security;

-- Sem delete: desligar é `ativo = false`.
revoke all on public.canais_venda from anon, authenticated;
grant select, insert, update on public.canais_venda to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public'
                 and tablename = 'canais_venda' and policyname = 'canais da minha loja') then
    create policy "canais da minha loja" on public.canais_venda
      for all to authenticated
      using (restaurante_id = auth.uid() or public.tem_acesso_loja(restaurante_id, 'operador'))
      with check (restaurante_id = auth.uid() or public.tem_acesso_loja(restaurante_id, 'gerente'));
  end if;

  -- Só na primeira vez: rodar de novo não pode transformar em "conta antiga"
  -- quem se cadastrou depois.
  if not exists (select 1 from public.canais_venda) then
    insert into public.canais_venda (restaurante_id, canal, ativo, modelo, taxa_pct)
    select id, coalesce(plataforma, 'ifood'), true, modelo_entrega,
           coalesce(taxa_entrega, case when modelo_entrega = 'propria' then 15.5 else taxa_plataforma end)
      from public.restaurantes
    union all
    select id, 'balcao', true, null, 0
      from public.restaurantes;
  end if;
end $$;
