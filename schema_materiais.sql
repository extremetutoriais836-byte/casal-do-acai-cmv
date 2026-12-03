-- =====================================================================
--  Bônus: bucket PRIVADO para os PDFs (guia do iFood + e-books).
--
--  Sem policy de leitura em storage.objects para usuários: ninguém baixa
--  direto do Storage. O download passa por /api/materiais/<slug>, que
--  confere a sessão e o acesso pago e só então gera um link assinado de
--  poucos minutos. O upload é feito pelo /admin com link assinado de
--  upload, gerado pela service role.
--
--  Idempotente. Nada apagado.
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('materiais', 'materiais', false, 52428800, array['application/pdf'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
