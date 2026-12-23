// Testes de integração da API: Iemanjá e Festa de Iemanjá.
// Roda pelo test/api.test.js (ordem e banco compartilhados): veja test/api/contexto.js.

import { caso, assert, api, ADMIN, USER, RESP } from './contexto.js';

caso(22, 'iemanjá: Detalhes do evento — só os admins do evento escrevem, quem vê o evento lê', async () => {
  const iem = (tok, b) => api('POST', '/api/oferendas', tok, { acao: 'iemanja', ...b });
  const ev = (await api('GET', '/api/oferendas?lista=iemanja', ADMIN)).json.eventos.find((e) => !e.encerradoEm);
  assert.equal(ev.detalhes, '');
  assert.equal((await iem(USER, { op: 'detalhes', id: ev.id, detalhes: 'Oi' })).status, 403);
  assert.equal((await iem(ADMIN, { op: 'detalhes', id: ev.id, detalhes: Array(11).fill('x').join('\n') })).status, 400, 'mais de 10 linhas');
  const r = await iem(ADMIN, { op: 'detalhes', id: ev.id, detalhes: 'Roupa branca.  \nPraia às 6h\n' });
  assert.equal(r.status, 200);
  assert.equal(r.json.eventos.find((e) => e.id === ev.id).detalhes, 'Roupa branca.\nPraia às 6h');
  await iem(ADMIN, { op: 'visivel', id: ev.id, visivel: true });
  assert.equal((await api('GET', '/api/oferendas?lista=iemanja', USER)).json.eventos.find((e) => e.id === ev.id).detalhes, 'Roupa branca.\nPraia às 6h');
  await iem(ADMIN, { op: 'visivel', id: ev.id, visivel: ev.visivel });
  assert.equal((await iem(ADMIN, { op: 'detalhes', id: ev.id, detalhes: '' })).json.eventos.find((e) => e.id === ev.id).detalhes, '');
});

caso(23, 'iemanjá: cada pessoa do grupo vem com a lista dela (a turma do aluno)', async () => {
  const iem = (b) => api('POST', '/api/oferendas', ADMIN, { acao: 'iemanja', ...b });
  const t09 = (await api('GET', '/api/pessoas?lista=alunos', ADMIN)).json.turmas.find((t) => t.nome === 'Turma 09').id;
  const al = (await api('POST', '/api/pessoas', ADMIN, { acao: 'alunos', nome: 'Aluno da Praia', turmaId: t09 })).json.alunos.find((a) => a.nome === 'Aluno da Praia');
  const ev = (await api('GET', '/api/oferendas?lista=iemanja', ADMIN)).json.eventos.find((e) => !e.encerradoEm);
  const g = ev.grupos[0];
  const r = await iem({ op: 'adicionar', grupoId: g.id, chave: 'a:' + al.id });
  assert.equal(r.status, 200);
  assert.equal(r.json.eventos.find((e) => e.id === ev.id).grupos[0].membros.find((m) => m.chave === 'a:' + al.id).lista, 'Turma 09');
  await iem({ op: 'retirar', grupoId: g.id, chave: 'a:' + al.id });
});

caso(75, 'iemanjá: item de Todos do grupo (no cadastro ou no combo) não é assumido por ninguém', async () => {
  const iem = (b) => api('POST', '/api/oferendas', ADMIN, { acao: 'iemanja', ...b });
  const lido = (await api('GET', '/api/oferendas?lista=iemanja', ADMIN)).json;
  const ev = lido.eventos.find((e) => !e.encerradoEm);
  const g = ev.grupos[0];
  const { chave } = lido.candidatos.corrente[0];
  await iem({ op: 'adicionar', grupoId: g.id, chave });
  const grupo = (r) => r.json.eventos.find((e) => e.id === ev.id).grupos.find((x) => x.id === g.id);
  let r = await iem({ op: 'item', grupoId: g.id, nome: 'Vela de todos', quantidade: 1, unidade: 'unidade', todos: true });
  const vela = grupo(r).itens.find((i) => i.nome === 'Vela de todos');
  assert.equal(vela.todos, true);
  assert.equal((await iem({ op: 'assumirPor', itemId: vela.id, chave, quantidade: 1 })).status, 400, 'item de todos não é assumido');
  r = await iem({ op: 'item', grupoId: g.id, nome: 'Rosa do combo', quantidade: 2, unidade: 'unidade' });
  const rosa = grupo(r).itens.find((i) => i.nome === 'Rosa do combo');
  await iem({ op: 'assumirPor', itemId: rosa.id, chave, quantidade: 1 });
  r = await iem({ op: 'itemTodos', itemId: rosa.id, todos: true });
  const rosaTodos = grupo(r).itens.find((i) => i.id === rosa.id);
  assert.equal(rosaTodos.todos, true);
  assert.deepEqual(rosaTodos.doacoes, [], 'quem tinha assumido sai');
  r = await iem({ op: 'itemTodos', itemId: rosa.id, todos: false });
  assert.equal(grupo(r).itens.find((i) => i.id === rosa.id).todos, false);
  await iem({ op: 'excluirItem', itemId: vela.id });
  await iem({ op: 'excluirItem', itemId: rosa.id });
  await iem({ op: 'retirar', grupoId: g.id, chave });
});

caso(76, 'iemanjá: com algum item assumido, o sorteio não pode mais ser cancelado', async () => {
  const iem = (b) => api('POST', '/api/oferendas', ADMIN, { acao: 'iemanja', ...b });
  const lido = (await api('GET', '/api/oferendas?lista=iemanja', ADMIN)).json;
  const ev = lido.eventos.find((e) => !e.encerradoEm);
  const g = ev.grupos[0];
  const { chave } = lido.candidatos.corrente[0];
  await iem({ op: 'adicionar', grupoId: g.id, chave });
  const r = await iem({ op: 'item', grupoId: g.id, nome: 'Rosas da trava', quantidade: 2, unidade: 'unidade' });
  const item = r.json.eventos.find((e) => e.id === ev.id).grupos[0].itens.find((i) => i.nome === 'Rosas da trava');
  assert.equal((await iem({ op: 'assumirPor', itemId: item.id, chave, quantidade: 1 })).status, 200);
  const nao = await iem({ op: 'cancelarSorteio', id: ev.id });
  assert.equal(nao.status, 400);
  assert.match(nao.json.erro, /não pode mais ser cancelado/);
  await iem({ op: 'assumirPor', itemId: item.id, chave, quantidade: 0 });
  assert.equal((await iem({ op: 'cancelarSorteio', id: ev.id })).status, 200, 'sem item assumido, cancela');
  await iem({ op: 'excluirItem', itemId: item.id });
  await iem({ op: 'retirar', grupoId: g.id, chave });
});

caso(77, 'iemanjá: trocar duas pessoas de oferenda; não troca no mesmo grupo nem quem já assumiu item', async () => {
  const iem = (b) => api('POST', '/api/oferendas', ADMIN, { acao: 'iemanja', ...b });
  const lido = (await api('GET', '/api/oferendas?lista=iemanja', ADMIN)).json;
  const ev = lido.eventos.find((e) => !e.encerradoEm);
  const [g0, g1] = ev.grupos;
  const [p1, p2, p3] = lido.candidatos.corrente.slice(-3).map((p) => p.chave);
  await iem({ op: 'adicionar', grupoId: g0.id, chave: p1 });
  await iem({ op: 'adicionar', grupoId: g0.id, chave: p3 });
  await iem({ op: 'adicionar', grupoId: g1.id, chave: p2 });
  assert.equal((await iem({ op: 'trocar', id: ev.id, a: p1, b: p3 })).status, 400, 'mesmo grupo');
  const r = await iem({ op: 'trocar', id: ev.id, a: p1, b: p2 });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const gs = r.json.eventos.find((e) => e.id === ev.id).grupos;
  assert.ok(gs.find((g) => g.id === g1.id).membros.some((m) => m.chave === p1), 'p1 foi para o grupo 1');
  assert.ok(gs.find((g) => g.id === g0.id).membros.some((m) => m.chave === p2), 'p2 foi para o grupo 0');
  const it = (await iem({ op: 'item', grupoId: g1.id, nome: 'Item da troca', quantidade: 1, unidade: 'unidade' })).json.eventos.find((e) => e.id === ev.id).grupos.find((g) => g.id === g1.id).itens.find((i) => i.nome === 'Item da troca');
  await iem({ op: 'assumirPor', itemId: it.id, chave: p1, quantidade: 1 });
  assert.equal((await iem({ op: 'trocar', id: ev.id, a: p1, b: p2 })).status, 400, 'quem assumiu item não troca');
  await iem({ op: 'assumirPor', itemId: it.id, chave: p1, quantidade: 0 });
  await iem({ op: 'excluirItem', itemId: it.id });
  await iem({ op: 'retirar', grupoId: g1.id, chave: p1 });
  await iem({ op: 'retirar', grupoId: g0.id, chave: p2 });
  await iem({ op: 'retirar', grupoId: g0.id, chave: p3 });
});

caso(80, 'iemanjá: vai / não vai — o admin marca qualquer um do grupo; cada um marca só a si mesmo', async () => {
  const iem = (b, tok = ADMIN) => api('POST', '/api/oferendas', tok, { acao: 'iemanja', ...b });
  const lido = (await api('GET', '/api/oferendas?lista=iemanja', ADMIN)).json;
  const ev = lido.eventos.find((e) => !e.encerradoEm);
  await iem({ op: 'visivel', id: ev.id, visivel: true });
  const eu = (await api('GET', '/api/oferendas?lista=iemanja', USER)).json.eu.chave;
  const grupoDe = (r, chave) => r.json.eventos.find((e) => e.id === ev.id).grupos.find((g) => g.membros.some((m) => m.chave === chave));
  const vaiDe = (r, chave) => grupoDe(r, chave).membros.find((m) => m.chave === chave).vai;
  const usados = new Set(ev.grupos.flatMap((g) => g.membros.map((m) => m.chave)));
  const outro = lido.candidatos.corrente.find((p) => !usados.has(p.chave) && p.chave !== eu).chave;
  const grupoId = ev.grupos[0].id;
  let r = await iem({ op: 'adicionar', grupoId, chave: outro });
  assert.equal(vaiDe(r, outro), null, 'entra sem resposta');
  r = await iem({ op: 'vai', grupoId, chave: outro, vai: false });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(vaiDe(r, outro), false);
  assert.equal(vaiDe(await iem({ op: 'vai', grupoId, chave: outro, vai: null }), outro), null);
  assert.equal((await iem({ op: 'vai', grupoId, chave: outro, vai: 'sim' })).status, 400);
  assert.equal((await iem({ op: 'vai', grupoId, chave: 'p:ninguem', vai: true })).status, 404);
  assert.equal((await iem({ op: 'vai', grupoId, chave: outro, vai: true }, USER)).status, 403, 'não marca os outros');
  const meuGrupo = ev.grupos.find((g) => g.membros.some((m) => m.chave === eu))?.id;
  if (!meuGrupo) assert.equal((await iem({ op: 'adicionar', grupoId, chave: eu })).status, 200);
  r = await iem({ op: 'vai', grupoId: meuGrupo || grupoId, chave: eu, vai: true }, USER);
  assert.equal(r.status, 200, 'marca a si mesmo: ' + JSON.stringify(r.json));
  assert.equal(vaiDe(r, eu), true);
  if (!meuGrupo) await iem({ op: 'retirar', grupoId, chave: eu });
  await iem({ op: 'retirar', grupoId, chave: outro });
});

caso(81, 'iemanjá: transporte — admin cria, puxa a corrente, adiciona alguém, marca pago e pulseira; só o root exclui', async () => {
  const iem = (b, tok = ADMIN) => api('POST', '/api/oferendas', tok, { acao: 'iemanja', ...b });
  const ev = (await api('GET', '/api/oferendas?lista=iemanja', ADMIN)).json.eventos.find((e) => !e.encerradoEm);
  assert.equal((await iem({ op: 'transporteSalvar', id: ev.id, descricao: 'Van 1' })).status, 400, 'sem responsável');
  let r = await iem({ op: 'transporteSalvar', id: ev.id, descricao: 'Van 1', responsavelId: RESP() });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const t = r.json.eventos.find((e) => e.id === ev.id).transportes.find((x) => x.descricao === 'Van 1');
  assert.equal(t.responsavel, 'Ana');
  r = await iem({ op: 'transporteIncluir', id: ev.id, transporteId: t.id, grupo: 'corrente' });
  const pessoas = r.json.eventos.find((e) => e.id === ev.id).transportes.find((x) => x.id === t.id).pessoas;
  assert.ok(pessoas.length > 0 && pessoas.every((p) => ['Corrente', 'Curimba'].includes(p.lista)));
  r = await iem({ op: 'transporteIncluir', id: ev.id, transporteId: t.id, nome: 'Visitante da Van' });
  const vis = r.json.eventos.find((e) => e.id === ev.id).transportes.find((x) => x.id === t.id).pessoas.find((p) => p.nome === 'Visitante da Van');
  assert.equal(vis.lista, 'Avulsos');
  r = await iem({ op: 'transportePessoa', id: ev.id, transporteId: t.id, chave: vis.chave, pago: true });
  r = await iem({ op: 'transportePessoa', id: ev.id, transporteId: t.id, chave: vis.chave, pulseira: true });
  const v2 = r.json.eventos.find((e) => e.id === ev.id).transportes.find((x) => x.id === t.id).pessoas.find((p) => p.chave === vis.chave);
  assert.deepEqual([v2.pago, v2.pulseira], [true, true]);
  assert.equal((await iem({ op: 'transportePessoa', id: ev.id, transporteId: t.id, chave: vis.chave, remover: true })).status, 200);
  r = await iem({ op: 'transporteExcluir', id: ev.id, transporteId: t.id });
  assert.equal(r.status, 200);
  assert.equal(r.json.eventos.find((e) => e.id === ev.id).transportes.length, 0);
});

caso(82, 'iemanjá: transporte — admin define vagas, valor e descrição; quem está logado pede a vaga até lotar e desiste enquanto não pagou', async () => {
  const iem = (b, tok = ADMIN) => api('POST', '/api/oferendas', tok, { acao: 'iemanja', ...b });
  const ev = (await api('GET', '/api/oferendas?lista=iemanja', ADMIN)).json.eventos.find((e) => !e.encerradoEm);
  await iem({ op: 'visivel', id: ev.id, visivel: true });
  const tr = (r, id) => r.json.eventos.find((e) => e.id === ev.id).transportes.find((x) => x.id === id);
  assert.equal((await iem({ op: 'transporteSalvar', id: ev.id, descricao: 'Van 2', responsavelId: RESP(), vagas: 0 })).status, 400, 'vagas 0');
  assert.equal((await iem({ op: 'transporteSalvar', id: ev.id, descricao: 'Van 2', responsavelId: RESP(), valor: -1 })).status, 400, 'valor negativo');
  assert.equal((await iem({ op: 'transporteSalvar', id: ev.id, descricao: 'Van 2', responsavelId: RESP(), detalhes: 'x'.repeat(501) })).status, 400, 'descrição longa');
  let r = await iem({ op: 'transporteSalvar', id: ev.id, descricao: 'Van 2', responsavelId: RESP() });
  const id = r.json.eventos.find((e) => e.id === ev.id).transportes.find((x) => x.descricao === 'Van 2').id;
  assert.deepEqual([tr(r, id).vagas, tr(r, id).valor, tr(r, id).detalhes], [null, null, '']);
  // Sem vagas definidas, ninguém pede vaga; o USER não edita o transporte.
  assert.equal((await iem({ op: 'transporteVaga', id: ev.id, transporteId: id }, USER)).status, 400);
  assert.equal((await iem({ op: 'transporteSalvar', id: ev.id, transporteId: id, descricao: 'Van 2', responsavelId: RESP(), vagas: 5 }, USER)).status, 403);
  r = await iem({ op: 'transporteSalvar', id: ev.id, transporteId: id, descricao: 'Van 2', responsavelId: RESP(), vagas: 1, valor: 45.5, detalhes: 'Saída 5h30  \nVolta 13h\n' });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual([tr(r, id).vagas, tr(r, id).valor, tr(r, id).detalhes], [1, 45.5, 'Saída 5h30\nVolta 13h']);
  // O USER vê o transporte e pede a vaga: entra marcado como candidato, com a chave dele.
  r = await iem({ op: 'transporteVaga', id: ev.id, transporteId: id }, USER);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const eu = r.json.eu.chave;
  const minha = tr(r, id).pessoas.find((p) => p.chave === eu);
  assert.deepEqual([!!minha.nome, minha.candidato, minha.pago], [true, true, false]);
  assert.equal((await iem({ op: 'transporteVaga', id: ev.id, transporteId: id }, USER)).status, 400, 'já está');
  // Lotado: nem o root (que também pode pedir vaga) entra; o admin ainda põe alguém à mão.
  assert.match((await iem({ op: 'transporteVaga', id: ev.id, transporteId: id })).json.erro || '', /vagas|cadastro/);
  // O USER não mexe no status dos outros; desiste enquanto não pagou, e depois de pago só o admin tira.
  assert.equal((await iem({ op: 'transportePessoa', id: ev.id, transporteId: id, chave: eu, pago: true }, USER)).status, 403);
  await iem({ op: 'transportePessoa', id: ev.id, transporteId: id, chave: eu, pago: true });
  assert.equal((await iem({ op: 'transporteVaga', id: ev.id, transporteId: id, sair: true }, USER)).status, 400, 'pago não desiste');
  await iem({ op: 'transportePessoa', id: ev.id, transporteId: id, chave: eu, pago: false });
  r = await iem({ op: 'transporteVaga', id: ev.id, transporteId: id, sair: true }, USER);
  assert.equal(r.status, 200);
  assert.equal(tr(r, id).pessoas.length, 0);
  // Uma vaga por evento: quem já está noutro transporte do evento não pede outra.
  r = await iem({ op: 'transporteSalvar', id: ev.id, descricao: 'Van 3', responsavelId: RESP(), vagas: 10 });
  const id3 = r.json.eventos.find((e) => e.id === ev.id).transportes.find((x) => x.descricao === 'Van 3').id;
  // Já posto pelo admin pelo nome (Avulsos): também conta como já estar no transporte.
  r = await iem({ op: 'transporteIncluir', id: ev.id, transporteId: id3, nome: minha.nome });
  const avulso = tr(r, id3).pessoas.find((p) => p.lista === 'Avulsos');
  assert.match((await iem({ op: 'transporteVaga', id: ev.id, transporteId: id3 }, USER)).json.erro, /já está/i);
  await iem({ op: 'transportePessoa', id: ev.id, transporteId: id3, chave: avulso.chave, remover: true });
  await iem({ op: 'transporteVaga', id: ev.id, transporteId: id3 }, USER);
  assert.match((await iem({ op: 'transporteVaga', id: ev.id, transporteId: id }, USER)).json.erro, /outro|já está/i);
  // Evento oculto: quem não é admin nem vê, nem pede vaga.
  await iem({ op: 'visivel', id: ev.id, visivel: false });
  assert.equal((await iem({ op: 'transporteVaga', id: ev.id, transporteId: id3, sair: true }, USER)).status, 404);
  await iem({ op: 'transporteExcluir', id: ev.id, transporteId: id });
  await iem({ op: 'transporteExcluir', id: ev.id, transporteId: id3 });
  await iem({ op: 'visivel', id: ev.id, visivel: ev.visivel });
});

caso(127, 'Festa de Iemanjá com ?guardado=1: responde do banco, sem chamar o ASAAS', async () => {
  const fetchReal = globalThis.fetch;
  const nomes = ['ASAAS_COMPRAS_API_KEY', 'ASAAS_COMPRAS_API_URL'];
  const env = Object.fromEntries(nomes.map((k) => [k, process.env[k]]));
  Object.assign(process.env, { ASAAS_COMPRAS_API_KEY: 'chave-teste', ASAAS_COMPRAS_API_URL: 'http://asaas.teste/v3' });
  try {
    globalThis.fetch = async (url, op) => { assert.ok(!String(url).startsWith('http://asaas.teste'), 'não chama o ASAAS'); return fetchReal(url, op); };
    assert.equal((await api('GET', '/api/oferendas?lista=festaIemanja&guardado=1', ADMIN)).status, 200);
  } finally {
    globalThis.fetch = fetchReal;
    for (const k of nomes) if (env[k] === undefined) delete process.env[k]; else process.env[k] = env[k];
  }
});

caso(137, 'v253: sub-aba nova nasce no modelo da Iemanjá — vazia, oculta e com o próprio evento', async () => {
  const of = (b, t = ADMIN) => api('POST', '/api/oferendas', t, b);
  const iem = (b, t = ADMIN) => of({ acao: 'iemanja', ...b }, t);
  const ler = async (t = ADMIN) => (await api('GET', '/api/oferendas?lista=iemanja', t)).json.eventos;
  const antes = await ler();
  assert.equal((await of({ acao: 'abaSalvar', nome: 'Festa de Ogum' })).status, 400, 'sem a data');
  assert.equal((await of({ acao: 'abaSalvar', nome: 'Festa de Ogum', data: '2027-04-23' }, USER)).status, 403);
  const criada = await of({ acao: 'abaSalvar', nome: 'Festa de Ogum', data: '2027-04-23' });
  assert.equal(criada.status, 200, JSON.stringify(criada.json));
  const aba = criada.json.abas.find((a) => a.nome === 'Festa de Ogum');
  assert.deepEqual([aba.modelo, aba.iemanja, aba.visivel], [true, false, false]);
  assert.notEqual((await of({ acao: 'abaSalvar', nome: 'festa de ogum', data: '2027-04-23' })).status, 200, 'nome repetido');

  const depois = await ler();
  const ev = depois.find((e) => e.abaId === aba.id);
  assert.deepEqual([ev.nome, ev.abaNome, ev.data, ev.visivel, ev.grupos.length], ['Festa de Ogum', 'Festa de Ogum', '2027-04-23', false, 5]);
  assert.ok(ev.grupos.every((g) => !g.nome && !g.membros.length && !g.itens.length));
  assert.deepEqual(ev.categorias, antes.find((e) => !e.abaId)?.categorias ?? []);
  assert.deepEqual(depois.filter((e) => !e.abaId), antes, 'a Iemanjá não muda');

  // Um evento em andamento por sub-aba; sub-aba que não é do modelo não recebe evento nem o modelo recebe lista de oferenda.
  assert.notEqual((await iem({ op: 'novo', abaId: aba.id, data: '2027-04-24' })).status, 200);
  const lista = criada.json.abas.find((a) => !a.modelo && !a.iemanja && !a.convites);
  assert.equal((await iem({ op: 'novo', abaId: lista.id, data: '2027-04-24' })).status, 400);
  assert.equal((await of({ acao: 'salvar', titulo: 'X', data: '2027-04-23', responsavelId: RESP(), abaId: aba.id })).status, 400);

  // Oculta: a corrente não recebe nem o nome. Visível: recebe os dois.
  const doUser = async () => [(await ler(USER)).some((e) => e.abaId === aba.id), (await api('GET', '/api/oferendas', USER)).json.abas.some((a) => a.id === aba.id)];
  assert.deepEqual(await doUser(), [false, false]);
  await iem({ op: 'visivel', id: ev.id, visivel: true });
  assert.deepEqual(await doUser(), [true, true]);

  // Com item, não sai; vazia de novo, sai com o evento dela.
  const comItem = await iem({ op: 'item', grupoId: ev.grupos[0].id, nome: 'Vela', quantidade: 1, unidade: '' });
  assert.equal(comItem.status, 200, JSON.stringify(comItem.json));
  assert.notEqual((await of({ acao: 'abaExcluir', id: aba.id })).status, 200);
  await iem({ op: 'excluirItem', itemId: comItem.json.eventos.find((e) => e.id === ev.id).grupos[0].itens[0].id });
  const renomeada = await of({ acao: 'abaSalvar', id: aba.id, nome: 'Ogum' });
  assert.equal(renomeada.json.abas.find((a) => a.id === aba.id).nome, 'Ogum');
  assert.equal((await of({ acao: 'abaExcluir', id: aba.id })).status, 200);
  assert.deepEqual(await ler(), antes);

  // A Iemanjá também muda de nome (o evento leva o nome novo) e não sai enquanto tem algo dentro.
  const iemAba = criada.json.abas.find((a) => a.iemanja);
  assert.equal((await of({ acao: 'abaSalvar', id: iemAba.id, nome: 'Mãe Iemanjá' })).json.abas.find((a) => a.iemanja).nome, 'Mãe Iemanjá');
  assert.ok((await ler()).filter((e) => !e.abaId).every((e) => e.abaNome === 'Mãe Iemanjá'));
  await of({ acao: 'abaSalvar', id: iemAba.id, nome: iemAba.nome });
  const g = antes.find((e) => !e.abaId && !e.encerradoEm).grupos[0];
  const cheio = (await iem({ op: 'item', grupoId: g.id, nome: 'Rosa do teste', quantidade: 1, unidade: '' })).json.eventos.flatMap((e) => e.grupos).find((x) => x.id === g.id);
  assert.notEqual((await of({ acao: 'abaExcluir', id: iemAba.id })).status, 200);
  await iem({ op: 'excluirItem', itemId: cheio.itens.find((i) => i.nome === 'Rosa do teste').id });
  assert.deepEqual(await ler(), antes);
});
