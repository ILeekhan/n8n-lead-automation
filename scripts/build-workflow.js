/** Gera n8n/workflow.json embutindo o código de n8n/validate-lead.js. Uso: node scripts/build-workflow.js */
import fs from 'node:fs';

const code = fs.readFileSync('n8n/validate-lead.js', 'utf8');
const workflow = {
  name: 'Funil — Captação de leads',
  nodes: [
    {
      parameters: {
        httpMethod: 'POST',
        path: 'cadastro-lead',
        authentication: 'headerAuth',
        responseMode: 'responseNode',
        options: { allowedOrigins: '={{ $env.FUNIL_ALLOWED_ORIGINS || "*" }}' },
      },
      type: 'n8n-nodes-base.webhook',
      typeVersion: 2.1,
      position: [0, 0],
      id: '02acc4ae-0491-4038-83bd-06eb67d854f8',
      name: 'Webhook',
      webhookId: '99e98e2a-baca-48fa-afd9-22e83e2e7d0b',
      credentials: { httpHeaderAuth: { id: 'REPLACE_ME', name: 'Token do formulário' } },
    },
    {
      parameters: { jsCode: code },
      type: 'n8n-nodes-base.code',
      typeVersion: 2,
      position: [220, 0],
      id: '915a6dfe-586b-41d1-ac63-a94a9d0c6e43',
      name: 'Validar e normalizar',
    },
    {
      parameters: {
        conditions: {
          options: { caseSensitive: true, typeValidation: 'strict', version: 2 },
          conditions: [{ id: 'c1', leftValue: '={{ $json.valido }}', rightValue: true, operator: { type: 'boolean', operation: 'true', singleValue: true } }],
          combinator: 'and',
        },
        options: {},
      },
      type: 'n8n-nodes-base.if',
      typeVersion: 2.2,
      position: [440, 0],
      id: 'a7f3c1d2-1b2c-4d5e-8f90-1a2b3c4d5e6f',
      name: 'Dados válidos?',
    },
    {
      parameters: {
        method: 'POST',
        url: '={{ $env.FUNIL_API_URL }}/api/webhook/leads',
        sendHeaders: true,
        headerParameters: { parameters: [{ name: 'X-API-Key', value: '={{ $env.FUNIL_API_KEY }}' }] },
        sendBody: true,
        specifyBody: 'json',
        jsonBody: '={{ JSON.stringify($json.lead) }}',
        options: { timeout: 10000, response: { response: { fullResponse: true, neverError: true } } },
      },
      type: 'n8n-nodes-base.httpRequest',
      typeVersion: 4.2,
      position: [680, -100],
      id: 'b8e4d2c3-2c3d-4e5f-9a01-2b3c4d5e6f70',
      name: 'Enviar para o Funil',
      retryOnFail: true,
      maxTries: 3,
      waitBetweenTries: 2000,
    },
    {
      parameters: {
        respondWith: 'json',
        responseBody: '={{ JSON.stringify($json.body) }}',
        options: { responseCode: '={{ $json.statusCode }}' },
      },
      type: 'n8n-nodes-base.respondToWebhook',
      typeVersion: 1.1,
      position: [920, -100],
      id: '7724d4fa-89c4-4e3b-8295-60c01d6d73b2',
      name: 'Responder resultado',
    },
    {
      parameters: {
        respondWith: 'json',
        responseBody: '={{ JSON.stringify({ sucesso: false, mensagem: "Verifique os campos informados.", erros: $json.erros }) }}',
        options: { responseCode: 422 },
      },
      type: 'n8n-nodes-base.respondToWebhook',
      typeVersion: 1.1,
      position: [680, 120],
      id: 'c9f5e3d4-3d4e-4f60-8b12-3c4d5e6f7081',
      name: 'Responder erro de validação',
    },
  ],
  pinData: {},
  connections: {
    Webhook: { main: [[{ node: 'Validar e normalizar', type: 'main', index: 0 }]] },
    'Validar e normalizar': { main: [[{ node: 'Dados válidos?', type: 'main', index: 0 }]] },
    'Dados válidos?': {
      main: [
        [{ node: 'Enviar para o Funil', type: 'main', index: 0 }],
        [{ node: 'Responder erro de validação', type: 'main', index: 0 }],
      ],
    },
    'Enviar para o Funil': { main: [[{ node: 'Responder resultado', type: 'main', index: 0 }]] },
  },
  active: false,
  settings: { executionOrder: 'v1', saveDataSuccessExecution: 'none', saveDataErrorExecution: 'all' },
  meta: { templateCredsSetupCompleted: false },
  tags: [],
};
fs.writeFileSync('n8n/workflow.json', `${JSON.stringify(workflow, null, 2)}\n`);
console.log('n8n/workflow.json gerado.');
