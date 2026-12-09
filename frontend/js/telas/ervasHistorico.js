// Ervas: Histórico de compras (cada compra encerrada, com a versão final).

import { reais } from '/shared/ervas.js';
import { estado, carregarHistoricoErvas, avisar } from '../estado.js';
import { esc } from '../util.js';
import { val } from './ervasComum.js';

// Histórico de compras (admin): as compras encerradas, da mais nova. Começa minimizado e só busca ao abrir.
let histAberto = false;

export function cardHistorico() {
  const H = estado.ervasHist;
  if (histAberto && H === null) carregarHistoricoErvas();
  const n = Array.isArray(H) ? H.length : null;
  let h = `<div class="card adm"><button class="grp-h dobra" data-act="dobrarhist" aria-expanded="${histAberto}" aria-label="${histAberto ? 'Minimizar' : 'Expandir'} Histórico de compras">
      <h2><span aria-hidden="true">🧾</span> Histórico de compras</h2><span class="count">${n === null ? '' : n} <span class="seta" aria-hidden="true">${histAberto ? '▾' : '▸'}</span></span></button>`;
  if (!histAberto) return h + '</div>';
  if (!Array.isArray(H)) return h + `<p class="muted" style="margin:0">${H?.erro ? esc(H.erro) : 'Carregando…'}</p></div>`;
  if (!H.length) return h + '<p class="muted" style="margin:0">Nenhuma compra encerrada ainda. Em Nova compra, escolha Encerrar e guardar.</p></div>';
  return h + H.map(compraGuardada).join('') + '</div>';
}

// Cada compra começa minimizada (nome, data, valor, quando foi encerrada e quantas pessoas); ▸ expande.
const histAbertas = new Set();

function compraGuardada(c) {
  const R = c.resumo || {};
  const [y, m, d] = (c.data || '').split('-');
  const quando = new Date(c.encerradaEm).toLocaleDateString('pt-BR');
  const val = (v) => (v === null || v === undefined ? '<span class="muted">a definir</span>' : reais(v));
  const compra = R.compra || [];
  const falta = compra.some((x) => x.valor === null);
  const np = (R.pessoas || []).length;
  const aberta = histAbertas.has(c.id);
  const topo = `<button class="hc-topo" data-act="dobrarcompra" data-id="${esc(c.id)}" aria-expanded="${aberta}">
      <span class="hc-tit">${esc(c.gira || 'Compra sem gira')}${c.atual ? ' <span class="badge rep">compra atual</span>' : ''}</span><span class="hc-tot">${reais(R.totalCompra || 0)}${falta ? ' +?' : ''} <span class="seta" aria-hidden="true">${aberta ? '▾' : '▸'}</span></span>
      <span class="muted hc-sub">${c.data ? `${d}/${m}/${y} · ` : ''}${c.atual ? 'fechada' : 'encerrada'} em ${quando} · ${np} pessoa${np === 1 ? '' : 's'}</span></button>`;
  if (!aberta) return `<div class="hist-compra">${topo}</div>`;
  return `<div class="hist-compra">${topo}
    <div class="matrix"><table class="pedidos compra-tab"><thead><tr><th class="rh">Erva</th><th>Qtd. corrente</th><th>Qtd. pedido</th><th>Valor unit.</th><th>Valor</th></tr></thead><tbody>
      ${compra.map((x) => `<tr><th class="rh">${esc(x.nome)}</th><td>${x.corrente}</td><td>${x.pedido}</td><td>${val(x.preco)}</td><td>${val(x.valor)}</td></tr>`).join('')}
      ${R.frete ? `<tr><th class="rh">Frete</th><td></td><td></td><td></td><td>${reais(R.frete)}</td></tr>` : ''}
    </tbody><tfoot><tr><th class="rh">Total</th><td>${compra.reduce((a, x) => a + x.corrente, 0)}</td><td>${compra.reduce((a, x) => a + x.pedido, 0)}</td><td></td><td><b>${reais(R.totalCompra || 0)}${falta ? ' + a definir' : ''}</b></td></tr></tfoot></table></div>
    ${(R.pessoas || []).length ? `<h3 class="hc-h">Cobrança · ${reais(R.totalCobranca || 0)}</h3><div class="hc-pessoas">${R.pessoas.map((p) => `<div class="hc-p"><span><b>${esc(p.nome)}</b> <span class="muted">${p.itens.map((i) => esc(i.nome) + (i.quantidade > 1 ? ' x' + i.quantidade : '')).join(', ')}</span></span><b>${reais(p.total)}${p.semPreco ? ' +?' : ''}</b></div>`).join('')}</div>` : ''}
  </div>`;
}

export const cliquesHistorico = {
  dobrarhist() { histAberto = !histAberto; avisar(); },
  dobrarcompra(el) { const id = el.dataset.id; if (histAbertas.has(id)) histAbertas.delete(id); else histAbertas.add(id); avisar(); },
};
