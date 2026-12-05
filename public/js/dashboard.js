import { get } from './api.js';
import { h, icon, STATUS, ORIGENS, fmtNum } from './dom.js';
import { lineChart, hBars } from './charts.js';
import { leadTable, leadDetailDialog, leadFormDialog } from './leads.js';

const FLOW = ['novo', 'contatado', 'qualificado', 'convertido', 'perdido'];

function pipeline(stats) {
  const total = stats.total || 0;
  const diff = stats.thisWeek - stats.lastWeek;
  const pct = stats.lastWeek ? Math.round((diff / stats.lastWeek) * 100) : null;
  const delta = pct === null ? null : h('span', { class: `delta ${diff >= 0 ? 'up' : 'down'}`, text: `${diff >= 0 ? '+' : ''}${pct}%` });

  const bar = h('div', { class: 'stages', role: 'img', 'aria-label': FLOW.map((s) => `${STATUS[s].label}: ${stats.byStatus[s]}`).join(', ') });
  for (const st of FLOW) {
    const n = stats.byStatus[st];
    if (!n && total) continue;
    const seg = h('div', { class: 'stage', title: `${STATUS[st].label}: ${n}`, style: { background: STATUS[st].color, flexGrow: '0' } });
    bar.append(seg);
    requestAnimationFrame(() => requestAnimationFrame(() => { seg.style.flexGrow = String(total ? n : 1); }));
  }
  const legend = h('div', { class: 'stage-legend' }, FLOW.map((st) => {
    const n = stats.byStatus[st];
    return h('div', { class: 'item', style: { '--sw': STATUS[st].color } },
      h('span', { text: STATUS[st].label }),
      h('strong', { class: 'num', text: fmtNum(n) }),
      h('small', { text: total ? `${Math.round((n / total) * 100)}% do total` : '—' }));
  }));

  return h('section', { class: 'panel pipeline', 'aria-labelledby': 'pipe-title' },
    h('div', { class: 'pipeline-top' },
      h('div', { class: 'pipeline-total' },
        h('h2', { id: 'pipe-title', class: 'sr-only', text: 'Funil de vendas' }),
        h('div', { class: 'big num', text: fmtNum(total) }),
        h('p', { text: 'leads no funil' })),
      h('dl', { class: 'kpis' },
        h('div', { class: 'kpi' }, h('dt', { text: 'Em aberto' }), h('dd', { class: 'num', text: fmtNum(stats.emAberto) })),
        h('div', { class: 'kpi' }, h('dt', { text: 'Taxa de conversão' }), h('dd', { class: 'num', text: `${String(stats.conversionRate).replace('.', ',')}%` })),
        h('div', { class: 'kpi' }, h('dt', { text: 'Score médio' }), h('dd', { class: 'num', text: String(stats.avgScore) })),
        h('div', { class: 'kpi' }, h('dt', { text: 'Últimos 7 dias' }), h('dd', { class: 'num' }, fmtNum(stats.thisWeek), delta)))),
    bar, legend);
}

export function dashboardView({ user, setHeader }) {
  const first = user.nome.split(' ')[0];
  const hour = new Date().getHours();
  setHeader(`${hour < 12 ? 'Bom dia' : hour < 18 ? 'Boa tarde' : 'Boa noite'}, ${first}`,
    user.role === 'admin' ? 'Visão de toda a equipe.' : 'Seus leads e a fila de novos contatos.');

  const root = h('div', { class: 'content-inner stack' }, h('div', { class: 'loading' }, h('div', { class: 'spinner' })));

  async function load() {
    try {
      const [stats, recent] = await Promise.all([get('/api/dashboard/stats'), get('/api/leads?pageSize=6&sort=recentes')]);
      const fmtDay = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
      const longDay = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
      const newBtn = h('button', { class: 'btn primary small', type: 'button' }, icon('plus'), 'Novo lead');
      newBtn.addEventListener('click', () => leadFormDialog({ onSaved: load }));
      root.replaceChildren(
        pipeline(stats),
        h('div', { class: 'grid-charts' },
          h('section', { class: 'panel' },
            h('div', { class: 'panel-head' }, h('h2', { text: 'Entrada de leads' }), h('p', { text: 'Últimos 14 dias' })),
            lineChart(stats.daily.map((d) => ({ label: fmtDay(d.dia), value: d.total, title: longDay(d.dia) })), { ariaLabel: 'Leads recebidos por dia nos últimos 14 dias' })),
          h('section', { class: 'panel' },
            h('div', { class: 'panel-head' }, h('h2', { text: 'De onde vêm' }), h('p', { text: 'Leads por origem' })),
            hBars(Object.entries(stats.byOrigin).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ label: ORIGENS[k], value: v }))))),
        h('section', { class: 'panel' },
          h('div', { class: 'panel-head' }, h('h2', { text: 'Chegaram agora' }), h('div', { class: 'btns' }, newBtn, h('a', { class: 'btn small', href: '#/leads', text: 'Ver todos' }))),
          leadTable(recent.data, { compact: true, onOpen: (l) => leadDetailDialog(l.id, { user, onChange: load }) })));
    } catch (err) {
      root.replaceChildren(h('div', { class: 'empty' }, h('strong', { text: 'Não foi possível carregar o painel' }), h('span', { text: err.message })));
    }
  }
  load();
  return root;
}
