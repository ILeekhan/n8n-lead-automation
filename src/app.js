import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

import { config as defaultConfig } from './config.js';
import { openDatabase } from './db.js';
import { HttpError, Router, parseCookies, readJson, sendJson } from './http.js';
import { RateLimiter, securityHeaders, sha256, safeEqual } from './security.js';
import { ValidationError } from './validators.js';
import { registerAuthRoutes } from './routes/auth.js';
import { registerMeRoutes } from './routes/me.js';
import { registerLeadRoutes } from './routes/leads.js';
import { registerAdminRoutes } from './routes/admin.js';

const PUBLIC_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
};

/** Carrega os arquivos públicos em memória: nenhum caminho vindo do usuário toca o disco. */
function loadStatic() {
  const files = new Map();
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (MIME[path.extname(entry.name)]) {
        const rel = `/${path.relative(PUBLIC_DIR, full).split(path.sep).join('/')}`;
        const body = fs.readFileSync(full);
        files.set(rel, { body, type: MIME[path.extname(entry.name)], etag: `"${sha256(body).slice(0, 16)}"` });
      }
    }
  };
  walk(PUBLIC_DIR);
  return files;
}

export function createApp(overrides = {}) {
  const config = { ...defaultConfig, ...overrides };
  const db = openDatabase(config.dbPath);
  const router = new Router();
  const staticFiles = loadStatic();
  const cookieName = config.cookieSecure ? '__Host-sid' : 'sid';

  const limiters = {
    login: new RateLimiter({ windowMs: 15 * 60 * 1000, max: config.loginRateMax ?? 20 }),
    register: new RateLimiter({ windowMs: 60 * 60 * 1000, max: config.registerRateMax ?? 10 }),
    webhook: new RateLimiter({ windowMs: 60 * 1000, max: config.webhookRateMax ?? 60 }),
    api: new RateLimiter({ windowMs: 60 * 1000, max: config.apiRateMax ?? 300 }),
  };

  const stmt = {
    session: db.prepare(`SELECT s.*, u.id AS uid, u.uuid, u.nome, u.email, u.telefone, u.cpf, u.role, u.active,
                         u.photo_mime, u.created_at AS u_created, u.last_login_at
                         FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`),
    touch: db.prepare('UPDATE sessions SET last_seen = ? WHERE token_hash = ?'),
    delSession: db.prepare('DELETE FROM sessions WHERE token_hash = ?'),
    audit: db.prepare('INSERT INTO audit_log (user_id, action, ip, details, created_at) VALUES (?, ?, ?, ?, ?)'),
    purge: db.prepare('DELETE FROM sessions WHERE last_seen < ? OR created_at < ?'),
  };

  const ctx = {
    db,
    config,
    limiters,
    cookieName,
    audit(userId, action, ip, details = null) {
      stmt.audit.run(userId ?? null, action, ip ?? null, details ? JSON.stringify(details) : null, Date.now());
    },
    sessionCookie(token, maxAgeSec) {
      const attrs = [`${cookieName}=${token}`, 'Path=/', 'HttpOnly', 'SameSite=Strict', `Max-Age=${maxAgeSec}`];
      if (config.cookieSecure) attrs.push('Secure');
      return attrs.join('; ');
    },
  };

  registerAuthRoutes(router, ctx);
  registerMeRoutes(router, ctx);
  registerLeadRoutes(router, ctx);
  registerAdminRoutes(router, ctx);
  router.get('/api/health', (req, res) => sendJson(res, 200, { status: 'ok' }), { public: true });

  const purgeTimer = setInterval(() => {
    const now = Date.now();
    stmt.purge.run(now - config.session.idleMs, now - config.session.absoluteMs);
  }, 10 * 60 * 1000).unref();

  function clientIp(req) {
    if (config.trustProxy) {
      const fwd = req.headers['x-forwarded-for'];
      if (typeof fwd === 'string' && fwd) return fwd.split(',')[0].trim();
    }
    return req.socket.remoteAddress ?? 'unknown';
  }

  function loadSession(req) {
    const token = parseCookies(req.headers.cookie)[cookieName];
    if (!token || token.length > 100) return null;
    const hash = sha256(token);
    const row = stmt.session.get(hash);
    if (!row) return null;
    const now = Date.now();
    if (!row.active || now - row.last_seen > config.session.idleMs || now - row.created_at > config.session.absoluteMs) {
      stmt.delSession.run(hash);
      return null;
    }
    if (now - row.last_seen > 60 * 1000) stmt.touch.run(now, hash);
    return {
      tokenHash: hash,
      csrfToken: row.csrf_token,
      user: {
        id: row.uid, uuid: row.uuid, nome: row.nome, email: row.email, telefone: row.telefone, cpf: row.cpf,
        role: row.role, hasPhoto: Boolean(row.photo_mime), createdAt: row.u_created, lastLoginAt: row.last_login_at,
      },
    };
  }

  function checkOrigin(req) {
    const origin = req.headers.origin;
    if (!origin) return true; // clientes não-navegador; CSRF coberto pelo token
    const host = req.headers.host;
    const allowed = new Set([`http://${host}`, `https://${host}`]);
    if (config.appOrigin) allowed.add(config.appOrigin);
    return allowed.has(origin);
  }

  function serveStatic(req, res, pathname, baseHeaders) {
    let file = staticFiles.get(pathname);
    // SPA: rotas de navegação sem extensão caem no index.html
    if (!file && !path.extname(pathname)) file = staticFiles.get('/index.html');
    if (!file) return false;
    const headers = {
      ...baseHeaders,
      'Content-Type': file.type,
      ETag: file.etag,
      'Cache-Control': file.type.startsWith('text/html') ? 'no-cache' : 'public, max-age=300',
    };
    if (req.headers['if-none-match'] === file.etag) {
      res.writeHead(304, headers);
      res.end();
      return true;
    }
    res.writeHead(200, headers);
    res.end(req.method === 'HEAD' ? undefined : file.body);
    return true;
  }

  async function handle(req, res) {
    const requestId = crypto.randomUUID();
    const baseHeaders = { ...securityHeaders(config.cookieSecure), 'X-Request-Id': requestId };
    for (const [k, v] of Object.entries(baseHeaders)) res.setHeader(k, v);

    let url;
    try {
      url = new URL(req.url, 'http://localhost');
    } catch {
      return sendJson(res, 400, { error: 'URL inválida.', code: 'BAD_REQUEST' });
    }
    const { pathname } = url;
    const ip = clientIp(req);

    try {
      if (!pathname.startsWith('/api/')) {
        if (req.method !== 'GET' && req.method !== 'HEAD') throw new HttpError(405, 'Método não permitido.', 'METHOD_NOT_ALLOWED');
        if (!serveStatic(req, res, pathname, baseHeaders)) throw new HttpError(404, 'Não encontrado.', 'NOT_FOUND');
        return;
      }

      const found = router.match(req.method, pathname);
      if (!found) throw new HttpError(404, 'Rota não encontrada.', 'NOT_FOUND');
      if (found.methodNotAllowed) throw new HttpError(405, 'Método não permitido.', 'METHOD_NOT_ALLOWED');
      const { route, params } = found;
      const opts = route.options;
      const mutating = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);

      const rl = limiters.api.hit(`api:${ip}`);
      if (!rl.allowed) throw new HttpError(429, 'Muitas requisições. Tente novamente em instantes.', 'RATE_LIMITED', { retryAfter: rl.retryAfter });

      if (mutating && !opts.machine && !checkOrigin(req)) {
        throw new HttpError(403, 'Origem da requisição não permitida.', 'BAD_ORIGIN');
      }

      const session = opts.machine ? null : loadSession(req);
      if (!opts.public && !opts.machine) {
        if (!session) throw new HttpError(401, 'Sessão expirada. Entre novamente.', 'UNAUTHENTICATED');
        if (opts.admin && session.user.role !== 'admin') throw new HttpError(403, 'Acesso restrito a administradores.', 'FORBIDDEN');
        if (mutating && !safeEqual(req.headers['x-csrf-token'], session.csrfToken)) {
          throw new HttpError(403, 'Token CSRF inválido. Recarregue a página.', 'CSRF');
        }
      }

      const body = mutating ? await readJson(req, opts.bodyLimit ?? config.limits.jsonBody) : {};
      await route.handler(req, res, { params, query: url.searchParams, body, session, ip, requestId });
    } catch (err) {
      if (res.headersSent) { res.end(); return; }
      if (err instanceof ValidationError) {
        return sendJson(res, 422, { error: 'Verifique os campos destacados.', code: err.code, fields: err.errors });
      }
      if (err instanceof HttpError) {
        const headers = err.retryAfter ? { 'Retry-After': String(err.retryAfter) } : {};
        const body = { error: err.message, code: err.code };
        if (err.fields) body.fields = err.fields;
        return sendJson(res, err.status, body, headers);
      }
      if (err?.code === 'ERR_SQLITE_ERROR' && /UNIQUE constraint/.test(err.message)) {
        return sendJson(res, 409, { error: 'Registro duplicado.', code: 'CONFLICT' });
      }
      // Nunca expõe detalhes internos ao cliente.
      console.error(`[${requestId}]`, err);
      return sendJson(res, 500, { error: 'Erro interno. Tente novamente.', code: 'INTERNAL', requestId });
    }
  }

  const server = http.createServer((req, res) => { handle(req, res); });
  server.headersTimeout = 15_000;
  server.requestTimeout = 30_000;
  server.keepAliveTimeout = 5_000;

  return {
    server,
    db,
    ctx,
    close() {
      clearInterval(purgeTimer);
      Object.values(limiters).forEach((l) => l.stop());
      return new Promise((resolve) => {
        server.close(() => { db.close(); resolve(); });
        server.closeAllConnections?.();
      });
    },
  };
}
