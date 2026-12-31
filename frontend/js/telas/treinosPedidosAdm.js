// Pedidos de treino, o lado do root (parte Pedidos do Cadastro de treinos): ler, montar o treino e enviar. A pessoa decide se usa.
// Vem com o diário (estado.diario.pedidos). Os rascunhos ficam só na tela, por pedido.

import { estado, avisar, acaoPedidoTreino } from '../estado.js';
import { esc, toast, dDM } from '../util.js';
import { CATALOGO_VAZIO, MAX_TEXTO_FICHA, prontosPorBloco, treinoPronto, fichaTexto, lerFicha } from '/shared/treino.js';
import { MAX_RECADO, SITUACOES, resumoPedido } from '/shared/treinoPedido.js';
import { botaoAviso } from './treinosAviso.js';

// id: pedido aberto; rasc: { [id]: { txt, recado } }; erros: linhas que não deu para ler.
const pe = { id: null, rasc: {}, erros: [] };
const cat = () => estado.diario?.catalogo || CATALOGO_VAZIO;
const todos = () => estado.diario?.pedidos || [];
export const novos = () => todos().filter((x) => x.situacao === 'novo').length;
export function limpar() { Object.assign(pe, { id: null, rasc: {}, erros: [] }); }
const rascunho = (P) => (pe.rasc[P.id] ||= { txt: fichaTexto(P.resposta?.ficha), recado: P.resposta?.recado || '' });

function atender(P) {
  const d = P.dados, R = rascunho(P), B = prontosPorBloco(cat());
  return `<div class="sd-tr-corpo">${d.dor ? `<p class="di-aviso">Dor ou lesão: ${esc(d.dor)}</p>` : ''}${d.obs ? `<p class="di-ac-nota"><b>Observação:</b> ${esc(d.obs)}</p>` : ''}
    ${P.situacao === 'novo' ? '<button type="button" class="btn small di-mais" data-act="tapdand">Avisar que estou montando</button>' : P.situacao === 'enviado' ? '<p class="muted di-ac-nota">Já enviado: a pessoa ainda não decidiu. Dá para corrigir e enviar de novo.</p>' : ''}
    <form id="f-ta-ped" class="di-gl-form">
      ${B.length ? `<label class="field">Incluir um modelo<select id="ta-pdm" data-act="tapdmodelo"><option value="">Escolha…</option>${B.map((b) => `<optgroup label="${esc(b.n || 'Sem bloco')}">${b.treinos.length > 1 ? `<option value="b:${b.id}">Todos os ${b.treinos.length} treinos</option>` : ''}${b.treinos.map((t) => `<option value="t:${t.id}">${esc(t.nome)}</option>`).join('')}</optgroup>`).join('')}</select></label>` : ''}
      <label class="field di-txt"><span>Treino <span class="muted">(dá para mudar o modelo ou escrever do zero)</span></span><textarea id="ta-pdt" data-diario="pdtxt" rows="${R.txt ? 14 : 5}" maxlength="${MAX_TEXTO_FICHA}" spellcheck="false" placeholder="# Treino A&#10;&gt; Comece com pouco peso&#10;Leg Press 45 | 3x12 | 60s">${esc(R.txt)}</textarea></label>
      ${pe.erros.length ? `<div class="di-aviso" role="alert">${pe.erros.slice(0, 5).map((e) => `<div>${esc(e)}</div>`).join('')}${pe.erros.length > 5 ? `<div>E mais ${pe.erros.length - 5}.</div>` : ''}</div>` : ''}
      <label class="field di-txt"><span>Recado <span class="muted">(opcional; sem treino, vai só ele)</span></span><textarea id="ta-pdr" data-diario="pdrecado" rows="3" maxlength="${MAX_RECADO}" placeholder="Ex.: faça A e B alternados, três vezes na semana">${esc(R.recado)}</textarea></label>
      <button class="btn primary">${P.situacao === 'enviado' ? 'Enviar de novo' : 'Enviar'}</button></form></div>`;
}
export function corpo() {
  const L = todos(), abertos = L.filter((x) => x.situacao !== 'concluido'), fim = L.filter((x) => x.situacao === 'concluido');
  const linha = (P) => { const ab = pe.id === P.id; return `<div class="sd-tr${ab ? ' aberto' : ''}"><button type="button" class="sd-lin" data-act="tapdabrir" data-v="${P.id}" aria-expanded="${ab}"><span class="sd-n">${esc(P.nome)}<small class="muted">${esc(resumoPedido(P.dados))}<br><span class="${P.situacao === 'novo' ? 'tn-pd-novo' : ''}">${SITUACOES[P.situacao]} · pedido em ${dDM(P.criadoEm.slice(0, 10))}</span></small></span><span class="sd-ed" aria-hidden="true">${ab ? '▴' : '▾'}</span></button>${ab ? atender(P) : ''}</div>`; };
  return `<div class="card di-gl"><div class="grp-h"><h2>Pedidos de treino</h2>${abertos.length ? `<span class="count">${abertos.length}</span>` : ''}</div>
    <p class="muted di-ac-nota">Você vê só o que a pessoa escreveu no pedido. O treino chega no app, e ela decide se usa.</p>
    ${botaoAviso(true)}
    ${abertos.map(linha).join('') || '<p class="muted di-ac-vazio">Nenhum pedido esperando.</p>'}
    ${fim.length ? `<details class="di-ac-nota"><summary>Últimos concluídos (${fim.length})</summary><ul class="sd-l">${fim.map((P) => `<li><span class="sd-n">${esc(P.nome)}<small class="muted">${esc(resumoPedido(P.dados))} · ${P.fim === 'usou' ? 'está usando' : 'não usou o treino'}</small></span></li>`).join('')}</ul></details>` : ''}</div>`;
}

export function digitando(t) { const R = pe.rasc[pe.id]; if (R) R[t.dataset.diario.slice(2)] = t.value; }
export async function enviar() {
  const P = todos().find((x) => x.id === pe.id);
  if (!P) return;
  const R = rascunho(P), { ficha, erros } = R.txt.trim() ? lerFicha(R.txt) : { ficha: null, erros: [] };
  pe.erros = erros;
  if (erros.length) { avisar(); toast('Confira as linhas indicadas.'); return; }
  if (!ficha && !R.recado.trim()) { toast('Monte o treino ou escreva um recado.'); return; }
  document.activeElement?.blur();
  if (await acaoPedidoTreino('atenderPedido', { id: P.id, resposta: { recado: R.recado, ...(ficha ? { ficha } : {}) } })) { limpar(); toast(`Enviado para ${P.nome}.`); avisar(); }
}
export const cliques = {
  tapdabrir(el) { pe.id = pe.id === el.dataset.v ? null : el.dataset.v; pe.erros = []; avisar(); },
  async tapdand() { if (await acaoPedidoTreino('atenderPedido', { id: pe.id })) toast('A pessoa vê que você está montando.'); },
};
export const mudancas = {
  tapdmodelo(el) {
    const [k, id] = [el.value.slice(0, 1), el.value.slice(2)], C = cat(), R = pe.rasc[pe.id];
    const L = k === 'b' ? C.treinos.filter((t) => (t.b || '') === id) : C.treinos.filter((t) => t.id === id);
    if (!L.length || !R) return;
    R.txt = [R.txt.trim(), fichaTexto({ treinos: L.map((t) => treinoPronto(C, t)) })].filter(Boolean).join('\n\n') + '\n';
    pe.erros = [];
    avisar();
  },
};
