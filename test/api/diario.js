// Testes de integração da API: Diário e Galeria.
// Roda pelo test/api.test.js (ordem e banco compartilhados): veja test/api/contexto.js.

import { caso, assert, sql, api, base, ADMIN, tokenCorrente, cadastroPorNome } from './contexto.js';

caso(96, 'diário: só o root vê até ligar; cada um lê e grava só o seu, com os dados limpos', async () => {
  const pub = (publicada, tok = ADMIN) => api('POST', '/api/pessoas', tok, { acao: 'diario', op: 'publicar', publicada });
  const ler = (tok) => api('GET', '/api/pessoas?lista=diario', tok);
  const salvar = (tok, data, dados) => api('POST', '/api/pessoas', tok, { acao: 'diario', op: 'salvar', data, dados });
  const ana = await tokenCorrente('Ana');
  assert.equal((await pub(true, ana)).status, 403, 'só o root liga');
  assert.equal((await pub(false)).json.publicada, false);
  assert.equal((await ler(ana)).status, 403);
  assert.equal((await ler(ADMIN)).status, 200);
  assert.equal((await pub(true)).json.publicada, true);
  assert.equal((await api('GET', '/api/auth/me', ana)).json.diarioPublicada, true);
  const r = await salvar(ana, '2024-03-02', { antes: { emo: 'ansioso', energia: 9 }, lixo: 1, banho: { ervas: ['arruda', ''] } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(r.json.dados, { antes: { emo: ['ansioso'] }, banho: { ervas: ['arruda'], feito: false, origem: 'guia' } });
  assert.equal((await salvar(ana, '2999-01-01', { antes: { emo: 'paz' } })).status, 400, 'dia que ainda não chegou');
  const vcDiario = await fetch(base + '/api/pessoas?lista=diario', { headers: { Authorization: 'Bearer ' + ADMIN, 'X-Ver-Como': 'p:' + cadastroPorNome('pessoas', 'Ana')[0] } });
  const jv = await vcDiario.json();
  assert.equal(vcDiario.status, 200, JSON.stringify(jv));
  assert.equal(jv.privado, true);
  assert.deepEqual(jv.dias, [], 'no Ver como o diário vem fechado, sem os dias');
  // Ciclo: só com menstruada; fluxo e sintomas só os da lista.
  const c = await salvar(ana, '2024-03-03', { ciclo: { menstruada: true, fluxo: 'forte', sintomas: ['colica', 'xx', 'colica'] } });
  assert.deepEqual(c.json.dados, { ciclo: { menstruada: true, fluxo: 'forte', sintomas: ['colica'] } });
  assert.deepEqual((await salvar(ana, '2024-03-03', { ciclo: { menstruada: false, fluxo: 'leve' } })).json.dados, {}, 'sem menstruada, o ciclo cai fora');
  assert.deepEqual((await ler(ana)).json.dias.map((d) => d.data), ['2024-03-02']);
  assert.equal((await ler(ADMIN)).json.dias.some((d) => d.data === '2024-03-02'), false, 'o root não vê o diário dos outros');
  await salvar(ana, '2024-03-02', {});
  assert.equal((await ler(ana)).json.dias.length, 0, 'dia vazio é apagado');
  await pub(false);
});

caso(97, 'diário: cuidados do dia', async () => {
  const pub = (publicada) => api('POST', '/api/pessoas', ADMIN, { acao: 'diario', op: 'publicar', publicada });
  const op = (tok, b) => api('POST', '/api/pessoas', tok, { acao: 'diario', ...b });
  const ana = await tokenCorrente('Ana');
  await pub(true);
  const r = await op(ana, { op: 'salvar', data: '2024-03-05', dados: { habitos: { preceito: true, agua: true, litros: '1,5', banho: true, ervas: ['arruda', 'inventada'] } } });
  assert.deepEqual(r.json.dados, { habitos: { preceito: true, agua: true, litros: 1.5, banho: true, ervas: ['arruda'] } });
  await op(ana, { op: 'salvar', data: '2024-03-05', dados: {} });
  assert.equal('galeria' in (await api('GET', '/api/pessoas?lista=diario', ana)).json, false, 'a Galeria saiu do Diário');
  await pub(false);
});

caso(98, 'diário: diabetes (glicemia, remédio, insulina, hipo, peso, HbA1c e configuração) só pelo normalizarDia', async () => {
  const pub = (publicada) => api('POST', '/api/pessoas', ADMIN, { acao: 'diario', op: 'publicar', publicada });
  const op = (tok, b) => api('POST', '/api/pessoas', tok, { acao: 'diario', ...b });
  const ana = await tokenCorrente('Ana');
  await pub(true);
  const r = await op(ana, { op: 'salvar', data: '2024-03-06', dados: {
    glicemia: [{ h: '12:40', v: '185', m: 'depoisAlmoco' }, { h: '07:10', v: 62 }, { h: '08:00', v: 900 }],
    remedio: true, insulina: [{ tipo: 'basal', u: '10,5' }, { tipo: 'rapida', u: 500 }],
    hipo: { sintomas: ['tremor', 'inventado'], fiz: ['suco'] }, peso: '82,46', hba1c: { v: '7,2', data: '2024-02-20' },
    diabetes: { tipo: 'tipo2', insulina: true, alvo: { min: 70, max: 160 }, altura: 170, dose: 12 },
  } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(r.json.dados, {
    glicemia: [{ h: '07:10', v: 62, m: 'jejum' }, { h: '12:40', v: 185, m: 'depoisAlmoco' }],
    remedio: true, insulina: [{ tipo: 'basal', u: 10.5 }], hipo: { sintomas: ['tremor'], fiz: ['suco'] }, peso: 82.5,
    hba1c: { v: 7.2, data: '2024-02-20' }, diabetes: { tipo: 'tipo2', insulina: true, alvo: { min: 70, max: 160 }, altura: 170 },
  });
  const sem = await op(ana, { op: 'salvar', data: '2024-03-06', dados: { glicemia: [{ h: '08:00', v: 110 }], hipo: { sintomas: ['tremor'] } } });
  assert.deepEqual(sem.json.dados, { glicemia: [{ h: '08:00', v: 110, m: 'jejum' }] }, 'sem medição abaixo de 70, a hipo cai fora');
  // Sub-aba Saúde: remédios e refeições; a lista vazia (parou com todos) fica gravada.
  const saude = { medicacao: [{ id: 'm1', nome: 'Metformina', dose: '500 mg', horas: ['08:00'] }], tomados: [{ id: 'm1', nome: 'Metformina', p: '08:00', h: '08:10' }],
    refeicoes: [{ t: 'almoco', h: '12:30', itens: ['Arroz'], qtd: ['150 g'], prot: 32.5, kcal: 450 }], pressao: [{ h: '08:00', s: 120, d: 80, b: 70 }], metaPressao: { s: 130, d: 80 },
    fichaTreino: { nome: 'Força', treinos: [{ nome: 'A', ex: [{ n: 'Supino', s: 3, r: '12', i: 40, c: [20] }] }] }, treinos: [{ t: 'A', h: '18:00', ex: [{ n: 'Supino', c: [20, 22, 24], r: [12, 10, 8] }] }], medidas: { cintura: 82.5, braco: 34 }, corridas: [{ tp: 'corrida', m: 5200, s: 1830, e: 'moderado', obs: 'No parque' }], saida: { tp: 'caminhada', ini: 1709721000000, s: 60 } };
  const salvarSaude = async (dados) => (await op(ana, { op: 'salvar', data: '2024-03-06', dados })).json.dados;
  // Treinos começam desligados: quem não é root não grava; ligados, grava; desligados de novo, o que já estava fica.
  const { fichaTreino, treinos, medidas, corridas, saida, ...semTreinos } = saude;
  assert.deepEqual(await salvarSaude({ ...saude, inventado: 1 }), semTreinos);
  assert.equal((await op(ana, { op: 'treinos', publicada: true })).status, 403);
  assert.equal((await op(ADMIN, { op: 'treinos', publicada: true })).json.treinos, true);
  assert.deepEqual(await salvarSaude(saude), saude);
  // Cadastro de treinos: só o root grava; quem vê os Treinos lê; versão velha ou item inválido não grava.
  const cat = { exercicios: [{ id: 'e1', n: 'Supino', v: 'dQw4w9WgXcQ', s: 3, r: '12' }], blocos: [{ id: 'basico', n: 'Básico' }], treinos: [{ id: 't1', nome: 'Treino A', b: 'basico', ex: [{ e: 'e1', s: 3, r: '10' }] }] };
  assert.equal((await op(ana, { op: 'catalogo', rev: 0, dados: cat })).status, 403);
  assert.deepEqual((await op(ADMIN, { op: 'catalogo', rev: 0, dados: cat })).json, { catalogo: { ...cat, rev: 1 } });
  assert.equal((await op(ADMIN, { op: 'catalogo', rev: 0, dados: cat })).status, 400, 'versão velha');
  assert.equal((await op(ADMIN, { op: 'catalogo', rev: 1, dados: { ...cat, exercicios: [] } })).status, 400, 'treino com exercício que não existe');
  const lerDiario = async (tok) => (await api('GET', '/api/pessoas?lista=diario', tok)).json;
  assert.deepEqual((await lerDiario(ana)).catalogo, { ...cat, rev: 1 });
  // Treino escondido: o root continua vendo no cadastro; para os outros, nem chega.
  const escondido = { ...cat, ocultos: ['evolucao'], treinos: [{ ...cat.treinos[0], off: true }] };
  assert.equal((await op(ADMIN, { op: 'catalogo', rev: 1, dados: escondido })).status, 200);
  assert.deepEqual([(await lerDiario(ADMIN)).catalogo, (await lerDiario(ana)).catalogo], [{ ...escondido, rev: 2 }, { ...escondido, treinos: [], rev: 2 }]);
  assert.equal((await op(ADMIN, { op: 'treinos', publicada: false })).json.treinos, false);
  assert.deepEqual(await salvarSaude(semTreinos), saude);
  assert.equal('catalogo' in (await lerDiario(ana)), false);
  // Desligados, quem o root escolheu vê e grava; só o root escolhe e só ele recebe a lista.
  const chaveAna = 'p:' + (await api('GET', '/api/auth/me', ana)).json.pessoaId;
  const testador = (tok, chave, incluir) => op(tok, { op: 'testador', chave, incluir });
  assert.equal((await testador(ana, chaveAna, true)).status, 403);
  assert.equal((await testador(ADMIN, 'p:00000000-0000-4000-8000-000000000000', true)).status, 400);
  assert.equal((await testador(ADMIN, 'x', true)).status, 400);
  await testador(ADMIN, chaveAna, true);
  const posta = (await testador(ADMIN, chaveAna, true)).json;
  assert.deepEqual([posta.treinos, posta.testadores], [false, [chaveAna]], 'pôr de novo não repete');
  const vista = await lerDiario(ana);
  assert.deepEqual([vista.treinos, vista.catalogo.rev, 'testadores' in vista], [true, 2, false]);
  assert.deepEqual(await salvarSaude(semTreinos), semTreinos, 'quem testa grava (aqui, apaga) os treinos');
  assert.deepEqual(await salvarSaude(saude), saude);
  assert.equal((await lerDiario(await tokenCorrente('Bruno'))).treinos, false, 'os outros não veem');
  assert.deepEqual((await testador(ADMIN, chaveAna, false)).json.testadores, []);
  assert.equal((await lerDiario(ana)).treinos, false);
  await op(ADMIN, { op: 'treinos', publicada: true });
  assert.deepEqual((await op(ana, { op: 'salvar', data: '2024-03-06', dados: { medicacao: [] } })).json.dados, { medicacao: [] });
  await op(ana, { op: 'salvar', data: '2024-03-06', dados: {} });
  await op(ADMIN, { op: 'treinos', publicada: false });
  await pub(false);
});

caso(99, 'Galeria de fotos da aba Geral (até 2 por pessoa, curtidas, exclusão), sem depender do Diário', async () => {
  const ler = (tok) => api('GET', '/api/pessoas?lista=galeria', tok);
  const op = (tok, b) => api('POST', '/api/pessoas', tok, { acao: 'galeria', ...b });
  const ana = await tokenCorrente('Ana');
  await api('POST', '/api/pessoas', ADMIN, { acao: 'diario', op: 'publicar', publicada: false });

  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 1)]).toString('base64');
  assert.deepEqual((await ler(ana)).json, { root: false, fotos: [] });
  assert.equal((await op(ana, { op: 'fotoEnviar', foto: Buffer.alloc(200, 1).toString('base64') })).status, 400, 'só JPEG');
  const env = await op(ana, { op: 'fotoEnviar', foto: jpeg, descricao: '  Gira  linda ' });
  assert.equal(env.status, 200, JSON.stringify(env.json));
  const [f] = env.json.fotos;
  assert.equal(f.descricao, 'Gira linda');
  assert.equal(f.minha, true);
  // Até 2 fotos por pessoa: a segunda entra, a terceira não; quem subiu exclui a sua.
  const seg = await op(ana, { op: 'fotoEnviar', foto: jpeg });
  assert.equal(seg.status, 200, JSON.stringify(seg.json));
  assert.equal(seg.json.fotos.filter((x) => x.minha).length, 2);
  assert.equal((await op(ana, { op: 'fotoEnviar', foto: jpeg })).status, 400, 'até 2 fotos por pessoa');
  assert.equal((await op(ana, { op: 'fotoExcluir', id: seg.json.fotos[0].id })).json.fotos.length, 1);
  const img = await fetch(`${base}/api/pessoas?lista=diarioFoto&id=${f.id}&v=${f.v}`);
  assert.equal(img.headers.get('content-type'), 'image/jpeg');
  assert.match(img.headers.get('cache-control'), /public.*s-maxage/, 'a Vercel guarda a foto da galeria');
  assert.equal(Buffer.from(await img.arrayBuffer()).toString('base64'), jpeg);
  assert.equal((await op(ADMIN, { op: 'fotoCurtir', id: f.id })).json.fotos[0].curtidas, 1);
  const g = (await ler(ADMIN)).json;
  assert.equal(g.root, true);
  assert.equal(g.fotos[0].curti, true);
  assert.equal(g.fotos[0].minha, false);
  assert.equal((await op(ADMIN, { op: 'fotoCurtir', id: f.id })).json.fotos[0].curtidas, 0, 'tocar de novo descurte');
  const anaId = cadastroPorNome('pessoas', 'Ana')[0];
  await op(ana, { op: 'fotoCurtir', id: f.id });
  const vc = await fetch(base + '/api/pessoas?lista=galeria', { headers: { Authorization: 'Bearer ' + ADMIN, 'X-Ver-Como': 'p:' + anaId } });
  assert.equal(vc.status, 200, 'no Ver como a galeria aparece');
  const fv = (await vc.json()).fotos.find((x) => x.id === f.id);
  assert.equal(fv.curtidas, 1);
  assert.equal(fv.curti, false, 'as curtidas de cada um não aparecem no Ver como');
  await op(ana, { op: 'fotoCurtir', id: f.id });
  // Vai junto com os outros blocos da Geral, igual à rota própria.
  assert.deepEqual((await api('GET', '/api/oferendas?lista=geral&partes=galeria', ana)).json.galeria, (await ler(ana)).json);
  // Cada foto fica 6 dias desde o envio: com 5 dias continua; passou de 6, some na próxima leitura.
  sql(`update diario_fotos set criado_em = now() - interval '5 days 23 hours' where id = '${f.id}'`);
  assert.equal((await ler(ana)).json.fotos.length, 1);
  sql(`update diario_fotos set criado_em = now() - interval '6 days 1 minute' where id = '${f.id}'`);
  assert.deepEqual((await ler(ana)).json.fotos, []);
  const nova = (await op(ana, { op: 'fotoEnviar', foto: jpeg })).json.fotos[0];
  assert.equal((await op(ADMIN, { op: 'fotoExcluir', id: nova.id })).status, 200, 'o root apaga qualquer uma');
  assert.equal((await op(ADMIN, { op: 'outra' })).status, 400);
});

caso(152, 'v275: pedido de treino, do pedido ao uso, com aviso; o root só lê o pedido', async () => {
  const { generateKeyPairSync } = await import('node:crypto');
  const jwk = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' });
  const nomes = ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY'], env = Object.fromEntries(nomes.map((k) => [k, process.env[k]])), fetchReal = globalThis.fetch;
  const pushes = [];
  globalThis.fetch = async (url, o) => { if (!String(url).startsWith('https://push.teste/')) return fetchReal(url, o); pushes.push(String(url)); return new Response(null, { status: 201 }); };
  const op = (tok, o, b = {}) => api('POST', '/api/pessoas', tok, { acao: 'diario', op: o, ...b });
  const ler = async (tok) => (await api('GET', '/api/pessoas?lista=diario', tok)).json;
  const tipo = async (endpoint) => (await api('POST', '/api/auth/avisoTipo', null, { endpoint })).json.tipo;
  const ana = await tokenCorrente('Ana'), bruno = await tokenCorrente('Bruno');
  const dados = { obj: 'forca', nivel: 'basico', dias: 3, onde: 'academia', dor: 'Joelho', obs: 'Só 40 min' };
  const ficha = { nome: 'Da Ana', treinos: [{ nome: 'A', ex: [{ n: 'Supino', s: 3, r: '12' }] }] };
  try {
    Object.assign(process.env, { VAPID_PUBLIC_KEY: Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]).toString('base64url'), VAPID_PRIVATE_KEY: jwk.d });
    await op(ADMIN, 'publicar', { publicada: true });
    assert.equal((await op(ana, 'pedirTreino', { dados })).status, 403, 'Treinos desligados');
    assert.equal('pedido' in (await ler(ana)), false);
    await op(ADMIN, 'treinos', { publicada: true });
    assert.equal((await op(ana, 'avisoTreino', { endpoint: 'https://push.teste/root', adm: true })).status, 403);
    assert.equal((await op(ADMIN, 'avisoTreino', { endpoint: 'https://push.teste/root', adm: true })).status, 200);
    assert.equal((await op(ana, 'avisoTreino', { endpoint: 'https://push.teste/ana' })).status, 200);
    assert.equal((await op(ana, 'pedirTreino', { dados: { ...dados, dias: 9 } })).status, 400);

    const r = await op(ana, 'pedirTreino', { dados: { ...dados, lixo: 1 } });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.deepEqual([r.json.pedido.situacao, r.json.pedido.dados], ['novo', dados]);
    assert.equal('avisar' in r.json, false, 'os aparelhos do root não vão para a pessoa');
    assert.deepEqual(pushes, ['https://push.teste/root']);
    assert.deepEqual([await tipo('https://push.teste/root'), await tipo('https://push.teste/root'), await tipo('https://push.teste/ana')], ['treinoPedido', 'pagamento', 'pagamento']);
    assert.equal((await op(ana, 'pedirTreino', { dados })).status, 400, 'um aberto por vez');
    const { id } = r.json.pedido;

    // Só o root vê a lista e atende; cada um só o seu.
    const doBruno = await ler(bruno);
    assert.deepEqual([doBruno.pedido, 'pedidos' in doBruno], [null, false]);
    const [P] = (await ler(ADMIN)).pedidos;
    assert.deepEqual([P.id, P.nome, P.dados], [id, 'Ana', dados]);
    assert.deepEqual(Object.keys(P).sort(), ['criadoEm', 'dados', 'id', 'nome', 'resposta', 'situacao'], 'nada do diário da pessoa');
    assert.equal((await op(bruno, 'atenderPedido', { id, resposta: { recado: 'x' } })).status, 403);
    await op(bruno, 'fecharPedido', { id, fim: 'cancelar' });
    assert.equal((await op(ADMIN, 'atenderPedido', { id })).json.pedidos[0].situacao, 'andamento');
    assert.equal((await op(ADMIN, 'atenderPedido', { id, resposta: { recado: ' ' } })).status, 400);
    pushes.length = 0;
    const e = await op(ADMIN, 'atenderPedido', { id, resposta: { recado: 'Vá devagar', ficha } });
    assert.equal(e.status, 200, JSON.stringify(e.json));
    assert.deepEqual([pushes, await tipo('https://push.teste/ana')], [['https://push.teste/ana'], 'treinoPronto']);
    assert.deepEqual((await ler(ana)).pedido.resposta, { recado: 'Vá devagar', ficha });

    // Respondido não se cancela; usar conclui e apaga a dor, a observação e a resposta.
    assert.equal((await op(ana, 'fecharPedido', { id, fim: 'cancelar' })).json.pedido.situacao, 'enviado');
    assert.equal((await op(ana, 'fecharPedido', { id, fim: 'x' })).status, 400);
    assert.equal((await op(ana, 'fecharPedido', { id, fim: 'usou' })).json.pedido, null);
    const { dor, obs, ...resto } = dados, [C] = (await ler(ADMIN)).pedidos;
    assert.deepEqual([C.situacao, C.fim, C.dados], ['concluido', 'usou', resto]);
    assert.equal(sql(`select resposta is null from treinos_pedidos where id = '${id}'`), 't');
    assert.equal((await op(ADMIN, 'atenderPedido', { id, resposta: { recado: 'x' } })).status, 400, 'já concluído');

    // Pode pedir de novo; cancelar apaga.
    const novo = (await op(ana, 'pedirTreino', { dados })).json.pedido;
    assert.equal((await op(ana, 'fecharPedido', { id: novo.id, fim: 'cancelar' })).json.pedido, null);
    assert.equal(sql('select count(*) from treinos_pedidos'), '1');
    // No Ver como, o pedido da pessoa não aparece.
    const vc = await fetchReal(base + '/api/pessoas?lista=diario', { headers: { Authorization: 'Bearer ' + ADMIN, 'X-Ver-Como': 'p:' + cadastroPorNome('pessoas', 'Ana')[0] } }).then((x) => x.json());
    assert.deepEqual([vc.pedido, 'pedidos' in vc], [null, false]);
  } finally {
    globalThis.fetch = fetchReal;
    for (const k of nomes) { if (env[k] === undefined) delete process.env[k]; else process.env[k] = env[k]; }
    sql('delete from treinos_pedidos; delete from treinos_push');
    await op(ADMIN, 'treinos', { publicada: false });
    await op(ADMIN, 'publicar', { publicada: false });
  }
});

caso(153, 'v276: competição só com quem quis entrar; o placar não sai para os outros', async () => {
  const { valorDisputa } = await import('../../shared/treinoDisputa.js');
  const { hojeBR } = await import('../../shared/formato.js');
  const maisDias = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
  const op = (tok, o, b = {}) => api('POST', '/api/pessoas', tok, { acao: 'diario', op: o, ...b });
  const ler = async (tok) => (await api('GET', '/api/pessoas?lista=diario', tok)).json;
  const ana = await tokenCorrente('Ana'), bruno = await tokenCorrente('Bruno'), h = hojeBR(), ontem = maisDias(h, -1), antes = maisDias(h, -5);
  const D = { nome: 'Corrida do mês', tp: 'corrida', ini: ontem, fim: maisDias(h, 10) }, corr = (tp, m) => ({ tp, m, s: Math.round(m * 0.4) });
  try {
    await op(ADMIN, 'publicar', { publicada: true });
    await op(ADMIN, 'treinos', { publicada: true });
    assert.equal((await op(ADMIN, 'criarDisputa', { dados: { ...D, tp: 'peso' } })).status, 400);
    const r = await op(ADMIN, 'criarDisputa', { dados: D });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    const { id } = r.json.disputas[0];
    // Desligado (o começo): só o root vê; os outros não entram nem criam.
    const antesDeLigar = await ler(bruno);
    assert.deepEqual([antesDeLigar.desafios, antesDeLigar.disputas], [false, []]);
    assert.equal((await op(ana, 'entrarDisputa', { id, entrar: true })).status, 403);
    assert.equal((await op(ana, 'desafios', { publicada: true })).status, 403);
    const lig = await op(ADMIN, 'desafios', { publicada: true });
    assert.deepEqual([lig.json.desafios, lig.json.disputas.length], [true, 1], JSON.stringify(lig.json));
    for (const [data, dados] of [[antes, { corridas: [corr('corrida', 9000)] }], [ontem, { corridas: [corr('corrida', 5000), corr('caminhada', 2000)] }], [h, { corridas: [corr('corrida', 1500)], treinos: [{ t: 'A', ex: [{ n: 'Supino' }] }] }]]) {
      assert.equal((await op(ana, 'salvar', { data, dados })).status, 200);
    }

    // Sem entrar, ninguém aparece, nem para o root.
    assert.deepEqual((await ler(bruno)).disputas, [{ id, ...D, descricao: '', regras: '', premio: '', autor: '', meu: false, situacao: 'publicada', n: 0, participo: false, placar: null }]);
    assert.deepEqual((await ler(ADMIN)).disputas[0].placar, []);
    const e = await op(ana, 'entrarDisputa', { id, entrar: true });
    assert.equal(e.status, 200, JSON.stringify(e.json));
    assert.deepEqual(e.json.disputas[0].placar, [{ nome: 'Ana', eu: true, v: 6500, fotos: 0 }]);
    assert.equal(valorDisputa((await ler(ana)).dias, D, h), 6500, 'a tela e o banco fazem a mesma conta');
    const [b] = (await ler(bruno)).disputas;
    assert.deepEqual([b.n, b.participo, b.placar], [1, false, null], 'quem não entrou vê só quantos são');
    assert.deepEqual((await ler(ADMIN)).disputas[0].placar, [{ nome: 'Ana', eu: false, v: 6500, fotos: 0 }]);
    // Desligar de novo esconde de todos, e o root deixa de ver o número de quem entrou.
    assert.deepEqual((await op(ADMIN, 'desafios', { publicada: false })).json.disputas[0].placar, []);
    assert.deepEqual((await ler(ana)).disputas, []);
    await op(ADMIN, 'desafios', { publicada: true });
    assert.deepEqual((await op(bruno, 'entrarDisputa', { id, entrar: true })).json.disputas[0].placar, [{ nome: 'Ana', eu: false, v: 6500, fotos: 0 }, { nome: 'Bruno', eu: true, v: 0, fotos: 0 }]);

    // Dias com treino e caminhada: a mesma conta da tela.
    for (const [tp, v] of [['dias', 2], ['caminhada', 2000]]) {
      const nova = (await op(ADMIN, 'criarDisputa', { dados: { ...D, tp } })).json.disputas.find((x) => x.tp === tp);
      const minha = (await op(ana, 'entrarDisputa', { id: nova.id, entrar: true })).json.disputas.find((x) => x.tp === tp);
      assert.deepEqual([minha.placar[0].v, valorDisputa((await ler(ana)).dias, nova, h)], [v, v]);
    }

    // Terminada: não entra mais ninguém, mas sair vale sempre; depois de 30 dias, some.
    sql(`update treinos_disputas set ini = '${antes}', fim = '${ontem}' where id = '${id}'`);
    assert.equal((await ler(ana)).disputas.find((x) => x.id === id).placar.find((x) => x.eu).v, 14000, 'só até o fim');
    assert.equal((await op(ana, 'entrarDisputa', { id, entrar: true })).status, 400);
    await op(ADMIN, 'treinos', { publicada: false });
    assert.equal((await op(bruno, 'entrarDisputa', { id, entrar: true })).status, 403);
    assert.equal((await op(bruno, 'entrarDisputa', { id, entrar: false })).status, 200);
    assert.equal(sql(`select count(*) from treinos_disputas_gente where disputa = '${id}'`), '1');
    assert.equal('disputas' in (await ler(bruno)), false);
    sql(`update treinos_disputas set ini = '${maisDias(h, -40)}', fim = '${maisDias(h, -31)}' where id = '${id}'`);
    assert.equal((await ler(ADMIN)).disputas.some((x) => x.id === id), false);

    await op(ana, 'excluirDisputa', { id });
    assert.equal(sql(`select count(*) from treinos_disputas where id = '${id}'`), '1', 'só o root ou quem criou exclui');
    for (const x of (await ler(ADMIN)).disputas) await op(ADMIN, 'excluirDisputa', { id: x.id });
    assert.deepEqual((await ler(ADMIN)).disputas, []);
  } finally {
    sql('delete from treinos_disputas');
    await op(ADMIN, 'desafios', { publicada: false });
    await op(ADMIN, 'treinos', { publicada: true });   // desligado, o salvar mantém os treinos
    for (const data of [antes, ontem, h]) await op(ana, 'salvar', { data, dados: {} });
    await op(ADMIN, 'treinos', { publicada: false });
    await op(ADMIN, 'publicar', { publicada: false });
  }
});

caso(154, 'v277: desafio de uma pessoa só aparece depois que o root publica', async () => {
  const { hojeBR } = await import('../../shared/formato.js');
  const op = (tok, o, b = {}) => api('POST', '/api/pessoas', tok, { acao: 'diario', op: o, ...b });
  const ler = async (tok) => (await api('GET', '/api/pessoas?lista=diario', tok)).json.disputas;
  const ana = await tokenCorrente('Ana'), bruno = await tokenCorrente('Bruno'), h = hojeBR(), dia = (n) => new Date(Date.parse(h) + n * 864e5).toISOString().slice(0, 10);
  const D = { nome: 'Desafio da Ana', tp: 'dias', ini: h, fim: dia(6), descricao: 'Vamos juntos', regras: 'Vale caminhada', premio: 'Um livro' };
  try {
    await op(ADMIN, 'publicar', { publicada: true });
    assert.equal((await op(ana, 'criarDisputa', { dados: D })).status, 403, 'Treinos desligados');
    await op(ADMIN, 'treinos', { publicada: true });
    assert.equal((await op(ana, 'criarDisputa', { dados: D })).status, 403, 'desafios desligados');
    await op(ADMIN, 'desafios', { publicada: true });
    assert.equal((await op(ana, 'criarDisputa', { dados: { ...D, ini: dia(-1) } })).status, 400);
    const r = await op(ana, 'criarDisputa', { dados: { ...D, situacao: 'publicada', autorNome: 'Outra' } });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    const [{ id, ...x }] = r.json.disputas;
    assert.deepEqual(x, { ...D, autor: 'Ana', meu: true, situacao: 'aguardando', n: 0, participo: false, placar: null });
    assert.equal((await op(ana, 'criarDisputa', { dados: D })).status, 400, 'um por pessoa');
    assert.deepEqual(await ler(bruno), [], 'antes de publicar, os outros não veem');
    assert.equal((await op(bruno, 'entrarDisputa', { id, entrar: true })).status, 400);
    assert.equal((await op(ana, 'publicarDisputa', { id, publicar: true })).status, 403);
    assert.equal((await ler(ADMIN))[0].situacao, 'aguardando');

    assert.equal((await op(ADMIN, 'publicarDisputa', { id, publicar: true })).json.disputas[0].situacao, 'publicada');
    assert.equal((await op(ADMIN, 'publicarDisputa', { id, publicar: false })).status, 400, 'já respondido');
    const [b] = await ler(bruno);
    assert.deepEqual([b.autor, b.meu, b.premio, b.regras], ['Ana', false, 'Um livro', 'Vale caminhada']);
    assert.equal((await op(bruno, 'entrarDisputa', { id, entrar: true })).status, 200);
    assert.equal((await ler(ana))[0].placar, null, 'quem criou só vê o placar se entrar');
    await op(bruno, 'excluirDisputa', { id });
    assert.equal((await ler(bruno)).length, 1);
    assert.deepEqual((await op(ana, 'excluirDisputa', { id })).json.disputas, []);

    // Recusado: só quem criou vê, e pode criar outro.
    const outro = (await op(ana, 'criarDisputa', { dados: D })).json.disputas[0].id;
    assert.deepEqual((await op(ADMIN, 'publicarDisputa', { id: outro, publicar: false })).json.disputas, []);
    assert.equal((await ler(ana))[0].situacao, 'recusada');
    assert.deepEqual((await op(ana, 'criarDisputa', { dados: D })).json.disputas.map((y) => y.situacao), ['aguardando']);

    // Até 8 publicadas: o root não cria nem publica a mais.
    for (let i = 0; i < 8; i++) assert.equal((await op(ADMIN, 'criarDisputa', { dados: D })).status, 200);
    assert.equal((await op(ADMIN, 'criarDisputa', { dados: D })).status, 400);
    const espera = (await ler(ADMIN)).find((y) => y.situacao === 'aguardando');
    assert.equal((await op(ADMIN, 'publicarDisputa', { id: espera.id, publicar: true })).status, 400);
  } finally {
    sql('delete from treinos_disputas');
    await op(ADMIN, 'desafios', { publicada: false });
    await op(ADMIN, 'treinos', { publicada: false });
    await op(ADMIN, 'publicar', { publicada: false });
  }
});

caso(155, 'v277: foto do dia do desafio, só para participantes e root; a imagem some em 7 dias', async () => {
  const { hojeBR } = await import('../../shared/formato.js');
  const op = (tok, o, b = {}) => api('POST', '/api/pessoas', tok, { acao: 'diario', op: o, ...b });
  const ana = await tokenCorrente('Ana'), bruno = await tokenCorrente('Bruno'), h = hojeBR(), dia = (n) => new Date(Date.parse(h) + n * 864e5).toISOString().slice(0, 10);
  const jpeg = (n, tam = 200) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(tam, n)]).toString('base64');
  try {
    await op(ADMIN, 'publicar', { publicada: true });
    await op(ADMIN, 'treinos', { publicada: true });
    await op(ADMIN, 'desafios', { publicada: true });
    const { id } = (await op(ADMIN, 'criarDisputa', { dados: { nome: 'Com foto', tp: 'dias', ini: dia(-10), fim: dia(5) } })).json.disputas[0];
    assert.equal((await op(ana, 'desafioFotoEnviar', { id, foto: jpeg(1) })).status, 400, 'só quem participa');
    await op(ana, 'entrarDisputa', { id, entrar: true });
    assert.equal((await op(ana, 'desafioFotoEnviar', { id, foto: Buffer.alloc(300, 1).toString('base64') })).status, 400, 'só JPEG');
    assert.equal((await op(ana, 'desafioFotoEnviar', { id, foto: jpeg(1, 90 * 1024) })).status, 400, 'grande demais');
    const e = await op(ana, 'desafioFotoEnviar', { id, foto: jpeg(1) });
    assert.equal(e.status, 200, JSON.stringify(e.json));
    const [{ id: foto, ...x }] = e.json.fotos;
    assert.deepEqual(x, { nome: 'Ana', data: h, eu: true, tem: true, vale: false, joinhas: 0, dei: false });
    assert.equal((await op(ana, 'desafioFotoEnviar', { id, foto: jpeg(2) })).json.fotos.length, 1, 'a do mesmo dia é trocada');
    assert.equal((await op(ana, 'desafioFoto', { id: foto })).json.foto, jpeg(2));

    // Quem não participa não vê a lista nem a imagem; o root vê; quem entra passa a ver.
    assert.deepEqual((await op(bruno, 'desafioFotos', { id })).json.fotos, []);
    assert.equal((await op(bruno, 'desafioFoto', { id: foto })).status, 404);
    assert.equal((await op(ADMIN, 'desafioFoto', { id: foto })).status, 200);
    await op(bruno, 'entrarDisputa', { id, entrar: true });
    assert.deepEqual((await op(bruno, 'desafioFotos', { id })).json.fotos.map((y) => [y.nome, y.eu]), [['Ana', false]]);
    assert.equal((await op(bruno, 'desafioFoto', { id: foto })).json.foto, jpeg(2));
    assert.equal((await op(bruno, 'desafioFotoExcluir', { id: foto })).status, 400);

    // Joinhas: a própria e a de quem não participa não contam; com 4 ou mais no desafio, precisa de 3.
    const joinha = (tok, dar = true, qual = foto) => op(tok, 'desafioJoinha', { id: qual, dar });
    const doPlacar = (j) => j.disputas.find((y) => y.id === id).placar.find((y) => y.nome === 'Ana').fotos;
    assert.equal((await joinha(ana)).status, 400);
    assert.equal((await joinha(ADMIN)).status, 400);
    sql(`insert into treinos_disputas_gente (disputa, chave, nome) values ('${id}', 'p:t1', 'T1'), ('${id}', 'p:t2', 'T2')`);
    const j1 = await joinha(bruno);
    assert.deepEqual([j1.status, j1.json.precisa, j1.json.fotos[0].joinhas, j1.json.fotos[0].dei, j1.json.fotos[0].vale, doPlacar(j1.json)], [200, 3, 1, true, false, 0]);
    assert.equal((await joinha(bruno)).json.fotos[0].joinhas, 1, 'uma por pessoa');
    sql(`insert into treinos_disputas_joinhas (foto, disputa, chave) values ('${foto}', '${id}', 'p:t1'), ('${foto}', '${id}', 'p:t2')`);
    const j3 = await joinha(bruno);
    assert.deepEqual([j3.json.fotos[0].joinhas, j3.json.fotos[0].vale, doPlacar(j3.json)], [3, true, 1]);
    assert.equal((await joinha(bruno, false)).json.fotos[0].vale, false, 'tirou: volta a faltar');
    // Só 2 no desafio: vale com a do outro. Entrar mais gente depois não desfaz; trocar a foto zera.
    sql("delete from treinos_disputas_gente where chave in ('p:t1', 'p:t2')");
    const so2 = await joinha(bruno);
    assert.deepEqual([so2.json.precisa, so2.json.fotos[0].joinhas, so2.json.fotos[0].vale], [1, 1, true]);
    sql(`insert into treinos_disputas_gente (disputa, chave, nome) values ('${id}', 'p:t1', 'T1'), ('${id}', 'p:t2', 'T2')`);
    const mais = (await op(ana, 'desafioFotos', { id })).json;
    assert.deepEqual([mais.precisa, mais.fotos[0].vale], [3, true]);
    const [trocada] = (await op(ana, 'desafioFotoEnviar', { id, foto: jpeg(4) })).json.fotos;
    assert.deepEqual([trocada.joinhas, trocada.vale], [0, false]);
    await op(ADMIN, 'desafios', { publicada: false });
    assert.equal((await op(bruno, 'desafioFoto', { id: foto })).status, 404, 'desligado, ninguém vê a dos outros');
    assert.equal((await op(ADMIN, 'desafioFoto', { id: foto })).status, 404);
    await op(ADMIN, 'desafios', { publicada: true });

    // Depois de 7 dias a imagem é apagada, e o dia continua contado.
    sql(`update treinos_disputas_fotos set data = '${dia(-7)}' where id = '${foto}'`);
    assert.equal((await joinha(bruno)).status, 400, 'sem a imagem, não há o que conferir');
    assert.equal((await op(ana, 'desafioFoto', { id: foto })).status, 404);
    assert.deepEqual((await op(ana, 'desafioFotos', { id })).json.fotos.map((y) => [y.data, y.tem]), [[dia(-7), false]]);
    assert.equal(sql(`select foto is null from treinos_disputas_fotos where id = '${foto}'`), 't');

    // O root exclui a de qualquer um; sair apaga as da pessoa.
    const b = (await op(bruno, 'desafioFotoEnviar', { id, foto: jpeg(3) })).json.fotos.find((y) => y.eu);
    assert.equal((await op(ADMIN, 'desafioFotoExcluir', { id: b.id })).json.fotos.length, 1);
    await op(ana, 'entrarDisputa', { id, entrar: false });
    assert.equal(sql('select count(*) from treinos_disputas_fotos'), '0');
  } finally {
    sql('delete from treinos_disputas');
    await op(ADMIN, 'desafios', { publicada: false });
    await op(ADMIN, 'treinos', { publicada: false });
    await op(ADMIN, 'publicar', { publicada: false });
  }
});
