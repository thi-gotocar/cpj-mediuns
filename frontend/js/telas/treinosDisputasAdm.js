// Competições, o lado do root (parte Competições do Cadastro de treinos): criar, publicar ou recusar os desafios das pessoas, acompanhar o placar e excluir.
// Não se edita: mudar o que conta ou as datas mudaria o que as pessoas aceitaram mostrar.

import { estado, avisar, acaoTreinos } from '../estado.js';
import { toast, hoje } from '../util.js';
import { MAX_DISPUTAS } from '/shared/treinoDisputa.js';
import { cabeca, formDisputa, placar } from './treinosDisputa.js';
import { bloco as fotosDoDia } from './treinosDisputaFotos.js';

const form = formDisputa({ pre: 'ds', id: 'f-ta-dis', act: 'tadsop', cancelar: 'tadsnova' });
const dp = { tirar: null };
export function limpar() { dp.tirar = null; form.fechar(); }
export const aguardando = () => (estado.diario?.disputas || []).filter((D) => D.situacao === 'aguardando').length;

export function corpo() {
  const T = estado.diario?.disputas || [], espera = T.filter((D) => D.situacao === 'aguardando'), L = T.filter((D) => D.situacao !== 'aguardando'), abertas = L.filter((D) => D.fim >= hoje()).length;
  const no = !!estado.diario?.desafios;
  return `<div class="card adm ervas-pub"><label class="of-sw"><input type="checkbox" role="switch" data-act="tadsvis" ${no ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><b>Visível para todos</b></label>
    <p class="muted" style="margin:0;font-size:.85rem">${no ? 'Quem vê os Treinos vê as competições, pode entrar e criar desafios.' : 'Desligado: só você vê. Dá para deixar competições prontas e ligar quando quiser começar.'}</p></div>
  <div class="card di-gl"><h2>Competições</h2>
    <p class="muted di-ac-nota">Só entra quem quiser. De quem entra, você vê o nome, o número da competição e as fotos que a pessoa mandar, e mais nada do Diário.</p>
    ${espera.map((D) => `<div class="tn-ds">${cabeca(D)}<p class="tn-pd-novo di-ac-nota">Esperando você publicar</p><div class="di-gl-bts"><button type="button" class="btn primary" data-act="tadspub" data-id="${D.id}" data-v="1">Publicar</button><button type="button" class="btn" data-act="tadspub" data-id="${D.id}" data-v="">Recusar</button></div></div>`).join('')}
    ${form.aberto() ? form.html(`${no ? 'Aparece na hora para quem vê os Treinos.' : 'Fica só para você até ligar Visível para todos.'} Depois de criada, não dá para mudar: as pessoas aceitam mostrar exatamente este número.`, 'Criar') : abertas < MAX_DISPUTAS ? '<button type="button" class="btn primary" data-act="tadsnova" data-v="1">Nova competição</button>' : `<p class="muted di-ac-nota">Cabem até ${MAX_DISPUTAS} abertas ao mesmo tempo.</p>`}
    ${L.map((D) => `<div class="tn-ds">${cabeca(D)}${D.n ? placar(D, undefined, true) + fotosDoDia(D, true) : ''}
      ${dp.tirar === D.id ? `<p class="di-aviso">Excluir a competição, o placar e as fotos? Não dá para desfazer. Os treinos de cada um continuam no Diário.</p><div class="di-gl-bts"><button type="button" class="btn danger" data-act="tadstirar" data-id="${D.id}" data-v="sim">Excluir</button><button type="button" class="btn" data-act="tadstirar" data-id="">Voltar</button></div>` : `<button type="button" class="btn link small di-gl-parar" data-act="tadstirar" data-id="${D.id}">Excluir</button>`}</div>`).join('') || (form.aberto() || espera.length ? '' : '<p class="muted di-ac-vazio">Nenhuma competição ainda.</p>')}
    ${L.length ? '<p class="muted di-ac-nota">A que termina fica aqui por 30 dias.</p>' : ''}</div>`;
}
export const { digitando } = form;
export async function enviar() {
  const dados = form.dados();
  if (!dados) return;
  document.activeElement?.blur();
  if (await acaoTreinos('criarDisputa', { dados })) { limpar(); toast('Competição criada.'); avisar(); }
}
let ocupado = false;
export const cliques = {
  tadsnova(el) { if (el.dataset.v) form.abrir(); else form.fechar(); avisar(); },
  tadsop(el) { form.opcao(el); avisar(); },
  async tadspub(el) {
    if (ocupado) return;
    ocupado = true;
    try { if (await acaoTreinos('publicarDisputa', { id: el.dataset.id, publicar: !!el.dataset.v })) toast(el.dataset.v ? 'Desafio publicado.' : 'Desafio recusado.'); } finally { ocupado = false; }
    avisar();
  },
  async tadstirar(el) {
    if (el.dataset.v !== 'sim') { dp.tirar = el.dataset.id || null; avisar(); return; }
    if (ocupado) return;
    ocupado = true;
    try { if (await acaoTreinos('excluirDisputa', { id: el.dataset.id })) { dp.tirar = null; toast('Competição excluída.'); } } finally { ocupado = false; }
    avisar();
  },
};
export const mudancas = {
  async tadsvis(el) { if (await acaoTreinos('desafios', { publicada: el.checked })) toast(el.checked ? 'Desafios visíveis para todos.' : 'Desafios: só o root vê.'); else el.checked = !el.checked; },
};
