/**
 * Cria (ou promove) um administrador pela linha de comando.
 * Uso: npm run create-admin -- --nome "Ana Souza" --email ana@empresa.com --telefone 11987654321 --cpf 52998224725
 * A senha é lida da variável ADMIN_PASSWORD ou pedida no terminal (não fica no histórico do shell).
 */
import crypto from 'node:crypto';
import readline from 'node:readline';
import { parseArgs } from 'node:util';
import { config } from '../src/config.js';
import { openDatabase } from '../src/db.js';
import { hashPassword } from '../src/security.js';
import { validateCpf, validateEmail, validateName, validatePassword, validatePhone } from '../src/validators.js';

const { values } = parseArgs({
  options: { nome: { type: 'string' }, email: { type: 'string' }, telefone: { type: 'string' }, cpf: { type: 'string' } },
});

function ask(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  return new Promise((resolve) => {
    rl.stdoutMuted = true;
    rl._writeToOutput = function write(s) { if (!rl.stdoutMuted || s.includes(question)) rl.output.write(s); };
    rl.question(question, (answer) => { rl.close(); process.stdout.write('\n'); resolve(answer); });
  });
}

const db = openDatabase(config.dbPath);
const email = validateEmail(values.email);
if (email.error) { console.error(email.error); process.exit(1); }

const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email.value);
if (existing) {
  db.prepare("UPDATE users SET role = 'admin', active = 1 WHERE id = ?").run(existing.id);
  console.log(`Usuário ${email.value} promovido a administrador.`);
  process.exit(0);
}

const checks = { nome: validateName(values.nome, { requireSurname: true }), telefone: validatePhone(values.telefone), cpf: validateCpf(values.cpf) };
for (const [k, r] of Object.entries(checks)) if (r.error) { console.error(`${k}: ${r.error}`); process.exit(1); }

const senha = process.env.ADMIN_PASSWORD ?? (await ask('Senha do administrador: '));
const pw = validatePassword(senha, { email: email.value, nome: checks.nome.value });
if (pw.error) { console.error(pw.error); process.exit(1); }

const now = Date.now();
db.prepare(`INSERT INTO users (uuid, nome, email, telefone, cpf, password_hash, role, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, 'admin', ?, ?)`)
  .run(crypto.randomUUID(), checks.nome.value, email.value, checks.telefone.value, checks.cpf.value, await hashPassword(senha), now, now);
console.log(`Administrador ${email.value} criado.`);
