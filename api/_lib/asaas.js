// Integração com o ASAAS: Pix dos pedidos da aba Compras.
//
// O navegador nunca fala com o ASAAS e nunca diz o valor: ele pede "pagar o pedido nº N" e o backend
// soma as linhas da própria pessoa (da sessão) que ainda não estão pagas, cria a cobrança e devolve o QR.
// Só o webhook marca como pago, e só depois de conferir no ASAAS (GET /payments/:id) o status e o valor.
//
// Rotas (todas em api/oferendas, para não criar função nova):
//   POST ?webhook=asaas                          — o ASAAS avisa (token no cabeçalho asaas-access-token)
//   POST { acao: 'guias', op: 'pix', pedido, cpf? } — a pessoa gera o Pix do que pediu (cpf só na 1ª vez)
//   GET  ?lista=asaas                            — aba ASAAS (root e quem tem a aba no perfil): situação e cobranças
//   GET  ?lista=asaaswebhooks — Financeiro → Webhooks recebidos (ver webhooksAsaas)
//   GET  ?lista=asaaslinks[&ver=cobrancas|nomes] — Financeiro → Links do ASAAS (ver linksAsaas)
//   GET  ?lista=asaasbusca&q=&conta=             — aba ASAAS → Buscar (ver buscaAsaas)
//   POST { acao: 'asaas', op: 'ativar', ativo } · { acao: 'asaas', op: 'cancelar', id }   (root)
//        { acao: 'asaas', op: 'credito', chave: 'p:<pessoa>' | 'a:<aluno>', remover? }  — quem gera link com cartão de crédito e Pix
//        { acao: 'asaas', op: 'contatos', desde? }  — Atualizar contatos: busca de novo no ASAAS os clientes guardados (ver contatosAsaas)
//        { acao: 'asaas', op: 'grupo', pagamento, valor, de, ate, descricao, link, mensagem } · { op: 'convite', conta, id, enviado } → { em }  — Convite para o grupo (só o root)
//   GET  ?lista=grupopagos[&copia=1][&tudo=1]    — Convite para o grupo: quem pagou (ver convitePagos; só o root)
//        { acao: 'asaas', op: 'grupoPush', endpoint, remover? }  — este aparelho avisa (ou para de avisar) quem pagar pelo link do Convite
// Quem está nessa lista gera, na conta A, a cobrança com a forma "cliente escolhe" (UNDEFINED): Pix ou cartão na fatura.
//
// Variáveis (só no servidor): ASAAS_COMPRAS_API_KEY, ASAAS_COMPRAS_WEBHOOK_TOKEN e ASAAS_COMPRAS_API_URL (sem ela, usa o sandbox).
// Item de doação (caixinha no item, v142): cobrado na conta B (ASAAS_MENSALIDADE_API_KEY, ASAAS_MENSALIDADE_API_URL), com o webhook dela em
// POST ?webhook=asaas2 e o token ASAAS_MENSALIDADE_WEBHOOK_TOKEN. Um pedido com venda e doação vira uma cobrança em cada conta.
import { HttpError, corpo, validarId, hojeBR } from './http.js';
import { db } from './db.js';
import { PREFIXO, varAsaas } from './asaasEnv.js';
import { iguaisSeguro } from './senhas.js';
import { pode } from '../../shared/permissoes.js';
import { soDigitos, NOME_CONTA } from '../../shared/formato.js';
import { chavePessoa, normalizarNome } from '../../shared/ervas.js';
import { candidatos } from './iemanja.js';
import { cpfValido, cpfMascarado } from '../../shared/perfil.js';
import { hashCpf, decifrar } from './cpf.js';
import { config, definirConfig, siglaOu } from '../../shared/config.js';
import { enviarPush, chavePublicaPush, endpointValido } from './push.js';

const SANDBOX = 'https://api-sandbox.asaas.com/v3';
// prefixo = PREFIXO.A (Compras) ou PREFIXO.B (mensalidades e doações): api/_lib/asaasEnv.js.
const urlDe = (prefixo) => (varAsaas(prefixo, 'API_URL') || SANDBOX).replace(/\/+$/, '');
const urlApi = () => urlDe(PREFIXO.A);
export const configurado = () => !!(varAsaas(PREFIXO.A, 'API_KEY') && varAsaas(PREFIXO.A, 'WEBHOOK_TOKEN'));
// Conta B pronta para o Pix das doações: chave e token do webhook dela.
export const configuradoB = () => !!(varAsaas(PREFIXO.B, 'API_KEY') && varAsaas(PREFIXO.B, 'WEBHOOK_TOKEN'));
const PAGO = ['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH'];

// Chamada à API do ASAAS. Erro do ASAAS vira mensagem para a tela; falha de rede, 502.
export async function chamarAsaas(prefixo, metodo, caminho, dados, ms = 8000) {
  let r;
  try {
    r = await fetch(urlDe(prefixo) + caminho, {
      method: metodo,
      headers: { access_token: varAsaas(prefixo, 'API_KEY'), 'Content-Type': 'application/json', 'User-Agent': 'cpj-mediuns' },
      body: dados ? JSON.stringify(dados) : undefined,
      signal: AbortSignal.timeout(ms),
    });
  } catch {
    throw new HttpError(502, 'O ASAAS não respondeu. Tente de novo em instantes.');
  }
  const json = await r.json().catch(() => null);
  if (!r.ok) {
    // Excesso de consultas: 429, ou 403 com Retry-After (bloqueio temporário). Não adianta insistir logo.
    const espera = Number(r.headers.get('retry-after') || (r.status === 429 && r.headers.get('ratelimit-reset'))) || 0;
    if (r.status === 429 || (r.status === 403 && espera)) {
      console.error('[' + prefixo.toLowerCase() + ']', metodo, caminho.replace(/\?.*/, ''), r.status, 'excesso de consultas', espera);
      throw Object.assign(new HttpError(400, `O ASAAS bloqueou por excesso de consultas. Tente de novo ${espera ? `em ${Math.ceil(espera / 60)} min` : 'daqui a alguns minutos'}.`), { asaas: r.status, bloqueio: true });
    }
    const msg = json?.errors?.map((e) => e.description).filter(Boolean).join(' ');
    console.error('[' + prefixo.toLowerCase() + ']', metodo, caminho.replace(/cpfCnpj=\d+/, 'cpfCnpj=***'), r.status, msg || '');
    // asaas: o status que ele deu (os 4xx viram 400 aqui).
    throw Object.assign(new HttpError(r.status >= 500 ? 502 : 400, msg ? 'ASAAS: ' + msg : 'O ASAAS recusou o pedido.'), { asaas: r.status });
  }
  return json;
}

// Leitura do ASAAS 1 vez por dia, a partir das 9h de Brasília (usada pela Transparência). A leitura guardada vale enquanto
// for posterior ao último "9h" (antes das 9h, o de ontem). O root e o Admin financeiro podem consultar de novo na hora.
// O Pgto atrasado lê a cada 30 minutos e as Compras recebem o Pix na hora pelo webhook.
export const HORA_LEITURA = 9;
export function corteDiario(agora = new Date()) {
  const hoje = hojeBR(agora);
  const corte = new Date(`${hoje}T${String(HORA_LEITURA).padStart(2, '0')}:00:00-03:00`);
  return agora >= corte ? corte : new Date(corte.getTime() - 24 * 60 * 60 * 1000);
}
export const leituraDoDia = (atualizadoEm, agora) => !!atualizadoEm && Date.parse(atualizadoEm) >= corteDiario(agora).getTime();

// Clientes de uma conta ('A' = Compras, 'B' = mensalidades): nome, telefone, hash do CPF (o CPF aberto não é guardado) e referência.
// Os já guardados (asaas_clientes_info) não são buscados de novo: nome e CPF quase nunca mudam; o ASAAS só é lido para cliente novo.
// semTelefone: busca de novo o guardado sem telefone (pode ter sido preenchido lá depois); sem resposta, vale o guardado.
// → Map(id → { id, nome, telefone, cpfHash, referencia }); cliente que o ASAAS não devolveu fica de fora.
const LOTE_CLIENTES = 10;
export async function clientesAsaas(conta, ids, opcoes) {
  const clientes = new Map();
  const unicos = [...new Set(ids.filter(Boolean))];
  if (!unicos.length) return clientes;
  (await db.rpc('asaas_clientes_info_ler', { conta, ids: unicos })).forEach((c) => clientes.set(c.id, c));
  const { lidos } = await buscarClientes(conta, unicos.filter((id) => !clientes.has(id) || (opcoes?.semTelefone && !clientes.get(id).telefone)), opcoes);
  lidos.forEach((c) => clientes.set(c.id, c));
  return clientes;
}

// O que se guarda de um cliente que o ASAAS devolveu: o hash do CPF, nunca o CPF aberto.
function fichaCliente(cli) {
  const cpf = soDigitos(cli?.cpfCnpj);
  let cpfHash = '';
  if (cpf.length === 11) { try { cpfHash = hashCpf(cpf); } catch { /* sem CPF_CHAVE: não liga por CPF */ } }
  return { id: String(cli?.id || ''), nome: String(cli?.name || ''), telefone: soDigitos(cli?.mobilePhone || cli?.phone), cpfHash, referencia: String(cli?.externalReference || '') };
}
// Guarda clientes já lidos por outra consulta (ex.: a conferência das assinaturas). O repetido entra uma vez só.
export async function guardarClientes(conta, clientes) {
  const itens = [...new Map(clientes.filter((c) => c?.id).map((c) => [c.id, fichaCliente(c)])).values()];
  if (itens.length) await db.rpc('asaas_clientes_info_salvar', { conta, itens });
}

// Busca os clientes no ASAAS, de 10 em 10, e guarda os que vieram. → { lidos, falhas: [{ id, rede }] }
// rede: o ASAAS não respondeu (502) ou bloqueou por excesso de consultas; senão, ele recusou (ex.: cliente excluído).
// ms: espera máxima de cada chamada; ate: depois dessa hora (Date.now()), não começa outra rodada de 10 (os que
// sobram não entram em lidos nem em falhas), para a função não passar do limite de 15 s da Vercel. Rodada em que o ASAAS
// não respondeu nenhum encerra a busca.
async function buscarClientes(conta, ids, { ms = 8000, ate = Infinity } = {}) {
  const lidos = [];
  const falhas = [];
  for (let i = 0; i < ids.length && Date.now() < ate; i += LOTE_CLIENTES) {
    const antes = lidos.length;
    const rodada = ids.slice(i, i + LOTE_CLIENTES);
    await Promise.all(rodada.map(async (id) => {
      try {
        const cli = await chamarAsaas(PREFIXO[conta], 'GET', `/customers/${encodeURIComponent(id)}`, null, ms);
        lidos.push({ ...fichaCliente(cli), id });
      } catch (e) { falhas.push({ id, rede: e?.status === 502 || !!e?.bloqueio }); }
    }));
    // Rodada inteira sem resposta do ASAAS: não insiste nas próximas (cada uma esperaria o tempo todo de novo).
    if (lidos.length === antes && falhas.slice(-rodada.length).every((f) => f.rede)) break;
  }
  if (lidos.length) await db.rpc('asaas_clientes_info_salvar', { conta, itens: lidos });
  return { lidos, falhas };
}

// Atualizar contatos (aba ASAAS → Conexão): busca de novo no ASAAS os clientes guardados das contas ligadas, os mais
// antigos primeiro. Cada pedido não começa rodada nova depois de ~9 s e cada chamada espera no máximo 4 s (o limite
// da função é 15 s); os que ficaram para trás seguem na fila. A tela repete com o mesmo desde (a hora do
// servidor no 1º pedido) até não faltar nenhum. Cliente que o ASAAS recusa (ex.: excluído) fica com os dados que tinha
// e não volta para a fila (conta em recusados); se o ASAAS não responder, para com erro.
// → { desde, atualizados, recusados, faltam, erro? }
const LOTE_CONTATOS = 50;
const TEMPO_CONTATOS_MS = 9000;
const ESPERA_CONTATO_MS = 4000;
async function contatosAsaas(b) {
  const contas = Object.keys(PREFIXO).filter((k) => varAsaas(PREFIXO[k], 'API_KEY'));
  if (!contas.length) throw new HttpError(400, 'Nenhuma conta do ASAAS configurada na Vercel.');
  const desde = typeof b.desde === 'string' && !Number.isNaN(Date.parse(b.desde)) ? b.desde : new Date().toISOString();
  const ate = Date.now() + TEMPO_CONTATOS_MS;
  let atualizados = 0;
  let recusadosTotal = 0;
  let erro;
  for (const conta of contas) {
    while (!erro && Date.now() < ate) {
      const { ids } = await db.rpc('asaas_clientes_info_pendentes', { conta, desde, limite: LOTE_CONTATOS });
      if (!ids.length) break;
      const { lidos, falhas } = await buscarClientes(conta, ids, { ms: ESPERA_CONTATO_MS, ate });
      atualizados += lidos.length;
      const recusados = falhas.filter((f) => !f.rede).map((f) => f.id);
      recusadosTotal += recusados.length;
      if (recusados.length) await db.rpc('asaas_clientes_info_tocar', { conta, ids: recusados });
      if (falhas.some((f) => f.rede)) erro = `O ASAAS da conta ${NOME_CONTA[conta]} não respondeu. Tente de novo em instantes.`;
    }
  }
  const faltam = (await Promise.all(contas.map((conta) => db.rpc('asaas_clientes_info_pendentes', { conta, desde, limite: 0 }))))
    .reduce((s, r) => s + r.total, 0);
  return { desde, atualizados, recusados: recusadosTotal, faltam, ...(erro ? { erro } : {}) };
}

// ---------- pessoa: gerar o Pix ----------
export const pixLigado = async () => configurado() && !!(await db.rpc('asaas_ativo'));

// O que a tela Compras recebe de Pix: se está ligado, se precisa do CPF e as cobranças da pessoa.
// pixDe monta a partir do que o banco já devolveu (ativo + asaas_minhas); pixDaPessoa busca numa ida só.
export const pixDe = (ativo, minhas) => (configurado() && ativo
  ? { pix: true, pixPrecisaCpf: !minhas.cliente, cobrancas: minhas.cobrancas.map((c) => ({ ...c, valor: Number(c.valor) })) }
  : { pix: false });
export async function pixDaPessoa(eu) {
  if (!configurado()) return { pix: false };
  const r = await db.rpc('asaas_pessoa', { chave: chavePessoa(eu) });
  return pixDe(r.ativo, r.minhas);
}

// Antes de pedir com o Pix ligado: sem cliente no ASAAS, o CPF tem de vir válido (senão nem faz o pedido).
// Devolve se o Pix está ligado.
export async function pixAntesDePedir(eu, cpf) {
  if (!(await pixLigado())) return false;
  if (!(await db.rpc('asaas_minhas', { chave: chavePessoa(eu) })).cliente && !cpfValido(cpf)) {
    throw new HttpError(400, 'Informe um CPF válido para gerar o link de pagamento.');
  }
  return true;
}

function amanhaBR() {
  const [y, m, d] = hojeBR().split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

// CPF para criar o cliente numa conta: o digitado; senão, o do Perfil (pessoa ou aluno); senão, o do cliente que a
// pessoa já tem na outra conta (o ASAAS devolve). Nada disso é guardado: o app guarda só o id do cliente.
async function cpfParaCliente(eu, chave, b, outra) {
  const digitado = cpfValido(b.cpf);
  if (digitado) return digitado;
  try {
    if (eu.alunoId) {
      const cifrado = await db.rpc('aluno_cpf_ler', { id: eu.alunoId });
      if (cifrado) return decifrar(cifrado, eu.alunoId);
    } else if (eu.pessoaId) {
      const linha = await db.rpc('cpf_ler', { pessoaId: eu.pessoaId });
      if (linha?.cifrado) return decifrar(linha.cifrado, eu.pessoaId);
    }
  } catch { /* sem a CPF_CHAVE: tenta o cliente da outra conta */ }
  if (outra?.cliente) {
    const cli = await chamarAsaas(PREFIXO[outra.conta], 'GET', `/customers/${encodeURIComponent(outra.cliente)}`).catch(() => null);
    const cpf = cpfValido(cli?.cpfCnpj);
    if (cpf) return cpf;
  }
  return null;
}

// Nome para criar o cliente: o Nome completo do Perfil (pessoa ou aluno); vazio ou sem cadastro, o nome do app.
async function nomeParaCliente(eu) {
  try {
    const perfil = eu.alunoId ? await db.rpc('aluno_perfil_ler', { alunoId: eu.alunoId })
      : eu.pessoaId ? (await db.rpc('perfil_ler', { pessoaId: eu.pessoaId })).perfil : null;
    return String(perfil?.info?.nome || '').trim() || eu.nome;
  } catch { return eu.nome; }
}

// Cliente que já existe na conta com o CPF da pessoa (feito no painel, por exemplo), para não criar outro. Só vale quando:
//   - o CPF é o do cadastro dela: um digitado na hora pode estar errado, e a cobrança vencida de um cliente sem a referência
//     do app só é ligada à pessoa pelo CPF do cadastro (api/_lib/atrasos.js);
//   - o nome bate (nome e sobrenome, pelo menos);
//   - a referência não é a de outro cadastro: a dívida apareceria para ele.
// O que o app criou para ela vem primeiro; depois, o mais antigo. Busca que falha não impede a compra: cria, como antes.
async function acharCliente(chave, conta, cpf, nome) {
  if (!/^[pa]:/.test(chave) || (await cpfDaChave(chave)) !== cpf) return null;
  try {
    const r = await chamarAsaas(PREFIXO[conta], 'GET', `/customers?cpfCnpj=${cpf}&limit=100`, null, 3000);
    const minha = (c) => c.externalReference === chave;
    const serve = (c) => !c.deleted && soDigitos(c.cpfCnpj) === cpf
      && (minha(c) || (!/^[pa]:/.test(c.externalReference || '') && mesmoNome(c.name, nome)));
    const [achado] = (r?.data || []).filter(serve)
      .sort((x, y) => minha(y) - minha(x) || String(x.dateCreated || '').localeCompare(String(y.dateCreated || '')));
    return achado?.id || null;
  } catch (e) {
    console.error('[asaas] procurar cliente pelo CPF', e?.message || e);
    return null;
  }
}

// Primeira cobrança da pessoa na conta: usa o cliente que ela já tem no ASAAS ou cria um. Guarda o id.
async function clienteDaPessoa(eu, chave, conta, b, outra, semCpf) {
  const cpf = await cpfParaCliente(eu, chave, b, outra);
  if (!cpf) throw new HttpError(400, semCpf);
  const nome = await nomeParaCliente(eu);
  const clienteId = (await acharCliente(chave, conta, cpf, nome))
    || (await chamarAsaas(PREFIXO[conta], 'POST', '/customers', { name: nome, cpfCnpj: cpf, externalReference: chave, notificationDisabled: true })).id;
  await db.rpc('asaas_cliente_salvar', { chave, conta, clienteId });
  return clienteId;
}

export async function gerarPix(eu, b) {
  if (!(await pixLigado())) throw new HttpError(403, 'O pagamento por Pix não está disponível no momento.');
  const pedido = Number(b.pedido);
  if (!Number.isInteger(pedido) || pedido < 1) throw new HttpError(400, 'Pedido inválido.');
  const chave = chavePessoa(eu);
  // Reserva que ficou parada de uma tentativa anterior: resolve antes, para não gerar um segundo link.
  const achados = await conferirReservas(chave, true);
  // Contas com algo a pagar neste pedido (A: vendas; B: doações). Sem nada, a reserva da conta A dá a mensagem certa.
  let contas = await db.rpc('asaas_contas_a_pagar', { chave, pedido });
  if (!contas.length) {
    if (achados.includes(pedido)) return;
    contas = ['A'];
  }
  if (contas.includes('B') && !configuradoB()) throw new HttpError(400, 'O Pix das doações (conta Mensalidade do ASAAS) ainda não está configurado. Fale com a administração.');
  for (const conta of contas.sort()) await gerarNaConta(eu, chave, pedido, conta, b);
}

async function gerarNaConta(eu, chave, pedido, conta, b) {
  const pref = PREFIXO[conta];
  const minhas = await db.rpc('asaas_minhas', { chave });
  // Cadastrado na aba ASAAS: Pix ou cartão de crédito (só nas Compras; doação é sempre Pix).
  const forma = conta === 'A' && minhas.credito ? 'UNDEFINED' : 'PIX';
  let cliente = conta === 'B' ? minhas.clienteB : minhas.cliente;
  if (!cliente) {
    const outra = conta === 'B' ? { conta: 'A', cliente: minhas.cliente } : { conta: 'B', cliente: minhas.clienteB };
    cliente = await clienteDaPessoa(eu, chave, conta, b, outra, 'Informe um CPF válido para gerar o Pix.');
  }
  // A descrição começa com a sigla da casa; asaas_buscar (db/esquema/financeiro.js) remonta o mesmo texto.
  definirConfig(await db.rpc('config_casa'));
  // Reserva as linhas não pagas da pessoa neste pedido e nesta conta (o valor sai do banco, nunca do navegador).
  const c = await db.rpc('asaas_cobranca_reservar', { chave, nome: eu.nome, pedido, conta });
  let pg;
  try {
    pg = await chamarAsaas(pref, 'POST', '/payments', {
      customer: cliente, billingType: forma, value: Number(c.valor), dueDate: amanhaBR(),
      description: `${siglaOu(config().casa.nome)} · ${conta === 'B' ? 'Doação' : 'Compras'} · pedido nº ${pedido}`, externalReference: c.id,
    });
  } catch (e) {
    // Sem resposta (ou erro 5xx): o ASAAS pode ter criado a cobrança mesmo assim. Apagar a reserva deixaria a pessoa
    // gerar um segundo link e a primeira cobrança ficaria solta no ASAAS. Procura agora; se ainda não está lá,
    // a reserva fica e é conferida de novo na próxima tentativa ou abertura da aba.
    if (e instanceof HttpError && e.status === 502) {
      const achada = await buscarPelaReserva(c.id, conta).catch(() => null);
      if (achada) { await gravarCobranca(c.id, achada, conta); return; }
      throw new HttpError(502, 'O ASAAS está demorando para responder. Aguarde uns segundos e toque em Gerar link de novo (não vai sair um link repetido).');
    }
    await db.rpc('asaas_cobranca_desfazer', { id: c.id }).catch(() => {});
    throw e;
  }
  await gravarCobranca(c.id, pg, conta);
}

async function gravarCobranca(id, pg, conta = 'A') {
  let qr = null;
  try { qr = await chamarAsaas(PREFIXO[conta], 'GET', `/payments/${encodeURIComponent(pg.id)}/pixQrCode`, null, 4000); } catch { /* o QR pode vir depois: a tela mostra o link */ }
  await db.rpc('asaas_cobranca_criada', {
    id, asaasId: pg.id, link: pg.invoiceUrl || null,
    payload: qr?.payload || null, imagem: qr?.encodedImage || null, vencimento: pg.dueDate || null, forma: pg.billingType || 'PIX',
  });
}

// A cobrança que o ASAAS criou para a reserva (externalReference = id da reserva), ou null.
async function buscarPelaReserva(id, conta = 'A') {
  const r = await chamarAsaas(PREFIXO[conta], 'GET', `/payments?externalReference=${encodeURIComponent(id)}`, null, 5000);
  return (r?.data || []).find((x) => x.externalReference === id && !x.deleted) || null;
}

// Reservas 'criando' da pessoa com mais de 20 s (nenhum pedido em andamento passa de 15 s, o limite da função):
// achou no ASAAS, grava o link; não achou, desfaz (as linhas ficam livres para gerar o link).
// estrito: com o ASAAS fora, recusa (gerar agora poderia repetir o link); sem estrito (ao abrir a aba), só deixa para depois.
// Devolve os pedidos cujo link foi achado no ASAAS.
export async function conferirReservas(chave, estrito = false) {
  const achados = [];
  for (const { id, pedido, conta } of await db.rpc('asaas_reservas_paradas', { chave })) {
    let achada;
    try { achada = await buscarPelaReserva(id, conta); } catch (e) {
      if (estrito) throw new HttpError(502, 'O ASAAS não respondeu para conferir o link anterior. Tente de novo em instantes.');
      console.error('[asaas] conferir reserva', id, e?.message || e);
      continue;
    }
    if (achada) { await gravarCobranca(id, achada, conta); achados.push(pedido); } else await db.rpc('asaas_cobranca_desfazer', { id });
  }
  return achados;
}

// ---------- cobrança avulsa (aba Oráculo, conta A) ----------
// A reserva { id, valor } já está presa no banco (o valor sai de lá). Cria o cliente se a pessoa ainda não tem, a
// cobrança Pix e grava o link. Mesmo cuidado do gerarNaConta: sem resposta do ASAAS, a reserva fica para ser conferida.
export async function cobrarAvulso(eu, chave, reserva, descricao, b) {
  let pg;
  try {
    const cliente = (await db.rpc('asaas_minhas', { chave })).cliente
      || await clienteDaPessoa(eu, chave, 'A', b, null, 'Informe um CPF válido para gerar o link de pagamento.');
    pg = await chamarAsaas(PREFIXO.A, 'POST', '/payments', {
      customer: cliente, billingType: 'PIX', value: Number(reserva.valor), dueDate: amanhaBR(), description: descricao, externalReference: reserva.id,
    });
  } catch (e) {
    if (e instanceof HttpError && e.status === 502) {
      const achada = await buscarPelaReserva(reserva.id).catch(() => null);
      if (achada) { await gravarCobranca(reserva.id, achada); return; }
      throw new HttpError(502, 'O ASAAS está demorando para responder. Aguarde uns segundos e toque de novo (não vai sair um link repetido).');
    }
    await db.rpc('asaas_cobranca_desfazer', { id: reserva.id }).catch(() => {});
    throw e;
  }
  await gravarCobranca(reserva.id, pg);
}

// Espera entre duas perguntas ao ASAAS pela mesma cobrança (?conferir=): sozinha, 2 min (o webhook costuma avisar antes, e a tela
// vê a baixa no banco); 'agora' (Já paguei, ou a volta para o app), só o bastante para toques repetidos não virarem chamadas.
export const segundosConferir = (conferir) => (conferir === 'agora' ? 10 : 120);

// Pergunta ao ASAAS se a cobrança já foi paga (a tela do Oráculo, enquanto espera). Paga: processa como o webhook
// (o evento tem id próprio; o aviso do webhook que chegar depois vira "já estava paga"). Devolve se está paga.
// conta 'B': a doação das Compras.
export async function conferirPagamento(asaasId, conta = 'A') {
  const pref = PREFIXO[conta];
  if (!pref || !varAsaas(pref, 'API_KEY')) return false;
  const real = await chamarAsaas(pref, 'GET', `/payments/${encodeURIComponent(asaasId)}`, null, 5000);
  if (!PAGO.includes(real.status)) return false;
  await db.rpc('asaas_evento_processar', {
    id: 'conferido:' + asaasId, evento: 'PAYMENT_RECEIVED', paymentId: asaasId, referencia: real.externalReference || null,
    dados: { payment: { id: asaasId, status: real.status, value: real.value, description: real.description } },
    conferido: { status: real.status, valor: Number(real.value) },
  });
  return true;
}

// Cancela no ASAAS uma cobrança pendente e marca como cancelada. Falha no ASAAS só fica no log (o link vence sozinho).
export async function cancelarNoAsaas({ id, asaasId }) {
  try { if (asaasId) await chamarAsaas(PREFIXO.A, 'DELETE', `/payments/${encodeURIComponent(asaasId)}`, null, 5000); } catch (e) {
    console.error('[asaas] cancelar', asaasId, e?.message || e);
  }
  await db.rpc('asaas_cobranca_cancelar', { id });
}

// ---------- webhook ----------
// conta 'A' (POST ?webhook=asaas, ASAAS_COMPRAS_WEBHOOK_TOKEN) ou 'B' (POST ?webhook=asaas2, ASAAS_MENSALIDADE_WEBHOOK_TOKEN: Pix das doações).
export async function webhookAsaas(req, conta = 'A') {
  const pref = PREFIXO[conta];
  const esperado = varAsaas(pref, 'WEBHOOK_TOKEN');
  if (!esperado) throw new HttpError(503, 'Webhook do ASAAS não configurado.');
  const recebido = req.headers['asaas-access-token'];
  if (typeof recebido !== 'string' || !iguaisSeguro(recebido, esperado)) throw new HttpError(401, 'Token inválido.');
  const b = corpo(req);
  const id = typeof b.id === 'string' ? b.id.trim() : '';
  const evento = typeof b.event === 'string' ? b.event.trim() : '';
  if (!id || !evento || id.length > 100 || evento.length > 100) throw new HttpError(400, 'Evento inválido.');
  const paymentId = typeof b.payment?.id === 'string' ? b.payment.id : null;
  const referencia = typeof b.payment?.externalReference === 'string' ? b.payment.externalReference : null;
  const p = { id, evento, conta, dados: b, paymentId, referencia };
  let pago = null;
  // Pagamento: confere direto no ASAAS antes de liberar. Se o ASAAS não responder, devolve erro
  // e o evento não é gravado, para o ASAAS reenviar depois.
  if (paymentId && (evento === 'PAYMENT_RECEIVED' || evento === 'PAYMENT_CONFIRMED') && varAsaas(pref, 'API_KEY')) {
    const real = await chamarAsaas(pref, 'GET', `/payments/${encodeURIComponent(paymentId)}`, null, 5000);
    p.conferido = { status: real.status, valor: Number(real.value) };
    // Pago por um link de pagamento: pode ser o do Convite para o grupo (avisarConvite).
    if (PAGO.includes(real.status) && real.paymentLink) pago = { conta, id: paymentId, link: String(real.paymentLink) };
  }
  // whatsapp: se a casa manda avisos pelo WhatsApp (vem na mesma ida ao banco; só a rota usa, não vai para o ASAAS).
  const r = await db.rpc('asaas_evento_webhook', { ...p, casa: typeof req.query?.casa === 'string' ? req.query.casa : 'cpj' });
  return { ok: true, whatsapp: r?.whatsapp === true, pago };
}

// ---------- aba ASAAS (root e quem tem a aba no perfil, como o Admin financeiro) ----------
// Ver: a situação, as cobranças e os webhooks recebidos. Editar: ligar o Pix e cancelar links.
function exigirVer(eu) {
  if (!pode(eu, 'asaas:ver')) throw new HttpError(403, 'Seu perfil não tem a aba ASAAS.');
}
function exigirEditar(eu) {
  if (!pode(eu, 'asaas:editar')) throw new HttpError(403, 'Seu perfil só pode olhar a aba ASAAS.');
}

// CPF de quem está na lista do cartão: só o final (o cifrado não sai da API). Sem a CPF_CHAVE, fica sem.
function mascarar(k) {
  const { cifrado, ...resto } = k;
  let cpf = '';
  if (cifrado) { try { cpf = cpfMascarado(decifrar(cifrado, k.chave.slice(2))); } catch { cpf = 'guardado'; } }
  return { ...resto, cpf };
}
const ehRoot = (eu) => pode(eu, 'usuarios:gerenciar');
const MES = /^\d{4}-(0[1-9]|1[0-2])$/;
const mesValido = (m) => { if (m && !MES.test(String(m))) throw new HttpError(400, 'Mês inválido.'); return m ? String(m) : ''; };
const cobrancasDaTela = (cs) => cs.map((c) => ({ ...c, valor: Number(c.valor) }));
// mes: o das Cobranças do app (sem ele, o atual).
async function respostaRoot(eu, mes = '') {
  const [e, grupo] = await Promise.all([db.rpc('asaas_estado', { mes }), ehRoot(eu) ? db.rpc('asaas_grupo_ler') : undefined]);
  return {
    ...e,
    grupo: grupo && { ...grupo, push: chavePublicaPush() },
    credito: e.credito.map(mascarar),
    // A lista para escolher só vai para quem pode mexer nela.
    candidatos: pode(eu, 'asaas:editar') ? e.candidatos : [],
    cobrancas: cobrancasDaTela(e.cobrancas),
    config: {
      chave: !!varAsaas(PREFIXO.A, 'API_KEY'),
      token: !!varAsaas(PREFIXO.A, 'WEBHOOK_TOKEN'),
      // Conta B: o Pix dos itens de doação.
      chaveB: !!varAsaas(PREFIXO.B, 'API_KEY'),
      tokenB: !!varAsaas(PREFIXO.B, 'WEBHOOK_TOKEN'),
      // Só a URL de produção do ASAAS é produção; qualquer outra (sandbox, teste) não é.
      ambiente: urlApi().startsWith('https://api.asaas.com/') ? 'Produção' : 'Sandbox (testes)',
    },
  };
}

// ---------- Buscar (aba ASAAS → Buscar; quem vê a aba) ----------
// O tipo vem da tela (cada um é uma consulta diferente). Procura no que o app guarda (asaas_buscar: links das Compras e
// vencidas da última leitura) e, nas contas escolhidas:
//   nome      — no ASAAS, as cobranças (GET /payments?customer=) dos clientes achados no cadastro, nos clientes guardados
//               e também no próprio ASAAS (GET /customers?name=). Com chave (a pessoa escolhida do cadastro, na tela):
//               só ela — os clientes dela (Compras, hash do CPF e, no ASAAS, o CPF e o e-mail dela: GET /customers?cpfCnpj=
//               e ?email= com o e-mail do cadastro e o que o ASAAS guarda para o CPF) e o cliente com o nome dela e com o nome que o ASAAS guarda para o CPF; no e-mail e
//               no nome, o nome do cliente precisa conter o dela (ou o contrário), pois o e-mail pode ser de mais de uma pessoa;
//               até 300 cobranças por cliente (páginas de 100);
//   link      — a cobrança da fatura (/i/<código>) direto no ASAAS (GET /payments/pay_<código>);
//   valor     — todas as cobranças com vencimento no período (de/ate) no ASAAS (GET /payments?dueDate[ge]=&dueDate[le]=,
//               páginas de 100, várias ao mesmo tempo); o filtro pelo valor é feito aqui. O guardado só completa nome e
//               celular, e entra sozinho (dentro do período) se a conta falhar;
//   pagamento — quem pagou por um link de pagamento (/c/<código>), com a cobrança criada desde a data de: o ASAAS não filtra
//               por link, então acha a conta dele (GET /paymentLinks/<código>), lê só as pagas dessa conta e fica com as
//               do link (campo paymentLink);
//   descricao — só no que o app guarda (o ASAAS não filtra por ela).
// O que veio do ASAAS vale sobre o guardado (situação mais nova); nome e celular, do cadastro quando a pessoa é ligada.
// A tela oferece a busca por valor e por nome (a pessoa escolhida do cadastro) e, no Convite para o grupo, por valor e por
// pagamento; descrição e link continuam aqui.
//   GET /api/oferendas?lista=asaasbusca&tipo=nome|valor|descricao|link|pagamento&q=<texto>&conta=A|B|ambas[&de=AAAA-MM-DD&ate=AAAA-MM-DD][&chave=p:<id>|a:<id>]
//     → { resultados: [{ id, conta, nome, telefone, status, situacao, tom, valor, vencimento, descricao, link }], avisos }
const SITUACAO = {
  pendente: ['Aguardando pagamento', 'pendente'], paga: ['Pago', 'pago'], vencida: ['Vencido', 'vencido'],
  cancelada: ['Cancelado', 'cancelado'], estornada: ['Estornado', 'cancelado'],
  PENDING: ['Aguardando pagamento', 'pendente'], RECEIVED: ['Pago', 'pago'], CONFIRMED: ['Pago (confirmado)', 'pago'],
  RECEIVED_IN_CASH: ['Pago em dinheiro', 'pago'], OVERDUE: ['Vencido', 'vencido'], REFUNDED: ['Estornado', 'cancelado'],
  REFUND_REQUESTED: ['Estorno solicitado', 'cancelado'], REFUND_IN_PROGRESS: ['Estorno em andamento', 'cancelado'],
  CHARGEBACK_REQUESTED: ['Chargeback', 'cancelado'], CHARGEBACK_DISPUTE: ['Chargeback em disputa', 'cancelado'],
  AWAITING_RISK_ANALYSIS: ['Em análise', 'pendente'], DELETED: ['Excluído', 'cancelado'],
};
const MAX_CLIENTES_BUSCA = 8;
// Esperas da busca: as duas contas correm juntas e cada uma faz no máximo 4 passos em sequência (clientes por CPF/nome/e-mail,
// clientes pelo e-mail e pelo nome do ASAAS, cobranças, dados dos clientes novos): 4 + 4 + 5 + 4 s só no pior caso, perto dos 15 s da Vercel.
const ESPERA_BUSCA_MS = { clientes: 4000, cobrancas: 5000, dados: 4000 };
// Busca por valor: páginas de 100 do período, 5 ao mesmo tempo, até 30 páginas (3.000 cobranças) por conta e sem começar
// rodada nova depois de 9 s; período de no máximo 1 ano.
const POR_PAGINA = 100;
const PAGINAS_JUNTAS = 5;
const MAX_PAGINAS_PERIODO = 30;
const MAX_PAGINAS_CLIENTE = 3;
const TEMPO_PAGINAS_MS = 9000;
const MAX_DIAS_PERIODO = 366;
const DATA = /^\d{4}-\d{2}-\d{2}$/;
const dataValida = (d) => DATA.test(d) && !Number.isNaN(Date.parse(d + 'T12:00:00Z')) && new Date(d + 'T12:00:00Z').toISOString().slice(0, 10) === d;

// Cobranças de uma conta com vencimento entre de e ate, só as do valor (em centavos). → { lista, cortado }
function cobrancasNoPeriodo(conta, de, ate, valor, limite) {
  const alvo = Math.round(valor * 100);
  return lerCobrancas(conta, `${encodeURIComponent('dueDate[ge]')}=${de}&${encodeURIComponent('dueDate[le]')}=${ate}`,
    (pg) => Math.round(Number(pg.value) * 100) === alvo, limite);
}

// Código do link de pagamento (o endereço dele tem /c/<código>); '' se não for um.
const codigoDoLink = (t) => /^https:\/\/\S+$/i.test(t) ? (t.match(/\/c\/([A-Za-z0-9_-]+)/) || [])[1] || '' : '';
const ERRO_LINK = 'Cole o link de pagamento do ASAAS (o endereço tem /c/<código>).';

// Cobranças pagas pelo link de pagamento, criadas desde a data de. → { k, lista, cortado }
export async function cobrancasDoLink(codigo, contas, de, limite) {
  const link = await acharLink(codigo, contas);
  const rs = await Promise.all(PAGO.map((s) => lerCobrancas(link.k, `status=${s}&${encodeURIComponent('dateCreated[ge]')}=${de}`,
    (pg) => String(pg.paymentLink || '') === link.id, limite)));
  return { k: link.k, lista: rs.flatMap((r) => r.lista), cortado: rs.some((r) => r.cortado) };
}

// Conta e id do link de pagamento pelo código do endereço. → { k, id }
async function acharLink(codigo, contas) {
  const ligadas = contas.filter((k) => varAsaas(PREFIXO[k], 'API_KEY'));
  if (!ligadas.length) throw new HttpError(503, 'O ASAAS não está configurado na Vercel.');
  // O link é de uma das contas: pergunta às duas ao mesmo tempo. Quem não tem o link recusa o pedido (400).
  const falhas = [];
  const achados = await Promise.all(ligadas.map((k) => chamarAsaas(PREFIXO[k], 'GET', `/paymentLinks/${encodeURIComponent(codigo)}`, null, ESPERA_BUSCA_MS.clientes)
    .then((l) => (l?.id ? { k, id: String(l.id) } : null), (e) => { if (e.status !== 400) falhas.push(e); return null; })));
  const link = achados.find(Boolean);
  if (!link) throw falhas[0] || new HttpError(400, 'Não achei este link de pagamento no ASAAS.');
  return link;
}

// Convite para o grupo: cobrança paga pelo link salvo entra na lista guardada (convitePagos) e avisa os aparelhos inscritos,
// uma vez por cobrança. Sem lista guardada nem ninguém inscrito, nem olha o link. O id do link no ASAAS é achado uma vez e fica guardado (até o root trocar o link).
export async function avisarConvite(pago) {
  try {
    let r = await db.rpc('grupo_pago', pago);
    if (r.codigo) {
      // Link que não existe no ASAAS fica guardado vazio: não pergunta de novo a cada pagamento.
      const link = await acharLink(r.codigo, ['A', 'B']).catch((e) => { if (e.status === 400) return { k: '', id: '' }; throw e; });
      await db.rpc('grupo_link_guardar', { codigo: r.codigo, conta: link.k, id: link.id });
      r = await db.rpc('grupo_pago', pago);
    }
    if (r.inscricoes?.length) await enviarPush(r.inscricoes);
  } catch (e) { console.error('[grupo] avisar', e?.message || e); }
}

// Páginas de GET /payments com o filtro, só as cobranças que passam em aceita. → { lista, cortado }
const lerCobrancas = (conta, filtro, aceita, limite) => lerPaginas(conta, `/payments?${filtro}`, aceita, limite);

// Páginas de uma lista do ASAAS (caminho já com o ?), só o que não foi excluído e passa em aceita. → { lista, cortado }
async function lerPaginas(conta, caminho, aceita, limite) {
  const base = `${caminho}&limit=${POR_PAGINA}`;
  const pagina = (n) => chamarAsaas(PREFIXO[conta], 'GET', `${base}&offset=${n * POR_PAGINA}`, null, ESPERA_BUSCA_MS.cobrancas);
  const lista = [];
  const juntar = (r) => lista.push(...(r?.data || []).filter((pg) => !pg.deleted && aceita(pg)));
  const p0 = await pagina(0);
  juntar(p0);
  if (!p0?.hasMore) return { lista, cortado: false };
  // Com o total, pede as páginas que faltam em rodadas de 5; sem ele, vai em rodadas até uma vir sem hasMore.
  const total = Number(p0.totalCount) || 0;
  const precisa = total ? Math.ceil(total / POR_PAGINA) : MAX_PAGINAS_PERIODO + 1;
  const paginas = Math.min(precisa, MAX_PAGINAS_PERIODO);
  let n = 1;
  let acabou = false;
  while (n < paginas && !acabou && Date.now() < limite) {
    const rodada = Array.from({ length: Math.min(PAGINAS_JUNTAS, paginas - n) }, (_, i) => n + i);
    const rs = await Promise.all(rodada.map(pagina));
    rs.forEach(juntar);
    n += rodada.length;
    if (rs.some((r) => !r?.hasMore)) acabou = true;
  }
  return { lista, cortado: !acabou && n < precisa };
}

// Mês atual (de/ate) em Brasília, para a busca por valor sem período.
function mesAtualBR() {
  const hoje = hojeBR();
  const [a, m] = hoje.split('-').map(Number);
  return { de: `${hoje.slice(0, 7)}-01`, ate: new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10) };
}
const MAX_RESULTADOS = 200;
const CONECTIVOS = new Set(['da', 'de', 'do', 'das', 'dos', 'e']);
export const palavrasDoNome = (t) => normalizarNome(t).split(/\s+/).filter((w) => w && !CONECTIVOS.has(w));
// Um nome contém o outro: todas as palavras do mais curto (sem da/de/do...) estão no mais longo; ignora acento e maiúscula.
export function nomeContem(a, b) {
  const [x, y] = [palavrasDoNome(a), palavrasDoNome(b)].sort((p, q) => p.length - q.length);
  return x.length > 0 && x.every((w) => y.includes(w));
}
// O mesmo nome, com pelo menos nome e sobrenome dos dois lados (um primeiro nome só não diz quem é).
export const mesmoNome = (a, b) => palavrasDoNome(a).length > 1 && palavrasDoNome(b).length > 1 && nomeContem(a, b);
const escaparLike = (s) => s.replace(/[\\%_]/g, (c) => '\\' + c);
const TIPOS_BUSCA = ['nome', 'valor', 'descricao', 'link', 'pagamento'];
// "110", "110,50", "R$ 1.250,00" ou "1250.5" → número; senão null.
export function valorDaBusca(t) {
  const s = t.replace(/^r\$\s*/i, '').trim();
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(s) || /^\d+(,\d{1,2})?$/.test(s)) return Number(s.replace(/\./g, '').replace(',', '.'));
  if (/^\d+\.\d{1,2}$/.test(s)) return Number(s);
  return null;
}

// CPF (só dígitos) da pessoa do cadastro ('p:<id>' ou 'a:<id>'); null se não tem ou sem a CPF_CHAVE.
export async function cpfDaChave(chave) {
  const id = chave.slice(2);
  try {
    if (chave[0] === 'a') {
      const cifrado = await db.rpc('aluno_cpf_ler', { id });
      return cifrado ? cpfValido(decifrar(cifrado, id)) : null;
    }
    const linha = await db.rpc('cpf_ler', { pessoaId: id });
    return linha?.cifrado ? cpfValido(decifrar(linha.cifrado, id)) : null;
  } catch { return null; }
}

// interno (convitePagos): { pendentes: [ids] } lê também essas cobranças do link e devolve tudo, sem o limite da tela, com
// criada, lidos (os pendentes que o ASAAS respondeu) e parcial (faltou página ou conta).
export async function buscaAsaas(eu, query, interno = null) {
  exigirVer(eu);
  const tipo = TIPOS_BUSCA.includes(query.tipo) ? query.tipo : 'nome';
  const texto = String(query.q || '').trim().slice(0, 300);
  const contas = query.conta === 'A' ? ['A'] : query.conta === 'B' ? ['B'] : ['A', 'B'];
  let valor = null, link = '', nome = '', descricao = '', chave = '';
  let de = '', ate = '';
  if (tipo === 'valor') {
    valor = valorDaBusca(texto);
    if (valor === null || valor <= 0) throw new HttpError(400, 'Valor inválido. Ex.: 110 ou 110,50.');
    ({ de, ate } = query.de || query.ate ? { de: String(query.de || ''), ate: String(query.ate || '') } : mesAtualBR());
    if (!dataValida(de) || !dataValida(ate)) throw new HttpError(400, 'Informe a data inicial e a final.');
    if (de > ate) throw new HttpError(400, 'A data inicial é depois da final.');
    if ((Date.parse(ate) - Date.parse(de)) / 86400000 > MAX_DIAS_PERIODO) throw new HttpError(400, 'Período de no máximo 1 ano.');
  } else if (tipo === 'pagamento') {
    if (!codigoDoLink(texto)) throw new HttpError(400, ERRO_LINK);
    de = String(query.de || '');
    if (!dataValida(de)) throw new HttpError(400, 'Informe a data inicial.');
    link = texto;
  } else if (tipo === 'link') {
    if (!/^https:\/\/\S+$/i.test(texto)) throw new HttpError(400, 'Cole o link de pagamento inteiro (começa com https://).');
    link = texto;
  } else if (tipo === 'nome' && query.chave) {
    chave = String(query.chave);
    if (!/^[pa]:/.test(chave)) throw new HttpError(400, 'Escolha a pessoa.');
    validarId(chave.slice(2), 'Pessoa');
  } else {
    if (texto.length < 2) throw new HttpError(400, 'Digite pelo menos 2 letras.');
    if (tipo === 'nome') nome = texto; else descricao = texto;
  }
  const local = await db.rpc('asaas_buscar', { contas, nome: escaparLike(nome), descricao: escaparLike(descricao), valor, link, chave });
  if (chave) {
    if (!local.gente.length) throw new HttpError(404, 'Pessoa não encontrada no cadastro.');
    nome = local.gente[0].nome;
  }
  const porChave = new Map(local.gente.map((g) => [g.chave, g]));
  const porHash = new Map(local.gente.filter((g) => g.hash).map((g) => [g.hash, g]));
  const res = new Map();
  const situar = (r) => { const [situacao, tom] = SITUACAO[r.status] || [r.status, 'pendente']; return { ...r, situacao, tom }; };
  for (const r of [...local.atrasos, ...local.cobrancas]) {
    const k = r.id ? `${r.conta}:${r.id}` : `local:${res.size}`;
    if (!res.has(k)) res.set(k, situar({ ...r, valor: Number(r.valor) || 0 }));
  }
  // Valor: o ASAAS é a fonte; o guardado fica à parte, para completar nome e celular (e entrar se a conta falhar).
  const locais = tipo === 'valor' ? new Map(res) : null;
  if (locais) res.clear();
  const limitePaginas = Date.now() + TEMPO_PAGINAS_MS;
  const avisos = [];
  // Pessoa escolhida: o CPF dela acha os clientes do ASAAS que o app não guarda (link genérico: o cliente nasce do CPF de
  // quem preencheu; link exclusivo: a pendência é do dono do link, mesmo que outra pessoa pague). Nada é guardado.
  const cpfDaPessoa = chave ? await cpfDaChave(chave) : null;
  const emailDaPessoa = chave ? await db.rpc('asaas_email_da_chave', { chave }).catch(() => null) : null;
  // Descrição: o ASAAS não filtra por ela; só o guardado.
  const doAsaas = tipo === 'descricao' ? [] : contas;
  const codigo = link.match(/\/i\/([A-Za-z0-9]+)/)?.[1];
  // Cada conta lê o ASAAS ao mesmo tempo; o resultado entra em res depois, na ordem das contas.
  const lidos = [];
  const doLink = async () => {
    const [{ k, lista, cortado }, extras] = await Promise.all([
      cobrancasDoLink(codigoDoLink(link), contas, de, limitePaginas),
      Promise.all((interno?.pendentes || []).map((p) => chamarAsaas(PREFIXO[p.conta], 'GET', `/payments/${encodeURIComponent(p.id)}`, null, ESPERA_BUSCA_MS.cobrancas).catch(() => null))),
    ]);
    const tem = new Set(lista.map((pg) => pg.id));
    for (const pg of extras) {
      if (!pg?.id) continue;
      lidos.push(pg.id);
      if (!tem.has(pg.id) && !pg.deleted && PAGO.includes(pg.status)) lista.push(pg);
    }
    const clientes = await clientesAsaas(k, lista.map((pg) => pg.customer), { ms: ESPERA_BUSCA_MS.dados });
    return [{ k, pagamentos: lista, clientes, parcial: cortado, aviso: cortado ? `Conta ${NOME_CONTA[k]}: muitas cobranças; a lista pode estar incompleta. Use uma data inicial mais recente.` : '' }];
  };
  const lidas = tipo === 'pagamento' ? await doLink() : await Promise.all(doAsaas.map(async (k) => {
    if (!varAsaas(PREFIXO[k], 'API_KEY')) return { k, falhou: true, aviso: `Conta ${NOME_CONTA[k]}: sem a chave na Vercel; só o que o app guarda.` };
    try {
      if (tipo === 'valor') {
        const { lista, cortado } = await cobrancasNoPeriodo(k, de, ate, valor, limitePaginas);
        const clientes = await clientesAsaas(k, lista.map((pg) => pg.customer), { ms: ESPERA_BUSCA_MS.dados });
        return { k, pagamentos: lista, clientes, parcial: cortado, aviso: cortado ? `Conta ${NOME_CONTA[k]}: período com muitas cobranças; a lista pode estar incompleta. Diminua o período.` : '' };
      }
      let ids = local.clientes.filter((c) => c.conta === k).map((c) => c.id);
      const clientesDe = (r) => (r?.data || []).filter((c) => !c.deleted);
      const pedirClientes = (filtro) => chamarAsaas(PREFIXO[k], 'GET', `/customers?${filtro}&limit=${MAX_CLIENTES_BUSCA + 1}`, null, ESPERA_BUSCA_MS.clientes);
      // CPF, nome do cadastro e e-mail do cadastro ao mesmo tempo.
      const [porCpf, porNomeCadastro, porEmailCadastro] = await Promise.all([
        cpfDaPessoa ? pedirClientes(`cpfCnpj=${cpfDaPessoa}`).catch(() => null) : null,
        nome ? pedirClientes(`name=${encodeURIComponent(nome)}`) : null,
        emailDaPessoa ? pedirClientes(`email=${encodeURIComponent(emailDaPessoa)}`).catch(() => null) : null,
      ]);
      // O ASAAS pode ignorar o filtro e devolver clientes quaisquer: o CPF do cliente tem de ser o dela (com o CPF igual, o nome não importa).
      const doCpf = clientesDe(porCpf).filter((c) => soDigitos(c.cpfCnpj) === cpfDaPessoa);
      // Pessoa escolhida: o cliente vale se o nome dele contém o do cadastro (ou o do ASAAS para o CPF dela), ou o contrário.
      // O e-mail, que pode ser de mais de uma pessoa, só vale junto com o nome.
      const nomesCertos = [nome, ...doCpf.map((c) => c.name)].filter(Boolean);
      const mesmaPessoa = (c) => !chave || nomesCertos.some((n) => nomeContem(c.name, n));
      // E-mails que o ASAAS guarda para o CPF dela: acha outros cadastros que não têm o CPF.
      const emailsDoAsaas = [...new Set(doCpf.map((c) => String(c.email || '').trim().toLowerCase()).filter((e) => e && e !== emailDaPessoa))].slice(0, 2);
      // Nomes que o ASAAS guarda para o CPF dela (às vezes o e-mail lá está errado, mas o nome está certo).
      const nomesDoAsaas = [...new Set(doCpf.map((c) => String(c.name || '').trim()).filter((n) => n && normalizarNome(n) !== normalizarNome(nome)))].slice(0, 2);
      const [porEmailAsaas, porNomeAsaas] = await Promise.all([
        Promise.all(emailsDoAsaas.map((e) => pedirClientes(`email=${encodeURIComponent(e)}`).catch(() => null))),
        Promise.all(nomesDoAsaas.map((n) => pedirClientes(`name=${encodeURIComponent(n)}`).catch(() => null))),
      ]);
      ids = [...new Set([
        ...ids, ...doCpf.map((c) => c.id),
        ...[porNomeCadastro, ...porNomeAsaas].flatMap((r) => clientesDe(r).filter(mesmaPessoa).map((c) => c.id)),
        ...[porEmailCadastro, ...porEmailAsaas].flatMap((r) => clientesDe(r).filter(mesmaPessoa).map((c) => c.id)),
      ])];
      // Os clientes que o app já guarda também passam pelo nome (um deles pode ser de outra pessoa que usa o mesmo e-mail).
      if (chave && ids.length) {
        const infos = await clientesAsaas(k, ids, { ms: ESPERA_BUSCA_MS.dados });
        const hashDela = local.gente[0]?.hash;
        ids = ids.filter((id) => { const cli = infos.get(id); return !cli?.nome || (hashDela && cli.cpfHash === hashDela) || nomesCertos.some((n) => nomeContem(cli.nome, n)); });
      }
      const pagamentos = [];
      await Promise.all([
        codigo && chamarAsaas(PREFIXO[k], 'GET', `/payments/pay_${encodeURIComponent(codigo)}`, null, ESPERA_BUSCA_MS.cobrancas)
          .then((pg) => { if (pg?.id && !pg.deleted) pagamentos.push(pg); }, () => {}),
        ...ids.slice(0, MAX_CLIENTES_BUSCA).map(async (id) => {
          for (let n = 0; n < MAX_PAGINAS_CLIENTE; n++) {
            const r = await chamarAsaas(PREFIXO[k], 'GET', `/payments?customer=${encodeURIComponent(id)}&limit=${POR_PAGINA}&offset=${n * POR_PAGINA}`, null, ESPERA_BUSCA_MS.cobrancas);
            pagamentos.push(...(r?.data || []).filter((pg) => !pg.deleted));
            if (!r?.hasMore) break;
          }
        }),
      ]);
      const clientes = await clientesAsaas(k, pagamentos.map((pg) => pg.customer), { ms: ESPERA_BUSCA_MS.dados });
      return { k, pagamentos, clientes, aviso: ids.length > MAX_CLIENTES_BUSCA ? `Conta ${NOME_CONTA[k]}: muitos clientes com esse nome; mostrando os ${MAX_CLIENTES_BUSCA} primeiros. Digite mais do nome.` : '' };
    } catch (e) {
      return { k, falhou: true, parcial: true, aviso: `Conta ${NOME_CONTA[k]}: ${e.message} Mostrando só o que o app guarda.` };
    }
  }));
  for (const { k, pagamentos = [], clientes, aviso, falhou } of lidas) {
    if (aviso) avisos.push(aviso);
    if (falhou && locais) {
      for (const [chave, r] of locais) if (r.conta === k && (!r.vencimento || (r.vencimento >= de && r.vencimento <= ate))) res.set(chave, r);
    }
    for (const pg of pagamentos) {
      const cli = clientes.get(pg.customer) || {};
      const g = porChave.get(cli.referencia) || (cli.cpfHash && porHash.get(cli.cpfHash)) || null;
      const chave = `${k}:${pg.id}`;
      const ant = res.get(chave) || locais?.get(chave);
      res.set(chave, situar({
        id: pg.id, conta: k,
        nome: ant?.nome || g?.nome || cli.nome || 'Sem nome no ASAAS',
        telefone: ant?.telefone || g?.celular || cli.telefone || '',
        status: pg.status, valor: Number(pg.value) || 0, vencimento: pg.dueDate || null,
        descricao: String(pg.description || ant?.descricao || ''),
        link: /^https:\/\//.test(pg.invoiceUrl || '') ? pg.invoiceUrl : (ant?.link || ''),
        ...(interno ? { criada: pg.dateCreated || null } : {}),
      }));
    }
  }
  if (interno) return { resultados: [...res.values()], avisos, lidos, parcial: lidas.some((l) => l.parcial) };
  const resultados = [...res.values()]
    .sort((a, b) => String(b.vencimento || '').localeCompare(String(a.vencimento || '')) || a.nome.localeCompare(b.nome, 'pt-BR'))
    .slice(0, MAX_RESULTADOS);
  if (res.size > MAX_RESULTADOS) avisos.push(`Mostrando ${MAX_RESULTADOS} de ${res.size} cobranças (as de vencimento mais recente). Diminua o período.`);
  return { resultados, avisos };
}

// Convite para o grupo: quem pagou, pela busca salva. A lista fica guardada (grupo_pagos); depois da primeira leitura, o app
// só lê no ASAAS os últimos dias e junta. A folga existe porque o ASAAS filtra pela criação (link) ou pelo vencimento
// (valor), não pelo dia do pagamento. Quem paga pelo link mais tarde que isso entra pelo webhook (avisarConvite).
//   GET /api/oferendas?lista=grupopagos            — a lista guardada com os últimos dias relidos
//        &copia=1: só a guardada, sem ir ao ASAAS · &tudo=1: lê de novo desde a data inicial
//     → { busca, em (última leitura completa ou null), resultados: [{ id, conta, nome, telefone, tom, valor, vencimento, descricao }], avisos }
const FOLGA_CONVITE_DIAS = 15;
const maisDias = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
export function inicioDaLeitura(de, ultima) {
  const d = ultima ? maisDias(ultima, -FOLGA_CONVITE_DIAS) : de;
  return d > de ? d : de;
}
export async function convitePagos(eu, query) {
  if (!ehRoot(eu)) throw new HttpError(403, 'Só o admin root vê o convite do grupo.');
  const c = await db.rpc('grupo_copia_ler');
  const guardada = { busca: c.busca, em: c.em, resultados: c.lista, avisos: [] };
  if (query.copia === '1') return guardada;
  const g = c.grupo;
  if (!g.link) throw new HttpError(400, 'Salve a busca do convite primeiro.');
  const completa = query.tudo === '1' || !c.em;
  const desde = completa ? g.de : inicioDaLeitura(g.de, c.emDia);
  // Por valor sem a data final, até 30 dias à frente: quem pagou antes do vencimento também entra.
  const ate = g.pagamento ? '' : g.ate || maisDias(hojeBR(), 30);
  // Período por valor que já fechou há mais tempo que a folga: não há o que reler.
  if (ate && desde > ate) return guardada;
  const r = await buscaAsaas(eu, { tipo: g.pagamento ? 'pagamento' : 'valor', q: g.pagamento || g.valor, conta: 'ambas', de: desde, ate }, { pendentes: c.pendentes });
  const lista = r.resultados.filter((x) => x.id && x.tom === 'pago').map((x) => ({
    base: g.pagamento ? x.criada : x.vencimento,
    dados: { id: x.id, conta: x.conta, nome: x.nome, telefone: x.telefone, tom: x.tom, valor: x.valor, vencimento: x.vencimento, descricao: x.descricao },
  }));
  const n = await db.rpc('grupo_copia_guardar', { busca: c.busca, desde, completa, parcial: r.parcial, inicio: c.agora, lidos: r.lidos, lista });
  return { busca: n.busca, em: n.em, resultados: n.lista, avisos: r.avisos };
}

// Pessoas do cadastro para a busca por nome, separadas por grupo (corrente, curimba, cada turma e alunos sem turma).
// Lida só quando a tela abre a busca por nome.   GET /api/oferendas?lista=asaaspessoas → { grupos: [{ nome, pessoas: [{ chave, nome }] }] }
export async function pessoasAsaas(eu) {
  exigirVer(eu);
  const c = await candidatos();
  const so = (l) => l.map(({ chave, nome }) => ({ chave, nome }));
  return { grupos: [
    { nome: 'Corrente', pessoas: so(c.corrente) },
    { nome: 'Curimba', pessoas: so(c.curimba) },
    ...c.turmas.map((t) => ({ nome: 'Alunos · ' + t.nome, pessoas: so(t.pessoas) })),
    { nome: 'Alunos sem turma', pessoas: so(c.semTurma) },
  ].filter((g) => g.pessoas.length) };
}

// Com ?mes=AAAA-MM, só as Cobranças do app daquele mês ({ mes, meses, cobrancas }); sem, a aba toda, com as do mês atual.
export async function respostaAsaas(eu, query = {}) {
  exigirVer(eu);
  const mes = mesValido(query.mes);
  if (!mes) return respostaRoot(eu);
  const r = await db.rpc('asaas_cobrancas_mes', { mes });
  return { ...r, cobrancas: cobrancasDaTela(r.cobrancas) };
}

// Webhooks recebidos (Financeiro): { dias, eventos: [{ conta ('' = não identificada), dia, evento, ... }] }, do dia mais novo para o
// mais antigo. Um lote só, dia a dia pelo índice de recebido_em: contar tudo lia os 180 dias guardados.
const DIAS_WEBHOOKS = 4;   // hoje e os 3 anteriores
export async function webhooksAsaas(eu) {
  exigirVer(eu);
  const hoje = hojeBR();
  const partes = Array.from({ length: DIAS_WEBHOOKS }, (_, i) => maisDias(hoje, -i)).flatMap((dia) => [...Object.keys(PREFIXO), ''].map((conta) => ({ conta, dia })));
  const listas = await db.lote(partes.map((p) => ({ funcao: 'asaas_webhooks_dia', p })));
  return { dias: DIAS_WEBHOOKS, eventos: listas.flatMap((L, i) => (L || []).map((e) => ({ ...e, ...partes[i] }))) };
}

// Links do ASAAS (Financeiro): direto do ASAAS, em três leituras para a tela não esperar pela mais lenta (nada fica guardado,
// só o nome de cliente novo). As contas correm juntas; a que falhar vem com o erro e não derruba a outra.
//   (sem ver)      os links de pagamento cadastrados
//                  → { contas: [{ conta, cortado, links: [{ id, nome, valor (null = quem paga escolhe), tipo, ativo, link }] }  ou  { conta, erro }] }
//   ver=cobrancas  as cobranças dos links criadas nos últimos 30 dias (o ASAAS não filtra por link: lê as da conta e separa)
//                  → { contas: [{ conta, cortado, cobrancas: [{ id, linkId, situacao, valor, criada, paga, vencimento, fatura, cliente }] }  ou  { conta, erro }] }
//   ver=nomes&conta=A&ids=cus_1,cus_2  → { nomes: { cus_1: 'Fulana' } }  (até 20 por vez)
const TEMPO_LINKS_MS = 6000;
const DIAS_LINKS = 30;
const MAX_NOMES_LINKS = 20;
const situacaoDoLink = (s) => (PAGO.includes(s) ? 'paga' : s === 'OVERDUE' ? 'vencida' : /REFUND|CHARGEBACK/.test(s) ? 'estornada' : 'pendente');
const httpsOuVazio = (u) => (/^https:\/\//.test(u || '') ? u : '');
const linkDaTela = (l) => ({
  id: String(l.id), nome: String(l.name || ''), valor: Number(l.value) || null, tipo: String(l.chargeType || ''),
  ativo: l.active !== false, link: httpsOuVazio(l.url),
});
const cobrancaDaTela = (pg) => ({
  id: String(pg.id), linkId: String(pg.paymentLink), situacao: situacaoDoLink(String(pg.status)), valor: Number(pg.value) || 0,
  criada: pg.dateCreated || null, paga: pg.clientPaymentDate || pg.paymentDate || null, vencimento: pg.dueDate || null,
  fatura: httpsOuVazio(pg.invoiceUrl), cliente: String(pg.customer || ''),
});
export async function linksAsaas(eu, query = {}) {
  exigirVer(eu);
  if (query.ver === 'nomes') {
    const conta = String(query.conta || '');
    const ids = [...new Set(String(query.ids || '').split(','))];
    if (!Object.hasOwn(PREFIXO, conta)) throw new HttpError(400, 'Conta inválida.');
    if (ids.length > MAX_NOMES_LINKS || !ids.every((id) => /^cus_\w{1,60}$/.test(id))) throw new HttpError(400, 'Cliente inválido.');
    const clientes = await clientesAsaas(conta, ids, { ms: ESPERA_BUSCA_MS.dados });
    return { nomes: Object.fromEntries([...clientes.values()].map((c) => [c.id, c.nome])) };
  }
  const limite = Date.now() + TEMPO_LINKS_MS;
  const cobrancas = query.ver === 'cobrancas';
  const desde = maisDias(hojeBR(), -DIAS_LINKS);
  return { contas: await Promise.all(Object.keys(PREFIXO).map(async (conta) => {
    if (!varAsaas(PREFIXO[conta], 'API_KEY')) return { conta, erro: 'Sem a chave desta conta na Vercel.' };
    try {
      if (cobrancas) {
        const { lista, cortado } = await lerCobrancas(conta, `${encodeURIComponent('dateCreated[ge]')}=${desde}`, (pg) => !!pg.paymentLink, limite);
        return { conta, cortado, cobrancas: lista.map(cobrancaDaTela) };
      }
      const { lista, cortado } = await lerPaginas(conta, '/paymentLinks?includeDeleted=false', () => true, limite);
      return { conta, cortado, links: lista.map(linkDaTela) };
    } catch (e) {
      if (!(e instanceof HttpError)) throw e;
      return { conta, erro: e.message };
    }
  })) };
}

// Convite para o grupo (Financeiro): o que o root salva para achar quem pagou e mandar o link.
function dadosGrupo(b) {
  const t = (k, max) => String(b[k] ?? '').trim().slice(0, max);
  const g = { pagamento: t('pagamento', 300), valor: t('valor', 20).replace(/^r\$\s*/i, ''), de: t('de', 10), ate: t('ate', 10), descricao: t('descricao', 100), link: t('link', 200), mensagem: t('mensagem', 1000) };
  // Com o link de pagamento, a busca é por ele e o valor não conta.
  if (g.pagamento) {
    if (!codigoDoLink(g.pagamento)) throw new HttpError(400, ERRO_LINK);
  } else if (!(valorDaBusca(g.valor) > 0)) throw new HttpError(400, 'Valor inválido. Ex.: 97 ou 97,50.');
  // Sem a data final, a busca acompanha o dia (todo dia pode ter gente nova).
  if (!dataValida(g.de) || (g.ate && !dataValida(g.ate))) throw new HttpError(400, 'Data inválida.');
  if (g.ate && g.de > g.ate) throw new HttpError(400, 'A data inicial é depois da final.');
  if (g.ate && (Date.parse(g.ate) - Date.parse(g.de)) / 86400000 > MAX_DIAS_PERIODO) throw new HttpError(400, 'Período de no máximo 1 ano.');
  if (!/^https:\/\/chat\.whatsapp\.com\/\S+$/.test(g.link)) throw new HttpError(400, 'Cole o link de convite do grupo (https://chat.whatsapp.com/…).');
  if (!g.mensagem) throw new HttpError(400, 'Escreva a mensagem.');
  return g;
}

// mesCobrancas: o mês aberto nas Cobranças do app, para a resposta não trocar o que está na tela.
export async function acaoAsaas(eu, b) {
  exigirEditar(eu);
  const mes = mesValido(b.mesCobrancas);
  if (b.op === 'ativar') {
    if (typeof b.ativo !== 'boolean') throw new HttpError(400, 'Informe se o Pix fica ligado.');
    if (b.ativo && !configurado()) throw new HttpError(400, 'Configure ASAAS_COMPRAS_API_KEY e ASAAS_COMPRAS_WEBHOOK_TOKEN na Vercel antes de ligar.');
    await db.rpc('asaas_ativar', { ativo: b.ativo });
  } else if (b.op === 'credito') {
    const chave = String(b.chave || '');
    if (!/^[pa]:/.test(chave)) throw new HttpError(400, 'Escolha a pessoa.');
    validarId(chave.slice(2), 'Pessoa');
    await db.rpc('asaas_credito_salvar', b.remover === true ? { chave, remover: true } : { chave, por: eu.nome || '' });
  } else if (b.op === 'contatos') {
    return { ...(await respostaRoot(eu, mes)), contatos: await contatosAsaas(b) };
  } else if (b.op === 'grupo' || b.op === 'convite' || b.op === 'grupoPush') {
    if (!ehRoot(eu)) throw new HttpError(403, 'Só o admin root envia o convite do grupo.');
    if (b.op === 'grupo') await db.rpc('asaas_grupo_salvar', dadosGrupo(b));
    else if (b.op === 'grupoPush') {
      const endpoint = endpointValido(b.endpoint);
      if (!endpoint) throw new HttpError(400, 'Aparelho inválido.');
      await db.rpc('grupo_push_salvar', b.remover === true ? { endpoint, remover: true } : { endpoint, chave: chavePessoa(eu) });
    } else {
      if (!['A', 'B'].includes(b.conta) || !/^pay_\w{1,60}$/.test(String(b.id || '')) || typeof b.enviado !== 'boolean') throw new HttpError(400, 'Cobrança inválida.');
      return db.rpc('asaas_convite_marcar', { conta: b.conta, cobranca: b.id, enviado: b.enviado });
    }
  } else if (b.op === 'cancelar') {
    const id = validarId(b.id, 'Cobrança');
    const c = await db.rpc('asaas_cobranca', { id });
    if (!c) throw new HttpError(404, 'Cobrança não encontrada.');
    if (c.status !== 'pendente') throw new HttpError(400, 'Só dá para cancelar cobrança pendente.');
    if (c.asaasId) await chamarAsaas(PREFIXO[c.conta || 'A'], 'DELETE', `/payments/${encodeURIComponent(c.asaasId)}`);
    await db.rpc('asaas_cobranca_cancelar', { id });
  } else {
    throw new HttpError(400, 'Ação inválida.');
  }
  return respostaRoot(eu, mes);
}
