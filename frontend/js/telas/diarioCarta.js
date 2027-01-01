// Diário: a Carta do dia (3 cartas viradas; a escolhida fica guardada no aparelho até o dia seguinte).

import { avisar, publicarCartas } from '../estado.js';
import { token } from '../auth.js';
import { esc, toast, hoje } from '../util.js';
import { cartaDe, tirarCarta, baralhoDe, TODAS_AS_CARTAS, CARTAS_POR_TIRAGEM, CARTAS_TITULO, CARTAS_ORIXA } from '/shared/cartas.js';
import { LINHA_LABEL } from '/shared/regras.js';
import { arteDaCarta, versoDaCarta } from './cartasArte.js';
import { ui, ehGira, linhaDoDia } from './diarioComum.js';

// A carta tirada fica só neste aparelho e só vale no dia (não vai para o servidor). Guardada com o fim do token, para
// não passar para quem entrar depois no mesmo aparelho.
const CHAVE_CARTA = 'cpj.carta';

let cartaMem = null;

const fimToken = () => String(token() || '').slice(-16);

function cartaDeHoje() {
  let v = cartaMem;
  try { v = JSON.parse(localStorage.getItem(CHAVE_CARTA) || 'null') || cartaMem; } catch { /* fica na memória */ }
  return v && v.t === fimToken() && v.data === hoje() ? v.carta : null;
}

function guardarCarta(carta) {
  cartaMem = { t: fimToken(), data: hoje(), carta };
  try { localStorage.setItem(CHAVE_CARTA, JSON.stringify(cartaMem)); } catch { /* fica na memória */ }
}

// Baralho de hoje: na gira, o da linha; fora dela, todas as linhas misturadas.
const baralhoDeHoje = () => (ehGira(hoje()) ? baralhoDe(linhaDoDia(hoje())) : TODAS_AS_CARTAS);

// Carta do dia, uma linha das Mensagens do dia (diario.js): com a Carta no ar (ou para o root). Sem carta, 3 viradas para
// a pessoa escolher; com carta, a mensagem.
export const veCarta = (D) => !!(D.cartas || D.root);
export const resumoCarta = () => (cartaDe(cartaDeHoje()) ? 'Sua mensagem de hoje' : 'Escolha uma carta');
export function corpoCarta(D) {
  const chave = D.root ? `<label class="of-sw"><input type="checkbox" role="switch" data-act="dicartas" ${D.cartas ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><b>Carta do dia visível para todos</b></label>
    ${D.cartas ? '' : '<p class="muted" style="margin:0;font-size:.85rem">Desligado: só o root vê a Carta do dia.</p>'}` : '';
  const C = cartaDe(cartaDeHoje());
  let corpo;
  if (C) {
    const orixa = CARTAS_ORIXA[C.linha];
    const titulo = CARTAS_TITULO[C.linha] || `Mensagem da linha de ${LINHA_LABEL[C.linha] || C.linha}`;
    const sub = orixa ? `<p class="di-carta-sub">${esc(orixa.trono)}</p>` : '';
    const cls = `di-carta-aberta${orixa ? ' di-carta-orixa' : ''}${ui.cartaVirou ? ' vira' : ''}`;
    const attr = orixa ? ` data-orixa="${esc(C.linha)}"` : '';
    corpo = `<div class="${cls}"${attr}>${arteDaCarta(C.linha)}<p class="di-carta-l">${esc(titulo)}</p>${sub}
      <p class="di-carta-t">${esc(C.texto)}</p></div>`;
  } else {
    const b = baralhoDeHoje();
    const de = LINHA_LABEL[b] ? ` da linha de ${esc(LINHA_LABEL[b])}` : '';
    corpo = `<p class="muted di-carta-p">Concentre-se, faça uma prece e escolha uma carta${de}.</p>
      <div class="di-cartas">${Array.from({ length: CARTAS_POR_TIRAGEM }, (_, i) => `<button type="button" class="di-carta" data-act="dicarta" aria-label="Escolher a carta ${i + 1}">${versoDaCarta()}</button>`).join('')}</div>`;
  }
  return `<div class="di-carta-card">${corpo}${chave}</div>`;
}

export const cliquesCarta = {
  // Carta do dia: tira uma carta do baralho de hoje, uma vez por dia.
  dicarta() {
    if (cartaDe(cartaDeHoje())) return;
    guardarCarta(tirarCarta(baralhoDeHoje()));
    ui.cartaVirou = true;
    avisar();
    ui.cartaVirou = false;
  },
};

export const mudancasCarta = {
  async dicartas(t) {
    if (await publicarCartas(t.checked)) toast(t.checked ? 'Carta do dia visível para todos.' : 'Carta do dia: só o root vê.');
    else t.checked = !t.checked;
  },
};
