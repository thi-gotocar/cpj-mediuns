// "Vou ao amaci": quem da corrente vai (aviso, não é a presença dos alunos). Todos da corrente veem a lista.
// Lido pela rota da gira (GET /api/giras?lista=amaciVou) e pelos blocos da aba Geral (GET /api/oferendas?lista=geral,
// parte amaci:<id>), para a abertura não fazer um pedido por evento de amaci.

import { HttpError, validarId } from './http.js';
import { db } from './db.js';
import { pode } from '../../shared/permissoes.js';

// lista do banco (amaci_vou_listar / amaci_vou_marcar) → { pessoas, nao, eu, resposta, podeMarcar }
export function respostasAmaci(lista, pessoaId) {
  const so = (vou) => lista.filter((x) => x.vou === vou).map(({ pessoaId: id, nome }) => ({ pessoaId: id, nome }));
  const minha = pessoaId ? lista.find((x) => x.pessoaId === pessoaId) : null;
  return { pessoas: so(true), nao: so(false), eu: !!minha?.vou, resposta: minha ? (minha.vou ? 'vou' : 'nao') : null, podeMarcar: !!pessoaId };
}

export async function amaciVou(eu, eventoId) {
  if (!pode(eu, 'giras:ler')) throw new HttpError(403, 'Seu perfil não tem permissão para isso.');
  return respostasAmaci(await db.rpc('amaci_vou_listar', { eventoId: validarId(eventoId, 'Amaci') }), eu.pessoaId);
}
