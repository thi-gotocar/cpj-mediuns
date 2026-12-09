import test from 'node:test';
import assert from 'node:assert/strict';
import { FUSO_BR, hojeBR, mesBR, dataBR, horaBR, diaMesBR, soDigitos, telSemDdi } from '../shared/formato.js';
import { verificar } from '../scripts/verificar.js';

test('shared/formato: data e hora no fuso de São Paulo (UTC-3)', () => {
  // 2026-07-10T01:30:00Z = 2026-07-09 22:30 em America/Sao_Paulo
  const d = new Date('2026-07-10T01:30:00Z');
  assert.equal(FUSO_BR, 'America/Sao_Paulo');
  assert.equal(hojeBR(d), '2026-07-09');
  assert.equal(mesBR(d), '2026-07');
  assert.equal(dataBR(d), '09/07/2026');
  assert.equal(horaBR(d), '22:30');
  assert.equal(diaMesBR(d), '09/07');
  assert.equal(hojeBR('2026-07-10T01:30:00Z'), '2026-07-09');
});

test('shared/formato: soDigitos e telSemDdi', () => {
  assert.equal(soDigitos('(11) 98765-4321'), '11987654321');
  assert.equal(soDigitos(null), '');
  assert.equal(telSemDdi('+55 (11) 98765-4321'), '11987654321');
  assert.equal(telSemDdi('551133334444'), '1133334444');
  assert.equal(telSemDdi('11987654321'), '11987654321');
  assert.equal(telSemDdi('55123'), '55123');
});

test('scripts/verificar: checagem estática do repositório passa', async () => {
  const r = await verificar();
  assert.equal(r.ok, true, r.erros.join('\n'));
  assert.ok(r.resumo.funcoesApi <= 12);
});
