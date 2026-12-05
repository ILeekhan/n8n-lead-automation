import { patch, put, del, ApiError } from './api.js';
import { h, icon, field, formData, showErrors, maskPhone, avatar, resizeImage, strengthMeter, toast, fmtDate } from './dom.js';

export function profileView({ user, setHeader, onUserChange, onLogout }) {
  setHeader('Meu perfil', 'Seus dados de acesso e informações pessoais.');
  let photoVersion = Date.now();

  const avatarBox = h('div', {});
  const fileInput = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', class: 'sr-only', id: 'profile-photo' });
  const removeBtn = h('button', { class: 'btn ghost small', type: 'button', text: 'Remover foto' });
  const renderAvatar = () => {
    avatarBox.replaceChildren(avatar(user, { version: photoVersion }));
    removeBtn.hidden = !user.hasPhoto;
  };
  renderAvatar();
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    if (!file) return;
    try {
      const foto = await resizeImage(file);
      const res = await put('/api/me/photo', { foto });
      Object.assign(user, res.user);
      photoVersion = Date.now();
      renderAvatar();
      onUserChange(user, photoVersion);
      toast('Foto atualizada.');
    } catch (err) {
      toast(err.fields?.foto ?? err.message, 'error');
    } finally {
      fileInput.value = '';
    }
  });
  removeBtn.addEventListener('click', async () => {
    try {
      const res = await del('/api/me/photo');
      Object.assign(user, res.user);
      renderAvatar();
      onUserChange(user, Date.now());
      toast('Foto removida.');
    } catch (err) { toast(err.message, 'error'); }
  });

  const card = h('section', { class: 'panel profile-card' },
    avatarBox,
    h('div', {}, h('h2', { text: user.nome }), h('p', { class: 'muted', text: user.email })),
    h('span', { class: 'pill role', style: { '--sw': user.role === 'admin' ? 'var(--st-convertido)' : 'var(--st-novo)' }, text: user.role === 'admin' ? 'Administrador' : 'Vendedor' }),
    h('div', { class: 'transitions' }, h('label', { class: 'btn small', for: 'profile-photo' }, icon('camera'), 'Trocar foto'), removeBtn, fileInput),
    h('p', { class: 'muted', text: `Conta criada em ${fmtDate(user.createdAt)}` }));

  // Dados pessoais
  const infoBtn = h('button', { class: 'btn primary', type: 'submit', text: 'Salvar alterações' });
  const info = h('form', { class: 'panel', novalidate: true },
    h('div', { class: 'panel-head' }, h('h2', { text: 'Dados pessoais' }), h('p', { text: 'E-mail e CPF identificam sua conta e não podem ser alterados aqui.' })),
    h('div', { class: 'form-alert', role: 'alert' }),
    h('div', { class: 'form-grid' },
      field({ label: 'Nome completo', name: 'nome', value: user.nome, attrs: { maxlength: 100, autocomplete: 'name' }, full: true }),
      field({ label: 'Telefone', name: 'telefone', type: 'tel', value: user.telefone, mask: maskPhone, attrs: { autocomplete: 'tel-national' } }),
      field({ label: 'E-mail', name: 'email_ro', value: user.email, attrs: { readonly: true, disabled: true } }),
      field({ label: 'CPF', name: 'cpf_ro', value: user.cpf, attrs: { readonly: true, disabled: true } })),
    h('div', { class: 'dlg-foot', style: { padding: '16px 0 0' } }, infoBtn));
  info.addEventListener('submit', async (e) => {
    e.preventDefault();
    const { nome, telefone } = formData(info);
    showErrors(info, {}, info.querySelector('.form-alert'));
    infoBtn.disabled = true;
    try {
      const res = await patch('/api/me', { nome, telefone });
      Object.assign(user, res.user);
      onUserChange(user);
      toast('Dados atualizados.');
    } catch (err) {
      if (err instanceof ApiError) showErrors(info, err.fields, info.querySelector('.form-alert'));
    } finally { infoBtn.disabled = false; }
  });

  // Senha
  const newPw = field({ label: 'Nova senha', name: 'novaSenha', type: 'password', attrs: { autocomplete: 'new-password', maxlength: 128 } });
  newPw.insertBefore(strengthMeter(newPw.querySelector('input')), newPw.querySelector('.err'));
  const pwBtn = h('button', { class: 'btn primary', type: 'submit', text: 'Alterar senha' });
  const pwForm = h('form', { class: 'panel', novalidate: true },
    h('div', { class: 'panel-head' }, h('h2', { text: 'Senha' }), h('p', { text: 'Ao trocar a senha, os outros dispositivos são desconectados.' })),
    h('div', { class: 'form-alert', role: 'alert' }),
    h('input', { type: 'text', name: 'username', autocomplete: 'username', value: user.email, hidden: true, readonly: true }),
    h('div', { class: 'form-grid' },
      field({ label: 'Senha atual', name: 'senhaAtual', type: 'password', attrs: { autocomplete: 'current-password', maxlength: 128 }, full: true }),
      newPw,
      field({ label: 'Confirmar nova senha', name: 'confirmarSenha', type: 'password', attrs: { autocomplete: 'new-password', maxlength: 128 } })),
    h('div', { class: 'dlg-foot', style: { padding: '16px 0 0' } }, pwBtn));
  pwForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const { senhaAtual, novaSenha, confirmarSenha } = formData(pwForm);
    showErrors(pwForm, {}, pwForm.querySelector('.form-alert'));
    pwBtn.disabled = true;
    try {
      await put('/api/me/password', { senhaAtual, novaSenha, confirmarSenha });
      pwForm.reset();
      pwForm.querySelectorAll('input[type=password]').forEach((i) => i.dispatchEvent(new Event('input')));
      toast('Senha alterada.');
    } catch (err) {
      if (err instanceof ApiError) showErrors(pwForm, err.fields, pwForm.querySelector('.form-alert'));
    } finally { pwBtn.disabled = false; }
  });

  // Exclusão (LGPD)
  const delBtn = h('button', { class: 'btn danger', type: 'button' }, icon('trash'), 'Excluir minha conta');
  delBtn.addEventListener('click', async () => {
    const senha = window.prompt('Para excluir sua conta e seus dados pessoais, digite sua senha:');
    if (!senha) return;
    try {
      await del('/api/me', { senha });
      toast('Conta excluída.');
      onLogout(true);
    } catch (err) {
      toast(err.fields?.senha ?? err.message, 'error');
    }
  });
  const danger = h('section', { class: 'panel danger-zone' },
    h('div', { class: 'panel-head' }, h('h2', { text: 'Excluir conta' }),
      h('p', { text: 'Remove seus dados pessoais de forma definitiva. Seus leads voltam para a fila da equipe.' })),
    delBtn);

  return h('div', { class: 'profile-grid' }, card, h('div', { class: 'stack' }, info, pwForm, danger));
}
