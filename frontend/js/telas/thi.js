// Aba "Thi" (só o admin root): os pagamentos da Festa de Iemanjá como o ASAAS devolve, nas sub-abas Parcial e Total
// (o link Integral). Um bloco por link de pagamento, com todos os campos do link, de cada cobrança e do cliente.

import { estado, carregarThi, avisar } from '../estado.js';
import { esc } from '../util.js';
import { centavos, reais } from '/shared/ervas.js';

const R = (v) => reais(centavos(Number(v) || 0));
const SUBS = [['parcial', 'Parcial'], ['integral', 'Total']];
const STATUS = {
  PENDING: ['Aguardando pagamento', 'hot'], RECEIVED: ['Recebido', 'new'], CONFIRMED: ['Confirmado', 'new'], RECEIVED_IN_CASH: ['Recebido em dinheiro', 'new'],
  OVERDUE: ['Vencido', 're'], REFUNDED: ['Estornado', 're'], REFUND_REQUESTED: ['Estorno pedido', 're'], REFUND_IN_PROGRESS: ['Estorno em andamento', 're'],
  CHARGEBACK_REQUESTED: ['Chargeback', 're'], CHARGEBACK_DISPUTE: ['Chargeback em disputa', 're'], AWAITING_CHARGEBACK_REVERSAL: ['Aguardando reversão', 're'],
  AWAITING_RISK_ANALYSIS: ['Em análise', 'hot'],
};
const situacao = (s) => STATUS[s] || [s || 'Sem status', 'hot'];

const ui = { sub: 'parcial', abertos: new Set() };
export function limpar() { ui.sub = 'parcial'; ui.abertos.clear(); }

// Todos os campos que vieram, com o nome do ASAAS; objeto dentro de objeto vira "pai.filho".
function campos(obj, prefixo = '') {
  return Object.entries(obj || {}).flatMap(([k, v]) => {
    if (v && typeof v === 'object' && !Array.isArray(v)) return campos(v, prefixo + k + '.');
    const t = v === null || v === '' ? '—' : Array.isArray(v) ? JSON.stringify(v) : String(v);
    const valor = /^https:\/\//.test(t) ? `<a href="${esc(t)}" target="_blank" rel="noopener">${esc(t)}</a>` : esc(t);
    return [`<div><span class="muted">${esc(prefixo + k)}:</span> ${valor}</div>`];
  });
}
const tabela = (titulo, obj) => `<div class="as-l2"><b>${titulo}</b>${campos(obj).join('')}</div>`;

const botao = (k, texto) => `<button type="button" class="btn small" data-act="thiabrir" data-k="${esc(k)}" aria-expanded="${ui.abertos.has(k)}">${ui.abertos.has(k) ? '▾' : '▸'} ${texto}</button>`;

const nomeDe = (T, p) => T.clientes[p.customer]?.name || (T.lendo ? 'Carregando o nome…' : p.customer || 'Sem cliente');

// "3 · R$ 360,00" por status.
function resumoStatus(L) {
  const m = new Map();
  L.forEach((p) => { const x = m.get(p.status) || { n: 0, v: 0 }; x.n++; x.v += centavos(Number(p.value) || 0); m.set(p.status, x); });
  return [...m.entries()].map(([s, x]) => { const [t, cor] = situacao(s); return `<span class="badge ${cor}">${esc(t)}: ${x.n} · ${reais(x.v)}</span>`; }).join(' ');
}

// Quem o app achou no cadastro para o cliente da cobrança (undefined: o cliente ainda não foi lido).
function doCadastro(T, p) {
  const g = T.cadastro[p.customer];
  if (g === undefined) return `<span class="as-l2 muted">Cadastro: ${T.lendo ? 'procurando…' : 'não deu para conferir'}</span>`;
  if (!g) return '<span class="as-l2"><span class="badge re">Não identificado no cadastro</span></span>';
  const grupo = g.grupo === 'corrente' ? 'Corrente' : g.turma ? 'Aluno · ' + g.turma : 'Aluno sem turma';
  return `<span class="as-l2">Cadastro: <b>${esc(g.nome)}</b> · ${esc(grupo)} <span class="badge ${g.como === 'cpf' ? 'new' : 'hot'}">${g.como === 'cpf' ? 'pelo CPF' : 'só pelo nome'}</span></span>`;
}

function linha(T, p) {
  const [t, cor] = situacao(p.status);
  const cli = T.clientes[p.customer];
  return `<li>
    <span class="as-l1"><b>${esc(nomeDe(T, p))}</b><span class="badge ${cor}">${esc(t)}</span></span>
    <span class="as-l2">${R(p.value)} · ${esc(p.billingType || '—')}${p.dateCreated ? ' · criada ' + esc(p.dateCreated.split('-').reverse().join('/')) : ''}</span>
    ${doCadastro(T, p)}
    <span class="as-l2">${botao(p.id, 'Todas as informações')}</span>
    ${ui.abertos.has(p.id) ? tabela('Cobrança', p) + (cli ? tabela('Cliente', cli) : '<div class="as-l2 muted">Cliente ainda não lido.</div>') : ''}</li>`;
}

function blocoLink(T, link) {
  const L = T.pagamentos.filter((p) => p.paymentLink === link.id)
    .sort((a, b) => nomeDe(T, a).localeCompare(nomeDe(T, b), 'pt-BR'));
  const k = 'link:' + link.id;
  return `<div class="card adm">
    <h2 style="overflow-wrap:anywhere">${esc(link.name)}</h2>
    <div class="as-l2 muted">${L.length} ${L.length === 1 ? 'pagamento' : 'pagamentos'} · ${link.value != null ? R(link.value) + ' · ' : ''}${link.deleted ? 'excluído' : link.active === false ? 'inativo' : 'ativo'} · ${esc(link.id)}</div>
    <div>${botao(k, 'Informações do link')}</div>
    ${ui.abertos.has(k) ? tabela('Link de pagamento', link) : ''}
    ${L.length ? `<div>${resumoStatus(L)}</div><ul class="as-lista" style="max-height:none">${L.map((p) => linha(T, p)).join('')}</ul>`
      : `<p class="muted" style="margin:0">${T.lendo ? 'Lendo o ASAAS…' : 'Nenhum pagamento neste link.'}</p>`}</div>`;
}

export function render() {
  if (!estado.thi) carregarThi();
  const T = estado.thi;
  const barra = `<div class="subabas subabas-topo" role="tablist" aria-label="Pagamento">${SUBS.map(([k, t]) => `<button class="subaba" role="tab" data-act="thisub" data-k="${k}" aria-selected="${ui.sub === k}">${t}</button>`).join('')}</div>`;
  const atualizar = `<button class="btn" data-act="thiatualizar" ${T.lendo ? 'disabled' : ''}><span aria-hidden="true">↻</span> ${T.lendo ? 'Lendo o ASAAS…' : 'Atualizar'}</button>`;
  const erro = T.erro ? `<p class="erro">${esc(T.erro)}${T.links ? ' A lista abaixo pode estar incompleta.' : ''}</p>` : '';
  if (!T.links) return `<section class="panel">${barra}<div class="card adm">${erro || '<div class="loading">Lendo o ASAAS…</div>'}<div class="cp-bts">${atualizar}</div></div></section>`;
  const links = T.links[ui.sub] || [];
  const ids = new Set(links.map((l) => l.id));
  const todos = T.pagamentos.filter((p) => ids.has(p.paymentLink));
  const dBR = (d) => d.split('-').reverse().join('/');
  return `<section class="panel">${barra}
    <div class="card adm">
      <div class="grp-h"><h2>${links.length} ${links.length === 1 ? 'link de pagamento' : 'links de pagamento'}</h2><span class="count">${todos.length} ${todos.length === 1 ? 'pagamento' : 'pagamentos'}</span></div>
      ${todos.length ? `<div>${resumoStatus(todos)}</div>` : ''}
      <p class="muted" style="margin:0">Cobranças criadas de ${dBR(T.periodo.de)} a ${dBR(T.periodo.ate)}, direto do ASAAS (conta A).</p>
      ${erro}<div class="cp-bts">${atualizar}</div></div>
    ${links.map((l) => blocoLink(T, l)).join('') || '<div class="card"><p class="muted" style="margin:0">Nenhum link com esse nome no ASAAS.</p></div>'}</section>`;
}

export const cliques = {
  thisub(el) { ui.sub = el.dataset.k; avisar(); },
  thiabrir(el) { const k = el.dataset.k; if (ui.abertos.has(k)) ui.abertos.delete(k); else ui.abertos.add(k); avisar(); },
  thiatualizar() { estado.thi = null; avisar(); },
};
