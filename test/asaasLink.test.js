// Convite para o grupo: busca por link de pagamento (ASAAS falso, sem banco).
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { cobrancasDoLink, inicioDaLeitura, buscaAsaas, convitePagos, chamarAsaas } from '../api/_lib/asaas.js';
import { db } from '../api/_lib/db.js';
import { PREFIXO, varAsaas } from '../api/_lib/asaasEnv.js';

const fetchReal = globalThis.fetch;
afterEach(() => { globalThis.fetch = fetchReal; delete process.env.ASAAS_COMPRAS_API_KEY; delete process.env.ASAAS_MENSALIDADE_API_KEY; });

const pg = (id, paymentLink) => ({ id, paymentLink, customer: 'cus_1', value: 97, status: 'RECEIVED' });
function asaasFalso(pedidos, { linkNaB = true, cai = false } = {}) {
  process.env.ASAAS_COMPRAS_API_KEY = 'a'; process.env.ASAAS_MENSALIDADE_API_KEY = 'b';
  globalThis.fetch = async (url, op) => {
    const u = new URL(url);
    const conta = op.headers.access_token;
    pedidos.push(`${conta} ${u.pathname.replace('/v3', '')} ${u.searchParams.get('status') || ''}`.trim());
    const json = (status, x) => new Response(JSON.stringify(x), { status });
    if (u.pathname.endsWith('/paymentLinks/abc')) {
      if (conta === 'b' && linkNaB) return json(200, { id: '77' });
      return cai ? json(500, {}) : json(404, { errors: [{ description: 'não achei' }] });
    }
    assert.equal(u.searchParams.get('dateCreated[ge]'), '2026-11-01');
    if (u.searchParams.get('status') !== 'RECEIVED') return json(200, { data: [], hasMore: false });
    return u.searchParams.get('offset') === '0' ? json(200, { data: [pg('pay_1', '77'), pg('pay_2', null)], hasMore: true, totalCount: 103 })
      : json(200, { data: [pg('pay_3', '77'), pg('pay_4', '88'), { ...pg('pay_5', '77'), deleted: true }], hasMore: false });
  };
}

test('link de pagamento: acha a conta, lê só as pagas dela e fica com as do link', async () => {
  const pedidos = [];
  asaasFalso(pedidos);
  const r = await cobrancasDoLink('abc', ['A', 'B'], '2026-11-01', Date.now() + 9000);
  assert.equal(r.k, 'B');
  assert.equal(r.cortado, false);
  assert.deepEqual(r.lista.map((x) => x.id), ['pay_1', 'pay_3']);
  assert.ok(!pedidos.some((p) => p.startsWith('a /payments')), 'não lê as cobranças da outra conta');
  assert.ok(pedidos.filter((p) => p.startsWith('b /payments')).every((p) => /RECEIVED|CONFIRMED/.test(p)));
});

test('link de pagamento: link que não existe e ASAAS fora do ar', async () => {
  asaasFalso([], { linkNaB: false });
  await assert.rejects(cobrancasDoLink('abc', ['A', 'B'], '2026-11-01', Date.now() + 9000), { status: 400, message: /Não achei/ });
  asaasFalso([], { linkNaB: false, cai: true });
  await assert.rejects(cobrancasDoLink('abc', ['A', 'B'], '2026-11-01', Date.now() + 9000), { status: 502 });
});

test('busca por valor: outro valor no mesmo mês usa a leitura guardada; Atualizar e gravação no ASAAS leem de novo', async () => {
  const rpc = db.rpc, agora = Date.now;
  process.env.ASAAS_COMPRAS_API_KEY = 'a';
  let lista = [{ id: 'p1', value: 10 }, { id: 'p2', value: 20 }], n = 0, cai = false;
  db.rpc = async (f) => (f === 'asaas_buscar' ? { gente: [], atrasos: [], cobrancas: [], clientes: [] } : []);
  globalThis.fetch = async (url, op) => {
    if (op.method === 'POST') return Response.json({ id: 'novo' });
    if (String(url).includes('/customers/')) return Response.json({ id: 'cus_1', name: 'Ana' });
    n++;
    return cai ? Response.json({}, { status: 500 }) : Response.json({ data: lista.map((x) => ({ ...x, customer: 'cus_1', status: 'PENDING', dueDate: '2026-11-10' })), hasMore: false });
  };
  const buscar = async (q, guardado) => {
    n = 0;
    const r = await buscaAsaas({ permissoes: ['asaas:ver'] }, { tipo: 'valor', q, conta: 'A', de: '2026-11-01', ate: '2026-11-30', ...(guardado ? { guardado: '1' } : {}) });
    return { n, ids: r.resultados.map((x) => x.id), em: r.lidoEm, avisos: r.avisos.length };
  };
  try {
    const um = await buscar('10', true);
    assert.deepEqual([um.n, um.ids], [1, ['p1']]);
    lista = [{ id: 'p3', value: 20 }];
    assert.deepEqual(await buscar('20', true), { n: 0, ids: ['p2'], em: um.em, avisos: 0 });
    assert.deepEqual([(await buscar('20')).ids, (await buscar('20', true)).n], [['p3'], 0], 'Atualizar lê e guarda');
    await chamarAsaas(PREFIXO.B, 'POST', '/payments', {});
    assert.equal((await buscar('20', true)).n, 0, 'a outra conta não mexe');
    await chamarAsaas(PREFIXO.A, 'POST', '/payments', {});
    assert.equal((await buscar('20', true)).n, 1);
    Date.now = () => agora() + 601000;
    cai = true;
    assert.deepEqual([(await buscar('20', true)).avisos], [1], 'falha avisa');
    cai = false;
    assert.equal((await buscar('20', true)).n, 1, 'e não fica guardada');
  } finally { db.rpc = rpc; Date.now = agora; }
});

test('convite: aberto sozinho, não relê o que tem menos de 10 min, a não ser com pagamento avisado', async () => {
  const rpc = db.rpc;
  const c = { grupo: { link: 'https://chat.whatsapp.com/x', pagamento: 'https://www.asaas.com/c/abc', de: '2026-11-01' }, busca: 'b', em: new Date().toISOString(), lista: [{ id: 'p' }], pendentes: [] };
  const lido = [];
  db.rpc = async (f) => { if (f === 'grupo_copia_ler') return c; lido.push(f); throw Object.assign(new Error('foi ler'), { lendo: true }); };
  const ler = (q) => convitePagos({ papel: 'root', permissoes: ['asaas:ver', 'usuarios:gerenciar'] }, q);
  try {
    assert.equal((await ler({ guardado: '1' })).resultados.length, 1);
    assert.deepEqual(lido, []);
    await assert.rejects(ler({}), { lendo: true });
    c.pendentes = [{ conta: 'A', id: 'p2' }];
    await assert.rejects(ler({ guardado: '1' }), { lendo: true });
    c.pendentes = []; c.em = new Date(Date.now() - 601000).toISOString();
    await assert.rejects(ler({ guardado: '1' }), { lendo: true });
  } finally { db.rpc = rpc; }
});

test('convite: a releitura começa 15 dias antes da última, nunca antes da data inicial', () => {
  assert.equal(inicioDaLeitura('2026-10-01', null), '2026-10-01');
  assert.equal(inicioDaLeitura('2026-10-01', '2026-12-22'), '2026-12-07');
  assert.equal(inicioDaLeitura('2026-12-15', '2026-12-22'), '2026-12-15');
  assert.equal(inicioDaLeitura('2026-10-01', '2027-01-05'), '2026-12-21');
});

test('variáveis do ASAAS: o nome novo vale; sem ele, o antigo; sem espaço nem quebra de linha nas pontas', () => {
  const nomes = ['ASAAS_COMPRAS_WEBHOOK_TOKEN', 'ASAAS_WEBHOOK_TOKEN', 'ASAAS_MENSALIDADE_WEBHOOK_TOKEN', 'ASAAS2_WEBHOOK_TOKEN'];
  const antes = Object.fromEntries(nomes.map((k) => [k, process.env[k]]));
  try {
    nomes.forEach((k) => { delete process.env[k]; });
    assert.equal(varAsaas(PREFIXO.A, 'WEBHOOK_TOKEN'), '');
    process.env.ASAAS_WEBHOOK_TOKEN = 'antigo-a'; process.env.ASAAS2_WEBHOOK_TOKEN = 'antigo-b';
    assert.equal(varAsaas(PREFIXO.A, 'WEBHOOK_TOKEN'), 'antigo-a');
    assert.equal(varAsaas(PREFIXO.B, 'WEBHOOK_TOKEN'), 'antigo-b');
    process.env.ASAAS_COMPRAS_WEBHOOK_TOKEN = ' novo-a\n';
    assert.equal(varAsaas(PREFIXO.A, 'WEBHOOK_TOKEN'), 'novo-a');
    assert.equal(varAsaas(PREFIXO.B, 'WEBHOOK_TOKEN'), 'antigo-b', 'uma conta não pega a variável da outra');
  } finally {
    for (const k of nomes) { if (antes[k] === undefined) delete process.env[k]; else process.env[k] = antes[k]; }
  }
});
