// Corrida e caminhada (sem banco): o que grava, o que é digitado, os totais e a atividade física do dia.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerCorrida, textoKm, textoTempo, textoRitmo, segundaDe, resumoCorridas, saidaDoDia, segundosSaida, pausarSaida, saidaAberta, evolucaoRitmo, porMes, recordesBatidos, atividadeAuto, passarAuto } from '../shared/corrida.js';
import { normalizarDia, energiaCorrida } from '../shared/diario.js';

const dia = (data, ...L) => ({ data, dados: { corridas: L.map(([tp, m, s]) => ({ tp, m, s })) } });

test('grava só o que é válido', () => {
  const ok = { tp: 'corrida', m: 5000, s: 1800 };
  assert.deepEqual(normalizarDia({ corridas: [{ ...ok, x: 1, auto: true }, { ...ok, tp: 'bike' }, { ...ok, m: 5000.5 }, { ...ok, s: 10 }, { ...ok, s: '1800' }, null] }), { corridas: [{ ...ok, auto: true }] });
  assert.deepEqual(normalizarDia({ corridas: [] }), {});
  assert.deepEqual(normalizarDia({ corridas: [{ ...ok, e: 'forte', obs: '  no parque ' }, { ...ok, e: 'x', obs: '  ' }, { ...ok, obs: 'a'.repeat(300) }] }).corridas, [{ ...ok, e: 'forte', obs: 'no parque' }, ok, { ...ok, obs: 'a'.repeat(200) }]);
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
  assert.deepEqual([R.semana.m, R.semana.s, R.semana.n, R.antes.semana.m], [11000, 3900, 2, 3000]);
  assert.deepEqual([R.mes.m, R.ano.m, R.total, R.seguidas], [6000, 6000, 4, 3]);
  assert.deepEqual([R.longe.m, R.ritmos.map((x) => [x.faixa, x.data])], [6000, [[1, '2026-12-20'], [2, '2027-01-01']]]);
  assert.equal(resumoCorridas(D, 'caminhada', '2027-01-02').ano.m, 0);
  assert.equal(resumoCorridas(D, 'corrida', '2027-01-05').seguidas, 3, 'semana atual vazia não quebra');
  assert.equal(resumoCorridas(D, 'corrida', '2027-01-12').seguidas, 0);
});

test('mês e ano comparam até o mesmo dia; gráfico, dias da semana e histórico', () => {
  const c = (km) => ['corrida', km * 1000, km * 360];
  const D = [dia('2025-03-10', c(2)), dia('2025-12-31', c(9)), dia('2026-02-05', c(3)), dia('2026-02-20', c(8)), dia('2026-03-02', c(4)), dia('2026-03-04', ['caminhada', 2000, 1500], c(5))];
  const R = resumoCorridas(D, 'corrida', '2026-03-10');
  assert.deepEqual([R.mes.m, R.antes.mes.m, R.ano.m, R.antes.ano.m, R.tudo.m], [9000, 3000, 20000, 2000, 31000]);
  assert.deepEqual(R.grafico.mes.slice(-4).map((x) => [x.ini, x.m]), [['2025-12-01', 9000], ['2026-01-01', 0], ['2026-02-01', 11000], ['2026-03-01', 9000]]);
  assert.deepEqual(R.grafico.ano.map((x) => [x.ini, x.m]), [['2025-01-01', 11000], ['2026-01-01', 20000]]);
  assert.deepEqual(resumoCorridas(D, 'corrida', '2026-03-05').diasSemana, [true, false, true, false, false, false, false]);
  assert.deepEqual([R.recentes[0].data, R.recentes[0].i], ['2026-03-04', 1], 'posição no dia, contando a caminhada');
  assert.deepEqual(porMes(R.recentes).map((g) => [g.mes, g.m, g.itens.length]), [['2026-03', 9000, 2], ['2026-02', 11000, 2], ['2025-12', 9000, 1], ['2025-03', 2000, 1]]);
});

test('evolução do ritmo: por faixa, o melhor do dia, e só compara com 6 dias', () => {
  const D = [400, 390, 380, 370, 360].map((r, i) => dia(`2026-03-0${i + 1}`, ['corrida', 5000, r * 5], ['corrida', 6000, 3000]));
  D.push(dia('2026-03-06', ['corrida', 1000, 240], ['corrida', 500, 100], ['caminhada', 5000, 3600]));
  const [E, ...resto] = evolucaoRitmo(D, 'corrida', '2026-03-31');
  assert.deepEqual([resto.length, E.faixa, E.pontos.map((p) => p.v), E.dif], [0, 2, [400, 390, 380, 370, 360], null], 'faixa com um dia só fica fora');
  assert.deepEqual([E.pontos[0].pos, E.pontos[4].pos, E.pontos[0].texto], [0, 1, '6:40 por km']);
  D.push(dia('2026-03-07', ['corrida', 5000, 1750]));
  assert.equal(evolucaoRitmo(D, 'corrida', '2026-03-31')[0].dif, 30);
  assert.deepEqual(evolucaoRitmo(D, 'caminhada', '2026-03-31'), []);
});

test('corrida e energia: 5 dias de cada lado, e o dia de caminhada não entra no "sem"', () => {
  const d = (n, energia, tp) => ({ data: `2026-03-${String(n).padStart(2, '0')}`, dados: { antes: { energia }, ...(tp ? { corridas: [{ tp, m: 5000, s: 3000 }] } : {}) } });
  const D = [1, 2, 3, 4, 5].flatMap((n) => [d(n, 4, 'corrida'), d(n + 10, 3)]);
  D.push(d(20, 1, 'caminhada'), { data: '2026-03-21', dados: { corridas: [{ tp: 'corrida', m: 5000, s: 3000 }] } });
  const P = { desde: '2026-03-01', ate: '2026-03-31' };
  assert.deepEqual(energiaCorrida(D, 'corrida', P), { com: 4, sem: 3, nCom: 5, nSem: 5, ok: true });
  assert.equal(energiaCorrida(D, 'corrida', { ...P, desde: '2026-03-02' }).ok, false);
});

test('cronômetro: conta sem as pausas, passa da meia-noite e guarda só o válido', () => {
  const t0 = Date.UTC(2026, 2, 1, 23, 50), x = saidaDoDia({ tp: 'corrida', ini: t0, extra: 1 });
  assert.deepEqual(x, { tp: 'corrida', ini: t0 });
  const p = pausarSaida(x, t0 + 1200500);
  assert.deepEqual([p, segundosSaida(p, t0 + 9e6)], [{ tp: 'corrida', s: 1200 }, 1200], 'em pausa não anda');
  assert.equal(segundosSaida({ ...p, ini: t0 + 9e6 }, t0 + 9e6 + 30000), 1230);
  assert.equal(segundosSaida(x, t0 - 5000), 0, 'relógio atrasado em outro aparelho');
  assert.deepEqual([{ tp: 'bike', ini: t0 }, { tp: 'corrida' }, { tp: 'corrida', ini: 'x', s: -1 }, null].map(saidaDoDia), Array(4).fill(undefined));
  assert.deepEqual(normalizarDia({ saida: p }), { saida: p });
  const D = [{ data: '2026-03-01', dados: { saida: p } }, dia('2026-03-02', ['corrida', 5000, 1800])];
  assert.deepEqual([saidaAberta(D, '2026-03-05'), saidaAberta(D.slice(1), '2026-03-05')], [{ data: '2026-03-01', x: p }, null]);
  assert.equal(resumoCorridas(D, 'corrida', '2026-03-05').total, 1, 'saída aberta não conta como registro');
});

test('recorde: só contra o próprio tipo, e o primeiro registro não conta', () => {
  const D = [dia('2026-12-01', ['corrida', 5000, 1800])];
  assert.deepEqual(recordesBatidos(D, { tp: 'corrida', m: 6000, s: 2000 }), { distancia: true, faixa: '5 a 10 km' });
  assert.deepEqual(recordesBatidos(D, { tp: 'corrida', m: 1000, s: 240 }), { distancia: false, faixa: null }, 'primeiro da faixa: não disputa com os 5 km');
  assert.deepEqual(recordesBatidos(D, { tp: 'corrida', m: 500, s: 120 }), { distancia: false, faixa: null }, 'ritmo só a partir de 1 km');
  assert.deepEqual(recordesBatidos(D, { tp: 'caminhada', m: 6000, s: 4000 }), { distancia: false, faixa: null });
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
