// Financeiro → Webhooks recebidos: todos os avisos que o ASAAS mandou, por conta e dia, para conferir.
// Os dias (com a contagem) são lidos ao abrir o bloco; os eventos de um dia, só ao tocar nele (api/_lib/asaas.js, webhooksAsaas).

import { webhooksAsaas, avisar } from '../estado.js';
import { esc } from '../util.js';
import { centavos, reais } from '/shared/ervas.js';
import { NOME_CONTA, horaBR } from '/shared/formato.js';

const DIAS_VISIVEIS = 7;
const EVENTO = {
  PAYMENT_CREATED: 'Cobrança criada', PAYMENT_UPDATED: 'Cobrança alterada', PAYMENT_CONFIRMED: 'Pagamento confirmado', PAYMENT_RECEIVED: 'Pagamento recebido',
  PAYMENT_OVERDUE: 'Cobrança vencida', PAYMENT_DELETED: 'Cobrança excluída', PAYMENT_RESTORED: 'Cobrança restaurada', PAYMENT_REFUNDED: 'Pagamento estornado',
  PAYMENT_PARTIALLY_REFUNDED: 'Estorno parcial', PAYMENT_REFUND_IN_PROGRESS: 'Estorno em andamento', PAYMENT_RECEIVED_IN_CASH_UNDONE: 'Recebido em dinheiro desfeito',
  PAYMENT_CHARGEBACK_REQUESTED: 'Contestação (chargeback)', PAYMENT_CHARGEBACK_DISPUTE: 'Contestação em disputa', PAYMENT_ANTICIPATED: 'Pagamento antecipado',
  PAYMENT_AWAITING_RISK_ANALYSIS: 'Em análise de risco', PAYMENT_CREDIT_CARD_CAPTURE_REFUSED: 'Cartão recusado',
  PAYMENT_BANK_SLIP_VIEWED: 'Boleto visualizado', PAYMENT_CHECKOUT_VIEWED: 'Fatura visualizada',
};

// dias: null = não lido; eventos: 'conta|dia' → lista, null (lendo) ou { erro }; todos: contas com todos os dias à mostra.
const vazio = () => ({ aberto: false, dias: null, lendo: false, erro: '', abertos: new Set(), eventos: new Map(), todos: new Set() });
let ui = vazio();
export function limpar() { ui = vazio(); }

// Resposta que chega depois de limpar (ou de um Atualizar) não escreve na tela nova.
async function lerDias() {
  const u = ui;
  u.lendo = true; u.erro = '';
  try { u.dias = (await webhooksAsaas()).dias; } catch (e) { u.erro = e.message; }
  u.lendo = false;
  if (u === ui) avisar();
}
async function lerDia(k) {
  const { eventos } = ui;
  const [conta, dia] = k.split('|');
  eventos.set(k, null);
  try { eventos.set(k, (await webhooksAsaas({ conta, dia })).eventos); } catch (e) { eventos.set(k, { erro: e.message }); }
  if (eventos === ui.eventos) avisar();
}

const nomeDia = (d) => new Date(d + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });
const contar = (n) => `${n} ${n === 1 ? 'webhook' : 'webhooks'}`;
const linkSeguro = (l) => (/^https:\/\//i.test(l || '') ? l : '');

function linha(e) {
  const quem = [e.nome, e.pedido && `pedido nº ${e.pedido}`].filter(Boolean).join(' · ');
  const link = linkSeguro(e.link);
  return `<li>
    <span class="as-l1"><b>${esc(EVENTO[e.evento] || e.evento)}</b><span class="muted">${horaBR(e.recebidoEm)}</span></span>
    <span class="as-l3"><span class="as-l2">${esc(quem || 'Sem nome guardado')}</span>${e.valor != null ? `<b>${reais(centavos(Number(e.valor)))}</b>` : ''}</span>
    ${e.descricao ? `<span class="as-l2">${esc(e.descricao)}</span>` : ''}
    <span class="as-l2 muted">→ ${esc(e.resultado || '—')}</span>
    <span class="as-l2 muted">${esc([e.evento, e.status, e.paymentId].filter(Boolean).join(' · '))}${link ? ` · <a href="${esc(link)}" target="_blank" rel="noopener">fatura</a>` : ''}</span></li>`;
}

function blocoDia({ conta, dia, total }) {
  const k = `${conta}|${dia}`;
  const aberto = ui.abertos.has(k);
  const L = ui.eventos.get(k);
  const corpo = () => (!L ? '<p class="muted">Carregando…</p>'
    : L.erro ? `<p class="erro">${esc(L.erro)}</p><button class="btn small" data-act="finwhtentar" data-k="${k}">Tentar de novo</button>`
      : `<ul class="as-lista">${L.map(linha).join('')}</ul>`);
  return `<div class="as-sub"><button class="as-sub-h" data-act="finwhdia" data-k="${k}" aria-expanded="${aberto}"><b>${esc(nomeDia(dia))}</b>
    <span class="as-sub-x">${contar(total)} <span class="seta" aria-hidden="true">${aberto ? '▾' : '▸'}</span></span></button>
    ${aberto ? `<div class="as-sub-c">${corpo()}</div>` : ''}</div>`;
}

function blocoConta(conta) {
  const dias = ui.dias.filter((d) => d.conta === conta);
  if (!conta && !dias.length) return '';
  const vis = ui.todos.has(conta) ? dias : dias.slice(0, DIAS_VISIVEIS);
  return `<div class="as-sit"><div class="as-sit-h"><h3>${conta ? 'Conta ' + esc(NOME_CONTA[conta]) : 'Conta não identificada'}</h3><span class="muted">${contar(dias.reduce((s, d) => s + d.total, 0))}</span></div>
    ${dias.length ? `<div class="as-subs">${vis.map(blocoDia).join('')}</div>` : '<p class="muted" style="margin:0">Nenhum webhook recebido.</p>'}
    ${vis.length < dias.length ? `<div class="cp-bts"><button class="btn small" data-act="finwhtodos" data-c="${conta}">Ver os outros ${dias.length - vis.length} dias</button></div>` : ''}</div>`;
}

export function cardWebhooks() {
  const cab = `<button class="grp-h dobra" data-act="finwhdobrar" aria-expanded="${ui.aberto}"><h2><span aria-hidden="true">📥</span> Webhooks recebidos</h2>
    <span class="count">${ui.dias ? ui.dias.reduce((s, d) => s + d.total, 0) + ' ' : ''}<span class="seta" aria-hidden="true">${ui.aberto ? '▾' : '▸'}</span></span></button>`;
  if (!ui.aberto) return `<div class="card adm adm-financeiro">${cab}</div>`;
  const corpo = ui.erro ? `<p class="erro">${esc(ui.erro)}</p>`
    : !ui.dias ? '<p class="muted" style="margin:0">Carregando…</p>'
      : `<p class="muted" style="margin:0;font-size:.88rem">Tudo o que o ASAAS mandou nos últimos 180 dias. Toque no dia para conferir.</p>${[...Object.keys(NOME_CONTA), ''].map(blocoConta).join('')}`;
  return `<div class="card adm adm-financeiro">${cab}${corpo}
    <div class="cp-bts"><button class="btn" data-act="finwhatualizar" ${ui.lendo ? 'disabled' : ''}><span aria-hidden="true">↻</span> Atualizar</button></div></div>`;
}

export const cliques = {
  finwhdobrar() {
    ui.aberto = !ui.aberto;
    if (ui.aberto && !ui.dias && !ui.lendo) lerDias();
    avisar();
  },
  finwhdia(el) {
    const { k } = el.dataset;
    if (ui.abertos.has(k)) ui.abertos.delete(k);
    else { ui.abertos.add(k); if (!ui.eventos.has(k)) lerDia(k); }
    avisar();
  },
  finwhtentar(el) { lerDia(el.dataset.k); avisar(); },
  finwhtodos(el) { ui.todos.add(el.dataset.c); avisar(); },
  // Os dias abertos continuam abertos, lidos de novo.
  finwhatualizar() {
    ui = { ...vazio(), aberto: true, abertos: ui.abertos, todos: ui.todos };
    lerDias();
    ui.abertos.forEach(lerDia);
    avisar();
  },
};
