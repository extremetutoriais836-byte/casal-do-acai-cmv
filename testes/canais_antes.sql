-- Uma loja de cada jeito que a conta antiga podia estar.
insert into auth.users (id) values ('00000000-0000-0000-0000-0000000000c1'), ('00000000-0000-0000-0000-0000000000c2'), ('00000000-0000-0000-0000-0000000000c3');
insert into public.restaurantes (id, nome, modelo_entrega, taxa_plataforma, plataforma, taxa_entrega) values
  ('00000000-0000-0000-0000-0000000000c1', 'Antiga própria', 'propria', 40, null, null),
  ('00000000-0000-0000-0000-0000000000c2', 'Antiga 28', 'plataforma', 28, null, null),
  ('00000000-0000-0000-0000-0000000000c3', 'Da 99', 'plataforma', 30, '99food', 12.1);
create table public.foto_lojas as table public.restaurantes;
