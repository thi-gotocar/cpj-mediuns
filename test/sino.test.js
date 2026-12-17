import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CONSELHOS_SINO,
  conselhoSinoDe,
  sortearConselhoSino,
  detectarChacoalho,
  CHACOALHO_LIMIAR,
  CHACOALHO_MIN_ENTRE_PICOS_MS,
  CHACOALHO_JANELA_MS,
  CHACOALHO_PAUSA_MS,
} from '../shared/sino.js';

test('CONSELHOS_SINO tem frases únicas de Exu e Pomba Gira', () => {
  assert.ok(CONSELHOS_SINO.length >= 40);
  const textos = CONSELHOS_SINO.map(([, t]) => t);
  assert.equal(new Set(textos).size, textos.length, 'sem conselhos repetidos');
  const exu = CONSELHOS_SINO.filter(([l]) => l === 'exu');
  const pg = CONSELHOS_SINO.filter(([l]) => l === 'pomba-gira');
  assert.ok(exu.length >= 20, 'pelo menos 20 de Exu');
  assert.ok(pg.length >= 20, 'pelo menos 20 de Pomba Gira');
  assert.equal(exu.length + pg.length, CONSELHOS_SINO.length, 'só exu e pomba-gira');
  for (const [, frase] of CONSELHOS_SINO) {
    assert.equal(typeof frase, 'string');
    assert.ok(frase.trim().length >= 25, `conselho muito curto: ${frase}`);
  }
});

test('conselhoSinoDe e sortearConselhoSino retornam índices válidos', () => {
  assert.equal(conselhoSinoDe(null), null);
  assert.equal(conselhoSinoDe(undefined), null);
  assert.equal(conselhoSinoDe(''), null);
  assert.equal(conselhoSinoDe(-1), null);
  assert.equal(conselhoSinoDe(CONSELHOS_SINO.length), null);
  assert.equal(conselhoSinoDe('abc'), null);
  assert.deepEqual(conselhoSinoDe(0), {
    id: 0,
    linha: CONSELHOS_SINO[0][0],
    texto: CONSELHOS_SINO[0][1],
  });

  for (let i = 0; i < 40; i++) {
    const id = sortearConselhoSino(0);
    assert.ok(Number.isInteger(id) && id >= 0 && id < CONSELHOS_SINO.length);
    assert.notEqual(id, 0);
  }
});

test('detectarChacoalho exige 2 picos fortes na janela e respeita pausa', () => {
  const est = { picos: 0, ultimoPico: 0, ultimoDisparo: 0 };
  // Repouso (gravidade ~9,8 m/s²) não dispara
  assert.equal(detectarChacoalho({ x: 0, y: 0, z: 9.8 }, est, 1000), false);
  // Um único pico (mesmo com amostras seguidas do mesmo impacto a 16–50 ms) não dispara
  assert.equal(detectarChacoalho({ x: CHACOALHO_LIMIAR, y: 0, z: 0 }, est, 1100), false);
  assert.equal(detectarChacoalho({ x: CHACOALHO_LIMIAR, y: 4, z: 0 }, est, 1116), false);
  assert.equal(detectarChacoalho({ x: CHACOALHO_LIMIAR, y: 2, z: 0 }, est, 1100 + CHACOALHO_MIN_ENTRE_PICOS_MS - 1), false);
  // Segundo pico separado (>= MIN_ENTRE_PICOS) dentro da janela dispara
  assert.equal(detectarChacoalho({ x: -CHACOALHO_LIMIAR, y: 0, z: 0 }, est, 1100 + CHACOALHO_MIN_ENTRE_PICOS_MS + 80), true);
  // Durante a pausa (cooldown), não dispara de novo
  assert.equal(detectarChacoalho({ x: CHACOALHO_LIMIAR, y: 5, z: 0 }, est, 1700), false);
  assert.equal(detectarChacoalho({ x: CHACOALHO_LIMIAR, y: 5, z: 0 }, est, 1800), false);
  // Após a pausa, 2 picos distantes fora da janela não disparam juntos
  const depois = 1700 + CHACOALHO_PAUSA_MS + 100;
  assert.equal(detectarChacoalho({ x: CHACOALHO_LIMIAR, y: 0, z: 0 }, est, depois), false);
  assert.equal(detectarChacoalho({ x: CHACOALHO_LIMIAR, y: 0, z: 0 }, est, depois + CHACOALHO_JANELA_MS + 50), false);
  // Segundo pico dentro da nova janela dispara
  assert.equal(detectarChacoalho({ x: 0, y: CHACOALHO_LIMIAR, z: 0 }, est, depois + CHACOALHO_JANELA_MS + 250), true);
});
