-- =====================================================================
--  Etapa 3B: quem já usa decide quando mudar para a conta nova do CMV.
--
--  ADITIVA: só ADD COLUMN e CREATE OR REPLACE FUNCTION. Todas as contas
--  ficam na regra 1, a de sempre, com o mesmo preço. Idempotente.
--
--  O padrão das contas NOVAS também continua 1: passar para 2 é outro
--  comando, com aprovação própria, e não está neste arquivo.
--
--  Rodar DEPOIS de schema_insumos_compra.sql e ANTES de publicar o app: a
--  leitura do cardápio e do restaurante pede as colunas.
-- =====================================================================

alter table public.restaurantes
  add column if not exists regra_cmv smallint not null default 1 check (regra_cmv in (1, 2));

alter table public.fichas_tecnicas
  add column if not exists adicionais_media_qtd numeric(4,2) check (adicionais_media_qtd >= 0),
  add column if not exists adicional_repete boolean not null default false;

alter table public.ingredientes_ficha
  add column if not exists quase_sempre boolean not null default false;

comment on column public.restaurantes.regra_cmv                is '1 = conta os adicionais mais caros; 2 = conta o consumo (lib/calculo.ts)';
comment on column public.fichas_tecnicas.adicionais_media_qtd  is 'quantos adicionais grátis o cliente costuma pegar; null = o máximo';
comment on column public.fichas_tecnicas.adicional_repete      is 'o cliente pode repetir o mesmo adicional (pior caso)';
comment on column public.ingredientes_ficha.quase_sempre       is 'adicional grátis que quase todo mundo pega';

-- ---------------------------------------------------------------------
--  trocar_regra_cmv: a loja inteira muda de conta, guardando o antes no
--  histórico. Voltar é a mesma função com 1. Só mexe na própria loja.
--  Devolve o id do histórico, ou null se já estava nessa conta.
-- ---------------------------------------------------------------------
create or replace function public.trocar_regra_cmv(p_regra integer)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_loja      uuid := auth.uid();
  v_antes     smallint;
  v_historico uuid;
begin
  if p_regra is null or p_regra not in (1, 2) then
    raise exception 'trocar_regra_cmv: conta inválida' using errcode = '22023';
  end if;

  select regra_cmv into v_antes from public.restaurantes where id = v_loja for update;
  if not found then
    raise exception 'trocar_regra_cmv: loja não encontrada' using errcode = 'P0002';
  end if;
  if v_antes = p_regra then
    return null;
  end if;

  update public.restaurantes set regra_cmv = p_regra where id = v_loja;

  insert into public.historico_cadastro (restaurante_id, motivo, antes, depois)
  values (v_loja, case when p_regra = 1 then 'desfazer' else 'regra_cmv' end,
          jsonb_build_object('regra', v_antes), jsonb_build_object('regra', p_regra))
  returning id into v_historico;

  return v_historico;
end;
$$;

comment on function public.trocar_regra_cmv(integer) is
  'Muda a conta do CMV da própria loja (1 ou 2), numa transação, guardando o antes em historico_cadastro.';

revoke all on function public.trocar_regra_cmv(integer) from public, anon;
grant execute on function public.trocar_regra_cmv(integer) to authenticated;
