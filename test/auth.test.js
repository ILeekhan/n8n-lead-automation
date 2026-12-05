import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { Client, STRONG, startApp, userPayload, registeredClient, PNG_1PX, nextCpf, adminClient } from './helpers.js';

let app; let base;
before(async () => ({ app, base } = await startApp({ loginRateMax: 1000, registerRateMax: 1000 })));
after(() => app.close());

test('cadastro completo cria sessão com cookie seguro', async () => {
  const c = new Client(base);
  const p = userPayload({ foto: PNG_1PX });
  const r = await c.post('/api/auth/register', p);
  assert.equal(r.status, 201, JSON.stringify(r.data));
  assert.equal(r.data.user.email, p.email);
  assert.equal(r.data.user.role, 'user', 'cadastro público nunca vira admin');
  assert.equal(r.data.user.hasPhoto, true);
  assert.match(r.data.user.cpf, /^\d{3}\.\d{3}\.\d{3}-\d{2}$/);
  assert.equal('password_hash' in r.data.user, false);
  const cookie = r.headers.get('set-cookie');
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
  const me = await c.get('/api/auth/me');
  assert.equal(me.status, 200);
  assert.equal(me.data.user.id, r.data.user.id);
  const photo = await c.get('/api/me/photo');
  assert.equal(photo.status, 200);
  assert.equal(photo.headers.get('content-type'), 'image/png');
});

test('cadastro rejeita dados inválidos com mensagens por campo', async () => {
  const c = new Client(base);
  const r = await c.post('/api/auth/register', {
    nome: 'A', email: 'x', telefone: '1', cpf: '11111111111', senha: '123', confirmarSenha: '1', aceiteTermos: false,
  });
  assert.equal(r.status, 422);
  for (const f of ['nome', 'email', 'telefone', 'cpf', 'senha', 'aceiteTermos']) assert.ok(r.data.fields[f], `campo ${f}`);
});

test('cadastro não permite escalar privilégio nem duplicar e-mail/CPF', async () => {
  const c = await registeredClient(base, { role: 'admin' });
  assert.equal(c.user.role, 'user');
  const dupEmail = await new Client(base).post('/api/auth/register', userPayload({ email: c.payload.email.toUpperCase() }));
  assert.equal(dupEmail.status, 409);
  const dupCpf = await new Client(base).post('/api/auth/register', userPayload({ cpf: c.payload.cpf }));
  assert.equal(dupCpf.status, 409);
  assert.equal(dupEmail.data.error, dupCpf.data.error, 'mensagem genérica (sem enumeração)');
});

test('senhas não conferem', async () => {
  const r = await new Client(base).post('/api/auth/register', userPayload({ confirmarSenha: 'Outra#Senha2026' }));
  assert.equal(r.status, 422);
  assert.ok(r.data.fields.confirmarSenha);
});

test('login: sucesso, erro genérico e logout', async () => {
  const reg = await registeredClient(base);
  const c = new Client(base);
  const wrong = await c.post('/api/auth/login', { email: reg.payload.email, senha: 'Errada#12345' });
  const unknown = await c.post('/api/auth/login', { email: 'ninguem@nada.com', senha: 'Errada#12345' });
  assert.equal(wrong.status, 401);
  assert.equal(unknown.status, 401);
  assert.equal(wrong.data.error, unknown.data.error);
  const ok = await c.post('/api/auth/login', { email: reg.payload.email.toUpperCase(), senha: STRONG });
  assert.equal(ok.status, 200);
  assert.ok(ok.data.csrfToken);
  assert.equal((await c.get('/api/auth/session')).data.user.email, reg.payload.email);
  const noBody = await fetch(`${base}/api/auth/logout`, { method: 'POST', headers: { Cookie: c.cookie } });
  assert.equal(noBody.status, 403, 'sem corpo é aceito, mas ainda exige CSRF');
  const out = await c.post('/api/auth/logout');
  assert.equal((await c.get('/api/auth/session')).data.user, null);
  assert.equal(out.status, 200);
  assert.equal((await c.get('/api/auth/me')).status, 401);
});

test('bloqueio de conta após 5 tentativas', async () => {
  const reg = await registeredClient(base);
  const c = new Client(base);
  const statuses = [];
  for (let i = 0; i < 5; i++) statuses.push((await c.post('/api/auth/login', { email: reg.payload.email, senha: 'Errada#12345' })).status);
  assert.deepEqual(statuses, [401, 401, 401, 401, 423]);
  const blocked = await c.post('/api/auth/login', { email: reg.payload.email, senha: STRONG });
  assert.equal(blocked.status, 423, 'mesmo com a senha certa, segue bloqueada');
});

test('rate limit de login por IP', async () => {
  const { app: a2, base: b2 } = await startApp({ loginRateMax: 3 });
  const c = new Client(b2);
  const codes = [];
  for (let i = 0; i < 4; i++) codes.push((await c.post('/api/auth/login', { email: 'x@y.com', senha: 'z' })).status);
  assert.equal(codes[3], 429);
  await a2.close();
});

test('rotas protegidas exigem sessão e token CSRF', async () => {
  assert.equal((await new Client(base).get('/api/leads')).status, 401);
  const c = await registeredClient(base);
  const noCsrf = await c.patch('/api/me', { telefone: '11912345678' }, { 'X-CSRF-Token': '' });
  assert.equal(noCsrf.status, 403);
  assert.equal(noCsrf.data.code, 'CSRF');
  const badOrigin = await c.patch('/api/me', { telefone: '11912345678' }, { Origin: 'https://evil.example' });
  assert.equal(badOrigin.status, 403);
  assert.equal(badOrigin.data.code, 'BAD_ORIGIN');
  const ok = await c.patch('/api/me', { telefone: '11912345678' });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.user.telefone, '(11) 91234-5678');
});

test('cookie forjado ou JSON com outro content-type são recusados', async () => {
  const c = new Client(base);
  c.cookie = 'sid=forjado';
  assert.equal((await c.get('/api/auth/me')).status, 401);
  const form = await new Client(base).req('POST', '/api/auth/login', 'email=a&senha=b', { 'Content-Type': 'application/x-www-form-urlencoded' });
  assert.equal(form.status, 415);
  const malformed = await new Client(base).req('POST', '/api/auth/login', '{"email":', {});
  assert.equal(malformed.status, 400);
  const proto = await new Client(base).req('POST', '/api/auth/login', '{"__proto__":{"admin":true}}', {});
  assert.equal(proto.status, 400);
});

test('perfil: CPF e e-mail imutáveis, foto e remoção', async () => {
  const c = await registeredClient(base);
  const r = await c.patch('/api/me', { cpf: nextCpf(), email: 'outro@x.com', role: 'admin' });
  assert.equal(r.status, 422);
  assert.ok(r.data.fields.cpf && r.data.fields.email && r.data.fields.role);
  const bad = await c.put('/api/me/photo', { foto: 'data:text/html;base64,PGgxPg==' });
  assert.equal(bad.status, 422);
  const up = await c.put('/api/me/photo', { foto: PNG_1PX });
  assert.equal(up.data.user.hasPhoto, true);
  const rm = await c.del('/api/me/photo');
  assert.equal(rm.data.user.hasPhoto, false);
  assert.equal((await c.get('/api/me/photo')).status, 404);
});

test('troca de senha invalida as outras sessões', async () => {
  const c1 = await registeredClient(base);
  const c2 = new Client(base);
  await c2.post('/api/auth/login', { email: c1.payload.email, senha: STRONG });
  const wrong = await c1.put('/api/me/password', { senhaAtual: 'x', novaSenha: 'Montanha#2027y', confirmarSenha: 'Montanha#2027y' });
  assert.equal(wrong.status, 422);
  const same = await c1.put('/api/me/password', { senhaAtual: STRONG, novaSenha: STRONG, confirmarSenha: STRONG });
  assert.equal(same.status, 422);
  const ok = await c1.put('/api/me/password', { senhaAtual: STRONG, novaSenha: 'Montanha#2027y', confirmarSenha: 'Montanha#2027y' });
  assert.equal(ok.status, 200);
  assert.equal((await c1.get('/api/auth/me')).status, 200, 'sessão atual renovada');
  assert.equal((await c2.get('/api/auth/me')).status, 401, 'outro dispositivo desconectado');
  const relog = await new Client(base).post('/api/auth/login', { email: c1.payload.email, senha: 'Montanha#2027y' });
  assert.equal(relog.status, 200);
});

test('exclusão de conta (LGPD) exige senha', async () => {
  const c = await registeredClient(base);
  assert.equal((await c.del('/api/me', { senha: 'errada' })).status, 422);
  assert.equal((await c.del('/api/me', { senha: STRONG })).status, 200);
  const login = await new Client(base).post('/api/auth/login', { email: c.payload.email, senha: STRONG });
  assert.equal(login.status, 401);
});

test('admin: gerencia usuários, não pode se rebaixar; usuário comum é barrado', async () => {
  const admin = await adminClient(app, base);
  const user = await registeredClient(base);
  assert.equal((await user.get('/api/admin/users')).status, 403);
  const list = await admin.get('/api/admin/users');
  assert.equal(list.status, 200);
  assert.ok(list.data.data.every((u) => u.cpf === null || u.cpf.startsWith('***')), 'CPF mascarado na listagem');
  const self = await admin.patch(`/api/admin/users/${admin.user.id}`, { role: 'user' });
  assert.equal(self.status, 422);
  const off = await admin.patch(`/api/admin/users/${user.user.id}`, { active: false });
  assert.equal(off.status, 200);
  assert.equal((await user.get('/api/auth/me')).status, 401, 'sessão do desativado encerrada');
  const login = await new Client(base).post('/api/auth/login', { email: user.payload.email, senha: STRONG });
  assert.equal(login.status, 403);
  const audit = await admin.get('/api/admin/audit');
  assert.ok(audit.data.data.some((a) => a.acao === 'admin.user.update'));
  assert.equal(JSON.stringify(audit.data).includes(STRONG), false, 'senha nunca vai para o log');
  assert.equal((await admin.del('/api/me', { senha: STRONG })).status, 409, 'último admin');
});

test('cabeçalhos de segurança e arquivos estáticos', async () => {
  const r = await fetch(`${base}/`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal(r.headers.get('x-frame-options'), 'DENY');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  const trav = await fetch(`${base}/..%2f..%2fpackage.json`);
  assert.notEqual(trav.status, 200, 'path traversal');
  const trav2 = await fetch(`${base}/../src/config.js`);
  assert.notEqual((await trav2.text()).includes('webhookApiKey'), true);
  const api404 = await fetch(`${base}/api/nada`);
  assert.equal(api404.status, 404);
  assert.equal((await fetch(`${base}/api/health`)).status, 200);
});
