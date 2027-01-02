// Ponto de entrada do frontend: login, abas, renderização e eventos.

import { estadoDoApp, logado, entrar, cadastrar, criarSenhaContato, verificarCpf, entrarCpf, criarSenhaCpf, redefinirSenha, instalar, sair, trocarSenha, criarSenhaCorrente } from './auth.js';
import { quandoSessaoExpirar, definirVerComo } from './api.js';
import { estado, prefs, salvarPrefs, pode, visaoAtiva, aoMudar, avisar, carregarTudo, atualizarDoServidor, atualizarOferendasAoAbrir, atualizarAoAbrir, atualizarUsuariosAoAbrir, registrarVisita, salvarPerfilAgora, mudarVisaoRoot, verComoPessoa, ehRootReal, veErvas, veOferendas, veGuias, veVideos, veGuiasCompras, veAmaci, veTransparencia, veReformas, vePedidos, veDiario, veGaleria, veOraculo, veOraculoAdmin, veOraculoWhats, vePessoas, carregarAlunos, veFila, temPendencia, ehConsulente } from './estado.js';
import { esc, toast, hoje, mascaraTel, mascaraData, guardarRascunhos, devolverRascunhos, guardarTela, devolverTela } from './util.js';
import { PIN_NOVO, PIN_NOVO_MSG } from '/shared/permissoes.js';
import { definirConfig, moduloLigado, siglaOu } from '/shared/config.js';
import { lembrarCasa, aplicarCasa } from './casa.js';
import { FOTOS_ATIVA } from '/shared/fotos.js';
import * as gira from './telas/gira.js';
import * as login from './telas/login.js';

const main = document.getElementById('main');
const tabs = document.getElementById('tabs');
const conta = document.getElementById('conta');
const rodape = document.getElementById('rodape');
const saudNome = document.getElementById('saud-nome');
const saudExtra = document.getElementById('saud-extra');
const TELAS = { gira };
// As outras abas só são baixadas quando alguém abre.
const SOB_DEMANDA = {
  agenda: () => import('./telas/giraAgenda.js'),   // sub-aba Gira (a aba Geral é o gira.js, que vai na abertura)
  fila: () => import('./telas/giraFila.js'),
  eventos: () => import('./telas/eventos.js'),
  curimba: () => import('./telas/curimba.js'),
  pessoas: () => import('./telas/pessoas.js'),
  hist: () => import('./telas/historico.js'),
  ervas: () => import('./telas/ervas.js'),
  oferendas: () => import('./telas/oferendas.js'),
  guias: () => import('./telas/guias.js'),
  guiasCad: () => import('./telas/guiasAdmin.js'),
  amaci: () => import('./telas/amaci.js'),
  asaas: () => import('./telas/asaas.js'),
  financeiro: () => import('./telas/financeiro.js'),
  assinaturas: () => import('./telas/assinaturas.js'),
  avisosAsaas: () => import('./telas/avisosAsaas.js'),
  pedidos: () => import('./telas/pedidos.js'),
  diario: () => import('./telas/diario.js'),
  treinos: () => import('./telas/treinos.js'),
  gratidao: () => import('./telas/gratidao.js'),
  oraculo: () => import('./telas/oraculo.js'),
  oraculoAdm: () => import('./telas/oraculoAdmin.js'),
  oraculoWa: () => import('./telas/oraculoWhats.js'),
  transparencia: () => import('./telas/transparencia.js'),
  reformas: () => import('./telas/reformas.js'),
  perfil: () => import('./telas/perfil.js'),
  videos: () => import('./telas/videos.js'),
  fotos: () => import('./telas/fotos.js'),
  usuarios: () => import('./telas/usuarios.js'),
  ebook: () => import('./telas/ebook.js'),   // não é aba: os PDFs à venda (blocos da aba Compras e o popup de destaque)
};
// O visual das abas mais pesadas fica num CSS próprio (o estilo.css vai para todo mundo na abertura). A tela só é
// desenhada depois que o CSS chega, para não piscar sem estilo; sem rede, não trava a aba: segue depois de 4 s.
const CSS_ABA = { oferendas: 'oferendas', diario: 'diario', treinos: 'diario', amaci: 'amaci', ervas: 'ervas', fila: 'giraFila' };
function cssDaAba(tab) {
  const nome = CSS_ABA[tab];
  if (!nome || document.querySelector(`link[data-aba="${nome}"]`)) return null;
  const l = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: `/css/${nome}.css` });
  l.dataset.aba = nome;
  const pronto = new Promise((ok) => { l.onload = l.onerror = ok; setTimeout(ok, 4000); });
  document.head.append(l);
  return pronto;
}
const baixando = {};
const abrindo = new Set();
function telaDe(tab) {
  if (TELAS[tab]) return Promise.resolve(TELAS[tab]);
  baixando[tab] ||= Promise.all([SOB_DEMANDA[tab](), cssDaAba(tab)])
    .then(([m]) => { TELAS[tab] = m; return m; })
    .finally(() => { delete baixando[tab]; });
  return baixando[tab];
}
// Toque ou mudança da aba Geral que só a sub-aba Gira trata (a foto, as janelas de compartilhar, a presença do
// bloco Você nesta gira): baixa a sub-aba e repassa.
function naAgenda(tipo, a, ...args) {
  telaDe('agenda').then((m) => { if (m[tipo]?.[a]) m[tipo][a](...args); else if (tipo === 'cliques') render(); }).catch(() => toast('Sem conexão para abrir isto agora.'));
}
// Aba ainda não baixada: o aviso só aparece se demorar, para não piscar.
function abrirTela(tab) {
  if (abrindo.has(tab)) return;
  abrindo.add(tab);
  const aviso = setTimeout(() => { if (prefs.tab === tab) { ultimoDesenho = ''; main.innerHTML = '<div class="loading">Carregando…</div>'; } }, 200);
  telaDe(tab).then(() => { clearTimeout(aviso); abrindo.delete(tab); if (prefs.tab === tab) render(); }).catch(() => {
    clearTimeout(aviso);
    abrindo.delete(tab);
    // O app pode ter atualizado com esta página aberta: a aba nova não encaixa no código antigo. Recarrega uma vez;
    // se a mesma aba falhar de novo logo depois, não entra em laço: mostra o erro (o Atualizar app limpa o cache).
    let ultima = null;
    try { ultima = JSON.parse(sessionStorage.getItem('sm-aba-falhou') || 'null'); } catch { /* */ }
    const repetiu = ultima && ultima.tab === tab && Date.now() - ultima.em < 60000;
    if (navigator.onLine && !temPendencia() && !repetiu) {
      try { sessionStorage.setItem('sm-aba-falhou', JSON.stringify({ tab, em: Date.now() })); } catch { /* */ }
      location.reload();
      return;
    }
    if (prefs.tab === tab) { ultimoDesenho = ''; main.innerHTML = `<div class="card"><p class="erro">Não foi possível abrir esta aba.${navigator.onLine ? ' Toque em <b>Atualizar</b> para corrigir.' : ' Verifique a internet.'}</p>${navigator.onLine ? '<button class="btn primary" data-atualizar-app>Atualizar</button>' : '<button class="btn" data-conta="recarregar-pagina">Tentar de novo</button>'}</div>`; }
  });
}
let erroLogin = '';
let emailLogin = '';
let telaLogin = '';           // '' (entrar) · 'cadastro' (Criar cadastro) · 'esqueci' (Esqueci a senha) · 'criarsenha'
// /?cadastro (botão Criar cadastro da página /fila): já abre no Criar cadastro; o endereço volta a ser o do app.
if (new URLSearchParams(location.search).has('cadastro')) { telaLogin = 'cadastro'; history.replaceState(null, '', '/'); }
// Notificação tocada com o app fechado (o service worker abre /?aviso=pagamento, cadastro, treinoPedido ou treinoPronto). O Atualizar página do
// Perfil também recarrega por /?aviso=cadastro, para voltar à sub-aba Corrente.
let abrirAviso = new URLSearchParams(location.search).get('aviso') || '';
if (abrirAviso) history.replaceState(null, '', '/');
let confirmarLogin = '';      // criar senha sem login: 'celular' ou 'email' (o outro contato do cadastro)
// o que a pessoa digitou no Criar cadastro (volta depois de um erro). Vindo da senha da fila, o nome e o telefone que
// ela pôs lá já vêm preenchidos (guardados no aparelho pela página /fila, nunca na URL).
let cadastroDigitado = telaLogin === 'cadastro' ? dadosDaFila() : null;
function dadosDaFila() {
  try {
    const d = JSON.parse(localStorage.getItem('sortmediuns:filaDados') || 'null');
    return d?.nome || d?.telefone ? { 'c-nome': d.nome || '', 'c-celular': d.telefone || '' } : null;
  } catch { return null; }
}
let cadastroCpf = null;       // Criar cadastro depois do CPF: { cpf, existe, temSenha, confirmar }
let recuperar = null;         // Esqueci a senha pelo WhatsApp (de /auth/estado)
let esqueciDigitado = null;   // celular e código digitados (voltam depois de um erro)
let instalado = true;
let ultimoDesenho = '';    // aba + HTML do último desenho (pula main.innerHTML se nada mudou na tela)
let arrastoAnamnese = null;

// Abas com sub-abas: o botão do topo é o da primeira; as outras viram sub-abas dentro dela. Por dentro continuam
// sendo telas separadas (cada uma com o seu estado e a sua permissão).
const GRUPOS_ABAS = [
  { topo: 'agenda', subs: [['agenda', 'Gira'], ['fila', 'Fila'], ['ervas', 'Ervas'], ['hist', 'Histórico']] },
  { topo: 'guias', subs: [['guias', 'Compras'], ['guiasCad', 'Cadastro'], ['pedidos', 'Pedidos'], ['asaas', 'ASAAS']] },
  { topo: 'financeiro', subs: [['financeiro', 'Financeiro'], ['assinaturas', 'Assinaturas'], ['avisosAsaas', 'Avisos do ASAAS']] },
  { topo: 'oraculo', subs: [['oraculo', 'Oráculo'], ['oraculoAdm', 'Admin'], ['oraculoWa', 'WhatsApp']] },
  { topo: 'diario', subs: [['diario', 'Diário'], ['treinos', 'Treinos'], ['gratidao', 'Gratidão 21 dias']] },
];
const grupoDa = (tab) => GRUPOS_ABAS.find((g) => g.subs.some(([k]) => k === tab));
function barraSubabas(grupo, VE) {
  const subs = grupo.subs.filter(([k]) => VE[k]);
  if (subs.length < 2) return '';
  return `<div class="subabas subabas-topo" role="tablist" aria-label="Sub-abas">${subs.map(([k, t]) => `<button class="subaba" role="tab" data-sub="${k}" aria-selected="${prefs.tab === k}">${t}</button>`).join('')}</div>`;
}

// ---------- render ----------
// Topo: "Seja bem-vindo, Nome!" e o Sair à direita. No fim da página: o perfil e o Trocar senha.
function renderConta() {
  // Fora da Geral, o topo é uma linha só: logo e nome da casa, sem a saudação.
  document.body.classList.toggle('topo-baixo', !!estado.me && prefs.tab !== 'gira');
  if (!estado.me) { conta.innerHTML = ''; rodape.innerHTML = ''; rodape.hidden = true; saudNome.textContent = ''; saudExtra.innerHTML = ''; return; }
  // Nome grande: letra menor e no máximo 2 linhas (o inteiro fica no fim da página).
  saudNome.textContent = estado.me.nome;
  saudNome.classList.toggle('longo', String(estado.me.nome || '').length > 20);
  // Acesso da corrente sem senha: pode criar uma (depois disso o botão some).
  saudExtra.innerHTML = estado.verComo ? '<span class="badge new">👁️ Vendo como · só leitura</span>'
    : (estado.me.corrente || estado.me.grupo === 'alunos') && !estado.me.temSenha ? '<button class="btn small" data-conta="criarsenha">🔒 Criar senha</button>' : '';
  // Root escolhe entre a visão administrativa e as visões dos acessos de grupo e, nelas, uma pessoa do cadastro.
  const root = ehRootReal();
  const L = estado.vcLista;
  const opcoesPessoa = estado.visaoRoot === 'alunos' ? L.alunos
    : estado.visaoRoot === 'consulentes' ? L.consulentes || []
    : estado.visaoRoot === 'curimba' ? L.pessoas.filter((p) => p.funcao === 'curimba')
    : L.pessoas.filter((p) => p.funcao !== 'curimba');
  const seletorPessoa = root && estado.visaoRoot !== 'root' ? `<label class="visao-root"><span>Ver como</span><select data-conta="ver-como" aria-label="Ver o app como uma pessoa do cadastro">
      <option value="">— qualquer —</option>${opcoesPessoa.map((p) => `<option value="${esc(p.chave)}" ${p.chave === estado.verComo ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}
    </select></label>` : '';
  conta.innerHTML = `${pode('giras:editar') ? `<span class="sync" id="sync">${estado.salvando ? 'Salvando…' : ''}</span>` : ''}
    <span class="conta-bts">${root ? `<label class="visao-root"><span>Visão</span><select data-conta="visao-root" aria-label="Escolher visualização">
      <option value="root" ${estado.visaoRoot === 'root' ? 'selected' : ''}>Root</option>
      <option value="cpj" ${estado.visaoRoot === 'cpj' ? 'selected' : ''}>${esc(siglaOu('Corrente'))}</option>
      <option value="alunos" ${estado.visaoRoot === 'alunos' ? 'selected' : ''}>Alunos</option>
      <option value="consulentes" ${estado.visaoRoot === 'consulentes' ? 'selected' : ''}>Consulentes</option>
      <option value="curimba" ${estado.visaoRoot === 'curimba' ? 'selected' : ''}>Curimba</option>
    </select></label>` : ''}${seletorPessoa}</span>`;
  rodape.hidden = false;
  rodape.innerHTML = `<span class="quem">${esc(estado.me.nome)}</span><span class="papel ${esc(estado.me.papel)}">${esc(estado.me.papelNome || estado.me.papel)}</span>
    ${estado.me.corrente || estado.me.grupo || !estado.me.email ? '' : '<button class="btn small" data-conta="senha">Trocar senha</button>'}
    <button class="btn small" data-conta="sair">Sair</button>`;
}

function render() {
  if (estado.pronto) aplicarCasa();
  // Fora do app (login, instalação) não mostra o título no topo.
  document.body.classList.toggle('deslogado', !logado());
  if (!logado() || !estado.pronto) {
    ultimoDesenho = '';
    tabs.hidden = true;
    renderConta();
    if (!logado()) {
      main.innerHTML = !instalado ? login.renderInstalacao(erroLogin)
        : telaLogin === 'cadastro' ? login.renderCadastro(erroLogin, cadastroCpf)
        : telaLogin === 'esqueci' ? login.renderEsqueci(erroLogin, recuperar)
        : telaLogin === 'criarsenha' ? login.renderCriarSenha(erroLogin, emailLogin, confirmarLogin)
        : login.render(erroLogin, emailLogin);
      if (instalado && !telaLogin) login.conferirFilaHoje();
      const digitado = telaLogin === 'cadastro' ? cadastroDigitado : telaLogin === 'esqueci' ? esqueciDigitado : null;
      if (digitado) {
        for (const [id, v] of Object.entries(digitado)) { const el = document.getElementById(id); if (el) el.value = v; }
      }
    }
    return;
  }
  const visao = visaoAtiva();
  // Abas que o perfil pode ver.
  let VE = { usuarios: pode('usuarios:gerenciar'), asaas: pode('asaas:ver'), financeiro: pode('asaas:ver'), guiasCad: vePedidos(), pedidos: vePedidos(), transparencia: veTransparencia(), reformas: veReformas(), ervas: veErvas(), oferendas: veOferendas(), guias: veGuias(), amaci: veAmaci(),
    hist: pode('historico:ver'), perfil: pode('perfil:ver') || vePessoas(), curimba: pode('curimba:ver'), videos: veVideos(), fotos: FOTOS_ATIVA && pode('fotos:ver'), diario: veDiario(), fila: veFila(), oraculo: veOraculo(), oraculoAdm: veOraculoAdmin(), oraculoWa: veOraculoWhats(), gira: true, agenda: true };
  if (visao === 'alunos') VE = { usuarios: false, asaas: false, financeiro: false, guiasCad: false, pedidos: false, transparencia: false, reformas: veReformas(), ervas: false, oferendas: veOferendas(), guias: veGuias(), amaci: veAmaci(), hist: false, perfil: true, curimba: false, videos: veVideos(), fotos: false, diario: veDiario(), oraculo: veOraculo(), gira: true, agenda: false };
  // Consulente: a Geral e as abas que o root marcou no perfil Consulentes (Perfil, Compras, Amaci, Vídeos).
  if (visao === 'alunos' && ehConsulente()) Object.assign(VE, { oferendas: false, perfil: pode('perfil:ver'), guias: veGuias(), amaci: veAmaci(), videos: veVideos() });
  // Grupo Oferenda: só a Geral e a aba Oferendas.
  if (visao === 'alunos' && estado.me.grupoOferenda) VE = { usuarios: false, asaas: false, financeiro: false, guiasCad: false, pedidos: false, transparencia: false, reformas: false, ervas: false, oferendas: veOferendas(), guias: false, amaci: false, hist: false, perfil: false, curimba: false, videos: false, fotos: false, diario: false, oraculo: veOraculo(), gira: true, agenda: false };
  // Aluno sem turma (cadastro novo pelo login): a Geral, Compras e Reformas (se estão visíveis para os alunos), até a administração colocá-lo numa turma.
  if (visao === 'alunos' && estado.me.aguardando) VE = { usuarios: false, asaas: false, financeiro: false, guiasCad: false, pedidos: false, transparencia: false, reformas: veReformas(), ervas: false, oferendas: false, guias: veGuias(), amaci: false, hist: false, perfil: false, curimba: false, videos: false, fotos: false, diario: false, oraculo: veOraculo(), gira: true, agenda: false };
  VE.assinaturas = VE.avisosAsaas = VE.financeiro;   // sub-abas do Financeiro
  // Sub-abas Treinos e Gratidão 21 dias: quem vê o Diário, se o root pôs no ar (o aviso vem com o diário; enquanto ele
  // carrega, quem já estava nela continua nela).
  VE.treinos = VE.diario && (pode('usuarios:gerenciar') || !!estado.diario?.treinos || (prefs.tab === 'treinos' && !estado.diario?.dias));
  VE.gratidao = VE.diario && (pode('usuarios:gerenciar') || !!estado.diario?.gratidao || (prefs.tab === 'gratidao' && !estado.diario?.dias));
  // Botão do topo de um grupo que a pessoa não vê (ex.: só o ASAAS, sem Compras): abre a primeira sub-aba que ela vê.
  const grupoAberto = grupoDa(prefs.tab);
  if (grupoAberto && prefs.tab === grupoAberto.topo && !VE[prefs.tab]) prefs.tab = grupoAberto.subs.find(([k]) => VE[k])?.[0] || prefs.tab;
  if (prefs.tab === 'pessoas') prefs.tab = 'perfil';   // a aba Pessoas virou o bloco Pessoas do Perfil
  if (prefs.tab === 'saude') prefs.tab = 'diario';   // a sub-aba Saúde entrou no Diário
  if (!VE[prefs.tab]) prefs.tab = 'gira';
  tabs.hidden = false;
  Object.entries(VE).forEach(([k, v]) => { tabs.querySelector(`[data-tab="${k}"]`).hidden = !v; });
  // Sub-abas: o botão delas no topo fica escondido; o do grupo aparece se a pessoa vê alguma sub-aba.
  for (const g of GRUPOS_ABAS) {
    g.subs.forEach(([k]) => { if (k !== g.topo) tabs.querySelector(`[data-tab="${k}"]`).hidden = true; });
    tabs.querySelector(`[data-tab="${g.topo}"]`).hidden = !g.subs.some(([k]) => VE[k]);
  }
  tabs.querySelector('[data-tab="gira"]').textContent = 'Geral';
  tabs.querySelector('[data-tab="agenda"]').textContent = 'Gira';
  // Perfil: logo depois do Diário e do Financeiro (a aba Pessoas virou o bloco Pessoas do Perfil).
  const btPerfil = tabs.querySelector('[data-tab="perfil"]');
  const antes = tabs.querySelector('[data-tab="financeiro"]');   // Diário, Financeiro e Perfil, nessa ordem
  if (VE.perfil && antes.nextElementSibling !== btPerfil) antes.after(btPerfil);
  const abaTopo = grupoDa(prefs.tab)?.topo || prefs.tab;
  tabs.querySelectorAll('button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === abaTopo)));
  mostrarAba(abaTopo);
  sombraAbas();
  renderConta();
  registrarVisita(prefs.tab);

  const tela = TELAS[prefs.tab];
  if (!tela) { abrirTela(prefs.tab); return; }
  // Sub-abas (Gira | Histórico, Compras | ASAAS): só as que a pessoa vê; com uma só, nem aparece a barra.
  const html = (grupoDa(prefs.tab) ? barraSubabas(grupoDa(prefs.tab), VE) : '') + tela.render() + popupEbook();
  // Se nada mudou na tela, pula o main.innerHTML (evita piscar, perder rolagem ou recarregar vídeo).
  const desenho = prefs.tab + '|' + html;
  if (desenho === ultimoDesenho) return;
  ultimoDesenho = desenho;

  // Preserva o foco e o cursor ao redesenhar.
  const a = document.activeElement;
  // Combos (select) não recebem o foco de volta: no celular isso reabre a lista de opções.
  const fid = a && a.tagName !== 'SELECT' && a.id;
  let ss = null, se = null;
  try { if (fid && a.selectionStart != null) { ss = a.selectionStart; se = a.selectionEnd; } } catch { /* input sem seleção */ }
  const rascunhos = guardarRascunhos(main);
  const telaAntes = guardarTela(main);
  main.innerHTML = html;
  devolverRascunhos(main, rascunhos);
  devolverTela(main, telaAntes);
  if (fid) {
    let el = document.getElementById(fid);
    // Campo de data em uso: mantém o mesmo elemento (no celular, trocar o elemento
    // com o seletor de data aberto fecha ou trava o seletor).
    if (el && a.tagName === 'INPUT' && a.type === 'date' && el.tagName === 'INPUT' && el.type === 'date') {
      el.replaceWith(a);
      el = a;
    }
    if (el && el !== document.body) {
      el.focus({ preventScroll: true });
      try { if (ss != null) el.setSelectionRange(ss, se); } catch { /* ignora */ }
    }
  }
}
aoMudar(render);

// Popup de destaque de um PDF (ligado no cadastro de PDFs da aba Compras): por cima de qualquer aba, para todos; o
// módulo só é baixado quando há destaque.
function popupEbook() {
  if (!estado.me?.ebook?.destaque || !moduloLigado('guias')) return '';
  if (!TELAS.ebook) { telaDe('ebook').then(render).catch(() => {}); return ''; }
  return TELAS.ebook.renderPopup();
}

// "Ver como" do root: a tela é a da pessoa, mas o que grava (ou abre o link pessoal do calendário) só avisa.
const SO_OLHAR = new Set(['vitrinecomprar', 'cvgresp', 'galcurtir', 'galenviar', 'galexcluir', 'ebcomprar', 'ebpagar', 'evscal']);
const avisoSoOlhar = () => toast('Vendo como outra pessoa: só para olhar.');

// ---------- início ----------
lembrarCasa();
async function iniciar() {
  if (!logado()) {
    try {
      const r = await estadoDoApp();
      instalado = r.instalado;
      recuperar = r.recuperar || null;
      if (r.casa) { definirConfig({ casa: r.casa }); aplicarCasa(); }
    } catch (e) {
      main.innerHTML = `<div class="card"><h2>App não configurado</h2><p class="erro">${esc(e.message)}</p><p class="muted">Veja a seção “Como colocar no ar” do README.</p><button class="btn" data-conta="recarregar">Tentar de novo</button></div>`;
      return;
    }
    render();
    return;
  }
  ultimoDesenho = '';
  main.innerHTML = '<div class="loading">Carregando a corrente…</div>';
  // Ao abrir o app (ou entrar), começa em Geral; a visão root começa no perfil Root.
  prefs.tab = 'gira';
  estado.visaoRoot = 'root';
  try {
    await carregarTudo();
    if (abrirAviso === 'cadastro') irParaCadastros();
    else if (abrirAviso === 'pagamento') irParaConvite();
    else if (abrirAviso.startsWith('treino')) irParaTreinos(abrirAviso === 'treinoPedido');
  } catch (e) {
    if (e.status === 401) return;
    // Sem status não veio da API: é defeito do app neste aparelho, e a mensagem técnica não ajuda a pessoa.
    if (e.status === undefined) console.error('[app]', e);
    main.innerHTML = e.status === undefined
      ? '<div class="card"><p class="erro">O app não abriu direito. Toque em <b>Atualizar</b> para corrigir. Seu login continua salvo.</p><button class="btn primary" data-atualizar-app>Atualizar</button></div>'
      : `<div class="card"><p class="erro">${esc(e.message)}</p><button class="btn" data-conta="recarregar">Tentar de novo</button></div>`;
  }
}

// Com o aviso do Convite para o grupo ligado neste aparelho (só o root), a notificação abre Financeiro com o bloco aberto;
// a lista busca sozinha. O aviso vem sem conteúdo: com outros avisos ligados (Oráculo, amaci), também abre aqui.
async function irParaConvite() {
  abrirAviso = '';
  const fin = await telaDe('financeiro');
  if (!fin.avisoLigado() || !ehRootReal() || estado.verComo || estado.visaoRoot !== 'root') return;
  prefs.tab = 'financeiro';
  estado.confirm = null;
  atualizarAoAbrir('asaas', '/oferendas?lista=asaas');
  fin.limpar();
  fin.abrirConvite();
  render();
}
// Cadastro novo pelo login: Perfil → Corrente, com a lista atual.
async function irParaCadastros() {
  abrirAviso = '';
  if (!vePessoas()) return;
  await telaDe('perfil');
  prefs.tab = 'perfil';
  estado.pfUi.sub = 'corrente';
  estado.confirm = null;
  if (estado.alunos) carregarAlunos();   // sem a lista ainda, a própria tela busca
  render();
}

// Aviso de pedido de treino: o root cai na lista de pedidos; quem pediu, nos Treinos, com a resposta aberta.
async function irParaTreinos(pedidos) {
  abrirAviso = '';
  if (!veDiario()) return;
  const tela = await telaDe('treinos');
  prefs.tab = 'treinos';
  estado.confirm = null;
  atualizarAoAbrir('diario', '/pessoas?lista=diario');
  tela.limpar();
  if (pedidos && pode('usuarios:gerenciar')) tela.abrirPedidos(); else tela.abrirResposta();
  render();
}
// O service worker avisa: notificação tocada com o app aberto, pagamento novo (o Financeiro aberto busca de novo) ou
// cadastro novo (a lista de Pessoas, se já foi aberta, busca de novo).
navigator.serviceWorker?.addEventListener('message', (e) => {
  if (!logado() || !estado.pronto) return;
  if (e.data?.tipo === 'abrirPagamento') irParaConvite();
  else if (e.data?.tipo === 'abrirCadastro') irParaCadastros();
  else if (e.data?.tipo === 'abrirTreinoPedido' || e.data?.tipo === 'abrirTreinoPronto') irParaTreinos(e.data.tipo === 'abrirTreinoPedido');
  else if (e.data?.tipo === 'treinoPedido' || e.data?.tipo === 'treinoPronto') {
    toast(e.data.tipo === 'treinoPedido' ? 'Chegou um pedido de treino.' : 'Chegou a resposta do seu pedido de treino.');
    if (estado.diario) atualizarAoAbrir('diario', '/pessoas?lista=diario');
  }
  else if (e.data?.tipo === 'cadastro') {
    if (!pode('alunos:editar')) return;
    toast('Chegou um cadastro novo.');
    if (estado.alunos) carregarAlunos();
  } else if (e.data?.tipo === 'pagamento' && prefs.tab === 'financeiro') TELAS.financeiro?.pagamentoNovo();
});

quandoSessaoExpirar(() => {
  definirVerComo('');
  Object.assign(estado, { verComo: '', meRoot: null });
  estado.me = null;
  estado.pronto = false;
  estado.usuarios = null;
  estado.ervas = null;
  estado.guias = null;
  estado.amaci = null;
  estado.asaas = null;
  estado.transparencia = null;
  estado.reformas = null;
  estado.diario = null;
  estado.oraculo = null;
  estado.oraculoWhats = null;
  estado.ebook = null;
  estado.ebookAdmin = null;
  estado.perfil = null;
  estado.curimba = null;
  estado.videos = null;
  estado.fotos = null;
  erroLogin = 'Sua sessão terminou. Entre de novo.';
  render();
});

// ---------- eventos ----------
// Degradê na borda direita enquanto ainda há abas escondidas para a direita (some ao chegar no fim).
function sombraAbas() { tabs.classList.toggle('mais', tabs.scrollLeft + tabs.clientWidth < tabs.scrollWidth - 4); }
// Aba aberta por um link (ex.: Ver oferendas): rola a barra até ela, só quando a aba muda (senão brigaria com o dedo).
let abaMostrada = '';
function mostrarAba(aba) {
  if (aba === abaMostrada) return;
  abaMostrada = aba;
  const b = tabs.querySelector(`[data-tab="${aba}"]`).getBoundingClientRect(), t = tabs.getBoundingClientRect();
  const folga = 48;   // maior que o degradê da direita
  if (b.left < t.left) tabs.scrollLeft += b.left - t.left - folga;
  else if (b.right > t.right - folga) tabs.scrollLeft += b.right - t.right + folga;
}
tabs.addEventListener('scroll', sombraAbas, { passive: true });
addEventListener('resize', sombraAbas);
tabs.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-tab]');
  if (!b) return;
  prefs.tab = b.dataset.tab;
  estado.confirm = null;
  // As abas abrem na hora com o que já está no aparelho e buscam de novo por trás (atualizarAoAbrir; a primeira vez
  // carrega). O que volta ao padrão ao entrar (blocos minimizados, janelas fechadas) continua voltando.
  // Admin root: o bloco Senhas volta minimizado.
  // Aba Gira: abre sempre no calendário de hoje (a Geral mostra a próxima gira por conta própria).
  if (b.dataset.tab === 'agenda') { prefs.data = hoje(); salvarPrefs(); }
  if (b.dataset.tab === 'usuarios') { atualizarUsuariosAoAbrir(); estado.senhasAberto = false; estado.senhaEdit = null; estado.visitas = null; estado.ebookAdmin = null; }
  if (b.dataset.tab === 'ervas') { atualizarAoAbrir('ervas', '/ervas'); estado.ervasCompra = null; estado.ervasFechar = false; estado.ervasNova = null; estado.ervasHist = null; }
  // Oferendas: abre com o que já está no aparelho e busca de novo por trás (para ver as que o admin acabou de publicar).
  if (b.dataset.tab === 'oferendas') { atualizarOferendasAoAbrir(); TELAS.oferendas?.aoAbrirAba(); }
  // Compras: estoque e pedidos mudam; a tela volta ao padrão.
  if (b.dataset.tab === 'guias') { if (veGuiasCompras()) atualizarAoAbrir('guias', '/oferendas?lista=guias'); atualizarAoAbrir('ebook', '/oferendas?lista=ebook'); TELAS.guias?.limpar(); }
  if (b.dataset.tab === 'guiasCad') { atualizarAoAbrir('guias', '/oferendas?lista=guias'); TELAS.guiasCad?.limpar(); }
  // Amaci: volta ao último orixá liberado.
  if (b.dataset.tab === 'amaci') { atualizarAoAbrir('amaci', '/pessoas?lista=amaci'); TELAS.amaci?.limpar(); }
  if (b.dataset.tab === 'asaas') { atualizarAoAbrir('asaas', '/oferendas?lista=asaas'); TELAS.asaas?.limpar(); }
  // Financeiro: os links vêm da mesma leitura da aba ASAAS.
  if (b.dataset.tab === 'financeiro') { atualizarAoAbrir('asaas', '/oferendas?lista=asaas'); TELAS.financeiro?.limpar(); }
  if (b.dataset.tab === 'assinaturas') TELAS.assinaturas?.limpar();
  if (b.dataset.tab === 'avisosAsaas') TELAS.avisosAsaas?.limpar();
  if (b.dataset.tab === 'pedidos') { atualizarAoAbrir('pedidos', '/oferendas?lista=pedidos'); TELAS.pedidos?.limpar(); }
  // Geral: a Galeria de fotos muda a cada envio e curtida.
  if (b.dataset.tab === 'gira' && veGaleria()) atualizarAoAbrir('galeria', '/pessoas?lista=galeria');
  // Diário: volta ao dia de hoje.
  if (b.dataset.tab === 'diario') { atualizarAoAbrir('diario', '/pessoas?lista=diario'); TELAS.diario?.limpar(); }
  // Treinos e Gratidão 21 dias: mesmo registro do Diário; volta ao dia de hoje.
  if (b.dataset.tab === 'treinos') { atualizarAoAbrir('diario', '/pessoas?lista=diario'); TELAS.treinos?.limpar(); }
  if (b.dataset.tab === 'gratidao') { atualizarAoAbrir('diario', '/pessoas?lista=diario'); TELAS.gratidao?.limpar(); }
  // Oráculo: horários mudam a cada reserva; a tela volta ao calendário.
  if (b.dataset.tab === 'oraculo') { atualizarAoAbrir('oraculo', '/oferendas?lista=oraculo'); TELAS.oraculo?.limpar(); }
  // Oráculo → Admin: mesmos dados; volta à semana (o dia aberto fecha).
  if (b.dataset.tab === 'oraculoAdm') { atualizarAoAbrir('oraculo', '/oferendas?lista=oraculo'); TELAS.oraculoAdm?.limpar(); }
  // Oráculo → WhatsApp: a situação das mensagens muda sozinha (entregue, lida).
  if (b.dataset.tab === 'oraculoWa') atualizarAoAbrir('oraculoWhats', '/usuarios?lista=whatsapp&origem=oraculo');
  // Transparência: volta ao mês atual (o guardado só serve se já for o do mês atual).
  if (b.dataset.tab === 'transparencia') {
    if (estado.transparencia?.mes === hoje().slice(0, 7)) atualizarAoAbrir('transparencia', '/giras?lista=transparencia');
    else estado.transparencia = null;
    TELAS.transparencia?.limpar();
  }
  // Reformas: sempre busca de novo; os blocos voltam ao padrão.
  if (b.dataset.tab === 'reformas') { estado.reformas = null; TELAS.reformas?.limpar(); }
  if (b.dataset.tab === 'perfil') { if (pode('perfil:ver')) atualizarAoAbrir('perfil', '/auth/perfil'); }
  // Curimba: fecha as janelas abertas.
  if (b.dataset.tab === 'curimba') { atualizarAoAbrir('curimba', '/pessoas?lista=curimba'); if (estado.curUi) estado.curUi.confirmar = null; }
  // Vídeos: todos voltam fechados.
  if (b.dataset.tab === 'videos') { atualizarAoAbrir('videos', '/giras?lista=videos'); estado.vidUi = null; }
  // Fotos: busca de novo (os links das fotos expiram) e os álbuns voltam fechados, a não ser no meio de um envio.
  if (b.dataset.tab === 'fotos') { estado.fotos = null; if (!estado.fotUi?.envio) estado.fotUi = null; }
  // Histórico: o bloco Giras salvas volta minimizado.
  // Fila de senhas: abre com o que já está no aparelho e busca de novo (outros celulares chamam também).
  if (b.dataset.tab === 'fila') telaDe('fila').then((m) => m.atualizarAoAbrir());
  if (b.dataset.tab === 'hist') { atualizarAoAbrir('stPerfis', '/pessoas?lista=perfis'); estado.salvasAberto = false; estado.stAbertos = null; }
  if (b.dataset.tab === 'agenda') atualizarAoAbrir('stPerfis', '/pessoas?lista=perfis');   // orixá de cabeça do bloco do ano
  salvarPerfilAgora();
  salvarPrefs();
  render();
  window.scrollTo(0, 0);   // a aba nova começa do topo
});

async function cliqueConta(e) {
  const b = e.target.closest('[data-conta]');
  if (!b) return;
  if (b.dataset.conta === 'sair') {
    sair();
    definirVerComo('');
    Object.assign(estado, { verComo: '', meRoot: null, vcLista: { pessoas: [], alunos: [], consulentes: [] } });
    Object.assign(estado, { me: null, pessoas: [], giras: {}, oferendas: null, infoPessoa: null, pfUi: { abertos: {}, infoBuscaVisivel: false, infoBusca: '' }, recadoTxt: null, tituloTxt: null, usuarios: null, ervas: null, guias: null, amaci: null, asaas: null, transparencia: null, reformas: null, diario: null, oraculo: null, oraculoWhats: null, ebook: null, ebookAdmin: null, iemanja: null, ervasPara: null, ervasCompra: null, perfil: null, alunos: null, curimba: null, minhaCurimba: null, curUi: null, videos: null, vidUi: null, fotos: null, fotUi: null, fotosPessoa: {}, visaoRoot: 'root', perfisCfg: null, senhas: null, pronto: false, img: null, evsCal: false, evsLink: null, cvGeral: null, galeria: null });
    erroLogin = '';
    render();
  } else if (b.dataset.conta === 'senha') {
    const atual = prompt('Sua senha atual:');
    if (atual === null) return;
    const nova = prompt('Nova senha (mínimo 8 caracteres):');
    if (nova === null) return;
    if (nova.length < 8) { toast('A senha precisa ter pelo menos 8 caracteres.'); return; }
    try { await trocarSenha(atual, nova); toast('Senha alterada. Outras sessões abertas foram encerradas.'); } catch (err) { toast(err.message); }
  } else if (b.dataset.conta === 'criarsenha') {
    const s1 = prompt('Crie a sua senha: de 6 a 8 números.\nDepois disso, ela será pedida sempre que você entrar.');
    if (s1 === null) return;
    if (!PIN_NOVO.test(s1.trim())) { toast(PIN_NOVO_MSG); return; }
    const s2 = prompt('Digite a senha de novo, para confirmar:');
    if (s2 === null) return;
    if (s1.trim() !== s2.trim()) { toast('As senhas não conferem. Tente de novo.'); return; }
    // Para confirmar que é a própria pessoa: o celular digitado tem de bater com o do cadastro (o servidor confere).
    const cel = prompt('Para confirmar que é você, digite o seu celular cadastrado, com DDD:');
    if (cel === null) return;
    const d = cel.replace(/\D/g, '');
    if (d.length < 10 || d.length > 11) { toast('Celular inválido: coloque o DDD e o número.'); return; }
    try {
      await criarSenhaCorrente(s1.trim(), d);
      estado.me = { ...estado.me, temSenha: true };
      render();
      toast('Senha criada. Ela será pedida quando você entrar.');
    } catch (err) { toast(err.message); }
  }
}
conta.addEventListener('click', cliqueConta);
conta.addEventListener('change', async (e) => {
  const pessoa = e.target.closest('[data-conta="ver-como"]');
  if (pessoa) { await verComoPessoa(pessoa.value); window.scrollTo(0, 0); return; }
  const seletor = e.target.closest('[data-conta="visao-root"]');
  if (!seletor) return;
  await mudarVisaoRoot(seletor.value);
  window.scrollTo(0, 0);
});
saudExtra.addEventListener('click', cliqueConta);
rodape.addEventListener('click', cliqueConta);

main.addEventListener('click', async (e) => {
  if (e.target.closest('[data-conta="recarregar"]')) { iniciar(); return; }
  if (e.target.closest('[data-conta="recarregar-pagina"]')) { location.reload(); return; }
  // Seletor de data da Iemanjá: abre o calendário também no computador.
  if (e.target.dataset.act === 'iemdata') { try { e.target.showPicker(); } catch { /* o toque já abre */ } return; }
  // Sub-aba: o mesmo que tocar na aba (cada tela se prepara como sempre).
  const sub = e.target.closest('[data-sub]');
  if (sub) {
    if (sub.dataset.sub !== prefs.tab) tabs.querySelector(`[data-tab="${sub.dataset.sub}"]`).click();
    return;
  }
  if (e.target.closest('[data-conta="voltarlogin"]')) { telaLogin = ''; cadastroDigitado = null; cadastroCpf = null; esqueciDigitado = null; erroLogin = ''; render(); return; }
  if (e.target.closest('[data-conta="cadastro"]')) { telaLogin = 'cadastro'; cadastroCpf = null; erroLogin = ''; render(); window.scrollTo(0, 0); document.getElementById('c-cpf')?.focus(); return; }
  if (e.target.closest('[data-conta="trocarcpf"]')) { cadastroCpf = null; erroLogin = ''; render(); document.getElementById('c-cpf')?.focus(); return; }
  if (e.target.closest('[data-conta="esqueci"]')) { telaLogin = 'esqueci'; erroLogin = ''; render(); window.scrollTo(0, 0); return; }
  // Diário: tocar na barra de energia sem arrastar também marca (o change não dispara quando o valor não muda).
  if (prefs.tab === 'diario' && e.target.dataset.act === 'dienslide') { TELAS.diario.mudancas.dienslide(e.target); return; }
  if (estado.verComo && e.target.closest('.di-gal-subir')) { e.preventDefault(); avisoSoOlhar(); return; }
  const el = e.target.closest('[data-act]');
  if (!el || el.tagName === 'SELECT' || el.tagName === 'INPUT') return;
  const a = el.dataset.act;
  if (estado.verComo && SO_OLHAR.has(a)) { avisoSoOlhar(); return; }
  if (a === 'askdel') { estado.confirm = el.dataset.k; render(); return; }
  estado.confirm = null;
  if (a === 'goto') { prefs.tab = el.dataset.tab; salvarPrefs(); render(); window.scrollTo(0, 0); return; }
  // Tela embutida em outra aba (ex.: Pessoas dentro do Perfil): o toque vai para ela.
  const embutida = el.closest('[data-tela]')?.dataset.tela;
  const tela = embutida ? await telaDe(embutida) : TELAS[prefs.tab];
  if (tela?.cliques && tela.cliques[a]) tela.cliques[a](el, e);
  else if (!embutida && prefs.tab === 'gira') naAgenda('cliques', a, el, e);
  else render();
});

main.addEventListener('change', (e) => {
  const t = e.target;
  if (t.id === 'f-ent') { TELAS.agenda?.mudancas.entidade(t); return; }
  if (t.classList?.contains('cd-resp-txt')) { gira.mudancas.cdresp(t); return; }
  // Transparência: troca de mês, o interruptor Visível para a corrente e os meses que ela vê.
  if (prefs.tab === 'transparencia' && (t.id === 'tr-mes' || ['trpublicar', 'trmesvis'].includes(t.dataset.act))) { TELAS.transparencia?.mudou(t); return; }
  if (prefs.tab === 'oferendas' && t.form?.querySelector('[data-previa]')) TELAS.oferendas?.atualizarPrevia(t.form);
  if (t.id === 'f-import' && t.files && t.files[0]) { const f = t.files[0]; t.value = ''; telaDe('hist').then((m) => m.restaurar(f)); return; }
  const embutida = t.closest?.('[data-tela]')?.dataset.tela;
  if (embutida) { telaDe(embutida).then((m) => m.mudancas?.[t.dataset.act]?.(t)); return; }
  const tela = TELAS[prefs.tab];
  const fn = t.dataset.act && tela?.mudancas && tela.mudancas[t.dataset.act];
  if (fn) fn(t);
  else if (t.dataset.act && prefs.tab === 'gira') naAgenda('mudancas', t.dataset.act, t);
});

main.addEventListener('pointerdown', (e) => {
  const alca = e.target.closest('[data-ana-arrastar]');
  if (!alca || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
  const lista = alca.closest('.ana-perg');
  const item = alca.closest('[data-pergunta-id]');
  if (!lista || !item || lista.querySelector('.ana-editando')) return;
  e.preventDefault();
  alca.setPointerCapture(e.pointerId);
  arrastoAnamnese = {
    id: e.pointerId,
    alca,
    item,
    lista,
    inicioY: e.clientY,
    idsIniciais: [...lista.querySelectorAll(':scope > [data-pergunta-id]')].map((x) => x.dataset.perguntaId),
    iniciou: false,
  };
});

main.addEventListener('pointermove', (e) => {
  const d = arrastoAnamnese;
  if (!d || d.id !== e.pointerId) return;
  if (!d.iniciou && Math.abs(e.clientY - d.inicioY) < 4) return;
  d.iniciou = true;
  d.lista.classList.add('ana-arrastando');
  d.item.classList.add('ana-movendo');
  const alvo = document.elementFromPoint(e.clientX, e.clientY)?.closest('.ana-perg [data-pergunta-id]');
  if (!alvo || alvo.parentElement !== d.lista || alvo === d.item) return;
  const r = alvo.getBoundingClientRect();
  d.lista.insertBefore(d.item, e.clientY < r.top + r.height / 2 ? alvo : alvo.nextSibling);
});

function terminarArrastoAnamnese(e, cancelar = false) {
  const d = arrastoAnamnese;
  if (!d || d.id !== e.pointerId) return;
  arrastoAnamnese = null;
  d.lista.classList.remove('ana-arrastando');
  d.item.classList.remove('ana-movendo');
  if (cancelar) {
    const itens = new Map([...d.lista.querySelectorAll(':scope > [data-pergunta-id]')].map((x) => [x.dataset.perguntaId, x]));
    d.idsIniciais.forEach((id) => { if (itens.has(id)) d.lista.append(itens.get(id)); });
    return;
  }
  const ids = [...d.lista.querySelectorAll(':scope > [data-pergunta-id]')].map((x) => x.dataset.perguntaId);
  if (d.iniciou && ids.some((id, i) => id !== d.idsIniciais[i])) telaDe('perfil').then((m) => m.salvarOrdemAnamnese(ids));
}
main.addEventListener('pointerup', (e) => terminarArrastoAnamnese(e));
main.addEventListener('pointercancel', (e) => terminarArrastoAnamnese(e, true));


main.addEventListener('input', (e) => {
  // Criar cadastro: com os 11 números de um CPF válido, já procura (sem precisar tocar em Continuar).
  if (e.target.id === 'c-cpf' && e.target.form?.id === 'f-cadcpf' && e.target.value.replace(/\D/g, '').length === 11) {
    const f = e.target.form, v = e.target.value;
    import('/shared/perfil.js').then(({ cpfValido }) => { if (cpfValido(v)) f.requestSubmit(); });
  }
  if (e.target.id === 'ent-busca') { estado.entradaBusca = e.target.value; render(); }
  if (e.target.id === 'sn-busca') { estado.senhaBusca = e.target.value; render(); }
  if (e.target.id === 'us-busca') { estado.usBusca = e.target.value; render(); }
  if (e.target.id === 'info-pessoa-busca') { const t = e.target; telaDe('perfil').then((m) => m.buscarInfo(t)); }
  if (e.target.id === 'vid-busca') { const t = e.target; telaDe('videos').then((m) => m.buscar(t)); }
  // Relato e resposta da Gestão de Conduta e Risco: até 10 linhas, guardados para um redesenho não apagar.
  if (gira.digitarConduta(e.target)) return;
  // Balcão da fila de senhas: guardado para a atualização automática do painel não apagar.
  if (TELAS.fila?.digitarFila(e.target)) return;
  // Pedido de oração: até 3 linhas (não deixa passar da 3ª) e guardado para um redesenho não apagar.
  if (e.target.id === 'or-texto') {
    const linhas = e.target.value.split('\n');
    if (linhas.length > 3) e.target.value = linhas.slice(0, 3).join('\n');
    estado.oraTexto = e.target.value;
  }
  // Recado do admin (⚙️ Evento): até 5 linhas e guardado para um redesenho não apagar.
  if (e.target.id === 'ev-recado') {
    const linhas = e.target.value.split('\n');
    if (linhas.length > 5) e.target.value = linhas.slice(0, 5).join('\n');
    estado.recadoTxt = { data: e.target.dataset.d, texto: e.target.value };
  }
  // Detalhes da sub-aba de Oferendas: até 10 linhas e guardado para um redesenho não apagar.
  if (e.target.id === 'of-det') {
    const linhas = e.target.value.split('\n');
    if (linhas.length > 10) e.target.value = linhas.slice(0, 10).join('\n');
    estado.ofUi.detRascunho = { id: e.target.dataset.id, texto: e.target.value };
    e.target.rows = Math.min(10, Math.max(2, e.target.value.split('\n').length));   // o campo cresce com o texto
  }
  if (e.target.id === 'gira-titulo') estado.tituloTxt = { data: e.target.dataset.d, texto: e.target.value };
  // Texto colado da escala (Histórico): guardado já, para um redesenho não apagar antes de tocar em "Ler escala".
  if (e.target.dataset.mascara === 'data') mascaraData(e.target, String(e.inputType || '').startsWith('delete'));
  if (e.target.dataset.mascara === 'tel' && !String(e.inputType || '').startsWith('delete')) mascaraTel(e.target);
  if (prefs.tab === 'fotos' && (e.target.id === 'ft-data' || e.target.id === 'ft-nome')) TELAS.fotos.digitando(e.target);
  if (prefs.tab === 'perfil' && (e.target.dataset.act === 'pfinfo' || e.target.dataset.act === 'pfcpf' || e.target.dataset.act === 'pfnome' || e.target.dataset.act === 'anaresp' || e.target.dataset.act === 'anaform')) TELAS.perfil.digitando(e.target);
  if (prefs.tab === 'ervas' && e.target.dataset.compra) TELAS.ervas.digitando(e.target);
  if (prefs.tab === 'guias' && e.target.dataset.guia) TELAS.guias.digitando(e.target);
  if (prefs.tab === 'guiasCad' && e.target.dataset.guia) TELAS.guiasCad.digitando(e.target);
  if (prefs.tab === 'pedidos' && e.target.dataset.pd) TELAS.pedidos.digitando(e.target);
  // Orientação da aba Amaci: até 10 linhas, guardada para um redesenho não apagar.
  if (prefs.tab === 'amaci' && e.target.id === 'am-ori') TELAS.amaci.digitando(e.target);
  // Diário: conselho e reflexão guardados enquanto digita (salvam ao sair do campo).
  if (prefs.tab === 'diario' && e.target.dataset.diario) TELAS.diario.digitando(e.target);
  if (prefs.tab === 'treinos' && e.target.dataset.diario) TELAS.treinos.digitando(e.target);
  if (prefs.tab === 'gratidao' && e.target.dataset.grat) TELAS.gratidao.digitando(e.target);
  if (prefs.tab === 'gira' && e.target.dataset.galeria) gira.digitarGaleria(e.target);
  if (prefs.tab === 'diario' && e.target.dataset.act === 'dienslide') TELAS.diario.arrastando(e.target);
  if (prefs.tab === 'oferendas' && e.target.form?.querySelector('[data-previa]')) TELAS.oferendas?.atualizarPrevia(e.target.form);
});

main.addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = e.target.id;
  if (id === 'f-login') {
    const btn = document.getElementById('l-btn');
    emailLogin = document.getElementById('l-email').value.trim();
    const senha = document.getElementById('l-senha').value;
    btn.disabled = true;
    btn.textContent = 'Entrando…';
    try {
      const r = await entrar(emailLogin, senha);
      erroLogin = '';
      if (r.criarSenha) { telaLogin = 'criarsenha'; confirmarLogin = r.confirmar; render(); document.getElementById('cs-conf')?.focus(); return; }
      await iniciar();
    } catch (err) {
      erroLogin = err.message;
      render();
    }
  } else if (id === 'f-criarsenha') {
    const v = (x) => document.getElementById(x).value;
    if (v('cs-senha') !== v('cs-senha2')) { erroLogin = 'As senhas não conferem.'; render(); return; }
    const btn = document.getElementById('cs-btn');
    btn.disabled = true;
    btn.textContent = 'Criando…';
    try {
      await criarSenhaContato(emailLogin, v('cs-conf').trim(), v('cs-senha'));
      erroLogin = '';
      telaLogin = '';
      await iniciar();
    } catch (err) { erroLogin = err.message; render(); }
  } else if (id === 'f-esqueci') {
    const v = (x) => document.getElementById(x).value;
    esqueciDigitado = { 'e-celular': v('e-celular'), 'e-codigo': v('e-codigo') };
    if (v('e-senha') !== v('e-senha2')) { erroLogin = 'As senhas não conferem.'; render(); return; }
    const btn = document.getElementById('e-btn');
    btn.disabled = true;
    btn.textContent = 'Trocando…';
    try {
      await redefinirSenha(v('e-celular'), v('e-codigo'), v('e-senha'));
      erroLogin = '';
      telaLogin = '';
      esqueciDigitado = null;
      await iniciar();
    } catch (err) { erroLogin = err.message; render(); }
  } else if (id === 'f-cadcpf') {
    // Criar cadastro, 1º passo: o CPF já tem cadastro?
    const btn = document.getElementById('c-btn');
    if (btn.disabled) return;
    const cpf = document.getElementById('c-cpf').value.trim();
    btn.disabled = true;
    btn.textContent = 'Procurando…';
    try {
      cadastroCpf = { cpf, ...(await verificarCpf(cpf)) };
      erroLogin = '';
      render();
      window.scrollTo(0, 0);
      document.querySelector('#f-cadsenha input:not([disabled]), #f-cadcriar input:not([disabled]), #f-cadastro input:not([disabled])')?.focus();
    } catch (err) {
      erroLogin = err.message;
      render();
      const el = document.getElementById('c-cpf');
      if (el) { el.value = cpf; el.focus(); }
    }
  } else if (id === 'f-cadsenha') {
    const btn = document.getElementById('c-btn');
    btn.disabled = true;
    btn.textContent = 'Entrando…';
    try {
      const r = await entrarCpf(cadastroCpf.cpf, document.getElementById('c-senha').value.trim());
      erroLogin = '';
      if (r.criarSenha) { cadastroCpf = { ...cadastroCpf, temSenha: false, confirmar: r.confirmar }; render(); return; }
      telaLogin = '';
      cadastroCpf = null;
      await iniciar();
    } catch (err) { erroLogin = err.message; render(); }
  } else if (id === 'f-cadcriar') {
    const v = (x) => document.getElementById(x).value;
    if (v('c-senha') !== v('c-senha2')) { erroLogin = 'As senhas não conferem.'; render(); return; }
    const btn = document.getElementById('c-btn');
    btn.disabled = true;
    btn.textContent = 'Criando…';
    try {
      await criarSenhaCpf(cadastroCpf.cpf, v('c-conf').trim(), v('c-senha'));
      erroLogin = '';
      telaLogin = '';
      cadastroCpf = null;
      await iniciar();
    } catch (err) { erroLogin = err.message; render(); }
  } else if (id === 'f-cadastro') {
    const v = (x) => document.getElementById(x).value;
    cadastroDigitado = Object.fromEntries(['c-nome', 'c-celular', 'c-email'].map((x) => [x, v(x)]));
    if (v('c-senha') !== v('c-senha2')) { erroLogin = 'As senhas não conferem.'; render(); return; }
    const btn = document.getElementById('c-btn');
    btn.disabled = true;
    btn.textContent = 'Criando…';
    try {
      await cadastrar({ nome: v('c-nome').trim(), celular: v('c-celular'), email: v('c-email').trim(), cpf: cadastroCpf.cpf, senha: v('c-senha') });
      erroLogin = '';
      telaLogin = '';
      cadastroDigitado = null;
      cadastroCpf = null;
      await iniciar();
    } catch (err) { erroLogin = err.message; render(); window.scrollTo(0, 0); }
  } else if (id === 'f-instalar') {
    const v = (x) => document.getElementById(x).value;
    if (v('i-senha') !== v('i-senha2')) { erroLogin = 'As senhas não conferem.'; render(); return; }
    const btn = document.getElementById('i-btn');
    btn.disabled = true;
    btn.textContent = 'Instalando…';
    try {
      await instalar({ codigo: v('i-codigo'), nome: v('i-nome').trim(), email: v('i-email').trim(), senha: v('i-senha') });
      erroLogin = '';
      instalado = true;
      await iniciar();
    } catch (err) {
      erroLogin = err.message;
      if (/já foi instalado/.test(err.message)) instalado = true;
      render();
    }
  } else if (id === 'f-erva') {
    await (await telaDe('ervas')).enviarFormulario();
  } else if (id === 'f-ren') {
    await (await telaDe('pessoas')).renomear(e.target);
  } else if (id === 'f-pessoas-funcao') {
    await (await telaDe('pessoas')).salvarPessoasFuncao(e.target);
  } else if (id === 'f-aluno') {
    await (await telaDe('pessoas')).salvarAluno(e.target);
  } else if (id === 'f-cad-dados') {
    await (await telaDe('pessoas')).salvarDadosCadastro(e.target);
  } else if (id === 'f-alunos-turma') {
    await (await telaDe('pessoas')).salvarAlunosTurma(e.target);
  } else if (id === 'f-turma-ed') {
    await (await telaDe('pessoas')).salvarTurma(e.target);
  } else if (id === 'f-lic') {
    await (await telaDe('pessoas')).enviarLicenca();
  } else if (id === 'f-add') {
    await (await telaDe('pessoas')).enviarFormulario();
  } else if (id === 'f-curimba') {
    await (await telaDe('pessoas')).enviarCurimba();
  } else if (id === 'f-limpeza-atribuir') {
    await (await telaDe('pessoas')).cliques.atribuirLimpeza(e.target);
  } else if (id === 'f-limpeza-pessoa-ed') {
    await (await telaDe('pessoas')).salvarTurmaLimpeza(e.target);
  } else if (id === 'f-uren') {
    await (await telaDe('usuarios')).renomear(e.target);
  } else if (id === 'f-evento' || id === 'f-evento-ed') {
    await (await telaDe('eventos')).enviar(e.target);
  } else if (id === 'f-materia') {
    await (await telaDe('pedidos')).enviarMateria(e.target);
  } else if (id === 'f-evtipo') {
    await (await telaDe('eventos')).enviarTipo(e.target);
  } else if (id === 'f-cur-aluno') {
    await (await telaDe('curimba')).enviarAluno(e.target);
  } else if (id === 'f-cur-aula' || id === 'f-cur-aula-ed') {
    await (await telaDe('curimba')).enviarAula(e.target);
  } else if (id === 'f-oracao') {
    await gira.enviarOracao(e.target);
  } else if (id === 'f-conduta') {
    await gira.enviarConduta(e.target);
  } else if (id === 'f-fila-balcao') {
    await (await telaDe('fila')).enviarBalcaoFila(e.target);
  } else if (id === 'f-ft-album') {
    await (await telaDe('fotos')).enviarAlbum(e.target);
  } else if (id === 'f-video' || id === 'f-video-ed') {
    await (await telaDe('videos')).enviar(e.target);
  } else if (id === 'f-perfilnovo') {
    await (await telaDe('usuarios')).criarPerfil();
  } else if (id === 'f-perfilnome') {
    await (await telaDe('usuarios')).renomearPerfil(e.target);
  } else if (id === 'f-sn') {
    await (await telaDe('usuarios')).confirmarSenha(e.target);
  } else if (id === 'f-user') {
    await (await telaDe('usuarios')).enviarFormulario();
  } else if (id === 'f-config') {
    await (await telaDe('usuarios')).salvarConfig(e.target);
  } else if (id === 'f-modsenha') {
    await (await telaDe('usuarios')).abrirModulos(e.target);
  } else if (id === 'f-modulos') {
    await (await telaDe('usuarios')).salvarModulos(e.target);
  } else if (id === 'f-casa') {
    await (await telaDe('usuarios')).salvarIdentidade(e.target);
  } else if (id === 'f-whatsapp') {
    await (await telaDe('usuarios')).salvarWhatsapp(e.target);
  } else if (id === 'f-recuperar') {
    await (await telaDe('usuarios')).salvarRecuperacao(e.target);
  } else if (id === 'f-oraculo-wa') {
    await (await telaDe('oraculoWa')).enviar(e.target);
  } else if (id === 'f-regras') {
    await (await telaDe('usuarios')).salvarRegras(e.target);
  } else if (id === 'f-entidade-alias') {
    await (await telaDe('usuarios')).salvarApelidoEntidade(e.target);
  } else if (id === 'f-amaci-ori') {
    await (await telaDe('amaci')).enviar(e.target);
  } else if (id === 'f-amaci-novo') {
    await (await telaDe('amaci')).enviarNovoAmaci(e.target);
  } else if (id === 'f-amaci-ed') {
    await (await telaDe('amaci')).enviarEdicao(e.target);
  } else if (id === 'f-di-erva') {
    await (await telaDe('diario')).addErva(e.target);
  } else if (id.startsWith('f-di-glic') || id.startsWith('f-sd-')) {
    await (await telaDe('diario')).enviar(e.target);
  } else if (id.startsWith('f-tn-') || id.startsWith('f-ta-')) {
    await (await telaDe('treinos')).enviar(e.target);
  } else if (id.startsWith('f-rf-')) {
    await (await telaDe('reformas')).enviar(e.target);
  } else if (id === 'f-tr-val' || id === 'f-tr-busca') {
    await (await telaDe('transparencia')).enviar(e.target);
  } else if (e.target.dataset.form === 'grupowhats') {
    await (await telaDe('financeiro')).enviarGrupo(e.target);
  } else if (e.target.dataset.form === 'asaascredito' || e.target.dataset.form === 'asaasbusca') {
    await (await telaDe('asaas')).enviar(e.target);
  } else if (id === 'f-assin' || id === 'f-assin-juros' || id === 'f-assin-editar') {
    (await telaDe('assinaturas')).enviar(e.target);
  } else if (id.startsWith('f-guia-')) {
    await (await telaDe('guias')).enviar(e.target);
  } else if (id === 'f-of' || e.target.dataset.form) {
    await (await telaDe('oferendas')).enviar(e.target);
  }
});

// Ao voltar para o app, busca o que outras pessoas mudaram.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') atualizarDoServidor();
  else salvarPerfilAgora();   // saiu do app com o perfil por salvar
});
window.addEventListener('pagehide', salvarPerfilAgora);
window.addEventListener('focus', () => atualizarDoServidor());

iniciar();
// A atualização roda à parte (js/atualizacao.js, script próprio antes deste): aqui só avisa que o app abriu e o que ela
// precisa saber dele.
window.__smApp = { pendente: temPendencia, digitando: () => ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName), toast };
window.__smAberto = true;
export { avisar };
