// Convite para o grupo: busca por link de pagamento (ASAAS falso, sem banco).
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { cobrancasDoLink } from '../api/_lib/asaas.js';

const fetchReal = globalThis.fetch;
afterEach(() => { globalThis.fetch = fetchReal; delete process.env.ASAAS_API_KEY; delete process.env.ASAAS2_API_KEY; });

const pg = (id, paymentLink) => ({ id, paymentLink, customer: 'cus_1', value: 97, status: 'RECEIVED' });
function asaasFalso(pedidos, { linkNaB = true, cai = false } = {}) {
  process.env.ASAAS_API_KEY = 'a'; process.env.ASAAS2_API_KEY = 'b';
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
