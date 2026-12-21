// Avisos automáticos das consultas do Oráculo pelo WhatsApp (serviço em whatsapp.js; config em shared/oraculoWhats.js).
//   marcada  — na hora: depois do pagamento confirmado (webhook ou a tela esperando) e do Reagendar;
//   lembrete — cron diário da Vercel (vercel.json): GET /api/oferendas?cron=oraculo, com o CRON_SECRET. É separado do
//              cron=lembretes (cobranças), que continua desligado.
// Vai para o WhatsApp que a pessoa informou na consulta, não o do cadastro.
import { HttpError, hojeBR } from './http.js';
import { db } from './db.js';
import { iguaisSeguro } from './senhas.js';
import { notificar, configWhatsapp, CASA_PADRAO } from './whatsapp.js';
import { definirConfig } from '../../shared/config.js';
import { somarDias } from '../../shared/oraculo.js';
import { variaveisConsulta } from '../../shared/oraculoWhats.js';

// Manda o aviso k das consultas que ainda não o receberam, até a hora "ate" (Date.now()).
async function avisar(k, ate) {
  const casa = CASA_PADRAO;
  const cfg = await configWhatsapp(casa);
  const a = cfg.oraculo[k];
  if (!cfg.ativo || !a.ativo || !a.modelo) return { desligado: true, enviados: 0 };
  const lista = await db.rpc('oraculo_whats_pendentes', { casa, dia: k === 'lembrete' ? somarDias(hojeBR(), cfg.oraculo.dias) : null });
  if (!lista.length) return { enviados: 0 };
  definirConfig(await db.rpc('config_casa'));
  let enviados = 0;
  for (let i = 0; i < lista.length && Date.now() < ate; i += 5) {
    const rs = await Promise.all(lista.slice(i, i + 5).map((c) => notificar({
      casa, ref: c.ref, origem: 'oraculo', evento: k, modelo: a.modelo, idioma: a.idioma,
      params: variaveisConsulta(c).slice(0, a.variaveis), nome: c.nome, telefoneReserva: c.whatsapp,
    }).catch((e) => { console.error('[oraculo] whatsapp', k, e?.message || e); return null; })));
    enviados += rs.filter((r) => r?.ok).length;
  }
  return { enviados };
}

// Nunca lança: o pagamento e o reagendamento não podem falhar por causa do aviso.
export async function avisarMarcadas() {
  try { await avisar('marcada', Date.now() + 5000); } catch (e) { console.error('[oraculo] whatsapp', e?.message || e); }
}

export async function cronOraculo(req) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo) throw new HttpError(503, 'Falta a variável CRON_SECRET na Vercel.');
  if (!iguaisSeguro(String(req.headers.authorization || ''), 'Bearer ' + segredo)) throw new HttpError(401, 'Não autorizado.');
  return { ok: true, ...(await avisar('lembrete', Date.now() + 9000)) };
}
