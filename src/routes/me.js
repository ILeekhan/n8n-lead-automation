import { HttpError, sendJson } from '../http.js';
import { hashPassword, verifyPassword } from '../security.js';
import { serializeUser } from '../serializers.js';
import { ValidationError, validateName, validatePassword, validatePhone, validatePhoto } from '../validators.js';
import { createSession } from './auth.js';
import { transaction } from '../db.js';

function sendPhoto(res, row) {
  if (!row?.photo) throw new HttpError(404, 'Sem foto.', 'NOT_FOUND');
  res.writeHead(200, {
    'Content-Type': row.photo_mime,
    'Content-Length': row.photo.length,
    'Cache-Control': 'private, no-cache',
    'Content-Disposition': 'inline',
  });
  res.end(Buffer.from(row.photo));
}

export function registerMeRoutes(router, ctx) {
  const { db, config } = ctx;
  const getUser = (id) => db.prepare('SELECT * FROM users WHERE id = ?').get(id);

  router.patch('/api/me', (req, res, { body, session, ip }) => {
    const errors = {};
    const updates = {};
    if ('nome' in body) {
      const r = validateName(body.nome, { requireSurname: true });
      if (r.error) errors.nome = r.error; else updates.nome = r.value;
    }
    if ('telefone' in body) {
      const r = validatePhone(body.telefone);
      if (r.error) errors.telefone = r.error; else updates.telefone = r.value;
    }
    // Regra de negócio: CPF e e-mail são identificadores e não podem ser alterados pelo perfil.
    if ('cpf' in body) errors.cpf = 'O CPF não pode ser alterado.';
    if ('email' in body) errors.email = 'Para alterar o e-mail, fale com um administrador.';
    if ('role' in body) errors.role = 'Campo não permitido.';
    if (Object.keys(errors).length) throw new ValidationError(errors);
    if (!Object.keys(updates).length) throw new ValidationError({ _: 'Nada para atualizar.' });

    const u = getUser(session.user.id);
    db.prepare('UPDATE users SET nome = ?, telefone = ?, updated_at = ? WHERE id = ?')
      .run(updates.nome ?? u.nome, updates.telefone ?? u.telefone, Date.now(), u.id);
    ctx.audit(u.id, 'profile.update', ip, { fields: Object.keys(updates) });
    sendJson(res, 200, { user: serializeUser(getUser(u.id), { self: true }) });
  });

  router.get('/api/me/photo', (req, res, { session }) => {
    sendPhoto(res, db.prepare('SELECT photo, photo_mime FROM users WHERE id = ?').get(session.user.id));
  });

  router.put('/api/me/photo', (req, res, { body, session, ip }) => {
    const r = validatePhoto(body.foto, config.limits.photoBytes);
    if (r.error) throw new ValidationError({ foto: r.error });
    db.prepare('UPDATE users SET photo = ?, photo_mime = ?, updated_at = ? WHERE id = ?')
      .run(r.value.data, r.value.mime, Date.now(), session.user.id);
    ctx.audit(session.user.id, 'profile.photo', ip);
    sendJson(res, 200, { user: serializeUser(getUser(session.user.id), { self: true }) });
  }, { bodyLimit: config.limits.photoBody });

  router.delete('/api/me/photo', (req, res, { session, ip }) => {
    db.prepare('UPDATE users SET photo = NULL, photo_mime = NULL, updated_at = ? WHERE id = ?').run(Date.now(), session.user.id);
    ctx.audit(session.user.id, 'profile.photo.remove', ip);
    sendJson(res, 200, { user: serializeUser(getUser(session.user.id), { self: true }) });
  });

  router.put('/api/me/password', async (req, res, { body, session, ip }) => {
    const u = getUser(session.user.id);
    const atual = typeof body.senhaAtual === 'string' ? body.senhaAtual.slice(0, 128) : '';
    if (!atual || !(await verifyPassword(atual, u.password_hash))) {
      ctx.audit(u.id, 'password.change.failed', ip);
      throw new ValidationError({ senhaAtual: 'Senha atual incorreta.' });
    }
    const r = validatePassword(body.novaSenha, { email: u.email, nome: u.nome });
    if (r.error) throw new ValidationError({ novaSenha: r.error });
    if (body.novaSenha !== body.confirmarSenha) throw new ValidationError({ confirmarSenha: 'As senhas não conferem.' });
    if (await verifyPassword(body.novaSenha, u.password_hash)) throw new ValidationError({ novaSenha: 'A nova senha deve ser diferente da atual.' });

    const hash = await hashPassword(body.novaSenha);
    // Troca de senha encerra todas as sessões (inclusive em outros dispositivos) e abre uma nova.
    transaction(db, () => {
      db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').run(hash, Date.now(), u.id);
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(u.id);
    });
    const csrfToken = createSession(ctx, res, u.id, ip, req.headers['user-agent']);
    ctx.audit(u.id, 'password.change', ip);
    sendJson(res, 200, { ok: true, csrfToken });
  });

  // LGPD: direito à eliminação dos dados pessoais.
  router.delete('/api/me', async (req, res, { body, session, ip }) => {
    const u = getUser(session.user.id);
    const senha = typeof body.senha === 'string' ? body.senha.slice(0, 128) : '';
    if (!senha || !(await verifyPassword(senha, u.password_hash))) throw new ValidationError({ senha: 'Senha incorreta.' });
    if (u.role === 'admin') {
      const admins = db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND active = 1").get().n;
      if (admins <= 1) throw new HttpError(409, 'Você é o único administrador. Promova outra pessoa antes de excluir sua conta.', 'LAST_ADMIN');
    }
    db.prepare('DELETE FROM users WHERE id = ?').run(u.id);
    ctx.audit(null, 'account.delete', ip, { user: u.uuid });
    res.setHeader('Set-Cookie', ctx.sessionCookie('', 0));
    sendJson(res, 200, { ok: true });
  });

  router.get('/api/users/:id/photo', (req, res, { params }) => {
    sendPhoto(res, db.prepare('SELECT photo, photo_mime FROM users WHERE uuid = ?').get(params.id));
  });
}
