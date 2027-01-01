// Os blocos da sub-aba Treinos abrem minimizados: título, uma linha de resumo e o conteúdo só quando aberto (fechado, nem é montado).
// A ficha é a exceção: é o treino que a pessoa escolheu, então já vem aberta.
// O que está aberto vale até sair da aba; trocar de dia não fecha.

import { avisar } from '../estado.js';

const abertos = new Set(['ficha']);
export const aberto = (k) => abertos.has(k);
export const abrir = (k) => { abertos.add(k); };
export const fecharTodos = () => { abertos.clear(); abertos.add('ficha'); };
export const cabecalho = (act, k, tit, sub, ab) => `<button type="button" class="sd-lin tn-pr" data-act="${act}" data-v="${k}" aria-expanded="${ab}"><span class="sd-n"><b>${tit}</b><small class="muted">${sub}</small></span><span class="sd-ed" aria-hidden="true">${ab ? '▴' : '▾'}</span></button>`;
// dentro: função que monta o conteúdo.
export const bloco = (k, tit, sub, dentro, classe = '') => `<div class="card di-gl ${classe}" id="tn-b-${k}">${cabecalho('tnbloquinho', k, tit, sub, aberto(k))}${aberto(k) ? dentro() : ''}</div>`;
export const cliques = {
  tnbloquinho(el) { const { v } = el.dataset; if (!abertos.delete(v)) abertos.add(v); avisar(); },
};
