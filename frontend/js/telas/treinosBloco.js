// A seção aberta da sub-aba Treinos: os botões embaixo do calendário escolhem, e só ela aparece (e só ela é montada).
// Tocar no botão da que está aberta fecha. Vale até sair da aba; trocar de dia não fecha.

import { avisar } from '../estado.js';

// sec: 'musc', 'corrida', 'caminhada', 'progresso', 'desafios', '' (nenhuma) ou null (ainda não escolhida); parte: a aberta no Meu progresso.
let sec = null, parte = 'medidas';
export const secao = () => sec;
export const abrir = (k) => { sec = k; };
export const comecar = (qual) => { sec ??= qual(); };
export const recomecar = () => { sec = null; parte = 'medidas'; };
export const parteAberta = () => parte;
export const cartao = (tit, dentro, classe = '') => `<div class="card di-gl ${classe}"><h2>${tit}</h2>${dentro}</div>`;
export const cliques = {
  tnparte(el) { parte = el.dataset.v; avisar(); },
};
