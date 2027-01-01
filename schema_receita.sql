-- =====================================================================
--  Etapa 6: receita feita na loja (massa, molho, creme) e pizza meio a meio.
--
--  Receita é uma linha de `insumos` com `receita = true`: entra nas fichas
--  como qualquer ingrediente. `quantidade_embalagem` é quanto ela rende e
--  `itens_receita` é o que vai nela. O app calcula o custo pelo preço ATUAL de
--  cada item; `preco_pago` guarda só a foto do dia em que foi salva.
--
--  `fichas_tecnicas.regra_combo`: 'soma' (combo, o padrão de sempre) ou
--  'mais_caro' (meio a meio: vale o sabor mais caro).
--
--  ADITIVA: ADD COLUMN com padrão, CREATE TABLE/INDEX/FUNCTION/TRIGGER/POLICY.
--  Nenhum valor existente muda. Idempotente. Rodar ANTES de publicar o app.
-- =====================================================================

alter table public.insumos
  add column if not exists receita boolean not null default false;
alter table public.fichas_tecnicas
  add column if not exists regra_combo text not null default 'soma' check (regra_combo in ('soma', 'mais_caro'));

comment on column public.insumos.receita             is 'feito na loja: o custo vem de itens_receita';
comment on column public.fichas_tecnicas.regra_combo is 'itens_combo: soma tudo ou vale o mais caro (meio a meio)';

create table if not exists public.itens_receita (
  id         uuid primary key default gen_random_uuid(),
  receita_id uuid not null references public.insumos(id) on delete cascade,
  insumo_id  uuid not null references public.insumos(id),
  quantidade numeric(12, 3) not null check (quantidade > 0),
  -- A medida em que foi digitado. Se o ingrediente mudar de medida, o app
  -- avisa em vez de fazer a conta errada.
  unidade    text not null check (unidade in ('g', 'ml', 'un')),
  unique (receita_id, insumo_id),
  check (receita_id <> insumo_id)
);

create index if not exists idx_itens_receita_insumo on public.itens_receita (insumo_id);

-- Mesma loja, e receita não entra dentro de receita.
create or replace function public.conferir_receita()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.insumos r join public.insumos i on i.restaurante_id = r.restaurante_id
    where r.id = new.receita_id and i.id = new.insumo_id
  ) then
    raise exception 'ingrediente de outra loja' using errcode = '42501';
  end if;
  if exists (select 1 from public.insumos where id = new.insumo_id and receita)
     or exists (select 1 from public.itens_receita where insumo_id = new.receita_id) then
    raise exception 'receita dentro de receita' using errcode = 'P0001', hint = 'receita_dentro_de_receita';
  end if;
  return new;
end;
$$;

-- "Não uso" num ingrediente que está numa receita: recusa, ela depende dele.
create or replace function public.conferir_oculto_em_receita()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.oculto and not old.oculto and exists (select 1 from public.itens_receita where insumo_id = new.id) then
    raise exception 'ingrediente está numa receita' using errcode = 'P0001', hint = 'em_receita';
  end if;
  return new;
end;
$$;

create or replace trigger trg_conferir_receita
  before insert or update on public.itens_receita
  for each row execute function public.conferir_receita();
create or replace trigger trg_insumos_oculto_em_receita
  before update of oculto on public.insumos
  for each row execute function public.conferir_oculto_em_receita();

alter table public.itens_receita enable row level security;
revoke all on public.itens_receita from anon, authenticated;
grant select, insert, update, delete on public.itens_receita to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public'
                 and tablename = 'itens_receita' and policyname = 'receitas da minha loja') then
    create policy "receitas da minha loja" on public.itens_receita
      for all to authenticated
      using (exists (
        select 1 from public.insumos r
        where r.id = itens_receita.receita_id
          and (r.restaurante_id = auth.uid() or public.tem_acesso_loja(r.restaurante_id, 'operador'))))
      with check (exists (
        select 1 from public.insumos r
        where r.id = itens_receita.receita_id
          and (r.restaurante_id = auth.uid() or public.tem_acesso_loja(r.restaurante_id, 'gerente'))));
  end if;
end $$;

-- ---------------------------------------------------------------------
--  salvar_receita: a receita e TUDO o que vai nela, numa transação.
--
--  p_id null      = receita nova.
--  p_id existente = edita. Se era comprado pronto, vira receita: as fichas
--                   continuam ligadas e o cadastro de antes fica no histórico.
--                   A unidade não muda: as fichas guardam a quantidade nela.
--  p_itens        = [{"insumo_id": "...", "quantidade": 500, "unidade": "g"}]
-- ---------------------------------------------------------------------
create or replace function public.salvar_receita(
  p_id uuid, p_restaurante_id uuid, p_nome text, p_rende numeric, p_unidade text, p_categoria text, p_itens jsonb
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_antes public.insumos%rowtype;
  v_custo numeric;
  v_certos int;
  v_id uuid;
begin
  if coalesce(btrim(p_nome), '') = '' or not (p_rende > 0) or p_unidade not in ('kg', 'g', 'L', 'ml', 'un')
     or jsonb_typeof(p_itens) is distinct from 'array' or jsonb_array_length(p_itens) not between 1 and 60 then
    raise exception 'salvar_receita: dados incompletos' using errcode = '22023';
  end if;

  -- Cada item existe, é desta loja e está na medida do ingrediente.
  select count(*), sum(x.quantidade * i.custo_por_unidade / case when lower(i.unidade_medida) in ('kg', 'l') then 1000 else 1 end)
    into v_certos, v_custo
    from jsonb_to_recordset(p_itens) as x(insumo_id uuid, quantidade numeric, unidade text)
    join public.insumos i on i.id = x.insumo_id and i.restaurante_id = p_restaurante_id
   where x.unidade = case lower(i.unidade_medida) when 'kg' then 'g' when 'g' then 'g' when 'l' then 'ml' when 'ml' then 'ml' else 'un' end;
  if v_certos <> jsonb_array_length(p_itens) then
    raise exception 'salvar_receita: ingrediente não encontrado ou em outra medida' using errcode = 'P0001', hint = 'itens_mudaram';
  end if;

  if p_id is null then
    insert into public.insumos (restaurante_id, nome, preco_pago, quantidade_embalagem, unidade_medida, categoria, receita, conferido_em)
    values (p_restaurante_id, btrim(p_nome), round(v_custo, 2), p_rende, p_unidade, p_categoria, true, now())
    returning id into v_id;
  else
    select * into v_antes from public.insumos where id = p_id and restaurante_id = p_restaurante_id for update;
    if not found then
      raise exception 'salvar_receita: não encontrada' using errcode = 'P0002';
    end if;
    if v_antes.unidade_medida <> p_unidade then
      raise exception 'salvar_receita: a unidade não muda' using errcode = 'P0001', hint = 'itens_mudaram';
    end if;
    if exists (select 1 from public.itens_receita where insumo_id = p_id) then
      raise exception 'receita dentro de receita' using errcode = 'P0001', hint = 'receita_dentro_de_receita';
    end if;
    update public.insumos
       set nome = btrim(p_nome), preco_pago = round(v_custo, 2), quantidade_embalagem = p_rende, categoria = p_categoria,
           receita = true, oculto = false, conferido_em = now(), alertas_confirmados = '{}',
           como_compra = null, compra_quantidade = null, compra_unidade = null, rendimento_origem = null
     where id = p_id
    returning id into v_id;
    if not v_antes.receita then
      insert into public.historico_cadastro (restaurante_id, motivo, antes, depois)
      select v_antes.restaurante_id, 'virou_receita', jsonb_build_object('insumo', to_jsonb(v_antes)), jsonb_build_object('insumo', to_jsonb(i))
        from public.insumos i where i.id = p_id;
    end if;
    delete from public.itens_receita where receita_id = p_id;
  end if;

  insert into public.itens_receita (receita_id, insumo_id, quantidade, unidade)
  select v_id, x.insumo_id, x.quantidade, x.unidade
    from jsonb_to_recordset(p_itens) as x(insumo_id uuid, quantidade numeric, unidade text);
  return v_id;
end;
$$;

revoke all on function public.conferir_receita() from public, anon, authenticated;
revoke all on function public.conferir_oculto_em_receita() from public, anon, authenticated;
revoke all on function public.salvar_receita(uuid, uuid, text, numeric, text, text, jsonb) from public, anon;
grant execute on function public.salvar_receita(uuid, uuid, text, numeric, text, text, jsonb) to authenticated;
