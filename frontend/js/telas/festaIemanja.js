// Bloco 🌊 Festa de Iemanjá: quem da corrente e dos alunos (por turma) pagou pelos links da festa no ASAAS (conta A).
// Aparece na aba Financeiro (admins, com o interruptor e o Período e descrições) e no topo da sub-aba Iemanjá das Oferendas
// (todos; quem não é admin vê só nome e situação). Os dois lugares usam o mesmo estado.festa (GET ?lista=festaIemanja) e o
// mesmo ui. Os cliques entram pelo financeiro.js e pelo iemanja.js; o formulário (data-form="festacfg"), pelo main.js.

import { estado, carregarFesta, salvarFesta, avisar } from '../estado.js';
import { api } from '../api.js';
import { esc, toast } from '../util.js';
import { centavos, reais } from '/shared/ervas.js';
import { ICONE_WHATS } from './giraComum.js';

const R = (v) => reais(centavos(v));
const quando = (iso) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const plural = (n, s, p) => `${n} ${n === 1 ? s : p}`;

// aberto: bloco aberto em cada lugar (minimizado, na sub-aba Iemanjá, só com o status da pessoa e o botão de pagar; para o
// root, na sub-aba, começa aberto: null = não tocou); festaSel: grupo → quadradinho aberto; festaCfg: Período e descrições aberto
// festaSinal: lista aberta do quadrado da Oferenda Mata ('pagos', 'estornados' ou null); festaDin: Pagos em dinheiro aberto
const ui = { aberto: { financeiro: false, iemanja: null }, festaSel: {}, festaCfg: false, festaSinal: null, festaDin: false, rootSel: null, porGrupo: false };   // rootSel e porGrupo: visão do root na sub-aba Iemanjá
// fluxo: Mapa do fluxo (só o root): aberto, dados do servidor, etapa aberta e se está carregando.
const fluxo = { aberto: false, dados: null, sel: null, carregando: false, erro: '' };
export function limpar() { ui.aberto.financeiro = false; ui.festaSel = {}; ui.festaCfg = false; ui.festaSinal = null; ui.festaDin = false; ui.rootSel = null; ui.porGrupo = false; fluxo.aberto = false; fluxo.dados = null; fluxo.sel = null; fluxo.erro = ''; }

// 🔎 Mapa do fluxo (root): um quadradinho por etapa, da leitura do ASAAS até a situação de cada pessoa; tocar mostra os itens.
// "Comparar com o ASAAS agora" relê os clientes das cobranças (sem guardar) e marca o que difere do que o app guarda.
async function carregarFluxo(vivo) {
  fluxo.carregando = true; fluxo.erro = ''; avisar();
  try { fluxo.dados = await api('GET', '/oferendas?lista=festaFluxo' + (vivo ? '&vivo=1' : '')); } catch (e) { fluxo.erro = e.message; }
  fluxo.carregando = false; avisar();
}
function fluxoFesta(F) {
  if (!F.root) return '';
  const D = fluxo.dados;
  const etapas = D?.etapas || [];
  const sel = etapas.find((e) => e.chave === fluxo.sel);
  return `<div class="as-sub"><button type="button" class="as-sub-h" data-act="festafluxo" aria-expanded="${fluxo.aberto}"><b>🔎 Mapa do fluxo (root)</b>
      <span class="as-sub-x"><span class="seta" aria-hidden="true">${fluxo.aberto ? '▾' : '▸'}</span></span></button>
    ${fluxo.aberto ? `<div class="as-sub-c" style="display:grid;gap:8px;padding-top:10px">
      <p class="muted" style="margin:0;font-size:.85rem">Do ASAAS até cada pessoa, o que o app guarda em cada etapa. Tocar numa etapa mostra os itens; ⚠️ marca o que merece olhar.</p>
      ${fluxo.erro ? `<p class="erro">${esc(fluxo.erro)}</p>` : ''}
      ${D ? `<div class="pf-of-totais as-quadros cinco">${etapas.map((e, i) => `<button type="button" class="pf-of-total ${e.alertas ? 'as-q-pend' : 'as-q-ok'}${fluxo.sel === e.chave ? ' selecionado' : ''}" data-act="festafluxoetapa" data-k="${e.chave}" aria-expanded="${fluxo.sel === e.chave}"><b>${esc(e.resumo)}</b><span>${i + 1}. ${esc(e.titulo)}${e.alertas ? ` · ⚠️ ${e.alertas}` : ''}</span></button>`).join('')}</div>` : ''}
      ${sel ? `<ul class="as-lista">${sel.itens.length ? sel.itens.map((i) => `<li><span class="as-l1"><b>${i.alerta ? '⚠️ ' : ''}${esc(i.t)}</b></span><span class="as-l2 muted">${esc(i.d)}</span></li>`).join('') : '<li><span class="as-l2 muted">Nada nesta etapa.</span></li>'}</ul>` : ''}
      ${D?.aviso ? `<p class="muted" style="margin:0;font-size:.85rem">${esc(D.aviso)}</p>` : ''}
      <div class="cp-bts"><button type="button" class="btn" data-act="festafluxocarregar" ${fluxo.carregando ? 'disabled' : ''}>${fluxo.carregando ? 'Consultando…' : '↻ Ver o que está guardado'}</button>
      <button type="button" class="btn" data-act="festafluxovivo" ${fluxo.carregando ? 'disabled' : ''}>Comparar com o ASAAS agora</button></div>
    </div>` : ''}</div>`;
}

// Festa de Iemanjá: corrente e alunos (e quem pagou sem estar no cadastro), cada grupo com os quadradinhos
// Pago / Falta diferença (só o admin: pagou a Oferenda Mata, que vale de sinal, e falta o resto) / Pendente / Sem link; tocar abre a lista daquela situação.
const FESTA_Q = [['pago', 'Pago', 'as-q-ok'], ['diferenca', 'Falta diferença', 'as-q-est'], ['pendente', 'Pendente', 'as-q-pend'], ['sem', 'Sem link', 'as-q-canc']];
const SIT_TXT = { pago: ['✅', 'Pagos'], diferenca: ['🟠', 'Falta a diferença'], pendente: ['⏳', 'Pendentes'], sem: ['⬜', 'Sem link'] };
const situacoes = (F, g) => FESTA_Q.map(([k]) => k).filter((k) => (k !== 'diferenca' || F.admin) && (k !== 'sem' || g !== 'fora'));
// Grupos na ordem da tela: Corrente, os alunos por turma (sem turma por último) e, se houver, Fora do cadastro.
// → [[chave, rótulo, pessoas]]; a chave guarda o quadradinho aberto de cada grupo.
function gruposFesta(todas) {
  const turmas = [...new Set(todas.filter((p) => p.grupo === 'alunos').map((p) => p.turma || ''))]
    .sort((a, b) => (!a) - (!b) || a.localeCompare(b, 'pt-BR', { numeric: true }));
  return [
    ['corrente', 'Corrente', todas.filter((p) => p.grupo === 'corrente')],
    ...turmas.map((t) => ['a:' + t, t ? `Alunos · ${t}` : 'Alunos sem turma', todas.filter((p) => p.grupo === 'alunos' && (p.turma || '') === t)]),
    ['fora', 'Fora do cadastro', todas.filter((p) => p.grupo === 'fora')],
  ].filter(([g, , ps]) => g === 'corrente' || ps.length);
}
const linkWhats = (texto, rotulo) => `<a class="btn small wa-bt" href="https://wa.me/?text=${encodeURIComponent(texto)}" target="_blank" rel="noopener"><span class="wa-ico" aria-hidden="true">${ICONE_WHATS}</span> ${rotulo}</a>`;
// Texto de uma lista aberta (um grupo, uma situação): nome e, de quem gerou, tipo, valor e quando pagou ou vence.
function textoLista(rot, sit, lista) {
  const [ico, nome] = SIT_TXT[sit];
  return [`*Festa de Iemanjá · ${rot}* · ${ico} ${nome} (${lista.length})`, ...lista.map((p) => `• ${p.nome}${(p.cobrancas || []).map((c) =>
    ` — ${TIPO[c.tipo]} ${R(c.valor)}${c.status === 'pago' ? (c.pagoEm ? ' pago ' + data(c.pagoEm) : ' pago') : c.vencimento ? ' vence ' + data(c.vencimento) : ' pendente'}`).join('')}`)].join('\n');
}
// Resumo de tudo: por grupo, quantos e quem em cada situação.
function textoResumo(F, grupos) {
  const linhas = [`*Festa de Iemanjá* (cobranças de ${data(F.periodo.de)} a ${data(F.periodo.ate)})`];
  for (const [g, rot, ps] of grupos) {
    linhas.push('', `*${rot}*`);
    for (const k of situacoes(F, g)) {
      const nomes = ps.filter((p) => p.situacao === k).map((p) => p.nome);
      linhas.push(`${SIT_TXT[k][0]} ${SIT_TXT[k][1]} (${nomes.length})${nomes.length ? ': ' + nomes.join(', ') : ''}`);
    }
  }
  return linhas.join('\n');
}
const TIPO = { integral: 'Integral', parcial: 'Parcial', sinal: 'Oferenda Mata' };
const data = (d) => (d ? new Date(d + 'T12:00:00').toLocaleDateString('pt-BR') : '');
function linhaFesta(p) {
  const cs = p.cobrancas || [];
  return `<li>
    <span class="as-l1"><b>${esc(p.nome)}</b>${p.dinheiro ? '<span class="badge pleno">💵 pago em dinheiro</span>' : ''}${cs.map((c) => `<span class="badge ${c.status === 'pago' ? 'pleno' : 'new'}">${TIPO[c.tipo]} · ${c.sinal ? 'sinal' : c.status === 'pago' ? 'pago' : c.status === 'estornado' ? 'estornado' : 'pendente'}</span>`).join('')}</span>
    ${cs.map((c) => `<span class="as-l2 muted">${TIPO[c.tipo]} ${R(c.valor)}${c.status === 'estornado' ? ' · estornado' : c.status === 'pago' && c.pagoEm ? ' · pago ' + data(c.pagoEm) : c.vencimento ? ' · vence ' + data(c.vencimento) : ''}${c.link ? ` · <a href="${esc(c.link)}" target="_blank" rel="noopener">fatura</a>` : ''}</span>`).join('')}</li>`;
}
function grupoFesta(F, g, rot, ps) {
  const sel = ui.festaSel[g];
  const ks = situacoes(F, g);
  const qs = FESTA_Q.filter(([k]) => ks.includes(k));
  const lista = sel ? ps.filter((p) => p.situacao === sel) : [];
  return `<div class="as-grupo"><div class="as-grupo-h"><b>${esc(rot)}</b><span class="muted">${plural(ps.length, 'pessoa', 'pessoas')}</span></div>
    <div class="pf-of-totais as-quadros ${qs.length === 4 ? '' : qs.length === 3 ? 'tres' : 'dois'}">${qs.map(([k, r, cls]) => {
      const n = ps.filter((p) => p.situacao === k).length;
      return `<button type="button" class="pf-of-total ${cls}${sel === k ? ' selecionado' : ''}" data-act="festaquadro" data-g="${esc(g)}" data-k="${k}" aria-expanded="${sel === k}" aria-label="${esc(rot)}: ${n} ${r.toLowerCase()}" ${n ? '' : 'disabled'}><b>${n}</b><span>${r}</span></button>`;
    }).join('')}</div>
    ${lista.length ? `<ul class="as-lista">${lista.map(linhaFesta).join('')}</ul>
    <div class="cp-bts">${linkWhats(textoLista(rot, sel, lista), 'Enviar esta lista')}</div>` : ''}</div>`;
}
// Interruptor das consultas e Período e descrições: só quem tem ASAAS → Editar (o servidor confere); os outros veem o período.
function configFesta(F) {
  const C = F.config;
  const periodo = `Cobranças criadas de ${data(C.de)} a ${data(C.ate)}.`;
  if (!F.podeEditar) return `<p class="muted" style="margin:0;font-size:.85rem">${periodo}</p>`;
  return `<label class="of-sw"><input type="checkbox" role="switch" data-act="festaativo" ${C.ativo ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><b>Consultar o ASAAS</b></label>
    <div class="as-sub"><button type="button" class="as-sub-h" data-act="festacfg" aria-expanded="${ui.festaCfg}"><b>⚙️ Período, descrições e link para pagar</b>
      <span class="as-sub-x">${data(C.de)} a ${data(C.ate)} <span class="seta" aria-hidden="true">${ui.festaCfg ? '▾' : '▸'}</span></span></button>
    ${ui.festaCfg ? `<form class="as-sub-c" data-form="festacfg" autocomplete="off" style="display:grid;gap:8px;padding-top:10px">
      <p class="muted" style="margin:0;font-size:.85rem">Período pela data em que a cobrança foi criada no ASAAS. Descrição: o nome do link de pagamento na conta A (vale também o começo da descrição da cobrança). Trocar o período ou uma descrição lê tudo de novo.</p>
      <div class="as-datas"><label class="field">De<input type="date" name="de" value="${esc(C.de)}" required></label><label class="field">Até<input type="date" name="ate" value="${esc(C.ate)}" required></label></div>
      <label class="field">Descrição do link Integral<input type="text" name="integral" value="${esc(C.nomes.integral)}" maxlength="120" required></label>
      <label class="field">Descrição do link Pagamento Parcial<input type="text" name="parcial" value="${esc(C.nomes.parcial)}" maxlength="120" required></label>
      <label class="field">Link do botão "Pagar a festa" (sub-aba Iemanjá; vazio tira o botão)<input type="url" name="pagarLink" value="${esc(C.pagarLink || '')}" placeholder="https://www.asaas.com/..."></label>
      <label class="field">Valor mostrado no botão (R$)<input type="text" name="pagarValor" inputmode="decimal" value="${C.pagarValor ? String(C.pagarValor).replace('.', ',') : ''}" placeholder="120,00"></label>
      <div class="cp-bts"><button class="btn primary" type="submit">Salvar</button></div>
    </form>` : ''}</div>`;
}
// 💵 Pagos em dinheiro (quem tem ASAAS → Editar): escolher uma pessoa do cadastro e marcar como paga (em geral, a diferença
// do sinal paga em dinheiro). Marcada, vale como Pago: sai do Falta diferença e dos pendentes, e a aba Geral não cobra mais.
// ✕ desmarca (marcada sem querer). Quem falta pagar a diferença vem primeiro no seletor.
function dinheiroFesta(F) {
  if (!F.podeEditar) return '';
  const marcados = F.pessoas.filter((p) => p.dinheiro);
  const livres = F.pessoas.filter((p) => !p.dinheiro);
  const rot = (p) => `${p.nome} (${p.grupo === 'corrente' ? 'Corrente' : p.turma ? p.turma : 'Aluno'})`;
  const opcoes = (ps) => ps.map((p) => `<option value="${esc(p.chave)}">${esc(rot(p))}</option>`).join('');
  const dif = livres.filter((p) => p.situacao === 'diferenca');
  const outros = livres.filter((p) => p.situacao !== 'diferenca');
  return `<div class="as-sub festa-din"><button type="button" class="as-sub-h" data-act="festadin" aria-expanded="${ui.festaDin}"><b>💵 Pagos em dinheiro</b>
      <span class="as-sub-x">${marcados.length} <span class="seta" aria-hidden="true">${ui.festaDin ? '▾' : '▸'}</span></span></button>
    ${ui.festaDin ? `<div class="as-sub-c" style="display:grid;gap:8px;padding-top:10px">
      <p class="muted" style="margin:0;font-size:.85rem">Quem pagou a diferença (ou a festa) em dinheiro. Marcada, a pessoa conta como paga e não recebe mais cobrança de pendência.</p>
      <label class="field">Pessoa<select data-festa-din-sel><option value="">Escolha…</option>
        ${dif.length ? `<optgroup label="Falta a diferença">${opcoes(dif)}</optgroup>` : ''}
        ${outros.length ? `<optgroup label="${dif.length ? 'Demais pessoas' : 'Pessoas'}">${opcoes(outros)}</optgroup>` : ''}</select></label>
      <div class="cp-bts"><button type="button" class="btn primary" data-act="festadinmarcar">Marcar como pago</button></div>
      ${marcados.length ? `<ul class="as-lista">${marcados.map((p) => `<li><span class="as-l1"><b>${esc(p.nome)}</b><span class="muted">${esc(p.grupo === 'corrente' ? 'Corrente' : p.turma || 'Aluno')}</span>
        <button type="button" class="btn small" data-act="festadintirar" data-chave="${esc(p.chave)}" aria-label="Excluir ${esc(p.nome)} dos pagos em dinheiro">✕ Excluir</button></span></li>`).join('')}</ul>`
        : '<p class="muted" style="margin:0">Ninguém marcado ainda.</p>'}
    </div>` : ''}</div>`;
}
// Marca/desmarca no servidor e ajusta a lista guardada sem ler o ASAAS de novo (a situação volta a sair das cobranças).
async function marcarDinheiro(chave, pago) {
  try {
    await api('POST', '/oferendas', { acao: 'festaDinheiro', chave, pago });
    const p = estado.festa?.pessoas?.find((x) => x.chave === chave);
    if (p) {
      const cs = p.cobrancas || [];
      if (pago) p.dinheiro = true; else delete p.dinheiro;
      p.situacao = pago || cs.some((c) => c.status === 'pago' && !c.sinal) ? 'pago' : cs.some((c) => c.sinal) ? 'diferenca'
        : cs.some((c) => c.status === 'pendente') ? 'pendente' : 'sem';
    }
    // Leitura em andamento traria a marca antiga: começa outra, e a que está no ar é descartada.
    if (estado.festa?.atualizando) carregarFesta();
    toast(pago ? `${p?.nome || 'Pessoa'} marcada como paga em dinheiro.` : `${p?.nome || 'Pessoa'} saiu dos pagos em dinheiro.`);
    avisar();
  } catch (e) { toast(e.message); }
}

// Status e botão para pagar (só na sub-aba Iemanjá). O link da festa abre a página do ASAAS, onde a pessoa preenche nome e CPF
// e o ASAAS gera a cobrança dela; na leitura seguinte (até 10 min) ela aparece aqui como pendente, com a fatura para pagar
// sem gerar outra, e paga, como pago. Sem CPF no Perfil, o pagamento não é ligado à pessoa: aviso para cadastrar.
function pagarFesta(F) {
  const M = F.minha;
  const semCpf = M?.semCpf ? '<p class="muted" style="margin:0">⚠️ Você ainda não tem CPF no Perfil. Cadastre lá: sem ele, o seu pagamento não aparece aqui.</p>' : '';
  const link = F.pagar?.link;
  const valor = F.pagar?.valor ? ' · ' + R(F.pagar.valor) : '';
  const btLink = (classe, texto = 'Pagar a festa') => (link ? `<a class="btn ${classe}" href="${esc(link)}" target="_blank" rel="noopener" style="text-decoration:none"><span aria-hidden="true">💳</span> ${texto}${valor}</a>` : '');
  // Já pagou: pode pagar para outra pessoa pelo mesmo link, com o nome e o CPF dela (o pagamento conta para quem tem esse CPF).
  if (M?.situacao === 'pago') {
    return `<div style="display:grid;gap:6px"><p style="margin:0">✅ Seu pagamento da festa já consta como pago.</p>
      ${link ? `${btLink('', 'Pagar para outra pessoa')}
      <p class="muted" style="margin:0;font-size:.85rem">Na página do ASAAS, preencha o nome e o CPF da outra pessoa (se ela for da corrente ou aluna, o mesmo CPF do Perfil dela). Com o seu CPF, o pagamento conta para você.</p>` : ''}</div>`;
  }
  // Pagou o sinal (link OFERENDA MATA 08/11): paga só a diferença pelo link Parcial (desconto), ou a fatura já gerada.
  if (M?.situacao === 'diferenca') {
    const faturas = M.faturas || [];
    const d = M.desconto;
    return `<div style="display:grid;gap:6px">${semCpf}
      <p style="margin:0">🟠 Seu pagamento da Oferenda Mata vale como sinal; falta só a diferença.</p>
      ${faturas.length ? faturas.map((c) => `<a class="btn primary" href="${esc(c.link)}" target="_blank" rel="noopener" style="text-decoration:none"><span aria-hidden="true">💳</span> Pagar a cobrança gerada · ${TIPO[c.tipo]} ${R(c.valor)}</a>`).join('')
        : d ? `<a class="btn primary" href="${esc(d.link)}" target="_blank" rel="noopener" style="text-decoration:none"><span aria-hidden="true">💳</span> Pagar a diferença${d.valor ? ' · ' + R(d.valor) : ''}</a>
      <p class="muted" style="margin:0;font-size:.85rem">Link com o desconto do sinal. Na página do ASAAS, preencha o nome e o mesmo CPF do seu Perfil.</p>`
        : '<p class="muted" style="margin:0;font-size:.85rem">O link para pagar a diferença ainda não foi lido do ASAAS. Tente de novo mais tarde.</p>'}</div>`;
  }
  if (M?.situacao === 'pendente') {
    const faturas = M.faturas || [];
    return `<div style="display:grid;gap:6px">${semCpf}
      <p style="margin:0">⏳ Você já gerou a cobrança da festa; falta pagar.</p>
      ${faturas.map((c) => `<a class="btn primary" href="${esc(c.link)}" target="_blank" rel="noopener" style="text-decoration:none"><span aria-hidden="true">💳</span> Pagar a cobrança gerada · ${TIPO[c.tipo]} ${R(c.valor)}</a>`).join('')}
      ${faturas.length ? `<p class="muted" style="margin:0;font-size:.85rem">Abre a fatura que você já gerou${faturas[0].vencimento ? ' (vence ' + data(faturas[0].vencimento) + ')' : ''}: não precisa gerar outra.</p>` : btLink('primary')}</div>`;
  }
  if (!link) return semCpf;
  return `<div style="display:grid;gap:6px">${M ? '<p style="margin:0">⬜ Você ainda não gerou o pagamento da festa.</p>' : ''}${semCpf}
    ${btLink('primary')}
    <p class="muted" style="margin:0;font-size:.85rem">Abre a página do ASAAS: preencha o nome e o mesmo CPF do seu Perfil e escolha como pagar. O ASAAS gera a sua cobrança; em até 10 minutos ela aparece aqui como pendente e, depois de paga, como pago.</p></div>`;
}

// Sub-aba Iemanjá, só o admin root: um bloco no topo com as cobranças pagas de cada link (Parcial, Total e Oferenda Mata)
// e a situação das pessoas: Mata já pagou tudo, quem deve o Parcial (pagou a Mata e não pagou o resto), quem deve o Total
// (não pagou nada; pago em dinheiro não deve) e os estornados da Mata. Para o root, substitui os quadrados "Oferenda".
const PAGOS_Q = [['parcial', 'Pagamento parcial', 'parcial'], ['total', 'Pagamento total', 'integral'], ['mata', 'Pagamento Mata', 'sinal']];
// [chave na tela, lista de cardFesta, rótulo, cor]
const SITUACAO_Q = [['pagoTotal', 'pagoTotal', 'Mata: já pagou tudo', 'as-q-ok'], ['devemParcial', 'faltaParcial', 'Devem parcial', 'as-q-est'],
  ['devemTotal', 'naoPagou', 'Devem total', 'as-q-pend'], ['estornados', 'estornados', 'Mata: estornados', 'as-q-atr']];
function rootFesta(F, { todas, listas, textoSinal, rotGrupo, porNome, consultado }) {
  const noCadastro = todas.filter((p) => p.grupo !== 'fora');
  const pagas = Object.fromEntries(PAGOS_Q.map(([k, , tipo]) => [k, todas.flatMap((p) => (p.cobrancas || [])
    .filter((c) => c.tipo === tipo && c.status === 'pago').map((c) => ({ p, c }))).sort((a, b) => porNome(a.p, b.p))]));
  const quadro = (k, rot, n, cls) => `<button type="button" class="pf-of-total ${cls}${ui.rootSel === k ? ' selecionado' : ''}" data-act="festaroot" data-k="${k}" aria-expanded="${ui.rootSel === k}" ${n ? '' : 'disabled'}><b>${n}</b><span>${rot}</span></button>`;
  const pagos = pagas[ui.rootSel]?.map(({ p, c }) => `<li><span class="as-l1"><b>${esc(p.nome)}</b><span class="muted">${esc(rotGrupo(p))}</span></span><span class="as-l2 muted">${R(c.valor)}${c.pagoEm ? ' · pago ' + data(c.pagoEm) : ''}${c.peloNome ? ' · só pelo nome' : ''}${c.link ? ` · <a href="${esc(c.link)}" target="_blank" rel="noopener">fatura</a>` : ''}</span></li>`);
  // A lista de uma situação, separada pelos grupos do cadastro, com as cobranças de cada um e o envio pelo WhatsApp.
  const sel = SITUACAO_Q.find(([k]) => k === ui.rootSel);
  const doGrupo = sel && listas[sel[1]].length ? `${gruposFesta(listas[sel[1]]).filter(([, , ps]) => ps.length)
    .map(([, rot, ps]) => `<div class="as-grupo-h"><b>${esc(rot)}</b><span class="muted">${plural(ps.length, 'pessoa', 'pessoas')}</span></div>
    <ul class="as-lista" style="max-height:none">${ps.map(linhaFesta).join('')}</ul>`).join('')}
    <div class="cp-bts">${linkWhats(textoSinal(sel[1], sel[2]), 'Enviar esta lista')}</div>` : '';
  // Parcial pago sem a Mata: conta como pago, mas o valor pode estar faltando; o root confere.
  const semMata = noCadastro.filter((p) => !p.dinheiro && !(p.cobrancas || []).some((c) => c.sinal || (c.tipo === 'integral' && c.status === 'pago'))
    && (p.cobrancas || []).some((c) => c.tipo === 'parcial' && c.status === 'pago')).sort(porNome);
  // Dois pagamentos no mesmo link (o link do ASAAS aceita quantos vierem) e quem foi ligado sem o CPF: o root confere.
  const emDobro = [...noCadastro].sort(porNome).flatMap((p) => PAGOS_Q.flatMap(([, rot, tipo]) => {
    const n = (p.cobrancas || []).filter((c) => c.tipo === tipo && c.status === 'pago').length;
    return n > 1 ? [`${p.nome} (${n}× ${rot})`] : [];
  }));
  const peloNome = noCadastro.filter((p) => (p.cobrancas || []).some((c) => c.peloNome)).sort(porNome);
  const mataFora = todas.filter((p) => p.grupo === 'fora' && p.situacao === 'diferenca').length;
  const nota = (t) => `<p class="muted" style="margin:0;font-size:.85rem">${t}</p>`;
  const aviso = F.atualizando || F.falhou;
  return `<div class="as-grupo"><div class="as-grupo-h"><b>Admin root</b><span class="muted">cobranças pagas</span></div>
    ${aviso ? nota(consultado) : ''}
    <div class="pf-of-totais as-quadros tres">${PAGOS_Q.map(([k, rot]) => quadro(k, rot, pagas[k].length, 'as-q-ok')).join('')}</div>
    ${pagos?.length ? `<ul class="as-lista">${pagos.join('')}</ul>` : ''}
    <div class="as-grupo-h"><b>Pessoas</b><span class="muted">${plural(F.sinal || 0, 'pagou', 'pagaram')} a Mata</span></div>
    <div class="pf-of-totais as-quadros">${SITUACAO_Q.map(([k, l, rot, cls]) => quadro(k, rot, listas[l].length, cls)).join('')}</div>
    ${doGrupo}
    ${emDobro.length ? nota(`⚠️ Pagaram mais de uma vez no mesmo link: ${esc(emDobro.join(', '))}.`) : ''}
    ${peloNome.length ? nota(`⚠️ Ligados só pelo nome (confira o CPF na aba Thi): ${esc(peloNome.map((p) => p.nome).join(', '))}.`) : ''}
    ${semMata.length ? nota(`⚠️ Pagaram o Parcial sem a Oferenda Mata (não entram nas listas): ${esc(semMata.map((p) => p.nome).join(', '))}.`) : ''}
    ${mataFora ? nota(`⚠️ Fora do cadastro com a Mata paga e sem o Parcial (não entram): ${mataFora}.`) : ''}
    <div class="cp-bts"><button type="button" class="btn primary" data-act="festaatualizar" ${F.atualizando ? 'disabled' : ''}><span aria-hidden="true">↻</span> ${F.atualizando ? 'Atualizando…' : 'Verificar faltantes'}</button></div>
    ${aviso ? '' : nota(consultado)}</div>`;
}

const abertoEm = (onde, F) => ui.aberto[onde] ?? (onde === 'iemanja' && !!F?.root);

// onde: 'financeiro' (bloco ADMIN FINANCEIRO, com o interruptor e o Período e descrições) ou 'iemanja' (sub-aba Iemanjá das
// Oferendas, para todos). Quem não é admin recebe do servidor só nome, grupo, turma e situação.
export function cardFesta(onde) {
  // Veio só a resposta curta da aba Geral (bloco fora da Geral): aqui precisa da lista inteira.
  if (estado.festa?.soGeral) estado.festa = null;
  const F = estado.festa;
  const fin = onde === 'financeiro';
  const card = fin ? 'card adm adm-financeiro' : 'card';
  const titulo = '<h2><span aria-hidden="true">🌊</span> Festa de Iemanjá</h2>';
  if (F === null) { carregarFesta(); estado.festa = undefined; }
  // Veio guardada e vencida (pela aba Geral): mostra e busca a nova.
  else if (F?.velha) { estado.festa = { ...F, velha: false, atualizando: true }; carregarFesta(); }
  if (!F) return `<div class="${card}"><div class="grp-h">${titulo}</div><p class="muted" style="margin:0">Consultando…</p></div>`;
  if (F.erro) return `<div class="${card}"><div class="grp-h">${titulo}</div><p class="erro">${esc(F.erro)}</p><button class="btn" data-act="festaatualizar">Tentar de novo</button></div>`;
  // Desligada: quem não é admin vê só o botão de pagar (se houver); o admin vê o aviso (e, no Financeiro, o interruptor).
  if (F.desligado && !F.admin) return fin || !pagarFesta(F) ? '' : `<div class="${card}"><div class="grp-h">${titulo}</div>${pagarFesta(F)}</div>`;
  const aberto = abertoEm(onde, F);
  const root = !fin && !!F.root;
  const dobra = (resumo) => `<button class="grp-h dobra" data-act="festadobrar" data-onde="${onde}" aria-expanded="${aberto}">${titulo}
    <span class="count">${resumo} <span class="seta" aria-hidden="true">${aberto ? '▾' : '▸'}</span></span></button>`;
  // Minimizado: no Financeiro, só o cabeçalho; na sub-aba Iemanjá, também o status da pessoa e o botão de pagar.
  const fechado = (cab) => `<div class="${card}">${cab}${fin ? '' : pagarFesta(F)}</div>`;
  if (F.desligado) {
    const cab = dobra('desligado');
    if (!aberto) return fechado(cab);
    return `<div class="${card}">${cab}${fin ? '' : pagarFesta(F)}<p class="muted" style="margin:0">Consultas ao ASAAS desligadas: ninguém vê a lista até ligar de novo${fin ? '' : ' (na aba Financeiro)'}.</p>${fin ? configFesta(F) : swGeral(F)}</div>`;
  }
  const todas = [...F.pessoas, ...(F.fora || [])];
  const n = (k) => todas.filter((p) => p.situacao === k).length;
  const cab = dobra(`${plural(n('pago'), 'pago', 'pagos')} · ${plural(n('pendente'), 'pendente', 'pendentes')}`);
  if (!aberto) return fechado(cab);
  const grupos = gruposFesta(todas);
  const lendo = F.admin && !F.completo;
  // Só o admin: separa por Oferenda Mata quem já pagou tudo, quem pagou o sinal e falta a diferença, e quem ainda não pagou
  // o sinal (com uma lista de estornados à parte). Tocar abre a lista e o botão de WhatsApp.
  const porNome = (a, b) => a.nome.localeCompare(b.nome, 'pt-BR');
  const rotGrupo = (p) => (p.grupo === 'corrente' ? 'Corrente' : p.grupo === 'alunos' ? (p.turma ? `Alunos · ${p.turma}` : 'Alunos sem turma') : 'Fora do cadastro');
  const noCadastro = todas.filter((p) => p.grupo === 'corrente' || p.grupo === 'alunos');
  const temSinal = (p) => (p.cobrancas || []).some((c) => c.sinal);
  const txtNaoPagou = (p) => (p.situacao === 'pendente' ? 'tem cobrança pendente' : 'sem cobrança gerada');
  const listas = {
    pagoTotal: noCadastro.filter((p) => temSinal(p) && p.situacao === 'pago').sort(porNome),
    faltaParcial: noCadastro.filter((p) => temSinal(p) && p.situacao === 'diferenca').sort(porNome),
    naoPagou: noCadastro.filter((p) => !temSinal(p) && p.situacao !== 'pago').sort(porNome),
    estornados: todas.filter((p) => (p.cobrancas || []).some((c) => c.tipo === 'sinal' && c.status === 'estornado')).sort(porNome),
  };
  const QS = [
    ['pagoTotal', 'Oferenda: já pagou tudo', 'as-q-ok'],
    ['faltaParcial', 'Oferenda: falta parcial', 'as-q-est'],
    ['naoPagou', 'Oferenda: não pagou', 'as-q-pend'],
    ['estornados', 'Oferenda: estornados', 'as-q-atr'],
  ];
  const textoSinal = (k, titulo = QS.find(([q]) => q === k)[1]) => [`*Festa de Iemanjá* · ${titulo} (${listas[k].length})`,
    ...listas[k].map((p) => `• ${p.nome} (${rotGrupo(p)})${k === 'pagoTotal' ? ' — diferença paga'
      : k === 'faltaParcial' ? ' — falta a diferença'
        : k === 'naoPagou' ? ` — ${txtNaoPagou(p)}`
          : ''}`)].join('\n');
  const abertaSinal = ui.festaSinal && listas[ui.festaSinal].length ? ui.festaSinal : null;
  const sinal = F.admin ? `<div class="pf-of-totais as-quadros">${QS.map(([k, r, cls]) => `<button type="button" class="pf-of-total ${cls}${abertaSinal === k ? ' selecionado' : ''}" data-act="festasinal" data-k="${k}" aria-expanded="${abertaSinal === k}" ${listas[k].length ? '' : 'disabled'}><b>${listas[k].length}</b><span>${r}</span></button>`).join('')}</div>
    <p class="muted" style="margin:0;font-size:.85rem">Pagaram a Oferenda Mata: ${F.sinal || 0}. Estornados: ${F.estornados || 0}.</p>
    ${abertaSinal ? `<ul class="as-lista">${listas[abertaSinal].map((p) => linhaFesta(p).replace('<span class="as-l2', `<span class="as-l2 muted">${esc(rotGrupo(p))}</span><span class="as-l2`)).join('')}</ul>
    <div class="cp-bts">${linkWhats(textoSinal(abertaSinal), 'Enviar esta lista')}</div>` : ''}` : '';
  const avisos = (F.avisos || []).map((a) => `<p class="muted" style="margin:0">${esc(a)}</p>`).join('');
  const porGrupo = `<div class="as-grupos">${grupos.map(([g, rot, ps]) => grupoFesta(F, g, rot, ps)).join('')}</div>`;
  const lidaEm = F.atualizadoEm ? quando(F.atualizadoEm) : '';
  const consultado = F.falhou ? `⚠️ Não deu para atualizar: ${esc(F.falhou)} Os números são da leitura de ${lidaEm}.`
    : F.atualizando && F.completo ? `Atualizando… os números são da leitura de ${lidaEm}.` : `${lendo ? `Lendo o ASAAS… cobranças até ${data(F.varridoAte || F.periodo.de)}.` : F.atualizadoEm ? `Consultado ${quando(F.atualizadoEm)}${F.completo ? '' : ' (ainda lendo o ASAAS)'}.` : 'Ainda não consultado no ASAAS.'}${fin ? '' : ` Pagamentos dos links da festa feitos de ${data(F.periodo.de)} a ${data(F.periodo.ate)}.`}`;
  // Root na sub-aba Iemanjá: o bloco do admin primeiro; os quadradinhos por grupo ficam recolhidos.
  if (root) {
    return `<div class="${card}">${cab}
    ${avisos}
    ${rootFesta(F, { todas, listas, textoSinal, rotGrupo, porNome, consultado })}
    ${pagarFesta(F)}
    <div class="as-sub"><button type="button" class="as-sub-h" data-act="festaporgrupo" aria-expanded="${ui.porGrupo}"><b>👥 Por grupo: pago, diferença, pendente e sem link</b>
      <span class="as-sub-x"><span class="seta" aria-hidden="true">${ui.porGrupo ? '▾' : '▸'}</span></span></button>
    ${ui.porGrupo ? `<div class="as-sub-c" style="padding-top:10px">${porGrupo}</div>` : ''}</div>
    ${dinheiroFesta(F)}
    <div class="cp-bts">${linkWhats(textoResumo(F, grupos), 'Enviar resumo')}</div>
    ${swGeral(F)}</div>`;
  }
  return `<div class="${card}">${cab}
    ${fin ? '' : pagarFesta(F)}
    ${avisos}
    ${sinal}
    ${porGrupo}
    ${dinheiroFesta(F)}
    ${fin ? fluxoFesta(F) : ''}
    <p class="muted" style="margin:0;font-size:.85rem">${consultado}</p>
    <div class="cp-bts"><button class="btn" data-act="festaatualizar" ${F.atualizando ? 'disabled' : ''}><span aria-hidden="true">↻</span> ${F.atualizando ? 'Atualizando…' : 'Atualizar'}</button>${linkWhats(textoResumo(F, grupos), 'Enviar resumo')}</div>
    ${fin ? configFesta(F) : swGeral(F)}</div>`;
}

// Sub-aba Iemanjá, quem edita o ASAAS: o bloco aparece também na aba Geral (só para quem deve, com o botão de pagar).
const swGeral = (F) => (F.podeEditar ? `<label class="of-sw"><input type="checkbox" role="switch" data-act="festageral" ${F.geral ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><b>Mostrar na aba Geral</b> <span class="muted">— só para quem deve, com o botão de pagar</span></label>` : '');

// Aba Geral (com o interruptor ligado): uma linha no jeito das doações, só para quem está no cadastro e ainda deve
// (não gerou, gerou e não pagou, ou falta a diferença do sinal), com o botão que abre a fatura ou o link de pagar.
const GERAL_SIT = { sem: 'Você ainda não pagou', pendente: 'Cobrança gerada, falta pagar', diferenca: 'Falta pagar a diferença' };
export function cardFestaGeral() {
  if (estado.me?.consulente || estado.me?.grupoOferenda) return '';
  const F = estado.festa;
  if (F === null) { estado.festa = undefined; carregarFesta(false, true); return ''; }
  const M = F?.minha;
  if (!F || F.erro || F.desligado || !F.geral || !M || !GERAL_SIT[M.situacao]) return '';
  const fatura = (M.faturas || [])[0];
  const alvo = fatura ? { link: fatura.link, valor: fatura.valor } : M.situacao === 'diferenca' ? M.desconto : F.pagar;
  if (!alvo?.link) return '';
  return `<ul class="vt-lista vt-doa" aria-label="Festa de Iemanjá"><li><div class="vt-l"><span class="vt-foto vt-sem"><span aria-hidden="true">🌊</span></span>
      <span class="vt-txt"><small class="vt-grupo">${GERAL_SIT[M.situacao]}</small><span class="vt-nome">Festa de Iemanjá${alvo.valor ? ' · ' + R(alvo.valor) : ''}</span></span>
      <a class="btn primary small vt-bt" href="${esc(alvo.link)}" target="_blank" rel="noopener" style="text-decoration:none">Pagar</a></div></li></ul>`;
}

export const cliques = {
  festadobrar(el) { const o = el.dataset.onde; ui.aberto[o] = !abertoEm(o, estado.festa); avisar(); },
  festaporgrupo() { ui.porGrupo = !ui.porGrupo; avisar(); },
  festaquadro(el) { const g = el.dataset.g; ui.festaSel[g] = ui.festaSel[g] === el.dataset.k ? null : el.dataset.k; avisar(); },
  // O admin lê o ASAAS na hora; os outros recebem a leitura guardada (vale 10 min).
  festaatualizar() {
    const F = estado.festa;
    estado.festa = F?.pessoas ? { ...F, velha: false, falhou: '', atualizando: true } : undefined;
    carregarFesta(!!F?.admin);
    avisar();
  },
  festacfg() { ui.festaCfg = !ui.festaCfg; avisar(); },
  festasinal(el) { ui.festaSinal = ui.festaSinal === el.dataset.k ? null : el.dataset.k; avisar(); },
  festaroot(el) { ui.rootSel = ui.rootSel === el.dataset.k ? null : el.dataset.k; avisar(); },
  festadin() { ui.festaDin = !ui.festaDin; avisar(); },
  festafluxo() { fluxo.aberto = !fluxo.aberto; if (fluxo.aberto && !fluxo.dados) return carregarFluxo(false); avisar(); },
  festafluxoetapa(el) { fluxo.sel = fluxo.sel === el.dataset.k ? null : el.dataset.k; avisar(); },
  festafluxocarregar() { return carregarFluxo(false); },
  festafluxovivo() { return carregarFluxo(true); },
  festadinmarcar(el) {
    const chave = el.closest('.festa-din')?.querySelector('[data-festa-din-sel]')?.value;
    if (!chave) { toast('Escolha a pessoa.'); return; }
    return marcarDinheiro(chave, true);
  },
  festadintirar(el) {
    const p = estado.festa?.pessoas?.find((x) => x.chave === el.dataset.chave);
    if (!confirm(`Tirar ${p?.nome || 'esta pessoa'} dos pagos em dinheiro? Ela volta para a situação das cobranças do ASAAS.`)) return;
    return marcarDinheiro(el.dataset.chave, false);
  },
};

export const mudancas = {
  // Mostrar na aba Geral (sub-aba Iemanjá).
  async festageral(t) {
    const geral = t.checked;
    try {
      await api('POST', '/oferendas', { acao: 'festaGeral', geral });
      if (estado.festa) estado.festa = { ...estado.festa, geral };
      toast(geral ? 'A festa aparece na aba Geral para quem deve.' : 'A festa saiu da aba Geral.');
      avisar();
    } catch (e) { t.checked = !geral; toast(e.message); }
  },
  // Liga/desliga com o período e as descrições que já estão gravados.
  async festaativo(t) {
    const C = estado.festa?.config;
    if (!C) return;
    const r = await salvarFesta({ ativo: t.checked, de: C.de, ate: C.ate, integral: C.nomes.integral, parcial: C.nomes.parcial, pagarLink: C.pagarLink || '', pagarValor: C.pagarValor ?? '' });
    if (!r) t.checked = !t.checked;
    else toast(t.checked ? 'Consultas ao ASAAS ligadas.' : 'Consultas ao ASAAS desligadas.');
  },
};

// Período e descrições (o main.js manda o formulário data-form="festacfg" para cá).
export async function enviar(form) {
  const C = estado.festa?.config;
  if (!C) return;
  const de = form.elements.de.value;
  const ate = form.elements.ate.value;
  if (!de || !ate) { toast('Informe a data inicial e a final.'); return; }
  if (de > ate) { toast('A data inicial é depois da final.'); return; }
  const r = await salvarFesta({ ativo: C.ativo, de, ate, integral: form.elements.integral.value.trim(), parcial: form.elements.parcial.value.trim(),
    pagarLink: form.elements.pagarLink.value.trim(), pagarValor: form.elements.pagarValor.value.trim() });
  if (r) { ui.festaCfg = false; toast(r.recomecou ? 'Salvo. A consulta recomeça do início do período.' : 'Salvo.'); avisar(); }
}
