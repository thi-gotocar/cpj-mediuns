// Financeiro → Webhooks recebidos: os avisos que o ASAAS mandou nos últimos dias, por conta, dia e tipo, para conferir.
// Tudo vem numa leitura só, ao abrir o bloco (api/_lib/asaas.js, webhooksAsaas).

import { webhooksAsaas, avisar } from '../estado.js';
import { esc } from '../util.js';
import { centavos, reais } from '/shared/ervas.js';
import { NOME_CONTA, horaBR } from '/shared/formato.js';

const EVENTO = {
  PAYMENT_CREATED: 'Cobrança criada', PAYMENT_UPDATED: 'Cobrança alterada', PAYMENT_CONFIRMED: 'Pagamento confirmado', PAYMENT_RECEIVED: 'Pagamento recebido',
  PAYMENT_OVERDUE: 'Cobrança vencida', PAYMENT_DELETED: 'Cobrança excluída', PAYMENT_RESTORED: 'Cobrança restaurada', PAYMENT_REFUNDED: 'Pagamento estornado',
  PAYMENT_PARTIALLY_REFUNDED: 'Estorno parcial', PAYMENT_REFUND_IN_PROGRESS: 'Estorno em andamento', PAYMENT_RECEIVED_IN_CASH_UNDONE: 'Recebido em dinheiro desfeito',
  PAYMENT_CHARGEBACK_REQUESTED: 'Contestação (chargeback)', PAYMENT_CHARGEBACK_DISPUTE: 'Contestação em disputa', PAYMENT_ANTICIPATED: 'Pagamento antecipado',
  PAYMENT_AWAITING_RISK_ANALYSIS: 'Em análise de risco', PAYMENT_CREDIT_CARD_CAPTURE_REFUSED: 'Cartão recusado',
  PAYMENT_BANK_SLIP_VIEWED: 'Boleto visualizado', PAYMENT_CHECKOUT_VIEWED: 'Fatura visualizada',
};

const COR = { PAYMENT_CONFIRMED: 'pago', PAYMENT_RECEIVED: 'pago', PAYMENT_OVERDUE: 'vencido' };
const ORDEM = Object.keys(EVENTO);
const posicao = (k) => (ORDEM.includes(k) ? ORDEM.indexOf(k) : ORDEM.length);

// eventos: null = não lido; abertos: 'conta|dia', 'conta|dia|tipo' e 'conta|dia|tipo|id' à mostra.
const vazio = () => ({ aberto: false, eventos: null, dias: 0, lendo: false, erro: '', abertos: new Set() });
let ui = vazio();
export function limpar() { ui = vazio(); }

// Resposta que chega depois de limpar (ou de um Atualizar) não escreve na tela nova.
async function ler() {
  const u = ui;
  u.lendo = true; u.erro = '';
  try { Object.assign(u, await webhooksAsaas()); } catch (e) { u.erro = e.message; }
  u.lendo = false;
  if (u === ui) avisar();
}

const nomeDia = (d) => new Date(d + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });
const contar = (n) => `${n} ${n === 1 ? 'webhook' : 'webhooks'}`;
const linkSeguro = (l) => (/^https:\/\//i.test(l || '') ? l : '');

// Botão que abre e fecha um nível; o conteúdo só é montado quando aberto.
function dobra(k, classe, titulo, resumo, conteudo) {
  const aberto = ui.abertos.has(k);
  return `<button type="button" class="${classe}" data-act="finwhabrir" data-k="${esc(k)}" aria-expanded="${aberto}">${titulo}<span class="as-sub-x">${resumo} <span class="seta" aria-hidden="true">${aberto ? '▾' : '▸'}</span></span></button>${aberto ? conteudo() : ''}`;
}

// Fechado, só quem e quanto; aberto, o resto.
function linha(k, e) {
  const link = linkSeguro(e.link);
  const info = (nome, v) => (v ? `<span><span class="muted">${nome}:</span> ${v}</span>` : '');
  return `<li>${dobra(`${k}|${e.id}`, 'wh-item', `<span class="wh-quem">${esc(e.nome || 'Sem nome guardado')}</span>`, e.valor != null ? `<b>${reais(centavos(Number(e.valor)))}</b>` : '', () => `<div class="wh-info">
    ${info('Hora', horaBR(e.recebidoEm))}${info('Descrição', esc(e.descricao || ''))}${info('Pedido', e.pedido ? 'nº ' + esc(e.pedido) : '')}
    ${info('No app', esc(e.resultado || '—'))}${info('Situação', esc(e.status || ''))}${info('Evento', esc(e.evento))}${info('Código', esc(e.paymentId || ''))}
    ${link ? `<a href="${esc(link)}" target="_blank" rel="noopener">Ver fatura</a>` : ''}</div>`)}</li>`;
}

function blocoTipo(kDia, tipo, L) {
  const k = `${kDia}|${tipo}`;
  return `<div class="wh-tipo ${COR[tipo] || ''}">${dobra(k, 'wh-tipo-h', `<span class="wh-quem">${esc(EVENTO[tipo] || tipo)}</span>`, `<b>${L.length}</b>`, () => `<ul class="wh-lista">${L.map((e) => linha(k, e)).join('')}</ul>`)}</div>`;
}

function blocoDia(conta, dia, L) {
  const k = `${conta}|${dia}`;
  const tipos = [...new Set(L.map((e) => e.evento))].sort((a, b) => posicao(a) - posicao(b));
  return `<div class="as-sub">${dobra(k, 'as-sub-h', `<b>${esc(nomeDia(dia))}</b>`, contar(L.length), () => `<div class="wh-tipos">${tipos.map((t) => blocoTipo(k, t, L.filter((e) => e.evento === t))).join('')}</div>`)}</div>`;
}

function blocoConta(conta) {
  const L = ui.eventos.filter((e) => e.conta === conta);
  if (!conta && !L.length) return '';
  const dias = [...new Set(L.map((e) => e.dia))];
  return `<div class="as-sit"><div class="as-sit-h"><h3>${conta ? 'Conta ' + esc(NOME_CONTA[conta]) : 'Conta não identificada'}</h3></div>
    ${dias.length ? `<div class="as-subs">${dias.map((d) => blocoDia(conta, d, L.filter((e) => e.dia === d))).join('')}</div>` : '<p class="muted" style="margin:0">Nenhum webhook recebido.</p>'}</div>`;
}

export function cardWebhooks() {
  const cab = `<button class="grp-h dobra" data-act="finwhdobrar" aria-expanded="${ui.aberto}"><h2><span aria-hidden="true">📥</span> Webhooks recebidos</h2>
    <span class="count">${ui.eventos ? ui.eventos.length + ' ' : ''}<span class="seta" aria-hidden="true">${ui.aberto ? '▾' : '▸'}</span></span></button>`;
  if (!ui.aberto) return `<div class="card adm adm-financeiro">${cab}</div>`;
  const corpo = ui.erro ? `<p class="erro">${esc(ui.erro)}</p>`
    : !ui.eventos ? '<p class="muted" style="margin:0">Carregando…</p>'
      : `<p class="muted" style="margin:0;font-size:.88rem">Últimos ${ui.dias} dias. Toque para abrir.</p>${[...Object.keys(NOME_CONTA), ''].map(blocoConta).join('')}`;
  return `<div class="card adm adm-financeiro">${cab}${corpo}
    <div class="cp-bts"><button class="btn" data-act="finwhatualizar" ${ui.lendo ? 'disabled' : ''}><span aria-hidden="true">↻</span> Atualizar</button></div></div>`;
}

export const cliques = {
  finwhdobrar() {
    ui.aberto = !ui.aberto;
    if (ui.aberto && !ui.eventos && !ui.lendo) ler();
    avisar();
  },
  // Fechar um dia ou um tipo fecha também o que estava aberto dentro dele.
  finwhabrir(el) {
    const { k } = el.dataset;
    if (ui.abertos.has(k)) ui.abertos.forEach((x) => { if (x === k || x.startsWith(k + '|')) ui.abertos.delete(x); });
    else ui.abertos.add(k);
    avisar();
  },
  // O que estava aberto continua aberto, lido de novo.
  finwhatualizar() { ui = { ...vazio(), aberto: true, abertos: ui.abertos }; ler(); avisar(); },
};
