/**
 * Gera as capturas de tela em docs/screenshots usando dados de demonstração.
 * Também funciona como teste ponta a ponta: falha se houver erro no console do navegador.
 * Uso: npm run screenshots
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createApp } from '../src/app.js';
import { seedDemo, DEMO_PASSWORD } from './seed.js';

const require = createRequire(import.meta.url);
let chromium;
let devices;
try {
  ({ chromium, devices } = require('playwright'));
} catch {
  console.error('Playwright não encontrado. Instale com: npm i -D playwright && npx playwright install chromium');
  process.exit(1);
}

const OUT = path.resolve('docs', 'screenshots');
fs.mkdirSync(OUT, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'funil-'));
const app = createApp({ dbPath: path.join(tmp, 'demo.db'), webhookApiKey: 'demo-key-'.padEnd(40, 'x'), loginRateMax: 1000 });
await seedDemo(app.db);
await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${app.server.address().port}`;

const errors = [];
const browser = await chromium.launch();

async function newPage(theme, device = null) {
  const base = device ?? { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 };
  const context = await browser.newContext({ ...base, colorScheme: theme, locale: 'pt-BR' });
  await context.addInitScript((t) => { try { localStorage.setItem('funil-theme', t); } catch {} }, theme);
  const page = await context.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`[${theme}] ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`[${theme}] ${e.message}`));
  return { context, page };
}

async function login(page, email) {
  await page.goto(`${BASE}/#/entrar`);
  await page.fill('input[name=email]', email);
  await page.fill('input[name=senha]', DEMO_PASSWORD);
  await page.click('button[type=submit]');
  await page.waitForSelector('.pipeline');
}

async function shot(page, name, { fullPage = false } = {}) {
  await page.waitForTimeout(900); // animações de entrada
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage });
  console.log(`  ✓ ${name}.png`);
}

// Avatar ilustrado (gerado no próprio navegador) para a conta de demonstração
async function uploadAvatar(page, hue) {
  await page.evaluate(async (h) => {
    const c = document.createElement('canvas'); c.width = 320; c.height = 320;
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 320, 320);
    grad.addColorStop(0, `hsl(${h} 70% 62%)`); grad.addColorStop(1, `hsl(${h + 40} 65% 42%)`);
    g.fillStyle = grad; g.fillRect(0, 0, 320, 320);
    g.fillStyle = 'rgba(255,255,255,.92)';
    g.beginPath(); g.arc(160, 128, 62, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(160, 330, 120, 110, 0, Math.PI, 0); g.fill();
    const foto = c.toDataURL('image/jpeg', 0.9);
    const { csrfToken } = await (await fetch('/api/auth/me')).json();
    const r = await fetch('/api/me/photo', { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken }, body: JSON.stringify({ foto }) });
    if (!r.ok) throw new Error(`upload falhou: ${r.status}`);
  }, hue);
}

console.log('Gerando capturas…');
{
  const { context, page } = await newPage('light');
  await page.goto(`${BASE}/#/entrar`);
  await page.waitForSelector('form.auth-form');
  await shot(page, '01-login-dia');
  await page.goto(`${BASE}/#/cadastro`);
  await page.waitForSelector('input[name=cpf]');
  await page.fill('input[name=nome]', 'Beatriz Fontes');
  await page.fill('input[name=email]', 'beatriz@empresa.com.br');
  await page.type('input[name=telefone]', '11976543210');
  await page.type('input[name=cpf]', '52998224725');
  await page.fill('input[name=senha]', 'Aurora#Vendas26');
  await page.dispatchEvent('input[name=senha]', 'input');
  await shot(page, '03-cadastro-dia');
  await login(page, 'larissa@funil.demo');
  await uploadAvatar(page, 205);
  await page.reload();
  await page.waitForSelector('.pipeline');
  await shot(page, '04-painel-dia');
  await page.goto(`${BASE}/#/leads`);
  await page.waitForSelector('tbody tr');
  await shot(page, '06-leads-dia');
  await page.goto(`${BASE}/#/perfil`);
  await page.waitForSelector('.profile-card img');
  await shot(page, '08-perfil-dia');
  await context.close();
}
{
  const { context, page } = await newPage('dark');
  await page.goto(`${BASE}/#/entrar`);
  await page.waitForSelector('form.auth-form');
  await shot(page, '02-login-noite');
  await login(page, 'larissa@funil.demo');
  await page.waitForTimeout(900);
  // Tooltip do gráfico ao passar o mouse
  const hit = await page.$('.chart .hit');
  const box = await hit.boundingBox();
  await page.mouse.move(box.x + box.width * 0.62, box.y + box.height / 2);
  await page.waitForTimeout(200);
  if (!(await page.$('.tooltip.show'))) errors.push('tooltip do gráfico não apareceu');
  await page.screenshot({ path: path.join(OUT, '05-painel-noite.png') });
  console.log('  ✓ 05-painel-noite.png');
  await page.goto(`${BASE}/#/leads`);
  await page.waitForSelector('tbody tr');
  await page.click('tbody tr:nth-child(2)');
  await page.waitForSelector('dialog[open] .timeline');
  await shot(page, '07-detalhe-lead-noite');
  await page.keyboard.press('Escape');
  await page.goto(`${BASE}/#/admin`);
  await page.waitForSelector('.panel tbody tr td');
  await page.waitForTimeout(300);
  await shot(page, '09-admin-noite');
  await context.close();
}
{
  const { context, page } = await newPage('dark', devices['iPhone 13']);
  await login(page, 'rodrigo@funil.demo');
  await shot(page, '10-mobile-noite');
  await page.click('.menu-btn');
  await shot(page, '11-mobile-menu-noite');
  await context.close();
}

// Verificação: o tema alterna pelo botão e persiste
{
  const { context, page } = await newPage('light');
  await page.goto(`${BASE}/#/entrar`);
  await page.click('.theme-switch');
  const theme = await page.evaluate(() => document.documentElement.dataset.theme);
  const saved = await page.evaluate(() => localStorage.getItem('funil-theme'));
  if (theme !== 'dark' || saved !== 'dark') errors.push(`alternância de tema falhou: ${theme}/${saved}`);
  await context.close();
}

await browser.close();
await app.close();
fs.rmSync(tmp, { recursive: true, force: true });

if (errors.length) {
  console.error('\nErros encontrados no navegador:');
  errors.forEach((e) => console.error(` - ${e}`));
  process.exit(1);
}
console.log('\nNenhum erro de console. Capturas salvas em docs/screenshots/.');
