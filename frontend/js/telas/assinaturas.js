// Sub-aba "Assinaturas" do Financeiro: escolhe a turma, confere no ASAAS (conta Compras) o cliente de cada aluno pelo CPF e
// gera a assinatura mensal por Pix dos marcados (api/_lib/assinaturas.js). Quem só vê a aba ASAAS confere, mas não gera.
// Vai ao ASAAS em lotes pequenos, um depois do outro; cada resposta já aparece na lista.

import { pode, lerAssinaturas, acaoAssinaturas, avisar } from '../estado.js';
import { esc, toast, hoje } from '../util.js';
import { centavos, reais } from '/shared/ervas.js';

const LOTE_CONFERIR = 5;
const LOTE_GERAR = 3;
const R = (v) => reais(centavos(v));
const dia = (d) => String(d).slice(0, 10).split('-').reverse().join('/');
const editar = () => pode('asaas:editar');
const pessoas = (n) => `${n} ${n === 1 ? 'pessoa' : 'pessoas'}`;
// situação → [rótulo, cor do selo]
const SITUACAO = {
  criada: ['Criada', 'pleno'], tem: ['Já tem assinatura', 'new'], pronto: ['Pronto', 'rep'], varios: ['Mais de um cliente', 'hot'],
  terminada: ['Assinatura terminou', 'hot'], erro: ['Erro', 're'], conferindo: ['Conferindo', 'hot'], falha: ['Não conferido', 're'],
  sem_cpf: ['Sem CPF', 're'], sem_cliente: ['Sem cadastro no ASAAS', 're'],
};
const ORDEM = Object.keys(SITUACAO);

// base: { ambiente, configurada, turmas }; itens: id → situação (sem ela, ainda lendo); marcados: ids; cliente: id → cliente
// escolhido; filtro: situação à mostra; form: o que foi digitado; confirmar: os dados à espera do Confirmar.
const formVazio = () => ({ valor: '', vencimento: '', parcelas: '', semFim: false, descricao: '' });
const vazio = () => ({ base: null, lendoBase: false, erro: '', turma: '', alunos: null, itens: new Map(), marcados: new Set(), cliente: new Map(), filtro: '', lendo: false, gerando: '', form: formVazio(), confirmar: null });
let ui = vazio();
// Gerando, a tela fica como está: a lista continua dizendo quem já foi.
export function limpar() { if (!ui.gerando) ui = vazio(); }

const ocupado = () => ui.lendo || !!ui.gerando;
const lotes = (l, n) => Array.from({ length: Math.ceil(l.length / n) }, (_, i) => l.slice(i * n, (i + 1) * n));

async function lerBase() {
  const u = ui;
  u.lendoBase = true;
  try { u.base = await lerAssinaturas(); u.erro = ''; } catch (e) { u.erro = e.message; }
  u.lendoBase = false;
  if (u === ui) avisar();
}

async function abrirTurma(turma) {
  const { base, form } = ui;
  ui = { ...vazio(), base, form, turma };
  const u = ui;
  avisar();
  if (!turma) return;
  try { u.alunos = (await lerAssinaturas(turma)).alunos; } catch (e) { u.erro = e.message; }
  if (u !== ui) return;
  avisar();
  if (u.alunos?.length && base.configurada) await conferir(u.alunos.map((a) => a.id));
}

async function conferir(ids) {
  const u = ui;
  u.lendo = true;
  u.confirmar = null;
  ids.forEach((id) => { u.itens.delete(id); u.marcados.delete(id); });
  avisar();
  await conferirLotes(u, ids);
  u.lendo = false;
  if (u === ui) avisar();
}

// Turma trocada no meio: para (só leitura, nada se perde).
async function conferirLotes(u, ids) {
  for (const lote of lotes(ids, LOTE_CONFERIR)) {
    if (u !== ui) return;
    let itens = [];
    let motivo = 'Não deu para conferir. Tente de novo.';
    try { itens = (await acaoAssinaturas('conferir', { turma: u.turma, ids: lote })).itens; } catch (e) { motivo = e.message; }
    guardar(u, lote, itens, 'falha', motivo);
    if (u === ui) avisar();
  }
}

// Aluno que não voltou na resposta (erro, ou saiu da turma) fica com a situação e o motivo dados.
function guardar(u, ids, itens, situacao, detalhe) {
  const veio = new Map(itens.map((x) => [x.id, x]));
  ids.forEach((id) => u.itens.set(id, veio.get(id) || { id, situacao, detalhe, clientes: [], assinaturas: [], pode: false }));
}

async function gerar() {
  const u = ui;
  const { ids, dados } = u.confirmar;
  u.confirmar = null;
  let feitos = 0;
  let parou = '';
  for (const lote of lotes(ids, LOTE_GERAR)) {
    u.gerando = `Gerando ${feitos + 1} a ${feitos + lote.length} de ${ids.length}…`;
    avisar();
    try {
      const { itens } = await acaoAssinaturas('gerar', { turma: u.turma, itens: lote.map((id) => ({ id, cliente: u.cliente.get(id) || '', vistas: u.itens.get(id).assinaturas.map((s) => s.id) })), ...dados });
      guardar(u, lote, itens, 'falha', 'Não está mais nesta turma.');
    } catch (e) {
      // Sem resposta do servidor, pode ter sido criada: para aqui e deixa para a conferência.
      guardar(u, lote, [], 'conferindo', `${e.message} Confira de novo em 1 minuto.`);
      parou = e.message;
    }
    lote.forEach((id) => u.marcados.delete(id));
    feitos += lote.length;
    if (parou) break;
  }
  u.gerando = '';
  const criadas = ids.filter((id) => u.itens.get(id)?.situacao === 'criada').length;
  toast(parou ? `Parou no meio: ${parou}` : criadas === ids.length ? `Assinaturas criadas: ${criadas}.` : `Criadas ${criadas} de ${ids.length}. Veja as outras na lista.`);
  avisar();
}

// ---------- desenho ----------
const descreve = (s) => `${R(s.valor)}${s.ciclo === 'MONTHLY' ? ' por mês' : ''}${s.descricao ? ` · ${esc(s.descricao)}` : ''}${s.proximo && s.status === 'ACTIVE' ? ` · próximo vencimento ${dia(s.proximo)}` : ''}${s.status === 'INACTIVE' ? ' · suspensa' : ''}${s.status === 'EXPIRED' ? ' · terminou' : ''}`;
// O cliente que vai ser cobrado: o único do CPF ou o escolhido.
const clienteDe = (id) => { const L = ui.itens.get(id)?.clientes || []; return L.length === 1 ? L[0] : L.find((c) => c.id === ui.cliente.get(id)); };
const marcavel = (x) => editar() && x?.pode && (x.clientes.length === 1 || ui.cliente.has(x.id));

function linha(a) {
  const x = ui.itens.get(a.id);
  const [rot, cor] = x ? SITUACAO[x.situacao] || [x.situacao, ''] : [ui.base.configurada ? 'Lendo…' : 'Não conferido', 'sn-sem'];
  const travado = ocupado() || ui.confirmar;
  const escolha = editar() && x?.pode && x.clientes.length > 1 ? `<label class="field">Cliente no ASAAS
      <select data-act="assincliente" data-id="${a.id}" ${travado ? 'disabled' : ''}><option value="">Escolha…</option>${x.clientes.map((c) => `<option value="${esc(c.id)}"${ui.cliente.get(a.id) === c.id ? ' selected' : ''}>${esc([c.nome || 'Sem nome', c.email, c.id].filter(Boolean).join(' · '))}</option>`).join('')}</select></label>` : '';
  return `<li class="as-res">
    <label class="as-res-m"><input type="checkbox" data-act="assinmarcar" data-id="${a.id}" aria-label="Marcar ${esc(a.nome)}" ${ui.marcados.has(a.id) ? 'checked' : ''} ${marcavel(x) && !travado ? '' : 'disabled'}></label>
    <div class="as-res-c">
      <span class="as-l1"><b>${esc(a.nome)}</b><span class="badge ${cor}">${esc(rot)}</span></span>
      ${x?.detalhe ? `<span class="as-l2 muted">${esc(x.detalhe)}</span>` : ''}
      ${(x?.assinaturas || []).map((s) => `<span class="as-l2">${descreve(s)}</span><span class="as-l2 muted">${esc(s.id)}</span>`).join('')}
      ${x?.clientes.length === 1 ? `<span class="as-l2 muted">No ASAAS: <b>${esc(x.clientes[0].nome || 'Sem nome')}</b></span>` : ''}
      ${escolha}
    </div></li>`;
}

function cardTurma() {
  const B = ui.base;
  return `<div class="card adm adm-financeiro"><div class="grp-h"><h2><span aria-hidden="true">🔁</span> Assinaturas</h2><span class="count">Conta Compras · ${esc(B.ambiente)}</span></div>
    <p class="muted as-dica">Escolha a turma: o app procura cada aluno no ASAAS pelo CPF e mostra quem já tem assinatura.</p>
    ${B.configurada ? '' : '<p class="erro">Falta a ASAAS_COMPRAS_API_KEY na Vercel.</p>'}
    <label class="field">Turma
      <select id="assin-turma" data-act="assinturma" ${ui.gerando ? 'disabled' : ''}><option value="">Escolha a turma…</option>${B.turmas.map((t) => `<option value="${t.id}"${t.id === ui.turma ? ' selected' : ''}>${esc(t.nome)} · ${t.total} ${t.total === 1 ? 'aluno' : 'alunos'}</option>`).join('')}</select></label>
    ${ui.erro ? `<p class="erro">${esc(ui.erro)}</p>` : ''}</div>`;
}

function cardAlunos() {
  if (!ui.turma || ui.erro) return '';
  if (!ui.alunos) return '<div class="card adm adm-financeiro"><p class="muted as-dica">Carregando…</p></div>';
  const conta = {};
  ui.itens.forEach((x) => { conta[x.situacao] = (conta[x.situacao] || 0) + 1; });
  const filtro = conta[ui.filtro] ? ui.filtro : '';
  const chip = (k, t, n) => `<button type="button" class="chip${filtro === k ? ' on' : ''}" data-act="assinfiltro" data-k="${k}" aria-pressed="${filtro === k}">${esc(t)} · ${n}</button>`;
  const mostra = ui.alunos.filter((a) => !filtro || ui.itens.get(a.id)?.situacao === filtro);
  const prontos = ui.alunos.filter((a) => ui.itens.get(a.id)?.situacao === 'pronto');
  const todos = prontos.length > 0 && prontos.every((a) => ui.marcados.has(a.id));
  const travado = ocupado() || ui.confirmar ? 'disabled' : '';
  return `<div class="card adm adm-financeiro"><div class="grp-h"><h2>Alunos</h2><span class="count">${ui.lendo ? `${ui.itens.size} de ${ui.alunos.length} conferidos` : ui.alunos.length}</span></div>
    <div class="as-tipos">${chip('', 'Todos', ui.alunos.length)}${ORDEM.filter((k) => conta[k]).map((k) => chip(k, SITUACAO[k][0], conta[k])).join('')}</div>
    <div class="cp-bts"><button class="btn" data-act="assinconferir" ${travado || (ui.base.configurada ? '' : 'disabled')}><span aria-hidden="true">↻</span> ${ui.lendo ? 'Conferindo…' : 'Conferir de novo'}</button>
      ${editar() && prontos.length ? `<button class="btn" data-act="assintodos" ${travado}>${todos ? 'Desmarcar os prontos' : `Marcar os prontos (${prontos.length})`}</button>` : ''}</div>
    <ul class="as-lista as-res-lista">${mostra.map(linha).join('')}</ul></div>`;
}

function cardGerar() {
  if (!editar() || !ui.alunos?.length || !ui.base.configurada) return '';
  const F = ui.form;
  const cab = `<div class="grp-h"><h2>Gerar assinaturas</h2><span class="count">${pessoas(ui.confirmar ? ui.confirmar.ids.length : ui.marcados.size)}</span></div>`;
  if (ui.gerando) return `<div class="card adm adm-financeiro">${cab}<p class="as-dica" role="status">${esc(ui.gerando)} Não feche o app.</p></div>`;
  if (ui.confirmar) {
    const { ids, dados } = ui.confirmar;
    const v = Number(dados.valor);
    return `<div class="card adm adm-financeiro">${cab}
      <p class="as-dica">Criar no ASAAS (<b>${esc(ui.base.ambiente)}</b>), na conta Compras, uma assinatura mensal por Pix para <b>${pessoas(ids.length)}</b>:</p>
      <ul class="as-cfg"><li><b>${R(v)}</b> por mês cada · total de <b>${R(v * ids.length)}</b> por mês</li>
        <li>Primeiro vencimento: <b>${dia(dados.vencimento)}</b></li>
        <li>${dados.semFim ? '<b>Sem fim</b>: cobra todo mês até alguém remover no ASAAS' : `<b>${dados.parcelas}</b> ${dados.parcelas === 1 ? 'parcela' : 'parcelas'}`}</li>
        <li>Descrição: <b>${esc(dados.descricao)}</b></li></ul>
      <p class="as-dica">Confira se o aluno e o cliente do ASAAS são a mesma pessoa:</p>
      <ul class="as-lista">${ui.alunos.filter((a) => ids.includes(a.id)).map((a) => `<li><b>${esc(a.nome)}</b><span class="as-l2 muted">No ASAAS: ${esc(clienteDe(a.id)?.nome || 'Sem nome')}</span></li>`).join('')}</ul>
      <div class="cp-bts"><button class="btn" data-act="assinvoltar">Voltar</button><button class="btn primary" data-act="assingerar">Criar ${ids.length} ${ids.length === 1 ? 'assinatura' : 'assinaturas'}</button></div></div>`;
  }
  return `<div class="card adm adm-financeiro">${cab}
    <form id="f-assin" class="as-busca" autocomplete="off">
      <label class="field">Valor por mês (R$)<input id="assin-valor" data-act="assincampo" data-k="valor" inputmode="decimal" placeholder="110,00" value="${esc(F.valor)}"></label>
      <label class="field">Primeiro vencimento<input type="date" id="assin-venc" data-act="assincampo" data-k="vencimento" min="${hoje()}" value="${esc(F.vencimento)}"></label>
      <label class="field">Quantas parcelas<input id="assin-parc" data-act="assincampo" data-k="parcelas" inputmode="numeric" placeholder="12" value="${esc(F.parcelas)}" ${F.semFim ? 'disabled' : ''}></label>
      <label class="of-sw"><input type="checkbox" role="switch" data-act="assinsemfim" ${F.semFim ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><b>Sem fim</b> <span class="muted">cobra até alguém remover no ASAAS</span></label>
      <label class="field">Descrição<input id="assin-desc" data-act="assincampo" data-k="descricao" maxlength="200" placeholder="Mensalidade Turma 12" value="${esc(F.descricao)}"></label>
      <button class="btn primary" ${ui.marcados.size && !ocupado() ? '' : 'disabled'}>Revisar</button>
    </form>
    <p class="muted as-dica">O ASAAS costuma criar a cobrança até 40 dias antes do vencimento: a primeira pode sair na hora e avisar a pessoa.</p></div>`;
}

export function render() {
  if (!ui.base) {
    if (!ui.lendoBase && !ui.erro) lerBase();
    return `<section class="panel"><div class="card adm adm-financeiro"><h2>Assinaturas</h2>${ui.erro ? `<p class="erro">${esc(ui.erro)}</p><button class="btn" data-act="assintentar">Tentar de novo</button>` : '<p class="muted as-dica">Carregando…</p>'}</div></section>`;
  }
  return `<section class="panel">${cardTurma()}${cardAlunos()}${cardGerar()}</section>`;
}

// Revisar: confere o que foi digitado (o servidor confere de novo) e mostra o resumo.
export function enviar() {
  if (ocupado() || !ui.marcados.size) return;
  const F = ui.form;
  document.querySelectorAll('#f-assin [data-k]').forEach((el) => { F[el.dataset.k] = el.value.trim(); });
  const limpo = F.valor.replace(/^r\$\s*/i, '');
  const valor = /^(\d+|\d{1,3}(\.\d{3})+)(,\d{1,2})?$/.test(limpo) ? Number(limpo.replace(/\./g, '').replace(',', '.')) : 0;
  const parcelas = Number(F.parcelas);
  const falta = !valor ? 'Valor inválido. Ex.: 110 ou 110,50.'
    : !F.vencimento || F.vencimento < hoje() ? 'Escolha o primeiro vencimento, de hoje em diante.'
      : !F.semFim && !(Number.isInteger(parcelas) && parcelas >= 1 && parcelas <= 120) ? 'Informe quantas parcelas (1 a 120) ou marque Sem fim.'
        : !F.descricao ? 'Escreva a descrição.' : '';
  if (falta) { toast(falta); return; }
  ui.confirmar = {
    ids: ui.alunos.map((a) => a.id).filter((id) => ui.marcados.has(id)),
    dados: { valor: valor.toFixed(2), vencimento: F.vencimento, descricao: F.descricao, ...(F.semFim ? { semFim: true } : { parcelas }) },
  };
  avisar();
}

export const cliques = {
  assintentar() { ui.erro = ''; avisar(); },
  assinfiltro(el) { ui.filtro = el.dataset.k; avisar(); },
  assinconferir() { if (!ocupado()) conferir(ui.alunos.map((a) => a.id)); },
  assintodos() {
    const prontos = ui.alunos.map((a) => a.id).filter((id) => ui.itens.get(id)?.situacao === 'pronto');
    const todos = prontos.every((id) => ui.marcados.has(id));
    prontos.forEach((id) => { if (todos) ui.marcados.delete(id); else ui.marcados.add(id); });
    avisar();
  },
  assinvoltar() { ui.confirmar = null; avisar(); },
  assingerar() { if (ui.confirmar && !ocupado()) gerar(); },
};

export const mudancas = {
  assinturma(t) { if (!ui.gerando) abrirTurma(t.value); },
  assinmarcar(t) { if (t.checked) ui.marcados.add(t.dataset.id); else ui.marcados.delete(t.dataset.id); avisar(); },
  assincliente(t) {
    if (t.value) ui.cliente.set(t.dataset.id, t.value);
    else { ui.cliente.delete(t.dataset.id); ui.marcados.delete(t.dataset.id); }
    avisar();
  },
  assincampo(t) { ui.form[t.dataset.k] = t.value.trim(); },
  assinsemfim(t) { ui.form.semFim = t.checked; avisar(); },
};
