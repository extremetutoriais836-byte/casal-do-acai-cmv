@AGENTS.md

# CLAUDE.md

Guia para o Claude Code (e qualquer dev) trabalhar neste repositório.
A linha `@AGENTS.md` acima importa as regras específicas desta versão do Next.js — **leia-as**.

## O que é este projeto

**Calculadora de custo e preço para dono de açaiteria**, produto da **Locus Company**, vendido
por **assinatura mensal no cartão** pelo Asaas (7 dias grátis, depois R$ 19,90/mês com
renovação automática, cancelável a qualquer momento) e
acompanhado de bônus para baixar (Guia de boas práticas do
iFood e quatro e-books do Casal do Açaí). O público abriu a
loja no iFood e não sabe precificar — não sabe o que é CMV, margem ou ponto de equilíbrio.
Cada tela responde uma pergunta que ele já se faz, e o app termina numa frase:

> *"Coloque o copo de 300 ml a R$ 20,90 no iFood."*
> *"Para tirar R$ 3.000 por mês você precisa vender 562 copos (19 por dia)."*

Fluxo, em 4 etapas:

> O que você compra → O que vai em cada copo → Minha loja → Seus preços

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
ASAAS_API_KEY=...                       # SERVER-ONLY — chave da API do Asaas
ASAAS_ENV=sandbox                       # 'sandbox' (padrão) | 'production' — a chave $aact_prod_/$aact_hmlg_ vence
ASAAS_WEBHOOK_TOKEN=...                 # SERVER-ONLY — o mesmo token cadastrado no webhook do Asaas
# ASAAS_API_URL=...                     # opcional: força o endereço da API
```

**Assinatura no cartão com teste grátis (Asaas).** Desligada por padrão
(`config_app.cobranca_ativa = false`): todo mundo entra. No `/admin`: `dias_teste` (7) e
`preco_renovacao` (a mensalidade, 19,90). Ligada:
1. Conta nova nasce `acesso = 'pendente'`, sem `acesso_ate`: vê `LiberarAcesso` com o formulário
   do cartão (`AssinarCartao`). A tela diz, antes dos campos e num aceite obrigatório, que a
   assinatura **renova automaticamente** e que pode **cancelar a qualquer momento** (`lib/oferta.ts`
   tem as frases — página de venda, cadastro e app dizem a mesma coisa).
2. `POST /api/checkout` (cartão + titular: CPF/CNPJ, CEP, nº, celular) confere tudo de novo e cria
   `POST /v3/subscriptions` (`CREDIT_CARD`, `MONTHLY`, `externalReference` = conta da SESSÃO).
   **Teste** (`podeUsarTeste`: nunca pagou, nunca testou, CPF/CNPJ — `documento_hash` — nunca
   testou em outra conta): `nextDueDate` = hoje + `dias_teste`; o app abre na hora com
   `acesso_ate` = fim do teste + 1 dia de folga (a cobrança pode confirmar horas depois). Sem
   teste: `nextDueDate` = hoje, cobra já e o webhook libera. Freio: 5 tentativas de cartão por
   hora por conta. Assinatura antiga vencida é apagada no Asaas antes de criar a nova.
   **O cartão nunca é gravado nem logado** — só `cartao_final`/`cartao_bandeira` para exibir.
3. `POST /api/webhooks/asaas`: cada mensalidade paga → `acesso_ate = estenderUmMes(...)`, uma vez
   por pagamento; a 1ª tira a conta de `teste` para `ativa`. Conta achada por
   `externalReference`, `payment.subscription` ou cliente. `SUBSCRIPTION_DELETED/INACTIVATED` →
   `assinatura_status = 'cancelada'`. Estorno → `reduzirUmMes`. Idempotente por `event_id`.
4. `POST /api/assinatura/cancelar`: `DELETE /v3/subscriptions/{id}`; acesso segue até o fim do
   período pago (no teste, até `teste_ate`). Botão sempre à vista em `/assinatura`.
5. **Bônus só depois do 1º pagamento** (`bonusLiberado`): no teste a calculadora abre, os PDFs
   não (servidor em `/api/materiais/[slug]`). Cortesia e cobrança desligada: tudo liberado.
6. `AvisoVencimento`: nos 2 últimos dias do teste avisa data, valor e cartão da 1ª cobrança.
   Mensalidade recusada: `/assinatura` e `LiberarAcesso` mostram "pagar a mensalidade" (link do
   Asaas: Pix/boleto/cartão) ou cadastrar outro cartão.
No painel do Asaas: webhook para `<site>/api/webhooks/asaas`, eventos de cobrança **e de
assinatura**, mesmo token. A compra avulsa de R$ 49,90 saiu da tela; o webhook ainda reconhece
cobranças avulsas antigas.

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

#### Locus: venda e bônus

23. `schema_acesso.sql` — `restaurantes.acesso` ('liberado'|'pendente'; as contas que já
    existiam nasceram 'liberado'), `acesso_liberado_em`, `asaas_customer_id`; tabela `compras`
    (RLS: dono só LÊ as suas); `config_app` `cobranca_ativa` (false) e `preco_acesso` (null);
    trigger BEFORE INSERT `define_acesso_inicial` (usuário não escolhe o próprio acesso) e
    `protege_colunas_assinatura` estendida para `acesso`/`asaas_customer_id`.
25. `schema_assinatura_mensal.sql` — `restaurantes.acesso_ate`, `compras.tipo`
    ('primeira'|'renovacao'), `config_app` `preco_primeiro_mes` (49,90) e `preco_renovacao`
    (19,90); triggers estendidos para proteger `acesso_ate`. (`preco_acesso` fica, sem uso.)
26. `schema_ultima_visita.sql` — `restaurantes.ultima_visita` + RPC `registrar_visita()` (admin).
28. `schema_plataformas.sql` — `restaurantes.plataforma` (ifood|99food|keeta) e `taxa_entrega`
    (taxa total do app escolhido em Minha loja; null = regra antiga: própria 15,5%, plataforma =
    `taxa_plataforma`) + `config_app.taxas_plataformas` (referência por app/plano, editável no
    /admin; null = não divulgada). Presets e textos em `lib/plataformas.ts`.
27. `schema_teste_gratis.sql` — assinatura no cartão: `asaas_assinatura_id`, `assinatura_status`
    (teste|ativa|cancelada), `teste_ate`, `cartao_final/bandeira`, `documento_hash`, contador de
    tentativas; `config_app.dias_teste` (7); triggers protegem tudo isso (só service role).
24. `schema_materiais.sql` — bucket PRIVADO `materiais` no Storage (só PDF, até 50 MB), sem
    policy de leitura: download só por `/api/materiais/<slug>`.
29. `schema_insumos_compra.sql` — **só aditiva**, rodar ANTES de publicar o app que a usa. `insumos`:
    `categoria`, `compra_quantidade`, `compra_unidade`, `rendimento_origem`, `alertas_confirmados`,
    `conferido_em`. `quantidade_embalagem`/`unidade_medida` = o que dá para USAR; `compra_*` = o que
    veio da loja (vazio = cadastro antigo, mesma medida). Tabela `historico_cadastro` (só select/insert)
    e RPC `corrigir_insumo` (invoker): edita o ingrediente e TODOS os itens de copo juntos, ou nada.
    **Preço, quantidade e unidade mudam sempre pela RPC**; `update` direto só para `conferido_em` e `oculto`. Teste local, em Postgres
    descartável: `bash testes/migracoes.sh`. Regras e textos da tela: `lib/compra.ts`.
30. `schema_itens_cardapio.sql` — **só aditiva**, rodar ANTES de publicar o app (a leitura do restaurante
    pede as colunas). `restaurantes`: `itens_cardapio` (null = não disse), `itens_cardapio_adiado_em`
    ("Agora não"). Tabela `itens_planejados` (sem delete: tirar é `descartado`). Config
    `itens_cardapio_desde`: conta criada depois vê a pergunta de tela cheia; as outras, só uma faixa.
    Item montado = comida + embalagem, sem bloqueio (`lib/progresso.ts`); planejado NÃO é ficha vazia.
31. `schema_etapas_em_ordem.sql` — **só aditiva**, rodar ANTES de publicar o app. `restaurantes.insumos_concluidos_em`
    ("Já cadastrei tudo o que uso", não volta a fechar), `insumos.oculto` ("Não uso") e RPC `ocultar_insumo`
    (tira dos copos do cardápio padrão + esconde, com histórico; recusa se está em copo do lojista). Config
    `etapas_em_ordem_desde`: só conta criada depois tem as etapas 2 a 4 fechadas até conferir os ingredientes
    (`lib/conferencia.ts`). Ingrediente oculto fica fora de listas e seletores, mas continua no banco.
32. `schema_revisao.sql` — **só aditiva**, rodar ANTES de publicar o app (o cardápio pede a coluna nova).
    `fichas_tecnicas.alertas_confirmados` e RPC `trocar_insumo` (nos copos da lista, um ingrediente por outro da
    mesma loja, com histórico). `/revisar` mostra os alertas da conta (`lib/revisao.ts`), grava só no clique e
    desfaz pelo `antes` do histórico, só se nada mudou depois. O `/admin` mostra a contagem por conta.
33. `schema_canais.sql` — **só aditiva**, rodar ANTES de publicar o app. Tabela `canais_venda`, preenchida uma
    vez só: conta que já existia entra com o app que usa e a MESMA taxa, mais o balcão ligado com taxa 0.
    Rodar de novo não mexe em quem se cadastrou depois. As colunas antigas de `restaurantes` ficam como estão.
34. `schema_lembretes.sql` — **só aditiva**, rodar ANTES de publicar o app (a leitura do restaurante pede a
    coluna). `restaurantes.lembrete_adiado_ate`, config `lembretes_ativos` (false desliga para todos) e tabela
    `contatos_cs` (quem pediu ajuda e quem a equipe chamou), SEM política: só o servidor lê e grava.
35. `schema_regra_cmv.sql` — **só aditiva**, rodar ANTES de publicar o app (cardápio e restaurante pedem as
    colunas). `restaurantes.regra_cmv` (todas em 1), `fichas_tecnicas.adicionais_media_qtd` e `adicional_repete`,
    `ingredientes_ficha.quase_sempre` e RPC `trocar_regra_cmv`. Mudar o padrão das contas novas para 2 é outro
    comando, com aprovação própria.
36. `schema_desconto_canal.sql` — **só aditiva**, rodar ANTES de publicar o app (a leitura dos canais pede a
    coluna). `canais_venda.desconto_pct`, 0 em todos: com 0 o preço é o mesmo de antes.
37. `schema_ajuda.sql` — **só aditiva**. Gatilho `marcar_alteracao` em `insumos` e `fichas_tecnicas`:
    `updated_at` vira agora quando algo muda de verdade (antes nunca mudava). Config `whatsapp_ajuda` e
    `convite_gestao`, preenchidas no `/admin`.
38. `schema_combo.sql` — **só aditiva**. Tabela `itens_combo` (RLS pela ficha) e gatilho `conferir_combo`. Rodar
    ANTES do app: a leitura do cardápio usa a tabela.
39. `seed_cardapio_hamburgueria.sql` — **só aditiva**. Cardápio modelo de hambúrguer (3 lanches, 12 ingredientes de
    exemplo) em `templates_ficha`. As receitas antigas (X-Burger…) ficam, no formato que o app ignora.
40. `seed_cardapio_marmita_pizza.sql` — **só aditiva**. Marmita P, M e G; pizza broto e grande em três sabores.
41. `schema_receita.sql` — **só aditiva**. `insumos.receita`, `fichas_tecnicas.regra_combo`, tabela `itens_receita` e RPC
    `salvar_receita`. Rodar ANTES do app.
42. `schema_recusas_cartao.sql` — **só aditiva**, rodar ANTES do app. Tabela `recusas_cartao`: motivo que o Asaas deu quando
    o checkout falhou (`lib/recusas.ts`), sem dado do cartão. Só o servidor lê e grava; aparece em "Cartão que não passou" no /admin.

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
  `folga_pct`, `copos_mes`, `meta_mensal`, `copo_principal`, `onboarding_ok`, `bloqueado`,
  `acesso`, `acesso_ate`, `asaas_customer_id` (as três últimas: só service role escreve).
  Legado sem UI: `faturamento_estimado`, `ifood_conectado`, `plano`, `status_assinatura`, `trial_*`.
- `insumos` — matéria-prima. `custo_por_unidade` é coluna **GERADA** (`preco_pago / quantidade_embalagem`).
- `fichas_tecnicas` — os copos. `preco_venda` (o que cobra HOJE; 0 = não informado),
  `tamanho_ml`, `adicionais_gratis_max`, `meta_lucro` (override da loja), `ordem`,
  `origem_template` (chave do import idempotente).
- `ingredientes_ficha` — junção N:N ficha×insumo. `quantidade_utilizada` na **unidade original** do insumo.
  `tipo`: `base` (sempre vai) ou `adicional_gratis` (o cliente escolhe; contam os N mais caros).
- `canais_venda` — onde a loja vende (uma linha por canal: `ativo`, `modelo`, `taxa_pct`,
  `custo_por_pedido`, `itens_por_pedido`). Sem delete: desligar é `ativo = false`.
- `custos_fixos` — gastos mensais. A tela edita a linha `descricao = 'Gastos da loja'`;
  as demais linhas somam a ela (ficam atrás de "Detalhar gastos").
- `compras` — uma linha por cobrança no Asaas (`asaas_payment_id` único, `status` do Asaas,
  `tipo` primeira|renovacao, `invoice_url`). Escrita só pela service role (checkout e webhook).
- Storage `materiais` — os PDFs dos bônus; catálogo e textos em `lib/materiais.ts`.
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
            dashboard/      etapa 4 — "Seus preços" + "Seu cardápio" (aceita ?copo=<id>#cardapio)
            ficha-tecnica/  redireciona para o cardápio
            bonus/          "Seus bônus" (guia do iFood + e-books)
            assinatura/     "Minha assinatura" (validade, renovar, pagamentos)
  admin/ · api/admin/ · api/admin/config/ · api/admin/materiais/   painel interno (ADMIN_EMAILS)
  api/checkout/            cria/retoma a cobrança no Asaas
  api/webhooks/asaas/      libera/revoga o acesso
  api/materiais/[slug]/    download dos bônus (confere acesso, link de 2 min)
  fonts/                   Manrope 400–700 (woff2) + OFL.txt
components/
  AppContext.tsx   sessão, restaurante, config e contadores de etapa
  Sidebar.tsx · nav.ts · NavegacaoEtapas.tsx (só "voltar", só no celular)
  CardCardapioPadrao.tsx · CardapioVisual.tsx · AcoesPrecos.tsx · TourGuiado.tsx (tour com seta, alvos `data-tour`, passos em lib/tour.ts) · Toast.tsx
  LiberarAcesso.tsx (tela de assinatura no lugar do app) · AssinarCartao.tsx (formulário do cartão)
  AvisoVencimento.tsx · AdminMateriais.tsx (upload dos PDFs) · Logo.tsx
  ui.tsx           primitivos (Card, Input, Chip, Interruptor, Dica, ...)
lib/
  calculo.ts       O MOTOR. Puro: sem Supabase, sem React. Toda conta mora aqui.
  cardapio.ts      banco -> motor: lê insumos/fichas/itens e traduz kg/L -> g/ml
  templates.ts     cardápio padrão: leitura dos modelos + importador idempotente
  precos.ts        saída: texto para WhatsApp e CSV
  asaas.ts         SERVER-ONLY: cliente HTTP do Asaas + decisões do webhook (puras, testadas)
  acesso.ts        assinatura: temAcesso, estenderUmMes/reduzirUmMes, preço da próxima compra
  materiais.ts     catálogo dos bônus (textos, arquivo no bucket, nome do download)
  restaurante.ts · config.ts · format.ts · erros.ts
  supabase.ts (browser, lazy) · supabaseServer.ts · supabaseAdmin.ts (service role)
  *.test.ts        Vitest
proxy.ts           proteção de rota (o antigo middleware.ts do Next < 16)
scripts/smoke.mjs  jornada inteira num navegador de celular
public/locus-logo-escuro.svg · locus-logo-claro.svg · locus-simbolo.svg   a marca
```

## Convenções e regras importantes

- **Nenhuma conta em componente.** Todo número que aparece na tela sai de `lib/calculo.ts`
  (motor puro, coberto por `lib/calculo.test.ts` com o exemplo de referência). A tela lê com
  `carregarCardapio()` (lib/cardapio), monta a loja com `paraLojaCalc()` e chama
  `calcularCopo()` / `resumoMeta()` / `simularDesconto()`. Se precisar de um número novo,
  ele nasce no motor, com teste.
- **Preço por canal** (`lib/canais.ts`): o mesmo copo tem um preço no iFood, 99Food, Keeta e balcão.
  `useApp()` entrega `canais` (sempre os quatro) e `principal` (o primeiro ligado com taxa, na ordem
  acima); toda conta passa por `paraLojaCalc(loja, gasto, canal)`. O principal manda no destaque, na
  meta do mês, no simulador e no preço de hoje. Sem linha em `canais_venda` = conta nova: iFood,
  99Food e balcão com as taxas de referência; a primeira gravação salva os quatro. Canal sem taxa
  (Keeta) nunca mostra preço. O app principal é espelhado em `restaurantes.plataforma`,
  `modelo_entrega` e `taxa_entrega`: é o caminho de volta. 99Food com entrega da 99 soma
  `custo_por_pedido / itens_por_pedido` antes de dividir pela taxa.
- **O que a loja vende** (`restaurantes.nicho`: acaiteria, hamburgueria, marmitaria, pizzaria, outro; **vazio =
  açaiteria**). Perguntado no cadastro, editável em Minha loja. As palavras moram em `lib/vocabulario.ts`: escreva o
  texto UMA vez com marcas, `t("Monte {o|a} {copo}")` (`useVocab()` nas telas, `falar(v, …)` na lib). **Nunca escrever
  "copo" ou "açaí" fixo numa tela**; o teste confere. Nome interno continua `copo` (colunas, funções). Categorias novas
  (carne, pão, verdura, molho) só são reconhecidas fora da açaiteria. `carregarTemplates` traz os modelos de todos
  os tipos: quem trocou de tipo continua vendo "preço de exemplo" no que importou.
- **Página de venda** (Etapa 5C): "/" fala com qualquer delivery; `/para/acai`, `/para/hamburguer`, `/para/marmita` e
  `/para/pizza` falam com um ramo (uma para cada anúncio, título e descrição próprios) e abrem o cadastro já marcado
  (`/cadastro?vende=`). Textos em `lib/venda.ts`, números em `lib/exemploVenda.ts` (motor do app, travados em teste).
  Fora da açaiteria, sempre dizer que os e-books têm exemplos de açaí. Rota pública nova precisa entrar no `proxy.ts`.
- **Combo** (`itens_combo`, Etapa 5B): item formado por outros itens. O custo do outro item é calculado na hora pelo
  motor (`linhasDoCombo`), com a folga dele dentro; nada é copiado. Combo não entra em combo (gatilho no banco) e
  item que está num combo não é apagado. `FichaRow.produtos` é ligado por `ligarCombos`: ao perguntar "tem algo
  dentro?", usar `temConteudo(f)`/`todosOsItens(f)`, nunca só `f.itens`. A view `vw_cmv_ficha` não soma combos.
- **Receita feita na loja** (`insumos.receita` + `itens_receita`, Etapa 6): é um ingrediente comum nas fichas. O custo é
  recalculado a cada leitura por `resolverReceitas` (`lib/cardapio.ts`), com o preço de agora: **ler ingredientes sempre
  por `carregarInsumos`/`carregarCardapio`**, nunca direto da tabela (`preco_pago` é só a foto do dia). Com problema, o
  custo vira 0 e a ficha trava. Grava só pela RPC `salvar_receita`; a unidade não muda depois de criada. Receita não
  entra em receita. "Transformar em receita" troca um ingrediente comprado, com o antes no histórico.
- **Meio a meio** (`fichas_tecnicas.regra_combo = 'mais_caro'`): os itens de `itens_combo` são sabores e só o mais caro
  entra em `itensBase`; todos ficam em `ResultadoCopo.juntos`. Só aparece para pizzaria.
- **Peso pronto** (arroz, feijão, macarrão, carne): mesmo campo de rendimento da 2C, pergunta opcional em
  `perguntaRendimento`. Nos modelos, `compra` é o que se compra e `quantidade` o que rende.
- **Excluir item**: apagar só a ficha (os ingredientes saem em cascata, no mesmo passo) e antes soltar o
  `copo_principal`, que não tem cascata.
- **Duplicar item** (`lib/duplicar.ts`): mesmos ingredientes e regras, sem preço de hoje nem vínculo com o modelo.
- **Ajuda no campo** (`lib/ajuda.ts`): textos do "?" e a chave do vídeo de cada um em `tutorial_videos`.
  `<Ajuda sobre="…">` fica FORA do `<label>` e nunca dentro de `<p>` (é um `<dialog>`). O vídeo toca na página,
  por `youtube-nocookie.com`: se entrar uma CSP (está na branch da Etapa 1), incluir em
  `frame-src https://www.youtube-nocookie.com`. WhatsApp de ajuda e convite da gestão vêm do `/admin`; vazios,
  não aparecem. "Faz N dias que você não confere seus preços" usa `diasSemConferir()`.
- **Preço de tabela com promoção** (`canais_venda.desconto_pct`, 0 a 50): `precoTabela` é o que se DIGITA
  no cardápio; `precoSugerido` é o que o cliente PAGA, já com o desconto. Sem desconto os dois são iguais.
  Tela, lista, papel e planilha mostram `precoTabela`; sobra, CMV e divisão do preço são sobre
  `precoSugerido`. `preco_venda` ("Quanto você cobra hoje?") é preço de tabela.
- **Duas regras de CMV** (`LojaCalc.regraCmv`, em `calcularCopo`). Regra 1, a de sempre: os N adicionais
  mais caros e folga sobre tudo. Contas antigas dependem dela, centavo por centavo: **não mexer**. Regra 2:
  adicional "quase sempre" inteiro + média dos demais nas vagas que sobram; folga só em comida medida em g
  ou ml; `piorCaso` vai junto e a tela mostra SEMPRE. Quem decide é o lojista, para a loja toda, em
  `/nova-conta` (`lib/novaConta.ts` compara copo por copo): a troca é a RPC `trocar_regra_cmv`, com histórico
  e volta. Não é oferecida com alerta aberto em "Revisar". O padrão da conta nova ainda é 1.
  Folga é a mão pesada na hora de servir; casca e perda de preparo ficam no rendimento do ingrediente.
- **Seu cardápio** (`lib/cardapioVisual.ts`, em `/dashboard#cardapio`): cada item é `incompleto` ou
  `lucro` (SEM preço em lugar nenhum: destaque, meta, lista, papel, planilha), `exemplo` ou `revisar`
  (tem preço, mas não conta como "preço certo") ou `certo`. Incompleto = falta comida, embalagem,
  preço, quantidade ou um ingrediente sumiu. Tela, impressão, WhatsApp e planilha saem dos mesmos
  resultados. Partes de um preço na tela passam por `contaDaVenda()` / `contaDoCusto()`, que fecham
  os centavos. `/ficha-tecnica` só redireciona. O papel é `.so-impressao`, direto no `<body>`.
- **Lembrete** (`lib/lembrete.ts`): "Faltam 8 dos seus 10 itens" nos dias 2, 5 e 10 desde o cadastro, só ao
  ABRIR o app e só para quem disse quantos itens tem. Mostrar já grava o próximo dia. "Travei" registra em
  `contatos_cs` por `/api/ajuda`. No `/admin`, "Quem parou no meio" abre o WhatsApp com a mensagem pronta:
  **nada é enviado sozinho**; mensagem automática é outra decisão (consentimento, custo, número).
- **Lucro por copo confirmado:** quando o lucro pedido passa de `LUCRO_ALTO_VEZES` (2) vezes o
  custo do copo, as telas perguntam antes de mostrar preço (`lib/lucro.ts`). O "sim" fica em
  `fichas_tecnicas.alertas_confirmados`, chave `lucro_alto|<valor>`: outro valor pergunta de novo.
  Lista de preços e meta do mês só saem com os lucros confirmados.
- **Meta do mês** = `ceil((meta_mensal + gasto fixo) / média(sobra + gasto fixo por copo))`.
- **Preço de hoje** (`preco_venda`) se compara com `precoIdealBruto`, nunca com o arredondado:
  quem já cobre a conta não é mandado mudar. Contas antigas podem ter o preço do kit antigo.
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
- **Design / marca Locus:** tokens em `app/globals.css` (`@theme`), nunca cor hardcoded.
  Paleta oficial: **grafite** `#252526` (`ink`, `brand-deep`: texto, títulos, cartões escuros,
  fundo das telas de entrada), **azul profundo** `#27498C` (`brand`: botões e links), **azul
  claro** `#7796F2` (`brand-light`/`accent`: destaque e texto sobre fundo escuro), **prata**
  `#BFBFBF` (`prata`: wordmark sobre fundo escuro). Fonte **Manrope** (next/font/local).
  - **Azul claro e prata NUNCA são texto sobre fundo claro** (2,8:1 e 1,8:1, reprovam).
  - Verde (`profit`) = lucro/sucesso; laranja (`warn`) = alerta e "preço de exemplo";
    vermelho (`loss`) = prejuízo.
  - Logo: `components/Logo.tsx` usa os SVG de `public/` — `variant="dark"` (prata, sobre fundo
    escuro) ou `"light"` (grafite, painel). São arquivos, não SVG embutido, para os ids de
    gradiente não colidirem com dois logos na página. Reconstruídos do logo oficial: o "us" é
    contorno da própria Manrope Bold.
  - Painel `(app)` é claro; `(auth)` é escuro (`.brand-glow`). Não inverter.
  - Celular primeiro (390 px); conteúdo nunca rola para os lados.
  - `Input`/`Select` de `ui.tsx` só são `w-full` quando ninguém passa outra largura — `w-full`
    junto com `w-24` faz o `w-full` vencer.
- **UX estabelecida:** `"Salvando…"` durante a gravação, `ConfirmDialog` para exclusões,
  atualização **otimista** + persistência. Campos numéricos salvam ao sair do campo (blur) e
  com Enter. Cada etapa termina num botão primário "Próximo: …". Ajuda curta em `<Dica>`
  (é `<details>`, não hover — no celular não existe hover).
- **Linguagem:** pt-BR, direto, sem "você deve". A palavra **CMV** não aparece em tela, só o
  percentual dentro de "Ver a conta completa" e da ficha técnica. Moeda sempre por `brl()` (gera espaço inseparável
  depois de "R$" — em teste, normalize antes de comparar).
- **Acesso pago:** `acesso` só muda pela service role (webhook do Asaas e `/admin`). Os dois
  triggers de `restaurantes` garantem isso também no INSERT. A tela de compra esconde a
  calculadora no cliente; o que é conteúdo pago de verdade — os PDFs — é conferido no
  servidor (`/api/materiais/<slug>` + `temAcesso()`), com link assinado de 2 minutos.
- **`lib/asaas.ts` e `lib/supabaseAdmin.ts` nunca em `"use client"`.** (`lib/acesso.ts` é puro
  e a tela usa `temAcesso`/`diasRestantes`; o preço cobrado, porém, só o servidor decide.)
- **iFood / assinatura antiga:** as tabelas da versão SaaS seguem no banco, sem UI.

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

- **Asaas não foi exercitado contra o servidor real.** O código segue a API v3 (cabeçalho
  `access_token`, `POST /customers`, `POST /payments` com `billingType: UNDEFINED`, webhook com
  `asaas-access-token`), testado com fetch falso e banco em memória. Antes de ligar a cobrança
  em produção: uma compra ponta a ponta no sandbox. Se o endereço da API mudar, `ASAAS_API_URL`.
- **A calculadora em si é protegida só na tela.** Quem não pagou e chamasse o Supabase à mão
  usaria os próprios dados para fazer as próprias contas — sem valor a proteger. Os bônus, sim,
  são protegidos no servidor.
- **Texto do Guia do iFood** em `lib/materiais.ts` é genérico; trocar pelo conteúdo real.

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
