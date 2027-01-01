create table public.foto_cmv_5b as select * from public.vw_cmv_ficha;
insert into public.fichas_tecnicas (id, restaurante_id, nome_prato, preco_venda) values
  ('50000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Combo', 0),
  ('50000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'Outro combo', 0),
  ('50000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000a', 'Batata', 0),
  ('50000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000b', 'De outra loja', 0)
on conflict (id) do nothing;
