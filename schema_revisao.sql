-- =====================================================================
--  Etapa 2D: "Revisar meu cadastro".
--
--  ADITIVA: só ADD COLUMN e CREATE OR REPLACE FUNCTION. Nenhuma linha
--  existente é alterada. Idempotente.
--
--  Rodar DEPOIS de schema_etapas_em_ordem.sql e ANTES de publicar o app.
-- =====================================================================

alter table public.fichas_tecnicas
  add column if not exists alertas_confirmados text[] not null default '{}';

comment on column public.fichas_tecnicas.alertas_confirmados is 'chaves dos alertas do copo em que o lojista respondeu "está certo" (lib/sanidade.ts)';

-- ---------------------------------------------------------------------
--  trocar_insumo: nos copos da lista, sai um ingrediente e entra outro da
--  MESMA loja, com a quantidade já na unidade do novo. Tudo ou nada, com o
--  antes no histórico. "Desfazer" é a mesma função no sentido contrário.
--
--  p_itens: [{"id": "...", "quantidade": 0.03}, ...] — itens de copo que
--           hoje usam p_de. Falha inteira se algum não usar mais.
-- ---------------------------------------------------------------------
create or replace function public.trocar_insumo(
  p_de     uuid,
  p_para   uuid,
  p_itens  jsonb,
  p_motivo text default 'troca'
) returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_loja      uuid;
  v_lojas     integer;
  v_achados   integer;
  v_pedidos   integer;
  v_linhas    integer;
  v_antes     jsonb;
  v_depois    jsonb;
  v_historico uuid;
begin
  if p_de = p_para or p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0
     or p_motivo not in ('troca', 'desfazer') then
    raise exception 'trocar_insumo: formato inválido' using errcode = '22023';
  end if;

  -- Sempre na mesma ordem, para duas trocas ao mesmo tempo não se travarem.
  perform 1 from public.insumos where id in (p_de, p_para) order by id for update;
  select count(*), count(distinct restaurante_id) into v_achados, v_lojas
    from public.insumos where id in (p_de, p_para);
  if v_achados <> 2 or v_lojas <> 1 then
    raise exception 'trocar_insumo: ingrediente não encontrado' using errcode = 'P0002';
  end if;
  select restaurante_id into v_loja from public.insumos where id = p_de;

  select count(distinct e ->> 'id') into v_pedidos from jsonb_array_elements(p_itens) e;

  select jsonb_agg(jsonb_build_object(
           'id', f.id, 'ficha_tecnica_id', f.ficha_tecnica_id, 'quantidade', f.quantidade_utilizada) order by f.id)
    into v_antes
    from public.ingredientes_ficha f
   where f.insumo_id = p_de
     and f.id in (select (e ->> 'id')::uuid from jsonb_array_elements(p_itens) e);

  update public.ingredientes_ficha f
     set insumo_id = p_para, quantidade_utilizada = (e ->> 'quantidade')::numeric
    from jsonb_array_elements(p_itens) e
   where f.id = (e ->> 'id')::uuid and f.insumo_id = p_de;
  get diagnostics v_linhas = row_count;
  if v_linhas <> v_pedidos or v_pedidos <> jsonb_array_length(p_itens) then
    raise exception 'trocar_insumo: a lista de copos mudou' using errcode = 'P0001', hint = 'itens_mudaram';
  end if;

  select jsonb_agg(jsonb_build_object(
           'id', f.id, 'ficha_tecnica_id', f.ficha_tecnica_id, 'quantidade', f.quantidade_utilizada) order by f.id)
    into v_depois
    from public.ingredientes_ficha f
   where f.id in (select (e ->> 'id')::uuid from jsonb_array_elements(p_itens) e);

  insert into public.historico_cadastro (restaurante_id, motivo, antes, depois)
  values (v_loja, p_motivo,
          jsonb_build_object('troca', jsonb_build_object('de', p_de, 'para', p_para), 'itens', v_antes),
          jsonb_build_object('troca', jsonb_build_object('de', p_de, 'para', p_para), 'itens', v_depois))
  returning id into v_historico;

  return v_historico;
end;
$$;

comment on function public.trocar_insumo(uuid, uuid, jsonb, text) is
  'Nos copos da lista, troca um ingrediente por outro da mesma loja, numa transação, guardando o antes em historico_cadastro.';

revoke all on function public.trocar_insumo(uuid, uuid, jsonb, text) from public, anon;
grant execute on function public.trocar_insumo(uuid, uuid, jsonb, text) to authenticated;
