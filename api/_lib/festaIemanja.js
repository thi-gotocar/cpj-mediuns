// Festa de Iemanjá (aba Financeiro, bloco próprio): quem da corrente e dos alunos já pagou pelos dois links de pagamento
// da conta A do ASAAS ("FESTA DE IEMANJÁ 2026 - Integral" e "... - Pagamento Parcial"), feitos no próprio ASAAS.
// O ASAAS não filtra cobranças por link: o app acha os links pelo nome (GET /paymentLinks?name=), lê as cobranças da conta A
// criadas desde DESDE e fica com as do link (campo paymentLink) ou com a descrição de um dos dois nomes.
// A pessoa é achada pela referência do cliente que o app criou ('p:'/'a:') ou pelo hash do CPF (nada é decifrado).
// Situação de cada pessoa: pago (alguma cobrança paga), pendente (gerou e não pagou) ou sem link (nem gerou).
// Não guarda nada: lê o ASAAS a cada abertura do bloco (os clientes já lidos ficam em asaas_clientes_info).
//
//   GET /api/oferendas?lista=festaIemanja → { links: [{ tipo, nome, achado }], avisos, pessoas: [...], fora: [...] }
//   Só quem vê a aba ASAAS (root e Admin financeiro).

import { HttpError } from './http.js';
import { db } from './db.js';
import { chamarAsaas, clientesAsaas } from './asaas.js';
import { pode } from '../../shared/permissoes.js';

const LINKS = [
  { tipo: 'integral', nome: 'FESTA DE IEMANJÁ 2026 - Integral' },
  { tipo: 'parcial', nome: 'FESTA DE IEMANJÁ 2026 - Pagamento Parcial' },
];
const BUSCA_LINK = 'FESTA DE IEMANJÁ 2026';
const DESDE = '2026-01-01';
const PAGO = ['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH'];
const PENDENTE = ['PENDING', 'OVERDUE', 'AWAITING_RISK_ANALYSIS'];
const POR_PAGINA = 100;
const PAGINAS_JUNTAS = 5;
const MAX_PAGINAS = 30;
const TEMPO_PAGINAS_MS = 9000;
const ESPERA_MS = 5000;

// Sem acento, maiúsculas e espaços simples: "Festa de Iemanja 2026 -  integral" = "FESTA DE IEMANJÁ 2026 - Integral".
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();
const tipoDoNome = (s) => { const n = norm(s); return LINKS.find((l) => n === norm(l.nome) || n.startsWith(norm(l.nome)))?.tipo || null; };

async function linksDaFesta() {
  const r = await chamarAsaas('ASAAS', 'GET', `/paymentLinks?name=${encodeURIComponent(BUSCA_LINK)}&includeDeleted=true&limit=100`, null, ESPERA_MS);
  const porId = new Map();
  for (const l of r?.data || []) {
    const tipo = tipoDoNome(l.name);
    if (tipo) porId.set(String(l.id), tipo);
  }
  return porId;
}

// Cobranças da conta A criadas desde DESDE, páginas de 100, 5 ao mesmo tempo. → { lista, cortado }
async function cobrancas(limite) {
  const base = `/payments?${encodeURIComponent('dateCreated[ge]')}=${DESDE}&limit=${POR_PAGINA}`;
  const pagina = (n) => chamarAsaas('ASAAS', 'GET', `${base}&offset=${n * POR_PAGINA}`, null, ESPERA_MS);
  const lista = [];
  const p0 = await pagina(0);
  lista.push(...(p0?.data || []));
  if (!p0?.hasMore) return { lista, cortado: false };
  const total = Number(p0.totalCount) || 0;
  const precisa = total ? Math.ceil(total / POR_PAGINA) : MAX_PAGINAS + 1;
  const paginas = Math.min(precisa, MAX_PAGINAS);
  let n = 1;
  let acabou = false;
  while (n < paginas && !acabou && Date.now() < limite) {
    const rodada = Array.from({ length: Math.min(PAGINAS_JUNTAS, paginas - n) }, (_, i) => n + i);
    const rs = await Promise.all(rodada.map(pagina));
    rs.forEach((r) => lista.push(...(r?.data || [])));
    n += rodada.length;
    if (rs.some((r) => !r?.hasMore)) acabou = true;
  }
  return { lista, cortado: !acabou && n < precisa };
}

const situacaoDe = (cs) => (cs.some((c) => c.status === 'pago') ? 'pago' : cs.some((c) => c.status === 'pendente') ? 'pendente' : 'sem');

export async function festaIemanja(eu) {
  if (!pode(eu, 'asaas:ver')) throw new HttpError(403, 'Seu perfil não tem a aba ASAAS.');
  if (!process.env.ASAAS_API_KEY) throw new HttpError(400, 'A conta A do ASAAS não está configurada na Vercel.');
  const limite = Date.now() + TEMPO_PAGINAS_MS;
  const [porLink, { lista, cortado }, gente] = await Promise.all([linksDaFesta(), cobrancas(limite), db.rpc('festa_gente')]);
  const avisos = [];
  if (cortado) avisos.push('Muitas cobranças na conta A; a lista pode estar incompleta. Toque em Atualizar de novo.');
  const achados = new Set(porLink.values());
  const links = LINKS.map((l) => ({ tipo: l.tipo, nome: l.nome, achado: achados.has(l.tipo) }));
  LINKS.filter((l) => !achados.has(l.tipo)).forEach((l) => avisos.push(`Link "${l.nome}" não encontrado no ASAAS; valem só as cobranças com essa descrição.`));

  const daFesta = lista.filter((pg) => !pg.deleted).map((pg) => {
    const tipo = porLink.get(String(pg.paymentLink || '')) || tipoDoNome(pg.description);
    if (!tipo) return null;
    const status = PAGO.includes(pg.status) ? 'pago' : PENDENTE.includes(pg.status) ? 'pendente' : null;
    return status && { id: String(pg.id), customer: pg.customer, tipo, status, valor: Number(pg.value) || 0,
      vencimento: pg.dueDate || null, pagoEm: pg.clientPaymentDate || pg.paymentDate || null,
      link: /^https:\/\//.test(pg.invoiceUrl || '') ? pg.invoiceUrl : '' };
  }).filter(Boolean);

  const clientes = await clientesAsaas('A', daFesta.map((c) => c.customer), { ms: 4000 });
  const porChave = new Map(gente.map((g) => [g.chave, g]));
  const porHash = new Map(gente.filter((g) => g.hash).map((g) => [g.hash, g]));
  const deQuem = new Map();   // chave da pessoa (ou 'c:<cliente>' de quem não está no cadastro) → cobranças
  const nomeFora = new Map();
  for (const { customer, ...c } of daFesta) {
    const cli = clientes.get(customer) || {};
    const g = porChave.get(cli.referencia) || (cli.cpfHash && porHash.get(cli.cpfHash)) || null;
    const k = g ? g.chave : 'c:' + customer;
    if (!g) nomeFora.set(k, { nome: cli.nome || 'Sem nome no ASAAS', celular: cli.telefone || '' });
    if (!deQuem.has(k)) deQuem.set(k, []);
    deQuem.get(k).push(c);
  }
  const pessoas = gente.map(({ chave, grupo, nome, celular }) => {
    const cs = deQuem.get(chave) || [];
    return { chave, grupo, nome, celular, situacao: situacaoDe(cs), cobrancas: cs };
  });
  const fora = [...nomeFora.entries()].map(([chave, f]) => {
    const cs = deQuem.get(chave);
    return { chave, grupo: 'fora', ...f, situacao: situacaoDe(cs), cobrancas: cs };
  }).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  return { atualizadoEm: new Date().toISOString(), links, avisos, pessoas, fora };
}
