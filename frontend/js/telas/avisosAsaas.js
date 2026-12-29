// Sub-aba "WhatsApp do ASAAS" do Financeiro: procura, conta por conta, os clientes com o aviso de cobrança pelo WhatsApp ligado no
// ASAAS e desliga só esse canal (api/_lib/avisosAsaas.js). Quem só vê a aba ASAAS procura, mas não desliga.
// Vai ao ASAAS aos poucos, um pedido depois do outro; o que chegou já aparece.

import { pode, lerAvisosAsaas, acaoAvisosAsaas, avisar } from '../estado.js';
import { esc, toast } from '../util.js';
import { NOME_CONTA } from '/shared/formato.js';

const LOTE = 5;
const editar = () => pode('asaas:editar');
const clientes = (n) => `${n} ${n === 1 ? 'cliente' : 'clientes'}`;

// contas: [{ conta, ambiente }]; itens: id → { id, nome, ligados, mudo, erro, feito }; proximo: de onde continuar (null = leu tudo);
// fazendo: 'lendo' | 'desligando'; parar: pedido de parada.
const vazio = () => ({ contas: null, lendoContas: false, erro: '', conta: '', itens: new Map(), total: 0, proximo: 0, comecou: false, fazendo: '', feitos: '', parar: false });
let ui = vazio();
// Desligando, a tela fica como está: a lista continua dizendo quem já foi.
export function limpar() { if (ui.fazendo !== 'desligando') ui = vazio(); }

async function lerContas() {
  const u = ui;
  u.lendoContas = true;
  try { u.contas = (await lerAvisosAsaas()).contas; u.conta = u.contas[0]?.conta || ''; } catch (e) { u.erro = e.message; }
  u.lendoContas = false;
  if (u === ui) avisar();
}

const comecar = (u, o) => { u.fazendo = o; u.parar = false; u.erro = ''; u.feitos = ''; avisar(); };
const acabar = (u) => { u.fazendo = ''; if (u === ui) avisar(); };

// Lê as páginas de u.proximo em diante. Trocou de conta ou de aba: para (só leitura).
async function procurar() {
  const u = ui;
  if (!u.comecou || u.proximo === null) Object.assign(u, { itens: new Map(), total: 0, proximo: 0, comecou: true });
  comecar(u, 'lendo');
  while (u === ui && u.proximo !== null && !u.parar) {
    try {
      const r = await lerAvisosAsaas(u.conta, u.proximo);
      // Página inteira com erro (ex.: a chave não tem permissão): não insiste nas próximas.
      if (r.itens.length && r.itens.every((x) => x.erro)) throw new Error(r.itens[0].erro);
      r.itens.forEach((x) => u.itens.set(x.id, x));
      u.total = r.total;
      u.proximo = r.proximo;
    } catch (e) { u.erro = e.message; break; }
    if (u === ui) avisar();
  }
  acabar(u);
}

// op: 'conferir' (os que falharam) ou 'desligar'.
async function emLotes(op, ids) {
  const u = ui;
  comecar(u, op === 'desligar' ? 'desligando' : 'lendo');
  let certos = 0;
  for (let i = 0; i < ids.length && !u.parar && (u === ui || op === 'desligar'); i += LOTE) {
    u.feitos = `${i} de ${ids.length}`;
    if (u === ui) avisar();
    try {
      const { itens } = await acaoAvisosAsaas(op, { conta: u.conta, ids: ids.slice(i, i + LOTE) });
      for (const { parar, ...x } of itens) {
        const antes = u.itens.get(x.id);
        // Não deu para desligar: continua na lista dos ligados.
        u.itens.set(x.id, { ...antes, ...x, ligados: x.erro && !parar ? antes.ligados : x.ligados, feito: op === 'desligar' && (!x.erro || !!parar) });
        if (!x.erro) certos += 1;
        if (parar) { u.erro = x.erro; u.parar = true; }
      }
      if (itens.every((x) => x.erro)) { u.erro = itens[0].erro; break; }
    } catch (e) { u.erro = e.message; break; }
  }
  if (op === 'desligar') toast(certos === ids.length ? `WhatsApp desligado: ${clientes(certos)}.` : `Desligado em ${certos} de ${ids.length}. Veja a lista.`);
  acabar(u);
}

// ---------- desenho ----------
const ligadosDe = () => [...ui.itens.values()].filter((x) => x.ligados > 0).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
const falhasDe = () => [...ui.itens.values()].filter((x) => x.erro && !x.ligados && !x.feito);
const travado = () => (ui.fazendo ? 'disabled' : '');

const linha = (x) => `<li class="as-res"><div class="as-res-c">
    <span class="as-l1"><b>${esc(x.nome || 'Sem nome')}</b><span class="badge ${x.feito ? 'pleno' : 'hot'}">${x.feito ? 'Desligado' : 'WhatsApp ligado'}</span></span>
    <span class="as-l2 muted">${esc(x.id)}${x.feito ? '' : ` · ${x.ligados} ${x.ligados === 1 ? 'aviso' : 'avisos'}`}</span>
    ${x.mudo && !x.feito ? '<span class="as-l2 muted">Este cliente está com todos os avisos de cobrança desligados.</span>' : ''}
    ${x.erro ? `<span class="as-l2 erro">${esc(x.erro)}</span>` : ''}
    ${editar() && !x.feito ? `<div class="cp-bts"><button class="btn" data-act="avzum" data-id="${esc(x.id)}" ${travado()}>Desligar WhatsApp</button></div>` : ''}
  </div></li>`;

function cardProcurar() {
  const amb = ui.contas.find((c) => c.conta === ui.conta)?.ambiente || '';
  const lidos = ui.itens.size;
  const texto = ui.fazendo === 'lendo' ? 'Procurando…' : ui.comecou && ui.proximo !== null ? 'Continuar' : ui.comecou ? 'Procurar de novo' : 'Procurar clientes';
  return `<div class="card adm adm-financeiro"><div class="grp-h"><h2>WhatsApp do ASAAS</h2><span class="count">${esc(amb)}</span></div>
    <p class="muted as-dica">Mostra os clientes que recebem do ASAAS o aviso de cobrança pelo WhatsApp, para desligar. E-mail, SMS e ligação ficam como estão, e os avisos que o app manda pelo WhatsApp continuam.</p>
    ${ui.contas.length ? `<label class="field">Conta
      <select id="avz-conta" data-act="avzconta" ${ui.fazendo === 'desligando' ? 'disabled' : ''}>${ui.contas.map(({ conta }) => `<option value="${conta}"${conta === ui.conta ? ' selected' : ''}>${NOME_CONTA[conta]}</option>`).join('')}</select></label>
    <div class="cp-bts"><button class="btn primary" data-act="avzprocurar" ${travado()}>${texto}</button>${ui.fazendo ? `<button class="btn" data-act="avzparar" ${ui.parar ? 'disabled' : ''}>Parar</button>` : ''}</div>`
    : '<p class="erro">Nenhuma conta do ASAAS está com a chave na Vercel.</p>'}
    ${ui.comecou ? `<p class="as-dica" role="status">${lidos}${ui.total > lidos ? ` de ${ui.total}` : ''} ${lidos === 1 && ui.total <= 1 ? 'cliente lido' : 'clientes lidos'}${ui.proximo === null ? '' : ui.fazendo === 'lendo' ? '' : ' (faltam clientes)'}.</p>` : ''}
    ${ui.erro ? `<p class="erro">${esc(ui.erro)}</p>` : ''}</div>`;
}

function cardLista() {
  if (!ui.itens.size) return '';
  const on = ligadosDe();
  const feitos = [...ui.itens.values()].filter((x) => x.feito);
  const falhas = falhasDe();
  return `<div class="card adm adm-financeiro"><div class="grp-h"><h2>Com WhatsApp ligado</h2><span class="count">${clientes(on.length)}</span></div>
    ${on.length ? '' : `<p class="muted as-dica">${ui.proximo === null && !falhas.length ? 'Nenhum cliente com o WhatsApp ligado.' : 'Nenhum até aqui.'}</p>`}
    ${editar() && on.length ? `<div class="cp-bts"><button class="btn primary" data-act="avztodos" ${travado()}>${ui.fazendo === 'desligando' ? `Desligando ${ui.feitos}…` : `Desligar de todos (${on.length})`}</button></div>` : ''}
    ${on.length || feitos.length ? `<ul class="as-lista as-res-lista">${[...on, ...feitos].map(linha).join('')}</ul>` : ''}
    ${falhas.length ? `<p class="erro">Não deu para ler ${clientes(falhas.length)}: ${esc(falhas[0].erro)}</p>
      <div class="cp-bts"><button class="btn" data-act="avzfalhas" ${travado()}>Ler estes de novo</button></div>` : ''}</div>`;
}

export function render() {
  if (!ui.contas) {
    if (!ui.lendoContas && !ui.erro) lerContas();
    return `<section class="panel"><div class="card adm adm-financeiro"><h2>WhatsApp do ASAAS</h2>${ui.erro ? `<p class="erro">${esc(ui.erro)}</p><button class="btn" data-act="avztentar">Tentar de novo</button>` : '<p class="muted as-dica">Carregando…</p>'}</div></section>`;
  }
  return `<section class="panel">${cardProcurar()}${cardLista()}</section>`;
}

const conta = () => NOME_CONTA[ui.conta];
export const cliques = {
  avztentar() { ui.erro = ''; avisar(); },
  avzprocurar() { if (!ui.fazendo) procurar(); },
  avzparar() { ui.parar = true; avisar(); },
  avzfalhas() { if (!ui.fazendo) emLotes('conferir', falhasDe().map((x) => x.id)); },
  avzum(el) {
    if (ui.fazendo || !confirm(`Desligar o WhatsApp do ASAAS para ${ui.itens.get(el.dataset.id)?.nome || 'este cliente'}?`)) return;
    emLotes('desligar', [el.dataset.id]);
  },
  avztodos() {
    const ids = ligadosDe().map((x) => x.id);
    if (ui.fazendo || !ids.length || !confirm(`Desligar o WhatsApp do ASAAS para ${clientes(ids.length)} da conta ${conta()}? Para ligar de novo, é no painel do ASAAS, um por um.`)) return;
    emLotes('desligar', ids);
  },
};

export const mudancas = {
  avzconta(t) { if (ui.fazendo !== 'desligando') { ui = { ...vazio(), contas: ui.contas, conta: t.value }; avisar(); } },
};
