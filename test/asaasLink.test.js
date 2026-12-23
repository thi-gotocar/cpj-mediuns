// Convite para o grupo: busca por link de pagamento (ASAAS falso, sem banco).
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { cobrancasDoLink, inicioDaLeitura, linksAsaas } from '../api/_lib/asaas.js';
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

test('Links do ASAAS: todas as páginas das duas contas, sem os excluídos; conta que falha não derruba a outra', async () => {
  const ver = { permissoes: ['asaas:ver'] };
  let bCai = false;
  const pedidos = [];
  process.env.ASAAS_COMPRAS_API_KEY = 'a'; process.env.ASAAS_MENSALIDADE_API_KEY = 'b';
  globalThis.fetch = async (url, op) => {
    const u = new URL(url);
    const conta = op.headers.access_token;
    assert.ok(u.pathname.endsWith('/paymentLinks'));
    pedidos.push(conta + u.searchParams.get('offset'));
    const json = (status, x) => new Response(JSON.stringify(x), { status });
    if (conta === 'b') return bCai ? json(500, {}) : json(200, { data: [{ id: '9', name: 'Doação', value: null, chargeType: 'DETACHED', active: false, url: 'javascript:x' }], hasMore: false });
    return u.searchParams.get('offset') === '0'
      ? json(200, { data: [{ id: '1', name: 'Festa', value: 97.5, chargeType: 'INSTALLMENT', active: true, url: 'https://www.asaas.com/c/1' }, { id: '2', name: 'Velho', deleted: true }], hasMore: true, totalCount: 101 })
      : json(200, { data: [{ id: '3', name: 'Rifa', value: 10, active: true, url: 'https://www.asaas.com/c/3' }], hasMore: false });
  };
  const [a, b] = (await linksAsaas(ver)).contas;
  assert.deepEqual(a.links.map((l) => l.id), ['1', '3']);
  assert.deepEqual(a.links[0], { id: '1', nome: 'Festa', valor: 97.5, tipo: 'INSTALLMENT', ativo: true, link: 'https://www.asaas.com/c/1' });
  assert.equal(a.cortado, false);
  assert.deepEqual(b.links, [{ id: '9', nome: 'Doação', valor: null, tipo: 'DETACHED', ativo: false, link: '' }]);
  assert.deepEqual(pedidos.sort(), ['a0', 'a100', 'b0']);

  bCai = true;
  const r = (await linksAsaas(ver)).contas;
  assert.equal(r[0].links.length, 2);
  assert.ok(r[1].erro);
  await assert.rejects(linksAsaas({ permissoes: [] }), { status: 403 });
});

test('Links do ASAAS: cobranças dos últimos 30 dias, só as de link, com a situação', async () => {
  const ver = { permissoes: ['asaas:ver'] };
  process.env.ASAAS_COMPRAS_API_KEY = 'a';
  globalThis.fetch = async (url) => {
    const u = new URL(url);
    assert.ok(u.pathname.endsWith('/payments'));
    const dias = (Date.now() - Date.parse(u.searchParams.get('dateCreated[ge]') + 'T12:00:00Z')) / 86400000;
    assert.ok(dias > 28 && dias < 32, `${dias} dias`);
    const status = ['RECEIVED', 'CONFIRMED', 'PENDING', 'OVERDUE', 'REFUNDED', 'CHARGEBACK_REQUESTED'];
    return new Response(JSON.stringify({ data: [...status.map((s, i) => ({ ...pg('pay_' + i, '77'), status: s })), pg('pay_x', null)], hasMore: false }));
  };
  const [a, b] = (await linksAsaas(ver, { ver: 'cobrancas' })).contas;
  assert.deepEqual(a.cobrancas.map((c) => c.situacao), ['paga', 'paga', 'pendente', 'vencida', 'estornada', 'estornada']);
  assert.ok(a.cobrancas.every((c) => c.linkId === '77' && c.cliente === 'cus_1'));
  assert.ok(b.erro, 'conta sem chave avisa');
  await assert.rejects(linksAsaas(ver, { ver: 'nomes', conta: 'C', ids: 'cus_1' }), { status: 400 });
  await assert.rejects(linksAsaas(ver, { ver: 'nomes', conta: 'A', ids: '../x' }), { status: 400 });
});
