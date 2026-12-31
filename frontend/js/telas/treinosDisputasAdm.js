// Competições, o lado do root (parte Competições do Cadastro de treinos): criar, acompanhar o placar e excluir.
// Não se edita: mudar o que conta ou as datas mudaria o que as pessoas aceitaram mostrar.

import { estado, avisar, acaoTreinos } from '../estado.js';
import { esc, toast, hoje } from '../util.js';
import { maisDias } from './diarioComum.js';
import { MAX_DISPUTAS, MAX_NOME_DISPUTA, TIPOS_DISPUTA, faltaNaDisputa, nomeTipo, textoPrazo } from '/shared/treinoDisputa.js';
import { gente, periodo, placar } from './treinosDisputa.js';

const nova = () => ({ nome: '', tp: '', ini: hoje(), fim: maisDias(hoje(), 29) });
const dp = { form: null, tirar: null };
export function limpar() { Object.assign(dp, { form: null, tirar: null }); }

function formulario() {
  const F = dp.form;
  return `<form id="f-ta-dis" class="di-gl-form">
    <label class="field">Nome<input type="text" id="ta-dsn" data-diario="dsnome" maxlength="${MAX_NOME_DISPUTA}" value="${esc(F.nome)}" placeholder="Ex.: Corrida de janeiro" autocomplete="off"></label>
    <p class="di-rot">O que conta</p><div class="di-chips" role="group" aria-label="O que conta">${TIPOS_DISPUTA.map(([k, t]) => `<button type="button" class="di-chip" data-act="tadstp" data-v="${k}" aria-pressed="${F.tp === k}">${t}</button>`).join('')}</div>
    <div class="ta-ds-d"><label class="field">Começa<input type="date" id="ta-dsi" data-diario="dsini" value="${esc(F.ini)}"></label><label class="field">Termina<input type="date" id="ta-dsf" data-diario="dsfim" value="${esc(F.fim)}"></label></div>
    <p class="muted di-ac-nota">Aparece na hora para quem vê os Treinos. Depois de criada, não dá para mudar: as pessoas aceitam mostrar exatamente este número.</p>
    <div class="di-gl-bts"><button class="btn primary">Criar</button><button type="button" class="btn" data-act="tadsnova" data-v="">Cancelar</button></div></form>`;
}
export function corpo() {
  const L = estado.diario?.disputas || [], abertas = L.filter((D) => D.fim >= hoje()).length;
  return `<div class="card di-gl"><h2>Competições</h2>
    <p class="muted di-ac-nota">Só entra quem quiser. De quem entra, você vê o nome e o número da competição, e mais nada do Diário.</p>
    ${dp.form ? formulario() : abertas < MAX_DISPUTAS ? '<button type="button" class="btn primary" data-act="tadsnova" data-v="1">Nova competição</button>' : `<p class="muted di-ac-nota">Cabem até ${MAX_DISPUTAS} abertas ao mesmo tempo.</p>`}
    ${L.map((D) => `<div class="tn-ds"><p class="sd-n"><b>${esc(D.nome)}</b><small class="muted">${nomeTipo(D.tp)} · ${periodo(D)} · ${textoPrazo(D, hoje())} · ${gente(D.n)}</small></p>${D.n ? placar(D, undefined, true) : ''}
      ${dp.tirar === D.id ? `<p class="di-aviso">Excluir a competição e o placar? Não dá para desfazer. Os treinos de cada um continuam no Diário.</p><div class="di-gl-bts"><button type="button" class="btn danger" data-act="tadstirar" data-id="${D.id}" data-v="sim">Excluir</button><button type="button" class="btn" data-act="tadstirar" data-id="">Voltar</button></div>` : `<button type="button" class="btn link small di-gl-parar" data-act="tadstirar" data-id="${D.id}">Excluir</button>`}</div>`).join('') || (dp.form ? '' : '<p class="muted di-ac-vazio">Nenhuma competição ainda.</p>')}
    ${L.length ? '<p class="muted di-ac-nota">A que termina fica aqui por 30 dias.</p>' : ''}</div>`;
}
export function digitando(t) { if (dp.form) dp.form[t.dataset.diario.slice(2)] = t.value; }
export async function enviar() {
  const falta = faltaNaDisputa(dp.form, hoje());
  if (falta) { toast(falta); return; }
  document.activeElement?.blur();
  if (await acaoTreinos('criarDisputa', { dados: dp.form })) { limpar(); toast('Competição criada.'); avisar(); }
}
let ocupado = false;
export const cliques = {
  tadsnova(el) { dp.form = el.dataset.v ? nova() : null; avisar(); },
  tadstp(el) { if (dp.form) dp.form.tp = el.dataset.v; avisar(); },
  async tadstirar(el) {
    if (el.dataset.v !== 'sim') { dp.tirar = el.dataset.id || null; avisar(); return; }
    if (ocupado) return;
    ocupado = true;
    try { if (await acaoTreinos('excluirDisputa', { id: el.dataset.id })) { dp.tirar = null; toast('Competição excluída.'); } } finally { ocupado = false; }
    avisar();
  },
};
