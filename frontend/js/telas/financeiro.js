// Aba "Financeiro" (o root e quem tem a aba ASAAS no perfil, como o Admin financeiro): os blocos ADMIN FINANCEIRO —
// Festa de Iemanjá (no topo), CPJ - Pgto atrasado (veio da aba Geral), Links de pagamento (os links das Compras por grupo, com o Cancelar) e, da
// sub-aba ASAAS, Buscar por valor, Cartão de crédito e Retorno do ASAAS (o código e o estado deles ficam em asaas.js;
// os formulários vão para lá pelo main.js, pelo data-form).
// Sem chamada nova: os atrasos vêm na abertura do app e o resto na mesma leitura da aba ASAAS (estado.asaas).
// A Festa de Iemanjá é a exceção: lê os dois links da festa na conta A (GET ?lista=festaIemanja, estado.festa).

import { estado, pode, carregarAsaas, carregarFesta, salvarFesta, acaoAsaas, avisar } from '../estado.js';
import { esc, toast } from '../util.js';
import { centavos, reais } from '/shared/ervas.js';
import { cardAtrasos, cliquesAtrasos } from './giraAtrasos.js';
import { cardBusca, cardCredito, cardEventos, cliques as cliquesAsaas, mudancas as mudancasAsaas, limpar as limparAsaas } from './asaas.js';

const R = (v) => reais(centavos(v));
const quando = (iso) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const STATUS = { pendente: ['Aguardando pagamento', 'new'], paga: ['Paga', 'pleno'], vencida: ['Vencida', 're'], cancelada: ['Cancelada', 're'], estornada: ['Estornada', 're'] };
const badge = (s) => { const [t, c] = STATUS[s] || [s, '']; return `<span class="badge ${c}">${esc(t)}</span>`; };
// Cancelar: só quem tem ASAAS → Editar (o servidor confere).
const editar = () => pode('asaas:editar');
const plural = (n, s, p) => `${n} ${n === 1 ? s : p}`;

// links/festa: bloco aberto; sel/festaSel: grupo → quadradinho aberto; festaCfg: Período e descrições aberto
const ui = { links: true, sel: {}, festa: true, festaSel: {}, festaCfg: false };
export function limpar() { ui.links = true; ui.sel = {}; ui.festa = true; ui.festaSel = {}; ui.festaCfg = false; limparAsaas(); }

// Junta em grupos mantendo a ordem em que aparecem (a lista já vem da mais nova para a mais antiga).
function juntar(lista, chave) {
  const m = new Map();
  lista.forEach((x) => { const k = chave(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); });
  return [...m.entries()];
}

function linhaCobranca(c) {
  return `<li>
    <span class="as-l1"><b>${esc(c.nome)}</b>${c.conta === 'B' ? ' <span class="badge new" title="Conta B do ASAAS">Doação · conta B</span>' : ''}${c.forma === 'UNDEFINED' ? ' <span class="badge new" title="A pessoa escolhe na fatura">Pix ou cartão</span>' : ''}${badge(c.status)}</span>
    ${c.itens?.length ? `<span class="as-l2">${esc(c.itens.join(', '))}</span>` : ''}
    <span class="as-l2 muted">Pedido nº ${c.pedido} · gerado ${quando(c.criadoEm)}${c.pagoEm ? ' · pago ' + quando(c.pagoEm) : c.status === 'pendente' && c.vencimento ? ' · vence ' + new Date(c.vencimento + 'T12:00:00').toLocaleDateString('pt-BR') : ''}${c.link ? ` · <a href="${esc(c.link)}" target="_blank" rel="noopener">link</a>` : ''}</span>
    <span class="as-l3"><b>${R(c.valor)}</b>${c.status === 'pendente' && editar()
      ? (estado.confirm === 'asc:' + c.id ? `<button class="btn small danger" data-act="fincancelar" data-id="${c.id}">Cancelar link e itens</button>` : `<button class="btn small danger" data-act="askdel" data-k="asc:${c.id}">Cancelar</button>`)
      : ''}</span></li>`;
}

// Quadradinhos de situação em cada grupo: verde pago, amarelo pendente, cinza cancelado, vermelho atrasado e laranja estornado.
// Tocar abre a lista daquela situação embaixo; tocar de novo fecha.
const QUADROS = [
  ['paga', 'Pago', 'as-q-ok', (c) => c.status === 'paga'],
  ['pendente', 'Pendente', 'as-q-pend', (c) => c.status === 'pendente'],
  ['cancelada', 'Cancelado', 'as-q-canc', (c) => c.status === 'cancelada'],
  ['vencida', 'Atrasado', 'as-q-atr', (c) => c.status === 'vencida'],
  // Estornado (laranja): só aparece no grupo que tem algum, para os quatro de sempre não virarem duas linhas.
  ['estornada', 'Estornado', 'as-q-est', (c) => c.status === 'estornada'],
];
function grupoCobrancas(nome, cs) {
  const sel = ui.sel[nome];
  const aberto = QUADROS.find((q) => q[0] === sel);
  const lista = aberto ? cs.filter(aberto[3]) : [];
  return `<div class="as-grupo"><div class="as-grupo-h"><b>${esc(nome)}</b><span class="muted">${cs.length} ${cs.length === 1 ? 'link' : 'links'}</span></div>
    <div class="pf-of-totais as-quadros${cs.some((c) => c.status === 'estornada') ? ' cinco' : ''}">${QUADROS.filter(([k, , , f]) => k !== 'estornada' || cs.some(f)).map(([k, rot, cls, f]) => {
      const n = cs.filter(f).length;
      return `<button type="button" class="pf-of-total ${cls}${sel === k ? ' selecionado' : ''}" data-act="finquadro" data-g="${esc(nome)}" data-k="${k}" aria-expanded="${sel === k}" aria-label="${esc(nome)}: ${n} ${rot.toLowerCase()}" ${n ? '' : 'disabled'}><b>${n}</b><span>${rot}</span></button>`;
    }).join('')}</div>
    ${aberto && lista.length ? `<ul class="as-lista">${lista.map(linhaCobranca).join('')}</ul>` : ''}</div>`;
}

// Links de pagamento: os últimos 100 links das Compras, um grupo por vez, cada um com os seus quadradinhos.
function cardLinks() {
  const A = estado.asaas;
  const titulo = '<h2><span aria-hidden="true">🔗</span> Links de pagamento</h2>';
  if (A === null) { carregarAsaas(); return `<div class="card adm adm-financeiro"><div class="grp-h">${titulo}</div><p class="muted" style="margin:0">Carregando…</p></div>`; }
  if (A.erro) return `<div class="card adm adm-financeiro"><div class="grp-h">${titulo}</div><p class="erro">${esc(A.erro)}</p><button class="btn" data-act="finatualizar">Tentar de novo</button></div>`;
  const L = A.cobrancas || [];
  const cab = `<button class="grp-h dobra" data-act="findobrar" aria-expanded="${ui.links}">${titulo}
    <span class="count">${plural(L.filter((c) => c.status === 'pendente').length, 'pendente', 'pendentes')} · ${L.length} <span class="seta" aria-hidden="true">${ui.links ? '▾' : '▸'}</span></span></button>`;
  if (!ui.links) return `<div class="card adm adm-financeiro">${cab}</div>`;
  if (!L.length) return `<div class="card adm adm-financeiro">${cab}<p class="muted" style="margin:0">Nenhum link de pagamento gerado ainda.</p></div>`;
  const grupos = juntar(L, (c) => (c.grupos?.length ? c.grupos.join(' + ') : 'Sem grupo'));
  return `<div class="card adm adm-financeiro">${cab}<div class="as-grupos">${grupos.map(([nome, cs]) => grupoCobrancas(nome, cs)).join('')}</div>
    <div class="cp-bts"><button class="btn" data-act="finatualizar"><span aria-hidden="true">↻</span> Atualizar</button></div></div>`;
}

// Festa de Iemanjá: corrente e alunos (e quem pagou sem estar no cadastro), cada grupo com os quadradinhos
// Pago / Pendente / Sem link; tocar abre a lista daquela situação.
const FESTA_Q = [['pago', 'Pago', 'as-q-ok'], ['pendente', 'Pendente', 'as-q-pend'], ['sem', 'Sem link', 'as-q-canc']];
const FESTA_G = [['corrente', 'Corrente'], ['alunos', 'Alunos'], ['fora', 'Fora do cadastro']];
const TIPO = { integral: 'Integral', parcial: 'Parcial' };
const data = (d) => (d ? new Date(d + 'T12:00:00').toLocaleDateString('pt-BR') : '');
function linhaFesta(p) {
  const cs = p.cobrancas || [];
  return `<li>
    <span class="as-l1"><b>${esc(p.nome)}</b>${cs.map((c) => `<span class="badge ${c.status === 'pago' ? 'pleno' : 'new'}">${TIPO[c.tipo]} · ${c.status === 'pago' ? 'pago' : 'pendente'}</span>`).join('')}</span>
    ${cs.map((c) => `<span class="as-l2 muted">${TIPO[c.tipo]} ${R(c.valor)}${c.status === 'pago' && c.pagoEm ? ' · pago ' + data(c.pagoEm) : c.vencimento ? ' · vence ' + data(c.vencimento) : ''}${c.link ? ` · <a href="${esc(c.link)}" target="_blank" rel="noopener">fatura</a>` : ''}</span>`).join('')}</li>`;
}
function grupoFesta(g, rot, ps) {
  const sel = ui.festaSel[g];
  const qs = g === 'fora' ? FESTA_Q.filter(([k]) => k !== 'sem') : FESTA_Q;
  const lista = sel ? ps.filter((p) => p.situacao === sel) : [];
  return `<div class="as-grupo"><div class="as-grupo-h"><b>${rot}</b><span class="muted">${plural(ps.length, 'pessoa', 'pessoas')}</span></div>
    <div class="pf-of-totais as-quadros ${qs.length === 3 ? 'tres' : 'dois'}">${qs.map(([k, r, cls]) => {
      const n = ps.filter((p) => p.situacao === k).length;
      return `<button type="button" class="pf-of-total ${cls}${sel === k ? ' selecionado' : ''}" data-act="festaquadro" data-g="${g}" data-k="${k}" aria-expanded="${sel === k}" aria-label="${rot}: ${n} ${r.toLowerCase()}" ${n ? '' : 'disabled'}><b>${n}</b><span>${r}</span></button>`;
    }).join('')}</div>
    ${lista.length ? `<ul class="as-lista">${lista.map(linhaFesta).join('')}</ul>` : ''}</div>`;
}
// Interruptor das consultas e Período e descrições: só quem tem ASAAS → Editar (o servidor confere); os outros veem o período.
function configFesta(F) {
  const C = F.config;
  const periodo = `Cobranças criadas de ${data(C.de)} a ${data(C.ate)}.`;
  if (!F.podeEditar) return `<p class="muted" style="margin:0;font-size:.85rem">${periodo}</p>`;
  return `<label class="of-sw"><input type="checkbox" role="switch" data-act="festaativo" ${C.ativo ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><b>Consultar o ASAAS</b></label>
    <div class="as-sub"><button type="button" class="as-sub-h" data-act="festacfg" aria-expanded="${ui.festaCfg}"><b>⚙️ Período e descrições</b>
      <span class="as-sub-x">${data(C.de)} a ${data(C.ate)} <span class="seta" aria-hidden="true">${ui.festaCfg ? '▾' : '▸'}</span></span></button>
    ${ui.festaCfg ? `<form class="as-sub-c" data-form="festacfg" autocomplete="off" style="display:grid;gap:8px;padding-top:10px">
      <p class="muted" style="margin:0;font-size:.85rem">Período pela data em que a cobrança foi criada no ASAAS. Descrição: o nome do link de pagamento na conta A (vale também o começo da descrição da cobrança). Trocar o período ou uma descrição lê tudo de novo.</p>
      <div class="as-datas"><label class="field">De<input type="date" name="de" value="${esc(C.de)}" required></label><label class="field">Até<input type="date" name="ate" value="${esc(C.ate)}" required></label></div>
      <label class="field">Descrição do link Integral<input type="text" name="integral" value="${esc(C.nomes.integral)}" maxlength="120" required></label>
      <label class="field">Descrição do link Pagamento Parcial<input type="text" name="parcial" value="${esc(C.nomes.parcial)}" maxlength="120" required></label>
      <div class="cp-bts"><button class="btn primary" type="submit">Salvar</button></div>
    </form>` : ''}</div>`;
}
function cardFesta() {
  const F = estado.festa;
  const titulo = '<h2><span aria-hidden="true">🌊</span> Festa de Iemanjá</h2>';
  if (F === null) { carregarFesta(); estado.festa = undefined; }
  if (!F) return `<div class="card adm adm-financeiro"><div class="grp-h">${titulo}</div><p class="muted" style="margin:0">Consultando…</p></div>`;
  if (F.erro) return `<div class="card adm adm-financeiro"><div class="grp-h">${titulo}</div><p class="erro">${esc(F.erro)}</p><button class="btn" data-act="festaatualizar">Tentar de novo</button></div>`;
  const dobra = (resumo) => `<button class="grp-h dobra" data-act="festadobrar" aria-expanded="${ui.festa}">${titulo}
    <span class="count">${resumo} <span class="seta" aria-hidden="true">${ui.festa ? '▾' : '▸'}</span></span></button>`;
  if (F.desligado) {
    const cab = dobra('desligado');
    if (!ui.festa) return `<div class="card adm adm-financeiro">${cab}</div>`;
    return `<div class="card adm adm-financeiro">${cab}<p class="muted" style="margin:0">Consultas ao ASAAS desligadas: o bloco não lê nada até ligar de novo.</p>${configFesta(F)}</div>`;
  }
  const todas = [...F.pessoas, ...F.fora];
  const n = (k) => todas.filter((p) => p.situacao === k).length;
  const cab = dobra(`${plural(n('pago'), 'pago', 'pagos')} · ${plural(n('pendente'), 'pendente', 'pendentes')}`);
  if (!ui.festa) return `<div class="card adm adm-financeiro">${cab}</div>`;
  const grupos = FESTA_G.map(([g, rot]) => [g, rot, todas.filter((p) => p.grupo === g)]).filter(([g, , ps]) => g !== 'fora' || ps.length);
  return `<div class="card adm adm-financeiro">${cab}
    ${F.avisos.map((a) => `<p class="muted" style="margin:0">${esc(a)}</p>`).join('')}
    <div class="as-grupos">${grupos.map(([g, rot, ps]) => grupoFesta(g, rot, ps)).join('')}</div>
    <p class="muted" style="margin:0;font-size:.85rem">${F.completo ? 'Consultado ' + quando(F.atualizadoEm) + '.' : `Lendo o ASAAS… cobranças até ${data(F.varridoAte || F.periodo.de)}.`}</p>
    <div class="cp-bts"><button class="btn" data-act="festaatualizar"><span aria-hidden="true">↻</span> Atualizar</button></div>
    ${configFesta(F)}</div>`;
}

export function render() {
  const A = estado.asaas;
  const asaas = A && !A.erro ? cardBusca() + cardCredito(A) + cardEventos(A) : '';
  return `<section class="panel">${cardFesta()}${cardAtrasos({ financeiro: true })}${cardLinks()}${asaas}</section>`;
}

export const cliques = {
  ...cliquesAtrasos,
  ...cliquesAsaas,
  findobrar() { ui.links = !ui.links; avisar(); },
  finquadro(el) { const g = el.dataset.g; ui.sel[g] = ui.sel[g] === el.dataset.k ? null : el.dataset.k; avisar(); },
  finatualizar() { estado.asaas = null; avisar(); },
  festadobrar() { ui.festa = !ui.festa; avisar(); },
  festaquadro(el) { const g = el.dataset.g; ui.festaSel[g] = ui.festaSel[g] === el.dataset.k ? null : el.dataset.k; avisar(); },
  festaatualizar() { estado.festa = null; avisar(); },
  festacfg() { ui.festaCfg = !ui.festaCfg; avisar(); },
  async fincancelar(el) { if (await acaoAsaas('cancelar', { id: el.dataset.id })) toast('Cobrança cancelada: os itens saíram do pedido e o estoque voltou.'); },
};

export const mudancas = {
  ...mudancasAsaas,
  // Liga/desliga com o período e as descrições que já estão gravados.
  async festaativo(t) {
    const C = estado.festa?.config;
    if (!C) return;
    const r = await salvarFesta({ ativo: t.checked, de: C.de, ate: C.ate, integral: C.nomes.integral, parcial: C.nomes.parcial });
    if (!r) t.checked = !t.checked;
    else toast(t.checked ? 'Consultas ao ASAAS ligadas.' : 'Consultas ao ASAAS desligadas.');
  },
};

// Período e descrições (o main.js manda o formulário data-form="festacfg" para cá).
export async function enviar(form) {
  const C = estado.festa?.config;
  if (!C) return;
  const de = form.elements.de.value;
  const ate = form.elements.ate.value;
  if (!de || !ate) { toast('Informe a data inicial e a final.'); return; }
  if (de > ate) { toast('A data inicial é depois da final.'); return; }
  const r = await salvarFesta({ ativo: C.ativo, de, ate, integral: form.elements.integral.value.trim(), parcial: form.elements.parcial.value.trim() });
  if (r) { ui.festaCfg = false; toast(r.recomecou ? 'Salvo. A consulta recomeça do início do período.' : 'Salvo.'); avisar(); }
}
