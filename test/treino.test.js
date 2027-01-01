// Testes das regras de Treinos (sem banco): a ficha em texto, o registro do dia e a evolução.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { lerFicha, fichaTexto, fichaEm, ultimaCarga, ultimoTreino, evolucaoCargas, pontosGrafico, evolucaoCorpo, lerCorpo, textoCarga, lerCarga } from '../shared/treino.js';
import { normalizarDia } from '../shared/diario.js';

const TEXTO = `Ficha: Força

# Peito
> Esteira no final
> 15 min
Supino | 3x12 | 40s | 18,5 kg
Rosca | 2x15 | 20s | 10 lb

# Pernas
Extensora | 3x12 a 15 | 40s
+ Prancha | 3x1 min | 30s
Lombar | 3x15 | 40s | 41/50/59 kg`;

test('treino: a ficha em texto vai e volta igual e passa inteira pela limpeza do dia', () => {
  const { ficha, erros } = lerFicha(TEXTO);
  assert.deepEqual(erros, []);
  assert.equal(fichaTexto(ficha), TEXTO);
  assert.deepEqual(ficha.treinos[0], { nome: 'Peito', obs: 'Esteira no final\n15 min', ex: [{ n: 'Supino', s: 3, r: '12', i: 40, c: [18.5] }, { n: 'Rosca', s: 2, r: '15', i: 20, c: [10], u: 'lb' }] });
  assert.deepEqual(ficha.treinos[1].ex[1], { n: 'Prancha', s: 3, r: '1 min', i: 30, par: true });
  assert.deepEqual(normalizarDia({ fichaTreino: ficha }).fichaTreino, ficha);
});

test('treino: linha que não dá para entender é apontada e nada é gravado', () => {
  const e = (t) => { const r = lerFicha(t); assert.equal(r.ficha, null); return r.erros; };
  assert.deepEqual(e('Supino | 3x12'), ['Linha 1: comece com o nome do treino (ex.: # Treino A).']);
  assert.deepEqual(e('# A\nSupino | três'), ['Linha 2: não entendi "três".']);
  assert.deepEqual(e('# A\nSupino\nsupino'), ['Linha 3: "supino" já está neste treino.']);
  assert.deepEqual(e('# A\n+ Supino | 99x1'), ['Linha 2: o primeiro exercício não tem com quem combinar (tire o +).', 'Linha 2: séries de 1 a 12.']);
  assert.deepEqual(e('# A\nSupino | 1.2.3 kg'), ['Linha 2: não entendi a carga "1.2.3 kg".']);
  assert.deepEqual(e('# A'), ['O treino "A" está sem exercícios.']);
  assert.deepEqual(e(' '), ['A ficha está vazia.']);
});

test('treino: limpeza do dia (carga igual em todas as séries vira uma; inválidos caem fora)', () => {
  const ex = (x) => normalizarDia({ treinos: [{ t: 'A', ex: [{ n: 'Supino', ...x }] }] }).treinos[0].ex[0];
  assert.deepEqual(ex({ c: [20, 20, 20] }), { n: 'Supino', c: [20] });
  assert.deepEqual(ex({ c: [20, 22], u: 'lb', z: 1 }), { n: 'Supino', c: [20, 22], u: 'lb' });
  assert.deepEqual(ex({ c: [0], u: 'lb' }), { n: 'Supino' });
  assert.deepEqual(ex({ c: [-1] }), { n: 'Supino' });
  assert.deepEqual(normalizarDia({ treinos: [{ t: 'A', ex: [] }], fichaTreino: { treinos: [{}] } }), {});
  assert.deepEqual(normalizarDia({ fichaTreino: { treinos: [] } }), { fichaTreino: { treinos: [] } }, 'tirar a ficha fica gravado');
  assert.deepEqual([lerCarga('4,5'), lerCarga(''), lerCarga('abc'), lerCarga('9999')], [4.5, 0, null, null]);
});

test('treino: ficha que vale, última carga e evolução em kg', () => {
  const F = (n) => ({ treinos: [{ nome: n, ex: [{ n: 'Supino' }] }] });
  const dia = (data, t, ...ex) => ({ data, dados: { treinos: [{ t, ex }] } });
  const dias = [
    { data: '2026-12-01', dados: { fichaTreino: F('A') } }, { data: '2026-12-20', dados: { fichaTreino: { treinos: [] } } },
    dia('2026-12-02', 'A', { n: 'Supino', c: [20] }), dia('2026-12-09', 'B', { n: 'supino', c: [40, 50], u: 'lb' }),
    dia('2026-12-12', 'A', { n: 'Supino' }),
  ];
  assert.deepEqual([fichaEm(dias, '2026-11-30'), fichaEm(dias, '2026-12-19')?.treinos[0].nome, fichaEm(dias, '2026-12-20')], [null, 'A', null]);
  assert.deepEqual(ultimaCarga(dias, '2026-12-12', 'Supino'), { data: '2026-12-09', c: [40, 50], u: 'lb' });
  assert.equal(ultimaCarga(dias, '2026-12-02', 'Supino'), null);
  assert.equal(ultimoTreino(dias, '2026-12-27', 'A'), '2026-12-12');
  const [E, ...resto] = evolucaoCargas(dias, '2026-12-27');
  assert.equal(resto.length, 0);
  assert.deepEqual([E.primeira, E.ultima, E.recorde, E.pontos.map((p) => p.texto)], [20, 22.7, 22.7, ['20 kg', '40/50 lb']]);
  assert.equal(textoCarga({ c: [4.5] }), '4,5 kg');
});

import { catalogoTreinos, catalogoVisivel, treinoPronto, comTreino, mesmoTreino, fichaNoCatalogo, comFicha, CATALOGO_VAZIO, prontosPorBloco, gruposProntos, blocosDe, comBloco, videoDe } from '../shared/treino.js';
import { VIDEOS_EXERCICIOS } from '../shared/videosExercicios.js';
import { EXERCICIOS_BASICOS } from '../shared/exerciciosBasicos.js';
import { TREINOS_CALISTENIA } from '../shared/treinosCalistenia.js';
import { OBJETIVOS, faltaNoPedido, pedidoTreino, respostaTreino, resumoPedido } from '../shared/treinoPedido.js';
import { textoJoinhas, disputaNova, faltaNaDisputa, posicoes, textoPrazo, textoValor, valorDisputa } from '../shared/treinoDisputa.js';
import { TREINOS_NIVEIS } from '../shared/treinosNiveis.js';
import { TREINOS_MINIBAND } from '../shared/treinosMiniband.js';
import { TREINOS_BASICO2, TREINOS_INTERMEDIARIO2 } from '../shared/treinosNivel2.js';
import { TREINOS_AVANCADO2 } from '../shared/treinosAvancado2.js';

for (const [bloco, texto, n] of [['Básico 2', TREINOS_BASICO2, 3], ['Intermediário 2', TREINOS_INTERMEDIARIO2, 4], ['Avançado 2', TREINOS_AVANCADO2, 3], ['Miniband', TREINOS_MINIBAND, 3], ['Calistenia', TREINOS_CALISTENIA, 3]]) test(`treino: treinos do ${bloco} entram no cadastro, todos com vídeo`, () => {
  const { ficha, erros } = lerFicha(texto);
  assert.deepEqual(erros, []);
  let i = 0;
  const C = fichaNoCatalogo(CATALOGO_VAZIO, ficha, () => 'n' + ++i);
  assert.ok(catalogoTreinos(C));
  assert.deepEqual(prontosPorBloco(C).map((b) => [b.n, b.treinos.length]), [[bloco, n]]);
  assert.deepEqual(C.exercicios.filter((x) => !VIDEOS_EXERCICIOS[x.n.toLowerCase()]).map((x) => x.n), []);
});

test('treino: calistenia fica no grupo dela, com a orientação inteira', () => {
  const { ficha, erros } = lerFicha(TREINOS_CALISTENIA);
  assert.deepEqual(erros, []);
  let i = 0;
  const C = fichaNoCatalogo(CATALOGO_VAZIO, ficha, () => 'n' + ++i);
  assert.ok(catalogoTreinos(C));
  assert.deepEqual(gruposProntos(C).map((g) => [g.n, g.blocos[0].treinos.length]), [['Calistenia', 3]]);
  assert.deepEqual(catalogoTreinos(C).treinos.map((t) => t.obs), ficha.treinos.map((t) => t.obs), 'orientação não é cortada');
  assert.ok(ficha.treinos.every((t) => TREINOS_CALISTENIA.includes(t.obs.split('\n').at(-1) + '\n')), 'orientação inteira');
});

test('treino: quatro tipos por nível, todos com vídeo, e o cadastro inteiro cabe', () => {
  let i = 0;
  const F = [TREINOS_BASICO2, TREINOS_INTERMEDIARIO2, TREINOS_AVANCADO2, ...TREINOS_NIVEIS, TREINOS_MINIBAND, TREINOS_CALISTENIA].map((x) => { const { ficha, erros } = lerFicha(x); assert.deepEqual(erros, []); return ficha; });
  const { rev: _, ...C } = F.reduce((c, f) => fichaNoCatalogo(c, f, () => 'n' + ++i), CATALOGO_VAZIO);
  assert.deepEqual(catalogoTreinos(C), C, 'nada é cortado nem repetido');
  assert.equal(C.treinos.length, F.reduce((s, f) => s + f.treinos.length, 0));
  assert.deepEqual(gruposProntos(C).map((g) => [g.n, g.blocos.length]), [['Básico', 4], ['Intermediário', 4], ['Avançado', 4], ['Miniband', 1], ['Calistenia', 1]]);
  assert.deepEqual(C.exercicios.filter((x) => !VIDEOS_EXERCICIOS[x.n.toLowerCase()]).map((x) => x.n), []);
  // A orientação passa do limite sem avisar: a última linha de cada treino tem de estar inteira.
  const linhas = new Set(TREINOS_NIVEIS.flatMap((x) => x.split('\n')));
  const cortadas = F.slice(3, 3 + TREINOS_NIVEIS.length).flatMap((f) => f.treinos).filter((t) => t.obs && !linhas.has('> ' + t.obs.split('\n').at(-1)));
  assert.deepEqual(cortadas.map((t) => t.nome), []);
});

test('treino: básicos de academia cabem no cadastro, todos com vídeo', () => {
  const C = { exercicios: EXERCICIOS_BASICOS.map((x, i) => ({ id: `b${i}`, ...x })), treinos: [] };
  assert.deepEqual(catalogoTreinos(C), C, 'nada é cortado');
  assert.deepEqual(EXERCICIOS_BASICOS.filter((x) => !VIDEOS_EXERCICIOS[x.n.toLowerCase()]), []);
});

test('treino: o root esconde um treino pronto', () => {
  const t = (id, mais) => ({ id, nome: id, ...mais, ex: [{ e: 'a' }] });
  const C = { exercicios: [{ id: 'a', n: 'Supino' }], treinos: [t('x', { off: true }), t('y')] };
  assert.deepEqual(catalogoTreinos(C), C);
  assert.deepEqual(catalogoVisivel(C), { ...C, treinos: [C.treinos[1]] });
  assert.deepEqual(catalogoTreinos({ ...C, treinos: [t('x', { off: 'sim' })] }).treinos, [t('x')]);
});

test('treino: o root esconde a evolução e o relatório, e só eles', () => {
  const C = { exercicios: [], treinos: [] };
  assert.deepEqual(catalogoTreinos({ ...C, ocultos: ['relatorio', 'evolucao', 'medidas', 'relatorio'] }), { ...C, ocultos: ['evolucao', 'relatorio'] });
  for (const ocultos of [[], 'evolucao', null]) assert.deepEqual(catalogoTreinos({ ...C, ocultos }), C);
});

test('treino: vídeo na ficha em texto', () => {
  const { ficha } = lerFicha('# A\nSupino | 3x12 | https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3');
  assert.equal(ficha.treinos[0].ex[0].v, 'dQw4w9WgXcQ');
  assert.equal(fichaTexto(ficha), '# A\nSupino | 3x12 | https://youtu.be/dQw4w9WgXcQ');
  assert.deepEqual(lerFicha('# A\nSupino | https://youtu.be/x').erros, ['Linha 2: não entendi o link do YouTube.']);
});

test('treino: cadastro do root, do cadastro para a ficha e da ficha para o cadastro', () => {
  const C = { exercicios: [{ id: 'a', n: 'Supino', v: 'dQw4w9WgXcQ', s: 3 }, { id: 'b', n: 'Prancha' }], treinos: [{ id: 't', nome: 'A', ex: [{ e: 'a', s: 4, r: '10', i: 60 }, { e: 'b', par: true }] }] };
  assert.deepEqual(catalogoTreinos(C), C);
  const ruim = (muda) => { const c = structuredClone(C); muda(c); return catalogoTreinos(c); };
  assert.equal(ruim((c) => { c.exercicios[1].n = 'supino'; }), null, 'nome repetido');
  assert.equal(ruim((c) => { c.exercicios.pop(); }), null, 'exercício usado que não existe');
  assert.equal(ruim((c) => { c.exercicios[0].v = 'http://outro.com/x'; }), null, 'link que não é do YouTube');
  assert.equal(ruim((c) => { c.treinos[0].ex = []; }), null, 'treino vazio');
  const T = treinoPronto(C, C.treinos[0]);
  assert.deepEqual(T, { nome: 'A', ex: [{ n: 'Supino', s: 4, r: '10', i: 60 }, { n: 'Prancha', par: true }] });
  assert.deepEqual(comTreino(null, T), { treinos: [T] });
  // Trocar pelo cadastro novo mantém a carga e os outros treinos da pessoa.
  const F = { nome: 'Minha', treinos: [{ nome: 'a', ex: [{ n: 'supino', c: [20], u: 'lb' }] }, { nome: 'B', ex: [{ n: 'Rosca' }] }] };
  const N = comTreino(F, T);
  assert.deepEqual([N.nome, N.treinos.length, N.treinos[0].ex[0].c, N.treinos[0].ex[0].u, mesmoTreino(N.treinos[0], T)], ['Minha', 2, [20], 'lb', true]);
  // Vídeo posto no cadastro depois: aparece para quem já tem o treino, que continua sendo o mesmo; o link da pessoa vem antes.
  assert.deepEqual([videoDe(C, { n: 'supino' }), videoDe(C, { n: 'Supino', v: 'meu' }), videoDe(C, { n: 'Prancha' }), videoDe(null, { n: 'Supino' })], ['dQw4w9WgXcQ', 'meu', undefined, undefined]);
  assert.equal(videoDe(C, { n: 'HACK Machine' }), '/exercicios/agachamento-hack.mp4', 'sem link em lugar nenhum: o da casa');
  const arquivos = new Set(readdirSync(new URL('../frontend/exercicios/', import.meta.url)));
  assert.deepEqual(Object.entries(VIDEOS_EXERCICIOS).filter(([n, v]) => n !== n.toLowerCase() || !arquivos.has(`${v}.mp4`) || !arquivos.has(`${v}.jpg`)), [], 'todo exercício com vídeo e capa');
  assert.equal(mesmoTreino({ ...T, ex: T.ex.map((x) => ({ ...x, v: 'antigo' })) }, T), true);
  let i = 0;
  const D = fichaNoCatalogo(CATALOGO_VAZIO, lerFicha(TEXTO).ficha, () => 'n' + ++i);
  assert.deepEqual([D.exercicios.length, D.treinos.length, JSON.stringify(D).includes('"c"')], [5, 2, false]);
  assert.ok(catalogoTreinos(D));
  assert.deepEqual(fichaNoCatalogo(D, lerFicha(TEXTO).ficha, () => 'x'), D, 'trazer de novo não repete');
});

test('treino: modelos em grupos, pelo começo do nome do bloco', () => {
  const nomes = ['Hipertrofia', 'Avançado 2', 'Básico 2', 'miniband', 'BASICO', 'Intermediário', 'Calistenia em casa', 'Basicão', 'Vazio'];
  const C = { exercicios: [{ id: 'a', n: 'Supino' }], blocos: nomes.map((n, i) => ({ id: 'b' + i, n })), treinos: [...nomes.slice(0, -1).map((n, i) => ({ id: 't' + i, nome: n, b: 'b' + i, ex: [{ e: 'a' }] })), { id: 'z', nome: 'Z', ex: [{ e: 'a' }] }] };
  assert.deepEqual(gruposProntos(C).map((g) => [g.n, g.blocos.map((b) => b.n)]), [['Básico', ['Básico 2', 'BASICO']], ['Intermediário', ['Intermediário']], ['Avançado', ['Avançado 2']], ['Miniband', ['miniband']],
    ['Calistenia', ['Calistenia em casa']], ['Hipertrofia', ['Hipertrofia']], ['Basicão', ['Basicão']], ['', ['']]]);
});

test('treino: blocos de treinos prontos', () => {
  const ex = [{ e: 'a' }], C = { exercicios: [{ id: 'a', n: 'Supino' }], treinos: [{ id: 't', nome: 'A', ex }, { id: 'u', nome: 'B', ex }] };
  assert.deepEqual(blocosDe(C).map((b) => b.n), ['Básico', 'Intermediário']);
  const B = { ...C, blocos: [{ id: 'x', n: 'Básico' }, { id: 'y', n: 'Vazio' }], treinos: [C.treinos[0], { ...C.treinos[1], b: 'x' }] };
  assert.deepEqual(catalogoTreinos(B), B);
  assert.deepEqual(prontosPorBloco(B).map((b) => [b.n, b.treinos.map((t) => t.nome)]), [['Básico', ['B']], ['', ['A']]], 'bloco vazio não aparece; sem bloco, no fim');
  assert.equal(catalogoTreinos({ ...B, blocos: [{ id: 'y', n: 'Vazio' }] }), null, 'bloco que não existe');
  assert.equal(catalogoTreinos({ ...B, blocos: [...B.blocos, { id: 'z', n: 'básico' }] }), null, 'nome repetido');
  // Levar o bloco inteiro: sem ficha; somando (o que a pessoa já tem não muda); trocando (a carga do treino de mesmo nome continua).
  const D = { ...B, treinos: B.treinos.map((t) => ({ ...t, b: 'x' })) }, [bl] = prontosPorBloco(D);
  const minha = { nome: 'Minha', treinos: [{ nome: 'a', ex: [{ n: 'Supino', c: [20] }] }, { nome: 'Z', ex: [{ n: 'Rosca' }] }] };
  assert.deepEqual(comBloco(null, D, bl), { nome: 'Básico', treinos: [{ nome: 'A', ex: [{ n: 'Supino' }] }, { nome: 'B', ex: [{ n: 'Supino' }] }] });
  assert.deepEqual(comBloco(minha, D, bl), { nome: 'Minha', treinos: [...minha.treinos, { nome: 'B', ex: [{ n: 'Supino' }] }] });
  assert.deepEqual(comBloco(minha, D, bl, true), { nome: 'Básico', treinos: [{ nome: 'A', ex: [{ n: 'Supino', c: [20] }] }, { nome: 'B', ex: [{ n: 'Supino' }] }] });
  // Trazer a ficha: o nome dela vira o bloco dos novos e dos que estavam sem bloco; quem já tem bloco fica nele.
  let i = 0;
  const N = fichaNoCatalogo(B, { nome: 'Pesado', treinos: ['A', 'B', 'C'].map((nome) => ({ nome, ex: [{ n: 'Supino' }] })) }, () => 'n' + ++i);
  assert.ok(catalogoTreinos(N));
  assert.deepEqual(prontosPorBloco(N).map((b) => [b.n, b.treinos.map((t) => t.nome)]), [['Básico', ['B']], ['Pesado', ['A', 'C']]]);
});

import { treinosDoDia, emAndamento, duracaoMedia, textoDuracao } from '../shared/treino.js';

test('treino: início, fim e duração', () => {
  const [a] = treinosDoDia([{ t: 'A', h: '18:00', ini: '18:00:30', ex: [] }]);
  assert.deepEqual([a, emAndamento(a)], [{ t: 'A', h: '18:00', ini: '18:00:30', ex: [] }, true]);
  assert.equal(treinosDoDia([{ t: 'A', ini: '18:00:30', min: 60, ex: [] }]), undefined, 'finalizado sem exercício não fica');
  const [b] = treinosDoDia([{ t: 'A', ini: '99:00:00', min: 62, ex: [{ n: 'Supino' }] }]);
  assert.deepEqual([b, emAndamento(b)], [{ t: 'A', min: 62, ex: [{ n: 'Supino' }] }, false]);
  assert.equal(ultimoTreino([{ data: '2026-12-01', dados: { treinos: [a] } }], '2026-12-02', 'A'), null, 'só iniciado não conta como feito');
  const dias = [['2026-11-01', 10], ['2026-12-01', 50], ['2026-12-02', 61]].map(([data, min]) => ({ data, dados: { treinos: [{ t: 'A', min, ex: [{ n: 'x' }] }] } }));
  assert.deepEqual(duracaoMedia(dias, '2026-12-01', '2026-12-30'), { media: 56, n: 2 });
  assert.deepEqual([45, 60, 62].map(textoDuracao), ['45 min', '1 h', '1 h 2 min']);
});

import { lerReps, textoFeito, textoMudanca, relatorioTreinos } from '../shared/treino.js';

test('treino: repetições feitas', () => {
  assert.deepEqual(['', '12', '12,10,8', '12/10/8', '12 10 8', 'doze', '999', '12x'].map(lerReps), [[], [12], [12, 10, 8], [12, 10, 8], [12, 10, 8], null, null, null]);
  const ex = (e) => treinosDoDia([{ t: 'A', ex: [{ n: 'Supino', ...e }] }])[0].ex[0];
  assert.deepEqual(ex({ r: [12, 12, 12] }), { n: 'Supino', r: [12] });
  assert.deepEqual(ex({ r: [12, 10, 0] }), { n: 'Supino', r: [12, 10, 0] });
  for (const r of [[0], ['12'], [12.5], [999], 12, []]) assert.deepEqual(ex({ r }), { n: 'Supino' });
  assert.deepEqual([{ c: [20], r: [12, 10] }, { c: [20], r: [12] }, { c: [5, 7], r: [10, 8] }, { c: [5, 7.5], r: [10], u: 'lb' }, { c: [5, 7, 0], r: [10, 0, 6] }, { r: [12, 0] }, { c: [5, 7] }, {}].map(textoFeito),
    ['20 kg × 12/10', '20 kg × 12', '5 kg × 10 · 7 kg × 8', '5 lb × 10 · 7,5 lb × 10', '5 kg × 10 · 7 kg · sem peso × 6', '12/– reps', '5/7 kg', '']);
  // Pesos diferentes: as repetições do ponto são as do maior peso.
  const [E] = evolucaoCargas([{ data: '2026-12-01', dados: { treinos: [{ t: 'A', ex: [{ n: 'Supino', c: [5, 7], r: [10, 8] }] }] } }], '2026-12-02');
  assert.deepEqual(E.pontos, [{ data: '2026-12-01', v: 7, rep: 8, texto: '5 kg × 10 · 7 kg × 8' }]);
});

test('treino: evolução com repetições e relatório', () => {
  const dia = (data, t, min, ...ex) => ({ data, dados: { treinos: [{ t, ...(min ? { min } : {}), ex }] } });
  const dias = [
    dia('2026-10-01', 'A', 0, { n: 'Supino', c: [20] }, { n: 'Rosca', c: [10] }),
    dia('2026-12-01', 'A', 50, { n: 'Supino', c: [20], r: [8] }, { n: 'Flexão', r: [10, 8] }, { n: 'Remada', c: [30] }),
    dia('2026-12-08', 'a', 60, { n: 'supino', c: [20], r: [12, 10] }, { n: 'Flexão', r: [12] }, { n: 'Remada', c: [25] }),
    dia('2026-12-09', 'B', 0, { n: 'Rosca', c: [12] }, { n: 'Prancha' }),
    { data: '2026-12-10', dados: { treinos: [{ t: 'B', ini: '10:00:00', ex: [] }] } },
  ];
  const R = relatorioTreinos(dias, '2026-12-01', '2026-12-30');
  assert.deepEqual([R.dias, R.exercicios, R.media, R.treinos], [3, 8, 55, [{ t: 'A', n: 2 }, { t: 'B', n: 1 }]]);
  assert.deepEqual(R.subiu.map((e) => [e.n, e.un, textoMudanca(e)]), [['Flexão', 'rep', '+3 reps'], ['supino', 'kg', '+3 reps']]);
  assert.deepEqual(R.desceu.map((e) => [e.n, textoMudanca(e)]), [['Remada', '−5 kg']]);
  assert.deepEqual(R.recordes, [{ n: 'Rosca', texto: '12 kg' }]);
  assert.equal(relatorioTreinos(dias, '2026-01-01', '2026-01-30').dias, 0);
});

test('treino: gráfico com datas proporcionais, histórico todo e repetições', () => {
  const E = (...L) => evolucaoCargas(L.map(([data, c, r]) => ({ data, dados: { treinos: [{ t: 'A', ex: [{ n: 'X', ...(c ? { c: [c] } : {}), ...(r ? { r: [r] } : {}) }] }] } })), '2026-12-30')[0];
  const G = (...L) => { const g = pontosGrafico(E(...L)); return [g.un, g.pontos.map((p) => [p.v, p.pos])]; };
  assert.deepEqual(G(['2026-12-01', 20], ['2026-12-02', 22], ['2026-12-11', 26]), ['kg', [[20, 0], [22, 0.1], [26, 1]]]);
  assert.deepEqual(G(['2026-12-01', 30, 8], ['2026-12-06', 30], ['2026-12-11', 30, 12]), ['rep', [[8, 0], [12, 1]]]);
  assert.deepEqual(G(['2026-12-01', 30, 8], ['2026-12-11', 30, 8]), ['kg', [[30, 0], [30, 1]]]);
  assert.deepEqual(G(['2026-12-01', 30, 8], ['2026-12-11', 32, 6]), ['kg', [[30, 0], [32, 1]]]);
  assert.deepEqual(G(['2026-12-01', 0, 9]), ['rep', [[9, 0.5]]]);
  const longo = Array.from({ length: 30 }, (_, i) => [`2026-11-${String(i + 1).padStart(2, '0')}`, 20 + i]);
  assert.equal(pontosGrafico(E(...longo)).pontos.length, 30);
});

test('treino: peso e medidas do corpo', () => {
  assert.deepEqual([lerCorpo('peso', '72,54'), lerCorpo('peso', ''), lerCorpo('peso', '7'), lerCorpo('braco', '34'), lerCorpo('braco', 'abc')], [72.5, 0, null, 34, null]);
  assert.deepEqual(normalizarDia({ peso: 72.5, medidas: { cintura: 82.54, coxa: 500, braco: '34', outra: 3 } }), { peso: 72.5, medidas: { cintura: 82.5 } });
  assert.deepEqual(normalizarDia({ medidas: { coxa: 1 } }), {});
  const E = evolucaoCorpo([{ data: '2026-12-11', dados: { peso: 71, medidas: { cintura: 80 } } }, { data: '2026-12-01', dados: { peso: 72.5 } }, { data: '2027-01-01', dados: { peso: 60 } }], '2026-12-30');
  assert.deepEqual(E.map((e) => [e.k, e.ultima, textoMudanca(e), e.pontos.map((p) => p.pos)]), [['peso', 71, '−1,5 kg', [0, 1]], ['cintura', 80, '', [0.5]]]);
});

test('treino: pedido limpo, com o que falta, e a resposta sem cargas', () => {
  const P = { obj: 'forca', nivel: 'basico', dias: 3, onde: 'academia', dor: '  joelho \r\n', obs: '', lixo: 1 };
  assert.deepEqual(pedidoTreino(P), { obj: 'forca', nivel: 'basico', dias: 3, onde: 'academia', dor: 'joelho' });
  assert.equal(resumoPedido(P), 'Ganhar força · Básico · 3 dias por semana · Academia');
  assert.equal(pedidoTreino(undefined), null);
  for (const x of [{ obj: 'x' }, { nivel: '' }, { dias: '3' }, { dias: 8 }, { onde: null }, { obj: 'outro' }]) assert.ok(faltaNoPedido({ ...P, ...x }), JSON.stringify(x));
  assert.equal(pedidoTreino({ ...P, obs: 'x'.repeat(900) }).obs.length, 400);
  assert.equal(new Set(OBJETIVOS.map(([k]) => k)).size, OBJETIVOS.length);
  assert.equal(respostaTreino({ recado: ' ', ficha: { treinos: [] } }), null);
  assert.deepEqual(respostaTreino({ recado: ' Vá devagar ' }), { recado: 'Vá devagar' });
  assert.deepEqual(respostaTreino({ ficha: { treinos: [{ nome: 'A', ex: [{ n: 'Supino', s: 3, c: [20], u: 'lb' }] }] } }), { ficha: { treinos: [{ nome: 'A', ex: [{ n: 'Supino', s: 3 }] }] } });
});

test('treino: a ficha que chegou entra na da pessoa sem perder as cargas', () => {
  const F = { nome: 'Minha', treinos: [{ nome: 'A', ex: [{ n: 'Supino', s: 3, c: [20] }] }, { nome: 'B', ex: [{ n: 'Remada' }] }] };
  const N = { nome: 'Nova', treinos: [{ nome: 'a', ex: [{ n: 'supino', s: 4 }, { n: 'Prancha' }] }, { nome: 'C', ex: [{ n: 'Stiff' }] }] };
  const A = { nome: 'a', ex: [{ n: 'supino', s: 4, c: [20] }, { n: 'Prancha' }] };
  assert.deepEqual(comFicha(F, N, false), { nome: 'Minha', treinos: [A, F.treinos[1], N.treinos[1]] });
  assert.deepEqual(comFicha(F, N, true), { nome: 'Nova', treinos: [A, N.treinos[1]] });
  assert.deepEqual(comFicha(null, N, false), N);
});

test('treino: competição válida, o número de cada um e o placar com empate', () => {
  const D = { nome: '  Corrida  de janeiro ', tp: 'corrida', ini: '2027-01-01', fim: '2027-01-31' }, h = '2027-01-10';
  assert.deepEqual(disputaNova({ ...D, lixo: 1 }, h), { ...D, nome: 'Corrida de janeiro', descricao: '', regras: '', premio: '' });
  assert.equal(disputaNova({ ...D, premio: ' Um livro ', regras: 'x'.repeat(900) }, h).regras.length, 500);
  assert.ok(faltaNaDisputa(D, h, true), 'o de uma pessoa não começa no passado');
  assert.equal(faltaNaDisputa({ ...D, ini: h }, h, true), '');
  for (const x of [{ nome: ' ' }, { tp: 'peso' }, { ini: 'x' }, { ini: '2027-02-01' }, { fim: '2027-04-03' }, { fim: '2027-01-09' }, { fim: '2027-13-01' }]) assert.ok(faltaNaDisputa({ ...D, ...x }, h), JSON.stringify(x));
  assert.ok(faltaNaDisputa(undefined, h));
  assert.equal(faltaNaDisputa({ ...D, fim: '2027-04-02' }, h), '');
  const c = (tp, m) => ({ tp, m, s: 1800 });
  const dias = [{ data: '2026-12-31', dados: { corridas: [c('corrida', 9000)] } }, { data: '2027-01-01', dados: { corridas: [c('corrida', 5000), c('caminhada', 2000)] } },
    { data: '2027-01-02', dados: { treinos: [{ t: 'A', ex: [{ n: 'Supino' }] }], corridas: [c('corrida', 1500)] } }, { data: '2027-01-03', dados: { treinos: [{ t: 'A', ini: '10:00:00', ex: [] }] } },
    { data: '2027-01-11', dados: { corridas: [c('corrida', 700)] } }];
  assert.deepEqual(['corrida', 'caminhada', 'dias'].map((tp) => valorDisputa(dias, { ...D, tp }, h)), [6500, 2000, 2]);
  const P = [{ nome: 'Bia', v: 3000, eu: false }, { nome: 'Ana', v: 0, eu: true }, { nome: 'Caio', v: 3000, eu: false }];
  assert.deepEqual(posicoes(P).map((x) => [x.pos, x.nome]), [[1, 'Bia'], [1, 'Caio'], [3, 'Ana']]);
  assert.deepEqual(posicoes(P, 6500).map((x) => [x.pos, x.nome]), [[1, 'Ana'], [2, 'Bia'], [2, 'Caio']]);
  assert.deepEqual([[0, false, true], [2, false, true], [3, true, true], [1, false, false]].map(([joinhas, vale, tem]) => textoJoinhas({ joinhas, vale, tem }, 3)),
    ['👍 0 · faltam 3 joinhas para valer', '👍 2 · falta 1 joinha para valer', '✅ Valeu · 👍 3', 'Não valeu: faltou joinha']);
  assert.deepEqual([textoValor('corrida', 6500), textoValor('dias', 1)], ['6,5 km', '1 dia']);
  assert.deepEqual(['2026-12-31', h, '2027-01-31', '2027-02-01'].map((x) => textoPrazo(D, x)), ['começa amanhã', 'faltam 21 dias', 'termina hoje', 'terminou']);
});
