-- =====================================================================
--  Última visita do lojista, para o painel /admin.
--
--  ADITIVA: só ADD COLUMN, CREATE FUNCTION e GRANT. Nenhum DROP, nenhum
--  DELETE. Idempotente — pode rodar de novo.
--
--  Por que não usar o "último login" do Supabase: quem fica logado no
--  celular nunca faz login de novo, então o último login fica velho mesmo
--  com o lojista usando o app todo dia. Aqui o app avisa a cada visita.
-- =====================================================================

alter table public.restaurantes
  add column if not exists ultima_visita timestamptz;

comment on column public.restaurantes.ultima_visita is
  'última vez que o lojista abriu o app logado (registrar_visita, no máximo 1 gravação a cada 5 min)';

-- Ponto de partida para quem já existia: o último login conhecido.
update public.restaurantes r
   set ultima_visita = u.last_sign_in_at
  from auth.users u
 where u.id = r.id
   and r.ultima_visita is null
   and u.last_sign_in_at is not null;

-- O app chama isto ao abrir. Só mexe na linha do próprio usuário
-- (auth.uid()) e só grava se a última visita tiver mais de 5 minutos,
-- para não escrever no banco a cada troca de tela.
create or replace function public.registrar_visita()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.restaurantes
     set ultima_visita = now()
   where id = auth.uid()
     and (ultima_visita is null or ultima_visita < now() - interval '5 minutes');
$$;

revoke all on function public.registrar_visita() from public, anon;
grant execute on function public.registrar_visita() to authenticated;
