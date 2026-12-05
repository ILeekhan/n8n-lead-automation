import { post, ApiError } from './api.js';
import {
  h, icon, field, formData, showErrors, maskCpf, maskPhone, isValidCpf, resizeImage, strengthMeter, toast, initials,
} from './dom.js';
import { themeSwitch } from './theme.js';

function brand() {
  return h('a', { class: 'brand', href: '#/entrar' }, h('span', { class: 'brand-mark' }, icon('funnel')), 'Funil');
}

function authLayout(formNode) {
  const tier = (label) => h('div', { class: 'tier' }, h('div', { class: 'bar' }), h('span', { class: 'label', text: label }));
  return h('div', { class: 'auth' },
    h('aside', { class: 'auth-side' },
      brand(),
      h('div', { class: 'auth-pitch' },
        h('h1', { text: 'Cada lead no lugar certo do funil.' }),
        h('p', { text: 'Os contatos chegam pelo n8n, são validados na entrada e seguem etapa por etapa até virar cliente.' })),
      h('div', { class: 'funnel-art', 'aria-hidden': 'true' }, tier('Novos'), tier('Contatados'), tier('Qualificados'), tier('Convertidos')),
      h('p', { class: 'auth-foot', text: 'Dados protegidos conforme a LGPD.' })),
    h('main', { class: 'auth-main' },
      h('div', { class: 'auth-top' }, themeSwitch()),
      h('div', { class: 'auth-form-wrap' }, formNode)));
}

async function submitWith(form, button, fn) {
  const alertEl = form.querySelector('.form-alert');
  button.disabled = true;
  const old = button.textContent;
  button.textContent = 'Aguarde…';
  try {
    await fn();
  } catch (err) {
    if (err instanceof ApiError) {
      showErrors(form, err.fields, alertEl);
      if (!Object.keys(err.fields).length) alertEl.textContent = err.message;
    } else {
      alertEl.textContent = err.message;
    }
  } finally {
    button.disabled = false;
    button.textContent = old;
  }
}

export function loginView({ onAuth }) {
  const btn = h('button', { class: 'btn primary block', type: 'submit', text: 'Entrar' });
  const form = h('form', { class: 'auth-form', novalidate: true },
    h('header', {}, h('h1', { text: 'Entrar' }), h('p', { text: 'Acesse o painel de leads da sua equipe.' })),
    h('div', { class: 'form-alert', role: 'alert' }),
    field({ label: 'E-mail', name: 'email', type: 'email', attrs: { autocomplete: 'username', required: true, maxlength: 254, autofocus: true } }),
    field({ label: 'Senha', name: 'senha', type: 'password', attrs: { autocomplete: 'current-password', required: true, maxlength: 128 } }),
    btn,
    h('p', { class: 'auth-switch' }, 'Ainda não tem conta? ', h('a', { href: '#/cadastro', text: 'Criar conta' })));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const data = formData(form);
    showErrors(form, {}, form.querySelector('.form-alert'));
    submitWith(form, btn, async () => {
      const res = await post('/api/auth/login', { email: data.email, senha: data.senha });
      onAuth(res.user);
    });
  });
  return authLayout(form);
}

export function registerView({ onAuth }) {
  let photo = null;
  const preview = h('span', { class: 'avatar', 'aria-hidden': 'true', text: '?' });
  const fileInput = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', class: 'sr-only', id: 'foto-input' });
  const photoErr = h('span', { class: 'err' });
  const removeBtn = h('button', { type: 'button', class: 'btn ghost small', text: 'Remover', hidden: true });
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    if (!file) return;
    photoErr.textContent = '';
    try {
      photo = await resizeImage(file);
      preview.replaceChildren(h('img', { src: photo, alt: '' }));
      removeBtn.hidden = false;
    } catch (err) {
      photoErr.textContent = err.message;
    }
  });
  removeBtn.addEventListener('click', () => { photo = null; fileInput.value = ''; preview.textContent = '?'; removeBtn.hidden = true; });

  const pw = field({ label: 'Senha', name: 'senha', type: 'password', attrs: { autocomplete: 'new-password', maxlength: 128, required: true } });
  pw.insertBefore(strengthMeter(pw.querySelector('input')), pw.querySelector('.err'));
  const btn = h('button', { class: 'btn primary block', type: 'submit', text: 'Criar conta' });
  const nameField = field({ label: 'Nome completo', name: 'nome', attrs: { autocomplete: 'name', maxlength: 100, required: true, autofocus: true } });
  nameField.querySelector('input').addEventListener('input', (e) => { if (!photo) preview.textContent = initials(e.target.value) || '?'; });
  const cpfField = field({ label: 'CPF', name: 'cpf', mask: maskCpf, attrs: { inputmode: 'numeric', autocomplete: 'off', placeholder: '000.000.000-00', required: true } });
  const cpfInput = cpfField.querySelector('input');
  cpfInput.addEventListener('blur', () => {
    const err = cpfField.querySelector('.err');
    err.textContent = cpfInput.value && !isValidCpf(cpfInput.value) ? 'CPF inválido. Confira os dígitos.' : '';
    cpfInput.setAttribute('aria-invalid', err.textContent ? 'true' : 'false');
  });

  const form = h('form', { class: 'auth-form', novalidate: true },
    h('header', {}, h('h1', { text: 'Criar conta' }), h('p', { text: 'Preencha seus dados para acessar o painel.' })),
    h('div', { class: 'form-alert', role: 'alert' }),
    h('div', { class: 'field', dataset: { field: 'foto' } },
      h('span', { class: 'hint', text: 'Foto de perfil (opcional)' }),
      h('div', { class: 'avatar-picker' }, preview,
        h('label', { class: 'btn small', for: 'foto-input' }, icon('camera'), 'Escolher foto'), removeBtn, fileInput),
      photoErr),
    nameField,
    field({ label: 'E-mail', name: 'email', type: 'email', attrs: { autocomplete: 'email', maxlength: 254, required: true } }),
    h('div', { class: 'grid-2' },
      field({ label: 'Telefone', name: 'telefone', type: 'tel', mask: maskPhone, attrs: { autocomplete: 'tel-national', placeholder: '(11) 98765-4321', required: true } }),
      cpfField),
    pw,
    field({ label: 'Confirmar senha', name: 'confirmarSenha', type: 'password', attrs: { autocomplete: 'new-password', maxlength: 128, required: true } }),
    h('label', { class: 'check', dataset: { field: 'aceiteTermos' } },
      h('input', { type: 'checkbox', name: 'aceiteTermos' }),
      h('span', { text: 'Li e aceito os termos de uso e a política de privacidade, e autorizo o tratamento dos meus dados conforme a LGPD.' })),
    btn,
    h('p', { class: 'auth-switch' }, 'Já tem conta? ', h('a', { href: '#/entrar', text: 'Entrar' })));

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const data = formData(form);
    const alertEl = form.querySelector('.form-alert');
    showErrors(form, {}, alertEl);
    if (!data.aceiteTermos) { alertEl.textContent = 'É preciso aceitar os termos para criar a conta.'; return; }
    submitWith(form, btn, async () => {
      const res = await post('/api/auth/register', { ...data, foto: photo || undefined });
      toast('Conta criada. Boas-vindas!');
      onAuth(res.user);
    });
  });
  return authLayout(form);
}
