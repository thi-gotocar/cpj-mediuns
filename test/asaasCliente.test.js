// Cliente novo no ASAAS: o nome vai do Perfil (ASAAS e banco falsos).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cobrarAvulso, gerarPix } from '../api/_lib/asaas.js';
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
