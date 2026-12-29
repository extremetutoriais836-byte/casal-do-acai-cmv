-- =====================================================================
--  Etapa 2F: quantos itens o lojista tem no cardápio.
--
--  ADITIVA: só ADD COLUMN, CREATE TABLE/INDEX/POLICY e um INSERT de config.
--  Nenhuma linha existente é alterada. Idempotente.
--
--  Conta que já existe fica com `itens_cardapio` nulo: nada muda para ela,
--  só aparece uma faixa perguntando o número, uma vez.
--
--  Rodar DEPOIS de schema_multitenant.sql e ANTES de publicar o app: a
--  leitura do restaurante pede as colunas novas.
-- =====================================================================

alter table public.restaurantes
  add column if not exists itens_cardapio smallint
    check (itens_cardapio between 1 and 300),
  add column if not exists itens_cardapio_adiado_em timestamptz;

comment on column public.restaurantes.itens_cardapio           is 'quantos itens o lojista disse que tem no cardápio; null = ainda não disse';
comment on column public.restaurantes.itens_cardapio_adiado_em is 'quando tocou em "Agora não" na faixa que pergunta o número';

-- Item que o lojista disse que tem e ainda não montou. NÃO é ficha vazia:
-- ficha sem ingrediente entraria nas contas como custo zero.
create table if not exists public.itens_planejados (
  id             uuid primary key default gen_random_uuid(),
  restaurante_id uuid not null references public.restaurantes(id) on delete cascade,
  nome           text not null check (char_length(btrim(nome)) between 1 and 60),
  ficha_id       uuid references public.fichas_tecnicas(id) on delete set null,
  descartado     boolean not null default false,
  criado_em      timestamptz not null default now()
);

create index if not exists idx_itens_planejados_restaurante on public.itens_planejados (restaurante_id);
create index if not exists idx_itens_planejados_ficha       on public.itens_planejados (ficha_id);

alter table public.itens_planejados enable row level security;

-- Sem delete: tirar da lista é marcar `descartado`.
revoke all on public.itens_planejados from anon, authenticated;
grant select, insert, update on public.itens_planejados to authenticated;

do $$
begin
  if not exists (select 1 from pg_policies where schemaname = 'public'
                 and tablename = 'itens_planejados' and policyname = 'planejados da minha loja') then
    create policy "planejados da minha loja" on public.itens_planejados
      for all to authenticated
      using (restaurante_id = auth.uid() or public.tem_acesso_loja(restaurante_id, 'operador'))
      with check (
        (restaurante_id = auth.uid() or public.tem_acesso_loja(restaurante_id, 'gerente'))
        and (ficha_id is null or exists (
          select 1 from public.fichas_tecnicas f
          where f.id = ficha_id and f.restaurante_id = itens_planejados.restaurante_id))
      );
  end if;
end $$;

-- Conta criada a partir daqui vê a pergunta no primeiro acesso.
insert into public.config_app (chave, valor)
values ('itens_cardapio_desde', to_jsonb(now()))
on conflict (chave) do nothing;
