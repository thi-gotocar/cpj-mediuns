// Transparência: a corrente só vê os meses que o root escolheu (sem escolha, o atual) (banco falso, ASAAS desligado).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { transparencia, acaoTransparencia, leituraVale, ehDoacao } from '../api/_lib/transparencia.js';
import { db } from '../api/_lib/db.js';
import { mesBR } from '../shared/formato.js';

const atual = mesBR();
const [a, m] = atual.split('-').map(Number);
const passado = new Date(Date.UTC(a, m - 2, 1)).toISOString().slice(0, 7);

async function ver(permissoes, mes, publicada = true, extra = {}, acao = null) {
  const rpc = db.rpc;
  const chave = process.env.ASAAS_MENSALIDADE_API_KEY;
  delete process.env.ASAAS_MENSALIDADE_API_KEY;
  const lidos = [];
  const salvos = [];
  db.rpc = async (f, p) => {
    if (f === 'transparencia_corrente') return [];
    if (f === 'transparencia_config_salvar') { salvos.push(p.config); extra = p.config; return {}; }
    lidos.push(p?.mes);
    return {
      config: { publicada, inicio: passado, saldoInicial: 100, campos: { debitos: ['Luz'], creditos: [] }, ...extra }, asaas: [],
      meses: [{ mes: passado, debitos: [{ nome: 'Luz', valor: 30 }], aporte: 0 }, { mes: atual, debitos: [{ nome: 'Luz', valor: 20 }], aporte: 0 }],
    };
  };
  try { return { ...(await (acao ? acaoTransparencia({ permissoes }, { ...acao, mes }, {}) : transparencia({ permissoes }, { mes }))), lidos, salvos }; } finally {
    db.rpc = rpc;
    if (chave !== undefined) process.env.ASAAS_MENSALIDADE_API_KEY = chave;
  }
}

test('corrente: só o mês atual, mesmo pedindo outro, e só o resultado do mês, sem saldo', async () => {
  const r = await ver([], passado);
  assert.deepEqual([r.mes, r.meses], [atual, [atual]]);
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

test('corrente: vê os meses que o root escolheu, sempre sem saldo', async () => {
  const dois = await ver([], passado, true, { mesesCorrente: [passado] });
  assert.deepEqual([dois.mes, dois.meses, dois.totalDebitos, 'saldo' in dois, dois.config], [passado, [atual, passado], 30, false, null]);
  // Sem o atual: abre no liberado, mesmo pedindo o atual.
  const so = await ver([], atual, true, { mesAtualCorrente: false, mesesCorrente: [passado] });
  assert.deepEqual([so.mes, so.meses, so.totalDebitos], [passado, [passado], 30]);
  await assert.rejects(ver([], atual, true, { mesAtualCorrente: false, mesesCorrente: ['2000-01'] }), { status: 403 });
});

test('só o root escolhe os meses da corrente; ao menos um fica marcado e o resto da configuração não muda', async () => {
  const root = ['usuarios:gerenciar', 'transparencia:ver', 'transparencia:editar'];
  const escolha = { op: 'config', mesAtualCorrente: false, mesesCorrente: [passado] };
  const r = await ver(root, atual, true, {}, escolha);
  assert.deepEqual([r.config.mesAtualCorrente, r.config.mesesCorrente, r.meses], [false, [passado], [atual, passado]]);
  assert.deepEqual([r.salvos[0].publicada, r.salvos[0].saldoInicial, r.salvos[0].inicio], [true, 100, passado]);
  await assert.rejects(ver(['transparencia:editar'], atual, true, {}, escolha), { status: 403 });
  await assert.rejects(ver(root, atual, true, {}, { op: 'config', mesAtualCorrente: false, mesesCorrente: [] }), { status: 400 });
  await assert.rejects(ver(root, atual, true, {}, { op: 'config', mesesCorrente: ['2999-01'] }), { status: 400 });
});

test('doação: a descrição configurada (Pix direto) ou a feita pelo app; Compras e mensalidade não', () => {
  const pix = 'Cobrança gerada automaticamente a partir de Pix recebido.';
  assert.ok(ehDoacao(pix.toUpperCase(), pix));
  for (const d of ['CPJ · Doação · pedido nº 12', 'Casa Nova · Doação · pedido nº 7']) assert.ok(ehDoacao(d, pix) && ehDoacao(d, ''), d);
  for (const d of ['CPJ · Compras · pedido nº 12', 'Mensalidade', '', null]) assert.ok(!ehDoacao(d, pix) && !ehDoacao(d, ''), String(d));
});

test('ASAAS: só o mês atual e o anterior são relidos (1 vez por dia); os mais antigos ficam com a leitura guardada', () => {
  const vale = (lido, mes, agora) => leituraVale(new Date(lido + '-03:00').toISOString(), mes, new Date(agora + '-03:00'));
  for (const mes of ['2026-12', '2026-11']) {
    assert.equal(vale('2026-12-20T09:30:00', mes, '2026-12-21T08:59:00'), true, mes);
    assert.equal(vale('2026-12-20T09:30:00', mes, '2026-12-21T09:01:00'), false, mes);
  }
  assert.equal(vale('2026-11-01T10:00:00', '2026-10', '2026-12-21T12:00:00'), true, 'antigo, lido depois de terminar');
  assert.equal(vale('2026-10-10T10:00:00', '2026-10', '2026-12-21T12:00:00'), false, 'antigo, lido pela metade: relê uma vez');
  assert.equal(vale('2026-12-10T10:00:00', '2025-12', '2027-01-05T12:00:00'), true, 'virada do ano');
  assert.equal(vale('2026-12-10T10:00:00', '2026-12', '2027-01-05T12:00:00'), false, 'dezembro ainda é o anterior em janeiro');
  assert.equal(leituraVale(null, '2026-10'), false, 'nunca lido');
});
