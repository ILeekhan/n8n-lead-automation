import { get, post, setCsrf, setUnauthorizedHandler } from './api.js';
import { h, icon, avatar, toast } from './dom.js';
import { themeSwitch } from './theme.js';
import { loginView, registerView } from './auth.js';
import { dashboardView } from './dashboard.js';
import { leadsView } from './leads.js';
import { profileView } from './profile.js';
import { adminView } from './admin.js';

const root = document.getElementById('app');
let currentUser = null;
let photoVersion = Date.now();

const ROUTES = {
  '/painel': { title: 'Painel', icon: 'grid', view: dashboardView },
  '/leads': { title: 'Leads', icon: 'users', view: leadsView },
  '/perfil': { title: 'Meu perfil', icon: 'user', view: profileView },
  '/admin': { title: 'Equipe', icon: 'shield', view: adminView, admin: true },
};

const path = () => location.hash.replace(/^#/, '') || '/painel';
const go = (p) => { if (location.hash !== `#${p}`) location.hash = p; else render(); };

function onAuth(user) {
  currentUser = user;
  photoVersion = Date.now();
  go('/painel');
}

async function logout(silent = false) {
  if (!silent) { try { await post('/api/auth/logout'); } catch { /* sessão já expirada */ } }
  currentUser = null;
  setCsrf('');
  go('/entrar');
}

setUnauthorizedHandler(() => {
  if (!currentUser) return;
  currentUser = null;
  toast('Sua sessão expirou. Entre novamente.', 'error');
  go('/entrar');
});

function shell(route, p) {
  const titleEl = h('h1');
  const subEl = h('p');
  const setHeader = (t, sub) => { titleEl.textContent = t; subEl.textContent = sub ?? ''; document.title = `${t} · Funil`; };
  const shellEl = h('div', { class: 'shell' });

  const nav = h('nav', { class: 'nav', 'aria-label': 'Principal' },
    Object.entries(ROUTES).filter(([, r]) => !r.admin || currentUser.role === 'admin').map(([href, r]) =>
      h('a', { href: `#${href}`, 'aria-current': href === p ? 'page' : null }, icon(r.icon), r.title)));
  nav.addEventListener('click', () => shellEl.classList.remove('nav-open'));

  const meCard = h('div', { class: 'me-card' }, avatar(currentUser, { version: photoVersion }),
    h('div', { class: 'who' }, h('strong', { text: currentUser.nome }), h('span', { text: currentUser.role === 'admin' ? 'Administrador' : 'Vendedor' })));
  const logoutBtn = h('button', { class: 'btn ghost block', type: 'button' }, icon('logout'), 'Sair');
  logoutBtn.addEventListener('click', () => logout());

  const menuBtn = h('button', { class: 'btn ghost menu-btn', type: 'button', 'aria-label': 'Abrir menu' }, icon('menu'));
  menuBtn.addEventListener('click', () => shellEl.classList.toggle('nav-open'));

  const content = h('div', { class: 'content' });
  const onUserChange = (u, v) => {
    currentUser = u;
    if (v) photoVersion = v;
    const fresh = h('div', { class: 'me-card' }, avatar(currentUser, { version: photoVersion }),
      h('div', { class: 'who' }, h('strong', { text: currentUser.nome }), h('span', { text: currentUser.role === 'admin' ? 'Administrador' : 'Vendedor' })));
    shellEl.querySelector('.me-card').replaceWith(fresh);
  };
  content.append(route.view({ user: currentUser, setHeader, onUserChange, onLogout: logout }));

  shellEl.append(
    h('aside', { class: 'sidebar' },
      h('a', { class: 'brand', href: '#/painel' }, h('span', { class: 'brand-mark' }, icon('funnel')), 'Funil'),
      nav,
      h('div', { class: 'sidebar-foot' }, meCard, logoutBtn)),
    h('div', { class: 'main' },
      h('header', { class: 'topbar' }, menuBtn, h('div', { class: 'titles' }, titleEl, subEl), themeSwitch()),
      h('main', {}, content)));
  return shellEl;
}

function render() {
  const p = path();
  window.scrollTo(0, 0);
  if (!currentUser) {
    if (p === '/cadastro') { document.title = 'Criar conta · Funil'; root.replaceChildren(registerView({ onAuth })); return; }
    if (p !== '/entrar') { location.replace('#/entrar'); return; }
    document.title = 'Entrar · Funil';
    root.replaceChildren(loginView({ onAuth }));
    return;
  }
  if (p === '/entrar' || p === '/cadastro') { location.replace('#/painel'); return; }
  const route = ROUTES[p];
  if (!route || (route.admin && currentUser.role !== 'admin')) { location.replace('#/painel'); return; }
  root.replaceChildren(shell(route, p));
}

window.addEventListener('hashchange', render);

(async function boot() {
  root.replaceChildren(h('div', { class: 'loading' }, h('div', { class: 'spinner', role: 'progressbar', 'aria-label': 'Carregando' })));
  try {
    const res = await get('/api/auth/session');
    currentUser = res.user;
  } catch {
    currentUser = null;
  }
  render();
})();
