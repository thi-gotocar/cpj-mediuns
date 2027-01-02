// Aviso de erro com o Atualizar: só para defeito do app, não para rede, navegador ou API.
import { test } from 'node:test';
import assert from 'node:assert/strict';

globalThis.addEventListener ||= () => {};
globalThis.document = { getElementById: () => null, addEventListener: () => {} };
const { ehDefeito } = await import('../frontend/js/atualizacao.js');

test('aviso de erro: defeito no código mostra; rede, navegador, API e extensão não', () => {
  assert.ok(ehDefeito(new TypeError("Cannot read properties of undefined (reading 'x')")));
  assert.ok(ehDefeito(new ReferenceError('x is not defined')));
  for (const m of ['Failed to fetch', 'Load failed', 'NetworkError when attempting to fetch resource.', 'The network connection was lost.']) assert.ok(!ehDefeito(new TypeError(m)), m);
  assert.ok(!ehDefeito(Object.assign(new Error('Faça login.'), { status: 401 })));
  assert.ok(!ehDefeito(new DOMException('negado', 'NotAllowedError')));
  assert.ok(!ehDefeito(null) && !ehDefeito(undefined) && !ehDefeito('texto'));
  const deFora = new TypeError('x');
  deFora.stack = 'TypeError: x\n at chrome-extension://abc/a.js:1';
  assert.ok(!ehDefeito(deFora));
});

test('aviso de erro: arquivo do app que não baixou só conta com internet', () => {
  for (const m of ['Failed to fetch dynamically imported module: /js/a.js', 'Importing a module script failed.', 'error loading dynamically imported module']) {
    assert.ok(ehDefeito(new TypeError(m), true), m);
    assert.ok(!ehDefeito(new TypeError(m), false), m);
  }
});
