// Testes de integração da API: aba Reformas.
// Roda pelo test/api.test.js (ordem e banco compartilhados): veja test/api/contexto.js.

import { caso, assert, sql, api, ADMIN, tokenCorrente, cadastroPorNome } from './contexto.js';

caso(128, 'reformas: visibilidade, root x administrador da aba, itens, aportes e saldo', async () => {
  const ler = (tok) => api('GET', '/api/giras?lista=reformas', tok);
  const op = (tok, corpo) => api('POST', '/api/giras', tok, { acao: 'reformas', ...corpo });
  const ana = await tokenCorrente('Ana');
  const anaId = cadastroPorNome('pessoas', 'Ana')[0];
  const mariaId = cadastroPorNome('pessoas', 'Dona Maria')[0];
  const dona = await tokenCorrente('Dona Maria');
  try {
    // Começa oculta: a corrente comum não vê; o root vê.
    assert.equal((await ler(ana)).status, 403);
    assert.equal((await api('GET', '/api/auth/me', ana)).json.reformasPublicada, false);
    let r = await ler(ADMIN);
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.deepEqual([r.json.publicada, r.json.podeEditar, r.json.ehRoot, r.json.saldo], [false, true, true, 0]);
    assert.ok(r.json.pessoas.some((p) => p.id === anaId), 'o editor recebe a corrente para os combos');

    // Corrente comum não edita; com a aba visível, vê (sem a lista de pessoas).
    assert.equal((await op(ana, { op: 'publicar', publicada: true })).status, 403);
    assert.equal((await op(ana, { op: 'itemAdd', nome: 'Telhado', valor: 100, data: '2026-01-10', status: 'backlog' })).status, 403);
    assert.equal((await op(ADMIN, { op: 'publicar', publicada: 'sim' })).status, 400);
    assert.equal((await op(ADMIN, { op: 'publicar', publicada: true })).json.publicada, true);
    r = await ler(ana);
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.deepEqual([r.json.podeEditar, r.json.ehRoot, 'pessoas' in r.json, 'aportes' in r.json], [false, false, false, false]);
    const me = (await api('GET', '/api/auth/me', ana)).json;
    assert.deepEqual([me.reformasPublicada, me.reformasAdmin], [true, false]);
    assert.equal((await op(ana, { op: 'mensagem', texto: 'oi' })).status, 403);

    // Aportes: só o root. Valor > 0.
    assert.equal((await op(ADMIN, { op: 'aporteAdd', valor: 0, nome: 'Zé', data: '2026-01-05' })).status, 400);
    assert.equal((await op(ADMIN, { op: 'aporteAdd', valor: 10, nome: '', data: '2026-01-05' })).status, 400);
    r = await op(ADMIN, { op: 'aporteAdd', valor: '1000,50', nome: 'Zé', data: '2026-01-05' });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.deepEqual([r.json.totalAportes, r.json.aportes.length, r.json.aportes[0].nome], [1000.5, 1, 'Zé']);
    const aporteId = r.json.aportes[0].id;
    await op(ADMIN, { op: 'aporteAdd', valor: 200, nome: 'Maria', data: '2026-02-01' });

    // Administrador da aba (Ana): só o root adiciona; ela edita itens, mas não cadastra aporte nem mexe em admins.
    assert.equal((await op(ana, { op: 'adminAdd', pessoaId: anaId })).status, 403);
    assert.equal((await op(ADMIN, { op: 'adminAdd', pessoaId: '00000000-0000-4000-8000-000000000000' })).status, 400);
    r = await op(ADMIN, { op: 'adminAdd', pessoaId: anaId });
    assert.deepEqual(r.json.admins.map((a) => a.id), [anaId]);
    assert.deepEqual((await api('GET', '/api/auth/me', ana)).json.reformasAdmin, true);
    assert.equal((await op(ana, { op: 'aporteAdd', valor: 50, nome: 'X', data: '2026-02-02' })).status, 403);
    assert.equal((await op(ana, { op: 'adminRem', pessoaId: anaId })).status, 403);
    assert.equal((await op(ana, { op: 'mensagem', texto: 'x'.repeat(1001) })).status, 400);
    assert.equal((await op(ana, { op: 'mensagem', texto: 'Obra do telhado\nem março' })).json.mensagem, 'Obra do telhado\nem março');
    r = await op(ana, { op: 'itemAdd', nome: 'Telhado', valor: 300, data: '2026-01-10', status: 'andamento', responsavelId: mariaId });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal(r.json.podeEditar, true);
    assert.equal(r.json.itens[0].responsavelNome, 'Dona Maria');
    assert.equal((await op(ana, { op: 'itemAdd', nome: 'Pintura', valor: 50, data: '2026-01-11', status: 'feito' })).status, 400);
    assert.equal((await op(ana, { op: 'itemAdd', nome: 'Pintura', valor: -1, data: '2026-01-11', status: 'backlog' })).status, 400);
    r = await op(ana, { op: 'itemAdd', nome: 'Pintura', valor: 1000, data: '2026-01-11', status: 'backlog' });
    // Saldo = aportes (1200,50) − todos os itens (1300), qualquer status; pode ficar negativo.
    assert.deepEqual([r.json.totalAportes, r.json.totalItens, r.json.saldo], [1200.5, 1300, -99.5]);

    // Editar muda só o que vem; responsavelId null limpa.
    const tel = r.json.itens.find((i) => i.nome === 'Telhado').id;
    r = await op(ana, { op: 'itemEditar', id: tel, status: 'concluido', responsavelId: null });
    const t = r.json.itens.find((i) => i.id === tel);
    assert.deepEqual([t.status, t.valor, t.nome, t.responsavelId, t.responsavelNome], ['concluido', 300, 'Telhado', null, null]);
    assert.equal((await op(ana, { op: 'itemEditar', id: '00000000-0000-4000-8000-000000000000', nome: 'Z' })).status, 404);
    r = await op(ana, { op: 'itemRem', id: tel });
    assert.deepEqual([r.json.itens.length, r.json.saldo], [1, 200.5]);

    // O root remove aporte; a corrente e o admin da aba (sem ser root) não recebem a lista de aportes nem excluem.
    assert.equal('aportes' in r.json, false, 'admin da aba (não root) não recebe a lista de aportes');
    assert.equal((await op(dona, { op: 'itemRem', id: r.json.itens[0].id })).status, 403);
    assert.equal((await op(ana, { op: 'aporteRem', id: aporteId })).status, 403);
    r = await op(ADMIN, { op: 'aporteRem', id: aporteId });
    assert.deepEqual([r.json.aportes.length, r.json.saldo], [1, -800]);
    assert.equal((await op(ADMIN, { op: 'nada' })).status, 400);

    // Desligada de novo: volta a ser só dos editores.
    await op(ADMIN, { op: 'publicar', publicada: false });
    assert.equal((await ler(dona)).status, 403);
    assert.equal((await ler(ana)).status, 200, 'administrador da aba vê mesmo oculta');
  } finally {
    sql(`update sistema set valor = '{"publicada":false,"mensagem":"","admins":[]}' where chave = 'reformas'`);
    sql('delete from reformas_aportes');
    sql('delete from reformas_itens');
  }
});
