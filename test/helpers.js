import { createApp } from '../src/app.js';
import { hashPassword } from '../src/security.js';
import crypto from 'node:crypto';

export const API_KEY = 'test-key-0123456789abcdef0123456789abcdef';
export const STRONG = 'Horizonte#2026x';

/** Gera um CPF válido a partir de 9 dígitos-base. */
export function makeCpf(base) {
  const d = String(base).padStart(9, '0').slice(0, 9).split('').map(Number);
  const dv = (arr) => {
    const len = arr.length;
    const sum = arr.reduce((acc, n, i) => acc + n * (len + 1 - i), 0);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  d.push(dv(d));
  d.push(dv(d));
  return d.join('');
}

let seq = 100000000;
export const nextCpf = () => makeCpf(seq++);
export const uniq = () => crypto.randomBytes(4).toString('hex');

export async function startApp(overrides = {}) {
  const app = createApp({ dbPath: ':memory:', webhookApiKey: API_KEY, ...overrides });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${app.server.address().port}`;
  return { app, base };
}

export class Client {
  constructor(base) {
    this.base = base;
    this.cookie = '';
    this.csrf = '';
  }

  async req(method, path, body, headers = {}) {
    const h = { ...headers };
    if (this.cookie) h.Cookie = this.cookie;
    if (this.csrf && !('X-CSRF-Token' in h)) h['X-CSRF-Token'] = this.csrf;
    if (body !== undefined && !('Content-Type' in h)) h['Content-Type'] = 'application/json';
    const res = await fetch(this.base + path, { method, headers: h, body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)) });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) {
      const pair = setCookie.split(';')[0];
      this.cookie = pair.endsWith('=') ? '' : pair;
    }
    const type = res.headers.get('content-type') ?? '';
    const data = type.includes('json') ? await res.json() : await res.text();
    if (data?.csrfToken) this.csrf = data.csrfToken;
    return { status: res.status, data, headers: res.headers };
  }

  get(p, h) { return this.req('GET', p, undefined, h); }
  post(p, b, h) { return this.req('POST', p, b ?? {}, h); }
  patch(p, b, h) { return this.req('PATCH', p, b ?? {}, h); }
  put(p, b, h) { return this.req('PUT', p, b ?? {}, h); }
  del(p, b, h) { return this.req('DELETE', p, b ?? {}, h); }
}

export function userPayload(extra = {}) {
  const id = uniq();
  return {
    nome: 'Maria Teste',
    email: `maria.${id}@empresa.com.br`,
    telefone: '(11) 98765-4321',
    cpf: nextCpf(),
    senha: STRONG,
    confirmarSenha: STRONG,
    aceiteTermos: true,
    ...extra,
  };
}

export async function registeredClient(base, extra) {
  const c = new Client(base);
  const payload = userPayload(extra);
  const r = await c.post('/api/auth/register', payload);
  if (r.status !== 201) throw new Error(`register failed: ${JSON.stringify(r.data)}`);
  c.user = r.data.user;
  c.payload = payload;
  return c;
}

export async function adminClient(app, base) {
  const email = `admin.${uniq()}@empresa.com.br`;
  const now = Date.now();
  app.db.prepare(`INSERT INTO users (uuid, nome, email, telefone, cpf, password_hash, role, created_at, updated_at)
                  VALUES (?, 'Admin Geral', ?, '11987654321', ?, ?, 'admin', ?, ?)`)
    .run(crypto.randomUUID(), email, nextCpf(), await hashPassword(STRONG), now, now);
  const c = new Client(base);
  const r = await c.post('/api/auth/login', { email, senha: STRONG });
  if (r.status !== 200) throw new Error('admin login failed');
  c.user = r.data.user;
  return c;
}

export function leadPayload(extra = {}) {
  return {
    nome: 'João Lead',
    email: `joao.${uniq()}@cliente.com.br`,
    telefone: '21987651234',
    empresa: 'Cliente SA',
    origem: 'site',
    consentimento: true,
    ...extra,
  };
}

// PNG 1x1 válido
export const PNG_1PX = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
