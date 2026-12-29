-- Contas de teste (dados inventados) ANTES da migração.
alter table public.ingredientes_ficha add column if not exists tipo text not null default 'base';
alter table public.fichas_tecnicas add column if not exists origem_template text;
insert into public.restaurantes (id, nome) values
  ('00000000-0000-0000-0000-00000000000a', 'Loja A'), ('00000000-0000-0000-0000-00000000000b', 'Loja B');
insert into public.insumos (id, restaurante_id, nome, como_compra, preco_pago, quantidade_embalagem, unidade_medida) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Banana', 'dúzia', 9.99, 12, 'g'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'Açaí', 'caixa 10 kg', 98, 10, 'kg'),
  ('10000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000b', 'Granola', null, 14, 1, 'kg');
insert into public.fichas_tecnicas (id, restaurante_id, nome_prato, preco_venda) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a', 'Copo 300', 18),
  ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a', 'Copo 500', 22);
insert into public.ingredientes_ficha (id, ficha_tecnica_id, insumo_id, quantidade_utilizada) values
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 0.04),
  ('30000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 0.05),
  ('30000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', 0.16);
create table public.foto_antes as select * from public.vw_cmv_ficha;
create table public.foto_insumos as select * from public.insumos;
