-- =====================================================================
--  Por que o cartão não passou.
--
--  O app mostrava o erro ao lojista e esquecia. Agora o servidor guarda o
--  motivo que o Asaas deu, para a equipe ver no /admin e ajudar.
--  Nunca guarda dado do cartão nem do documento (lib/recusas.ts).
--
--  ADITIVA: CREATE TABLE/INDEX. Nenhuma linha existente é alterada.
--  Idempotente. Rodar ANTES de publicar o app.
-- =====================================================================

create table if not exists public.recusas_cartao (
  id             uuid primary key default gen_random_uuid(),
  restaurante_id uuid not null references public.restaurantes(id) on delete cascade,
  status         integer,
  codigo         text check (char_length(codigo) <= 60),
  motivo         text not null check (char_length(motivo) between 1 and 300),
  criado_em      timestamptz not null default now()
);

comment on table  public.recusas_cartao        is 'cada envio do formulário do cartão que não virou assinatura, com o motivo; sem dado do cartão';
comment on column public.recusas_cartao.status is 'resposta HTTP do Asaas; null = o Asaas não respondeu ou a falha foi do app';
comment on column public.recusas_cartao.codigo is 'código do erro no Asaas, ex.: invalid_creditCard';

create index if not exists idx_recusas_cartao_restaurante on public.recusas_cartao (restaurante_id, criado_em desc);

-- Só o servidor (service role) lê e grava: RLS ligada e nenhuma política.
alter table public.recusas_cartao enable row level security;
revoke all on public.recusas_cartao from anon, authenticated;
