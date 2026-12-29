-- =====================================================================
--  31. Pagamento e dias extras num passo só.
--
--  Rodar DEPOIS de schema_dias_gratis.sql e schema_seguranca.sql, e ANTES
--  de publicar o app. ADITIVA e idempotente: só cria coluna, índice e
--  função. Não altera linha nenhuma de `restaurantes` nem de `compras`.
--
--  Por quê: o app lia, calculava e gravava em idas separadas ao banco.
--    - Dois avisos do Asaas ao mesmo tempo podiam somar 2 meses.
--    - Se caísse entre "marcar como pago" e "estender o acesso", o reenvio
--      achava que já tinha estendido: o cliente pagava e ficava sem o mês.
--    - Clicar duas vezes em "+ dias" dava os dias em dobro.
-- =====================================================================

-- ---------- 1. Dias extras: cada concessão tem uma chave ----------
alter table public.dias_extras
  add column if not exists chave           uuid,
  add column if not exists situacao        text not null default 'aplicado'
    check (situacao in ('pendente', 'aplicado', 'falhou')),
  add column if not exists motivo          text check (motivo is null or char_length(motivo) <= 120),
  add column if not exists concedido_por   uuid,
  add column if not exists acesso_antes    timestamptz,
  add column if not exists acesso_depois   timestamptz,
  add column if not exists cobranca_antes  jsonb,
  add column if not exists cobranca_depois date;

comment on column public.dias_extras.chave is
  'gerada na tela a cada concessão: repetir a mesma chave nunca soma dias de novo';
comment on column public.dias_extras.cobranca_antes is
  'datas da assinatura no Asaas antes de adiar, para retomar ou desfazer sem adivinhar';

create unique index if not exists dias_extras_chave_uk on public.dias_extras (chave);
-- Uma concessão em andamento por conta: a segunda é recusada, não somada.
create unique index if not exists dias_extras_pendente_uk
  on public.dias_extras (restaurante_id) where situacao = 'pendente';

/*
 * Soma os dias ao acesso da conta e fecha a concessão, juntos. Conta do que
 * for MAIOR — agora ou o fim atual. Chamar de novo com a mesma chave devolve
 * o resultado da primeira vez.
 */
create or replace function public.aplicar_dias(p_chave uuid, p_cobranca_depois date default null)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $function$
declare
  d public.dias_extras%rowtype;
  r public.restaurantes%rowtype;
  v_ate timestamptz;
begin
  select * into d from public.dias_extras where chave = p_chave for update;
  if not found then raise exception 'concessão não encontrada'; end if;
  if d.situacao = 'aplicado' then return d.acesso_depois; end if;
  if d.situacao <> 'pendente' then raise exception 'concessão encerrada sem efeito'; end if;

  select * into r from public.restaurantes where id = d.restaurante_id for update;
  v_ate := greatest(coalesce(r.acesso_ate, now()), now()) + make_interval(hours => d.dias * 24);

  update public.restaurantes
     set acesso_ate = v_ate,
         teste_ate = case when r.assinatura_status = 'teste' and r.teste_ate is not null
                          then greatest(r.teste_ate, now()) + make_interval(hours => d.dias * 24)
                          else r.teste_ate end,
         feedback_pendente = r.feedback_pendente or d.pediu_opiniao
   where id = r.id;

  update public.dias_extras
     set situacao = 'aplicado', acesso_antes = r.acesso_ate, acesso_depois = v_ate,
         cobranca_depois = p_cobranca_depois
   where id = d.id;
  return v_ate;
end;
$function$;

-- ---------- 2. Aviso de pagamento do Asaas ----------
/*
 * Registra a cobrança e, se for o caso, dá ou tira 1 mês. Tudo ou nada.
 *   {"resultado":"duplicado"}                      este aviso já foi tratado
 *   {"resultado":"sem_conta"}                      cobrança que não é do app
 *   {"resultado":"ok","acao":"liberar|revogar|registrar"}
 *
 * p_acao é o que o EVENTO sugere. O que de fato acontece depende da
 * situação da cobrança: cada uma estende o acesso UMA vez.
 *   - CONFIRMED e, dias depois, RECEIVED da mesma cobrança: só o 1º estende.
 *   - aviso atrasado não desfaz estorno.
 *   - estorno só tira o mês de cobrança que chegou a dar um mês.
 */
create or replace function public.registrar_pagamento(
  p_evento     text,
  p_pagamento  text,
  p_conta      uuid,
  p_assinatura text,
  p_cliente    text,
  p_status     text,
  p_valor      numeric,
  p_fatura     text,
  p_acao       text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  pagos constant text[] := array['CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH'];
  c public.compras%rowtype;
  r public.restaurantes%rowtype;
  v_achou boolean;
  v_conta uuid;
  v_acao text := p_acao;
  v_status text;
  v_ate timestamptz;
begin
  -- Um aviso de cada vez por cobrança. A chave do evento entra primeiro: se
  -- algo falhar adiante, ela sai junto e o reenvio do Asaas refaz tudo.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_pagamento, 0));
  insert into public.eventos_webhook (event_id) values (p_evento) on conflict do nothing;
  if not found then return jsonb_build_object('resultado', 'duplicado'); end if;

  select * into c from public.compras where asaas_payment_id = p_pagamento for update;
  v_achou := found;

  -- De quem é: da compra registrada; da referência; da assinatura; do cliente.
  v_conta := c.restaurante_id;
  if v_conta is null and p_conta is not null then
    select id into v_conta from public.restaurantes where id = p_conta;
  end if;
  if v_conta is null and p_assinatura is not null then
    select id into v_conta from public.restaurantes where asaas_assinatura_id = p_assinatura;
  end if;
  if v_conta is null and p_cliente is not null then
    select id into v_conta from public.restaurantes where asaas_customer_id = p_cliente;
  end if;
  if v_conta is null then return jsonb_build_object('resultado', 'sem_conta'); end if;

  if v_acao = 'liberar' and (c.status = any (pagos) or c.status = 'REFUNDED') then
    v_acao := 'registrar';
  elsif v_acao = 'revogar' and (c.status is null or c.status <> all (pagos)) then
    v_acao := 'registrar';
  end if;
  v_status := case when c.status = 'REFUNDED' then 'REFUNDED'
                   else coalesce(nullif(p_status, ''), c.status, 'PENDING') end;

  if v_achou then
    update public.compras
       set asaas_customer_id = p_cliente, valor = p_valor, status = v_status,
           invoice_url = p_fatura, atualizado_em = now(), restaurante_id = v_conta
     where id = c.id;
  else
    insert into public.compras
      (restaurante_id, asaas_payment_id, asaas_customer_id, valor, status, invoice_url, atualizado_em, tipo)
    values (v_conta, p_pagamento, p_cliente, p_valor, v_status, p_fatura, now(),
      case when exists (select 1 from public.compras x
                         where x.restaurante_id = v_conta and x.status = any (pagos))
           then 'renovacao' else 'primeira' end);
  end if;

  if v_acao in ('liberar', 'revogar') then
    select * into r from public.restaurantes where id = v_conta for update;
    -- Mês de calendário em UTC: 31/01 + 1 mês = 28/02, e não 03/03.
    if v_acao = 'liberar' then
      v_ate := ((greatest(coalesce(r.acesso_ate, now()), now()) at time zone 'UTC') + interval '1 month') at time zone 'UTC';
    else
      v_ate := greatest(((r.acesso_ate at time zone 'UTC') - interval '1 month') at time zone 'UTC', now());
    end if;
    update public.restaurantes
       set acesso_ate = v_ate,
           acesso_liberado_em = case when v_acao = 'liberar' then now() else r.acesso_liberado_em end,
           assinatura_status = case when v_acao = 'liberar' and p_assinatura is not null
                                     and r.assinatura_status = 'teste' then 'ativa'
                                    else r.assinatura_status end
     where id = v_conta;
  end if;
  return jsonb_build_object('resultado', 'ok', 'acao', v_acao);
end;
$function$;

revoke execute on function public.aplicar_dias(uuid, date) from public, anon, authenticated;
grant  execute on function public.aplicar_dias(uuid, date) to service_role;
revoke execute on function public.registrar_pagamento(text, text, uuid, text, text, text, numeric, text, text)
  from public, anon, authenticated;
grant  execute on function public.registrar_pagamento(text, text, uuid, text, text, text, numeric, text, text)
  to service_role;
