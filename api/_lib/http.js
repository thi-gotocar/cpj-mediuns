// Utilidades HTTP das funções da Vercel.

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Traduz erros do Postgres para respostas claras.
function deErroDoBanco(e) {
  switch (e.code) {
    case '23505': return new HttpError(409, 'Já existe um cadastro com esse nome.');
    case '23503': return new HttpError(400, 'Pessoa ou gira não encontrada.');
    case '23514': return new HttpError(400, 'Valor inválido.');
    case '22P02':
    case '22007':
    case '22008': return new HttpError(400, 'Dados inválidos.');
    case 'P0001': return new HttpError(400, e.message);
    // Códigos nossos, com o status no nome (ex.: gira_acao em db/esquema.js).
    case 'SM403': return new HttpError(403, e.message);
    case 'SM404': return new HttpError(404, e.message);
    case 'SM409': return new HttpError(409, e.message);
    default: return null;
  }
}

// Status e mensagem da resposta de erro. Mensagens escritas por nós (HttpError e as traduzidas do banco) podem ir
// para a tela; erros inesperados não.
export function respostaDeErro(e) {
  const err = e instanceof HttpError ? e : deErroDoBanco(e);
  return err ? { status: err.status, erro: err.message } : { status: e?.status || 500, erro: 'Erro interno. Tente de novo.' };
}

// Monta o handler de uma rota: { GET: fn, POST: fn, ... }.
// Cada fn recebe (req, res) e devolve o corpo JSON da resposta.
export const MSG_ENCERRADA = 'Esta gira está encerrada. Toque em Reabrir para alterar.';

export function rota(metodos) {
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const fn = metodos[req.method];
      if (!fn) {
        res.setHeader('Allow', Object.keys(metodos).join(', '));
        throw new HttpError(405, 'Método não permitido.');
      }
      const corpo = await fn(req, res);
      if (!res.headersSent) res.status(200).json(corpo ?? { ok: true });
    } catch (e) {
      const { status, erro } = respostaDeErro(e);
      if (status >= 500) console.error('[api]', req.method, req.url, e);
      if (!res.headersSent) res.status(status).json({ erro });
    }
  };
}

export function corpo(req) {
  let b = req.body;
  if (typeof b === 'string') {
    try { b = JSON.parse(b); } catch { throw new HttpError(400, 'JSON inválido.'); }
  }
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw new HttpError(400, 'Envie um objeto JSON.');
  return b;
}

export function validarData(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new HttpError(400, 'Data inválida (use AAAA-MM-DD).');
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) throw new HttpError(400, 'Data inválida.');
  return s;
}

// Data de hoje no horário de Brasília (AAAA-MM-DD).
export const hojeBR = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function validarId(s, oque = 'Identificador') {
  if (typeof s !== 'string' || !UUID.test(s)) throw new HttpError(400, oque + ' inválido.');
  return s;
}
