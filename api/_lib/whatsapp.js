// Notificações pelo WhatsApp (API oficial da Meta, WhatsApp Cloud API), sem dependência. Serviço genérico: os avisos
// de cobrança do ASAAS (api/_lib/avisosCobranca.js) são o primeiro uso; outra parte do app só chama notificar().
//
// Por casa: a configuração fica em integracoes (casa, tipo 'whatsapp'); o token e o App Secret vão cifrados
// (api/_lib/segredos.js, SEGREDOS_CHAVE). A fila e o histórico ficam em notificacoes, também por casa. Enquanto as
// sessões não têm casa, tudo é da casa padrão (casaDe).
//
// Fora da janela de 24 h a Meta só aceita mensagem de MODELO aprovado (template), então todo aviso é um modelo com
// variáveis {{1}}, {{2}}… na ordem que quem chama passa.
//
// Rotas (sem função nova):
//   GET  /api/usuarios?lista=whatsapp                      — bloco do Admin root (root)
//        &origem=oraculo: só as mensagens do Oráculo (sub-aba Oráculo → WhatsApp)
//   POST /api/usuarios { acao: 'whatsapp', op: 'ativar' | 'salvar' | 'oraculo' | 'recuperacao' | 'oraculoTeste' | 'avisoTeste' | 'teste' | 'reenviar' | 'limparFalhas', origem?, ... }
// Desligado (o padrão), nada vai à Meta: o webhook do ASAAS sabe disso na mesma ida ao banco que já fazia
// (asaas_evento_webhook) e o cron dos lembretes só lê a configuração e termina.
//   GET  /api/oferendas?webhook=meta[&casa=]               — verificação do webhook pela Meta (hub.verify_token)
//   POST /api/oferendas?webhook=meta[&casa=]               — situação das mensagens e respostas (X-Hub-Signature-256)
import { createHmac, randomBytes } from 'node:crypto';
import { HttpError, corpo } from './http.js';
import { db } from './db.js';
import { iguaisSeguro } from './senhas.js';
import { segredosConfigurado, cifrarSegredos, decifrarSegredos } from './segredos.js';
import { PREFIXO, varAsaas } from './asaasEnv.js';
import { pedidoTeste, pedidoDaRef } from './whatsappPix.js';
import { definirConfig } from '../../shared/config.js';
import { somarDias, agoraBR } from '../../shared/oraculo.js';
import { variaveisSemanal, proximoSemanal, MAX_SEMANAS } from '../../shared/avisoSemanal.js';
import { normalizarRecuperacao, validarRecuperacao, ehPedido, responderPedido } from './recuperarSenha.js';
import { AVISOS_ORACULO, normalizarOraculoWhats, variaveisConsulta } from '../../shared/oraculoWhats.js';

export const CASA_PADRAO = 'cpj';
// A casa de quem está logado. Quando o app tiver outras casas, a sessão diz qual.
export const casaDe = () => CASA_PADRAO;
export function casaValida(s) {
  const c = s == null || s === '' ? CASA_PADRAO : String(s);
  if (!/^[a-z0-9-]{2,30}$/.test(c)) throw new HttpError(400, 'Casa inválida.');
  return c;
}

const TIPO = 'whatsapp';
const aad = (casa) => casa + ':' + TIPO;

// Avisos de cobrança que o bloco configura: [chave, rótulo]. As variáveis do modelo, nesta ordem:
// {{1}} primeiro nome, {{2}} valor, {{3}} vencimento, {{4}} descrição, {{5}} link de pagamento. O semanal soma as vencidas
// da pessoa e tem as suas (shared/avisoSemanal.js).
export const EVENTOS = [['criada', 'Cobrança criada'], ['lembrete', 'Lembrete antes de vencer'], ['vencida', 'Venceu (atraso)'], ['semanal', 'Lembrete de vencidos'], ['paga', 'Pagamento confirmado']];
export const MAX_VARIAVEIS = 5;
const CONTAS = ['A', 'B'];

const inteiro = (v, min, max, padrao) => { const n = Number(v); return Number.isInteger(n) && n >= min && n <= max ? n : padrao; };

// Configuração sem segredo, com o padrão do que faltar (o que vem do banco e o que a tela manda).
export function normalizarConfig(c = {}) {
  const eventos = {};
  for (const [k] of EVENTOS) {
    const e = c.eventos?.[k] || {};
    eventos[k] = {
      modelo: String(e.modelo || '').trim(),
      idioma: String(e.idioma || 'pt_BR').trim(),
      variaveis: inteiro(e.variaveis, 0, MAX_VARIAVEIS, MAX_VARIAVEIS),
      contas: CONTAS.filter((x) => Array.isArray(e.contas) && e.contas.includes(x)),
      imagem: e.imagem === true,   // o modelo na Meta tem imagem no topo: todo envio leva a imagemUrl
      pix: k !== 'semanal' && e.pix === true,   // o modelo na Meta tem o botão Pix (order details): todo envio leva o pedido (o semanal soma cobranças: não há um Pix só)
    };
  }
  return {
    ativo: c.ativo === true,
    phoneNumberId: String(c.phoneNumberId || '').replace(/\D/g, ''),
    wabaId: String(c.wabaId || '').replace(/\D/g, ''),
    versao: String(c.versao || '').trim(),
    verifyToken: String(c.verifyToken || ''),
    // Por conta: { A, B }. Antes era um número só, que valia para as duas.
    lembreteDias: Object.fromEntries(CONTAS.map((k) => [k, inteiro(c.lembreteDias?.[k] ?? c.lembreteDias, 1, 10, 5)])),
    // Lembrete de vencidos: dia da semana (0 = domingo), de quantas em quantas semanas e o envio de onde se conta.
    semanalDia: inteiro(c.semanalDia, 0, 6, 1),
    semanalCada: inteiro(c.semanalCada, 1, MAX_SEMANAS, 1),
    semanalInicio: /^\d{4}-\d{2}-\d{2}$/.test(c.semanalInicio || '') ? c.semanalInicio : '',
    imagemUrl: String(c.imagemUrl || '').trim(),
    eventos,
    oraculo: normalizarOraculoWhats(c.oraculo),
    recuperacao: normalizarRecuperacao(c.recuperacao),   // Esqueci a senha (recuperarSenha.js)
  };
}

// Nome e idioma do modelo como a Meta aceita.
function validarModelo(rotulo, e) {
  if (e.modelo && !/^[a-z0-9_]{1,100}$/.test(e.modelo)) throw new HttpError(400, `${rotulo}: o nome do modelo usa só letras minúsculas, números e _.`);
  if (!/^[a-z]{2,3}(_[A-Z]{2})?$/.test(e.idioma)) throw new HttpError(400, `${rotulo}: idioma no formato pt_BR.`);
}
// Avisos do Oráculo (a sub-aba WhatsApp dele): o que a tela manda → config válida.
export function validarOraculoWhats(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw new HttpError(400, 'Configuração inválida.');
  const r = normalizarOraculoWhats(o);
  for (const [k, rotulo] of AVISOS_ORACULO) {
    validarModelo(rotulo, r[k]);
    if (r[k].ativo && !r[k].modelo) throw new HttpError(400, `${rotulo}: para ligar, informe o nome do modelo aprovado na Meta.`);
  }
  return r;
}

// O que a tela manda → config válida (erro claro no que estiver errado).
function validarConfig(c, atual) {
  if (!c || typeof c !== 'object' || Array.isArray(c)) throw new HttpError(400, 'Configuração inválida.');
  // Ligar e desligar é só pelo interruptor (op 'ativar'): o Salvar mantém como está.
  const cfg = normalizarConfig({ ...c, ativo: atual.ativo, verifyToken: atual.verifyToken, oraculo: atual.oraculo, recuperacao: atual.recuperacao });
  if (cfg.versao && !/^v\d{1,2}\.\d$/.test(cfg.versao)) throw new HttpError(400, 'Versão da API: no formato v22.0.');
  if (cfg.phoneNumberId.length > 30 || cfg.wabaId.length > 30) throw new HttpError(400, 'Identificador grande demais.');
  for (const [k, rotulo] of EVENTOS) {
    validarModelo(rotulo, cfg.eventos[k]);
    if (cfg.eventos[k].imagem && !cfg.imagemUrl) throw new HttpError(400, `${rotulo}: informe o endereço da imagem do topo.`);
  }
  // As variáveis do semanal são outras: com o modelo de outro aviso, o texto sairia errado.
  const { semanal, ...outros } = cfg.eventos;
  if (semanal.modelo && Object.values(outros).some((e) => e.modelo === semanal.modelo)) throw new HttpError(400, 'Lembrete de vencidos: precisa de um modelo só dele, as variáveis são diferentes.');
  if (semanal.modelo && !semanal.contas.length) throw new HttpError(400, 'Lembrete de vencidos: marque pelo menos uma conta.');
  if (cfg.imagemUrl && (cfg.imagemUrl.length > 500 || !/^https:\/\/[^\s"<>]+$/.test(cfg.imagemUrl))) throw new HttpError(400, 'Imagem do topo: use um endereço que comece com https://.');
  // Mudou o dia ou o intervalo: conta de novo a partir do próximo dia escolhido. Senão, mantém a contagem.
  cfg.semanalInicio = cfg.semanalDia === atual.semanalDia && cfg.semanalCada === atual.semanalCada ? atual.semanalInicio
    : proximoSemanal({ ...cfg, semanalInicio: '' }, agoraBR().data);
  cfg.verifyToken ||= randomBytes(18).toString('base64url');
  return cfg;
}

// Configuração de cada casa guardada na instância por 1 minuto: o webhook do ASAAS, quando a integração está
// desligada, não vai ao banco só para descobrir isso. Salvar limpa o guardado (as outras instâncias pegam em até 1 min).
const guardadas = new Map();
const VALIDADE_MS = 60 * 1000;
function deLinha(casa, linha) {
  const v = { config: normalizarConfig(linha?.config), cifrado: linha?.segredos || '', segredos: null };
  guardadas.set(casa, { em: Date.now(), v });
  return v;
}
async function integracao(casa) {
  const g = guardadas.get(casa);
  if (g && Date.now() - g.em < VALIDADE_MS) return g.v;
  return deLinha(casa, await db.rpc('integracao_ler', { casa, tipo: TIPO }));
}
function segredosDe(casa, integ) {
  integ.segredos ||= decifrarSegredos(integ.cifrado, aad(casa));
  return integ.segredos;
}
export async function configWhatsapp(casa) { return (await integracao(casa)).config; }

// ---------- envio ----------
// Celular no formato da Meta (só números, com o país). Número brasileiro sem o 55 ganha o 55. Inválido: ''.
export function telefoneMeta(s) {
  let d = String(s || '').replace(/\D/g, '');
  if (d.length === 10 || d.length === 11) d = '55' + d;
  return /^[1-9]\d{9,14}$/.test(d) ? d : '';
}
// A Meta recusa variável vazia, com quebra de linha, tab ou mais de 4 espaços seguidos.
const textoVariavel = (s) => String(s ?? '').replace(/[\r\n\t]+/g, ' ').replace(/ {4,}/g, '   ').trim().slice(0, 500) || '-';

// Modelo com imagem no topo: a Meta exige a imagem (link público, PNG ou JPG) em todo envio; sem ela, erro 132012.
export const imagemDoAviso = (cfg, e) => (e?.imagem ? cfg.imagemUrl : '');
// No reenvio só se sabe o nome do modelo: a imagem é a do aviso que o usa hoje.
export const imagemDoModelo = (cfg, modelo) => imagemDoAviso(cfg, Object.values(cfg.eventos).find((e) => e.imagem && e.modelo === modelo));

// Idem para o botão Pix (whatsappPix.js).
export const pixDoModelo = (cfg, modelo) => Object.values(cfg.eventos).some((e) => e.pix && e.modelo === modelo);

export function corpoModelo({ telefone, modelo, idioma, params, imagem, pedido }) {
  const template = { name: modelo, language: { code: idioma } };
  const partes = [];
  if (imagem) partes.push({ type: 'header', parameters: [{ type: 'image', image: { link: imagem } }] });
  if (params?.length) partes.push({ type: 'body', parameters: params.map((x) => ({ type: 'text', text: textoVariavel(x) })) });
  if (pedido) partes.push({ type: 'button', sub_type: 'order_details', index: 0, parameters: [{ type: 'action', action: { order_details: pedido } }] });
  if (partes.length) template.components = partes;
  return { messaging_product: 'whatsapp', recipient_type: 'individual', to: telefone, type: 'template', template };
}

// Com "Exigir chave secreta do app" ligado na Meta, toda chamada leva o token assinado com o App Secret.
export function urlMensagens(cfg, seg) {
  const url = `https://graph.facebook.com/${cfg.versao}/${cfg.phoneNumberId}/messages`;
  return seg?.appSecret ? url + '?appsecret_proof=' + createHmac('sha256', seg.appSecret).update(seg.token).digest('hex') : url;
}

// Uma mensagem para a Meta. → { ok, wamid?, erro? }; nunca lança.
async function chamarMeta(cfg, seg, dados, ms = 5000) {
  if (!seg?.token || !cfg.phoneNumberId || !cfg.versao) return { ok: false, erro: 'WhatsApp não configurado (token, Phone number ID e versão).' };
  let r;
  try {
    r = await fetch(urlMensagens(cfg, seg), {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + seg.token, 'Content-Type': 'application/json' },
      body: JSON.stringify(dados),
      signal: AbortSignal.timeout(ms),
    });
  } catch { return { ok: false, erro: 'A Meta não respondeu.' }; }
  const j = await r.json().catch(() => null);
  if (!r.ok) {
    const e = j?.error || {};
    const erro = [e.code, e.error_data?.details || e.message].filter(Boolean).join(' · ') || 'HTTP ' + r.status;
    console.error('[whatsapp]', r.status, erro);
    return { ok: false, erro };
  }
  return { ok: true, wamid: j?.messages?.[0]?.id || null };
}

// Manda um aviso. Quem chama não precisa saber de fila, bloqueio nem celular:
//   { casa?, ref, origem, evento, modelo, idioma, params: [...] ('{{nome}}' vira o primeiro nome), imagem? (link do topo),
//     pedido? (função que devolve o pedido do botão Pix; só roda se o aviso for mesmo sair),
//     e quem recebe: chave ('p:'/'a:'), referencia (do cliente no ASAAS), cpfHash, nome e telefoneReserva (sem cadastro) }
// ref é única por casa: o mesmo aviso não sai duas vezes. Integração desligada: não grava nada.
// → { id, status, ok?, erro? } | { repetido } | { desligado }. Erro da Meta não lança (fica 'falhou' para o reenvio).
export async function notificar(p) {
  const casa = casaValida(p.casa);
  const integ = await integracao(casa);
  if (!integ.config.ativo) return { desligado: true };
  return enviarNotificacao(casa, integ, p);
}
async function enviarNotificacao(casa, integ, { pedido, ...p }) {
  const n = await db.rpc('notificacao_criar', { ...p, casa });
  if (n.repetido || n.status !== 'pendente') return n;
  let r;
  try { r = await chamarMeta(integ.config, segredosDe(casa, integ), corpoModelo({ telefone: n.telefone, modelo: p.modelo, idioma: p.idioma, params: n.params, imagem: p.imagem, pedido: await pedido?.() })); }
  catch (e) { r = { ok: false, erro: e.message }; }
  await db.rpc('notificacao_resultado', { id: n.id, ...r });
  return { ...n, ...r, status: r.ok ? 'enviada' : 'falhou' };
}

// Tenta de novo as que falharam (até 3 vezes, das últimas 48 h), 5 por vez, até a hora "ate" (Date.now()).
export async function reenviarFalhas(casa, ate = Date.now() + 8000, origem = null) {
  const integ = await integracao(casa);
  if (!integ.config.ativo) return 0;
  const fila = await db.rpc('notificacoes_reenviar', { casa, origem });
  let n = 0;
  for (let i = 0; i < fila.length && Date.now() < ate; i += 5) {
    await Promise.all(fila.slice(i, i + 5).map(async (x) => {
      let r;
      try {
        const pedido = pixDoModelo(integ.config, x.modelo) ? await pedidoDaRef(x.ref) : null;
        r = await chamarMeta(integ.config, segredosDe(casa, integ), corpoModelo({ ...x, imagem: imagemDoModelo(integ.config, x.modelo), pedido }));
      } catch (e) { r = { ok: false, erro: e.message }; }
      await db.rpc('notificacao_resultado', { id: x.id, ...r });
      if (r.ok) n++;
    }));
  }
  return n;
}

// ---------- webhook da Meta ----------
// A assinatura é o HMAC-SHA256 do corpo cru com o App Secret. A Vercel entrega o corpo já lido; sem os bytes crus,
// remonta o JSON como a Meta escreve (fora do ASCII como \uXXXX e a barra como \/) e aceita se um dos dois bater.
function corposPossiveis(req) {
  if (Buffer.isBuffer(req.rawBody)) return [req.rawBody];
  if (Buffer.isBuffer(req.body)) return [req.body];
  if (typeof req.body === 'string') return [Buffer.from(req.body)];
  const json = JSON.stringify(req.body ?? {});
  const comoMeta = json.replace(/[\u007f-￿]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')).replace(/\//g, () => '\\/');
  return [Buffer.from(json), Buffer.from(comoMeta)];
}
export function assinaturaValida(req, segredo) {
  const recebida = String(req.headers['x-hub-signature-256'] || '');
  if (!recebida.startsWith('sha256=') || !segredo) return false;
  return corposPossiveis(req).some((b) => iguaisSeguro(recebida, 'sha256=' + createHmac('sha256', segredo).update(b).digest('hex')));
}
const PEDIU_SAIR = /^\s*(sair|parar|pare|stop|cancelar|descadastrar)\s*[.!]?\s*$/i;

export async function webhookMeta(req, res) {
  const casa = casaValida(req.query.casa);
  const integ = deLinha(casa, await db.rpc('integracao_ler', { casa, tipo: TIPO }));
  if (req.method === 'GET') {
    const q = req.query;
    const token = String(q['hub.verify_token'] || '');
    if (q['hub.mode'] !== 'subscribe' || !integ.config.verifyToken || !iguaisSeguro(token, integ.config.verifyToken)) throw new HttpError(403, 'Token inválido.');
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.status(200).send(String(q['hub.challenge'] || ''));
    return;
  }
  const seg = segredosDe(casa, integ);
  if (!seg.appSecret) throw new HttpError(503, 'Falta o App Secret da Meta no Admin root.');
  if (!assinaturaValida(req, seg.appSecret)) throw new HttpError(401, 'Assinatura inválida.');
  const itens = [];
  const sair = new Set();
  const pedidos = [];
  for (const entrada of corpo(req).entry || []) {
    for (const mudanca of entrada?.changes || []) {
      const v = mudanca?.value || {};
      for (const s of v.statuses || []) {
        const e = s?.errors?.[0];
        if (typeof s?.id === 'string') itens.push({ wamid: s.id, status: String(s.status || ''), erro: e ? [e.code, e.error_data?.details || e.title].filter(Boolean).join(' · ') : null });
      }
      for (const m of v.messages || []) {
        const tel = telefoneMeta(m?.from);
        if (tel && PEDIU_SAIR.test(String(m?.text?.body || m?.button?.text || ''))) sair.add(tel);
        else if (integ.config.ativo && integ.config.recuperacao.ativo && v.metadata?.phone_number_id === integ.config.phoneNumberId && ehPedido(m)) pedidos.push(m);
      }
    }
  }
  await Promise.all([
    itens.length ? db.rpc('notificacao_status', { itens }) : null,
    ...[...sair].map((telefone) => db.rpc('notificacao_bloquear', { casa, telefone, motivo: 'respondeu SAIR' })),
    // Resposta dentro da conversa que a pessoa abriu: texto livre, sem modelo. Não vai para o histórico (tem o código).
    ...pedidos.map((m) => responderPedido(m, (body) => chamarMeta(integ.config, seg, { messaging_product: 'whatsapp', recipient_type: 'individual', to: m.from, type: 'text', text: { body } }))),
  ]);
  return { ok: true };
}

// ---------- bloco do Admin root ----------
// Os segredos nunca saem: só se estão guardados e o fim do token (para conferir qual é).
// origem: só as mensagens dela no painel (a sub-aba do Oráculo).
export async function respostaWhatsapp(casa, pedida = null) {
  const origem = pedida === 'oraculo' ? pedida : null;
  const [linha, painel] = await db.lote([
    { funcao: 'integracao_ler', p: { casa, tipo: TIPO } },
    { funcao: 'notificacoes_painel', p: { casa, origem } },
  ]);
  const integ = deLinha(casa, linha);
  let seg = {}, erroSegredos = '';
  if (integ.cifrado) { try { seg = segredosDe(casa, integ); } catch (e) { erroSegredos = e.message; } }
  return {
    casa,
    config: integ.config,
    temToken: !!seg.token, tokenFim: seg.token ? seg.token.slice(-4) : '', temAppSecret: !!seg.appSecret, erroSegredos,
    segredosOk: segredosConfigurado(), cronOk: !!process.env.CRON_SECRET,
    asaas: { A: !!varAsaas(PREFIXO.A, 'API_KEY'), B: !!varAsaas(PREFIXO.B, 'API_KEY') },
    painel,
  };
}

//   op 'ativar'   { ativo }                       liga/desliga os envios (ligar exige Phone number ID, versão e token)
//   op 'salvar'   { config, token?, appSecret? }  token/appSecret em branco mantêm o guardado; não muda o ligado
//   op 'oraculo'  { oraculo }                     avisos das consultas do Oráculo (o resto da configuração fica como está)
//   op 'recuperacao' { recuperacao }             Esqueci a senha: { ativo, numero, contato } (recuperarSenha.js)
//   op 'oraculoTeste' { telefone, aviso }         manda o modelo salvo desse aviso, com dados de exemplo
//   op 'avisoTeste' { telefone, aviso }           manda o modelo salvo desse aviso de cobrança, com dados de exemplo
//   op 'teste'    { telefone, modelo?, idioma? }  manda um modelo sem variáveis (padrão hello_world / en_US, que toda conta nova tem)
//   op 'reenviar'                                  tenta de novo as que falharam
//   op 'limparFalhas'                              tira as que falharam do painel e da fila de tentar de novo
export async function acaoWhatsapp(casa, b) {
  if (b.op === 'salvar') {
    guardadas.delete(casa);   // o que está no banco agora: a sub-aba do Oráculo também grava aqui
    const atual = await integracao(casa);
    const config = validarConfig(b.config, atual.config);
    const novos = {};
    for (const k of ['token', 'appSecret']) {
      const v = typeof b[k] === 'string' ? b[k].trim() : '';
      if (v.length > 1000 || /\s/.test(v)) throw new HttpError(400, 'Segredo inválido.');
      if (v) novos[k] = v;
    }
    let antigos = {};
    try { antigos = decifrarSegredos(atual.cifrado, aad(casa)); } catch { /* ilegível: vale só o que veio agora */ }
    const segredos = { ...antigos, ...novos };
    if (config.ativo && (!config.phoneNumberId || !config.versao || !segredos.token)) {
      throw new HttpError(400, 'Para ligar, preencha o Phone number ID, a versão da API e o token.');
    }
    const p = { casa, tipo: TIPO, config };
    if (Object.keys(novos).length) {
      if (!segredosConfigurado()) throw new HttpError(503, 'Falta a variável SEGREDOS_CHAVE (32 letras ou mais) na Vercel para guardar o token.');
      p.segredos = cifrarSegredos(segredos, aad(casa));
    }
    await db.rpc('integracao_salvar', p);
    guardadas.delete(casa);
    return respostaWhatsapp(casa);
  }
  if (b.op === 'ativar') {
    guardadas.delete(casa);
    const atual = await integracao(casa);
    const config = { ...atual.config, ativo: b.ativo === true };
    if (config.ativo) {
      let seg = {};
      try { seg = decifrarSegredos(atual.cifrado, aad(casa)); } catch { /* ilegível: pede o token de novo */ }
      if (!config.phoneNumberId || !config.versao || !seg.token) throw new HttpError(400, 'Para ligar, salve antes o Phone number ID, a versão da API e o token.');
    }
    await db.rpc('integracao_salvar', { casa, tipo: TIPO, config });
    guardadas.delete(casa);
    return respostaWhatsapp(casa, b.origem);
  }
  if (b.op === 'oraculo') {
    guardadas.delete(casa);
    const atual = await integracao(casa);
    await db.rpc('integracao_salvar', { casa, tipo: TIPO, config: { ...atual.config, oraculo: validarOraculoWhats(b.oraculo) } });
    guardadas.delete(casa);
    return respostaWhatsapp(casa, b.origem);
  }
  if (b.op === 'recuperacao') {
    guardadas.delete(casa);
    const atual = await integracao(casa);
    const recuperacao = validarRecuperacao(b.recuperacao);
    if (recuperacao.ativo && !atual.config.ativo) throw new HttpError(400, 'Para ligar, habilite antes o WhatsApp.');
    let seg = {};
    try { seg = decifrarSegredos(atual.cifrado, aad(casa)); } catch { /* ilegível: pede de novo */ }
    // Sem o App Secret o webhook recusa tudo: o pedido nunca chegaria.
    if (recuperacao.ativo && !seg.appSecret) throw new HttpError(400, 'Para ligar, salve antes o App Secret da Meta.');
    await db.rpc('integracao_salvar', { casa, tipo: TIPO, config: { ...atual.config, recuperacao } });
    guardadas.delete(casa);
    return respostaWhatsapp(casa);
  }
  if (b.op === 'oraculoTeste') {
    const telefone = telefoneMeta(b.telefone);
    if (!telefone) throw new HttpError(400, 'Celular inválido (com DDD).');
    guardadas.delete(casa);
    const integ = await integracao(casa);
    const a = AVISOS_ORACULO.some(([k]) => k === b.aviso) ? integ.config.oraculo[b.aviso] : null;
    if (!a?.modelo) throw new HttpError(400, 'Salve antes o nome do modelo deste aviso.');
    definirConfig(await db.rpc('config_casa'));
    const exemplo = { data: somarDias(agoraBR().data, 1), hora: '14:00', presencial: '' };
    const r = await enviarNotificacao(casa, integ, {
      ref: 'teste:' + Date.now() + ':' + randomBytes(4).toString('hex'), origem: 'oraculo', evento: 'teste', modelo: a.modelo, idioma: a.idioma,
      params: variaveisConsulta(exemplo).slice(0, a.variaveis), nome: 'Teste', telefoneReserva: telefone,
    });
    return { teste: { ok: !!r.ok, erro: r.erro || '' }, ...(await respostaWhatsapp(casa, b.origem)) };
  }
  if (b.op === 'avisoTeste') {
    const telefone = telefoneMeta(b.telefone);
    if (!telefone) throw new HttpError(400, 'Celular inválido (com DDD).');
    guardadas.delete(casa);
    const integ = await integracao(casa);
    const e = EVENTOS.some(([k]) => k === b.aviso) ? integ.config.eventos[b.aviso] : null;
    if (!e?.modelo) throw new HttpError(400, 'Salve antes o nome do modelo deste aviso.');
    const hoje = agoraBR().data;
    const vencidas = [40, 10].map((n) => ({ descricao: 'Mensagem de teste, não é uma cobrança', valor: 5, vencimento: somarDias(hoje, -n), link: 'https://www.asaas.com' }));
    const exemplo = b.aviso === 'semanal' ? variaveisSemanal(vencidas)
      : ['{{nome}}', 'R$ 5,00', somarDias(hoje, 1).split('-').reverse().join('/'), 'Mensagem de teste, não é uma cobrança', 'https://www.asaas.com'];
    const r = await enviarNotificacao(casa, integ, {
      ref: 'teste:' + Date.now() + ':' + randomBytes(4).toString('hex'), origem: 'teste', evento: 'teste', modelo: e.modelo, idioma: e.idioma,
      params: exemplo.slice(0, e.variaveis), imagem: imagemDoAviso(integ.config, e), pedido: e.pix ? pedidoTeste : null, nome: 'Teste', telefoneReserva: telefone,
    });
    return { teste: { ok: !!r.ok, erro: r.erro || '' }, ...(await respostaWhatsapp(casa)) };
  }
  if (b.op === 'teste') {
    const telefone = telefoneMeta(b.telefone);
    if (!telefone) throw new HttpError(400, 'Celular inválido (com DDD).');
    const modelo = String(b.modelo || 'hello_world').trim();
    const idioma = String(b.idioma || 'en_US').trim();
    if (!/^[a-z0-9_]{1,100}$/.test(modelo) || !/^[a-z]{2,3}(_[A-Z]{2})?$/.test(idioma)) throw new HttpError(400, 'Modelo ou idioma inválido.');
    guardadas.delete(casa);
    const integ = await integracao(casa);
    const r = await enviarNotificacao(casa, integ, { ref: 'teste:' + Date.now() + ':' + randomBytes(4).toString('hex'), origem: b.origem === 'oraculo' ? 'oraculo' : 'teste', evento: 'teste', modelo, idioma, params: [], telefoneReserva: telefone });
    return { teste: { ok: !!r.ok, erro: r.erro || '' }, ...(await respostaWhatsapp(casa, b.origem)) };
  }
  if (b.op === 'reenviar') {
    const n = await reenviarFalhas(casa, undefined, b.origem === 'oraculo' ? 'oraculo' : null);
    return { reenviadas: n, ...(await respostaWhatsapp(casa, b.origem)) };
  }
  if (b.op === 'limparFalhas') {
    const { limpas } = await db.rpc('notificacoes_limpar_falhas', { casa });
    return { limpas, ...(await respostaWhatsapp(casa)) };
  }
  throw new HttpError(400, 'Ação inválida.');
}
