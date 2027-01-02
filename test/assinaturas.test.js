// Assinaturas por turma: conferência e geração sem repetir (ASAAS e banco falsos).
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { acaoAssinaturas, respostaAssinaturas, refAssinatura, esquecerListas } from '../api/_lib/assinaturas.js';
import { cifrar, hashCpf } from '../api/_lib/cpf.js';
import { db } from '../api/_lib/db.js';
import { hojeBR } from '../shared/formato.js';

const TURMA = '00000000-0000-4000-8000-0000000000aa';
const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const CPF = ['52998224725', '15350946056', '11144477735'];
const ROOT = { nome: 'Root', permissoes: ['asaas:ver', 'asaas:editar'] };
const SO_VE = { nome: 'Fin', permissoes: ['asaas:ver'] };
const DADOS = { valor: '19.90', vencimento: hojeBR(), descricao: 'Turma 12', parcelas: 12 };

let gets, apagados, trocas, falhas, corrente;
let antes, alunos, linhas, asaas, posts, modo, guardados, config;
beforeEach(() => {
  esquecerListas();
  antes = { rpc: db.rpc, fetch: globalThis.fetch, env: { ...process.env } };
  Object.assign(process.env, { ASAAS_COMPRAS_API_KEY: 'k', ASAAS_COMPRAS_API_URL: 'http://asaas.falso/v3', CPF_CHAVE: 'chave-de-teste-do-cpf-com-32-letras-ou-mais' });
  corrente = []; gets = []; apagados = []; trocas = []; falhas = [];
  alunos = []; linhas = []; posts = []; guardados = []; modo = 'ok';
  asaas = { clientes: [], assinaturas: [], cobrancas: [], B: { clientes: [], assinaturas: [], cobrancas: [] } };
  config = { valorMensalidade: 110, modelo: null };
  db.rpc = async (f, p) => {
    if (f === 'assinaturas_alunos') {
      return alunos.filter((a) => !p.ids || p.ids.includes(a.id)).map((a) => {
        const aberta = (l) => ['criando', 'criada'].includes(l.status);
        const l = linhas.find((x) => aberta(x) && x.alunoId === a.id) || linhas.find((x) => aberta(x) && x.hash === a.hash) || linhas.filter((x) => x.alunoId === a.id).at(-1);
        return { ...a, registro: l ? { ...l, outro: l.alunoId === a.id ? null : l.nome } : null };
      });
    }
    if (f === 'pessoas_listar') return corrente.map(({ id, nome, funcao }) => ({ id, nome, funcao }));
    if (f === 'cpf_todos') return corrente.filter((c) => c.cifrado).map((c) => ({ pessoaId: c.id, cifrado: c.cifrado }));
    if (f === 'assinaturas_config') return config;
    if (f === 'assinaturas_modelo_salvar') return (config.modelo = p.modelo);
    if (f === 'assinaturas_turmas') return [];
    if (f === 'assinatura_reservar') {
      if (linhas.some((l) => ['criando', 'criada'].includes(l.status) && (l.alunoId === p.alunoId || l.hash === p.hash))) return { ocupado: true };
      linhas.push({ ...p, id: uid(900 + linhas.length), status: 'criando', idade: 0 });
      return { id: linhas.at(-1).id };
    }
    if (f === 'assinatura_resultado') { Object.assign(linhas.find((l) => l.id === p.id), p); return { ok: true }; }
    if (f === 'asaas_clientes_info_salvar') { if (modo === 'banco fora') throw new Error('caiu'); guardados.push(p); return { ok: true }; }
    if (f === 'asaas_cliente_trocar') { trocas.push(p); return {}; }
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
    const naB = u.host === 'asaas.b';
    if (naB && modo === 'B fora') return Response.json({}, { status: 403 });
    const conta = naB ? asaas.B : asaas;
    gets.push(u.pathname);
    // falhas: [caminho, status], cada uma vale para uma consulta.
    const f = op.method === 'GET' ? falhas.findIndex(([c]) => c === u.pathname.replace('/v3', '')) : -1;
    if (f >= 0) return Response.json({}, { status: falhas.splice(f, 1)[0][1] });
    if (modo === 'bloqueado') return Response.json({ errors: [{ description: 'Seu acesso foi temporariamente bloqueado.' }] }, { status: 429, headers: { 'RateLimit-Reset': '90' } });
    if (op.method === 'DELETE') {
      const id = u.pathname.split('/').pop();
      apagados.push((naB ? 'B:' : 'A:') + id);
      conta.clientes = conta.clientes.filter((c) => c.id !== id);
      return Response.json({ deleted: true, id });
    }
    // Lista inteira (sem filtro de cliente), em páginas.
    if (!['name', 'cpfCnpj', 'customer', 'externalReference'].some((k) => q.has(k)) && !/\/(subscriptions|customers)\/./.test(u.pathname)) {
      const L = u.pathname.endsWith('/customers') ? conta.clientes : u.pathname.endsWith('/payments') ? conta.cobrancas.filter((c) => c.dueDate >= q.get('dueDate[ge]') && (!q.has('status') || c.status === q.get('status'))) : conta.assinaturas;
      const de = Number(q.get('offset') || 0);
      return Response.json({ data: L.slice(de, de + 100), hasMore: de + 100 < L.length, totalCount: L.length });
    }
    const umaSo = /\/subscriptions\/(.+)$/.exec(u.pathname)?.[1];
    if (umaSo) {
      const s = conta.assinaturas.find((x) => x.id === umaSo);
      if (op.method === 'GET') return Response.json(s);
      const b = JSON.parse(op.body);
      posts.push({ sub: umaSo, conta: naB ? 'B' : 'A', ...b });
      if (modo === 'recusa') return Response.json({ errors: [{ description: 'Sem permissão.' }] }, { status: 403 });
      if (modo === 'sumiu') throw new Error('timeout');
      if (modo === 'ignora') return Response.json(s);
      Object.assign(s, b.value && modo !== 'valor ignorado' && { value: b.value }, b.nextDueDate && { nextDueDate: b.nextDueDate }, b.description && { description: b.description }, b.interest && { interest: b.interest }, b.fine && { fine: modo === 'com tipo' ? b.fine : modo === 'ficou em %' ? { ...b.fine, type: 'PERCENTAGE' } : { value: b.fine.value } }, modo === 'apaga multa' ? { fine: { value: 0 } } : {});
      return Response.json(s);
    }
    const umCliente = /\/customers\/(.+)$/.exec(u.pathname)?.[1];
    if (umCliente) return Response.json(conta.clientes.find((c) => c.id === umCliente) || {});
    if (q.has('name')) return modo === 'nome fora' ? Response.json({}, { status: 503 }) : Response.json({ data: conta.clientes });
    if (u.pathname.endsWith('/payments')) return Response.json({ data: conta.cobrancas.filter((c) => c.customer === q.get('customer') && c.dueDate >= (q.get('dueDate[ge]') || '')) });
    if (u.pathname.endsWith('/customers')) return Response.json({ data: modo === 'filtro ignorado' ? conta.clientes : conta.clientes.filter((c) => c.cpfCnpj === q.get('cpfCnpj')) });
    return Response.json({ data: conta.assinaturas.filter((s) => (q.has('customer') ? s.customer === q.get('customer') : s.externalReference === q.get('externalReference'))) });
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
  r = await conferir(pronto);
  assert.deepEqual([r[pronto].situacao, r[pronto].pode], ['varios', false]);
  asaas.assinaturas.push({ id: 'sub_p', customer: 'cus_3b', status: 'EXPIRED', value: 10 });
  assert.equal((await conferir(pronto))[pronto].situacao, 'varios', 'duplicado não gera nem com a antiga terminada');
  asaas.clientes = asaas.clientes.filter((c) => c.id !== 'cus_3');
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

test('gerar: sem fim não manda maxPayments; com cadastro duplicado não gera, nem escolhendo um', async () => {
  const id = aluno(1, CPF[0]);
  cliente('cus_1', CPF[0]); cliente('cus_2', CPF[0]); cliente('cus_x', CPF[1]);
  assert.equal((await gerar([{ id }]))[0].situacao, 'varios');
  assert.equal((await gerar([{ id, cliente: 'cus_2' }]))[0].situacao, 'varios');
  assert.equal(posts.length, 0);
  asaas.clientes.shift();
  assert.equal((await gerar([{ id }], { parcelas: undefined, semFim: true }))[0].situacao, 'criada');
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

const ligarB = () => Object.assign(process.env, { ASAAS_MENSALIDADE_API_KEY: 'b', ASAAS_MENSALIDADE_API_URL: 'http://asaas.b/v3' });
const naB = (id, cpf) => asaas.B.clientes.push({ id, name: id, cpfCnpj: cpf });
const uuid = '11111111-2222-4333-8444-555555555555';

test('conta Mensalidade: assinatura lá não deixa gerar; se já saiu nas duas, avisa', async () => {
  ligarB();
  const id = aluno(1, CPF[0]);
  cliente('cus_1', CPF[0]); naB('cus_b', CPF[0]);
  asaas.B.assinaturas.push({ id: 'sub_b', customer: 'cus_b', status: 'ACTIVE', value: 110 });
  const [x] = await gerar([{ id, vistas: ['sub_b'] }]);
  assert.deepEqual([x.situacao, x.pode, x.mensalidade[0].id, posts.length], ['mensalidade', false, 'sub_b', 0]);
  asaas.assinaturas.push({ id: 'sub_a', customer: 'cus_1', status: 'ACTIVE', value: 20 });
  const y = (await conferir(id))[id];
  assert.deepEqual([y.situacao, y.detalhe], ['tem', 'Atenção: também tem assinatura na conta Mensalidade.']);
});

test('conta Mensalidade sem resposta ou sem permissão nunca libera', async () => {
  ligarB();
  const id = aluno(1, CPF[0]);
  cliente('cus_1', CPF[0]);
  modo = 'B fora';
  const [x] = await gerar([{ id }]);
  assert.deepEqual([x.situacao, x.pode, posts.length], ['falha', false, 0]);
  assert.match(x.detalhe, /^Conta Mensalidade: /);
});

test('cobrança em aberto ou mensalidade paga há pouco: não é Pronto e só gera quem já a viu', async () => {
  ligarB();
  const id = aluno(1, CPF[0]);
  cliente('cus_1', CPF[0]); naB('cus_b', CPF[0]);
  const c = (extra) => ({ customer: 'cus_b', status: 'RECEIVED', value: 110, dueDate: hojeBR(), ...extra });
  asaas.B.cobrancas = [c({ id: 'p1', value: 50 }), c({ id: 'p2', dueDate: '2020-01-01' }), c({ id: 'p3', status: 'PENDING', externalReference: uuid })];
  asaas.cobrancas = [c({ id: 'p4', customer: 'cus_1' }), c({ id: 'p5', customer: 'cus_1', status: 'OVERDUE', externalReference: uuid })];
  assert.equal((await conferir(id))[id].situacao, 'pronto', 'doação paga, antiga e cobranças do app não contam');
  asaas.B.cobrancas.push(c({ id: 'p6' }));
  asaas.cobrancas.push(c({ id: 'p7', customer: 'cus_1', status: 'PENDING', value: 30 }));
  const x = (await conferir(id))[id];
  assert.deepEqual([x.situacao, x.pode, x.cobrancas.map((y) => [y.id, y.conta, y.paga])], ['cobranca', true, [['p7', 'A', false], ['p6', 'B', true]]]);
  assert.equal((await gerar([{ id, vistas: ['p7'] }]))[0].situacao, 'cobranca');
  assert.equal(posts.length, 0);
  assert.equal((await gerar([{ id, vistas: ['p7', 'p6'] }]))[0].situacao, 'criada');
});

test('duplicados: o que cada cliente tem, nas duas contas; na Mensalidade só avisa', async () => {
  ligarB();
  const id = aluno(1, CPF[0]);
  cliente('cus_1', CPF[0]); naB('cus_b1', CPF[0]); naB('cus_b2', CPF[0]);
  asaas.B.cobrancas = [{ id: 'p1', customer: 'cus_b2', status: 'OVERDUE', value: 10, dueDate: hojeBR(), externalReference: uuid }];
  const x = (await conferir(id))[id];
  assert.deepEqual([x.situacao, x.clientes.length], ['pronto', 1]);
  assert.deepEqual(x.clientesB.map((c) => [c.id, c.conta, c.assinaturas, c.cobrancas]), [['cus_b1', 'B', 0, 0], ['cus_b2', 'B', 0, 1]]);
});

test('possíveis duplicados: mesmo nome sem o CPF do cadastro; é só aviso e não mostra o CPF', async () => {
  const id = aluno(1, CPF[0]);
  alunos[0].nome = 'Maria da Silva';
  asaas.clientes.push({ id: 'cus_1', name: 'Maria Silva', cpfCnpj: CPF[0] }, { id: 'cus_2', name: 'MARIA SILVA SOUZA' }, { id: 'cus_3', name: 'Maria Silva', cpfCnpj: CPF[1] }, { id: 'cus_4', name: 'Maria' }, { id: 'cus_5', name: 'José Silva' });
  const x = (await conferir(id))[id];
  assert.deepEqual([x.situacao, x.parecidos.map((c) => [c.id, c.semCpf])], ['pronto', [['cus_2', true], ['cus_3', false]]]);
  assert.ok(!JSON.stringify(x).includes(CPF[1]));
  modo = 'nome fora';
  const y = (await conferir(id))[id];
  assert.deepEqual([y.situacao, y.parecidos], ['pronto', null]);
});

test('de uma vez: o mesmo resultado que aluno a aluno, com poucas consultas; conta grande demais avisa', async () => {
  ligarB();
  const ids = [aluno(1, CPF[0]), aluno(2, CPF[1]), aluno(3, CPF[2]), aluno(4), ...Array.from({ length: 6 }, (_, i) => aluno(10 + i))];
  alunos[0].nome = 'Maria da Silva';
  for (let i = 0; i < 150; i++) cliente('cus_z' + i, '');
  cliente('cus_1', CPF[0]); cliente('cus_2', CPF[1]); cliente('cus_2b', CPF[1]); naB('cus_b', CPF[2]); cliente('cus_3', CPF[2]);
  asaas.clientes.push({ id: 'cus_n', name: 'MARIA SILVA SOUZA' });
  asaas.assinaturas.push({ id: 's1', customer: 'cus_1', status: 'ACTIVE', value: 10 });
  asaas.cobrancas.push({ id: 'p1', customer: 'cus_2b', status: 'PENDING', value: 10, dueDate: hojeBR() });
  asaas.B.assinaturas.push({ id: 's2', customer: 'cus_b', status: 'ACTIVE', value: 110 });
  const um = Object.assign({}, await conferir(...ids.slice(0, 5)), await conferir(...ids.slice(5)));
  const pedir = (extra) => acaoAssinaturas(ROOT, { op: 'conferir', turma: TURMA, ids, deUmaVez: true, ...extra });
  gets = [];
  const r = await pedir();
  assert.equal(gets.length, 8);
  assert.deepEqual(Object.fromEntries(r.itens.map((x) => [x.id, x])), um);
  assert.deepEqual(ids.slice(0, 4).map((id) => um[id].situacao), ['tem', 'varios', 'mensalidade', 'sem_cpf']);
  for (let i = 0; i < 9000; i++) cliente('cus_y' + i, '');
  assert.deepEqual(await pedir({ deNovo: true }), { grande: true });
});

// Uma turma de 6 com um pronto, um com cobrança em aberto, um com assinatura e um repetido sem uso.
const turmaDe6 = () => {
  const ids = [aluno(1, CPF[0]), aluno(2, CPF[1]), aluno(3, CPF[2]), aluno(4), aluno(5), aluno(6)];
  cliente('cus_1', CPF[0]); cliente('cus_2', CPF[1]); cliente('cus_3', CPF[2]); cliente('cus_3b', CPF[2]);
  asaas.cobrancas.push({ id: 'p2', customer: 'cus_2', status: 'OVERDUE', value: 10, dueDate: hojeBR() });
  comJuros(asaas, 'sub_3', 'cus_3', 1);
  return { ids, ler: async (extra) => { gets = []; const r = await acaoAssinaturas(ROOT, { op: 'conferir', turma: TURMA, ids, deUmaVez: true, ...extra }); return Object.assign(Object.fromEntries(r.itens.map((x) => [x.id, x])), { lidoEm: r.lidoEm }); } };
};

test('de uma vez: a leitura vale para a turma seguinte; Atualizar lê de novo, e o que o app mudou já aparece', async () => {
  const { ids, ler } = turmaDe6();
  const um = await ler();
  assert.equal(gets.length, 4);
  asaas.cobrancas = [];
  const dois = await ler();
  assert.deepEqual([gets.length, dois[ids[1]].situacao, dois.lidoEm], [0, 'cobranca', um.lidoEm]);
  await editar(ids[2], 'sub_3', { valor: 110 }, { valor: 120 });
  assert.equal((await tirar(ids[2], daA('cus_3b'))).cus_3b.ok, true);
  const tres = await ler();
  assert.deepEqual([gets.length, tres[ids[2]].assinaturas[0].valor, tres[ids[2]].clientes.length], [0, 120, 1]);
  assert.deepEqual([(await ler({ deNovo: true }))[ids[1]].situacao, gets.length], ['pronto', 4]);
  // A leitura guardada não serve para gerar: confere na hora.
  asaas.cobrancas.push({ id: 'p9', customer: 'cus_1', status: 'PENDING', value: 10, dueDate: hojeBR() });
  assert.equal((await gerar([{ id: ids[0] }]))[0].situacao, 'cobranca');
  assert.ok(!posts.some((p) => p.customer));
});

test('de uma vez: leitura guardada não libera reserva nova demais para ela', async () => {
  const { ids, ler } = turmaDe6();
  const agora = Date.now;
  try {
    await ler();
    linhas.push({ id: uid(900), alunoId: ids[0], hash: hashCpf(CPF[0]), nome: 'Aluno 1', cliente: 'cus_1', status: 'criando', idade: 700 });
    Date.now = () => agora() + 300000;
    assert.equal((await ler())[ids[0]].situacao, 'conferindo');
    assert.equal(gets.length, 0);
    Date.now = () => agora() + 601000;
    assert.equal((await ler())[ids[0]].situacao, 'erro');
    assert.equal(gets.length, 4, 'depois de 10 minutos lê de novo');
  } finally { Date.now = agora; }
});

test('de uma vez: página que falha vai mais uma vez; sem as cobranças mostra o resto e não libera', async () => {
  const { ids, ler } = turmaDe6();
  falhas = [['/customers', 503], ['/payments', 500]];
  assert.deepEqual([(await ler())[ids[0]].situacao, gets.length], ['pronto', 6]);
  falhas = [['/payments', 429]];
  const r = await ler({ deNovo: true });
  assert.deepEqual(ids.slice(0, 4).map((id) => r[id].situacao), ['falha', 'falha', 'tem', 'sem_cpf']);
  assert.deepEqual([r[ids[0]].pode, r[ids[0]].bloqueado], [false, true]);
  assert.match(r[ids[0]].detalhe, /Faltou ler as cobranças.*excesso de consultas/);
  assert.deepEqual(r[ids[2]].clientes.map((c) => [c.cobrancas, c.sobra]), [[null, false], [null, false]], 'sem as cobranças ninguém é dado como sem uso');
  assert.deepEqual([(await ler())[ids[0]].situacao, gets.filter((g) => !g.endsWith('/payments')).length], ['pronto', 0], 'a segunda só lê o que faltou');
  falhas = [['/customers', 503], ['/customers', 503]];
  await assert.rejects(ler({ deNovo: true }), { status: 502 });
});

test('gerar e juros: bloqueio do ASAAS vai marcado para a tela parar', async () => {
  const id = aluno(1, CPF[0]);
  cliente('cus_1', CPF[0]);
  comJuros(asaas, 'sub_1', 'cus_1', 0);
  modo = 'bloqueado';
  assert.equal((await gerar([{ id }]))[0].bloqueado, true);
  assert.equal((await mudar([pedido(id, 'sub_1', 0)])).resultados.sub_1.bloqueado, true);
  assert.deepEqual(posts, []);
});

test('bloqueio por excesso de consultas: diz quando tentar e marca para a tela parar', async () => {
  const id = aluno(1, CPF[0]);
  modo = 'bloqueado';
  const x = (await conferir(id))[id];
  assert.deepEqual([x.situacao, x.bloqueado], ['falha', true]);
  assert.match(x.detalhe, /excesso de consultas.*em 2 min/);
});

const tirar = async (id, clientes, eu = ROOT) => (await acaoAssinaturas(eu, { op: 'excluir', turma: TURMA, itens: [{ id, clientes }] })).resultados;
const daA = (...ids) => ids.map((id) => ({ id, conta: 'A' }));

test('excluir repetidos: só os sem assinatura nem pendência (de qualquer data), e o app passa para o que fica', async () => {
  ligarB();
  const id = aluno(1, CPF[0]);
  for (const c of ['cus_livre', 'cus_sub', 'cus_velha', 'cus_paga']) cliente(c, CPF[0]);
  cliente('cus_outro', CPF[1]);
  naB('cus_b1', CPF[0]); naB('cus_b2', CPF[0]);
  asaas.assinaturas.push({ id: 's1', customer: 'cus_sub', status: 'INACTIVE', value: 10 });
  asaas.cobrancas.push({ id: 'p1', customer: 'cus_velha', status: 'OVERDUE', value: 10, dueDate: '2020-01-01' }, { id: 'p2', customer: 'cus_paga', status: 'RECEIVED', value: 10, dueDate: hojeBR() });
  const x = (await conferir(id))[id];
  assert.deepEqual(x.clientes.filter((c) => c.sobra).map((c) => c.id).sort(), ['cus_livre', 'cus_paga', 'cus_velha']);
  assert.deepEqual(x.clientesB.map((c) => c.sobra), [false, true], 'nenhum em uso: fica um');
  const r = await tirar(id, [...daA('cus_livre', 'cus_sub', 'cus_velha', 'cus_paga', 'cus_outro'), { id: 'cus_b1', conta: 'B' }, { id: 'cus_b2', conta: 'B' }]);
  assert.deepEqual(apagados.sort(), ['A:cus_livre', 'A:cus_paga', 'B:cus_b2']);
  assert.deepEqual(Object.keys(r).filter((k) => !r[k].ok).sort(), ['cus_b1', 'cus_outro', 'cus_sub', 'cus_velha']);
  assert.ok(trocas.every((t) => !apagados.includes(`${t.conta}:${t.para}`)) && trocas.length === 3);
});

test('excluir repetidos: nunca o único, nem com assinatura esperando o ASAAS, nem sem permissão', async () => {
  const id = aluno(1, CPF[0]);
  cliente('cus_1', CPF[0]);
  assert.equal((await tirar(id, daA('cus_1'))).cus_1.ok, false);
  cliente('cus_2', CPF[0]);
  linhas.push({ id: uid(900), alunoId: id, nome: 'x', hash: hashCpf(CPF[0]), status: 'criando', idade: 0 });
  assert.equal((await tirar(id, daA('cus_2'))).cus_2.ok, false);
  await assert.rejects(tirar(id, daA('cus_2'), SO_VE), { status: 403 });
  await assert.rejects(tirar(id, daA('../x')), { status: 400 });
  assert.deepEqual(apagados, []);
});

test('modelo: guarda valor, parcelas e descrição, sem o vencimento; só quem edita', async () => {
  const salvar = (extra, eu = ROOT) => acaoAssinaturas(eu, { op: 'modelo', ...DADOS, ...extra });
  assert.deepEqual(await salvar({}), { modelo: { valor: 19.9, descricao: 'Turma 12', parcelas: 12 } });
  assert.deepEqual((await respostaAssinaturas(SO_VE, {})).modelo, { valor: 19.9, descricao: 'Turma 12', parcelas: 12 });
  assert.equal((await salvar({ semFim: true })).modelo.parcelas, null);
  await assert.rejects(salvar({ valor: 'x' }), { status: 400 });
  await assert.rejects(salvar({}, SO_VE), { status: 403 });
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

// ---------- juros ----------
const comJuros = (conta, id, customer, juros, mais = {}) => conta.assinaturas.push({ id, customer, status: 'ACTIVE', value: 110, nextDueDate: '2099-01-10', description: 'Turma', cycle: 'MONTHLY', billingType: 'PIX', interest: { value: juros }, fine: { value: 2 }, ...mais });
const mudar = (itens, extra = {}, eu = ROOT) => acaoAssinaturas(eu, { op: 'juros', turma: TURMA, juros: 1, pendentes: false, itens, ...extra });
const pedido = (id, sub, antes, conta = 'A') => ({ id, assinaturas: [{ id: sub, conta, antes }] });

test('juros: a conferência mostra, e mudar mexe só nos juros, nas duas contas', async () => {
  Object.assign(process.env, { ASAAS_MENSALIDADE_API_KEY: 'k', ASAAS_MENSALIDADE_API_URL: 'http://asaas.b/v3' });
  const [a, b] = [aluno(1, CPF[0]), aluno(2, CPF[1])];
  cliente('cus_1', CPF[0]);
  asaas.B.clientes.push({ id: 'cus_2', name: 'x', cpfCnpj: CPF[1] });
  comJuros(asaas, 'sub_1', 'cus_1', 0);
  comJuros(asaas.B, 'sub_2', 'cus_2', 2);
  const r = await conferir(a, b);
  assert.deepEqual([r[a].assinaturas[0].juros, r[a].assinaturas[0].multa, r[b].mensalidade[0].juros], [0, 2, 2]);
  gets = [];
  const { resultados } = await mudar([pedido(a, 'sub_1', 0), pedido(b, 'sub_2', 2, 'B')]);
  assert.equal(gets.length, 6, 'três consultas por assinatura: ela, o dono e a mudança');
  assert.deepEqual(posts, [{ sub: 'sub_1', conta: 'A', interest: { value: 1 } }, { sub: 'sub_2', conta: 'B', interest: { value: 1 } }]);
  assert.deepEqual([resultados.sub_1.ok, resultados.sub_2.ok], [true, true]);
  assert.deepEqual([resultados.sub_1.nova.juros, resultados.sub_2.nova.juros], [1, 1]);
  await mudar([pedido(a, 'sub_1', 1)], { juros: 0.5, pendentes: true });
  assert.deepEqual(posts.at(-1), { sub: 'sub_1', conta: 'A', interest: { value: 0.5 }, updatePendingPayments: true });
});

test('juros: não mexe na assinatura de outra pessoa, na suspensa nem na que mudou depois da tela', async () => {
  const [a, b] = [aluno(1, CPF[0]), aluno(2, CPF[1])];
  cliente('cus_1', CPF[0]); cliente('cus_2', CPF[1]);
  comJuros(asaas, 'sub_1', 'cus_1', 3);
  comJuros(asaas, 'sub_2', 'cus_2', 0, { status: 'INACTIVE' });
  for (const p of [pedido(b, 'sub_1', 3), pedido(b, 'sub_2', 0), pedido(a, 'sub_1', 0), pedido(a, 'sub_1', 3, 'B')]) {
    const [r] = Object.values((await mudar([p])).resultados);
    assert.equal(r.ok, false);
  }
  assert.deepEqual(posts, []);
});

test('juros: recusa, sem resposta e resposta sem a mudança não contam como feito; se outra coisa mudou, manda parar', async () => {
  const a = aluno(1, CPF[0]);
  cliente('cus_1', CPF[0]);
  comJuros(asaas, 'sub_1', 'cus_1', 0);
  for (const [m, texto] of [['recusa', /Sem permissão/], ['sumiu', /não confirmou/], ['ignora', /não confirmou/]]) {
    modo = m;
    const { sub_1: r } = (await mudar([pedido(a, 'sub_1', 0)])).resultados;
    assert.equal(r.ok, false); assert.match(r.texto, texto);
  }
  modo = 'apaga multa';
  const { sub_1: r } = (await mudar([pedido(a, 'sub_1', 0)])).resultados;
  assert.deepEqual([r.ok, r.parar], [false, true]);
});

test('juros: só quem edita, valor de 0 a 10 com 2 casas e pedido bem formado', async () => {
  const a = aluno(1, CPF[0]), p = [pedido(a, 'sub_1', 0)];
  await assert.rejects(mudar(p, {}, SO_VE), { status: 403 });
  for (const juros of [-1, 10.01, 100, 0.123, '1', null]) await assert.rejects(mudar(p, { juros }), { status: 400 });
  for (const itens of [[], [{ id: a }], [{ id: a, assinaturas: [{ id: 'x', conta: 'C', antes: 0 }] }], Array(4).fill(p[0])]) await assert.rejects(mudar(itens), { status: 400 });
  assert.deepEqual(posts, []);
});

const editar = (id, sub, antes, novo, extra = {}, eu = ROOT) => acaoAssinaturas(eu, { op: 'editar', turma: TURMA, id, assinatura: { id: sub, conta: 'A' }, antes, novo, pendentes: false, ...extra });
test('editar: muda só o que foi pedido e a conferência mostra os dados', async () => {
  const a = aluno(1, CPF[0]);
  cliente('cus_1', CPF[0]);
  comJuros(asaas, 'sub_1', 'cus_1', 1, { maxPayments: 12, dateCreated: '2026-01-02' });
  const s = (await conferir(a))[a].assinaturas[0];
  assert.deepEqual([s.valor, s.proximo, s.forma, s.parcelas, s.criada], [110, '2099-01-10', 'PIX', 12, '2026-01-02']);
  const r = await editar(a, 'sub_1', { valor: 110, proximo: '2099-01-10', descricao: 'Turma' }, { valor: 120.5, proximo: '2099-02-10', descricao: 'Turma 13' }, { pendentes: true });
  assert.deepEqual(posts, [{ sub: 'sub_1', conta: 'A', value: 120.5, nextDueDate: '2099-02-10', description: 'Turma 13', updatePendingPayments: true }]);
  assert.equal(r.resultados.sub_1.ok, true);
  assert.deepEqual([r.resultados.sub_1.nova.valor, r.resultados.sub_1.nova.juros], [120.5, 1]);
});

test('editar: tela velha, assinatura de outro, valor ignorado pelo ASAAS e dados ruins não passam', async () => {
  const [a, b] = [aluno(1, CPF[0]), aluno(2, CPF[1])];
  cliente('cus_1', CPF[0]); cliente('cus_2', CPF[1]);
  comJuros(asaas, 'sub_1', 'cus_1', 1);
  assert.equal((await editar(a, 'sub_1', { valor: 100 }, { valor: 120 })).resultados.sub_1.ok, false);
  assert.equal((await editar(b, 'sub_1', { valor: 110 }, { valor: 120 })).resultados.sub_1.ok, false);
  assert.equal((await editar(a, 'sub_1', { multa: 2 }, { multa: 111 })).resultados.sub_1.ok, false);
  await assert.rejects(editar(a, 'sub_1', { valor: 110 }, { valor: 120 }, {}, SO_VE), { status: 403 });
  for (const novo of [{}, { valor: 0 }, { valor: '120' }, { valor: 1.234 }, { proximo: '2020-01-01' }, { proximo: 'x' }, { descricao: ' ' }, { juros: 11 }, { multa: -1 }]) {
    await assert.rejects(editar(a, 'sub_1', { valor: 110, proximo: '2099-01-10', descricao: 'Turma', juros: 1, multa: 2 }, novo), { status: 400 }, JSON.stringify(novo));
  }
  assert.deepEqual(posts, []);
  modo = 'valor ignorado';
  const { sub_1: r } = (await editar(a, 'sub_1', { valor: 110 }, { valor: 120 })).resultados;
  assert.equal(r.ok, false); assert.match(r.texto, /não confirmou/);
});

test('gerar com juros e multa: juros em %, multa em R$, e o modelo guarda; em branco não vão', async () => {
  const [a, b] = [aluno(1, CPF[0]), aluno(2, CPF[1])];
  cliente('cus_1', CPF[0]); cliente('cus_2', CPF[1]);
  const [x] = await gerar([{ id: a }], { juros: 1, multaFixa: 2 });
  assert.deepEqual([posts[0].interest, posts[0].fine], [{ value: 1 }, { value: 2, type: 'FIXED' }]);
  assert.deepEqual([x.situacao, x.assinaturas[0].juros, x.assinaturas[0].multa, x.assinaturas[0].multaTipo], ['criada', 1, 2, 'FIXED']);
  await gerar([{ id: b }]);
  assert.ok(!('interest' in posts[1]) && !('fine' in posts[1]));
  assert.deepEqual((await acaoAssinaturas(ROOT, { op: 'modelo', ...DADOS, juros: 0.5, multaFixa: 0 })).modelo, { valor: 19.9, descricao: 'Turma 12', parcelas: 12, juros: 0.5, multaFixa: 0 });
  for (const ruim of [{ juros: 11 }, { multaFixa: -1 }, { multaFixa: '2' }, { multaFixa: 20 }, { multa: 2 }]) await assert.rejects(gerar([{ id: b }], ruim), { status: 400 });
});

test('mudar a multa: sozinha ou com os juros; o que não veio fica como está', async () => {
  const a = aluno(1, CPF[0]);
  cliente('cus_1', CPF[0]);
  comJuros(asaas, 'sub_1', 'cus_1', 1);
  const p = (antes, antesMulta) => [{ id: a, assinaturas: [{ id: 'sub_1', conta: 'A', antes, antesMulta }] }];
  const so = await mudar(p(1, 2), { juros: null, multaFixa: 1 });
  assert.deepEqual(posts.at(-1), { sub: 'sub_1', conta: 'A', fine: { value: 1, type: 'FIXED' } });
  assert.deepEqual([so.resultados.sub_1.texto, so.resultados.sub_1.nova.juros, so.resultados.sub_1.nova.multa, so.resultados.sub_1.nova.multaTipo], ['Multa mudada.', 1, 1, 'FIXED']);
  assert.equal((await mudar(p(1, 1), { juros: 0.5, multaFixa: 0 })).resultados.sub_1.ok, true);
  assert.deepEqual([asaas.assinaturas[0].interest.value, asaas.assinaturas[0].fine.value], [0.5, 0]);
  modo = 'com tipo';
  assert.equal((await mudar(p(0.5, 0), { juros: null, multaFixa: 5 })).resultados.sub_1.ok, true);
  modo = 'ficou em %';
  assert.equal((await mudar(p(0.5, 5), { juros: null, multaFixa: 4 })).resultados.sub_1.ok, false);
  const n = posts.length;
  assert.equal((await mudar(p(0.5, 2), { juros: null, multaFixa: 1 })).resultados.sub_1.ok, false);   // a tela mostrava outra multa
  assert.equal((await mudar(p(0.5, 4), { juros: null, multaFixa: 111 })).resultados.sub_1.ok, false);   // maior que a assinatura
  for (const ruim of [{ juros: null }, { multaFixa: -1 }, { multaFixa: '2' }, { multa: 1 }]) await assert.rejects(mudar(p(0.5, 0), ruim), { status: 400 });
  await assert.rejects(mudar(p(0.5), { multaFixa: 1 }), { status: 400 });
  assert.equal(posts.length, n);
});

function montarCorrente() {
  Object.assign(process.env, { ASAAS_MENSALIDADE_API_KEY: 'kb', ASAAS_MENSALIDADE_API_URL: 'http://asaas.b/v3' });
  [['Ativa', CPF[0]], ['Sem', CPF[1]], ['Fora', CPF[2]], ['Sem CPF', null], ['Suspensa', '39053344705'], ['Terminou', '71428793860']].forEach(([nome, cpf], i) => corrente.push({ id: uid(50 + i), nome, funcao: i === 1 ? 'curimba' : 'medium', cifrado: cpf ? cifrar(cpf, uid(50 + i)) : null }));
  asaas.B.clientes.push(...[[0, CPF[0]], [1, CPF[1]], [4, '39053344705'], [5, '71428793860']].map(([i, cpf]) => ({ id: 'cus_b' + i, name: 'Cliente ' + i, cpfCnpj: cpf })));
  asaas.B.assinaturas.push(...[[0, 'ACTIVE'], [4, 'INACTIVE'], [5, 'EXPIRED']].map(([i, status]) => ({ id: 'sub_b' + i, customer: 'cus_b' + i, status, value: 110, description: 'Mensalidade', nextDueDate: '2099-01-10', cycle: 'MONTHLY', billingType: 'PIX', interest: { value: 1 }, fine: { value: 2, type: 'FIXED' } })));
}
const naCorrente = (op, b, eu = ROOT) => acaoAssinaturas(eu, { op, turma: 'corrente', ...b });

test('corrente: quem tem e quem não tem na Mensalidade, igual de uma vez e uma a uma, sem ler a Compras nem as cobranças', async () => {
  montarCorrente();
  const { alunos: lista } = await respostaAssinaturas(SO_VE, { turma: 'corrente' });
  assert.deepEqual(lista.map((a) => [a.nome, !!a.curimba]).slice(0, 2), [['Ativa', false], ['Sem', true]]);
  assert.ok(!JSON.stringify(lista).includes('cifrado'));
  const ids = lista.map((a) => a.id);
  const esperado = ['ativa', 'sem', 'sem_cliente', 'sem_cpf', 'suspensa', 'terminada'];
  const r = await naCorrente('conferir', { ids, deUmaVez: true }, SO_VE);
  assert.deepEqual(r.itens.map((x) => x.situacao), esperado);
  assert.deepEqual(gets.map((g) => g.replace('/v3', '')).sort(), ['/customers', '/subscriptions'], 'uma consulta por lista');
  assert.ok(!JSON.stringify(r).includes(CPF[0]), 'o CPF não vai para a tela');
  assert.deepEqual([...(await naCorrente('conferir', { ids: ids.slice(0, 3) })).itens, ...(await naCorrente('conferir', { ids: ids.slice(3) })).itens].map((x) => x.situacao), esperado);
  gets = [];
  await naCorrente('conferir', { ids, deUmaVez: true });
  assert.equal(gets.length, 0, 'vale 10 minutos');
  asaas.B.assinaturas.push({ ...asaas.B.assinaturas[0], id: 'sub_b9' });
  const novo = await naCorrente('conferir', { ids, deUmaVez: true, deNovo: true });
  assert.match(novo.itens[0].detalhe, /2 assinaturas ativas/);
  assert.equal(guardados.length + linhas.length + posts.length, 0, 'só lê');
});

test('corrente: Atualizar não esquece a conta Compras, e a turma aproveita o que a corrente leu', async () => {
  montarCorrente();
  const a = [1, 2, 3, 4, 5, 6].map((n) => aluno(n));
  const turma = (mais) => acaoAssinaturas(ROOT, { op: 'conferir', turma: TURMA, ids: a, deUmaVez: true, ...mais });
  await turma();
  gets = [];
  await naCorrente('conferir', { ids: corrente.map((c) => c.id), deUmaVez: true, deNovo: true });
  assert.equal(gets.length, 2);
  gets = [];
  await turma();
  assert.deepEqual(gets, ['/v3/payments'], 'só as cobranças da Mensalidade, que a corrente não leu');
});

test('corrente: edita e muda juros só na Mensalidade e só da pessoa; não gera, não exclui, e sem a chave avisa', async () => {
  montarCorrente();
  const [ana, bia] = corrente.map((c) => c.id);
  const editarDe = (id, conta = 'B', eu = ROOT) => naCorrente('editar', { id, assinatura: { id: 'sub_b0', conta }, antes: { valor: 110 }, novo: { valor: 120 } }, eu);
  assert.equal((await editarDe(bia)).resultados.sub_b0.ok, false, 'assinatura de outra pessoa');
  await assert.rejects(editarDe(ana, 'A'), { status: 400 });
  await assert.rejects(editarDe(ana, 'B', SO_VE), { status: 403 });
  assert.equal(posts.length, 0);
  assert.equal((await editarDe(ana)).resultados.sub_b0.ok, true);
  const juros = (conta) => naCorrente('juros', { juros: 2, itens: [{ id: ana, assinaturas: [{ id: 'sub_b0', conta, antes: 1 }] }] });
  await assert.rejects(juros('A'), { status: 400 });
  assert.equal((await juros('B')).resultados.sub_b0.ok, true);
  assert.deepEqual(posts.map((p) => [p.conta, p.sub]), [['B', 'sub_b0'], ['B', 'sub_b0']]);
  await assert.rejects(naCorrente('gerar', { itens: [{ id: ana }], ...DADOS }), { status: 400 });
  await assert.rejects(naCorrente('excluir', { itens: [{ id: ana, clientes: [{ id: 'cus_b0', conta: 'B' }] }] }), { status: 400 });
  delete process.env.ASAAS_MENSALIDADE_API_KEY;
  await assert.rejects(naCorrente('conferir', { ids: [ana] }), { status: 400, message: /MENSALIDADE/ });
  assert.equal(apagados.length, 0);
});
