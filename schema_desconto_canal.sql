-- =====================================================================
--  Etapa 3D: desconto habitual em cada lugar de venda.
--
--  ADITIVA: só ADD COLUMN. Todo canal fica com desconto 0, e com 0 o preço
--  é o mesmo de antes. Idempotente.
--
--  Rodar DEPOIS de schema_canais.sql e ANTES de publicar o app: a leitura
--  dos canais pede a coluna.
-- =====================================================================

alter table public.canais_venda
  add column if not exists desconto_pct numeric not null default 0
    check (desconto_pct >= 0 and desconto_pct <= 50);

comment on column public.canais_venda.desconto_pct is
  'desconto que a loja costuma dar neste lugar, em % (só a parte que ela paga); 0 = sem promoção';
