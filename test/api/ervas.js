// Testes de integração da API: compra coletiva de ervas.
// Roda pelo test/api.test.js (ordem e banco compartilhados): veja test/api/contexto.js.

import { caso, assert, sql, api, ADMIN, USER, tokenCorrente } from './contexto.js';

caso(31, 'ervas: admin cadastra, todos escolhem, frete dividido, lista fechada', async () => {
  const add = (nome, preco) => api('POST', '/api/ervas', ADMIN, { acao: 'salvarErva', nome, preco });
  assert.equal((await add('Arruda', '5,00')).status, 200);
  assert.equal((await add('Guiné', 7.5)).status, 200);
  assert.equal((await add('arruda', 1)).status, 400);           // nome repetido
  assert.equal((await add('Erva', -1)).status, 400);
  // Preço é opcional no cadastro.
  const semPreco = (await add('Espada de São Jorge', '')).json;
  assert.equal(semPreco.ervas.find((x) => x.nome === 'Espada de São Jorge').preco, null);
  const espada = semPreco.ervas.find((x) => x.nome === 'Espada de São Jorge');
  assert.equal((await api('POST', '/api/ervas', ADMIN, { acao: 'salvarErva', id: espada.id, nome: espada.nome, preco: 'R$ 4,50' })).json
    .ervas.find((x) => x.id === espada.id).preco, 4.5);
  await api('POST', '/api/ervas', ADMIN, { acao: 'excluirErva', id: espada.id });
  assert.equal((await api('POST', '/api/ervas', USER, { acao: 'salvarErva', nome: 'X', preco: 1 })).status, 403);
  // Nome da gira e data do evento do pedido: só o admin altera; todos veem.
  assert.equal((await api('POST', '/api/ervas', USER, { acao: 'config', gira: 'X' })).status, 403);
  assert.equal((await api('POST', '/api/ervas', ADMIN, { acao: 'config', data: '2026-02-30' })).status, 400);
  const ev = (await api('POST', '/api/ervas', ADMIN, { acao: 'config', gira: ' Gira de  Caboclo ', data: '2026-11-07' })).json;
  assert.deepEqual([ev.gira, ev.data], ['Gira de Caboclo', '2026-11-07']);
  assert.equal((await api('GET', '/api/ervas', USER)).json.gira, 'Gira de Caboclo');
  let e = (await api('POST', '/api/ervas', ADMIN, { acao: 'config', frete: '12' })).json;
  assert.equal(e.frete, 12);
  const [arruda, guine] = ['Arruda', 'Guiné'].map((n) => e.ervas.find((x) => x.nome === n));
  // Bloco Compra: quantidade e preço de cada erva de uma vez; o cadastro sem preço mantém o preço.
  const compra = (b, tok = ADMIN) => api('POST', '/api/ervas', tok, { acao: 'salvarCompra', gira: 'Gira de Caboclo', data: '2026-11-07', frete: '12', ...b });
  assert.equal((await compra({ itens: [] }, USER)).status, 403);
  assert.equal((await compra({ itens: [{ id: arruda.id, quantidade: -1, preco: '' }] })).status, 400);
  e = (await compra({ itens: [{ id: arruda.id, quantidade: 4, preco: '5,00' }, { id: guine.id, quantidade: 0, preco: 7.5 }] })).json;
  assert.deepEqual([arruda.id, guine.id].map((id) => e.ervas.find((x) => x.id === id)).map((x) => [x.qtdCompra, x.preco]), [[4, 5], [0, 7.5]]);
  e = (await api('POST', '/api/ervas', ADMIN, { acao: 'salvarErva', id: arruda.id, nome: 'Arruda' })).json;
  assert.equal(e.ervas.find((x) => x.id === arruda.id).preco, 5);
  // Pessoas por porção (vazio = uma porção atende todos); sem o campo, o cadastro mantém.
  const serve = (v) => api('POST', '/api/ervas', ADMIN, { acao: 'salvarErva', id: arruda.id, nome: 'Arruda', pessoasPorcao: v });
  assert.equal((await serve(0)).status, 400);
  assert.equal((await serve('6')).json.ervas.find((x) => x.id === arruda.id).pessoasPorcao, 6);
  assert.equal(e.ervas.find((x) => x.id === arruda.id).pessoasPorcao ?? null, null);
  assert.equal((await api('POST', '/api/ervas', ADMIN, { acao: 'salvarErva', id: arruda.id, nome: 'Arruda' })).json.ervas.find((x) => x.id === arruda.id).pessoasPorcao, 6);
  assert.equal((await serve('')).json.ervas.find((x) => x.id === arruda.id).pessoasPorcao, null);
  // Volta a quantidade para 0: daqui em diante cada erva custa uma porção.
  e = (await compra({ itens: [{ id: arruda.id, quantidade: 0, preco: '5,00' }, { id: guine.id, quantidade: 0, preco: 7.5 }] })).json;

  const maria = (await tokenCorrente('Maria'));
  const r1 = await api('PUT', '/api/ervas', maria, { itens: [{ ervaId: arruda.id, quantidade: 2 }] });
  assert.equal(r1.status, 200, JSON.stringify(r1.json));
  assert.deepEqual(r1.json.minhas, [{ ervaId: arruda.id, quantidade: 2 }]);
  assert.equal(r1.json.pedidos.pessoas.length, 1, 'todos veem o andamento dos pedidos');
  // Mesmo nome, outro aparelho: continua as mesmas escolhas.
  const maria2 = (await tokenCorrente('maria'));
  assert.deepEqual((await api('GET', '/api/ervas', maria2)).json.minhas, [{ ervaId: arruda.id, quantidade: 2 }]);
  assert.equal((await api('PUT', '/api/ervas', USER, { itens: [{ ervaId: guine.id, quantidade: 1 }] })).status, 200);
  const visto = (await api('GET', '/api/ervas', maria)).json.pedidos.pessoas;
  assert.ok(visto.some((p) => p.chave.startsWith('p:') && p.nome === 'Maria'), 'a corrente fica no cadastro da pessoa');
  assert.equal(visto.length, 2);
  assert.deepEqual(visto.map((p) => p.nome).sort(), ['', 'Maria'], 'quem não é admin não vê o nome dos outros');
  assert.equal((await api('PUT', '/api/ervas', USER, { itens: [{ ervaId: guine.id, quantidade: 0 }] })).status, 400);

  // Quem tem conta aparece com o nome cadastrado atual, mesmo se mudar depois.
  const ze = (await api('GET', '/api/usuarios', ADMIN)).json.find((u) => u.email === 'user@corrente.org');
  await api('PATCH', '/api/pessoas/' + ze.pessoaId, ADMIN, { nome: 'José Carlos' });
  e = (await api('GET', '/api/ervas', ADMIN)).json;
  assert.deepEqual(e.pedidos.pessoas.map((p) => p.nome), ['José Carlos', 'Maria']);
  assert.equal(e.pedidos.pessoas.length, 2);
  assert.deepEqual(e.pedidos.pessoas.map((p) => p.frete), [600, 600]);
  assert.equal(e.pedidos.totalGeral, 500 + 750 + 1200, 'cada erva é dividida entre quem a escolheu');

  await api('POST', '/api/ervas', ADMIN, { acao: 'config', aberta: false });
  const fechado = await api('PUT', '/api/ervas', maria, { itens: [] });
  assert.equal(fechado.status, 400);
  assert.match(fechado.json.erro, /fechada/);
  // Lista fechada: nem o admin altera pedidos, Compra ou cadastro; só reabre (ou começa nova compra).
  const admFechado = [
    await api('PUT', '/api/ervas', ADMIN, { para: { pessoaId: (await api('GET', '/api/pessoas', ADMIN)).json.find((p) => p.nome === 'Bruno').id }, itens: [{ ervaId: arruda.id, quantidade: 1 }] }),
    await api('POST', '/api/ervas', ADMIN, { acao: 'salvarCompra', gira: '', data: '', frete: '12', itens: [] }),
    await api('POST', '/api/ervas', ADMIN, { acao: 'salvarErva', id: arruda.id, nome: 'Arruda' }),
    await api('POST', '/api/ervas', ADMIN, { acao: 'excluirErva', id: guine.id }),
    await api('POST', '/api/ervas', ADMIN, { acao: 'config', frete: '1' }),
  ];
  assert.deepEqual(admFechado.map((x) => x.status), [400, 400, 400, 400, 400]);
  assert.match(admFechado[0].json.erro, /fechada/);
  assert.equal((await api('POST', '/api/ervas', ADMIN, { acao: 'config', aberta: true })).json.aberta, true);

  // Pedido escolhendo a pessoa cadastrada (combo): fica no cadastro dela.
  const bru = (await api('GET', '/api/pessoas', ADMIN)).json.find((p) => p.nome === 'Bruno');
  e = (await api('PUT', '/api/ervas', ADMIN, { para: { pessoaId: bru.id }, itens: [{ ervaId: arruda.id, quantidade: 1 }] })).json;
  assert.ok(e.pedidos.pessoas.some((p) => p.chave === 'p:' + bru.id && p.nome === 'Bruno'));
  e = (await api('PUT', '/api/ervas', ADMIN, { para: { chave: 'p:' + bru.id }, itens: [] })).json;
  assert.ok(!e.pedidos.pessoas.some((p) => p.nome === 'Bruno'));
  // Só pessoas da corrente pedem ervas: o admin pede pela pessoa da corrente (id); nome digitado não vale mais.
  const mariaId = (await api('GET', '/api/pessoas', ADMIN)).json.find((p) => p.nome === 'Maria').id;
  assert.equal((await api('PUT', '/api/ervas', USER, { para: { pessoaId: mariaId }, itens: [{ ervaId: arruda.id, quantidade: 1 }] })).status, 403);
  assert.equal((await api('PUT', '/api/ervas', ADMIN, { para: { nome: 'Dona Rosa' }, itens: [{ ervaId: arruda.id, quantidade: 3 }] })).status, 400);
  // O admin sem cadastro na corrente não pede para si.
  assert.equal((await api('PUT', '/api/ervas', ADMIN, { itens: [{ ervaId: arruda.id, quantidade: 1 }] })).status, 403);
  e = (await api('PUT', '/api/ervas', ADMIN, { para: { pessoaId: mariaId }, itens: [{ ervaId: guine.id, quantidade: 1 }] })).json;
  assert.deepEqual(e.minhas, [], 'o pedido do admin não muda');
  assert.deepEqual((await api('GET', '/api/ervas', maria)).json.minhas, [{ ervaId: guine.id, quantidade: 1 }]);
  // Pedido antigo de fora da corrente: só diminui ou apaga.
  sql(`insert into ervas_escolhas (pessoa_chave, pessoa_nome, erva_id, quantidade) values ('n:dona rosa', 'Dona Rosa', '${arruda.id}', 3)`);
  assert.equal((await api('PUT', '/api/ervas', ADMIN, { para: { chave: 'n:dona rosa' }, itens: [{ ervaId: arruda.id, quantidade: 4 }] })).status, 400);
  assert.equal((await api('PUT', '/api/ervas', ADMIN, { para: { chave: 'n:dona rosa' }, itens: [{ ervaId: guine.id, quantidade: 1 }] })).status, 400);
  e = (await api('PUT', '/api/ervas', ADMIN, { para: { chave: 'n:dona rosa' }, itens: [{ ervaId: arruda.id, quantidade: 2 }] })).json;
  assert.equal(e.pedidos.pessoas.find((p) => p.nome === 'Dona Rosa').itens[0].quantidade, 2);
  e = (await api('PUT', '/api/ervas', ADMIN, { para: { chave: 'n:dona rosa' }, itens: [] })).json;
  assert.ok(!e.pedidos.pessoas.some((p) => p.nome === 'Dona Rosa'), 'lista vazia apaga o pedido');
  assert.equal((await api('PUT', '/api/ervas', ADMIN, { para: { chave: 'n:ninguem' }, itens: [] })).status, 400);

  // Excluir a erva remove as escolhas dela; nova compra limpa tudo e reabre.
  e = (await api('POST', '/api/ervas', ADMIN, { acao: 'excluirErva', id: guine.id })).json;
  assert.equal(e.pedidos.pessoas.length, 0, 'Maria e José só tinham Guiné');
  e = (await api('POST', '/api/ervas', ADMIN, { acao: 'novaCompra' })).json;
  assert.equal(e.aberta, true);
  assert.equal(e.pedidos.pessoas.length, 0);
  assert.equal(e.ervas.length, 1);
  assert.equal(e.ervas[0].qtdCompra, 0, 'nova compra zera as quantidades da compra');
});

caso(32, 'ervas: encerrar a compra guarda no histórico e começa uma nova', async () => {
  const H = () => api('GET', '/api/ervas?lista=historico', ADMIN);
  assert.equal((await api('GET', '/api/ervas?lista=historico', USER)).status, 403);
  const antes = (await H()).json.length;
  // Sem pedidos nem quantidade na compra: não há o que guardar.
  assert.equal((await api('POST', '/api/ervas', ADMIN, { acao: 'encerrarCompra' })).status, 400);
  let e = (await api('POST', '/api/ervas', ADMIN, { acao: 'salvarErva', nome: 'Alfazema' })).json;
  const alf = e.ervas.find((x) => x.nome === 'Alfazema');
  await api('POST', '/api/ervas', ADMIN, { acao: 'salvarCompra', gira: 'Gira de Exu', data: '2026-11-14', frete: '60', itens: [{ id: alf.id, quantidade: 0, preco: '30' }] });
  await api('PUT', '/api/ervas', USER, { itens: [{ ervaId: alf.id, quantidade: 1 }] });
  assert.equal((await api('POST', '/api/ervas', USER, { acao: 'encerrarCompra' })).status, 403);
  e = (await api('POST', '/api/ervas', ADMIN, { acao: 'encerrarCompra' })).json;
  assert.equal(e.pedidos.pessoas.length, 0, 'a nova compra começa sem pedidos');
  assert.equal(e.aberta, true);
  const hs = (await H()).json;
  assert.equal(hs.length, antes + 1);
  const c = hs[0];
  assert.deepEqual([c.gira, c.data], ['Gira de Exu', '2026-11-14']);
  assert.deepEqual(c.resumo.compra.map((x) => [x.nome, x.corrente, x.pedido, x.valor]), [['Alfazema', 1, 1, 3000]]);
  assert.equal(c.resumo.totalCompra, 3000 + 6000);
  assert.equal(c.resumo.pessoas.length, 1);
  assert.equal(c.resumo.totalCobranca, 9000);
  await api('POST', '/api/ervas', ADMIN, { acao: 'excluirErva', id: alf.id });
});

caso(33, 'ervas: fechar a lista guarda a compra atual no histórico; reabrir e fechar atualiza; descartar tira', async () => {
  const H = async () => (await api('GET', '/api/ervas?lista=historico', ADMIN)).json;
  const cfg = (aberta) => api('POST', '/api/ervas', ADMIN, { acao: 'config', aberta });
  const antes = (await H()).length;
  let e = (await api('POST', '/api/ervas', ADMIN, { acao: 'salvarErva', nome: 'Manjericão' })).json;
  const man = e.ervas.find((x) => x.nome === 'Manjericão');
  await api('POST', '/api/ervas', ADMIN, { acao: 'salvarCompra', gira: '', data: '', frete: '60', itens: [{ id: man.id, quantidade: 0, preco: '10' }] });
  await api('PUT', '/api/ervas', USER, { itens: [{ ervaId: man.id, quantidade: 1 }] });
  await cfg(false);
  let hs = await H();
  assert.equal(hs.length, antes + 1, 'fechar guardou');
  assert.equal(hs[0].atual, true, 'é a compra atual');
  assert.equal(hs[0].resumo.compra[0].valor, 1000);
  // Reabre (a compra continua na tela), muda o preço e fecha de novo: atualiza a mesma linha.
  e = (await cfg(true)).json;
  assert.equal(e.pedidos.pessoas.length, 1, 'reaberta, o pedido continua');
  await api('POST', '/api/ervas', ADMIN, { acao: 'salvarCompra', gira: '', data: '', frete: '60', itens: [{ id: man.id, quantidade: 0, preco: '12' }] });
  await cfg(false);
  hs = await H();
  assert.equal(hs.length, antes + 1, 'não duplicou');
  assert.equal(hs[0].resumo.compra[0].valor, 1200);
  // Descartar tira do histórico.
  await api('POST', '/api/ervas', ADMIN, { acao: 'novaCompra' });
  assert.equal((await H()).length, antes);
  // Fechar e depois encerrar: fica uma linha só, que deixa de ser a atual.
  await api('PUT', '/api/ervas', USER, { itens: [{ ervaId: man.id, quantidade: 1 }] });
  await cfg(false);
  await api('POST', '/api/ervas', ADMIN, { acao: 'encerrarCompra' });
  hs = await H();
  assert.equal(hs.length, antes + 1);
  assert.equal(hs[0].atual, false);
  // Mesmo nome de gira e mesma data de uma compra do histórico (ex.: reabriu e alterou): atualiza aquela, não repete.
  const encerrada = hs[0];
  await api('PUT', '/api/ervas', USER, { itens: [{ ervaId: man.id, quantidade: 2 }] });
  assert.equal((await cfg(false)).status, 200);
  hs = await H();
  assert.equal(hs.length, antes + 1, 'não repetiu nome + data');
  assert.equal(hs[0].id, encerrada.id, 'atualizou a mesma linha');
  assert.equal(hs[0].atual, true);
  assert.equal(hs[0].resumo.compra[0].corrente, 2);
  // Mudar o nome da compra atual (reabrindo): a mesma linha do histórico muda de nome.
  await cfg(true);
  await api('POST', '/api/ervas', ADMIN, { acao: 'salvarCompra', gira: 'Gira de Oxóssi', data: '2026-12-05', frete: '60', itens: [{ id: man.id, quantidade: 0, preco: '12' }] });
  await cfg(false);
  assert.equal((await H()).length, antes + 1, 'a compra atual mudou de nome: continua uma linha só');
  assert.equal((await H())[0].gira, 'Gira de Oxóssi');
  await api('POST', '/api/ervas', ADMIN, { acao: 'novaCompra' });
  await api('POST', '/api/ervas', ADMIN, { acao: 'excluirErva', id: man.id });
});

caso(35, 'ervas: admin passa um pedido com nome errado para uma pessoa da corrente', async () => {
  const lista = (await api('GET', '/api/ervas', ADMIN)).json;
  const erva = lista.ervas[0];
  sql(`insert into ervas_escolhas (pessoa_chave, pessoa_nome, erva_id, quantidade) values ('n:carlinha', 'Carlinha', '${erva.id}', 3)`);
  const carla = (await api('GET', '/api/pessoas', ADMIN)).json.find((p) => p.nome === 'Carla');
  assert.equal((await api('POST', '/api/ervas', USER, { acao: 'reatribuir', chave: 'n:carlinha', pessoaId: carla.id })).status, 403);
  const e = (await api('POST', '/api/ervas', ADMIN, { acao: 'reatribuir', chave: 'n:carlinha', pessoaId: carla.id })).json;
  assert.ok(!e.pedidos.pessoas.some((p) => p.chave === 'n:carlinha'));
  const ped = e.pedidos.pessoas.find((p) => p.chave === 'p:' + carla.id);
  assert.deepEqual([ped.nome, ped.itens[0].quantidade], ['Carla', 3]);
  const tok = (await tokenCorrente('Carla'));
  assert.deepEqual((await api('GET', '/api/ervas', tok)).json.minhas, [{ ervaId: erva.id, quantidade: 3 }], 'a Carla vê o pedido ao entrar');
  await api('PUT', '/api/ervas', ADMIN, { para: { chave: 'p:' + carla.id }, itens: [] });
});

caso(51, 'ervas: com a aba desligada, só quem administra entra', async () => {
  const publicar = (publicada, tok = ADMIN) => api('POST', '/api/ervas', tok, { acao: 'publicar', publicada });
  assert.equal((await publicar(false, USER)).status, 403);
  assert.equal((await publicar(false)).json.publicada, false);
  assert.equal((await api('GET', '/api/ervas', USER)).status, 403);
  assert.equal((await api('GET', '/api/ervas', ADMIN)).status, 200);
  assert.equal((await publicar(true)).json.publicada, true);
  assert.equal((await api('GET', '/api/ervas', USER)).status, 200);
});

caso(115, 'v174: ervas — quem já pagou (marca, desmarca, vale com a lista fechada e a Nova compra limpa)', async () => {
  assert.equal((await api('GET', '/api/ervas?lista=pagos', USER)).status, 403);
  assert.equal((await api('POST', '/api/ervas', USER, { acao: 'pago', chave: 'p:x', pago: true })).status, 403);
  assert.equal((await api('POST', '/api/ervas', ADMIN, { acao: 'pago', chave: 'p:x', pago: 'sim' })).status, 400);
  await api('POST', '/api/ervas', ADMIN, { acao: 'config', aberta: false });
  let r = await api('POST', '/api/ervas', ADMIN, { acao: 'pago', chave: 'p:teste-pago', pago: true });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(r.json.pagos, ['p:teste-pago']);
  assert.deepEqual((await api('GET', '/api/ervas?lista=pagos', ADMIN)).json.pagos, ['p:teste-pago']);
  r = await api('POST', '/api/ervas', ADMIN, { acao: 'pago', chave: 'p:teste-pago', pago: false });
  assert.deepEqual(r.json.pagos, []);
  await api('POST', '/api/ervas', ADMIN, { acao: 'pago', chave: 'p:teste-pago', pago: true });
  await api('POST', '/api/ervas', ADMIN, { acao: 'novaCompra' });
  assert.deepEqual((await api('GET', '/api/ervas?lista=pagos', ADMIN)).json.pagos, [], 'a Nova compra começa sem ninguém pago');
});
