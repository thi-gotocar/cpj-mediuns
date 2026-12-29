// Assinaturas por turma: conferência e geração sem repetir (ASAAS e banco falsos).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { acaoAssinaturas, respostaAssinaturas, refAssinatura } from '../api/_lib/assinaturas.js';
import { cifrar, hashCpf } from '../api/_lib/cpf.js';
import { db } from '../api/_lib/db.js';
import { hojeBR } from '../shared/formato.js';

const TURMA = '00000000-0000-4000-8000-0000000000aa';
const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const CPF = ['52998224725', '15350946056', '11144477735'];
const ROOT = { nome: 'Root', permissoes: ['asaas:ver', 'asaas:editar'] };
const SO_VE = { nome: 'Fin', permissoes: ['asaas:ver'] };
const DADOS = { valor: '19.90', vencimento: hojeBR(), descricao: 'Turma 12', parcelas: 12 };

let antes, alunos, linhas, asaas, posts, modo, guardados;
beforeEach(() => {
  antes = { rpc: db.rpc, fetch: globalThis.fetch, env: { ...process.env } };
  Object.assign(process.env, { ASAAS_COMPRAS_API_KEY: 'k', ASAAS_COMPRAS_API_URL: 'http://asaas.falso/v3', CPF_CHAVE: 'chave-de-teste-do-cpf-com-32-letras-ou-mais' });
  alunos = []; linhas = []; posts = []; guardados = []; modo = 'ok';
  asaas = { clientes: [], assinaturas: [] };
  db.rpc = async (f, p) => {
    if (f === 'assinaturas_alunos') {
      return alunos.filter((a) => !p.ids || p.ids.includes(a.id)).map((a) => {
        const aberta = (l) => ['criando', 'criada'].includes(l.status);
        const l = linhas.find((x) => aberta(x) && x.alunoId === a.id) || linhas.find((x) => aberta(x) && x.hash === a.hash) || linhas.filter((x) => x.alunoId === a.id).at(-1);
        return { ...a, registro: l ? { ...l, outro: l.alunoId === a.id ? null : l.nome } : null };
      });
    }
    if (f === 'assinatura_reservar') {
      if (linhas.some((l) => ['criando', 'criada'].includes(l.status) && (l.alunoId === p.alunoId || l.hash === p.hash))) return { ocupado: true };
      linhas.push({ ...p, id: uid(900 + linhas.length), status: 'criando', idade: 0 });
      return { id: linhas.at(-1).id };
    }
    if (f === 'assinatura_resultado') { Object.assign(linhas.find((l) => l.id === p.id), p); return { ok: true }; }
    if (f === 'asaas_clientes_info_salvar') { if (modo === 'banco fora') throw new Error('caiu'); guardados.push(p); return { ok: true }; }
    throw new Error('rpc inesperado: ' + f);
  };
  globalThis.fetch = async (url, op) => {
    const u = new URL(url);
    const q = u.searchParams;
    if (op.method === 'POST') {
      const b = JSON.parse(op.body);
      posts.push(b);
      if (modo === '408') return Response.json({}, { status: 408 });
      if (modo === 'recusa') return Response.json({ errors: [{ description: 'Valor abaixo do mínimo.' }] }, { status: 400 });
      if (modo === 'sumiu') throw new Error('timeout');
      const s = { ...b, id: 'sub_' + posts.length, status: 'ACTIVE' };
      asaas.assinaturas.push(s);
      if (modo === 'criou sem responder') throw new Error('timeout');
      return Response.json(s);
    }
    if (modo === 'fora') return Response.json({}, { status: 503 });
    if (modo === 'sem lista') return Response.json({});
    if (u.pathname.endsWith('/customers')) return Response.json({ data: modo === 'filtro ignorado' ? asaas.clientes : asaas.clientes.filter((c) => c.cpfCnpj === q.get('cpfCnpj')) });
    return Response.json({ data: asaas.assinaturas.filter((s) => (q.has('customer') ? s.customer === q.get('customer') : s.externalReference === q.get('externalReference'))) });
  };
});
afterEach(() => {
  db.rpc = antes.rpc; globalThis.fetch = antes.fetch;
  for (const k of Object.keys(process.env)) if (!(k in antes.env)) delete process.env[k];
  Object.assign(process.env, antes.env);
});

const aluno = (n, cpf) => { alunos.push({ id: uid(n), nome: 'Aluno ' + n, cifrado: cpf ? cifrar(cpf, uid(n)) : null, hash: cpf ? hashCpf(cpf) : null }); return uid(n); };
const cliente = (id, cpf) => asaas.clientes.push({ id, name: id, cpfCnpj: cpf });
const conferir = async (...ids) => Object.fromEntries((await acaoAssinaturas(ROOT, { op: 'conferir', turma: TURMA, ids })).itens.map((x) => [x.id, x]));
const gerar = async (itens, extra = {}, eu = ROOT) => (await acaoAssinaturas(eu, { op: 'gerar', turma: TURMA, itens, ...DADOS, ...extra })).itens;

test('conferir: sem CPF, sem cadastro, pronto, mais de um cliente, já tem e terminada', async () => {
  const [semCpf, semCli, pronto] = [aluno(1), aluno(2, CPF[0]), aluno(3, CPF[1])];
  cliente('cus_3', CPF[1]);
  let r = await conferir(semCpf, semCli, pronto);
  assert.deepEqual([semCpf, semCli, pronto].map((id) => [r[id].situacao, r[id].pode]), [['sem_cpf', false], ['sem_cliente', false], ['pronto', true]]);
  assert.ok(!JSON.stringify(r).includes(CPF[1]), 'o CPF não vai para a tela');
  cliente('cus_3b', CPF[1]);
  assert.equal((await conferir(pronto))[pronto].situacao, 'varios');
  asaas.assinaturas.push({ id: 'sub_p', customer: 'cus_3b', status: 'EXPIRED', value: 10 });
  assert.equal((await conferir(pronto))[pronto].situacao, 'terminada');
  asaas.assinaturas.push({ id: 'sub_q', customer: 'cus_3b', status: 'INACTIVE', value: 10 });
  r = await conferir(pronto);
  assert.deepEqual([r[pronto].situacao, r[pronto].pode], ['tem', false], 'suspensa ainda conta, em qualquer cliente do CPF');
});

test('conferir: cliente de outro CPF não vale; ASAAS fora ou resposta estranha nunca libera', async () => {
  const id = aluno(1, CPF[0]);
  cliente('cus_outro', CPF[1]);
  modo = 'filtro ignorado';
  assert.equal((await conferir(id))[id].situacao, 'sem_cliente');
  for (modo of ['fora', 'sem lista']) assert.deepEqual([(await conferir(id))[id].situacao, (await conferir(id))[id].pode], ['falha', false]);
});

test('gerar: manda os dados certos e a segunda vez não cria outra', async () => {
  const id = aluno(1, CPF[0]);
  cliente('cus_1', CPF[0]);
  const [x] = await gerar([{ id }]);
  assert.equal(x.situacao, 'criada');
  assert.deepEqual(posts, [{ customer: 'cus_1', billingType: 'PIX', cycle: 'MONTHLY', value: 19.9, nextDueDate: DADOS.vencimento, description: 'Turma 12', maxPayments: 12, externalReference: refAssinatura(linhas[0].id) }]);
  assert.deepEqual([linhas[0].status, linhas[0].asaasId], ['criada', 'sub_1']);
  assert.equal((await gerar([{ id }]))[0].situacao, 'criada');
  asaas.assinaturas = [];   // a lista do ASAAS ainda não mostra a recém-criada
  assert.equal((await gerar([{ id }]))[0].situacao, 'criada');
  assert.equal(posts.length, 1);
});

test('gerar: sem fim não manda maxPayments; com dois clientes, só o escolhido e só se for do CPF', async () => {
  const id = aluno(1, CPF[0]);
  cliente('cus_1', CPF[0]); cliente('cus_2', CPF[0]); cliente('cus_x', CPF[1]);
  assert.equal((await gerar([{ id }]))[0].situacao, 'varios');
  assert.equal((await gerar([{ id, cliente: 'cus_x' }]))[0].situacao, 'varios');
  assert.equal(posts.length, 0);
  assert.equal((await gerar([{ id, cliente: 'cus_2' }], { parcelas: undefined, semFim: true }))[0].situacao, 'criada');
  assert.equal(posts[0].customer, 'cus_2');
  assert.ok(!('maxPayments' in posts[0]));
});

test('dois alunos com o mesmo CPF no mesmo lote: só uma assinatura', async () => {
  const ids = [aluno(1, CPF[0]), aluno(2, CPF[0])];
  cliente('cus_1', CPF[0]);
  const r = await gerar(ids.map((id) => ({ id })));
  assert.deepEqual(r.map((x) => x.situacao).sort(), ['conferindo', 'criada']);
  assert.equal(posts.length, 1);
  assert.equal(linhas[0].hash, hashCpf(CPF[0]));
});

test('ASAAS criou mas não respondeu: fica presa e a conferência acha pela referência', async () => {
  const id = aluno(1, CPF[0]);
  cliente('cus_1', CPF[0]);
  modo = 'criou sem responder';
  assert.equal((await gerar([{ id }]))[0].situacao, 'conferindo');
  modo = 'ok';
  assert.equal((await gerar([{ id }]))[0].situacao, 'criada');
  assert.equal(posts.length, 1);
  assert.equal(linhas[0].asaasId, 'sub_1');
});

test('ASAAS não criou: só libera depois do tempo da reserva; recusa libera na hora com o motivo', async () => {
  const id = aluno(1, CPF[0]);
  cliente('cus_1', CPF[0]);
  modo = 'sumiu';
  await gerar([{ id }]);
  modo = 'ok';
  assert.deepEqual([(await gerar([{ id }]))[0].situacao, posts.length], ['conferindo', 1]);
  linhas[0].idade = 599;
  assert.equal((await conferir(id))[id].situacao, 'conferindo', 'a lista do ASAAS pode atrasar');
  linhas[0].idade = 601;
  modo = 'fora';
  assert.equal((await conferir(id))[id].situacao, 'falha', 'sem conferir, não solta a reserva');
  assert.equal(linhas[0].status, 'criando');
  modo = 'ok';
  assert.deepEqual([(await conferir(id))[id].situacao, linhas[0].status], ['erro', 'erro']);
  modo = 'recusa';
  const [x] = await gerar([{ id }]);
  assert.deepEqual([x.situacao, x.detalhe, x.pode], ['erro', 'ASAAS: Valor abaixo do mínimo.', true]);
  modo = 'ok';
  assert.equal((await gerar([{ id }]))[0].situacao, 'criada');
});

test('assinatura removida no ASAAS libera de novo, depois da espera; a que terminou avisa', async () => {
  const id = aluno(1, CPF[0]);
  cliente('cus_1', CPF[0]);
  await gerar([{ id }]);
  asaas.assinaturas[0].status = 'EXPIRED';
  assert.deepEqual([(await conferir(id))[id].situacao, linhas[0].status], ['terminada', 'encerrada']);
  await gerar([{ id, vistas: ['sub_1'] }]);
  asaas.assinaturas = [];
  linhas[1].idade = 601;
  assert.deepEqual([(await conferir(id))[id].situacao, linhas[1].status], ['pronto', 'encerrada']);
});

test('terminada: tela antiga não cria outra; só quem já via a terminada', async () => {
  const id = aluno(1, CPF[0]);
  cliente('cus_1', CPF[0]);
  await gerar([{ id }], { parcelas: 1 });
  asaas.assinaturas[0].status = 'EXPIRED';
  const [x] = await gerar([{ id }], { parcelas: 1 });
  assert.deepEqual([x.situacao, x.pode, posts.length], ['terminada', true, 1]);
  await gerar([{ id, vistas: ['sub_1'] }], { parcelas: 1 });
  asaas.assinaturas[1].status = 'EXPIRED';
  assert.equal((await gerar([{ id, vistas: ['sub_1'] }], { parcelas: 1 }))[0].situacao, 'terminada', 'a segunda, feita em outra tela, também conta');
  assert.equal(posts.length, 2);
});

test('outro cadastro com o mesmo CPF: mostra de quem é e libera quando a assinatura é removida', async () => {
  const velho = aluno(1, CPF[0]);
  cliente('cus_1', CPF[0]);
  await gerar([{ id: velho }]);
  alunos = [];
  const novo = aluno(2, CPF[0]);
  const x = (await conferir(novo))[novo];
  assert.deepEqual([x.situacao, x.detalhe], ['criada', 'Feita no cadastro de Aluno 1, com o mesmo CPF.']);
  asaas.assinaturas = [];
  linhas[0].idade = 601;
  assert.equal((await gerar([{ id: novo }]))[0].situacao, 'criada');
  assert.deepEqual([linhas[0].status, linhas[1].alunoId, posts.length], ['encerrada', novo, 2]);
});

test('408 do ASAAS é dúvida, não recusa: a reserva fica presa', async () => {
  const id = aluno(1, CPF[0]);
  cliente('cus_1', CPF[0]);
  modo = '408';
  assert.deepEqual([(await gerar([{ id }]))[0].situacao, linhas[0].status], ['conferindo', 'criando']);
});

test('conferir guarda o id do cliente com o hash do CPF, uma vez só; falha ao guardar não atrapalha', async () => {
  const [um, dois] = [aluno(1, CPF[0]), aluno(2, CPF[0])];
  cliente('cus_1', CPF[0]);
  await conferir(um, dois);
  assert.deepEqual(guardados, [{ conta: 'A', itens: [{ id: 'cus_1', nome: 'cus_1', telefone: '', cpfHash: hashCpf(CPF[0]), referencia: '' }] }]);
  modo = 'banco fora';
  assert.equal((await conferir(um))[um].situacao, 'pronto');
});

test('permissão e dados inválidos', async () => {
  const id = aluno(1, CPF[0]);
  await assert.rejects(gerar([{ id }], {}, SO_VE), { status: 403 });
  await assert.rejects(respostaAssinaturas({ permissoes: [] }, {}), { status: 403 });
  assert.equal((await acaoAssinaturas(SO_VE, { op: 'conferir', turma: TURMA, ids: [id] })).itens.length, 1);
  for (const ruim of [{ valor: '0' }, { valor: 'abc' }, { vencimento: '2020-01-01' }, { descricao: ' ' }, { parcelas: 0 }, { parcelas: undefined }]) {
    await assert.rejects(gerar([{ id }], ruim), { status: 400 }, JSON.stringify(ruim));
  }
  await assert.rejects(gerar([1, 2, 3, 4].map((n) => ({ id: uid(n) }))), { status: 400 });
  assert.equal(posts.length, 0);
});
