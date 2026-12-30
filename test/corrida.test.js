// Corrida e caminhada (sem banco): o que grava, o que é digitado, os totais e a atividade física do dia.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerCorrida, textoKm, textoTempo, textoRitmo, segundaDe, resumoCorridas, recordesBatidos, atividadeAuto, passarAuto } from '../shared/corrida.js';
import { normalizarDia } from '../shared/diario.js';

const dia = (data, ...L) => ({ data, dados: { corridas: L.map(([tp, m, s]) => ({ tp, m, s })) } });

test('grava só o que é válido', () => {
  const ok = { tp: 'corrida', m: 5000, s: 1800 };
  assert.deepEqual(normalizarDia({ corridas: [{ ...ok, x: 1, auto: true }, { ...ok, tp: 'bike' }, { ...ok, m: 5000.5 }, { ...ok, s: 10 }, { ...ok, s: '1800' }, null] }), { corridas: [{ ...ok, auto: true }] });
  assert.deepEqual(normalizarDia({ corridas: [] }), {});
  assert.equal(normalizarDia({ corridas: Array(9).fill(ok) }).corridas.length, 6);
});

test('lê o digitado e recusa o impossível', () => {
  assert.deepEqual(lerCorrida({ km: '5,25', h: '', min: '30', seg: '15' }), { m: 5250, s: 1815 });
  assert.deepEqual(lerCorrida({ km: '10', min: '90' }), { m: 10000, s: 5400 });
  assert.equal(lerCorrida({ km: '', min: '30' }).campo, 'km');
  assert.equal(lerCorrida({ km: '5' }).campo, 'min');
  assert.equal(lerCorrida({ km: '5', min: 'x' }).campo, 'min');
  assert.ok(lerCorrida({ km: '30', min: '5' }).erro, 'trocou km e minutos');
});

test('textos', () => {
  assert.deepEqual([textoKm(5250), textoKm(12000), textoTempo(1815), textoTempo(3900), textoTempo(0), textoRitmo(5000, 1800), textoRitmo(1000, 359.8)], ['5,25 km', '12 km', '30 min 15 s', '1 h 5 min', '0 min', '6:00 por km', '6:00 por km']);
});

test('semana de segunda a domingo, mês e ano do calendário, sem misturar os tipos', () => {
  assert.deepEqual(['2026-12-28', '2026-12-30', '2027-01-03'].map(segundaDe), Array(3).fill('2026-12-28'));
  const D = [dia('2026-12-20', ['corrida', 4000, 1600]), dia('2026-12-27', ['corrida', 3000, 1200]), dia('2026-12-28', ['corrida', 5000, 1800], ['caminhada', 2000, 1500]), dia('2027-01-01', ['corrida', 6000, 2100]), dia('2027-01-03', ['corrida', 9000, 3600])];
  const R = resumoCorridas(D, 'corrida', '2027-01-02');
  assert.deepEqual([R.semana.m, R.semana.s, R.semana.n, R.anterior.m], [11000, 3900, 2, 3000]);
  assert.deepEqual([R.mes.m, R.ano.m, R.total, R.seguidas], [6000, 6000, 4, 3]);
  assert.deepEqual([R.longe.m, R.rapido.data], [6000, '2027-01-01']);
  assert.equal(resumoCorridas(D, 'caminhada', '2027-01-02').ano.m, 0);
  assert.equal(resumoCorridas(D, 'corrida', '2027-01-05').seguidas, 3, 'semana atual vazia não quebra');
  assert.equal(resumoCorridas(D, 'corrida', '2027-01-12').seguidas, 0);
});

test('recorde: só contra o próprio tipo, e o primeiro registro não conta', () => {
  const D = [dia('2026-12-01', ['corrida', 5000, 1800])];
  assert.deepEqual(recordesBatidos(D, { tp: 'corrida', m: 6000, s: 2000 }), ['distancia', 'ritmo']);
  assert.deepEqual(recordesBatidos(D, { tp: 'corrida', m: 500, s: 120 }), [], 'ritmo só a partir de 1 km');
  assert.deepEqual(recordesBatidos(D, { tp: 'caminhada', m: 6000, s: 4000 }), []);
});

test('atividade física: passa do treino para a corrida e só sai quando não sobra nada', () => {
  const d = { habitos: { atividade: true }, corridas: [{ tp: 'corrida', m: 5000, s: 1800 }], treinos: [{ t: 'A', auto: true, ex: [{ n: 'x' }] }] };
  let auto = atividadeAuto(d);
  delete d.treinos;
  passarAuto(d, auto);
  assert.deepEqual([d.corridas[0].auto, d.habitos.atividade], [true, true]);
  auto = atividadeAuto(d);
  delete d.corridas;
  passarAuto(d, auto);
  assert.deepEqual(d.habitos, {});
  const manual = { habitos: { atividade: true } };
  passarAuto(manual, false);
  assert.equal(manual.habitos.atividade, true, 'marcada à mão fica');
});
