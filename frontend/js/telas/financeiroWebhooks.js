// Financeiro → Webhooks recebidos: os avisos que o ASAAS mandou nos últimos dias, por conta e por tipo, para conferir.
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

// eventos: null = não lido; sel: 'conta|tipo' com a lista aberta.
const vazio = () => ({ aberto: false, eventos: null, dias: 0, lendo: false, erro: '', sel: '' });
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

// A lista de um tipo, com o dia separando.
function lista(L) {
  const dias = [...new Set(L.map((e) => e.dia))];
  return dias.map((d) => { const D = L.filter((e) => e.dia === d); return `<p class="fin-wh-dia"><b>${esc(nomeDia(d))}</b> <span class="muted">${contar(D.length)}</span></p><ul class="as-lista">${D.map(linha).join('')}</ul>`; }).join('');
}

// Um quadradinho por tipo que chegou, com a quantidade; tocar abre embaixo a lista só daquele, tocar de novo fecha.
function blocoConta(conta) {
  const L = ui.eventos.filter((e) => e.conta === conta);
  if (!conta && !L.length) return '';
  const tipos = [...new Set(L.map((e) => e.evento))].sort((a, b) => posicao(a) - posicao(b));
  const chave = (t) => `${conta}|${t}`;
  const aberto = tipos.find((t) => chave(t) === ui.sel);
  const quadro = (t) => `<button type="button" class="wa-qd ${COR[t] || ''}" data-act="finwhtipo" data-k="${esc(chave(t))}" aria-expanded="${t === aberto}"><b>${L.filter((e) => e.evento === t).length}</b><span>${esc(EVENTO[t] || t)}</span></button>`;
  return `<div class="as-sit"><div class="as-sit-h"><h3>${conta ? 'Conta ' + esc(NOME_CONTA[conta]) : 'Conta não identificada'}</h3><span class="muted">${contar(L.length)}</span></div>
    ${L.length ? `<div class="wa-qds">${tipos.map(quadro).join('')}</div>` : '<p class="muted" style="margin:0">Nenhum webhook recebido.</p>'}
    ${aberto ? lista(L.filter((e) => e.evento === aberto)) : ''}</div>`;
}

export function cardWebhooks() {
  const cab = `<button class="grp-h dobra" data-act="finwhdobrar" aria-expanded="${ui.aberto}"><h2><span aria-hidden="true">📥</span> Webhooks recebidos</h2>
    <span class="count">${ui.eventos ? ui.eventos.length + ' ' : ''}<span class="seta" aria-hidden="true">${ui.aberto ? '▾' : '▸'}</span></span></button>`;
  if (!ui.aberto) return `<div class="card adm adm-financeiro">${cab}</div>`;
  const corpo = ui.erro ? `<p class="erro">${esc(ui.erro)}</p>`
    : !ui.eventos ? '<p class="muted" style="margin:0">Carregando…</p>'
      : `<p class="muted" style="margin:0;font-size:.88rem">Tudo o que o ASAAS mandou nos últimos ${ui.dias} dias. Toque num tipo para conferir.</p>${[...Object.keys(NOME_CONTA), ''].map(blocoConta).join('')}`;
  return `<div class="card adm adm-financeiro">${cab}${corpo}
    <div class="cp-bts"><button class="btn" data-act="finwhatualizar" ${ui.lendo ? 'disabled' : ''}><span aria-hidden="true">↻</span> Atualizar</button></div></div>`;
}

export const cliques = {
  finwhdobrar() {
    ui.aberto = !ui.aberto;
    if (ui.aberto && !ui.eventos && !ui.lendo) ler();
    avisar();
  },
  finwhtipo(el) { const { k } = el.dataset; ui.sel = ui.sel === k ? '' : k; avisar(); },
  // O tipo aberto continua aberto, lido de novo.
  finwhatualizar() { ui = { ...vazio(), aberto: true, sel: ui.sel }; ler(); avisar(); },
};
