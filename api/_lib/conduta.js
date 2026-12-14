// Gestão de Conduta e Risco (aba Geral). Rotas em api/giras.
// A comissão (admin root e as pessoas que o root cadastra no Admin root) lê todos os relatos (com o nome de quem abriu),
// marca como lido, responde e encaminha pelo WhatsApp; os outros veem só os próprios e a resposta só depois de publicada
// (o rascunho nunca sai do servidor para eles).
// Relato sem identificação (anonimo: true): grava sem autor e sem nome — ninguém, nem o root, sabe quem mandou;
// por isso ele não aparece na lista de quem enviou, não é editado e não tem resposta para alguém ler.
// Interruptor "Visível para todos" (começa desligado, só o root muda): desligado, só a comissão vê o bloco; os outros não leem nem abrem relato.
// Quem abriu cancela o envio (apaga) enquanto não foi lido; o root exclui qualquer relato e põe/tira gente da comissão.
import { validarId, HttpError } from './http.js';
import { db } from './db.js';
import { autorDe } from './sessao.js';
import { pode } from '../../shared/permissoes.js';

export const ACOES_CONDUTA = ['conduta', 'condutaLer', 'condutaResponder', 'condutaAtivar', 'condutaCancelar', 'condutaExcluir', 'condutaComissao'];
const ehRoot = (eu) => pode(eu, 'usuarios:gerenciar');
// cfg = conduta_config(): { ativa, comissao: [pessoaId] }
const ehComissao = (eu, cfg) => ehRoot(eu) || (!!eu.pessoaId && (cfg.comissao || []).includes(eu.pessoaId));

// Até 10 linhas e 1500 letras; tira os espaços das pontas de cada linha.
function validarTexto(v, oque) {
  const s = String(v ?? '').replace(/\r/g, '').split('\n').map((l) => l.trim()).join('\n').trim();
  if (s.split('\n').length > 10 || s.length > 1500) throw new HttpError(400, `${oque} pode ter até 10 linhas (1500 letras).`);
  return s;
}

// → { ativa, relatos } · comissão: + comissao: true · root: + membros (pessoaIds da comissão).
// lista e cfg já lidos (no lote da abertura ou pela própria ação) poupam idas ao banco; senão, as duas leituras vão juntas.
export async function condutas(eu, lista, cfg) {
  [lista, cfg] = await Promise.all([lista || db.rpc('condutas_listar'), cfg || db.rpc('conduta_config')]);
  const ativa = !!cfg.ativa;
  if (ehComissao(eu, cfg)) {
    return { ativa, comissao: true, ...(ehRoot(eu) ? { membros: cfg.comissao || [] } : {}),
      relatos: lista.map(({ autor, ...c }) => (autor ? c : { ...c, autorNome: '', anonimo: true })) };
  }
  if (!ativa) return { ativa: false, relatos: [] };
  const meu = autorDe(eu);
  return {
    ativa: true,
    relatos: lista.filter((c) => c.autor === meu).map(({ id, texto, criadoEm, editadoEm, lidoEm, resposta, publicadaEm }) => (
      { id, texto, criadoEm, editadoEm, lidoEm, ...(publicadaEm ? { resposta, publicadaEm } : {}) })),
  };
}

export async function acaoConduta(eu, b) {
  const cfg = await db.rpc('conduta_config');
  const comissao = ehComissao(eu, cfg);
  const fechado = () => { if (!comissao && !cfg.ativa) throw new HttpError(403, 'O bloco Gestão de Conduta e Risco ainda não foi ativado.'); };
  if (b.acao === 'conduta') {
    fechado();
    const texto = validarTexto(b.texto, 'O relato');
    if (!texto) throw new HttpError(400, 'Escreva o relato.');
    if (b.anonimo === true) {
      if (b.id) throw new HttpError(400, 'Relato sem identificação não pode ser editado.');
      return condutas(eu, await db.rpc('conduta_salvar', { id: '', texto, autor: '', autorNome: '' }), cfg);
    }
    const id = b.id ? validarId(b.id, 'Relato') : '';
    return condutas(eu, await db.rpc('conduta_salvar', { id, texto, autor: autorDe(eu), autorNome: eu.nome || '' }), cfg);
  }
  if (b.acao === 'condutaCancelar') {
    fechado();
    return condutas(eu, await db.rpc('conduta_excluir', { id: validarId(b.id, 'Relato'), autor: autorDe(eu) }), cfg);
  }
  if (!comissao) throw new HttpError(403, 'Só a comissão lê e responde os relatos.');
  if (['condutaAtivar', 'condutaExcluir', 'condutaComissao'].includes(b.acao) && !ehRoot(eu)) throw new HttpError(403, 'Só o admin root faz isso.');
  if (b.acao === 'condutaAtivar') {
    if (typeof b.ativa !== 'boolean') throw new HttpError(400, 'Informe se o bloco fica visível para todos.');
    return condutas(eu, null, await db.rpc('conduta_ativar', { ativa: b.ativa }));
  }
  if (b.acao === 'condutaComissao') {
    if (typeof b.incluir !== 'boolean') throw new HttpError(400, 'Informe se a pessoa entra ou sai da comissão.');
    const pessoaId = validarId(b.pessoaId, 'Pessoa');
    return condutas(eu, null, await db.rpc('conduta_comissao_salvar', { pessoaId, incluir: b.incluir }));
  }
  const id = validarId(b.id, 'Relato');
  if (b.acao === 'condutaExcluir') return condutas(eu, await db.rpc('conduta_excluir', { id, autor: '' }), cfg);
  if (b.acao === 'condutaLer') return condutas(eu, await db.rpc('conduta_ler', { id }), cfg);
  const resposta = validarTexto(b.resposta, 'A resposta');
  const publicar = b.publicar === true;
  if (publicar && !resposta) throw new HttpError(400, 'Escreva a resposta antes de publicar.');
  return condutas(eu, await db.rpc('conduta_responder', { id, resposta, publicar }), cfg);
}
