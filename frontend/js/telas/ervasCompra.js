// Ervas (admin): bloco Compra — data, frete, preço e porções de cada erva, cadastro de ervas.

import { centavos, reais, temPreco, porcoesErva, pedidosPorErva } from '/shared/ervas.js';
import { estado, acaoErvas, avisar } from '../estado.js';
import { esc, toast } from '../util.js';
import { precoCampo, temEstimado, val } from './ervasComum.js';

// Compra: nova erva aberta (null = só quando não há nenhuma) e a erva com o ✎ aberto.
let novaAberta = null;

let ervaAberta = null;

// Bloco Compra: o que vai ser pedido ao fornecedor. Fica travado; "Editar" libera os campos
// (rascunho em estado.ervasCompra) e "Salvar" grava tudo de uma vez.
const freteCampo = (v) => (Number(v) || 0).toFixed(2).replace('.', ',');

// Valor digitado ("25,00", "R$ 25") em centavos; vazio ou inválido = null.
export function campoCentavos(s) {
  const t = String(s ?? '').replace(/\s|R\$/g, '').replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? centavos(n) : null;
}

export function compraSalva(E) {
  return { gira: E.gira || '', data: E.data || '', frete: freteCampo(E.frete),
    itens: Object.fromEntries(E.ervas.map((e) => [e.id, { qtd: Number(e.qtdCompra) || 0, preco: precoCampo(e.preco) }])) };
}

// Rascunho da edição (null = travado). Erva cadastrada no meio da edição entra com o valor salvo.
export function rascunho(E) {
  if (!E.aberta) estado.ervasCompra = null;   // lista fechada: a Compra fica travada
  const C = estado.ervasCompra;
  if (C) E.ervas.forEach((e) => { if (!C.itens[e.id]) C.itens[e.id] = compraSalva(E).itens[e.id]; });
  return C;
}

function compraAlterada(E) {
  const C = rascunho(E);
  if (!C) return false;
  const S = compraSalva(E);
  return ['gira', 'data', 'frete'].some((k) => C[k].trim() !== S[k])
    || E.ervas.some((e) => C.itens[e.id].qtd !== S.itens[e.id].qtd || C.itens[e.id].preco.trim() !== S.itens[e.id].preco);
}

// Porções da erva na Compra: a quantidade escolhida, nunca abaixo do mínimo que os pedidos exigem.
export function porcoes(e, qtdEscolhida, nPed) {
  const n = nPed[e.id] || 0;
  return { n, minimo: porcoesErva({ ...e, qtdCompra: 0 }, n), qtd: porcoesErva({ ...e, qtdCompra: qtdEscolhida }, n) };
}

// Tabela do pedido (Erva / Qtd. corrente / Qtd. pedido / Valor unitário / Valor) com o frete e o total. Usa o rascunho durante a edição.
export function tabelaCompra(E, r) {
  const v = rascunho(E) || compraSalva(E);
  const nPed = pedidosPorErva(r);
  const linhas = E.ervas.map((e) => {
    const { qtd, n } = porcoes(e, v.itens[e.id].qtd, nPed);
    const preco = campoCentavos(v.itens[e.id].preco);
    return { nome: e.nome, n, qtd, preco, valor: preco === null ? null : preco * qtd };
  }).filter((l) => l.qtd > 0);
  if (!linhas.length) return `<p class="muted" style="margin:0">Nenhuma erva no pedido ainda.</p>`;
  const frete = campoCentavos(v.frete) || 0;
  const soma = linhas.reduce((a, l) => a + (l.valor || 0), 0) + frete;
  const falta = linhas.some((l) => l.valor === null);
  return `<div class="matrix"><table class="pedidos compra-tab"><thead><tr><th class="rh">Erva</th><th>Qtd. corrente</th><th>Qtd. pedido</th><th>Valor unit.</th><th>Valor</th></tr></thead><tbody>
    ${linhas.map((l) => `<tr><th class="rh">${esc(l.nome)}</th><td>${l.n}</td><td>${l.qtd}</td><td>${l.preco === null ? '<span class="muted">a definir</span>' : reais(l.preco)}</td><td>${l.valor === null ? '<span class="muted">a definir</span>' : reais(l.valor)}</td></tr>`).join('')}
    ${frete ? `<tr><th class="rh">Frete</th><td></td><td></td><td></td><td>${reais(frete)}</td></tr>` : ''}
    </tbody><tfoot><tr><th class="rh">Total</th><td>${linhas.reduce((a, l) => a + l.n, 0)}</td><td>${linhas.reduce((a, l) => a + l.qtd, 0)}</td><td></td><td><b>${reais(soma)}${falta ? ' + a definir' : ''}</b></td></tr></tfoot></table></div>`;
}

// Linha de uma erva na Compra: nome, preço da porção e porções, sem perder o que a corrente pediu e o mínimo.
function linhaCompra(E, e, it, C, nPed) {
  const { qtd, minimo, n } = porcoes(e, it.qtd, nPed);
  const serve = Number(e.pessoasPorcao);
  const info = [n ? `${n} ${n === 1 ? 'pediu' : 'pediram'}` : 'ninguém pediu', serve ? `serve ${serve} · mín. ${minimo}` : ''].filter(Boolean).join(' · ');
  const preco = C
    ? `<input type="text" inputmode="decimal" id="cp-p-${e.id}" data-compra="preco" data-id="${e.id}" value="${esc(it.preco)}" placeholder="${temEstimado(e) ? '≈ ' + precoCampo(e.precoEstimado) : 'a definir'}" aria-label="Preço da porção de ${esc(e.nome)}" class="${it.preco.trim() ? '' : 'falta'}">`
    : temPreco(e) ? reais(centavos(e.preco)) : `<span class="muted">${temEstimado(e) ? '≈ ' + reais(centavos(e.precoEstimado)) : 'a definir'}</span>`;
  const aberta = E.aberta && ervaAberta === e.id;
  return `<div class="cp-l ${qtd ? 'sel' : ''}">
      <span class="cp-nome"><b>${esc(e.nome)}</b><small class="muted">${info}</small></span>
      <span class="cp-preco">${preco}</span>
      <span class="qtd cp-qtd">
        <button class="btn small" data-act="cpmenos" data-id="${e.id}" ${!C || qtd <= minimo ? 'disabled' : ''} aria-label="Menos ${esc(e.nome)}">−</button>
        <span class="n">${qtd}</span>
        <button class="btn small ${C && !qtd ? 'primary' : ''}" data-act="cpmais" data-id="${e.id}" ${!C || qtd >= 999 ? 'disabled' : ''} aria-label="Mais ${esc(e.nome)}">+</button>
      </span>
      ${E.aberta ? `<button class="btn small cp-ed" data-act="cperva" data-id="${e.id}" aria-expanded="${aberta}" aria-label="Editar o cadastro de ${esc(e.nome)}">✎</button>` : '<span></span>'}
    </div>${aberta ? painelErva(e) : ''}`;
}

// Campos do cadastro de uma erva: quantas pessoas uma porção serve e o preço estimado (só referência).
const camposErva = (idServe, idEstimado, e = {}) => `<div class="ec-campos">
    <label class="field">Porção serve<span class="ec-un"><input type="number" inputmode="numeric" id="${idServe}" min="1" max="999" value="${Number(e.pessoasPorcao) || ''}" placeholder="todos"> pessoas</span></label>
    <label class="field">Preço estimado<span class="ec-un">R$ <input type="text" inputmode="decimal" id="${idEstimado}" maxlength="10" value="${precoCampo(e.precoEstimado)}" placeholder="0,00"></span></label>
  </div>`;

function painelErva(e) {
  const conf = estado.confirm === 'e:' + e.id;
  return `<div class="ec-linha">
    <label class="field">Nome<input type="text" id="ev-n-${e.id}" value="${esc(e.nome)}" maxlength="60"></label>
    ${camposErva('ev-s-' + e.id, 'ev-e-' + e.id, e)}
    <div class="cp-bts">
      ${conf ? `<button class="btn danger" data-act="delerva" data-id="${e.id}"><span aria-hidden="true">🗑️</span> Confirmar</button>` : `<button class="btn" data-act="askdel" data-k="e:${e.id}"><span aria-hidden="true">🗑️</span> Excluir</button>`}
      <button class="btn primary" data-act="salvarerva" data-id="${e.id}"><span aria-hidden="true">✓</span> Salvar</button>
    </div></div>`;
}

function formNovaErva() {
  return `<form id="f-erva" class="ec-nova" autocomplete="off">
    <label class="field">Nome<input type="text" id="ev-nome" maxlength="60" required placeholder="Ex.: Arruda"></label>
    ${camposErva('ev-serve', 'ev-estimado')}
    <div class="cp-bts">
      <button class="btn" type="button" data-act="cpnovaerva"><span aria-hidden="true">✕</span> Cancelar</button>
      <button class="btn primary" type="submit"><span aria-hidden="true">＋</span> Adicionar</button>
    </div></form>`;
}

// Passo 2: a gira e a data, o cadastro de ervas, preço e porções de cada erva e o frete; Editar / Salvar.
export function corpoCompra(E, r) {
  const C = rascunho(E);
  const v = C || compraSalva(E);
  const trava = C ? '' : 'disabled';
  const nPed = pedidosPorErva(r);
  const nova = E.aberta && (novaAberta ?? !E.ervas.length);
  return `<div id="card-compra" class="ervas-compra"><div class="row compra-ev">
      <label class="field">Nome da gira<input type="text" id="ev-gira" data-compra="gira" maxlength="80" value="${esc(v.gira)}" placeholder="Ex.: Gira de Caboclo" ${trava}></label>
      <label class="field">Data do evento<input type="date" id="ev-data" data-compra="data" value="${esc(v.data)}" ${trava}></label>
    </div>
    ${nova ? formNovaErva() : E.aberta ? '<div class="cp-bts"><button class="btn" data-act="cpnovaerva"><span aria-hidden="true">＋</span> Adicionar erva</button></div>' : ''}
    <div class="cp-lista">
      ${E.ervas.length ? '<div class="cp-l cp-cab" aria-hidden="true"><span>Erva</span><span class="cp-preco">R$/porção</span><span class="cp-qtd-t">Porções</span><span></span></div>' : ''}
      ${E.ervas.map((e) => linhaCompra(E, e, v.itens[e.id], C, nPed)).join('')}
      <div class="cp-l cp-frete"><span class="cp-nome"><b>Frete</b></span><span class="cp-preco">${C ? `<input type="text" inputmode="decimal" id="ev-frete" data-compra="frete" value="${esc(v.frete)}" aria-label="Valor do frete">` : reais(campoCentavos(v.frete) || 0)}</span><span></span><span></span></div>
    </div>
    ${E.aberta ? `<div class="cp-bts">
      ${C ? '<button class="btn" data-act="cpcancelar"><span aria-hidden="true">✕</span> Cancelar</button>'
        : '<button class="btn" data-act="cpeditar"><span aria-hidden="true">✎</span> Editar</button>'}
      <button class="btn ${C ? 'primary' : ''}" data-act="cpsalvar" ${C ? '' : 'disabled'}><span aria-hidden="true">✓</span> Salvar</button>
      ${C && E.ervas.some((e) => !v.itens[e.id].preco.trim() && temEstimado(e)) ? '<button class="btn" data-act="cpestimados" title="Preenche as ervas sem preço com o preço estimado"><span aria-hidden="true">≈</span> Usar estimados</button>' : ''}
    </div>` : '<p class="muted" style="margin:0;font-size:.88rem">Lista fechada: para mudar preço ou porções, reabra a lista no passo Pedido ao fornecedor.</p>'}</div>`;
}

// +/− nas porções da Compra (a partir do que aparece na tela, já com o mínimo dos pedidos).
function mudarPorcoes(id, delta) {
  const E = estado.ervas;
  const it = rascunho(E)?.itens[id];
  const erva = E.ervas.find((e) => e.id === id);
  if (!it || !erva) return;
  const { qtd, minimo } = porcoes(erva, it.qtd, pedidosPorErva(E.pedidos));
  const nova = Math.min(999, Math.max(minimo, qtd + delta));
  it.qtd = nova === minimo && minimo > 0 ? 0 : nova;   // no mínimo, volta a acompanhar os pedidos sozinha
  avisar();
}

export const cliquesCompra = {
  cpnovaerva() { novaAberta = !(novaAberta ?? !estado.ervas.ervas.length); avisar(); if (novaAberta) document.getElementById('ev-nome')?.focus(); },
  cperva(el) { ervaAberta = ervaAberta === el.dataset.id ? null : el.dataset.id; avisar(); },
  // Bloco Compra: Editar libera os campos; Salvar grava tudo (se algo mudou) e trava de novo.
  // Ervas ainda sem preço na Compra recebem o preço estimado do cadastro (dá para mudar antes de salvar).
  cpestimados() {
    const C = estado.ervasCompra;
    if (!C) return;
    estado.ervas.ervas.forEach((e) => { if (!C.itens[e.id].preco.trim() && temEstimado(e)) C.itens[e.id].preco = precoCampo(e.precoEstimado); });
    avisar();
  },
  cpeditar() {
    if (estado.ervasCompra) return;
    estado.ervasCompra = compraSalva(estado.ervas);
    avisar();
    document.getElementById('ev-gira')?.focus();
  },
  // Cancelar: descarta o que foi mexido e volta a travar (o botão volta a ser Editar).
  cpcancelar() { estado.ervasCompra = null; avisar(); },
  async cpsalvar() {
    const E = estado.ervas;
    if (!estado.ervasCompra) return;
    if (!compraAlterada(E)) { estado.ervasCompra = null; toast('Nada mudou.'); avisar(); return; }
    const C = estado.ervasCompra;
    const itens = E.ervas.map((e) => ({ id: e.id, quantidade: C.itens[e.id].qtd, preco: C.itens[e.id].preco.trim() }));
    if (await acaoErvas('salvarCompra', { gira: C.gira, data: C.data, frete: C.frete, itens })) {
      estado.ervasCompra = null;
      toast('Compra salva.');
      avisar();
    }
  },
  cpmais(el) { mudarPorcoes(el.dataset.id, 1); },
  cpmenos(el) { mudarPorcoes(el.dataset.id, -1); },
  async salvarerva(el) {
    const id = el.dataset.id;
    if (await acaoErvas('salvarErva', { id, nome: val('ev-n-' + id), pessoasPorcao: val('ev-s-' + id), precoEstimado: val('ev-e-' + id) })) { ervaAberta = null; toast('Erva salva.'); avisar(); }
  },
  async delerva(el) { estado.confirm = null; if (await acaoErvas('excluirErva', { id: el.dataset.id })) toast('Erva excluída.'); },
};
