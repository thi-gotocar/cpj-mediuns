// Aba "Financeiro" (o root e quem tem a aba ASAAS no perfil, como o Admin financeiro): os blocos ADMIN FINANCEIRO —
// CPJ - Pgto atrasado (veio da aba Geral), Cobranças do app (as criadas pelo app, por mês e por grupo, com o Cancelar) e, da
// sub-aba ASAAS, Buscar por valor ou nome e Cartão de crédito (o código e o estado deles ficam em asaas.js;
// os formulários vão para lá pelo main.js, pelo data-form).
// Sem chamada nova: os atrasos vêm na abertura do app e o resto na mesma leitura da aba ASAAS (estado.asaas), que traz as
// Cobranças do mês atual; trocar o mês lê só as daquele mês. Só os Links do ASAAS (financeiroLinks.js),
// o Webhooks recebidos (financeiroWebhooks.js) e o Convite para o grupo leem à parte, quando abrem.

import { estado, pode, carregarAsaas, carregarCobrancasMes, acaoAsaas, avisar } from '../estado.js';
import { esc, toast } from '../util.js';
import { centavos, reais } from '/shared/ervas.js';
import { cardAtrasos, cardAVencer, cliquesAtrasos } from './giraAtrasos.js';
import { cardBusca, cardCredito, cliques as cliquesAsaas, mudancas as mudancasAsaas, limpar as limparAsaas } from './asaas.js';
import { cardWebhooks, cliques as cliquesWebhooks, limpar as limparWebhooks } from './financeiroWebhooks.js';
import { cardLinksAsaas, cliques as cliquesLinks, limpar as limparLinks } from './financeiroLinks.js';
import { cardGrupo, cliques as cliquesGrupo, mudancas as mudancasGrupo, limpar as limparGrupo } from './grupoWhats.js';
export { enviar as enviarGrupo, avisoLigado, abrirConvite, pagamentoNovo } from './grupoWhats.js';

const R = (v) => reais(centavos(v));
const quando = (iso) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const STATUS = { pendente: ['Aguardando pagamento', 'new'], paga: ['Paga', 'pleno'], vencida: ['Vencida', 're'], cancelada: ['Cancelada', 're'], estornada: ['Estornada', 're'] };
const badge = (s) => { const [t, c] = STATUS[s] || [s, '']; return `<span class="badge ${c}">${esc(t)}</span>`; };
// Cancelar: só quem tem ASAAS → Editar (o servidor confere).
const editar = () => pode('asaas:editar');
const plural = (n, s, p) => `${n} ${n === 1 ? s : p}`;

const ui = { links: false, sel: {} };   // links: bloco aberto (todos os blocos começam minimizados); sel: grupo → quadradinho aberto
export function limpar() { ui.links = false; ui.sel = {}; limparAsaas(); limparGrupo(); limparWebhooks(); limparLinks(); }

// Junta em grupos mantendo a ordem em que aparecem (a lista já vem da mais nova para a mais antiga).
function juntar(lista, chave) {
  const m = new Map();
  lista.forEach((x) => { const k = chave(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); });
  return [...m.entries()];
}

function linhaCobranca(c) {
  return `<li>
    <span class="as-l1"><b>${esc(c.nome)}</b>${c.conta === 'B' ? ' <span class="badge new" title="Conta Mensalidade do ASAAS">Doação · Mensalidade</span>' : ''}${c.forma === 'UNDEFINED' ? ' <span class="badge new" title="A pessoa escolhe na fatura">Pix ou cartão</span>' : ''}${badge(c.status)}</span>
    ${c.itens?.length ? `<span class="as-l2">${esc(c.itens.join(', '))}</span>` : ''}
    <span class="as-l2 muted">${c.pedido ? `Pedido nº ${c.pedido} · ` : ''}gerado ${quando(c.criadoEm)}${c.pagoEm ? ' · pago ' + quando(c.pagoEm) : c.status === 'pendente' && c.vencimento ? ' · vence ' + new Date(c.vencimento + 'T12:00:00').toLocaleDateString('pt-BR') : ''}${c.link ? ` · <a href="${esc(c.link)}" target="_blank" rel="noopener">link</a>` : ''}</span>
    <span class="as-l3"><b>${R(c.valor)}</b>${c.status === 'pendente' && editar()
      ? (estado.confirm === 'asc:' + c.id ? `<button class="btn small danger" data-act="fincancelar" data-id="${c.id}">${c.pedido ? 'Cancelar link e itens' : 'Cancelar link'}</button>` : `<button class="btn small danger" data-act="askdel" data-k="asc:${c.id}">Cancelar</button>`)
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
  return `<div class="as-grupo"><div class="as-grupo-h"><b>${esc(nome)}</b><span class="muted">${cs.length} ${cs.length === 1 ? 'cobrança' : 'cobranças'}</span></div>
    <div class="pf-of-totais as-quadros${cs.some((c) => c.status === 'estornada') ? ' cinco' : ''}">${QUADROS.filter(([k, , , f]) => k !== 'estornada' || cs.some(f)).map(([k, rot, cls, f]) => {
      const n = cs.filter(f).length;
      return `<button type="button" class="pf-of-total ${cls}${sel === k ? ' selecionado' : ''}" data-act="finquadro" data-g="${esc(nome)}" data-k="${k}" aria-expanded="${sel === k}" aria-label="${esc(nome)}: ${n} ${rot.toLowerCase()}" ${n ? '' : 'disabled'}><b>${n}</b><span>${rot}</span></button>`;
    }).join('')}</div>
    ${aberto && lista.length ? `<ul class="as-lista">${lista.map(linhaCobranca).join('')}</ul>` : ''}</div>`;
}

const nomeMes = (m) => { const t = new Date(m + '-15T12:00:00').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }); return t.charAt(0).toUpperCase() + t.slice(1); };
// Cada mês diz quantas pendentes tem, para a de um mês antigo não ficar esquecida.
function seletorMes(A) {
  if (!A.meses) return '';
  const mes = A.lendoMes || A.mes;
  const i = A.meses.findIndex((m) => m.mes === mes);
  return `<div class="tr-mes">
      <button class="btn small pp-ico" data-act="finmesir" data-d="1" aria-label="Mês anterior"${i >= A.meses.length - 1 ? ' disabled' : ''}>‹</button>
      <select data-act="finmes" aria-label="Escolher o mês">${A.meses.map((m) => `<option value="${m.mes}"${m.mes === mes ? ' selected' : ''}>${nomeMes(m.mes)}${m.pendentes ? ` · ${plural(m.pendentes, 'pendente', 'pendentes')}` : ''}</option>`).join('')}</select>
      <button class="btn small pp-ico" data-act="finmesir" data-d="-1" aria-label="Próximo mês"${i <= 0 ? ' disabled' : ''}>›</button>
    </div>`;
}
function irParaMes(mes) { ui.sel = {}; carregarCobrancasMes(mes); }

// Cobranças do app: as criadas pelo app no mês escolhido (Compras, Oráculo, PDFs e Amaci), um grupo por vez, cada um com os seus quadradinhos.
function cardLinks() {
  const A = estado.asaas;
  const titulo = '<h2><span aria-hidden="true">🧾</span> Cobranças do app</h2>';
  if (A === null) { carregarAsaas(); return `<div class="card adm adm-financeiro"><div class="grp-h">${titulo}</div><p class="muted" style="margin:0">Carregando…</p></div>`; }
  if (A.erro) return `<div class="card adm adm-financeiro"><div class="grp-h">${titulo}</div><p class="erro">${esc(A.erro)}</p><button class="btn" data-act="finatualizar">Tentar de novo</button></div>`;
  const L = A.cobrancas || [];
  const cab = `<button class="grp-h dobra" data-act="findobrar" aria-expanded="${ui.links}">${titulo}
    <span class="count">${plural(L.filter((c) => c.status === 'pendente').length, 'pendente', 'pendentes')} · ${L.length} <span class="seta" aria-hidden="true">${ui.links ? '▾' : '▸'}</span></span></button>`;
  if (!ui.links) return `<div class="card adm adm-financeiro">${cab}</div>`;
  const grupos = juntar(L, (c) => (c.grupos?.length ? c.grupos.join(' + ') : 'Sem grupo'));
  const lista = A.lendoMes && A.lendoMes !== A.mes ? '<p class="muted" style="margin:0">Carregando…</p>'
    : L.length ? `<div class="as-grupos">${grupos.map(([nome, cs]) => grupoCobrancas(nome, cs)).join('')}</div>`
      : `<p class="muted" style="margin:0">${A.meses ? 'Nenhuma cobrança gerada neste mês.' : 'Nenhuma cobrança gerada ainda.'}</p>`;
  return `<div class="card adm adm-financeiro">${cab}${seletorMes(A)}${lista}
    <div class="cp-bts"><button class="btn" data-act="finatualizar" ${A.lendoMes ? 'disabled' : ''}><span aria-hidden="true">↻</span> ${A.lendoMes ? 'Lendo…' : 'Atualizar'}</button></div></div>`;
}

export function render() {
  const A = estado.asaas;
  const asaas = A && !A.erro ? cardBusca() + cardGrupo() + cardCredito(A) + cardWebhooks() : '';
  return `<section class="panel">${cardAtrasos({ financeiro: true })}${cardAVencer({ financeiro: true })}${cardLinks()}${cardLinksAsaas()}${asaas}</section>`;
}

export const cliques = {
  ...cliquesAtrasos,
  ...cliquesAsaas,
  ...cliquesGrupo,
  ...cliquesWebhooks,
  ...cliquesLinks,
  findobrar() { ui.links = !ui.links; avisar(); },
  finquadro(el) { const g = el.dataset.g; ui.sel[g] = ui.sel[g] === el.dataset.k ? null : el.dataset.k; avisar(); },
  finmesir(el) {
    const A = estado.asaas;
    const novo = A.meses[A.meses.findIndex((m) => m.mes === (A.lendoMes || A.mes)) + Number(el.dataset.d)];
    if (novo) irParaMes(novo.mes);
  },
  // Só relê o mês aberto; sem a aba lida (erro), lê tudo.
  finatualizar() {
    if (estado.asaas?.mes) carregarCobrancasMes(estado.asaas.mes);
    else { estado.asaas = null; avisar(); }
  },
  async fincancelar(el) {
    const id = el.dataset.id;
    const comPedido = estado.asaas?.cobrancas?.find((c) => c.id === id)?.pedido;   // Oráculo, PDFs e Amaci não têm pedido nem estoque
    if (await acaoAsaas('cancelar', { id })) toast(comPedido ? 'Cobrança cancelada: os itens saíram do pedido e o estoque voltou.' : 'Cobrança cancelada.');
  },
};

export const mudancas = { finmes(t) { irParaMes(t.value); }, ...mudancasAsaas, ...mudancasGrupo };
