// Aba Amaci. Rotas em api/pessoas: GET ?lista=amaci e POST { acao: 'amaci', op, ... }.
// Interruptor "Visível para todos" (começa desligado): desligado, só quem administra a aba vê; o servidor recusa os outros.
// O admin libera, por turma de alunos, quais orixás ela vê (cada turma está numa etapa do curso).
// O aluno recebe só os orixás liberados para a turma dele; quem não é aluno (corrente, admins) vê os 14.
// O recado (texto livre do admin; no banco, "orientação") é um por orixá, igual para todas as turmas.
import { validarId, HttpError, hojeBR } from './http.js';
import { db } from './db.js';
import { pode } from '../../shared/permissoes.js';
import { ORIXA_KEYS, ordenarOrixas, limparOrientacao, ORIENTACAO_LINHAS, ORIENTACAO_LETRAS, noTerreiro, MSG_SEM_LOCAL, pctAmaci, turmaDeExAlunos, turmaDasFaltas, orixasDoNome } from '../../shared/amaci.js';
import { config, definirConfig, temLocal } from '../../shared/config.js';
import { AMACI } from './amaciDados.js';

const ehAdmin = (eu) => pode(eu, 'amaci:editar');
// Presença no amaci: quem marca presença ou falta de qualquer aluno é o admin root.
const ehRoot = (eu) => pode(eu, 'usuarios:gerenciar');

// Orixás que a pessoa pode ver. turmas = [{ id, nome, orixas }].
// O ex-aluno vê também os da última turma dele: os marcados nela e os dos amacis que ela já fez (eventos até hoje).
export function liberadosPara(eu, turmas, eventos = [], hoje = hojeBR()) {
  if (ehAdmin(eu) || eu.grupo !== 'alunos') return [...ORIXA_KEYS];
  const t = (turmas || []).find((x) => x.id === eu.turmaId);
  const atual = t?.orixas || [];
  if (!eu.exAluno && !turmaDeExAlunos(t)) return ordenarOrixas(atual);
  const ultima = turmaDasFaltas(t, eu.turmaOrigem);
  const marcados = (turmas || []).find((x) => x.id === ultima)?.orixas || [];
  const feitos = eventos.filter((e) => ultima && e.data <= hoje && e.turmas.includes(ultima)).flatMap((e) => orixasDoNome(e.nome));
  return ordenarOrixas([...atual, ...marcados, ...feitos]);
}

// → { publicada, liberados, turmaNome?, exAluno?, orixas: [{ k, ervas, velas, pontos, fatores, orientacao }], admin?, turmas? }
export async function amaci(eu, dados) {
  // A presença vai ao banco junto com o estado da aba (uma ida a menos em fila).
  const lidos = eu.grupo === 'alunos' ? db.rpc('amaci_presencas_dados', { alunoId: eu.alunoId }) : undefined;
  const presenca = presencaAmaci(eu, lidos);
  presenca.catch(() => {});   // se a aba for recusada abaixo, o erro da presença não fica solto
  const d = dados || (await db.rpc('amaci_estado'));
  const admin = ehAdmin(eu);
  if (!admin && !d.publicada) throw new HttpError(403, 'A aba Amaci ainda não está liberada.');
  const liberados = liberadosPara(eu, d.turmas, lidos ? (await lidos).eventos : []);
  const orientacoes = d.orientacoes || {};
  const turma = eu.grupo === 'alunos' ? d.turmas.find((x) => x.id === eu.turmaId) : null;
  const turmaNome = eu.grupo === 'alunos' ? (turma?.nome || '') : undefined;
  return {
    publicada: !!d.publicada, liberados, ...(turmaNome !== undefined ? { turmaNome } : {}),
    ...(eu.exAluno || turmaDeExAlunos(turma) ? { exAluno: true } : {}),
    orixas: liberados.map((k) => ({ k, ...AMACI[k], orientacao: orientacoes[k] || '' })),
    ...(admin ? { admin: true, turmas: d.turmas.map((t) => ({ ...t, orixas: ordenarOrixas(t.orixas) })) } : {}),
    ...(await presenca),
  };
}

// Presença: amaci é todo evento cujo tipo tem "Amaci" no nome (T09 - Amaci, T10 - Amaci…); as turmas de cada um são as
// marcadas no tipo. O aluno recebe os amacis da turma dele e a situação de cada um; o root, os amacis até hoje (com as
// turmas de cada um), os alunos dessas turmas e as marcações.
async function presencaAmaci(eu, lidos) {
  const hoje = hojeBR();
  if (eu.grupo === 'alunos') {
    const P = await (lidos || db.rpc('amaci_presencas_dados', { alunoId: eu.alunoId }));
    const st = Object.fromEntries(P.presencas.map((x) => [x.eventoId, x.status]));
    const amacis = P.eventos.filter((e) => !!eu.turmaId && e.turmas.includes(eu.turmaId))
      .map(({ id, data, nome, retroativo }) => ({ id, data, nome, retroativo: !!retroativo, status: st[id] || null }));
    return { presenca: { hoje, amacis, pct: pctAmaci(amacis, hoje) } };
  }
  if (!ehRoot(eu)) return {};
  const [P, al] = await Promise.all([db.rpc('amaci_presencas_dados'), db.rpc('alunos_estado')]);
  const marcas = {};
  P.presencas.forEach((x) => { (marcas[x.eventoId] ||= {})[x.alunoId] = x.status; });
  const comAmaci = new Set(P.eventos.flatMap((e) => e.turmas));
  return {
    presencaAdmin: {
      hoje,
      amacis: P.eventos.filter((e) => e.data <= hoje).reverse(),
      proximos: P.eventos.filter((e) => e.data >= hoje),   // lembrete de liberar o orixá (já vêm por data)
      turmas: al.turmas.filter((t) => comAmaci.has(t.id)),
      alunos: al.alunos.filter((a) => comAmaci.has(a.turmaId)),
      marcas,
    },
  };
}

// Geral (bloco 🕊️ Amaci): só a presença do aluno, mesmo com a aba Amaci fechada; para os demais, nada.
export async function presencaGeral(eu) {
  return eu.grupo === 'alunos' ? presencaAmaci(eu) : {};
}

// O aluno confirma a própria presença no amaci da turma dele: no dia, dentro do terreiro; no amaci que já passou e foi
// cadastrado pelo root na aba Amaci (retroativo), de qualquer lugar. Os outros amacis passados, só o root marca.
export async function presencaAluno(eu, b) {
  if (eu.grupo !== 'alunos') throw new HttpError(403, 'Só o aluno confirma a própria presença.');
  const eventoId = validarId(b.eventoId, 'Amaci');
  const P = await db.rpc('amaci_presencas_dados', { alunoId: eu.alunoId });
  const ev = P.eventos.find((e) => e.id === eventoId);
  if (!ev || !eu.turmaId || !ev.turmas.includes(eu.turmaId)) throw new HttpError(404, 'Amaci não encontrado para a sua turma.');
  const hoje = hojeBR();
  if (ev.data > hoje) throw new HttpError(409, 'A presença só pode ser confirmada no dia do amaci.');
  if (ev.data < hoje && !ev.retroativo) throw new HttpError(409, 'Este amaci já passou: a presença é marcada pela administração.');
  if (ev.data === hoje) {
    definirConfig(await db.rpc('config_casa'));
    if (!temLocal()) throw new HttpError(409, MSG_SEM_LOCAL);
    if (!noTerreiro(Number(b.lat), Number(b.lon), Number(b.prec))) throw new HttpError(403, `Você precisa estar no terreiro (${config().casa.nome}) para confirmar a presença.`);
  }
  await db.rpc('amaci_presenca_marcar', { eventoId, alunoId: eu.alunoId, status: 'p', por: 'aluno' });
  return presencaAmaci(eu);   // só a presença: o resto da aba não mudou
}

export async function acaoAmaci(eu, b) {
  if (!ehAdmin(eu)) throw new HttpError(403, 'Só quem administra a aba Amaci pode mudar isso.');
  // Sub-aba Configuração: só o root. O Admin continua escrevendo os Recados.
  if (['publicar', 'turma', 'ocultar', 'concluir'].includes(b.op) && !ehRoot(eu)) throw new HttpError(403, 'Só o admin root muda a configuração do Amaci.');
  if (b.op === 'publicar') {
    if (typeof b.publicada !== 'boolean') throw new HttpError(400, 'Informe se a aba fica visível para todos.');
    return amaci(eu, await db.rpc('amaci_publicar', { publicada: b.publicada }));
  }
  if (b.op === 'turma') {
    if (!Array.isArray(b.orixas) || b.orixas.some((k) => !ORIXA_KEYS.includes(k))) throw new HttpError(400, 'Orixá inválido.');
    return amaci(eu, await db.rpc('amaci_turma', { turmaId: validarId(b.turmaId, 'Turma'), orixas: ordenarOrixas(b.orixas) }));
  }
  if (b.op === 'ocultar') {
    if (typeof b.oculta !== 'boolean') throw new HttpError(400, 'Informe se a turma fica oculta.');
    return amaci(eu, await db.rpc('amaci_turma_ocultar', { turmaId: validarId(b.turmaId, 'Turma'), oculta: b.oculta }));
  }
  if (b.op === 'concluir') {
    if (typeof b.concluida !== 'boolean') throw new HttpError(400, 'Informe se a turma foi concluída.');
    return amaci(eu, await db.rpc('amaci_turma_concluir', { turmaId: validarId(b.turmaId, 'Turma'), concluida: b.concluida }));
  }
  if (b.op === 'orientacao') {
    if (!ORIXA_KEYS.includes(b.orixa)) throw new HttpError(400, 'Orixá inválido.');
    const texto = limparOrientacao(b.texto);
    if (texto === null) throw new HttpError(400, `O recado pode ter até ${ORIENTACAO_LINHAS} linhas (${ORIENTACAO_LETRAS} letras).`);
    return amaci(eu, await db.rpc('amaci_orientacao', { orixa: b.orixa, texto }));
  }
  if (b.op === 'presenca') {
    if (!ehRoot(eu)) throw new HttpError(403, 'Só o admin root marca a presença dos alunos.');
    if (!['p', 'f', ''].includes(b.status ?? '')) throw new HttpError(400, 'Situação inválida.');
    const eventoId = validarId(b.eventoId, 'Amaci');
    const alunoId = validarId(b.alunoId, 'Aluno');
    const P = await db.rpc('amaci_presencas_dados');
    if (!P.eventos.some((e) => e.id === eventoId)) throw new HttpError(404, 'Amaci não encontrado.');
    await db.rpc('amaci_presenca_marcar', { eventoId, alunoId, status: b.status || null, por: 'root' });
    return presencaAmaci(eu);   // só a presença: o resto da aba não mudou
  }
  throw new HttpError(400, 'Ação inválida.');
}
