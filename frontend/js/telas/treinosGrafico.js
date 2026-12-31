// Gráfico de linha dos Treinos (cargas, corpo e ritmo): cada dia no lugar certo do tempo.
//   P: [{ data, v, texto, pos }] (noTempo, em shared/treino.js); nome e u (unidade): para o leitor de tela.
//   fmt: como escrever o valor; inverte: o menor fica em cima (ritmo: menos tempo por km é mais rápido).

import { esc, dDM } from '../util.js';

const num = (n) => String(n).replace('.', ',');
// Com o ano, quando o histórico passa de um ano para o outro.
export const dataCurta = (P) => (d) => dDM(d) + (P[0].data.slice(0, 4) === P.at(-1).data.slice(0, 4) ? '' : `/${d.slice(2, 4)}`);

export function graficoLinha(P, nome, u, { fmt = num, inverte = false } = {}) {
  const W = 326, H = 150, L = 34, D = 12, T = 18, B = 20, M = 14;
  const vals = P.map((p) => p.v), menor = Math.min(...vals), maior = Math.max(...vals), folga = Math.max((maior - menor) * 0.15, 1);
  const min = Math.max(0, menor - folga), max = maior + folga, data = dataCurta(P);
  const x = (p) => (L + M + (W - L - D - 2 * M) * p.pos).toFixed(1);
  const y = (v) => (T + (H - T - B) * (inverte ? (v - min) / (max - min) : 1 - (v - min) / (max - min))).toFixed(1);
  const eixo = [...new Set([menor, maior])].map((v) => `<line class="di-gl-grade" x1="${L}" x2="${W - D}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 4}" y="${(Number(y(v)) + 3).toFixed(1)}" text-anchor="end">${fmt(v)}</text>`).join('');
  // Datas: a primeira, a última e a mais perto do meio (se couber).
  const a = P[0], z = P.at(-1), meio = P.reduce((m, p) => (Math.abs(p.pos - 0.5) < Math.abs(m.pos - 0.5) ? p : m));
  const datas = [...new Set([a, ...(meio.pos > 0.2 && meio.pos < 0.8 ? [meio] : []), z])].map((p) => `<text x="${x(p)}" y="${H - 5}" text-anchor="middle">${data(p.data)}</text>`).join('');
  const raio = P.length > 60 ? 1.5 : P.length > 25 ? 2.5 : 3.5;
  return `<svg class="di-gl-graf" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(nome)}: de ${fmt(a.v)} a ${fmt(z.v)} ${u}">${eixo}${datas}
    <polyline class="sd-tr-linha" points="${P.map((p) => `${x(p)},${y(p.v)}`).join(' ')}"/>${P.map((p) => `<circle class="di-gl-p alvo" cx="${x(p)}" cy="${y(p.v)}" r="${raio}"><title>${data(p.data)} · ${p.texto}</title></circle>`).join('')}</svg>`;
}
