// Avisos do ASAAS (sub-aba do Financeiro): acha os clientes com aviso de cobrança ligado no ASAAS, em cada tipo (WhatsApp, e-mail,
// SMS e ligação para a pessoa; e-mail e SMS para a casa), e desliga um tipo por vez, sem mexer nos outros.
//   GET  ?lista=asaaswhatsapp                       → { contas: [{ conta, ambiente }] (as que têm chave), grupos: [{ id, nome }] (os do cadastro) }
//   GET  ?lista=asaaswhatsapp&conta=A|B&inicio=<n>[&grupo=<nome do grupo no ASAAS>][&guardado=1: aceita a leitura de até 10 min] → { itens, total, lidoEm, proximo (null = acabou) }  (uma página de clientes)
//   POST { acao: 'asaaswhatsapp', op: 'conferir' | 'desligar', conta, ids, canal? } → { itens }  (desligar: ASAAS → Editar; canal: uma chave de DESLIGA; sem ela, 'whatsapp')
// item: { id, nome?, ligados (quantos avisos com WhatsApp), emails, sms, ligacoes, emailsCasa, smsCasa (quantos avisos ligados vão por ali), avisos (total), erro,
//   quando? ({ canal: [[evento, dias]] }: em que momento cada um sai),
//   mudo? (o cliente está com todos os avisos desligados), temEmail? (há endereço no ASAAS; o endereço não sai daqui), temTelefone? (idem),
//   grupos? (os do cadastro em que a pessoa está; vazio = não achou a pessoa) }
// A configuração é por cliente (o ASAAS não tem uma da conta na API). Nada é guardado no app. A tela pede aos poucos (a função tem 15 s).
import { HttpError } from './http.js';
import { PREFIXO, varAsaas } from './asaasEnv.js';
import { chamarAsaas, lerAsaas } from './asaas.js';
import { candidatos } from './iemanja.js';
import { db } from './db.js';
import { hashCpf, preencherHashes } from './cpf.js';
import { pode } from '../../shared/permissoes.js';
import { soDigitos } from '../../shared/formato.js';

const POR_PAGINA = 20;
const LISTA = 100;   // clientes por consulta: uma serve para 5 páginas da tela
const JUNTOS = 10;
const MAX_IDS = 5;
const ESPERA_LER_MS = 3500;
const ESPERA_MUDAR_MS = 6000;
const CANAIS = ['enabled', 'emailEnabledForProvider', 'smsEnabledForProvider', 'emailEnabledForCustomer', 'smsEnabledForCustomer', 'phoneCallEnabledForCustomer', 'whatsappEnabledForCustomer'];
// O que cada canal desliga no ASAAS e o número do item que ele zera.
const DESLIGA = {
  whatsapp: { campo: 'whatsappEnabledForCustomer', conta: 'ligados', nome: 'WhatsApp' },
  email: { campo: 'emailEnabledForCustomer', conta: 'emails', nome: 'e-mail' },
  sms: { campo: 'smsEnabledForCustomer', conta: 'sms', nome: 'SMS' },
  ligacao: { campo: 'phoneCallEnabledForCustomer', conta: 'ligacoes', nome: 'aviso por ligação' },
  emailCasa: { campo: 'emailEnabledForProvider', conta: 'emailsCasa', nome: 'e-mail para a casa' },
  smsCasa: { campo: 'smsEnabledForProvider', conta: 'smsCasa', nome: 'SMS para a casa' },
};

const com = (avisos, campo) => avisos.filter((n) => n[campo] === true);

// L: a leitura guardada de lerAsaas; sem ele (desligar), sempre na hora.
async function lerAvisos(conta, id, L) {
  const caminho = `/customers/${encodeURIComponent(id)}/notifications?limit=100`;
  const r = L ? await lerAsaas(PREFIXO[conta], caminho, ESPERA_LER_MS, L) : await chamarAsaas(PREFIXO[conta], 'GET', caminho, null, ESPERA_LER_MS);
  // Resposta 200 sem a lista não pode passar por "não tem WhatsApp".
  if (!Array.isArray(r?.data)) throw new HttpError(502, 'O ASAAS respondeu de um jeito inesperado. Tente de novo em instantes.');
  return r.data.filter((n) => !n.deleted);
}

// Falha de um cliente não derruba os outros: vai no item dele.
async function comErro(id, fazer) {
  try { return { id, erro: '', ...(await fazer()) }; } catch (e) {
    if (!(e instanceof HttpError)) throw e;
    return { id, erro: e.message };
  }
}
const conferir = (conta, id, L = {}) => comErro(id, async () => {
  const avisos = await lerAvisos(conta, id, L);
  const r = { avisos: avisos.length, quando: {} };
  for (const [canal, { campo, conta: numero }] of Object.entries(DESLIGA)) {
    // O WhatsApp conta também o aviso desativado: se alguém o reativar no painel, ele volta a sair.
    const L = com(avisos, campo).filter((n) => canal === 'whatsapp' || n.enabled !== false);
    r[numero] = L.length;
    r.quando[canal] = L.map((n) => [String(n.event || ''), Number(n.scheduleOffset) || 0]);
  }
  return r;
});

const desligar = (conta, id, { campo, conta: numero, nome }) => comErro(id, async () => {
  const ligados = com(await lerAvisos(conta, id), campo);
  if (!ligados.length) return { [numero]: 0 };
  const r = await chamarAsaas(PREFIXO[conta], 'PUT', '/notifications/batch', {
    customer: id, notifications: ligados.map((n) => ({ id: n.id, [campo]: false })),
  }, ESPERA_MUDAR_MS);
  const depois = new Map((r?.notifications || []).map((n) => [n.id, n]));
  if (ligados.some((n) => depois.get(n.id)?.[campo] !== false)) throw new HttpError(502, 'O ASAAS não confirmou. Confira de novo.');
  // Só o canal pedido pode mudar. Se o ASAAS mexer em outro canal, a tela para e avisa.
  if (ligados.some((n) => CANAIS.some((c) => c !== campo && typeof n[c] === 'boolean' && depois.get(n.id)[c] !== n[c]))) {
    return { [numero]: 0, erro: `O ${nome} foi desligado, mas outro aviso deste cliente também mudou. Confira no painel do ASAAS.`, parar: true };
  }
  return { [numero]: 0 };
});

// Grupos do cadastro: Corrente, Curimba, cada turma e alunos sem turma; 'outros' = tem cadastro, mas fora deles (ex.: consulente).
const gruposDe = (c) => [
  { id: 'corrente', nome: 'Corrente', pessoas: c.corrente }, { id: 'curimba', nome: 'Curimba', pessoas: c.curimba },
  ...c.turmas, { id: 'semTurma', nome: 'Alunos sem turma', pessoas: c.semTurma }, { id: 'outros', nome: 'Outros cadastros', pessoas: [] },
];

// → (cliente do ASAAS) => ids dos grupos. A pessoa é achada pela referência que o app pôs no cliente ou pelo hash do CPF, que
// pode ser de mais de um cadastro; o nome não liga ninguém.
async function lerCadastro() {
  // Nome '%' = todo o cadastro; sem contas, a busca não traz cobrança nenhuma.
  const [c, { gente }] = await Promise.all([candidatos(), db.rpc('asaas_buscar', { contas: [], nome: '%' })]);
  const grupoDaChave = new Map(gruposDe(c).flatMap((g) => g.pessoas.map((p) => [p.chave, g.id])));
  const chaves = new Set(gente.map((g) => g.chave));
  const porHash = new Map();
  gente.filter((g) => g.hash).forEach((g) => porHash.set(g.hash, [...(porHash.get(g.hash) || []), g.chave]));
  return (cli) => {
    const cpf = soDigitos(cli.cpfCnpj);
    let hash = '';
    if (cpf.length === 11) { try { hash = hashCpf(cpf); } catch { /* sem CPF_CHAVE: só pela referência */ } }
    const dele = [...(chaves.has(cli.externalReference) ? [cli.externalReference] : []), ...(porHash.get(hash) || [])];
    return [...new Set(dele.map((k) => grupoDaChave.get(k) || 'outros'))];
  };
}

function exigirConta(conta) {
  if (!Object.hasOwn(PREFIXO, conta)) throw new HttpError(400, 'Conta inválida.');
  if (!varAsaas(PREFIXO[conta], 'API_KEY')) throw new HttpError(400, 'Esta conta do ASAAS está sem a chave na Vercel.');
  return conta;
}
const exigirVer = (eu) => { if (!pode(eu, 'asaas:ver')) throw new HttpError(403, 'Seu perfil não tem a aba Financeiro.'); };

export async function respostaAvisosAsaas(eu, query) {
  exigirVer(eu);
  if (!query.conta) {
    await preencherHashes().catch(() => { /* sem CPF_CHAVE: só os hashes que já estão gravados */ });
    return { grupos: gruposDe(await candidatos()).map(({ id, nome }) => ({ id, nome })), contas: Object.keys(PREFIXO).filter((k) => varAsaas(PREFIXO[k], 'API_KEY')).map((conta) => {
      const url = varAsaas(PREFIXO[conta], 'API_URL');
      return { conta, ambiente: url && !/sandbox/i.test(url) ? 'Produção' : 'Sandbox (testes)' };
    }) };
  }
  const conta = exigirConta(String(query.conta));
  const inicio = Number(query.inicio || 0);
  if (!Number.isInteger(inicio) || inicio < 0) throw new HttpError(400, 'Página inválida.');
  const grupo = String(query.grupo || '').trim().slice(0, 100);
  const L = { guardado: query.guardado === '1' };
  // As páginas seguintes da mesma lista aproveitam a consulta da primeira, mesmo lendo na hora.
  const de = Math.floor(inicio / LISTA) * LISTA;
  const daLista = { guardado: L.guardado || inicio > de };
  const [r, gruposDoCliente] = await Promise.all([
    lerAsaas(PREFIXO[conta], `/customers?limit=${LISTA}&offset=${de}${grupo ? `&groupName=${encodeURIComponent(grupo)}` : ''}`, ESPERA_LER_MS, daLista),
    lerCadastro(),
  ]);
  if (!Array.isArray(r?.data)) throw new HttpError(502, 'O ASAAS respondeu de um jeito inesperado. Tente de novo em instantes.');
  const fim = inicio - de + POR_PAGINA;
  const clientes = r.data.slice(inicio - de, fim).filter((c) => !c.deleted);
  const itens = [];
  for (let i = 0; i < clientes.length; i += JUNTOS) {
    itens.push(...await Promise.all(clientes.slice(i, i + JUNTOS).map(async (c) => ({
      ligados: 0, ...(await conferir(conta, c.id, L)), nome: String(c.name || ''), mudo: c.notificationDisabled === true, temEmail: !!String(c.email || c.additionalEmails || '').trim(), temTelefone: !!soDigitos(c.mobilePhone || c.phone), grupos: gruposDoCliente(c),
    }))));
  }
  return { itens, total: Number(r.totalCount) || 0, lidoEm: Math.min(daLista.em, L.em || Infinity), proximo: fim < r.data.length ? inicio + POR_PAGINA : r.hasMore && r.data.length ? de + LISTA : null };
}

export async function acaoAvisosAsaas(eu, b) {
  exigirVer(eu);
  if (!['conferir', 'desligar'].includes(b.op)) throw new HttpError(400, 'Ação inválida.');
  if (b.op === 'desligar' && !pode(eu, 'asaas:editar')) throw new HttpError(403, 'Seu perfil só pode olhar.');
  const canal = b.canal === undefined ? 'whatsapp' : String(b.canal);
  if (!Object.hasOwn(DESLIGA, canal)) throw new HttpError(400, 'Canal inválido.');
  const conta = exigirConta(String(b.conta || ''));
  const ids = Array.isArray(b.ids) ? [...new Set(b.ids.map(String))] : [];
  if (!ids.length || ids.length > MAX_IDS || !ids.every((id) => /^cus_\w{1,60}$/.test(id))) throw new HttpError(400, `Envie de 1 a ${MAX_IDS} clientes por vez.`);
  return { itens: await Promise.all(ids.map((id) => (b.op === 'desligar' ? desligar(conta, id, DESLIGA[canal]) : conferir(conta, id)))) };
}
