// WhatsApp do ASAAS (sub-aba do Financeiro): acha os clientes com aviso de cobrança pelo WhatsApp ligado no ASAAS e desliga só esse canal.
//   GET  ?lista=asaaswhatsapp                       → { contas: [{ conta, ambiente }] }  (as que têm chave)
//   GET  ?lista=asaaswhatsapp&conta=A|B&inicio=<n>  → { itens, total, proximo (null = acabou) }  (uma página de clientes)
//   POST { acao: 'asaaswhatsapp', op: 'conferir' | 'desligar', conta, ids } → { itens }  (desligar: ASAAS → Editar)
// item: { id, nome?, ligados (quantos avisos com WhatsApp), mudo (o cliente está com todos os avisos desligados), erro }
// A configuração é por cliente (o ASAAS não tem uma da conta na API). Nada é guardado no app. A tela pede aos poucos (a função tem 15 s).
import { HttpError } from './http.js';
import { PREFIXO, varAsaas } from './asaasEnv.js';
import { chamarAsaas } from './asaas.js';
import { pode } from '../../shared/permissoes.js';

const POR_PAGINA = 20;
const JUNTOS = 10;
const MAX_IDS = 5;
const ESPERA_LER_MS = 3500;
const ESPERA_MUDAR_MS = 6000;
const CANAIS = ['enabled', 'emailEnabledForProvider', 'smsEnabledForProvider', 'emailEnabledForCustomer', 'smsEnabledForCustomer', 'phoneCallEnabledForCustomer'];

const comWhats = (avisos) => avisos.filter((n) => n.whatsappEnabledForCustomer === true);

async function lerAvisos(conta, id) {
  const r = await chamarAsaas(PREFIXO[conta], 'GET', `/customers/${encodeURIComponent(id)}/notifications?limit=100`, null, ESPERA_LER_MS);
  // Resposta 200 sem a lista não pode passar por "não tem WhatsApp".
  if (!Array.isArray(r?.data)) throw new HttpError(502, 'O ASAAS respondeu de um jeito inesperado. Tente de novo em instantes.');
  return r.data.filter((n) => !n.deleted);
}

// Falha de um cliente não derruba os outros: vai no item dele.
async function comErro(id, fazer) {
  try { return { id, erro: '', ...(await fazer()) }; } catch (e) {
    if (!(e instanceof HttpError)) throw e;
    return { id, ligados: 0, erro: e.message };
  }
}
const conferir = (conta, id) => comErro(id, async () => ({ ligados: comWhats(await lerAvisos(conta, id)).length }));

const desligar = (conta, id) => comErro(id, async () => {
  const ligados = comWhats(await lerAvisos(conta, id));
  if (!ligados.length) return { ligados: 0 };
  const r = await chamarAsaas(PREFIXO[conta], 'PUT', '/notifications/batch', {
    customer: id, notifications: ligados.map((n) => ({ id: n.id, whatsappEnabledForCustomer: false })),
  }, ESPERA_MUDAR_MS);
  const depois = new Map((r?.notifications || []).map((n) => [n.id, n]));
  if (ligados.some((n) => depois.get(n.id)?.whatsappEnabledForCustomer !== false)) throw new HttpError(502, 'O ASAAS não confirmou. Confira de novo.');
  // Só o WhatsApp pode mudar. Se o ASAAS mexer em outro canal, a tela para e avisa.
  if (ligados.some((n) => CANAIS.some((c) => typeof n[c] === 'boolean' && depois.get(n.id)[c] !== n[c]))) {
    return { ligados: 0, erro: 'O WhatsApp foi desligado, mas outro aviso deste cliente também mudou. Confira no painel do ASAAS.', parar: true };
  }
  return { ligados: 0 };
});

function exigirConta(conta) {
  if (!Object.hasOwn(PREFIXO, conta)) throw new HttpError(400, 'Conta inválida.');
  if (!varAsaas(PREFIXO[conta], 'API_KEY')) throw new HttpError(400, 'Esta conta do ASAAS está sem a chave na Vercel.');
  return conta;
}
const exigirVer = (eu) => { if (!pode(eu, 'asaas:ver')) throw new HttpError(403, 'Seu perfil não tem a aba Financeiro.'); };

export async function respostaAvisosAsaas(eu, query) {
  exigirVer(eu);
  if (!query.conta) {
    return { contas: Object.keys(PREFIXO).filter((k) => varAsaas(PREFIXO[k], 'API_KEY')).map((conta) => {
      const url = varAsaas(PREFIXO[conta], 'API_URL');
      return { conta, ambiente: url && !/sandbox/i.test(url) ? 'Produção' : 'Sandbox (testes)' };
    }) };
  }
  const conta = exigirConta(String(query.conta));
  const inicio = Number(query.inicio || 0);
  if (!Number.isInteger(inicio) || inicio < 0) throw new HttpError(400, 'Página inválida.');
  const r = await chamarAsaas(PREFIXO[conta], 'GET', `/customers?limit=${POR_PAGINA}&offset=${inicio}`, null, ESPERA_LER_MS);
  if (!Array.isArray(r?.data)) throw new HttpError(502, 'O ASAAS respondeu de um jeito inesperado. Tente de novo em instantes.');
  const clientes = r.data.filter((c) => !c.deleted);
  const itens = [];
  for (let i = 0; i < clientes.length; i += JUNTOS) {
    itens.push(...await Promise.all(clientes.slice(i, i + JUNTOS).map(async (c) => ({
      ...(await conferir(conta, c.id)), nome: String(c.name || ''), mudo: c.notificationDisabled === true,
    }))));
  }
  return { itens, total: Number(r.totalCount) || 0, proximo: r.hasMore && r.data.length ? inicio + r.data.length : null };
}

export async function acaoAvisosAsaas(eu, b) {
  exigirVer(eu);
  if (!['conferir', 'desligar'].includes(b.op)) throw new HttpError(400, 'Ação inválida.');
  if (b.op === 'desligar' && !pode(eu, 'asaas:editar')) throw new HttpError(403, 'Seu perfil só pode olhar.');
  const conta = exigirConta(String(b.conta || ''));
  const ids = Array.isArray(b.ids) ? [...new Set(b.ids.map(String))] : [];
  if (!ids.length || ids.length > MAX_IDS || !ids.every((id) => /^cus_\w{1,60}$/.test(id))) throw new HttpError(400, `Envie de 1 a ${MAX_IDS} clientes por vez.`);
  return { itens: await Promise.all(ids.map((id) => (b.op === 'desligar' ? desligar : conferir)(conta, id))) };
}
