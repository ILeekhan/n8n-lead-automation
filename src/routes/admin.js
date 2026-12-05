import { HttpError, sendJson } from '../http.js';
import { serializeUser } from '../serializers.js';
import { ValidationError } from '../validators.js';
import { transaction } from '../db.js';

export function registerAdminRoutes(router, ctx) {
  const { db } = ctx;

  router.get('/api/admin/users', (req, res) => {
    const rows = db.prepare(`SELECT u.*, (SELECT COUNT(*) FROM leads l WHERE l.owner_id = u.id) AS leads
                             FROM users u ORDER BY u.created_at ASC`).all();
    sendJson(res, 200, { data: rows.map((u) => ({ ...serializeUser(u), leads: u.leads })) });
  }, { admin: true });

  router.patch('/api/admin/users/:id', (req, res, { params, body, session, ip }) => {
    const target = db.prepare('SELECT * FROM users WHERE uuid = ?').get(params.id);
    if (!target) throw new HttpError(404, 'Usuário não encontrado.', 'NOT_FOUND');
    const errors = {};
    let role = target.role;
    let active = target.active;
    if (body.role !== undefined) {
      if (!['admin', 'user'].includes(body.role)) errors.role = 'Perfil inválido.';
      else role = body.role;
    }
    if (body.active !== undefined) {
      if (typeof body.active !== 'boolean') errors.active = 'Valor inválido.';
      else active = body.active ? 1 : 0;
    }
    if (target.id === session.user.id && (role !== target.role || !active)) {
      errors._ = 'Você não pode rebaixar nem desativar a própria conta.';
    }
    if (Object.keys(errors).length) throw new ValidationError(errors);

    transaction(db, () => {
      db.prepare('UPDATE users SET role = ?, active = ?, updated_at = ? WHERE id = ?').run(role, active, Date.now(), target.id);
      if (!active || role !== target.role) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(target.id);
      if (!active) db.prepare("UPDATE leads SET owner_id = NULL WHERE owner_id = ? AND status NOT IN ('convertido','perdido')").run(target.id);
    });
    ctx.audit(session.user.id, 'admin.user.update', ip, { user: target.uuid, role, active: Boolean(active) });
    sendJson(res, 200, { user: serializeUser(db.prepare('SELECT * FROM users WHERE id = ?').get(target.id)) });
  }, { admin: true });

  router.get('/api/admin/audit', (req, res, { query }) => {
    const limit = Math.max(1, Math.min(200, Number.parseInt(query.get('limit') ?? '50', 10) || 50));
    const rows = db.prepare(`SELECT a.action, a.ip, a.details, a.created_at, u.nome FROM audit_log a
                             LEFT JOIN users u ON u.id = a.user_id ORDER BY a.id DESC LIMIT ?`).all(limit);
    sendJson(res, 200, {
      data: rows.map((r) => ({ acao: r.action, ip: r.ip, usuario: r.nome, detalhes: r.details ? JSON.parse(r.details) : null, em: new Date(r.created_at).toISOString() })),
    });
  }, { admin: true });
}
