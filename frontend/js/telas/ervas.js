// Tela "Ervas": escolher as ervas da compra coletiva; o admin cadastra, define o frete e exporta.

import { centavos, reais, calcularPedidos, totaisPorErva, temPreco, normalizarNome, itensCompra, pedidosPorErva } from '/shared/ervas.js';
import { estado, pode, pessoasOrd, carregarErvas, escolherErva, acaoErvas, salvarPedidoDe, publicarErvas, avisar } from '../estado.js';
import { esc, toast } from '../util.js';
import { paraOutro, alvo, qtdDe, souDaCorrente, semPedidoProprio, maxDe, serveTxt, precoTxt, temEstimado, val } from './ervasComum.js';
import { campoCentavos, compraSalva, rascunho, porcoes, tabelaCompra, corpoCompra, cliquesCompra } from './ervasCompra.js';
import { corpoFornecedor, corpoCobranca, cliquesLista, mudancasLista } from './ervasLista.js';
import { cardHistorico, cliquesHistorico } from './ervasHistorico.js';

// Recalcula os pedidos com as minhas escolhas da tela (antes de salvar), para mostrar
// a minha parte de cada erva e do frete já com quem mais pediu.
function simular(E) {
  const a = alvo(E);
  const outros = (E.pedidos?.pessoas || []).filter((p) => p.chave !== a.chave)
    .flatMap((p) => p.itens.map((i) => ({ chave: p.chave, nome: p.nome, ervaId: i.ervaId, quantidade: i.quantidade })));
  const minhas = a.itens.map((m) => ({ chave: a.chave, nome: a.nome, ervaId: m.ervaId, quantidade: m.quantidade }));
  return calcularPedidos(E.ervas, [...outros, ...minhas], E.frete);
}

function meuPedido(E, r) {
  const p = r.pessoas.find((x) => x.chave === alvo(E).chave);
  if (!p) return { itens: [], subtotal: 0, frete: 0, total: 0, pessoas: r.pessoas.length + 1, pendente: false, porErva: {} };
  return { itens: p.itens, subtotal: p.subtotal, frete: p.frete, total: p.total, pessoas: r.pessoas.length, pendente: !!p.semPreco,
    porErva: Object.fromEntries(p.itens.map((i) => [i.ervaId, i])) };
}

// Quantas pessoas escolheram cada erva (para mostrar antes de eu escolher).
function pessoasPorErva(r) {
  const m = {};
  r.pessoas.forEach((p) => p.itens.forEach((i) => { m[i.ervaId] = (m[i.ervaId] || 0) + 1; }));
  return m;
}

// Onde aparece o nome de quem está logado: para o admin, a lista da corrente, para pedir por outra pessoa.
function seletorPessoa(E) {
  if (!pode('ervas:gerenciar')) return `<span class="ervas-pedido-pessoa"><span aria-hidden="true">👤</span>${esc(E.eu.nome)}</span>`;
  const lista = E.pedidos?.pessoas || [];
  const comPedido = new Set(lista.map((p) => p.chave));
  const P = paraOutro();
  const sel = !P ? '' : P.pessoaId ? 'p:' + P.pessoaId : P.chave;
  const op = (v, t) => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(t)}</option>`;
  const fora = lista.filter((p) => !p.chave.startsWith('p:') && (p.chave !== E.eu.chave || !souDaCorrente()));
  return `<label class="ervas-pedido-pessoa ervas-pessoa-sel"><span aria-hidden="true">👤</span><select id="er-pessoa" data-act="erpessoa" aria-label="De quem é o pedido">${op('', souDaCorrente() ? E.eu.nome : 'Escolha a pessoa')}
    ${pessoasOrd().filter((p) => 'p:' + p.id !== E.eu.chave).map((p) => op('p:' + p.id, p.nome + (comPedido.has('p:' + p.id) ? ' · já tem pedido' : ''))).join('')}
    ${fora.length ? `<optgroup label="Fora da corrente">${fora.map((p) => op(p.chave, p.nome)).join('')}</optgroup>` : ''}</select></label>`;
}

function cardEscolha(E) {
  const aberta = E.aberta;
  const a = alvo(E);
  const r0 = E.ervas.length ? simular(E) : null;
  const m0 = r0 ? meuPedido(E, r0) : { itens: [], total: 0, subtotal: 0, frete: 0 };
  // Total estimado no topo (ervas + a parte do frete); embaixo da lista fica o detalhe.
  const topo = m0.itens.length ? `<span class="ervas-tot"><b>≈ ${reais(m0.total)}${m0.pendente ? ' +?' : ''}</b><small class="muted">ervas + ${a.outro ? 'parte' : 'sua parte'} do frete</small></span>` : '';
  let h = `<div class="card ervas-pedido"><div class="grp-h ervas-pedido-cab"><h2>${a.outro ? 'Pedido de ' + esc(a.nome) : 'Seu pedido'}</h2>${topo}</div>
    ${pode('ervas:gerenciar') ? `<div class="ervas-quem">${seletorPessoa(E)}</div>` : ''}`;
  if (!aberta) h += `<div class="warnbox">A lista está fechada. Seu pedido não pode mais ser alterado.</div>`;
  if (!E.ervas.length) return h + `<p class="muted" style="margin:0">Nenhuma erva cadastrada ainda.${pode('ervas:gerenciar') ? ' Adicione na Compra.' : ''}</p></div>`;
  const r = simular(E);
  const m = meuPedido(E, r);
  const nPor = pessoasPorErva(r);
  const travado = semPedidoProprio();
  const fora = !!paraOutro()?.max;
  h += `<p class="ervas-pedido-dica">${travado ? (pode('ervas:gerenciar') ? 'Só pessoas da corrente pedem ervas. Escolha a pessoa ao lado para fazer o pedido dela.' : 'Só pessoas da corrente pedem ervas.')
    : fora && aberta ? 'Pedido de fora da corrente: só pessoas da corrente pedem ervas. Dá para diminuir ou passar o pedido para uma pessoa da corrente.'
    : aberta ? `Toque em − ou + para ajustar as porções ${a.outro ? 'do pedido de ' + esc(a.nome) : 'do seu pedido'}.` : a.outro ? 'A lista está fechada.' : 'Seu pedido foi salvo e a lista está fechada.'}</p>`;
  if (fora && aberta) {
    h += `<label class="ervas-pedido-pessoa ervas-pessoa-sel"><span>Passar para</span><select data-act="erpassar" aria-label="Passar o pedido para uma pessoa da corrente">
      <option value="">Escolha a pessoa</option>${pessoasOrd().map((p) => `<option value="${esc(p.id)}">${esc(p.nome)}</option>`).join('')}</select></label>`;
  }
  h += `<div class="ervas">`;
  E.ervas.forEach((e) => {
    const q = qtdDe(e.id);
    const n = nPor[e.id] || 0;
    const minha = m.porErva[e.id];
    const info = !temPreco(e) ? (temEstimado(e) ? `≈ ${reais(centavos(e.precoEstimado))} a porção (estimado)${serveTxt(e)}` : 'preço a definir')
      : `${reais(centavos(e.preco))} a porção${serveTxt(e)}${n ? ` · ${n} pessoa${n > 1 ? 's' : ''}` : ''}${minha ? ` · sua parte ≈ ${reais(minha.valor)}` : ''}`;
    h += `<div class="erva erva-pedido-item ${q ? 'sel' : ''}">
      <span class="nmcell"><span class="nm">${esc(e.nome)}</span><span class="muted" style="font-size:.85rem">${info}</span></span>
      <span class="qtd">
        <button class="btn small" data-act="menos" data-id="${e.id}" ${!aberta || !q || travado ? 'disabled' : ''} aria-label="Menos ${esc(e.nome)}">−</button>
        <span class="n" aria-live="polite">${q}</span>
        <button class="btn small ${q ? '' : 'primary'}" data-act="mais" data-id="${e.id}" ${!aberta || q >= Math.min(99, maxDe(e.id)) || travado ? 'disabled' : ''} aria-label="Mais ${esc(e.nome)}">+</button>
      </span></div>`;
  });
  h += `</div>`;
  h += `<div class="resumo ervas-pedido-resumo">
    <div><span>Ervas</span><b>${reais(m.subtotal)}${m.pendente ? ' + a definir' : ''}</b></div>
    <div><span>Frete${m.pessoas ? ` (÷ ${m.pessoas})` : ''}</span><b>${m.itens.length ? '≈ ' + reais(m.frete) : '—'}</b></div>
    <div class="tot"><span>Total estimado</span><b>${m.itens.length ? '≈ ' + reais(m.total) + (m.pendente ? ' + a definir' : '') : reais(0)}</b></div>
  </div>
  ${m.pendente ? '<p class="muted" style="margin:0;font-size:.85rem">Algumas ervas ainda estão sem preço. O valor final sai quando o admin fechar os preços.</p>' : ''}
  <details class="ervas-pedido-explica"><summary>Como o valor é calculado?</summary><p>O custo de cada erva (preço da porção × porções compradas) é dividido entre quem escolheu aquela erva, na proporção da quantidade. O frete de ${precoTxt(E.frete)} é dividido entre todos que pedirem. Os valores podem mudar conforme mais pessoas fazem o pedido.</p></details></div>`;
  return h;
}

// Andamento geral dos pedidos (para quem não é admin): consolidado por erva, só leitura.
function cardStatus(E) {
  const r = E.pedidos;
  if (!r) return '';
  let h = `<div class="card"><div class="grp-h"><h2>Pedidos da corrente</h2><span class="count">${r.pessoas.length} pessoa${r.pessoas.length === 1 ? '' : 's'}</span></div>`;
  if (!r.pessoas.length) return h + `<p class="muted" style="margin:0">Ninguém escolheu ervas ainda.</p></div>`;
  const precos = Object.fromEntries(E.ervas.map((e) => [e.nome, e.preco]));
  const minhas = new Set((E.minhas || []).map((m) => E.ervas.find((e) => e.id === m.ervaId)?.nome));
  const tot = totaisPorErva(r);
  h += `<div class="ervas-pes">${tot.map((t) => `<div class="ervas-pe${minhas.has(t.nome) ? ' eu' : ''}"><span class="ervas-pe-n"><b>${esc(t.nome)}</b><small class="muted">${t.quantidade} ${t.quantidade === 1 ? 'porção' : 'porções'}</small></span>
      <span class="ervas-pe-v"><b>${precos[t.nome] === null || precos[t.nome] === undefined ? '<span class="muted">a definir</span>' : reais(t.valor)}</b></span></div>`).join('')}</div>
    <div class="ervas-pe-tot"><span>Total</span><b>${reais(r.totalItens)}${r.faltamPrecos.length ? ' +?' : ''}</b></div>
    <p class="muted" style="margin:0;font-size:.85rem">${minhas.size ? 'Em destaque, as ervas que você escolheu. ' : ''}${r.totalFrete ? `Frete: ${reais(r.totalFrete)}, dividido entre ${r.pessoas.length} pessoa${r.pessoas.length === 1 ? '' : 's'}.` : ''}</p>`;
  return h + `</div>`;
}

// Cabeçalho: a gira e a data do pedido (só o admin altera, no passo Compra) e o selo Lista aberta / fechada; para o
// admin, também quantas pessoas pediram e o total.
function cabecalho(E) {
  const [, m, d] = (E.data || '').split('-');
  const titulo = [E.gira, E.data ? `${d}/${m}` : ''].filter(Boolean).join(' · ') || 'Pedido de ervas';
  const r = E.pedidos;
  const extra = pode('ervas:gerenciar') && r?.pessoas.length ? `<span class="selo-erva">${r.pessoas.length} pessoa${r.pessoas.length === 1 ? '' : 's'} · ${reais(r.totalGeral)}${r.faltamPrecos.length ? ' +?' : ''}</span>` : '';
  return `<div class="ervas-cab"><span class="muted">Compra coletiva de ervas</span><h1>${esc(titulo)}</h1>
    <div class="ervas-selos"><span class="selo-erva ${E.aberta ? 'ok' : 'fech'}">${E.aberta ? 'Lista aberta' : 'Lista fechada'}</span>${extra}</div>
    ${pode('ervas:gerenciar') && E.aberta ? '<button class="btn small ervas-cab-ed" data-act="erdata"><span aria-hidden="true">✎</span> Alterar gira e data</button>' : ''}</div>`;
}

// Admin: a compra em 4 passos (um aberto por vez): Preços e porções → Pedidos da corrente → Pedido ao fornecedor →
// Cobrar a turma. O passo aberto começa no da vez: Preços e porções com a lista aberta; Cobrar a turma com ela fechada.
let passoErvas = null;
const passoPadraoErvas = (E) => (E.aberta ? 1 : 4);
function gestao(E, r) {
  const aberto = passoErvas ?? passoPadraoErvas(E);
  const C = rascunho(E);
  const v = C || compraSalva(E);
  const nPed = pedidosPorErva(r);
  const nItens = E.ervas.filter((e) => porcoes(e, v.itens[e.id].qtd, nPed).qtd > 0).length;
  const tot = totaisPorErva(r);
  const passo = (n, titulo, resumo, feito, corpo) => `<div class="gn-passo${aberto === n ? ' aberto' : ''}">
    <button type="button" class="gn-passo-h" data-act="erpasso" data-n="${n}" aria-expanded="${aberto === n}">
      <span class="gn-num${feito ? ' ok' : ''}" aria-hidden="true">${feito ? '✓' : n}</span>
      <span class="gn-passo-t"><b>${titulo}</b><small>${esc(resumo)}</small></span><span class="seta" aria-hidden="true">${aberto === n ? '▾' : '▸'}</span></button>
    ${aberto === n ? `<div class="gn-passo-c">${corpo()}</div>` : ''}</div>`;
  const r1 = r.pessoas.length ? `${r.pessoas.length} pessoa${r.pessoas.length === 1 ? '' : 's'} · ${tot.map((t) => `${t.nome} ×${t.quantidade}`).join(', ')}` : 'Ninguém pediu ainda';
  const r2 = `${nItens} erva${nItens === 1 ? '' : 's'} na compra${r.faltamPrecos.length ? ` · falta o preço de ${r.faltamPrecos.length}` : ''} · frete ${reais(campoCentavos(v.frete) || 0)}`;
  const r3 = `${E.aberta ? 'Lista aberta' : 'Lista fechada'} · ${nItens} erva${nItens === 1 ? '' : 's'}`;
  const pagos = new Set(estado.ervasPagos || []);
  const nPagos = r.pessoas.filter((p) => pagos.has(p.chave)).length;
  const r4 = r.pessoas.length ? `total ${reais(r.totalGeral)}${r.faltamPrecos.length ? ' +?' : ''}${estado.ervasPagos ? ` · ${nPagos} de ${r.pessoas.length} pagaram` : ''}` : 'Ninguém pediu ainda';
  return `<div class="gn-cond ervas-gestao"><div class="gn-cond-h"><h2>Gestão da compra</h2><small class="muted">só admins veem</small></div>
    ${passo(1, 'Preços e porções', r2, nItens > 0 && !r.faltamPrecos.length, () => corpoCompra(E, r))}
    ${passo(2, 'Pedidos da corrente', r1, r.pessoas.length > 0, () => listaPedidos(E, r))}
    ${passo(3, 'Pedido ao fornecedor', r3, !E.aberta, () => corpoFornecedor(E, r))}
    ${passo(4, 'Cobrar a turma', r4, r.pessoas.length > 0 && nPagos === r.pessoas.length, () => corpoCobranca(E, r))}
  </div>`;
}

// Passo 1: cada pessoa numa linha (nome, ervas e o total), com ✎ e Excluir enquanto a lista está aberta.
function listaPedidos(E, r) {
  if (!r.pessoas.length) return '<p class="muted" style="margin:0">Ninguém escolheu ervas ainda.</p>';
  let h = r.faltamPrecos.length ? `<div class="warnbox">Preço a definir: <b>${r.faltamPrecos.map(esc).join(', ')}</b>. Preencha na Compra para fechar o valor de cada um.</div>` : '';
  h += `<div class="ervas-pes">${r.pessoas.map((p) => `<div class="ervas-pe">
      <span class="ervas-pe-n"><b>${esc(p.nome)}</b>${p.chave.startsWith('p:') ? '' : ' <span class="badge lic" title="Este nome não está ligado a ninguém da corrente">fora da corrente</span>'}
        <small class="muted">${p.itens.map((i) => esc(i.nome) + (i.quantidade > 1 ? ' ×' + i.quantidade : '')).join(', ')}</small></span>
      <span class="ervas-pe-v"><b>${reais(p.total)}${p.semPreco ? ' +?' : ''}</b><small class="muted">ervas ${reais(p.subtotal)} + frete ${reais(p.frete)}</small></span>
      ${E.aberta ? `<span class="ervas-pe-a"><button class="btn small" data-act="editarpedido" data-chave="${esc(p.chave)}" aria-label="Editar pedido de ${esc(p.nome)}">✎</button>${estado.confirm === 'ped:' + p.chave
        ? `<button class="btn small danger" data-act="delpedido" data-chave="${esc(p.chave)}">Confirmar</button>`
        : `<button class="btn small" data-act="askdel" data-k="ped:${esc(p.chave)}" aria-label="Excluir pedido de ${esc(p.nome)}">Excluir</button>`}</span>` : ''}
    </div>`).join('')}</div>
    <div class="ervas-pe-tot"><span>Total</span><b>${reais(r.totalGeral)}${r.faltamPrecos.length ? ' +?' : ''}</b></div>`;
  return h;
}

// Topo (admin): Visível para todos, a primeira coisa da tela.
function cardVisivel(pub) {
  return `<div class="card adm ervas-pub"><label class="of-sw"><input type="checkbox" role="switch" data-act="ervaspub" ${pub ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><b>Visível para todos</b></label></div>`;
}

// Fim (admin): Nova compra (o Histórico vem logo antes, no próprio bloco).
function cardFim() {
  return `<div class="card adm ervas-fim">
    <div class="ervas-fim-l"><span><b>Nova compra</b><small class="muted">Encerrar ou descartar a compra atual</small></span><button class="btn small" data-act="novaini"><span aria-hidden="true">🆕</span> Nova compra</button></div></div>`;
}

export function render() {
  if (estado.ervas === null) { carregarErvas(); return `<div class="loading">Carregando ervas…</div>`; }
  const E = estado.ervas;
  const admin = pode('ervas:gerenciar');
  const pub = estado.me?.ervasPublicada !== false;
  // Ervas é uma sub-aba da Gira (a barra das sub-abas vem do main.js). Para o admin, o Visível para todos no
  // topo; depois o cabeçalho, o meu pedido e, para o admin, a Gestão da compra em passos, o Histórico e a Nova compra.
  let h = `<section class="panel ervas-tela">${admin ? cardVisivel(pub) : ''}${cabecalho(E)}${cardEscolha(E)}`;
  if (admin) {
    const r = E.pedidos || calcularPedidos(E.ervas, [], E.frete);
    h += gestao(E, r) + cardHistorico() + cardFim();
  }
  else h += cardStatus(E);
  return h + janelaFechar() + janelaNova() + `</section>`;
}

// Nova compra: primeiro "Tem certeza?" (avisa do pedido em andamento); depois escolhe encerrar
// (guarda no Histórico de compras) ou descartar. Sem nada em andamento, confirma e já começa a nova.
function janelaNova() {
  const N = estado.ervasNova;
  if (!N) return '';
  const E = estado.ervas;
  const r = E.pedidos || calcularPedidos(E.ervas, [], E.frete);
  const np = r.pessoas.length;
  const ni = itensCompra(E.ervas, r).length;
  const caixa = (titulo, corpo, botoes) => `<div class="modal-fundo" role="dialog" aria-modal="true" aria-labelledby="en-t"><div class="modal">
    <h3 id="en-t">${titulo}</h3>${corpo}<div class="row" style="justify-content:flex-end;gap:8px">${botoes}</div></div></div>`;
  if (N.passo === 'aviso') {
    if (!np && !ni) {
      return caixa('Nova compra', '<p style="margin:0">Não há pedido em andamento. Começar uma nova compra? A lista reabre.</p>',
        '<button class="btn" data-act="novacancel">Cancelar</button><button class="btn primary" data-act="novaok" data-m="descartar">Começar nova compra</button>');
    }
    return caixa('Tem certeza?', `<p style="margin:0"><b>Há um pedido em andamento</b>: ${np} pessoa${np === 1 ? '' : 's'} ${np === 1 ? 'pediu' : 'pediram'} ervas e ${ni} erva${ni === 1 ? '' : 's'} na Compra. Começar uma nova compra tira este pedido da tela.</p>`,
      '<button class="btn" data-act="novacancel">Cancelar</button><button class="btn primary" data-act="novaseguir">Sim, nova compra</button>');
  }
  return caixa('O que fazer com o pedido atual?', `<div class="nova-ops">
      <button class="btn primary" data-act="novaok" data-m="encerrar"><span aria-hidden="true">📦</span> Encerrar e guardar<span class="nova-sub">Fica no Histórico de compras, com a tabela e a cobrança</span></button>
      <button class="btn danger" data-act="novaok" data-m="descartar"><span aria-hidden="true">🗑️</span> Descartar<span class="nova-sub">Apaga sem guardar (sai também do Histórico, se já tinha sido guardada ao fechar a lista); não dá para desfazer</span></button>
    </div>`, '<button class="btn" data-act="novacancel">Cancelar</button>');
}

// Confirmação antes de fechar a lista.
function janelaFechar() {
  if (!estado.ervasFechar) return '';
  return `<div class="modal-fundo" role="dialog" aria-modal="true" aria-labelledby="ef-t"><div class="modal">
    <h3 id="ef-t">Fechar a lista?</h3>
    <p style="margin:0">Com a lista fechada, ninguém altera mais os pedidos (nem o admin) e a Compra fica travada até você reabrir.</p>
    <p style="margin:0">A compra fica guardada no <b>Histórico de compras</b> como compra atual. Se reabrir e fechar de novo, ela é atualizada lá.</p>
    <div class="row" style="justify-content:flex-end;gap:8px"><button class="btn" data-act="fecharcancel">Cancelar</button><button class="btn danger" data-act="fecharok">Fechar lista</button></div>
  </div></div>`;
}

export const cliques = {
  ...cliquesCompra,
  ...cliquesLista,
  ...cliquesHistorico,
  mais(el) { ajustarPedido(el.dataset.id, 1); },
  menos(el) { ajustarPedido(el.dataset.id, -1); },
  async abrir() { if (await acaoErvas('config', { aberta: true })) toast('Lista reaberta.'); },
  pedirfechar() { estado.ervasFechar = true; avisar(); },
  fecharcancel() { estado.ervasFechar = false; avisar(); },
  async fecharok() {
    estado.ervasFechar = false;
    gravarPara();
    await filaPara;
    // Fechar descarta a edição da Compra e volta para o pedido de quem está logado.
    if (await acaoErvas('config', { aberta: false })) { estado.ervasCompra = null; estado.ervasPara = null; estado.ervasHist = null; toast('Lista fechada e guardada no Histórico de compras.'); avisar(); }
    else avisar();
  },
  novaini() { estado.ervasNova = { passo: 'aviso' }; avisar(); },
  novaseguir() { estado.ervasNova = { passo: 'escolher' }; avisar(); },
  novacancel() { estado.ervasNova = null; avisar(); },
  async novaok(el) {
    const encerrar = el.dataset.m === 'encerrar';
    estado.ervasNova = null;
    if (await acaoErvas(encerrar ? 'encerrarCompra' : 'novaCompra')) {
      estado.ervasCompra = null;
      estado.ervasHist = null;   // busca de novo (encerrar grava a versão final; descartar tira a compra atual)
      estado.ervasPagos = [];    // o servidor limpou quem pagou: a compra nova começa sem ninguém pago
      toast(encerrar ? 'Compra guardada no Histórico de compras. Nova compra iniciada.' : 'Compra descartada. Nova compra iniciada.');
    }
    avisar();
  },
  erdata() {
    passoErvas = 2;
    if (!estado.ervasCompra) estado.ervasCompra = compraSalva(estado.ervas);
    avisar();
    const d = document.getElementById('ev-data');
    d?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    d?.focus();
  },
  erpasso(el) { const n = Number(el.dataset.n); passoErvas = (passoErvas ?? passoPadraoErvas(estado.ervas)) === n ? 0 : n; avisar(); },
  // Tabela de pedidos: ✎ abre o pedido da pessoa no bloco de escolher.
  editarpedido(el) {
    abrirPedido(el.dataset.chave);
    document.querySelector('.ervas-pedido')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  },
  async delpedido(el) {
    estado.confirm = null;
    const p = (estado.ervas.pedidos?.pessoas || []).find((x) => x.chave === el.dataset.chave);
    if (!p) return;
    if (await salvarPedidoDe({ chave: p.chave }, [])) toast(`Pedido de ${p.nome} excluído.`);
    if (estado.ervasPara?.chave === p.chave) { estado.ervasPara = null; avisar(); }
  },
};

// Admin pedindo por outra pessoa: muda na tela na hora e grava logo depois, como no próprio pedido.
let timerPara = null;
let filaPara = Promise.resolve();
function gravarPara() {
  clearTimeout(timerPara);
  const P = estado.ervasPara;
  if (!P?.sujo) return;
  P.sujo = false;
  const para = { chave: P.chave, pessoaId: P.pessoaId, nome: P.nome };
  const itens = Object.entries(P.itens).map(([ervaId, quantidade]) => ({ ervaId, quantidade }));
  filaPara = filaPara.then(() => salvarPedidoDe(para, itens));
}
function ajustarPedido(id, delta) {
  const nova = Math.min(99, Math.max(0, qtdDe(id) + delta));
  const P = paraOutro();
  if (!P) { if (!semPedidoProprio()) escolherErva(id, nova); return; }
  if (nova > maxDe(id)) return;
  if (nova) P.itens[id] = nova; else delete P.itens[id];
  P.sujo = true;
  avisar();
  clearTimeout(timerPara);
  timerPara = setTimeout(gravarPara, 500);
}
// v: 'p:<id da pessoa>', a chave de um pedido fora da corrente ou '' (quem está logado).
function abrirPedido(v) {
  gravarPara();
  // O pedido antigo de quem está logado sem cadastro na corrente abre como pedido de fora (só diminui).
  if (!v || (v === estado.ervas.eu.chave && souDaCorrente())) { estado.ervasPara = null; avisar(); return; }
  const lista = estado.ervas.pedidos?.pessoas || [];
  const pessoaId = v.startsWith('p:') ? v.slice(2) : undefined;
  const pessoa = pessoaId && estado.pessoas.find((x) => x.id === pessoaId);
  const p = lista.find((x) => x.chave === v) || (pessoa && lista.find((x) => normalizarNome(x.nome) === normalizarNome(pessoa.nome)));
  if (!p && !pessoa) return;
  const itens = p ? Object.fromEntries(p.itens.map((i) => [i.ervaId, i.quantidade])) : {};
  estado.ervasPara = p
    // Pedido de fora da corrente: max = o que já tinha (só diminui).
    ? { chave: p.chave, pessoaId, nome: p.nome, itens, ...(pessoaId || p.chave.startsWith('p:') ? {} : { max: { ...itens } }) }
    : { pessoaId, nome: pessoa.nome, itens: {} };
  avisar();
}

export const mudancas = {
  ...mudancasLista,
  erpessoa(t) { abrirPedido(t.value); },
  // Pedido de fora da corrente passa para uma pessoa da corrente (se ela já pediu a mesma erva, fica a quantidade dela).
  async erpassar(t) {
    const P = paraOutro();
    const pessoa = estado.pessoas.find((x) => x.id === t.value);
    if (!P?.chave || !pessoa) return;
    if (!confirm(`Passar o pedido de ${P.nome} para ${pessoa.nome}?`)) { t.value = ''; return; }
    gravarPara();
    await filaPara;
    if (await acaoErvas('reatribuir', { chave: P.chave, pessoaId: pessoa.id })) {
      toast(`Pedido passado para ${pessoa.nome}.`);
      abrirPedido('p:' + pessoa.id);
    }
  },
  async ervaspub(t) {
    const pub = t.checked;
    if (!(await publicarErvas(pub))) { t.checked = !pub; return; }
    toast(pub ? 'Aba Ervas visível para todos.' : 'Aba Ervas visível só para os admins.');
  },
};

// Digitando nos campos da Compra: guarda no rascunho e atualiza só a tabela do pedido
// (sem redesenhar a tela, para não perder o foco).
export function digitando(el) {
  const E = estado.ervas;
  const C = rascunho(E);
  if (!C) return;
  if (el.dataset.compra === 'preco') {
    C.itens[el.dataset.id].preco = el.value;
    el.classList.toggle('falta', !el.value.trim());
  } else C[el.dataset.compra] = el.value;
  const tab = document.getElementById('cp-tabela');
  if (tab) tab.innerHTML = tabelaCompra(E, E.pedidos || calcularPedidos(E.ervas, [], E.frete));
}

export async function enviarFormulario() {
  const ok = await acaoErvas('salvarErva', { nome: val('ev-nome'), pessoasPorcao: val('ev-serve'), precoEstimado: val('ev-estimado') });
  if (ok) {
    toast('Erva adicionada.');
    document.getElementById('ev-nome')?.focus();
  } else {
    avisar();
  }
}
