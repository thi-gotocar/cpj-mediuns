// Aba Diário: o registro pessoal de cada dia (regras e campos em shared/diario.js). Cada pessoa lê e grava só o
// próprio diário, pela chave da sessão; nem o root lê o dos outros (no "Ver como", a aba aparece com privado: true e
// sem os dias, para a tela mostrar o quadro desfocado). Só o root vê a aba
// até ligar "Visível para todos". Acesso da curimba (login do grupo, sem pessoa) não tem diário.
//
//   GET  /api/pessoas?lista=diario  → { publicada, orientador, gratidao, root, dias: [{ data, dados }] }
//   POST /api/pessoas { acao: 'diario', op: 'salvar', data, dados }  → { data, dados }  (dados limpos; {} apaga o dia)
//                     { acao: 'diario', op: 'publicar', publicada }    (só o root) → o mesmo do GET
//                     { acao: 'diario', op: 'orientador', visivel }    (só o root) → o mesmo do GET
//                     { acao: 'diario', op: 'gratidao', publicada }    (só o root) → o mesmo do GET
//                     { acao: 'diario', op: 'cartas', publicada }      (só o root) → o mesmo do GET
//                     { acao: 'diario', op: 'sino', publicada }        (só o root) → o mesmo do GET
// orientador: o Orientador (sugestão de banho no card Banho) aparece para todos; desligado, só o root vê.
// gratidao: a sub-aba Gratidão 21 dias está no ar; desligada, só o root vê, e o salvar de quem não é root mantém as
// gratidões que já estavam gravadas no dia (não dá para escrever nem apagar por fora da tela).
// cartas: a Carta do dia está no ar; desligada, só o root vê. A carta tirada fica só no aparelho da pessoa.
// sino: o Sino de Exu e Pomba Gira está no ar; desligado, só o root vê. A carta fica só no aparelho da pessoa.
import { HttpError, validarData, validarId, hojeBR } from './http.js';
import { db } from './db.js';
import { pode } from '../../shared/permissoes.js';
import { chavePessoa } from '../../shared/ervas.js';
import { normalizarDia } from '../../shared/diario.js';

const CAMPOS_GRATIDAO = ['gratidao', 'gratidaoInicio'];

const ehRoot = (eu) => pode(eu, 'usuarios:gerenciar');

async function exigirDiario(eu) {
  if (eu.grupo && eu.grupo !== 'alunos') throw new HttpError(403, 'Este acesso não tem diário.');
  const publicada = !!(await db.rpc('diario_publicada'));
  if (!publicada && !ehRoot(eu)) throw new HttpError(403, 'A aba Diário não está disponível no momento.');
  return publicada;
}

export async function diario(eu) {
  const [publicada, orientador, gratidao, cartas, sino, dias] = await Promise.all([exigirDiario(eu), db.rpc('diario_orientador'), db.rpc('gratidao_publicada'),
    db.rpc('cartas_publicada'), db.rpc('sino_publicada'), eu.verComo ? [] : db.rpc('diario_listar', { chave: chavePessoa(eu) })]);
  return { publicada, orientador: orientador !== false, gratidao: !!gratidao, cartas: !!cartas, sino: !!sino, root: ehRoot(eu), dias, ...(eu.verComo ? { privado: true } : {}) };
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
  if (b.op !== 'salvar') throw new HttpError(400, 'Ação inválida.');
  await exigirDiario(eu);
  const data = validarData(String(b.data || ''));
  if (data > hojeBR()) throw new HttpError(400, 'O diário não aceita dias que ainda não chegaram.');
  const dados = normalizarDia(b.dados);
  // Gratidão fora do ar: quem não é root não mexe nela (fica o que já estava gravado no dia).
  if (!ehRoot(eu) && !(await db.rpc('gratidao_publicada'))) {
    const antes = ((await db.rpc('diario_listar', { chave: chavePessoa(eu) })) || []).find((x) => x.data === data)?.dados || {};
    for (const k of CAMPOS_GRATIDAO) { if (k in antes) dados[k] = antes[k]; else delete dados[k]; }
  }
  return db.rpc('diario_salvar', { chave: chavePessoa(eu), data, dados });
}
