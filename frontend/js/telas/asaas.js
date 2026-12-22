// Tela "ASAAS" (o root e quem tem a aba no perfil, como o Admin financeiro; sem "Editar", só olha): liga o Pix na aba Compras
// (cada Pedir gera um link de pagamento) e mostra se a Vercel está configurada.
// Buscar por valor, Cartão de crédito e Retorno do ASAAS (ADMIN FINANCEIRO) são desenhados pela aba Financeiro, mas
// moram aqui (o estado, os toques e os formulários continuam nesta tela). Os pedidos pagos e por pagar ficam na sub-aba
// Pedidos (Pedidos e pagamentos); os links, com o Cancelar, na aba Financeiro.

import { estado, pode, carregarAsaas, acaoAsaas, buscarAsaas, pessoasAsaas, avisar } from '../estado.js';
import { blocosAsaas } from './guias.js';
import { esc, toast, baixar, hoje } from '../util.js';
import { gerarImagemLista, compartilharImagem } from '../imagemLista.js';
import { ICONE_WHATS } from './giraComum.js';
import { centavos, reais } from '/shared/ervas.js';
import { config } from '/shared/config.js';
import { mesBR as mesHoje, telSemDdi as soDigitos, NOME_CONTA } from '/shared/formato.js';

const R = (v) => reais(centavos(v));
const quando = (iso) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
export const URL_WEBHOOK = location.origin + '/api/oferendas?webhook=asaas';
// Conta B: o Pix dos itens de doação das Compras.
export const URL_WEBHOOK_B = location.origin + '/api/oferendas?webhook=asaas2';
const editar = () => pode('asaas:editar');

// Todos os blocos e sub-blocos começam minimizados.
// Mês atual (AAAA-MM, Brasília) e último dia de um mês: usados já no estado inicial da busca.
const ultimoDiaMes = (m) => { const [a, mm] = m.split('-').map(Number); return new Date(Date.UTC(a, mm, 0)).toISOString().slice(0, 10); };
const buscaVazia = () => ({ modo: 'valor', chave: '', q: '', conta: 'ambas', periodo: 'mes', mes: mesHoje(), de: '', ate: '', buscando: false, gerando: false, resultado: null, feita: null });   // feita: a busca da lista mostrada
const ui = { conexao: false, buscaAberta: false, credito: false, eventos: false, evValores: new Set(), contatos: '', busca: buscaVazia(), pessoas: null };   // contatos: andamento do Atualizar contatos; pessoas: os grupos da busca por nome ('…' = carregando)
export function limpar() { ui.conexao = false; ui.buscaAberta = false; ui.credito = false; ui.eventos = false; ui.evValores.clear(); ui.busca = buscaVazia(); ui.pessoas = null; }

// Primeiro bloco, minimizado: o toggle do Pix e a configuração. Minimizado, mostra se o Pix está ligado e o ambiente.
function cardConexao(A) {
  const C = A.config;
  const ok = C.chave && C.token;
  const cab = `<button class="grp-h dobra" data-act="asaasdobrar" data-k="conexao" aria-expanded="${ui.conexao}"><h2>Conexão</h2>
    <span class="count">${A.ativo ? 'Pix ligado' : 'Pix desligado'} · ${esc(C.ambiente)} <span class="seta" aria-hidden="true">${ui.conexao ? '▾' : '▸'}</span></span></button>`;
  if (!ui.conexao) return `<div class="card adm">${cab}</div>`;
  const item = (v, t) => `<li>${v ? '✅' : '❌'} ${t}</li>`;
  return `<div class="card adm">${cab}
    <label class="of-sw"><input type="checkbox" role="switch" data-act="asaasativo" ${A.ativo ? 'checked' : ''} ${(!ok && !A.ativo) || !editar() ? 'disabled' : ''}><span class="of-sw-t" aria-hidden="true"></span><b>Pix visível nas Compras</b></label>
    <p class="muted" style="margin:0">${A.ativo ? 'Cada Pedir na aba Compras gera um link de pagamento Pix.' : 'Desligado: os pedidos da aba Compras não geram link de pagamento.'}</p>
    <ul class="as-cfg">${item(C.chave, 'ASAAS_COMPRAS_API_KEY na Vercel')}${item(C.token, 'ASAAS_COMPRAS_WEBHOOK_TOKEN na Vercel')}</ul>
    <label class="field">URL do webhook da conta Compras (cole no ASAAS dessa conta, com o mesmo token)<input type="text" id="as-url" readonly value="${esc(URL_WEBHOOK)}"></label>
    <div class="cp-bts"><button class="btn" data-act="asaascopiar"><span aria-hidden="true">📋</span> Copiar URL</button></div>
    <ul class="as-cfg">${item(C.chaveB, 'ASAAS_MENSALIDADE_API_KEY na Vercel')}${item(C.tokenB, 'ASAAS_MENSALIDADE_WEBHOOK_TOKEN na Vercel')}</ul>
    <label class="field">URL do webhook da conta Mensalidade (mensalidades e itens de doação; cole no ASAAS dessa conta, com o mesmo token)<input type="text" id="as-url-b" readonly value="${esc(URL_WEBHOOK_B)}"></label>
    <div class="cp-bts"><button class="btn" data-act="asaascopiar" data-b="1"><span aria-hidden="true">📋</span> Copiar URL da Mensalidade</button></div>
    <p class="muted" style="margin:0">As chaves ficam só nas variáveis da Vercel; o app nunca mostra o valor delas.</p>
    ${editar() && (C.chave || C.chaveB) ? `<div class="cp-bts"><button class="btn" data-act="asaascontatos" ${ui.contatos ? 'disabled' : ''}><span aria-hidden="true">↻</span> Atualizar contatos</button></div>
    <p class="muted" style="margin:0">${ui.contatos ? esc(ui.contatos) : 'Busca de novo no ASAAS o nome, o telefone e o CPF dos clientes guardados (as leituras do dia a dia só buscam clientes novos).'}</p>` : ''}</div>`;
}

// Buscar (minimizado): por valor, num mês ou entre duas datas (vencimento), ou por nome (a pessoa escolhida do cadastro,
// separado por grupo), na conta escolhida (api/_lib/asaas.js → buscaAsaas). Por valor, a lista vem por pessoa; por nome,
// agrupada pela descrição da cobrança. Cada resultado: nome, celular e situação, com um quadradinho para ir marcando
// (guardado só neste aparelho); tocar no celular copia. A lista sai em imagem ou texto para o WhatsApp. (O servidor também
// busca por descrição e link; a tela não oferece.)
const TOM = { pago: 'pleno', pendente: 'hot', vencido: 're', cancelado: 'sn-sem' };
const dBR = (d, ano = true) => new Date(d + 'T12:00:00').toLocaleDateString('pt-BR', ano ? { day: '2-digit', month: '2-digit', year: 'numeric' } : { day: '2-digit', month: '2-digit' });
const mesBR = (m) => new Date(m + '-15T12:00:00').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
// Rótulo da busca feita: "R$ 110,00 · novembro de 2026" ou "R$ 110,00 · 01/11 a 15/11/2026".
const rotuloBusca = (f) => (f.tipo === 'nome' ? f.nome : `${/^r\$/i.test(f.q) ? f.q : 'R$ ' + f.q} · ${f.mes ? mesBR(f.mes) : `${dBR(f.de, false)} a ${dBR(f.ate)}`}`);
const porNome = (B) => B.feita?.tipo === 'nome';
// Busca por nome: um grupo por descrição (a primeira que aparece primeiro; a lista vem do vencimento mais novo).
const porDescricao = (L) => juntar(L, (r) => r.descricao || 'Sem descrição');
const somaValores = (L) => L.reduce((s, r) => s + (Number(r.valor) || 0), 0);
const CONTAS_TXT = { ambas: 'as duas contas', A: `conta ${NOME_CONTA.A}`, B: `conta ${NOME_CONTA.B}` };
const foneBR = (t) => { const d = soDigitos(t); return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : d; };
const vence = (r) => (r.vencimento ? new Date(r.vencimento + 'T12:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : '');
const chaveRes = (r) => `${r.conta}:${r.id || `${r.nome}|${r.valor}|${r.vencimento}`}`;

// Marcados: só neste aparelho (localStorage); sem ele, vale enquanto a tela está aberta.
const MARCAS = 'asaas-busca-marcados';
const marcados = (() => { try { return new Set(JSON.parse(localStorage.getItem(MARCAS) || '[]')); } catch { return new Set(); } })();
const guardarMarcas = () => { try { localStorage.setItem(MARCAS, JSON.stringify([...marcados].slice(-500))); } catch { /* sem armazenamento */ } };

// daPessoa: busca por nome (o nome e a descrição já estão no título): só valor, vencimento, situação e conta.
function linhaBusca(r, daPessoa = false) {
  const tel = soDigitos(r.telefone);
  const k = chaveRes(r);
  const v = vence(r);
  const marca = `<label class="as-res-m"><input type="checkbox" data-act="asaasmarcar" data-k="${esc(k)}" ${marcados.has(k) ? 'checked' : ''} aria-label="Marcar ${esc(daPessoa ? `${R(r.valor)}${v ? ' de ' + v : ''}` : r.nome)}"></label>`;
  if (daPessoa) {
    return `<li class="as-res${marcados.has(k) ? ' marcado' : ''}">${marca}
    <div class="as-res-c">
      <span class="as-l1"><b>${R(r.valor)}${v ? ` · vence ${v}` : ''}</b><span class="badge ${TOM[r.tom] || 'hot'}">${esc(r.situacao)}</span></span>
      <span class="as-l2 muted">Conta ${esc(NOME_CONTA[r.conta] || r.conta)}${r.link ? ` · <a href="${esc(r.link)}" target="_blank" rel="noopener">link</a>` : ''}</span>
    </div></li>`;
  }
  return `<li class="as-res${marcados.has(k) ? ' marcado' : ''}">
    ${marca}
    <div class="as-res-c">
      <span class="as-l1"><b>${esc(r.nome)}</b><span class="badge ${TOM[r.tom] || 'hot'}">${esc(r.situacao)}</span></span>
      <span class="as-l2">${tel.length >= 10 ? `<button type="button" class="linkbtn as-tel" data-act="asaascopiartel" data-tel="${tel}" aria-label="Copiar o celular ${esc(foneBR(tel))}">📱 ${esc(foneBR(tel))}</button>` : '<span class="muted">Sem celular</span>'} · <b>${R(r.valor)}</b>${v ? ` · vence ${v}` : ''}</span>
      <span class="as-l2 muted">${r.descricao ? esc(r.descricao) + ' · ' : ''}Conta ${esc(NOME_CONTA[r.conta] || r.conta)}${r.link ? ` · <a href="${esc(r.link)}" target="_blank" rel="noopener">link</a>` : ''}</span>
    </div></li>`;
}

// Texto para o WhatsApp: uma linha por pessoa, ✅ nos marcados.
function textoBusca(B) {
  const L = B.resultado.resultados;
  const cab = `*ASAAS · ${rotuloBusca(B.feita)}* (${CONTAS_TXT[B.feita.conta]}) · ${L.length} ${L.length === 1 ? 'cobrança' : 'cobranças'}`;
  if (porNome(B)) {
    return [cab, ...porDescricao(L).flatMap(([d, rs]) => ['', `*${d}* (${rs.length} · ${R(somaValores(rs))})`, ...rs.map((r) => {
      const v = vence(r);
      return `${marcados.has(chaveRes(r)) ? '✅' : '⬜'} ${r.situacao} · ${R(r.valor)}${v ? ' · vence ' + v : ''}`;
    })])].join('\n');
  }
  return [cab, ...L.map((r) => {
    const f = foneBR(r.telefone);
    const v = vence(r);
    return `${marcados.has(chaveRes(r)) ? '✅' : '⬜'} *${r.nome}*${f ? ' · ' + f : ''} · ${r.situacao} · ${R(r.valor)}${v ? ' · vence ' + v : ''}`;
  })].join('\n');
}

export function cardBusca() {
  const B = ui.busca;
  const L = B.resultado?.resultados || [];
  const n = B.resultado ? L.length : null;
  const cab = `<button class="grp-h dobra" data-act="asaasdobrar" data-k="buscaAberta" aria-expanded="${ui.buscaAberta}"><h2><span aria-hidden="true">🔍</span> Buscar por valor ou nome</h2>
    <span class="count">${n != null ? `${n} ${n === 1 ? 'resultado' : 'resultados'} ` : ''}<span class="seta" aria-hidden="true">${ui.buscaAberta ? '▾' : '▸'}</span></span></button>`;
  if (!ui.buscaAberta) return `<div class="card adm adm-financeiro">${cab}</div>`;
  const modo = (k, t) => `<button type="button" class="chip${B.modo === k ? ' on' : ''}" data-act="asaasmodo" data-k="${k}" aria-pressed="${B.modo === k}">${t}</button>`;
  const per = (k, t) => `<button type="button" class="chip${B.periodo === k ? ' on' : ''}" data-act="asaasperiodo" data-k="${k}" aria-pressed="${B.periodo === k}">${t}</button>`;
  const op = (v, t) => `<option value="${v}"${B.conta === v ? ' selected' : ''}>${t}</option>`;
  const nMarc = L.filter((r) => marcados.has(chaveRes(r))).length;
  const R0 = B.resultado;
  return `<div class="card adm adm-financeiro">${cab}
    <form class="as-busca" data-form="asaasbusca" autocomplete="off">
      <div class="as-tipos" role="group" aria-label="Buscar por"><span class="muted as-per-r">Buscar por:</span>${modo('valor', 'Valor')}${modo('nome', 'Nome')}</div>
      ${B.modo === 'nome' ? campoPessoa(B) : `<label class="field">Valor da cobrança<input type="text" name="q" value="${esc(B.q)}" maxlength="20" inputmode="decimal" enterkeyhint="search" placeholder="Ex.: 110 ou 110,50"></label>
      <div class="as-tipos" role="group" aria-label="Período (vencimento)"><span class="muted as-per-r">Vencimento:</span>${per('mes', 'Mês')}${per('datas', 'Entre datas')}</div>
      ${B.periodo === 'mes'
        ? `<label class="field">Mês<input type="month" name="mes" value="${esc(B.mes)}" required></label>`
        : `<div class="as-datas"><label class="field">De<input type="date" name="de" value="${esc(B.de)}" required></label><label class="field">Até<input type="date" name="ate" value="${esc(B.ate)}" required></label></div>`}`}
      <div class="as-busca-l"><select name="conta" aria-label="Conta do ASAAS">${op('ambas', 'As duas contas')}${op('A', NOME_CONTA.A)}${op('B', NOME_CONTA.B)}</select>
        <button class="btn primary" type="submit" ${B.buscando ? 'disabled' : ''}><span aria-hidden="true">🔍</span> ${B.buscando ? 'Buscando…' : 'Buscar'}</button></div>
    </form>
    <p class="muted as-dica">${B.modo === 'nome' ? 'Mostra as cobranças da pessoa no ASAAS (pagas, pendentes, vencidas…), agrupadas pela descrição.'
      : 'Lê no ASAAS todas as cobranças com vencimento no período e mostra as desse valor (pagas, pendentes, vencidas…).'}</p>
    ${R0 ? `${R0.avisos.map((a) => `<p class="muted as-dica"><span aria-hidden="true">⚠️</span> ${esc(a)}</p>`).join('')}
      ${L.length ? `<div class="as-busca-x"><span class="muted">${nMarc} de ${L.length} marcados${nMarc ? ` · <button type="button" class="linkbtn" data-act="asaasdesmarcar">desmarcar</button>` : ''}</span>
          <span class="as-busca-bts"><button class="btn small wa-bt" data-act="asaasbuscaimg" ${B.gerando ? 'disabled' : ''}><span aria-hidden="true">🖼️</span> ${B.gerando ? 'Gerando…' : 'Imagem'}</button>
          <a class="btn small wa-bt" href="https://wa.me/?text=${encodeURIComponent(textoBusca(B))}" target="_blank" rel="noopener"><span class="wa-ico" aria-hidden="true">${ICONE_WHATS}</span> Texto</a></span></div>
        ${porNome(B) ? `<div class="as-grupos">${porDescricao(L).map(([d, rs]) => `<div class="as-grupo"><div class="as-grupo-h"><b>${esc(d)}</b><span class="muted">${rs.length} · ${R(somaValores(rs))}</span></div>
          <ul class="as-lista as-res-lista">${rs.map((r) => linhaBusca(r, true)).join('')}</ul></div>`).join('')}</div>`
          : `<ul class="as-lista as-res-lista">${L.map((r) => linhaBusca(r)).join('')}</ul>`}` : '<p class="muted as-dica">Nada encontrado.</p>'}` : ''}</div>`;
}

// Busca por nome: a pessoa escolhida do cadastro, separada por grupo (a lista vem do servidor na primeira vez).
function campoPessoa(B) {
  if (ui.pessoas === null) carregarPessoas();
  if (!Array.isArray(ui.pessoas)) return `<p class="muted as-dica">${ui.pessoas === '…' ? 'Carregando as pessoas do cadastro…' : esc(ui.pessoas)}</p>`;
  return `<label class="field">Pessoa<select name="chave" required><option value="">Escolha a pessoa…</option>
    ${ui.pessoas.map((g) => `<optgroup label="${esc(g.nome)}">${g.pessoas.map((p) => `<option value="${esc(p.chave)}"${B.chave === p.chave ? ' selected' : ''}>${esc(p.nome)}</option>`).join('')}</optgroup>`).join('')}</select></label>`;
}
async function carregarPessoas() {
  ui.pessoas = '…';
  try { ui.pessoas = await pessoasAsaas(); } catch (e) { ui.pessoas = e.message || 'Não deu para carregar as pessoas.'; }
  avisar();
}

// Imagem da lista (mesmo desenho das outras listas do app): uma linha por pessoa, ✓ nos marcados.
function dadosImagemBusca(B) {
  const L = B.resultado.resultados;
  return {
    rotulo: `${config().casa.nome} · ASAAS`,
    titulo: rotuloBusca(B.feita),
    subtitulo: `${L.length} ${L.length === 1 ? 'cobrança' : 'cobranças'} · ${CONTAS_TXT[B.feita.conta]} · gerada em ${new Date().toLocaleDateString('pt-BR')}`,
    linhas: porNome(B) ? L.map((r) => {
      const v = vence(r);
      return { texto: `${marcados.has(chaveRes(r)) ? '✓ ' : ''}${r.descricao || 'Sem descrição'}`, valor: R(r.valor), sub: `${r.situacao}${v ? ' · vence ' + v : ''} · conta ${NOME_CONTA[r.conta] || r.conta}` };
    }) : L.map((r) => {
      const f = foneBR(r.telefone);
      const v = vence(r);
      return { texto: `${marcados.has(chaveRes(r)) ? '✓ ' : ''}${r.nome}`, valor: R(r.valor), sub: `${f || 'Sem celular'} · ${r.situacao}${v ? ' · vence ' + v : ''}` };
    }),
  };
}

// Quem gera link com cartão de crédito e Pix (nas Compras, conta A): os outros só têm Pix; doação é sempre Pix.
// Começa minimizado; quem tem ASAAS → Editar inclui (escolhendo do cadastro) e tira (✕, com confirmação).
export function cardCredito(A) {
  const L = A.credito || [];
  const cab = `<button class="grp-h dobra" data-act="asaasdobrar" data-k="credito" aria-expanded="${ui.credito}"><h2><span aria-hidden="true">💳</span> Cartão de crédito</h2>
    <span class="count">${L.length} ${L.length === 1 ? 'pessoa' : 'pessoas'} <span class="seta" aria-hidden="true">${ui.credito ? '▾' : '▸'}</span></span></button>`;
  if (!ui.credito) return `<div class="card adm adm-financeiro">${cab}</div>`;
  const C = A.candidatos || [];
  const ops = (aluno) => C.filter((x) => x.aluno === aluno).map((x) => `<option value="${esc(x.chave)}">${esc(x.nome)}</option>`).join('');
  const add = editar() && C.length ? `<form class="of-por as-cred-add" data-form="asaascredito" autocomplete="off">
      <select name="pessoa" aria-label="Pessoa que pode pagar com cartão"><option value="">+ escolher do cadastro…</option>
        ${ops(false) ? `<optgroup label="Corrente">${ops(false)}</optgroup>` : ''}${ops(true) ? `<optgroup label="Alunos">${ops(true)}</optgroup>` : ''}</select>
      <button class="btn small primary" type="submit">Adicionar</button></form>` : '';
  const linha = (k) => `<li><span class="as-l1"><b>${esc(k.nome)}</b>${k.aluno ? ' <span class="tag of-aluno">aluno</span>' : ''}
      ${editar() ? (estado.confirm === 'acr:' + k.chave ? `<button class="btn small danger" data-act="asaascreditodel" data-chave="${esc(k.chave)}">Tirar</button>`
        : `<button class="btn small lock-x" data-act="askdel" data-k="acr:${esc(k.chave)}" aria-label="Tirar ${esc(k.nome)} da lista do cartão">✕</button>`) : ''}</span>
      <span class="as-l2 muted">${k.cpf ? 'CPF ' + esc(k.cpf) : 'Sem CPF no Perfil'}</span></li>`;
  return `<div class="card adm adm-financeiro">${cab}
    <p class="muted" style="margin:0;font-size:.88rem">Quem está aqui gera, nas Compras, o link em que escolhe <b>Pix ou cartão de crédito</b> (o que mais estiver ligado na conta Compras do ASAAS também aparece). Os outros continuam só com Pix; doação é sempre Pix. Vale para os próximos links.</p>
    ${add}
    ${L.length ? `<ul class="as-lista">${L.map(linha).join('')}</ul>` : '<p class="muted" style="margin:0">Ninguém cadastrado: todos pagam só com Pix.</p>'}</div>`;
}

// Sub-bloco que abre e fecha (começa minimizado), dentro de Retorno do ASAAS.
function sub(conjunto, k, titulo, resumo, corpo) {
  const aberto = ui[conjunto].has(k);
  return `<div class="as-sub"><button class="as-sub-h" data-act="asaassub" data-c="${conjunto}" data-k="${esc(k)}" aria-expanded="${aberto}">
    <b>${titulo}</b><span class="as-sub-x">${resumo}<span class="seta" aria-hidden="true">${aberto ? '▾' : '▸'}</span></span></button>
    ${aberto ? `<div class="as-sub-c">${corpo()}</div>` : ''}</div>`;
}
// Junta em grupos mantendo a ordem em que aparecem (a lista já vem da mais nova para a mais antiga).
function juntar(lista, chave) {
  const m = new Map();
  lista.forEach((x) => { const k = chave(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); });
  return [...m.entries()];
}

// Do que se trata: os itens da cobrança (quando é do app) ou a descrição que veio do ASAAS.
function linhaEvento(e) {
  const oque = e.itens?.length ? e.itens.join(', ') : e.descricao || '';
  return `<li>
      <span class="as-l1"><b>${esc(e.evento)}</b><span class="muted">${quando(e.recebidoEm)}</span></span>
      <span class="as-l2">${e.nome ? `${esc(e.nome)} · pedido nº ${e.pedido}` : esc(e.paymentId || '—')}${e.status ? ` · <span class="muted">${esc(e.status)}</span>` : ''}</span>
      ${oque ? `<span class="as-l2">${esc(oque)}</span>` : ''}
      <span class="as-l2 muted">→ ${esc(e.resultado || '—')}</span></li>`;
}

// Situação do pagamento no ASAAS, como vem no evento.
const SIT_ASAAS = { RECEIVED: 'Recebido', CONFIRMED: 'Confirmado', RECEIVED_IN_CASH: 'Recebido em dinheiro', PENDING: 'Aguardando pagamento',
  OVERDUE: 'Vencido', REFUNDED: 'Estornado', REFUND_REQUESTED: 'Estorno pedido', CHARGEBACK_REQUESTED: 'Contestação', DELETED: 'Excluído' };
const ORDEM_SIT = ['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH', 'PENDING', 'OVERDUE', 'REFUNDED', 'REFUND_REQUESTED', 'CHARGEBACK_REQUESTED', 'DELETED'];
const descricaoEvento = (e) => e.descricao || (e.itens?.length ? e.itens.join(', ') : '') || 'Sem descrição';

// Retorno do ASAAS: separado pela situação do pagamento; dentro de cada uma, um sub-bloco por descrição e valor
// ("CPJ · Compras · pedido nº 7 · R$ 50,00"), minimizado, com quantos eventos.
export function cardEventos(A) {
  const L = A.eventos;
  const cab = `<button class="grp-h dobra" data-act="asaasdobrar" data-k="eventos" aria-expanded="${ui.eventos}"><h2>Retorno do ASAAS</h2>
    <span class="count">${L.length} <span class="seta" aria-hidden="true">${ui.eventos ? '▾' : '▸'}</span></span></button>`;
  if (!ui.eventos) return `<div class="card adm adm-financeiro">${cab}</div>`;
  const porSit = juntar(L, (e) => e.status || '')
    .sort(([a], [b]) => (ORDEM_SIT.indexOf(a) + 1 || 99) - (ORDEM_SIT.indexOf(b) + 1 || 99));
  const corpo = L.length ? porSit.map(([sit, es]) => {
    const grupos = juntar(es, (e) => `${descricaoEvento(e)}${e.valor ?? ''}`);
    return `<div class="as-sit"><div class="as-sit-h"><h3>${esc(sit ? SIT_ASAAS[sit] || sit : 'Sem situação')}</h3><span class="muted">${es.length}</span></div>
      <div class="as-subs">${grupos.map(([k, gs]) => {
        const valor = gs[0].valor != null && gs[0].valor !== '' ? R(Number(gs[0].valor)) : 'sem valor';
        return sub('evValores', `${sit}${k}`, `${esc(descricaoEvento(gs[0]))} · ${esc(valor)}`, `${gs.length} ${gs.length === 1 ? 'evento' : 'eventos'} `, () => `<ul class="as-lista">${gs.map(linhaEvento).join('')}</ul>`);
      }).join('')}</div></div>`;
  }).join('')
    : '<p class="muted" style="margin:0">Nenhum evento recebido ainda.</p>';
  return `<div class="card adm adm-financeiro">${cab}${corpo}
    <div class="cp-bts"><button class="btn" data-act="asaasatualizar"><span aria-hidden="true">↻</span> Atualizar</button></div></div>`;
}

export function render() {
  if (estado.asaas === null) { carregarAsaas(); return '<div class="loading">Carregando o ASAAS…</div>'; }
  const A = estado.asaas;
  if (A.erro) return `<section class="panel"><div class="card"><p class="erro">${esc(A.erro)}</p><button class="btn" data-act="asaasatualizar">Tentar de novo</button></div></section>`;
  // Blocos das Compras que moram aqui (Aba visível, Pedidos encerrados e o cadastro dos PDFs; guias.js).
  const C = blocosAsaas();
  return `<section class="panel">${C.topo}${cardConexao(A)}${C.fim}</section>`;
}

// O que já foi escolhido no formulário da busca, antes de redesenhar.
function guardarForm() {
  const f = document.querySelector('form.as-busca');
  const B = ui.busca;
  if (!f) return;
  B.conta = f.elements.conta.value;
  if (f.elements.q) B.q = f.elements.q.value;
  if (f.elements.chave) B.chave = f.elements.chave.value;
  if (f.elements.mes) B.mes = f.elements.mes.value || B.mes;
  if (f.elements.de) { B.de = f.elements.de.value; B.ate = f.elements.ate.value; }
}

export const cliques = {
  asaasdobrar(el) { ui[el.dataset.k] = !ui[el.dataset.k]; avisar(); },
  asaassub(el) { const s = ui[el.dataset.c]; const k = el.dataset.k; if (s.has(k)) s.delete(k); else s.add(k); avisar(); },
  asaasatualizar() { estado.asaas = null; avisar(); },
  // Valor ou nome: guarda o que já foi digitado antes de redesenhar.
  // Tocar de novo em Nome depois de um erro tenta carregar as pessoas outra vez.
  asaasmodo(el) { guardarForm(); ui.busca.modo = el.dataset.k; if (typeof ui.pessoas === 'string' && ui.pessoas !== '…') ui.pessoas = null; avisar(); },
  // Mês ou entre datas: guarda o que já foi digitado antes de redesenhar.
  asaasperiodo(el) {
    const B = ui.busca;
    guardarForm();
    if (el.dataset.k === 'datas' && !B.de) { B.de = `${B.mes || mesHoje()}-01`; B.ate = ultimoDiaMes(B.mes || mesHoje()); }
    B.periodo = el.dataset.k;
    avisar();
  },
  // Toque no celular: copia só os números (com DDD), para colar em outro lugar.
  asaascopiartel(el) {
    const tel = el.dataset.tel;
    const ok = () => toast(`Celular copiado: ${foneBR(tel)}`);
    // Sem a API da área de transferência (ou bloqueada): copia por um campo escondido.
    const fb = () => {
      const t = Object.assign(document.createElement('textarea'), { value: tel, readOnly: true });
      t.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
      document.body.appendChild(t);
      t.select();
      let feito = false;
      try { feito = document.execCommand('copy'); } catch { /* */ }
      t.remove();
      if (feito) ok(); else toast(`Não deu para copiar. Celular: ${tel}`);
    };
    try { navigator.clipboard.writeText(tel).then(ok, fb); } catch { fb(); }
  },
  asaasdesmarcar() { (ui.busca.resultado?.resultados || []).forEach((r) => marcados.delete(chaveRes(r))); guardarMarcas(); avisar(); },
  // Gera a imagem e já abre o compartilhar do aparelho (WhatsApp); se não der, baixa a imagem.
  async asaasbuscaimg() {
    const B = ui.busca;
    if (!B.resultado?.resultados.length || B.gerando) return;
    B.gerando = true;
    avisar();
    try {
      const blob = await gerarImagemLista(dadosImagemBusca(B));
      const nome = `asaas-busca-${hoje()}.png`;
      if (!(await compartilharImagem(blob, nome, 'Busca no ASAAS'))) {
        const url = URL.createObjectURL(blob);
        baixar(url, nome);
        setTimeout(() => URL.revokeObjectURL(url), 60000);
        toast('Imagem salva no aparelho: anexe no WhatsApp.');
      }
    } catch (e) { toast(e.message); }
    B.gerando = false;
    avisar();
  },
  // Repete o pedido (cada um para em ~9 s no servidor) até não faltar nenhum cliente.
  async asaascontatos() {
    if (ui.contatos) return;
    ui.contatos = 'Atualizando contatos…';
    avisar();
    let desde, total = 0, recusados = 0, msg = '';
    for (let i = 0; i < 40; i++) {
      if (!(await acaoAsaas('contatos', desde ? { desde } : {}))) break;
      const c = estado.asaas.contatos;
      desde = c.desde;
      total += c.atualizados;
      recusados += c.recusados;
      if (c.erro) { msg = c.erro; break; }
      if (!c.faltam) { msg = `${total} ${total === 1 ? 'contato atualizado' : 'contatos atualizados'}.${recusados ? ` ${recusados} não ${recusados === 1 ? 'veio' : 'vieram'} do ASAAS e ficaram como estavam.` : ''}`; break; }
      ui.contatos = `Atualizando contatos… ${total} feitos, faltam ${c.faltam}.`;
      avisar();
    }
    ui.contatos = '';
    avisar();
    if (msg) toast(msg);
  },
  async asaascreditodel(el) { estado.confirm = null; if (await acaoAsaas('credito', { chave: el.dataset.chave, remover: true })) toast('Saiu da lista do cartão: os próximos links são só Pix.'); },
  asaascopiar(el) {
    const b = el?.dataset?.b === '1';
    const fb = () => { const t = document.getElementById(b ? 'as-url-b' : 'as-url'); t.focus(); t.select(); toast('URL selecionada. Copie com o menu do aparelho.'); };
    try { navigator.clipboard.writeText(b ? URL_WEBHOOK_B : URL_WEBHOOK).then(() => toast('Copiado.'), fb); } catch { fb(); }
  },
};

// Formulários da tela: Buscar e Cartão de crédito (inclui a pessoa escolhida).
export async function enviar(form) {
  if (form.dataset.form === 'asaasbusca') {
    const B = ui.busca;
    B.conta = form.elements.conta.value;
    if (B.modo === 'nome') {
      const sel = form.elements.chave;
      B.chave = sel?.value || '';
      if (!B.chave) { toast('Escolha a pessoa.'); return; }
      if (B.buscando) return;
      B.buscando = true;
      avisar();
      try {
        const feita = { tipo: 'nome', chave: B.chave, nome: sel.selectedOptions[0]?.textContent || '', conta: B.conta };
        B.resultado = await buscarAsaas(feita);
        B.feita = feita;
      } catch (e) { toast(e.message); }
      B.buscando = false;
      avisar();
      return;
    }
    B.q = form.elements.q.value.trim();
    if (!B.q) { toast('Digite o valor.'); return; }
    let de, ate, mes = '';
    if (B.periodo === 'mes') {
      B.mes = form.elements.mes.value;
      if (!/^\d{4}-\d{2}$/.test(B.mes)) { toast('Escolha o mês.'); return; }
      mes = B.mes; de = `${mes}-01`; ate = ultimoDiaMes(mes);
    } else {
      B.de = form.elements.de.value; B.ate = form.elements.ate.value;
      if (!B.de || !B.ate) { toast('Informe a data inicial e a final.'); return; }
      if (B.de > B.ate) { toast('A data inicial é depois da final.'); return; }
      de = B.de; ate = B.ate;
    }
    if (B.buscando) return;
    B.buscando = true;
    avisar();
    try {
      const feita = { tipo: 'valor', q: B.q, conta: B.conta, de, ate, mes };
      B.resultado = await buscarAsaas(feita);
      B.feita = feita;
    } catch (e) { toast(e.message); }
    B.buscando = false;
    avisar();
    return;
  }
  const chave = form.elements.pessoa?.value;
  if (!chave) { toast('Escolha a pessoa.'); return; }
  const nome = form.elements.pessoa.selectedOptions[0]?.textContent || '';
  if (await acaoAsaas('credito', { chave })) toast(`${nome} já pode pagar com cartão de crédito ou Pix.`);
}

export const mudancas = {
  async asaasativo(t) { if (!(await acaoAsaas('ativar', { ativo: t.checked }))) t.checked = !t.checked; },
  asaasmarcar(t) { if (t.checked) marcados.add(t.dataset.k); else marcados.delete(t.dataset.k); guardarMarcas(); avisar(); },
};
