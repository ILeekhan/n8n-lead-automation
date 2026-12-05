import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { API_KEY, startApp, makeCpf } from './helpers.js';

const workflow = JSON.parse(fs.readFileSync('n8n/workflow.json', 'utf8'));
const node = (name) => workflow.nodes.find((n) => n.name === name);
const code = node('Validar e normalizar').parameters.jsCode;
// Executa o código do nó Code como o n8n faz, com $input simulado.
const run = (bodies) => new Function('$input', code)({ all: () => bodies.map((body) => ({ json: { body } })) });

test('workflow: estrutura e ligações', () => {
  assert.equal(code, fs.readFileSync('n8n/validate-lead.js', 'utf8'), 'workflow.json está sincronizado com validate-lead.js');
  assert.equal(node('Webhook').parameters.authentication, 'headerAuth');
  for (const [from, conns] of Object.entries(workflow.connections)) {
    assert.ok(node(from), from);
    conns.main.flat().forEach((c) => assert.ok(node(c.node), c.node));
  }
  const http = node('Enviar para o Funil').parameters;
  assert.match(http.url, /\/api\/webhook\/leads$/);
  assert.equal(http.headerParameters.parameters[0].name, 'X-API-Key');
  assert.equal(JSON.stringify(workflow).includes(API_KEY), false, 'nenhum segredo embutido');
});

test('nó de validação: aceita, normaliza e rejeita', () => {
  const [ok, bad, bot, noConsent] = run([
    { nome: '  Ana  Souza ', email: 'ANA@Empresa.com.br', telefone: '+55 (11) 98765-4321', cpf: '529.982.247-25', consentimento: true, origem: 'hack' },
    { nome: '<b>', email: 'x@', telefone: '123', cpf: '11111111111', consentimento: true },
    { nome: 'Bot', website: 'http://spam' },
    { nome: 'Ana Souza', email: 'a@b.com', telefone: '11987654321' },
  ]).map((r) => r.json);
  assert.equal(ok.valido, true);
  assert.deepEqual(ok.lead, { nome: 'Ana Souza', email: 'ana@empresa.com.br', telefone: '11987654321', origem: 'webhook', consentimento: true, cpf: '52998224725', empresa: undefined, observacoes: undefined });
  assert.equal(bad.valido, false);
  assert.deepEqual(Object.keys(bad.erros).sort(), ['cpf', 'email', 'nome', 'telefone']);
  assert.equal(bot.robo, true);
  assert.ok(noConsent.erros.consentimento);
  assert.deepEqual(run([[1, 2]])[0].json.valido, false, 'corpo não-objeto');
});

test('ponta a ponta: lead validado pelo nó é aceito pela API', async () => {
  const { app, base } = await startApp();
  const [{ json }] = run([{ nome: 'Carlos Lima', email: 'carlos@lima.com.br', telefone: '31 99876-5432', cpf: makeCpf(246813579), consentimento: 'on', empresa: 'Lima ME' }]);
  assert.equal(json.valido, true);
  const res = await fetch(`${base}/api/webhook/leads`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-API-Key': API_KEY }, body: JSON.stringify(json.lead) });
  assert.equal(res.status, 201);
  const body = await res.json();
  assert.equal(body.sucesso, true);
  assert.equal(body.score, 85);
  await app.close();
});
