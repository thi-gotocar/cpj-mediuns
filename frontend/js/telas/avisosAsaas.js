// Sub-aba "Avisos do ASAAS" do Financeiro: procura, conta por conta, os clientes com aviso de cobrança ligado no ASAAS, em cada
// tipo (CANAL), e desliga um tipo por vez (api/_lib/avisosAsaas.js). Quem só vê a aba ASAAS procura, mas não desliga.
// Vai ao ASAAS aos poucos, um pedido depois do outro; o que chegou já aparece.

import { pode, lerAvisosAsaas, acaoAvisosAsaas, avisar } from '../estado.js';
import { esc, toast, lidoAs } from '../util.js';
import { NOME_CONTA } from '/shared/formato.js';

const LOTE = 5;
const editar = () => pode('asaas:editar');
const clientes = (n) => `${n} ${n === 1 ? 'cliente' : 'clientes'}`;

// contas: [{ conta, ambiente }]; itens: id → { id, nome, avisos, os números e quando (api), mudo, temEmail, temTelefone, erro (da leitura), erros: canal → o de desligar };
// tipo: o canal à mostra; situacao: 'ligado' | 'desligado' | 'sem';
// grupos: [{ id, nome }] do cadastro e grupo, o escolhido ('' = todos, 'sem' = sem ligação), que filtram o que já foi lido; grupoAsaas: o
// nome do grupo no ASAAS com que a leitura foi feita (o ASAAS filtra); proximo: de onde continuar (null = leu tudo);
// guardado: esta leitura aceita a que o servidor guardou há até 10 min (Atualizar, não); lidoEm: a hora da mais velha;
// fazendo: 'lendo' | 'desligando'; canal: o que está sendo desligado (chave de CANAL); parar: pedido de parada.
const vazio = () => ({ contas: null, lendoContas: false, erro: '', conta: '', itens: new Map(), total: 0, proximo: 0, comecou: false, guardado: true, lidoEm: 0, fazendo: '', canal: '', feitos: '', parar: false, tipo: 'whatsapp', situacao: 'ligado', grupos: [], grupo: '', grupoAsaas: '' });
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
  const guardado = !u.comecou || digitado !== u.grupoAsaas;   // tocar em Atualizar lê na hora
  if (!u.comecou || u.proximo === null || digitado !== u.grupoAsaas) Object.assign(u, { itens: new Map(), total: 0, proximo: 0, comecou: true, guardado, lidoEm: 0, grupoAsaas: digitado });
  comecar(u, 'lendo');
  while (u === ui && u.proximo !== null && !u.parar) {
    try {
      const r = await lerAvisosAsaas(u.conta, u.proximo, u.grupoAsaas, u.guardado);
      // Página inteira com erro (ex.: a chave não tem permissão): não insiste nas próximas.
      if (r.itens.length && r.itens.every((x) => x.erro)) throw new Error(r.itens[0].erro);
      r.itens.forEach((x) => u.itens.set(x.id, x));
      u.total = r.total;
      u.lidoEm = Math.min(u.lidoEm || Infinity, r.lidoEm);
      u.proximo = r.proximo;
    } catch (e) { u.erro = e.message; break; }
    if (u === ui) avisar();
  }
  acabar(u);
}

// n: o número do item; para: o que vai na confirmação; tem: o que o cliente precisa ter no ASAAS para receber.
const CANAL = {
  whatsapp: { nome: 'WhatsApp', n: 'ligados', para: 'o WhatsApp' },
  email: { nome: 'E-mail', n: 'emails', para: 'os e-mails', tem: 'temEmail', sem: 'Sem endereço' },
  sms: { nome: 'SMS', n: 'sms', para: 'os SMS', tem: 'temTelefone', sem: 'Sem telefone' },
  ligacao: { nome: 'Ligação', n: 'ligacoes', para: 'as ligações', tem: 'temTelefone', sem: 'Sem telefone' },
  emailCasa: { nome: 'E-mail para a casa', n: 'emailsCasa', para: 'os e-mails que a casa recebe' },
  smsCasa: { nome: 'SMS para a casa', n: 'smsCasa', para: 'os SMS que a casa recebe' },
};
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
        u.itens.set(x.id, op === 'desligar' ? { ...antes, ...x, erro: antes.erro, erros: { ...antes.erros, [canal]: x.erro } } : { ...antes, ...x });
        if (!x.erro) certos += 1;
        if (parar) { u.erro = x.erro; u.parar = true; }
      }
      if (itens.every((x) => x.erro)) { u.erro = itens[0].erro; break; }
    } catch (e) { u.erro = e.message; break; }
  }
  if (op === 'desligar') toast(certos === ids.length ? `${CANAL[canal].nome}: desligado em ${clientes(certos)}.` : `Desligado em ${certos} de ${ids.length}. Veja a lista.`);
  acabar(u);
}

// ---------- desenho ----------
const noGrupo = (x) => !ui.grupo || (ui.grupo === 'sem' ? !x.grupos.length : x.grupos.includes(ui.grupo));
const doGrupo = () => [...ui.itens.values()].filter(noGrupo);
const nomeGrupo = () => (ui.grupo === 'sem' ? 'Sem ligação com o cadastro' : ui.grupos.find((g) => g.id === ui.grupo)?.nome || '');
const porNome = (a, b) => a.nome.localeCompare(b.nome, 'pt-BR');
// Quem não deu para ler (sem o total de avisos) fica fora das contas.
const lidosDe = () => doGrupo().filter((x) => x.avisos !== undefined);
const falhasDe = () => doGrupo().filter((x) => x.avisos === undefined);
// WhatsApp com todos os avisos desligados continua em Ligado: se reativarem o cliente no painel, volta a sair.
function situacao(x, canal) {
  const C = CANAL[canal];
  if (C.tem && !x[C.tem]) return 'sem';
  return !x[C.n] || (x.mudo && canal !== 'whatsapp') ? 'desligado' : 'ligado';
}
const ligadosDe = (canal) => lidosDe().filter((x) => situacao(x, canal) === 'ligado').sort(porNome);
const travado = () => (ui.fazendo ? 'disabled' : '');

const dias = (n) => `${n} ${n === 1 ? 'dia' : 'dias'}`;
const MOMENTO = {
  PAYMENT_CREATED: () => 'cobrança criada', PAYMENT_UPDATED: () => 'cobrança alterada', PAYMENT_RECEIVED: () => 'pagamento recebido',
  PAYMENT_DUEDATE_WARNING: (n) => (n ? `${dias(n)} antes de vencer` : 'no dia do vencimento'), PAYMENT_OVERDUE: (n) => (n ? `vencida há ${dias(n)}` : 'quando vence sem pagar'),
  SEND_LINHA_DIGITAVEL: () => 'linha digitável do boleto',
};
const momentos = (L = []) => L.map(([e, n]) => MOMENTO[e]?.(n) || e).filter(Boolean).join(', ');

function linha(x, canal) {
  const C = CANAL[canal], s = situacao(x, canal), [rotulo, cor] = SITUACAO[s];
  const quando = s === 'ligado' ? momentos(x.quando?.[canal]) : '';
  return `<li class="as-res"><div class="as-res-c">
    <span class="as-l1"><b>${esc(x.nome || 'Sem nome')}</b><span class="badge ${cor}">${s === 'sem' ? C.sem : rotulo}</span></span>
    <span class="as-l2 muted">${esc(x.id)} · ${x[C.n]} de ${x.avisos} avisos</span>
    ${quando ? `<span class="as-l2 muted">Quando: ${esc(quando)}</span>` : ''}
    ${x.mudo ? '<span class="as-l2 muted">Este cliente está com todos os avisos de cobrança desligados.</span>' : ''}
    ${x.erros?.[canal] ? `<span class="as-l2 erro">${esc(x.erros[canal])}</span>` : ''}
    ${editar() && s === 'ligado' ? `<div class="cp-bts"><button class="btn" data-act="avzum" data-id="${esc(x.id)}" ${travado()}>Desligar</button></div>` : ''}
  </div></li>`;
}

function cardProcurar() {
  const amb = ui.contas.find((c) => c.conta === ui.conta)?.ambiente || '';
  const lidos = ui.itens.size;
  const texto = ui.fazendo === 'lendo' ? 'Procurando…' : ui.comecou && ui.proximo !== null ? 'Continuar' : ui.comecou ? 'Atualizar' : 'Procurar clientes';
  return `<div class="card adm adm-financeiro"><div class="grp-h"><h2>Avisos do ASAAS</h2><span class="count">${esc(amb)}</span></div>
    <p class="muted as-dica">Mostra quem recebe do ASAAS o aviso de cobrança, por tipo (WhatsApp, e-mail, SMS e ligação), e os que a casa recebe, para desligar. Os avisos que o app manda pelo WhatsApp não mudam.</p>
    ${ui.contas.length ? `<label class="field">Conta
      <select id="avz-conta" data-act="avzconta" ${ui.fazendo === 'desligando' ? 'disabled' : ''}>${ui.contas.map(({ conta }) => `<option value="${conta}"${conta === ui.conta ? ' selected' : ''}>${NOME_CONTA[conta]}</option>`).join('')}</select></label>
    <label class="field">Grupo no ASAAS (opcional)<input type="text" id="avz-grupo" maxlength="100" autocomplete="off" placeholder="Nome como está no ASAAS; vazio = todos" value="${esc(ui.grupoAsaas)}" ${travado()}></label>
    <div class="cp-bts"><button class="btn primary" data-act="avzprocurar" ${travado()}>${texto}</button>${ui.fazendo ? `<button class="btn" data-act="avzparar" ${ui.parar ? 'disabled' : ''}>Parar</button>` : ''}</div>`
    : '<p class="erro">Nenhuma conta do ASAAS está com a chave na Vercel.</p>'}
    ${ui.comecou ? `<p class="as-dica" role="status">${lidos}${ui.total > lidos ? ` de ${ui.total}` : ''} ${lidos === 1 && ui.total <= 1 ? 'cliente lido' : 'clientes lidos'}${ui.proximo === null ? '' : ui.fazendo === 'lendo' ? '' : ' (faltam clientes)'}.</p>` : ''}
    ${ui.fazendo ? '' : lidoAs(ui.lidoEm)}
    ${ui.comecou && ui.grupoAsaas ? `<p class="muted as-dica">Grupo no ASAAS: <b>${esc(ui.grupoAsaas)}</b>. Confira se a quantidade bate com a do painel antes de desligar.</p>` : ''}
    ${ui.itens.size ? `<label class="field">Mostrar
      <select id="avz-grupo-cad" data-act="avzgrupo" ${ui.fazendo === 'desligando' ? 'disabled' : ''}>${[['', 'Todos'], ...ui.grupos.map((g) => [g.id, g.nome]), ['sem', 'Sem ligação com o cadastro']]
    .map(([k, t]) => [k, t, [...ui.itens.values()].filter((x) => !k || (k === 'sem' ? !x.grupos.length : x.grupos.includes(k))).length]).filter(([k, , n]) => !k || n || k === ui.grupo)
    .map(([k, t, n]) => `<option value="${esc(k)}"${k === ui.grupo ? ' selected' : ''}>${esc(t)} · ${n}</option>`).join('')}</select></label>
      <p class="muted as-dica">O grupo vem do cadastro do app, pela pessoa com o mesmo CPF. Vale para as listas e para o Desligar de todos.</p>` : ''}
    ${ui.erro ? `<p class="erro">${esc(ui.erro)}</p>` : ''}</div>`;
}

const SITUACAO = { ligado: ['Ligado', 'hot'], desligado: ['Desligado', 'pleno'], sem: ['Sem contato', 're'] };
function cardLista() {
  if (!ui.itens.size) return '';
  const canal = ui.tipo, C = CANAL[canal];
  const lidos = lidosDe(), falhas = falhasDe();
  const grupos = { ligado: [], desligado: [], sem: [] };
  lidos.forEach((x) => grupos[situacao(x, canal)].push(x));
  const s = ui.situacao === 'sem' && !C.tem ? 'ligado' : ui.situacao;
  const mostra = grupos[s].sort(porNome);
  const chip = (act, k, on, t) => `<button type="button" class="chip${on ? ' on' : ''}" data-act="${act}" data-k="${k}" aria-pressed="${on}">${esc(t)}</button>`;
  return `<div class="card adm adm-financeiro"><div class="grp-h"><h2>Tipos de aviso</h2><span class="count">${clientes(lidos.length)}</span></div>
    <p class="muted as-dica">O número é de clientes com o aviso ligado. Desligar tira só o tipo escolhido.</p>
    <div class="as-tipos" role="group" aria-label="Tipo de aviso">${Object.entries(CANAL).map(([k, { nome }]) => chip('avztipo', k, k === canal, `${nome} · ${ligadosDe(k).length}`)).join('')}</div>
    <h3>${C.nome}</h3>
    <div class="as-tipos" role="group" aria-label="Situação">${Object.keys(SITUACAO).filter((k) => k !== 'sem' || C.tem).map((k) => chip('avzsit', k, k === s, `${k === 'sem' ? C.sem : SITUACAO[k][0]} · ${grupos[k].length}`)).join('')}</div>
    ${editar() && s === 'ligado' && mostra.length ? `<div class="cp-bts"><button class="btn primary" data-act="avztodos" ${travado()}>${ui.fazendo === 'desligando' ? `Desligando ${ui.feitos}…` : `Desligar de todos (${mostra.length})`}</button></div>` : ''}
    ${mostra.length ? `<ul class="as-lista as-res-lista">${mostra.map((x) => linha(x, canal)).join('')}</ul>` : `<p class="muted as-dica">${ui.proximo === null ? 'Ninguém nesta situação.' : 'Ninguém até aqui.'}</p>`}
    ${falhas.length ? `<p class="erro">Não deu para ler ${clientes(falhas.length)}: ${esc(falhas[0].erro)}</p>
      <div class="cp-bts"><button class="btn" data-act="avzfalhas" ${travado()}>Ler estes de novo</button></div>` : ''}</div>`;
}

export function render() {
  if (!ui.contas) {
    if (!ui.lendoContas && !ui.erro) lerContas();
    return `<section class="panel"><div class="card adm adm-financeiro"><h2>Avisos do ASAAS</h2>${ui.erro ? `<p class="erro">${esc(ui.erro)}</p><button class="btn" data-act="avztentar">Tentar de novo</button>` : '<p class="muted as-dica">Carregando…</p>'}</div></section>`;
  }
  return `<section class="panel">${cardProcurar()}${cardLista()}</section>`;
}

const conta = () => NOME_CONTA[ui.conta];
export const cliques = {
  avztentar() { ui.erro = ''; avisar(); },
  avzprocurar() { if (!ui.fazendo) procurar(); },
  avzparar() { ui.parar = true; avisar(); },
  avzfalhas() { if (!ui.fazendo) emLotes('conferir', falhasDe().map((x) => x.id)); },
  avztipo(el) { if (ui.fazendo !== 'desligando') { ui.tipo = el.dataset.k; ui.situacao = 'ligado'; avisar(); } },
  avzsit(el) { ui.situacao = el.dataset.k; avisar(); },
  avzum(el) {
    if (ui.fazendo || !confirm(`Desligar ${CANAL[ui.tipo].para} de cobrança do ASAAS no cliente ${ui.itens.get(el.dataset.id)?.nome || 'escolhido'}?`)) return;
    emLotes('desligar', [el.dataset.id], ui.tipo);
  },
  avztodos() {
    const ids = ligadosDe(ui.tipo).map((x) => x.id);
    if (ui.fazendo || !ids.length || !confirm(`Desligar ${CANAL[ui.tipo].para} de cobrança do ASAAS em ${clientes(ids.length)} da conta ${conta()}${ui.grupo ? ` (${nomeGrupo()})` : ''}? Para ligar de novo, é no painel do ASAAS, um por um.`)) return;
    emLotes('desligar', ids, ui.tipo);
  },
};

export const mudancas = {
  avzconta(t) { if (ui.fazendo !== 'desligando') { ui = { ...vazio(), contas: ui.contas, grupos: ui.grupos, conta: t.value }; avisar(); } },
  avzgrupo(t) { if (ui.fazendo !== 'desligando') { ui.grupo = t.value; avisar(); } },
};
