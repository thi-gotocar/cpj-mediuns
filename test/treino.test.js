// Testes das regras de Treinos (sem banco): a ficha em texto, o registro do dia e a evolução.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerFicha, fichaTexto, fichaEm, ultimaCarga, ultimoTreino, evolucaoCargas, textoCarga, lerCarga } from '../shared/treino.js';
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
