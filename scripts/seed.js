/**
 * Popula o banco com dados de demonstração (fictícios).
 * Uso: npm run seed   (senha padrão dos usuários: Demo#Funil2026)
 */
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { config } from '../src/config.js';
import { openDatabase } from '../src/db.js';
import { hashPassword } from '../src/security.js';
import { computeScore } from '../src/validators.js';

export const DEMO_PASSWORD = 'Demo#Funil2026';

function cpfFrom(base) {
  const d = String(base).padStart(9, '0').split('').map(Number);
  const dv = (arr) => { const r = (arr.reduce((a, n, i) => a + n * (arr.length + 1 - i), 0) * 10) % 11; return r === 10 ? 0 : r; };
  d.push(dv(d)); d.push(dv(d));
  return d.join('');
}

// Gerador pseudoaleatório determinístico: as capturas de tela ficam reproduzíveis.
function rng(seed) {
  let x = seed;
  return () => { x = (x * 1664525 + 1013904223) % 4294967296; return x / 4294967296; };
}

const FIRST = ['Ana', 'Bruno', 'Carla', 'Diego', 'Elisa', 'Fábio', 'Gabriela', 'Heitor', 'Isabela', 'João', 'Karina', 'Lucas', 'Marina', 'Nicolas', 'Olívia', 'Paulo', 'Rafaela', 'Samuel', 'Tatiane', 'Vinícius', 'Yasmin', 'Otávio', 'Letícia', 'Renato'];
const LAST = ['Almeida', 'Barbosa', 'Cardoso', 'Duarte', 'Esteves', 'Ferraz', 'Gomes', 'Holanda', 'Ibrahim', 'Jardim', 'Lacerda', 'Moraes', 'Nogueira', 'Pacheco', 'Queiroz', 'Rezende', 'Siqueira', 'Toledo', 'Vasconcelos'];
const COMPANIES = ['Atlas Logística', 'Brisa Energia', 'Cobalto Tech', 'Delta Alimentos', 'Estúdio Norte', 'Ferro & Aço', 'Grão Café', 'Horizonte Saúde', 'Ipê Educação', 'Jatobá Móveis', null, null, null];
const ORIGINS = ['site', 'site', 'webhook', 'webhook', 'webhook', 'indicacao', 'evento', 'manual'];
const DDD = ['11', '21', '31', '41', '51', '61', '71', '81', '19', '48'];
const PATHS = [
  ['novo'], ['novo'], ['novo'], ['novo', 'contatado'], ['novo', 'contatado'], ['novo', 'contatado', 'qualificado'],
  ['novo', 'contatado', 'qualificado'], ['novo', 'contatado', 'qualificado', 'convertido'], ['novo', 'contatado', 'qualificado', 'convertido'],
  ['novo', 'perdido'], ['novo', 'contatado', 'perdido'],
];
const strip = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export async function seedDemo(db, { leads = 64 } = {}) {
  const rand = rng(42);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const now = Date.now();
  const hash = await hashPassword(DEMO_PASSWORD);
  const users = [
    { nome: 'Larissa Mendes', email: 'larissa@funil.demo', role: 'admin', tel: '11987650001' },
    { nome: 'Rodrigo Teixeira', email: 'rodrigo@funil.demo', role: 'user', tel: '21987650002' },
    { nome: 'Camila Prado', email: 'camila@funil.demo', role: 'user', tel: '31987650003' },
  ];
  const insUser = db.prepare(`INSERT INTO users (uuid, nome, email, telefone, cpf, password_hash, role, created_at, updated_at, last_login_at)
                              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const ids = users.map((u, i) => {
    const info = insUser.run(crypto.randomUUID(), u.nome, u.email, u.tel, cpfFrom(700000000 + i * 7919), hash, u.role, now - 40 * 864e5, now, now - i * 3600e3);
    return Number(info.lastInsertRowid);
  });

  const insLead = db.prepare(`INSERT INTO leads (uuid, nome, email, telefone, cpf, empresa, origem, status, score, consentimento, observacoes,
                              motivo_perda, owner_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`);
  const insHist = db.prepare('INSERT INTO lead_history (lead_id, from_status, to_status, user_id, created_at) VALUES (?, ?, ?, ?, ?)');
  const used = new Set();
  for (let i = 0; i < leads; i++) {
    const first = pick(FIRST); const last = pick(LAST);
    const empresa = pick(COMPANIES);
    let email = `${strip(first)}.${strip(last)}@${empresa ? `${strip(empresa).replace(/[^a-z]/g, '')}.com.br` : pick(['gmail.com', 'outlook.com', 'yahoo.com.br'])}`;
    while (used.has(email)) email = email.replace('@', `${Math.floor(rand() * 90 + 10)}@`);
    used.add(email);
    // Mais leads nos dias recentes, com variação diária
    const day = Math.min(13, Math.floor((rand() ** 1.25) * 14));
    const created = now - day * 864e5 - Math.floor(rand() * 9 * 3600e3);
    const path = pick(PATHS);
    const status = path.at(-1);
    const origem = pick(ORIGINS);
    const cpf = status === 'convertido' || rand() < 0.35 ? cpfFrom(300000000 + i * 104729) : null;
    const telefone = `${pick(DDD)}9${String(Math.floor(rand() * 1e8)).padStart(8, '0')}`;
    const owner = status === 'novo' && origem === 'webhook' ? null : pick(ids);
    const lead = { nome: `${first} ${last}`, email, telefone, cpf, empresa, origem };
    const info = insLead.run(crypto.randomUUID(), lead.nome, email, telefone, cpf, empresa, origem, status, computeScore(lead),
      rand() < 0.3 ? 'Pediu proposta para o próximo trimestre.' : null,
      status === 'perdido' ? pick(['Sem orçamento no momento', 'Escolheu um concorrente', 'Não respondeu aos contatos']) : null,
      owner, created, created);
    path.forEach((st, k) => insHist.run(info.lastInsertRowid, k ? path[k - 1] : null, st, k ? owner : null, created + k * 3600e3));
  }
  return { users };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const db = openDatabase(config.dbPath);
  const count = db.prepare('SELECT COUNT(*) AS n FROM users').get().n;
  if (count > 0) {
    console.error('O banco já tem usuários. Use um DB_PATH novo para os dados de demonstração.');
    process.exit(1);
  }
  const { users } = await seedDemo(db);
  console.log(`Dados de demonstração criados. Logins (senha ${DEMO_PASSWORD}):`);
  users.forEach((u) => console.log(` - ${u.email} (${u.role})`));
}
