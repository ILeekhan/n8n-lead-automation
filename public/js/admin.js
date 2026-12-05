import { get, patch } from './api.js';
import { h, avatar, fmtDateTime, fmtNum, toast } from './dom.js';

const ACTIONS = {
  login: 'Entrou', logout: 'Saiu', register: 'Criou conta', 'register.conflict': 'Cadastro recusado (dados já usados)',
  'login.failed': 'Tentativa de login falhou', 'login.lockout': 'Conta bloqueada por tentativas', 'login.locked': 'Login em conta bloqueada',
  'login.inactive': 'Login em conta desativada', 'profile.update': 'Atualizou o perfil', 'profile.photo': 'Trocou a foto',
  'profile.photo.remove': 'Removeu a foto', 'password.change': 'Alterou a senha', 'password.change.failed': 'Errou a senha atual',
  'account.delete': 'Excluiu a conta', 'lead.create': 'Cadastrou lead', 'lead.update': 'Atualizou lead', 'lead.delete': 'Excluiu lead',
  'lead.export': 'Exportou CSV', 'webhook.lead': 'Lead recebido pelo n8n', 'webhook.unauthorized': 'Chave de API inválida no webhook',
  'admin.user.update': 'Alterou permissões de usuário',
};

export function adminView({ user, setHeader }) {
  setHeader('Equipe e segurança', 'Permissões de acesso e registro de atividades.');
  const usersBox = h('div', {}, h('div', { class: 'loading' }, h('div', { class: 'spinner' })));
  const auditBox = h('div', {});

  async function loadUsers() {
    const res = await get('/api/admin/users');
    const rows = res.data.map((u) => {
      const self = u.id === user.id;
      const role = h('select', { class: 'input', 'aria-label': `Perfil de ${u.nome}`, disabled: self },
        h('option', { value: 'user', text: 'Vendedor', selected: u.role === 'user' }),
        h('option', { value: 'admin', text: 'Administrador', selected: u.role === 'admin' }));
      const active = h('button', { class: `btn small ${u.active ? '' : 'primary'}`, type: 'button', disabled: self, text: u.active ? 'Desativar' : 'Reativar' });
      role.addEventListener('change', async () => {
        try { await patch(`/api/admin/users/${u.id}`, { role: role.value }); toast('Perfil atualizado.'); loadAll(); } catch (err) { toast(err.message, 'error'); loadAll(); }
      });
      active.addEventListener('click', async () => {
        if (u.active && !window.confirm(`Desativar ${u.nome}? A pessoa será desconectada e os leads em aberto voltam para a fila.`)) return;
        try { await patch(`/api/admin/users/${u.id}`, { active: !u.active }); toast(u.active ? 'Usuário desativado.' : 'Usuário reativado.'); loadAll(); } catch (err) { toast(err.message, 'error'); }
      });
      return h('tr', {},
        h('td', {}, h('div', { class: 'transitions' }, avatar(u), h('div', {}, h('span', { class: 'cell-name', text: u.nome }), h('span', { class: 'sub', text: u.email })))),
        h('td', { class: 'hide-sm', text: u.cpf ?? '—' }),
        h('td', {}, role),
        h('td', { class: 'hide-sm num', text: fmtNum(u.leads) }),
        h('td', { class: 'hide-sm', text: fmtDateTime(u.lastLoginAt) }),
        h('td', {}, u.active ? h('span', { class: 'pill', style: { '--sw': 'var(--good)' }, text: 'Ativo' }) : h('span', { class: 'pill', style: { '--sw': 'var(--bad)' }, text: 'Inativo' })),
        h('td', {}, active));
    });
    usersBox.replaceChildren(h('div', { class: 'table-wrap' }, h('table', {},
      h('thead', {}, h('tr', {}, ['Pessoa', 'CPF', 'Perfil', 'Leads', 'Último acesso', 'Situação', ''].map((t, i) => h('th', { class: [1, 3, 4].includes(i) ? 'hide-sm' : null, text: t })))),
      h('tbody', {}, rows))));
  }

  async function loadAudit() {
    const res = await get('/api/admin/audit?limit=40');
    auditBox.replaceChildren(h('div', { class: 'table-wrap' }, h('table', {},
      h('thead', {}, h('tr', {}, h('th', { text: 'Quando' }), h('th', { text: 'Ação' }), h('th', { class: 'hide-sm', text: 'Quem' }), h('th', { class: 'hide-sm', text: 'IP' }))),
      h('tbody', {}, res.data.map((a) => h('tr', {},
        h('td', { class: 'num', text: fmtDateTime(a.em) }),
        h('td', { text: ACTIONS[a.acao] ?? a.acao }),
        h('td', { class: 'hide-sm', text: a.usuario ?? 'Sistema' }),
        h('td', { class: 'hide-sm num', text: a.ip ?? '—' })))))));
  }

  const loadAll = () => Promise.all([loadUsers(), loadAudit()]).catch((err) => toast(err.message, 'error'));
  loadAll();
  return h('div', { class: 'stack' },
    h('section', { class: 'panel' }, h('div', { class: 'panel-head' }, h('h2', { text: 'Pessoas com acesso' }), h('p', { text: 'Vendedores veem os próprios leads e a fila; administradores veem tudo.' })), usersBox),
    h('section', { class: 'panel' }, h('div', { class: 'panel-head' }, h('h2', { text: 'Atividade recente' }), h('p', { text: 'Registro de auditoria das últimas ações.' })), auditBox));
}
