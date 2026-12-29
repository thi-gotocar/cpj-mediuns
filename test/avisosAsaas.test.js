// WhatsApp do ASAAS: achar quem tem o aviso ligado e desligar só esse canal (ASAAS falso).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { respostaAvisosAsaas, acaoAvisosAsaas } from '../api/_lib/avisosAsaas.js';

const ROOT = { nome: 'Root', permissoes: ['asaas:ver', 'asaas:editar'] };
const SO_VE = { nome: 'Fin', permissoes: ['asaas:ver'] };
let antes, clientes, avisos, puts, modo;
const aviso = (id, whats, mais = {}) => ({ id, enabled: true, emailEnabledForCustomer: true, smsEnabledForCustomer: true, phoneCallEnabledForCustomer: true, whatsappEnabledForCustomer: whats, ...mais });

beforeEach(() => {
  antes = { fetch: globalThis.fetch, env: { ...process.env } };
  Object.assign(process.env, { ASAAS_COMPRAS_API_KEY: 'k', ASAAS_COMPRAS_API_URL: 'http://asaas.falso/v3' });
  delete process.env.ASAAS_MENSALIDADE_API_KEY;
  puts = []; modo = 'ok';
  clientes = [{ id: 'cus_1', name: 'Ana' }, { id: 'cus_2', name: 'Bia', notificationDisabled: true }, { id: 'cus_3', name: 'Caio' }];
  avisos = { cus_1: [aviso('not_1', true), aviso('not_2', false), aviso('not_3', true)], cus_2: [aviso('not_4', true)], cus_3: [aviso('not_5', false)] };
  globalThis.fetch = async (url, op) => {
    const u = new URL(url);
    if (op.method === 'PUT') {
      const b = JSON.parse(op.body);
      puts.push(b);
      if (modo === 'recusa') return Response.json({ errors: [{ description: 'Sem permissão.' }] }, { status: 403 });
      if (modo === 'sem confirmar') return Response.json({});
      const lista = b.notifications.map((n) => Object.assign(avisos[b.customer].find((x) => x.id === n.id), n, modo === 'mexeu' ? { emailEnabledForCustomer: false } : {}));
      return Response.json({ notifications: lista });
    }
    const id = u.pathname.match(/customers\/(\w+)\/notifications/)?.[1];
    if (id) {
      if (modo === 'falha ' + id) return Response.json({}, { status: 503 });
      return Response.json(modo === 'sem lista' ? {} : { data: structuredClone(avisos[id]) });
    }
    const [n, de] = [Number(u.searchParams.get('limit')), Number(u.searchParams.get('offset'))];
    return Response.json({ data: clientes.slice(de, de + n), totalCount: clientes.length, hasMore: de + n < clientes.length });
  };
});
afterEach(() => {
  globalThis.fetch = antes.fetch;
  for (const k of Object.keys(process.env)) if (!(k in antes.env)) delete process.env[k];
  Object.assign(process.env, antes.env);
});
const desligar = (ids, eu = ROOT) => acaoAvisosAsaas(eu, { op: 'desligar', conta: 'A', ids });

test('lista quem tem WhatsApp ligado, página por página', async () => {
  for (let i = 4; i <= 25; i++) { clientes.push({ id: 'cus_' + i, name: 'C' + i }); avisos['cus_' + i] = []; }
  const p1 = await respostaAvisosAsaas(SO_VE, { conta: 'A' });
  assert.deepEqual(p1.itens.slice(0, 3).map((x) => [x.nome, x.ligados, x.mudo]), [['Ana', 2, false], ['Bia', 1, true], ['Caio', 0, false]]);
  assert.deepEqual([p1.itens.length, p1.total, p1.proximo], [20, 25, 20]);
  const p2 = await respostaAvisosAsaas(SO_VE, { conta: 'A', inicio: '20' });
  assert.deepEqual([p2.itens.length, p2.proximo], [5, null]);
});

test('desliga só o WhatsApp, só nos avisos que tinham', async () => {
  assert.deepEqual((await desligar(['cus_1', 'cus_3'])).itens, [{ id: 'cus_1', erro: '', ligados: 0 }, { id: 'cus_3', erro: '', ligados: 0 }]);
  assert.deepEqual(puts, [{ customer: 'cus_1', notifications: [{ id: 'not_1', whatsappEnabledForCustomer: false }, { id: 'not_3', whatsappEnabledForCustomer: false }] }]);
  assert.deepEqual(avisos.cus_1.map((n) => [n.whatsappEnabledForCustomer, n.emailEnabledForCustomer, n.smsEnabledForCustomer]), [[false, true, true], [false, true, true], [false, true, true]]);
  await desligar(['cus_1']);
  assert.equal(puts.length, 1);
});

test('falha nunca vira "sem WhatsApp" nem "desligado"', async () => {
  modo = 'falha cus_1';
  const r = await respostaAvisosAsaas(ROOT, { conta: 'A' });
  assert.ok(r.itens[0].erro);
  assert.equal(r.itens[1].ligados, 1);
  for (modo of ['sem lista', 'recusa', 'sem confirmar']) assert.ok((await desligar(['cus_1'])).itens[0].erro, modo);
});

test('se o ASAAS mudar outro canal junto, avisa e manda parar', async () => {
  modo = 'mexeu';
  const [x] = (await desligar(['cus_1'])).itens;
  assert.equal(x.parar, true);
  assert.match(x.erro, /outro aviso/);
});

test('permissão, conta e ids', async () => {
  await assert.rejects(desligar(['cus_1'], SO_VE), { status: 403 });
  await assert.rejects(respostaAvisosAsaas({ permissoes: [] }, {}), { status: 403 });
  assert.deepEqual((await respostaAvisosAsaas(SO_VE, {})).contas.map((c) => c.conta), ['A']);
  await assert.rejects(respostaAvisosAsaas(ROOT, { conta: 'B' }), { status: 400 });
  await assert.rejects(respostaAvisosAsaas(ROOT, { conta: 'toString' }), { status: 400 });
  for (const ids of [[], ['x'], ['cus_1/../2'], ['cus_1', 'cus_2', 'cus_3', 'cus_4', 'cus_5', 'cus_6']]) await assert.rejects(desligar(ids), { status: 400 });
  assert.equal(puts.length, 0);
});
