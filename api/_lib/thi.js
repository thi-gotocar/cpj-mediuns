// Aba Thi (só o admin root): conferência dos pagamentos da Festa de Iemanjá direto no ASAAS (conta A), nos links
// Pagamento Parcial e Integral. Consulta ao vivo: nada é gravado e o que o ASAAS devolve vai inteiro para a tela.
// O ASAAS não filtra cobranças por link: o app lê as cobranças criadas desde INICIO (ou do início do período da festa,
// o que vier antes) até hoje e fica com as que têm o paymentLink de um dos links. Em pedaços, para caber nos 15 s da função.
//
//   GET /api/oferendas?lista=thi[&desde=AAAA-MM-DD] → { periodo: { de, ate }, links: { parcial: [link], integral: [link] },
//       pagamentos: [cobrança + { tipo }], proximo: 'AAAA-MM-DD' (de onde continuar) | null }
//   GET /api/oferendas?lista=thi&clientes=<id,id,...> → { clientes: { <id>: cliente | { erro } },   (até MAX_CLIENTES)
//       cadastro: { <id>: { nome, grupo, turma, como: 'cpf' | 'nome' } | null (ninguém) } } — a mesma ligação da Festa (Financeiro)
import { HttpError, hojeBR } from './http.js';
import { db } from './db.js';
import { chamarAsaas } from './asaas.js';
import { FESTA, configDe, tipoDoNome, janela, maisDias, ligacao } from './festaIemanja.js';
import { hashCpf } from './cpf.js';
import { pode } from '../../shared/permissoes.js';

const INICIO = '2026-10-01';
const TIPOS = ['parcial', 'integral'];
const JANELA_DIAS = 7;
const NOVA_JANELA_MS = 5000;
const ESPERA_MS = 5000;
const MAX_CLIENTES = 20;
const LOTE = 10;

export async function consultaThi(eu, query = {}) {
  if (!pode(eu, 'usuarios:gerenciar')) throw new HttpError(403, 'Só o admin root vê esta aba.');
  if (!process.env.ASAAS_API_KEY) throw new HttpError(400, 'A conta A do ASAAS não está configurada na Vercel.');
  return query.clientes ? clientes(String(query.clientes)) : pagamentos(String(query.desde || ''));
}

async function pagamentos(desde) {
  const t0 = Date.now();
  const cfg = configDe((await db.rpc('festa_ler', { festa: FESTA })).config);
  const hoje = hojeBR();
  const inicio = [INICIO, cfg.de].sort()[0];
  const links = { parcial: [], integral: [] };
  const tipoDoLink = new Map();
  await Promise.all(TIPOS.map(async (t) => {
    const r = await chamarAsaas('ASAAS', 'GET', `/paymentLinks?name=${encodeURIComponent(cfg.nomes[t])}&includeDeleted=true&limit=100`, null, ESPERA_MS);
    for (const l of r?.data || []) {
      if (tipoDoNome(l.name, cfg) !== t) continue;
      links[t].push(l);
      tipoDoLink.set(String(l.id), t);
    }
  }));
  const lidos = [];
  let de = /^\d{4}-\d{2}-\d{2}$/.test(desde) && desde > inicio ? desde : inicio;
  // Sem nenhum link não há o que procurar.
  if (!tipoDoLink.size) de = maisDias(hoje, 1);
  while (de <= hoje && Date.now() - t0 < NOVA_JANELA_MS) {
    const ate = [maisDias(de, JANELA_DIAS - 1), hoje].sort()[0];
    const lista = await janela(de, ate, t0);
    if (!lista) break;
    for (const pg of lista) {
      const tipo = tipoDoLink.get(String(pg.paymentLink || ''));
      if (tipo) lidos.push({ ...pg, tipo });
    }
    de = maisDias(ate, 1);
  }
  return { periodo: { de: inicio, ate: hoje }, links, pagamentos: lidos, proximo: de <= hoje ? de : null };
}

async function clientes(texto) {
  const ids = [...new Set(texto.split(',').filter((id) => /^[A-Za-z0-9_-]{1,60}$/.test(id)))].slice(0, MAX_CLIENTES);
  const achados = {};
  for (let i = 0; i < ids.length; i += LOTE) {
    await Promise.all(ids.slice(i, i + LOTE).map(async (id) => {
      try { achados[id] = await chamarAsaas('ASAAS', 'GET', `/customers/${encodeURIComponent(id)}`, null, ESPERA_MS); } catch (e) { achados[id] = { erro: e.message }; }
    }));
  }
  const gente = await db.rpc('festa_gente');
  const porHash = new Map(gente.filter((g) => g.hash).map((g) => [g.hash, g]));
  const cadastro = {};
  for (const [id, c] of Object.entries(achados)) {
    if (c.erro) continue;
    const cpf = String(c.cpfCnpj || '').replace(/\D/g, '');
    let cpfHash = '';
    if (cpf.length === 11) { try { cpfHash = hashCpf(cpf); } catch { /* sem CPF_CHAVE: só pelo nome */ } }
    const { g, como } = ligacao({ nome: String(c.name || ''), cpfHash }, porHash, gente);
    cadastro[id] = g ? { nome: g.nome, grupo: g.grupo, turma: g.turma || '', como } : null;
  }
  return { clientes: achados, cadastro };
}
