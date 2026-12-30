create table public.foto_lojas_3b as select to_jsonb(r) j from public.restaurantes r;
create table public.foto_fichas_3b as select to_jsonb(f) j from public.fichas_tecnicas f;
create table public.foto_itens_3b as select to_jsonb(i) j from public.ingredientes_ficha i;
