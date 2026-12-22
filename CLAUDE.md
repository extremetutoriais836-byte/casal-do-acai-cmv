@AGENTS.md

# CLAUDE.md

Guia para o Claude Code (e qualquer dev) trabalhar neste repositório.
A linha `@AGENTS.md` acima importa as regras específicas desta versão do Next.js — **leia-as**.

## O que é este projeto

**Calculadora de custo e preço para dono de açaiteria** (Casal do Açaí). O público abriu a
loja no iFood e não sabe precificar — não sabe o que é CMV, margem ou ponto de equilíbrio.
Cada tela responde uma pergunta que ele já se faz, e o app termina numa frase:

> *"Coloque o copo de 300 ml a R$ 20,90 no iFood."*
> *"Para tirar R$ 3.000 por mês você precisa vender 562 copos (19 por dia)."*

Fluxo, em 4 etapas:

> O que você compra → O que vai em cada copo → Minha loja → Seu preço no iFood

Não é ERP, não é sistema de gestão, não integra com o iFood. (O repositório nasceu de um
SaaS para restaurantes com integração iFood e cobrança; nada disso existe neste app. As
tabelas daquela época seguem no banco, sem UI.)

## Stack

- **Next.js 16.2.9** (App Router, **Turbopack**) · **React 19** · **TypeScript**
- **Tailwind CSS v4** (`@import "tailwindcss"` em `app/globals.css`, sem `tailwind.config`)
- **Supabase** — Postgres + Auth, via `@supabase/ssr` (sessão em **cookies**) e `@supabase/supabase-js`
- **lucide-react** — **major 1.x** (mais nova que o esperado; checar export antes de usar ícone novo)
- **Vitest** para o motor de cálculo, o importador e os formatos de saída (`npm test`).

## Como rodar

```bash
npm install
cp .env.example .env.local   # preencha ANTES do build: o build embute NEXT_PUBLIC_*
npm run dev                  # http://localhost:3000
npm test                     # Vitest
```

**Variáveis de ambiente (`.env.local`):**

```
NEXT_PUBLIC_SUPABASE_URL=...
NEXT_PUBLIC_SUPABASE_ANON_KEY=...       # chave pública "anon"; vai no JS do navegador
SUPABASE_SERVICE_ROLE_KEY=...           # SERVER-ONLY — bypassa RLS; só lib/supabaseAdmin.ts
ADMIN_EMAILS=...                        # SERVER-ONLY — quem entra no /admin (separados por vírgula)
```

`lib/supabase.ts` falha **alto e claro** se as chaves estiverem ausentes, no valor de
placeholder ou com caractere que não cabe em cabeçalho HTTP (ex.: "…" colado do painel) — não
mascara com fallback. E o cliente é criado sob demanda (Proxy), para o build não quebrar ao
pré-renderizar sem as variáveis.

## Banco de dados (rodar na ordem, no SQL Editor do Supabase)

Os `.sql` na raiz são migrações idempotentes:

1. `schema.sql` — tabelas base + view **`vw_cmv_ficha`** (CMV/margem/CMV% por prato)
2. `schema_rls.sql` — **RLS** em todas as tabelas + `security_invoker` na view
3. `schema_custos.sql` — coluna `restaurantes.faturamento_estimado`
4. `schema_mapeamentos.sql` — tabela `mapeamentos_ifood` (De-Para) + RLS
5. `schema_pedidos.sql` — tabela `pedidos_simulados` + RLS
6. `schema_status_ifood.sql` — coluna `restaurantes.ifood_conectado`
7. `schema_assinaturas.sql` — colunas de plano/trial em `restaurantes` + trigger de
   proteção de coluna + tabela `eventos_webhook` (idempotência)
8. `schema_onboarding.sql` — coluna `restaurantes.onboarding_ok` (dispensar checklist)
9. `schema_pedidos_reais.sql` — tabela `pedidos_ifood` (pedidos REAIS importados do iFood) + RLS
10. `schema_resumo.sql` — RPCs `resumo_vendas(restaurante_id, periodo)` e `vendas_por_prato(restaurante_id)`
    (agregação no banco p/ o dashboard Pro; SECURITY INVOKER → respeita RLS)
11. `schema_cs_loja.sql` — tabela `cs_loja` (roteamento CS↔loja p/ o relatório); RLS sem policy
    (uso interno só via service role)
12. `schema_templates_nicho.sql` — tabela `templates_ficha` (kits curados por nicho) + seed v1;
    RLS leitura pública. Alimenta `/fichas/sugeridas` (pré-monta fichas do cardápio via `lib/match`)
13. `schema_benchmark.sql` — RPCs `evolucao_desde` (série própria, INVOKER) e `benchmark_nicho`
    (agregado ANÔNIMO por nicho, SECURITY DEFINER, mínimo 3 lojas — LGPD). Onboarding §6/§8.
14. `schema_multitenant.sql` — **fundação multi-tenant** (organizacao→lojas→membros + papel),
    backfill (cada loja → 1 org, dono), helper `tem_acesso_loja` e **RLS backward-compatible**
    (`restaurante_id = auth.uid()` OU membros) em todas as tabelas. **NÃO quebra contas 1-loja.**
15. `schema_gestor.sql` — `gestores_locus` + RPC `carteira_gestor` (visão interna de carteira).

#### Versão Casal do Açaí (app atual — rodar depois das anteriores)

16. `schema_entrega.sql` — em `restaurantes`: `modelo_entrega` ('propria'|'plataforma'),
    `taxa_plataforma` (padrão 30), `meta_lucro` (padrão 4,00), `bloqueado`, `email`.
    Substitui o `TAXA_IFOOD_PADRAO` fixo — a taxa passa a ser **por restaurante**.
17. `schema_config.sql` — tabela `config_app` (chave-valor jsonb): `tutorial_videos`,
    `faixas_cmv`, `taxas_entrega`, `meta_lucro_padrao`. RLS: **leitura pública**,
    escrita só via service role (painel `/admin`) — permite trocar sem redeploy.
18. `seed_acaiteria.sql` — kit de açaiteria em `templates_ficha`. **Atenção:** usa o
    schema REAL (`nicho, nome_prato_modelo, insumos`), não a coluna `payload`.
19. `schema_bloqueio.sql` — estende `protege_colunas_assinatura` para também blindar
    `bloqueado` e `email` (sem isso, o usuário se desbloqueava sozinho pela anon key)
    e fixa `search_path`. **Rodar sempre depois do `schema_entrega.sql`.**
20. `schema_telefone.sql` / `schema_loja.sql` — `restaurantes.telefone` (WhatsApp,
    só dígitos com DDI 55) e `restaurantes.nome_loja`.

#### v2 da precificação (rodar depois das anteriores)

21. `schema_v2_precificacao.sql` — **só aditiva**. `restaurantes`: `folga_pct`
    (padrão 10), `copos_mes`, `meta_mensal`, `copo_principal`. `fichas_tecnicas`:
    `tamanho_ml`, `adicionais_gratis_max` (padrão 0), `meta_lucro` (override por
    copo), `ordem`, `origem_template`. `ingredientes_ficha`: `tipo`
    ('base' | 'adicional_gratis', padrão 'base'). Policy `templates_leitura`.
22. `seed_cardapio_acaiteria.sql` — o cardápio padrão: 4 copos em `templates_ficha`,
    cada um com o catálogo de 14 insumos e 11 itens. O catálogo é escrito uma vez e
    replicado pelo próprio INSERT. 500 ml (280 g) e 700 ml (400 g) de açaí, e a
    paçoca fora do 300 ml, são **proposta** — confirmar.
23. `schema_plataforma.sql` — em `restaurantes`: `plataforma` (ifood|99food|keeta…) e
    `plano_plataforma`. A taxa que entra no preço continua em `taxa_plataforma`
    (com `modelo_entrega='plataforma'`). Catálogo de apps/planos em `lib/plataformas.ts`,
    sobrescrevível pela chave `plataformas` de `config_app` (sem redeploy). Sem a
    migração o app segue funcionando (lê/grava só a taxa).

> **Dois formatos em `templates_ficha`.** Os 5 modelos da v1 têm `insumos` como
> **array**; os 4 da v2, como **objeto** com `catalogo` e `itens`. Os antigos ficam
> (nada é apagado) e o importador os ignora **pelo formato**. Não "limpe" isso
> apagando linhas.

> O app atual (Casal do Açaí) usa apenas: `restaurantes`, `insumos`, `fichas_tecnicas`,
> `ingredientes_ficha`, `custos_fixos`, `config_app` e `templates_ficha`.
> (`vw_cmv_ficha` continua no banco e continua certa, mas não soma adicionais grátis
> nem folga — o app calcula em `lib/calculo.ts`, não lê a view.)
> As tabelas de iFood/pedidos/assinatura seguem no banco (nada foi apagado), mas não
> têm UI — o caminho de volta continua curto.

### Modelo de dados (resumo)

- `restaurantes` — "perfil" do dono. **`id = auth.uid()`** (1 usuário = 1 restaurante).
  Usadas pelo app: `nome_loja`, `telefone`, `modelo_entrega`, `taxa_plataforma`, `meta_lucro`,
  `folga_pct`, `copos_mes`, `meta_mensal`, `copo_principal`, `onboarding_ok`, `bloqueado`.
  Legado sem UI: `faturamento_estimado`, `ifood_conectado`, `plano`, `status_assinatura`, `trial_*`.
- `insumos` — matéria-prima. `custo_por_unidade` é coluna **GERADA** (`preco_pago / quantidade_embalagem`).
- `fichas_tecnicas` — os copos. `preco_venda` (o que cobra HOJE; 0 = não informado),
  `tamanho_ml`, `adicionais_gratis_max`, `meta_lucro` (override da loja), `ordem`,
  `origem_template` (chave do import idempotente).
- `ingredientes_ficha` — junção N:N ficha×insumo. `quantidade_utilizada` na **unidade original** do insumo.
  `tipo`: `base` (sempre vai) ou `adicional_gratis` (o cliente escolhe; contam os N mais caros).
- `custos_fixos` — gastos mensais. A tela edita a linha `descricao = 'Gastos da loja'`;
  as demais linhas somam a ela (ficam atrás de "Detalhar gastos").
- `mapeamentos_ifood` — De-Para produto iFood → ficha. `unique(restaurante_id, ifood_produto_id)`.
- `pedidos_simulados` — **snapshot** financeiro de cada venda simulada (valores congelados).
- View `vw_cmv_ficha` — `cmv = Σ(quantidade_utilizada × custo_por_unidade)`, margem, `cmv_pct`.

## Arquitetura de pastas

```
app/
  layout.tsx · page.tsx ("/" -> /dashboard) · not-found.tsx · error.tsx · globals.css
  (auth)/   login · cadastro · esqueci-senha · nova-senha        (superfície escura)
  (app)/    layout.tsx (Sidebar + AppProvider)                    (superfície clara)
            insumos/        etapa 1 — "O que você compra"
            fichas/         etapa 2 — "O que vai em cada copo"
            custos-fixos/   etapa 3 — "Minha loja"
            dashboard/      etapa 4 — "Seu preço no iFood"
            ficha-tecnica/  "A conta completa" (aceita ?copo=<id>)
  admin/ · api/admin/ · api/admin/config/      painel interno (ADMIN_EMAILS)
components/
  AppContext.tsx   sessão, restaurante, config e contadores de etapa
  Sidebar.tsx · nav.ts · NavegacaoEtapas.tsx (só "voltar", só no celular)
  CardCardapioPadrao.tsx · LevarOsPrecos.tsx · OnboardingModal.tsx · Toast.tsx
  ui.tsx           primitivos (Card, Input, Chip, Interruptor, Dica, ...)
lib/
  calculo.ts       O MOTOR. Puro: sem Supabase, sem React. Toda conta mora aqui.
  cardapio.ts      banco -> motor: lê insumos/fichas/itens e traduz kg/L -> g/ml
  templates.ts     cardápio padrão: leitura dos modelos + importador idempotente
  precos.ts        saída: texto para WhatsApp e CSV
  restaurante.ts · config.ts · format.ts · erros.ts
  supabase.ts (browser, lazy) · supabaseServer.ts · supabaseAdmin.ts (service role)
  *.test.ts        Vitest
proxy.ts           proteção de rota (o antigo middleware.ts do Next < 16)
scripts/smoke.mjs  jornada inteira num navegador de celular
```

## Convenções e regras importantes

- **Nenhuma conta em componente.** Todo número que aparece na tela sai de `lib/calculo.ts`
  (motor puro, coberto por `lib/calculo.test.ts` com o exemplo de referência). A tela lê com
  `carregarCardapio()` (lib/cardapio), monta a loja com `paraLojaCalc()` e chama
  `calcularCopo()` / `resumoMeta()` / `simularDesconto()`. Se precisar de um número novo,
  ele nasce no motor, com teste.
- **Multi-tenant por `auth.uid()`.** Todo fetch/insert filtra/grava `restaurante_id = user.id`.
  Use `getUsuarioAtual()` no mount; chame `ensureRestauranteDoUsuario(user)` antes de inserts
  que dependem da FK `restaurante_id`.
- **Segurança em 2 camadas:** `proxy.ts` protege **rota**; **RLS** protege **dado**.
  Uma não substitui a outra. Toda tabela nova → ligar RLS com policy `restaurante_id = auth.uid()`.
- **Segredos só no servidor.** `SUPABASE_SERVICE_ROLE_KEY` só em `lib/supabaseAdmin.ts`,
  usado só por route handler. Nunca importar em componente `"use client"`, nunca `NEXT_PUBLIC_`.
- **Conversão de unidades:** o banco guarda na unidade de COMPRA do insumo (160 g de açaí
  comprado em kg = 0,16); o motor só pensa em g/ml/un. A tradução acontece num lugar só:
  `lib/cardapio.ts` (`quantidadeBase`, `quantidadeArmazenada`, `custoUnitarioBase`). Nenhuma
  tela converte unidade por conta própria. O custo do insumo é exibido "R$ X / 100 g".
- **Decimais:** `parseDecimalBR()` (lib/format) aceita vírgula br; inputs numéricos usam `step="any"`.
- **Moeda:** `brl()` (lib/format), `Intl.NumberFormat pt-BR`.
- **Design / marca Casal do Açaí:** tokens em `app/globals.css` (`@theme`), nunca cor
  hardcoded. Roxo `--color-brand` #65037E (ação), `--color-brand-deep` #3F034E (títulos e
  cartões de destaque), amarelo `--color-accent` #FDCA01, fundo creme `--color-surface`
  #FFF9F2, texto `--color-ink` #2A1F2E.
  - **Amarelo NUNCA é texto sobre fundo claro** (1,54:1, reprova). Só preenchimento, ou texto
    sobre roxo. Para texto âmbar em fundo claro: `--color-accent-ink`.
  - **Verde (`profit`) é reservado a lucro/sucesso**; `warn` (laranja) a alerta e "preço de
    exemplo"; `loss` (vermelho) a prejuízo.
  - Painel `(app)` é claro; `(auth)` é escuro (`.brand-glow`). Não inverter.
  - Celular primeiro (390 px); conteúdo nunca rola para os lados.
- **UX estabelecida:** `"Salvando…"` durante a gravação, `ConfirmDialog` para exclusões,
  atualização **otimista** + persistência. Campos numéricos salvam ao sair do campo (blur) e
  com Enter. Cada etapa termina num botão primário "Próximo: …". Ajuda curta em `<Dica>`
  (é `<details>`, não hover — no celular não existe hover).
- **Linguagem:** pt-BR, direto, sem "você deve". A palavra **CMV** não aparece em tela, só o
  percentual dentro de "A conta completa". Moeda sempre por `brl()` (gera espaço inseparável
  depois de "R$" — em teste, normalize antes de comparar).
- **iFood / cobrança:** as tabelas e o código da versão SaaS (iFood, assinatura, paywall)
  NÃO existem neste app. As tabelas seguem no banco, sem UI. O trigger
  `protege_colunas_assinatura` continua valendo e blinda `bloqueado` e `email`.

## Validação

Três portões, nesta ordem, antes de considerar pronto:

1. `npm test` — Vitest: o motor (exemplo de referência + bordas), o importador (banco de
   mentira em memória) e os formatos de saída.
2. `npm run build` — compila + TypeScript + ESLint.
3. `node scripts/smoke.mjs` — a jornada inteira num navegador de celular. Precisa de rede até
   o Supabase do projeto, e o `.env.local` tem de existir ANTES do `npm run build`: o build
   embute as variáveis `NEXT_PUBLIC_*`.
O hint `'FormEvent' is deprecated` é falso-positivo dos tipos do React — ignorar.

## Dívida técnica consciente (não esquecer)

- **Gramaturas a confirmar.** No cardápio padrão, 500 ml (280 g de açaí) e 700 ml (400 g)
  são proposta; a paçoca fora do copo de 300 ml (25 / 35 / 40 g) também. 300 ml = 160 g e
  1 L = 800 g são confirmados. Corrigir = editar `seed_cardapio_acaiteria.sql` e rodar de
  novo (o ON CONFLICT atualiza). Contas que já importaram não mudam.
- **`vw_cmv_ficha` está desatualizada em relação ao app.** Soma todos os itens, inclusive
  todos os adicionais, e não aplica folga. O app não a lê. Se algo externo passar a ler,
  ela precisa contar só os N mais caros.
- **Excluir copo = apaga os itens e depois a ficha**, em duas chamadas (não transacional).
  Se a segunda falhar, sobra um copo vazio — visível e reexcluível. Futuro: RPC.
- **Folga é da loja, não do copo**, por decisão de produto. Se um dia variar por copo,
  a coluna nova vai em `fichas_tecnicas` e o motor já aceita um `folgaPct` por chamada.

## Git

Repositório: `casal-do-acai-cmv` (público — `.env.local` nunca entra; o `.gitignore`
cobre). Trabalhar em branch a partir de `main`; só commitar/pushar quando solicitado.
Nenhum nome ou e-mail de pessoa em commit, seed ou config.
