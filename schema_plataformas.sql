-- =====================================================================
--  Escolha do app de delivery (iFood, 99Food, Keeta) e taxa por plano.
--
--  ADITIVA: só ADD COLUMN e INSERT de config. Nenhum DROP, nenhum DELETE.
--  Idempotente.
--
--  Quem já usa o app não muda nada: com `plataforma` e `taxa_entrega`
--  nulos, a conta segue a regra antiga (entrega própria 15,5%; entrega
--  pela plataforma = `taxa_plataforma`). Só quem escolhe o app na tela
--  "Minha loja" passa a usar a taxa nova.
-- =====================================================================

alter table public.restaurantes
  add column if not exists plataforma text
    check (plataforma is null or plataforma in ('ifood', '99food', 'keeta')),
  add column if not exists taxa_entrega numeric
    check (taxa_entrega is null or (taxa_entrega >= 0 and taxa_entrega <= 60));

comment on column public.restaurantes.plataforma is
  'app de delivery escolhido em Minha loja: ifood | 99food | keeta; null = iFood (regra antiga)';
comment on column public.restaurantes.taxa_entrega is
  'taxa total que o app fica de cada venda (comissão + pagamento), em %; null = regra antiga';

-- Taxas de referência por app e plano, editáveis no /admin.
-- null = não divulgada (o lojista digita a do contrato).
insert into public.config_app (chave, valor) values (
  'taxas_plataformas',
  '{"ifood":{"propria":15.2,"plataforma":26.2},"99food":{"propria":14.1,"plataforma":12.1},"keeta":{"propria":null,"plataforma":null}}'::jsonb
)
on conflict (chave) do nothing;
