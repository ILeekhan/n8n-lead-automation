import { h, icon } from './dom.js';

export function setTheme(theme) {
  const root = document.documentElement;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!reduce) root.classList.add('theme-anim');
  root.setAttribute('data-theme', theme);
  try { localStorage.setItem('funil-theme', theme); } catch { /* ignora */ }
  window.dispatchEvent(new CustomEvent('themechange', { detail: theme }));
  clearTimeout(setTheme.t);
  setTheme.t = setTimeout(() => root.classList.remove('theme-anim'), 480);
}

export function themeSwitch() {
  const isDark = () => document.documentElement.getAttribute('data-theme') === 'dark';
  const btn = h('button', { type: 'button', class: 'theme-switch', role: 'switch' },
    h('span', { class: 'knob' }, h('span', { class: 'sun' }, icon('sun')), h('span', { class: 'moon' }, icon('moon'))));
  const sync = () => {
    btn.setAttribute('aria-checked', String(isDark()));
    btn.setAttribute('aria-label', isDark() ? 'Mudar para o modo dia' : 'Mudar para o modo noite');
    btn.title = btn.getAttribute('aria-label');
  };
  btn.addEventListener('click', () => { setTheme(isDark() ? 'light' : 'dark'); sync(); });
  window.addEventListener('themechange', sync);
  sync();
  return btn;
}
