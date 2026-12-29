// Avisos de cobrança do ASAAS pelo WhatsApp (api/_lib/whatsapp.js). As duas contas (A: Compras, Oráculo, PDFs, Amaci
// extra; B: mensalidades e doações). Quais avisos e de qual conta, o modelo de cada um e a antecedência do lembrete
// ficam no bloco WhatsApp do Admin root.
//
//   criada / vencida / paga — pelo webhook de cada conta (PAYMENT_CREATED, PAYMENT_OVERDUE, PAYMENT_RECEIVED ou
//                             PAYMENT_CONFIRMED: os dois viram o mesmo aviso 'paga', que sai uma vez só);
//   lembrete               — o webhook do ASAAS não avisa antes do vencimento: os crons da Vercel (vercel.json: 9h, 10h e
//                             11h de Brasília) chamam GET /api/oferendas?cron=diario (9h, junto com o do Oráculo) e ?cron=lembretes, com o CRON_SECRET, que lê as
//                             pendentes a N dias do vencimento (N de cada conta) e manda; no mesmo pedido, tenta de novo as que falharam.
//   semanal                — nos mesmos crons, no dia da semana escolhido: uma mensagem por pessoa, somando o que ela tem vencido.
// Quem recebe: a pessoa ou o aluno do cadastro (referência do cliente que o app criou ou hash do CPF), com o celular do
// cadastro; sem cadastro ligado, o celular do cliente no ASAAS. Variáveis do modelo: nome, valor, vencimento, descrição, link.
import { createHash } from 'node:crypto';
import { HttpError, hojeBR } from './http.js';
import { iguaisSeguro } from './senhas.js';
import { chamarAsaas, clientesAsaas } from './asaas.js';
import { PREFIXO, varAsaas } from './asaasEnv.js';
import { vencidasAgora } from './atrasos.js';
import { pedidoDaCobranca } from './whatsappPix.js';
import { notificar, imagemDoAviso, configWhatsapp, casaValida, reenviarFalhas, CASA_PADRAO } from './whatsapp.js';
import { diaDaSemana } from '../../shared/oraculo.js';
import { agruparDevedores, variaveisSemanal } from '../../shared/avisoSemanal.js';

const DO_EVENTO = { PAYMENT_CREATED: 'criada', PAYMENT_OVERDUE: 'vencida', PAYMENT_RECEIVED: 'paga', PAYMENT_CONFIRMED: 'paga' };

const valorBR = (v) => (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dataBR = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d || '') ? d.split('-').reverse().join('/') : '-');
export const variaveisCobranca = (pg) => ['{{nome}}', valorBR(pg.value), dataBR(pg.dueDate), String(pg.description || 'Cobrança').slice(0, 200),
  /^https:\/\//.test(pg.invoiceUrl || '') ? pg.invoiceUrl : '-'];

// Um aviso de uma cobrança (pg: o payment do ASAAS; cli: o cliente guardado, se já lido).
async function avisar(casa, cfg, conta, tipo, pg, cli) {
  const ev = cfg.eventos[tipo];
  if (!ev?.modelo || !ev.contas.includes(conta)) return null;
  return notificar({
    casa, origem: 'asaas', evento: tipo, modelo: ev.modelo, idioma: ev.idioma,
    ref: `asaas:${conta}:${pg.id}:${tipo}${tipo === 'lembrete' ? ':' + pg.dueDate : ''}`,
    params: variaveisCobranca(pg).slice(0, ev.variaveis), imagem: imagemDoAviso(cfg, ev), pedido: ev.pix ? () => pedidoDaCobranca(conta, pg) : null,
    referencia: cli?.referencia || '', cpfHash: cli?.cpfHash || '', nome: cli?.nome || '', telefoneReserva: cli?.telefone || '',
  });
}

// Depois do webhook do ASAAS (que já conferiu o token). Nunca lança: o ASAAS precisa do 200, senão reenvia e para a fila.
export async function avisoDoWebhook(req, conta) {
  try {
    const b = req.body && typeof req.body === 'object' ? req.body : JSON.parse(String(req.body || '{}'));
    const tipo = DO_EVENTO[b.event];
    const pg = b.payment;
    if (!tipo || typeof pg?.id !== 'string') return;
    const casa = casaValida(req.query.casa);
    const cfg = await configWhatsapp(casa);
    const ev = cfg.eventos[tipo];
    if (!cfg.ativo || !ev.modelo || !ev.contas.includes(conta)) return;
    const cli = typeof pg.customer === 'string' ? (await clientesAsaas(conta, [pg.customer], { ms: 4000, semTelefone: true })).get(pg.customer) : null;
    await avisar(casa, cfg, conta, tipo, pg, cli);
  } catch (e) { console.error('[whatsapp] aviso do ASAAS', conta, e?.message || e); }
}

// 'AAAA-MM-DD' + n dias.
export function somarDias(dia, n) {
  const d = new Date(dia + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// Crons (GET /api/oferendas?cron=diario e ?cron=lembretes). A Vercel manda Authorization: Bearer <CRON_SECRET>.
// Termina antes dos 15 s da função; o que não deu tempo sai na hora seguinte ou nos outros dias, até a véspera do
// vencimento: por isso lê de amanhã até N dias à frente, e não só o dia exato (o ref do lembrete leva o vencimento,
// então não repete). Cobrança criada já com menos de N dias até o vencimento não entra: o aviso dela é o de criada.
const LOTE_LEMBRETES = 20;   // o ASAAS aceita até 50 leituras ao mesmo tempo por conta
const MAX_LEMBRETES = 1000;
export const cabeLembrete = (pg, dias) => !pg.dateCreated || pg.dateCreated <= somarDias(pg.dueDate, -dias);
function conferirCron(req) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo) throw new HttpError(503, 'Falta a variável CRON_SECRET na Vercel.');
  if (!iguaisSeguro(String(req.headers.authorization || ''), 'Bearer ' + segredo)) throw new HttpError(401, 'Não autorizado.');
}
export async function cronLembretes(req) {
  conferirCron(req);
  const ate = Date.now() + 11000;
  // As contas do ASAAS ainda são variáveis da Vercel, ou seja, da casa padrão.
  const casa = CASA_PADRAO;
  const cfg = await configWhatsapp(casa);
  if (!cfg.ativo) return { ok: true, desligado: true };
  const ev = cfg.eventos.lembrete;
  const amanha = somarDias(hojeBR(), 1);
  let enviados = 0;
  if (ev.modelo) {
    for (const conta of ev.contas.filter((k) => varAsaas(PREFIXO[k], 'API_KEY'))) {
      if (Date.now() > ate) break;
      const dias = cfg.lembreteDias[conta];
      const dia = somarDias(hojeBR(), dias);
      try {
        const lista = [];
        for (let offset = 0; offset < MAX_LEMBRETES && Date.now() < ate; offset += 100) {
          const r = await chamarAsaas(PREFIXO[conta], 'GET', `/payments?status=PENDING&${encodeURIComponent('dueDate[ge]')}=${amanha}&${encodeURIComponent('dueDate[le]')}=${dia}&limit=100&offset=${offset}`, null, 5000);
          lista.push(...(r?.data || []).filter((pg) => cabeLembrete(pg, dias)));
          if (!r?.hasMore) break;
        }
        lista.sort((a, b) => a.dueDate.localeCompare(b.dueDate));   // quem vence antes sai primeiro
        for (let i = 0; i < lista.length && Date.now() < ate; i += LOTE_LEMBRETES) {
          const lote = lista.slice(i, i + LOTE_LEMBRETES);
          const clientes = await clientesAsaas(conta, lote.map((pg) => pg.customer), { ms: 3000 });
          // Cliente que o ASAAS não devolveu agora: tenta na próxima vez; na véspera, vai assim mesmo e fica registrado.
          const rs = await Promise.all(lote.filter((pg) => clientes.has(pg.customer) || pg.dueDate === amanha).map((pg) => avisar(casa, cfg, conta, 'lembrete', pg, clientes.get(pg.customer))
            .catch((e) => { console.error('[whatsapp] lembrete', pg.id, e?.message || e); return null; })));
          enviados += rs.filter((r) => r?.ok).length;
        }
      } catch (e) { console.error('[whatsapp] lembretes da conta', conta, e?.message || e); }
    }
  }
  const reenviadas = Date.now() < ate ? await reenviarFalhas(casa, ate) : 0;
  return { ok: true, enviados, reenviadas };
}

// Vencidos da semana, em todos os crons do dia escolhido: a ref leva o dia e a pessoa, então o cron seguinte só manda o que
// faltou. Se o ASAAS não responder, não sai nada nesta hora (o total estaria errado) e a próxima tenta de novo.
const LOTE_SEMANAL = 20;
export async function cronSemanal(req) {
  conferirCron(req);
  const ate = Date.now() + 11000;
  const casa = CASA_PADRAO;
  const cfg = await configWhatsapp(casa);
  const ev = cfg.eventos.semanal;
  const hoje = hojeBR();
  if (!cfg.ativo || !ev.modelo || diaDaSemana(hoje) !== cfg.semanalDia) return { ok: true, desligado: true };
  const contas = ev.contas.filter((k) => varAsaas(PREFIXO[k], 'API_KEY'));
  if (!contas.length) return { ok: true, desligado: true };
  // A leitura não pode levar a função além do limite: ela roda junto com os lembretes, que seriam cortados no meio.
  let relogio;
  const itens = await Promise.race([vencidasAgora(contas),
    new Promise((_, nao) => { relogio = setTimeout(() => nao(new HttpError(502, 'O ASAAS demorou demais para o aviso semanal.')), ate - Date.now()); })])
    .finally(() => clearTimeout(relogio));
  const dominio = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  const app = dominio ? 'https://' + dominio : '';
  // Sem ligação, nome nem celular: o ASAAS não devolveu o cliente agora. Fica para o próximo cron.
  const grupos = [...agruparDevedores(itens.filter((i) => i.ligado || i.nome || i.telefone))];
  let enviados = 0;
  for (let i = 0; i < grupos.length && Date.now() < ate; i += LOTE_SEMANAL) {
    const rs = await Promise.all(grupos.slice(i, i + LOTE_SEMANAL).map(([chave, cobrancas]) => notificar({
      casa, origem: 'asaas', evento: 'semanal', modelo: ev.modelo, idioma: ev.idioma,
      ref: `semanal:${hoje}:${createHash('sha256').update(chave).digest('hex').slice(0, 24)}`,
      params: variaveisSemanal(cobrancas, app).slice(0, ev.variaveis), imagem: imagemDoAviso(cfg, ev),
      chave: chave.startsWith('s:') ? '' : chave, nome: cobrancas[0].nome, telefoneReserva: cobrancas[0].telefone,
    }).catch((e) => { console.error('[whatsapp] aviso semanal', e?.message || e); return null; })));
    enviados += rs.filter((r) => r?.ok).length;
  }
  return { ok: true, enviados };
}
