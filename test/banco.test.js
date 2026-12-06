import { test } from 'node:test';
import assert from 'node:assert/strict';

// Banco da Vercel falso: guarda os lotes e responde à leitura da versão.
async function migrar(leitura) {
  process.env.DATABASE_URL = 'postgres://u:s@ep-x.regiao.neon.tech/b';
  const original = globalThis.fetch;
  const lotes = [];
  globalThis.fetch = async (_url, { body }) => {
    const c = JSON.parse(body);
    if (c.queries) { lotes.push(c.queries.map((q) => q.query)); return new Response('{"results":[]}'); }
    if (c.query.includes('versao_esquema')) return leitura();
    return new Response('{"rows":[[null]]}');
  };
  try {
    const { db } = await import('../api/_lib/db.js?' + Math.random());
    await db.rpc('config_casa');
  } finally { globalThis.fetch = original; }
  return lotes;
}
const desliga = (lotes) => lotes[0].some((q) => q.includes('check_function_bodies'));

test('banco novo migra sem conferir o corpo das funções; o que já existe, conferindo', async () => {
  const novo = await migrar(() => new Response('{"code":"42P01","message":"x"}', { status: 400 }));
  assert.equal(novo.length, 1);
  assert.ok(desliga(novo));
  const antigo = await migrar(() => new Response('{"rows":[["versao_esquema","1"]]}'));
  assert.equal(antigo.length, 1);
  assert.ok(!desliga(antigo));
});
