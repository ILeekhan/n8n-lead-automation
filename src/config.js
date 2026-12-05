import path from 'node:path';

const env = process.env;
const isProd = env.NODE_ENV === 'production';

export const config = Object.freeze({
  port: Number.parseInt(env.PORT ?? '3000', 10),
  host: env.HOST ?? '127.0.0.1',
  isProd,
  dbPath: env.DB_PATH ?? path.resolve('data', 'leads.db'),
  webhookApiKey: env.WEBHOOK_API_KEY ?? '',
  cookieSecure: env.COOKIE_SECURE === 'true' || isProd,
  appOrigin: env.APP_ORIGIN ?? '',
  trustProxy: env.TRUST_PROXY === 'true',
  session: {
    idleMs: 2 * 60 * 60 * 1000, // 2h sem atividade
    absoluteMs: 12 * 60 * 60 * 1000, // 12h no máximo
  },
  lockout: {
    maxAttempts: 5,
    lockMs: 15 * 60 * 1000,
  },
  limits: {
    jsonBody: 64 * 1024,
    photoBody: 3 * 1024 * 1024,
    photoBytes: 2 * 1024 * 1024,
  },
});
