import { test } from 'node:test';
import assert from 'node:assert/strict';
import { textoDuracao, icsAgenda, configOraculo, validarConfig, validarSemana, validarAjuste, semanaDe, horariosDoTurno, horariosDaData, horariosDoDia, CONFIG_PADRAO } from '../shared/oraculo.js';

const agora = { data: '2030-01-07', hora: '08:00' };   // segunda
const turno = (o = {}) => ({ inicio: '14:00', fim: '19:30', descanso: 30, pausas: [], ...o });
const semana = (o = {}) => Array.from({ length: 7 }, (_, i) => (i in o ? o[i] : turno()));
const livres = (t, d) => horariosDoDia(t, d, agora).filter((h) => h.livre).map((h) => h.hora);

test('turno: descanso e pausas geram os horários de início', () => {
  assert.deepEqual(horariosDoTurno(turno(), 60), ['14:00', '15:30', '17:00', '18:30']);
  assert.deepEqual(horariosDoTurno(turno({ descanso: 0, fim: '18:00', pausas: [{ inicio: '15:00', fim: '16:00' }] }), 60), ['14:00', '16:00', '17:00']);
  assert.deepEqual(horariosDoTurno(turno({ inicio: '22:00', fim: '24:00', descanso: 0 }), 60), ['22:00', '23:00']);
  assert.deepEqual(horariosDoTurno(null, 60), []);
});

test('agenda antiga (horarios + dias) continua valendo e vira semana sem mudar nenhum horário', () => {
  for (const horarios of [CONFIG_PADRAO.horarios, ['14:30'], ['09:00', '10:00', '14:15', '15:30', '20:00']]) {
    const c = configOraculo({ horarios, dias: [1, 3] });
    assert.equal(c.semana, null);
    assert.deepEqual(horariosDaData(c, '2030-01-07'), horarios);
    assert.deepEqual(horariosDaData(c, '2030-01-08'), []);
    const s = semanaDe(c);
    assert.ok(!validarSemana(s, 60).erro);
    assert.deepEqual(s.map((t) => horariosDoTurno(t, 60)), [[], horarios, [], horarios, [], [], []]);
  }
});

test('cada dia da semana com o seu horário; ajuste vale só na data', () => {
  const c = configOraculo({ semana: semana({ 2: turno({ inicio: '09:00', fim: '12:00', descanso: 0 }), 3: null }),
    datas: { '2030-01-07': { pausas: [{ inicio: '17:00', fim: '18:00' }], extras: ['15:00'] }, '2030-01-09': { extras: ['10:00'] } } });
  const t = { config: c };
  assert.deepEqual(livres(t, '2030-01-07'), ['14:00', '15:00', '18:30'], 'o aberto às 15:00 toma o lugar do das 15:30; a pausa fecha o das 17:00');
  assert.deepEqual(livres(t, '2030-01-08'), ['09:00', '10:00', '11:00']);
  assert.deepEqual(livres(t, '2030-01-09'), ['10:00'], 'dia em que não atende, aberto só nesta data');
  assert.deepEqual(livres(t, '2030-01-14'), ['14:00', '15:30', '17:00', '18:30']);
});

test('consulta marcada ocupa a hora inteira, mesmo com a agenda mudada', () => {
  const t = { config: configOraculo({ semana: semana({ 1: turno({ descanso: 0, fim: '18:00' }) }) }), ocupados: [{ data: '2030-01-07', hora: '15:30' }] };
  assert.deepEqual(livres(t, '2030-01-07'), ['14:00', '17:00']);
});

test('duração da consulta: refaz os horários, e a marcada guarda a sua', () => {
  assert.deepEqual([30, 45, 60, 90, 120].map(textoDuracao), ['30 min', '45 min', '1 hora', '1h30', '2 horas']);
  assert.deepEqual(horariosDoTurno(turno({ descanso: 0, fim: '16:00' }), 30), ['14:00', '14:30', '15:00', '15:30']);
  assert.deepEqual(horariosDoTurno(turno({ fim: '18:00' }), 90), ['14:00', '16:00']);
  const s = semana({ 1: turno({ descanso: 0, fim: '17:00' }) });
  const c = configOraculo({ duracao: 30, semana: s });
  // A marcada quando a consulta durava 1 hora ocupa 14:30 e 15:00; sem duração informada vale 1 hora.
  assert.deepEqual(livres({ config: c, ocupados: [{ data: '2030-01-07', hora: '14:30', duracao: 60 }] }, '2030-01-07'), ['14:00', '15:30', '16:00', '16:30']);
  assert.deepEqual(livres({ config: c, ocupados: [{ data: '2030-01-07', hora: '14:30', duracao: 30 }] }, '2030-01-07'), ['14:00', '15:00', '15:30', '16:00', '16:30']);
  // Duração maior: o extra que se encontra com outro sai, a pausa da data fica.
  const datas = { '2030-01-07': { pausas: [{ inicio: '16:00', fim: '16:30' }], extras: ['09:00', '09:30'] } };
  assert.equal(configOraculo({ duracao: 30, semana: s, datas }).datas['2030-01-07'].extras.length, 2);
  assert.deepEqual(configOraculo({ duracao: 60, semana: s, datas }).datas['2030-01-07'], { pausas: datas['2030-01-07'].pausas, extras: ['09:00'] });
  assert.equal(configOraculo({}).duracao, 60);
  assert.equal(configOraculo({ duracao: 5 }).duracao, 60);
  assert.match(validarConfig({ ...CONFIG_PADRAO, contato: '11985546979', duracao: 500 }).erro, /15 a 240/);
  assert.ok(!validarConfig({ ...CONFIG_PADRAO, contato: '11985546979', duracao: 120, semana: s }).erro, 'com a semana, a lista antiga não conta');
  const ics = icsAgenda({ consultas: [{ id: 'x', data: '2030-01-07', hora: '14:00', duracao: 30, nome: 'Ana' }] });
  assert.match(ics, /DTSTART:20300107T170000Z\r\nDTEND:20300107T173000Z/);
});

test('validação da semana, do ajuste e da configuração', () => {
  assert.match(validarSemana(Array(7).fill(null), 60).erro, /ao menos um dia/);
  assert.match(validarSemana(semana({ 1: turno({ fim: '14:30' }) }), 60).erro, /Seg/);
  assert.match(validarSemana(semana({ 1: turno({ pausas: [{ inicio: '16:00', fim: '15:00' }] }) }), 60).erro, /Seg/);
  assert.ok(validarSemana([], 60).erro);
  assert.match(validarAjuste({ extras: ['10:00', '10:30'] }, 60).erro, /1 hora/);
  assert.deepEqual(validarAjuste({ pausas: [], extras: [] }, 60), { ajuste: null });
  const v = validarConfig({ ...CONFIG_PADRAO, contato: '11985546979', semana: semana(), datas: { '2030-01-07': { extras: ['10:00'] } } });
  assert.deepEqual([v.config.semana.length, v.config.datas['2030-01-07'].extras], [7, ['10:00']]);
});
