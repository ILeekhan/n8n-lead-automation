// Utilitários de DOM. Todo texto vindo do servidor entra via textContent — nunca innerHTML.
const SVG_NS = 'http://www.w3.org/2000/svg';

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  applyAttrs(el, attrs);
  append(el, children);
  return el;
}

export function s(tag, attrs = {}, ...children) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, String(v));
  }
  append(el, children);
  return el;
}

function applyAttrs(el, attrs) {
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'style') for (const [prop, val] of Object.entries(v)) el.style.setProperty(prop.startsWith('--') ? prop : prop.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`), val);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
}

function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

// Ícones (traço 1.8, 24x24) — definidos aqui, sem dados do usuário.
const ICONS = {
  funnel: ['M3 5h18l-7 8v6l-4 2v-8z'],
  grid: ['M4 4h7v7H4z', 'M13 4h7v7h-7z', 'M4 13h7v7H4z', 'M13 13h7v7h-7z'],
  users: ['M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1', 'M9.5 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z', 'M21 19v-1a4 4 0 0 0-3-3.9', 'M15.5 3.2a3.5 3.5 0 0 1 0 6.6'],
  user: ['M20 21v-1a5 5 0 0 0-5-5H9a5 5 0 0 0-5 5v1', 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z'],
  shield: ['M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z', 'M9 12l2 2 4-4'],
  sun: ['M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10z', 'M12 1v2', 'M12 21v2', 'M4.2 4.2l1.4 1.4', 'M18.4 18.4l1.4 1.4', 'M1 12h2', 'M21 12h2', 'M4.2 19.8l1.4-1.4', 'M18.4 5.6l1.4-1.4'],
  moon: ['M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z'],
  logout: ['M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4', 'M16 17l5-5-5-5', 'M21 12H9'],
  plus: ['M12 5v14', 'M5 12h14'],
  search: ['M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z', 'M21 21l-4.3-4.3'],
  download: ['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'M7 10l5 5 5-5', 'M12 15V3'],
  menu: ['M3 6h18', 'M3 12h18', 'M3 18h18'],
  x: ['M18 6L6 18', 'M6 6l12 12'],
  eye: ['M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z', 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'],
  eyeOff: ['M17.9 17.9A10 10 0 0 1 12 20c-7 0-11-8-11-8a18 18 0 0 1 5-5.9', 'M9.9 4.2A9 9 0 0 1 12 4c7 0 11 8 11 8a18 18 0 0 1-2.2 3.2', 'M1 1l22 22', 'M14.1 14.1a3 3 0 1 1-4.2-4.2'],
  camera: ['M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z', 'M12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z'],
  trash: ['M3 6h18', 'M8 6V4h8v2', 'M19 6l-1 14H6L5 6'],
};

export function icon(name) {
  const svg = s('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' });
  for (const d of ICONS[name] ?? []) svg.append(s('path', { d }));
  return svg;
}

export function toast(message, type = 'info') {
  const el = h('div', { class: `toast ${type}`, text: message });
  document.getElementById('toasts').append(el);
  setTimeout(() => el.remove(), 4200);
}

// ---- Formatação ----
export const STATUS = {
  novo: { label: 'Novo', color: 'var(--st-novo)' },
  contatado: { label: 'Contatado', color: 'var(--st-contatado)' },
  qualificado: { label: 'Qualificado', color: 'var(--st-qualificado)' },
  convertido: { label: 'Convertido', color: 'var(--st-convertido)' },
  perdido: { label: 'Perdido', color: 'var(--st-perdido)' },
};
export const ORIGENS = { site: 'Site', indicacao: 'Indicação', webhook: 'Integração n8n', evento: 'Evento', manual: 'Manual' };

export const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
export const fmtDateTime = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
export const fmtNum = (n) => new Intl.NumberFormat('pt-BR').format(n);

export function statusPill(status) {
  const st = STATUS[status] ?? { label: status, color: 'var(--ink-3)' };
  return h('span', { class: 'pill', style: { '--sw': st.color }, text: st.label });
}

export function initials(nome = '') {
  const parts = nome.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts.at(-1)[0] : '')).toUpperCase();
}

export function avatar(user, { version = '' } = {}) {
  const el = h('span', { class: 'avatar', 'aria-hidden': 'true' });
  if (user?.hasPhoto) {
    const img = h('img', { alt: '', src: `/api/users/${encodeURIComponent(user.id)}/photo${version ? `?v=${version}` : ''}` });
    img.addEventListener('error', () => { img.remove(); el.textContent = initials(user.nome); });
    el.append(img);
  } else {
    el.textContent = initials(user?.nome);
  }
  return el;
}

// ---- Máscaras de entrada ----
export function maskCpf(v) {
  const d = v.replace(/\D/g, '').slice(0, 11);
  return d.replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/, '$1.$2.$3').replace(/\.(\d{3})(\d{1,2})$/, '.$1-$2');
}
export function maskPhone(v) {
  const d = v.replace(/\D/g, '').slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : '';
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}
export function isValidCpf(value) {
  const cpf = value.replace(/\D/g, '');
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const calc = (len) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(cpf[i]) * (len + 1 - i);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return calc(9) === Number(cpf[9]) && calc(10) === Number(cpf[10]);
}

// ---- Campos de formulário ----
let fid = 0;
export function field({ label, name, type = 'text', value = '', hint, attrs = {}, mask, full = false, options }) {
  const id = `f${++fid}`;
  let input;
  if (options) {
    input = h('select', { class: 'input', id, name, ...attrs }, options.map(([v, l]) => h('option', { value: v, selected: v === value, text: l })));
  } else if (type === 'textarea') {
    input = h('textarea', { class: 'input', id, name, ...attrs });
    input.value = value ?? '';
  } else {
    input = h('input', { class: 'input', id, name, type, ...attrs });
    input.value = value ?? '';
  }
  if (mask) input.addEventListener('input', () => { input.value = mask(input.value); });
  const err = h('span', { class: 'err', id: `${id}-err` });
  input.setAttribute('aria-describedby', `${id}-err`);
  let control = input;
  if (type === 'password') {
    const btn = h('button', { type: 'button', class: 'pw-toggle', 'aria-label': 'Mostrar senha' }, icon('eye'));
    btn.addEventListener('click', () => {
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.replaceChildren(icon(show ? 'eyeOff' : 'eye'));
      btn.setAttribute('aria-label', show ? 'Ocultar senha' : 'Mostrar senha');
    });
    control = h('div', { class: 'pw-wrap' }, input, btn);
  }
  const wrap = h('div', { class: `field${full ? ' full' : ''}`, dataset: { field: name } },
    h('label', { for: id, text: label }), control, hint ? h('span', { class: 'hint', text: hint }) : null, err);
  return wrap;
}

export function showErrors(form, fields = {}, alertEl) {
  form.querySelectorAll('.field').forEach((f) => {
    const name = f.dataset.field;
    const msg = fields[name] ?? '';
    f.querySelector('.err').textContent = msg;
    f.querySelector('.input')?.setAttribute('aria-invalid', msg ? 'true' : 'false');
  });
  const extra = Object.entries(fields).filter(([k]) => !form.querySelector(`.field[data-field="${k}"]`)).map(([, v]) => v);
  if (alertEl) alertEl.textContent = extra.join(' ');
  const first = form.querySelector('[aria-invalid="true"]');
  first?.focus();
}

export function formData(form) {
  const out = {};
  for (const el of form.elements) {
    if (!el.name) continue;
    out[el.name] = el.type === 'checkbox' ? el.checked : el.value;
  }
  return out;
}

/** Lê uma imagem, recorta em quadrado e reduz para 320px em JPEG (remove EXIF/GPS no navegador). */
export function resizeImage(file, size = 320) {
  return new Promise((resolve, reject) => {
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return reject(new Error('Use uma imagem PNG, JPEG ou WebP.'));
    if (file.size > 8 * 1024 * 1024) return reject(new Error('A imagem deve ter no máximo 8 MB.'));
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const side = Math.min(img.naturalWidth, img.naturalHeight);
      const canvas = document.createElement('canvas');
      canvas.width = size; canvas.height = size;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.86));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Não foi possível ler a imagem.')); };
    img.src = url;
  });
}

export function passwordStrength(pw) {
  const rules = {
    len: pw.length >= 10,
    lower: /[a-z]/.test(pw),
    upper: /[A-Z]/.test(pw),
    num: /\d/.test(pw),
    sym: /[^A-Za-z0-9]/.test(pw),
  };
  const passed = Object.values(rules).filter(Boolean).length;
  const level = pw ? Math.max(1, Math.min(4, passed - 1 + (pw.length >= 14 ? 1 : 0))) : 0;
  return { rules, level };
}

export function strengthMeter(input) {
  const meter = h('div', { class: 'strength', 'aria-hidden': 'true' }, h('span'), h('span'), h('span'), h('span'));
  const labels = { len: '10+ caracteres', lower: 'minúscula', upper: 'maiúscula', num: 'número', sym: 'símbolo' };
  const items = Object.fromEntries(Object.entries(labels).map(([k, l]) => [k, h('li', { text: l })]));
  const list = h('ul', { class: 'rules' }, Object.values(items));
  const update = () => {
    const { rules, level } = passwordStrength(input.value);
    meter.dataset.level = String(level);
    for (const [k, ok] of Object.entries(rules)) items[k].classList.toggle('ok', ok);
  };
  input.addEventListener('input', update);
  update();
  return h('div', {}, meter, list);
}
