// Tela "Reformas": recado da direção, administradores da aba, saldo (aportes − itens) e as pendências da reforma em três
// grupos (Em andamento, Backlog, Concluído). Editor = root ou administrador da aba: muda a mensagem, o Visível para todos
// e os itens; só o root mexe nos administradores e nos aportes. Toda ação pede confirmação antes de enviar.

import { estado, carregarReformas, acaoReformas, avisar } from '../estado.js';
import { esc, toast, hoje, dShort, ajustarRolagem } from '../util.js';
import { centavos, reais } from '/shared/ervas.js';
import { centavosMaterial } from '/shared/reformas.js';

const R = (v) => reais(centavos(v));
// "1.250,50", "1250,50", "1250.50" ou "1.250" (ponto de milhar) → número.
const numero = (s) => { const t = String(s ?? '').trim().replace(/\s|R\$/g, ''); return Number(t.includes(',') || /^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '').replace(',', '.') : t); };
const qtd = (n) => Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
const contaMaterial = (m) => `${qtd(m.quantidade)} × ${R(m.valorUnit)}`;
const GRUPOS = [['andamento', '🔨', 'Em andamento'], ['backlog', '📋', 'Backlog'], ['concluido', '✅', 'Concluído']];

// Estado só desta tela (volta ao padrão ao abrir a aba).
// editaMsg: textarea da mensagem aberto · admAberto/saldoAberto: blocos abertos · form: 'aporte' | 'item' | null
// fechado: grupos de pendências minimizados · itemAberto: itens de backlog expandidos
// pessoaFechada: responsáveis minimizados em Em andamento ('' = sem responsável)
// visao: 'item' (lista única com situação e custo) | 'status' (três grupos) · filtro: situação escolhida na visão por item ('' = todas)
// matAberto: itens com a lista de materiais aberta · mat: formulário de material aberto { itemId, id (null = novo), n (muda a cada um salvo) }
const PADRAO = () => ({ editaMsg: false, admAberto: false, saldoAberto: false, form: null, fechado: {}, itemAberto: {}, pessoaFechada: {}, matAberto: {}, mat: null, visao: 'item', filtro: '', salvando: false });
const ui = PADRAO();
export function limpar() { Object.assign(ui, PADRAO()); }

// ---------- peças ----------
function topo(F) {
  const sw = F.podeEditar ? `<label class="of-sw rf-vis"><input type="checkbox" role="switch" data-act="rfpublicar" ${F.publicada ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><span>Visível para todos</span></label>` : '';
  return `<div class="rf-topo"><h2>🏗️ Reformas</h2>${sw}</div>`;
}

function mensagem(F) {
  if (ui.editaMsg) {
    return `<div class="card rf-msg editando"><form id="f-rf-msg" data-rascunho data-id="msg" autocomplete="off">
      <label class="field">Mensagem<textarea id="rf-msg" rows="4" maxlength="1000" placeholder="Escreva um recado">${esc(F.mensagem || '')}</textarea></label>
      <div class="pp-bts"><button type="button" class="btn small" data-act="rfmsgcancelar">Cancelar</button><button class="btn small primary" type="submit">Salvar</button></div></form></div>`;
  }
  if (!F.mensagem) {
    return F.podeEditar ? '<button type="button" class="card rf-msg vazio" data-act="rfmsgeditar"><span>✎ Escreva um recado</span><small class="muted">Aparece em destaque no topo para quem vê a aba.</small></button>' : '';
  }
  return `<div class="card rf-msg"><span class="rf-aspas" aria-hidden="true">“</span><p>${esc(F.mensagem)}</p>
    ${F.podeEditar ? '<button type="button" class="btn small pp-ico rf-ed" data-act="rfmsgeditar" aria-label="Editar a mensagem">✎</button>' : ''}</div>`;
}

function admins(F) {
  const ab = ui.admAberto;
  const cab = `<button class="grp-h dobra" data-act="rfadm" aria-expanded="${ab}" aria-label="${ab ? 'Minimizar' : 'Expandir'} Administradores"><h3>👥 Administradores</h3>
    <span class="count">${F.admins.length} <span class="seta" aria-hidden="true">${ab ? '▾' : '▸'}</span></span></button>`;
  // O ＋ Item fica à vista mesmo com o bloco minimizado.
  const novo = `<div class="rf-novo">${formItem(F)}</div>`;
  if (!ab) return `<div class="card adm rf-adm">${cab}${novo}</div>`;
  const chips = F.admins.length
    ? `<div class="rf-chips">${F.admins.map((a) => `<span class="rf-chip">${esc(a.nome)}${F.ehRoot ? `<button type="button" class="rf-chip-x" data-act="rfadmrem" data-id="${esc(a.id)}" aria-label="Tirar ${esc(a.nome)}">−</button>` : ''}</span>`).join('')}</div>`
    : '<p class="muted" style="margin:0">Só o root edita por enquanto.</p>';
  const livres = (F.pessoas || []).filter((p) => !F.admins.some((a) => String(a.id) === String(p.id)));
  const add = F.ehRoot ? `<div class="rf-add"><select id="rf-adm-sel" aria-label="Pessoa para administrar"><option value="">Escolher pessoa…</option>${livres.map((p) => `<option value="${esc(p.id)}">${esc(p.nome)}</option>`).join('')}</select>
    <button type="button" class="btn small primary pp-ico" data-act="rfadmadd" aria-label="Adicionar administrador">＋</button></div>` : '';
  return `<div class="card adm rf-adm">${cab}${chips}${add}${novo}</div>`;
}

function saldo(F) {
  const ab = F.ehRoot && ui.saldoAberto;
  const cls = F.saldo < 0 ? 'tr-neg' : 'tr-pos';
  const aportes = F.aportes || [];
  const lista = !ab ? '' : aportes.length
    ? `<ul class="rf-aportes">${aportes.map((a) => `<li><div><b>${R(a.valor)}</b><span>${esc(a.nome)}</span></div><small class="muted">${esc(dShort(a.data))}</small>
        <button type="button" class="btn small pp-ico pp-del" data-act="rfaporterem" data-id="${esc(a.id)}" aria-label="Tirar aporte de ${esc(a.nome)}">−</button></li>`).join('')}</ul>`
    : '<p class="muted" style="margin:0">Nenhum aporte ainda.</p>';
  const form = F.ehRoot && ui.form === 'aporte' ? `<form id="f-rf-aporte" class="rf-form" data-rascunho data-id="aporte" autocomplete="off">
      <label class="field">Valor (R$)<input type="text" id="rf-ap-valor" inputmode="decimal" placeholder="0,00" required></label>
      <label class="field">Nome<input type="text" id="rf-ap-nome" maxlength="80" required></label>
      <label class="field">Data<input type="date" id="rf-ap-data" value="${hoje()}" required></label>
      <div class="pp-bts"><button type="button" class="btn small" data-act="rfformfechar">Cancelar</button><button class="btn small primary" type="submit">Salvar aporte</button></div></form>` : '';
  const bt = F.ehRoot && ui.form !== 'aporte' ? '<button type="button" class="btn small" data-act="rfaporteform">＋ Aporte</button>' : '';
  const corpo = `<span class="eyebrow">Saldo${F.ehRoot ? ` <span class="seta" aria-hidden="true">${ab ? '▾' : '▸'}</span>` : ''}</span>
    <b class="rf-saldo-v ${cls}">${R(F.saldo)}</b>
    <small class="muted">Aportes ${R(F.totalAportes)} − Itens ${R(F.totalItens)}</small>`;
  const cab = F.ehRoot
    ? `<button type="button" class="rf-saldo-bt" data-act="rfsaldo" aria-expanded="${ab}" aria-label="Saldo: ver os aportes">${corpo}</button>`
    : `<div class="rf-saldo-bt estatico">${corpo}</div>`;
  return `<div class="card rf-saldo">${cab}${lista}${bt}${form}</div>`;
}

function opcoesResp(F, atual) {
  const ps = F.pessoas || [];
  const falta = atual && !ps.some((p) => String(p.id) === String(atual.id)) ? [atual] : [];
  return `<option value="">Sem responsável</option>${[...falta, ...ps].map((p) => `<option value="${esc(p.id)}"${String(p.id) === String(atual?.id) ? ' selected' : ''}>${esc(p.nome)}</option>`).join('')}`;
}

function formMaterial(it, m) {
  return `<form id="f-rf-mat" class="rf-form rf-mat-form" data-rascunho data-id="${esc(it.id)}:${esc(m?.id || 'novo')}:${ui.mat.n}" autocomplete="off">
    <label class="field">Material<input type="text" id="rf-mt-nome" maxlength="120" value="${esc(m?.nome || '')}" required></label>
    <div class="rf-dupla"><label class="field">Quantidade<input type="text" id="rf-mt-qtd" inputmode="decimal" value="${m ? String(m.quantidade).replace('.', ',') : '1'}" required></label>
      <label class="field">Valor unitário (R$)<input type="text" id="rf-mt-valor" inputmode="decimal" placeholder="0,00" value="${m ? Number(m.valorUnit).toFixed(2).replace('.', ',') : ''}" required></label></div>
    <div class="pp-bts"><button type="button" class="btn small" data-act="rfmatfechar">${m ? 'Cancelar' : 'Fechar'}</button><button class="btn small primary" type="submit">Salvar material</button></div></form>`;
}

// Lista de materiais do item (minimizada): quem só lê não vê o bloco vazio.
function materiais(F, it) {
  const ed = F.podeEditar;
  const lista = it.materiais || [];
  if (!ed && !lista.length) return '';
  const ab = !!ui.matAberto[it.id];
  const cab = `<button type="button" class="rf-mats-h" data-act="rfmats" data-id="${esc(it.id)}" aria-expanded="${ab}" aria-label="${ab ? 'Minimizar' : 'Expandir'} materiais de ${esc(it.nome)}"><span>🧱 Materiais</span>
    <span class="count">${lista.length} <span class="seta" aria-hidden="true">${ab ? '▾' : '▸'}</span></span></button>`;
  if (!ab) return `<div class="rf-mats">${cab}</div>`;
  const emForm = ed && ui.mat?.itemId === it.id ? ui.mat : null;
  const linhas = lista.map((m) => (emForm?.id === m.id ? `<li class="editando">${formMaterial(it, m)}</li>`
    : `<li><div><b>${esc(m.nome)}</b><small class="muted">${contaMaterial(m)}</small></div><span class="rf-mat-v">${reais(centavosMaterial(m))}</span>
      ${ed ? `<span class="rf-mat-bts"><button type="button" class="btn small pp-ico" data-act="rfmateditar" data-id="${esc(it.id)}" data-mat="${esc(m.id)}" aria-label="Editar ${esc(m.nome)}">✎</button><button type="button" class="btn small pp-ico pp-del" data-act="rfmatrem" data-id="${esc(it.id)}" data-mat="${esc(m.id)}" aria-label="Remover ${esc(m.nome)}">✕</button></span>` : ''}</li>`)).join('');
  const corpo = lista.length
    ? `<ul class="rf-mats-l"${emForm?.id ? '' : ' data-rolar="5.4"'}>${linhas}</ul><div class="rf-mats-t"><span>Total dos materiais</span><b>${R(it.valor)}</b></div>`
    : '<p class="muted" style="margin:0">Nenhum material ainda. Com materiais, o custo do item é a soma deles.</p>';
  const add = !ed ? '' : emForm && !emForm.id ? formMaterial(it, null)
    : `<button type="button" class="btn small" data-act="rfmatnovo" data-id="${esc(it.id)}">＋ Material</button>`;
  return `<div class="rf-mats">${cab}${corpo}${add}</div>`;
}

function cartao(F, it, { compacto = false, semResp = false, porItem = false } = {}) {
  const [, ico, situacao] = GRUPOS.find(([k]) => k === it.status);
  if (porItem && !ui.itemAberto[it.id]) {
    return `<button type="button" class="rf-item rf-item-lin" data-act="rfitem" data-id="${esc(it.id)}" aria-expanded="false">
      <b class="rf-lin-n">${esc(it.nome)}</b><b class="rf-lin-v">${R(it.valor)}</b>
      <span class="rf-lin-s"><span class="rf-sit">${ico} ${situacao}</span>${it.responsavelId ? `<span>👤 ${esc(it.responsavelNome)}</span>` : ''}</span><span class="seta" aria-hidden="true">▸</span></button>`;
  }
  if (compacto && !ui.itemAberto[it.id]) {
    return `<button type="button" class="rf-item rf-item-mini" data-act="rfitem" data-id="${esc(it.id)}" aria-expanded="false">
      <b class="rf-item-mini-n">${esc(it.nome)}</b>
      <span class="rf-item-mini-v">${R(it.valor)}</span>
      <span class="seta" aria-hidden="true">▸</span></button>`;
  }
  const ed = F.podeEditar;
  const resp = it.responsavelId ? { id: it.responsavelId, nome: it.responsavelNome } : null;
  const titulo = compacto || porItem
    ? `<button type="button" class="rf-item-tog" data-act="rfitem" data-id="${esc(it.id)}" aria-expanded="true"><b>${esc(it.nome)}</b><span class="seta" aria-hidden="true">▾</span></button>`
    : `<b>${esc(it.nome)}</b>`;
  const meta = `<div class="rf-meta"><span>${R(it.valor)}</span><span>${esc(dShort(it.data))}</span>${porItem && !ed ? `<span>${ico} ${situacao}</span>` : ''}${!ed && !semResp ? `<span>${resp ? '👤 ' + esc(resp.nome) : 'Sem responsável'}</span>` : ''}</div>`;
  const ctl = !ed ? '' : `<div class="rf-ctl">
    <select data-act="rfstatus" data-id="${esc(it.id)}" aria-label="Status de ${esc(it.nome)}">${GRUPOS.map(([k, , n]) => `<option value="${k}"${k === it.status ? ' selected' : ''}>${n}</option>`).join('')}</select>
    <select data-act="rfresp" data-id="${esc(it.id)}" aria-label="Responsável por ${esc(it.nome)}">${opcoesResp(F, resp)}</select></div>`;
  return `<div class="rf-item"><div class="rf-item-h">${titulo}${ed ? `<button type="button" class="btn small pp-ico pp-del" data-act="rfitemrem" data-id="${esc(it.id)}" aria-label="Remover ${esc(it.nome)}">✕</button>` : ''}</div>${meta}${ctl}${materiais(F, it)}</div>`;
}

function porPessoa(F, lista) {
  const mapa = new Map();
  for (const it of lista) {
    const k = it.responsavelId || '';
    if (!mapa.has(k)) mapa.set(k, { id: k, nome: it.responsavelNome || 'Sem responsável', itens: [] });
    mapa.get(k).itens.push(it);
  }
  const grupos = [...mapa.values()].sort((a, b) => {
    if (!a.id && b.id) return 1;
    if (a.id && !b.id) return -1;
    return a.nome.localeCompare(b.nome, 'pt-BR');
  });
  return grupos.map((g) => {
    const ab = !ui.pessoaFechada[g.id];
    return `<div class="rf-pessoa">
    <button type="button" class="rf-pessoa-h" data-act="rfpessoa" data-id="${esc(g.id)}" aria-expanded="${ab}" aria-label="${ab ? 'Minimizar' : 'Expandir'} ${esc(g.nome)}"><span>${g.id ? '👤 ' : ''}${esc(g.nome)}</span>
      <span class="count">${g.itens.length} <span class="seta" aria-hidden="true">${ab ? '▾' : '▸'}</span></span></button>
    ${ab ? g.itens.map((i) => cartao(F, i, { semResp: true })).join('') : ''}
  </div>`;
  }).join('');
}

function formItem(F) {
  if (ui.form !== 'item') return '<button type="button" class="btn small" data-act="rfitemform">＋ Item</button>';
  return `<form id="f-rf-item" class="rf-form" data-rascunho data-id="item" autocomplete="off">
    <label class="field">Nome<input type="text" id="rf-it-nome" maxlength="120" required></label>
    <div class="rf-dupla"><label class="field">Valor estimado (R$)<input type="text" id="rf-it-valor" inputmode="decimal" placeholder="0,00"></label>
      <label class="field">Data<input type="date" id="rf-it-data" value="${hoje()}" required></label></div>
    <small class="muted">Vai cadastrar os materiais? Deixe o valor em branco: o custo será a soma deles.</small>
    <div class="rf-dupla"><label class="field">Status<select id="rf-it-status">${GRUPOS.map(([k, , n]) => `<option value="${k}"${k === 'backlog' ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
      <label class="field">Responsável<select id="rf-it-resp">${opcoesResp(F, null)}</select></label></div>
    <div class="pp-bts"><button type="button" class="btn small" data-act="rfformfechar">Cancelar</button><button class="btn small primary" type="submit">Salvar item</button></div></form>`;
}

// Visão por item: quanto custa cada situação (tocar filtra) e uma lista única, em ordem alfabética.
function porItem(F) {
  const soma = (lista) => reais(lista.reduce((s, i) => s + centavos(i.valor), 0));
  const de = (k) => F.itens.filter((i) => i.status === k);
  const resumo = GRUPOS.map(([k, ico, nome]) => `<button type="button" class="rf-res rf-g-${k}" data-act="rffiltro" data-k="${k}" aria-pressed="${ui.filtro === k}">
    <span>${ico} ${nome}</span><b>${soma(de(k))}</b><small class="muted">${de(k).length} ${de(k).length === 1 ? 'item' : 'itens'}</small></button>`).join('');
  const lista = (ui.filtro ? de(ui.filtro) : [...F.itens]).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true }));
  const linhas = lista.map((i) => `<div class="rf-g-${i.status}">${cartao(F, i, { porItem: true })}</div>`).join('') || '<p class="muted" style="margin:0">Nada aqui.</p>';
  const rotulo = ui.filtro ? GRUPOS.find(([k]) => k === ui.filtro)[2] : 'Todos os itens';
  return `<div class="rf-ress" role="group" aria-label="Filtrar por situação">${resumo}</div>
    <div class="card rf-lista">${linhas}<div class="rf-mats-t rf-lista-t"><span>Custo estimado · ${rotulo}</span><b>${soma(lista)}</b></div></div>`;
}

function pendencias(F) {
  const visoes = `<div class="seg" role="group" aria-label="Como ver as pendências">${[['item', 'Por item'], ['status', 'Por status']].map(([k, t]) => `<button type="button" data-act="rfvisao" data-v="${k}" aria-pressed="${ui.visao === k}">${t}</button>`).join('')}</div>`;
  const grupos = ui.visao === 'item' ? porItem(F) : GRUPOS.map(([k, ico, nome]) => {
    const lista = F.itens.filter((i) => i.status === k);
    const ab = !ui.fechado[k];
    const corpo = !ab ? ''
      : !lista.length ? '<p class="muted" style="margin:0">Nada aqui.</p>'
      : k === 'andamento' ? porPessoa(F, lista)
      : lista.map((i) => cartao(F, i, { compacto: k === 'backlog' })).join('');
    return `<div class="card rf-grupo rf-g-${k}"><button class="grp-h dobra" data-act="rfgrupo" data-k="${k}" aria-expanded="${ab}" aria-label="${ab ? 'Minimizar' : 'Expandir'} ${nome}"><h3>${ico} ${nome}</h3>
      <span class="count">${lista.length} <span class="seta" aria-hidden="true">${ab ? '▾' : '▸'}</span></span></button>
      ${corpo}</div>`;
  }).join('');
  return `<div class="rf-sec-h"><h3 class="rf-sec">Pendências</h3>${visoes}</div>${grupos}`;
}

export function render() {
  const F = estado.reformas;
  if (F === null) { carregarReformas(); return '<div class="loading">Carregando as reformas…</div>'; }
  if (F.erro) return `<div class="card"><p class="erro">${esc(F.erro)}</p><button class="btn" data-act="rfrecarregar">Tentar de novo</button></div>`;
  setTimeout(ajustarRolagem, 0);
  return `<section class="panel rf-tela">${topo(F)}${mensagem(F)}${F.podeEditar ? admins(F) : ''}${saldo(F)}${pendencias(F)}</section>`;
}

// ---------- ações (todas pedem confirmação) ----------
async function enviarAcao(op, dados, aviso) {
  if (ui.salvando) return false;
  ui.salvando = true;
  const ok = await acaoReformas(op, dados);
  ui.salvando = false;
  if (ok && aviso) toast(aviso);
  return ok;
}
const materialDe = (el) => {
  const it = estado.reformas.itens.find((i) => i.id === el.dataset.id);
  return { it, m: it?.materiais.find((x) => x.id === el.dataset.mat) };
};
const nomeDe = (F, id) => F.itens.find((i) => i.id === id)?.nome || 'este item';

export const cliques = {
  rfrecarregar() { estado.reformas = null; avisar(); },
  rfmsgeditar() { ui.editaMsg = true; avisar(); },
  rfmsgcancelar() { ui.editaMsg = false; avisar(); },
  rfadm() { ui.admAberto = !ui.admAberto; avisar(); },
  rfsaldo() { if (!estado.reformas?.ehRoot) return; ui.saldoAberto = !ui.saldoAberto; avisar(); },
  rfgrupo(el) { ui.fechado[el.dataset.k] = !ui.fechado[el.dataset.k]; avisar(); },
  rfpessoa(el) { ui.pessoaFechada[el.dataset.id] = !ui.pessoaFechada[el.dataset.id]; avisar(); },
  rfitem(el) { ui.itemAberto[el.dataset.id] = !ui.itemAberto[el.dataset.id]; avisar(); },
  rfvisao(el) { ui.visao = el.dataset.v; avisar(); },
  rffiltro(el) { ui.filtro = ui.filtro === el.dataset.k ? '' : el.dataset.k; avisar(); },
  rfmats(el) {
    const id = el.dataset.id;
    ui.matAberto[id] = !ui.matAberto[id];
    if (!ui.matAberto[id] && ui.mat?.itemId === id) ui.mat = null;
    avisar();
  },
  rfmatnovo(el) { ui.mat = { itemId: el.dataset.id, id: null, n: 0 }; avisar(); document.getElementById('rf-mt-nome')?.focus(); },
  rfmateditar(el) { ui.mat = { itemId: el.dataset.id, id: el.dataset.mat, n: 0 }; avisar(); },
  rfmatfechar() { ui.mat = null; avisar(); },
  async rfmatrem(el) {
    const { it, m } = materialDe(el);
    if (!m) return;
    const fim = it.materiais.length === 1 ? 'Sem materiais, o item volta ao valor estimado do cadastro.' : 'O custo do item e o saldo são recalculados.';
    if (!confirm(`Remover "${m.nome}" dos materiais de "${it.nome}"? ${fim}`)) return;
    await enviarAcao('materialRem', { id: m.id }, 'Material removido.');
  },
  rfaporteform() { ui.form = 'aporte'; ui.saldoAberto = true; avisar(); },
  rfitemform() { ui.form = 'item'; avisar(); },
  rfformfechar() { ui.form = null; avisar(); },
  async rfadmadd() {
    const sel = document.getElementById('rf-adm-sel');
    if (!sel?.value) { toast('Escolha uma pessoa.'); return; }
    const nome = sel.selectedOptions[0].textContent;
    if (!confirm(`Tornar ${nome} administrador(a) da aba Reformas?`)) return;
    await enviarAcao('adminAdd', { pessoaId: sel.value }, 'Administrador adicionado.');
  },
  async rfadmrem(el) {
    const a = estado.reformas.admins.find((x) => String(x.id) === el.dataset.id);
    if (!confirm(`Tirar ${a?.nome || 'esta pessoa'} dos administradores da aba Reformas?`)) return;
    await enviarAcao('adminRem', { pessoaId: el.dataset.id }, 'Administrador removido.');
  },
  async rfaporterem(el) {
    const a = estado.reformas.aportes.find((x) => x.id === el.dataset.id);
    if (!confirm(`Excluir o aporte de ${a ? R(a.valor) + ' (' + a.nome + ')' : 'esta pessoa'}? O saldo é recalculado.`)) return;
    await enviarAcao('aporteRem', { id: el.dataset.id }, 'Aporte excluído.');
  },
  async rfitemrem(el) {
    if (!confirm(`Remover "${nomeDe(estado.reformas, el.dataset.id)}" das pendências? O saldo é recalculado.`)) return;
    await enviarAcao('itemRem', { id: el.dataset.id }, 'Item removido.');
  },
};

// Interruptor e combos dos cartões (change).
async function editarItem(t, campo, valor, rotulo) {
  const F = estado.reformas;
  const it = F.itens.find((i) => i.id === t.dataset.id);
  if (!it) return;
  if (!confirm(`Mudar ${rotulo} de "${it.nome}"?`)) { avisar(); t.value = campo === 'status' ? it.status : (it.responsavelId ?? ''); return; }
  await enviarAcao('itemEditar', { id: it.id, [campo]: valor }, 'Item atualizado.');
}
export const mudancas = {
  async rfpublicar(t) {
    const on = t.checked;
    if (!confirm(on ? 'Deixar a aba Reformas visível para todos?' : 'Deixar a aba Reformas visível só para quem administra?')) { t.checked = !on; return; }
    await enviarAcao('publicar', { publicada: on }, on ? 'Reformas visível para todos.' : 'Reformas visível só para quem administra.');
  },
  rfstatus(t) { return editarItem(t, 'status', t.value, 'o status'); },
  rfresp(t) { return editarItem(t, 'responsavelId', t.value || null, 'o responsável'); },
};

// ---------- formulários (Enter ou Salvar) ----------
export async function enviar(form) {
  let focar = '';
  const v = (id) => document.getElementById(id)?.value ?? '';
  if (form.id === 'f-rf-msg') {
    const texto = v('rf-msg').trim();
    if (!confirm(texto ? 'Salvar a mensagem?' : 'Apagar a mensagem?')) return;
    if (await enviarAcao('mensagem', { texto }, 'Mensagem salva.')) ui.editaMsg = false;
  } else if (form.id === 'f-rf-aporte') {
    const valor = numero(v('rf-ap-valor'));
    const nome = v('rf-ap-nome').replace(/\s+/g, ' ').trim();
    if (!(valor > 0) || !nome) { toast('Informe um valor maior que zero e o nome.'); return; }
    if (!confirm(`Registrar o aporte de ${R(valor)} (${nome})? O saldo é recalculado.`)) return;
    if (await enviarAcao('aporteAdd', { valor, nome, data: v('rf-ap-data') }, 'Aporte registrado.')) ui.form = null;
  } else if (form.id === 'f-rf-item') {
    const valor = numero(v('rf-it-valor'));
    const nome = v('rf-it-nome').replace(/\s+/g, ' ').trim();
    const semValor = !v('rf-it-valor').trim();
    if (!nome) { toast('Informe o nome.'); return; }
    if (!(valor >= 0)) { toast('Valor estimado inválido.'); return; }
    if (!confirm(semValor ? `Adicionar "${nome}" às pendências? Em seguida, cadastre os materiais.` : `Adicionar "${nome}" (${R(valor)}) às pendências? O saldo é recalculado.`)) return;
    const antes = new Set(estado.reformas.itens.map((i) => i.id));
    const dados = { nome, valor, data: v('rf-it-data'), status: v('rf-it-status') };
    if (v('rf-it-resp')) dados.responsavelId = v('rf-it-resp');
    if (await enviarAcao('itemAdd', dados, 'Item adicionado.')) {
      ui.form = null;
      // Sem valor digitado: já abre a lista de materiais do item novo.
      const novo = semValor && estado.reformas.itens.find((i) => !antes.has(i.id));
      if (novo) {
        ui.fechado[novo.status] = false;
        ui.filtro = '';
        ui.pessoaFechada[novo.responsavelId || ''] = false;
        ui.itemAberto[novo.id] = ui.matAberto[novo.id] = true;
        ui.mat = { itemId: novo.id, id: null, n: 0 };
        focar = 'rf-mt-nome';
      }
    }
  } else if (form.id === 'f-rf-mat') {
    const it = estado.reformas.itens.find((i) => i.id === ui.mat?.itemId);
    if (!it) return;
    const { id } = ui.mat;
    const m = { nome: v('rf-mt-nome').replace(/\s+/g, ' ').trim(), quantidade: numero(v('rf-mt-qtd')), valorUnit: numero(v('rf-mt-valor')) };
    if (!m.nome || !(m.quantidade > 0) || !(m.valorUnit >= 0) || !v('rf-mt-valor').trim()) { toast('Informe o material, a quantidade e o valor unitário.'); return; }
    const conta = `"${m.nome}": ${contaMaterial(m)} = ${reais(centavosMaterial(m))}`;
    const troca = !it.materiais.length && it.valor > 0 ? ` O valor estimado (${R(it.valor)}) dá lugar à soma dos materiais.` : ' O saldo é recalculado.';
    if (!confirm(`${id ? 'Salvar' : 'Adicionar'} ${conta}?${troca}`)) return;
    if (await enviarAcao(id ? 'materialEditar' : 'materialAdd', id ? { id, ...m } : { itemId: it.id, ...m }, id ? 'Material atualizado.' : 'Material adicionado.')) {
      // Novo: o formulário segue aberto e limpo para o próximo material.
      ui.mat = id ? null : { ...ui.mat, n: ui.mat.n + 1 };
      if (!id) focar = 'rf-mt-nome';
    }
  }
  avisar();
  if (focar) {
    const campo = document.getElementById(focar);
    campo?.focus();
    // Lista com rolagem: mostra o material que acabou de entrar (depois do ajustarRolagem do render).
    setTimeout(() => { const l = campo?.closest('.rf-mats')?.querySelector('.rf-mats-l'); if (l) l.scrollTop = l.scrollHeight; }, 0);
  }
}
