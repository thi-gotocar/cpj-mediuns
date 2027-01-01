// Sub-aba "Assinaturas" do Financeiro: escolhe a turma, confere no ASAAS (conta Compras) o cliente de cada aluno pelo CPF e
// mostra quem tem cadastro duplicado e gera a assinatura mensal por Pix dos marcados (api/_lib/assinaturas.js). Quem só vê a aba ASAAS confere, mas não gera.
// Vai ao ASAAS em lotes pequenos, um depois do outro; cada resposta já aparece na lista.

import { pode, lerAssinaturas, acaoAssinaturas, avisar } from '../estado.js';
import { esc, toast, hoje } from '../util.js';
import { centavos, reais } from '/shared/ervas.js';
import { NOME_CONTA } from '/shared/formato.js';
import { telaJuros, jurosVazio, textoJuros, lerPct, pct } from './assinaturasJuros.js';

const LOTE_CONFERIR = 3;
const LOTE_GERAR = 3;
const R = (v) => reais(centavos(v));
const dia = (d) => String(d).slice(0, 10).split('-').reverse().join('/');
const editar = () => pode('asaas:editar');
const pessoas = (n) => `${n} ${n === 1 ? 'pessoa' : 'pessoas'}`;
// situação → [rótulo, cor do selo]
const SITUACAO = {
  criada: ['Criada', 'pleno'], tem: ['Já tem assinatura', 'new'], pronto: ['Pronto', 'rep'], varios: ['Cadastro duplicado', 're'],
  mensalidade: ['Tem na Mensalidade', 'new'], cobranca: ['Tem cobrança', 'hot'], terminada: ['Assinatura terminou', 'hot'], erro: ['Erro', 're'], conferindo: ['Conferindo', 'hot'], falha: ['Não conferido', 're'],
  sem_cpf: ['Sem CPF', 're'], sem_cliente: ['Sem cadastro no ASAAS', 're'],
};
const ORDEM = Object.keys(SITUACAO);
// Ao voltar à turma, confere de novo só estas (undefined: ainda não lido).
const REFAZER = [undefined, 'falha', 'conferindo', 'sem_cpf'];

// base: { ambiente, configurada, mensalidade, modelo, turmas }; itens: id → situação (sem ela, ainda lendo); lidos: turma → itens já
// conferidos com a tela aberta (voltar à turma não vai ao ASAAS de novo; gerar confere sempre, no servidor); marcados: ids;
// abertos: pessoas com os detalhes à mostra (id na lista, 'd'/'p' + id nos duplicados); filtro: situação à mostra; form: o que foi digitado; confirmar: os dados à espera do Confirmar.
const formVazio = () => ({ valor: '', vencimento: '', parcelas: '', semFim: false, descricao: '', juros: '', multa: '' });
const noCampo = (n) => (n == null ? '' : String(n).replace('.', ','));
const doModelo = (m) => (m ? { valor: Number(m.valor).toFixed(2).replace('.', ','), parcelas: m.parcelas ? String(m.parcelas) : '', semFim: !m.parcelas, descricao: m.descricao, juros: noCampo(m.juros), multa: noCampo(m.multa) } : {});
const vazio = () => ({ base: null, lendoBase: false, erro: '', turma: '', alunos: null, itens: new Map(), lidos: new Map(), marcados: new Set(), abertos: new Set(), filtro: '', lendo: false, gerando: '', ajustando: '', juros: jurosVazio(), salvando: false, form: formVazio(), confirmar: null });
let ui = vazio();
// Gerando, a tela fica como está: a lista continua dizendo quem já foi.
export function limpar() { if (!ui.gerando && !ui.ajustando) ui = vazio(); }

const ocupado = () => ui.lendo || !!ui.gerando || !!ui.ajustando;
const lotes = (l, n) => Array.from({ length: Math.ceil(l.length / n) }, (_, i) => l.slice(i * n, (i + 1) * n));

async function lerBase() {
  const u = ui;
  u.lendoBase = true;
  try { u.base = await lerAssinaturas(); u.erro = ''; Object.assign(u.form, doModelo(u.base.modelo)); } catch (e) { u.erro = e.message; }
  u.lendoBase = false;
  if (u === ui) avisar();
}

async function abrirTurma(turma) {
  const { base, form, lidos } = ui;
  if (turma && !lidos.has(turma)) lidos.set(turma, new Map());
  ui = { ...vazio(), base, form, lidos, turma, itens: lidos.get(turma) || new Map() };
  const u = ui;
  avisar();
  if (!turma) return;
  try { u.alunos = (await lerAssinaturas(turma)).alunos; } catch (e) { u.erro = e.message; }
  if (u !== ui) return;
  // Quem saiu da turma sai do guardado; só vai ao ASAAS quem falta ou ficou sem resposta.
  if (u.alunos) { const ids = new Set(u.alunos.map((a) => a.id)); [...u.itens.keys()].forEach((id) => { if (!ids.has(id)) u.itens.delete(id); }); }
  avisar();
  const faltam = (u.alunos || []).map((a) => a.id).filter((id) => REFAZER.includes(u.itens.get(id)?.situacao));
  if (faltam.length && base.configurada) await conferir(faltam);
}

async function conferir(ids) {
  const u = ui;
  u.lendo = true;
  u.confirmar = null;
  u.juros.confirmar = null;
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
  ids.forEach((id) => u.itens.set(id, veio.get(id) || { id, situacao, detalhe, clientes: [], clientesB: [], parecidos: [], assinaturas: [], mensalidade: [], cobrancas: [], pode: false }));
}

// O que a tela mostrava de assinatura terminada e de cobrança: o servidor só gera se não houver nada além disso.
const vistas = (x) => [...x.assinaturas, ...x.cobrancas].map((s) => s.id);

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
      const { itens } = await acaoAssinaturas('gerar', { turma: u.turma, itens: lote.map((id) => ({ id, vistas: vistas(u.itens.get(id)) })), ...dados });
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

const juros = telaJuros({ ui: () => ui, editar, ocupado, guardar, lotes });

// ---------- desenho ----------
const descreve = (s) => `${R(s.valor)}${s.ciclo === 'MONTHLY' ? ' por mês' : ''}${s.descricao ? ` · ${esc(s.descricao)}` : ''}${s.proximo && s.status === 'ACTIVE' ? ` · próximo vencimento ${dia(s.proximo)}` : ''}${textoJuros(s) ? ` · ${textoJuros(s)}` : ''}${s.status === 'INACTIVE' ? ' · suspensa' : ''}${s.status === 'EXPIRED' ? ' · terminou' : ''}`;
const descreveCobranca = (c) => `${NOME_CONTA[c.conta]}: ${c.paga ? 'mensalidade paga' : c.vencimento < hoje() ? 'cobrança vencida' : 'cobrança em aberto'} · ${R(c.valor)}${c.descricao ? ` · ${esc(c.descricao)}` : ''} · ${c.paga || c.vencimento < hoje() ? 'venceu' : 'vence'} ${dia(c.vencimento)}`;
const marcavel = (x) => editar() && x?.pode;

const seta = (aberto) => `<span class="seta" aria-hidden="true">${aberto ? '▾' : '▸'}</span>`;

// Cada pessoa vem minimizada (nome e situação); tocar no nome mostra os detalhes.
function linha(a) {
  const x = ui.itens.get(a.id);
  const [rot, cor] = x ? SITUACAO[x.situacao] || [x.situacao, ''] : [ui.base.configurada ? 'Lendo…' : 'Não conferido', 'sn-sem'];
  const travado = ocupado() || ui.confirmar;
  const aberto = ui.abertos.has(a.id);
  const detalhes = !x ? '' : `${x.detalhe ? `<span class="as-l2 muted">${esc(x.detalhe)}</span>` : ''}
      ${x.assinaturas.map((s) => `<span class="as-l2">${descreve(s)}</span><span class="as-l2 muted">${esc(s.id)}</span>`).join('')}
      ${x.clientes.length === 1 ? `<span class="as-l2 muted">No ASAAS: <b>${esc(x.clientes[0].nome || 'Sem nome')}</b></span>` : ''}
      ${(x.mensalidade || []).map((s) => `<span class="as-l2">Mensalidade: ${descreve(s)}</span>`).join('')}
      ${(x.cobrancas || []).map((c) => `<span class="as-l2">${descreveCobranca(c)}</span>`).join('')}`.trim();
  const topo = `<b>${esc(a.nome)}</b><span class="as-sub-x"><span class="badge ${cor}">${esc(rot)}</span>`;
  return `<li class="as-res as-min">
    <label class="as-res-m"><input type="checkbox" data-act="assinmarcar" data-id="${a.id}" aria-label="Marcar ${esc(a.nome)}" ${ui.marcados.has(a.id) ? 'checked' : ''} ${marcavel(x) && !travado ? '' : 'disabled'}></label>
    <div class="as-res-c">
      ${detalhes ? `<button type="button" class="as-sub-h" data-act="assinabrir" data-k="${a.id}" aria-expanded="${aberto}">${topo}${seta(aberto)}</span></button>${aberto ? detalhes : ''}` : `<span class="as-sub-h">${topo}</span></span>`}
    </div></li>`;
}

function cardTurma() {
  const B = ui.base;
  return `<div class="card adm adm-financeiro"><div class="grp-h"><h2><span aria-hidden="true">🔁</span> Assinaturas</h2><span class="count">Conta Compras · ${esc(B.ambiente)}</span></div>
    <p class="muted as-dica">Escolha a turma: o app procura cada aluno no ASAAS pelo CPF e mostra quem já tem assinatura.</p>
    ${B.configurada ? '' : '<p class="erro">Falta a ASAAS_COMPRAS_API_KEY na Vercel.</p>'}
    ${B.mensalidade ? '' : '<p class="erro">A conta Mensalidade não está ligada: quem já paga por lá não aparece aqui.</p>'}
    <label class="field">Turma
      <select id="assin-turma" data-act="assinturma" ${ui.gerando || ui.ajustando ? 'disabled' : ''}><option value="">Escolha a turma…</option>${B.turmas.map((t) => `<option value="${t.id}"${t.id === ui.turma ? ' selected' : ''}>${esc(t.nome)} · ${t.total} ${t.total === 1 ? 'aluno' : 'alunos'}</option>`).join('')}</select></label>
    ${ui.erro ? `<p class="erro">${esc(ui.erro)}</p>` : ''}</div>`;
}

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const fichaCliente = (c, extra) => `<li><b>${esc(c.nome || 'Sem nome')}</b><span class="as-l2 muted">Conta ${NOME_CONTA[c.conta]} · ${esc([c.email, c.id].filter(Boolean).join(' · '))}</span>
    <span class="as-l2">${c.criado ? `Criado em ${dia(c.criado)} · ` : ''}${extra}</span></li>`;

// Quem tem mais de um cliente com o mesmo CPF numa conta (na Compras, não gera até arrumar) e os possíveis: mesmo nome, sem
// o CPF do cadastro. O app só mostra; arrumar é no painel do ASAAS.
function cardDuplicados() {
  if (!ui.alunos || !ui.itens.size) return '';
  const itens = ui.alunos.map((a) => ui.itens.get(a.id)).filter(Boolean);
  const nomeDe = new Map(ui.alunos.map((a) => [a.id, a.nome]));
  const certos = itens.map((x) => ({ x, L: [x.clientes, x.clientesB].filter((l) => l.length > 1).flat() })).filter((d) => d.L.length);
  const talvez = itens.filter((x) => x.parecidos?.length);
  const semBusca = itens.filter((x) => x.parecidos === null).length;
  if (!certos.length && !talvez.length && !semBusca) return '';
  const grupo = (x, tipo, aviso, l) => {
    const k = tipo + x.id, aberto = ui.abertos.has(k);
    return `<div class="as-sub"><button type="button" class="as-sub-h" data-act="assinabrir" data-k="${k}" aria-expanded="${aberto}"><b>${esc(nomeDe.get(x.id))}</b><span class="as-sub-x">${aviso} ${seta(aberto)}</span></button>
      ${aberto ? `<div class="as-sub-c" style="padding-top:10px"><ul class="as-lista">${l}</ul></div>` : ''}</div>`;
  };
  const ids = [...new Set([...certos.map((d) => d.x.id), ...itens.filter((x) => x.parecidos === null || x.parecidos?.length).map((x) => x.id)])];
  return `<div class="card adm adm-financeiro"><div class="grp-h"><h2>Cadastros duplicados</h2><span class="count">${pessoas(certos.length)}</span></div>
    ${certos.length ? `<p class="muted as-dica">Mais de um cliente com o mesmo CPF. Arrume no painel do ASAAS e confira de novo. Duplicado na conta Compras não gera assinatura.</p>
    <div class="as-subs">${certos.map(({ x, L }) => grupo(x, 'd', x.clientes.length > 1 ? 'Não gera' : 'Só na Mensalidade', L.map((c) => fichaCliente(c, `${plural(c.assinaturas, 'assinatura', 'assinaturas')} · ${plural(c.cobrancas, 'cobrança em aberto', 'cobranças em aberto')}`)).join(''))).join('')}</div>` : ''}
    ${talvez.length ? `<h3>Possíveis duplicados · ${talvez.length}</h3><p class="muted as-dica">Mesmo nome, mas sem o CPF do cadastro. Pode ser outra pessoa: confira no ASAAS se há assinatura nele. Não impede de gerar.</p>
    <div class="as-subs">${talvez.map((x) => grupo(x, 'p', '', x.parecidos.map((c) => fichaCliente(c, c.semCpf ? 'Sem CPF no ASAAS' : 'CPF diferente no ASAAS')).join(''))).join('')}</div>` : ''}
    ${semBusca ? `<p class="muted as-dica">Não deu para procurar pelo nome de ${pessoas(semBusca)}.</p>` : ''}
    <div class="cp-bts"><button class="btn" data-act="assinconferirdup" data-ids="${ids.join(',')}" ${ocupado() || ui.confirmar ? 'disabled' : ''}><span aria-hidden="true">↻</span> Conferir estes de novo</button></div></div>`;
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
        <li>Juros por atraso: <b>${dados.juros == null ? 'não informado' : `${pct(dados.juros)} ao mês`}</b> · Multa: <b>${dados.multa == null ? 'não informada' : pct(dados.multa)}</b></li>
        <li>Descrição: <b>${esc(dados.descricao)}</b></li></ul>
      <p class="as-dica">Confira se o aluno e o cliente do ASAAS são a mesma pessoa:</p>
      <ul class="as-lista">${ui.alunos.filter((a) => ids.includes(a.id)).map((a) => { const x = ui.itens.get(a.id); return `<li><b>${esc(a.nome)}</b><span class="as-l2 muted">No ASAAS: ${esc(x.clientes[0]?.nome || 'Sem nome')}</span>${x.cobrancas.map((c) => `<span class="as-l2">⚠️ ${descreveCobranca(c)}</span>`).join('')}</li>`; }).join('')}</ul>
      <div class="cp-bts"><button class="btn" data-act="assinvoltar">Voltar</button><button class="btn primary" data-act="assingerar">Criar ${ids.length} ${ids.length === 1 ? 'assinatura' : 'assinaturas'}</button></div></div>`;
  }
  return `<div class="card adm adm-financeiro">${cab}
    <form id="f-assin" class="as-busca" autocomplete="off">
      <label class="field">Valor por mês (R$)<input type="text" id="assin-valor" data-act="assincampo" data-k="valor" inputmode="decimal" placeholder="110,00" value="${esc(F.valor)}"></label>
      <label class="field">Primeiro vencimento<input type="date" id="assin-venc" data-act="assincampo" data-k="vencimento" min="${hoje()}" value="${esc(F.vencimento)}"></label>
      <label class="field">Quantas parcelas<input type="text" id="assin-parc" data-act="assincampo" data-k="parcelas" inputmode="numeric" placeholder="12" value="${esc(F.parcelas)}" ${F.semFim ? 'disabled' : ''}></label>
      <label class="of-sw"><input type="checkbox" role="switch" data-act="assinsemfim" ${F.semFim ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><b>Sem fim</b> <span class="muted">cobra até alguém remover no ASAAS</span></label>
      <label class="field">Descrição<input type="text" id="assin-desc" data-act="assincampo" data-k="descricao" maxlength="200" placeholder="Mensalidade Turma 12" value="${esc(F.descricao)}"></label>
      <label class="field">Juros por atraso (% ao mês)<input type="text" id="assin-gjuros" data-act="assincampo" data-k="juros" inputmode="decimal" maxlength="5" placeholder="Ex.: 1" value="${esc(F.juros)}"></label>
      <label class="field">Multa por atraso (%)<input type="text" id="assin-gmulta" data-act="assincampo" data-k="multa" inputmode="decimal" maxlength="5" placeholder="Ex.: 2" value="${esc(F.multa)}"></label>
      <div class="cp-bts"><button type="button" class="btn" data-act="assinmodelo" ${ui.salvando ? 'disabled' : ''}>${ui.salvando ? 'Salvando…' : 'Salvar como modelo'}</button>${ui.base.modelo ? '<button type="button" class="btn" data-act="assinusar">Usar o modelo</button>' : ''}</div>
      <p class="muted as-dica">O modelo guarda valor, parcelas, descrição, juros e multa, e já vem preenchido. O vencimento você escolhe a cada vez.</p>
      <button class="btn primary" ${ui.marcados.size && !ocupado() ? '' : 'disabled'}>Revisar</button>
    </form>
    <p class="muted as-dica">O ASAAS costuma criar a cobrança até 40 dias antes do vencimento: a primeira pode sair na hora e avisar a pessoa.</p></div>`;
}

export function render() {
  if (!ui.base) {
    if (!ui.lendoBase && !ui.erro) lerBase();
    return `<section class="panel"><div class="card adm adm-financeiro"><h2>Assinaturas</h2>${ui.erro ? `<p class="erro">${esc(ui.erro)}</p><button class="btn" data-act="assintentar">Tentar de novo</button>` : '<p class="muted as-dica">Carregando…</p>'}</div></section>`;
  }
  return `<section class="panel">${cardTurma()}${cardDuplicados()}${cardAlunos()}${juros.card()}${cardGerar()}</section>`;
}

// Lê e confere o que foi digitado (o servidor confere de novo). → { dados } ou { falta }
function lerForm(comVencimento) {
  const F = ui.form;
  document.querySelectorAll('#f-assin [data-k]').forEach((el) => { F[el.dataset.k] = el.value.trim(); });
  const limpo = F.valor.replace(/^r\$\s*/i, '');
  const valor = /^(\d+|\d{1,3}(\.\d{3})+)(,\d{1,2})?$/.test(limpo) ? Number(limpo.replace(/\./g, '').replace(',', '.')) : 0;
  const parcelas = Number(F.parcelas), juros = lerPct(F.juros), multa = lerPct(F.multa);
  const falta = !valor ? 'Valor inválido. Ex.: 110 ou 110,50.'
    : comVencimento && (!F.vencimento || F.vencimento < hoje()) ? 'Escolha o primeiro vencimento, de hoje em diante.'
      : !F.semFim && !(Number.isInteger(parcelas) && parcelas >= 1 && parcelas <= 120) ? 'Informe quantas parcelas (1 a 120) ou marque Sem fim.'
        : !F.descricao ? 'Escreva a descrição.'
          : Number.isNaN(juros) || Number.isNaN(multa) ? 'Juros e multa vão de 0 a 10%. Ex.: 1 ou 0,5.' : '';
  if (falta) return { falta };
  return { dados: { valor: valor.toFixed(2), ...(comVencimento ? { vencimento: F.vencimento } : {}), descricao: F.descricao, ...(juros === null ? {} : { juros }), ...(multa === null ? {} : { multa }), ...(F.semFim ? { semFim: true } : { parcelas }) } };
}

// Revisar: mostra o resumo antes de gerar.
export function enviar(form) {
  if (form.id === 'f-assin-juros') { juros.enviar(); return; }
  if (ocupado() || !ui.marcados.size) return;
  const { dados, falta } = lerForm(true);
  if (falta) { toast(falta); return; }
  ui.confirmar = { ids: ui.alunos.map((a) => a.id).filter((id) => ui.marcados.has(id)), dados };
  avisar();
}

async function salvarModelo() {
  const u = ui;
  const { dados, falta } = lerForm(false);
  if (falta) { toast(falta); return; }
  u.salvando = true;
  avisar();
  try { u.base.modelo = (await acaoAssinaturas('modelo', dados)).modelo; toast('Modelo salvo.'); } catch (e) { toast(e.message); }
  u.salvando = false;
  avisar();
}

export const cliques = {
  ...juros.cliques,
  assintentar() { ui.erro = ''; avisar(); },
  assinabrir(el) { const { k } = el.dataset; if (!ui.abertos.delete(k)) ui.abertos.add(k); avisar(); },
  assinfiltro(el) { ui.filtro = el.dataset.k; avisar(); },
  assinconferir() { if (!ocupado()) conferir(ui.alunos.map((a) => a.id)); },
  assinconferirdup(el) { if (!ocupado()) conferir(el.dataset.ids.split(',')); },
  assinmodelo() { if (!ui.salvando) salvarModelo(); },
  assinusar() {
    Object.assign(ui.form, doModelo(ui.base.modelo));
    // O redesenho preserva o que está digitado no campo: troca ali também.
    document.querySelectorAll('#f-assin [data-k]').forEach((el) => { el.value = ui.form[el.dataset.k]; });
    avisar();
  },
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
  ...juros.mudancas,
  assinturma(t) { if (!ui.gerando && !ui.ajustando) abrirTurma(t.value); },
  // Marcar quem tem assinatura terminada ou cobrança abre os detalhes: gerar conta que isso foi visto (vistas).
  assinmarcar(t) {
    const { id } = t.dataset;
    if (t.checked) { ui.marcados.add(id); if (vistas(ui.itens.get(id)).length) ui.abertos.add(id); } else ui.marcados.delete(id);
    avisar();
  },
  assincampo(t) { ui.form[t.dataset.k] = t.value.trim(); },
  assinsemfim(t) { ui.form.semFim = t.checked; avisar(); },
};
