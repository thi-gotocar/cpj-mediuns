// Aba Diário: o registro pessoal de cada dia (regras e campos em shared/diario.js). Cada pessoa lê e grava só o
// próprio diário, pela chave da sessão; nem o root lê o dos outros (no "Ver como", a aba aparece com privado: true e
// sem os dias, para a tela mostrar o quadro desfocado). Só o root vê a aba
// até ligar "Visível para todos". Acesso da curimba (login do grupo, sem pessoa) não tem diário.
//
//   GET  /api/pessoas?lista=diario  → { publicada, orientador, gratidao, cartas, sino, treinos, catalogo, testadores, pedido, pedidos, push, disputas, root, dias: [{ data, dados }] }
//   POST /api/pessoas { acao: 'diario', op: 'salvar', data, dados }  → { data, dados }  (dados limpos; {} apaga o dia)
//                     { acao: 'diario', op: 'publicar', publicada }    (só o root) → o mesmo do GET
//                     { acao: 'diario', op: 'orientador', visivel }    (só o root) → o mesmo do GET
//                     { acao: 'diario', op: 'gratidao', publicada }    (só o root) → o mesmo do GET
//                     { acao: 'diario', op: 'cartas', publicada }      (só o root) → o mesmo do GET
//                     { acao: 'diario', op: 'sino', publicada }        (só o root) → o mesmo do GET
//                     { acao: 'diario', op: 'treinos', publicada }     (só o root) → o mesmo do GET
//                     { acao: 'diario', op: 'testador', chave, incluir } (só o root) → o mesmo do GET
//                     { acao: 'diario', op: 'catalogo', rev, dados }   (só o root) → { catalogo }
//                     { acao: 'diario', op: 'pedirTreino', dados }     (quem vê os Treinos) → { pedido }
//                     { acao: 'diario', op: 'fecharPedido', id, fim }  (a própria pessoa; fim: cancelar, usou ou dispensou) → { pedido }
//                     { acao: 'diario', op: 'atenderPedido', id, resposta? } (só o root; sem resposta: em andamento) → { pedidos }
//                     { acao: 'diario', op: 'avisoTreino', endpoint, adm?, remover? }  aviso no aparelho (adm: só o root)
//                     { acao: 'diario', op: 'criarDisputa', dados }    (só o root) → { disputas }
//                     { acao: 'diario', op: 'excluirDisputa', id }     (só o root) → { disputas }
//                     { acao: 'diario', op: 'entrarDisputa', id, entrar } (a própria pessoa; entrar false: sai) → { disputas }
// orientador: o Orientador (sugestão de banho no card Banho) aparece para todos; desligado, só o root vê.
// gratidao: a sub-aba Gratidão 21 dias está no ar; desligada, só o root vê, e o salvar de quem não é root mantém as
// gratidões que já estavam gravadas no dia (não dá para escrever nem apagar por fora da tela).
// cartas: a Carta do dia está no ar; desligada, só o root vê. A carta tirada fica só no aparelho da pessoa.
// sino: o Sino de Exu e Pomba Gira está no ar; desligado, só o root vê. A carta fica só no aparelho da pessoa.
// treinos: a sub-aba Treinos está no ar; desligada, só veem o root e os testadores
// (chaves que o root escolheu; a lista só vai para ele), e o salvar dos outros mantém os treinos já gravados, como na Gratidão.
// Para quem não é root, treinos no GET já diz se a pessoa vê.
// catalogo: os exercícios e treinos prontos que o root cadastra (shared/treino.js); vai para quem vê os Treinos.
// pedido: o pedido de treino aberto da própria pessoa; pedidos: os de todos, só para o root (shared/treinoPedido.js). Ficam fora do
// diário: o root lê o que a pessoa escreveu no pedido e mais nada dela.
// disputas: as competições (shared/treinoDisputa.js). O placar, com o nome e o número de quem entrou, só vai para quem participa e para o root.
import { HttpError, validarData, validarId, hojeBR } from './http.js';
import { db } from './db.js';
import { pode } from '../../shared/permissoes.js';
import { chavePessoa } from '../../shared/ervas.js';
import { normalizarDia } from '../../shared/diario.js';
import { catalogoTreinos } from '../../shared/treino.js';
import { faltaNoPedido, pedidoTreino, respostaTreino } from '../../shared/treinoPedido.js';
import { disputaNova, faltaNaDisputa } from '../../shared/treinoDisputa.js';
import { enviarPush, chavePublicaPush, endpointValido } from './push.js';

const CAMPOS_GRATIDAO = ['gratidao', 'gratidaoInicio'];
const CAMPOS_TREINOS = ['fichaTreino', 'treinos', 'medidas', 'corridas', 'saida'];

const ehRoot = (eu) => pode(eu, 'usuarios:gerenciar');

// Quem não é root vê os Treinos se estão no ar ou se foi escolhido para testar.
const veTreinos = (eu, publicada, testadores) => !!publicada || (testadores || []).includes(chavePessoa(eu));

function conferirDiario(eu, publicada) {
  if (eu.grupo && eu.grupo !== 'alunos') throw new HttpError(403, 'Este acesso não tem diário.');
  if (!publicada && !ehRoot(eu)) throw new HttpError(403, 'A aba Diário não está disponível no momento.');
}
const exigirDiario = async (eu) => conferirDiario(eu, await db.rpc('diario_publicada'));
async function exigirTreinos(eu) {
  const [publicada, treinos, testadores] = await db.lote([{ funcao: 'diario_publicada' }, { funcao: 'treinos_publicada' }, { funcao: 'treinos_testadores' }]);
  conferirDiario(eu, publicada);
  if (!ehRoot(eu) && !veTreinos(eu, treinos, testadores)) throw new HttpError(403, 'A sub-aba Treinos não está disponível no momento.');
}

const quemDisputa = (eu) => ({ chave: chavePessoa(eu), adm: ehRoot(eu), hoje: hojeBR() });

// Tudo numa ida só ao banco.
const LEITURAS = ['diario_publicada', 'diario_orientador', 'gratidao_publicada', 'cartas_publicada', 'sino_publicada', 'treinos_publicada', 'treinos_catalogo', 'treinos_testadores'];
export async function diario(eu) {
  const root = ehRoot(eu), chave = chavePessoa(eu);
  const [publicada, orientador, gratidao, cartas, sino, treinos, catalogo, testadores, pedidos, dias, pedido, disputas] = await db.lote([
    ...LEITURAS.map((funcao) => ({ funcao })), { funcao: 'treinos_pedidos', p: { adm: root } },
    ...(eu.verComo ? [] : [{ funcao: 'diario_listar', p: { chave } }, { funcao: 'treinos_pedido_meu', p: { chave } }, { funcao: 'treinos_disputas_ver', p: quemDisputa(eu) }])]);
  conferirDiario(eu, publicada);
  const vt = root ? !!treinos : veTreinos(eu, treinos, testadores);
  return { publicada: !!publicada, orientador: orientador !== false, gratidao: !!gratidao, cartas: !!cartas, sino: !!sino, treinos: vt,
    ...(vt || root ? { catalogo, pedido: pedido || null, push: chavePublicaPush(), disputas: disputas || [] } : {}), ...(root ? { testadores: testadores || [], pedidos } : {}), root, dias: dias || [], ...(eu.verComo ? { privado: true } : {}) };
}

// O aviso no aparelho nunca derruba o que já foi gravado.
const avisarAparelhos = (L) => enviarPush(L).catch((e) => console.error('[treinos] avisar', e?.message || e));

export async function acaoDiario(eu, b) {
  if (b.op === 'publicar') {
    if (!ehRoot(eu)) throw new HttpError(403, 'Só o admin root muda a visibilidade do Diário.');
    if (typeof b.publicada !== 'boolean') throw new HttpError(400, 'Informe se a aba fica visível para todos.');
    await db.rpc('diario_publicar', { publicada: b.publicada });
    return diario(eu);
  }
  if (b.op === 'orientador') {
    if (!ehRoot(eu)) throw new HttpError(403, 'Só o admin root liga ou desliga o Orientador.');
    if (typeof b.visivel !== 'boolean') throw new HttpError(400, 'Informe se o Orientador fica visível.');
    await db.rpc('diario_orientador_mudar', { visivel: b.visivel });
    return diario(eu);
  }
  if (b.op === 'gratidao') {
    if (!ehRoot(eu)) throw new HttpError(403, 'Só o admin root muda a visibilidade da Gratidão 21 dias.');
    if (typeof b.publicada !== 'boolean') throw new HttpError(400, 'Informe se a Gratidão fica visível para todos.');
    await db.rpc('gratidao_publicar', { publicada: b.publicada });
    return diario(eu);
  }
  if (b.op === 'cartas') {
    if (!ehRoot(eu)) throw new HttpError(403, 'Só o admin root muda a visibilidade da Carta do dia.');
    if (typeof b.publicada !== 'boolean') throw new HttpError(400, 'Informe se a Carta do dia fica visível para todos.');
    await db.rpc('cartas_publicar', { publicada: b.publicada });
    return diario(eu);
  }
  if (b.op === 'sino') {
    if (!ehRoot(eu)) throw new HttpError(403, 'Só o admin root muda a visibilidade do Recado sincero.');
    if (typeof b.publicada !== 'boolean') throw new HttpError(400, 'Informe se o Recado sincero fica visível para todos.');
    await db.rpc('sino_publicar', { publicada: b.publicada });
    return diario(eu);
  }
  if (b.op === 'treinos') {
    if (!ehRoot(eu)) throw new HttpError(403, 'Só o admin root muda a visibilidade dos Treinos.');
    if (typeof b.publicada !== 'boolean') throw new HttpError(400, 'Informe se os Treinos ficam visíveis para todos.');
    await db.rpc('treinos_publicar', { publicada: b.publicada });
    return diario(eu);
  }
  if (b.op === 'testador') {
    if (!ehRoot(eu)) throw new HttpError(403, 'Só o admin root escolhe quem testa os Treinos.');
    const [, tipo, id] = /^([pa]):(.+)$/.exec(String(b.chave || '')) || [];
    if (!tipo || typeof b.incluir !== 'boolean') throw new HttpError(400, 'Escolha a pessoa.');
    await db.rpc('treinos_testador_salvar', { chave: `${tipo}:${validarId(id, 'Pessoa')}`, incluir: b.incluir });
    return diario(eu);
  }
  if (b.op === 'catalogo') {
    if (!ehRoot(eu)) throw new HttpError(403, 'Só o admin root muda o cadastro de treinos.');
    const dados = catalogoTreinos(b.dados);
    if (!dados || !Number.isInteger(b.rev)) throw new HttpError(400, 'Cadastro inválido: confira nomes repetidos, links e treinos sem exercícios.');
    return { catalogo: await db.rpc('treinos_catalogo_salvar', { rev: b.rev, dados }) };
  }
  if (b.op === 'pedirTreino') {
    const dados = pedidoTreino(b.dados);
    if (!dados) throw new HttpError(400, faltaNoPedido(b.dados));
    await exigirTreinos(eu);
    const { pedido, avisar } = await db.rpc('treinos_pedido_criar', { chave: chavePessoa(eu), nome: eu.nome, dados });
    await avisarAparelhos(avisar);
    return { pedido };
  }
  if (b.op === 'fecharPedido') {
    if (!['cancelar', 'usou', 'dispensou'].includes(b.fim)) throw new HttpError(400, 'Ação inválida.');
    return db.rpc('treinos_pedido_fechar', { chave: chavePessoa(eu), id: validarId(b.id, 'Pedido'), fim: b.fim });
  }
  if (b.op === 'atenderPedido') {
    if (!ehRoot(eu)) throw new HttpError(403, 'Só o admin root atende os pedidos de treino.');
    const resposta = b.resposta === undefined ? undefined : respostaTreino(b.resposta);
    if (resposta === null) throw new HttpError(400, 'Escreva um recado ou monte o treino.');
    const { pedidos, avisar } = await db.rpc('treinos_pedido_atender', { id: validarId(b.id, 'Pedido'), ...(resposta ? { resposta } : {}) });
    await avisarAparelhos(avisar);
    return { pedidos };
  }
  if (b.op === 'avisoTreino') {
    const adm = b.adm === true, endpoint = endpointValido(b.endpoint), remover = b.remover === true;
    if (adm && !ehRoot(eu)) throw new HttpError(403, 'Só o admin root recebe os pedidos de treino.');
    if (!endpoint) throw new HttpError(400, 'Aparelho inválido.');
    if (!remover) await exigirTreinos(eu);
    return db.rpc('treinos_push_salvar', { endpoint, adm, remover, chave: chavePessoa(eu) });
  }
  if (b.op === 'criarDisputa') {
    if (!ehRoot(eu)) throw new HttpError(403, 'Só o admin root cria competições.');
    const quem = quemDisputa(eu), dados = disputaNova(b.dados, quem.hoje);
    if (!dados) throw new HttpError(400, faltaNaDisputa(b.dados, quem.hoje));
    validarData(dados.ini); validarData(dados.fim);
    return { disputas: await db.rpc('treinos_disputa_criar', { ...dados, ...quem }) };
  }
  if (b.op === 'excluirDisputa') {
    if (!ehRoot(eu)) throw new HttpError(403, 'Só o admin root exclui competições.');
    return { disputas: await db.rpc('treinos_disputa_excluir', { id: validarId(b.id, 'Competição'), ...quemDisputa(eu) }) };
  }
  if (b.op === 'entrarDisputa') {
    if (typeof b.entrar !== 'boolean') throw new HttpError(400, 'Informe se quer entrar ou sair.');
    const id = validarId(b.id, 'Competição');
    if (b.entrar) await exigirTreinos(eu);   // sair vale sempre
    return { disputas: await db.rpc('treinos_disputa_entrar', { id, entrar: b.entrar, nome: eu.nome, ...quemDisputa(eu) }) };
  }
  if (b.op !== 'salvar') throw new HttpError(400, 'Ação inválida.');
  await exigirDiario(eu);
  const data = validarData(String(b.data || ''));
  if (data > hojeBR()) throw new HttpError(400, 'O diário não aceita dias que ainda não chegaram.');
  const dados = normalizarDia(b.dados);
  // Gratidão ou Treinos fora do ar: quem não é root não mexe neles (fica o que já estava gravado no dia).
  const [gratidao, treinos] = ehRoot(eu) ? [true, true] : await Promise.all([db.rpc('gratidao_publicada'),
    Promise.all([db.rpc('treinos_publicada'), db.rpc('treinos_testadores')]).then(([pub, L]) => veTreinos(eu, pub, L))]);
  const travados = [...(gratidao ? [] : CAMPOS_GRATIDAO), ...(treinos ? [] : CAMPOS_TREINOS)];
  if (travados.length) {
    const antes = ((await db.rpc('diario_listar', { chave: chavePessoa(eu) })) || []).find((x) => x.data === data)?.dados || {};
    for (const k of travados) { if (k in antes) dados[k] = antes[k]; else delete dados[k]; }
  }
  return db.rpc('diario_salvar', { chave: chavePessoa(eu), data, dados });
}
