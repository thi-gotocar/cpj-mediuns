// Estado e chamadas das abas Transparência, Diário e Oráculo. O estado.js reexporta.

import { emDemo } from './auth.js';
import { estado, avisar, visaoAtiva, pode, pedirNaGeral, ehConsulente } from './estado.js';
import { api } from './api.js';
import { moduloLigado } from '/shared/config.js';
import { toast } from './util.js';

// ---------- Painel da Transparência ----------
// Quem edita sempre vê; quem tem Ver no perfil também; a corrente (não alunos nem curimba), quando está visível.
// ---------- aba Diário ----------
// O root sempre; os outros (corrente e alunos), quando o root liga Visível para todos. É pessoal: no Ver como aparece
// fechado (o servidor manda privado, sem os dias); o acesso da curimba (sem pessoa) não tem.
// Aba Pessoas (e o bloco Pessoas do Perfil, que segue a mesma regra): quem vê a corrente ou os alunos, fora das visões
// Alunos. O que dá para editar lá dentro continua pelas permissões de cada ação (e o servidor confere).
export const vePessoas = () => (pode('pessoas:ver') || pode('alunos:ver')) && visaoAtiva() !== 'alunos';

export const veDiario = () => moduloLigado('diario') && !estado.me?.aguardando && estado.me?.grupo !== 'curimba'
  && (pode('usuarios:gerenciar') || !!estado.me?.diarioPublicada);

export async function carregarDiario() {
  try { estado.diario = await api('GET', '/pessoas?lista=diario'); } catch (e) { estado.diario = { erro: e.message }; }
  avisar();
}

// Grava o dia inteiro (o servidor limpa e devolve o que ficou). Falhou: o dia volta ao que estava.
// Toques seguidos no mesmo dia: as gravações vão em fila (o servidor recebe na ordem dos toques) e só a resposta da
// última é aplicada. Sem isso, a resposta de um toque antigo chegava depois de um toque novo e a tela voltava atrás, e
// o toque seguinte partia desse estado velho.
const filaDiario = {};   // conta|data → { ultima: número do último toque, promessa: a gravação em curso, ok: o último estado salvo }

export async function salvarDiaDiario(data, dados) {
  const D = estado.diario;
  if (!D?.dias) return false;
  const F = (filaDiario[`${estado.me?.id}|${data}`] ||= { ultima: 0, promessa: Promise.resolve(), ok: D.dias.find((x) => x.data === data) });
  const meu = ++F.ultima;
  const trocar = (dia) => { const L = estado.diario?.dias; if (!L) return; estado.diario.dias = [...L.filter((x) => x.data !== data), ...(dia && Object.keys(dia.dados || {}).length ? [dia] : [])].sort((a, b) => a.data.localeCompare(b.data)); };
  trocar({ data, dados });
  avisar();
  estado.salvando++;
  const gravar = F.promessa.then(() => api('POST', '/pessoas', { acao: 'diario', op: 'salvar', data, dados }));
  F.promessa = gravar.catch(() => {});
  try {
    const r = await gravar;
    F.ok = r;
    if (meu === F.ultima) trocar(r);   // um toque mais novo já está na tela: a resposta dele é que vale
    return true;
  } catch (e) {
    // Deu erro: volta para o último estado que o servidor confirmou (se nenhum toque mais novo veio depois).
    if (meu === F.ultima) trocar(F.ok);
    toast(e.message);
    return false;
  } finally {
    estado.salvando--;
    avisar();
  }
}

// Galeria de fotos (aba Geral): corrente (curimba também), alunos com turma (os de curimba também) e o root (o servidor confere de novo, em api/_lib/galeria.js).
// No "Ver como", o servidor manda as fotos sem as curtidas da pessoa.
export const veGaleria = () => {
  const me = estado.me;
  if (!me || !moduloLigado('galeria') || me.aguardando || me.grupoOferenda || ehConsulente()) return false;
  // Root nas visões CPJ, Alunos e Curimba: vê como esse público vê (o servidor responde pelo próprio root).
  if (me.papel === 'root') return true;
  return pode('usuarios:gerenciar') || me.grupo === 'alunos' || !!me.pessoaId;
};

// Vai junto com os outros blocos da Geral (pedirNaGeral). Sem permissão: { fotos: null } e o bloco não aparece.
let galeriaBuscando = false;

export async function carregarGaleria() {
  if (galeriaBuscando) return;
  galeriaBuscando = true;
  try { estado.galeria = await pedirNaGeral('galeria'); } catch { estado.galeria = { fotos: null }; } finally { galeriaBuscando = false; }
  avisar();
}

// op = fotoEnviar | fotoExcluir | fotoCurtir; o servidor devolve a galeria inteira.
export async function acaoGaleria(op, dados = {}) {
  try {
    estado.galeria = await api('POST', '/pessoas', { acao: 'galeria', op, ...dados });
    return true;
  } catch (e) { toast(e.message); return false; } finally { avisar(); }
}

export async function publicarDiario(publicada) {
  try {
    estado.diario = await api('POST', '/pessoas', { acao: 'diario', op: 'publicar', publicada });
    estado.me = { ...estado.me, diarioPublicada: !!estado.diario.publicada };
    avisar();
    return true;
  } catch (e) { toast(e.message); avisar(); return false; }
}

// Orientador do card Banho: o root liga e desliga para todos.
export async function orientadorDiario(visivel) {
  try {
    estado.diario = await api('POST', '/pessoas', { acao: 'diario', op: 'orientador', visivel });
    avisar();
    return true;
  } catch (e) { toast(e.message); avisar(); return false; }
}

// Carta do dia (Diário, dia de gira): o root liga e desliga para todos.
export async function publicarCartas(publicada) {
  try {
    estado.diario = await api('POST', '/pessoas', { acao: 'diario', op: 'cartas', publicada });
    avisar();
    return true;
  } catch (e) { toast(e.message); avisar(); return false; }
}

// Sino de Exu e Pomba Gira (Diário, hoje): o root liga e desliga para todos.
export async function publicarSino(publicada) {
  try {
    estado.diario = await api('POST', '/pessoas', { acao: 'diario', op: 'sino', publicada });
    avisar();
    return true;
  } catch (e) { toast(e.message); avisar(); return false; }
}

// Gratidão 21 dias (sub-aba do Diário): o root liga e desliga para todos.
export async function publicarGratidao(publicada) {
  try {
    estado.diario = await api('POST', '/pessoas', { acao: 'diario', op: 'gratidao', publicada });
    avisar();
    return true;
  } catch (e) { toast(e.message); avisar(); return false; }
}

// Cadastro de treinos (só o root): grava o cadastro inteiro; o servidor recusa se ele mudou em outro aparelho.
export async function salvarCatalogoTreinos({ rev, ...dados }) {
  try {
    const { catalogo } = await api('POST', '/pessoas', { acao: 'diario', op: 'catalogo', rev, dados });
    if (estado.diario) estado.diario.catalogo = catalogo;
    avisar();
    return true;
  } catch (e) { toast(e.message); avisar(); return false; }
}

// Treinos: pedido (pedirTreino, fecharPedido, atenderPedido, avisoTreino) e competições (entrarDisputa, criarDisputa, publicarDisputa, excluirDisputa, desafios).
// A resposta traz só o que mudou.
export async function acaoTreinos(op, dados) {
  if (emDemo()) { toast('Modo demonstração: nada é enviado.'); return false; }
  try {
    const r = await api('POST', '/pessoas', { acao: 'diario', op, ...dados });
    // Objeto novo: uma busca por trás que saiu antes não volta o pedido ao que era (estadoGeral.js buscarPorTras).
    const { pedido = estado.diario?.pedido, pedidos = estado.diario?.pedidos, disputas = estado.diario?.disputas, desafios = estado.diario?.desafios } = r;
    // O root também pode ser quem pediu.
    if (estado.diario) estado.diario = { ...estado.diario, pedido: r.pedidos?.find((x) => x.id === pedido?.id) || pedido, ...(pedidos ? { pedidos } : {}), ...(disputas ? { disputas } : {}), ...(desafios === undefined ? {} : { desafios }) };
    avisar();
    return true;
  } catch (e) { toast(e.message); avisar(); return false; }
}

// Fotos dos desafios: ficam só na tela que abriu, nunca no estado nem no aparelho; o placar, que muda com elas, entra no estado. Falhou: null.
export async function fotosDesafio(op, dados) {
  if (emDemo()) { toast('Modo demonstração: as fotos não funcionam.'); return null; }
  try {
    const r = await api('POST', '/pessoas', { acao: 'diario', op, ...dados });
    if (r.disputas && estado.diario) estado.diario = { ...estado.diario, disputas: r.disputas };
    return r;
  } catch (e) { toast(e.message); return null; }
}

// Treinos (sub-aba do Diário): o root liga e desliga para todos.
export async function publicarTreinos(publicada) {
  try {
    estado.diario = await api('POST', '/pessoas', { acao: 'diario', op: 'treinos', publicada });
    avisar();
    return true;
  } catch (e) { toast(e.message); avisar(); return false; }
}

// Põe ou tira alguém de quem vê os Treinos com o interruptor desligado (só o root). chave: 'p:<id>' ou 'a:<id>'.
export async function testadorTreinos(chave, incluir) {
  try {
    estado.diario = await api('POST', '/pessoas', { acao: 'diario', op: 'testador', chave, incluir });
    avisar();
    return true;
  } catch (e) { toast(e.message); avisar(); return false; }
}

export const veTransparencia = () => moduloLigado('transparencia') && !estado.me?.grupo && (pode('transparencia:ver') || pode('transparencia:editar') || !!estado.me?.transparenciaPublicada);

export async function carregarTransparencia(mes = '', atualizar = false) {
  const q = new URLSearchParams({ lista: 'transparencia', ...(mes ? { mes } : {}), ...(atualizar ? { atualizar: '1' } : {}) });
  try { estado.transparencia = await api('GET', '/giras?' + q); } catch (e) { estado.transparencia = { erro: e.message, mes }; }
  avisar();
}

export async function acaoTransparencia(op, dados = {}) {
  try {
    estado.transparencia = await api('POST', '/giras', { acao: 'transparencia', op, mes: estado.transparencia?.mes, ...dados });
    if (op === 'publicar') estado.me = { ...estado.me, transparenciaPublicada: !!estado.transparencia.publicada };
    avisar();
    return true;
  } catch (e) {
    toast(e.message);
    avisar();
    return false;
  }
}

// ---------- aba Oráculo (agenda de consultas com o Oráculo de Maria Mulambo) ----------
// Quem tem o Oráculo no perfil (Ver ou Editar) sempre vê; os outros, quando está Visível para todos. Fora da curimba.
export const veOraculo = () => moduloLigado('oraculo') && estado.me?.grupo !== 'curimba'
  && (pode('oraculo:ver') || pode('oraculo:gerenciar') || !!estado.me?.oraculoPublicado);

// Sub-aba Admin do Oráculo: quem tem o Oráculo no perfil (Ver ou Editar; o root sempre).
export const veOraculoAdmin = () => estado.me?.grupo !== 'curimba' && (pode('oraculo:ver') || pode('oraculo:gerenciar'));

// Sub-aba WhatsApp do Oráculo: só o admin root.
export const veOraculoWhats = () => moduloLigado('oraculo') && pode('usuarios:gerenciar');

// conferir: a tela esperando o pagamento vê se o link já foi pago (o servidor pergunta ao ASAAS no máximo a cada 2 min); 'agora': pergunta já.
export async function carregarOraculo(conferir = false) {
  try { estado.oraculo = await api('GET', '/oferendas?lista=oraculo' + (conferir ? '&conferir=' + (conferir === 'agora' ? 'agora' : 1) : '')); } catch (e) {
    if (!conferir) estado.oraculo = estado.oraculo?.config ? estado.oraculo : { erro: e.message };
  }
  avisar();
}

// Devolve a resposta (ou null, com o erro no toast).
export async function acaoOraculo(op, dados = {}) {
  try {
    const r = await api('POST', '/oferendas', { acao: 'oraculo', op, ...dados });
    if (r?.config) { estado.oraculo = r; estado.me = { ...estado.me, oraculoPublicado: !!r.publicado }; }
    return r;
  } catch (e) { toast(e.message); return null; } finally { avisar(); }
}
