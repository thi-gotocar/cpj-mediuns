// Festa de Iemanjá (aba Financeiro, bloco próprio): quem da corrente e dos alunos já pagou pelos dois links de pagamento
// da conta A do ASAAS (Integral e Pagamento Parcial), feitos no próprio ASAAS. O admin (ASAAS → Editar) desliga as consultas
// ou troca o período e as descrições dos dois links (festa_leitura); sem nada gravado, vale o PADRAO daqui.
// O ASAAS não filtra cobranças por link: o app acha os links pelo nome (GET /paymentLinks?name=), lê as cobranças da conta A
// criadas no período e fica com as do link (campo paymentLink) ou com a descrição de um dos dois nomes.
// Ler tudo num pedido só passava do tempo do ASAAS; por isso a leitura é incremental: cada pedido varre algumas
// semanas a partir de onde parou (festa_leitura.varrido_ate), guarda as cobranças da festa (festa_cobrancas) e confere de
// novo as pendentes. Enquanto não chegar ao fim do período (ou a hoje), a resposta vem com completo: false e a tela pede de novo.
// A pessoa é achada pela referência do cliente que o app criou ('p:'/'a:') ou pelo hash do CPF (nada é decifrado).
// Situação de cada pessoa: pago (alguma cobrança paga), pendente (gerou e não pagou) ou sem link (nem gerou).
//
//   GET /api/oferendas?lista=festaIemanja → { config, podeEditar, periodo: { de, ate }, completo, parou, varridoAte, atualizadoEm,
//       avisos, pessoas: [...], fora: [...] }; desligada: só { desligado: true, config, podeEditar }, sem chamar o ASAAS.
//   POST /api/oferendas { acao: 'festaIemanja', ativo, de, ate, integral, parcial } — salva; período ou descrição diferente
//       apaga o que já foi lido e a próxima leitura recomeça do início do período.
//   Ver: quem vê a aba ASAAS (root e Admin financeiro); salvar: ASAAS → Editar.

import { HttpError, hojeBR } from './http.js';
import { db } from './db.js';
import { chamarAsaas, clientesAsaas } from './asaas.js';
import { pode } from '../../shared/permissoes.js';

const FESTA = 'iemanja2026';
// Período (data de criação da cobrança no ASAAS, inclusive) e descrições dos links, quando o admin não gravou outros.
const PADRAO = {
  ativo: true, de: '2026-10-15', ate: '2026-12-15',
  nomes: { integral: 'FESTA DE IEMANJÁ 2026 - Integral', parcial: 'FESTA DE IEMANJÁ 2026 - Pagamento Parcial' },
};
const TIPOS = ['integral', 'parcial'];
const MAX_DIAS = 366;
const MAX_NOME = 120;
const PAGO = ['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH'];
const PENDENTE = ['PENDING', 'OVERDUE', 'AWAITING_RISK_ANALYSIS'];
const POR_PAGINA = 100;
const PAGINAS_JUNTAS = 3;
const JANELA_DIAS = 7;
const ESPERA_MS = 5000;
// Limite da função: 15 s. Janela nova só começa até 5 s; página nova, até 10 s; clientes, até 11 s.
const NOVA_JANELA_MS = 5000;
const NOVA_PAGINA_MS = 10000;
const CLIENTES_MS = 11000;
const MAX_CONFERIR = 30;

// Sem acento, maiúsculas e espaços simples: "Festa de Iemanja 2026 -  integral" = "FESTA DE IEMANJÁ 2026 - Integral".
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();
const tipoDoNome = (s, cfg) => { const n = norm(s); return TIPOS.find((t) => n.startsWith(norm(cfg.nomes[t]))) || null; };
const dataValida = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d + 'T12:00:00Z')) && new Date(d + 'T12:00:00Z').toISOString().slice(0, 10) === d;
const maisDias = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);

// Configuração em uso: o que o admin gravou ou o padrão.
function configDe(c = {}) {
  return {
    ativo: c.ativo !== false, de: c.de || PADRAO.de, ate: c.ate || PADRAO.ate,
    nomes: { ...PADRAO.nomes, ...Object.fromEntries(TIPOS.filter((t) => c.nomes?.[t]).map((t) => [t, c.nomes[t]])) },
  };
}

// → { id do link: tipo } (uma busca por descrição).
async function linksDaFesta(cfg) {
  const links = {};
  await Promise.all(TIPOS.map(async (t) => {
    const r = await chamarAsaas('ASAAS', 'GET', `/paymentLinks?name=${encodeURIComponent(cfg.nomes[t])}&includeDeleted=true&limit=100`, null, ESPERA_MS);
    for (const l of r?.data || []) if (tipoDoNome(l.name, cfg) === t) links[String(l.id)] = t;
  }));
  return links;
}

// Cobrança do ASAAS → linha guardada (só as da festa; senão null).
function daFesta(pg, links, cfg) {
  const tipo = links[String(pg.paymentLink || '')] || tipoDoNome(pg.description, cfg);
  if (!tipo) return null;
  const status = pg.deleted ? 'outro' : PAGO.includes(pg.status) ? 'pago' : PENDENTE.includes(pg.status) ? 'pendente' : 'outro';
  return { id: String(pg.id), customer: String(pg.customer || ''), tipo, status, valor: Number(pg.value) || 0,
    vencimento: pg.dueDate || null, pagoEm: pg.clientPaymentDate || pg.paymentDate || null,
    link: /^https:\/\//.test(pg.invoiceUrl || '') ? pg.invoiceUrl : '', criado: String(pg.dateCreated || '').slice(0, 10) || null };
}

// Cobranças criadas entre de e ate (inclusive). → lista, ou null se não deu tempo de ler a janela inteira.
async function janela(de, ate, t0) {
  const base = `/payments?${encodeURIComponent('dateCreated[ge]')}=${de}&${encodeURIComponent('dateCreated[le]')}=${ate}&limit=${POR_PAGINA}`;
  const pagina = (n) => chamarAsaas('ASAAS', 'GET', `${base}&offset=${n * POR_PAGINA}`, null, ESPERA_MS);
  const p0 = await pagina(0);
  const lista = [...(p0?.data || [])];
  if (!p0?.hasMore) return lista;
  const total = Number(p0.totalCount) || 0;
  let n = 1;
  for (;;) {
    if (Date.now() - t0 > NOVA_PAGINA_MS) return null;
    const qtd = total ? Math.min(PAGINAS_JUNTAS, Math.ceil(total / POR_PAGINA) - n) : 1;
    if (qtd <= 0) return lista;
    const rs = await Promise.all(Array.from({ length: qtd }, (_, i) => pagina(n + i)));
    rs.forEach((r) => lista.push(...(r?.data || [])));
    n += qtd;
    if (rs.some((r) => !r?.hasMore)) return lista;
  }
}

// Varre as janelas a partir de inicio até hoje ou até o tempo acabar. → { itens, varridoAte, completo, erro }
async function varrer(inicio, links, cfg, t0) {
  const hoje = [hojeBR(), cfg.ate].sort()[0];
  const itens = [];
  let varridoAte = null;
  let de = inicio;
  let erro = '';
  while (de <= hoje && Date.now() - t0 < NOVA_JANELA_MS) {
    const ate = [maisDias(de, JANELA_DIAS - 1), hoje].sort()[0];
    let lista;
    try { lista = await janela(de, ate, t0); } catch (e) { erro = e.message; break; }
    if (!lista) break;
    lista.forEach((pg) => { const c = daFesta(pg, links, cfg); if (c) itens.push(c); });
    varridoAte = ate;
    de = maisDias(ate, 1);
  }
  return { itens, varridoAte, completo: de > hoje, erro };
}

// Confere de novo no ASAAS as pendentes guardadas (podem ter sido pagas ou excluídas), de 10 em 10 enquanto houver tempo.
async function conferirPendentes(guardadas, links, cfg, t0) {
  const pend = guardadas.filter((c) => c.status === 'pendente').slice(0, MAX_CONFERIR);
  const lidas = [];
  for (let i = 0; i < pend.length && Date.now() - t0 < NOVA_PAGINA_MS - 2000; i += 10) {
    lidas.push(...await Promise.all(pend.slice(i, i + 10).map((c) => chamarAsaas('ASAAS', 'GET', `/payments/${encodeURIComponent(c.id)}`, null, 4000)
      .then((pg) => daFesta(pg, links, cfg) || { ...c, status: 'outro' }, () => null))));
  }
  return lidas.filter(Boolean);
}

const situacaoDe = (cs) => (cs.some((c) => c.status === 'pago') ? 'pago' : cs.some((c) => c.status === 'pendente') ? 'pendente' : 'sem');

export async function festaIemanja(eu) {
  if (!pode(eu, 'asaas:ver')) throw new HttpError(403, 'Seu perfil não tem a aba ASAAS.');
  const t0 = Date.now();
  const leitura = await db.rpc('festa_ler', { festa: FESTA });
  const cfg = configDe(leitura.config);
  const base = { config: cfg, podeEditar: pode(eu, 'asaas:editar') };
  if (!cfg.ativo) return { ...base, desligado: true };
  if (!process.env.ASAAS_API_KEY) throw new HttpError(400, 'A conta A do ASAAS não está configurada na Vercel.');
  const gente = await db.rpc('festa_gente');
  const avisos = [];
  let links = leitura.links || {};
  let linksNovos = null;
  try { linksNovos = await linksDaFesta(cfg); links = { ...links, ...linksNovos }; } catch (e) { avisos.push('Não deu para ler os links no ASAAS agora: ' + e.message); }
  const varredura = await varrer(leitura.varridoAte || cfg.de, links, cfg, t0);
  // Só depois de chegar ao fim (no começo, a varredura tem prioridade e já traz a situação de cada cobrança que lê).
  const conferidas = varredura.completo ? await conferirPendentes(leitura.cobrancas, links, cfg, t0) : [];
  const novas = [...conferidas, ...varredura.itens];
  if (novas.length || varredura.varridoAte || linksNovos) {
    await db.rpc('festa_salvar', { festa: FESTA, itens: novas, ...(varredura.varridoAte ? { varridoAte: varredura.varridoAte } : {}), ...(linksNovos ? { links } : {}) });
  }
  if (varredura.erro) avisos.push(varredura.erro);
  const achados = new Set(Object.values(links));
  TIPOS.filter((t) => !achados.has(t)).forEach((t) => avisos.push(`Link "${cfg.nomes[t]}" não encontrado no ASAAS; valem só as cobranças com essa descrição.`));

  const porId = new Map(leitura.cobrancas.map((c) => [c.id, c]));
  novas.forEach((c) => porId.set(c.id, c));
  const validas = [...porId.values()].filter((c) => c.status === 'pago' || c.status === 'pendente');

  const clientes = await clientesAsaas('A', validas.map((c) => c.customer), { ms: 3000, ate: t0 + CLIENTES_MS });
  const porChave = new Map(gente.map((g) => [g.chave, g]));
  const porHash = new Map(gente.filter((g) => g.hash).map((g) => [g.hash, g]));
  const deQuem = new Map();   // chave da pessoa (ou 'c:<cliente>' de quem não está no cadastro) → cobranças
  const nomeFora = new Map();
  for (const { customer, criado, ...c } of validas) {
    const cli = clientes.get(customer) || {};
    const g = porChave.get(cli.referencia) || (cli.cpfHash && porHash.get(cli.cpfHash)) || null;
    const k = g ? g.chave : 'c:' + customer;
    if (!g) nomeFora.set(k, { nome: cli.nome || 'Cliente ainda não lido do ASAAS', celular: cli.telefone || '' });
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
  return {
    ...base, periodo: { de: cfg.de, ate: cfg.ate }, completo: varredura.completo, parou: !!varredura.erro, varridoAte: varredura.varridoAte || leitura.varridoAte || null,
    atualizadoEm: new Date().toISOString(), avisos, pessoas, fora,
  };
}

// Interruptor, período e descrições (ASAAS → Editar).
export async function acaoFesta(eu, b) {
  if (!pode(eu, 'asaas:editar')) throw new HttpError(403, 'Seu perfil só pode olhar a aba ASAAS.');
  if (typeof b.ativo !== 'boolean') throw new HttpError(400, 'Informe se as consultas ficam ligadas.');
  const de = String(b.de || '');
  const ate = String(b.ate || '');
  if (!dataValida(de) || !dataValida(ate)) throw new HttpError(400, 'Informe a data inicial e a final do período.');
  if (de > ate) throw new HttpError(400, 'A data inicial é depois da final.');
  if ((Date.parse(ate) - Date.parse(de)) / 86400000 > MAX_DIAS) throw new HttpError(400, 'Período de no máximo 1 ano.');
  const nomes = {};
  for (const t of TIPOS) {
    const n = String(b[t] || '').replace(/\s+/g, ' ').trim();
    if (n.length < 3) throw new HttpError(400, `Informe a descrição do link ${t === 'integral' ? 'Integral' : 'Pagamento Parcial'}.`);
    if (n.length > MAX_NOME) throw new HttpError(400, `Descrição com no máximo ${MAX_NOME} letras.`);
    nomes[t] = n;
  }
  if (norm(nomes.integral) === norm(nomes.parcial)) throw new HttpError(400, 'As duas descrições estão iguais.');
  const antes = configDe((await db.rpc('festa_ler', { festa: FESTA })).config);
  const recomecar = antes.de !== de || antes.ate !== ate || TIPOS.some((t) => norm(antes.nomes[t]) !== norm(nomes[t]));
  await db.rpc('festa_config', { festa: FESTA, ativo: b.ativo, de, ate, nomes, recomecar });
  return { ok: true, recomecou: recomecar };
}
