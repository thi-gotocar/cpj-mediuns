// Linha 🌊 Festa de Iemanjá da aba Geral. Fica fora do festaIemanja.js (o bloco inteiro, das abas Financeiro e Iemanjá)
// para a abertura do app não baixar aquele arquivo: o interruptor "Mostrar na aba Geral" começa desligado.

import { estado, carregarFesta } from '../estado.js';
import { esc } from '../util.js';
import { centavos, reais } from '/shared/ervas.js';

const R = (v) => reais(centavos(v));

// Aba Geral (com o interruptor ligado): uma linha no jeito das doações, só para quem está no cadastro e ainda deve
// (não gerou, gerou e não pagou, ou falta a diferença do sinal), com o botão que abre a fatura ou o link de pagar.
const GERAL_SIT = { sem: 'Você ainda não pagou', pendente: 'Cobrança gerada, falta pagar', diferenca: 'Falta pagar a diferença' };
export function cardFestaGeral() {
  if (estado.me?.consulente || estado.me?.grupoOferenda) return '';
  const F = estado.festa;
  if (F === null) { estado.festa = undefined; carregarFesta(false, true); return ''; }
  const M = F?.minha;
  if (!F || F.erro || F.desligado || !F.geral || !M || !GERAL_SIT[M.situacao]) return '';
  const fatura = (M.faturas || [])[0];
  const alvo = fatura ? { link: fatura.link, valor: fatura.valor } : M.situacao === 'diferenca' ? M.desconto : F.pagar;
  if (!alvo?.link) return '';
  return `<ul class="vt-lista vt-doa" aria-label="Festa de Iemanjá"><li><div class="vt-l"><span class="vt-foto vt-sem"><span aria-hidden="true">🌊</span></span>
      <span class="vt-txt"><small class="vt-grupo">${GERAL_SIT[M.situacao]}</small><span class="vt-nome">Festa de Iemanjá${alvo.valor ? ' · ' + R(alvo.valor) : ''}</span></span>
      <a class="btn primary small vt-bt" href="${esc(alvo.link)}" target="_blank" rel="noopener" style="text-decoration:none">Pagar</a></div></li></ul>`;
}
