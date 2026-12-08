-- =====================================================================
--  7 dias grátis com cartão + mensalidade recorrente no Asaas.
--
--  ADITIVA: só ADD COLUMN, CREATE INDEX, CREATE OR REPLACE FUNCTION e
--  INSERT de config. Nenhum DROP, nenhum DELETE. Idempotente.
--
--  Quem já existe não muda: cortesia continua cortesia, e quem pagou o
--  primeiro mês avulso continua valendo até `acesso_ate`.
--
--  Rodar DEPOIS de schema_assinatura_mensal.sql.
-- =====================================================================

alter table public.restaurantes
  add column if not exists asaas_assinatura_id text,
  add column if not exists assinatura_status   text
    check (assinatura_status is null or assinatura_status in ('teste', 'ativa', 'cancelada')),
  add column if not exists teste_ate           timestamptz,
  add column if not exists cartao_final        text,
  add column if not exists cartao_bandeira     text,
  add column if not exists documento_hash      text,
  add column if not exists cartao_tentativas   integer not null default 0,
  add column if not exists cartao_tentativa_em timestamptz;

comment on column public.restaurantes.asaas_assinatura_id is 'id da assinatura recorrente no Asaas (sub_...)';
comment on column public.restaurantes.assinatura_status   is 'teste | ativa | cancelada; null = nunca assinou no cartão';
comment on column public.restaurantes.teste_ate           is 'fim dos dias grátis (só existe para quem já usou o teste)';
comment on column public.restaurantes.cartao_final        is 'últimos 4 dígitos do cartão da assinatura (para exibir)';
comment on column public.restaurantes.documento_hash      is 'sha-256 do CPF/CNPJ do titular: um teste grátis por documento';
comment on column public.restaurantes.cartao_tentativas   is 'tentativas de cartão na janela atual (freio contra teste de cartão roubado)';

create index if not exists idx_restaurantes_documento_hash
  on public.restaurantes (documento_hash) where documento_hash is not null;
create index if not exists idx_restaurantes_assinatura
  on public.restaurantes (asaas_assinatura_id) where asaas_assinatura_id is not null;

-- Dias grátis, editável no /admin.
insert into public.config_app (chave, valor) values ('dias_teste', '7'::jsonb)
on conflict (chave) do nothing;

-- Conta nova nasce sem nada disso: o usuário não pode se dar um teste.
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
    new.acesso_ate := null;
    new.asaas_customer_id := null;
    new.asaas_assinatura_id := null;
    new.assinatura_status := null;
    new.teste_ate := null;
    new.cartao_final := null;
    new.cartao_bandeira := null;
    new.documento_hash := null;
    new.cartao_tentativas := 0;
    new.cartao_tentativa_em := null;
  end if;
  return new;
end;
$function$;

-- E nem mexer depois: só o servidor (service role) escreve estas colunas.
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
        or new.acesso_ate         is distinct from old.acesso_ate
        or new.acesso_liberado_em is distinct from old.acesso_liberado_em
        or new.asaas_customer_id  is distinct from old.asaas_customer_id then
            raise exception
                'O acesso só pode ser alterado pelo pagamento (webhook) ou pelo painel administrativo.';
        end if;

        if new.asaas_assinatura_id is distinct from old.asaas_assinatura_id
        or new.assinatura_status   is distinct from old.assinatura_status
        or new.teste_ate           is distinct from old.teste_ate
        or new.cartao_final        is distinct from old.cartao_final
        or new.cartao_bandeira     is distinct from old.cartao_bandeira
        or new.documento_hash      is distinct from old.documento_hash
        or new.cartao_tentativas   is distinct from old.cartao_tentativas
        or new.cartao_tentativa_em is distinct from old.cartao_tentativa_em then
            raise exception
                'A assinatura só pode ser alterada pelo pagamento (servidor) ou pelo painel administrativo.';
        end if;
    end if;
    return new;
end;
$function$;
