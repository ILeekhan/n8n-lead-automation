import { get, post, patch, del, ApiError } from './api.js';
import {
  h, icon, field, formData, showErrors, statusPill, STATUS, ORIGENS, fmtDate, fmtDateTime, fmtNum, maskCpf, maskPhone, toast,
} from './dom.js';

export function scoreCell(score) {
  return h('span', { class: 'score', title: `Pontuação ${score} de 100` },
    h('span', { class: 'meter' }, h('i', { style: { width: `${score}%` } })), h('span', { class: 'num', text: String(score) }));
}

export function leadTable(rows, { onOpen, compact = false } = {}) {
  if (!rows.length) {
    return h('div', { class: 'empty' }, h('strong', { text: 'Nenhum lead por aqui' }),
      h('span', { text: 'Cadastre um lead ou conecte o fluxo do n8n para começar a receber contatos.' }));
  }
  const tr = (l) => {
    const row = h('tr', { class: 'clickable', tabindex: '0' },
      h('td', {}, h('span', { class: 'cell-name', text: l.nome }), h('span', { class: 'sub', text: l.email })),
      compact ? null : h('td', { class: 'hide-sm', text: l.empresa || '—' }),
      h('td', {}, statusPill(l.status)),
      h('td', { class: 'hide-sm', text: ORIGENS[l.origem] ?? l.origem }),
      h('td', {}, scoreCell(l.score)),
      compact ? null : h('td', { class: 'hide-sm', text: l.responsavel?.nome ?? 'Fila' }),
      h('td', { class: 'hide-sm num', text: fmtDate(l.createdAt) }));
    const open = () => onOpen?.(l);
    row.addEventListener('click', open);
    row.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    return row;
  };
  return h('div', { class: 'table-wrap' }, h('table', {},
    h('thead', {}, h('tr', {},
      h('th', { text: 'Lead' }), compact ? null : h('th', { class: 'hide-sm', text: 'Empresa' }), h('th', { text: 'Etapa' }),
      h('th', { class: 'hide-sm', text: 'Origem' }), h('th', { text: 'Score' }),
      compact ? null : h('th', { class: 'hide-sm', text: 'Responsável' }), h('th', { class: 'hide-sm', text: 'Entrada' }))),
    h('tbody', {}, rows.map(tr))));
}

function dialog(title, body, actions) {
  const dlg = h('dialog', { 'aria-label': title });
  const close = h('button', { class: 'btn ghost small', type: 'button', 'aria-label': 'Fechar' }, icon('x'));
  close.addEventListener('click', () => dlg.close());
  dlg.append(h('div', { class: 'dlg-head' }, h('h2', { text: title }), close), body, actions);
  dlg.addEventListener('close', () => dlg.remove());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  document.body.append(dlg);
  dlg.showModal();
  return dlg;
}

const ORIGIN_OPTIONS = Object.entries(ORIGENS).filter(([k]) => k !== 'webhook');

export function leadFormDialog({ lead, onSaved }) {
  const editing = Boolean(lead);
  const form = h('form', { class: 'dlg-body', novalidate: true },
    h('div', { class: 'form-alert', role: 'alert' }),
    h('div', { class: 'form-grid' },
      field({ label: 'Nome', name: 'nome', value: lead?.nome, attrs: { maxlength: 100, required: true }, full: true }),
      field({ label: 'E-mail', name: 'email', type: 'email', value: lead?.email, attrs: { maxlength: 254, required: true } }),
      field({ label: 'Telefone', name: 'telefone', type: 'tel', value: lead?.telefone, mask: maskPhone, attrs: { required: true, placeholder: '(11) 98765-4321' } }),
      field({ label: 'CPF', name: 'cpf', value: lead?.cpf, mask: maskCpf, hint: 'Obrigatório para converter o lead.', attrs: { inputmode: 'numeric', placeholder: '000.000.000-00' } }),
      field({ label: 'Empresa', name: 'empresa', value: lead?.empresa, attrs: { maxlength: 120 } }),
      editing && lead.origem === 'webhook' ? null : field({ label: 'Origem', name: 'origem', value: lead?.origem ?? 'manual', options: ORIGIN_OPTIONS }),
      field({ label: 'Observações', name: 'observacoes', type: 'textarea', value: lead?.observacoes, attrs: { maxlength: 2000 }, full: true })),
    editing ? null : h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'consentimento' }),
      h('span', { text: 'O lead autorizou o contato e o armazenamento dos dados (LGPD).' })));
  const save = h('button', { class: 'btn primary', type: 'button', text: editing ? 'Salvar alterações' : 'Cadastrar lead' });
  const cancel = h('button', { class: 'btn', type: 'button', text: 'Cancelar' });
  const dlg = dialog(editing ? 'Editar lead' : 'Novo lead', form, h('div', { class: 'dlg-foot' }, cancel, save));
  cancel.addEventListener('click', () => dlg.close());
  const submit = async () => {
    const data = formData(form);
    const alertEl = form.querySelector('.form-alert');
    showErrors(form, {}, alertEl);
    save.disabled = true;
    try {
      const res = editing ? await patch(`/api/leads/${lead.id}`, data) : await post('/api/leads', data);
      toast(editing ? 'Lead atualizado.' : 'Lead cadastrado.');
      dlg.close();
      onSaved?.(res.lead);
    } catch (err) {
      if (err instanceof ApiError) {
        showErrors(form, err.fields, alertEl);
        if (!Object.keys(err.fields).length) alertEl.textContent = err.message;
      }
    } finally {
      save.disabled = false;
    }
  };
  save.addEventListener('click', submit);
  form.addEventListener('submit', (e) => { e.preventDefault(); submit(); });
}

export async function leadDetailDialog(id, { user, onChange }) {
  let data;
  try {
    data = await get(`/api/leads/${encodeURIComponent(id)}`);
  } catch (err) {
    toast(err.message, 'error');
    return;
  }
  const { lead, history, transicoes } = data;
  const dd = (label, value) => [h('dt', { text: label }), h('dd', { text: value || '—' })];
  const body = h('div', { class: 'dlg-body' },
    h('div', { class: 'transitions' }, statusPill(lead.status), scoreCell(lead.score)),
    h('dl', { class: 'detail-grid' },
      h('div', {}, ...dd('E-mail', lead.email)), h('div', {}, ...dd('Telefone', lead.telefone)),
      h('div', {}, ...dd('CPF', lead.cpf)), h('div', {}, ...dd('Empresa', lead.empresa)),
      h('div', {}, ...dd('Origem', ORIGENS[lead.origem])), h('div', {}, ...dd('Responsável', lead.responsavel?.nome ?? 'Fila (sem responsável)')),
      lead.motivoPerda ? h('div', {}, ...dd('Motivo da perda', lead.motivoPerda)) : null,
      lead.observacoes ? h('div', { style: { gridColumn: '1 / -1' } }, ...dd('Observações', lead.observacoes)) : null),
    h('div', {}, h('h3', { text: 'Histórico' }),
      h('ol', { class: 'timeline' }, history.map((ev) => h('li', { style: { '--sw': STATUS[ev.para]?.color } },
        h('span', { text: ev.de ? `${STATUS[ev.de]?.label} para ${STATUS[ev.para]?.label}` : 'Entrada no funil' }),
        ev.por ? h('span', { class: 'muted', text: `por ${ev.por}` }) : null,
        h('time', { datetime: ev.em, text: fmtDateTime(ev.em) }))))));

  const foot = h('div', { class: 'dlg-foot' });
  const dlg = dialog(lead.nome, body, foot);
  const done = (msg) => { toast(msg); dlg.close(); onChange?.(); };

  if (transicoes.length) {
    const moves = h('div', { class: 'transitions' });
    for (const st of transicoes) {
      const label = st === 'novo' ? 'Reabrir lead' : st === 'perdido' ? 'Marcar como perdido' : `Mover para ${STATUS[st].label}`;
      const b = h('button', { class: `btn small ${st === 'perdido' ? 'danger' : st === 'novo' ? '' : 'primary'}`, type: 'button', text: label });
      b.addEventListener('click', async () => {
        const payload = { status: st };
        if (st === 'perdido') {
          const motivo = window.prompt('Qual o motivo da perda?');
          if (!motivo) return;
          payload.motivoPerda = motivo;
        }
        try {
          await patch(`/api/leads/${lead.id}`, payload);
          done(st === 'perdido' ? 'Lead marcado como perdido.' : `Lead movido para ${STATUS[st].label}.`);
        } catch (err) {
          toast(Object.values(err.fields ?? {})[0] ?? err.message, 'error');
        }
      });
      moves.append(b);
    }
    body.append(h('div', {}, h('h3', { text: 'Próxima etapa' }), moves));
  }
  if (lead.status !== 'convertido') {
    const edit = h('button', { class: 'btn', type: 'button', text: 'Editar dados' });
    edit.addEventListener('click', () => { dlg.close(); leadFormDialog({ lead, onSaved: onChange }); });
    foot.append(edit);
  }
  if (user.role === 'admin') {
    const rm = h('button', { class: 'btn danger', type: 'button' }, icon('trash'), 'Excluir');
    rm.addEventListener('click', async () => {
      if (!window.confirm(`Excluir o lead ${lead.nome}? Essa ação não pode ser desfeita.`)) return;
      try { await del(`/api/leads/${lead.id}`); done('Lead excluído.'); } catch (err) { toast(err.message, 'error'); }
    });
    foot.prepend(rm);
  }
}

export function leadsView({ user, setHeader }) {
  setHeader('Leads', 'Busque, filtre e acompanhe cada contato do funil.');
  const state = { q: '', status: '', origem: '', sort: 'recentes', page: 1 };
  const listBox = h('div', {}, h('div', { class: 'loading' }, h('div', { class: 'spinner' })));
  const pager = h('div', { class: 'pager' });

  const search = h('input', { class: 'input', type: 'search', placeholder: 'Buscar por nome, e-mail ou empresa', 'aria-label': 'Buscar leads', maxlength: 100 });
  const sel = (name, opts) => {
    const el = h('select', { class: 'input', 'aria-label': name }, opts.map(([v, l]) => h('option', { value: v, text: l })));
    return el;
  };
  const stSel = sel('Etapa', [['', 'Todas as etapas'], ...Object.entries(STATUS).map(([k, v]) => [k, v.label])]);
  const orSel = sel('Origem', [['', 'Todas as origens'], ...Object.entries(ORIGENS)]);
  const sortSel = sel('Ordenar', [['recentes', 'Mais recentes'], ['antigos', 'Mais antigos'], ['score', 'Maior score'], ['nome', 'Nome (A–Z)']]);
  const newBtn = h('button', { class: 'btn primary', type: 'button' }, icon('plus'), 'Novo lead');
  const exportBtn = h('a', { class: 'btn', href: '/api/leads/export.csv', download: '' }, icon('download'), 'Exportar CSV');

  const params = () => {
    const p = new URLSearchParams({ page: state.page, pageSize: 12, sort: state.sort });
    if (state.q) p.set('q', state.q);
    if (state.status) p.set('status', state.status);
    if (state.origem) p.set('origem', state.origem);
    return p;
  };

  async function load() {
    try {
      const res = await get(`/api/leads?${params()}`);
      listBox.replaceChildren(leadTable(res.data, { onOpen: (l) => leadDetailDialog(l.id, { user, onChange: load }) }));
      const prev = h('button', { class: 'btn small', type: 'button', text: 'Anterior', disabled: state.page <= 1 });
      const next = h('button', { class: 'btn small', type: 'button', text: 'Próxima', disabled: state.page >= res.pages });
      prev.addEventListener('click', () => { state.page--; load(); });
      next.addEventListener('click', () => { state.page++; load(); });
      pager.replaceChildren(h('span', { text: `${fmtNum(res.total)} ${res.total === 1 ? 'lead' : 'leads'} · página ${res.page} de ${res.pages}` }), h('div', { class: 'btns' }, prev, next));
      const ex = new URLSearchParams(params()); ex.delete('page'); ex.delete('pageSize'); ex.delete('sort');
      exportBtn.href = `/api/leads/export.csv?${ex}`;
    } catch (err) {
      listBox.replaceChildren(h('div', { class: 'empty' }, h('strong', { text: 'Não foi possível carregar os leads' }), h('span', { text: err.message })));
    }
  }

  let t;
  search.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { state.q = search.value.trim(); state.page = 1; load(); }, 250); });
  stSel.addEventListener('change', () => { state.status = stSel.value; state.page = 1; load(); });
  orSel.addEventListener('change', () => { state.origem = orSel.value; state.page = 1; load(); });
  sortSel.addEventListener('change', () => { state.sort = sortSel.value; load(); });
  newBtn.addEventListener('click', () => leadFormDialog({ onSaved: load }));

  load();
  return h('section', { class: 'panel' },
    h('div', { class: 'toolbar' }, h('div', { class: 'search' }, icon('search'), search), stSel, orSel, sortSel, exportBtn, newBtn),
    listBox, pager);
}
