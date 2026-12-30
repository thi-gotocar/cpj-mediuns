// Sub-aba "Avisos do ASAAS" do Financeiro: procura, conta por conta, os clientes com o aviso de cobrança pelo WhatsApp ou por
// e-mail ligado no ASAAS e desliga um canal por vez (api/_lib/avisosAsaas.js). Quem só vê a aba ASAAS procura, mas não desliga.
// Vai ao ASAAS aos poucos, um pedido depois do outro; o que chegou já aparece.

import { pode, lerAvisosAsaas, acaoAvisosAsaas, avisar } from '../estado.js';
import { esc, toast } from '../util.js';
import { NOME_CONTA } from '/shared/formato.js';

const LOTE = 5;
const editar = () => pode('asaas:editar');
const clientes = (n) => `${n} ${n === 1 ? 'cliente' : 'clientes'}`;

// contas: [{ conta, ambiente }]; itens: id → { id, nome, ligados, emails, avisos, mudo, temEmail, erro, feito, erroEmail }; email: o filtro do bloco de e-mail;
// grupos: [{ id, nome }] do cadastro e grupo, o escolhido ('' = todos, 'sem' = sem ligação), que filtram o que já foi lido; grupoAsaas: o
// nome do grupo no ASAAS com que a leitura foi feita (o ASAAS filtra); proximo: de onde continuar (null = leu tudo);
// fazendo: 'lendo' | 'desligando'; canal: o que está sendo desligado ('whatsapp' | 'email'); parar: pedido de parada.
const vazio = () => ({ contas: null, lendoContas: false, erro: '', conta: '', itens: new Map(), total: 0, proximo: 0, comecou: false, fazendo: '', canal: '', feitos: '', parar: false, email: 'ligado', grupos: [], grupo: '', grupoAsaas: '' });
let ui = vazio();
// Desligando, a tela fica como está: a lista continua dizendo quem já foi.
export function limpar() { if (ui.fazendo !== 'desligando') ui = vazio(); }

async function lerContas() {
  const u = ui;
  u.lendoContas = true;
  try { const r = await lerAvisosAsaas(); u.grupos = r.grupos; u.contas = r.contas; u.conta = u.contas[0]?.conta || ''; } catch (e) { u.erro = e.message; }
  u.lendoContas = false;
  if (u === ui) avisar();
}

const comecar = (u, o) => { u.fazendo = o; u.parar = false; u.erro = ''; u.feitos = ''; avisar(); };
const acabar = (u) => { u.fazendo = ''; if (u === ui) avisar(); };

// Lê as páginas de u.proximo em diante. Trocou de conta ou de aba: para (só leitura).
async function procurar() {
  const u = ui;
  const digitado = (document.getElementById('avz-grupo')?.value || '').trim();
  if (!u.comecou || u.proximo === null || digitado !== u.grupoAsaas) Object.assign(u, { itens: new Map(), total: 0, proximo: 0, comecou: true, grupoAsaas: digitado });
  comecar(u, 'lendo');
  while (u === ui && u.proximo !== null && !u.parar) {
    try {
      const r = await lerAvisosAsaas(u.conta, u.proximo, u.grupoAsaas);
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

const CANAL = { whatsapp: 'WhatsApp', email: 'E-mail' };
// op: 'conferir' (os que falharam) ou 'desligar' (o canal).
async function emLotes(op, ids, canal = 'whatsapp') {
  const u = ui;
  u.canal = canal;
  comecar(u, op === 'desligar' ? 'desligando' : 'lendo');
  let certos = 0;
  for (let i = 0; i < ids.length && !u.parar && (u === ui || op === 'desligar'); i += LOTE) {
    u.feitos = `${i} de ${ids.length}`;
    if (u === ui) avisar();
    try {
      const { itens } = await acaoAvisosAsaas(op, { conta: u.conta, ids: ids.slice(i, i + LOTE), canal });
      for (const { parar, ...x } of itens) {
        const antes = u.itens.get(x.id);
        // Não deu para desligar: a resposta vem sem o número, e o cliente continua na lista dos ligados.
        if (op === 'desligar' && canal === 'email') u.itens.set(x.id, { ...antes, ...x, erro: antes.erro, erroEmail: x.erro });
        else u.itens.set(x.id, { ...antes, ...x, feito: op === 'desligar' && (!x.erro || !!parar) });
        if (!x.erro) certos += 1;
        if (parar) { u.erro = x.erro; u.parar = true; }
      }
      if (itens.every((x) => x.erro)) { u.erro = itens[0].erro; break; }
    } catch (e) { u.erro = e.message; break; }
  }
  if (op === 'desligar') toast(certos === ids.length ? `${CANAL[canal]} desligado: ${clientes(certos)}.` : `Desligado em ${certos} de ${ids.length}. Veja a lista.`);
  acabar(u);
}

// ---------- desenho ----------
const noGrupo = (x) => !ui.grupo || (ui.grupo === 'sem' ? !x.grupos.length : x.grupos.includes(ui.grupo));
const doGrupo = () => [...ui.itens.values()].filter(noGrupo);
const nomeGrupo = () => (ui.grupo === 'sem' ? 'Sem ligação com o cadastro' : ui.grupos.find((g) => g.id === ui.grupo)?.nome || '');
const ligadosDe = () => doGrupo().filter((x) => x.ligados > 0).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
const falhasDe = () => doGrupo().filter((x) => x.erro && !x.ligados && !x.feito);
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
  return `<div class="card adm adm-financeiro"><div class="grp-h"><h2>Avisos do ASAAS</h2><span class="count">${esc(amb)}</span></div>
    <p class="muted as-dica">Mostra quem recebe do ASAAS o aviso de cobrança por WhatsApp e por e-mail, para desligar. Os avisos que o app manda pelo WhatsApp não mudam.</p>
    ${ui.contas.length ? `<label class="field">Conta
      <select id="avz-conta" data-act="avzconta" ${ui.fazendo === 'desligando' ? 'disabled' : ''}>${ui.contas.map(({ conta }) => `<option value="${conta}"${conta === ui.conta ? ' selected' : ''}>${NOME_CONTA[conta]}</option>`).join('')}</select></label>
    <label class="field">Grupo no ASAAS (opcional)<input type="text" id="avz-grupo" maxlength="100" autocomplete="off" placeholder="Nome como está no ASAAS; vazio = todos" value="${esc(ui.grupoAsaas)}" ${travado()}></label>
    <div class="cp-bts"><button class="btn primary" data-act="avzprocurar" ${travado()}>${texto}</button>${ui.fazendo ? `<button class="btn" data-act="avzparar" ${ui.parar ? 'disabled' : ''}>Parar</button>` : ''}</div>`
    : '<p class="erro">Nenhuma conta do ASAAS está com a chave na Vercel.</p>'}
    ${ui.comecou ? `<p class="as-dica" role="status">${lidos}${ui.total > lidos ? ` de ${ui.total}` : ''} ${lidos === 1 && ui.total <= 1 ? 'cliente lido' : 'clientes lidos'}${ui.proximo === null ? '' : ui.fazendo === 'lendo' ? '' : ' (faltam clientes)'}.</p>` : ''}
    ${ui.comecou && ui.grupoAsaas ? `<p class="muted as-dica">Grupo no ASAAS: <b>${esc(ui.grupoAsaas)}</b>. Confira se a quantidade bate com a do painel antes de desligar.</p>` : ''}
    ${ui.itens.size ? `<label class="field">Mostrar
      <select id="avz-grupo-cad" data-act="avzgrupo" ${ui.fazendo === 'desligando' ? 'disabled' : ''}>${[['', 'Todos'], ...ui.grupos.map((g) => [g.id, g.nome]), ['sem', 'Sem ligação com o cadastro']]
    .map(([k, t]) => [k, t, [...ui.itens.values()].filter((x) => !k || (k === 'sem' ? !x.grupos.length : x.grupos.includes(k))).length]).filter(([k, , n]) => !k || n || k === ui.grupo)
    .map(([k, t, n]) => `<option value="${esc(k)}"${k === ui.grupo ? ' selected' : ''}>${esc(t)} · ${n}</option>`).join('')}</select></label>
      <p class="muted as-dica">O grupo vem do cadastro do app, pela pessoa com o mesmo CPF. Vale para as listas e para o Desligar de todos.</p>` : ''}
    ${ui.erro ? `<p class="erro">${esc(ui.erro)}</p>` : ''}</div>`;
}

function cardLista() {
  if (!ui.itens.size) return '';
  const on = ligadosDe();
  const feitos = doGrupo().filter((x) => x.feito);
  const falhas = falhasDe();
  return `<div class="card adm adm-financeiro"><div class="grp-h"><h2>Com WhatsApp ligado</h2><span class="count">${clientes(on.length)}</span></div>
    ${on.length ? '' : `<p class="muted as-dica">${ui.proximo === null && !falhas.length ? 'Nenhum cliente com o WhatsApp ligado.' : 'Nenhum até aqui.'}</p>`}
    ${editar() && on.length ? `<div class="cp-bts"><button class="btn primary" data-act="avztodos" ${travado()}>${ui.fazendo === 'desligando' && ui.canal === 'whatsapp' ? `Desligando ${ui.feitos}…` : `Desligar de todos (${on.length})`}</button></div>` : ''}
    ${on.length || feitos.length ? `<ul class="as-lista as-res-lista">${[...on, ...feitos].map(linha).join('')}</ul>` : ''}
    ${falhas.length ? `<p class="erro">Não deu para ler ${clientes(falhas.length)}: ${esc(falhas[0].erro)}</p>
      <div class="cp-bts"><button class="btn" data-act="avzfalhas" ${travado()}>Ler estes de novo</button></div>` : ''}</div>`;
}

// E-mail. Quem não deu para ler (sem emails) fica fora das contas.
const EMAIL = { ligado: ['Ligado', 'hot'], desligado: ['Desligado', 'pleno'], sem: ['Sem endereço', 're'] };
const situacaoEmail = (x) => (!x.temEmail ? 'sem' : x.mudo || !x.emails ? 'desligado' : 'ligado');
const comEmail = () => doGrupo().filter((x) => x.emails !== undefined && situacaoEmail(x) === 'ligado');
function cardEmail() {
  const doFiltro = doGrupo();
  const lidos = doFiltro.filter((x) => x.emails !== undefined);
  if (!lidos.length) return '';
  const grupos = { ligado: [], desligado: [], sem: [] };
  lidos.forEach((x) => grupos[situacaoEmail(x)].push(x));
  const mostra = grupos[ui.email].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  const faltam = doFiltro.length - lidos.length;
  const detalhe = (x) => (x.mudo ? 'todos os avisos de cobrança desligados' : `e-mail em ${x.emails} de ${x.avisos} avisos`);
  return `<div class="card adm adm-financeiro"><div class="grp-h"><h2>E-mail</h2><span class="count">${clientes(lidos.length)}</span></div>
    <p class="muted as-dica">Desligar tira só o e-mail; WhatsApp, SMS e ligação ficam como estão. Sem endereço no ASAAS, a pessoa não recebe.</p>
    <div class="as-tipos">${Object.entries(EMAIL).map(([k, [t]]) => `<button type="button" class="chip${ui.email === k ? ' on' : ''}" data-act="avzemail" data-k="${k}" aria-pressed="${ui.email === k}">${t} · ${grupos[k].length}</button>`).join('')}</div>
    ${editar() && ui.email === 'ligado' && mostra.length ? `<div class="cp-bts"><button class="btn primary" data-act="avzemailtodos" ${travado()}>${ui.fazendo === 'desligando' && ui.canal === 'email' ? `Desligando ${ui.feitos}…` : `Desligar e-mail de todos (${mostra.length})`}</button></div>` : ''}
    ${mostra.length ? `<ul class="as-lista as-res-lista">${mostra.map((x) => `<li class="as-res"><div class="as-res-c">
      <span class="as-l1"><b>${esc(x.nome || 'Sem nome')}</b><span class="badge ${EMAIL[ui.email][1]}">${EMAIL[ui.email][0]}</span></span>
      <span class="as-l2 muted">${esc(x.id)} · ${detalhe(x)}</span>
      ${x.erroEmail ? `<span class="as-l2 erro">${esc(x.erroEmail)}</span>` : ''}
      ${editar() && ui.email === 'ligado' ? `<div class="cp-bts"><button class="btn" data-act="avzemailum" data-id="${esc(x.id)}" ${travado()}>Desligar e-mail</button></div>` : ''}</div></li>`).join('')}</ul>` : '<p class="muted as-dica">Ninguém nesta situação.</p>'}
    ${faltam ? `<p class="muted as-dica">Fora da conta: ${clientes(faltam)} que não deu para ler.</p>` : ''}</div>`;
}

export function render() {
  if (!ui.contas) {
    if (!ui.lendoContas && !ui.erro) lerContas();
    return `<section class="panel"><div class="card adm adm-financeiro"><h2>Avisos do ASAAS</h2>${ui.erro ? `<p class="erro">${esc(ui.erro)}</p><button class="btn" data-act="avztentar">Tentar de novo</button>` : '<p class="muted as-dica">Carregando…</p>'}</div></section>`;
  }
  return `<section class="panel">${cardProcurar()}${cardLista()}${cardEmail()}</section>`;
}

const conta = () => NOME_CONTA[ui.conta];
export const cliques = {
  avztentar() { ui.erro = ''; avisar(); },
  avzprocurar() { if (!ui.fazendo) procurar(); },
  avzparar() { ui.parar = true; avisar(); },
  avzfalhas() { if (!ui.fazendo) emLotes('conferir', falhasDe().map((x) => x.id)); },
  avzemail(el) { ui.email = el.dataset.k; avisar(); },
  avzum(el) {
    if (ui.fazendo || !confirm(`Desligar o WhatsApp do ASAAS para ${ui.itens.get(el.dataset.id)?.nome || 'este cliente'}?`)) return;
    emLotes('desligar', [el.dataset.id]);
  },
  avztodos() {
    const ids = ligadosDe().map((x) => x.id);
    if (ui.fazendo || !ids.length || !confirm(`Desligar o WhatsApp do ASAAS para ${clientes(ids.length)} da conta ${conta()}${ui.grupo ? ` (${nomeGrupo()})` : ''}? Para ligar de novo, é no painel do ASAAS, um por um.`)) return;
    emLotes('desligar', ids);
  },
  avzemailum(el) {
    if (ui.fazendo || !confirm(`Desligar os e-mails de cobrança do ASAAS para ${ui.itens.get(el.dataset.id)?.nome || 'este cliente'}?`)) return;
    emLotes('desligar', [el.dataset.id], 'email');
  },
  avzemailtodos() {
    const ids = comEmail().map((x) => x.id);
    if (ui.fazendo || !ids.length || !confirm(`Desligar os e-mails de cobrança do ASAAS para ${clientes(ids.length)} da conta ${conta()}${ui.grupo ? ` (${nomeGrupo()})` : ''}? Para ligar de novo, é no painel do ASAAS, um por um.`)) return;
    emLotes('desligar', ids, 'email');
  },
};

export const mudancas = {
  avzconta(t) { if (ui.fazendo !== 'desligando') { ui = { ...vazio(), contas: ui.contas, grupos: ui.grupos, conta: t.value }; avisar(); } },
  avzgrupo(t) { if (ui.fazendo !== 'desligando') { ui.grupo = t.value; avisar(); } },
};
