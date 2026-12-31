// Estado da tela e todas as chamadas ao backend.
// As telas leem "estado" e chamam as funções daqui; nada fala com a API direto.

import { api, definirVerComo } from './api.js';
import { giraVazia, ordenarPessoas, pessoasDe, expandirRetrato, definirApelidosEntidade } from '/shared/regras.js';
import { permissoesDe, permissoesAluno, permissoesConsulente, PERFIS_PADRAO, PERMISSOES_GRUPO } from '/shared/permissoes.js';
import { definirConfig, moduloLigado } from '/shared/config.js';
import { hoje, toast } from './util.js';
import { carregarAlunos } from './estadoAlunos.js';
import { esquecerVitrine } from './estadoCompras.js';
import { pendente } from './estadoGira.js';
export { editarGira, encerrarGira, reabrirGira, mudarDataGira, cancelarSorteio, declararAusencia, escolherEntidade, publicarEscala, travarEscala, salvarRecado, corrigirPresenca, sortear, remanejar, excluirGira } from './estadoGira.js';
export { adicionarPessoas, atualizarPessoa, carregarBloqueados, bloquearPessoa, salvarLicenca, editarLicenca, removerLicenca, excluirPessoa, historicoCompleto } from './estadoPessoas.js';
export { carregarPerfil, carregarAnamnese, acaoAnamnese, salvarAfinidade, carregarFoto, salvarFoto, lerCpf, salvarCpf, salvarInfoDe, mudarPerfil, salvarPerfilAgora, temPendencia } from './estadoPerfil.js';
import { visitasPendentes, visitasEnviadas } from './estadoGeral.js';
export { pedirNaGeral, atualizarAoAbrir, registrarVisita, carregarVisitas, atualizarUsuariosAoAbrir, atualizarOferendasAoAbrir } from './estadoGeral.js';
import { rotaOferendas, juntarOferendas, timersDoacao } from './estadoOferendas.js';
export { abrirOferendasAnteriores, carregarOferendas, carregarIemanja, acaoIemanja, acaoOferendas, publicarEventos, doarItem } from './estadoOferendas.js';
// As chamadas de cada área ficam em estado<Área>.js; as telas continuam importando tudo daqui.
export { carregarUsuarios, acaoUsuarios, salvarRecadoCorrente, salvarDiaGira, salvarConfigCasa, salvarCasa, salvarRegrasCasa, montarBackup, importarBackup, carregarAsaas, carregarCobrancasMes, carregarFesta, salvarFesta, buscarAsaas, pessoasAsaas, webhooksAsaas, linksAsaas, buscarConvite, marcarConvite, acaoAsaas, lerAssinaturas, acaoAssinaturas, lerAvisosAsaas, acaoAvisosAsaas, carregarWhatsapp, acaoWhatsapp, carregarOraculoWhats, acaoOraculoWhats } from './estadoAdmin.js';
export { carregarAusPrevias, acaoAusPrevia, acaoOracoes, carregarConduta, carregarFila, acaoFila, carregarAtrasos, acaoConduta, carregarEventosTipos, salvarEventoTipo, cadastrarAmaciPassado, acaoEventos, salvarApelidosEntidade } from './estadoCasa.js';
export { carregarCurimba, acaoCurimba, carregarStPerfis, carregarAlunos, revelarCpfAluno, acaoAlunos, criarUsuario, atualizarUsuario, excluirUsuario, veAmaci, carregarAmaci, confirmarPresencaAmaci, acaoAmaci } from './estadoAlunos.js';
export { carregarVideos, publicarVideos, acaoVideos, carregarFotos, acaoFotos } from './estadoMidia.js';
export { carregarHistoricoErvas, carregarErvas, escolherErva, veErvas, publicarErvas, salvarPedidoDe, acaoErvas, veGuiasCompras, veGuias, veVideos, carregarCvGeral, esquecerVitrine, carregarVitrine, carregarGuias, vePedidos, carregarPedidos, acaoMateria, mudarAndamento, marcarPagoPedido, acaoGuias, carregarEbook, acaoEbook, baixarEbook, carregarEbookAdmin, acaoEbookAdmin } from './estadoCompras.js';
export { veReformas, carregarReformas, acaoReformas } from './estadoReformas.js';
export { vePessoas, veDiario, carregarDiario, salvarDiaDiario, veGaleria, carregarGaleria, acaoGaleria, publicarDiario, orientadorDiario, publicarCartas, publicarSino, publicarGratidao, publicarTreinos, testadorTreinos, salvarCatalogoTreinos, acaoTreinos, fotosDesafio, veTransparencia, carregarTransparencia, acaoTransparencia, veOraculo, veOraculoAdmin, veOraculoWhats, carregarOraculo, acaoOraculo } from './estadoDiario.js';

export const estado = {
  me: null,            // { id, nome, email, papel, permissoes }
  pessoas: [],
  giras: {},           // por data
  girasCompletas: false, // false: só os últimos 12 meses (abertura); o histórico inteiro vem por historicoCompleto()
  usuarios: null,      // só admin
  ervas: null,         // compra de ervas (GET /api/ervas)
  ervasVista: null,
  ervasPagos: undefined,   // aba Ervas (admin): chaves de quem já pagou a compra atual (undefined = ainda não leu)
  ervasImg: null,      // imagem gerada do pedido ao fornecedor / cobrança
  ervasCompra: null,   // admin editando o bloco Compra: { gira, data, frete, itens: { ervaId: { qtd, preco } } } (null = travado)
  ervasFechar: false,  // janela "Fechar a lista?" aberta
  ervasNova: null,     // janela Nova compra: { passo: 'aviso' } (tem certeza?) ou { passo: 'escolher' } (encerrar ou descartar)
  ervasHist: null,     // Histórico de compras (admin): lista, undefined = carregando, { erro }
  guias: null,         // aba Compras (GET /api/oferendas?lista=guias)
  amaci: null,         // aba Amaci (GET /api/pessoas?lista=amaci)
  amaciExtra: null,    // sub-aba Ex-alunos (GET /api/pessoas?lista=amaciExtra)
  transparencia: null, // aba Transparência (GET /api/giras?lista=transparencia)
  reformas: null,      // aba Reformas (GET /api/giras?lista=reformas)
  asaas: null,         // aba ASAAS: root e quem tem a aba no perfil (GET /api/oferendas?lista=asaas)
  festa: null,         // aba Financeiro, bloco Festa de Iemanjá (GET /api/oferendas?lista=festaIemanja)
  pedidos: null,       // sub-aba Pedidos (Compras, só quem administra): { pedidos, pendencias } (GET /api/oferendas?lista=pedidos)
  oraculo: null,       // aba Oráculo: agenda, horários ocupados e as consultas de quem está logado (GET /api/oferendas?lista=oraculo)
  diario: null,        // aba Diário: { publicada, root, dias: [{ data, dados }] } de quem está logado (GET /api/pessoas?lista=diario)
  ervasPara: null,     // admin montando o pedido de outra pessoa: { chave?, nome, itens: { ervaId: qtd } }    // 'fornecedor' | 'cobranca' (exportação aberta na aba Ervas)
  pronto: false,
  confirm: null,       // item aguardando "Confirmar"
  img: null,           // imagem gerada da escala
  eventoImg: null,     // imagem gerada do evento da aba Gira
  eventoImgGerando: null,
  eventoImgErro: null,
  manual: null,
  renomear: null,
  editLic: null,
  renomearUsuario: null, // id do usuário com o nome em edição (aba Admin root)
  oferendas: null,     // GET /api/oferendas: { oferendas, eu, anterioresTotal? }
  oferendasAnteriores: false, // o admin abriu "Oferendas anteriores": os pedidos trazem também as encerradas antigas
  iemanja: null,       // GET /api/oferendas?lista=iemanja: { eventos, root, candidatos? }
  recadoTxt: null,     // recado do admin ainda não salvo: { data, texto }
  tituloTxt: null,     // nome da gira ainda não salvo: { data, texto }
  perfil: null,        // GET /api/auth/perfil: { eu, todos? } (ou { erro })
  anamnese: null,      // GET /api/auth/anamnese: { visivel, perguntas, minhas, todas? } (ou { erro })
  fotosPessoa: {},     // aba Perfil: pessoaId → foto (data URL; '' = sem foto; null = buscando)
  pfUi: { abertos: {}, infoBuscaVisivel: false, infoBusca: '' },
  perfisCfg: null,     // aba Admin root: perfis e as abas de cada um
  visitas: null,       // aba Admin root: quem entrou em cada aba nos últimos 7 dias (GET /api/usuarios?lista=visitas)
  senhas: null,        // aba Admin root: quem tem senha (PIN) no acesso da corrente
  alunos: null,        // aba Pessoas: { turmas, alunos }
  bloqueados: null,    // aba Pessoas: ids de quem da corrente está sem acesso (undefined = carregando ou sem resposta)
  pessoaCpf: null,     // aba Pessoas: CPF mascarado de quem está em Editar { id, tem, mascarado } (só o root)
  correnteAdicionar: null, // aba Pessoas: função com o formulário de inclusão aberto
  alunosAdicionarTurma: null, // aba Pessoas: turma com o formulário de inclusão de alunos aberto
  limpezaPessoaEditando: null, // aba Pessoas: pessoa com turma da limpeza em edição
  stPerfis: null,      // Histórico → Estatísticas: contagens do Perfil { total, chefe, frente, orixa } (undefined = carregando)
  eventos: [],         // eventos da casa (aba Eventos e "Eventos da semana")
  eventosTipos: null,  // GET /api/giras?lista=eventosTipos (só o root): { tipos, turmas, perfis }
  entidadesApelidos: [], // apelidos opcionais das entidades, configurados pelo Admin root
  oracoes: [],         // aba Gira: orações dos últimos 7 dias
  fila: null,          // aba Gira: painel da fila de senhas { data, aberta, limite, emitidas, aguardando, chamadas, senhas }
  conduta: null,       // aba Geral: Gestão de Conduta e Risco { ativa, relatos } (root: todos; os outros: os próprios)
  atrasos: null,       // aba Geral: pagamentos em atraso da conta B do ASAAS { configurado, root, atualizadoEm, atrasos } (root: todos; os outros: os próprios)
  ausPrevias: null,    // aba Gira (admin): ausências antecipadas, de datas ainda sem gira — [{ data, pessoaId }]
  curimba: null,       // aba Curimba: { alunos, aulas, presencas }
  minhaCurimba: null,  // aba Gira: { aulas } de quem está logado, se for aluno da curimba
  videos: null,        // aba Vídeos: [{ id, data, evento, youtube, classes }]
  vidUi: null,         // aba Vídeos: o que está aberto, o filtro e o formulário
  fotos: null,         // aba Fotos: { albuns, fotos, usado, limite, configurado }
  fotUi: null,         // aba Fotos: álbum escolhido, álbuns abertos, foto em tela cheia, envio em andamento
  ofUi: { editar: null, editarItem: null, compartilhar: null, img: null },    // formulário "Cadastrar gira antiga" (aba Histórico)       // id da licença em edição (aba Pessoas)      // id da pessoa com o nome em edição (aba Pessoas)        // data da gira com "Ajuste manual" ligado (giras passadas já vêm ligadas)
  salvando: 0,
  visaoRoot: 'root',    // visão simulada pelo root: root, cpj, alunos ou curimba
  verComo: '',          // root vendo como uma pessoa do cadastro: 'p:<pessoa>' ou 'a:<aluno>' ('' = visão genérica)
  meRoot: null,         // o "me" do root enquanto estado.me é o da pessoa escolhida
  vcLista: { pessoas: [], alunos: [], consulentes: [] }, // quem o root pode escolher em cada visão (do cadastro, lido como root)
  permCorrente: [],     // permissões do perfil Corrente, usadas na visão CPJ
  permConsulente: [],   // permissões do perfil Consulentes, usadas na visão Consulentes
};

const PREF = 'sortmediuns:prefs';
export const prefs = { tab: 'gira', data: hoje(), fmt: 'lista', lastFunc: 'medium' };
try { Object.assign(prefs, JSON.parse(localStorage.getItem(PREF) || '{}')); } catch { /* sem armazenamento */ }
export function salvarPrefs() {
  try { localStorage.setItem(PREF, JSON.stringify(prefs)); } catch { /* ignora */ }
}

let ouvinte = () => {};
export function aoMudar(fn) { ouvinte = fn; }
export const avisar = () => ouvinte();

// ---------- leitura ----------
// Root de verdade, mesmo vendo o app como outra pessoa.
export const ehRootReal = () => (estado.meRoot || estado.me)?.papel === 'root';
// A curimba é da corrente (entra com o mesmo acesso): a visão Curimba do root vê as abas como a CPJ; muda só a lista do Ver como.
// Consulente é um aluno (turma escondida Consulentes): a visão Consulentes vê como os alunos, com as abas do perfil Consulentes.
const VISAO_COMO = { curimba: 'cpj', consulentes: 'alunos' };
export const visaoAtiva = () => estado.me?.papel === 'root' ? VISAO_COMO[estado.visaoRoot] || estado.visaoRoot : estado.me?.grupo || '';
// Consulente logado, ou o root na visão Consulentes.
export const ehConsulente = () => !!estado.me?.consulente || (estado.me?.papel === 'root' && estado.visaoRoot === 'consulentes');
// Sub-aba Iemanjá: na visão CPJ/Alunos/Curimba do root, vale o que a corrente vê.
export const veIemanja = () => moduloLigado('oferendas') && !eventosFechados() && !!(estado.me?.papel === 'root' && estado.visaoRoot !== 'root' ? estado.me.iemanjaPublica : estado.me?.iemanjaAba);
export function veFila() {
  if (pode('giras:editar')) return true;
  const id = estado.me?.pessoaId;
  if (!id) return false;
  const g = estado.giras[hoje()] || {};
  return estado.pessoas.find((p) => p.id === id)?.funcao === 'senha' || g.papeis?.[id] === 'sen';
}
const permissoesDaVisao = () => {
  if (estado.me.papel === 'root') {
    if (visaoAtiva() === 'cpj') return estado.permCorrente || [];
    if (estado.visaoRoot === 'consulentes') return estado.permConsulente || [];
    if (estado.visaoRoot === 'alunos') {
      const fa = estado.perfisCfg?.find((x) => x.chave === 'aluno');
      return fa ? permissoesAluno(fa.abas) : PERMISSOES_GRUPO.alunos;
    }
  }
  return estado.me.permissoes || [];
};
// Aba Eventos oculta pelo root (interruptor no topo dela): só quem administra os eventos continua vendo.
export const eventosFechados = () => !!estado.me?.eventosOcultos && !permissoesDaVisao().includes('oferendas:gerenciar');
export const pode = (perm) => {
  const modulo = perm.split(':')[0];
  if (!estado.me || !moduloLigado(modulo) || (modulo === 'oferendas' && eventosFechados())) return false;
  return permissoesDaVisao().includes(perm);
};
// Aba Oferendas: admins sempre; as pessoas, se houver sub-aba visível ou a Iemanjá.
// O grupo Oferenda (aluno com oferendas:ver) vê as listas, sem doar.
export const veOferendas = () => veIemanja() || ((pode('oferendas:doar') || pode('oferendas:ver')) && (visaoAtiva() !== 'alunos' || !!estado.me?.grupoOferenda) && (pode('oferendas:gerenciar') || !!(estado.oferendas?.publica ?? estado.me?.oferendasPublica)));
export const pessoasOrd = () => ordenarPessoas(estado.pessoas.filter((p) => !p.saida));
// Inclui quem já saiu: só para giras e estatísticas, sempre filtrando pela data da gira (naCorrenteEm).
export const pessoasComSaidas = () => ordenarPessoas(estado.pessoas);
export const nome = (id) => estado.pessoas.find((p) => p.id === id)?.nome || '(removido)';
// Nome como estava na gira (encerrada: o do retrato, mesmo de quem já saiu do cadastro).
export const nomeNaGira = (g) => { const ps = pessoasDe(estado.pessoas, g); return (id) => ps.find((p) => p.id === id)?.nome || nome(id); };
export const girasLista = () => Object.values(estado.giras);
export const giraAtual = () => estado.giras[prefs.data] || giraVazia(prefs.data);

// desde: a lista é só das giras dessa data em diante (a abertura manda os últimos 12 meses); as mais antigas que o app
// já tem continuam. Sem desde: é a lista inteira (GET /api/giras).
export function definirGiras(lista, desde = null) {
  const novo = {};
  if (desde) Object.values(estado.giras).forEach((g) => { if (g.data < desde) novo[g.data] = g; });
  // Na visão da corrente, a escala ainda não publicada fica escondida, como o servidor faz para a corrente.
  const visaoCorrente = estado.me?.papel === 'root' ? visaoAtiva() === 'cpj' : estado.me?.papel === 'corrente';
  // Retrato das encerradas vem compacto: completa com o cadastro que chegou junto (estado.pessoas).
  lista.map((g) => expandirRetrato(estado.pessoas, g))
    .forEach((g) => { novo[g.data] = visaoCorrente && !g.publicada ? { ...g, pares: [], passes: [] } : g; });
  // Não sobrescreve giras com edição ainda não enviada.
  Object.keys(pendente).forEach((d) => { if (estado.giras[d]) novo[d] = estado.giras[d]; });
  estado.giras = novo;
}

export async function carregarTudo() {
  ultimaAtualizacao = Date.now();   // o foco logo depois da abertura não busca tudo de novo
  const vis = visitasPendentes();
  // parcial=1: as giras vêm dos últimos 12 meses e, na volta ao app, só a parte que mudou (giras ou o resto).
  const r = await api('GET', '/auth/inicio?parcial=1' + (vis.length ? '&visitas=' + vis.join(',') : ''));
  visitasEnviadas(vis);
  const { me } = r;
  definirConfig(r.config);
  estado.me = me;
  // Relatos e atrasos são de quem está logado: vêm junto na abertura; o que não vier, a aba Geral busca pela rota própria.
  estado.conduta = r.conduta ?? null;
  estado.atrasos = r.atrasos ?? null;
  if (!estado.verComo) estado.visaoRoot = 'root';
  if (me.grupo === 'alunos') {
    estado.eventos = r.eventos;
    estado.pessoas = [];
    estado.giras = {};
    estado.minhaCurimba = r.minhaCurimba?.aulas ? r.minhaCurimba : null;   // aluno da curimba: as próprias aulas
    estado.curimba = null;
    estado.oracoes = r.oracoes || [];
    estado.alunos = null;
    estado.versaoDados = r.versao || '';
    prefs.tab = 'gira';
    prefs.data = hoje();
    estado.pronto = true;
    avisar();
    return;
  }
  estado.oracoes = r.oracoes || [];
  estado.eventos = r.eventos || [];
  estado.minhaCurimba = r.minhaCurimba?.aulas ? r.minhaCurimba : null;
  estado.pessoas = r.pessoas;
  estado.entidadesApelidos = r.entidadesApelidos || [];
  definirApelidosEntidade(estado.entidadesApelidos);
  estado.giras = {};
  estado.girasCompletas = !r.girasDesde;
  definirGiras(r.giras, r.girasDesde);
  estado.versaoDados = r.versao || '';   // ao voltar ao app, sem mudança desde esta versão, nada é baixado de novo
  estado.pronto = true;
  if (prefs.tab === 'usuarios' && !pode('usuarios:gerenciar')) prefs.tab = 'gira';
  // Abre sempre na próxima gira (ou na mais recente).
  {
    const datas = Object.keys(estado.giras).sort();
    prefs.data = datas.find((d) => d >= hoje()) || datas[datas.length - 1] || hoje();
  }
  avisar();
}

// Listas das abas que dependem de quem está logado: trocar de pessoa busca de novo.
function limparListasDaPessoa() {
  Object.assign(estado, { oferendas: null, oferendasAnteriores: false, iemanja: null, ervas: null, guias: null, amaci: null, amaciExtra: null, amaciPres: undefined, amaciVou: null, asaas: null, festa: null, pedidos: null, transparencia: null, reformas: null, perfil: null,
    anamnese: null, fotosPessoa: {}, curimba: null, minhaCurimba: null, videos: null, fotos: null, conduta: null, atrasos: null, usuarios: null, bloqueados: null,
    perfisCfg: null, senhas: null, eventosTipos: null, stPerfis: null, ervasHist: null, img: null, confirm: null,
    cvGeral: null, galeria: null, diario: null, ebook: null });
  esquecerVitrine();
}

// Root vendo o app como uma pessoa do cadastro, com os dados reais dela (só leitura; o servidor recusa gravações).
// '' volta para a visão genérica (o app como root, simulando só o que a visão mostra).
export async function verComoPessoa(chave) {
  if (!ehRootReal()) return;
  const visao = estado.visaoRoot;
  limparListasDaPessoa();
  if (chave) {
    estado.meRoot ||= estado.me;
    estado.verComo = chave;
    definirVerComo(chave);
  } else {
    estado.verComo = '';
    definirVerComo('');
    if (estado.meRoot) estado.me = estado.meRoot;
    estado.meRoot = null;
  }
  try {
    await carregarTudo();
  } catch (e) {
    toast(e.message);
    if (chave) { await verComoPessoa(''); return; }
  }
  if (!chave && visao !== 'root') await mudarVisaoRoot(visao);
}

// Quem pode ser escolhido em cada visão: CPJ (corrente, menos a curimba), Curimba e Alunos — sempre lido como root.
async function prepararListaVerComo() {
  const pessoas = (estado.pessoas || []).filter((p) => !p.saida).map((p) => ({ chave: 'p:' + p.id, nome: p.nome, funcao: p.funcao }));
  let alunos = [], consulentes = [];
  try {
    const r = await api('GET', '/pessoas?lista=alunos');
    // O ex-aluno entra no app como os alunos; só o bloqueado fica fora da lista.
    alunos = [...r.alunos.map((a) => ({ chave: 'a:' + a.id, nome: a.nome })),
      ...(r.exAlunos || []).filter((a) => !a.bloqueado).map((a) => ({ chave: 'a:' + a.id, nome: `${a.nome} (ex-aluno)` }))];
    consulentes = (r.cadastros?.consulentes || []).map((a) => ({ chave: 'a:' + a.id, nome: a.nome }));
  } catch { /* sem a lista */ }
  const ordem = (l) => l.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  estado.vcLista = { pessoas: ordem(pessoas), alunos: ordem(alunos), consulentes: ordem(consulentes) };
}

// Root pode alternar a apresentação; o backend continua reconhecendo o usuário como root.
export async function mudarVisaoRoot(visao) {
  if (!ehRootReal()) return;
  if (!['root', 'cpj', 'alunos', 'consulentes', 'curimba'].includes(visao)) return;
  // Saindo de "ver como": volta a ser o root antes de trocar a visão.
  if (estado.verComo) {
    estado.visaoRoot = visao;
    await verComoPessoa('');   // já refaz a visão escolhida
    return;
  }
  if (visao !== 'root') await prepararListaVerComo();
  if (visao === 'cpj' || visao === 'curimba') {
    let abas = PERFIS_PADRAO.find((p) => p.chave === 'corrente').abas;
    try { abas = (await api('GET', '/usuarios?lista=perfis')).find((p) => p.chave === 'corrente')?.abas || abas; } catch { /* usa o padrão */ }
    estado.permCorrente = permissoesDe('corrente', abas);
  }
  if (visao === 'consulentes') {
    let abas = PERFIS_PADRAO.find((p) => p.chave === 'consulente').abas;
    try { abas = (await api('GET', '/usuarios?lista=perfis')).find((p) => p.chave === 'consulente')?.abas || abas; } catch { /* usa o padrão */ }
    estado.permConsulente = permissoesConsulente(abas);
  }
  estado.visaoRoot = visao;
  estado.confirm = null;
  try {
    const giras = await api('GET', '/giras');
    definirGiras(giras);
    estado.girasCompletas = true;
  } catch (e) { toast(e.message); }
  if ((visao === 'alunos' || visao === 'consulentes') && estado.alunos === null) await carregarAlunos();
  if (visao === 'curimba') estado.minhaCurimba = null;
  avisar();
}

// Busca o que outras pessoas mudaram (ao voltar para a aba do app).
// No máximo a cada 5 min: o Neon desliga 5 min depois do último pedido, e cada volta ao app (no celular, trocar de
// app o tempo todo) o acordava de novo.
const INTERVALO_ATUALIZAR = 5 * 60 * 1000;
let ultimaAtualizacao = 0;
export async function atualizarDoServidor() {
  if (!estado.pronto || estado.salvando || Object.keys(pendente).length) return;
  if (Date.now() - ultimaAtualizacao < INTERVALO_ATUALIZAR) return;
  ultimaAtualizacao = Date.now();
  try {
    // A versão que o app já tem: sem mudança no servidor, a resposta é só { semMudanca } e as listas ficam como estão.
    // Uma gravação feita daqui também muda a versão: na volta seguinte, baixa tudo uma vez.
    const versao = estado.versaoDados || '';
    const vis = visitasPendentes();
    const r = await api('GET', '/auth/inicio?atualizar=1&parcial=1' + (versao ? '&versao=' + encodeURIComponent(versao) : '')
      + (vis.length ? '&visitas=' + vis.join(',') : ''));
    visitasEnviadas(vis);
    if (r.semMudanca) { await atualizarAbaAberta(); return; }
    if (r.versao) estado.versaoDados = r.versao;
    // Aluno: eventos, orações, aulas da curimba e config (antes a volta só trazia a lista de alunos, que ele não usa).
    if (estado.me?.grupo === 'alunos') {
      if (r.config) definirConfig(r.config);
      estado.eventos = r.eventos || estado.eventos;
      estado.oracoes = r.oracoes || estado.oracoes;
      if (r.minhaCurimba !== undefined) estado.minhaCurimba = r.minhaCurimba?.aulas ? r.minhaCurimba : null;
      await atualizarAbaAberta();
      return;
    }
    if (r.config) definirConfig(r.config);
    // Só vem o que mudou (giras, o resto ou os dois); lista que falhou no servidor também não vem: fica a que já está.
    const minhaCurimba = r.minhaCurimba === undefined ? estado.minhaCurimba : r.minhaCurimba;
    estado.oracoes = r.oracoes || estado.oracoes;
    if (r.pessoas) estado.pessoas = r.pessoas;
    estado.eventos = r.eventos || estado.eventos;
    estado.minhaCurimba = minhaCurimba?.aulas ? minhaCurimba : null;
    estado.entidadesApelidos = r.entidadesApelidos || estado.entidadesApelidos;
    definirApelidosEntidade(estado.entidadesApelidos);
    if (r.giras) definirGiras(r.giras, r.girasDesde);
    await atualizarAbaAberta();
  } catch { /* silencioso: tenta de novo na próxima vez */ }
}

// O que não entra na versão dos dados (oferendas, Iemanjá): só quando a aba Oferendas está aberta.
// Relatos, atrasos e ervas (blocos de Geral e Gira) e os compromissos das oferendas nessas abas não são buscados
// na volta ao app: eram 2 a 3 pedidos a mais a cada volta, quase sempre sem mudança. Vêm de novo ao abrir o app.
async function atualizarAbaAberta() {
  if (prefs.tab !== 'oferendas') return;
  // Pega o que o admin publicou ou o que outros doaram (se não houver doação minha a enviar).
  const [oferendas, iemanja] = await Promise.all([
    estado.oferendas !== null && !Object.values(timersDoacao).some(Boolean) ? api('GET', rotaOferendas()).catch(() => estado.oferendas) : estado.oferendas,
    estado.iemanja !== null ? api('GET', '/oferendas?lista=iemanja').catch(() => estado.iemanja) : estado.iemanja,
  ]);
  estado.oferendas = oferendas && juntarOferendas(oferendas);
  estado.iemanja = iemanja;
  avisar();
}

