// Eventos da casa que cada acesso vê. A corrente vê todos os tipos.
// Alunos: gira e evento sempre; os outros tipos, só se a turma do aluno estiver marcada no tipo (filtro no banco).
//
// Calendário do celular: cada público (a corrente, cada turma de alunos) tem um link fixo para assinar. O calendário não
// manda login, então a chave do link é um HMAC do público com o segredo das sessões: não precisa guardar nada no banco,
// e quem tem o link vê só o que aquele público já vê no app.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { db } from './db.js';
import { HttpError } from './http.js';
import { rotuloTipo } from '../../shared/eventos.js';
import { calendarioIcs, escIcs, stampIcs } from '../../shared/ics.js';
import { dadosCasa } from '../../shared/config.js';

const chamada = (pub) => ({ funcao: 'eventos_listar', p: pub === 'c' ? {} : { aluno: true, turmaId: pub.slice(1) } });
const listar = (pub) => { const { funcao, p } = chamada(pub); return db.rpc(funcao, p); };

export async function eventosDe(eu) {
  return listar(publicoDe(eu));
}
// A mesma leitura, para ir num db.lote com outras.
export const chamadaEventos = (eu) => chamada(publicoDe(eu));

// 'c' (corrente, curimba, admins) ou 'a' + id da turma (alunos; 'a' sozinho = aluno sem turma).
const publicoDe = (eu) => (eu.grupo === 'alunos' ? 'a' + (eu.turmaId || '') : 'c');
const PUBLICO = /^(c|a([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})?)$/;
const chaveDe = async (pub) => createHmac('sha256', await db.segredo()).update('eventos-ics:' + pub).digest('base64url').slice(0, 32);

// O link de quem está logado: ?lista=eventos-ics&p=<público>&chave=<chave>.
export async function linkEventos(eu) {
  const p = publicoDe(eu);
  return { p, chave: await chaveDe(p) };
}

// O calendário, sem sessão. Chave que não confere responde 404.
export async function eventosIcs(req, res) {
  const p = String(req.query.p ?? ''), chave = Buffer.from(String(req.query.chave ?? ''));
  const certa = PUBLICO.test(p) ? Buffer.from(await chaveDe(p)) : null;
  if (!certa || certa.length !== chave.length || !timingSafeEqual(certa, chave)) throw new HttpError(404, 'Calendário não encontrado.');
  const desde = new Date(Date.now() - 60 * 86400000).toISOString().slice(0, 10);
  const stamp = stampIcs();
  const dia = (d) => d.replace(/-/g, '');
  const seguinte = (d) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };
  const eventos = (await listar(p)).filter((e) => e.data >= desde).map((e) => [`UID:evento-${e.id}@cpj`, `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${dia(e.data)}`, `DTEND;VALUE=DATE:${dia(seguinte(e.data))}`, `SUMMARY:${escIcs(e.nome)}`, `CATEGORIES:${escIcs(rotuloTipo(e))}`,
    'TRANSP:TRANSPARENT']);
  const casa = dadosCasa((await db.rpc('config_casa')).casa);
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Content-Disposition', 'inline; filename="eventos.ics"');
  res.end(calendarioIcs(`Eventos · ${casa.nome}`, eventos));
}
