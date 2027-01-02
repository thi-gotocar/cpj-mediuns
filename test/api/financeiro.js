// Testes de integração da API: ASAAS, convite do grupo, atrasos e Financeiro.
// Roda pelo test/api.test.js (ordem e banco compartilhados): veja test/api/contexto.js.

import { caso, assert, sql, api, base, ADMIN, USER, RESP, tokenCorrente, tokenAluno, entrarComSenha } from './contexto.js';

caso(83, 'Convite para o grupo: pagamento pelo link salvo avisa os aparelhos inscritos, uma vez por cobrança', async () => {
  const { generateKeyPairSync } = await import('node:crypto');
  const jwk = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' });
  const vapid = { VAPID_PUBLIC_KEY: Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]).toString('base64url'), VAPID_PRIVATE_KEY: jwk.d };
  const fetchReal = globalThis.fetch;
  const BASES = { A: 'http://asaasa.convite/v3', B: 'http://asaasb.convite/v3' };
  const falso = { links: 0, pushes: [], pagamentos: { pay_c1: '77', pay_c2: '88', pay_c3: '77' } };
  globalThis.fetch = async (url, op = {}) => {
    const u = String(url);
    const json = (st, j) => new Response(JSON.stringify(j), { status: st, headers: { 'Content-Type': 'application/json' } });
    if (u.startsWith('https://push.teste/')) { falso.pushes.push(u); return new Response(null, { status: 201 }); }
    const conta = Object.keys(BASES).find((k) => u.startsWith(BASES[k]));
    if (!conta) return fetchReal(url, op);
    const caminho = u.slice(BASES[conta].length);
    if (caminho === '/paymentLinks/abc') { falso.links++; return conta === 'B' ? json(200, { id: '77' }) : json(400, { errors: [{ description: 'não achei' }] }); }
    if (caminho.startsWith('/payments/')) {
      const id = caminho.split('/')[2];
      return json(200, { id, status: 'RECEIVED', value: 97, paymentLink: falso.pagamentos[id] || null });
    }
    return json(404, {});
  };
  const nomes = ['ASAAS_COMPRAS_API_KEY', 'ASAAS_COMPRAS_WEBHOOK_TOKEN', 'ASAAS_COMPRAS_API_URL', 'ASAAS_MENSALIDADE_API_KEY', 'ASAAS_MENSALIDADE_WEBHOOK_TOKEN', 'ASAAS_MENSALIDADE_API_URL', 'VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY'];
  const env = Object.fromEntries(nomes.map((k) => [k, process.env[k]]));
  const as = (tok, b) => api('POST', '/api/oferendas', tok, { acao: 'asaas', ...b });
  const hookB = (id, event, pay) => fetchReal(base + '/api/oferendas?webhook=asaas2', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'asaas-access-token': 'token-b' }, body: JSON.stringify({ id, event, payment: { id: pay } }),
  }).then((r) => r.status);
  try {
    Object.assign(process.env, vapid, { ASAAS_COMPRAS_API_KEY: 'chave-a', ASAAS_COMPRAS_API_URL: BASES.A, ASAAS_MENSALIDADE_API_KEY: 'chave-b', ASAAS_MENSALIDADE_WEBHOOK_TOKEN: 'token-b', ASAAS_MENSALIDADE_API_URL: BASES.B });
    const grupo = { pagamento: 'https://www.asaas.com/c/abc', de: '2026-11-01', link: 'https://chat.whatsapp.com/XYZ', mensagem: 'Oi {nome}: {link}' };
    assert.equal((await as(ADMIN, { op: 'grupo', ...grupo })).status, 200);

    // Sem ninguém inscrito, o webhook nem procura o link.
    assert.equal(await hookB('evt_c0', 'PAYMENT_RECEIVED', 'pay_c1'), 200);
    assert.equal(falso.links, 0);

    // Só o root inscreve; endereço precisa ser https. A tela recebe a chave pública.
    assert.equal((await as(USER, { op: 'grupoPush', endpoint: 'https://push.teste/g1' })).status, 403);
    assert.equal((await as(ADMIN, { op: 'grupoPush', endpoint: 'http://push.teste/g1' })).status, 400);
    const r = await as(ADMIN, { op: 'grupoPush', endpoint: 'https://push.teste/g1' });
    assert.equal(r.status, 200);
    assert.equal(r.json.grupo.push, vapid.VAPID_PUBLIC_KEY);

    // Pago pelo link: avisa uma vez (CONFIRMED e RECEIVED da mesma cobrança, e o reenvio, não repetem).
    assert.equal(await hookB('evt_c1', 'PAYMENT_CONFIRMED', 'pay_c1'), 200);
    assert.deepEqual(falso.pushes, ['https://push.teste/g1']);
    assert.equal(await hookB('evt_c2', 'PAYMENT_RECEIVED', 'pay_c1'), 200);
    assert.equal(await hookB('evt_c2', 'PAYMENT_RECEIVED', 'pay_c1'), 200);
    assert.equal(falso.pushes.length, 1);
    // Outro link não avisa; outra cobrança do mesmo link avisa. O link foi procurado no ASAAS uma vez só (nas duas contas).
    assert.equal(await hookB('evt_c3', 'PAYMENT_RECEIVED', 'pay_c2'), 200);
    assert.equal(falso.pushes.length, 1);
    assert.equal(await hookB('evt_c4', 'PAYMENT_RECEIVED', 'pay_c3'), 200);
    assert.equal(falso.pushes.length, 2);
    assert.equal(falso.links, 2);

    // Salvar a busca de novo procura o link outra vez; desligado o aparelho, não avisa mais.
    await as(ADMIN, { op: 'grupo', ...grupo });
    falso.pagamentos.pay_c4 = '77';
    assert.equal(await hookB('evt_c5', 'PAYMENT_RECEIVED', 'pay_c4'), 200);
    assert.equal(falso.pushes.length, 3);
    assert.equal(falso.links, 4);
    assert.equal((await as(ADMIN, { op: 'grupoPush', endpoint: 'https://push.teste/g1', remover: true })).status, 200);
    falso.pagamentos.pay_c5 = '77';
    assert.equal(await hookB('evt_c6', 'PAYMENT_RECEIVED', 'pay_c5'), 200);
    assert.equal(falso.pushes.length, 3);
  } finally {
    globalThis.fetch = fetchReal;
    for (const k of nomes) { if (env[k] === undefined) delete process.env[k]; else process.env[k] = env[k]; }
    sql('delete from grupo_push');
    sql('delete from grupo_avisos');
    sql(`delete from sistema where chave = 'grupo_whats'`);
    sql(`delete from asaas_eventos where id like 'evt\\_c%'`);
  }
});

caso(84, 'ASAAS: Pedir gera o link de pagamento; só o webhook conferido no ASAAS marca como pago', async () => {
  // API do ASAAS falsa: o servidor roda neste processo, então o fetch para o ASAAS é trocado aqui.
  const fetchReal = globalThis.fetch;
  // demorar: cria a cobrança mas responde 503 (como sem resposta); listar: a busca por referência já a encontra.
  const falso = { status: 'PENDING', value: 0, n: 0, pedidos: [], valores: {}, falhar: false, demorar: false, listar: true, refs: {} };
  globalThis.fetch = async (url, op = {}) => {
    const u = String(url);
    if (!u.startsWith('http://asaas.teste/v3')) return fetchReal(url, op);
    const caminho = u.slice('http://asaas.teste/v3'.length);
    falso.pedidos.push([op.method, caminho, op.headers?.access_token]);
    const json = (st, j) => new Response(JSON.stringify(j), { status: st, headers: { 'Content-Type': 'application/json' } });
    if (op.method === 'POST' && caminho === '/customers') return json(200, { id: 'cus_teste' });
    if (op.method === 'POST' && caminho === '/payments') {
      if (falso.falhar) return json(400, { errors: [{ description: 'Serviço indisponível no teste.' }] });
      const b = JSON.parse(op.body);
      falso.value = b.value;
      falso.forma = b.billingType;
      const id = 'pay_' + (++falso.n);
      falso.valores[id] = b.value;
      const pg = { id, value: b.value, dueDate: b.dueDate, invoiceUrl: 'https://sandbox.asaas.com/i/' + id, externalReference: b.externalReference, billingType: b.billingType };
      falso.refs[b.externalReference] = pg;
      if (falso.demorar) return json(503, {});
      return json(200, pg);
    }
    if (op.method === 'GET' && caminho.startsWith('/payments?externalReference=')) {
      const pg = falso.refs[decodeURIComponent(caminho.split('=')[1])];
      return json(200, { data: falso.listar && pg ? [pg] : [] });
    }
    if (op.method === 'GET' && caminho.endsWith('/pixQrCode')) return json(200, { payload: '00020126PIXTESTE', encodedImage: 'iVBORw0KGgo=' });
    if (op.method === 'GET' && caminho.startsWith('/payments/')) return json(200, { id: caminho.split('/')[2], status: falso.status, value: falso.valores[caminho.split('/')[2]] });
    if (op.method === 'DELETE') return json(200, { deleted: true });
    return json(404, { errors: [{ description: 'não encontrado' }] });
  };
  const env = { ASAAS_COMPRAS_API_KEY: process.env.ASAAS_COMPRAS_API_KEY, ASAAS_COMPRAS_WEBHOOK_TOKEN: process.env.ASAAS_COMPRAS_WEBHOOK_TOKEN, ASAAS_COMPRAS_API_URL: process.env.ASAAS_COMPRAS_API_URL };
  try {
    const gu = (tok, b) => api('POST', '/api/oferendas', tok, { acao: 'guias', ...b });
    const as = (tok, b) => api('POST', '/api/oferendas', tok, { acao: 'asaas', ...b });
    const hook = (token, corpo) => fetchReal(base + '/api/oferendas?webhook=asaas', {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { 'asaas-access-token': token } : {}) }, body: JSON.stringify(corpo),
    }).then((r) => r.status);

    // Webhook: sem token configurado recusa; token errado, 401.
    delete process.env.ASAAS_COMPRAS_WEBHOOK_TOKEN; delete process.env.ASAAS_COMPRAS_API_KEY;
    assert.equal(await hook('x', { id: 'evt_0', event: 'PAYMENT_CREATED' }), 503);
    assert.equal((await as(ADMIN, { op: 'ativar', ativo: true })).status, 400, 'sem as variáveis não liga');
    Object.assign(process.env, { ASAAS_COMPRAS_API_KEY: 'chave-teste', ASAAS_COMPRAS_WEBHOOK_TOKEN: 'token-teste', ASAAS_COMPRAS_API_URL: 'http://asaas.teste/v3' });
    assert.equal(await hook(null, { id: 'evt_0', event: 'PAYMENT_CREATED' }), 401);
    assert.equal(await hook('errado', { id: 'evt_0', event: 'PAYMENT_CREATED' }), 401);
    assert.equal(await hook('token-teste', { event: 'PAYMENT_CREATED' }), 400);

    // Aba ASAAS só do root; começa desligada.
    assert.equal((await api('GET', '/api/oferendas?lista=asaas', USER)).status, 403);
    assert.equal((await as(USER, { op: 'ativar', ativo: true })).status, 403);
    let A = (await api('GET', '/api/oferendas?lista=asaas', ADMIN)).json;
    assert.equal(A.ativo, false);
    assert.deepEqual(A.config, { chave: true, token: true, chaveB: !!process.env.ASAAS_MENSALIDADE_API_KEY, tokenB: !!process.env.ASAAS_MENSALIDADE_WEBHOOK_TOKEN, ambiente: 'Sandbox (testes)' });
    assert.ok(!JSON.stringify(A).includes('chave-teste'), 'a chave nunca vai para a tela');

    // Compras com um item de R$ 12,50 e um pedido aberto.
    let G = (await gu(ADMIN, { op: 'grupo', descricao: 'Pix teste' })).json;
    const g = G.grupos.find((x) => x.descricao === 'Pix teste');
    G = (await gu(ADMIN, { op: 'item', grupoId: g.id, descricao: 'Guia Pix', quantidade: 10, valor: '12,50' })).json;
    const it = G.grupos.find((x) => x.id === g.id).itens[0];
    const n = G.grupos.find((x) => x.id === g.id).aberto;
    assert.ok(n, 'o grupo novo já nasce com pedido aberto');
    G = (await gu(ADMIN, { op: 'pedir', itemId: it.id, quantidade: 2 })).json;
    assert.equal(G.pix, false, 'Pix desligado não aparece');
    assert.equal((await gu(ADMIN, { op: 'pix', pedido: n, cpf: '52998224725' })).status, 403);

    A = (await as(ADMIN, { op: 'ativar', ativo: true })).json;
    assert.equal(A.ativo, true);
    G = (await api('GET', '/api/oferendas?lista=guias', ADMIN)).json;
    assert.equal(G.pix, true);
    assert.equal(G.pixPrecisaCpf, true);
    const linhasAntes = G.meus.length;
    assert.match((await gu(ADMIN, { op: 'pedir', itemId: it.id, quantidade: 1 })).json.erro, /CPF/, 'com o Pix ligado, o primeiro Pedir pede o CPF');
    assert.equal((await api('GET', '/api/oferendas?lista=guias', ADMIN)).json.meus.length, linhasAntes, 'CPF inválido não faz o pedido');
    assert.equal((await gu(ADMIN, { op: 'pix', pedido: n })).status, 400, 'sem CPF');
    assert.equal((await gu(ADMIN, { op: 'pix', pedido: n, cpf: '111.111.111-11' })).status, 400, 'CPF inválido');
    // O valor vem do banco: mandar "valor" no corpo não muda nada.
    G = (await gu(ADMIN, { op: 'pix', pedido: n, cpf: '529.982.247-25', valor: 1 })).json;
    assert.equal(falso.value, 25, 'cobra 2 x 12,50, somado no servidor');
    assert.equal(G.pixPrecisaCpf, false, 'cliente do ASAAS guardado');
    const c = G.cobrancas.find((x) => x.status === 'pendente');
    assert.deepEqual([c.pedido, c.valor, c.pixPayload, c.itens], [n, 25, '00020126PIXTESTE', ['2x Pix teste · Guia Pix']]);
    assert.ok(falso.pedidos.every((x) => x[2] === 'chave-teste'), 'chave no cabeçalho access_token');
    const minha = () => G.meus.find((l) => l.pedido === n && l.descricao === 'Pix teste · Guia Pix');
    assert.deepEqual([minha().pago, minha().pix], [false, 'pendente']);
    assert.match((await gu(ADMIN, { op: 'pix', pedido: n })).json.erro, /já foi gerado/);
    const linhaId = minha().id;
    assert.match((await gu(ADMIN, { op: 'cancelar', id: linhaId })).json.erro, /Pix pendente/);

    // Com o Pix ligado, Pedir já gera o link de pagamento, numa linha nova (a do primeiro link não muda de valor).
    G = (await gu(ADMIN, { op: 'pedir', itemId: it.id, quantidade: 1 })).json;
    assert.equal(G.aviso, undefined);
    assert.equal(falso.value, 12.5, 'o link cobre só o que ainda não tinha link');
    assert.deepEqual(G.meus.filter((l) => l.pedido === n && l.descricao === 'Pix teste · Guia Pix').map((l) => [l.quantidade, l.pix]).sort(), [[1, 'pendente'], [2, 'pendente']]);
    assert.equal(G.cobrancas.find((x) => x.valor === 12.5).link, 'https://sandbox.asaas.com/i/pay_2');

    // Webhook de pagamento: no ASAAS ainda está pendente → não libera.
    assert.equal(await hook('token-teste', { id: 'evt_1', event: 'PAYMENT_RECEIVED', payment: { id: 'pay_1', value: 25, status: 'RECEIVED' } }), 200);
    G = (await api('GET', '/api/oferendas?lista=guias', ADMIN)).json;
    assert.equal(G.meus.find((l) => l.id === linhaId).pago, false, 'o corpo do webhook sozinho não libera');
    // Agora o ASAAS confirma: paga.
    falso.status = 'RECEIVED';
    assert.equal(await hook('token-teste', { id: 'evt_2', event: 'PAYMENT_RECEIVED', payment: { id: 'pay_1', value: 25 } }), 200);
    assert.equal(await hook('token-teste', { id: 'evt_2', event: 'PAYMENT_RECEIVED', payment: { id: 'pay_1', value: 25 } }), 200, 'reenvio responde 200');
    G = (await api('GET', '/api/oferendas?lista=guias', ADMIN)).json;
    assert.deepEqual([G.meus.find((l) => l.id === linhaId).pago, G.meus.find((l) => l.id === linhaId).pix], [true, null]);
    assert.equal(G.cobrancas.find((x) => x.id === c.id).status, 'paga');
    assert.match((await gu(ADMIN, { op: 'cancelar', id: linhaId })).json.erro, /já foi pago/);
    assert.equal(sql("select count(*) from asaas_eventos where id = 'evt_2'"), '1');

    // O root acompanha na aba ASAAS e cancela a cobrança pendente: os itens dela saem do pedido e o estoque volta
    // (não fica nada no Falta pagar); a cobrança cancelada continua legível, com os itens e o grupo.
    falso.status = 'PENDING';
    A = (await api('GET', '/api/oferendas?lista=asaas', ADMIN)).json;
    const c2 = A.cobrancas.find((x) => x.status === 'pendente');
    assert.deepEqual([c2.valor, c2.itens, c2.link], [12.5, ['1x Pix teste · Guia Pix'], 'https://sandbox.asaas.com/i/pay_2']);
    const estoque = () => G.grupos.find((x) => x.id === g.id).itens[0].quantidade;
    G = (await api('GET', '/api/oferendas?lista=guias', ADMIN)).json;
    const estoqueAntes = estoque();
    const cancelada = (await as(ADMIN, { op: 'cancelar', id: c2.id })).json.cobrancas.find((x) => x.id === c2.id);
    assert.deepEqual([cancelada.status, cancelada.itens, cancelada.grupos], ['cancelada', ['1x Pix teste · Guia Pix'], ['Pix teste']]);
    assert.ok(falso.pedidos.some((x) => x[0] === 'DELETE' && x[1] === '/payments/pay_2'));
    assert.equal(sql("select string_agg(id || '=' || resultado, ', ' order by recebido_em desc) from asaas_eventos"), 'evt_2=paga, evt_1=não liberado: no ASAAS está PENDING');
    const umaGuia = () => G.meus.find((l) => l.pedido === n && l.descricao === 'Pix teste · Guia Pix' && l.quantidade === 1);
    G = (await api('GET', '/api/oferendas?lista=guias', ADMIN)).json;
    assert.equal(umaGuia(), undefined, 'o item saiu do pedido');
    assert.equal(estoque(), estoqueAntes + 1, 'o estoque voltou');
    // Pede de novo: linha nova, com link novo.
    G = (await gu(ADMIN, { op: 'pedir', itemId: it.id, quantidade: 1 })).json;
    assert.equal(umaGuia().pix, 'pendente', 'gerou outro link');
    assert.equal(falso.forma, 'PIX', 'fora da lista do cartão, só Pix');

    // Cartão de crédito (aba ASAAS): quem está na lista gera o link em que escolhe Pix ou cartão (UNDEFINED).
    assert.equal((await as(USER, { op: 'credito', chave: 'p:' + RESP() })).status, 403, 'só quem tem ASAAS → Editar');
    assert.equal((await as(ADMIN, { op: 'credito', chave: 'x:1' })).status, 400);
    A = (await as(ADMIN, { op: 'credito', chave: 'p:' + RESP() })).json;
    assert.ok(A.credito.some((k) => k.chave === 'p:' + RESP()), 'entrou na lista');
    assert.ok(!A.candidatos.some((k) => k.chave === 'p:' + RESP()), 'sai dos candidatos');
    assert.ok(!JSON.stringify(A.credito).includes('cifrado'), 'o CPF cifrado não sai da API');
    A = (await as(ADMIN, { op: 'credito', chave: 'p:' + RESP(), remover: true })).json;
    assert.ok(!A.credito.some((k) => k.chave === 'p:' + RESP()));
    const minhaChave = sql(`select chave from asaas_cobrancas where pedido = ${n} limit 1`);
    sql(`insert into asaas_credito (chave, nome) values ('${minhaChave}', 'Admin') on conflict do nothing`);
    G = (await gu(ADMIN, { op: 'pedir', itemId: it.id, quantidade: 1 })).json;
    assert.equal(falso.forma, 'UNDEFINED', 'na lista: Pix ou cartão');
    assert.ok(G.cobrancas.some((x) => x.status === 'pendente' && x.forma === 'UNDEFINED'));
    sql(`delete from asaas_credito where chave = '${minhaChave}'`);

    // ASAAS fora do ar no Pedir: o pedido fica, com aviso, e o link é gerado depois.
    falso.falhar = true;
    G = (await gu(ADMIN, { op: 'pedir', itemId: it.id, quantidade: 3 })).json;
    assert.match(G.aviso, /Pedido feito, mas o link de pagamento não foi gerado: ASAAS: Serviço indisponível/);
    const tres = () => G.meus.find((l) => l.pedido === n && l.descricao === 'Pix teste · Guia Pix' && l.quantidade === 3);
    assert.equal(tres().pix, null, 'pedido sem link');
    assert.equal(sql("select count(*) from asaas_cobrancas where status = 'criando'"), '0', 'a reserva foi desfeita');
    falso.falhar = false;
    G = (await gu(ADMIN, { op: 'pix', pedido: n })).json;
    assert.deepEqual([tres().pix, falso.value], ['pendente', 37.5]);

    // ASAAS demora (cria a cobrança, mas a resposta não chega): o app acha a cobrança pela referência, sem gerar outra.
    const criadas = () => falso.n;
    const pedirUm = async (qtd) => (await gu(ADMIN, { op: 'pedir', itemId: it.id, quantidade: qtd })).json;
    const daQtd = (qtd) => G.meus.find((l) => l.pedido === n && l.descricao === 'Pix teste · Guia Pix' && l.quantidade === qtd);
    assert.equal((await gu(ADMIN, { op: 'item', id: it.id, quantidade: 100 })).status, 200, 'estoque para os pedidos abaixo');
    falso.demorar = true;
    let antes = criadas();
    G = await pedirUm(4);
    assert.equal(G.aviso, undefined, 'achou na hora');
    assert.equal(daQtd(4).pix, 'pendente');
    assert.equal(criadas() - antes, 1, 'uma cobrança só no ASAAS');
    // Ainda não aparece na busca: a reserva fica, e tentar de novo logo em seguida não gera outra.
    falso.listar = false;
    antes = criadas();
    G = await pedirUm(5);
    assert.match(G.aviso, /demorando/);
    assert.equal(sql("select count(*) from asaas_cobrancas where status = 'criando'"), '1', 'a reserva não foi apagada');
    assert.match((await gu(ADMIN, { op: 'pix', pedido: n })).json.erro, /ainda está sendo gerado/);
    // Webhook de pagamento antes de o app gravar o link: acha a reserva pela referência.
    const reserva = sql("select id from asaas_cobrancas where status = 'criando'");
    const pgDemorado = falso.refs[reserva];
    falso.status = 'RECEIVED';
    assert.equal(await hook('token-teste', { id: 'evt_ref', event: 'PAYMENT_RECEIVED', payment: { id: pgDemorado.id, value: pgDemorado.value, externalReference: reserva } }), 200);
    falso.status = 'PENDING';
    G = (await api('GET', '/api/oferendas?lista=guias', ADMIN)).json;
    assert.equal(daQtd(5).pago, true, 'pago pela referência');
    assert.equal(criadas() - antes, 1);
    // Reserva parada que o ASAAS não criou: depois de 20 s, a próxima tentativa desfaz e gera o link.
    falso.listar = false;
    G = await pedirUm(6);
    assert.match(G.aviso, /demorando/);
    const parada = sql("select id from asaas_cobrancas where status = 'criando'");
    delete falso.refs[parada];
    sql(`update asaas_cobrancas set criado_em = now() - interval '1 minute' where id = '${parada}'`);
    falso.demorar = false;
    falso.listar = true;
    G = (await gu(ADMIN, { op: 'pix', pedido: n })).json;
    assert.equal(daQtd(6).pix, 'pendente', 'gerou o link depois de conferir');
    assert.equal(sql("select count(*) from asaas_cobrancas where status = 'criando'"), '0');
    // Reserva parada que o ASAAS criou: ao abrir a aba, o link aparece (sem gerar outro).
    falso.demorar = true;
    falso.listar = false;
    G = await pedirUm(7);
    sql("update asaas_cobrancas set criado_em = now() - interval '1 minute' where status = 'criando'");
    falso.demorar = false;
    falso.listar = true;
    antes = criadas();
    G = (await api('GET', '/api/oferendas?lista=guias', ADMIN)).json;
    assert.equal(daQtd(7).pix, 'pendente');
    assert.ok(G.cobrancas.some((x) => x.status === 'pendente' && x.valor === 87.5), 'o link de 7 x 12,50 aparece');
    assert.equal(criadas() - antes, 0, 'não criou outra cobrança');

    await as(ADMIN, { op: 'ativar', ativo: false });
    await gu(ADMIN, { op: 'excluirGrupo', id: g.id });
  } finally {
    globalThis.fetch = fetchReal;
    for (const [k, v] of Object.entries(env)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
});

caso(88, 'pagamentos em atraso (conta B do ASAAS): cada um os seus pelo CPF, o root todos', async () => {
  const fetchReal = globalThis.fetch;
  const BASE = 'http://asaasb.teste/v3';
  const BASE_A = 'http://asaasa.teste/v3';
  const { hojeBR } = await import('../../api/_lib/http.js');
  const { somarDias } = await import('../../shared/oraculo.js');
  const em5 = somarDias(hojeBR(), 5);
  const falso = { pedidos: [], falhar: false, contaA: [] };
  globalThis.fetch = async (url, op = {}) => {
    const u = String(url);
    // Conta A (Compras): as vencidas que o teste montar em falso.contaA; o cliente que o app criou tem a chave da pessoa.
    if (u.startsWith(BASE_A)) {
      const c = u.slice(BASE_A.length);
      const j = (st, x) => new Response(JSON.stringify(x), { status: st, headers: { 'Content-Type': 'application/json' } });
      if (c.startsWith('/payments?status=OVERDUE')) return j(200, { hasMore: false, data: falso.contaA });
      if (c.startsWith('/payments?status=PENDING')) return j(200, { hasMore: false, data: [] });
      if (c.startsWith('/customers/')) return j(200, { id: c.split('/')[2], name: 'Cliente A', externalReference: falso.refCliente });
      return j(404, {});
    }
    if (!u.startsWith(BASE)) return fetchReal(url, op);
    const caminho = u.slice(BASE.length);
    falso.pedidos.push([op.method, caminho, op.headers?.access_token]);
    const json = (st, j) => new Response(JSON.stringify(j), { status: st, headers: { 'Content-Type': 'application/json' } });
    if (falso.falhar) return json(500, {});
    if (caminho.startsWith('/payments?status=OVERDUE')) {
      return json(200, { hasMore: false, data: [
        { id: 'pay_ana', customer: 'cus_ana', value: 120, dueDate: '2026-10-10', description: 'Mensalidade outubro', invoiceUrl: 'https://www.asaas.com/i/pay_ana' },
        { id: 'pay_ext', customer: 'cus_ext', value: 50.5, dueDate: '2026-10-20', description: 'Doação', invoiceUrl: 'javascript:alert(1)' },
      ] });
    }
    if (caminho.startsWith('/payments?status=PENDING')) {
      return json(200, { hasMore: false, data: [
        { id: 'pay_vai', status: 'PENDING', customer: 'cus_ana', value: 120, dueDate: em5, description: 'Mensalidade nova', invoiceUrl: 'https://www.asaas.com/i/pay_vai' },
        { id: 'pay_vai_ext', status: 'PENDING', customer: 'cus_ext', value: 10, dueDate: em5, description: 'De fora' },
      ] });
    }
    if (caminho === '/customers/cus_ana') return json(200, { id: 'cus_ana', name: 'Ana no ASAAS', cpfCnpj: '52998224725' });
    if (caminho === '/customers/cus_ext') return json(200, { id: 'cus_ext', name: 'Fulano Externo', cpfCnpj: '15350946056', mobilePhone: '11988887777' });
    return json(404, { errors: [{ description: 'não encontrado' }] });
  };
  const env = { CPF_CHAVE: process.env.CPF_CHAVE, ASAAS_MENSALIDADE_API_KEY: process.env.ASAAS_MENSALIDADE_API_KEY, ASAAS_MENSALIDADE_API_URL: process.env.ASAAS_MENSALIDADE_API_URL,
    ASAAS_COMPRAS_API_KEY: process.env.ASAAS_COMPRAS_API_KEY, ASAAS_COMPRAS_API_URL: process.env.ASAAS_COMPRAS_API_URL };
  const soltar = () => sql("delete from sistema where chave = 'asaas2_lendo'");   // a reserva da leitura vale 30 s
  const ler = (tok, atualizar) => api('GET', '/api/giras?lista=atrasos' + (atualizar ? '&atualizar=1' : ''), tok);
  try {
    process.env.CPF_CHAVE = 'chave-de-teste-do-cpf-com-32-letras-ou-mais';
    delete process.env.ASAAS_MENSALIDADE_API_KEY;
    delete process.env.ASAAS_COMPRAS_API_KEY;
    assert.equal((await ler(ADMIN)).json.configurado, false, 'sem a chave de nenhuma conta');
    Object.assign(process.env, { ASAAS_MENSALIDADE_API_KEY: 'chave-b', ASAAS_MENSALIDADE_API_URL: BASE });

    await api('POST', '/api/pessoas', ADMIN, { nome: 'Atraso Ana, Atraso Bia, Atraso Sem Senha', funcao: 'cambone' });
    const tAna = await entrarComSenha('Atraso Ana');
    const tBia = await entrarComSenha('Atraso Bia');
    assert.equal((await api('POST', '/api/auth/cpf', tAna, { cpf: '529.982.247-25' })).status, 200);
    const semSenha = (await tokenCorrente('Atraso Sem Senha'));

    const ana = (await ler(tAna)).json;
    assert.equal(ana.configurado, true);
    assert.deepEqual(ana.atrasos, [{ id: 'pay_ana', conta: 'B', valor: 120, vencimento: '2026-10-10', descricao: 'Mensalidade outubro', link: 'https://www.asaas.com/i/pay_ana' }],
      'a pessoa vê só a sua, sem nome nem telefone');
    // A vencer: só a própria, fora da lista de atrasos; a consulta ao ASAAS vai de 5 dias antes a 5 dias depois.
    assert.deepEqual(ana.aVencer, [{ id: 'pay_vai', conta: 'B', valor: 120, vencimento: em5, descricao: 'Mensalidade nova', link: 'https://www.asaas.com/i/pay_vai' }]);
    assert.ok(falso.pedidos.some(([, c]) => decodeURIComponent(c).includes(`status=PENDING&dueDate[ge]=${somarDias(hojeBR(), -5)}&dueDate[le]=${em5}`)));
    assert.deepEqual((await ler(tBia)).json.aVencer, [], 'quem não tem cobrança não vê a dos outros');
    assert.deepEqual((await ler(ADMIN)).json.aVencer.map((a) => [a.id, a.nome, a.ligado]), [['pay_vai', 'Atraso Ana', true], ['pay_vai_ext', 'Fulano Externo', false]], 'o root vê todas, com as sem ligação');
    // A vencer de aluno vem com a turma do cadastro, para o admin ver por turma.
    sql(`insert into turmas_alunos (nome) values ('Turma A Vencer')`);
    sql(`insert into alunos (nome, turma_id) select 'Aluno A Vencer', id from turmas_alunos where nome = 'Turma A Vencer'`);
    sql(`update asaas2_atrasos set aluno_id = (select id from alunos where nome = 'Aluno A Vencer') where id = 'pay_vai_ext'`);
    assert.deepEqual((await ler(ADMIN)).json.aVencer.map((a) => [a.id, a.nome, a.turmaNome]).sort(), [['pay_vai', 'Atraso Ana', null], ['pay_vai_ext', 'Aluno A Vencer', 'Turma A Vencer']]);
    sql(`update asaas2_atrasos set aluno_id = null where id = 'pay_vai_ext'`);
    sql(`delete from alunos where nome = 'Aluno A Vencer'`);
    sql(`delete from turmas_alunos where nome = 'Turma A Vencer'`);
    sql(`update asaas2_atrasos set vencimento = '${hojeBR()}' where id = 'pay_vai'`);
    assert.deepEqual((await ler(tAna)).json.aVencer.map((a) => a.id), ['pay_vai'], 'a que vence hoje aparece');
    sql(`update asaas2_atrasos set vencimento = '${somarDias(hojeBR(), -2)}' where id = 'pay_vai'`);
    assert.deepEqual((await ler(tAna)).json.aVencer.map((a) => a.id), ['pay_vai'], 'venceu no fim de semana e ainda está pendente: aparece');
    sql(`update asaas2_atrasos set vencimento = '${somarDias(hojeBR(), -6)}' where id = 'pay_vai'`);
    assert.deepEqual((await ler(tAna)).json.aVencer, [], 'a leitura guardada velha não aparece');
    assert.ok(falso.pedidos.every(([, , chave]) => chave === 'chave-b'), 'usa a chave da conta B');
    assert.deepEqual((await ler(tBia)).json.atrasos, [], 'sem CPF que bata, nada');
    assert.equal((await ler(semSenha)).json.semSenha, true, 'acesso da corrente sem senha não vê pagamentos');
    assert.deepEqual((await ler(semSenha)).json.atrasos, []);
    assert.deepEqual((await ler(semSenha)).json.aVencer, []);
    // Ver como do root: mostra o que a pessoa veria, mesmo sem a senha, com o aviso.
    const semSenhaId = sql("select id from pessoas where nome = 'Atraso Sem Senha'");
    const vc = await (await fetch(base + '/api/giras?lista=atrasos', { headers: { Authorization: 'Bearer ' + ADMIN, 'X-Ver-Como': 'p:' + semSenhaId } })).json();
    assert.equal(vc.verComoSemSenha, true);
    assert.equal(vc.root, false);
    // Aluno: vê só as próprias, e só com a senha.
    await api('POST', '/api/pessoas', ADMIN, { acao: 'alunos', nome: 'Atraso Aluno' });
    const alunoId = sql("select id from alunos where nome = 'Atraso Aluno'");
    sql(`insert into asaas2_atrasos (conta, id, nome, valor, vencimento, descricao, aluno_id) values ('B', 'pay_al', 'Cliente', 90, '2026-10-05', 'Mensalidade aluno', '${alunoId}')`);
    assert.equal((await ler(await tokenAluno('Atraso Aluno'))).json.semSenha, true, 'aluno sem senha não vê');
    sql(`update alunos set pin_hash = 'x' where id = '${alunoId}'`);
    assert.deepEqual((await ler(await tokenAluno('Atraso Aluno'))).json.atrasos.map((x) => x.id), ['pay_al']);
    assert.ok(!(await ler(tAna)).json.atrasos.some((x) => x.id === 'pay_al'), 'a da corrente não vê a do aluno');
    sql("delete from asaas2_atrasos where id = 'pay_al'");
    await api('POST', '/api/pessoas', ADMIN, { acao: 'excluirAluno', id: alunoId });

    const root = (await ler(ADMIN)).json;
    assert.equal(root.root, true);
    assert.deepEqual(root.atrasos.map((a) => [a.id, a.nome, a.ligado]), [['pay_ana', 'Atraso Ana', true], ['pay_ext', 'Fulano Externo', false]]);
    assert.equal(root.atrasos[1].telefone, '11988887777');
    assert.equal(root.atrasos[1].link, '', 'link que não é https não passa');
    assert.match(root.atualizadoEm, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);

    // Leitura guardada: sem Atualizar, não chama o ASAAS de novo; quem não é root não força.
    const n = falso.pedidos.length;
    await ler(ADMIN); await ler(USER, true);
    assert.equal(falso.pedidos.length, n, 'usa a leitura guardada (o Atualizar da pessoa logo depois não chama o ASAAS)');
    await ler(ADMIN, true);
    assert.ok(falso.pedidos.length > n, 'Atualizar do root lê de novo');

    // Atualizar da pessoa: só lê de novo se a última leitura tiver mais de 1 minuto.
    const m = falso.pedidos.length;
    await ler(tAna, true);
    assert.equal(falso.pedidos.length, m, 'logo depois de uma leitura, a pessoa recebe a guardada');
    sql("update sistema set valor = (now() - interval '2 minutes')::text where chave = 'asaas2_atualizado'");
    const junto = (await ler(tAna, true)).json;
    assert.equal(falso.pedidos.length, m, 'outra leitura reservada há pouco: não lê junto');
    assert.deepEqual([junto.lendo, junto.atrasos.length], [true, 1], 'vem a guardada, com a marca');
    soltar();
    await ler(tAna, true);
    assert.ok(falso.pedidos.length > m, 'com mais de 1 minuto, o Atualizar da pessoa lê o ASAAS');

    // ASAAS fora do ar: o Atualizar do root avisa; o da pessoa e a leitura vencida mostram a última, com aviso.
    falso.falhar = true;
    assert.equal((await ler(ADMIN, true)).status, 502);
    sql("update sistema set valor = (now() - interval '2 minutes')::text where chave = 'asaas2_atualizado'");
    soltar();
    const pessoaFalhou = await ler(tAna, true);
    assert.equal(pessoaFalhou.status, 200);
    assert.match(pessoaFalhou.json.erro, /última leitura/);
    sql("update sistema set valor = (now() - interval '1 hour')::text where chave = 'asaas2_atualizado'");
    soltar();
    const velha = (await ler(tAna)).json;
    assert.match(velha.erro, /última leitura/);
    assert.equal(velha.atrasos.length, 1);
    // Abertura do app: a leitura vencida vem na hora, marcada, sem chamar o ASAAS; a rota própria lê e tira a marca.
    const p = falso.pedidos.length;
    const abertura = (await api('GET', '/api/auth/inicio', tAna)).json.atrasos;
    assert.equal(abertura.vencida, true);
    assert.deepEqual(abertura.atrasos.map((a) => a.id), ['pay_ana'], 'só a própria');
    assert.equal(falso.pedidos.length, p, 'a abertura não espera o ASAAS');
    falso.falhar = false;
    soltar();
    assert.equal((await ler(tAna)).json.vencida, undefined);
    assert.ok(falso.pedidos.length > p, 'a rota própria lê a nova');
    assert.equal((await api('GET', '/api/auth/inicio', tAna)).json.atrasos.vencida, undefined, 'leitura em dia: sem a marca');

    // Conta A (Compras): a vencida de fora do app conta; a do app só enquanto tiver item por pagar ligado a ela.
    const anaId = sql("select id from pessoas where nome = 'Atraso Ana'");
    const novaCobranca = () => sql(`with x as (insert into asaas_cobrancas (chave, nome, pedido, valor, status) values ('p:${anaId}', 'Atraso Ana', 1, 30, 'vencida') returning id) select id from x`);
    const viva = novaCobranca();
    const trocada = novaCobranca();
    sql(`insert into guias_linhas (pedido, descricao, valor, quantidade, chave, nome, cobranca_id) values (1, 'Teste · Guia', 30, 1, 'p:${anaId}', 'Atraso Ana', '${viva}')`);
    falso.refCliente = 'p:' + anaId;
    falso.contaA = [
      { id: 'pay_viva', customer: 'cus_a', value: 30, dueDate: '2026-11-01', description: 'CPJ · Compras · pedido nº 1', externalReference: viva, invoiceUrl: 'https://www.asaas.com/i/pay_viva' },
      { id: 'pay_trocada', customer: 'cus_a', value: 30, dueDate: '2026-10-30', description: 'CPJ · Compras · pedido nº 1', externalReference: trocada, invoiceUrl: 'https://www.asaas.com/i/pay_trocada' },
      { id: 'pay_fora', customer: 'cus_a', value: 15, dueDate: '2026-10-25', description: 'Cobrança feita no ASAAS', invoiceUrl: 'https://www.asaas.com/i/pay_fora' },
    ];
    Object.assign(process.env, { ASAAS_COMPRAS_API_KEY: 'chave-a', ASAAS_COMPRAS_API_URL: BASE_A });
    const comA = (await ler(ADMIN, true)).json;
    assert.deepEqual(comA.contas, { A: true, B: true });
    assert.deepEqual(comA.atrasos.filter((a) => a.conta === 'A').map((a) => a.id).sort(), ['pay_fora', 'pay_viva'], 'o link trocado por outro não conta');
    assert.ok(comA.atrasos.filter((a) => a.conta === 'A').every((a) => a.nome === 'Atraso Ana'), 'ligada à pessoa pela chave do cliente');
    assert.deepEqual((await ler(tAna)).json.atrasos.map((a) => [a.conta, a.id]).sort(), [['A', 'pay_fora'], ['A', 'pay_viva'], ['B', 'pay_ana']], 'a pessoa vê as suas das duas contas');
    assert.deepEqual(comA.atrasos.find((a) => a.id === 'pay_viva').itens, [{ descricao: 'Teste · Guia', quantidade: 1, valor: 30 }], 'os itens do pedido');
    assert.deepEqual(Object.fromEntries((await ler(tAna)).json.atrasos.map((a) => [a.id, a.itens?.length])), { pay_fora: undefined, pay_viva: 1, pay_ana: undefined }, 'a pessoa também vê; fora das Compras, sem itens');
    // Nome completo, só para o admin: o do cliente no ASAAS, até a pessoa preencher o do Perfil.
    const completo = async () => (await ler(ADMIN)).json.atrasos.find((a) => a.id === 'pay_ana').nomeCompleto;
    assert.equal(await completo(), 'Ana no ASAAS');
    sql(`update pessoas set perfil = jsonb_set(coalesce(perfil, '{}'::jsonb), '{info}', coalesce(perfil -> 'info', '{}'::jsonb) || '{"nome": "Ana Maria Souza"}') where id = '${anaId}'`);
    assert.equal(await completo(), 'Ana Maria Souza');
    assert.ok((await ler(tAna)).json.atrasos.every((a) => !('nomeCompleto' in a)));
    // Pagou o item: o link some sem precisar ler o ASAAS de novo.
    sql(`update guias_linhas set pago_em = now() where cobranca_id = '${viva}'`);
    assert.ok(!(await ler(ADMIN)).json.atrasos.some((a) => a.id === 'pay_viva'));
    sql(`delete from guias_linhas where cobranca_id = '${viva}'`);
    sql(`delete from asaas_cobrancas where id in ('${viva}', '${trocada}')`);
  } finally {
    globalThis.fetch = fetchReal;
    for (const [k, v] of Object.entries(env)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
});

caso(102, 'v161: o QR do Pix some quando a cobrança deixa de estar pendente', async () => {
  const id = sql(`insert into asaas_cobrancas (chave, nome, pedido, valor, status, pix_imagem) values ('p:teste-qr', 'QR', 1, 10, 'pendente', 'abc') returning id`);
  assert.equal(sql(`select pix_imagem from asaas_cobrancas where id = '${id}'`), 'abc', 'pendente: a imagem fica');
  sql(`update asaas_cobrancas set status = 'paga' where id = '${id}'`);
  assert.equal(sql(`select coalesce(pix_imagem, '<nulo>') from asaas_cobrancas where id = '${id}'`), '<nulo>');
  sql(`delete from asaas_cobrancas where id = '${id}'`);
});

caso(124, 'v216: Financeiro — pessoas por grupo para a busca por nome e busca só pela pessoa escolhida', async () => {
  assert.equal((await api('GET', '/api/oferendas?lista=asaaspessoas', USER)).status, 403, 'sem a aba ASAAS, não lista');
  const r = await api('GET', '/api/oferendas?lista=asaaspessoas', ADMIN);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.ok(r.json.grupos.every((g) => g.nome && g.pessoas.length), 'só grupos com gente');
  const p = r.json.grupos.flatMap((g) => g.pessoas)[0];
  assert.ok(p?.chave, 'alguém no cadastro');
  const b = JSON.parse(sql(`select asaas_buscar(jsonb_build_object('chave', '${p.chave}'))`));
  assert.deepEqual(b.gente.map((g) => g.chave), [p.chave], 'só a pessoa escolhida, sem nomes parecidos');
  const s = await api('GET', `/api/oferendas?lista=asaasbusca&tipo=nome&conta=ambas&chave=${encodeURIComponent(p.chave)}`, ADMIN);
  assert.equal(s.status, 200, JSON.stringify(s.json));
  assert.ok(Array.isArray(s.json.resultados));
  assert.equal((await api('GET', '/api/oferendas?lista=asaasbusca&tipo=nome&chave=x:1', ADMIN)).status, 400, 'chave inválida');
});

caso(133, 'v246: convite para o grupo — a lista fica guardada e a busca seguinte relê só os últimos dias', async () => {
  const fetchReal = globalThis.fetch;
  const BASE = 'http://asaas.copia/v3';
  const hoje = new Date().toISOString().slice(0, 10);
  const antes = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);
  const pg = (id, criada, paymentLink = '77') => ({ id, dateCreated: criada, dueDate: criada, status: 'RECEIVED', value: 97, paymentLink, customer: 'cus_' + id });
  let pagos = [pg('pay_g1', antes(50)), pg('pay_g2', antes(3)), pg('pay_g3', antes(2), '88')];
  let desde = [], cai = false;
  globalThis.fetch = async (url, op = {}) => {
    if (!String(url).startsWith(BASE)) return fetchReal(url, op);
    const u = new URL(url), c = u.pathname.replace('/v3', '');
    const json = (st, j) => new Response(JSON.stringify(j), { status: st, headers: { 'Content-Type': 'application/json' } });
    if (cai) return json(500, {});
    if (c === '/paymentLinks/abc') return json(200, { id: '77' });
    if (c === '/payments') {
      const de = u.searchParams.get('dateCreated[ge]');
      desde.push(de);
      return json(200, { data: pagos.filter((x) => x.status === u.searchParams.get('status') && x.dateCreated >= de), hasMore: false });
    }
    if (c.startsWith('/payments/')) { const x = pagos.find((y) => y.id === c.split('/')[2]); return x ? json(200, x) : json(404, {}); }
    if (c.startsWith('/customers/')) return json(200, { id: c.split('/')[2], name: 'Cliente ' + c.slice(-2), mobilePhone: '11955550000' });
    return json(404, {});
  };
  const nomes = ['ASAAS_COMPRAS_API_KEY', 'ASAAS_COMPRAS_API_URL', 'ASAAS_COMPRAS_WEBHOOK_TOKEN', 'ASAAS_MENSALIDADE_API_KEY'];
  const env = Object.fromEntries(nomes.map((k) => [k, process.env[k]]));
  const as = (b) => api('POST', '/api/oferendas', ADMIN, { acao: 'asaas', ...b });
  const ler = async (q = '') => { desde = []; const r = await api('GET', '/api/oferendas?lista=grupopagos' + q, ADMIN); return { st: r.status, em: r.json.em, ids: (r.json.resultados || []).map((x) => x.id).sort(), r: r.json }; };
  const hook = (id, pay) => fetchReal(base + '/api/oferendas?webhook=asaas', { method: 'POST', headers: { 'Content-Type': 'application/json', 'asaas-access-token': 'token-a' }, body: JSON.stringify({ id, event: 'PAYMENT_RECEIVED', payment: { id: pay } }) });
  try {
    Object.assign(process.env, { ASAAS_COMPRAS_API_KEY: 'chave-a', ASAAS_COMPRAS_API_URL: BASE, ASAAS_COMPRAS_WEBHOOK_TOKEN: 'token-a' });
    delete process.env.ASAAS_MENSALIDADE_API_KEY;
    const g = { pagamento: 'https://www.asaas.com/c/abc', de: antes(60), link: 'https://chat.whatsapp.com/XYZ', mensagem: 'Oi {link}' };
    assert.equal((await api('GET', '/api/oferendas?lista=grupopagos', USER)).status, 403);
    assert.equal((await ler()).st, 400, 'sem busca salva');
    await as({ op: 'grupo', ...g });

    // Primeira: o período inteiro. A cópia não vai ao ASAAS.
    let l = await ler('&copia=1');
    assert.deepEqual([l.em, l.ids, desde], [null, [], []]);
    l = await ler();
    assert.deepEqual([l.st, l.ids, [...new Set(desde)]], [200, ['pay_g1', 'pay_g2'], [antes(60)]], JSON.stringify(l.r));
    assert.ok(l.em && l.r.resultados[0].telefone && l.r.resultados[0].nome);
    l = await ler('&copia=1');
    assert.deepEqual([l.ids, desde], [['pay_g1', 'pay_g2'], []]);

    // Depois: só os últimos dias. Novo entra, estorno recente sai, o antigo continua.
    pagos = [pg('pay_g1', antes(50)), pg('pay_g4', hoje)];
    l = await ler();
    assert.deepEqual(l.ids, ['pay_g1', 'pay_g4']);
    assert.ok(desde.every((d) => d >= antes(17)), desde.join());

    // Cobrança antiga paga agora: fora do período relido, entra pelo aviso do webhook (sem aparelho inscrito). De outro link, não.
    pagos.push(pg('pay_g5', antes(40)), pg('pay_g6', antes(40), '88'));
    assert.deepEqual((await ler()).ids, ['pay_g1', 'pay_g4']);
    assert.equal((await hook('evt_g5', 'pay_g5')).status, 200);
    assert.equal((await hook('evt_g6', 'pay_g6')).status, 200);
    assert.deepEqual((await ler()).ids, ['pay_g1', 'pay_g4', 'pay_g5']);

    // ASAAS fora: erro, e a lista guardada fica. Mudar só a mensagem não apaga; Buscar tudo relê desde o começo.
    cai = true;
    assert.equal((await ler()).st, 502);
    cai = false;
    await as({ op: 'grupo', ...g, mensagem: 'Outra {link}' });
    assert.equal((await ler('&copia=1')).ids.length, 3);
    pagos = pagos.filter((x) => x.id !== 'pay_g1');
    l = await ler('&tudo=1');
    assert.deepEqual([l.ids, desde[0]], [['pay_g4', 'pay_g5'], antes(60)]);

    // Mudar o período recomeça a lista.
    await as({ op: 'grupo', ...g, de: antes(10) });
    assert.equal((await ler('&copia=1')).em, null);
    assert.deepEqual((await ler()).ids, ['pay_g4']);
  } finally {
    globalThis.fetch = fetchReal;
    for (const k of nomes) { if (env[k] === undefined) delete process.env[k]; else process.env[k] = env[k]; }
    sql('delete from grupo_pagos');
    sql(`delete from sistema where chave in ('grupo_whats', 'grupo_copia')`);
    sql(`delete from asaas_eventos where id like 'evt\\_g%'`);
    sql(`delete from asaas_clientes_info where id like 'cus\\_pay\\_g%'`);
  }
});

caso(125, 'v231: Financeiro — convite para o grupo: só o root, guarda a busca e marca quem recebeu', async () => {
  const as = (t, b) => api('POST', '/api/oferendas', t, { acao: 'asaas', ...b });
  const g = { valor: 'R$ 97', de: '2026-11-01', ate: '2026-12-31', descricao: '', link: 'https://chat.whatsapp.com/AbCdEf123', mensagem: 'Oi, {nome}! {link}' };
  assert.equal((await as(USER, { op: 'grupo', ...g })).status, 403);
  assert.equal((await as(ADMIN, { op: 'grupo', ...g, link: 'https://example.com/x' })).status, 400, 'só link de grupo do WhatsApp');
  assert.equal((await as(ADMIN, { op: 'grupo', ...g, valor: 'abc' })).status, 400);
  const r = await as(ADMIN, { op: 'grupo', ...g });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(r.json.grupo, { ...g, pagamento: '', valor: '97', enviados: {}, push: '' });
  const pg = 'https://www.asaas.com/c/abc123';
  assert.equal((await as(ADMIN, { op: 'grupo', ...g, valor: '', pagamento: pg })).json.grupo.pagamento, pg, 'com o link de pagamento, o valor é opcional');
  assert.equal((await as(ADMIN, { op: 'grupo', ...g, pagamento: 'https://www.asaas.com/i/abc123' })).status, 400, 'fatura não é link de pagamento');
  assert.equal((await as(ADMIN, { op: 'grupo', ...g, ate: '' })).json.grupo.ate, '', 'a data final é opcional');
  assert.equal((await as(USER, { op: 'convite', conta: 'A', id: 'pay_x1', enviado: true })).status, 403);
  assert.equal((await as(ADMIN, { op: 'convite', conta: 'C', id: 'pay_x1', enviado: true })).status, 400);
  const m = await as(ADMIN, { op: 'convite', conta: 'A', id: 'pay_x1', enviado: true });
  assert.equal(m.status, 200, JSON.stringify(m.json));
  const ler = async () => (await api('GET', '/api/oferendas?lista=asaas', ADMIN)).json.grupo.enviados;
  assert.deepEqual(await ler(), { 'A:pay_x1': m.json.em });
  assert.equal((await as(ADMIN, { op: 'convite', conta: 'A', id: 'pay_x1', enviado: false })).json.em, null);
  assert.deepEqual(await ler(), {});
  sql("delete from sistema where chave = 'grupo_whats'");
});

caso(136, 'v252: Financeiro — webhooks recebidos por conta, dos últimos 4 dias', async () => {
  const nomes = ['ASAAS_COMPRAS_API_KEY', 'ASAAS_COMPRAS_WEBHOOK_TOKEN', 'ASAAS_MENSALIDADE_API_KEY', 'ASAAS_MENSALIDADE_WEBHOOK_TOKEN'];
  const env = Object.fromEntries(nomes.map((k) => [k, process.env[k]]));
  const hook = (rota, token, id, customer) => fetch(base + '/api/oferendas?webhook=' + rota, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'asaas-access-token': token },
    body: JSON.stringify({ id, event: 'PAYMENT_CREATED', payment: { id: 'pay_' + id, customer, value: 30, status: 'PENDING', description: 'Mensalidade' } }),
  }).then((r) => r.status);
  const ler = async (t = ADMIN) => api('GET', '/api/oferendas?lista=asaaswebhooks', t);
  try {
    sql(`delete from asaas_eventos`);
    delete process.env.ASAAS_COMPRAS_API_KEY; delete process.env.ASAAS_MENSALIDADE_API_KEY;
    process.env.ASAAS_COMPRAS_WEBHOOK_TOKEN = 'token-a'; process.env.ASAAS_MENSALIDADE_WEBHOOK_TOKEN = 'token-b';
    sql(`insert into asaas_clientes_info (conta, id, nome) values ('B', 'cus_wh1', 'Cliente Webhook')`);
    assert.equal(await hook('asaas', 'token-a', 'evt_w1', 'cus_x'), 200);
    assert.equal(await hook('asaas2', 'token-b', 'evt_w2', 'cus_wh1'), 200);
    assert.equal(await hook('asaas2', 'token-b', 'evt_w2', 'cus_wh1'), 200, 'o reenvio não conta de novo');
    assert.equal(await hook('asaas2', 'errado', 'evt_w3', 'cus_wh1'), 401);
    // 23h30 de Brasília (já é outro dia em UTC) fica no dia de Brasília; o que o próprio app gravou e o de 4 dias atrás não entram.
    const quando = (n, h) => `((now() at time zone 'America/Sao_Paulo')::date - ${n} + time '${h}') at time zone 'America/Sao_Paulo'`;
    sql(`insert into asaas_eventos (id, evento, dados, recebido_em) values ('evt_w4', 'PAYMENT_CREATED', '{}', ${quando(1, '23:30')}),
      ('conferido:pay_w', 'PAYMENT_RECEIVED', '{}', ${quando(1, '23:30')}), ('evt_w5', 'PAYMENT_OVERDUE', '{}', ${quando(3, '00:10')}), ('evt_w6', 'PAYMENT_OVERDUE', '{}', ${quando(4, '23:50')})`);

    assert.equal((await ler(USER)).status, 403);
    const { dias, eventos } = (await ler()).json;
    const dia = (n) => sql(`select ((now() at time zone 'America/Sao_Paulo')::date - ${n})::text`);
    assert.equal(dias, 4);
    assert.deepEqual(eventos.map((e) => [e.id, e.conta, e.dia, e.evento]), [['evt_w1', 'A', dia(0), 'PAYMENT_CREATED'], ['evt_w2', 'B', dia(0), 'PAYMENT_CREATED'],
      ['evt_w4', '', dia(1), 'PAYMENT_CREATED'], ['evt_w5', '', dia(3), 'PAYMENT_OVERDUE']]);
    const w2 = eventos.find((e) => e.id === 'evt_w2');
    assert.deepEqual([w2.nome, Number(w2.valor), w2.paymentId], ['Cliente Webhook', 30, 'pay_evt_w2']);
  } finally {
    for (const k of nomes) { if (env[k] === undefined) delete process.env[k]; else process.env[k] = env[k]; }
    sql(`delete from asaas_eventos`);
    sql(`delete from asaas_clientes_info where id = 'cus_wh1'`);
  }
});

caso(139, 'v255: Financeiro — Cobranças do app por mês, no horário de Brasília', async () => {
  const ler = async (mes = '', t = ADMIN) => api('GET', '/api/oferendas?lista=asaas' + (mes && '&mes=' + mes), t);
  try {
    // 1º/03 às 01h UTC ainda é 28/02 em Brasília.
    sql(`insert into asaas_cobrancas (chave, nome, pedido, valor, status, criado_em) values
      ('p:teste-mes', 'Mes Fev', 1, 10.5, 'pendente', '2020-03-01T01:00:00Z'),
      ('p:teste-mes', 'Mes Mar', 1, 20, 'paga', '2020-03-01T03:00:00Z'),
      ('p:teste-mes', 'Mes Reserva', 1, 30, 'criando', '2020-03-05T12:00:00Z'),
      ('p:teste-mes', 'Mes Hoje', 1, 40, 'paga', now())`);
    assert.equal((await ler('2020-02', USER)).status, 403);
    assert.equal((await ler('2020-13')).status, 400);

    const fev = (await ler('2020-02')).json;
    assert.deepEqual(Object.keys(fev).sort(), ['cobrancas', 'mes', 'meses'], 'trocar o mês não relê a aba toda');
    assert.deepEqual([fev.mes, fev.cobrancas.map((c) => [c.nome, c.valor])], ['2020-02', [['Mes Fev', 10.5]]]);
    assert.deepEqual((await ler('2020-03')).json.cobrancas.map((c) => c.nome), ['Mes Mar']);
    const vazio = (await ler('2020-04')).json;
    assert.deepEqual([vazio.cobrancas, vazio.meses.find((m) => m.mes === '2020-04')], [[], { mes: '2020-04', total: 0, pendentes: 0 }]);

    // Sem mês, a aba toda com as cobranças do mês atual, e os meses do mais novo para o mais antigo.
    const A = (await ler()).json;
    assert.ok(A.config && A.credito);
    assert.equal(A.mes, sql(`select to_char(now() at time zone 'America/Sao_Paulo', 'YYYY-MM')`));
    assert.equal(A.meses[0].mes, A.mes);
    assert.deepEqual(A.meses.slice(-2), [{ mes: '2020-03', total: 1, pendentes: 0 }, { mes: '2020-02', total: 1, pendentes: 1 }]);
    const nomes = A.cobrancas.map((c) => c.nome);
    assert.ok(nomes.includes('Mes Hoje') && !nomes.includes('Mes Fev') && !nomes.includes('Mes Mar'));

    // Cancelar num mês antigo devolve aquele mês.
    const id = sql(`select id from asaas_cobrancas where nome = 'Mes Fev'`);
    const r = (await api('POST', '/api/oferendas', ADMIN, { acao: 'asaas', op: 'cancelar', id, mesCobrancas: '2020-02' })).json;
    assert.deepEqual([r.mes, r.cobrancas.map((c) => c.status)], ['2020-02', ['cancelada']]);
  } finally {
    sql(`delete from asaas_cobrancas where chave = 'p:teste-mes'`);
  }
});

caso(148, 'v267: assinaturas por turma — confere pelo CPF, gera uma vez só e o webhook da cobrança não quebra', async () => {
  const fetchReal = globalThis.fetch;
  const BASE = 'http://asaas.assinaturas/v3';
  const env = Object.fromEntries(['ASAAS_COMPRAS_API_KEY', 'ASAAS_COMPRAS_API_URL', 'ASAAS_COMPRAS_WEBHOOK_TOKEN', 'CPF_CHAVE', 'ASAAS_MENSALIDADE_API_KEY'].map((k) => [k, process.env[k]]));
  const subs = [];
  let responde = true;
  globalThis.fetch = async (url, op = {}) => {
    const u = String(url);
    if (!u.startsWith(BASE)) return fetchReal(url, op);
    const q = new URL(u).searchParams;
    if (op.method === 'POST') {
      subs.push({ ...JSON.parse(op.body), id: 'sub_' + (subs.length + 1), status: 'ACTIVE' });
      return responde ? Response.json(subs.at(-1)) : Response.json({}, { status: 503 });
    }
    if (q.has('name')) return Response.json({ data: [] });
    if (u.includes('/customers?')) return Response.json({ data: [{ id: 'cus_assin', name: 'Cliente', cpfCnpj: q.get('cpfCnpj') }] });
    if (u.includes('/payments?')) return Response.json({ data: [] });
    return Response.json({ data: subs.filter((s) => (q.has('customer') ? s.customer === q.get('customer') : s.externalReference === q.get('externalReference'))) });
  };
  let id;
  try {
    Object.assign(process.env, { ASAAS_COMPRAS_API_KEY: 'k', ASAAS_COMPRAS_API_URL: BASE, ASAAS_COMPRAS_WEBHOOK_TOKEN: 'token-assin', CPF_CHAVE: 'chave-de-teste-do-cpf-com-32-letras-ou-mais' });
    delete process.env.ASAAS_MENSALIDADE_API_KEY;
    const turma = sql(`select id from turmas_alunos where nome = 'Turma 09'`);
    const cad = await api('POST', '/api/pessoas', ADMIN, { acao: 'alunos', turmaId: turma, nome: 'Assina Teste', cpf: '111.444.777-35' });
    assert.equal(cad.status, 200, JSON.stringify(cad.json));
    id = cad.json.alunos.find((a) => a.nome === 'Assina Teste').id;
    const post = (tok, b) => api('POST', '/api/oferendas', tok, { acao: 'assinaturas', turma, ...b });
    const conferir = async () => (await post(ADMIN, { op: 'conferir', ids: [id] })).json.itens[0];
    const dados = { op: 'gerar', itens: [{ id }], valor: '19.90', vencimento: '2099-01-15', descricao: 'Turma', parcelas: 12 };

    assert.equal((await api('GET', '/api/oferendas?lista=assinaturas', USER)).status, 403);
    assert.equal((await post(USER, dados)).status, 403);
    assert.ok((await api('GET', '/api/oferendas?lista=assinaturas', ADMIN)).json.turmas.some((t) => t.id === turma && t.total >= 1));
    assert.ok((await api('GET', `/api/oferendas?lista=assinaturas&turma=${turma}`, ADMIN)).json.alunos.some((a) => a.id === id));
    assert.ok((await api('GET', '/api/oferendas?lista=assinaturas&turma=corrente', ADMIN)).json.alunos.length > 0, 'a corrente, para a conta Mensalidade');
    // Avisos do ASAAS: os grupos do cadastro e a leitura de todo o cadastro com o hash do CPF (sem contas, sem cobranças).
    assert.equal((await api('GET', '/api/oferendas?lista=asaaswhatsapp', USER)).status, 403);
    assert.ok((await api('GET', '/api/oferendas?lista=asaaswhatsapp', ADMIN)).json.grupos.some((g) => g.id === turma));
    assert.equal(sql(`select (r -> 'gente') @> jsonb_build_array(jsonb_build_object('chave', 'a:${id}')) and r -> 'cobrancas' = '[]' and r -> 'atrasos' = '[]' from asaas_buscar('{"contas":[],"nome":"%"}') r`), 't');
    assert.equal((await conferir()).situacao, 'pronto');

    // O modelo do formulário volta na abertura; sem o vencimento.
    assert.equal((await post(USER, { ...dados, op: 'modelo' })).status, 403);
    assert.equal((await post(ADMIN, { ...dados, op: 'modelo' })).status, 200);
    await post(ADMIN, { ...dados, op: 'modelo', valor: '30' });
    assert.deepEqual((await api('GET', '/api/oferendas?lista=assinaturas', ADMIN)).json.modelo, { valor: 30, descricao: 'Turma', parcelas: 12 });

    // Criou sem responder: presa no banco; a conferência acha pela referência e nada se repete.
    responde = false;
    assert.equal((await post(ADMIN, dados)).json.itens[0].situacao, 'conferindo');
    assert.equal(sql(`select status from asaas_assinaturas where aluno_id = '${id}'`), 'criando');
    responde = true;
    assert.equal((await post(ADMIN, dados)).json.itens[0].situacao, 'criada');
    assert.equal(subs.length, 1);
    assert.equal(sql(`select status || ' ' || asaas_id || ' ' || valor || ' ' || parcelas from asaas_assinaturas where aluno_id = '${id}'`), 'criada sub_1 19.90 12');

    // O banco recusa a segunda em aberto, pelo aluno e pelo CPF.
    const hash = sql(`select cpf_hash from asaas_assinaturas where aluno_id = '${id}'`);
    const reservar = (p) => JSON.parse(sql(`select assinatura_reservar('${JSON.stringify({ nome: 'X', cliente: 'cus_x', valor: 1, vencimento: '2099-01-01', descricao: 'x', ...p })}'::jsonb)`));
    assert.deepEqual([reservar({ alunoId: id, hash: 'outro' }), reservar({ alunoId: null, hash })], [{ ocupado: true }, { ocupado: true }]);

    // Outro cadastro com o mesmo CPF acha a linha em aberto e diz de quem é.
    sql(`update asaas_assinaturas set aluno_id = null where aluno_id = '${id}'`);
    const doCpf = await conferir();
    assert.deepEqual([doCpf.situacao, doCpf.detalhe], ['criada', 'Feita no cadastro de Assina Teste, com o mesmo CPF.']);
    sql(`update asaas_assinaturas set aluno_id = '${id}' where aluno_id is null`);

    // v281: cliente repetido excluído: quem comprava com ele passa para o que fica, só naquela conta.
    sql(`insert into asaas_clientes (chave, conta, cliente_id) values ('a:${id}', 'A', 'cus_sai'), ('a:${id}', 'B', 'cus_sai') on conflict (chave, conta) do update set cliente_id = excluded.cliente_id`);
    sql(`select asaas_cliente_trocar('{"conta":"A","de":"cus_sai","para":"cus_fica"}'::jsonb)`);
    assert.equal(sql(`select string_agg(conta || ' ' || cliente_id, ',' order by conta) from asaas_clientes where chave = 'a:${id}'`), 'A cus_fica,B cus_sai');
    sql(`delete from asaas_clientes where chave = 'a:${id}'`);

    // A cobrança que a assinatura gera chega no webhook com a referência dela.
    const w = await fetchReal(base + '/api/oferendas?webhook=asaas', { method: 'POST', headers: { 'Content-Type': 'application/json', 'asaas-access-token': 'token-assin' },
      body: JSON.stringify({ id: 'evt_assin', event: 'PAYMENT_CREATED', payment: { id: 'pay_assin', subscription: 'sub_1', externalReference: subs[0].externalReference, dueDate: '2099-01-15' } }) });
    assert.equal(w.status, 200);
    assert.equal(sql(`select resultado from asaas_eventos where id = 'evt_assin'`), 'ignorado (cobrança que não é do app)');

    // Removida no ASAAS: libera (passada a espera).
    subs.length = 0;
    assert.equal((await conferir()).situacao, 'criada');
    sql(`update asaas_assinaturas set atualizado_em = now() - interval '1 hour' where aluno_id = '${id}'`);
    assert.equal((await conferir()).situacao, 'pronto');
    assert.equal(sql(`select status from asaas_assinaturas where aluno_id = '${id}'`), 'encerrada');
  } finally {
    globalThis.fetch = fetchReal;
    sql(`delete from sistema where chave = 'assinaturas_modelo'`);
    sql(`delete from asaas_assinaturas`);
    sql(`delete from asaas_eventos where id = 'evt_assin'`);
    if (id) await api('POST', '/api/pessoas', ADMIN, { acao: 'excluirAluno', id });
    for (const [k, v] of Object.entries(env)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
});
