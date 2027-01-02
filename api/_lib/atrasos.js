// Pagamentos em atraso das duas contas do ASAAS, no bloco da aba Geral: a B (mensalidades, doações…, cobranças feitas
// no próprio ASAAS) e a A (a das Compras, cujos links o app gera). O app só lê as vencidas (status OVERDUE) e liga cada
// uma à pessoa: na conta A, pela referência do cliente que o app criou (a chave da pessoa); nas duas, pelo CPF do Perfil
// (o CPF é decifrado só aqui, em memória; nunca vai para a tela). Link da conta A que já foi trocado por outro, ou de
// item pago ou cancelado, não conta (o filtro fica em atrasos_ler).
// A leitura fica guardada em asaas2_atrasos e é refeita no máximo a cada 30 minutos, ou no Atualizar:
// o do root (e do Admin financeiro) lê sempre; o da pessoa só se a última leitura tiver mais de 1 minuto (toques repetidos
// não viram chamadas ao ASAAS). Uma leitura por vez (atrasos_reservar, 30 s): quem pede junto recebe a guardada, com
// lendo: true; só o Atualizar do root não espera. Com os clientes guardados, cada leitura é barata (1 ou 2 chamadas ao ASAAS).
// Não usa webhook: a fonte é sempre o ASAAS na hora da leitura. Os dados dos clientes (nome, telefone, hash do CPF e
// referência) ficam guardados sem prazo (asaas_clientes_info): cada leitura busca só as cobranças e os clientes novos.
// A pessoa é achada pelo hash do CPF do Perfil, sem decifrar os CPFs.
//
//   GET /api/giras?lista=atrasos[&atualizar=1]
//     → { configurado, contas: { A, B } (quais estão ligadas), root, atualizadoEm, erro?, vencida?, lendo?, semSenha?, verComoSemSenha?, atrasos: [...] }
//   Cada item traz a conta ('A' ou 'B'). Pessoa da corrente ou aluno: só as próprias (id, conta, valor, vencimento,
//   descricao, link e, nas das Compras, itens: [{ descricao, quantidade, valor }]), e só com a senha criada. No "Ver como" do root, a lista vem mesmo sem a senha, com verComoSemSenha
//   (a tela avisa que a pessoa ainda não vê o bloco).
//   Root: todas, com nome, nomeCompleto e telefone para o lembrete.
//   aVencer: as cobranças pendentes da própria pessoa que vencem até daqui a DIAS_A_VENCER dias, mais as vencidas há até
//   DIAS_TOLERANCIA dias que o ASAAS ainda dá como pendentes (fim de semana, feriado) (mesmos campos e a
//   mesma regra da senha). Não são atraso: não entram em atrasos. Root: todas, com nome, telefone e ligado.
//
// Variáveis (só no servidor): ASAAS_MENSALIDADE_API_KEY e ASAAS_MENSALIDADE_API_URL (conta B) · ASAAS_COMPRAS_API_KEY e ASAAS_COMPRAS_API_URL (conta A).
// Sem a URL, usa o sandbox.

import { HttpError, hojeBR } from './http.js';
import { db } from './db.js';
import { chamarAsaas, clientesAsaas } from './asaas.js';
import { PREFIXO, varAsaas } from './asaasEnv.js';
import { pessoasPorHashCpf } from './cpf.js';
import { pode } from '../../shared/permissoes.js';
import { somarDias } from '../../shared/oraculo.js';
import { NOME_CONTA } from '../../shared/formato.js';

const VALIDADE_MS = 30 * 60 * 1000;
const INTERVALO_PESSOA_MS = 60 * 1000;
const MAX_COBRANCAS = 1000;
export const DIAS_A_VENCER = 5;
// A que vence no fim de semana ou feriado continua PENDING no ASAAS até o próximo dia útil: ainda não é atraso, mas não
// pode sumir dos dois blocos.
const DIAS_TOLERANCIA = 5;
const TEMPO_CLIENTES_MS = 8000;   // os clientes das pendentes não podem estourar os 15 s da função

const ligada = (k) => !!varAsaas(PREFIXO[k], 'API_KEY');
export const configuradoB = () => ligada('B');

// Lê no ASAAS as cobranças vencidas de uma conta (e as pendentes que vencem nos próximos dias) e os clientes novos delas (os guardados não são buscados de novo);
// liga cada uma à pessoa pelo hash do CPF.
async function listar(CONTA, filtro) {
  const cobrancas = [];
  for (let offset = 0; offset < MAX_COBRANCAS; offset += 100) {
    const r = await chamarAsaas(CONTA, 'GET', `/payments?${filtro}&limit=100&offset=${offset}`);
    cobrancas.push(...(r?.data || []));
    if (!r?.hasMore) break;
  }
  return cobrancas;
}

async function buscarNoAsaas(k, porHash, ate) {
  const hoje = hojeBR();
  const [vencidas, pendentes] = await Promise.all([
    listar(PREFIXO[k], 'status=OVERDUE'),
    // O aviso é extra: se a leitura das pendentes falhar, as vencidas continuam atualizadas.
    listar(PREFIXO[k], `status=PENDING&${encodeURIComponent('dueDate[ge]')}=${somarDias(hoje, -DIAS_TOLERANCIA)}&${encodeURIComponent('dueDate[le]')}=${somarDias(hoje, DIAS_A_VENCER)}`)
      .catch((e) => { console.error('[atrasos] pendentes da conta', k, e.message); return []; }),
  ]);
  const clientes = await clientesAsaas(k, vencidas.map((c) => c.customer));
  if (pendentes.length) (await clientesAsaas(k, pendentes.map((c) => c.customer), { ms: 4000, ate })).forEach((v, id) => clientes.set(id, v));
  return [...vencidas, ...pendentes].map((c) => {
    const cli = clientes.get(c.customer) || {};
    // Cliente que o app criou na conta A: a referência é a chave da pessoa ('p:<id>') ou do aluno ('a:<id>').
    const ref = String(cli.referencia || '');
    const daChave = /^p:[0-9a-f-]{36}$/.test(ref) ? ref.slice(2) : null;
    const doAluno = /^a:[0-9a-f-]{36}$/.test(ref) ? ref.slice(2) : '';
    const cpfHash = cli.cpfHash || '';
    return {
      id: String(c.id),
      referencia: String(c.externalReference || ''),
      alunoId: doAluno,
      cpfHash,
      pessoaId: daChave || (cpfHash && porHash.get(cpfHash)) || null,
      nome: String(cli.nome || ''),
      telefone: String(cli.telefone || ''),
      valor: Number(c.value) || 0,
      vencimento: c.dueDate || null,
      descricao: String(c.description || ''),
      link: /^https:\/\//.test(c.invoiceUrl || '') ? c.invoiceUrl : '',
      pendente: c.status === 'PENDING',
    };
  });
}

// Lê e guarda as contas ligadas, as duas ao mesmo tempo (em fila, a espera somada passava dos 15 s da função). Cada uma é
// lida e guardada sozinha: se uma falhar, a outra continua atualizada. → as que falharam: [{ k, e }]
async function lerContas() {
  const porHash = await pessoasPorHashCpf();
  const ate = Date.now() + TEMPO_CLIENTES_MS;
  return (await Promise.all(['B', 'A'].filter(ligada).map(async (k) => {
    try {
      await db.rpc('atrasos_salvar', { conta: k, itens: await buscarNoAsaas(k, porHash, ate) });
      return null;
    } catch (e) {
      console.error('[atrasos] leitura da conta', k, e.message);
      return { k, e };
    }
  }))).filter(Boolean);
}

// As vencidas destas contas, lidas agora no ASAAS (o aviso semanal do WhatsApp não pode cobrar quem já pagou). Lança se uma
// delas não respondeu: o total da pessoa sairia errado.
export async function vencidasAgora(contas) {
  await db.rpc('atrasos_reservar');   // quem abrir o app agora recebe a guardada, em vez de ler junto
  const falha = (await lerContas()).find((f) => contas.includes(f.k));
  if (falha) throw falha.e;
  return (await db.rpc('atrasos_ler')).itens.filter((i) => contas.includes(i.conta));
}

// soCache: a abertura do app (/auth/inicio) não espera o ASAAS; com a leitura vencida, devolve a guardada com vencida: true,
// e o app mostra e busca a nova por trás, pela rota própria. Sem nenhuma leitura ainda, devolve null. lido: o atrasos_ler que já veio no lote da abertura (uma ida a menos ao banco).
export async function atrasos(eu, atualizar, { soCache = false, lido = null } = {}) {
  if (eu.grupo && eu.grupo !== 'alunos') throw new HttpError(403, 'Este acesso não tem pagamentos.');
  // Visão de todos (ADMIN FINANCEIRO): quem vê a aba ASAAS (root e Admin financeiro).
  const root = pode(eu, 'asaas:ver');
  const contas = { A: ligada('A'), B: ligada('B') };
  if (!contas.A && !contas.B) return { configurado: false, contas, root, atrasos: [], aVencer: [] };
  // Pelo acesso da corrente ou dos alunos, só com a senha criada: sem ela, qualquer um entra com o nome de outra pessoa.
  // No "Ver como" quem olha é o root: mostra o que a pessoa veria depois de criar a senha.
  const semSenha = !root && (eu.papel === 'corrente' || eu.grupo === 'alunos') && !eu.temSenha;
  if (semSenha && !eu.verComo) return { configurado: true, contas, root, semSenha: true, atrasos: [], aVencer: [] };
  let s = lido || await db.rpc('atrasos_ler');
  let erro;
  const idade = s.atualizadoEm ? Date.now() - Date.parse(s.atualizadoEm) : Infinity;
  const forcar = !!atualizar && (root || idade > INTERVALO_PESSOA_MS);
  if (soCache && !s.atualizadoEm) return null;
  const vencida = soCache && idade > VALIDADE_MS;
  const precisa = !soCache && (forcar || idade > VALIDADE_MS);
  // O root que força reserva também (para os outros não lerem junto), mas lê mesmo se já houver uma leitura em andamento.
  const vez = precisa && (await db.rpc('atrasos_reservar')).ok;
  const lendo = precisa && !vez && !(forcar && root);
  if (precisa && !lendo) {
    const falhas = await lerContas();
    if (falhas.length && forcar && root && falhas.length === Object.values(contas).filter(Boolean).length) throw falhas[0].e;
    if (falhas.length) erro = `Não foi possível consultar ${falhas.length > 1 ? 'as contas' : `a conta ${NOME_CONTA[falhas[0].k]}`} do ASAAS agora; mostrando a última leitura.`;
    s = await db.rpc('atrasos_ler');
  }
  const minhas = (lista) => lista.filter((i) => (eu.pessoaId && i.pessoaId === eu.pessoaId) || (eu.alunoId && i.alunoId === eu.alunoId))
    .map(({ id, conta, valor, vencimento, descricao, link, itens }) => ({ id, conta, valor, vencimento, descricao, link, ...(itens ? { itens } : {}) }));
  const itens = root ? s.itens : minhas(s.itens);
  // A leitura guardada pode ser de ontem: a data confere de novo aqui.
  const aVencer = (root ? s.aVencer || [] : minhas(s.aVencer || [])).filter((i) => i.vencimento >= somarDias(hojeBR(), -DIAS_TOLERANCIA));
  return { configurado: true, contas, root, atualizadoEm: s.atualizadoEm, ...(erro ? { erro } : {}), ...(vencida ? { vencida } : {}), ...(lendo ? { lendo } : {}), ...(semSenha ? { verComoSemSenha: true } : {}), atrasos: itens, aVencer };
}
