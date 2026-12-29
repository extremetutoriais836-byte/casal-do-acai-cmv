-- =====================================================================
--  Etapa 2G: lembrete para quem parou.
--
--  ADITIVA: ADD COLUMN, CREATE TABLE/INDEX e um INSERT de config. Nenhuma
--  linha existente é alterada. Idempotente.
--
--  Rodar ANTES de publicar o app: a leitura do restaurante pede a coluna.
-- =====================================================================

alter table public.restaurantes
  add column if not exists lembrete_adiado_ate timestamptz;

comment on column public.restaurantes.lembrete_adiado_ate is
  'não mostrar "Faltam 8 dos seus 10 itens" antes desta data (lib/lembrete.ts)';

-- Quem pediu ajuda e quem a equipe já chamou no WhatsApp. O app NÃO manda
-- mensagem: registra o clique de quem abriu a conversa.
create table if not exists public.contatos_cs (
  id             uuid primary key default gen_random_uuid(),
  restaurante_id uuid not null references public.restaurantes(id) on delete cascade,
  por            uuid not null,
  motivo         text not null check (motivo in ('chamada', 'pediu_ajuda')),
  criado_em      timestamptz not null default now()
);

comment on table  public.contatos_cs     is 'chamada = alguém da equipe abriu o WhatsApp; pediu_ajuda = o lojista tocou em "Travei"';
comment on column public.contatos_cs.por is 'usuário que clicou (auth.users.id)';

create index if not exists idx_contatos_cs_restaurante on public.contatos_cs (restaurante_id, criado_em desc);

-- Só o servidor (service role) lê e grava: RLS ligada e nenhuma política.
alter table public.contatos_cs enable row level security;
revoke all on public.contatos_cs from anon, authenticated;

-- Desligar o lembrete para todo mundo, sem publicar o app: false.
insert into public.config_app (chave, valor)
values ('lembretes_ativos', 'true'::jsonb)
on conflict (chave) do nothing;
