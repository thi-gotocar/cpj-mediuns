// Aba Diário: o registro pessoal de cada dia (regras e campos em shared/diario.js). Cada pessoa lê e grava só o
// próprio diário, pela chave da sessão; nem o root lê o dos outros (no "Ver como", a aba aparece com privado: true e
// sem os dias, para a tela mostrar o quadro desfocado). Só o root vê a aba
// até ligar "Visível para todos". Acesso da curimba (login do grupo, sem pessoa) não tem diário.
//
//   GET  /api/pessoas?lista=diario  → { publicada, orientador, gratidao, cartas, sino, treinos, catalogo, root, dias: [{ data, dados }] }
//   POST /api/pessoas { acao: 'diario', op: 'salvar', data, dados }  → { data, dados }  (dados limpos; {} apaga o dia)
//                     { acao: 'diario', op: 'publicar', publicada }    (só o root) → o mesmo do GET
//                     { acao: 'diario', op: 'orientador', visivel }    (só o root) → o mesmo do GET
//                     { acao: 'diario', op: 'gratidao', publicada }    (só o root) → o mesmo do GET
//                     { acao: 'diario', op: 'cartas', publicada }      (só o root) → o mesmo do GET
//                     { acao: 'diario', op: 'sino', publicada }        (só o root) → o mesmo do GET
//                     { acao: 'diario', op: 'treinos', publicada }     (só o root) → o mesmo do GET
//                     { acao: 'diario', op: 'catalogo', rev, dados }   (só o root) → { catalogo }
// orientador: o Orientador (sugestão de banho no card Banho) aparece para todos; desligado, só o root vê.
// gratidao: a sub-aba Gratidão 21 dias está no ar; desligada, só o root vê, e o salvar de quem não é root mantém as
// gratidões que já estavam gravadas no dia (não dá para escrever nem apagar por fora da tela).
// cartas: a Carta do dia está no ar; desligada, só o root vê. A carta tirada fica só no aparelho da pessoa.
// sino: o Sino de Exu e Pomba Gira está no ar; desligado, só o root vê. A carta fica só no aparelho da pessoa.
// treinos: a sub-aba Treinos está no ar; desligada, só o root vê, e o salvar mantém os treinos já gravados, como na Gratidão.
// catalogo: os exercícios e treinos prontos que o root cadastra (shared/treino.js); vai para quem vê os Treinos.
import { HttpError, validarData, validarId, hojeBR } from './http.js';
import { db } from './db.js';
import { pode } from '../../shared/permissoes.js';
import { chavePessoa } from '../../shared/ervas.js';
import { normalizarDia } from '../../shared/diario.js';
import { catalogoTreinos } from '../../shared/treino.js';

const CAMPOS_GRATIDAO = ['gratidao', 'gratidaoInicio'];
const CAMPOS_TREINOS = ['fichaTreino', 'treinos'];

const ehRoot = (eu) => pode(eu, 'usuarios:gerenciar');

async function exigirDiario(eu) {
  if (eu.grupo && eu.grupo !== 'alunos') throw new HttpError(403, 'Este acesso não tem diário.');
  const publicada = !!(await db.rpc('diario_publicada'));
  if (!publicada && !ehRoot(eu)) throw new HttpError(403, 'A aba Diário não está disponível no momento.');
  return publicada;
}

export async function diario(eu) {
  const [publicada, orientador, gratidao, cartas, sino, treinos, catalogo, dias] = await Promise.all([exigirDiario(eu), db.rpc('diario_orientador'), db.rpc('gratidao_publicada'),
    db.rpc('cartas_publicada'), db.rpc('sino_publicada'), db.rpc('treinos_publicada'), db.rpc('treinos_catalogo'), eu.verComo ? [] : db.rpc('diario_listar', { chave: chavePessoa(eu) })]);
  return { publicada, orientador: orientador !== false, gratidao: !!gratidao, cartas: !!cartas, sino: !!sino, treinos: !!treinos, ...(treinos || ehRoot(eu) ? { catalogo } : {}), root: ehRoot(eu), dias, ...(eu.verComo ? { privado: true } : {}) };
}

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
  if (b.op === 'catalogo') {
    if (!ehRoot(eu)) throw new HttpError(403, 'Só o admin root muda o cadastro de treinos.');
    const dados = catalogoTreinos(b.dados);
    if (!dados || !Number.isInteger(b.rev)) throw new HttpError(400, 'Cadastro inválido: confira nomes repetidos, links e treinos sem exercícios.');
    return { catalogo: await db.rpc('treinos_catalogo_salvar', { rev: b.rev, dados }) };
  }
  if (b.op !== 'salvar') throw new HttpError(400, 'Ação inválida.');
  await exigirDiario(eu);
  const data = validarData(String(b.data || ''));
  if (data > hojeBR()) throw new HttpError(400, 'O diário não aceita dias que ainda não chegaram.');
  const dados = normalizarDia(b.dados);
  // Gratidão ou Treinos fora do ar: quem não é root não mexe neles (fica o que já estava gravado no dia).
  const [gratidao, treinos] = ehRoot(eu) ? [true, true] : await Promise.all([db.rpc('gratidao_publicada'), db.rpc('treinos_publicada')]);
  const travados = [...(gratidao ? [] : CAMPOS_GRATIDAO), ...(treinos ? [] : CAMPOS_TREINOS)];
  if (travados.length) {
    const antes = ((await db.rpc('diario_listar', { chave: chavePessoa(eu) })) || []).find((x) => x.data === data)?.dados || {};
    for (const k of travados) { if (k in antes) dados[k] = antes[k]; else delete dados[k]; }
  }
  return db.rpc('diario_salvar', { chave: chavePessoa(eu), data, dados });
}
