// Cliente do ASAAS na primeira compra: o nome vai do Perfil e o que já existe é reusado (ASAAS e banco falsos).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cobrarAvulso, gerarPix } from '../api/_lib/asaas.js';
import { cifrar } from '../api/_lib/cpf.js';
import { db } from '../api/_lib/db.js';

// Gera uma cobrança e devolve os nomes dos clientes criados no ASAAS.
async function nomesCriados(eu, perfil, { cliente = null, compras = false } = {}) {
  const antes = { rpc: db.rpc, fetch: globalThis.fetch };
  const env = { ASAAS_COMPRAS_API_KEY: 'a', ASAAS_COMPRAS_WEBHOOK_TOKEN: 't' };
  const envAntes = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]]));
  Object.assign(process.env, env);
  const nomes = [];
  const lerPerfil = (r) => { if (perfil instanceof Error) throw perfil; return r; };
  const respostas = {
    asaas_minhas: () => ({ cliente }),
    asaas_ativo: () => true,
    asaas_reservas_paradas: () => [],
    asaas_contas_a_pagar: () => ['A'],
    asaas_cobranca_reservar: () => ({ id: 'r1', valor: 10 }),
    config_casa: () => ({}),
    aluno_perfil_ler: () => lerPerfil(perfil),
    perfil_ler: () => lerPerfil({ perfil }),
  };
  db.rpc = async (f) => respostas[f]?.() ?? null;
  globalThis.fetch = async (url, op) => {
    if (String(url).endsWith('/customers')) { nomes.push(JSON.parse(op.body).name); return Response.json({ id: 'cus_1' }); }
    return Response.json({ id: 'pay_1' });
  };
  try {
    if (compras) await gerarPix(eu, { pedido: 1, cpf: '52998224725' });
    else await cobrarAvulso(eu, 'p:1', { id: 'r1', valor: 10 }, 'Teste', { cpf: '52998224725' });
  } finally {
    db.rpc = antes.rpc; globalThis.fetch = antes.fetch;
    for (const [k, v] of Object.entries(envAntes)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
  return nomes;
}

const completo = { info: { nome: ' Maria da Silva Souza ' } };

test('cliente novo no ASAAS leva o Nome completo do Perfil (pessoa e aluno, avulsa e Compras)', async () => {
  assert.deepEqual(await nomesCriados({ nome: 'Maria S.', pessoaId: '1' }, completo), ['Maria da Silva Souza']);
  assert.deepEqual(await nomesCriados({ nome: 'Maria S.', alunoId: '1' }, completo), ['Maria da Silva Souza']);
  assert.deepEqual(await nomesCriados({ nome: 'Maria S.', pessoaId: '1' }, completo, { compras: true }), ['Maria da Silva Souza']);
});

test('sem Nome completo, sem cadastro ou com falha na leitura, vai o nome do app', async () => {
  assert.deepEqual(await nomesCriados({ nome: 'Maria S.', pessoaId: '1' }, { info: { nome: '' } }), ['Maria S.']);
  assert.deepEqual(await nomesCriados({ nome: 'Maria S.', alunoId: '1' }, null), ['Maria S.']);
  assert.deepEqual(await nomesCriados({ nome: 'Root', id: '9' }, completo), ['Root']);
  assert.deepEqual(await nomesCriados({ nome: 'Maria S.', pessoaId: '1' }, new Error('caiu')), ['Maria S.']);
});

test('quem já tem cliente no ASAAS não ganha outro', async () => {
  assert.deepEqual(await nomesCriados({ nome: 'Maria S.', pessoaId: '1' }, completo, { cliente: 'cus_0' }), []);
});

// Primeira compra de quem já tem (ou não) cliente no ASAAS com o mesmo CPF. → { cliente cobrado, criou, salvo }
const CPF = '52998224725';
const CHAVE = 'p:1';
async function comprar(clientes, { cadastro = CPF, nome = 'Maria da Silva Souza', compras = false, busca = null } = {}) {
  const antes = { rpc: db.rpc, fetch: globalThis.fetch, env: { ...process.env } };
  Object.assign(process.env, { ASAAS_COMPRAS_API_KEY: 'a', ASAAS_COMPRAS_WEBHOOK_TOKEN: 't', CPF_CHAVE: 'chave-de-teste-do-cpf-com-32-letras-ou-mais' });
  const r = { criou: false };
  const respostas = {
    asaas_minhas: () => ({ cliente: null }), asaas_ativo: () => true, asaas_reservas_paradas: () => [], asaas_contas_a_pagar: () => ['A'],
    asaas_cobranca_reservar: () => ({ id: 'r1', valor: 10 }), config_casa: () => ({}), perfil_ler: () => ({ perfil: { info: { nome } } }),
    cpf_ler: () => (cadastro ? { cifrado: cifrar(cadastro, '1') } : null),
    asaas_cliente_salvar: (p) => { r.salvo = p.clienteId; },
  };
  db.rpc = async (f, p) => respostas[f]?.(p) ?? null;
  globalThis.fetch = async (url, op) => {
    const u = String(url);
    if (op.method === 'GET' && u.includes('/customers?')) return busca ? busca() : Response.json({ data: clientes });
    if (op.method === 'POST' && u.endsWith('/customers')) { r.criou = true; return Response.json({ id: 'cus_novo' }); }
    if (op.method === 'POST' && u.endsWith('/payments')) r.cliente = JSON.parse(op.body).customer;
    return Response.json({ id: 'pay_1' });
  };
  const eu = { nome: 'Maria S.', pessoaId: '1' };
  try {
    if (compras) await gerarPix(eu, { pedido: 1, cpf: CPF });
    else await cobrarAvulso(eu, CHAVE, { id: 'r1', valor: 10 }, 'Teste', { cpf: CPF });
  } finally {
    db.rpc = antes.rpc; globalThis.fetch = antes.fetch;
    for (const k of Object.keys(process.env)) if (!(k in antes.env)) delete process.env[k];
    Object.assign(process.env, antes.env);
  }
  assert.equal(r.salvo, r.cliente, 'guarda o mesmo cliente que cobrou');
  return [r.cliente, r.criou];
}
const cli = (id, extra = {}) => ({ id, name: 'MARIA SILVA', cpfCnpj: CPF, dateCreated: '2026-05-01', ...extra });

test('primeira compra usa o cliente que já existe no ASAAS com o CPF do cadastro (Compras e avulsa)', async () => {
  assert.deepEqual(await comprar([cli('cus_painel')]), ['cus_painel', false]);
  assert.deepEqual(await comprar([cli('cus_painel')], { compras: true }), ['cus_painel', false]);
});

test('mais de um cliente: o que o app criou para a pessoa; sem ele, o mais antigo', async () => {
  const [novo, velho] = [cli('cus_novo2', { dateCreated: '2026-06-01' }), cli('cus_velho', { dateCreated: '2025-01-01' })];
  assert.deepEqual(await comprar([novo, velho]), ['cus_velho', false]);
  assert.deepEqual(await comprar([velho, cli('cus_app', { externalReference: CHAVE, name: 'Outro Nome' })]), ['cus_app', false]);
});

test('na dúvida cria um cliente novo, como antes', async () => {
  const criou = ['cus_novo', true];
  assert.deepEqual(await comprar([]), criou);
  assert.deepEqual(await comprar([cli('x')], { cadastro: null }), criou, 'CPF só digitado, sem estar no cadastro');
  assert.deepEqual(await comprar([cli('x')], { cadastro: '15350946056' }), criou, 'CPF digitado diferente do cadastro');
  assert.deepEqual(await comprar([cli('x', { name: 'José Pereira' })]), criou, 'outro nome');
  assert.deepEqual(await comprar([cli('x', { name: 'Maria' })]), criou, 'só o primeiro nome não basta');
  assert.deepEqual(await comprar([cli('x', { externalReference: 'p:2' })]), criou, 'cliente de outro cadastro');
  assert.deepEqual(await comprar([cli('x', { deleted: true })]), criou, 'removido');
  assert.deepEqual(await comprar([cli('x', { cpfCnpj: '15350946056' })]), criou, 'o ASAAS ignorou o filtro');
  assert.deepEqual(await comprar([], { busca: () => Response.json({}, { status: 503 }) }), criou, 'a busca falhou');
  assert.deepEqual(await comprar([], { busca: () => Response.json({}) }), criou, 'resposta sem a lista');
});
