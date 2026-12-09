// Eventos (oferendas): oferenda com uma linha por pessoa — listas (grupos), incluir pessoas, combo e barras.

import { PAGAMENTO, ENTREGA, ROTULO_MEDIUM, medConferido, GRUPOS_CORRENTE, opcoesGruposOferenda, gruposMarcados, gruposParaEnviar, faixaPct } from '/shared/oferendas.js';
import { estado, pessoasOrd, acaoOferendas, avisar } from '../estado.js';
import { esc, toast } from '../util.js';
import { U } from './oferendaComum.js';
import { grupoOferendaLivres, optGrupoOferenda, achar } from './oferendasComum.js';

// Oferenda com uma linha por médium: a situação de cada um. O admin escolhe; a corrente só vê.
export const etqMed = (st) => `<span class="st-med ${st}">${ROTULO_MEDIUM[st] || st}</span>`;

const etqsMed = (m) => `<span class="of-med-etqs">${etqMed(m.pagamento)}${etqMed(m.entrega)}</span>`;

// Um combo para cada conferência: pagamento e entrega.
// 💰 pagamento e 📦 entrega, para diferenciar os dois combos de longe.
const ICONE_MED = { pagamento: '💰', entrega: '📦' };

const comboMed = (of, m, campo, opcoes, rotulo) => `<select class="sel-med ${m[campo]}" data-act="ofmedium" data-campo="${campo}" data-of="${of.id}" data-p="${m.pessoaId}" aria-label="${rotulo} de ${esc(m.nome)}">${opcoes.map(([k, l]) => `<option value="${k}" ${k === m[campo] ? 'selected' : ''}>${ICONE_MED[campo]} ${l}</option>`).join('')}</select>`;

// "Incluir novos cadastrados": de quais listas puxar (começa com os grupos da oferenda) e Confirmar.
// Grupos para escolher: "Médiuns" (a corrente toda) e os alunos por turma (quando a lista de alunos está carregada).
const opcoesGrupos = () => opcoesGruposOferenda(estado.alunos?.turmas, estado.alunos?.alunos);

export const chipsGrupos = (nome, act, marcados) => {
  const ops = opcoesGrupos();
  const m = gruposMarcados(marcados, ops);
  return ops.map(([k, l]) => `<label class="chip"><input type="checkbox" name="${nome}" data-act="${act}" value="${esc(k)}" ${m.includes(k) ? 'checked' : ''}> ${esc(l)}</label>`).join('');
};

function painelIncluir(of) {
  const marcados = U().incluirGrupos || of.grupos || GRUPOS_CORRENTE;
  return `<div class="of-grupos of-incluir"><span class="muted" style="font-size:.85rem;flex-basis:100%">De quais listas puxar quem ainda não está:</span>
    ${chipsGrupos('grupoinc', 'grupoinc', marcados)}
    <div class="row" style="flex-basis:100%"><button class="btn small primary" data-act="atualizarmed" data-id="${of.id}">Confirmar</button><button class="btn small" data-act="incluirmed" data-id="${of.id}">Cancelar</button></div></div>`;
}

// Admin: acrescenta na lista alguém do cadastro (corrente ou aluno) que ainda não está nela.
function formAddPessoa(of, ms) {
  const ja = new Set(ms.map((m) => m.pessoaId));
  const livres = pessoasOrd().filter((p) => !ja.has(p.id));
  const alunosLivres = (estado.alunos?.alunos || []).filter((a) => !ja.has('a:' + a.id));
  const grupoLivres = grupoOferendaLivres(ja);
  if (!livres.length && !alunosLivres.length && !grupoLivres.length) return '';
  return `<form class="of-por" data-form="addmedium" data-of="${of.id}" autocomplete="off">
    <select name="pessoa" aria-label="Pessoa do cadastro para adicionar na lista"><option value="">+ adicionar pessoa do cadastro…</option>
      ${livres.length ? `<optgroup label="Corrente">${livres.map((p) => `<option value="${p.id}">${esc(p.nome)}</option>`).join('')}</optgroup>` : ''}
      ${alunosLivres.length ? `<optgroup label="Alunos">${alunosLivres.map((a) => `<option value="a:${a.id}">${esc(a.nome)}</option>`).join('')}</optgroup>` : ''}${optGrupoOferenda(grupoLivres)}</select>
    <button class="btn small primary" type="submit">Adicionar</button></form>`;
}

export function blocoMediuns(of, admin) {
  const ms = of.mediuns || [];
  const doGrupo = new Set((estado.alunos?.grupoOferenda || []).map((a) => 'a:' + a.id));
  let h = `<div class="of-med"><div class="of-med-h"><b>Pessoas</b> <span class="muted">(${ms.length})</span>
    ${admin ? `<button class="btn link small" data-act="incluirmed" data-id="${of.id}" aria-expanded="${U().incluir === of.id}" title="Acrescenta quem foi cadastrado depois">↻ Incluir novos cadastrados</button>` : ''}</div>
    ${admin && U().incluir === of.id ? painelIncluir(of) : ''}
    ${admin ? formAddPessoa(of, ms) : ''}`;
  if (!ms.length) return h + `<p class="muted" style="margin:0;font-size:.88rem">Ninguém na lista.</p></div>`;
  // Um cartão por pessoa: o nome (e, para o admin, ✕ para tirar) e embaixo Pagamento e Entrega, na cor da situação.
  h += `<div class="of-med-lista">${ms.map((m) => `<div class="of-med-l ${medConferido(m) ? 'ok' : m.pagamento === 'pago' || m.entrega === 'entregue' ? 'meio' : 'pend'}"><span class="nm">${esc(m.nome)}${m.aluno ? ` <span class="tag of-aluno">${doGrupo.has(m.pessoaId) ? 'oferenda' : 'aluno'}</span>` : ''}</span>
    ${admin ? `${estado.confirm === 'om:' + of.id + ':' + m.pessoaId
        ? `<button class="btn small danger" data-act="delmedium" data-of="${of.id}" data-p="${m.pessoaId}">Tirar</button>`
        : `<button class="btn small lock-x" data-act="askdel" data-k="om:${of.id}:${m.pessoaId}" title="Tirar ${esc(m.nome)} desta lista" aria-label="Tirar ${esc(m.nome)} desta lista">✕</button>`}
      <span class="of-med-sts">${comboMed(of, m, 'pagamento', PAGAMENTO, 'Pagamento')}${comboMed(of, m, 'entrega', ENTREGA, 'Entrega')}</span>` : etqsMed(m)}</div>`).join('')}</div>`;
  return h + `</div>`;
}

// Lista por pessoa: quantos já pagaram / entregaram, em porcentagem.
export const pctMediuns = (of, campo, ok) => {
  const ms = of.mediuns || [];
  return ms.length ? Math.floor((ms.filter((m) => m[campo] === ok).length / ms.length) * 100) : 0;
};

// Lista por pessoa: Pagamento (pagos) e Entrega (entregues) em barra com a porcentagem; o 👁 mostra quem falta.
export function barrasMediuns(of) {
  const ms = of.mediuns || [];
  if (!ms.length) return '';
  const linha = (k, titulo, campo, ok, rotFalta) => {
    const n = ms.filter((m) => m[campo] === ok).length;
    const pct = pctMediuns(of, campo, ok);
    const faltam = ms.filter((m) => m[campo] !== ok);
    const aberto = U().olho === of.id + ':' + k && faltam.length;
    return `<div class="of-medp ${k} ${faixaPct(pct)}"><div class="of-pct-h"><span class="muted">${titulo}:</span> <b>${pct}%</b> <span class="muted">${n} de ${ms.length}</span>
        <button class="btn link small of-olho-bt" data-act="olhomed" data-k="${of.id}:${k}" aria-expanded="${!!aberto}" ${faltam.length ? '' : 'disabled'} aria-label="Ver ${rotFalta}" title="Ver ${rotFalta}">👁</button></div>
      <div class="of-pct-barra" role="img" aria-label="${titulo}: ${pct}%"><span style="width:${pct}%"></span></div>
      ${aberto ? `<p class="of-olho"><span class="muted">${rotFalta[0].toUpperCase() + rotFalta.slice(1)} (${faltam.length}):</span> ${faltam.map((m) => esc(m.nome)).join(', ')}</p>` : ''}</div>`;
  };
  return linha('pag', 'Pagamento', 'pagamento', 'pago', 'quem não pagou') + linha('ent', 'Entrega', 'entrega', 'entregue', 'entregas pendentes');
}

export const cliquesMediuns = {
  olhomed(el) { U().olho = U().olho === el.dataset.k ? null : el.dataset.k; avisar(); },
  async delmedium(el) {
    estado.confirm = null;
    const m = (achar(el.dataset.of).of?.mediuns || []).find((x) => x.pessoaId === el.dataset.p);
    if (await acaoOferendas('excluirMedium', { oferendaId: el.dataset.of, pessoaId: el.dataset.p })) toast(`${m?.nome || 'A pessoa'} saiu da lista desta oferenda.`);
  },
  incluirmed(el) { U().incluir = U().incluir === el.dataset.id ? null : el.dataset.id; U().incluirGrupos = null; avisar(); },
  async atualizarmed(el) {
    const grupos = gruposParaEnviar([...el.closest('.of-incluir').querySelectorAll('input[name=grupoinc]:checked')].map((x) => x.value));
    if (!grupos.length) { toast('Escolha pelo menos uma lista.'); return; }
    const antes = (achar(el.dataset.id).of?.mediuns || []).length;
    if (await acaoOferendas('atualizarMediuns', { id: el.dataset.id, grupos })) {
      U().incluir = null; U().incluirGrupos = null;
      const n = (achar(el.dataset.id).of?.mediuns || []).length - antes;
      toast(n ? `${n} pessoa${n > 1 ? 's' : ''} incluída${n > 1 ? 's' : ''}.` : 'Ninguém novo nessas listas.');
      avisar();
    }
  },
};

export const mudancasMediuns = {
  // "Uma linha para cada pessoa": mostra os grupos (sem redesenhar, para não perder o que foi digitado).
  pormedium(t) { U().novaPorMedium = t.checked; const g = document.getElementById('of-grupos'); if (g) g.hidden = !t.checked; },
  grupoof(t) { U().novaGrupos = [...t.form.querySelectorAll('input[name=grupo]:checked')].map((x) => x.value); },
  grupoinc(t) { U().incluirGrupos = [...t.closest('.of-incluir').querySelectorAll('input[name=grupoinc]:checked')].map((x) => x.value); },
  async ofmedium(t) {
    t.className = 'sel-med ' + t.value;
    if (!(await acaoOferendas('medium', { oferendaId: t.dataset.of, pessoaId: t.dataset.p, [t.dataset.campo]: t.value }))) avisar();
  },
};
