-- =====================================================================
--  30. Segurança: menos permissão para o navegador, admin preso à conta,
--      e freio do cartão que não dá para furar com envios simultâneos.
--
--  Rodar DEPOIS de schema_dias_gratis.sql e ANTES de publicar o app.
--  Idempotente. Não apaga dado nenhum.
-- =====================================================================

-- ---------- 1. Admin = e-mail na lista E conta registrada aqui ----------
-- O cadastro não confirma e-mail. Só o e-mail, portanto, não prova quem é:
-- quem criasse uma conta com um e-mail de ADMIN_EMAILS ainda sem dono viraria
-- admin. Depois de rodar, registre cada admin (troque pelo id da conta):
--   insert into public.admins (user_id) values ('<uuid>') on conflict do nothing;
create table if not exists public.admins (
  user_id   uuid primary key,
  criado_em timestamptz not null default now()
);
alter table public.admins enable row level security;
revoke all on public.admins from anon, authenticated;

-- ---------- 2. O que o navegador pode fazer ----------
-- Sem login: só LER a configuração pública e os modelos de cardápio.
revoke insert, update, delete, truncate, references, trigger
  on all tables in schema public from anon;
revoke truncate, references, trigger
  on all tables in schema public from authenticated;

-- A conta não se apaga pela API. Apagar e recriar zerava o "já usou o teste
-- grátis", tirava o bloqueio e deixava a assinatura do Asaas cobrando sem dono.
revoke delete on public.restaurantes from authenticated;

-- Tabelas que só o servidor escreve.
revoke insert, update, delete
  on public.compras, public.config_app, public.templates_ficha, public.eventos_webhook,
     public.gestores_locus, public.membros, public.organizacao, public.cs_loja
  from authenticated;

-- ---------- 3. Funções internas fora do alcance do navegador ----------
revoke execute on function public.benchmark_nicho(text) from public, anon, authenticated;
revoke execute on function public.carteira_gestor()     from public, anon, authenticated;
-- Usada pelas policies: quem tem login continua podendo.
revoke execute on function public.tem_acesso_loja(uuid, public.papel_loja) from public, anon;
grant  execute on function public.tem_acesso_loja(uuid, public.papel_loja) to authenticated, service_role;

alter function public.evolucao_desde(uuid, timestamptz) set search_path = public;
alter function public.resumo_vendas(uuid, text)         set search_path = public;
alter function public.vendas_por_prato(uuid)            set search_path = public;

-- ---------- 4. Conta nova e colunas protegidas ----------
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
    new.checkout_desde := null;
    new.feedback_pendente := false;
    new.bloqueado := false;
    new.organizacao_id := null;
  end if;
  return new;
end;
$function$;

-- Gatilho à parte: o antigo (protege_colunas_assinatura) fica como está.
create or replace function public.protege_colunas_teste()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if auth.uid() is not null and (
       new.link_teste        is distinct from old.link_teste
    or new.feedback_pendente is distinct from old.feedback_pendente
    or new.checkout_desde    is distinct from old.checkout_desde
    or new.organizacao_id    is distinct from old.organizacao_id
  ) then
    raise exception 'Estas colunas só podem ser alteradas pelo servidor.';
  end if;
  return new;
end;
$function$;

create or replace trigger trg_protege_teste
  before update on public.restaurantes
  for each row execute function public.protege_colunas_teste();

-- ---------- 5. Freio do cartão ----------
create table if not exists public.limites_cartao (
  ip_hash    text not null,
  hora       timestamptz not null,
  tentativas integer not null default 1,
  primary key (ip_hash, hora)
);
alter table public.limites_cartao enable row level security;
revoke all on public.limites_cartao from anon, authenticated;

/*
 * Reserva o checkout de uma conta, num passo só (o UPDATE trava a linha):
 *   'ok'         pode seguir; a conta fica travada até liberar_checkout()
 *   'ocupado'    já há um envio em andamento nesta conta (até 5 min)
 *   'tentativas' 5 tentativas na última hora nesta conta
 *   'ip'         20 tentativas nesta hora vindas do mesmo endereço
 */
create or replace function public.reservar_checkout(p_conta uuid, p_ip_hash text)
returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_id uuid;
  v_ocupado boolean;
  v_ip integer;
begin
  update public.restaurantes r
     set checkout_desde = now(),
         cartao_tentativas = case
           when r.cartao_tentativa_em is null or r.cartao_tentativa_em <= now() - interval '1 hour' then 1
           else coalesce(r.cartao_tentativas, 0) + 1 end,
         cartao_tentativa_em = case
           when r.cartao_tentativa_em is null or r.cartao_tentativa_em <= now() - interval '1 hour' then now()
           else r.cartao_tentativa_em end
   where r.id = p_conta
     and (r.checkout_desde is null or r.checkout_desde <= now() - interval '5 minutes')
     and (r.cartao_tentativa_em is null
          or r.cartao_tentativa_em <= now() - interval '1 hour'
          or coalesce(r.cartao_tentativas, 0) < 5)
  returning r.id into v_id;

  if v_id is null then
    select r.checkout_desde > now() - interval '5 minutes' into v_ocupado
      from public.restaurantes r where r.id = p_conta;
    return case when coalesce(v_ocupado, false) then 'ocupado' else 'tentativas' end;
  end if;

  insert into public.limites_cartao as l (ip_hash, hora)
  values (p_ip_hash, date_trunc('hour', now()))
  on conflict (ip_hash, hora) do update set tentativas = l.tentativas + 1
  returning l.tentativas into v_ip;

  if v_ip > 20 then
    update public.restaurantes set checkout_desde = null where id = p_conta;
    return 'ip';
  end if;
  return 'ok';
end;
$function$;

revoke execute on function public.reservar_checkout(uuid, text) from public, anon, authenticated;
grant  execute on function public.reservar_checkout(uuid, text) to service_role;
