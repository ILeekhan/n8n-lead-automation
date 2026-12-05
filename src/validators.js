/**
 * Validações e normalizações de entrada (regras de negócio).
 * Todas as funções são puras e não confiam em nenhum dado recebido.
 */

export class ValidationError extends Error {
  constructor(errors) {
    super('Dados inválidos');
    this.status = 422;
    this.code = 'VALIDATION_ERROR';
    this.errors = errors; // { campo: 'mensagem' }
  }
}

const CONTROL_CHARS = /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u2028-\u202E\u2066-\u2069\uFEFF]/g;

/** Remove caracteres de controle/invisíveis, normaliza Unicode e espaços. */
export function cleanText(value, { multiline = false } = {}) {
  if (typeof value !== 'string') return '';
  let s = value.normalize('NFC');
  if (multiline) {
    s = s.replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u200B-\u200F\u2028-\u202E\u2066-\u2069\uFEFF]/g, '');
    return s.trim();
  }
  return s.replace(CONTROL_CHARS, '').replace(/\s+/g, ' ').trim();
}

export const onlyDigits = (v) => (typeof v === 'string' || typeof v === 'number' ? String(v).replace(/\D/g, '') : '');

// ---------- Nome ----------
const NAME_RE = /^[\p{L}][\p{L}\p{M}' .-]*[\p{L}.]$/u;

export function validateName(value, { requireSurname = false } = {}) {
  const nome = cleanText(value);
  if (!nome) return { error: 'Informe o nome.' };
  if (nome.length < 2 || nome.length > 100) return { error: 'O nome deve ter entre 2 e 100 caracteres.' };
  if (!NAME_RE.test(nome)) return { error: 'O nome deve conter apenas letras, espaços, apóstrofo, ponto ou hífen.' };
  if (requireSurname && nome.split(' ').filter((p) => p.length >= 2).length < 2) {
    return { error: 'Informe nome e sobrenome.' };
  }
  return { value: nome };
}

// ---------- E-mail ----------
const EMAIL_RE = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

export function validateEmail(value) {
  const email = cleanText(value).toLowerCase();
  if (!email) return { error: 'Informe o e-mail.' };
  if (email.length > 254) return { error: 'E-mail muito longo.' };
  const [local, domain] = email.split('@');
  if (!EMAIL_RE.test(email) || !local || local.length > 64 || local.startsWith('.') || local.endsWith('.') || local.includes('..')) {
    return { error: 'E-mail inválido.' };
  }
  const tld = domain.split('.').pop();
  if (!/^[a-z]{2,24}$/.test(tld)) return { error: 'E-mail inválido.' };
  return { value: email };
}

// ---------- CPF ----------
export function isValidCpf(value) {
  const cpf = onlyDigits(value);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const calc = (len) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(cpf[i]) * (len + 1 - i);
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  };
  return calc(9) === Number(cpf[9]) && calc(10) === Number(cpf[10]);
}

export function validateCpf(value, { required = true } = {}) {
  const raw = typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
  if (!raw) return required ? { error: 'Informe o CPF.' } : { value: null };
  if (!/^[\d.\-\s]{11,14}$/.test(raw)) return { error: 'CPF inválido.' };
  const cpf = onlyDigits(raw);
  if (!isValidCpf(cpf)) return { error: 'CPF inválido.' };
  return { value: cpf };
}

export const formatCpf = (cpf) => (cpf ? cpf.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4') : null);
/** Mascara o CPF (LGPD): exibe apenas os dígitos centrais. */
export const maskCpf = (cpf) => (cpf ? `***.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-**` : null);

// ---------- Telefone (Brasil) ----------
const VALID_DDD = new Set([
  11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 24, 27, 28, 31, 32, 33, 34, 35, 37, 38,
  41, 42, 43, 44, 45, 46, 47, 48, 49, 51, 53, 54, 55, 61, 62, 63, 64, 65, 66, 67, 68, 69,
  71, 73, 74, 75, 77, 79, 81, 82, 83, 84, 85, 86, 87, 88, 89, 91, 92, 93, 94, 95, 96, 97, 98, 99,
]);

export function validatePhone(value) {
  const raw = typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
  if (!raw) return { error: 'Informe o telefone.' };
  if (!/^[\d()+\-\s.]{10,20}$/.test(raw)) return { error: 'Telefone inválido.' };
  let digits = onlyDigits(raw);
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith('55')) digits = digits.slice(2);
  if (digits.length !== 10 && digits.length !== 11) return { error: 'Telefone deve ter DDD + número (10 ou 11 dígitos).' };
  if (!VALID_DDD.has(Number(digits.slice(0, 2)))) return { error: 'DDD inválido.' };
  const number = digits.slice(2);
  if (digits.length === 11 && number[0] !== '9') return { error: 'Celular deve começar com 9.' };
  if (digits.length === 10 && !/^[2-5]/.test(number)) return { error: 'Telefone fixo inválido.' };
  if (/^(\d)\1+$/.test(number)) return { error: 'Telefone inválido.' };
  return { value: digits };
}

export const formatPhone = (t) =>
  t ? (t.length === 11 ? t.replace(/^(\d{2})(\d{5})(\d{4})$/, '($1) $2-$3') : t.replace(/^(\d{2})(\d{4})(\d{4})$/, '($1) $2-$3')) : null;

// ---------- Senha ----------
const COMMON_PASSWORDS = new Set([
  '123456', '12345678', '123456789', '1234567890', 'password', 'password1', 'senha', 'senha123', 'qwerty',
  'abc123', '111111', 'admin', 'admin123', 'letmein', 'welcome', 'iloveyou', 'brasil', 'mudar123',
  'qwerty123', 'p@ssw0rd', 'p@ssword1', 'senha@123', 'admin@123', 'abcd1234', 'q1w2e3r4',
]);

export function validatePassword(value, { email = '', nome = '' } = {}) {
  if (typeof value !== 'string' || !value) return { error: 'Informe a senha.' };
  if (value.length < 10) return { error: 'A senha deve ter pelo menos 10 caracteres.' };
  if (value.length > 128) return { error: 'A senha deve ter no máximo 128 caracteres.' };
  const missing = [];
  if (!/[a-z]/.test(value)) missing.push('letra minúscula');
  if (!/[A-Z]/.test(value)) missing.push('letra maiúscula');
  if (!/\d/.test(value)) missing.push('número');
  if (!/[^A-Za-z0-9]/.test(value)) missing.push('símbolo');
  if (missing.length) return { error: `A senha precisa de: ${missing.join(', ')}.` };
  const lower = value.toLowerCase();
  if (COMMON_PASSWORDS.has(lower) || COMMON_PASSWORDS.has(lower.replace(/[^a-z0-9@]/g, ''))) {
    return { error: 'Essa senha é muito comum. Escolha outra.' };
  }
  if (/(.)\1{3,}/.test(value)) return { error: 'A senha não pode repetir o mesmo caractere 4 vezes seguidas.' };
  const localPart = String(email).split('@')[0]?.toLowerCase();
  if (localPart && localPart.length >= 4 && lower.includes(localPart)) return { error: 'A senha não pode conter o seu e-mail.' };
  const firstName = cleanText(nome).split(' ')[0]?.toLowerCase();
  if (firstName && firstName.length >= 4 && lower.includes(firstName)) return { error: 'A senha não pode conter o seu nome.' };
  return { value };
}

// ---------- Foto de perfil ----------
const PHOTO_RE = /^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/]+={0,2})$/;

function stripJpegMetadata(buf) {
  // Remove segmentos APP1..APP15 (EXIF, XMP, GPS) e comentários, preservando a imagem.
  const out = [buf.subarray(0, 2)];
  let i = 2;
  while (i < buf.length) {
    if (buf[i] !== 0xff) return null;
    const marker = buf[i + 1];
    if (marker === 0xda) { // Start of Scan: resto é dado da imagem
      out.push(buf.subarray(i));
      return Buffer.concat(out);
    }
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) { out.push(buf.subarray(i, i + 2)); i += 2; continue; }
    if (i + 4 > buf.length) return null;
    const len = buf.readUInt16BE(i + 2);
    if (len < 2 || i + 2 + len > buf.length) return null;
    const drop = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
    if (!drop) out.push(buf.subarray(i, i + 2 + len));
    i += 2 + len;
  }
  return null;
}

function stripPngMetadata(buf) {
  const out = [buf.subarray(0, 8)];
  let i = 8;
  let sawEnd = false;
  let width = 0;
  let height = 0;
  while (i + 12 <= buf.length) {
    const len = buf.readUInt32BE(i);
    const type = buf.toString('latin1', i + 4, i + 8);
    const end = i + 12 + len;
    if (end > buf.length) return null;
    if (type === 'IHDR') { width = buf.readUInt32BE(i + 8); height = buf.readUInt32BE(i + 12); }
    if (!['tEXt', 'iTXt', 'zTXt', 'eXIf', 'tIME'].includes(type)) out.push(buf.subarray(i, end));
    i = end;
    if (type === 'IEND') { sawEnd = true; break; }
  }
  if (!sawEnd || !width || !height || width > 4096 || height > 4096) return null;
  return Buffer.concat(out);
}

export function validatePhoto(value, maxBytes) {
  if (typeof value !== 'string' || !value) return { error: 'Envie uma imagem.' };
  if (value.length > Math.ceil((maxBytes * 4) / 3) + 64) return { error: `A foto deve ter no máximo ${Math.round(maxBytes / 1024 / 1024)} MB.` };
  const m = PHOTO_RE.exec(value);
  if (!m) return { error: 'Formato de imagem não suportado. Use PNG ou JPEG.' };
  const mime = m[1];
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > maxBytes) return { error: `A foto deve ter no máximo ${Math.round(maxBytes / 1024 / 1024)} MB.` };
  // Confere a assinatura real do arquivo (magic bytes) — não confia no MIME declarado.
  const isPng = buf.length > 33 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const isJpeg = buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  if ((mime === 'image/png' && !isPng) || (mime === 'image/jpeg' && !isJpeg)) {
    return { error: 'O conteúdo do arquivo não corresponde a uma imagem válida.' };
  }
  const clean = isPng ? stripPngMetadata(buf) : stripJpegMetadata(buf);
  if (!clean) return { error: 'Imagem corrompida ou muito grande (máx. 4096 px).' };
  return { value: { mime, data: clean } };
}

// ---------- Leads ----------
export const LEAD_STATUSES = ['novo', 'contatado', 'qualificado', 'convertido', 'perdido'];
export const LEAD_ORIGINS = ['site', 'indicacao', 'webhook', 'evento', 'manual'];

/** Máquina de estados do funil de vendas. */
export const STATUS_TRANSITIONS = Object.freeze({
  novo: ['contatado', 'perdido'],
  contatado: ['qualificado', 'perdido'],
  qualificado: ['convertido', 'perdido'],
  convertido: [],
  perdido: ['novo'],
});

export function validateOptionalText(value, max, field) {
  if (value === undefined || value === null || value === '') return { value: null };
  if (typeof value !== 'string') return { error: `${field} inválido.` };
  const v = cleanText(value, { multiline: max > 200 });
  if (v.length > max) return { error: `${field} deve ter no máximo ${max} caracteres.` };
  return { value: v || null };
}

/**
 * Valida o payload de um lead. Em modo parcial (edição), só valida os campos enviados.
 */
export function validateLead(input, { partial = false } = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new ValidationError({ _: 'Corpo da requisição inválido.' });
  const errors = {};
  const out = {};
  const has = (k) => Object.prototype.hasOwnProperty.call(input, k);
  const check = (key, result) => {
    if (result.error) errors[key] = result.error;
    else out[key] = result.value;
  };

  if (!partial || has('nome')) check('nome', validateName(input.nome));
  if (!partial || has('email')) check('email', validateEmail(input.email));
  if (!partial || has('telefone')) check('telefone', validatePhone(input.telefone));
  if (!partial || has('cpf')) check('cpf', validateCpf(input.cpf, { required: false }));
  if (!partial || has('empresa')) check('empresa', validateOptionalText(input.empresa, 120, 'Empresa'));
  if (!partial || has('observacoes')) check('observacoes', validateOptionalText(input.observacoes, 2000, 'Observações'));

  if (!partial || has('origem')) {
    const origem = input.origem ?? 'manual';
    if (!LEAD_ORIGINS.includes(origem)) errors.origem = 'Origem inválida.';
    else out.origem = origem;
  }
  if (!partial) {
    // LGPD: sem consentimento explícito o lead não pode ser armazenado.
    if (input.consentimento !== true) errors.consentimento = 'É necessário o consentimento LGPD do lead.';
    else out.consentimento = 1;
  }
  if (Object.keys(errors).length) throw new ValidationError(errors);
  return out;
}

const FREE_EMAIL_DOMAINS = new Set([
  'gmail.com', 'hotmail.com', 'outlook.com', 'yahoo.com', 'yahoo.com.br', 'live.com', 'icloud.com',
  'bol.com.br', 'uol.com.br', 'terra.com.br', 'protonmail.com', 'msn.com',
]);
const ORIGIN_POINTS = { indicacao: 25, evento: 20, site: 15, webhook: 10, manual: 5 };

/** Pontuação de 0 a 100 indicando a qualidade do lead. */
export function computeScore(lead) {
  let score = 10;
  const domain = lead.email?.split('@')[1];
  if (domain && !FREE_EMAIL_DOMAINS.has(domain)) score += 20;
  if (lead.telefone?.length === 11) score += 15;
  else if (lead.telefone) score += 5;
  if (lead.cpf) score += 15;
  if (lead.empresa) score += 15;
  score += ORIGIN_POINTS[lead.origem] ?? 0;
  return Math.min(100, score);
}
