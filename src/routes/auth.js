import crypto from 'node:crypto';
import { HttpError, sendJson } from '../http.js';
import { getDummyHash, hashPassword, randomToken, sha256, verifyPassword } from '../security.js';
import { serializeUser } from '../serializers.js';
import {
  ValidationError, validateCpf, validateEmail, validateName, validatePassword, validatePhone, validatePhoto,
} from '../validators.js';
import { transaction } from '../db.js';

export function createSession(ctx, res, userId, ip, userAgent) {
  const token = randomToken(32);
  const csrf = randomToken(32);
  const now = Date.now();
  ctx.db.prepare(`INSERT INTO sessions (token_hash, user_id, csrf_token, created_at, last_seen, ip, user_agent)
                  VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run(sha256(token), userId, csrf, now, now, ip, String(userAgent ?? '').slice(0, 200));
  res.setHeader('Set-Cookie', ctx.sessionCookie(token, Math.floor(ctx.config.session.absoluteMs / 1000)));
  return csrf;
}

export function registerAuthRoutes(router, ctx) {
  const { db, config, limiters } = ctx;

  router.post('/api/auth/register', async (req, res, { body, ip }) => {
    const rl = limiters.register.hit(`reg:${ip}`);
    if (!rl.allowed) throw new HttpError(429, 'Muitos cadastros a partir deste endereço. Tente mais tarde.', 'RATE_LIMITED', { retryAfter: rl.retryAfter });

    const errors = {};
    const take = (key, r) => { if (r.error) errors[key] = r.error; return r.value; };
    const nome = take('nome', validateName(body.nome, { requireSurname: true }));
    const email = take('email', validateEmail(body.email));
    const telefone = take('telefone', validatePhone(body.telefone));
    const cpf = take('cpf', validateCpf(body.cpf));
    const senha = take('senha', validatePassword(body.senha, { email: email ?? '', nome: nome ?? '' }));
    if (!errors.senha && body.senha !== body.confirmarSenha) errors.confirmarSenha = 'As senhas não conferem.';
    if (body.aceiteTermos !== true) errors.aceiteTermos = 'É preciso aceitar os termos de uso e a política de privacidade.';
    let photo = null;
    if (body.foto) photo = take('foto', validatePhoto(body.foto, config.limits.photoBytes));
    if (Object.keys(errors).length) throw new ValidationError(errors);

    const passwordHash = await hashPassword(senha);
    const now = Date.now();
    const uuid = crypto.randomUUID();
    try {
      transaction(db, () => {
        const dup = db.prepare('SELECT email, cpf FROM users WHERE email = ? OR cpf = ?').all(email, cpf);
        if (dup.length) {
          // Mensagem genérica: não revela se o e-mail ou o CPF já pertence a alguém.
          throw new HttpError(409, 'Não foi possível concluir o cadastro com esses dados. Se você já tem conta, entre ou recupere o acesso.', 'CONFLICT');
        }
        db.prepare(`INSERT INTO users (uuid, nome, email, telefone, cpf, password_hash, role, photo, photo_mime, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, 'user', ?, ?, ?, ?)`)
          .run(uuid, nome, email, telefone, cpf, passwordHash, photo?.data ?? null, photo?.mime ?? null, now, now);
      });
    } catch (err) {
      if (err instanceof HttpError) {
        ctx.audit(null, 'register.conflict', ip);
        throw err;
      }
      throw err;
    }
    const user = db.prepare('SELECT * FROM users WHERE uuid = ?').get(uuid);
    ctx.audit(user.id, 'register', ip);
    const csrfToken = createSession(ctx, res, user.id, ip, req.headers['user-agent']);
    db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(now, user.id);
    sendJson(res, 201, { user: serializeUser({ ...user, last_login_at: now }, { self: true }), csrfToken });
  }, { public: true, bodyLimit: config.limits.photoBody });

  router.post('/api/auth/login', async (req, res, { body, ip }) => {
    const rl = limiters.login.hit(`login:${ip}`);
    if (!rl.allowed) throw new HttpError(429, 'Muitas tentativas de login. Aguarde alguns minutos.', 'RATE_LIMITED', { retryAfter: rl.retryAfter });

    const email = validateEmail(body.email).value;
    const senha = typeof body.senha === 'string' && body.senha.length <= 128 ? body.senha : '';
    const invalid = new HttpError(401, 'E-mail ou senha incorretos.', 'INVALID_CREDENTIALS');
    const user = email ? db.prepare('SELECT * FROM users WHERE email = ?').get(email) : undefined;

    if (!user) {
      await verifyPassword(senha, await getDummyHash()); // tempo constante
      ctx.audit(null, 'login.failed', ip, { reason: 'unknown_user' });
      throw invalid;
    }
    const now = Date.now();
    if (user.locked_until > now) {
      const minutes = Math.ceil((user.locked_until - now) / 60000);
      ctx.audit(user.id, 'login.locked', ip);
      throw new HttpError(423, `Conta bloqueada temporariamente por excesso de tentativas. Tente em ${minutes} min.`, 'ACCOUNT_LOCKED');
    }
    const ok = senha ? await verifyPassword(senha, user.password_hash) : false;
    if (!ok) {
      const attempts = user.failed_attempts + 1;
      const lock = attempts >= config.lockout.maxAttempts;
      db.prepare('UPDATE users SET failed_attempts = ?, locked_until = ? WHERE id = ?')
        .run(lock ? 0 : attempts, lock ? now + config.lockout.lockMs : 0, user.id);
      ctx.audit(user.id, lock ? 'login.lockout' : 'login.failed', ip, { attempts });
      if (lock) throw new HttpError(423, 'Conta bloqueada por 15 minutos após várias tentativas incorretas.', 'ACCOUNT_LOCKED');
      throw invalid;
    }
    if (!user.active) {
      ctx.audit(user.id, 'login.inactive', ip);
      throw new HttpError(403, 'Esta conta está desativada. Fale com um administrador.', 'ACCOUNT_DISABLED');
    }
    db.prepare('UPDATE users SET failed_attempts = 0, locked_until = 0, last_login_at = ? WHERE id = ?').run(now, user.id);
    ctx.audit(user.id, 'login', ip);
    const csrfToken = createSession(ctx, res, user.id, ip, req.headers['user-agent']);
    sendJson(res, 200, { user: serializeUser({ ...user, last_login_at: now }, { self: true }), csrfToken });
  }, { public: true });

  router.post('/api/auth/logout', (req, res, { session, ip }) => {
    if (session) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(session.tokenHash);
      ctx.audit(session.user.id, 'logout', ip);
    }
    res.setHeader('Set-Cookie', ctx.sessionCookie('', 0));
    sendJson(res, 200, { ok: true });
  });

  // Verificação de sessão para o carregamento inicial: responde 200 mesmo sem login.
  router.get('/api/auth/session', (req, res, { session }) => {
    if (!session) return sendJson(res, 200, { user: null });
    sendJson(res, 200, { user: serializeUser(session.user, { self: true }), csrfToken: session.csrfToken });
  }, { public: true });

  router.get('/api/auth/me', (req, res, { session }) => {
    sendJson(res, 200, { user: serializeUser(session.user, { self: true }), csrfToken: session.csrfToken });
  });
}
