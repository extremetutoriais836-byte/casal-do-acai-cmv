-- =====================================================================
--  Etapa 2C-2: primeiro os ingredientes, depois os copos.
--
--  ADITIVA: só ADD COLUMN, CREATE OR REPLACE FUNCTION e um INSERT de
--  config. Nenhuma linha existente é alterada. Idempotente.
--
--  Conta criada antes de `etapas_em_ordem_desde` nunca é trancada.
--
--  Rodar DEPOIS de schema_itens_cardapio.sql e ANTES de publicar o app.
-- =====================================================================

alter table public.restaurantes
  add column if not exists insumos_concluidos_em timestamptz;

alter table public.insumos
  add column if not exists oculto boolean not null default false;

comment on column public.restaurantes.insumos_concluidos_em is 'quando tocou em "Já cadastrei tudo o que uso"; não volta a fechar';
comment on column public.insumos.oculto                     is '"Não uso": some das listas, sem apagar o ingrediente';

-- ---------------------------------------------------------------------
--  ocultar_insumo: "Não uso". Tira o ingrediente dos copos do CARDÁPIO
--  PADRÃO e o esconde, numa transação, guardando o antes no histórico.
--  Se ele está num copo que o lojista criou, recusa: esse copo é dele.
-- ---------------------------------------------------------------------
create or replace function public.ocultar_insumo(p_insumo_id uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_antes     public.insumos%rowtype;
  v_depois    public.insumos%rowtype;
  v_itens     jsonb;
  v_historico uuid;
begin
  select * into v_antes from public.insumos where id = p_insumo_id for update;
  if not found then
    raise exception 'ocultar_insumo: ingrediente não encontrado' using errcode = 'P0002';
  end if;

  if exists (
    select 1 from public.ingredientes_ficha i
    join public.fichas_tecnicas f on f.id = i.ficha_tecnica_id
    where i.insumo_id = p_insumo_id and f.origem_template is null
  ) then
    raise exception 'ocultar_insumo: está em copo criado pelo lojista' using errcode = 'P0001', hint = 'em_copo_proprio';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', id, 'ficha_tecnica_id', ficha_tecnica_id, 'quantidade', quantidade_utilizada, 'tipo', tipo) order by id), '[]'::jsonb)
    into v_itens
    from public.ingredientes_ficha where insumo_id = p_insumo_id;

  delete from public.ingredientes_ficha where insumo_id = p_insumo_id;

  update public.insumos set oculto = true, updated_at = now()
   where id = p_insumo_id
  returning * into v_depois;

  insert into public.historico_cadastro (restaurante_id, motivo, antes, depois)
  values (
    v_antes.restaurante_id,
    'nao_uso',
    jsonb_build_object('insumo', to_jsonb(v_antes),  'itens', v_itens),
    jsonb_build_object('insumo', to_jsonb(v_depois), 'itens', '[]'::jsonb)
  )
  returning id into v_historico;

  return v_historico;
end;
$$;

comment on function public.ocultar_insumo(uuid) is
  '"Não uso": tira o ingrediente dos copos do cardápio padrão e o esconde, guardando o antes em historico_cadastro.';

revoke all on function public.ocultar_insumo(uuid) from public, anon;
grant execute on function public.ocultar_insumo(uuid) to authenticated;

-- Só conta criada a partir daqui segue as etapas em ordem.
insert into public.config_app (chave, valor)
values ('etapas_em_ordem_desde', to_jsonb(now()))
on conflict (chave) do nothing;
