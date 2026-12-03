-- =====================================================================
--  Assinatura mensal: R$ 49,90 o primeiro mês, R$ 19,90 cada renovação.
--  Migração ADITIVA (ADD COLUMN, INSERT ... ON CONFLICT, CREATE OR
--  REPLACE FUNCTION). Nada apagado. Rodar depois de schema_acesso.sql.
--
--  Modelo de acesso:
--    acesso = 'liberado'  -> cortesia sem prazo (as contas que já existiam
--                            e quem o admin liberar à mão)
--    acesso = 'pendente'  -> depende de acesso_ate: tem acesso enquanto
--                            acesso_ate estiver no futuro
--  Cada pagamento confirmado soma 1 mês a partir do que for maior: agora
--  ou o vencimento atual (renovar antes de vencer não perde dias).
-- =====================================================================

alter table public.restaurantes
  add column if not exists acesso_ate timestamptz;

comment on column public.restaurantes.acesso_ate is
  'assinatura paga ate esta data. So o webhook do Asaas / admin altera.';
comment on column public.restaurantes.acesso is
  'liberado = cortesia sem prazo | pendente = vale acesso_ate. So service role altera.';

alter table public.compras
  add column if not exists tipo text not null default 'primeira';

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'compras_tipo_check') then
    alter table public.compras
      add constraint compras_tipo_check check (tipo in ('primeira', 'renovacao'));
  end if;
end $$;

-- Preços (o antigo `preco_acesso` fica no banco, sem uso).
insert into public.config_app (chave, valor) values
  ('preco_primeiro_mes', '49.90'::jsonb),
  ('preco_renovacao',    '19.90'::jsonb)
on conflict (chave) do nothing;

-- INSERT: o usuário também não escolhe a própria validade.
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
  end if;
  return new;
end;
$function$;

-- UPDATE: acesso_ate entra na lista protegida.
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
    end if;
    return new;
end;
$function$;
