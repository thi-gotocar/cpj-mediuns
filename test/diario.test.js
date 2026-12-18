// Testes das contas do Diário (sem banco): os painéis de Seu acompanhamento.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { acompanhamento, energiaDoDia, MIN_COMPARAR, jornadaGratidao } from '../shared/diario.js';

const giraEm = new Set(['2026-11-01', '2026-11-08', '2026-11-15']);
const opcoes = (ate = '2026-11-20') => ({
  desde: '2026-10-01', ate,
  ehGira: (data, d) => (typeof d.gira === 'boolean' ? d.gira : giraEm.has(data)),
  linhaDe: (data, d) => d.linha || (data === '2026-11-01' ? 'caboclo' : ''),
});

test('termômetro: delta por gira, da mais recente, e a média por linha', () => {
  const dias = [
    { data: '2026-11-01', dados: { antes: { energia: 2 }, depois: { energia: 5 } } },                        // caboclo pela agenda
    { data: '2026-11-08', dados: { linha: 'exu', antes: { energia: 4 }, depois: { energia: 3 } } },
    { data: '2026-11-15', dados: { linha: 'caboclo', antes: { energia: 3 }, depois: { energia: 4 } } },
    { data: '2026-11-16', dados: { antes: { energia: 1 }, depois: { energia: 5 } } },                        // dia comum: não conta
    { data: '2026-11-17', dados: { gira: true, antes: { energia: 3 } } },                                   // sem a saída: não conta
    { data: '2026-09-20', dados: { gira: true, antes: { energia: 1 }, depois: { energia: 5 } } },           // fora do período
  ];
  const r = acompanhamento(dias, opcoes());
  assert.deepEqual(r.giras.map((g) => [g.data, g.delta]), [['2026-11-15', 1], ['2026-11-08', -1], ['2026-11-01', 3]]);
  assert.deepEqual(r.axe.porLinha, [{ linha: 'caboclo', n: 2, media: 2 }, { linha: 'exu', n: 1, media: -1 }]);
  assert.equal(r.axe.media, 1);
});

test('cuidados × energia: só compara com dias suficientes dos dois lados', () => {
  assert.equal(energiaDoDia({ antes: { energia: 2 }, depois: { energia: 5 } }), 3.5);
  assert.equal(energiaDoDia({}), null);
  const dias = [];
  for (let i = 1; i <= MIN_COMPARAR * 2; i++) {
    const data = `2026-10-${String(i).padStart(2, '0')}`;
    const ativo = i <= MIN_COMPARAR;
    dias.push({ data, dados: { gira: false, habitos: ativo ? { atividade: true } : {}, antes: { energia: ativo ? 5 : 3 } } });
  }
  const r = acompanhamento(dias, opcoes());
  const at = r.cuidados.find((c) => c.k === 'atividade');
  assert.deepEqual([at.com, at.sem, at.nCom, at.nSem, at.ok], [5, 3, MIN_COMPARAR, MIN_COMPARAR, true]);
  const ban = r.cuidados.find((c) => c.k === 'banho');
  assert.deepEqual([ban.nCom, ban.ok], [0, false], 'sem nenhum dia com banho, não compara');
  const poucos = acompanhamento(dias.slice(0, MIN_COMPARAR + 1), opcoes()).cuidados.find((c) => c.k === 'atividade');
  assert.equal(poucos.ok, false, 'só 1 dia sem atividade');
});

test('emoções: contagem por dia (sem repetir manhã e noite), leve × densa e dias seguidos em vibração densa', () => {
  const dias = [
    { data: '2026-11-16', dados: { antes: { emo: ['paz'] }, depois: { emo: ['paz', 'grato'] } } },
    { data: '2026-11-18', dados: { antes: { emo: ['ansioso'] } } },
    { data: '2026-11-19', dados: { antes: { emo: ['drenado', 'paz'] }, depois: { emo: ['triste'] } } },
    { data: '2026-11-20', dados: { antes: { emo: ['ansioso'] }, depois: { emo: ['ansioso'] } } },
  ];
  const r = acompanhamento(dias, opcoes()).emocoes;
  assert.deepEqual(r.lista.map((x) => [x.k, x.n]), [['paz', 2], ['ansioso', 2], ['grato', 1], ['drenado', 1], ['triste', 1]]);
  assert.deepEqual([r.leve, r.densa, r.total], [3, 4, 7]);
  assert.equal(r.seguidos, 3, '18, 19 e 20 seguidos e densos');
  assert.equal(acompanhamento(dias, opcoes('2026-11-25')).emocoes.seguidos, 0, 'o último registro é antigo: não avisa');
  const comFolga = dias.filter((x) => x.data !== '2026-11-19');
  assert.equal(acompanhamento(comFolga, opcoes()).emocoes.seguidos, 1, 'um dia sem registro quebra a sequência');
});

// ---------- ciclo: escape, situação, histórico, avisos e previsões ----------
import { analiseCiclo, normalizarDia } from '../shared/diario.js';

const diaMais = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const menstruada = (ini, n) => Array.from({ length: n }, (_, i) => ({ data: diaMais(ini, i), dados: { ciclo: { menstruada: true } } }));

test('ciclo: escape e situação passam pela limpeza; menstruada vale mais que escape', () => {
  assert.deepEqual(normalizarDia({ ciclo: { escape: true, sintomas: ['colica', 'inventado'] }, cicloFator: 'gravidez' }),
    { ciclo: { escape: true, sintomas: ['colica'] }, cicloFator: 'gravidez' });
  assert.deepEqual(normalizarDia({ ciclo: { escape: true, menstruada: true, fluxo: 'leve' }, cicloFator: 'outro' }), { ciclo: { menstruada: true, fluxo: 'leve' } });
  assert.deepEqual(normalizarDia({ ciclo: { escape: false } }), {});
});

test('ciclo: histórico, média, variação e as 3 próximas (o escape não conta como início)', () => {
  const dias = [...menstruada('2026-08-01', 5), ...menstruada('2026-08-29', 5), ...menstruada('2026-09-26', 4), ...menstruada('2026-10-24', 5),
    ...menstruada('2026-11-21', 4), { data: '2026-11-05', dados: { ciclo: { escape: true } } }];
  const A = analiseCiclo(dias, '2026-11-24');
  assert.deepEqual(A.ciclos.map((c) => [c.inicio, c.duracao, c.menstruacao]),
    [['2026-11-21', null, 4], ['2026-10-24', 28, 5], ['2026-09-26', 28, 4], ['2026-08-29', 28, 5], ['2026-08-01', 28, 5]]);
  assert.deepEqual([A.media, A.mediaMenstruacao, A.variacao, A.fator, A.atraso], [28, 5, 0, 'nenhum', 0]);
  assert.deepEqual(A.previsoes, [{ inicio: '2026-12-19', fim: '2026-12-23' }, { inicio: '2027-01-16', fim: '2027-01-20' }, { inicio: '2027-02-13', fim: '2027-02-17' }]);
  assert.deepEqual(A.avisos, [], 'um escape só não avisa');
  // Sem registrar a de 21/11: 3 dias de atraso, e as previsões seguem de hoje em diante.
  const B = analiseCiclo(dias.filter((x) => x.data < '2026-11-21'), '2026-11-24');
  assert.equal(B.atraso, 3);
  assert.ok(B.previsoes.every((p) => p.inicio >= '2026-11-24'));
});

test('ciclo: avisos de padrão nos últimos 6 meses, desligados com uma situação marcada', () => {
  const dias = [...menstruada('2026-05-01', 5), ...menstruada('2026-05-21', 11), ...menstruada('2026-06-30', 5), ...menstruada('2026-07-20', 4),
    ...menstruada('2026-08-25', 12), ...menstruada('2026-09-12', 5),
    { data: '2026-06-15', dados: { ciclo: { escape: true } } }, { data: '2026-07-10', dados: { ciclo: { escape: true } } }];
  const A = analiseCiclo(dias, '2026-10-30');
  assert.deepEqual(A.avisos.map((a) => a.k).sort(), ['escape', 'irregular', 'prolongada']);
  assert.match(A.avisos.find((a) => a.k === 'irregular').texto, /variaram 22 dias/);
  // Com anticoncepcional: sem avisos, com previsão; com gravidez: sem avisos e sem previsão.
  const comFator = (f) => analiseCiclo([...dias, { data: '2026-10-01', dados: { cicloFator: f } }], '2026-10-30');
  assert.deepEqual([comFator('anticoncepcional').avisos.length, comFator('anticoncepcional').previsoes.length], [0, 3]);
  assert.deepEqual([comFator('gravidez').fator, comFator('gravidez').avisos.length, comFator('gravidez').previsoes.length], ['gravidez', 0, 0]);
  // Poucas menstruações: só para quem registra há 6 meses ou mais.
  const poucas = [{ data: '2026-01-10', dados: { antes: { humor: 3 } } }, ...menstruada('2026-08-01', 5)];
  assert.deepEqual(analiseCiclo(poucas, '2026-10-30').avisos.map((a) => a.k), ['infrequente']);
  assert.deepEqual(analiseCiclo(poucas.slice(1), '2026-10-30').avisos, []);
});

test('ciclo: sintomas, dor e remédio valem em qualquer dia e não contam como menstruação', () => {
  assert.deepEqual(normalizarDia({ ciclo: { sintomas: ['irritabilidade', 'inventado', 'doce'], dor: 'forte', remedio: true } }),
    { ciclo: { sintomas: ['irritabilidade', 'doce'], dor: 'forte', remedio: true } });
  assert.deepEqual(normalizarDia({ ciclo: { menstruada: true, dor: 'muita', remedio: 'sim' } }), { ciclo: { menstruada: true } });
  const dias = [...menstruada('2026-10-01', 5), { data: '2026-10-27', dados: { ciclo: { sintomas: ['irritabilidade'] } } }, ...menstruada('2026-10-29', 5)];
  assert.deepEqual(analiseCiclo(dias, '2026-11-10').ciclos.map((c) => c.inicio), ['2026-10-29', '2026-10-01']);
});

// ---------- banhos para tomar ----------
import { banhosParaTomar } from '../shared/diario.js';

test('banhos para tomar: só os da última semana, sem os tomados e os de "não vou tomar"', () => {
  const b = (data, banho) => ({ data, dados: { banho: { ervas: ['Alecrim'], ...banho } } });
  const dias = [b('2026-11-24', {}), b('2026-11-25', {}), b('2026-11-28', { pulado: true }), b('2026-11-29', { feito: true }), b('2026-12-01', {}), b('2026-12-02', {})];
  assert.deepEqual(banhosParaTomar(dias, '2026-12-01').map((x) => x.data), ['2026-12-01', '2026-11-25']);
  assert.deepEqual(normalizarDia({ banho: { ervas: ['Arruda'], pulado: true } }), { banho: { ervas: ['Arruda'], feito: false, origem: 'guia', pulado: true } });
  assert.deepEqual(normalizarDia({ banho: { ervas: ['Arruda'], feito: true, pulado: true } }), { banho: { ervas: ['Arruda'], feito: true, origem: 'guia' } }, 'tomado vale mais que pulado');
});

test('gratidão 21 dias: jornada do último início, estados dos dias e dias seguidos', () => {
  assert.equal(jornadaGratidao([{ data: '2026-11-20', dados: { gratidao: ['a'] } }], '2026-12-01'), null, 'sem início não há jornada');
  const dias = [
    { data: '2026-10-01', dados: { gratidaoInicio: true, gratidao: ['velha'] } },                   // jornada anterior
    { data: '2026-11-25', dados: { gratidaoInicio: true, gratidao: ['a', 'b', 'c'] } },
    { data: '2026-11-26', dados: { gratidao: ['a'] } },
    { data: '2026-11-28', dados: { gratidao: ['x', 'y', 'z'] } },
    { data: '2026-11-29', dados: { gratidao: ['x', '', 'z'] } },
    { data: '2026-11-30', dados: { gratidao: ['q', 'w', 'e'] } },
  ];
  const J = jornadaGratidao(dias, '2026-12-01');
  assert.equal(J.inicio, '2026-11-25');
  assert.equal(J.fim, '2026-12-15');
  assert.equal(J.diaHoje, 7);
  assert.deepEqual(J.dias.slice(0, 8).map((x) => x.estado), ['completo', 'parcial', 'vazio', 'completo', 'parcial', 'completo', 'vazio', 'futuro']);
  assert.deepEqual([J.completos, J.registrados, J.total, J.seguidos], [3, 5, 12, 3], 'hoje em branco: os seguidos contam até ontem');
  assert.equal(jornadaGratidao(dias, '2026-12-16').terminou, true);
});

test('gratidão: guarda a posição dos campos e tira os vazios do fim', () => {
  assert.deepEqual(normalizarDia({ gratidao: [' a ', '', 'c', 'd'], gratidaoInicio: true }), { gratidao: ['a', '', 'c'], gratidaoInicio: true });
  assert.deepEqual(normalizarDia({ gratidao: ['a', ' ', ''], gratidaoInicio: 'sim' }), { gratidao: ['a'] });
  assert.deepEqual(normalizarDia({ gratidao: ['', ''] }), {});
});

import { tirarCarta, TODAS_AS_CARTAS, cartaDe, cartaValida, CARTAS, CARTAS_ORIXA, CARTAS_TITULO } from '../shared/cartas.js';
import { ORIXA_KEYS } from '../shared/amaci.js';
import { normalizarDia as normalizarDiaCarta } from '../shared/diario.js';

test('carta do dia: baralho da linha, Geral sem linha e todas fora da gira', () => {
  assert.match(tirarCarta('caboclo', 0), /^caboclo:/);
  assert.match(tirarCarta('', 0.5), /^geral:/);
  assert.match(tirarCarta('exus-pombagira', 0.5), /^geral:/);   // linha sem baralho próprio
  assert.match(tirarCarta(TODAS_AS_CARTAS, 0), /^preto-velho:/);
  assert.match(tirarCarta(TODAS_AS_CARTAS, 1), /^geral:/);
});

test('carta do dia: os 14 orixás têm cartas próprias, títulos e entram no baralho misturado', () => {
  const textos = new Set();
  for (const k of ORIXA_KEYS) {
    assert.ok(CARTAS[k]?.length >= 4, `faltam cartas para ${k}`);
    assert.ok(CARTAS_ORIXA[k]?.titulo && CARTAS_ORIXA[k]?.trono, `falta título/trono para ${k}`);
    assert.equal(CARTAS_TITULO[k], CARTAS_ORIXA[k].titulo);
    for (const [n, t] of CARTAS[k]) {
      assert.equal(cartaDe(`${k}:${n}`)?.texto, t);
      assert.ok(!textos.has(t), `texto repetido em ${k}:${n}`);
      textos.add(t);
    }
  }
  const sorteadas = new Set(Array.from({ length: 400 }, (_, i) => tirarCarta(TODAS_AS_CARTAS, i / 400).split(':')[0]));
  for (const k of ORIXA_KEYS) assert.ok(sorteadas.has(k), `${k} deve entrar em TODAS_AS_CARTAS`);
});

test('carta do dia: só ids do baralho valem, e nada fica no diário', () => {
  assert.equal(cartaValida('cigano:2'), 'cigano:2');
  assert.equal(cartaValida('cigano:999'), undefined);
  assert.deepEqual(normalizarDiaCarta({ carta: 'cigano:2' }), {});
  assert.equal(cartaDe('cigano:999'), null);
  assert.equal(cartaDe('cigano:2').linha, 'cigano');
});

// ---------- diabetes ----------
import { analiseGlicemia, configDiabetesEm, momentoPelaHora, sugerirMomento, classificarGlicemia, FAIXA_PADRAO, FAIXA_JEJUM } from '../shared/diario.js';

test('diabetes: limpeza do dia (faixas plausíveis, momento pela hora, hipo só com medição abaixo de 70)', () => {
  assert.deepEqual(normalizarDia({
    glicemia: [{ h: '12:40', v: '185', m: 'depoisAlmoco' }, { h: '07:10', v: 62 }, { h: '07:10', v: 62 }, { h: '25:00', v: 100 }, { h: '08:00', v: 700 }, { h: '09:30', v: 110.4, m: 'xx' }],
    remedio: true, insulina: [{ tipo: 'basal', u: '10,5', h: '22:00' }, { tipo: 'rapida', u: 0 }, { tipo: 'mista', u: 4 }],
    hipo: { sintomas: ['tremor', 'x', 'tremor'], fiz: ['suco'], obs: ' tomei suco ' }, peso: '82,46', hba1c: { v: '7,2', data: '2026-11-20' },
    diabetes: { tipo: 'tipo2', insulina: true, alvo: { min: 200, max: 100 }, jejum: { min: 80, max: 140 }, altura: '170' },
  }), {
    glicemia: [{ h: '07:10', v: 62, m: 'jejum' }, { h: '09:30', v: 110, m: 'depoisCafe' }, { h: '12:40', v: 185, m: 'depoisAlmoco' }],
    remedio: true, insulina: [{ tipo: 'basal', u: 10.5, h: '22:00' }], hipo: { sintomas: ['tremor'], fiz: ['suco'], obs: 'tomei suco' },
    peso: 82.5, hba1c: { v: 7.2, data: '2026-11-20' }, diabetes: { tipo: 'tipo2', insulina: true, jejum: { min: 80, max: 140 }, altura: 170 },
  });
  assert.deepEqual(normalizarDia({ glicemia: [{ h: '08:00', v: 100 }], hipo: { sintomas: ['tremor'] } }), { glicemia: [{ h: '08:00', v: 100, m: 'jejum' }] });
  assert.deepEqual(normalizarDia({ remedio: 'sim', peso: 5, hba1c: { v: 40 }, insulina: [{ tipo: 'basal', u: 0.5 }] }), { insulina: [{ tipo: 'basal', u: 0.5 }] });
  // Fronteiras: 20 e 600 valem; 19 e 601 não. Hipo (abaixo de 70): 69 abre, 70 não.
  assert.deepEqual(normalizarDia({ glicemia: [{ h: '01:00', v: 19 }, { h: '02:00', v: 20 }, { h: '03:00', v: 600 }, { h: '04:00', v: 601 }] }).glicemia.map((g) => g.v), [20, 600]);
  assert.deepEqual(normalizarDia({ glicemia: [{ h: '08:00', v: 69 }], hipo: { sintomas: ['suor'] } }).hipo, { sintomas: ['suor'] });
  assert.equal(normalizarDia({ glicemia: [{ h: '08:00', v: 70 }], hipo: { sintomas: ['suor'] } }).hipo, undefined);
  assert.deepEqual(normalizarDia({ hba1c: { v: 6.8, data: '2026-02-30' }, diabetes: { ativo: false } }), { hba1c: { v: 6.8 }, diabetes: { ativo: false } });
});

test('diabetes: momento pela hora e sugestão do depois quando o antes já foi medido', () => {
  assert.deepEqual(['03:00', '06:30', '10:00', '12:00', '13:00', '18:00', '20:00', '23:00'].map(momentoPelaHora),
    ['madrugada', 'jejum', 'depoisCafe', 'antesAlmoco', 'depoisAlmoco', 'antesJantar', 'depoisJantar', 'deitar']);
  assert.equal(sugerirMomento('07:30', [{ m: 'jejum' }]), 'depoisCafe');
  assert.equal(sugerirMomento('11:30', []), 'antesAlmoco');
  assert.equal(sugerirMomento('20:00', [{ m: 'depoisJantar' }]), 'depoisJantar');
});

test('diabetes: configuração vale dali em diante, campo a campo; faixa de jejum antes das refeições', () => {
  const dias = [{ data: '2026-10-01', dados: { diabetes: { tipo: 'tipo2', altura: 165 } } },
    { data: '2026-11-10', dados: { diabetes: { insulina: true, alvo: { min: 70, max: 160 } } } },
    { data: '2026-12-01', dados: { diabetes: { ativo: false } } }];
  assert.equal(configDiabetesEm(dias, '2026-09-30'), null);
  assert.deepEqual(configDiabetesEm(dias, '2026-10-15'),
    { ativo: true, tipo: 'tipo2', insulina: false, alvo: FAIXA_PADRAO, jejum: FAIXA_JEJUM, altura: 165, desde: '2026-10-01' });
  assert.deepEqual(configDiabetesEm(dias, '2026-11-20').alvo, { min: 70, max: 160 });
  assert.equal(configDiabetesEm(dias, '2026-11-20').insulina, true);
  assert.equal(configDiabetesEm(dias, '2026-12-02').ativo, false);
  // Altura apagada: grava 0 e daí em diante fica sem altura.
  const apagada = [...dias, { data: '2026-12-03', dados: normalizarDia({ diabetes: { altura: 0 } }) }];
  assert.equal(configDiabetesEm(apagada, '2026-12-02').altura, 165);
  assert.equal(configDiabetesEm(apagada, '2026-12-04').altura, null);
  assert.deepEqual([classificarGlicemia(65, 'depoisAlmoco'), classificarGlicemia(75, 'jejum'), classificarGlicemia(140, 'antesJantar'), classificarGlicemia(140, 'depoisAlmoco')],
    ['hipo', 'baixa', 'alta', 'alvo']);
});

const diaMaisG = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
// 20 dias (17/11 a 06/12) com jejum 120 e depois do almoço 160.
const base = (n = 20) => Array.from({ length: n }, (_, i) => ({ data: diaMaisG('2026-12-06', i - n + 1),
  dados: { glicemia: [{ h: '07:00', v: 120, m: 'jejum' }, { h: '13:30', v: 160, m: 'depoisAlmoco' }] } }));

test('diabetes: médias de 7/14/30 dias, % na faixa, por momento e HbA1c estimada (só com 14 dias)', () => {
  const A = analiseGlicemia(base(), '2026-12-06');
  assert.deepEqual(A.periodos.map((p) => [p.dias, p.n, p.diasCom, p.media, p.noAlvo, p.abaixo, p.acima]),
    [[7, 14, 7, 140, 100, 0, 0], [14, 28, 14, 140, 100, 0, 0], [30, 40, 20, 140, 100, 0, 0]]);
  assert.deepEqual(A.porMomento, [{ m: 'jejum', nome: 'Jejum', n: 20, media: 120, noAlvo: 100 }, { m: 'depoisAlmoco', nome: 'Depois do almoço', n: 20, media: 160, noAlvo: 100 }]);
  assert.deepEqual(A.hba1cEstimada, { v: 6.5, media: 140, dias: 20, estimativa: true });   // (140 + 46,7) / 28,7
  assert.deepEqual([A.config, A.avisos, A.hipos], [null, [], { semana: 0, mes: 0 }]);
  assert.equal(analiseGlicemia(base(13), '2026-12-06').hba1cEstimada, null, 'com 13 dias ainda não estima');
  // A faixa de cada medição é a que valia no dia: com o alvo até 150 a partir de 01/12, os 160 desses dias ficam acima.
  const B = analiseGlicemia(base().map((x) => (x.data === '2026-12-01' ? { ...x, dados: { ...x.dados, diabetes: { alvo: { min: 70, max: 150 } } } } : x)), '2026-12-06');
  assert.deepEqual(B.periodos.map((p) => [p.dias, p.noAlvo, p.acima]), [[7, 57, 43], [14, 79, 21], [30, 85, 15]]);
});

test('diabetes: avisos de padrão (jejum alto seguido, hipos na semana, abaixo de 54, muito alta)', () => {
  const dias = base().map((x) => {
    const g = x.dados.glicemia.map((m) => (m.m === 'jejum' && x.data >= '2026-12-04' ? { ...m, v: 150 } : m));
    if (x.data === '2026-12-03') g.push({ h: '15:00', v: 60, m: 'depoisAlmoco' }, { h: '15:20', v: 65, m: 'depoisAlmoco' });   // um episódio só
    if (x.data === '2026-12-05') g.unshift({ h: '03:00', v: 50, m: 'madrugada' });
    if (x.data === '2026-12-02' || x.data === '2026-12-06') g.push({ h: '21:00', v: 280, m: 'depoisJantar' });
    return { data: x.data, dados: { glicemia: g } };
  });
  const A = analiseGlicemia(dias, '2026-12-06');
  assert.deepEqual(A.hipos, { semana: 2, mes: 2 });
  assert.deepEqual(A.avisos.map((a) => a.k), ['jejum', 'hipos', 'hipoGrave', 'alta']);
  assert.match(A.avisos[0].texto, /em 3 dias seguidos/);
  assert.ok(A.avisos.every((a) => a.texto.endsWith('Vale conversar com seu médico.')));
  // Um jejum normal no meio quebra a sequência.
  const quebra = dias.map((x) => (x.data === '2026-12-05' ? { ...x, dados: { glicemia: x.dados.glicemia.map((m) => (m.m === 'jejum' ? { ...m, v: 100 } : m)) } } : x));
  assert.equal(analiseGlicemia(quebra, '2026-12-06').avisos.some((a) => a.k === 'jejum'), false);
});

test('diabetes: exames de HbA1c, remédio na semana e peso (tendência e IMC com a altura)', () => {
  const dias = [
    { data: '2026-08-10', dados: { hba1c: { v: 7.8, data: '2026-08-05' } } }, { data: '2026-11-20', dados: { hba1c: { v: 7.1 } } },
    { data: '2026-10-01', dados: { diabetes: { altura: 170 } } },
    { data: '2026-10-20', dados: { peso: 85 } }, { data: '2026-11-10', dados: { peso: 84 } }, { data: '2026-11-25', dados: { peso: 83.6 } },
    { data: '2026-12-06', dados: { peso: 82.9, remedio: true } }, { data: '2026-12-01', dados: { remedio: true } }, { data: '2026-11-28', dados: { remedio: true } },
  ];
  const A = analiseGlicemia(dias, '2026-12-06');
  assert.deepEqual(A.exames, [{ data: '2026-11-20', v: 7.1 }, { data: '2026-08-05', v: 7.8 }]);
  assert.equal(A.remedioSemana, 2);
  assert.deepEqual([A.peso.atual, A.peso.ref, A.peso.variacao, A.peso.tendencia, A.peso.imc], [82.9, { data: '2026-10-20', v: 85 }, -2.1, 'descendo', 28.7]);
  const pouco = analiseGlicemia([{ data: '2026-12-03', dados: { peso: 80 } }, { data: '2026-12-06', dados: { peso: 80.2 } }], '2026-12-06').peso;
  assert.deepEqual([pouco.ref, pouco.tendencia, pouco.imc], [null, null, null], 'sem 7 dias de registro, sem tendência; sem altura, sem IMC');
});
