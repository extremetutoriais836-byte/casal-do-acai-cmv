-- Todos "criados" há tempos, para a data nova aparecer.
update public.insumos set updated_at = '2026-01-01';
create table public.foto_insumos_4 as table public.insumos;
create table public.foto_fichas_4 as table public.fichas_tecnicas;
