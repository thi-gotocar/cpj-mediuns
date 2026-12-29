import test from 'node:test';
import assert from 'node:assert/strict';
import { sortearIemanja, pctItens, nomeGrupoValido, listasDoSorteio, porListaIemanja, itensPendentes } from '../shared/iemanja.js';
import { abasOcultas, temAbaPublica, porCategoria, textoOferenda } from '../shared/oferendas.js';
import { ligacao, leituraVale, botaoPagar } from '../api/_lib/festaIemanja.js';

const NOMES = ['Iemanjá', 'Oxum', 'Ogum', 'Caboclo', 'Exu'];
const grupos = (fixos = 0) => NOMES.map((nome, i) => ({ id: 'g' + i, nome, fixos }));
const perfil = (frente = '', adjunto = '', ancestral = '', chefe = '', gFrente = '') => ({
  orixas: { frente: { nome: frente }, adjunto: { nome: adjunto }, ancestral: { nome: ancestral } },
  guias: { chefe: { linha: chefe }, frente: { linha: gFrente } },
});
const P = (n, p) => ({ chave: 'p:' + n, nome: 'P' + n, perfil: p });
const gira = (seed) => { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; };
const onde = (r, chave) => Object.keys(r).find((g) => r[g].some((p) => p.chave === chave));

test('iemanjá: cada um vai para o orixá de frente, depois adjunto, ancestral e guias', () => {
  const r = sortearIemanja({ grupos: grupos(), turmas: [], aleatorio: gira(7), corrente: [
    P(1, perfil('Oxum')), P(2, perfil('Xangô', 'Ogum')), P(3, perfil('Xangô', 'Nanã', 'Iemanjá')),
    P(4, perfil('', '', '', 'caboclo')), P(5, perfil('', '', '', 'malandro', 'exu')),
  ] });
  assert.equal(onde(r, 'p:1'), 'g1');
  assert.equal(onde(r, 'p:2'), 'g2');
  assert.equal(onde(r, 'p:3'), 'g0');
  assert.equal(onde(r, 'p:4'), 'g3');
  assert.equal(onde(r, 'p:5'), 'g4');
});

test('iemanjá: com muita gente no mesmo orixá, os grupos continuam equilibrados e ninguém se perde', () => {
  for (let seed = 1; seed < 40; seed++) {
    const corrente = Array.from({ length: 23 }, (_, i) => P(i, perfil('Oxum')));
    const turma = (t, n) => Array.from({ length: n }, (_, i) => ({ chave: `a:${t}${i}`, nome: `A${t}${i}` }));
    const r = sortearIemanja({ grupos: grupos(), corrente, turmas: [turma(9, 8), turma(10, 7)], aleatorio: gira(seed) });
    const tamanhos = Object.values(r).map((l) => l.length);
    assert.ok(Math.max(...tamanhos) - Math.min(...tamanhos) <= 1, tamanhos.join());
    assert.equal(new Set(Object.values(r).flat().map((p) => p.chave)).size, 38);
  }
});

test('iemanjá: quem já está fixo conta no tamanho do grupo', () => {
  const r = sortearIemanja({ grupos: NOMES.map((nome, i) => ({ id: 'g' + i, nome, fixos: i === 0 ? 3 : 0 })), corrente: [], aleatorio: gira(3),
    turmas: [Array.from({ length: 7 }, (_, i) => ({ chave: 'a:' + i, nome: 'A' + i }))] });
  assert.equal(r.g0.length, 0, 'já tem mais que os outros');
  assert.deepEqual([r.g1.length, r.g2.length, r.g3.length, r.g4.length].sort(), [1, 2, 2, 2]);
});

test('iemanjá: listas do sorteio partem de curimba, Turma 09 e Turma 10 e respeitam a escolha salva', () => {
  const turmas = [{ id: 't9', nome: 'Turma 09' }, { id: 't10', nome: 'turma 10' }, { id: 't11', nome: 'Turma 11' }];
  assert.deepEqual(listasDoSorteio(null, turmas), ['curimba', 't9', 't10']);
  assert.deepEqual(listasDoSorteio(['t11', 'apagada'], turmas), ['t11']);
  assert.deepEqual(listasDoSorteio([], turmas), []);
});

test('sub-abas: a Iemanjá não conta como oculta nem como pública', () => {
  const iem = { id: 'i', iemanja: true, visivel: false };
  const oculta = { id: 'o', iemanja: false, visivel: false };
  assert.deepEqual([...abasOcultas([iem, oculta])], ['o']);
  assert.equal(temAbaPublica([iem, oculta]), false);
  assert.equal(temAbaPublica([{ id: 'v', iemanja: false, visivel: true }, oculta]), true);
  assert.equal(temAbaPublica([{ ...iem, visivel: true }]), false);
});

test('iemanjá: pessoas do grupo por lista — corrente, curimba, turmas em ordem e sem turma no fim', () => {
  const m = (nome, lista) => ({ nome, lista });
  const r = porListaIemanja([m('Zé', 'Turma 10'), m('Ana', 'Alunos sem turma'), m('Bia', 'Corrente'), m('Caio', 'Turma 09'), m('Davi', 'Curimba'), m('Eva', 'Turma 9b'), m('Fábio')]);
  assert.deepEqual(r.map(([l, ms]) => [l, ms.map((x) => x.nome)]), [
    ['Corrente', ['Bia', 'Fábio']], ['Curimba', ['Davi']], ['Turma 09', ['Caio']], ['Turma 9b', ['Eva']], ['Turma 10', ['Zé']], ['Alunos sem turma', ['Ana']],
  ]);
  assert.deepEqual(porListaIemanja([]), []);
});

test('iemanjá: percentual de itens com responsável e nomes aceitos', () => {
  assert.equal(pctItens([]), 0);
  assert.equal(pctItens([{ quantidade: 4, doacoes: [{ quantidade: 1 }] }, { quantidade: 4, doacoes: [{ quantidade: 9 }] }]), 62);
  assert.ok(nomeGrupoValido('Iemanjá') && nomeGrupoValido('Caboclo') && nomeGrupoValido(''));
  assert.ok(!nomeGrupoValido('Caboclo Pena Branca'));
});

test('iemanjá: itens separados por categoria, sem diferenciar maiúsculas, e os sem categoria em Outros', () => {
  const it = (nome, categoria) => ({ nome, categoria, quantidade: 1, doacoes: [] });
  assert.deepEqual(porCategoria([it('Rosas', ''), it('Pera')]).map(([c, l]) => [c, l.length]), [['', 2]]);
  const r = porCategoria([it('Abebé', 'Elemento'), it('Rosas', 'Flores'), it('Vela', ''), it('Leque', 'elemento'), it('Pera', 'Frutas')]);
  assert.deepEqual(r.map(([c, l]) => [c, l.map((i) => i.nome)]), [['Elemento', ['Abebé', 'Leque']], ['Flores', ['Rosas']], ['Frutas', ['Pera']], ['Outros', ['Vela']]]);
  // Com a lista do evento: a ordem dela manda e categoria sem item não aparece.
  const r2 = porCategoria([it('Pera', 'Frutas'), it('Abebé', 'Elemento'), it('Rosas', 'flores')], ['Flores', 'Velas', 'Elemento']);
  assert.deepEqual(r2.map(([c, l]) => [c, l.map((i) => i.nome)]), [['Flores', ['Rosas']], ['Elemento', ['Abebé']], ['Frutas', ['Pera']]]);
  const txt = textoOferenda({ titulo: 'Iemanjá', data: '2026-12-12', itens: r.flatMap(([, l]) => l) });
  assert.ok(txt.indexOf('*ELEMENTO*') < txt.indexOf('*Abebé*') && txt.indexOf('*Leque*') < txt.indexOf('*FLORES*'));
});

test('festa: ligação pelo CPF ou pelo nome, nunca pelo nome com CPF diferente', () => {
  const gente = [{ chave: 'p:1', nome: 'Maria Aparecida Souza', hash: 'h1' }, { chave: 'p:2', nome: 'João Carlos Lima', hash: '' }];
  const porHash = new Map([['h1', gente[0]]]);
  const de = (nome, cpfHash) => { const r = ligacao({ nome, cpfHash }, porHash, gente); return [r.g?.chave || null, r.como]; };
  assert.deepEqual(de('Pedro Alves', 'h1'), ['p:1', 'cpf']);
  assert.deepEqual(de('Maria Souza', 'outro'), [null, null]);
  assert.deepEqual(de('Maria Souza', ''), ['p:1', 'nome']);
  assert.deepEqual(de('João Carlos Lima', 'outro'), ['p:2', 'nome']);
});

test('iemanjá: itens pendentes da pessoa — só o assumido e não entregue, sem o item de todos', () => {
  const itens = [{ id: 1, doacoes: [{ chave: 'p:1' }] }, { id: 2, todos: true, doacoes: [] }, { id: 3, doacoes: [{ chave: 'p:2' }] }, { id: 4, entregue: true, doacoes: [{ chave: 'p:1' }] }];
  assert.deepEqual(itensPendentes(itens, 'p:1').map((i) => i.id), [1]);
  assert.deepEqual(itensPendentes(itens, 'p:9'), []);
});

test('festa: a leitura vale 10 min no período e, depois do fim, até as 9h do dia seguinte', () => {
  const cfg = { ate: '2026-12-15' };
  const vale = (em, agora) => leituraVale(em && em + '-03:00', cfg, new Date(agora + '-03:00'));
  assert.equal(vale(null, '2026-12-20T10:00:00'), false, 'nunca lida');
  assert.equal(vale('2026-12-15T10:00:00', '2026-12-15T10:09:00'), true);
  assert.equal(vale('2026-12-15T10:00:00', '2026-12-15T10:11:00'), false, 'último dia ainda é do período');
  assert.equal(vale('2026-12-15T22:00:00', '2026-12-16T10:00:00'), false, 'lida no último dia: lê mais uma vez depois do fim');
  assert.equal(vale('2026-12-20T09:30:00', '2026-12-20T23:00:00'), true);
  assert.equal(vale('2026-12-20T09:30:00', '2026-12-21T08:59:00'), true);
  assert.equal(vale('2026-12-20T09:30:00', '2026-12-21T09:01:00'), false);
});

test('festa: o botão de pagar some depois da data final', () => {
  const cfg = { ate: '2026-12-15', pagarLink: 'https://www.asaas.com/c/abc', pagarValor: 120 };
  assert.deepEqual(botaoPagar(cfg, new Date('2026-12-15T23:59:00-03:00')), { link: cfg.pagarLink, valor: 120 }, 'último dia ainda vale');
  assert.equal(botaoPagar(cfg, new Date('2026-12-16T00:01:00-03:00')), null);
  assert.equal(botaoPagar({ ...cfg, pagarLink: '' }, new Date('2026-12-01T12:00:00-03:00')), null);
});
