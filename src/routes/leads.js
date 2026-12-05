import crypto from 'node:crypto';
import { HttpError, sendJson } from '../http.js';
import { csvCell, safeEqual } from '../security.js';
import { serializeLead } from '../serializers.js';
import {
  LEAD_ORIGINS, LEAD_STATUSES, STATUS_TRANSITIONS, ValidationError, computeScore, formatCpf, formatPhone,
  validateLead, validateOptionalText,
} from '../validators.js';
import { transaction } from '../db.js';

const SORTS = {
  recentes: 'l.created_at DESC',
  antigos: 'l.created_at ASC',
  score: 'l.score DESC, l.created_at DESC',
  nome: 'l.nome COLLATE NOCASE ASC',
};
const SELECT = `SELECT l.*, u.uuid AS owner_uuid, u.nome AS owner_nome FROM leads l LEFT JOIN users u ON u.id = l.owner_id`;
const DAY = 24 * 60 * 60 * 1000;

const escapeLike = (s) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/** Usuários comuns veem só os próprios leads e os ainda sem responsável (fila). */
function scope(user) {
  if (user.role === 'admin') return { sql: '1 = 1', args: [] };
  return { sql: '(l.owner_id = ? OR l.owner_id IS NULL)', args: [user.id] };
}

function buildFilters(user, query) {
  const s = scope(user);
  const where = [s.sql];
  const args = [...s.args];
  const q = (query.get('q') ?? '').trim().slice(0, 100);
  if (q) {
    where.push("(l.nome LIKE ? ESCAPE '\\' OR l.email LIKE ? ESCAPE '\\' OR l.empresa LIKE ? ESCAPE '\\')");
    const like = `%${escapeLike(q)}%`;
    args.push(like, like, like);
  }
  const status = query.get('status');
  if (status) {
    if (!LEAD_STATUSES.includes(status)) throw new HttpError(400, 'Status inválido.', 'BAD_REQUEST');
    where.push('l.status = ?');
    args.push(status);
  }
  const origem = query.get('origem');
  if (origem) {
    if (!LEAD_ORIGINS.includes(origem)) throw new HttpError(400, 'Origem inválida.', 'BAD_REQUEST');
    where.push('l.origem = ?');
    args.push(origem);
  }
  return { where: where.join(' AND '), args };
}

export function registerLeadRoutes(router, ctx) {
  const { db, config, limiters } = ctx;

  const findAccessible = (uuid, user) => {
    const s = scope(user);
    const lead = db.prepare(`${SELECT} WHERE l.uuid = ? AND ${s.sql}`).get(uuid, ...s.args);
    // 404 (e não 403) para não revelar a existência de leads de outros responsáveis (IDOR).
    if (!lead) throw new HttpError(404, 'Lead não encontrado.', 'NOT_FOUND');
    return lead;
  };

  function insertLead(data, ownerId, actorId) {
    const now = Date.now();
    const uuid = crypto.randomUUID();
    return transaction(db, () => {
      const dup = db.prepare('SELECT 1 FROM leads WHERE email = ? OR (cpf IS NOT NULL AND cpf = ?)').get(data.email, data.cpf ?? '');
      if (dup) throw new HttpError(409, 'Já existe um lead com este e-mail ou CPF.', 'DUPLICATE_LEAD');
      const info = db.prepare(`INSERT INTO leads (uuid, nome, email, telefone, cpf, empresa, origem, status, score, consentimento,
                                observacoes, owner_id, created_at, updated_at)
                               VALUES (?, ?, ?, ?, ?, ?, ?, 'novo', ?, 1, ?, ?, ?, ?)`)
        .run(uuid, data.nome, data.email, data.telefone, data.cpf, data.empresa, data.origem, computeScore(data),
          data.observacoes, ownerId, now, now);
      db.prepare('INSERT INTO lead_history (lead_id, from_status, to_status, user_id, created_at) VALUES (?, NULL, ?, ?, ?)')
        .run(info.lastInsertRowid, 'novo', actorId, now);
      return db.prepare(`${SELECT} WHERE l.uuid = ?`).get(uuid);
    });
  }

  router.get('/api/leads', (req, res, { query, session }) => {
    const { where, args } = buildFilters(session.user, query);
    const page = Math.max(1, Math.min(10_000, Number.parseInt(query.get('page') ?? '1', 10) || 1));
    const pageSize = Math.max(1, Math.min(100, Number.parseInt(query.get('pageSize') ?? '20', 10) || 20));
    const order = SORTS[query.get('sort')] ?? SORTS.recentes;
    const total = db.prepare(`SELECT COUNT(*) AS n FROM leads l WHERE ${where}`).get(...args).n;
    const rows = db.prepare(`${SELECT} WHERE ${where} ORDER BY ${order} LIMIT ? OFFSET ?`).all(...args, pageSize, (page - 1) * pageSize);
    sendJson(res, 200, { data: rows.map((r) => serializeLead(r)), page, pageSize, total, pages: Math.max(1, Math.ceil(total / pageSize)) });
  });

  router.post('/api/leads', (req, res, { body, session, ip }) => {
    const data = validateLead({ origem: 'manual', ...body });
    const lead = insertLead(data, session.user.id, session.user.id);
    ctx.audit(session.user.id, 'lead.create', ip, { lead: lead.uuid });
    sendJson(res, 201, { lead: serializeLead(lead, { full: true }) });
  });

  router.get('/api/leads/export.csv', (req, res, { query, session, ip }) => {
    const { where, args } = buildFilters(session.user, query);
    const rows = db.prepare(`${SELECT} WHERE ${where} ORDER BY l.created_at DESC LIMIT 10000`).all(...args);
    const header = ['id', 'nome', 'email', 'telefone', 'cpf', 'empresa', 'origem', 'status', 'score', 'responsavel', 'criado_em'];
    const lines = [header.join(';')];
    for (const r of rows) {
      lines.push([r.uuid, r.nome, r.email, formatPhone(r.telefone), session.user.role === 'admin' ? formatCpf(r.cpf) : '',
        r.empresa, r.origem, r.status, r.score, r.owner_nome, new Date(r.created_at).toISOString()].map(csvCell).join(';'));
    }
    ctx.audit(session.user.id, 'lead.export', ip, { rows: rows.length });
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="leads-${new Date().toISOString().slice(0, 10)}.csv"`,
      'Cache-Control': 'no-store',
    });
    res.end(`\uFEFF${lines.join('\r\n')}\r\n`);
  });

  router.get('/api/leads/:id', (req, res, { params, session }) => {
    const lead = findAccessible(params.id, session.user);
    const history = db.prepare(`SELECT h.from_status, h.to_status, h.created_at, u.nome AS user_nome FROM lead_history h
                                LEFT JOIN users u ON u.id = h.user_id WHERE h.lead_id = ? ORDER BY h.id ASC`).all(lead.id);
    sendJson(res, 200, {
      lead: serializeLead(lead, { full: true }),
      history: history.map((h) => ({ de: h.from_status, para: h.to_status, por: h.user_nome, em: new Date(h.created_at).toISOString() })),
      transicoes: STATUS_TRANSITIONS[lead.status],
    });
  });

  router.patch('/api/leads/:id', (req, res, { params, body, session, ip }) => {
    const user = session.user;
    const lead = findAccessible(params.id, user);
    const { status, motivoPerda, responsavelId, ...fields } = body;
    const data = validateLead(fields, { partial: true });
    if ('consentimento' in fields) throw new ValidationError({ consentimento: 'O consentimento não pode ser alterado.' });
    const merged = { ...lead, ...data };
    const errors = {};

    let newStatus = lead.status;
    let motivo = lead.motivo_perda;
    if (status !== undefined && status !== lead.status) {
      if (!LEAD_STATUSES.includes(status)) errors.status = 'Status inválido.';
      else if (!STATUS_TRANSITIONS[lead.status].includes(status)) {
        errors.status = lead.status === 'convertido'
          ? 'Lead convertido não pode mudar de etapa.'
          : `Não é possível ir de "${lead.status}" para "${status}".`;
      } else {
        newStatus = status;
        if (status === 'perdido') {
          const m = validateOptionalText(motivoPerda, 300, 'Motivo');
          if (m.error || !m.value) errors.motivoPerda = m.error ?? 'Informe o motivo da perda.';
          else motivo = m.value;
        }
        if (status === 'novo') motivo = null;
        if (status === 'convertido' && !merged.cpf) errors.cpf = 'Para converter o lead é obrigatório informar um CPF válido.';
      }
    }
    if (lead.status === 'convertido' && Object.keys(data).some((k) => ['cpf', 'email', 'nome'].includes(k))) {
      errors._ = 'Dados de identificação de um lead convertido não podem ser alterados.';
    }

    let ownerId = lead.owner_id ?? user.id; // editar um lead da fila assume a responsabilidade
    if (responsavelId !== undefined) {
      if (user.role !== 'admin') errors.responsavelId = 'Apenas administradores podem reatribuir leads.';
      else if (responsavelId === null) ownerId = null;
      else {
        const owner = typeof responsavelId === 'string' ? db.prepare('SELECT id FROM users WHERE uuid = ? AND active = 1').get(responsavelId) : null;
        if (!owner) errors.responsavelId = 'Responsável inválido.';
        else ownerId = owner.id;
      }
    }
    if (Object.keys(errors).length) throw new ValidationError(errors);

    const now = Date.now();
    transaction(db, () => {
      if (data.email || data.cpf) {
        const dup = db.prepare('SELECT 1 FROM leads WHERE id != ? AND (email = ? OR (cpf IS NOT NULL AND cpf = ?))')
          .get(lead.id, merged.email, merged.cpf ?? '');
        if (dup) throw new HttpError(409, 'Já existe um lead com este e-mail ou CPF.', 'DUPLICATE_LEAD');
      }
      db.prepare(`UPDATE leads SET nome = ?, email = ?, telefone = ?, cpf = ?, empresa = ?, origem = ?, observacoes = ?,
                  status = ?, motivo_perda = ?, owner_id = ?, score = ?, updated_at = ? WHERE id = ?`)
        .run(merged.nome, merged.email, merged.telefone, merged.cpf, merged.empresa, merged.origem, merged.observacoes,
          newStatus, motivo, ownerId, computeScore(merged), now, lead.id);
      if (newStatus !== lead.status) {
        db.prepare('INSERT INTO lead_history (lead_id, from_status, to_status, user_id, created_at) VALUES (?, ?, ?, ?, ?)')
          .run(lead.id, lead.status, newStatus, user.id, now);
      }
    });
    ctx.audit(user.id, 'lead.update', ip, { lead: lead.uuid, status: newStatus !== lead.status ? newStatus : undefined });
    sendJson(res, 200, { lead: serializeLead(db.prepare(`${SELECT} WHERE l.id = ?`).get(lead.id), { full: true }) });
  });

  router.delete('/api/leads/:id', (req, res, { params, session, ip }) => {
    const lead = findAccessible(params.id, session.user);
    db.prepare('DELETE FROM leads WHERE id = ?').run(lead.id);
    ctx.audit(session.user.id, 'lead.delete', ip, { lead: lead.uuid, email: lead.email });
    sendJson(res, 200, { ok: true });
  }, { admin: true });

  router.get('/api/dashboard/stats', (req, res, { session }) => {
    const s = scope(session.user);
    const byStatus = Object.fromEntries(LEAD_STATUSES.map((st) => [st, 0]));
    for (const r of db.prepare(`SELECT status, COUNT(*) AS n FROM leads l WHERE ${s.sql} GROUP BY status`).all(...s.args)) byStatus[r.status] = r.n;
    const byOrigin = Object.fromEntries(LEAD_ORIGINS.map((o) => [o, 0]));
    for (const r of db.prepare(`SELECT origem, COUNT(*) AS n FROM leads l WHERE ${s.sql} GROUP BY origem`).all(...s.args)) byOrigin[r.origem] = r.n;
    const agg = db.prepare(`SELECT COUNT(*) AS total, COALESCE(ROUND(AVG(score)), 0) AS avgScore FROM leads l WHERE ${s.sql}`).get(...s.args);

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const start = today.getTime() - 13 * DAY;
    const daily = [];
    const rows = db.prepare(`SELECT created_at FROM leads l WHERE ${s.sql} AND created_at >= ?`).all(...s.args, start);
    for (let i = 0; i < 14; i++) {
      const d = new Date(start + i * DAY);
      daily.push({ dia: d.toISOString().slice(0, 10), total: 0 });
    }
    for (const r of rows) {
      const idx = Math.floor((r.created_at - start) / DAY);
      if (idx >= 0 && idx < 14) daily[idx].total++;
    }
    const closed = byStatus.convertido + byStatus.perdido;
    const thisWeek = daily.slice(7).reduce((a, d) => a + d.total, 0);
    const lastWeek = daily.slice(0, 7).reduce((a, d) => a + d.total, 0);
    sendJson(res, 200, {
      total: agg.total,
      avgScore: agg.avgScore,
      byStatus,
      byOrigin,
      daily,
      thisWeek,
      lastWeek,
      conversionRate: closed ? Math.round((byStatus.convertido / closed) * 1000) / 10 : 0,
      emAberto: byStatus.novo + byStatus.contatado + byStatus.qualificado,
    });
  });

  // ---- Entrada de leads pelo n8n (máquina-a-máquina) ----
  router.post('/api/webhook/leads', (req, res, { body, ip }) => {
    if (!config.webhookApiKey) throw new HttpError(503, 'Integração desativada: configure WEBHOOK_API_KEY.', 'WEBHOOK_DISABLED');
    const rl = limiters.webhook.hit(`wh:${ip}`);
    if (!rl.allowed) throw new HttpError(429, 'Limite de requisições excedido.', 'RATE_LIMITED', { retryAfter: rl.retryAfter });
    if (!safeEqual(req.headers['x-api-key'], config.webhookApiKey)) {
      ctx.audit(null, 'webhook.unauthorized', ip);
      throw new HttpError(401, 'Chave de API inválida.', 'INVALID_API_KEY');
    }
    const origem = body.origem ?? 'webhook';
    if (origem === 'manual') throw new ValidationError({ origem: 'Origem inválida para integração.' });
    const data = validateLead({ ...body, origem });
    const lead = insertLead(data, null, null);
    ctx.audit(null, 'webhook.lead', ip, { lead: lead.uuid });
    sendJson(res, 201, { sucesso: true, id: lead.uuid, status: lead.status, score: lead.score, mensagem: 'Lead cadastrado com sucesso' });
  }, { machine: true });
}
