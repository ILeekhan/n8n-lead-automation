import { formatCpf, formatPhone, maskCpf } from './validators.js';

const iso = (ms) => (ms ? new Date(ms).toISOString() : null);

export function serializeUser(u, { self = false } = {}) {
  return {
    id: u.uuid,
    nome: u.nome,
    email: u.email,
    telefone: formatPhone(u.telefone),
    cpf: self ? formatCpf(u.cpf) : maskCpf(u.cpf),
    role: u.role,
    active: u.active === undefined ? true : Boolean(u.active),
    hasPhoto: u.hasPhoto ?? Boolean(u.photo_mime),
    createdAt: iso(u.createdAt ?? u.created_at),
    lastLoginAt: iso(u.lastLoginAt ?? u.last_login_at),
  };
}

export function serializeLead(l, { full = false } = {}) {
  return {
    id: l.uuid,
    nome: l.nome,
    email: l.email,
    telefone: formatPhone(l.telefone),
    cpf: full ? formatCpf(l.cpf) : maskCpf(l.cpf),
    empresa: l.empresa,
    origem: l.origem,
    status: l.status,
    score: l.score,
    observacoes: l.observacoes,
    motivoPerda: l.motivo_perda,
    responsavel: l.owner_uuid ? { id: l.owner_uuid, nome: l.owner_nome } : null,
    createdAt: iso(l.created_at),
    updatedAt: iso(l.updated_at),
  };
}
