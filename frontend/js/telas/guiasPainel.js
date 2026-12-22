// Compras (guias): painel do admin — pedidos por situação, por item e por mês, e os já feitos.

import { estado, avisar } from '../estado.js';
import { esc, toast } from '../util.js';
import { mesBR as mesDe } from '/shared/formato.js';
import { R, dia, plural, ui, rot, porPessoa, totalDe, itensDe, TELA, fazer, confirmado } from './guiasComum.js';

// ---------- pedidos por grupo ----------
// Cada grupo tem o seu pedido. Um pedido pode atender mais de um grupo (o que estava aberto antes dessa mudança):
// cada par pedido + grupo vira uma "rodada", com as linhas daquele grupo. Linhas sem grupo (grupo excluído) ficam em "Outros".
function rodadas(G) {
  const nomeGrupo = Object.fromEntries(G.grupos.map((g) => [g.id, g.descricao]));
  const R = [];
  G.pedidos.forEach((p) => {
    const ids = new Set();
    (p.grupos || []).forEach((pg) => {
      ids.add(pg.grupoId);
      R.push({ chave: `${p.numero}:${pg.grupoId}`, numero: p.numero, grupoId: pg.grupoId, nome: nomeGrupo[pg.grupoId] || 'Outros',
        criadoEm: pg.criadoEm || p.criadoEm, encerradoEm: pg.encerradoEm, linhas: p.linhas.filter((l) => l.grupoId === pg.grupoId) });
    });
    const soltas = p.linhas.filter((l) => !ids.has(l.grupoId));
    if (soltas.length) R.push({ chave: `${p.numero}:`, numero: p.numero, grupoId: null, nome: 'Outros', criadoEm: p.criadoEm, encerradoEm: p.encerradoEm || p.criadoEm, linhas: soltas });
  });
  return R;
}

const proximoNumero = (G) => Math.max(0, ...G.pedidos.map((p) => p.numero)) + 1;

const sitLinha = (l) => (l.pago ? 'paga' : l.pix === 'pendente' ? 'pendente' : l.pix === 'vencida' ? 'vencida'
  : l.pix === 'cancelada' || l.pix === 'estornada' ? 'cancelada' : 'semlink');

// Situação de cada linha e a da pessoa (a pior das linhas dela): define a cor da faixa à esquerda e o selo.
const SIT = {
  vencida: { ordem: 0, rot: 'Atrasado', cls: 'atr' }, semlink: { ordem: 1, rot: 'Sem link', cls: 'canc' },
  cancelada: { ordem: 2, rot: 'Cancelado', cls: 'canc' }, pendente: { ordem: 3, rot: 'Pendente', cls: 'pend' },
  paga: { ordem: 4, rot: 'Pago', cls: 'ok' },
};

const seloSit = (k) => `<span class="gp-sit gp-sit-${SIT[k].cls}">${SIT[k].rot}</span>`;

function situacao(x) {
  const ks = [...new Set(x.linhas.map(sitLinha))];
  const pior = ks.sort((a, b) => SIT[a].ordem - SIT[b].ordem)[0];
  return { k: pior, ordem: SIT[pior].ordem, unica: ks.length === 1 };
}

// Quem precisa de atenção primeiro (atrasado, sem link, cancelado), depois pendente e, no fim, quem pagou tudo.
const porSituacao = (linhas) => porPessoa(linhas).map((x) => ({ ...x, sit: situacao(x) }))
  .sort((a, b) => a.sit.ordem - b.sit.ordem || a.nome.localeCompare(b.nome, 'pt-BR'));

// Lista compacta para o celular: uma faixa por pessoa (cor da situação à esquerda), separadas por borda.
// O selo da situação aparece uma vez: no nome, quando todas as linhas da pessoa estão na mesma situação;
// senão, em cada linha. Dentro do grupo, a linha não repete o nome do grupo ("Guias · Guia verde" vira "Guia verde")
// e, com um item só, o valor fica só no total da pessoa.
function listaPedido(linhas, grupo = '') {
  if (!linhas.length) return '<p class="muted" style="margin:0">Nenhum pedido feito ainda.</p>';
  const pessoas = porSituacao(linhas);
  const semGrupo = (d) => (grupo && d.startsWith(grupo + ' · ') ? d.slice(grupo.length + 3) : d);
  return `<div class="gp-lista">${pessoas.map((p) => `<div class="gp-row gp-sit-borda-${SIT[p.sit.k].cls}">
    <div class="gp-row-h"><b>${esc(p.nome)}</b>${p.sit.unica ? seloSit(p.sit.k) : ''}<b class="gp-row-t">${R(p.total)}</b></div>
    ${p.linhas.map((l) => {
      const podeCancelar = !l.pago && l.pix !== 'pendente';
      const x = !podeCancelar ? '' : (estado.confirm === 'gl:' + l.id
        ? `<button class="btn small danger" data-act="guiacancelar" data-id="${l.id}">${rot('cancelar', 'Cancelar?', 'Cancelando…')}</button>`
        : `<button class="btn small link gp-x" data-act="askdel" data-k="gl:${l.id}" aria-label="Cancelar este pedido">✕</button>`);
      const pg = l.pixDireto
        ? `<button class="btn small ${l.pago ? '' : 'primary'}" data-act="guiamarcarpago" data-id="${l.id}" data-pago="${l.pago ? '0' : '1'}">${l.pago ? 'Pago ✓' : 'Marcar pago'}</button>`
        : '';
      return `<div class="gp-row-l"><span class="gp-desc">${l.quantidade}x ${esc(semGrupo(l.descricao))}${p.sit.unica ? '' : ' ' + seloSit(sitLinha(l))}</span>
      <span class="gp-val">${p.linhas.length > 1 ? R(l.valor * l.quantidade) : ''}</span>
      ${pg}${x}</div>`;
    }).join('')}
  </div>`).join('')}</div>
    <div class="meu-tot"><span>${plural(pessoas.length, 'pessoa', 'pessoas')} · ${plural(itensDe(linhas), 'item', 'itens')}</span><b>${R(totalDe(linhas))}</b></div>`;
}

// Visão por item (a descrição do item do grupo): quanto foi pedido de cada um e por quem. Cada item começa minimizado
// e mostra a quantidade total, quantas pessoas e o valor; aberto, cada pessoa com a quantidade e a situação.
// Ordem: o item mais pedido primeiro.
function porItem(linhas, grupo) {
  const semGrupo = (d) => (grupo && d.startsWith(grupo + ' · ') ? d.slice(grupo.length + 3) : d);
  const m = new Map();
  linhas.forEach((l) => {
    const nome = semGrupo(l.descricao);
    const k = nome.toLocaleLowerCase('pt-BR');
    if (!m.has(k)) m.set(k, { nome, linhas: [], qtd: 0, total: 0 });
    const x = m.get(k);
    x.linhas.push(l);
    x.qtd += l.quantidade;
    x.total += l.valor * l.quantidade;
  });
  return [...m.values()].sort((a, b) => b.qtd - a.qtd || a.nome.localeCompare(b.nome, 'pt-BR'));
}

// Painel do grupo: um bloco por item, cada um com dois quadradinhos — Pago (verde) e Pendente (amarelo; tudo o que
// ainda não foi pago: link aguardando, atrasado, cancelado ou sem link), com quantas unidades. Tocar num deles abre,
// embaixo do item, a lista normal (por pessoa, com a situação de cada uma); tocar de novo fecha. Um aberto por grupo.
function itensDoPedido(chave, grupo, linhas) {
  const aberto = ui.itemSel[chave];
  const itens = porItem(linhas, grupo);
  return `<div class="gp-itens">${itens.map((it) => {
    const pagas = it.linhas.filter((l) => l.pago);
    const pend = it.linhas.filter((l) => !l.pago);
    const un = (L) => L.reduce((a, l) => a + l.quantidade, 0);
    const quadro = (k, rot, cls, L) => {
      const sel = aberto?.item === it.nome && aberto.k === k;
      return `<button type="button" class="pf-of-total ${cls}${sel ? ' selecionado' : ''}" data-act="guiaitemsit" data-g="${esc(chave)}" data-item="${esc(it.nome)}" data-k="${k}" aria-expanded="${sel}" aria-label="${esc(it.nome)}: ${un(L)} ${rot.toLowerCase()}" ${L.length ? '' : 'disabled'}><b>${un(L)}</b><span>${rot} · ${R(totalDe(L))}</span></button>`;
    };
    const lista = aberto?.item === it.nome ? (aberto.k === 'paga' ? pagas : pend) : null;
    return `<div class="gp-item">
      <div class="gp-item-t"><b>${esc(it.nome)}</b><span class="muted">${it.qtd}x · ${R(it.total)}</span></div>
      <div class="pf-of-totais gp-item-q">${quadro('paga', 'Pago', 'as-q-ok', pagas)}${quadro('pend', 'Pendente', 'as-q-pend', pend)}</div>
      ${lista?.length ? listaPedido(lista, grupo) : ''}
    </div>`;
  }).join('')}</div>`;
}

// Mês (AAAA-MM) da linha no horário de Brasília e o nome dele ("Novembro de 2026").
const nomeMes = (m) => { const t = new Date(m + '-15T12:00:00').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }); return t[0].toUpperCase() + t.slice(1); };

function agrupar(lista, chave) {
  const m = new Map();
  lista.forEach((x) => { const k = chave(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); });
  return m;
}

// O pedido de cada grupo: aberto (com o Encerrar) ou fechado (com o Novo pedido).
function statusGrupo(g, R0, prox) {
  const r = R0.find((x) => x.grupoId === g.id && x.numero === g.aberto && !x.encerradoEm);
  if (r) {
    const k = 'genc:' + g.id;
    return `<div class="gp-status"><span><b>${esc(g.descricao)}</b> <span class="badge new">Aberto</span> nº ${r.numero} <span class="muted">desde ${dia(r.criadoEm)} · ${plural(porPessoa(r.linhas).length, 'pessoa', 'pessoas')}</span></span>
      ${estado.confirm === k ? `<button class="btn small danger" data-act="guiaencerrar" data-id="${g.id}">${rot('encerrar', 'Confirmar encerramento', 'Encerrando…')}</button>` : `<button class="btn small danger" data-act="askdel" data-k="${k}">Encerrar pedido</button>`}</div>
      ${estado.confirm === k ? `<p class="muted gg-aviso">Depois de encerrar, ninguém pede mais itens de ${esc(g.descricao)} neste número. Os outros grupos continuam como estão.</p>` : ''}`;
  }
  const ultimo = R0.find((x) => x.grupoId === g.id && x.encerradoEm);
  const k = 'gnovo:' + g.id;
  return `<div class="gp-status"><span><b>${esc(g.descricao)}</b> <span class="muted">· nenhum pedido aberto${ultimo ? ` · último: nº ${ultimo.numero}, encerrado em ${dia(ultimo.encerradoEm)}` : ''}</span></span>
    ${estado.confirm === k ? `<button class="btn small primary" data-act="guianovo" data-id="${g.id}">${rot('novo', `Confirmar novo pedido nº ${prox}`, 'Abrindo…')}</button>` : `<button class="btn small primary" data-act="askdel" data-k="${k}">Novo pedido nº ${prox}</button>`}</div>
    ${estado.confirm === k ? `<p class="muted gg-aviso">O pedido novo passa a receber os pedidos de ${esc(g.descricao)}. O número não volta atrás.</p>` : ''}`;
}

// Um grupo dentro do mês: os itens (Pago / Pendente, com quantidade e valor; tocar abre quem pediu) e a lista completa
// por pessoa. Sem grupo (grupo excluído): os itens juntos pela descrição inteira.
function grupoMes(m, gid, nome, L) {
  const k = `${m}|${gid}`;
  const grupo = gid ? nome : '';
  const nums = [...new Set(L.map((l) => l.numero))].sort((a, b) => a - b);
  const sel = ui.painelSel[k] === 'todos';
  const n = porPessoa(L).length;
  return `<div class="as-grupo"><div class="as-grupo-h"><b>${esc(nome)}</b><span class="muted">${nums.length === 1 ? 'pedido' : 'pedidos'} nº ${nums.join(', ')}</span></div>
    ${itensDoPedido(k, grupo, L)}
    <button type="button" class="btn link small gp-todos" data-act="guiaquadro" data-id="${esc(k)}" data-k="todos" aria-expanded="${sel}">${sel ? '▾ Recolher a lista por pessoa' : `▸ Lista completa por pessoa (${n})`}</button>
    ${sel ? listaPedido(L, grupo) : ''}
    <div class="meu-tot"><span>${plural(n, 'pessoa', 'pessoas')} · ${plural(itensDe(L), 'unidade', 'unidades')}</span><b>${R(totalDe(L))}</b></div></div>`;
}

// Pedidos e pagamentos (último bloco da sub-aba Pedidos, começa minimizado; junta o antigo Painel de pedidos e o
// Pedidos e pagamentos do ASAAS):
// no topo, o pedido de cada grupo (Encerrar / Novo pedido); embaixo, tudo o que foi pedido, separado por mês (o mais
// recente aberto, os outros minimizados com quantidade e valor). Dentro do mês, cada grupo com os seus itens.
export function cardPainel(G) {
  const ab = ui.painelAberto;
  const cab = `<button class="grp-h dobra" data-act="guiapainel" aria-expanded="${ab}"><h2>Pedidos e pagamentos</h2>
    <span class="count">${plural(G.grupos.length, 'grupo', 'grupos')} <span class="seta" aria-hidden="true">${ab ? '▾' : '▸'}</span></span></button>`;
  // Minimizado: só o cabeçalho (nada é calculado).
  if (!ab) return `<div class="card adm" ${TELA}>${cab}</div>`;
  const R0 = rodadas(G);
  const prox = proximoNumero(G);
  const status = G.grupos.length ? `<div class="gp-st-lista">${G.grupos.map((g) => statusGrupo(g, R0, prox)).join('')}</div>` : '';
  const linhas = G.pedidos.flatMap((p) => p.linhas.map((l) => ({ ...l, numero: p.numero })));
  const nomes = new Map(G.grupos.map((g) => [g.id, g.descricao]));
  const meses = [...agrupar(linhas, (l) => mesDe(l.criadoEm))].sort((a, b) => (a[0] < b[0] ? 1 : -1));
  const corpo = meses.length ? meses.map(([m, L], i) => {
    const aberto = (i === 0) !== ui.meses.has(m);
    const h = `<button class="grp-h dobra gp-grupo-h" data-act="guiames" data-m="${m}" aria-expanded="${aberto}"><h3>${nomeMes(m)}</h3>
      <span class="count">${plural(itensDe(L), 'unidade', 'unidades')} · ${R(totalDe(L))} <span class="seta" aria-hidden="true">${aberto ? '▾' : '▸'}</span></span></button>`;
    if (!aberto) return `<div class="gp-grupo">${h}</div>`;
    const porGrupo = agrupar(L.filter((l) => nomes.has(l.grupoId)), (l) => l.grupoId);
    const soltas = L.filter((l) => !nomes.has(l.grupoId));
    const grupos = G.grupos.filter((g) => porGrupo.has(g.id)).map((g) => grupoMes(m, g.id, g.descricao, porGrupo.get(g.id))).join('')
      + (soltas.length ? grupoMes(m, '', 'Sem grupo', soltas) : '');
    return `<div class="gp-grupo">${h}<div class="gp-grupo-c">${grupos}</div></div>`;
  }).join('') : '<p class="muted" style="margin:0">Nenhum pedido feito ainda.</p>';
  return `<div class="card adm${ui.ocupado ? ' gi-ocupado' : ''}" ${TELA}>${cab}${status}<div class="gp-grupos">${corpo}</div></div>`;
}

// Pedidos encerrados: por grupo e número, do mais recente para o mais antigo; cada um começa minimizado.
export function cardFeitos(G) {
  const feitos = rodadas(G).filter((r) => r.encerradoEm && r.linhas.length);
  let h = `<div class="card adm${ui.ocupado ? ' gi-ocupado' : ''}" ${TELA}><div class="grp-h"><h2>Pedidos encerrados</h2><span class="count">${feitos.length}</span></div>`;
  if (!feitos.length) return h + '<p class="muted" style="margin:0">Nenhum pedido encerrado ainda.</p></div>';
  return h + feitos.map((p) => {
    const aberto = ui.feitos.has(p.chave);
    return `<div class="hist-compra"><button class="hc-topo" data-act="guiafeito" data-n="${p.chave}" aria-expanded="${aberto}">
      <span class="hc-tit">${esc(p.nome)} · Pedido nº ${p.numero}</span><span class="hc-tot">${R(totalDe(p.linhas))} <span class="seta" aria-hidden="true">${aberto ? '▾' : '▸'}</span></span>
      <span class="muted hc-sub">encerrado em ${dia(p.encerradoEm)} · ${plural(porPessoa(p.linhas).length, 'pessoa', 'pessoas')}</span></button>
      ${aberto ? listaPedido(p.linhas, p.nome) : ''}</div>`;
  }).join('') + '</div>';
}

export const cliquesPainel = {
  guiafeito(el) { const n = el.dataset.n; if (ui.feitos.has(n)) ui.feitos.delete(n); else ui.feitos.add(n); avisar(); },
  guiaitemsit(el) {
    const { g, item, k } = el.dataset;
    const a = ui.itemSel[g];
    ui.itemSel[g] = a && a.item === item && a.k === k ? null : { item, k };
    avisar();
  },
  guiaquadro(el) { const g = el.dataset.id; ui.painelSel[g] = ui.painelSel[g] === el.dataset.k ? null : el.dataset.k; avisar(); },
  guiapainel() { ui.painelAberto = !ui.painelAberto; avisar(); },
  guiames(el) { const m = el.dataset.m; if (ui.meses.has(m)) ui.meses.delete(m); else ui.meses.add(m); avisar(); },
  async guiaencerrar(el) { if (await confirmado('genc:' + el.dataset.id, 'encerrar', { grupoId: el.dataset.id })) toast('Pedido do grupo encerrado.'); },
  async guianovo(el) { if (await confirmado('gnovo:' + el.dataset.id, 'novo', { grupoId: el.dataset.id })) toast('Novo pedido aberto para o grupo.'); },
  async guiamarcarpago(el) {
    const pago = el.dataset.pago === '1';
    if (await fazer('marcarPago', { id: el.dataset.id, pago })) toast(pago ? 'Marcado como pago.' : 'Pagamento desmarcado.');
  },
};
