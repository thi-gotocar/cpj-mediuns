// Transparência: a corrente só vê o mês atual (banco falso, ASAAS desligado).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { transparencia } from '../api/_lib/transparencia.js';
import { db } from '../api/_lib/db.js';
import { mesBR } from '../shared/formato.js';

const atual = mesBR();
const [a, m] = atual.split('-').map(Number);
const passado = new Date(Date.UTC(a, m - 2, 1)).toISOString().slice(0, 7);

async function ver(permissoes, mes, publicada = true) {
  const rpc = db.rpc;
  const chave = process.env.ASAAS_MENSALIDADE_API_KEY;
  delete process.env.ASAAS_MENSALIDADE_API_KEY;
  const lidos = [];
  db.rpc = async (f, p) => {
    if (f === 'transparencia_corrente') return [];
    lidos.push(p.mes);
    return {
      config: { publicada, inicio: passado, saldoInicial: 100, campos: { debitos: ['Luz'], creditos: [] } }, asaas: [],
      meses: [{ mes: passado, debitos: [{ nome: 'Luz', valor: 30 }], aporte: 0 }, { mes: atual, debitos: [{ nome: 'Luz', valor: 20 }], aporte: 0 }],
    };
  };
  try { return { ...(await transparencia({ permissoes }, { mes })), lidos }; } finally {
    db.rpc = rpc;
    if (chave !== undefined) process.env.ASAAS_MENSALIDADE_API_KEY = chave;
  }
}

test('corrente: só o mês atual, mesmo pedindo outro, e só o resultado do mês, sem saldo', async () => {
  const r = await ver([], passado);
  assert.deepEqual([r.mes, r.meses, r.lidos], [atual, [atual], [atual]]);
  assert.deepEqual([r.totalDebitos, r.resultado], [20, -20]);
  for (const k of ['saldo', 'saldoAnterior', 'saldoParcial']) assert.ok(!(k in r), k);
  await assert.rejects(ver([], atual, false), { status: 403 });
});

test('quem tem a aba no perfil (Ver ou Editar) continua vendo todos os meses', async () => {
  for (const p of ['transparencia:ver', 'transparencia:editar']) {
    const r = await ver([p], passado, false);
    assert.deepEqual([r.mes, r.meses, r.totalDebitos, r.saldoAnterior, r.saldo], [passado, [atual, passado], 30, 100, 70]);
  }
});
