// Avisos de cobrança do ASAAS pelo WhatsApp (api/_lib/whatsapp.js). As duas contas (A: Compras, Oráculo, PDFs, Amaci
// extra; B: mensalidades e doações). Quais avisos e de qual conta, o modelo de cada um e a antecedência do lembrete
// ficam no bloco WhatsApp do Admin root.
//
//   criada / vencida / paga — pelo webhook de cada conta (PAYMENT_CREATED, PAYMENT_OVERDUE, PAYMENT_RECEIVED ou
//                             PAYMENT_CONFIRMED: os dois viram o mesmo aviso 'paga', que sai uma vez só);
//   lembrete               — o ASAAS não avisa antes do vencimento: um cron diário da Vercel chamaria
//                             GET /api/oferendas?cron=lembretes com o CRON_SECRET, leria as pendentes que vencem daqui a
//                             N dias e mandaria; no mesmo pedido, tentaria de novo as que falharam. O cron NÃO está no
//                             vercel.json (desligado, zero pedidos): para ligar, acrescentar em "crons"
//                             { "path": "/api/oferendas?cron=lembretes", "schedule": "0 12 * * *" } (9h de Brasília).
// Quem recebe: a pessoa ou o aluno do cadastro (referência do cliente que o app criou ou hash do CPF), com o celular do
// cadastro; sem cadastro ligado, o celular do cliente no ASAAS. Variáveis do modelo: nome, valor, vencimento, descrição, link.
import { HttpError, hojeBR } from './http.js';
import { iguaisSeguro } from './senhas.js';
import { chamarAsaas, clientesAsaas } from './asaas.js';
import { PREFIXO, varAsaas } from './asaasEnv.js';
import { pedidoDaCobranca } from './whatsappPix.js';
import { notificar, imagemDoAviso, configWhatsapp, casaValida, reenviarFalhas, CASA_PADRAO } from './whatsapp.js';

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

// Cron diário (GET /api/oferendas?cron=lembretes). A Vercel manda Authorization: Bearer <CRON_SECRET>.
// Termina antes dos 15 s da função: o que não deu tempo fica para o dia seguinte (o ref do lembrete leva o vencimento,
// então não repete).
export async function cronLembretes(req) {
  const segredo = process.env.CRON_SECRET;
  if (!segredo) throw new HttpError(503, 'Falta a variável CRON_SECRET na Vercel.');
  if (!iguaisSeguro(String(req.headers.authorization || ''), 'Bearer ' + segredo)) throw new HttpError(401, 'Não autorizado.');
  const ate = Date.now() + 11000;
  // As contas do ASAAS ainda são variáveis da Vercel, ou seja, da casa padrão.
  const casa = CASA_PADRAO;
  const cfg = await configWhatsapp(casa);
  if (!cfg.ativo) return { ok: true, desligado: true };
  const ev = cfg.eventos.lembrete;
  const dia = somarDias(hojeBR(), cfg.lembreteDias);
  let enviados = 0;
  if (ev.modelo) {
    for (const conta of ev.contas.filter((k) => varAsaas(PREFIXO[k], 'API_KEY'))) {
      if (Date.now() > ate) break;
      try {
        const lista = [];
        for (let offset = 0; offset < 500 && Date.now() < ate; offset += 100) {
          const r = await chamarAsaas(PREFIXO[conta], 'GET', `/payments?status=PENDING&${encodeURIComponent('dueDate[ge]')}=${dia}&${encodeURIComponent('dueDate[le]')}=${dia}&limit=100&offset=${offset}`, null, 5000);
          lista.push(...(r?.data || []));
          if (!r?.hasMore) break;
        }
        const clientes = await clientesAsaas(conta, lista.map((pg) => pg.customer), { ms: 3000, ate: ate - 4000 });
        for (let i = 0; i < lista.length && Date.now() < ate; i += 10) {
          const rs = await Promise.all(lista.slice(i, i + 10).map((pg) => avisar(casa, cfg, conta, 'lembrete', pg, clientes.get(pg.customer))
            .catch((e) => { console.error('[whatsapp] lembrete', pg.id, e?.message || e); return null; })));
          enviados += rs.filter((r) => r?.ok).length;
        }
      } catch (e) { console.error('[whatsapp] lembretes da conta', conta, e?.message || e); }
    }
  }
  const reenviadas = Date.now() < ate ? await reenviarFalhas(casa, ate) : 0;
  return { ok: true, dia, enviados, reenviadas };
}
