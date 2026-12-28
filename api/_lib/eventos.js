// Eventos da casa que cada acesso vê. O root vê todos os tipos; os outros, os tipos com o perfil
// deles marcado e, os alunos, também os que têm a turma marcada (filtro no banco: eventos_listar).
//
// Calendário do celular: cada público (a corrente, cada perfil, cada turma de alunos) tem um link fixo para assinar. O calendário não
// manda login, então a chave do link é um HMAC do público com o segredo das sessões: não precisa guardar nada no banco,
// e quem tem o link vê só o que aquele público já vê no app.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { db } from './db.js';
import { HttpError, hojeBR } from './http.js';
import { rotuloTipo } from '../../shared/eventos.js';
import { calendarioIcs, escIcs, stampIcs } from '../../shared/ics.js';
import { dadosCasa } from '../../shared/config.js';

const PAPEL_ALUNO = { a: 'aluno', x: 'ex_aluno', s: 'consulente' };
const chamada = (pub) => ({ funcao: 'eventos_listar', p: pub === 'c' ? { papel: 'corrente' }
  : pub.startsWith('u-') ? { papel: pub.slice(2) } : { papel: PAPEL_ALUNO[pub[0]], turmaId: pub.slice(1) } });
const listar = (pub) => { const { funcao, p } = chamada(pub); return db.rpc(funcao, p); };

export async function eventosDe(eu) {
  return listar(publicoDe(eu));
}
// A mesma leitura, para ir num db.lote com outras.
export const chamadaEventos = (eu) => chamada(publicoDe(eu));

// 'c' (corrente e curimba), 'u-' + perfil (usuários) ou a letra do aluno (a = aluno e grupo Oferenda, x = ex-aluno,
// s = consulente) + id da turma (sem ele, sem turma).
const letraAluno = (eu) => (eu.consulente ? 's' : eu.exAluno ? 'x' : 'a');
const publicoDe = (eu) => (eu.grupo === 'alunos' ? letraAluno(eu) + (eu.turmaId || '') : eu.papel === 'corrente' ? 'c' : 'u-' + eu.papel);
const PUBLICO = /^(c|u-[a-z0-9_]{2,40}|[axs]([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})?)$/;
const chaveDe = async (pub) => createHmac('sha256', await db.segredo()).update('eventos-ics:' + pub).digest('base64url').slice(0, 32);

// O link de quem está logado: ?lista=eventos-ics&p=<público>&chave=<chave>.
export async function linkEventos(eu) {
  const p = publicoDe(eu);
  return { p, chave: await chaveDe(p) };
}

// O calendário, sem sessão. Chave que não confere responde 404.
// &baixar=1 (Android): o mesmo como arquivo para importar de uma vez, só de hoje em diante.
export async function eventosIcs(req, res) {
  const p = String(req.query.p ?? ''), chave = Buffer.from(String(req.query.chave ?? ''));
  const certa = PUBLICO.test(p) ? Buffer.from(await chaveDe(p)) : null;
  if (!certa || certa.length !== chave.length || !timingSafeEqual(certa, chave)) throw new HttpError(404, 'Calendário não encontrado.');
  const baixar = req.query.baixar === '1';
  const desde = baixar ? hojeBR() : new Date(Date.now() - 60 * 86400000).toISOString().slice(0, 10);
  const stamp = stampIcs();
  const dia = (d) => d.replace(/-/g, '');
  const seguinte = (d) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };
  const eventos = (await listar(p)).filter((e) => e.data >= desde).map((e) => [`UID:evento-${e.id}@cpj`, `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${dia(e.data)}`, `DTEND;VALUE=DATE:${dia(seguinte(e.data))}`, `SUMMARY:${escIcs(e.nome)}`, `CATEGORIES:${escIcs(rotuloTipo(e))}`,
    'TRANSP:TRANSPARENT']);
  const casa = dadosCasa((await db.rpc('config_casa')).casa);
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
  res.setHeader('Content-Disposition', `${baixar ? 'attachment' : 'inline'}; filename="eventos.ics"`);
  res.end(calendarioIcs(`Eventos · ${casa.nome}`, eventos));
}
