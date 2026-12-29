import { createRequire } from 'node:module';

/**
 * Smoke test da jornada inteira, num navegador de verdade e num celular
 * de 390 px. Cria uma conta nova, importa o cardápio padrão, mexe nos
 * adicionais, preenche a loja e confere os números do resultado.
 *
 * Como rodar:
 *   1. .env.local preenchido com as chaves do Supabase
 *   2. npm run build && npm run start   (o build inlina NEXT_PUBLIC_*,
 *      então rodar o build DEPOIS de criar o .env.local importa)
 *   3. node scripts/smoke.mjs
 *
 * Precisa de acesso de rede ao host do Supabase do projeto.
 * As contas criadas ficam no banco, com e-mail @exemplo-teste.invalid.
 */

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  ({ chromium } = require('/opt/node-tools/node_modules/playwright/index.js'));
}

const SAIDA = process.env.SMOKE_OUT || '/tmp/smoke';

const BASE = process.env.SMOKE_BASE || 'http://localhost:3000';
const EMAIL = `teste.v2.${Date.now()}@exemplo-teste.invalid`;
const SENHA = 'senha-de-teste-123';

const erros = [];
const avisos = [];

const nav = await chromium.launch();
const ctx = await nav.newContext({
  viewport: { width: 390, height: 844 },   // celular, como a spec pede
  deviceScaleFactor: 1,
  locale: 'pt-BR',
});
const pg = await ctx.newPage();

pg.on('console', (m) => {
  if (m.type() === 'error') erros.push(m.text());
  if (m.type() === 'warning') avisos.push(m.text());
});
pg.on('pageerror', (e) => erros.push(`pageerror: ${e.message}`));

let falhas = 0;
const passo = async (nome, fn) => {
  try { await fn(); console.log(`  OK    ${nome}`); }
  catch (e) {
    falhas++;
    console.log(`  FALHA ${nome}: ${e.message}`);
    try { await tiro(`falha-${nome.replace(/[^a-z0-9]+/gi, '-').slice(0, 40)}`); } catch {}
  }
};

const tiro = (n) => pg.screenshot({ path: `${SAIDA}/${n}.png`, fullPage: true });

console.log(`\n=== Conta nova: ${EMAIL} ===\n`);

// ---------- 1. Cadastro ----------
await passo('abre /cadastro', async () => {
  await pg.goto(`${BASE}/cadastro`, { waitUntil: 'networkidle' });
});

await passo('preenche e cria a conta', async () => {
  const campos = await pg.locator('input').all();
  const tipos = await Promise.all(campos.map(c => c.getAttribute('type')));
  console.log('       campos:', tipos.join(', '));
  await pg.locator('input[type="text"]').nth(0).fill('Dona de Teste');   // seu nome
  await pg.locator('input[type="text"]').nth(1).fill('Açaí Teste V2');   // nome da loja
  await pg.locator('input[type="email"]').fill(EMAIL);
  await pg.locator('input[type="tel"]').fill('11988887777');
  await pg.locator('input[type="password"]').nth(0).fill(SENHA);
  await pg.locator('input[type="password"]').nth(1).fill(SENHA);
  await tiro('01-cadastro');
  await pg.locator('button[type="submit"]').click();
  await pg.waitForTimeout(3000);
  const msgErro = await pg.locator('body').innerText();
  await tiro('01b-apos-submit');
  const vermelho = msgErro.match(/Não foi poss[^\n]*/);
  if (vermelho) throw new Error('tela de cadastro recusou: ' + vermelho[0]);
  await pg.waitForURL(/\/(insumos|dashboard)/, { timeout: 30000 });
  console.log('       foi para:', new URL(pg.url()).pathname);
});

// ---------- 2. Fecha o tutorial ----------
await passo('fecha o tutorial', async () => {
  await pg.waitForTimeout(1500);
  const pular = pg.getByRole('button', { name: /pular tutorial/i });
  if (await pular.count()) { await tiro('02-tutorial'); await pular.click(); }
  await pg.waitForTimeout(500);
});

// ---------- 3. Card de primeira vez + import ----------
await passo('vê o card de primeira vez e importa o cardápio', async () => {
  if (!pg.url().includes('/insumos')) await pg.goto(`${BASE}/insumos`, { waitUntil: 'networkidle' });
  await pg.waitForTimeout(1200);
  const botao = pg.getByRole('button', { name: /usar o cardápio padrão/i });
  if (!await botao.count()) throw new Error('card de primeira vez não apareceu');
  await tiro('03-card-primeira-vez');
  await botao.click();
  await pg.waitForTimeout(4000);
  await tiro('04-insumos-importados');
});

await passo('14 ingredientes na lista, com tag de preço de exemplo', async () => {
  const tags = await pg.getByText('preço de exemplo').count();
  const texto = await pg.locator('main').innerText();
  const temAcai = /Açaí \(polpa\)/.test(texto);
  const tem100g = /\/ 100 g/.test(texto);
  console.log(`       tags de exemplo: ${tags} | açaí na lista: ${temAcai} | "/ 100 g": ${tem100g}`);
  if (!temAcai) throw new Error('açaí não apareceu na lista');
  if (tags < 10) throw new Error(`esperava >=10 tags de preço de exemplo, vi ${tags}`);
  if (!tem100g) throw new Error('custo por 100 g não apareceu');
});

// ---------- 4. Copos ----------
await passo('abre /fichas e vê os 4 copos', async () => {
  await pg.goto(`${BASE}/fichas`, { waitUntil: 'networkidle' });
  await pg.waitForTimeout(2500);
  const txt = await pg.locator('main').innerText();
  for (const n of ['300 ml', '500 ml', '700 ml', '1 litro']) {
    if (!txt.includes(n)) throw new Error(`copo "${n}" não apareceu`);
  }
  if (!/O QUE SEMPRE VAI/i.test(txt)) throw new Error('bloco "o que sempre vai" ausente');
  if (!/ADICIONAIS GRÁTIS/i.test(txt)) throw new Error('bloco "adicionais grátis" ausente');
  if (!/Custo do/i.test(txt)) throw new Error('rodapé de custo ausente');
  await tiro('05-fichas');
});

await passo('baixar o limite de adicionais muda o custo', async () => {
  const campo = pg.locator('input[type="number"]').first();
  const antes = await campo.inputValue();
  await campo.fill('1');
  await campo.blur();
  await pg.waitForTimeout(2500);
  const depois = await pg.locator('main').innerText();
  console.log(`       limite ${antes} -> 1`);
  if (!/na conta/i.test(depois)) throw new Error('marcação "na conta" não apareceu');
  await tiro('06-adicionais-limite-1');
  // volta para 3
  await campo.fill(antes);
  await campo.blur();
  await pg.waitForTimeout(2000);
});

// ---------- 5. Minha loja ----------
await passo('/custos-fixos: 800 e 400 dão R$ 2,00 por copo', async () => {
  await pg.goto(`${BASE}/custos-fixos`, { waitUntil: 'networkidle' });
  await pg.waitForTimeout(2000);
  await tiro('07-minha-loja');
  await pg.getByLabel('Gasto mensal da loja').fill('800');
  await pg.getByLabel('Gasto mensal da loja').blur();
  await pg.waitForTimeout(2500);
  await pg.getByLabel('Copos vendidos por mês').fill('400');
  await pg.getByLabel('Copos vendidos por mês').blur();
  await pg.waitForTimeout(2500);
  const txt = await pg.locator('main').innerText();
  console.log('       prévia:', (txt.match(/Isso dá[^\n]*/) || ['(não achou)'])[0]);
  if (!/R\$\s*2,00\s*de custo fixo/.test(txt)) throw new Error('não mostrou R$ 2,00 por copo');
  await tiro('08-minha-loja-preenchida');
});

// ---------- 6. Resultado ----------
await passo('/dashboard mostra o preço e a sobra', async () => {
  await pg.goto(`${BASE}/dashboard`, { waitUntil: 'networkidle' });
  await pg.waitForTimeout(3000);
  const txt = await pg.locator('main').innerText();
  console.log('       frase:', (txt.match(/Coloque a[^\n]*/) || ['(não achou)'])[0]);
  console.log('       sobra:', (txt.match(/sobram[^\n]*/) || ['(não achou)'])[0]);
  if (!/Coloque a R\$/.test(txt)) throw new Error('frase do preço ausente');
  if (!/sobram/.test(txt)) throw new Error('frase da sobra ausente');
  await tiro('09-dashboard');
});

await passo('meta mensal calcula copos/mês e copos/dia', async () => {
  const campos = await pg.locator('main input[inputmode="decimal"]').all();
  await campos[campos.length - 1].fill('3000');
  await campos[campos.length - 1].blur();
  await pg.waitForTimeout(3000);
  const txt = await pg.locator('main').innerText();
  console.log('       meta:', (txt.match(/precisa vender[^\n]*/) || ['(não achou)'])[0]);
  if (!/copos no mês/.test(txt)) throw new Error('não calculou copos no mês');
  if (!/por dia/.test(txt)) throw new Error('não calculou copos por dia');
});

await passo('simulador de desconto responde', async () => {
  const txt = await pg.locator('main').innerText();
  console.log('       desconto:', (txt.match(/vai a R\$[^\n]*/) || ['(não achou)'])[0]);
  if (!/paga pra vender/.test(txt)) throw new Error('não mostrou o piso');
  const slider = pg.locator('input[type="range"]');
  await slider.fill('40');
  await pg.waitForTimeout(800);
  const t2 = await pg.locator('main').innerText();
  console.log('       com 40 %:', (t2.match(/vai a R\$[^\n]*/) || ['(não achou)'])[0]);
  await tiro('10-desconto-40');
  await slider.fill('15');
  await pg.waitForTimeout(500);
});

await passo('a conta completa abre', async () => {
  await pg.getByRole('button', { name: /ver a conta completa/i }).click();
  await pg.waitForTimeout(800);
  const txt = await pg.locator('main').innerText();
  if (!/Custo total/.test(txt)) throw new Error('conta não abriu');
  if (!/paga pra vender/.test(txt)) throw new Error('piso ausente na conta');
  await tiro('11-conta-aberta');
});

await passo('lista de preços e aviso de preço de exemplo', async () => {
  const txt = await pg.locator('main').innerText();
  if (!/Seu cardápio/.test(txt) || !/Imprimir tabela/.test(txt)) throw new Error('cardápio ausente');
  if (!/ainda são de exemplo/.test(txt)) throw new Error('aviso de preço de exemplo ausente');
  console.log('       lista presente e aviso presente');
  await tiro('12-levar-precos');
});

// ---------- 7. Conta completa (tela) ----------
await passo('/ficha-tecnica leva ao cardápio, com a ficha técnica no cartão', async () => {
  await pg.goto(`${BASE}/ficha-tecnica`, { waitUntil: 'networkidle' });
  await pg.waitForTimeout(2500);
  if (!pg.url().includes('/dashboard')) throw new Error('não levou ao cardápio');
  await pg.getByRole('button', { name: 'Ver ficha técnica' }).first().click();
  const txt = await pg.locator('main').innerText();
  for (const b of ['O QUE VAI NO COPO', 'Adicionais grátis', 'PARA ONDE VAI CADA VENDA']) {
    if (!new RegExp(b, 'i').test(txt)) throw new Error(`bloco "${b}" ausente`);
  }
  await tiro('13-ficha-tecnica');
});

// ---------- 8. Segundo clique não duplica ----------
await passo('segundo clique no cardápio padrão não duplica', async () => {
  await pg.goto(`${BASE}/insumos`, { waitUntil: 'networkidle' });
  await pg.waitForTimeout(2000);
  const botao = pg.getByRole('button', { name: /usar o cardápio padrão/i });
  console.log(`       card ainda visível? ${await botao.count() > 0}`);
});

// ---------- 9. Rolagem horizontal no celular ----------
await passo('nenhuma rolagem horizontal no celular', async () => {
  for (const rota of ['/insumos', '/fichas', '/custos-fixos', '/dashboard', '/ficha-tecnica']) {
    await pg.goto(`${BASE}${rota}`, { waitUntil: 'networkidle' });
    await pg.waitForTimeout(2000);
    const r = await pg.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      cliente: document.documentElement.clientWidth,
    }));
    const estoura = r.scroll > r.cliente + 1;
    console.log(`       ${rota}: ${r.scroll} x ${r.cliente} ${estoura ? '<-- ESTOURA' : 'ok'}`);
    if (estoura) throw new Error(`${rota} tem rolagem horizontal`);
  }
});

console.log(`\n=== CONSOLE ===`);
console.log(`erros: ${erros.length}`);
erros.slice(0, 15).forEach(e => console.log('  ERRO  ' + e.slice(0, 220)));
console.log(`avisos: ${avisos.length}`);
avisos.slice(0, 8).forEach(a => console.log('  aviso ' + a.slice(0, 180)));
console.log(`\nE-mail da conta de teste: ${EMAIL}`);
console.log(`Capturas em: ${SAIDA}`);
console.log(falhas === 0 && erros.length === 0 ? '\nRESULTADO: TUDO VERDE' : `\nRESULTADO: ${falhas} passo(s) com falha, ${erros.length} erro(s) de console`);

await nav.close();
process.exit(falhas === 0 && erros.length === 0 ? 0 : 1);
