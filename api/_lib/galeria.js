// Galeria de fotos (aba Geral): só a corrente, os alunos (sem os consulentes, o grupo Oferenda e quem aguarda turma) e o
// root. Não depende da aba Diário. Até 2 fotos por pessoa (GALERIA_POR_PESSOA); a própria pessoa apaga a sua e o root
// apaga qualquer uma. Cada foto some 6 dias depois de enviada (db: diario_fotos_limpar). As tabelas e funções do banco
// guardam o nome antigo (diario_fotos…), da época em que a Galeria ficava no Diário.
//   GET  /api/pessoas?lista=galeria  → { root, fotos: [{ id, nome, descricao, criadoEm, v, curtidas, curti, minha }] }
//        (também como parte "galeria" do GET /api/oferendas?lista=geral)
//   GET  /api/pessoas?lista=diarioFoto&id=<foto>&v=<versão>  → a foto (JPEG, sem sessão: o id é sorteado)
//   POST /api/pessoas { acao: 'galeria', op: 'fotoEnviar', foto (base64 JPEG), descricao } · { op: 'fotoExcluir', id }
//        · { op: 'fotoCurtir', id }  → o mesmo do GET
import { HttpError, validarId } from './http.js';
import { db } from './db.js';
import { pode } from '../../shared/permissoes.js';
import { chavePessoa } from '../../shared/ervas.js';

const ehRoot = (eu) => pode(eu, 'usuarios:gerenciar');
// Corrente (acesso ligado a uma pessoa) e alunos com turma; ex-alunos já não entram no app.
export const veGaleria = (eu) => ehRoot(eu)
  || (eu.grupo === 'alunos' ? !eu.consulente && !eu.grupoOferenda && !!eu.turmaId : !eu.grupo && !!eu.pessoaId);
export const GALERIA_FOTO_MAX = 900 * 1024;
export const GALERIA_DESCRICAO_MAX = 200;

function exigirGaleria(eu) {
  if (!veGaleria(eu)) throw new HttpError(403, 'A Galeria de fotos é só da corrente e dos alunos.');
}
// As curtidas são de cada um: no "Ver como" o root vê as fotos e os totais, mas não o que a pessoa curtiu.
const resposta = (eu, fotos) => ({ root: ehRoot(eu), fotos: eu.verComo ? fotos.map((f) => ({ ...f, curti: false })) : fotos });

export async function galeria(eu) {
  exigirGaleria(eu);
  return resposta(eu, await db.rpc('diario_fotos', { chave: chavePessoa(eu) }));
}

export async function fotoGaleria(req, res) {
  const b64 = await db.rpc('diario_foto', { id: validarId(req.query.id, 'Foto') });
  if (!b64) throw new HttpError(404, 'Foto não encontrada.');
  const buf = Buffer.from(b64, 'base64');
  res.statusCode = 200;
  res.setHeader('Content-Type', 'image/jpeg');
  res.setHeader('Content-Length', String(buf.length));
  // Com ?v= o endereço é da foto e não muda: a Vercel guarda e entrega a todos sem chamar a função nem ler o banco.
  res.setHeader('Cache-Control', req.query.v ? 'public, max-age=604800, s-maxage=604800, immutable' : 'private, max-age=300');
  res.end(buf);
}

export async function acaoGaleria(eu, b) {
  exigirGaleria(eu);
  const chave = chavePessoa(eu);
  if (b.op === 'fotoCurtir') return resposta(eu, await db.rpc('diario_foto_curtir', { id: validarId(b.id, 'Foto'), chave }));
  if (b.op === 'fotoExcluir') return resposta(eu, await db.rpc('diario_foto_excluir', { id: validarId(b.id, 'Foto'), chave, admin: ehRoot(eu) }));
  if (b.op !== 'fotoEnviar') throw new HttpError(400, 'Ação inválida.');
  if (chave.startsWith('n:')) throw new HttpError(403, 'Este acesso não sobe fotos.');
  const foto = typeof b.foto === 'string' ? b.foto : '';
  if (!foto || foto.length > Math.ceil(GALERIA_FOTO_MAX / 3) * 4) throw new HttpError(400, 'Foto grande demais.');
  const buf = Buffer.from(foto, 'base64');
  if (buf.length < 100 || buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) throw new HttpError(400, 'Foto inválida (envie JPEG).');
  const descricao = String(b.descricao ?? '').replace(/\s+/g, ' ').trim().slice(0, GALERIA_DESCRICAO_MAX);
  return resposta(eu, await db.rpc('diario_foto_salvar', { chave, nome: String(eu.nome || '').trim(), descricao, foto: buf.toString('base64') }));
}
