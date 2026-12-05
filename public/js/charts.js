import { h, s, fmtNum } from './dom.js';

/** Escala "agradável" para o eixo Y. */
/** Máximo do eixo com 4 intervalos inteiros e "redondos" (1, 2, 5, 10…). */
function niceMax(v) {
  const raw = Math.max(1, v / 4);
  const pow = 10 ** Math.floor(Math.log10(raw));
  const n = raw / pow;
  const step = Math.max(1, (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * pow);
  return step * 4;
}

/**
 * Linha (série única) com área, eixo recessivo e crosshair + tooltip.
 * points: [{ label, value, title }]
 */
export function lineChart(points, { height = 240, ariaLabel = '' } = {}) {
  const W = 640; const H = height;
  const m = { t: 16, r: 12, b: 28, l: 34 };
  const iw = W - m.l - m.r; const ih = H - m.t - m.b;
  const max = niceMax(Math.max(...points.map((p) => p.value), 1));
  const x = (i) => m.l + (points.length === 1 ? iw / 2 : (i * iw) / (points.length - 1));
  const y = (v) => m.t + ih - (v / max) * ih;

  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': ariaLabel });
  const grid = s('g', { class: 'grid' });
  const axis = s('g', { class: 'axis' });
  for (let i = 0; i <= 4; i++) {
    const v = (max / 4) * i;
    grid.append(s('line', { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v) }));
    axis.append(s('text', { x: m.l - 8, y: y(v) + 4, 'text-anchor': 'end' }, fmtNum(Math.round(v))));
  }
  points.forEach((p, i) => {
    const lastIdx = points.length - 1;
    if ((i % 2 === 0 && i !== lastIdx - 1) || i === lastIdx) {
      axis.append(s('text', { x: x(i), y: H - 8, 'text-anchor': i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle' }, p.label));
    }
  });
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const area = `${d} L${x(points.length - 1)},${y(0)} L${x(0)},${y(0)} Z`;
  const cross = s('line', { class: 'crosshair', y1: m.t, y2: m.t + ih, visibility: 'hidden' });
  const dot = s('circle', { class: 'dot', r: 5, visibility: 'hidden' });
  const last = points.length - 1;
  svg.append(grid, axis, s('path', { class: 'area', d: area }), s('path', { class: 'series', d }), cross,
    s('circle', { class: 'dot', r: 4, cx: x(last), cy: y(points[last].value) }), dot);

  const wrap = h('div', { class: 'chart' }, svg);
  const tip = h('div', { class: 'tooltip', role: 'presentation' });
  wrap.append(tip);
  const hit = s('rect', { class: 'hit', x: m.l - 10, y: m.t, width: iw + 20, height: ih });
  const show = (i) => {
    const p = points[i];
    cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i)); cross.setAttribute('visibility', 'visible');
    dot.setAttribute('cx', x(i)); dot.setAttribute('cy', y(p.value)); dot.setAttribute('visibility', 'visible');
    tip.replaceChildren(h('strong', { text: `${fmtNum(p.value)} ${p.value === 1 ? 'lead' : 'leads'}` }), p.title);
    const rect = svg.getBoundingClientRect();
    tip.style.left = `${(x(i) / W) * rect.width}px`;
    tip.style.top = `${(y(p.value) / H) * rect.height}px`;
    tip.classList.add('show');
  };
  const hide = () => { cross.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); tip.classList.remove('show'); };
  hit.addEventListener('pointermove', (e) => {
    const rect = svg.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    const i = Math.max(0, Math.min(last, Math.round(((px - m.l) / iw) * last)));
    show(i);
  });
  hit.addEventListener('pointerleave', hide);
  svg.append(hit);

  // Tabela acessível equivalente
  wrap.append(h('table', { class: 'sr-only' },
    h('thead', {}, h('tr', {}, h('th', { text: 'Dia' }), h('th', { text: 'Leads' }))),
    h('tbody', {}, points.map((p) => h('tr', {}, h('td', { text: p.title }), h('td', { text: String(p.value) }))))));
  return wrap;
}

/** Barras horizontais (série única) em HTML, com valores rotulados. */
export function hBars(items) {
  const max = Math.max(...items.map((i) => i.value), 1);
  return h('div', { class: 'hbars', role: 'list' }, items.map((it) => {
    const fill = h('div', { class: 'fill', style: { width: '0%' } });
    requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.width = `${(it.value / max) * 100}%`; }));
    return h('div', { class: 'hbar', role: 'listitem', title: `${it.label}: ${it.value}` },
      h('span', { text: it.label }), h('div', { class: 'track' }, fill), h('span', { class: 'v num', text: fmtNum(it.value) }));
  }));
}
