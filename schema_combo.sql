-- =====================================================================
--  Etapa 5B: combo. Um item do cardápio formado por outros itens.
--
--  O custo não é copiado: o app calcula o do outro item na hora. Se o
--  lanche encarece, o combo encarece junto.
--
--  ADITIVA: só CREATE TABLE/INDEX/FUNCTION/TRIGGER/POLICY. Nenhuma linha
--  existente é alterada. Idempotente.
--
--  Rodar ANTES de publicar o app: a leitura do cardápio usa a tabela.
-- =====================================================================

create table if not exists public.itens_combo (
  id               uuid primary key default gen_random_uuid(),
  ficha_tecnica_id uuid not null references public.fichas_tecnicas(id) on delete cascade,
  -- Sem cascata: apagar um item que está num combo é recusado, senão o
  -- combo ficaria barato sem ninguém perceber.
  produto_id       uuid not null references public.fichas_tecnicas(id),
  quantidade       numeric(10, 3) not null default 1 check (quantidade > 0 and quantidade <= 100),
  criado_em        timestamptz not null default now(),
  unique (ficha_tecnica_id, produto_id),
  check (ficha_tecnica_id <> produto_id)
);

comment on table public.itens_combo is 'combo: ficha_tecnica_id leva quantidade x produto_id';

create index if not exists idx_itens_combo_produto on public.itens_combo (produto_id);

-- Os dois itens são da mesma loja, e combo não entra dentro de combo.
create or replace function public.conferir_combo()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.fichas_tecnicas a
    join public.fichas_tecnicas b on b.restaurante_id = a.restaurante_id
    where a.id = new.ficha_tecnica_id and b.id = new.produto_id
  ) then
    raise exception 'item de outra loja' using errcode = '42501';
  end if;
  if exists (select 1 from public.itens_combo where ficha_tecnica_id = new.produto_id)
     or exists (select 1 from public.itens_combo where produto_id = new.ficha_tecnica_id) then
    raise exception 'combo dentro de combo' using errcode = 'P0001', hint = 'combo_dentro_de_combo';
  end if;
  return new;
end;
$$;

revoke all on function public.conferir_combo() from public, anon, authenticated;

create or replace trigger trg_conferir_combo
  before insert or update on public.itens_combo
  for each row execute function public.conferir_combo();

alter table public.itens_combo enable row level security;
revoke all on public.itens_combo from anon, authenticated;
grant select, insert, update, delete on public.itens_combo to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public'
                 and tablename = 'itens_combo' and policyname = 'combos da minha loja') then
    create policy "combos da minha loja" on public.itens_combo
      for all to authenticated
      using (exists (
        select 1 from public.fichas_tecnicas f
        where f.id = itens_combo.ficha_tecnica_id
          and (f.restaurante_id = auth.uid() or public.tem_acesso_loja(f.restaurante_id, 'operador'))))
      with check (exists (
        select 1 from public.fichas_tecnicas f
        where f.id = itens_combo.ficha_tecnica_id
          and (f.restaurante_id = auth.uid() or public.tem_acesso_loja(f.restaurante_id, 'gerente'))));
  end if;
end $$;
