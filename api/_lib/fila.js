// Fila digital de senhas da gira. Rotas em api/giras/[data].
// Pegar senha não exige login: vale só para a gira de hoje, com a fila aberta e o celular no terreiro, provado pela
// localização ou pelo código do QR do dia, conforme o modo da gira (giras.fila_modo, v234).
// O celular guarda um token próprio (cabeçalho X-Fila-Token) e o banco só o hash: é por ele que a pessoa vê a própria senha.
// Quem está logado pega do mesmo jeito e a senha fica ligada ao cadastro também.
// Controlam a fila (painel, balcão, chamar): quem edita a Gira, o root e a pessoa com a função Senha (no cadastro ou no dia).
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { HttpError, validarId, hojeBR } from './http.js';
import { db } from './db.js';
import { exigir, exigirComLeitura, autorDe } from './sessao.js';
import { limitarPorIp } from './senhas.js';
import { pode } from '../../shared/permissoes.js';
import { noTerreiro, MSG_SEM_LOCAL } from '../../shared/amaci.js';
import { definirConfig, temLocal } from '../../shared/config.js';
import { TIPO_KEYS, FILAS_CHAMADA, STATUS_MARCAR, LIMITE_MAX, CHAMAR_MAX, MODOS_FILA } from '../../shared/fila.js';
import { soDigitos } from '../../shared/formato.js';

export const ACOES_FILA_PUBLICAS = ['filaEntrar', 'filaDesistir'];
export const ACOES_FILA_PAINEL = ['filaChamar', 'filaMarcar', 'filaConfig', 'filaBalcao', 'filaNovoQr'];

// QR do dia (v234): o código vai no QR (/fila?c=…) e é um HMAC da data e da versão do QR com o segredo das sessões;
// nada fica guardado. Gerar QR novo sobe a versão e o código que vazou para de valer. A chave da TV e do cartaz
// (?lista=filaQr&k=…) é outro HMAC, só da data: sem ela não se lê o código do dia de casa.
const hmac = async (txt, n) => createHmac('sha256', await db.segredo()).update(txt).digest('base64url').slice(0, n);
const codigoQr = (data, versao) => hmac(`fila-qr:${data}:${versao}`, 10);
const chaveTv = (data) => hmac(`fila-tv:${data}`, 24);
function igual(a, b) {
  const x = Buffer.from(String(a ?? ''));
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
// DDD + número (10 ou 11 dígitos; aceita +55), como fila_tel no banco.
const temDdd = (tel) => [10, 11].includes((/^55\d{10,11}$/.test(tel) ? tel.slice(2) : tel).length);

const TOKEN = /^[A-Za-z0-9-]{20,80}$/;
function aparelhoDe(req) {
  const t = String(req.headers['x-fila-token'] || '').trim();
  return TOKEN.test(t) ? createHash('sha256').update(t).digest('hex') : null;
}

// Logado é opcional: sessão vencida ou ausente segue como quem não tem cadastro.
async function talvezLogado(req) {
  const h = req.headers.authorization || req.headers.Authorization || '';
  if (!h.startsWith('Bearer ')) return null;
  try { return await exigir(req); } catch { return null; }
}

function validarNome(v) {
  const s = String(v ?? '').replace(/\s+/g, ' ').trim();
  if (!s || s.length > 80) throw new HttpError(400, 'Informe o nome (até 80 letras).');
  return s;
}
function validarTelefone(v) {
  const s = soDigitos(v);
  if (s.length > 20) throw new HttpError(400, 'Telefone inválido.');
  return s;
}
function validarTipo(v) {
  if (!TIPO_KEYS.includes(v)) throw new HttpError(400, 'Escolha o tipo de senha.');
  return v;
}

// GET ?lista=fila — o resumo da fila e a própria senha (sem login).
// Logado: a sessão e a fila vão numa ida só ao banco (a página consulta de poucos em poucos segundos). O autor é
// presumido pela sessão; se o cadastro disser outro (ex.: usuário ligado a uma pessoa), relê com o certo.
// Sessão vencida ou sem permissão segue como quem não tem cadastro; erro do banco não é engolido.
export async function filaPublica(req, data) {
  const aparelho = aparelhoDe(req);
  const h = req.headers.authorization || req.headers.Authorization || '';
  if (h.startsWith('Bearer ')) {
    let presumido = null;
    try {
      const [eu, fila] = await exigirComLeitura(req, undefined, ({ pessoaId, usuarioId, alunoId }) => {
        presumido = alunoId ? 'a:' + alunoId : pessoaId ? 'p:' + pessoaId : usuarioId ? 'u:' + usuarioId : null;
        return [{ funcao: 'fila_obter', p: { data, aparelho, autor: presumido } }];
      });
      const autor = autorDe(eu);
      return autor === presumido ? fila : db.rpc('fila_obter', { data, aparelho, autor });
    } catch (e) {
      if (!(e instanceof HttpError) || e.status >= 500) throw e;
    }
  }
  return db.rpc('fila_obter', { data, aparelho, autor: null });
}

// GET ?lista=filaResumo — só o que é igual para todos (sem a própria senha, sem cadastro): a Vercel guarda a resposta
// por 3 s e entrega a todos os celulares sem chamar a função. Vem a lista dos números aguardando, para a página
// calcular sozinha quantos estão na frente da senha dela (api/_lib/fila.js e frontend/js/filaPublica.js).
// Dia sem gira: guarda por 10 min (a tela de login pergunta a cada abertura, e isso acordava o banco).
export async function filaResumo(res, data) {
  const r = await db.rpc('fila_resumo', { data });
  res.setHeader('Cache-Control', `public, max-age=0, s-maxage=${r?.existe === false ? 600 : 3}`);
  return r;
}

export async function acaoFilaPublica(req, data, b) {
  const aparelho = aparelhoDe(req);
  const eu = await talvezLogado(req);
  const autor = eu ? autorDe(eu) : null;
  if (!aparelho && !autor) throw new HttpError(400, 'Atualize a página e tente de novo.');
  if (b.acao === 'filaDesistir') return db.rpc('fila_desistir', { data, aparelho, autor });
  if (data !== hojeBR()) throw new HttpError(400, 'A senha só pode ser pega no dia da gira.');
  const tipo = validarTipo(b.tipo);
  const nome = validarNome(b.nome || eu?.nome);
  const telefone = validarTelefone(b.telefone);
  // Com o código do QR, o telefone é obrigatório: é por ele que a senha se liga ao cadastro feito depois.
  const via = b.codigo == null || b.codigo === '' ? 'local' : 'qr';
  if (via === 'qr' && !temDdd(telefone)) throw new HttpError(400, 'Informe o seu telefone, com DDD.');
  // Pegar para outra pessoa: só quem é da corrente, e o telefone dela é obrigatório (é por ele que ela vê a senha ao
  // entrar no app).
  const outra = b.outra === true;
  if (outra && !autor?.startsWith('p:')) throw new HttpError(403, 'Só quem é da corrente pega senha para outra pessoa.');
  if (outra && telefone.length < 10) throw new HttpError(400, 'Informe o telefone da pessoa, com DDD.');
  // O modo é conferido de novo em fila_entrar, com a gira travada.
  const [cfg, info] = await db.lote([{ funcao: 'config_casa' }, { funcao: 'fila_qr_info', p: { data } }]);
  if (!info) throw new HttpError(404, 'Hoje não tem gira cadastrada.');
  if (via === 'qr') {
    if (info.modo === 'local') throw new HttpError(409, 'Hoje a senha não é pelo QR: permita a localização e tente de novo.');
    if (!igual(b.codigo, await codigoQr(data, info.versao))) throw new HttpError(403, 'Este QR não vale mais. Leia o QR que está no terreiro ou peça a senha no balcão.');
  } else {
    if (info.modo === 'qr') throw new HttpError(409, 'Hoje a senha é pelo QR que está no terreiro. Leia o QR de novo.');
    definirConfig(cfg);
    if (!temLocal()) throw new HttpError(409, MSG_SEM_LOCAL);
    if (!noTerreiro(Number(b.lat), Number(b.lon), Number(b.prec))) throw new HttpError(403, 'Você precisa estar no terreiro para pegar a senha. Se não der, peça no balcão.');
  }
  // Todos no Wi-Fi da casa saem pelo mesmo IP: o limite é largo, só para segurar robô.
  await limitarPorIp(req, 'fila', 150, 60, 'Muitas senhas pedidas desta rede. Peça a sua no balcão.');
  return db.rpc('fila_entrar', { data, tipo, nome, telefone, autor, aparelho, balcao: false, outra, via });
}

// GET ?lista=filaQr&k=… — o código do QR do dia para a TV e o cartaz abertos pelo painel (sem login; a chave do link
// é que libera). No modo localização, sem código.
export async function filaQr(req, res, data) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (!igual(req.query.k, await chaveTv(data))) throw new HttpError(404, 'Link inválido. Abra a tela de TV ou o cartaz pelo painel da fila.');
  const info = await db.rpc('fila_qr_info', { data });
  return { modo: info?.modo || 'local', codigo: info && info.modo !== 'local' ? await codigoQr(data, info.versao) : null };
}

// Resposta do painel: troca a versão do QR pela chave da TV e, fora do modo localização, o código do dia.
async function comQr(r, data) {
  if (!r || typeof r !== 'object') return r;
  const { qrVersao, ...resto } = r;
  if (!resto.existe) return resto;
  return { ...resto, qr: { chave: await chaveTv(data), codigo: resto.modo === 'local' ? null : await codigoQr(data, qrVersao ?? 0) } };
}

// Quem controla a fila. A função Senha vale pelo cadastro ou pela troca do dia (sen) nesta gira.
export async function exigirOperador(req, data) {
  const eu = await exigir(req);
  if (pode(eu, 'giras:editar')) return eu;
  if (eu.pessoaId) {
    const [pessoas, gira] = await db.lote([
      { funcao: 'pessoas_listar', p: { id: eu.pessoaId } },
      { funcao: 'gira_obter', p: { data } },
    ]);
    const p = (pessoas || []).find((x) => x.id === eu.pessoaId);
    if (p?.funcao === 'senha' || gira?.papeis?.[eu.pessoaId] === 'sen') return eu;
  }
  throw new HttpError(403, 'Só quem está na função Senha ou administra a gira controla a fila.');
}

export const filaPainel = async (req, data) => {
  await exigirOperador(req, data);
  return comQr(await db.rpc('fila_painel', { data }), data);
};

export async function acaoFilaPainel(req, data, b) {
  await exigirOperador(req, data);
  return comQr(await acaoPainel(data, b), data);
}

async function acaoPainel(data, b) {
  if (b.acao === 'filaNovoQr') return db.rpc('fila_qr_novo', { data });
  if (b.acao === 'filaChamar') {
    if (!FILAS_CHAMADA.includes(b.fila)) throw new HttpError(400, 'Fila inválida.');
    const quantidade = b.quantidade == null ? 1 : Number(b.quantidade);
    if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > CHAMAR_MAX) throw new HttpError(400, `Chame de 1 a ${CHAMAR_MAX} senhas por vez.`);
    // tipo: o lote só daquele tipo (botões Chamar Preferencial / Atendimento / Passe); sem ele, preferencial primeiro.
    if (b.tipo !== undefined && !TIPO_KEYS.includes(b.tipo)) throw new HttpError(400, 'Tipo de senha inválido.');
    return db.rpc('fila_chamar', { data, fila: b.fila, quantidade, ...(b.tipo ? { tipo: b.tipo } : {}) });
  }
  if (b.acao === 'filaMarcar') {
    if (!STATUS_MARCAR.includes(b.status)) throw new HttpError(400, 'Situação inválida.');
    return db.rpc('fila_marcar', { data, id: validarId(b.id, 'Senha'), status: b.status });
  }
  if (b.acao === 'filaConfig') {
    const p = { data };
    if ('aberta' in b) {
      if (typeof b.aberta !== 'boolean') throw new HttpError(400, 'Opção inválida.');
      p.aberta = b.aberta;
    }
    // Só senha manual: o celular não pega senha pelo QR; o balcão emite (v174).
    if ('manual' in b) {
      if (typeof b.manual !== 'boolean') throw new HttpError(400, 'Opção inválida.');
      p.manual = b.manual;
    }
    // Como o celular prova que está no terreiro: localização, QR do dia ou os dois (v234).
    if ('modo' in b) {
      if (!MODOS_FILA.includes(b.modo)) throw new HttpError(400, 'Modo da fila inválido.');
      p.modo = b.modo;
    }
    if ('limite' in b) {
      const n = b.limite === null || b.limite === '' ? null : Number(b.limite);
      if (n !== null && (!Number.isInteger(n) || n < 0 || n > LIMITE_MAX)) throw new HttpError(400, `O limite vai de 0 a ${LIMITE_MAX} (vazio = sem limite).`);
      p.limite = n;
    }
    return db.rpc('fila_config', p);
  }
  // filaBalcao: senha emitida por quem controla a fila (sem celular, sem localização, também com a fila fechada).
  return db.rpc('fila_entrar', { data, tipo: validarTipo(b.tipo), nome: validarNome(b.nome), telefone: validarTelefone(b.telefone), balcao: true });
}
