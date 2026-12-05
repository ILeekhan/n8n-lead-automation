import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { API_KEY, Client, adminClient, leadPayload, registeredClient, startApp, nextCpf, makeCpf } from './helpers.js';

let app; let base; let admin; let ana; let bia;
before(async () => {
  ({ app, base } = await startApp({ registerRateMax: 1000 }));
  admin = await adminClient(app, base);
  ana = await registeredClient(base, { nome: 'Ana Vendas' });
  bia = await registeredClient(base, { nome: 'Bia Vendas' });
});
after(() => app.close());

const webhook = (body, key = API_KEY) => fetch(`${base}/api/webhook/leads`, {
  method: 'POST', headers: { 'Content-Type': 'application/json', 'X-API-Key': key }, body: JSON.stringify(body),
});

test('criação manual de lead com score e normalização', async () => {
  const r = await ana.post('/api/leads', leadPayload({ cpf: '529.982.247-25', email: 'Contato@ACME.com.br', origem: 'indicacao' }));
  assert.equal(r.status, 201, JSON.stringify(r.data));
  assert.equal(r.data.lead.email, 'contato@acme.com.br');
  assert.equal(r.data.lead.status, 'novo');
  assert.equal(r.data.lead.score, 100);
  assert.equal(r.data.lead.responsavel.nome, 'Ana Vendas');
  const dup = await bia.post('/api/leads', leadPayload({ email: 'contato@acme.com.br' }));
  assert.equal(dup.status, 409);
  const dupCpf = await bia.post('/api/leads', leadPayload({ cpf: '52998224725' }));
  assert.equal(dupCpf.status, 409);
});

test('lead sem consentimento LGPD é rejeitado', async () => {
  const r = await ana.post('/api/leads', leadPayload({ consentimento: false }));
  assert.equal(r.status, 422);
  assert.ok(r.data.fields.consentimento);
});

test('isolamento entre vendedores (IDOR) e fila compartilhada', async () => {
  const own = (await ana.post('/api/leads', leadPayload())).data.lead;
  assert.equal((await bia.get(`/api/leads/${own.id}`)).status, 404);
  assert.equal((await bia.patch(`/api/leads/${own.id}`, { status: 'contatado' })).status, 404);
  assert.ok(!(await bia.get('/api/leads?pageSize=100')).data.data.some((l) => l.id === own.id));
  assert.equal((await admin.get(`/api/leads/${own.id}`)).status, 200);

  const wh = await (await webhook(leadPayload({ origem: 'site' }))).json();
  const queued = await bia.get(`/api/leads/${wh.id}`);
  assert.equal(queued.status, 200, 'lead da fila visível para todos');
  assert.equal(queued.data.lead.responsavel, null);
  const claim = await bia.patch(`/api/leads/${wh.id}`, { status: 'contatado' });
  assert.equal(claim.data.lead.responsavel.nome, 'Bia Vendas', 'quem trabalha o lead assume');
  assert.equal((await ana.get(`/api/leads/${wh.id}`)).status, 404);
});

test('funil: transições válidas, motivo de perda e CPF para converter', async () => {
  const lead = (await ana.post('/api/leads', leadPayload())).data.lead;
  const jump = await ana.patch(`/api/leads/${lead.id}`, { status: 'convertido' });
  assert.equal(jump.status, 422, 'não pula etapas');
  assert.equal((await ana.patch(`/api/leads/${lead.id}`, { status: 'contatado' })).status, 200);
  assert.equal((await ana.patch(`/api/leads/${lead.id}`, { status: 'qualificado' })).status, 200);
  const noCpf = await ana.patch(`/api/leads/${lead.id}`, { status: 'convertido' });
  assert.equal(noCpf.status, 422);
  assert.ok(noCpf.data.fields.cpf);
  const conv = await ana.patch(`/api/leads/${lead.id}`, { status: 'convertido', cpf: makeCpf(987654321) });
  assert.equal(conv.status, 200, JSON.stringify(conv.data));
  assert.equal(conv.data.lead.status, 'convertido');
  const back = await ana.patch(`/api/leads/${lead.id}`, { status: 'perdido', motivoPerda: 'x' });
  assert.equal(back.status, 422, 'convertido é final');
  const rename = await ana.patch(`/api/leads/${lead.id}`, { nome: 'Outro Nome' });
  assert.equal(rename.status, 422);

  const l2 = (await ana.post('/api/leads', leadPayload())).data.lead;
  assert.equal((await ana.patch(`/api/leads/${l2.id}`, { status: 'perdido' })).status, 422, 'exige motivo');
  const lost = await ana.patch(`/api/leads/${l2.id}`, { status: 'perdido', motivoPerda: 'Sem orçamento' });
  assert.equal(lost.data.lead.motivoPerda, 'Sem orçamento');
  const reopen = await ana.patch(`/api/leads/${l2.id}`, { status: 'novo' });
  assert.equal(reopen.data.lead.status, 'novo');
  assert.equal(reopen.data.lead.motivoPerda, null);
  const detail = await ana.get(`/api/leads/${l2.id}`);
  assert.deepEqual(detail.data.history.map((h) => h.para), ['novo', 'perdido', 'novo']);
});

test('reatribuição e exclusão apenas por admin', async () => {
  const lead = (await ana.post('/api/leads', leadPayload())).data.lead;
  assert.equal((await ana.patch(`/api/leads/${lead.id}`, { responsavelId: bia.user.id })).status, 422);
  assert.equal((await ana.del(`/api/leads/${lead.id}`)).status, 403);
  const re = await admin.patch(`/api/leads/${lead.id}`, { responsavelId: bia.user.id });
  assert.equal(re.data.lead.responsavel.nome, 'Bia Vendas');
  assert.equal((await admin.del(`/api/leads/${lead.id}`)).status, 200);
  assert.equal((await admin.get(`/api/leads/${lead.id}`)).status, 404);
});

test('busca, filtros, paginação e proteção contra SQL injection', async () => {
  await ana.post('/api/leads', leadPayload({ nome: 'Zeca Buscável', empresa: 'Empresa 100%_Real' }));
  const s = await ana.get(`/api/leads?q=${encodeURIComponent('Buscável')}`);
  assert.equal(s.data.total, 1);
  const like = await ana.get(`/api/leads?q=${encodeURIComponent('100%_')}`);
  assert.equal(like.data.total, 1, 'curingas tratados como texto');
  const inj = await ana.get(`/api/leads?q=${encodeURIComponent("' OR 1=1 --")}`);
  assert.equal(inj.status, 200);
  assert.equal(inj.data.total, 0);
  assert.equal((await ana.get('/api/leads?status=DROP')).status, 400);
  const p = await admin.get('/api/leads?pageSize=2&page=1&sort=score');
  assert.equal(p.data.data.length, 2);
  assert.ok(p.data.data[0].score >= p.data.data[1].score);
  assert.ok(p.data.data.every((l) => l.cpf === null || l.cpf.startsWith('***')), 'CPF mascarado na lista');
});

test('exportação CSV neutraliza fórmulas', async () => {
  await admin.post('/api/leads', leadPayload({ empresa: '=HYPERLINK("http://evil")' }));
  const r = await admin.get('/api/leads/export.csv');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-disposition'), /attachment/);
  assert.ok(r.data.includes(`"'=HYPERLINK(""http://evil"")"`));
  assert.equal(/;=HYPERLINK/.test(r.data), false);
});

test('webhook n8n: autenticação por chave, validação e duplicidade', async () => {
  assert.equal((await webhook(leadPayload(), 'errada')).status, 401);
  assert.equal((await webhook(leadPayload(), '')).status, 401);
  const bad = await webhook({ nome: 'X', email: 'nope' });
  assert.equal(bad.status, 422);
  const p = leadPayload({ cpf: nextCpf() });
  const ok = await webhook(p);
  assert.equal(ok.status, 201);
  const body = await ok.json();
  assert.equal(body.sucesso, true);
  assert.match(body.id, /^[0-9a-f-]{36}$/);
  assert.equal((await webhook(p)).status, 409);
  assert.equal((await webhook(leadPayload({ origem: 'manual' }))).status, 422);
  const { app: a2, base: b2 } = await startApp({ webhookApiKey: '' });
  const off = await fetch(`${b2}/api/webhook/leads`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-API-Key': 'x' }, body: '{}' });
  assert.equal(off.status, 503);
  await a2.close();
});

test('dashboard: indicadores coerentes com os dados', async () => {
  const s = (await admin.get('/api/dashboard/stats')).data;
  const sum = Object.values(s.byStatus).reduce((a, b) => a + b, 0);
  assert.equal(sum, s.total);
  assert.equal(Object.values(s.byOrigin).reduce((a, b) => a + b, 0), s.total);
  assert.equal(s.daily.length, 14);
  assert.equal(s.daily.reduce((a, d) => a + d.total, 0), s.total, 'todos criados hoje');
  assert.ok(s.conversionRate >= 0 && s.conversionRate <= 100);
  const mine = (await ana.get('/api/dashboard/stats')).data;
  assert.ok(mine.total < s.total, 'vendedor vê só o próprio escopo');
});

test('limite de tamanho de corpo', async () => {
  const big = await ana.post('/api/leads', leadPayload({ observacoes: 'x'.repeat(70 * 1024) }));
  assert.equal(big.status, 413);
  const huge = await ana.post('/api/leads', leadPayload({ observacoes: 'x'.repeat(2001) }));
  assert.equal(huge.status, 422);
});
