// Tela "Eventos" (chave oferendas; antes se chamava Oferendas): as sub-abas com as listas de itens (o admin monta; todos
// escolhem o que vão doar), a Iemanjá e a sub-aba Eventos (listas de pessoas por evento, em convites.js).

import { situacao, textoEntrega, dataBR, percentualDoado, travadaPara, fechaEm, GRUPOS_CORRENTE, gruposParaEnviar, faixaPct, compromissosDe, estatisticasPorPessoa, qtdTxt, qtdAntes, arred, passoLevar, responsaveisItem } from '/shared/oferendas.js';
import { estado, pode, pessoasOrd, carregarOferendas, abrirOferendasAnteriores, acaoOferendas, doarItem, carregarAlunos, avisar, veIemanja, carregarIemanja } from '../estado.js';
import { esc, toast, hoje } from '../util.js';
import { U, Dia, camposItem, listaItens, botoesCompartilhar, painelCompartilhar, blocoDetalhes, salvarDetalhes, atualizarPrevia, dobrarCategoria } from './oferendaComum.js';
export { atualizarPrevia };
// Ao abrir a aba: a Iemanjá volta ao padrão e as listas dos eventos são buscadas de novo (outro admin pode ter mexido).
export const aoAbrirAba = () => { U().meusAberto = false; iemanja.aoAbrirAba(); if (estado.convites) estado.convites = null; convites.limpar(); };
import * as iemanja from './iemanja.js';
import * as convites from './convites.js';
import { veLista, subabas, abaAtiva, daAba, anterioresFora, grupoOferendaLivres, optGrupoOferenda, achar } from './oferendasComum.js';
import { cardVisivel, barraAbas, janelaAba, cliquesAbas, mudancasAbas } from './oferendasAbas.js';
import { etqMed, chipsGrupos, blocoMediuns, pctMediuns, barrasMediuns, cliquesMediuns, mudancasMediuns } from './oferendasMediuns.js';
import { cliquesCompartilhar } from './oferendasCompartilhar.js';

const opcoesPessoas = (atual) => `<option value="">— escolha —</option>${pessoasOrd().map((p) => `<option value="${p.id}" ${p.id === atual ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}`;
// "rascunho" aparece como Bloqueado (vermelho): a corrente não vê e os itens ficam ocultos.
const SITUACAO = { rascunho: 'Bloqueado', aguardando: 'Aguardando publicação', publicado: 'Publicado', encerrado: 'Encerrado' };
const etiqueta = (st) => `<span class="st-of ${st}">${SITUACAO[st] || st}</span>`;

// Lembra se "+ Adicionar item" e "Oferendas anteriores" estão abertos entre redesenhos.
document.addEventListener('toggle', (e) => {
  const d = e.target;
  if (!(d instanceof HTMLDetailsElement)) return;
  if (d.classList.contains('of-novo')) {
    const id = d.querySelector('form')?.dataset.of;
    if (d.open) U().novoItem = id; else if (U().novoItem === id) U().novoItem = null;
  } else if (d.classList.contains('anteriores')) {
    U().anteriores = d.open;
    // As encerradas antigas só baixam quando o admin abre a lista.
    if (d.open && pode('oferendas:gerenciar')) abrirOferendasAnteriores();
  }
}, true);

// Doação por outra pessoa: qualquer cadastrado, da corrente (com a curimba), aluno ou do grupo Oferenda.
function opcoesDoador(ja) {
  const livres = pessoasOrd().filter((p) => !ja.has('p:' + p.id));
  const alunosLivres = (estado.alunos?.alunos || []).filter((a) => !ja.has('a:' + a.id));
  return `${livres.length ? `<optgroup label="Corrente">${livres.map((p) => `<option value="${p.id}">${esc(p.nome)}</option>`).join('')}</optgroup>` : ''}${alunosLivres.length ? `<optgroup label="Alunos">${alunosLivres.map((a) => `<option value="a:${a.id}">${esc(a.nome)}</option>`).join('')}</optgroup>` : ''}${optGrupoOferenda(grupoOferendaLivres(ja))}`;
}

// Admin, no fim da aba: as oferendas com uma linha por pessoa marcadas "Exibir no resumo"
// (não encerradas) — quantas pessoas vão, quantas faltam pagar e quantas faltam entregar. Tocar no número mostra os nomes.
function cardPorPessoa() {
  if (!pode('oferendas:gerenciar')) return '';
  const L = estatisticasPorPessoa(estado.oferendas.oferendas);
  const cab = `<div class="grp-h"><h2><span aria-hidden="true">📊</span> Oferendas por pessoa</h2>${L.length ? `<span class="count">${L.length}</span>` : ''}</div>`;
  if (!L.length) {
    // Há oferenda por pessoa aberta, mas nenhuma marcada: explica como fazer aparecer.
    const temPorPessoa = estado.oferendas.oferendas.some((of) => of.porMedium && of.status !== 'encerrado');
    return temPorPessoa ? `<div class="card adm">${cab}<p class="muted" style="margin:0;font-size:.88rem">Nenhuma oferenda no resumo. Abra a oferenda e ligue <b>Exibir no resumo</b>.</p></div>` : '';
  }
  const soma = (k) => L.reduce((s, x) => s + x[k].length, 0);
  const olho = U().estOlho;
  const cel = (of, k, lista, cls) => `<td><button class="of-est-n ${cls}${lista.length ? '' : ' zero'}" data-act="estolho" data-k="${of.id}:${k}" aria-expanded="${olho === of.id + ':' + k}" ${lista.length ? '' : 'disabled'}>${lista.length}</button></td>`;
  const TIT = { pessoas: 'Vão', pagar: 'Faltam pagar', entregar: 'Faltam entregar' };
  return `<div class="card adm">${cab}
    <table class="of-est-t"><thead><tr><th>Oferenda</th><th>Vão</th><th>Falta pagar</th><th>Falta entregar</th></tr></thead><tbody>
    ${L.map(({ of, pessoas, naoPagos, naoEntregues }) => {
      const [, k] = olho && olho.startsWith(of.id + ':') ? olho.split(':') : [];
      const lista = k === 'pessoas' ? pessoas : k === 'pagar' ? naoPagos : k === 'entregar' ? naoEntregues : null;
      return `<tr><td><button class="btn link of-est-of" data-act="vercomp" data-id="${of.id}"><span class="eyebrow">${dataBR(of.data)}</span>${esc(of.titulo)}</button></td>
          ${cel(of, 'pessoas', pessoas, '')}${cel(of, 'pagar', naoPagos, 'pagar')}${cel(of, 'entregar', naoEntregues, 'entregar')}</tr>
        ${lista ? `<tr class="of-est-nomes"><td colspan="4"><span class="muted">${TIT[k]} (${lista.length}):</span> ${lista.map((m) => esc(m.nome)).join(', ')}</td></tr>` : ''}`;
    }).join('')}</tbody>
    <tfoot><tr><th>Total</th><td>${soma('pessoas')}</td><td>${soma('naoPagos')}</td><td>${soma('naoEntregues')}</td></tr></tfoot></table></div>`;
}

// Logo abaixo da barra: tudo o que a pessoa se comprometeu a levar, por oferenda (data do evento, nome e o que levar).
// Começa recolhido a cada entrada na aba: a quantidade, o que falta pagar e o próximo compromisso.
// Tocar no nome abre a oferenda lá embaixo.
function cardMeusCompromissos() {
  const eu = veLista() ? estado.oferendas.eu || {} : {};
  const iem = veIemanja() ? iemanja.compromissos() : [];
  if (!eu.chave && !iem.length) return '';
  const grupos = eu.chave ? compromissosDe(estado.oferendas.oferendas, eu.chave, hoje()) : [];
  const blocos = [...grupos.map(({ of, itens, linha }) => ({ data: of.data, nome: of.titulo, devendo: linha?.pagamento === 'nao_pago', html: `<div class="of-meus-g">
      <span class="of-meus-data"><span class="eyebrow">${dataBR(of.data)}</span><span class="ent">${esc(Dia(of.data))}</span></span>
      <button class="btn link of-meus-tit" data-act="vercomp" data-id="${of.id}">${esc(of.titulo)} ›</button>
      ${linha ? `<div class="of-meus-med"><span><span class="muted">Pagamento:</span> ${etqMed(linha.pagamento)}</span><span><span class="muted">Entrega:</span> ${etqMed(linha.entrega)}</span></div>` : ''}
      ${itens.length ? `<ul>${itens.map(({ i, q, todos }) => `<li><b>${qtdAntes(q, i.unidade)}</b> ${esc(i.nome)} <span class="muted">· ${todos ? 'com todos da lista · ' : ''}entrega ${textoEntrega(i)}</span></li>`).join('')}</ul>` : ''}</div>` })), ...iem].sort((a, b) => a.data.localeCompare(b.data));
  const tit = '<h2><span aria-hidden="true">🙋</span> Seus compromissos</h2>';
  if (!blocos.length) return `<div class="card of-meus"><div class="grp-h">${tit}</div><p class="muted" style="margin:0;font-size:.9rem">Você não tem nada para levar.${pode('oferendas:doar') ? ' Para doar, abra a oferenda e toque em + no item.' : ''}</p></div>`;
  const aberto = !!U().meusAberto;
  const devendo = blocos.filter((b) => b.devendo).length;
  const prox = blocos.find((b) => b.data >= hoje()) || blocos[0];
  return `<div class="card of-meus"><button type="button" class="grp-h dobra" data-act="dobrarmeus" aria-expanded="${aberto}">${tit}
      <span class="count">${devendo ? `<span class="st-med nao_pago">${devendo} não ${devendo === 1 ? 'pago' : 'pagos'}</span> ` : ''}${blocos.length}<span class="seta" aria-hidden="true">${aberto ? '▾' : '▸'}</span></span>
      ${aberto ? '' : `<span class="of-meus-prox"><span class="muted">Próximo:</span> <b>${esc(prox.nome)}</b> <span class="muted">· ${esc(Dia(prox.data))}</span></span>`}</button>${aberto ? blocos.map((b) => b.html).join('') : ''}</div>`;
}

// Percentual das doações e, quando completa, até quando dá para alterar.
const hora = (d) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} às ${String(d.getHours()).padStart(2, '0')}h${String(d.getMinutes()).padStart(2, '0')}`;
function barraDoacoes(of, aoLado = '') {
  if (of.bloqueada || !of.itens.length) return '';
  const pct = percentualDoado(of);
  const eu = estado.oferendas.eu;
  let aviso = '';
  if (of.fechada) {
    aviso = travadaPara(of, eu.chave)
      ? `🔒 Completa há mais de um dia: as doações estão fechadas.${of.responsavel ? ` Só o responsável (${esc(of.responsavel)}) pode alterar.` : ''}`
      : '🔒 Completa há mais de um dia: só você, que é o responsável, ainda pode alterar.';
  } else if (pct >= 100 && of.completaEm) {
    aviso = `✅ Completa! Dá para alterar até ${hora(fechaEm(of))}; depois, só o responsável.`;
  }
  return `<div class="of-pct ${faixaPct(pct)}"><div class="of-pct-h"><b>${pct}%</b> <span class="muted">das doações</span>${aoLado}</div>
    <div class="of-pct-barra" role="img" aria-label="${pct}% das doações"><span style="width:${pct}%"></span></div>
    ${aviso ? `<p class="of-pct-aviso">${aviso}</p>` : ''}</div>`;
}

// Oferenda recolhida: no cabeçalho, só os percentuais (com a cor da faixa).
function resumoRecolhida(of) {
  const pcts = [];
  if (!of.bloqueada && of.itens.length) pcts.push(['Doações', percentualDoado(of)]);
  if (of.porMedium && !of.bloqueada && (of.mediuns || []).length) {
    pcts.push(['Pagamento', pctMediuns(of, 'pagamento', 'pago')], ['Entrega', pctMediuns(of, 'entrega', 'entregue')]);
  }
  return pcts.map(([t, p]) => `<span class="of-res ${faixaPct(p)}">${t} <b>${p}%</b></span>`).join('');
}

// Cor da borda de cima de cada oferenda: azul publicada, vermelha bloqueada, amarela aguardando publicação,
// verde completa, cinza encerrada.
function corOferenda(of) {
  if (of.status === 'encerrado') return 'encerrada';
  if (of.status === 'rascunho') return 'bloqueada';
  if (!of.publicada) return 'espera';
  return !of.bloqueada && of.itens.length && percentualDoado(of) >= 100 ? 'completa' : 'aberta';
}

// Toda oferenda começa recolhida (só o cabeçalho); tocar no cabeçalho expande e recolhe.
// Aberta só enquanto o app estiver aberto.
function cardOferenda(of, admin) {
  const u = U();
  const aberta = u.editar === of.id || (u.abertas || []).includes(of.id);
  let h = `<div class="card of-card ${corOferenda(of)}${aberta ? '' : ' recolhida'}${admin && u.editar !== of.id ? ' com-enc' : ''}" id="of-${of.id}">`;
  if (admin && u.editar === of.id) {
    h += `<form class="row" data-form="ofed" data-id="${of.id}" autocomplete="off">
      <label class="field grow">Título<input type="text" name="titulo" maxlength="120" required value="${esc(of.titulo)}"></label>
      <label class="field" style="flex:0 1 170px">Data<input type="date" name="data" required value="${of.data}"></label>
      <label class="field grow">Responsável<select name="resp" required>${opcoesPessoas(of.responsavelId)}</select></label>
      <label class="field grow">Sub-aba<select name="aba">${estado.oferendas.abas.filter((a) => !a.iemanja && !a.convites && !a.modelo).map((a) => `<option value="${a.id}" ${a.id === of.abaId ? 'selected' : ''}>${esc(a.nome)}</option>`).join('')}</select></label>
      <button class="btn small primary" type="submit">Salvar</button><button class="btn small" type="button" data-act="cancelarof">Cancelar</button></form>`;
  } else {
    const pend = of.itens.filter((i) => !situacao(i).completo).length;
    const enc = of.status === 'encerrado';
    // Admin: Encerrar (amarelo) ↔ Encerrado no topo, à direita do título; tocar de novo volta (visível, se já foi publicada).
    const btEnc = admin ? `<button class="btn small st-bt encerrar of-enc${enc ? ' ligado' : ''}" data-act="statusof" data-id="${of.id}" data-v="${enc ? (of.publicada ? 'publicado' : 'aguardando') : 'encerrado'}" aria-pressed="${enc}">${enc ? 'Encerrado' : 'Encerrar'}</button>` : '';
    // Admin: interruptor "Visível para todos" — ligado, a corrente vê e doa; desligado, só os admins veem.
    // Fica ao lado da barra de doações (na oferenda com uma linha por pessoa, acima de "Exibir no resumo").
    const visivel = admin && !enc ? `<label class="of-sw"><input type="checkbox" role="switch" data-act="ofvisivel" data-id="${of.id}" ${of.status === 'publicado' ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span>Visível para todos</label>` : '';
    const comBarra = !of.porMedium && !of.bloqueada && of.itens.length;
    // Cabeçalho primeiro (faixa colorida no topo do card; tocar recolhe/expande).
    const resumo = aberta ? '' : resumoRecolhida(of);
    h += `<button class="datehead of-cab" data-act="dobrarof" data-id="${of.id}" aria-expanded="${aberta}"><span class="eyebrow">Oferenda · ${dataBR(of.data)}<span class="of-seta" aria-hidden="true">${aberta ? '▾' : '▸'}</span></span><span class="dia of-titulo">${esc(of.titulo)}</span>
        <span class="of-cab-l"><span class="ent">${esc(Dia(of.data))}</span>${of.responsavel ? `<span class="of-resp">Responsável: <b>${esc(of.responsavel)}</b></span>` : ''}</span>
        ${resumo ? `<span class="of-resumo">${resumo}</span>` : ''}</button>${btEnc}`;
    if (!aberta) return h + `</div>`;
    h += `
      ${!admin && of.status === 'rascunho' ? `<div class="of-topo">${etiqueta('rascunho')}</div>` : ''}
      ${barraDoacoes(of, comBarra && visivel ? `<span class="of-pct-sw">${visivel}</span>` : '')}
      ${of.porMedium && !of.bloqueada ? barrasMediuns(of) : ''}
      ${!comBarra ? visivel : ''}
      ${admin && of.porMedium ? `<label class="of-sw"><input type="checkbox" role="switch" data-act="ofresumo" data-id="${of.id}" ${of.noResumo ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span>Exibir no resumo <span class="muted">(tabela Oferendas por pessoa)</span></label>` : ''}
      <p class="muted" style="margin:0;font-size:.88rem">${of.porMedium && !of.bloqueada ? `Uma linha por pessoa ·${(of.mediuns || []).length} pessoas${of.itens.length ? ' · ' : ''}` : ''}${of.bloqueada ? 'Lista bloqueada no momento.' : of.porMedium && !of.itens.length ? '' : of.itens.length ? `${of.itens.length} ${of.itens.length === 1 ? 'item' : 'itens'} · ${pend ? `${pend} com doação pendente` : 'todos com doadores'}` : 'Nenhum item ainda.'}</p>`;
  }
  // Bloqueada: para a corrente, itens ocultos. O admin continua vendo e alterando.
  const bloqueada = of.status === 'rascunho' && !admin;
  // No fim da oferenda aberta, "Recolher" (para não precisar voltar ao cabeçalho numa lista longa).
  const recolher = u.editar !== of.id ? `<button class="btn link small of-dobra" data-act="dobrarof" data-id="${of.id}" aria-expanded="true">▴ Recolher</button>` : '';
  if (bloqueada) return h + recolher + `</div>`;
  if (of.porMedium) h += blocoMediuns(of, admin);
  // Cadastrar item fica no topo da lista (também na oferenda com uma linha por pessoa, que aceita o item de Todos).
  if (admin) {
    h += `<details class="of-novo"${u.novoItem === of.id ? ' open' : ''}><summary>+ Adicionar item</summary>
      <form class="row" data-form="item" data-of="${of.id}" autocomplete="off">${camposItem({}, null, of.porMedium ? 'Todos da lista' : '')}<button class="btn primary" type="submit">Adicionar</button></form></details>`;
  }
  const eu = estado.oferendas.eu;
  h += listaItens(of.itens, { p: '', eu, admin, ref: of, podeDoar: of.status === 'publicado' && pode('oferendas:doar') && !travadaPara(of, eu.chave), opcoesDoador,
    ...(of.porMedium ? { todosRotulo: 'Todos da lista', todosN: (of.mediuns || []).length } : {}) });
  return h + rodapeOferenda(of, admin) + recolher + `</div>`;
}

// Compartilhar, editar e excluir (aparece também com a oferenda minimizada).
function rodapeOferenda(of, admin) {
  if (!admin) return '';   // compartilhar, editar e excluir: só admin
  const u = U();
  // Os 4 botões lado a lado, do mesmo tamanho.
  return `<div class="of-rod">${botoesCompartilhar(of)}
    ${u.editar !== of.id ? `<button class="btn" data-act="editarof" data-id="${of.id}">Editar</button>
      ${estado.confirm === 'of:' + of.id ? `<button class="btn danger" data-act="delof" data-id="${of.id}">Confirmar exclusão</button>` : `<button class="btn" data-act="askdel" data-k="of:${of.id}">Excluir</button>`}` : ''}</div>${painelCompartilhar(of)}`;
}

function listaDaAba(aba) {
  // Alunos (para "doação por alguém"): só quem administra e pode ver os alunos.
  if (pode('oferendas:gerenciar') && pode('alunos:ver') && estado.alunos === null) { estado.alunos = undefined; carregarAlunos(); }
  const admin = pode('oferendas:gerenciar');
  const lista = daAba(aba);
  const hj = hoje();
  const proximas = lista.filter((o) => o.data >= hj);
  const anteriores = lista.filter((o) => o.data < hj).reverse();
  let h = blocoDetalhes(aba.id, aba.detalhes, admin, 'ofdetsalvar');
  if (admin) {
    // Começa minimizado; abre ao tocar no título (aberto já se a sub-aba ainda não tiver nenhuma oferenda).
    const novaAberta = U().novaAberta ?? !lista.length;
    h += `<div class="card adm"><button class="grp-h dobra" data-act="dobrarnova" aria-expanded="${novaAberta}"><h2>＋ Nova oferenda</h2><span class="count"><span class="seta" aria-hidden="true">${novaAberta ? '▾' : '▸'}</span></span></button>`;
    const r = U().novaRascunho || {};
    if (novaAberta) h += `<form id="f-of" class="row" autocomplete="off">
      <label class="field grow">Título<input type="text" id="of-titulo" maxlength="120" required placeholder="Ex.: Oferenda de Iemanjá" value="${esc(r.titulo || '')}"></label>
      <label class="field" style="flex:0 1 170px">Data<input type="date" id="of-data" required value="${esc(r.data || '')}"></label>
      <label class="field grow">Responsável<select id="of-resp" required>${opcoesPessoas(r.responsavelId || '')}</select></label>
      <label class="check" style="flex-basis:100%;align-items:flex-start"><input type="checkbox" id="of-pormedium" data-act="pormedium" style="margin-top:3px" ${U().novaPorMedium ? 'checked' : ''}><span>Uma linha para cada pessoa<br><span class="muted" style="font-size:.85rem">Em cada linha o admin confere o pagamento (Pago / Não pago) e a entrega (Pendente / Entregue), e pode tirar quem não participa.</span></span></label>
      <div class="of-grupos" id="of-grupos" ${U().novaPorMedium ? '' : 'hidden'}><span class="muted" style="font-size:.85rem;flex-basis:100%">De quais grupos vêm as pessoas (Médiuns = médium, extra, passe, cambone, senha e curimba). Quem for cadastrado depois entra sozinho:</span>
        ${chipsGrupos('grupo', 'grupoof', U().novaGrupos || GRUPOS_CORRENTE)}</div>
      <button class="btn primary" type="submit">Criar</button></form>`;
    h += `</div>`;
  }
  // Encerradas antigas que ainda não baixaram (só o admin as vê): contam no título e baixam ao abrir.
  const faltam = admin ? anterioresFora(aba) : 0;
  if (!lista.length && !faltam) return h + `<div class="card empty"><p class="muted">${admin ? 'Nenhuma oferenda nesta sub-aba. Crie a primeira acima.' : 'Nenhuma oferenda aberta para doação nesta sub-aba.'}</p></div>`;
  h += `<div class="of-sec"><h2><span aria-hidden="true">🕯️</span> Próximas oferendas</h2><span class="of-sec-n">${proximas.length}</span></div>`;
  h += proximas.map((o) => cardOferenda(o, admin)).join('');
  if (!proximas.length) h += `<div class="card empty"><p class="muted">Nenhuma oferenda marcada para os próximos dias.</p></div>`;
  if (faltam && U().anteriores) abrirOferendasAnteriores();
  if (anteriores.length || faltam) {
    h += `<details class="anteriores"${U().anteriores ? ' open' : ''}><summary>Oferendas anteriores (${anteriores.length + faltam})</summary>${anteriores.map((o) => cardOferenda(o, admin)).join('')}${faltam ? '<div class="loading">Carregando…</div>' : ''}</details>`;
  }
  return h;
}

function janelaNova() {
  const r = U().novaConfirma ? U().novaRascunho : null;
  if (!r) return '';
  return `<div class="modal-fundo" role="dialog" aria-modal="true" aria-labelledby="nova-t"><div class="modal"><h3 id="nova-t">Criar esta oferenda?</h3><p style="margin:0"><b>${esc(r.titulo)}</b> em ${dataBR(r.data)}, na sub-aba <b>${esc(abaAtiva().nome)}</b>.</p>
    <div class="row" style="justify-content:flex-end;gap:8px"><button class="btn" data-act="ofnovanao">Voltar</button><button class="btn primary" data-act="ofnovasim">Criar</button></div></div></div>`;
}

export function render() {
  const carregandoLista = veLista() && estado.oferendas === null;
  const carregandoIem = veIemanja() && estado.iemanja === null;
  if (carregandoLista) carregarOferendas();
  if (carregandoIem) carregarIemanja();
  if (carregandoLista || carregandoIem) return `<div class="loading">Carregando oferendas…</div>`;
  // Veio do + infos de um evento na aba Geral: abre a sub-aba Eventos (convites.js abre o evento).
  if (estado.ofAbaConvites) { estado.ofAbaConvites = false; const a = subabas().find((x) => x.convites); if (a) U().aba = a.id; }
  const aba = abaAtiva();
  if (!aba) return `<section class="panel">${cardVisivel()}<div class="card empty"><p class="muted">Nenhuma oferenda disponível.</p></div></section>`;
  return `<section class="panel">${barraAbas(aba)}${cardMeusCompromissos()}${aba.iemanja ? iemanja.conteudo() : aba.modelo ? iemanja.conteudo(aba.id, aba.nome) : aba.convites ? convites.conteudo() : listaDaAba(aba)}${veLista() ? cardPorPessoa() : ''}${cardVisivel()}${janelaEntregue()}${janelaAba()}${janelaNova()}</section>`;
}

// Janela "Confirmar entrega" da caixinha de entregue da linha do item: OK marca, Cancelar deixa como está.
function janelaEntregue() {
  const { of, item } = U().confEntregue ? achar(U().confEntregue) : {};
  if (!item) return '';
  const resp = esc(responsaveisItem(item, true));
  return `<div class="modal-fundo" role="dialog" aria-modal="true" aria-labelledby="ent-t"><div class="modal">
    <h3 id="ent-t">Confirmar entrega</h3>
    <p style="margin:0">Confirma que <b>${esc(item.nome)}</b> da ${esc(of.titulo)} foi entregue?${resp ? `<br><span class="muted">Responsáveis: ${resp}</span>` : ''}</p>
    <div class="row" style="justify-content:flex-end;gap:8px"><button class="btn" data-act="entcancelar">Cancelar</button><button class="btn primary" data-act="entregue" data-id="${item.id}" data-v="1">OK</button></div>
  </div></div>`;
}

export const cliques = {
  ...cliquesAbas,
  ...cliquesMediuns,
  ...cliquesCompartilhar,
  ...iemanja.cliques,
  ...convites.cliques,
  catdobra: dobrarCategoria,
  iemver(el) { U().aba = el.dataset.aba || subabas().find((a) => a.iemanja)?.id; iemanja.cliques.iemver(el); },
  ofnovanao() { U().novaConfirma = false; avisar(); },
  async ofnovasim() {
    const { titulo, data, responsavelId, porMedium, grupos } = U().novaRascunho;
    U().novaConfirma = false;
    if (await acaoOferendas('salvar', { titulo, data, responsavelId, abaId: abaAtiva().id, porMedium, ...(porMedium ? { grupos } : {}) })) {
      U().novaRascunho = null; U().novaPorMedium = false; U().novaGrupos = null;
      toast(porMedium ? 'Oferenda criada com uma linha para cada pessoa. Toque em Publicar para a corrente ver.' : 'Oferenda criada. Adicione os itens e toque em Publicar para a corrente ver.');
      // A oferenda recém-criada já vem aberta (as outras continuam recolhidas).
      const nova = estado.oferendas.oferendas.filter((o) => o.porMedium === porMedium && o.titulo === titulo.replace(/\s+/g, ' ').trim() && o.data === data).pop();
      if (nova) U().abertas = [...new Set([...(U().abertas || []), nova.id])];
    }
    avisar();
  },
  ofdetsalvar(el) { return salvarDetalhes((detalhes) => acaoOferendas('abaDetalhes', { id: el.dataset.id, detalhes })); },
  // Ao abrir, recarrega as turmas (uma turma nova no cadastro já aparece nos grupos).
  dobrarmeus() { U().meusAberto = !U().meusAberto; avisar(); },
  dobrarnova() {
    U().novaAberta = !(U().novaAberta ?? !daAba(abaAtiva()).length); avisar();
    if (U().novaAberta && pode('alunos:ver')) carregarAlunos();
  },
  // Item da oferenda: abre (mostra entrega, doadores, Vou doar e os botões do admin) e recolhe.
  dobraritem(el) {
    const set = new Set(U().itensAbertos || []);
    if (set.has(el.dataset.id)) set.delete(el.dataset.id); else set.add(el.dataset.id);
    U().itensAbertos = [...set];
    avisar();
  },
  ofmais(el) {
    const { item } = achar(el.dataset.id);
    const eu = estado.oferendas.eu;
    const minha = item.doacoes.find((d) => d.chave === eu.chave)?.quantidade || 0;
    const falta = situacao(item).falta;
    if (falta <= 0) return;
    const q = arred(minha + passoLevar(falta));
    doarItem(item.id, q);
    avisoLevar(item, q);
  },
  ofmenos(el) {
    const { item } = achar(el.dataset.id);
    const minha = item.doacoes.find((d) => d.chave === estado.oferendas.eu.chave)?.quantidade || 0;
    if (minha > 0) { const q = arred(Math.max(0, minha - 1)); doarItem(item.id, q); avisoLevar(item, q); }
  },
  async pormais(el) { await porAlguem(el, +1); },
  async pormenos(el) { await porAlguem(el, -1); },
  async todosdel(el) {
    estado.confirm = null;
    if (await acaoOferendas('itemTodos', { id: el.dataset.item, todos: false })) toast('O item deixou de ser de todos.');
  },
  async pordel(el) {
    estado.confirm = null;
    if (await acaoOferendas('doarPor', { itemId: el.dataset.item, chave: el.dataset.chave, quantidade: 0 })) toast('Doação excluída.');
  },
  async entregue(el) {
    U().confEntregue = null;
    if (await acaoOferendas('entregue', { id: el.dataset.id, entregue: el.dataset.v === '1' })) toast(el.dataset.v === '1' ? 'Item marcado como entregue.' : 'Entrega desfeita.');
  },
  // Caixinha de entregue na linha do item: abre a janela de confirmação.
  askentregue(el) { U().confEntregue = el.dataset.id; avisar(); },
  entcancelar() { U().confEntregue = null; avisar(); },
  editaritem(el) { U().editarItem = el.dataset.id; avisar(); },
  cancelaritem() { U().editarItem = null; avisar(); },
  async delitem(el) { estado.confirm = null; if (await acaoOferendas('excluirItem', { id: el.dataset.id })) toast('Item excluído.'); },
  editarof(el) { U().editar = el.dataset.id; avisar(); },
  cancelarof() { U().editar = null; avisar(); },
  // Tabela do admin: tocar no número mostra (ou esconde) as pessoas.
  estolho(el) { U().estOlho = U().estOlho === el.dataset.k ? null : el.dataset.k; avisar(); },
  // Seus compromissos → abre a oferenda e rola até ela.
  vercomp(el) {
    const id = el.dataset.id;
    U().aba = achar(id).of?.abaId;
    U().abertas = [...new Set([...(U().abertas || []), id])];
    avisar();
    setTimeout(() => document.getElementById('of-' + id)?.scrollIntoView({ block: 'start' }), 0);
  },
  dobrarof(el) {
    const set = new Set(U().abertas || []);
    if (set.has(el.dataset.id)) set.delete(el.dataset.id); else set.add(el.dataset.id);
    U().abertas = [...set];
    avisar();
  },
  async statusof(el) {
    const t = { publicado: 'Oferenda visível para todos: a corrente já pode ver e doar.', encerrado: 'Oferenda encerrada: saiu da lista da corrente.', aguardando: 'Oferenda reaberta: só os admins veem.' };
    if (await acaoOferendas('status', { id: el.dataset.id, status: el.dataset.v })) toast(t[el.dataset.v]);
  },
  async delof(el) { estado.confirm = null; if (await acaoOferendas('excluir', { id: el.dataset.id })) toast('Oferenda excluída.'); },
};

async function porAlguem(el, delta) {
  const { item } = achar(el.dataset.item);
  const d = item?.doacoes.find((x) => x.chave === el.dataset.chave);
  if (!d) return;
  const falta = situacao(item).falta;
  if (delta > 0 && falta <= 0) return;
  const q = arred(Math.max(0, Number(d.quantidade) + (delta > 0 ? passoLevar(falta) : -1)));
  await acaoOferendas('doarPor', { itemId: item.id, chave: d.chave, quantidade: q });
}

export const mudancas = {
  ...mudancasAbas,
  ...mudancasMediuns,
  ...iemanja.mudancas,
  ...convites.mudancas,
  // "Exibir no resumo": a oferenda por pessoa entra (ou sai) da tabela do admin.
  // "Visível para todos": ligado publica (a corrente vê e doa); desligado, só os admins veem.
  async ofvisivel(t) {
    if (await acaoOferendas('status', { id: t.dataset.id, status: t.checked ? 'publicado' : 'aguardando' })) toast(t.checked ? 'Oferenda visível para todos: a corrente já pode ver e doar.' : 'Oferenda escondida: só os admins veem.');
  },
  async ofresumo(t) {
    if (await acaoOferendas('resumo', { id: t.dataset.id, noResumo: t.checked })) toast(t.checked ? 'A oferenda aparece no resumo.' : 'A oferenda saiu do resumo.');
  },
  // "No dia do evento" esconde a data; "Escolher data" mostra.
  modoentrega(t) {
    const campo = t.closest('form').querySelector('input[name=entrega]');
    campo.closest('label').hidden = t.value !== 'data';
    if (t.value === 'data') campo.focus();
  },
};

// Depois de tocar em + / − no item: o que a pessoa vai levar.
export function avisoLevar(item, q) {
  const ate = item.entrega ? ` até ${dataBR(item.entrega).slice(0, 5)}` : '';
  toast(q > 0 ? `Você vai levar ${qtdTxt(q, item.unidade)}: ${item.nome}${ate}.` : `Você não vai mais levar ${item.nome}.`);
}

// Formulários (criar oferenda, editar, adicionar/editar item).
export async function enviar(form) {
  if (form.dataset.form?.startsWith('iem') || form.dataset.form === 'festacfg') return iemanja.enviar(form);
  if (form.dataset.form?.startsWith('cv')) return convites.enviar(form);
  const v = (n) => form.elements[n]?.value ?? '';
  if (form.id === 'f-of') {
    const titulo = document.getElementById('of-titulo').value, data = document.getElementById('of-data').value;
    const responsavelId = document.getElementById('of-resp').value;
    const porMedium = document.getElementById('of-pormedium').checked;
    const grupos = gruposParaEnviar([...form.querySelectorAll('input[name=grupo]:checked')].map((x) => x.value));
    if (!data) { toast('Escolha a data.'); return; }
    if (!responsavelId) { toast('Escolha o responsável.'); return; }
    if (porMedium && !grupos.length) { toast('Escolha pelo menos um grupo (corrente ou alunos).'); return; }
    U().novaRascunho = { titulo, data, responsavelId, porMedium, grupos };
    U().novaConfirma = true;
    avisar();
    return;
  }
  if (form.dataset.form === 'ofed') {
    if (!v('resp')) { toast('Escolha o responsável.'); return; }
    if (await acaoOferendas('salvar', { id: form.dataset.id, titulo: v('titulo'), data: v('data'), responsavelId: v('resp'), abaId: v('aba') })) { U().editar = null; toast('Oferenda salva.'); avisar(); }
    return;
  }
  // Pessoa da corrente (id) ou aluno ('a:' + id).
  const nomeDe = (pessoa) => (pessoa.startsWith('a:') ? [...(estado.alunos?.alunos || []), ...(estado.alunos?.grupoOferenda || [])].find((a) => 'a:' + a.id === pessoa)?.nome || ''
    : estado.pessoas.find((p) => p.id === pessoa)?.nome || '');
  if (form.dataset.form === 'porpessoa') {
    const pessoa = v('pessoa');
    // Todos: cada pessoa da lista fica responsável pelo item (sem quantidade por pessoa).
    if (pessoa === 'todos') {
      if (await acaoOferendas('itemTodos', { id: form.dataset.item, todos: true })) toast('O item agora é de todos da lista.');
      return;
    }
    const qtd = Number(v('qtd'));
    if (!pessoa) { toast('Escolha a pessoa.'); return; }
    if (!(qtd > 0)) { toast('Informe a quantidade.'); return; }
    if (await acaoOferendas('doarPor', { itemId: form.dataset.item, pessoaId: pessoa, quantidade: qtd })) toast(`Doação de ${nomeDe(pessoa)} registrada.`);
    return;
  }
  if (form.dataset.form === 'addmedium') {
    const pessoa = v('pessoa');
    if (!pessoa) { toast('Escolha a pessoa.'); return; }
    if (await acaoOferendas('incluirMedium', { oferendaId: form.dataset.of, pessoaId: pessoa })) toast(`${nomeDe(pessoa)} entrou na lista.`);
    return;
  }
  const entrega = v('modo') === 'data' ? v('entrega') : '';
  if (v('modo') === 'data' && !entrega) { toast('Escolha a data da entrega.'); return; }
  if (!v('unidade')) { toast('Escolha a unidade.'); return; }
  const dados = { nome: v('nome'), quantidade: Number(v('qtd')), unidade: v('unidade'), entrega,
    ...(form.elements.todos ? { todos: form.elements.todos.checked } : {}) };
  if (form.dataset.form === 'item') {
    U().novoItem = form.dataset.of;
    U().abertas = [...new Set([...(U().abertas || []), form.dataset.of])];   // continua aberta para cadastrar mais
    if (await acaoOferendas('item', { oferendaId: form.dataset.of, ...dados })) {
      toast('Item adicionado.');
      document.querySelector(`form[data-form=item][data-of="${form.dataset.of}"] input[name=nome]`)?.focus();
    }
  } else if (form.dataset.form === 'itemed') {
    if (await acaoOferendas('item', { id: form.dataset.id, ...dados })) { U().editarItem = null; toast('Item salvo.'); avisar(); }
  }
}
