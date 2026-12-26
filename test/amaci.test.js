// Aba Amaci: regras e conteúdo (sem banco).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { ORIXAS, ORIXA_KEYS, ordenarOrixas, ultimoLiberado, limparOrientacao, ORIENTACAO_LINHAS, ORIENTACAO_LETRAS, orixasDoNome, turmaDeExAlunos, turmaDasFaltas } from '../shared/amaci.js';
import { AMACI } from '../api/_lib/amaciDados.js';
import { amacisAbertos, faltasParaRepor, origemDaReposicao, lerValor } from '../shared/amaciExtra.js';
import { liberadosPara } from '../api/_lib/amaci.js';
import { PERFIS_PADRAO, PERMISSOES_GRUPO, permissoesDe } from '../shared/permissoes.js';

test('amaci: 14 orixás, todos com os mesmos blocos (ervas, velas, ponto riscado, fatores) e as imagens que existem', () => {
  assert.equal(ORIXAS.length, 14);
  assert.deepEqual(Object.keys(AMACI).sort(), [...ORIXA_KEYS].sort());
  for (const k of ORIXA_KEYS) {
    const o = AMACI[k];
    const itemOk = (t) => (typeof t === 'string' ? t.trim().length > 0 : Array.isArray(t) && typeof t[0] === 'string' && t[1].length && t[1].every(itemOk));
    assert.deepEqual(Object.keys(o), ['ervas', 'velas', 'pontos', 'fatores'], `${k}: só os blocos do padrão`);
    for (const campo of ['ervas', 'velas', 'fatores']) assert.ok(o[campo].length && o[campo].every(itemOk), `${k}.${campo}`);
    assert.ok(o.pontos.length, `${k}: tem ponto riscado`);
    for (const p of o.pontos) assert.ok(existsSync(new URL(`../frontend/img/amaci/${p.img}`, import.meta.url)), p.img);
  }
});

test('amaci: liberados na ordem da apostila; abre no último liberado', () => {
  assert.deepEqual(ordenarOrixas(['oba', 'oxala', 'xxx', 'oxala', 'oxum']), ['oxala', 'oxum', 'oba']);
  assert.deepEqual(ordenarOrixas(null), []);
  assert.equal(ultimoLiberado(['oba', 'oxala', 'loguna']), 'oba');
  assert.equal(ultimoLiberado([]), '');
});

test('amaci: aluno vê só a turma dele; corrente e admin veem os 14', () => {
  const turmas = [{ id: 't9', nome: 'Turma 09', orixas: ['loguna', 'oxala'] }, { id: 't10', nome: 'Turma 10', orixas: [] }];
  const aluno = (turmaId) => ({ grupo: 'alunos', turmaId, permissoes: PERMISSOES_GRUPO.alunos });
  assert.deepEqual(liberadosPara(aluno('t9'), turmas), ['oxala', 'loguna']);
  assert.deepEqual(liberadosPara(aluno('t10'), turmas), []);
  assert.deepEqual(liberadosPara(aluno(null), turmas), [], 'aluno sem turma não vê nenhum');
  assert.deepEqual(liberadosPara({ pessoaId: 'p', permissoes: ['amaci:ver'] }, turmas), ORIXA_KEYS);
  assert.deepEqual(liberadosPara({ grupo: 'alunos', turmaId: 't10', permissoes: ['amaci:editar'] }, turmas), ORIXA_KEYS);
});

test('amaci: ex-aluno vê os orixás da última turma, marcados ou já feitos por ela', () => {
  const turmas = [{ id: 't9', nome: 'Turma 09', orixas: ['oxala'] }, { id: 'ex', nome: 'Ex-alunos (removida)', orixas: ['oba'] }];
  const ev = (data, nome, turma) => ({ data, nome, turmas: [turma] });
  const eventos = [ev('2026-01-10', 'Amaci de Oxum', 't9'), ev('2026-12-30', 'Amaci de Ogum', 't9'), ev('2026-01-10', 'Amaci de Iansã', 't10')];
  const eu = (x) => ({ grupo: 'alunos', permissoes: PERMISSOES_GRUPO.alunos, ...x });
  const ver = (x) => liberadosPara(eu(x), turmas, eventos, '2026-06-01');
  assert.deepEqual(ver({ exAluno: true, turmaId: 't9' }), ['oxala', 'oxum']);
  assert.deepEqual(ver({ exAluno: true, turmaId: 'ex', turmaOrigem: 't9' }), ['oxala', 'oxum', 'oba']);
  assert.deepEqual(ver({ turmaId: 'ex', turmaOrigem: 't9' }), ['oxala', 'oxum', 'oba'], 'ainda na turma Ex-alunos');
  assert.deepEqual(ver({ exAluno: true, turmaId: 'ex' }), ['oba'], 'sem a última turma informada');
  assert.deepEqual(ver({ turmaId: 't9' }), ['oxala'], 'aluno atual: só os marcados');
});

test('amaci: todos os perfis veem; só root e Admin administram; o aluno vê, a curimba não', () => {
  // Consulentes: o root escolhe se veem o Amaci (no perfil Consulentes); por padrão, não.
  for (const p of PERFIS_PADRAO.filter((x) => x.chave !== 'consulente')) {
    const perms = permissoesDe(p.chave, p.abas);
    assert.ok(perms.includes('amaci:ver'), p.chave);
    assert.equal(perms.includes('amaci:editar'), ['root', 'admin'].includes(p.chave), p.chave);
  }
  assert.ok(PERMISSOES_GRUPO.alunos.includes('amaci:ver'));
  assert.ok(!PERMISSOES_GRUPO.curimba.includes('amaci:ver'));
});

test('amaci: orientação até 10 linhas, sem espaços nas pontas', () => {
  assert.equal(limparOrientacao('  a  \n b \n'), 'a\nb');
  assert.equal(limparOrientacao(Array(ORIENTACAO_LINHAS).fill('x').join('\n')).split('\n').length, ORIENTACAO_LINHAS);
  assert.equal(limparOrientacao(Array(ORIENTACAO_LINHAS + 1).fill('x').join('\n')), null);
  assert.equal(limparOrientacao('x'.repeat(ORIENTACAO_LETRAS + 1)), null);
  assert.equal(limparOrientacao(null), '');
});

test('amaci: orixá tirado do nome do evento (palavra inteira, sem acento)', () => {
  assert.deepEqual(orixasDoNome('Amaci de Oxum (1ª aula)'), ['oxum']);
  assert.deepEqual(orixasDoNome('AMACI OXUMARE'), ['oxumare']);
  assert.deepEqual(orixasDoNome('Amaci de Obaluayê'), ['obaluaye']);
  assert.deepEqual(orixasDoNome('Amaci de Obá e Logunã'), ['loguna', 'oba']);
  assert.deepEqual(orixasDoNome('Amaci da T10'), []);
});

test('amaci: duas turmas em paralelo, cada aluno só com os orixás da sua', () => {
  const turmas = [{ id: 't9', orixas: ['oxala', 'oxum'] }, { id: 't10', orixas: ['loguna'] }];
  const aluno = (turmaId) => ({ grupo: 'alunos', turmaId, permissoes: PERMISSOES_GRUPO.alunos });
  assert.deepEqual(liberadosPara(aluno('t9'), turmas), ['oxala', 'oxum']);
  assert.deepEqual(liberadosPara(aluno('t10'), turmas), ['loguna']);
});

test('amaci extra: calendário só das turmas em aberto', () => {
  const eventos = [{ id: 'a', turmas: ['t9'] }, { id: 'b', turmas: ['t9', 't10'] }, { id: 'c', turmas: ['t10'] }];
  const turmas = [{ id: 't9', concluida: true }, { id: 't10', concluida: false }];
  assert.deepEqual(amacisAbertos(eventos, turmas).map((e) => e.id), ['b', 'c']);
});

test('amaci extra: repõe a falta só no mesmo orixá, em outra turma, uma vez', () => {
  const eventos = [
    { id: 'f1', data: '2026-01-10', nome: 'Amaci de Oxum', turmas: ['t9'] },
    { id: 'f2', data: '2026-02-10', nome: 'Amaci de Ogum', turmas: ['t9'] },
    { id: 'x', data: '2026-03-10', nome: 'Amaci de Obá', turmas: ['t10'] },
  ];
  const base = { eventos, turmaId: 't9', presencas: { f2: 'p' }, compras: [], hoje: '2026-06-01' };
  const faltas = faltasParaRepor(base);
  assert.deepEqual(faltas.map((f) => f.id), ['f1'], 'presente não é falta; amaci de outra turma não conta');
  assert.equal(origemDaReposicao({ nome: 'Amaci de Oxum (reposição)', turmas: ['t10'] }, faltas, 't9').id, 'f1');
  assert.equal(origemDaReposicao({ nome: 'Amaci de Oxumaré', turmas: ['t10'] }, faltas, 't9'), null, 'outro orixá');
  assert.equal(origemDaReposicao({ nome: 'Amaci de Oxum', turmas: ['t9'] }, faltas, 't9'), null, 'a própria turma não');
  assert.deepEqual(faltasParaRepor({ ...base, compras: [{ tipo: 'reposicao', status: 'aguardando', origemId: 'f1' }] }), []);
});

test('turma de ex-alunos: a concluída ou a que tem esse nome', () => {
  for (const nome of ['Ex-aluno', 'Ex-alunos', 'ex alunos', 'EX - ALUNOS']) assert.ok(turmaDeExAlunos({ nome }), nome);
  assert.ok(turmaDeExAlunos({ nome: 'Turma 13', concluida: true }));
  for (const t of [undefined, { nome: '' }, { nome: 'Turma 13' }, { nome: 'Extra alunos' }]) assert.ok(!turmaDeExAlunos(t));
});

test('faltas do ex-aluno: as da turma de origem', () => {
  assert.equal(turmaDasFaltas({ id: 'x', nome: 'Ex-alunos' }, 't9'), 't9');
  assert.equal(turmaDasFaltas({ id: 'x', nome: 'Ex-alunos' }, null), null, 'sem origem, nenhuma');
  assert.equal(turmaDasFaltas({ id: 't9', nome: 'Turma 9' }, 't8'), 't9');
  assert.equal(turmaDasFaltas(undefined, 't8'), null);
});

test('amaci extra: valores digitados', () => {
  assert.equal(lerValor('80'), 80);
  assert.equal(lerValor('R$ 1.234,50'), 1234.5);
  assert.equal(lerValor(''), 0);
  assert.equal(lerValor('-1'), null);
  assert.equal(lerValor('abc'), null);
});
