// Festa de Iemanjá (sub-aba Iemanjá das Oferendas): quem da corrente e dos alunos já pagou pelos dois links de pagamento
// da conta A do ASAAS (Integral e Pagamento Parcial), feitos no próprio ASAAS. O admin (ASAAS → Editar) desliga as consultas
// ou troca o período e as descrições dos dois links (festa_leitura); sem nada gravado, vale o PADRAO daqui.
// O ASAAS não filtra cobranças por link: o app acha os links pelo nome (GET /paymentLinks?name=), lê as cobranças da conta A
// criadas no período e fica com as do link (campo paymentLink) ou com a descrição de um dos dois nomes.
// Ler tudo num pedido só passava do tempo do ASAAS; por isso a leitura é incremental: cada pedido varre algumas
// semanas a partir de onde parou (festa_leitura.varrido_ate), guarda as cobranças da festa (festa_cobrancas) e confere de
// novo as pendentes. Enquanto não chegar ao fim do período (ou a hoje), a resposta vem com completo: false e a tela pede de novo.
// A pessoa é achada pelo hash do CPF da cobrança (quem pagou; nada é decifrado); sem ele, pelo nome, se só uma combina e o CPF do Perfil dela não for outro. A etiqueta do cliente ('p:'/'a:') não entra.
// Situação de cada pessoa: pago (alguma cobrança paga), diferenca (só pagou o sinal: veja SINAL), pendente (gerou e não pagou)
// ou sem link (nem gerou).
// Cache: a leitura guardada vale 10 minutos (VALIDADE_MS) ou, depois do fim do período, até as 9h do dia seguinte (leituraVale); dentro dela, a resposta sai só do banco. Vencida, o primeiro pedido
// reserva a leitura (festa_reservar, 30 s) e lê o ASAAS; os outros, ao mesmo tempo, recebem o que está guardado. O Atualizar
// do admin (?atualizar=1) lê sempre. Com ?guardado=1 nunca lê: responde o que está no banco. Resposta sem leitura e com a
// guardada vencida leva velha: true, e a tela mostra o que veio enquanto pede de novo.
// Quem vê: o admin (aba ASAAS) vê tudo; a corrente e os alunos (fora o grupo Oferenda) veem só nome, grupo, turma e situação,
// sem valores, links, telefone nem quem pagou fora do cadastro.
//
//   GET /api/oferendas?lista=festaIemanja[&atualizar=1] → admin: { admin: true, config, podeEditar, periodo: { de, ate }, completo,
//       parou, varridoAte, atualizadoEm, avisos, pessoas: [...], fora: [...] }; desligada: { admin: true, desligado: true, config,
//       podeEditar }, sem chamar o ASAAS. Os outros: { admin: false, periodo, completo, atualizadoEm, pessoas: [{ grupo, turma?, nome,
//       situacao }] } (responsável por oferenda: também chave) ou { admin: false, desligado: true }. Todos: encerrada: true depois do fim do período (sem pagar nem desconto: cobrança nova não seria lida), pagar: { link, valor } | null (botão para pagar) e
//       minha: { situacao, semCpf, faturas: [{ tipo, valor, vencimento, link }], desconto: { link, valor } | null } | null — de quem
//       está vendo, se está no cadastro: semCpf (sem CPF no Perfil, o pagamento não é ligado a ela), as faturas das próprias
//       cobranças pendentes e, para quem só pagou o sinal, o link Parcial para pagar a diferença. Só o admin recebe sinal
//       (quantas pessoas pagaram o sinal), estornados (quantas tiveram cobrança do sinal estornada) e a situação diferenca na lista; para os outros, ela sai como pendente.
//   GET ...&geral=1 (aba Geral, no lote ?lista=geral&partes=festa): com o bloco fora da Geral, só { admin, pagar, geral: false,
//       soGeral: true }; ligado, a resposta de sempre, mas só com o que está guardado (nunca lê o ASAAS).
//   POST /api/oferendas { acao: 'festaDinheiro', chave, pago } — marca/desmarca quem pagou em dinheiro (vale como pago; admin
//       recebe dinheiro: true na pessoa).
//   POST /api/oferendas { acao: 'festaGeral', geral } — o bloco aparece também na aba Geral (só para quem deve, com o botão de pagar).
//   POST /api/oferendas { acao: 'festaIemanja', ativo, de, ate, integral, parcial, pagarLink, pagarValor } — salva; período ou descrição diferente
//       apaga o que já foi lido e a próxima leitura recomeça do início do período.
//   Salvar: ASAAS → Editar.

import { HttpError, hojeBR } from './http.js';
import { db } from './db.js';
import { chamarAsaas, clientesAsaas, corteDiario, nomeContem } from './asaas.js';
import { PREFIXO, varAsaas } from './asaasEnv.js';
import { pode } from '../../shared/permissoes.js';

export const FESTA = 'iemanja2026';
// Período (data de criação da cobrança no ASAAS, inclusive) e descrições dos links, quando o admin não gravou outros.
const PADRAO = {
  ativo: true, de: '2026-10-15', ate: '2026-12-15',
  nomes: { integral: 'FESTA DE IEMANJÁ 2026 - Integral', parcial: 'FESTA DE IEMANJÁ 2026 - Pagamento Parcial' },
  // Botão "Pagar a festa" da sub-aba Iemanjá: o link de pagamento do ASAAS (o Integral) e o valor mostrado no botão (vazio = sem botão).
  pagarLink: '', pagarValor: null,
};
const TIPOS = ['integral', 'parcial'];
// Sinal: qualquer cobrança paga pelo link OFERENDA MATA 08/11 (conta A; sem olhar valor nem data; estornada não conta). Quem pagou tem o
// abatimento e paga só a diferença pelo link Parcial da festa (hoje de R$ 70), cujo endereço e valor o app lê no ASAAS
// (links._parcial). A lista é fixa: o nome do link e a data de início ficam aqui, fora da configuração. Desse link, o app guarda
// as pagas e as estornadas (status 'estornado', só para o admin ver quantas e quem); as outras não contam para a festa.
// A leitura começa no que vier antes: o início do período da festa ou SINAL.de (as cobranças da Mata começaram em outubro);
// Integral e Parcial continuam valendo só a partir do início do período.
const SINAL = { nome: 'OFERENDA MATA 08/11', de: '2026-10-01' };
const ESTORNO = ['REFUNDED', 'REFUND_REQUESTED', 'REFUND_IN_PROGRESS', 'CHARGEBACK_REQUESTED', 'CHARGEBACK_DISPUTE', 'AWAITING_CHARGEBACK_REVERSAL'];
const ehSinal = (c) => c.tipo === 'sinal' && c.status === 'pago';
const inicioLeitura = (cfg) => [cfg.de, SINAL.de].sort()[0];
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
const MAX_CONFERIR_ENCERRADA = 100;   // com 1 leitura por dia, confere mais pendentes de uma vez
const VALIDADE_MS = 10 * 60 * 1000;

// Sem acento, maiúsculas e espaços simples: "Festa de Iemanja 2026 -  integral" = "FESTA DE IEMANJÁ 2026 - Integral".
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();
// A única pessoa do cadastro cujo nome contém o do cliente (ou o contrário); só com nome de 2 palavras ou mais. Mais de uma: null.
function pelaNome(nome, gente) {
  if (norm(nome).split(' ').length < 2) return null;
  const achadas = gente.filter((g) => nomeContem(g.nome, nome));
  return achadas.length === 1 ? achadas[0] : null;
}
// Como o cliente da cobrança é ligado à pessoa do cadastro: pelo hash do CPF, senão pelo nome — menos quando os dois têm CPF e
// são diferentes (é outra pessoa de nome parecido). → { g, como: 'cpf' | 'nome' | null }
export function ligacao(cli, porHash, gente) {
  const doCpf = cli.cpfHash ? porHash.get(cli.cpfHash) : null;
  if (doCpf) return { g: doCpf, como: 'cpf' };
  const doNome = pelaNome(cli.nome, gente);
  const outroCpf = !!cli.cpfHash && !!doNome?.hash && doNome.hash !== cli.cpfHash;
  return doNome && !outroCpf ? { g: doNome, como: 'nome' } : { g: null, como: null };
}
export const tipoDoNome = (s, cfg) => { const n = norm(s); return TIPOS.find((t) => n.startsWith(norm(cfg.nomes[t]))) || (n.startsWith(norm(SINAL.nome)) ? 'sinal' : null); };
const dataValida = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d + 'T12:00:00Z')) && new Date(d + 'T12:00:00Z').toISOString().slice(0, 10) === d;
// Link de pagamento do ASAAS (página do link: /c/<código>).
const linkAsaas = (u) => /^https:\/\/(www|sandbox)\.asaas\.com\/[A-Za-z0-9/_-]+$/.test(u);
export const maisDias = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);

const encerrada = (cfg, agora = new Date()) => hojeBR(agora) > cfg.ate;
// Se a leitura guardada ainda vale. Com o período encerrado não nasce cobrança da festa: só as pendentes mudam, e basta 1 leitura por dia.
export function leituraVale(atualizadoEm, cfg, agora = new Date()) {
  if (!atualizadoEm) return false;
  const em = Date.parse(atualizadoEm);
  return encerrada(cfg, agora) ? em >= corteDiario(agora).getTime() : agora.getTime() - em < VALIDADE_MS;
}

// O botão de pagar (link fixo do ASAAS, o mesmo para todos). Depois do fim do período ele some: a cobrança nova não seria lida.
export const botaoPagar = (cfg, agora = new Date()) => (cfg.pagarLink && !encerrada(cfg, agora) ? { link: cfg.pagarLink, valor: cfg.pagarValor || 0 } : null);

// Configuração em uso: o que o admin gravou ou o padrão.
export function configDe(c = {}) {
  return {
    ativo: c.ativo !== false, de: c.de || PADRAO.de, ate: c.ate || PADRAO.ate,
    nomes: { ...PADRAO.nomes, ...Object.fromEntries(TIPOS.filter((t) => c.nomes?.[t]).map((t) => [t, c.nomes[t]])) },
    // Sem nada gravado vale o padrão; gravado vazio ('') tira o botão.
    pagarLink: c.pagarLink ?? PADRAO.pagarLink, pagarValor: c.pagarValor ?? PADRAO.pagarValor,
    // geral: o bloco aparece também na aba Geral, só para quem deve (começa desligado).
    geral: c.geral === true,
  };
}

// → { id do link: tipo, _parcial?: { link, valor } } (uma busca por descrição). _parcial: o link Parcial ativo, para quem
// pagou o sinal pagar a diferença. Lê também o link do sinal (tipo 'sinal').
async function linksDaFesta(cfg) {
  const links = {};
  const nomes = { ...cfg.nomes, sinal: SINAL.nome };
  await Promise.all([...TIPOS, 'sinal'].map(async (t) => {
    const r = await chamarAsaas(PREFIXO.A, 'GET', `/paymentLinks?name=${encodeURIComponent(nomes[t])}&includeDeleted=true&limit=100`, null, ESPERA_MS);
    for (const l of r?.data || []) {
      if (tipoDoNome(l.name, cfg) !== t) continue;
      links[String(l.id)] = t;
      if (t === 'parcial' && !l.deleted && l.active !== false && /^https:\/\//.test(l.url || '')) links._parcial = { link: l.url, valor: Number(l.value) || 0 };
    }
  }));
  return links;
}

// Cobrança do ASAAS → linha guardada (só as da festa; senão null).
function daFesta(pg, links, cfg) {
  const tipo = links[String(pg.paymentLink || '')] || tipoDoNome(pg.description, cfg);
  if (!tipo) return null;
  const status = pg.deleted ? 'outro' : PAGO.includes(pg.status) ? 'pago' : PENDENTE.includes(pg.status) ? 'pendente'
    : tipo === 'sinal' && ESTORNO.includes(pg.status) ? 'estornado' : 'outro';
  if (tipo === 'sinal' && status !== 'pago' && status !== 'estornado') return null;
  if (tipo !== 'sinal' && String(pg.dateCreated || '').slice(0, 10) < cfg.de) return null;
  return { id: String(pg.id), customer: String(pg.customer || ''), tipo, status, valor: Number(pg.value) || 0,
    vencimento: pg.dueDate || null, pagoEm: pg.clientPaymentDate || pg.paymentDate || null,
    link: /^https:\/\//.test(pg.invoiceUrl || '') ? pg.invoiceUrl : '', criado: String(pg.dateCreated || '').slice(0, 10) || null };
}

// Cobranças criadas entre de e ate (inclusive). → lista, ou null se não deu tempo de ler a janela inteira.
export async function janela(de, ate, t0) {
  const base = `/payments?${encodeURIComponent('dateCreated[ge]')}=${de}&${encodeURIComponent('dateCreated[le]')}=${ate}&limit=${POR_PAGINA}`;
  const pagina = (n) => chamarAsaas(PREFIXO.A, 'GET', `${base}&offset=${n * POR_PAGINA}`, null, ESPERA_MS);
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
// Sorteadas a cada leitura: com mais que o limite, pegar sempre as primeiras deixava as outras pendentes para sempre.
async function conferirPendentes(guardadas, links, cfg, t0) {
  const pend = guardadas.filter((c) => c.status === 'pendente').map((c) => [Math.random(), c])
    .sort(([a], [b]) => a - b).slice(0, encerrada(cfg) ? MAX_CONFERIR_ENCERRADA : MAX_CONFERIR).map(([, c]) => c);
  const lidas = [];
  for (let i = 0; i < pend.length && Date.now() - t0 < NOVA_PAGINA_MS - 2000; i += 10) {
    lidas.push(...await Promise.all(pend.slice(i, i + 10).map((c) => chamarAsaas(PREFIXO.A, 'GET', `/payments/${encodeURIComponent(c.id)}`, null, 4000)
      .then((pg) => daFesta(pg, links, cfg) || { ...c, status: 'outro' }, () => null))));
  }
  return lidas.filter(Boolean);
}

// emDinheiro: o admin marcou que a pessoa pagou (em geral, a diferença do sinal) em dinheiro; vale como pago.
const situacaoDe = (cs, emDinheiro = false) => (emDinheiro || cs.some((c) => c.status === 'pago' && !c.sinal) ? 'pago' : cs.some((c) => c.sinal) ? 'diferenca'
  : cs.some((c) => c.status === 'pendente') ? 'pendente' : 'sem');

// Lê o ASAAS a partir do que está guardado. → { novas, varredura, avisos, links }
async function lerAsaas(leitura, cfg, t0) {
  if (!varAsaas(PREFIXO.A, 'API_KEY')) throw new HttpError(400, 'A conta Compras do ASAAS não está configurada na Vercel.');
  const avisos = [];
  let links = leitura.links || {};
  let linksNovos = null;
  try {
    linksNovos = await linksDaFesta(cfg);
    links = { ...links, ...linksNovos };
    if (!linksNovos._parcial) delete links._parcial;
  } catch (e) { avisos.push('Não deu para ler os links no ASAAS agora: ' + e.message); }
  const varredura = await varrer(leitura.varridoAte || inicioLeitura(cfg), links, cfg, t0);
  // Só depois de chegar ao fim (no começo, a varredura tem prioridade e já traz a situação de cada cobrança que lê).
  const conferidas = varredura.completo ? await conferirPendentes(leitura.cobrancas, links, cfg, t0) : [];
  const novas = [...conferidas, ...varredura.itens];
  // Sempre grava (mesmo sem nada novo): marca a hora da leitura e solta a reserva.
  await db.rpc('festa_salvar', { festa: FESTA, itens: novas, ...(varredura.varridoAte ? { varridoAte: varredura.varridoAte } : {}), ...(linksNovos ? { links } : {}) });
  if (varredura.erro) avisos.push(varredura.erro);
  const achados = new Set(Object.values(links));
  TIPOS.filter((t) => !achados.has(t)).forEach((t) => avisos.push(`Link "${cfg.nomes[t]}" não encontrado no ASAAS; valem só as cobranças com essa descrição.`));
  return { novas, varredura, avisos, links };
}

export async function festaIemanja(eu, query = {}) {
  const admin = pode(eu, 'asaas:ver');
  if (!admin && (eu.grupoOferenda || (eu.grupo && eu.grupo !== 'alunos'))) throw new HttpError(403, 'Este acesso não vê a lista da festa.');
  const t0 = Date.now();
  const leitura = await db.rpc('festa_ler', { festa: FESTA });
  const cfg = configDe(leitura.config);
  const pagar = { pagar: botaoPagar(cfg), ...(encerrada(cfg) ? { encerrada: true } : {}) };
  const base = admin ? { admin: true, root: pode(eu, 'usuarios:gerenciar'), config: cfg, podeEditar: pode(eu, 'asaas:editar'), ...pagar, geral: cfg.geral } : { admin: false, ...pagar, geral: cfg.geral };
  // Pedido da aba Geral (?geral=1) com o bloco fora da Geral: responde só isso, sem ler nada (soGeral: as outras abas pedem de novo).
  if (query.geral === '1' && !cfg.geral) return { ...base, soGeral: true };
  if (!cfg.ativo) return { ...base, desligado: true };

  const fim = [hojeBR(), cfg.ate].sort()[0];
  const chegou = (v) => !!v && v >= fim;
  const fresca = leituraVale(leitura.atualizadoEm, cfg) && chegou(leitura.varridoAte);
  const forcar = admin && query.atualizar === '1';
  let ler = forcar;
  // Aba Geral (vai no lote dos blocos da Geral): nunca lê o ASAAS, para não segurar o lote; usa o que está guardado,
  // que a sub-aba Iemanjá atualiza (veja leituraVale).
  if (!fresca && !forcar && query.geral !== '1' && query.guardado !== '1') ler = !!(await db.rpc('festa_reservar', { festa: FESTA }))?.ok;
  let novas = [];
  let varredura = { completo: chegou(leitura.varridoAte), varridoAte: leitura.varridoAte || null, erro: '' };
  let avisos = [];
  let atualizadoEm = leitura.atualizadoEm || null;
  let links = leitura.links || {};
  if (ler) {
    ({ novas, varredura, avisos, links } = await lerAsaas(leitura, cfg, t0));
    atualizadoEm = new Date().toISOString();
  }

  const porId = new Map(leitura.cobrancas.map((c) => [c.id, c]));
  novas.forEach((c) => porId.set(c.id, c));
  // Estornadas (só as do sinal são guardadas) entram para achar a pessoa, mas não mudam a situação (situacaoDe).
  const validas = [...porId.values()].filter((c) => c.status === 'pago' || c.status === 'pendente' || c.status === 'estornado');
  const gente = await db.rpc('festa_gente');
  const dinheiro = new Set(leitura.dinheiro || []);
  // Sem leitura do ASAAS neste pedido, os clientes saem só do que está guardado (ate: 0 não busca nenhum).
  const clientes = await clientesAsaas('A', validas.map((c) => c.customer), ler ? { ms: 3000, ate: t0 + CLIENTES_MS } : { ate: 0 });
  const porHash = new Map(gente.filter((g) => g.hash).map((g) => [g.hash, g]));
  const deQuem = new Map();   // chave da pessoa (ou 'c:<cliente>' de quem não está no cadastro) → cobranças
  const nomeFora = new Map();
  for (const { customer, criado, ...c } of validas) {
    const cli = clientes.get(customer) || {};
    // Link genérico da festa: a baixa vai para quem pagou, pelo CPF da cobrança. A etiqueta do cliente (referencia) não entra.
    // Sem o CPF ligado (cobrança sem CPF ou pessoa sem CPF no Perfil): vale o nome, se só uma pessoa do cadastro combina;
    // a cobrança leva peloNome, para o root conferir.
    const { g, como } = ligacao(cli, porHash, gente);
    const k = g ? g.chave : 'c:' + customer;
    if (!g) nomeFora.set(k, { nome: cli.nome || 'Cliente ainda não lido do ASAAS', celular: cli.telefone || '' });
    if (!deQuem.has(k)) deQuem.set(k, []);
    deQuem.get(k).push({ ...c, ...(ehSinal(c) ? { sinal: true } : {}), ...(como === 'nome' ? { peloNome: true } : {}) });
  }
  const periodo = { de: cfg.de, ate: cfg.ate };
  const velha = !ler && !fresca ? { velha: true } : {};
  // A situação de quem está vendo (para o botão de pagar sumir de quem já pagou).
  const minhaChave = eu.alunoId ? 'a:' + eu.alunoId : eu.pessoaId ? 'p:' + eu.pessoaId : null;
  const eu_ = minhaChave && gente.find((g) => g.chave === minhaChave);
  const minhas = (eu_ && deQuem.get(minhaChave)) || [];
  const minhaSit = situacaoDe(minhas, dinheiro.has(minhaChave));
  const minha = eu_ ? {
    situacao: minhaSit, semCpf: !eu_.hash,
    faturas: minhas.filter((c) => c.status === 'pendente' && c.link).map(({ tipo, valor, vencimento, link }) => ({ tipo, valor, vencimento, link })),
    desconto: minhaSit === 'diferenca' && !encerrada(cfg) && links._parcial ? links._parcial : null,
  } : null;
  if (!admin) {
    // O responsável por uma oferenda recebe também a chave, para a situação aparecer junto do nome nos grupos.
    const responsavel = !!eu.pessoaId && (await db.rpc('iemanja_resumo')).some((ev) => !ev.abaId && ev.responsaveis.includes(eu.pessoaId));
    return { ...base, ...velha, periodo, minha, completo: varredura.completo, atualizadoEm, pessoas: gente.map(({ chave, grupo, turma, nome }) => {
      const sit = situacaoDe(deQuem.get(chave) || [], dinheiro.has(chave));
      return { ...(responsavel ? { chave } : {}), grupo,...(grupo === 'alunos' ? { turma: turma || '' } : {}), nome, situacao: sit === 'diferenca' ? 'pendente' : sit };
    }) };
  }
  const sinal = [...deQuem.values()].filter((cs) => cs.some((c) => c.sinal)).length;
  const estornados = [...deQuem.values()].filter((cs) => cs.some((c) => c.status === 'estornado')).length;
  const pessoas = gente.map(({ chave, grupo, turma, nome, celular }) => {
    const cs = deQuem.get(chave) || [];
    return { chave, grupo, ...(grupo === 'alunos' ? { turma: turma || '' } : {}), nome, celular, situacao: situacaoDe(cs, dinheiro.has(chave)),
      ...(dinheiro.has(chave) ? { dinheiro: true } : {}), cobrancas: cs };
  });
  const fora = [...nomeFora.entries()].map(([chave, f]) => {
    const cs = deQuem.get(chave);
    return { chave, grupo: 'fora', ...f, situacao: situacaoDe(cs), cobrancas: cs };
  }).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  return {
    ...base, ...velha, periodo, minha, sinal, estornados, completo: varredura.completo, parou: !!varredura.erro, varridoAte: varredura.varridoAte || leitura.varridoAte || null,
    atualizadoEm, avisos, pessoas, fora,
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
  const pagarLink = String(b.pagarLink || '').trim();
  if (pagarLink && !linkAsaas(pagarLink)) throw new HttpError(400, 'O link para pagar precisa ser um link do ASAAS (https://www.asaas.com/...).');
  const pagarValor = b.pagarValor === '' || b.pagarValor == null ? null : Number(String(b.pagarValor).replace(',', '.'));
  if (pagarValor !== null && !(pagarValor > 0 && pagarValor < 100000)) throw new HttpError(400, 'Valor do botão inválido.');
  const antes = configDe((await db.rpc('festa_ler', { festa: FESTA })).config);
  const recomecar = antes.de !== de || antes.ate !== ate || TIPOS.some((t) => norm(antes.nomes[t]) !== norm(nomes[t]));
  await db.rpc('festa_config', { festa: FESTA, ativo: b.ativo, de, ate, nomes, pagarLink, pagarValor, recomecar });
  return { ok: true, recomecou: recomecar };
}

// Pago em dinheiro (sub-aba Iemanjá; ASAAS → Editar): marca ou desmarca uma pessoa do cadastro.
// { chave: 'p:<id>' | 'a:<id>', pago } → { ok, dinheiro: [chaves] }
export async function acaoFestaDinheiro(eu, b) {
  if (!pode(eu, 'asaas:editar')) throw new HttpError(403, 'Seu perfil só pode olhar a aba ASAAS.');
  if (typeof b.pago !== 'boolean') throw new HttpError(400, 'Informe se marca ou desmarca.');
  const chave = String(b.chave || '');
  if (!/^[pa]:[0-9a-f-]{36}$/i.test(chave)) throw new HttpError(400, 'Escolha uma pessoa do cadastro.');
  if (b.pago && !(await db.rpc('festa_gente')).some((g) => g.chave === chave)) throw new HttpError(400, 'Pessoa não encontrada no cadastro.');
  const r = await db.rpc('festa_dinheiro', { festa: FESTA, chave, pago: b.pago });
  return { ok: true, dinheiro: r?.dinheiro || [] };
}

// Interruptor "Mostrar na aba Geral" (sub-aba Iemanjá; ASAAS → Editar).
export async function acaoFestaGeral(eu, b) {
  if (!pode(eu, 'asaas:editar')) throw new HttpError(403, 'Seu perfil só pode olhar a aba ASAAS.');
  if (typeof b.geral !== 'boolean') throw new HttpError(400, 'Informe se o bloco aparece na aba Geral.');
  await db.rpc('festa_geral', { festa: FESTA, geral: b.geral });
  return { ok: true, geral: b.geral };
}
