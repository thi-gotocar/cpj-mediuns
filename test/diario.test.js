// Testes das contas do Diário (sem banco): os painéis de Seu acompanhamento.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { textoDias, proximosDias, usoRemedios, periodoDoMes, jejuns, textoJejum, resumoRefeicoes, aguaDoDia, textoMl, acompanhamento, energiaDoDia, MIN_COMPARAR, jornadaGratidao } from '../shared/diario.js';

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
  assert.deepEqual([A.peso.atual, A.peso.ref, A.peso.variacao, A.peso.tendencia, A.peso.imc], [82.9, { data: '2026-10-20', v: 85 }, -2.1, 'descendo', 28.7]);
  const pouco = analiseGlicemia([{ data: '2026-12-03', dados: { peso: 80 } }, { data: '2026-12-06', dados: { peso: 80.2 } }], '2026-12-06').peso;
  assert.deepEqual([pouco.ref, pouco.tendencia, pouco.imc], [null, null, null], 'sem 7 dias de registro, sem tendência; sem altura, sem IMC');
});

// ---------- remédios e refeições (sub-aba Saúde) ----------
import { dosesParaLembrar, horasDoIntervalo, intervaloDasHoras, medicacaoEm, dosesDoDia, resumoDoses, refeicoesComGlicemia, alimentosFrequentes, alimentosComGlicemia } from '../shared/diario.js';

test('saúde: lista de remédios, doses tomadas e refeições só com o que vale', () => {
  assert.deepEqual(normalizarDia({
    medicacao: [{ id: 'a1', nome: '  Metformina  XR ', dose: '500 mg', horas: ['20:00', '08:00', '08:00', '25:00'], extra: 1 }, { id: 'a1', nome: 'Repetido' }, { id: 'B!', nome: 'Id ruim' }, { id: 'c3' }, { id: 'd4', nome: 'Dipirona' }],
    tomados: [{ id: 'a1', nome: 'Metformina XR', p: '08:00', h: '08:12' }, { id: 'a1', nome: 'Metformina XR', p: '08:00', h: '09:00' }, { id: 'd4', nome: 'Dipirona', h: '07:00' }, { id: 'd4', nome: 'Dipirona' }],
    refeicoes: [{ t: 'almoco', h: '12:30', itens: ['Arroz', 'arroz', ' Feijão '] }, { t: 'extra', h: '15:00', itens: [] }, { t: 'cafe', h: '07:30' }, { t: 'brunch', h: '10:00' }, { t: 'extra', h: '16:00', itens: ['Bolo'] }],
  }), {
    medicacao: [{ id: 'a1', nome: 'Metformina XR', dose: '500 mg', horas: ['08:00', '20:00'] }, { id: 'd4', nome: 'Dipirona' }],
    tomados: [{ id: 'd4', nome: 'Dipirona', h: '07:00' }, { id: 'a1', nome: 'Metformina XR', p: '08:00', h: '08:12' }],
    refeicoes: [{ t: 'cafe', h: '07:30' }, { t: 'almoco', h: '12:30', itens: ['Arroz', 'Feijão'] }, { t: 'extra', h: '16:00', itens: ['Bolo'] }],
  });
  assert.deepEqual(normalizarDia({ medicacao: [] }), { medicacao: [] }, 'lista vazia: parou com todos');
  assert.deepEqual(normalizarDia({ medicacao: [{ nome: 'sem id' }], tomados: 'x', refeicoes: {} }), {}, 'só itens inválidos não apaga a lista que valia');
  assert.deepEqual(normalizarDia(normalizarDia({ medicacao: [{ id: 'a', nome: 'X' }] })), { medicacao: [{ id: 'a', nome: 'X' }] });
});

test('saúde: a lista vale dali em diante e as doses do dia têm estado', () => {
  const met = { id: 'm', nome: 'Metformina', dose: '500 mg', horas: ['08:00', '20:00'] };
  const dias = [
    { data: '2026-12-05', dados: { medicacao: [] } },
    { data: '2026-12-01', dados: { medicacao: [met], tomados: [{ id: 'm', nome: 'Metformina', dose: '500 mg', p: '08:00', h: '08:05' }] } },
    { data: '2026-12-03', dados: { medicacao: [{ ...met, dose: '850 mg' }] } },
  ];
  assert.deepEqual(medicacaoEm(dias, '2026-11-30'), []);
  assert.equal(medicacaoEm(dias, '2026-12-02')[0].dose, '500 mg');
  assert.equal(medicacaoEm(dias, '2026-12-04')[0].dose, '850 mg');
  assert.deepEqual(medicacaoEm(dias, '2026-12-06'), []);
  const est = (data, hj, agora) => dosesDoDia(dias, data, hj, agora).map((x) => [x.p, x.estado]);
  assert.deepEqual(est('2026-12-01', '2026-12-01', '20:30'), [['08:00', 'tomado'], ['20:00', 'pendente']]);
  assert.deepEqual(est('2026-12-01', '2026-12-01', '21:01'), [['08:00', 'tomado'], ['20:00', 'atrasado']]);
  assert.deepEqual(est('2026-12-02', '2026-12-04', '10:00'), [['08:00', 'semRegistro'], ['20:00', 'semRegistro']]);
  // Tirou da lista no mesmo dia em que tomou: a dose tomada continua.
  const saiu = [{ data: '2026-12-01', dados: { medicacao: [], tomados: dias[1].dados.tomados } }];
  assert.deepEqual(dosesDoDia(saiu, '2026-12-01', '2026-12-01', '10:00').map((x) => [x.nome, x.dose, x.estado]), [['Metformina', '500 mg', 'tomado']]);
  // Cadastrado em 01/12: conta de 02 a 04 (6 previstas); hoje (05) não entra nas previstas, só nas avulsas.
  const comMais = [...dias, { data: '2026-12-02', dados: { tomados: [{ id: 'm', nome: 'Metformina', p: '20:00', h: '20:10' }, { id: 'd', nome: 'Dipirona', h: '15:00' }] } }];
  comMais[0] = { data: '2026-12-05', dados: { medicacao: [], tomados: [{ id: 'd', nome: 'Dipirona', h: '09:00' }] } };
  assert.deepEqual(resumoDoses(comMais, '2026-12-05', 7), { previstas: 6, tomadas: 1, remedios: [
    { previstas: 0, tomadas: 0, avulsas: 2, faltas: [], id: 'd', nome: 'Dipirona' },
    { previstas: 6, tomadas: 1, avulsas: 0, id: 'm', nome: 'Metformina', dose: '850 mg',
      faltas: [['02', '08:00'], ['03', '08:00'], ['03', '20:00'], ['04', '08:00'], ['04', '20:00']].map(([d, p]) => ({ data: '2026-12-' + d, p })) }] });
  assert.deepEqual(resumoDoses([], '2026-12-05', 7), { previstas: 0, tomadas: 0, remedios: [] });
});

test('saúde: glicemia antes e depois da refeição, sem outra comida no meio', () => {
  const G = (h, v) => ({ h, v, m: 'jejum' });
  const [a] = refeicoesComGlicemia({ glicemia: [G('10:00', 90), G('12:10', 110), G('13:35', 190), G('14:20', 170)], refeicoes: [{ t: 'almoco', h: '12:30', itens: ['Arroz'] }] });
  assert.deepEqual([a.antes.v, a.depois.v, a.variacao], [110, 170, 60], 'a de depois é a mais perto de 2 h');
  const [b, c] = refeicoesComGlicemia({ glicemia: [G('14:30', 200)], refeicoes: [{ t: 'almoco', h: '12:30' }, { t: 'extra', h: '13:20', itens: ['Bolo'] }] });
  assert.deepEqual([b.depois, b.variacao, c.depois.v], [null, null, 200], 'a medição é do que foi comido por último');
  assert.deepEqual(refeicoesComGlicemia({}), []);
});

test('saúde: alimentos mais anotados e a glicemia de depois (só com 5 medições)', () => {
  const dia = (n, itens, v) => ({ data: `2026-12-0${n}`, dados: { refeicoes: [{ t: 'almoco', h: '12:00', itens }], glicemia: [{ h: '14:00', v, m: 'depoisAlmoco' }] } });
  const dias = [dia(1, ['Arroz'], 200), dia(2, ['arroz', 'Salada'], 170), dia(3, ['Arroz'], 190), dia(4, ['Arroz'], 150), { data: '2026-10-01', dados: { refeicoes: [{ t: 'extra', h: '15:00', itens: ['Bolo'] }] } }];
  assert.deepEqual(alimentosFrequentes(dias, '2026-12-06'), [{ nome: 'Arroz', n: 4 }, { nome: 'Salada', n: 1 }]);
  assert.deepEqual(alimentosComGlicemia(dias, '2026-12-06'), [], 'com 4 medições ainda não mostra');
  assert.deepEqual(alimentosComGlicemia([...dias, dia(5, ['Arroz'], 190)], '2026-12-06'), [{ nome: 'Arroz', n: 5, media: 180, acima: 60 }]);
});

import { dosePrevistaPerto, refeicaoPelaHora, ultimaRefeicao } from '../shared/diario.js';

test('saúde: a dose cumpre o horário mais perto; refeição pela hora e a última para repetir', () => {
  const dias = [{ data: '2026-12-01', dados: { medicacao: [{ id: 'm', nome: 'X', horas: ['08:00', '12:00', '20:00'] }, { id: 's', nome: 'Y' }], tomados: [{ id: 'm', nome: 'X', p: '08:00', h: '08:00' }],
    refeicoes: [{ t: 'almoco', h: '12:00', itens: ['Arroz'] }, { t: 'jantar', h: '20:00' }] } }];
  const p = (id, h) => dosePrevistaPerto(dias, '2026-12-01', id, h);
  assert.deepEqual([p('m', '09:30'), p('m', '08:10'), p('m', '19:00'), p('m', '16:01'), p('s', '08:00')], ['12:00', undefined, '20:00', undefined, undefined]);
  assert.deepEqual(['03:00', '08:00', '11:00', '12:30', '16:00', '19:00', '23:00'].map((h) => refeicaoPelaHora(h)), ['ceia', 'cafe', 'lanche', 'almoco', 'lanche', 'jantar', 'ceia']);
  assert.equal(refeicaoPelaHora('13:30', [{ t: 'almoco', h: '12:00' }]), 'lanche');
  assert.deepEqual(ultimaRefeicao(dias, '2026-12-02', 'almoco'), { data: '2026-12-01', t: 'almoco', h: '12:00', itens: ['Arroz'] });
  assert.deepEqual([ultimaRefeicao(dias, '2026-12-01', 'almoco'), ultimaRefeicao(dias, '2026-12-02', 'jantar')], [null, null]);
});

import { resumoDoses as resumo, semRegistro } from '../shared/diario.js';

test('saúde: troca de horário não conta como dose perdida; nome e dose de hoje; 30 dias exatos', () => {
  const m = (dose, horas) => [{ id: 'm', nome: 'X', ...(dose ? { dose } : {}), horas }];
  const dias = [
    { data: '2026-11-01', dados: { medicacao: m('5 mg', ['08:00']) } },
    { data: '2026-12-02', dados: { tomados: [{ id: 'm', nome: 'X', dose: '5 mg', p: '08:00', h: '08:00' }] } },
    { data: '2026-12-03', dados: { medicacao: m('5 mg', ['09:00']), tomados: [{ id: 'm', nome: 'X', dose: '5 mg', p: '08:00', h: '08:00' }] } },
    { data: '2026-12-01', dados: { tomados: [{ id: 'm', nome: 'X', dose: '5 mg', h: '10:00' }] } },
    { data: '2026-12-05', dados: { medicacao: m('', ['09:00']) } },
  ];
  // Previstas: 01, 02 e 04 (03 é o dia da troca); a avulsa do dia 01 fica fora dos 4 dias até hoje (02 a 05).
  assert.deepEqual(resumo(dias, '2026-12-05', 4), { previstas: 3, tomadas: 1, remedios: [{ id: 'm', nome: 'X', previstas: 3, tomadas: 1, avulsas: 0,
    faltas: [{ data: '2026-12-01', p: '08:00' }, { data: '2026-12-04', p: '09:00' }] }] });
  assert.equal(resumo(dias, '2026-12-05', 5).remedios[0].avulsas, 1);
});

test('saúde: corrigir acha o registro em qualquer ordem de campos e tira só um', () => {
  const L = [{ h: '08:00', t: 'cafe', itens: ['Pão'] }, { h: '08:00', t: 'cafe', itens: ['Pão'] }];
  assert.equal(semRegistro(L, { t: 'cafe', h: '08:00', itens: ['Pão'] }).length, 1);
  assert.equal(semRegistro(L, null).length, 2);
  assert.deepEqual(semRegistro(undefined, null), []);
});

import { lerPressao, analisePressao, classificarPressao, normalizarDia as normalizar } from '../shared/diario.js';

test('saúde: pressão digitada de vários jeitos, limpeza do dia e situação', () => {
  const p = (a, b) => { const r = lerPressao(a, b); return r && `${r.s}/${r.d}`; };
  assert.deepEqual([p('120', '80'), p('12', '8'), p('12,5', '8,5'), p('12/8'), p('13 por 9'), p('140x90', ''), p('18', '11')], ['120/80', '120/80', '125/85', '120/80', '130/90', '140/90', '180/110']);
  assert.deepEqual([p('80', '120'), p('', '80'), p('120', ''), p('abc', '8'), p('400', '80')], [null, null, null, null, null]);
  assert.deepEqual(normalizar({ pressao: [{ h: '20:00', s: 130, d: 85, b: 999 }, { h: '08:00', s: 120, d: 80, b: 70, x: 1 }, { h: '08:00', s: 120, d: 80 }, { h: '9', s: 120, d: 80 }], metaPressao: { s: 140, d: 90 } }),
    { pressao: [{ h: '08:00', s: 120, d: 80, b: 70 }, { h: '20:00', s: 130, d: 85 }], metaPressao: { s: 140, d: 90 } });
  const c = (s, d) => classificarPressao({ s, d }, { s: 130, d: 80 });
  assert.deepEqual([c(129, 79), c(130, 70), c(120, 80), c(180, 70), c(150, 110)], ['alvo', 'alta', 'alta', 'grave', 'grave']);
});

test('saúde: médias da pressão por período e por turno, com a meta de hoje', () => {
  const A = analisePressao([
    { data: '2026-12-10', dados: { metaPressao: { s: 140, d: 90 }, pressao: [{ h: '02:00', s: 134, d: 84 }] } },
    { data: '2026-12-01', dados: { pressao: [{ h: '08:00', s: 134, d: 84, b: 70 }] } },
    { data: '2026-11-10', dados: { pressao: [{ h: '08:00', s: 200, d: 100 }] } },
  ], '2026-12-10');
  assert.deepEqual([A.total, A.meta, A.medicoes.length], [3, { s: 140, d: 90 }, 2]);
  assert.deepEqual(A.periodos, [{ dias: 7, n: 1, diasCom: 1, s: 134, d: 84, b: null, noAlvo: 100 }, { dias: 30, n: 2, diasCom: 2, s: 134, d: 84, b: 70, noAlvo: 100 }]);
  assert.deepEqual(A.turnos.map((t) => [t.k, t.n]), [['manha', 1], ['noite', 1]]);
  assert.equal(analisePressao([], '2026-12-10').periodos[0].s, null);
});

import { lerCalorias, lerProteina, totaisRefeicoes, mediaRefeicoes, normalizarDia as limparDia } from '../shared/diario.js';

test('saúde: detalhe da refeição (quantidade na ordem dos itens, proteína e calorias), totais e média', () => {
  const r = (x) => limparDia({ refeicoes: [{ t: 'almoco', h: '12:00', ...x }] }).refeicoes[0];
  assert.deepEqual(r({ itens: ['Arroz', 'arroz', '', 'Ovo'], qtd: ['100 g', 'x', 'y', ' 2  un '], prot: '32,55', kcal: 450.4 }), { t: 'almoco', h: '12:00', itens: ['Arroz', 'Ovo'], qtd: ['100 g', '2 un'], prot: 32.6, kcal: 450 });
  assert.deepEqual(r({ itens: ['Ovo'], qtd: 'abc', prot: -1, kcal: 99999 }).kcal, undefined);
  assert.deepEqual(r({ itens: ['Ovo'], qtd: [''] }), { t: 'almoco', h: '12:00', itens: ['Ovo'] });
  assert.deepEqual([lerCalorias('1.450'), lerCalorias('0'), lerCalorias('abc'), lerCalorias('9000'), lerProteina('32,5'), lerProteina('')], [1450, 0, null, null, 32.5, null]);
  const dia = [{ prot: 0.1, kcal: 400 }, { prot: 0.2 }, {}];
  assert.deepEqual(totaisRefeicoes(dia), { n: 3, prot: { soma: 0.3, n: 2 }, kcal: { soma: 400, n: 1 } });
  const dias = [['2026-12-02', 900], ['2026-12-03', 100], ['2026-12-09', 300], ['2026-12-10', 5000]].map(([data, kcal]) => ({ data, dados: { refeicoes: [{ kcal }] } }));
  assert.deepEqual(mediaRefeicoes(dias, '2026-12-10'), { prot: { media: null, dias: 0 }, kcal: { media: 200, dias: 2 } });
});

test('remédio de N em N horas: horários a partir da primeira dose', () => {
  assert.deepEqual(horasDoIntervalo('06:00', 8), ['06:00', '14:00', '22:00']);
  assert.deepEqual(horasDoIntervalo('10:30', 8), ['02:30', '10:30', '18:30'], 'dá a volta na meia-noite');
  assert.deepEqual(horasDoIntervalo('20:00', 12), ['08:00', '20:00']);
  assert.equal(horasDoIntervalo('08:00', 4).length, 6);
  assert.deepEqual([horasDoIntervalo('', 8), horasDoIntervalo('08:00', 5)], [[], []]);
  assert.deepEqual([['02:30', '10:30', '18:30'], ['08:00', '20:00'], ['08:00', '12:00'], ['08:00'], [], undefined].map(intervaloDasHoras), [8, 12, null, null, null, null]);
});

test('lembrete do Diário: só a dose que já chegou e não foi marcada', () => {
  const med = { id: 'a', nome: 'Antibiótico', horas: ['06:00', '14:00', '22:00'] };
  const lembra = (dias, agora) => dosesParaLembrar(dias, '2026-12-10', agora).map((x) => `${x.p} ${x.estado}`);
  const antigo = [{ data: '2026-12-01', dados: { medicacao: [med] } }];
  assert.deepEqual(lembra(antigo, '05:59'), []);
  assert.deepEqual(lembra(antigo, '14:00'), ['06:00 atrasado', '14:00 pendente']);
  assert.deepEqual(lembra([...antigo, { data: '2026-12-10', dados: { tomados: [{ id: 'a', nome: 'Antibiótico', p: '06:00', h: '06:10' }] } }], '14:30'), ['14:00 pendente']);
  assert.deepEqual(lembra([{ data: '2026-12-10', dados: { medicacao: [med] } }], '14:30'), ['14:00 pendente'], 'cadastrado hoje: a das 6h não cobra');
  assert.deepEqual(lembra([...antigo, { data: '2026-12-05', dados: { medicacao: [] } }], '23:00'), []);
});

test('remédio com prazo: só tem dose do início ao último dia', () => {
  const med = { id: 'a', nome: 'Amoxicilina', horas: ['08:00'], ini: '2026-12-05', fim: '2026-12-07' };
  const dias = [{ data: '2026-12-01', dados: normalizarDia({ medicacao: [med] }) }];
  assert.deepEqual(dias[0].dados.medicacao, [med]);
  assert.deepEqual(['04', '05', '07', '08'].map((d) => dosesDoDia(dias, `2026-12-${d}`, '2026-12-20', '10:00').length), [0, 1, 1, 0]);
  assert.equal(medicacaoEm(dias, '2026-12-08').length, 1, 'continua na lista');
  assert.deepEqual([dosesParaLembrar(dias, '2026-12-07', '09:00').length, dosesParaLembrar(dias, '2026-12-08', '09:00').length], [1, 0]);
  assert.equal(resumoDoses(dias, '2026-12-20', 30).previstas, 3);
  const limpa = (x) => normalizarDia({ medicacao: [{ id: 'a', nome: 'X', ...x }] }).medicacao[0];
  assert.deepEqual(limpa({ ini: '2026-12-05', fim: '2026-12-01' }), { id: 'a', nome: 'X', ini: '2026-12-05' });
  assert.deepEqual(limpa({ ini: '2026-99-99', fim: 'x' }), { id: 'a', nome: 'X' });
  assert.deepEqual(limpa({ fim: '2026-12-01' }), { id: 'a', nome: 'X', fim: '2026-12-01' });
});

test('água: registros com hora e ml opcional; o "sim" dos dias antigos entra no total', () => {
  const d = normalizarDia({ aguas: [{ h: '14:00', ml: '300' }, { h: '08:00' }, { h: '08:00', ml: '1,5' }, { h: '25:00', ml: 200 }, null] });
  assert.deepEqual(d, { aguas: [{ h: '08:00' }, { h: '08:00' }, { h: '14:00', ml: 300 }] });
  assert.deepEqual(aguaDoDia(d), { n: 3, ml: 300 });
  assert.deepEqual(aguaDoDia({ habitos: { agua: true, litros: 1.5 }, aguas: [{ h: '08:00', ml: 200 }] }), { n: 2, ml: 1700 });
  assert.deepEqual(aguaDoDia({}), { n: 0, ml: 0 });
  assert.deepEqual([textoMl(300), textoMl(1000), textoMl(1700)], ['300 ml', '1 L', '1,7 L']);
  const r = acompanhamento([{ data: '2026-11-10', dados: { antes: { energia: 4 }, aguas: [{ h: '08:00' }] } }], opcoes());
  assert.equal(r.cuidados.find((c) => c.k === 'agua').nCom, 1);
});

test('refeições: classificação da pessoa e dias com café, almoço e jantar', () => {
  const um = (saud) => normalizarDia({ refeicoes: [{ t: 'almoco', h: '12:00', saud }] }).refeicoes[0].saud;
  assert.deepEqual([um(true), um(false), um('sim'), um(null)], [true, false, undefined, undefined]);
  assert.deepEqual(normalizarDia({ refeicoes: [{ t: 'cafe', h: '08:00', saud: true }] }), { refeicoes: [{ t: 'cafe', h: '08:00' }] }, 'só almoço e jantar');
  const dia = (data, ...R) => ({ data, dados: { refeicoes: R.map(([t, saud]) => ({ t, h: '12:00', ...(saud === undefined ? {} : { saud }) })) } });
  const r = resumoRefeicoes([dia('2026-11-20', ['cafe', true]), dia('2026-12-18', ['cafe', true], ['almoco', false], ['almoco']), dia('2026-12-19', ['almoco', true]),
    { data: '2026-12-17', dados: {} }, dia('2026-12-20', ['cafe', false])], '2026-12-20', 30);
  assert.deepEqual([r.dias, r.principais.map((x) => x.n)], [2, [1, 2, 0]], 'hoje, dia vazio e fora do período não contam');
  assert.deepEqual(r.classif, { sim: 1, total: 2 });
  assert.deepEqual(r.porTipo, [{ nome: 'Almoço', sim: 1, total: 2 }]);
});

test('não comi: só as principais, sem repetir, e a refeição anotada vale mais', () => {
  assert.deepEqual(normalizarDia({ puladas: ['jantar', 'cafe', 'cafe', 'lanche', 1] }), { puladas: ['cafe', 'jantar'] });
  assert.deepEqual(normalizarDia({ puladas: ['cafe'], refeicoes: [{ t: 'cafe', h: '08:00' }] }), { refeicoes: [{ t: 'cafe', h: '08:00' }] });
  assert.deepEqual(normalizarDia({ puladas: 'cafe' }), {});
  const r = resumoRefeicoes([{ data: '2026-12-18', dados: { puladas: ['cafe'] } }, { data: '2026-12-19', dados: { puladas: ['cafe'], refeicoes: [{ t: 'almoco', h: '12:00' }] } },
    { data: '2026-12-20', dados: { puladas: ['almoco'] } }], '2026-12-20');
  assert.deepEqual([r.dias, r.principais.map((x) => [x.n, x.nao, x.sem])], [2, [[0, 2, []], [1, 0, ['2026-12-18']], [0, 0, ['2026-12-19', '2026-12-18']]]]);
});

test('jejum da noite: só com jantar e café anotados (ou "não comi"); a madrugada é da noite', () => {
  const dia = (data, R, puladas) => ({ data, dados: { refeicoes: R.map(([t, h]) => ({ t, h })), ...(puladas ? { puladas } : {}) } });
  const dias = [dia('2026-12-14', [['almoco', '12:00'], ['jantar', '20:00']]), dia('2026-12-15', [['cafe', '07:30'], ['jantar', '19:00']]),
    dia('2026-12-16', [['ceia', '00:30'], ['cafe', '08:30'], ['almoco', '12:00']]), dia('2026-12-17', [['cafe', '08:00'], ['lanche', '16:00']], ['jantar']),
    dia('2026-12-18', [['almoco', '12:00'], ['jantar', '20:00']], ['cafe']), dia('2026-12-19', [['almoco', '12:00']])];
  assert.deepEqual(jejuns(dias, '2026-12-20').map((x) => [x.data, x.de, x.ate, x.min]), [
    ['2026-12-18', '16:00', '12:00', 1200], ['2026-12-16', '00:30', '08:30', 480], ['2026-12-15', '20:00', '07:30', 690]]);
  assert.deepEqual([textoJejum(690), textoJejum(485), textoJejum(720)], ['11h30', '8h05', '12h']);
  assert.deepEqual(jejuns(null, '2026-12-20'), []);
});

test('refeições por mês: o fechado conta inteiro, sem o dia 1 do seguinte; o aberto vai até ontem', () => {
  const dia = (data, kcal) => ({ data, dados: { refeicoes: [{ t: 'cafe', h: '08:00', itens: ['Pão'] }, { t: 'jantar', h: '20:00', saud: true, kcal }] } });
  const dias = ['2026-11-30', '2026-12-01', '2026-12-31', '2027-01-01', '2027-01-02'].map((d, i) => dia(d, 100 * (i + 1)));
  const ver = (mes) => { const P = periodoDoMes(dias, mes, '2027-01-02'), A = [P.dias, P.hoje]; return [P.aberto, resumoRefeicoes(...A, P.n).dias, resumoRefeicoes(...A, P.n).classif.total,
    alimentosFrequentes(...A, 8, P.n)[0].n, mediaRefeicoes(...A, P.n - 1).kcal, jejuns(...A, P.n).map((x) => x.data)]; };
  assert.deepEqual(ver('2026-12'), [false, 2, 2, 2, { media: 250, dias: 2 }, ['2026-12-01']], 'o jejum do dia 1 usa o jantar do mês anterior');
  assert.deepEqual(ver('2027-01'), [true, 1, 2, 2, { media: 400, dias: 1 }, ['2027-01-02', '2027-01-01']]);
});

test('uso dos remédios por mês: dias, doses e última vez, com o horário que ficou sem marcar', () => {
  const med = { id: 'a', nome: 'X', horas: ['08:00', '20:00'] }, dose = (p) => ({ id: 'a', nome: 'X', p, h: p }), avulsa = { id: 'b', nome: 'Dor', h: '15:00' };
  const dias = [{ data: '2026-11-29', dados: { medicacao: [med] } }, { data: '2026-12-01', dados: { tomados: [dose('08:00'), avulsa] } }, { data: '2026-12-31', dados: { tomados: [dose('08:00'), dose('20:00')] } },
    { data: '2027-01-02', dados: { tomados: [dose('08:00')] } }];
  const [dor, x] = usoRemedios(dias, '2026-12', '2027-01-02');
  assert.deepEqual(dor, { id: 'b', nome: 'Dor', doses: 1, usos: 1, ultima: '2026-12-01', dias: [{ data: '2026-12-01', horas: ['15:00'], faltas: [] }] });
  assert.deepEqual([x.doses, x.usos, x.ultima, x.dias.length], [3, 2, '2026-12-31', 31]);
  assert.deepEqual([x.dias[0], x.dias[30]], [{ data: '2026-12-31', horas: ['08:00', '20:00'], faltas: [] }, { data: '2026-12-01', horas: ['08:00'], faltas: ['20:00'] }]);
  const [jan] = usoRemedios(dias, '2027-01', '2027-01-02');
  assert.deepEqual([jan.usos, jan.dias], [1, [{ data: '2027-01-02', horas: ['08:00'], faltas: [] }, { data: '2027-01-01', horas: [], faltas: ['08:00', '20:00'] }]], 'hoje conta o que tomou, sem cobrar o resto');
});

test('remédio: quais dias (semana, a cada N dias e só quando precisar)', () => {
  const limpa = (x) => normalizarDia({ medicacao: [{ id: 'a', nome: 'X', horas: ['08:00'], ...x }] }).medicacao[0];
  assert.deepEqual(limpa({ sem: [5, 1, 1, 9, 'x'] }).sem, [1, 5]);
  assert.equal(limpa({ sem: [0, 1, 2, 3, 4, 5, 6] }).sem, undefined, 'os sete dias são todo dia');
  assert.equal(limpa({ cada: 3, ini: '2026-12-01' }).cada, 3);
  assert.deepEqual([limpa({ cada: 3 }).cada, limpa({ cada: 1, ini: '2026-12-01' }).cada, limpa({ cada: 91, ini: '2026-12-01' }).cada], [undefined, undefined, undefined]);
  assert.deepEqual(limpa({ horas: [], sem: [1], cada: 2, ini: '2026-12-01' }), { id: 'a', nome: 'X', ini: '2026-12-01' }, 'sem horário não tem dia');

  // 01/12/2026 é terça. Seg e sex: 04, 07, 11. A cada 3 dias desde 01: 04, 07, 10.
  const dias = [{ data: '2026-12-01', dados: { medicacao: [{ id: 's', nome: 'S', horas: ['08:00'], sem: [1, 5] }, { id: 'c', nome: 'C', horas: ['09:00'], cada: 3, ini: '2026-12-01' }, { id: 'p', nome: 'P' }] } },
    { data: '2026-12-05', dados: { tomados: [{ id: 's', nome: 'S', h: '08:00' }] } }];
  const doDia = (data) => dosesDoDia(dias, data, '2026-12-11', '12:00').filter((x) => x.p).map((x) => x.id).join('');
  assert.deepEqual(['2026-12-01', '2026-12-04', '2026-12-05', '2026-12-10', '2026-12-11'].map(doDia), ['c', 'sc', '', 'c', 's']);
  assert.equal(dosePrevistaPerto(dias, '2026-12-05', 's', '08:00'), undefined, 'fora do dia, é avulsa');
  assert.equal(dosePrevistaPerto(dias, '2026-12-04', 's', '08:10'), '08:00');
  assert.deepEqual(dosesParaLembrar(dias, '2026-12-11', '12:00').map((x) => x.id), ['s']);
  assert.deepEqual(dosesParaLembrar(dias, '2026-12-09', '12:00'), []);
  assert.deepEqual(resumoDoses(dias, '2026-12-11', 30).remedios.map((r) => [r.id, r.previstas, r.avulsas]), [['c', 3, 0], ['s', 2, 1]]);
  const lista = dias[0].dados.medicacao;
  assert.deepEqual(lista.map(textoDias), ['seg e sex', 'a cada 3 dias', '']);
  assert.equal(textoDias({ cada: 2 }), 'dia sim, dia não');
  assert.deepEqual(proximosDias(lista[1], '2026-12-31'), ['2026-12-31', '2027-01-03', '2027-01-06']);
  assert.deepEqual(proximosDias({ ...lista[1], fim: '2026-12-04' }, '2026-12-02'), ['2026-12-04']);
  // Trocou os dias: o dia da troca não conta.
  const troca = [...dias, { data: '2026-12-07', dados: { medicacao: [{ id: 's', nome: 'S', horas: ['08:00'], sem: [1] }] } }];
  assert.equal(resumoDoses(troca, '2026-12-11', 30).remedios.find((r) => r.id === 's').previstas, 1);
});

// ---------- meus banhos ----------
import { banhosEm } from '../shared/diario.js';

test('meus banhos: título e até 7 ervas, sem repetir; lista vazia vale e a inválida não apaga', () => {
  const b = (id, mais) => ({ id, nome: 'Limpeza', ervas: ['Arruda'], ...mais });
  const { meusBanhos: L } = normalizarDia({ meusBanhos: [b('a', { nome: ' Banho  de paz ', ervas: ['Alecrim', 'alecrim', '', '1', '2', '3', '4', '5', '6', '7'] }), b('a'), b('b', { nome: ' ' }), b('c', { ervas: [] })] });
  assert.deepEqual(L, [{ id: 'a', nome: 'Banho de paz', ervas: ['Alecrim', '1', '2', '3', '4', '5', '6'] }]);
  assert.deepEqual(normalizarDia({ meusBanhos: [] }), { meusBanhos: [] });
  assert.deepEqual(normalizarDia({ meusBanhos: [{ id: 'x' }] }), {});
  const dias = [{ data: '2026-12-10', dados: { meusBanhos: [] } }, { data: '2026-12-01', dados: { meusBanhos: L } }];
  assert.deepEqual([banhosEm(dias, '2026-11-30'), banhosEm(dias, '2026-12-05'), banhosEm(dias, '2026-12-10')], [[], L, []]);
});

test('meus banhos: o tomado guarda título e ervas, e vale um só entre o meu, o orixá e as avulsas', () => {
  const meu = { nome: 'Limpeza', ervas: ['Arruda', 'Guiné do quintal'] };
  assert.deepEqual(normalizarDia({ habitos: { banho: true, meu, orixa: 'Oxalá', ervas: ['arruda'] } }), { habitos: { banho: true, meu } });
  assert.deepEqual(normalizarDia({ habitos: { agua: true, meu } }), { habitos: { agua: true } }, 'sem banho marcado');
  assert.deepEqual(normalizarDia({ banho: { ...meu, origem: 'proprio' } }), { banho: { ...meu, feito: false, origem: 'proprio' } });
});

import { tomarBanho, desmarcarBanho, naoTomei, escolherBanho } from '../shared/diario.js';

test('banho tomado e o bloco Banho são um fato só', () => {
  const plano = { nome: 'Limpeza', ervas: ['Arruda'], feito: false, origem: 'proprio' }, meu = { nome: 'Limpeza', ervas: ['Arruda'] };
  const d = { banho: { ...plano, pulado: true }, habitos: { agua: true } };
  tomarBanho(d);
  assert.deepEqual(d, { banho: { ...plano, feito: true }, habitos: { agua: true, banho: true, meu } });
  desmarcarBanho(d);
  assert.deepEqual(d, { banho: plano, habitos: { agua: true } }, 'desmarcar o bloco devolve o banho para a lista');
  escolherBanho(d, { meu });
  assert.equal(d.banho.feito, true, 'escolher na lista o que estava anotado marca como tomado');
  escolherBanho(d, { orixa: 'Oxalá' });
  assert.deepEqual(d, { banho: plano, habitos: { agua: true, banho: true, orixa: 'Oxalá' } }, 'trocar de banho devolve o anotado');
  tomarBanho(d); naoTomei(d);
  assert.deepEqual(d.habitos, { agua: true, banho: true, orixa: 'Oxalá' }, 'o outro banho escolhido no bloco fica');
  const guia = { banho: { ervas: Array.from({ length: 9 }, (_, i) => `e${i}`), feito: false, origem: 'guia' } };
  tomarBanho(guia);
  assert.deepEqual(guia.habitos, { banho: true }, 'o do guia não tem título');
  naoTomei(guia);
  assert.deepEqual([guia.banho.feito, guia.habitos], [false, {}]);
});

import { lerErvas } from '../shared/diario.js';

test('ervas digitadas ou coladas: o nome e, depois de ":" ou " - ", por que usar', () => {
  const nomes = (t) => lerErvas(t).map((x) => x.nome), porque = 'A erva por excelência de Oxalá. Pacifica os pensamentos, limpa excessos emocionais e conecta diretamente ao Trono da Fé.';
  assert.deepEqual(lerErvas(`Boldo-branco (Tapete de Oxalá): ${porque}`), [{ nome: 'Boldo-branco (Tapete de Oxalá)', nota: porque }]);
  assert.deepEqual(nomes('Arruda, guiné; alecrim,, arruda'), ['Arruda', 'guiné', 'alecrim']);
  assert.deepEqual(nomes('Ervas: arruda, guiné'), ['arruda', 'guiné']);
  assert.deepEqual(lerErvas('1. **Boldo**: acalma, limpa\r\n- Espada-de-são-jorge – corta\n\n• Levante (hortelã, elevante)'),
    [{ nome: 'Boldo', nota: 'acalma, limpa' }, { nome: 'Espada-de-são-jorge', nota: 'corta' }, { nome: 'Levante (hortelã, elevante)', nota: '' }]);
  assert.deepEqual(lerErvas(undefined), []);
});

import { juntarErvas, ervasEm } from '../shared/diario.js';

test('minhas ervas: nome e características uma vez só, valendo em todos os banhos', () => {
  const { minhasErvas: L } = normalizarDia({ minhasErvas: [{ nome: ' Boldo ', nota: ' acalma ' }, { nome: 'boldo', nota: 'x' }, { nota: 'sem nome' }, { nome: 'Arruda', nota: 'z'.repeat(400) }] });
  assert.deepEqual(L, [{ nome: 'Boldo', nota: 'acalma' }, { nome: 'Arruda', nota: 'z'.repeat(300) }]);
  assert.deepEqual(normalizarDia({ minhasErvas: [] }), { minhasErvas: [] });
  assert.deepEqual(normalizarDia({ minhasErvas: [{}] }), {});
  assert.deepEqual(juntarErvas([{ nome: 'Boldo', nota: 'acalma' }, { nome: 'Sálvia' }], [{ nome: 'boldo', nota: 'outra' }, { nome: 'sálvia', nota: 'limpa' }, { nome: 'Alecrim', nota: '' }]),
    [{ nome: 'Boldo', nota: 'acalma' }, { nome: 'Sálvia', nota: 'limpa' }, { nome: 'Alecrim' }]);
  const dias = [{ data: '2026-12-01', dados: { minhasErvas: [{ nome: 'Boldo', nota: 'acalma' }] } }, { data: '2026-12-05', dados: { meusBanhos: [{ id: 'a', nome: 'Paz', ervas: ['boldo', 'Alecrim'] }] } }];
  assert.deepEqual(ervasEm(dias, '2026-12-10'), [{ nome: 'Alecrim' }, { nome: 'Boldo', nota: 'acalma' }]);
  assert.deepEqual(ervasEm(dias, '2026-11-01'), []);
});
