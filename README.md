# Locus · Calculadora de CMV

Calculadora de **custo (CMV)** e **precificação** para dono de açaiteria, da Locus Company.
Vendida por assinatura no cartão (Asaas): 7 dias grátis e depois R$ 19,90/mês, com renovação
automática e cancelamento a qualquer momento. Com bônus para baixar: o Guia de boas
práticas do iFood e quatro e-books do Casal do Açaí.
Termina numa frase: *"coloque o copo de 300 ml a R$ 20,90 no iFood"* — e em
*"para tirar R$ 3.000 por mês você precisa vender 562 copos (19 por dia)"*.

Não é ERP, não é sistema de gestão, não é integrador de delivery.

## As quatro etapas

```
1. O que você compra → 2. O que vai em cada copo → 3. Minha loja → 4. Seu preço no iFood
```

1. **O que você compra** (`/insumos`) — preço e tamanho do pacote; o custo por
   100 g sai sozinho. Na primeira vez, um botão monta o **cardápio padrão**:
   14 ingredientes e 4 copos (300 ml a 1 litro), com preços de exemplo marcados.
2. **O que vai em cada copo** (`/fichas`) — o que **sempre vai** e os
   **adicionais grátis** que o cliente escolhe (o app soma os N mais caros),
   mais a folga de 10 % para sobra.
3. **Minha loja** (`/custos-fixos`) — três perguntas: como entrega, quanto
   gasta por mês e quantos copos vende. É o que faz o aluguel entrar no preço.
4. **Seu preço no iFood** (`/dashboard`) — o preço sugerido (sempre terminado em
   ,90), a sobra por copo, a meta do mês, o simulador de desconto e a lista para
   copiar ou baixar.

E, fora da sequência, **A conta completa** (`/ficha-tecnica`): a conta de cada
copo aberta linha a linha; e **Seus bônus** (`/bonus`): os PDFs para baixar.

## Assinatura

Conta nova cadastra o cartão de crédito e ganha **7 dias grátis** (hoje: R$ 0,00). No fim do
teste o Asaas cobra **R$ 19,90** e a assinatura **renova automaticamente todo mês**, até o
lojista **cancelar — a qualquer momento**, em **Minha assinatura** (cancelando no teste, nada é
cobrado). Um teste por conta e por CPF/CNPJ. Os bônus liberam no 1º pagamento. O app avisa 2
dias antes da 1ª cobrança. Os dados ficam salvos mesmo depois de cancelar.

Desligada por padrão — publicar não tranca ninguém. Para ligar:

1. Na Vercel: `ASAAS_API_KEY`, `ASAAS_ENV` (`sandbox` para testar) e `ASAAS_WEBHOOK_TOKEN`
   (um valor longo e aleatório). Novo deploy.
2. No Asaas: webhook para `https://<seu-site>/api/webhooks/asaas`, eventos de cobrança e de
   assinatura, com o mesmo token de `ASAAS_WEBHOOK_TOKEN`.
3. No `/admin`: confira os dias grátis (7) e a mensalidade (19,90) e clique em
   **Ligar cobrança**.
4. Faça uma compra de teste no sandbox. Só então troque para `production`.

Quem já tinha conta antes de ligar fica como cortesia, sem prazo. No `/admin`, por conta:
tirar ou dar cortesia, e "+1 mês" para quem pagou por fora do app.

## Bônus

Os PDFs ficam num bucket privado do Supabase Storage. Publique cada um em `/admin` → Bônus.
Enquanto um não é publicado, a aba o mostra como "em breve".

## Stack

Next.js 16 (App Router, Turbopack) · React 19 · TypeScript · Tailwind v4
(`@theme` em `app/globals.css`, sem `tailwind.config`) · Supabase (Postgres + Auth
via `@supabase/ssr`, sessão em cookies) · lucide-react.

Gates: `npm test` (Vitest — o motor de cálculo, o importador e os formatos de
saída) e `npm run build` (compila + TypeScript + ESLint).

Smoke test da jornada inteira num navegador de celular: `node scripts/smoke.mjs`
(instruções no cabeçalho do arquivo; precisa de rede até o Supabase).

## Rodar localmente

```bash
npm install
cp .env.example .env.local   # preencha com as chaves do seu projeto Supabase
npm run dev                  # http://localhost:3000
```

## Banco de dados

Rode os `.sql` **na ordem** no SQL Editor do Supabase. Todos são idempotentes.
A ordem importa: as policies de RLS dependem de `tem_acesso_loja`
(`schema_multitenant.sql`) e o `schema_bloqueio.sql` substitui uma função criada
em `schema_assinaturas.sql`.

```
schema.sql · schema_rls.sql · schema_custos.sql · schema_mapeamentos.sql
schema_pedidos.sql · schema_status_ifood.sql · schema_assinaturas.sql
schema_onboarding.sql · schema_pedidos_reais.sql · schema_resumo.sql
schema_cs_loja.sql · schema_templates_nicho.sql · schema_benchmark.sql
schema_multitenant.sql · schema_gestor.sql
→ schema_entrega.sql · schema_config.sql · seed_acaiteria.sql · schema_bloqueio.sql
→ schema_telefone.sql · schema_loja.sql
→ schema_v2_precificacao.sql · seed_cardapio_acaiteria.sql
→ schema_acesso.sql · schema_materiais.sql · schema_assinatura_mensal.sql
→ schema_ultima_visita.sql · schema_teste_gratis.sql
→ schema_insumos_compra.sql · schema_itens_cardapio.sql · schema_etapas_em_ordem.sql · schema_revisao.sql (antes de publicar o app)
```

As duas últimas são da v2 da precificação: colunas novas (folga, copos/mês, meta
mensal, adicionais grátis, tipo do item) e o cardápio padrão de 4 copos. São
**só aditivas** — nenhum DROP, nenhum DELETE. Ver `CLAUDE.md`.

### Configuração do Supabase Auth

Em **Authentication → Providers → Email**, desative **"Confirm email"** — sem
isso o comprador cadastra e não consegue entrar na hora.

## Fórmulas

Todas em `lib/calculo.ts`, módulo puro. **Nenhuma tela faz conta.**

```
taxa            = modelo_entrega = 'propria' ? 15,5 : taxa_plataforma
fator           = 1 − taxa/100
custoBase       = Σ itens que sempre vão (quantidade × custo unitário)
custoAdicionais = soma dos N mais caros entre os adicionais grátis
custoCopo       = (custoBase + custoAdicionais) × (1 + folga/100)
fixoPorCopo     = copos_mes > 0 ? gasto_fixo_mes / copos_mes : 0
custoTotal      = custoCopo + fixoPorCopo
precoSugerido   = arredondar90((custoTotal + meta) / fator)
sobra           = preço × fator − custoTotal
piso            = custoTotal / fator          ← abaixo disso, prejuízo
```

Conferência (o exemplo de referência, que é teste): custo do copo **R$ 7,29**,
fixo **R$ 2,00**, preço sugerido **R$ 20,90**, sobra **R$ 5,34**, piso
**R$ 13,27**; meta de R$ 3.000 → **562 copos** no mês, **19 por dia**. Se
`npm test` não passar, a fórmula está errada.

## Painel administrativo

`/admin`, liberado por `ADMIN_EMAILS` (server-only). Mostra cadastros, quantos
montaram a primeira ficha, e edita os links de vídeo do tutorial e as taxas —
tudo em `config_app`, **sem redeploy**.

Requer `SUPABASE_SERVICE_ROLE_KEY` (JWT longo). Essa chave bypassa a RLS: só em
route handler, **nunca** em componente `"use client"`, nunca com `NEXT_PUBLIC_`.

---

Ferramenta desenvolvida pela [Locus Company](https://locuscompany.com.br).
