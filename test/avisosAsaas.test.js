// Avisos do ASAAS: achar quem tem o aviso ligado e desligar só esse canal (ASAAS falso).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { respostaAvisosAsaas, acaoAvisosAsaas } from '../api/_lib/avisosAsaas.js';
import { hashCpf } from '../api/_lib/cpf.js';
import { db } from '../api/_lib/db.js';

const ROOT = { nome: 'Root', permissoes: ['asaas:ver', 'asaas:editar'] };
const SO_VE = { nome: 'Fin', permissoes: ['asaas:ver'] };
let antes, clientes, avisos, puts, modo, gente, buscas;
const aviso = (id, whats, mais = {}) => ({ id, enabled: true, emailEnabledForCustomer: true, smsEnabledForCustomer: true, phoneCallEnabledForCustomer: true, whatsappEnabledForCustomer: whats, ...mais });

beforeEach(() => {
  antes = { rpc: db.rpc, fetch: globalThis.fetch, env: { ...process.env } };
  Object.assign(process.env, { ASAAS_COMPRAS_API_KEY: 'k', ASAAS_COMPRAS_API_URL: 'http://asaas.falso/v3', CPF_CHAVE: 'chave-de-teste-do-cpf-com-32-letras-ou-mais' });
  gente = []; buscas = [];
  db.rpc = async (f) => {
    if (f === 'pessoas_listar') return [{ id: '1', nome: 'Ana', funcao: 'medium' }, { id: '2', nome: 'Bia', funcao: 'curimba' }];
    if (f === 'alunos_estado') return { turmas: [{ id: 't12', nome: 'Turma 12' }], alunos: [{ id: '9', nome: 'Ana', turmaId: 't12' }] };
    if (f === 'asaas_buscar') return { gente };
    if (f === 'cpf_sem_hash') return [];
    throw new Error('rpc inesperado: ' + f);
  };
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
      const lista = b.notifications.map((n) => Object.assign(avisos[b.customer].find((x) => x.id === n.id), n, modo === 'mexeu' ? { emailEnabledForCustomer: false, whatsappEnabledForCustomer: false } : {}));
      return Response.json({ notifications: lista });
    }
    const id = u.pathname.match(/customers\/(\w+)\/notifications/)?.[1];
    if (id) {
      if (modo === 'falha ' + id) return Response.json({}, { status: 503 });
      return Response.json(modo === 'sem lista' ? {} : { data: structuredClone(avisos[id]) });
    }
    buscas.push(u.searchParams.get('groupName'));
    const [n, de] = [Number(u.searchParams.get('limit')), Number(u.searchParams.get('offset'))];
    return Response.json({ data: clientes.slice(de, de + n), totalCount: clientes.length, hasMore: de + n < clientes.length });
  };
});
afterEach(() => {
  db.rpc = antes.rpc;
  globalThis.fetch = antes.fetch;
  for (const k of Object.keys(process.env)) if (!(k in antes.env)) delete process.env[k];
  Object.assign(process.env, antes.env);
});
test('leitura guardada: voltar à lista não vai ao ASAAS, desligar atualiza só o cliente, e sem guardado lê na hora', async () => {
  for (let i = 4; i <= 25; i++) { clientes.push({ id: 'cus_' + i, name: 'C' + i }); avisos['cus_' + i] = []; }
  let n = 0;
  const falso = globalThis.fetch;
  globalThis.fetch = (...a) => { n++; return falso(...a); };
  const contar = async (q) => { n = 0; const r = await respostaAvisosAsaas(SO_VE, { conta: 'A', ...q }); return [n, r]; };
  const [lendo, p1] = await contar({});
  assert.equal(lendo, 21, 'a lista e os 20 clientes');
  assert.ok(Date.now() - p1.lidoEm < 5000);
  assert.equal((await contar({ inicio: '20' }))[0], 5, 'a segunda página aproveita a lista');
  avisos.cus_2[0].whatsappEnabledForCustomer = false;
  const [de, g] = await contar({ guardado: '1' });
  assert.deepEqual([de, g.itens[1].ligados, g.lidoEm], [0, 1, p1.lidoEm]);
  await desligar(['cus_1']);
  const [um, d] = await contar({ guardado: '1' });
  assert.deepEqual([um, d.itens[0].ligados, d.itens[1].ligados], [1, 0, 1]);
  assert.deepEqual([(await contar({}))[0], (await contar({ guardado: '1' }))[1].itens[1].ligados], [21, 0]);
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

test('e-mail: conta os avisos ligados e diz se há endereço, sem devolver o endereço', async () => {
  Object.assign(clientes[0], { email: 'ana@exemplo.com' });
  clientes[2].additionalEmails = 'caio@exemplo.com';
  avisos.cus_1[1].enabled = false;
  avisos.cus_3[0].emailEnabledForCustomer = false;
  const r = await respostaAvisosAsaas(SO_VE, { conta: 'A' });
  assert.deepEqual(r.itens.map((x) => [x.emails, x.avisos, x.temEmail]), [[2, 3, true], [1, 1, false], [0, 1, true]]);
  assert.ok(!JSON.stringify(r).includes('@'));
  modo = 'falha cus_1';
  assert.equal((await respostaAvisosAsaas(SO_VE, { conta: 'A' })).itens[0].emails, undefined);
  assert.equal(puts.length, 0);
});

test('grupo do cadastro: liga pela referência ou pelo CPF, nunca pelo nome', async () => {
  gente = [{ chave: 'p:1', hash: hashCpf('52998224725') }, { chave: 'a:9', hash: hashCpf('52998224725') }, { chave: 'p:2', hash: '' }, { chave: 'a:77', hash: hashCpf('11144477735') }];
  clientes[0].cpfCnpj = '529.982.247-25';
  clientes[1].externalReference = 'p:2';
  clientes[2].cpfCnpj = '11144477735';
  clientes.push({ id: 'cus_4', name: 'Ana' }, { id: 'cus_5', name: 'Ana', cpfCnpj: '15350946056' });
  avisos.cus_4 = avisos.cus_5 = [];
  const { itens } = await respostaAvisosAsaas(SO_VE, { conta: 'A' });
  assert.deepEqual(itens.map((x) => x.grupos), [['corrente', 't12'], ['curimba'], ['outros'], [], []]);
  assert.deepEqual((await respostaAvisosAsaas(SO_VE, {})).grupos.map((g) => g.nome), ['Corrente', 'Curimba', 'Turma 12', 'Alunos sem turma', 'Outros cadastros']);
});

test('grupo do ASAAS vai como filtro para o ASAAS; vazio, sem filtro', async () => {
  await respostaAvisosAsaas(SO_VE, { conta: 'A', grupo: ' Turma 12 & cia ' });
  await respostaAvisosAsaas(SO_VE, { conta: 'A' });
  assert.deepEqual(buscas, ['Turma 12 & cia', null]);
});

test('desliga só o WhatsApp, só nos avisos que tinham', async () => {
  assert.deepEqual((await desligar(['cus_1', 'cus_3'])).itens, [{ id: 'cus_1', erro: '', ligados: 0 }, { id: 'cus_3', erro: '', ligados: 0 }]);
  assert.deepEqual(puts, [{ customer: 'cus_1', notifications: [{ id: 'not_1', whatsappEnabledForCustomer: false }, { id: 'not_3', whatsappEnabledForCustomer: false }] }]);
  assert.deepEqual(avisos.cus_1.map((n) => [n.whatsappEnabledForCustomer, n.emailEnabledForCustomer, n.smsEnabledForCustomer]), [[false, true, true], [false, true, true], [false, true, true]]);
  await desligar(['cus_1']);
  assert.equal(puts.length, 1);
});

test('desliga só o e-mail, inclusive no aviso desativado, e não diz nada do WhatsApp', async () => {
  const email = (ids, eu = ROOT, canal = 'email') => acaoAvisosAsaas(eu, { op: 'desligar', conta: 'A', ids, canal });
  avisos.cus_1[1].emailEnabledForCustomer = false;
  avisos.cus_1[2].enabled = false;
  assert.deepEqual((await email(['cus_1'])).itens, [{ id: 'cus_1', erro: '', emails: 0 }]);
  assert.deepEqual(puts, [{ customer: 'cus_1', notifications: [{ id: 'not_1', emailEnabledForCustomer: false }, { id: 'not_3', emailEnabledForCustomer: false }] }]);
  assert.deepEqual(avisos.cus_1.map((n) => n.whatsappEnabledForCustomer), [true, false, true]);
  modo = 'recusa';
  const [falha] = (await email(['cus_2'])).itens;
  assert.ok(falha.erro);
  assert.equal(falha.emails, undefined);
  modo = 'mexeu';
  assert.equal((await email(['cus_2'])).itens[0].parar, true);
  await assert.rejects(email(['cus_3'], SO_VE), { status: 403 });
  await assert.rejects(email(['cus_3'], ROOT, 'toString'), { status: 400 });
});

test('todos os tipos: conta cada um, diz quando sai e desliga só o pedido', async () => {
  clientes[0].mobilePhone = '(11) 99999-0000';
  avisos.cus_1 = [aviso('not_1', false, { event: 'PAYMENT_CREATED', scheduleOffset: 0, phoneCallEnabledForCustomer: false }), aviso('not_2', false, { event: 'PAYMENT_OVERDUE', scheduleOffset: 7, emailEnabledForProvider: true, smsEnabledForProvider: true }), aviso('not_3', false, { enabled: false })];
  const r = await respostaAvisosAsaas(SO_VE, { conta: 'A' });
  const x = r.itens[0];
  assert.deepEqual([x.ligados, x.emails, x.sms, x.ligacoes, x.emailsCasa, x.smsCasa, x.temTelefone, r.itens[1].temTelefone], [0, 2, 2, 1, 1, 1, true, false]);
  assert.deepEqual([x.quando.sms, x.quando.ligacao], [[['PAYMENT_CREATED', 0], ['PAYMENT_OVERDUE', 7]], [['PAYMENT_OVERDUE', 7]]]);
  assert.ok(!JSON.stringify(r).includes('99999'));
  for (const [canal, campo, numero] of [['sms', 'smsEnabledForCustomer', 'sms'], ['ligacao', 'phoneCallEnabledForCustomer', 'ligacoes'], ['emailCasa', 'emailEnabledForProvider', 'emailsCasa'], ['smsCasa', 'smsEnabledForProvider', 'smsCasa']]) {
    assert.deepEqual((await acaoAvisosAsaas(ROOT, { op: 'desligar', conta: 'A', ids: ['cus_1'], canal })).itens, [{ id: 'cus_1', erro: '', [numero]: 0 }]);
    assert.ok(puts.at(-1).notifications.every((n) => Object.keys(n).join() === `id,${campo}` && n[campo] === false), canal);
  }
  assert.ok(avisos.cus_1.every((n) => n.emailEnabledForCustomer));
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
