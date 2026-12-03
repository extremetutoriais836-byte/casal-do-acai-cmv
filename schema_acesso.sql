-- =====================================================================
--  Acesso pago (checkout Asaas). Migração ADITIVA: ADD COLUMN, CREATE
--  TABLE, CREATE TRIGGER, INSERT ... ON CONFLICT DO NOTHING. Nada apagado.
--
--  Regras:
--    - Quem JÁ tinha conta continua com acesso. A coluna nasce com default
--      'liberado' (todas as linhas existentes recebem isso) e só depois o
--      default passa a 'pendente'.
--    - Conta nova: um trigger BEFORE INSERT decide. Se a cobrança está
--      ligada (config_app.cobranca_ativa = true) nasce 'pendente'; se não,
--      nasce 'liberado'. Assim, publicar o código não tranca ninguém: a
--      cobrança só vale depois que o admin liga a chave.
--    - Só a service role (webhook do Asaas e painel admin) muda `acesso`.
--      O usuário não consegue se liberar pela anon key nem no INSERT nem
--      no UPDATE.
--
--  Rode no SQL Editor do Supabase. Idempotente.
-- =====================================================================

-- ---------------------------------------------------------------- --
--  restaurantes
-- ---------------------------------------------------------------- --
alter table public.restaurantes
  add column if not exists acesso text not null default 'liberado';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'restaurantes_acesso_check') then
    alter table public.restaurantes
      add constraint restaurantes_acesso_check check (acesso in ('liberado', 'pendente'));
  end if;
end $$;

-- Daqui para frente, o padrão é pendente (o trigger abaixo decide de fato).
alter table public.restaurantes alter column acesso set default 'pendente';

alter table public.restaurantes
  add column if not exists acesso_liberado_em timestamptz,
  add column if not exists asaas_customer_id  text;

comment on column public.restaurantes.acesso is
  'liberado | pendente. So a service role altera (webhook Asaas / admin).';
comment on column public.restaurantes.asaas_customer_id is
  'cliente no Asaas; reaproveitado nas proximas cobrancas';

-- ---------------------------------------------------------------- --
--  compras — uma linha por cobrança criada no Asaas.
-- ---------------------------------------------------------------- --
create table if not exists public.compras (
  id                uuid primary key default gen_random_uuid(),
  restaurante_id    uuid not null references public.restaurantes(id),
  asaas_payment_id  text not null unique,
  asaas_customer_id text,
  valor             numeric not null,
  status            text not null,        -- status do Asaas (PENDING, CONFIRMED, RECEIVED, REFUNDED...)
  invoice_url       text,
  criado_em         timestamptz not null default now(),
  atualizado_em     timestamptz not null default now()
);

create index if not exists idx_compras_restaurante on public.compras (restaurante_id);

alter table public.compras enable row level security;

-- O dono vê as próprias cobranças (para retomar um pagamento pendente).
-- Escrita: só service role — sem policy de insert/update/delete, de propósito.
drop policy if exists compras_leitura_propria on public.compras;
create policy compras_leitura_propria on public.compras
  for select to authenticated using (restaurante_id = auth.uid());

-- ---------------------------------------------------------------- --
--  Configuração: cobrança desligada e sem preço até o admin definir.
-- ---------------------------------------------------------------- --
insert into public.config_app (chave, valor) values
  ('cobranca_ativa', 'false'::jsonb),
  ('preco_acesso',   'null'::jsonb)
on conflict (chave) do nothing;

-- ---------------------------------------------------------------- --
--  INSERT: o usuário não escolhe o próprio acesso.
-- ---------------------------------------------------------------- --
create or replace function public.define_acesso_inicial()
returns trigger
language plpgsql
set search_path = ''
as $function$
declare
  cobrando boolean;
begin
  if auth.uid() is not null then
    select coalesce(c.valor = 'true'::jsonb, false)
      into cobrando
      from public.config_app c
     where c.chave = 'cobranca_ativa';

    new.acesso := case when coalesce(cobrando, false) then 'pendente' else 'liberado' end;
    new.acesso_liberado_em := case when new.acesso = 'liberado' then now() else null end;
    new.asaas_customer_id := null;
  end if;
  return new;
end;
$function$;

drop trigger if exists trg_define_acesso on public.restaurantes;
create trigger trg_define_acesso
  before insert on public.restaurantes
  for each row execute function public.define_acesso_inicial();

-- ---------------------------------------------------------------- --
--  UPDATE: estende a proteção que já existia (schema_bloqueio.sql).
-- ---------------------------------------------------------------- --
create or replace function public.protege_colunas_assinatura()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
    if auth.uid() is not null then
        if new.plano             is distinct from old.plano
        or new.status_assinatura is distinct from old.status_assinatura
        or new.trial_inicio      is distinct from old.trial_inicio
        or new.trial_fim         is distinct from old.trial_fim then
            raise exception
                'Colunas de assinatura só podem ser alteradas pelo sistema de cobrança (service role).';
        end if;

        if new.bloqueado is distinct from old.bloqueado then
            raise exception
                'A coluna bloqueado só pode ser alterada pelo painel administrativo (service role).';
        end if;

        if new.email is distinct from old.email then
            raise exception
                'A coluna email só pode ser alterada pelo painel administrativo (service role).';
        end if;

        if new.acesso             is distinct from old.acesso
        or new.acesso_liberado_em is distinct from old.acesso_liberado_em
        or new.asaas_customer_id  is distinct from old.asaas_customer_id then
            raise exception
                'O acesso só pode ser alterado pelo pagamento (webhook) ou pelo painel administrativo.';
        end if;
    end if;
    return new;
end;
$function$;
