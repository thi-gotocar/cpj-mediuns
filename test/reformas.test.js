import { test } from 'node:test';
import assert from 'node:assert/strict';
import { centavosItem, centavosMaterial } from '../shared/reformas.js';

test('reformas: o custo do item é a soma dos materiais', () => {
  const m = (quantidade, valorUnit) => ({ quantidade, valorUnit });
  assert.equal(centavosMaterial(m(10, 5.5)), 5500);
  assert.equal(centavosMaterial(m(2.5, 3.33)), 833, 'quantidade quebrada arredonda para o centavo');
  assert.equal(centavosItem({ valor: 300, materiais: [m(10, 5.5), m(1, 0.1), m(1, 0.2)] }), 5530, 'com materiais, o digitado não entra');
  assert.equal(centavosItem({ valor: 300, materiais: [m(1, 0)] }), 0, 'material de graça também vale como lista');
});

test('reformas: item sem materiais mantém o valor digitado', () => {
  assert.equal(centavosItem({ valor: 300.55, materiais: [] }), 30055);
  assert.equal(centavosItem({ valor: 300.55 }), 30055);
});
