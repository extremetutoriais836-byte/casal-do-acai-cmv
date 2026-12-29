-- =====================================================================
--  Etapa 2C: o que veio da loja, separado do que dá para usar.
--
--  ADITIVA: só ADD COLUMN, CREATE TABLE/INDEX/POLICY/FUNCTION. Nenhuma
--  linha existente é alterada. Idempotente.
--
--  `insumos.quantidade_embalagem` e `unidade_medida` guardam o que é
--  APROVEITÁVEL (0,9 kg de banana sem casca); `compra_*` guarda o que veio
--  da loja (12 unidades). Assim `custo_por_unidade` (coluna gerada), a view
--  vw_cmv_ficha e o motor continuam iguais, e a perda entra uma vez só.
--  Colunas novas vazias = comprado e usado na mesma medida, que é o caso de
--  todo cadastro anterior a esta migração.
--
--  Rodar DEPOIS de schema_multitenant.sql (usa tem_acesso_loja), ANTES de
--  publicar o app que lê estas colunas.
-- =====================================================================

alter table public.insumos
  add column if not exists categoria text,
  add column if not exists compra_quantidade numeric(12,4)
    check (compra_quantidade > 0),
  add column if not exists compra_unidade text
    check (compra_unidade in ('un','duzia','bandeja','caixa','pacote','kg','g','L','ml')),
  add column if not exists rendimento_origem text
    check (rendimento_origem in ('medido','estimado')),
  add column if not exists alertas_confirmados text[] not null default '{}',
  add column if not exists conferido_em timestamptz;

comment on column public.insumos.categoria           is 'fruta, gelado, embalagem... null = sugerida pelo nome; ''outro'' = o lojista disse que não se encaixa';
comment on column public.insumos.compra_quantidade   is 'quanto veio da loja (12); null = comprado e usado na mesma medida';
comment on column public.insumos.compra_unidade      is 'forma da compra: un, duzia, bandeja, caixa, pacote, kg, g, L, ml';
comment on column public.insumos.rendimento_origem   is 'medido = o lojista pesou ou contou; estimado = usou o peso médio; null = não informou rendimento';
comment on column public.insumos.alertas_confirmados is 'chaves dos alertas em que o lojista respondeu "está certo" (lib/sanidade.ts)';
comment on column public.insumos.conferido_em        is 'última vez que o lojista viu a conta e disse "está certo"';

-- ---------------------------------------------------------------------
--  Histórico: o "antes" de cada correção. Só lê e insere.
-- ---------------------------------------------------------------------
create table if not exists public.historico_cadastro (
  id             uuid primary key default gen_random_uuid(),
  restaurante_id uuid not null references public.restaurantes(id) on delete cascade,
  motivo         text not null,
  antes          jsonb not null,
  depois         jsonb not null,
  criado_em      timestamptz not null default now()
);

create index if not exists idx_historico_cadastro_restaurante
  on public.historico_cadastro (restaurante_id, criado_em desc);

alter table public.historico_cadastro enable row level security;

revoke all on public.historico_cadastro from anon, authenticated;
grant select, insert on public.historico_cadastro to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public'
                 and tablename = 'historico_cadastro' and policyname = 'historico: a conta le') then
    create policy "historico: a conta le" on public.historico_cadastro
      for select to authenticated
      using (restaurante_id = auth.uid() or public.tem_acesso_loja(restaurante_id, 'operador'));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public'
                 and tablename = 'historico_cadastro' and policyname = 'historico: a conta insere') then
    create policy "historico: a conta insere" on public.historico_cadastro
      for insert to authenticated
      with check (restaurante_id = auth.uid() or public.tem_acesso_loja(restaurante_id, 'gerente'));
  end if;
end $$;

-- ---------------------------------------------------------------------
--  corrigir_insumo: ingrediente e TODOS os itens que o usam, juntos.
--
--  p_dados: só as chaves presentes são gravadas (null grava null).
--  p_itens: [{"id": "...", "quantidade": 0.04}, ...] com TODOS os itens de
--           copo que usam o ingrediente. Sem "quantidade" = fica como está,
--           o que só é aceito quando a unidade do ingrediente não muda.
--
--  Falha inteira (nada é gravado) se faltar ou sobrar item na lista.
--  Devolve o id da linha de histórico.
-- ---------------------------------------------------------------------
create or replace function public.corrigir_insumo(
  p_insumo_id uuid,
  p_dados     jsonb,
  p_itens     jsonb default '[]'::jsonb
) returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_antes     public.insumos%rowtype;
  v_depois    public.insumos%rowtype;
  v_itens     jsonb;
  v_itens_dep jsonb;
  v_historico uuid;
  v_linhas    integer;
begin
  if p_dados is null or jsonb_typeof(p_dados) <> 'object'
     or p_itens is null or jsonb_typeof(p_itens) <> 'array' then
    raise exception 'corrigir_insumo: formato inválido' using errcode = '22023';
  end if;

  -- FOR UPDATE também segura quem tentar pôr este ingrediente num copo agora
  -- (a chave estrangeira precisa de uma trava na mesma linha).
  select * into v_antes from public.insumos where id = p_insumo_id for update;
  if not found then
    raise exception 'corrigir_insumo: ingrediente não encontrado' using errcode = 'P0002';
  end if;

  perform 1 from public.ingredientes_ficha where insumo_id = p_insumo_id for update;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', id, 'ficha_tecnica_id', ficha_tecnica_id, 'quantidade', quantidade_utilizada) order by id), '[]'::jsonb)
    into v_itens
    from public.ingredientes_ficha where insumo_id = p_insumo_id;

  -- A lista recebida tem de ser exatamente a que existe, sem repetir.
  if (select count(*) from jsonb_array_elements(p_itens)) <> jsonb_array_length(v_itens)
     or exists (
       select e ->> 'id' from jsonb_array_elements(v_itens) e
       except
       select e ->> 'id' from jsonb_array_elements(p_itens) e) then
    raise exception 'corrigir_insumo: a lista de copos mudou' using errcode = 'P0001', hint = 'itens_mudaram';
  end if;

  update public.insumos i set
    nome                 = case when p_dados ? 'nome'                 then btrim(p_dados ->> 'nome')                       else i.nome end,
    como_compra          = case when p_dados ? 'como_compra'          then p_dados ->> 'como_compra'                       else i.como_compra end,
    preco_pago           = case when p_dados ? 'preco_pago'           then (p_dados ->> 'preco_pago')::numeric             else i.preco_pago end,
    quantidade_embalagem = case when p_dados ? 'quantidade_embalagem' then (p_dados ->> 'quantidade_embalagem')::numeric   else i.quantidade_embalagem end,
    unidade_medida       = case when p_dados ? 'unidade_medida'       then p_dados ->> 'unidade_medida'                    else i.unidade_medida end,
    categoria            = case when p_dados ? 'categoria'            then p_dados ->> 'categoria'                         else i.categoria end,
    compra_quantidade    = case when p_dados ? 'compra_quantidade'    then (p_dados ->> 'compra_quantidade')::numeric      else i.compra_quantidade end,
    compra_unidade       = case when p_dados ? 'compra_unidade'       then p_dados ->> 'compra_unidade'                    else i.compra_unidade end,
    rendimento_origem    = case when p_dados ? 'rendimento_origem'    then p_dados ->> 'rendimento_origem'                 else i.rendimento_origem end,
    alertas_confirmados  = case when p_dados ? 'alertas_confirmados'
                                then array(select jsonb_array_elements_text(p_dados -> 'alertas_confirmados'))             else i.alertas_confirmados end,
    conferido_em         = case when p_dados ? 'conferido_em'         then (p_dados ->> 'conferido_em')::timestamptz       else i.conferido_em end,
    updated_at           = now()
  where i.id = p_insumo_id
  returning * into v_depois;

  if v_depois.nome = '' then
    raise exception 'corrigir_insumo: nome vazio' using errcode = '23514';
  end if;

  if v_depois.unidade_medida <> v_antes.unidade_medida then
    if lower(v_depois.unidade_medida) not in ('kg','g','l','ml','un') then
      raise exception 'corrigir_insumo: unidade desconhecida' using errcode = '23514';
    end if;
    if exists (select 1 from jsonb_array_elements(p_itens) e where e ->> 'quantidade' is null) then
      raise exception 'corrigir_insumo: mudou a unidade sem dizer a quantidade de cada copo'
        using errcode = 'P0001', hint = 'faltou_quantidade';
    end if;
  end if;

  update public.ingredientes_ficha f
     set quantidade_utilizada = (e ->> 'quantidade')::numeric
    from jsonb_array_elements(p_itens) e
   where f.id = (e ->> 'id')::uuid
     and f.insumo_id = p_insumo_id
     and e ->> 'quantidade' is not null;
  get diagnostics v_linhas = row_count;
  if v_linhas <> (select count(*) from jsonb_array_elements(p_itens) e where e ->> 'quantidade' is not null) then
    raise exception 'corrigir_insumo: nem todos os copos foram atualizados' using errcode = 'P0001', hint = 'itens_mudaram';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', id, 'ficha_tecnica_id', ficha_tecnica_id, 'quantidade', quantidade_utilizada) order by id), '[]'::jsonb)
    into v_itens_dep
    from public.ingredientes_ficha where insumo_id = p_insumo_id;

  insert into public.historico_cadastro (restaurante_id, motivo, antes, depois)
  values (
    v_antes.restaurante_id,
    coalesce(nullif(p_dados ->> 'motivo', ''), 'edicao'),
    jsonb_build_object('insumo', to_jsonb(v_antes),  'itens', v_itens),
    jsonb_build_object('insumo', to_jsonb(v_depois), 'itens', v_itens_dep)
  )
  returning id into v_historico;

  return v_historico;
end;
$$;

comment on function public.corrigir_insumo(uuid, jsonb, jsonb) is
  'Edita o ingrediente e todos os itens de copo que o usam numa transação, guardando o antes em historico_cadastro.';

revoke all on function public.corrigir_insumo(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.corrigir_insumo(uuid, jsonb, jsonb) to authenticated;
