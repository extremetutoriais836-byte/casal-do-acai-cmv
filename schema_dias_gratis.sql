-- =====================================================================
--  29. Dias grátis: links personalizados, dias extras por cliente e
--      coleta de opinião.
--
--  ADITIVA e idempotente. Nenhum DROP de tabela ou coluna, nenhum DELETE.
--  Rodar ANTES de publicar a versão do app que usa estas colunas.
-- =====================================================================

-- ---------- Links com quantidade própria de dias ----------
create table if not exists public.links_teste (
  codigo      text primary key check (codigo ~ '^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$'),
  nome        text not null check (char_length(nome) between 1 and 60),
  dias        integer not null check (dias between 1 and 90),
  ativo       boolean not null default true,
  limite_usos integer check (limite_usos is null or limite_usos > 0),
  expira_em   timestamptz,
  criado_em   timestamptz not null default now()
);
comment on table public.links_teste is
  'Links /convite/<codigo> com dias grátis próprios. Só o servidor (service role) lê e escreve.';

-- ---------- Dias extras dados pelo painel (histórico) ----------
create table if not exists public.dias_extras (
  id             uuid primary key default gen_random_uuid(),
  restaurante_id uuid not null references public.restaurantes(id),
  dias           integer not null check (dias between 1 and 90),
  pediu_opiniao  boolean not null default false,
  criado_em      timestamptz not null default now()
);
create index if not exists dias_extras_restaurante_idx on public.dias_extras (restaurante_id);

-- ---------- Opinião do lojista ----------
create table if not exists public.feedbacks (
  id              uuid primary key default gen_random_uuid(),
  restaurante_id  uuid not null references public.restaurantes(id),
  nota            integer not null check (nota between 1 and 5),
  mudou_preco     boolean,
  comentario      text check (comentario is null or char_length(comentario) <= 1000),
  pode_chamar     boolean not null default false,
  origem          text not null default 'menu' check (origem in ('menu', 'dias_extras')),
  criado_em       timestamptz not null default now()
);
create index if not exists feedbacks_restaurante_idx on public.feedbacks (restaurante_id, criado_em desc);

-- ---------- Colunas em restaurantes ----------
alter table public.restaurantes
  add column if not exists link_teste text,
  add column if not exists feedback_pendente boolean not null default false,
  add column if not exists checkout_desde timestamptz;

comment on column public.restaurantes.link_teste is
  'codigo do link /convite pelo qual a conta nasceu; o servidor confere se vale na hora do teste';
comment on column public.restaurantes.feedback_pendente is
  'o painel deu dias extras e pediu a opinião; some quando ele responde';
comment on column public.restaurantes.checkout_desde is
  'checkout em andamento (trava contra dois envios simultâneos do cartão); null = livre';

create index if not exists restaurantes_link_teste_idx on public.restaurantes (link_teste);

-- Tabelas internas: RLS ligada, sem policy, e sem permissão para o navegador.
alter table public.links_teste enable row level security;
alter table public.dias_extras enable row level security;
alter table public.feedbacks   enable row level security;
revoke all on public.links_teste, public.dias_extras, public.feedbacks from anon, authenticated;
