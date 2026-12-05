import { createApp } from './app.js';
import { config } from './config.js';

const app = createApp();

if (!config.webhookApiKey) {
  console.warn('[aviso] WEBHOOK_API_KEY não definida: o endpoint /api/webhook/leads ficará desativado.');
} else if (config.webhookApiKey.length < 32) {
  console.warn('[aviso] WEBHOOK_API_KEY curta demais: use pelo menos 32 caracteres aleatórios.');
}

app.server.listen(config.port, config.host, () => {
  console.log(`Funil rodando em http://${config.host}:${config.port}`);
});

const shutdown = () => app.close().then(() => process.exit(0));
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
