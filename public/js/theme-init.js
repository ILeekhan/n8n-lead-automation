// Aplica o tema antes da primeira pintura para evitar "flash" de cor.
(function () {
  var saved = null;
  try { saved = localStorage.getItem('funil-theme'); } catch (e) { /* modo privado */ }
  var dark = saved ? saved === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
})();
