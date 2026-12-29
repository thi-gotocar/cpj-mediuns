// Estado e chamadas do Admin root: usuários e perfis, backup, ASAAS e WhatsApp. O estado.js reexporta.

import { estado, avisar, girasLista, carregarTudo, pedirNaGeral } from './estado.js';
import { api } from './api.js';
import { definirConfig } from '/shared/config.js';
import { toast } from './util.js';

// ---------- usuários (admin) ----------
export async function carregarUsuarios() {
  try {
    const r = await api('GET', '/usuarios?lista=tudo');   // usuários, perfis e senhas numa chamada só
    Object.assign(estado, { usuarios: r.usuarios, perfisCfg: r.perfis, senhas: r.senhas });
  } catch (e) { toast(e.message); Object.assign(estado, { usuarios: estado.usuarios || [], perfisCfg: estado.perfisCfg || [], senhas: estado.senhas || [] }); }
  avisar();
}

// Perfis (acao 'perfil' / 'excluirPerfil') e senha da corrente (acao 'pin').
export async function acaoUsuarios(acao, dados = {}) {
  try {
    const r = await api('POST', '/usuarios', { acao, ...dados });
    if (acao === 'pin') estado.senhas = r; else if (acao !== 'pinAluno') estado.perfisCfg = r;
    avisar();
    return true;
  } catch (e) { toast(e.message); avisar(); return false; }
}

// Recado para a corrente (topo da aba Gira, todos os dias); a resposta é a config da casa inteira.
export async function salvarRecadoCorrente(recado) {
  try {
    definirConfig(await api('POST', '/giras', { acao: 'recadoCorrente', recado }));
    avisar();
    return true;
  } catch (e) { toast(e.message); return false; }
}

// Regras da casa (Admin root): o dia da semana das giras; a resposta é a config da casa inteira.
export async function salvarDiaGira(dia) {
  try {
    definirConfig(await api('POST', '/giras', { acao: 'diaGira', dia }));
    avisar();
    return true;
  } catch (e) { toast(e.message); return false; }
}

export async function salvarConfigCasa(dados) {
  try {
    definirConfig(await api('POST', '/usuarios', { acao: 'config', config: dados }));
    avisar();
    return true;
  } catch (e) { toast(e.message); return false; }
}

// Identidade da casa (Admin root): { acao: 'casa', casa } ou { acao: 'casaLogo', logo }.
export async function salvarCasa(corpo) {
  try {
    definirConfig(await api('POST', '/usuarios', corpo));
    avisar();
    return true;
  } catch (e) { toast(e.message); return false; }
}

// Regras da casa (Admin root): Suporte mínimo, 2º cambone e turmas da limpeza.
export async function salvarRegrasCasa(regras) {
  try {
    definirConfig(await api('POST', '/usuarios', { acao: 'regras', regras }));
    avisar();
    return true;
  } catch (e) { toast(e.message); return false; }
}

// ---------- backup ----------
export function montarBackup() {
  return {
    app: 'sort-mediuns',
    versao: 2,
    exportado: new Date().toISOString(),
    pessoas: Object.fromEntries(estado.pessoas.map((p) => [p.id, { nome: p.nome, funcao: p.funcao, experiente: !!p.experiente, linhas: p.linhas || [], limpeza: p.limpeza || null, entrada: p.entrada || null, saida: p.saida || null }])),
    giras: Object.fromEntries(girasLista().map((g) => [g.data, { data: g.data, entidade: g.entidade, entidadeNome: g.entidadeNome || '', titulo: g.titulo || '', encerrada: !!g.encerrada, atendimentos: g.atendimentos || null, limpeza: g.limpeza || null, orixa: g.orixa || '', pendentePadrao: !!g.pendentePadrao, papeis: g.papeis || {}, presenca: g.presenca, pares: g.pares, passes: g.passes }])),
  };
}

export async function importarBackup(obj) {
  const r = await api('POST', '/giras', { ...obj, acao: 'importar' });
  await carregarTudo();
  return r;
}

// ---------- ASAAS (só o root) ----------
export async function carregarAsaas() {
  try { estado.asaas = await api('GET', '/oferendas?lista=asaas'); } catch (e) { estado.asaas = estado.asaas && !estado.asaas.erro ? estado.asaas : { erro: e.message }; }
  avisar();
}

// Cobranças do app (Financeiro) de um mês: só elas são lidas; o resto da aba fica como está. Vale o último mês pedido.
export async function carregarCobrancasMes(mes) {
  if (!estado.asaas || estado.asaas.erro) return;
  estado.asaas.lendoMes = mes;
  avisar();
  let r = null;
  try { r = await api('GET', '/oferendas?lista=asaas&mes=' + mes); } catch (e) { toast(e.message); }
  if (estado.asaas?.lendoMes !== mes) return;
  Object.assign(estado.asaas, r, { lendoMes: null });
  avisar();
}

// Festa de Iemanjá (sub-aba Iemanjá): a leitura do ASAAS é feita em pedaços. Para o admin, enquanto não
// vier completo (e sem erro), pede de novo, até 15 vezes seguidas; o que já foi lido aparece no meio do caminho.
// forcar (Atualizar do admin): lê o ASAAS na hora, sem esperar a leitura guardada vencer (10 min).
// A tela não apaga enquanto lê: na primeira abertura vem o guardado (?guardado=1, sem ASAAS) e, se estiver vencido, ele fica na
// tela com atualizando: true até chegar a leitura nova; se ela falhar, fica com falhou: <motivo>.
// Quem não é admin pede uma vez só: o servidor devolve a leitura guardada ou faz uma leitura curta.
// geral: pedido da aba Geral (com o bloco fora da Geral, o servidor não lê nada e responde soGeral).
let vezFesta = 0;

export async function carregarFesta(forcar = false, geral = false) {
  // Aba Geral: um pedido só, junto com os outros blocos da Geral (o servidor não lê o ASAAS por aqui).
  if (geral) {
    try { estado.festa = await pedirNaGeral('festa'); } catch (e) { estado.festa = { erro: e.message }; }
    avisar();
    return;
  }
  const vez = ++vezFesta;
  // Outra leitura começou, ou o app zerou a festa (troca de visão, Salvar): esta não escreve mais nada.
  const velhaVez = () => vez !== vezFesta || estado.festa === null;
  const pedir = async (extra) => {
    try { return await api('GET', '/oferendas?lista=festaIemanja' + extra); } catch (e) { return { erro: e.message }; }
  };
  if (!forcar && !estado.festa?.pessoas) {
    const g = await pedir('&guardado=1');
    if (velhaVez()) return;
    if (g.erro || g.desligado || !g.velha) { estado.festa = g; avisar(); return; }
    // Nunca lido: sem nada para mostrar (todos apareceriam como devendo).
    if (g.atualizadoEm) { estado.festa = { ...g, velha: false, atualizando: true }; avisar(); }
  }
  for (let i = 0; i < 15; i++) {
    const r = await pedir(forcar && i === 0 ? '&atualizar=1' : '');
    if (velhaVez()) return;
    if (r.erro) {
      estado.festa = estado.festa?.pessoas ? { ...estado.festa, velha: false, atualizando: false, falhou: r.erro } : r;
      avisar();
      return;
    }
    const fim = !r.admin || r.desligado || r.completo || r.parou || i === 14;
    estado.festa = { ...r, velha: false, atualizando: !fim };
    avisar();
    if (fim) return;
  }
}

// Interruptor, período e descrições da Festa de Iemanjá (ASAAS → Editar); depois lê de novo. → resposta, ou null se falhou.
export async function salvarFesta(dados) {
  try {
    const r = await api('POST', '/oferendas', { acao: 'festaIemanja', ...dados });
    estado.festa = null;
    avisar();
    return r;
  } catch (e) { toast(e.message); return null; }
}

// Buscar (aba Financeiro): não guarda no estado; a tela guarda o resultado. chave: a pessoa escolhida (busca por nome).
export async function buscarAsaas({ tipo, q, conta, de, ate, chave }) {
  const periodo = de && ate ? `&de=${encodeURIComponent(de)}&ate=${encodeURIComponent(ate)}` : '';
  return api('GET', `/oferendas?lista=asaasbusca&tipo=${encodeURIComponent(tipo)}&q=${encodeURIComponent(q || '')}&conta=${encodeURIComponent(conta)}${periodo}${chave ? '&chave=' + encodeURIComponent(chave) : ''}`);
}

// Pessoas do cadastro por grupo, para a busca por nome: [{ nome, pessoas: [{ chave, nome }] }].
export async function pessoasAsaas() {
  return (await api('GET', '/oferendas?lista=asaaspessoas')).grupos;
}

// Webhooks recebidos (Financeiro): sem dia, { dias: [{ conta, dia, total }] }; com dia, { eventos }. A tela guarda o resultado.
export const webhooksAsaas = ({ conta = '', dia = '' } = {}) => api('GET', `/oferendas?lista=asaaswebhooks${dia ? `&dia=${dia}&conta=${conta}` : ''}`);

// Links do ASAAS (Financeiro): os links; ver 'cobrancas', as dos últimos 30 dias; ver 'nomes' (conta e ids), quem é cada cliente
// (api/_lib/asaas.js, linksAsaas). A tela guarda o resultado.
export const linksAsaas = ({ ver = '', conta = '', ids = [] } = {}) => api('GET', `/oferendas?lista=asaaslinks${ver ? '&ver=' + ver : ''}${conta ? `&conta=${conta}&ids=${ids.map(encodeURIComponent).join(',')}` : ''}`);

// Assinaturas (sub-aba do Financeiro): as turmas; com turma, os alunos dela. acaoAssinaturas: conferir e gerar, poucos alunos
// por pedido (api/_lib/assinaturas.js). A tela guarda o resultado.
export const lerAssinaturas = (turma = '') => api('GET', `/oferendas?lista=assinaturas${turma ? '&turma=' + turma : ''}`);
export const acaoAssinaturas = (op, dados) => api('POST', '/oferendas', { acao: 'assinaturas', op, ...dados });

// Avisos do ASAAS (sub-aba do Financeiro): sem conta, as contas ligadas; com conta, uma página de clientes. acaoAvisosAsaas:
// conferir e desligar, poucos clientes por pedido (api/_lib/avisosAsaas.js). A tela guarda o resultado.
export const lerAvisosAsaas = (conta = '', inicio = 0, grupo = '') => api('GET', `/oferendas?lista=asaaswhatsapp${conta ? `&conta=${conta}&inicio=${inicio}${grupo ? '&grupo=' + encodeURIComponent(grupo) : ''}` : ''}`);
export const acaoAvisosAsaas = (op, dados) => api('POST', '/oferendas', { acao: 'asaaswhatsapp', op, ...dados });

// Convite para o grupo: quem pagou. copia: só a lista guardada, na hora; tudo: relê desde a data inicial (api/_lib/asaas.js, convitePagos).
export const buscarConvite = ({ copia, tudo } = {}) => api('GET', `/oferendas?lista=grupopagos${copia ? '&copia=1' : ''}${tudo ? '&tudo=1' : ''}`);

// Convite para o grupo (Financeiro): marca ou desmarca a cobrança ('A:pay_x') como link enviado; aparece quando o servidor grava.
export async function marcarConvite(chave, enviado) {
  try {
    const { em } = await api('POST', '/oferendas', { acao: 'asaas', op: 'convite', conta: chave.slice(0, 1), id: chave.slice(2), enviado });
    const E = estado.asaas?.grupo?.enviados;
    if (E) { if (em) E[chave] = em; else delete E[chave]; }
  } catch (e) { toast('Não deu para gravar a marca: ' + e.message); }
  avisar();
}

export async function acaoAsaas(op, dados = {}) {
  try {
    estado.asaas = await api('POST', '/oferendas', { acao: 'asaas', op, mesCobrancas: estado.asaas?.lendoMes || estado.asaas?.mes, ...dados });
    avisar();
    return true;
  } catch (e) {
    toast(e.message);
    avisar();
    return false;
  }
}

// ---------- WhatsApp (Meta), bloco do Admin root ----------
// estado.whatsapp: { casa, config, temToken, tokenFim, temAppSecret, segredosOk, cronOk, asaas, painel } (undefined = não carregou).
export async function carregarWhatsapp() {
  try { estado.whatsapp = await api('GET', '/usuarios?lista=whatsapp'); } catch (e) { toast(e.message); estado.whatsapp ||= { erro: e.message }; }
  avisar();
}

// Sub-aba WhatsApp do Oráculo: a mesma conta, com as mensagens só do Oráculo no painel (estado.oraculoWhats).
export async function carregarOraculoWhats() {
  try { estado.oraculoWhats = await api('GET', '/usuarios?lista=whatsapp&origem=oraculo'); } catch (e) { toast(e.message); estado.oraculoWhats = { erro: e.message }; }
  avisar();
}
export async function acaoOraculoWhats(op, dados = {}) {
  try {
    const r = await api('POST', '/usuarios', { acao: 'whatsapp', origem: 'oraculo', op, ...dados });
    estado.oraculoWhats = r;
    estado.whatsapp = undefined;   // o bloco do Admin root busca de novo
    return r;
  } catch (e) { toast(e.message); return null; } finally { avisar(); }
}

// op 'salvar' | 'teste' | 'reenviar'. A resposta é o bloco inteiro (com { teste } ou { reenviadas }). Erro: null.
export async function acaoWhatsapp(op, dados = {}) {
  try {
    const r = await api('POST', '/usuarios', { acao: 'whatsapp', op, ...dados });
    estado.whatsapp = r;
    avisar();
    return r;
  } catch (e) { toast(e.message); avisar(); return null; }
}
