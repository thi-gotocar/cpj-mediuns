// Testes de integração da API: Compras (guias), Pedidos, doações e PDFs.
// Roda pelo test/api.test.js (ordem e banco compartilhados): veja test/api/contexto.js.

import { caso, assert, sql, api, base, ADMIN, USER, tokenCorrente, tokenAluno } from './contexto.js';

caso(73, 'pedidos de guias: aba escondida até publicar; grupos, itens, pedir baixa o estoque, encerrar e novo número', async () => {
  const gu = (tok, b) => api('POST', '/api/oferendas', tok, { acao: 'guias', ...b });
  const ler = (tok) => api('GET', '/api/oferendas?lista=guias', tok);
  assert.equal((await ler(USER)).status, 403, 'aba começa escondida para quem não administra');
  assert.equal((await gu(USER, { op: 'publicar', publicada: true })).status, 403);
  let G = (await gu(ADMIN, { op: 'grupo', descricao: '  Guias  de  Oxóssi ' })).json;
  const g = G.grupos.find((x) => x.descricao === 'Guias de Oxóssi');
  assert.ok(g?.visivel);
  assert.equal((await gu(ADMIN, { op: 'item', grupoId: g.id, descricao: 'Guia verde', quantidade: 3, valor: 'abc' })).status, 400);
  G = (await gu(ADMIN, { op: 'item', grupoId: g.id, descricao: 'Guia verde', quantidade: 3, valor: '25,50' })).json;
  const it = G.grupos.find((x) => x.id === g.id).itens[0];
  assert.equal(it.valor, 25.5);
  // Na aba Geral: nasce desligado; o interruptor liga e desliga sem mexer no resto.
  assert.equal(it.geral, false);
  G = (await gu(ADMIN, { op: 'item', id: it.id, geral: true })).json;
  assert.equal(G.grupos.find((x) => x.id === g.id).itens[0].geral, true);
  assert.equal(G.grupos.find((x) => x.id === g.id).itens[0].valor, 25.5);
  G = (await gu(ADMIN, { op: 'item', id: it.id, geral: false })).json;
  assert.equal(G.grupos.find((x) => x.id === g.id).itens[0].geral, false);
  // Foto: a resposta leva só a versão (fotoV); a imagem vem pelo link próprio, como JPEG, com cache longo.
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(200, 7)]).toString('base64');
  G = (await gu(ADMIN, { op: 'item', id: it.id, foto: jpeg })).json;
  const comFoto = G.grupos.find((x) => x.id === g.id).itens.find((i) => i.id === it.id);
  assert.equal(comFoto.foto, undefined, 'a foto não vai na resposta');
  assert.match(comFoto.fotoV, /^[0-9a-f]{10}$/);
  assert.equal(comFoto.fotoV, sql(`select substr(md5(foto), 1, 10) from guias_itens where id = '${it.id}'`), 'a versão guardada é a mesma de antes (os links não mudam)');
  const img = await fetch(`${base}/api/oferendas?lista=guiaFoto&id=${it.id}&v=${comFoto.fotoV}`);
  assert.equal(img.status, 200);
  assert.equal(img.headers.get('content-type'), 'image/jpeg');
  assert.match(img.headers.get('cache-control'), /immutable/);
  assert.equal(Buffer.from(await img.arrayBuffer()).toString('base64'), jpeg);
  G = (await gu(ADMIN, { op: 'item', id: it.id, foto: null })).json;
  assert.equal(G.grupos.find((x) => x.id === g.id).itens.find((i) => i.id === it.id).fotoV, null, 'sem foto, sem versão');
  assert.equal((await fetch(`${base}/api/oferendas?lista=guiaFoto&id=${it.id}`)).status, 404);
  G = (await gu(ADMIN, { op: 'item', grupoId: g.id, descricao: 'Guia oculta', quantidade: 5, valor: 10, visivel: false })).json;
  const oculto = G.grupos.find((x) => x.id === g.id).itens.find((i) => i.descricao === 'Guia oculta');
  assert.equal(G.grupos.find((x) => x.id === g.id).aberto, 1, 'o primeiro grupo fica com o pedido nº 1, que já começa aberto');
  assert.equal((await gu(ADMIN, { op: 'publicar', publicada: true })).json.publicada, true);
  assert.equal((await api('GET', '/api/auth/me', USER)).json.guiasPublicada, true);

  let U = (await ler(USER)).json;
  assert.equal(U.admin, false);
  assert.equal(U.pedidos, undefined, 'quem não administra não recebe os pedidos dos outros');
  assert.deepEqual(U.grupos.find((x) => x.id === g.id).itens.map((i) => i.descricao), ['Guia verde'], 'item oculto não aparece');
  assert.equal((await gu(USER, { op: 'pedir', itemId: oculto.id, quantidade: 1 })).status, 400);
  assert.equal((await gu(USER, { op: 'pedir', itemId: it.id, quantidade: 4 })).status, 400, 'não passa do disponível');
  U = (await gu(USER, { op: 'pedir', itemId: it.id, quantidade: 2 })).json;
  assert.equal(U.grupos.find((x) => x.id === g.id).itens[0].quantidade, 1, 'estoque baixou');
  U = (await gu(USER, { op: 'pedir', itemId: it.id, quantidade: 1 })).json;
  assert.deepEqual(U.meus.map((l) => [l.pedido, l.descricao, l.quantidade, l.valor]), [[1, 'Guias de Oxóssi · Guia verde', 3, 25.5]], 'pedir de novo soma na mesma linha; a linha leva o nome do grupo');
  assert.equal((await gu(USER, { op: 'pedir', itemId: it.id, quantidade: 1 })).status, 400, 'esgotou');
  assert.equal((await gu(USER, { op: 'cancelar', id: U.meus[0].id })).status, 403, 'cancelar só pelo admin');

  G = (await ler(ADMIN)).json;
  const linha = G.pedidos[0].linhas[0];
  // Quem não administra recebe do banco só as próprias linhas (e os pedidos em que tem linha); o admin, tudo.
  assert.equal(sql(`select jsonb_array_length(guias_estado('{"chave":"ninguem"}') -> 'pedidos')`), '0', 'sem linhas, sem pedidos');
  assert.equal(sql(`select jsonb_array_length(guias_estado(jsonb_build_object('chave', '${linha.chave}')) -> 'pedidos' -> 0 -> 'linhas')`), '1');
  assert.equal(sql(`select jsonb_array_length(guias_estado() -> 'pedidos')`), String(G.pedidos.length));
  // A caixinha de ok saiu do Painel: a operação não existe mais.
  assert.equal((await gu(ADMIN, { op: 'ok', id: linha.id, ok: true })).status, 400);
  // Sub-aba Pedidos: só quem administra; uma entrada por linha, com pagamento e andamento (começa pendente).
  assert.equal((await api('GET', '/api/oferendas?lista=pedidos', USER)).status, 403);
  assert.equal((await gu(USER, { op: 'andamento', id: linha.id, andamento: 'entregue' })).status, 403);
  let PD = (await api('GET', '/api/oferendas?lista=pedidos', ADMIN)).json;
  const pd = PD.pedidos.find((l) => l.id === linha.id);
  assert.deepEqual([pd.descricao, pd.nome, pd.pago, pd.andamento], [linha.descricao, linha.nome, false, 'pendente']);
  assert.deepEqual([pd.itemId, pd.fotoV, pd.grupo], [it.id, null, 'Guias de Oxóssi'], 'o item e o grupo vão junto; sem foto, sem versão');
  // Grupo Axé: os itens dele não entram nos Pedidos.
  sql(`update guias_grupos set descricao = 'AXÉ' where id = '${g.id}'`);
  assert.equal((await api('GET', '/api/oferendas?lista=pedidos', ADMIN)).json.pedidos.some((l) => l.id === linha.id), false);
  sql(`update guias_grupos set descricao = 'Guias de Oxóssi' where id = '${g.id}'`);
  assert.equal(typeof PD.pendencias, 'object');
  assert.equal((await gu(ADMIN, { op: 'andamento', id: linha.id, andamento: 'pronto' })).status, 400);
  PD = (await gu(ADMIN, { op: 'andamento', id: linha.id, andamento: 'em_confeccao' })).json;
  assert.equal(PD.pedidos.find((l) => l.id === linha.id).andamento, 'em_confeccao');
  assert.equal((await gu(ADMIN, { op: 'novo' })).status, 400, 'sem grupo');
  assert.equal((await gu(ADMIN, { op: 'novo', grupoId: g.id })).status, 400, 'o grupo já tem pedido aberto');
  // Outro grupo tem pedido próprio: encerrar um não mexe no outro.
  G = (await gu(ADMIN, { op: 'grupo', descricao: 'Velas da casa' })).json;
  const g2 = G.grupos.find((x) => x.descricao === 'Velas da casa');
  assert.equal(g2.aberto, 2, 'grupo novo nasce com o próximo número');
  G = (await gu(ADMIN, { op: 'encerrar', grupoId: g.id })).json;
  assert.equal(G.grupos.find((x) => x.id === g.id).aberto, null);
  assert.equal(G.grupos.find((x) => x.id === g2.id).aberto, 2, 'o outro grupo continua aberto');
  assert.ok(G.pedidos.find((p) => p.numero === 1).encerradoEm, 'o pedido nº 1 encerra quando o único grupo dele encerra');
  assert.deepEqual(G.pedidos.find((p) => p.numero === 1).linhas.map((l) => l.grupoId), [g.id], 'a linha leva o grupo');
  assert.equal((await gu(ADMIN, { op: 'encerrar', grupoId: g.id })).status, 400);
  assert.match((await gu(USER, { op: 'pedir', itemId: it.id, quantidade: 1 })).json.erro, /Guias de Oxóssi estão fechados/);
  G = (await gu(ADMIN, { op: 'cancelar', id: linha.id })).json;
  assert.equal(G.grupos.find((x) => x.id === g.id).itens.find((i) => i.id === it.id).quantidade, 3, 'cancelar devolve ao estoque');
  G = (await gu(ADMIN, { op: 'novo', grupoId: g.id })).json;
  assert.equal(G.grupos.find((x) => x.id === g.id).aberto, 3);
  assert.deepEqual(G.pedidos.map((p) => p.numero), [3, 2, 1]);
  await gu(ADMIN, { op: 'excluirGrupo', id: g2.id });

  await gu(ADMIN, { op: 'grupo', id: g.id, visivel: false });
  assert.equal((await ler(USER)).json.grupos.some((x) => x.id === g.id), false, 'grupo oculto some para a corrente');
  assert.equal((await gu(ADMIN, { op: 'excluirGrupo', id: g.id })).json.grupos.some((x) => x.id === g.id), false);
  await gu(ADMIN, { op: 'publicar', publicada: false });
  assert.equal((await ler(USER)).status, 403);
});

caso(86, 'Compras: item de doação é cobrado na conta B; venda e doação no mesmo pedido viram duas cobranças', async () => {
  const fetchReal = globalThis.fetch;
  const BASES = { A: 'http://asaasa.doacao/v3', B: 'http://asaasb.doacao/v3' };
  // Pendente até entrar em pagos: abrir as Compras pergunta ao ASAAS pelos links em aberto.
  const falso = { pedidos: [], n: 0, valores: {}, pagos: new Set() };
  globalThis.fetch = async (url, op = {}) => {
    const u = String(url);
    const conta = Object.keys(BASES).find((k) => u.startsWith(BASES[k]));
    if (!conta) return fetchReal(url, op);
    const caminho = u.slice(BASES[conta].length);
    const json = (st, j) => new Response(JSON.stringify(j), { status: st, headers: { 'Content-Type': 'application/json' } });
    falso.pedidos.push([conta, op.method, caminho, op.body ? JSON.parse(op.body) : null]);
    if (op.method === 'POST' && caminho === '/customers') return json(200, { id: 'cus_' + conta });
    if (op.method === 'GET' && caminho.startsWith('/customers/')) return json(200, { id: caminho.split('/')[2], cpfCnpj: '52998224725' });
    if (op.method === 'POST' && caminho === '/payments') {
      const b = JSON.parse(op.body);
      const id = `pay_${conta}_${++falso.n}`;
      falso.valores[id] = b.value;
      return json(200, { id, value: b.value, dueDate: b.dueDate, invoiceUrl: 'https://sandbox.asaas.com/i/' + id, externalReference: b.externalReference });
    }
    if (op.method === 'GET' && caminho.endsWith('/pixQrCode')) return json(200, { payload: 'PIX' + conta, encodedImage: 'iVBORw0KGgo=' });
    if (op.method === 'GET' && caminho.startsWith('/payments/')) return json(200, { id: caminho.split('/')[2], status: falso.pagos.has(caminho.split('/')[2]) ? 'RECEIVED' : 'PENDING', value: falso.valores[caminho.split('/')[2]] });
    if (op.method === 'GET' && caminho.startsWith('/payments?externalReference=')) return json(200, { data: [] });
    return json(404, {});
  };
  const nomes = ['ASAAS_COMPRAS_API_KEY', 'ASAAS_COMPRAS_WEBHOOK_TOKEN', 'ASAAS_COMPRAS_API_URL', 'ASAAS_MENSALIDADE_API_KEY', 'ASAAS_MENSALIDADE_WEBHOOK_TOKEN', 'ASAAS_MENSALIDADE_API_URL'];
  const env = Object.fromEntries(nomes.map((k) => [k, process.env[k]]));
  const gu = (tok, b) => api('POST', '/api/oferendas', tok, { acao: 'guias', ...b });
  const hookB = (token, corpo) => fetchReal(base + '/api/oferendas?webhook=asaas2', {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { 'asaas-access-token': token } : {}) }, body: JSON.stringify(corpo),
  }).then((r) => r.status);
  let grupoId;
  try {
    Object.assign(process.env, { ASAAS_COMPRAS_API_KEY: 'chave-a', ASAAS_COMPRAS_WEBHOOK_TOKEN: 'token-a', ASAAS_COMPRAS_API_URL: BASES.A });
    delete process.env.ASAAS_MENSALIDADE_API_KEY; delete process.env.ASAAS_MENSALIDADE_WEBHOOK_TOKEN;
    await api('POST', '/api/oferendas', ADMIN, { acao: 'asaas', op: 'ativar', ativo: true });
    let G = (await gu(ADMIN, { op: 'grupo', descricao: 'Doação teste' })).json;
    grupoId = G.grupos.find((x) => x.descricao === 'Doação teste').id;
    await gu(ADMIN, { op: 'item', grupoId, descricao: 'Vela', quantidade: 10, valor: '10' });
    G = (await gu(ADMIN, { op: 'item', grupoId, descricao: 'Doação livre', quantidade: 10, valor: '25', doacao: true })).json;
    const grupo = G.grupos.find((x) => x.id === grupoId);
    const vela = grupo.itens.find((i) => i.descricao === 'Vela');
    const doacao = grupo.itens.find((i) => i.descricao === 'Doação livre');
    assert.equal(doacao.doacao, true);
    assert.equal(vela.doacao, false);
    // Sem a conta B configurada, o Pix da doação avisa (a venda continua na A).
    assert.equal((await gu(ADMIN, { op: 'pedir', itemId: doacao.id, quantidade: 1, cpf: '52998224725' })).status, 400, 'doação sem valor');
    G = (await gu(ADMIN, { op: 'pedir', itemId: doacao.id, quantidade: 1, valor: '25,50', cpf: '52998224725' })).json;
    assert.match(G.aviso || '', /conta Mensalidade/);
    assert.equal(G.grupos.find((x) => x.id === grupoId).itens.find((i) => i.id === doacao.id).quantidade, 10, 'doação não mexe no estoque');
    Object.assign(process.env, { ASAAS_MENSALIDADE_API_KEY: 'chave-b', ASAAS_MENSALIDADE_WEBHOOK_TOKEN: 'token-b', ASAAS_MENSALIDADE_API_URL: BASES.B });
    G = (await gu(ADMIN, { op: 'pedir', itemId: vela.id, quantidade: 2, cpf: '52998224725' })).json;
    const minhas = G.cobrancas.filter((c) => c.status === 'pendente' && c.pedido === grupo.aberto);
    assert.deepEqual(minhas.map((c) => [c.conta, c.valor]).sort(), [['A', 20], ['B', 25.5]], 'uma cobrança em cada conta; a doação com o valor digitado');
    const pagB = falso.pedidos.find(([c, m, cam]) => c === 'B' && m === 'POST' && cam === '/payments');
    assert.match(pagB[3].description, /Doação/);
    assert.ok(falso.pedidos.some(([c, m, cam]) => c === 'B' && m === 'POST' && cam === '/customers'), 'cliente criado também na conta B');
    // Webhook da conta B: token próprio; confere na conta B e marca a doação como paga.
    assert.equal(await hookB('token-a', { id: 'evt_b0', event: 'PAYMENT_CREATED' }), 401);
    const idB = Object.keys(falso.valores).find((k) => k.startsWith('pay_B_'));
    falso.pagos.add(idB);
    assert.equal(await hookB('token-b', { id: 'evt_b1', event: 'PAYMENT_RECEIVED', payment: { id: idB } }), 200);
    const linhas = (await api('GET', '/api/oferendas?lista=guias', ADMIN)).json.pedidos.flatMap((pe) => pe.linhas).filter((l) => l.grupoId === grupoId);
    assert.equal(linhas.find((l) => l.itemId === doacao.id).pago, true, 'doação paga pelo webhook da conta B');
    assert.equal(linhas.find((l) => l.itemId === vela.id).pago, false, 'a venda continua esperando o Pix da conta A');
    // Link em aberto: no primeiro dia pergunta ao ASAAS a cada 2 min; depois, a cada 6 h, salvo na janela de pagamento (conferir=1).
    const idA = Object.keys(falso.valores).find((k) => k.startsWith('pay_A_'));
    const perguntou = async (criado, conferido, q = '', lista = 'guias') => {
      sql(`update asaas_cobrancas set criado_em = now() - interval '${criado}', conferido_em = now() - interval '${conferido}' where asaas_id = '${idA}'`);
      falso.pedidos.length = 0;
      assert.equal((await api('GET', `/api/oferendas?lista=${lista}${q}`, ADMIN)).status, 200);
      return falso.pedidos.some(([, m, cam]) => m === 'GET' && cam === '/payments/' + idA);
    };
    assert.equal(await perguntou('1 hour', '3 minutes'), true, 'link de hoje');
    assert.equal(await perguntou('1 hour', '3 minutes', '&partes=guias', 'geral'), false, 'a Geral só lê o banco');
    assert.equal(await perguntou('1 hour', '1 minute'), false, 'perguntou há menos de 2 min');
    assert.equal(await perguntou('2 days', '3 minutes'), false, 'link antigo espera 6 h');
    assert.equal(await perguntou('2 days', '7 hours'), true, 'link antigo, passadas as 6 h');
    assert.equal(await perguntou('2 days', '3 minutes', '&conferir=1'), true, 'janela de pagamento');
    assert.equal(await perguntou('2 days', '1 minute', '&conferir=1'), false, 'janela de pagamento, antes dos 2 min');
  } finally {
    globalThis.fetch = fetchReal;
    for (const k of nomes) { if (env[k] === undefined) delete process.env[k]; else process.env[k] = env[k]; }
    await api('POST', '/api/oferendas', ADMIN, { acao: 'asaas', op: 'ativar', ativo: false });
    if (grupoId) await gu(ADMIN, { op: 'excluirGrupo', id: grupoId });
  }
});

caso(87, 'Compras: item CPJ só para quem está cadastrado na corrente', async () => {
  const gu = (tok, b) => api('POST', '/api/oferendas', tok, { acao: 'guias', ...b });
  const ler = (tok) => api('GET', '/api/oferendas?lista=guias', tok);
  await api('POST', '/api/pessoas', ADMIN, { acao: 'alunos', nome: 'Aluna Das Compras' });
  const tSemSenha = (await tokenAluno('aluna das compras'));
  const idAlunaCompras = (await api('GET', '/api/pessoas?lista=alunos', ADMIN)).json.alunos.find((a) => a.nome === 'Aluna Das Compras').id;
  await api('POST', '/api/pessoas', ADMIN, { acao: 'aluno', id: idAlunaCompras, celular: '11981230002' });
  const tAluna = (await api('POST', '/api/auth/criarSenha', tSemSenha, { senha: '24682468', celular: '11981230002' })).json.token;   // a aba Compras pede senha
  let G = (await gu(ADMIN, { op: 'grupo', descricao: 'Grupo CPJ' })).json;
  const g = G.grupos.find((x) => x.descricao === 'Grupo CPJ');
  G = (await gu(ADMIN, { op: 'item', grupoId: g.id, descricao: 'Item de todos', quantidade: 5, valor: 10 })).json;
  G = (await gu(ADMIN, { op: 'item', grupoId: g.id, descricao: 'Item da corrente', quantidade: 5, valor: 7 })).json;
  let itens = G.grupos.find((x) => x.id === g.id).itens;
  const cpj = itens.find((i) => i.descricao === 'Item da corrente');
  assert.equal(cpj.cpj, false, 'nasce desligado');
  assert.equal((await gu(ADMIN, { op: 'item', id: cpj.id, cpj: 'sim' })).status, 400);
  itens = (await gu(ADMIN, { op: 'item', id: cpj.id, cpj: true })).json.grupos.find((x) => x.id === g.id).itens;
  assert.equal(itens.find((i) => i.id === cpj.id).cpj, true);
  assert.equal((await gu(USER, { op: 'item', id: cpj.id, cpj: false })).status, 403, 'só quem administra liga e desliga');
  await gu(ADMIN, { op: 'publicar', publicada: true });
  if (!(await ler(ADMIN)).json.grupos.find((x) => x.id === g.id).aberto) await gu(ADMIN, { op: 'novo', grupoId: g.id });
  try {
    const nomes = async (tok) => ((await ler(tok)).json.grupos.find((x) => x.id === g.id)?.itens || []).map((i) => i.descricao);
    assert.deepEqual(await nomes(USER), ['Item de todos', 'Item da corrente'], 'corrente vê o item CPJ');
    assert.deepEqual(await nomes(tAluna), ['Item de todos'], 'aluno não recebe o item CPJ');
    assert.equal((await gu(tAluna, { op: 'pedir', itemId: cpj.id, quantidade: 1 })).status, 400, 'nem consegue pedir');
    assert.equal((await gu(USER, { op: 'pedir', itemId: cpj.id, quantidade: 1 })).status, 200);
    await gu(ADMIN, { op: 'item', id: cpj.id, cpj: false });
    assert.deepEqual(await nomes(tAluna), ['Item de todos', 'Item da corrente'], 'desligado, todos veem');
  } finally {
    await gu(ADMIN, { op: 'excluirGrupo', id: g.id });
    await gu(ADMIN, { op: 'publicar', publicada: false });
  }
});

caso(110, 'doação pelo bloco da fila: qualquer logado doa (sem senha, sem a aba Compras); o resto das Compras segue travado', async () => {
  const gu = (tok, b) => api('POST', '/api/oferendas', tok, { acao: 'guias', ...b });
  let G = (await gu(ADMIN, { op: 'grupo', descricao: 'Doações da fila' })).json;
  const g = G.grupos.find((x) => x.descricao === 'Doações da fila');
  G = (await gu(ADMIN, { op: 'item', grupoId: g.id, descricao: 'Doação para a casa (fila)', quantidade: 0, valor: '20', visivel: true, cpj: false, doacao: true, geral: true })).json;
  G = (await gu(ADMIN, { op: 'item', grupoId: g.id, descricao: 'Vela da fila', quantidade: 5, valor: '10', visivel: true, cpj: false, doacao: false })).json;
  const itens = G.grupos.find((x) => x.id === g.id).itens;
  const doacao = itens.find((i) => i.doacao), vela = itens.find((i) => !i.doacao);

  await api('POST', '/api/pessoas', ADMIN, { nome: 'Doador Sem Senha', funcao: 'cambone' });
  const TOK = await tokenCorrente('Doador Sem Senha');   // sem senha criada
  assert.equal((await api('GET', '/api/oferendas?lista=guias', TOK)).status, 403, 'a aba Compras continua pedindo senha');
  const L = await api('GET', '/api/oferendas?lista=doacoes', TOK);
  assert.equal(L.status, 200, JSON.stringify(L.json));
  assert.ok(L.json.itens.some((i) => i.id === doacao.id && i.valor === 20));
  assert.ok(!L.json.itens.some((i) => i.id === vela.id), 'só itens de doação');
  // Sem "Na aba Geral", a doação não aparece nem aceita doar por aqui.
  await gu(ADMIN, { op: 'item', id: doacao.id, geral: false });
  assert.ok(!(await api('GET', '/api/oferendas?lista=doacoes', TOK)).json.itens.some((i) => i.id === doacao.id), 'respeita o Na aba Geral');
  assert.equal((await gu(TOK, { op: 'doar', itemId: doacao.id, valor: 10 })).status, 400);
  await gu(ADMIN, { op: 'item', id: doacao.id, geral: true });

  assert.equal((await gu(TOK, { op: 'doar', itemId: doacao.id, valor: 0 })).status, 400);
  assert.equal((await gu(TOK, { op: 'doar', itemId: vela.id, valor: 10 })).status, 400, 'item que não é doação');
  assert.equal((await gu(TOK, { op: 'pedir', itemId: vela.id, quantidade: 1 })).status, 403, 'pedir item à venda segue travado');
  const d = await gu(TOK, { op: 'doar', itemId: doacao.id, valor: '15,50' });
  assert.equal(d.status, 200, JSON.stringify(d.json));
  const linha = (await gu(ADMIN, { op: 'grupo', id: g.id, descricao: 'Doações da fila' })).json.pedidos.flatMap((p) => p.linhas).find((l) => l.nome === 'Doador Sem Senha');
  assert.equal(linha?.valor, 15.5, 'a doação entra no pedido do grupo, com o valor digitado');

  // Grupo escondido: a doação some e não aceita mais.
  await gu(ADMIN, { op: 'grupo', id: g.id, visivel: false });
  assert.ok(!(await api('GET', '/api/oferendas?lista=doacoes', TOK)).json.itens.some((i) => i.id === doacao.id));
  assert.equal((await gu(TOK, { op: 'doar', itemId: doacao.id, valor: 10 })).status, 400);
  await gu(ADMIN, { op: 'excluirGrupo', id: g.id });
  const p = (await api('GET', '/api/pessoas', ADMIN)).json.find((x) => x.nome === 'Doador Sem Senha');
  if (p) await api('DELETE', '/api/pessoas/' + p.id, ADMIN);
});

caso(121, 'v189: Compras → Pedidos — lista de compras da matéria-prima (só quem administra as Compras)', async () => {
  const gu = (tok, b) => api('POST', '/api/oferendas', tok, { acao: 'guias', ...b });
  assert.equal((await gu(USER, { op: 'materiaIncluir', descricao: 'Miçanga', quantidade: 2 })).status, 403);
  assert.equal((await gu(ADMIN, { op: 'materiaIncluir', descricao: '', quantidade: 2 })).status, 400);
  assert.equal((await gu(ADMIN, { op: 'materiaIncluir', descricao: 'Miçanga', quantidade: '0' })).status, 400);
  let r = await gu(ADMIN, { op: 'materiaIncluir', descricao: '  Miçanga   vermelha ', quantidade: '2,5' });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const item = r.json.materia.find((x) => x.descricao === 'Miçanga vermelha');
  assert.deepEqual([item.quantidade, item.comprado], [2.5, false]);
  r = await gu(ADMIN, { op: 'materiaMarcar', id: item.id, comprado: true });
  assert.equal(r.json.materia.find((x) => x.id === item.id).comprado, true);
  assert.ok((await api('GET', '/api/oferendas?lista=pedidos', ADMIN)).json.materia.some((x) => x.id === item.id), 'vem junto com os pedidos');
  r = await gu(ADMIN, { op: 'materiaExcluir', id: item.id });
  assert.ok(!r.json.materia.some((x) => x.id === item.id));
  assert.equal((await gu(ADMIN, { op: 'materiaExcluir', id: item.id })).status, 400, 'já excluído');
});

caso(123, 'PDFs (v195): root cadastra o PDF e envia o arquivo; compra pelo ASAAS e download único com marca d\'água', async () => {
  // PDF mínimo de 1 página (o real não vai no repositório, que é público).
  const objs = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Count 1/Kids[3 0 R]>>',
    '<</Type/Page/Parent 2 0 R/MediaBox[0 0 420 595]/Contents 4 0 R/Resources<<>>>>', '<</Length 0>>\nstream\n\nendstream'];
  let txt = '%PDF-1.7\n';
  const pos = objs.map((o, i) => { const p = txt.length; txt += `${i + 1} 0 obj\n${o}\nendobj\n`; return p; });
  const xref = txt.length;
  txt += `xref\n0 5\n0000000000 65535 f \n${pos.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size 5/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`;
  const b64 = Buffer.from(txt, 'latin1').toString('base64');
  const meio = Math.floor(b64.length / 8) * 4;

  const fetchReal = globalThis.fetch;
  const falso = { status: 'PENDING', n: 0, valores: {}, value: 0 };
  globalThis.fetch = async (url, op = {}) => {
    const u = String(url);
    if (!u.startsWith('http://asaas.teste/v3')) return fetchReal(url, op);
    const caminho = u.slice('http://asaas.teste/v3'.length);
    const json = (st, j) => new Response(JSON.stringify(j), { status: st, headers: { 'Content-Type': 'application/json' } });
    if (op.method === 'POST' && caminho === '/customers') return json(200, { id: 'cus_ebook' });
    if (op.method === 'POST' && caminho === '/payments') {
      const b = JSON.parse(op.body);
      const id = 'pay_eb' + (++falso.n);
      Object.assign(falso, { value: b.value, descricao: b.description });
      falso.valores[id] = b.value;
      return json(200, { id, value: b.value, dueDate: b.dueDate, invoiceUrl: 'https://sandbox.asaas.com/i/' + id, externalReference: b.externalReference, billingType: 'PIX' });
    }
    if (op.method === 'GET' && caminho.endsWith('/pixQrCode')) return json(200, { payload: '00020126EBOOK', encodedImage: 'iVBORw0KGgo=' });
    if (op.method === 'GET' && caminho === '/paymentLinks/abc123') return json(200, { id: 'abc123', name: 'Rifa da festa', description: 'Ajude a casa', value: 25, active: true });
    if (op.method === 'GET' && caminho.startsWith('/payments/')) { const id = caminho.split('/')[2]; return json(200, { id, status: falso.status, value: falso.valores[id] }); }
    return json(404, { errors: [{ description: 'não encontrado' }] });
  };
  const nomes = ['ASAAS_COMPRAS_API_KEY', 'ASAAS_COMPRAS_WEBHOOK_TOKEN', 'ASAAS_COMPRAS_API_URL'];
  const env = Object.fromEntries(nomes.map((k) => [k, process.env[k]]));
  Object.assign(process.env, { ASAAS_COMPRAS_API_KEY: 'chave-teste', ASAAS_COMPRAS_WEBHOOK_TOKEN: 'token-teste', ASAAS_COMPRAS_API_URL: 'http://asaas.teste/v3' });
  const eb = (tok, b) => api('POST', '/api/oferendas', tok, { acao: 'ebook', ...b });
  const baixar = (tok, produtoId) => fetchReal(base + '/api/oferendas', { method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify({ acao: 'ebook', op: 'baixar', produtoId }) });
  try {
    // Só o root cadastra PDFs e envia o arquivo.
    assert.equal((await eb(USER, { op: 'salvar', titulo: 'Teste', valor: 10 })).status, 403);
    assert.equal((await api('GET', '/api/oferendas?lista=ebookAdmin', USER)).status, 403);
    assert.equal((await eb(ADMIN, { op: 'salvar', titulo: 'Guia de Teste', valor: 0 })).status, 400, 'valor obrigatório');
    let r = await eb(ADMIN, { op: 'salvar', titulo: 'Guia de Teste', descricao: 'Texto\n- Tópico', valor: '19,90', visivel: true, popup: true });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    const pid = r.json.id;
    let p = r.json.produtos.find((x) => x.id === pid);
    assert.deepEqual([p.titulo, p.valor, p.visivel, p.popup], ['Guia de Teste', 19.9, false, false], 'sem arquivo não fica visível nem em destaque');
    assert.equal((await eb(USER, { op: 'pdfParte', produtoId: pid, versao: 'teste0001', parte: 0, dados: b64.slice(0, meio) })).status, 403);
    // Upload em 2 pedaços; incompleto é recusado.
    assert.equal((await eb(ADMIN, { op: 'pdfParte', produtoId: pid, versao: 'teste0001', parte: 0, dados: b64.slice(0, meio) })).status, 200);
    assert.equal((await eb(ADMIN, { op: 'pdfUsar', produtoId: pid, versao: 'teste0001', partes: 2 })).status, 400);
    assert.equal((await eb(ADMIN, { op: 'pdfParte', produtoId: pid, versao: 'teste0001', parte: 1, dados: b64.slice(meio) })).status, 200);
    r = await eb(ADMIN, { op: 'pdfUsar', produtoId: pid, versao: 'teste0001', partes: 2, nome: 'guia.pdf' });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    p = r.json.produtos.find((x) => x.id === pid);
    assert.deepEqual([p.pdf.paginas, p.pdf.nome, p.pdf.versao, p.paginas], [1, 'guia.pdf', undefined, 1]);
    // Fora da venda: nem aparece, nem compra.
    assert.equal((await api('GET', '/api/oferendas?lista=ebook', ADMIN)).json.produtos.some((x) => x.id === pid), false);
    assert.equal((await eb(ADMIN, { op: 'pagar', produtoId: pid, nome: 'Root Teste', email: 'root@exemplo.com', cpf: '529.982.247-25' })).status, 404);
    r = await eb(ADMIN, { op: 'salvar', id: pid, titulo: 'Guia de Teste', descricao: 'Texto\n- Tópico', valor: '19,90', visivel: true, popup: true });
    p = r.json.produtos.find((x) => x.id === pid);
    assert.deepEqual([p.visivel, p.popup], [true, true]);
    assert.deepEqual((await api('GET', '/api/auth/me', USER)).json.ebook, { destaque: pid, comprou: false });
    // Comprar segue a aba Compras: quem não vê a aba (fechada) não compra, salvo o PDF em destaque no popup.
    await api('POST', '/api/oferendas', ADMIN, { acao: 'guias', op: 'publicar', publicada: false });
    await eb(ADMIN, { op: 'salvar', id: pid, titulo: 'Guia de Teste', descricao: 'Texto\n- Tópico', valor: '19,90', visivel: true, popup: false });
    assert.equal((await eb(USER, { op: 'pagar', produtoId: pid, nome: 'Fulano', email: 'f@exemplo.com' })).status, 403);
    await eb(ADMIN, { op: 'salvar', id: pid, titulo: 'Guia de Teste', descricao: 'Texto\n- Tópico', valor: '19,90', visivel: true, popup: true });

    // Compra (o root não precisa de senha): o valor e a descrição vêm do servidor (do PDF no banco).
    assert.match((await eb(ADMIN, { op: 'pagar', produtoId: pid, nome: 'Root Teste', email: 'sem-arroba' })).json.erro, /e-mail/);
    r = await eb(ADMIN, { op: 'pagar', produtoId: pid, nome: 'Root Teste', email: 'Root@Exemplo.com', cpf: '529.982.247-25', valor: 1 });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.deepEqual([falso.value, falso.descricao], [19.9, 'PDF Guia de Teste']);
    let c = r.json.produtos.find((x) => x.id === pid).compra;
    assert.deepEqual([c.status, c.email, c.cobrancas[0].pixPayload], ['aguardando', 'root@exemplo.com', '00020126EBOOK']);
    assert.equal((await eb(ADMIN, { op: 'pagar', produtoId: pid, nome: 'Root Teste', email: 'root@exemplo.com' })).status, 200);
    assert.equal(sql(`select count(*) from asaas_cobrancas where ebook_id = '${c.id}'`), '1', 'tocar de novo não gera outro link');
    assert.equal((await baixar(ADMIN, pid)).status, 404, 'sem pagar não baixa');
    assert.match((await eb(ADMIN, { op: 'excluir', id: pid })).json.erro, /compras/, 'com compra não exclui');

    // Pago (a tela pergunta ao ASAAS): baixa uma vez, com o nome e o e-mail no PDF.
    falso.status = 'RECEIVED';
    r = await api('GET', '/api/oferendas?lista=ebook&conferir=1', ADMIN);
    assert.equal(r.json.produtos.find((x) => x.id === pid).compra.status, 'paga');
    assert.equal((await api('GET', '/api/auth/me', ADMIN)).json.ebook.destaque, null, 'quem já pagou não vê o destaque');
    let d = await baixar(ADMIN, pid);
    assert.equal(d.status, 200);
    assert.equal(d.headers.get('content-type'), 'application/pdf');
    assert.match(d.headers.get('content-disposition'), /Guia de Teste - Casa de Teste\.pdf/);
    assert.match(Buffer.from(await d.arrayBuffer()).toString('latin1'), /\(Root Teste \xb7 root@exemplo\.com\) Tj/);
    assert.equal((await baixar(ADMIN, pid)).status, 409, 'segundo download recusado');
    assert.equal((await eb(ADMIN, { op: 'pagar', produtoId: pid, nome: 'Root Teste', email: 'root@exemplo.com' })).status, 400, 'já comprou');
    // O root libera mais um.
    const adm = (await api('GET', '/api/oferendas?lista=ebookAdmin', ADMIN)).json;
    const compra = adm.produtos.find((x) => x.id === pid).compras.find((x) => x.status === 'paga');
    assert.equal((await eb(ADMIN, { op: 'liberar', id: compra.id })).status, 200);
    assert.equal((await baixar(ADMIN, pid)).status, 200);
    // Outro PDF: compra separada; sem compra, exclui.
    r = await eb(ADMIN, { op: 'salvar', titulo: 'Outro PDF', valor: 5 });
    assert.equal((await eb(ADMIN, { op: 'excluir', id: r.json.id })).status, 200);
    // Cadastro de pop up: link de pagamento (sem arquivo; título, descrição e valor lidos do link no ASAAS; vira item do
    // grupo Axé; não se compra pelo app) e aviso (só o popup).
    assert.equal((await eb(ADMIN, { op: 'salvar', tipo: 'link', link: 'https://exemplo.com/x' })).status, 400, 'só link do ASAAS');
    assert.equal((await eb(ADMIN, { op: 'salvar', tipo: 'link', link: 'https://www.asaas.com/c/naoexiste' })).status, 400, 'link que o ASAAS não acha');
    const semAxe = !sql(`select 1 from guias_grupos where translate(lower(btrim(descricao)), 'áàâãéêíóôõúç', 'aaaaeeiooouc') = 'axe' limit 1`);
    if (semAxe) {
      assert.equal((await eb(ADMIN, { op: 'salvar', tipo: 'link', link: 'https://www.asaas.com/c/abc123' })).status, 400, 'sem o grupo Axé');
      await api('POST', '/api/oferendas', ADMIN, { acao: 'guias', op: 'grupo', descricao: 'Axé' });
    }
    r = await eb(ADMIN, { op: 'salvar', tipo: 'link', titulo: 'ignorado', link: 'https://www.asaas.com/c/abc123', visivel: true });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    const lk = r.json.produtos.find((x) => x.id === r.json.id);
    assert.equal(lk.visivel, true, 'o link liga sem arquivo');
    assert.deepEqual([lk.titulo, lk.descricao, Number(lk.valor)], ['Rifa da festa', 'Ajude a casa', 25], 'vem do link no ASAAS');
    const tela = (await api('GET', '/api/oferendas?lista=ebook', ADMIN)).json;
    assert.equal(tela.produtos.find((x) => x.id === lk.id)?.link, 'https://www.asaas.com/c/abc123');
    assert.equal((await eb(ADMIN, { op: 'pagar', produtoId: lk.id, nome: 'Root Teste', email: 'root@exemplo.com' })).status, 404, 'link não se compra pelo app');
    const itemAxe = () => sql(`select descricao || '|' || valor || '|' || visivel::text || '|' || link from guias_itens where id = (select item_id from ebook_produtos where id = '${lk.id}')`);
    assert.equal(itemAxe(), 'Rifa da festa|25.00|true|https://www.asaas.com/c/abc123', 'item no grupo Axé');
    assert.equal((await eb(ADMIN, { op: 'salvar', id: lk.id, tipo: 'link', link: 'https://www.asaas.com/c/abc123', visivel: false })).status, 200);
    assert.equal(itemAxe().split('|')[2], 'false', 'Visível acompanha');
    r = await eb(ADMIN, { op: 'salvar', id: lk.id, tipo: 'link', link: 'https://www.asaas.com/c/abc123', descricao: 'Texto do pop up' });
    assert.equal(r.json.produtos.find((x) => x.id === lk.id).descricao, 'Texto do pop up', 'a descrição digitada vale sobre a do ASAAS');
    r = await eb(ADMIN, { op: 'salvar', tipo: 'aviso', titulo: 'Gira cancelada', popup: true });
    const av = r.json.produtos.find((x) => x.id === r.json.id);
    assert.equal(av.popup && av.visivel, true, 'o aviso vai para o popup sem arquivo nem valor');
    assert.ok(!(await api('GET', '/api/oferendas?lista=ebook', ADMIN)).json.produtos.some((x) => x.id === av.id && !x.popup));
    const idItem = sql(`select item_id from ebook_produtos where id = '${lk.id}'`);
    for (const id of [lk.id, av.id]) assert.equal((await eb(ADMIN, { op: 'excluir', id })).status, 200);
    assert.equal(sql(`select count(*) from guias_itens where id = '${idItem}'`), '0', 'excluir o pop up tira o item do Axé');
    // Uma cobrança só, e ela não aparece no Pix das Compras (asaas_minhas).
    assert.equal(sql(`select count(*) from asaas_cobrancas where ebook_id is not null`), '1');
    const chave = sql(`select chave from ebook_compras where status = 'paga'`);
    assert.equal(sql(`select count(*) from jsonb_array_elements(asaas_minhas(jsonb_build_object('chave', '${chave}')) -> 'cobrancas') x where (x ->> 'pedido')::int = 0`), '0');
  } finally {
    globalThis.fetch = fetchReal;
    for (const k of nomes) { if (env[k] === undefined) delete process.env[k]; else process.env[k] = env[k]; }
    sql(`update ebook_produtos set popup = false, visivel = false`);
  }
});

caso(134, 'Compras: item com Pix direto (sem ASAAS) não gera link nem exige CPF, e admin dá baixa manual', async () => {
  const gu = (tok, b) => api('POST', '/api/oferendas', tok, { acao: 'guias', ...b });
  const env = Object.fromEntries(['ASAAS_COMPRAS_API_KEY', 'ASAAS_COMPRAS_WEBHOOK_TOKEN', 'ASAAS_COMPRAS_API_URL'].map((k) => [k, process.env[k]]));
  let grupoId;
  try {
    Object.assign(process.env, { ASAAS_COMPRAS_API_KEY: 'chave-a', ASAAS_COMPRAS_WEBHOOK_TOKEN: 'token-a', ASAAS_COMPRAS_API_URL: 'https://asaas.invalido' });
    await api('POST', '/api/oferendas', ADMIN, { acao: 'asaas', op: 'ativar', ativo: true });
    let G = (await gu(ADMIN, { op: 'grupo', descricao: 'Pix Direto Teste' })).json;
    grupoId = G.grupos.find((x) => x.descricao === 'Pix Direto Teste').id;
    assert.equal((await gu(ADMIN, { op: 'item', grupoId, descricao: 'Sem chave', quantidade: 3, valor: '15', pixDireto: true })).status, 400, 'exige chave Pix');
    G = (await gu(ADMIN, { op: 'item', grupoId, descricao: 'Camiseta', quantidade: 3, valor: '45,50', pixDireto: true, pixChave: 'pix@casa.org.br', pixFavorecido: 'Casa do Pai Joao' })).json;
    const item = G.grupos.find((x) => x.id === grupoId).itens.find((i) => i.descricao === 'Camiseta');
    assert.equal(item.pixDireto, true);
    assert.equal(item.pixChave, 'pix@casa.org.br');
    assert.equal(item.pixFavorecido, 'Casa do Pai Joao');
    await gu(ADMIN, { op: 'publicar', publicada: true });
    // Com ASAAS ligado e sem CPF, pedir item Pix direto funciona e não cria cobrança ASAAS.
    const ped = await gu(USER, { op: 'pedir', itemId: item.id, quantidade: 2 });
    assert.equal(ped.status, 200);
    const linha = ped.json.meus.find((l) => l.descricao.includes('Camiseta'));
    assert.ok(linha);
    assert.equal(linha.pixDireto, true);
    assert.equal(linha.pixChave, 'pix@casa.org.br');
    assert.equal(linha.pixFavorecido, 'Casa do Pai Joao');
    assert.equal(linha.pago, false);
    assert.equal(linha.pix, null);
    assert.equal((await gu(USER, { op: 'marcarPago', id: linha.id, pago: true })).status, 403, 'só admin marca pago');
    const mp = await gu(ADMIN, { op: 'marcarPago', id: linha.id, pago: true, volta: 'pedidos' });
    assert.equal(mp.status, 200);
    assert.equal(mp.json.pedidos.find((l) => l.id === linha.id)?.pago, true, 'admin marcou como pago');
    assert.equal((await gu(USER, { op: 'cancelarMeu', id: linha.id })).status, 400, 'já pago não cancela');
    const des = await gu(ADMIN, { op: 'marcarPago', id: linha.id, pago: false });
    assert.equal(des.status, 200);
    assert.equal(des.json.pedidos.flatMap((p) => p.linhas).find((l) => l.id === linha.id)?.pago, false, 'admin desmarcou pago');
    assert.equal((await gu(ADMIN, { op: 'cancelarMeu', id: linha.id })).status, 404, 'outra pessoa não cancela pedido alheio');
    const canc = await gu(USER, { op: 'cancelarMeu', id: linha.id });
    assert.equal(canc.status, 200, 'própria pessoa cancela pedido sem link');
    assert.equal(canc.json.grupos.find((x) => x.id === grupoId).itens.find((i) => i.id === item.id).quantidade, 3, 'estoque devolvido');
  } finally {
    for (const [k, v] of Object.entries(env)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    await api('POST', '/api/oferendas', ADMIN, { acao: 'asaas', op: 'ativar', ativo: false });
    if (grupoId) await gu(ADMIN, { op: 'excluirGrupo', id: grupoId });
  }
});
