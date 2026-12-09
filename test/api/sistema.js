// Testes de integração da API: instalação, módulos, ensaio da migração, identidade da casa, abertura do app, backup e rotas antigas.
// Roda pelo test/api.test.js (ordem e banco compartilhados): veja test/api/contexto.js.

import { caso, assert, sql, api, base, ADMIN, USER, CASA_NOVA, TERREIRO, definirAdmin } from './contexto.js';

caso(1, 'instalação: código obrigatório e só uma vez', async () => {
  assert.deepEqual((await api('GET', '/api/auth/estado')).json, { instalado: false, casa: { nome: 'Nosso terreiro', sigla: '', logo: '' } });
  const dados = { nome: 'Mãe Joana', email: 'Admin@Corrente.org', senha: 'senha-forte-1' };
  assert.equal((await api('POST', '/api/auth/instalar', null, { ...dados, codigo: 'errado' })).status, 403);
  assert.equal((await api('POST', '/api/auth/instalar', null, { ...dados, codigo: 'codigo-de-teste', senha: '123' })).status, 400);
  const r = await api('POST', '/api/auth/instalar', null, { ...dados, codigo: 'codigo-de-teste' });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.usuario.papel, 'root', 'quem instala é o admin root (não precisa de cadastro na corrente)');
  assert.equal(r.json.usuario.email, 'admin@corrente.org');
  definirAdmin(r.json.token);
  const de2 = await api('POST', '/api/auth/instalar', null, { ...dados, email: 'outro@x.org', codigo: 'codigo-de-teste' });
  assert.equal(de2.status, 400);
  assert.match(de2.json.erro, /já foi instalado/);
  assert.equal((await api('GET', '/api/auth/estado')).json.instalado, true);
  // senha guardada com hash, nunca em texto
  assert.match(sql("select senha_hash from usuarios"), /^scrypt\$/);
});

caso(2, 'v226: banco novo nasce sem dados da CPJ e com os módulos desligados', async () => {
  const { MODULO_KEYS } = await import('../../shared/permissoes.js');
  assert.deepEqual({ ...CASA_NOVA, desligados: [...CASA_NOVA.desligados].sort() }, { turmas: '0', iemanja: '0', desligados: [...MODULO_KEYS].sort(), casa: '', festa: 'f', cpj: '0' });
});

caso(3, 'v226: módulo desligado some das permissões e as rotas recusam, até para o root', async () => {
  const salvar = (desligados, token = ADMIN, senha = 'senha-root-de-teste') => api('POST', '/api/usuarios', token, { acao: 'modulos', senha, desligados });
  // Nem o root muda sem a senha root (variável SENHA_ROOT).
  const abrir = (senha) => api('POST', '/api/usuarios', ADMIN, { acao: 'modulosAbrir', senha });
  assert.equal((await abrir('errada')).status, 403);
  assert.equal((await abrir('senha-root-de-teste')).status, 200);
  assert.equal((await salvar(['oraculo'], ADMIN, 'errada')).status, 403);
  assert.equal((await api('POST', '/api/usuarios', ADMIN, { acao: 'modulos', desligados: ['oraculo'] })).status, 403);
  const certa = process.env.SENHA_ROOT;
  process.env.SENHA_ROOT = '';
  try { assert.equal((await salvar([], ADMIN, '')).status, 503); } finally { process.env.SENHA_ROOT = certa; }
  assert.equal((await salvar(['oraculo'], null)).status, 401);
  assert.equal((await salvar(['nada'])).status, 400);
  try {
    const r = await salvar(['oraculo', 'ervas', 'diario']);
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.deepEqual(r.json.desligados, ['ervas', 'diario', 'oraculo']);
    const { permissoes } = (await api('GET', '/api/auth/me', ADMIN)).json;
    assert.ok(permissoes.includes('usuarios:gerenciar') && permissoes.includes('guias:gerenciar'));
    assert.ok(!permissoes.some((p) => /^(oraculo|ervas):/.test(p)));
    for (const rota of ['/api/oferendas?lista=oraculo', '/api/pessoas?lista=diario', '/api/ervas']) assert.equal((await api('GET', rota, ADMIN)).status, 403, rota);
    for (const url of ['/api/oferendas', '/api/oferendas?lista=x']) assert.equal((await api('POST', url, ADMIN, { acao: 'oraculo', op: 'publicar', publicado: true })).status, 403, url);
  } finally { await salvar([]); }
  assert.equal((await api('GET', '/api/oferendas?lista=oraculo', ADMIN)).status, 200);
});

caso(4, 'ensaio da migração: só com a senha root; aponta o índice que trava e não muda nada', async () => {
  const ensaio = (senha = 'senha-root-de-teste', token = ADMIN) => api('POST', '/api/usuarios', token, { acao: 'ensaioBanco', senha });
  assert.equal((await ensaio('errada')).status, 403);
  assert.equal((await ensaio(undefined, null)).status, 401);
  let r = await ensaio();
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(r.json, { ok: true });
  // Dois logins sem pessoa com o nome de uma pessoa da corrente: a migração antiga liga os dois à mesma pessoa.
  const pe = sql("insert into pessoas (nome, funcao) values ('Ensaio Duplo', 'medium') returning id");
  sql(`insert into usuarios (nome, email, papel, senha_hash) values ('Ensaio Duplo', 'ensaio1@x.org', 'admin', 'x'), ('ensaio duplo', 'ensaio2@x.org', 'admin', 'x')`);
  try {
    r = await ensaio();
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal(r.json.ok, false);
    assert.equal(r.json.codigo, '23505');
    assert.ok(r.json.indice, JSON.stringify(r.json));
    assert.equal(sql(`select count(*) from usuarios where pessoa_id = '${pe}'`), '0', 'o ensaio desfaz tudo');
  } finally {
    sql("delete from usuarios where email like 'ensaio_@x.org'");
    sql(`delete from pessoas where id = '${pe}'`);
  }
});

caso(5, 'migração: quem comprou dois PDFs não trava a atualização (índice antigo de uma compra por pessoa)', async () => {
  const [a, b] = sql(`insert into ebook_produtos (titulo, valor) values ('Ensaio A', 10), ('Ensaio B', 10) returning id`).split('\n');
  sql(`insert into ebook_compras (chave, produto_id) values ('p:ensaio', '${a}'), ('p:ensaio', '${b}')`);
  try {
    const r = await api('POST', '/api/usuarios', ADMIN, { acao: 'ensaioBanco', senha: 'senha-root-de-teste' });
    assert.deepEqual(r.json, { ok: true });
  } finally {
    sql(`delete from ebook_produtos where id in ('${a}', '${b}')`);
  }
});

caso(6, 'v224: identidade da casa — só o root grava; nome e logo são públicos', async () => {
  const casa = { nome: 'Casa de Teste', sigla: 'CT', oraculo: 'Maria Teste', endereco: 'Rua A, 1', local: `${TERREIRO.lat}, ${TERREIRO.lon}`, raio: 200 };
  assert.equal((await api('POST', '/api/usuarios', null, { acao: 'casa', casa })).status, 401);
  assert.equal((await api('POST', '/api/usuarios', ADMIN, { acao: 'casa', casa: { ...casa, local: 'abc' } })).status, 400);
  assert.equal((await api('POST', '/api/usuarios', ADMIN, { acao: 'casa', casa: { ...casa, nome: ' ' } })).status, 400);
  const r = await api('POST', '/api/usuarios', ADMIN, { acao: 'casa', casa });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(r.json.casa, { nome: 'Casa de Teste', sigla: 'CT', endereco: 'Rua A, 1', ...TERREIRO, raio: 200, logo: '', oraculo: 'Maria Teste' });
  assert.deepEqual((await api('GET', '/api/auth/casa')).json, { nome: 'Casa de Teste', sigla: 'CT', logo: '' });
  // Logo: só PNG; gravar os dados de novo não a apaga.
  assert.equal((await api('POST', '/api/usuarios', ADMIN, { acao: 'casaLogo', logo: 'x'.repeat(400) })).status, 400);
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200, 7)]);
  const logo = (await api('POST', '/api/usuarios', ADMIN, { acao: 'casaLogo', logo: png.toString('base64') })).json.casa.logo;
  assert.match(logo, /^\/api\/auth\/logo\?id=/);
  assert.equal((await api('POST', '/api/usuarios', ADMIN, { acao: 'casa', casa })).json.casa.logo, logo);
  const img = await fetch(base + logo);
  assert.equal(img.headers.get('content-type'), 'image/png');
  assert.ok(Buffer.from(await img.arrayBuffer()).equals(png));
  const m = await (await fetch(base + '/api/auth/manifest')).json();
  assert.equal(m.short_name, 'CT');
  assert.equal(m.icons[0].src, logo);
});

caso(11, '/api/auth/inicio traz a abertura do app em um pedido só', async () => {
  assert.equal((await api('GET', '/api/auth/inicio')).status, 401);
  const r = await api('GET', '/api/auth/inicio', USER);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(r.json.me, (await api('GET', '/api/auth/me', USER)).json);
  assert.deepEqual(r.json.pessoas, (await api('GET', '/api/pessoas', USER)).json);
  assert.deepEqual(r.json.giras, (await api('GET', '/api/giras', USER)).json);
  assert.deepEqual(r.json.eventos, (await api('GET', '/api/giras?lista=eventos', USER)).json);
  const atualizar = await api('GET', '/api/auth/inicio?atualizar=1', USER);
  assert.equal(atualizar.json.me, undefined, 'ao voltar para o app, só as listas');
  assert.deepEqual(atualizar.json.pessoas, r.json.pessoas);
  // Com a versão que o app já tem e nada gravado no meio: só "sem mudança".
  assert.ok(r.json.versao);
  const igual = await api('GET', '/api/auth/inicio?atualizar=1&versao=' + encodeURIComponent(r.json.versao), USER);
  assert.deepEqual(igual.json, { versao: r.json.versao, semMudanca: true });
  // Uma gravação muda a versão: a volta seguinte traz as listas de novo.
  await api('POST', '/api/pessoas', ADMIN, { nome: 'Versão Nova', funcao: 'senha' });
  const mudou = (await api('GET', '/api/auth/inicio?atualizar=1&versao=' + encodeURIComponent(r.json.versao), USER)).json;
  assert.notEqual(mudou.versao, r.json.versao);
  assert.equal(mudou.semMudanca, undefined);
  assert.ok(mudou.pessoas.some((p) => p.nome === 'Versão Nova'));
  const p = mudou.pessoas.find((x) => x.nome === 'Versão Nova');
  await api('DELETE', '/api/pessoas/' + p.id, ADMIN);
});

caso(28, 'importar backup da versão anterior', async () => {
  const backup = {
    pessoas: {
      a1: { nome: 'Ana', funcao: 'medium', experiente: true },      // já existe
      n1: { nome: 'Nova Médium', funcao: 'medium', experiente: false },
      n2: { nome: 'Novo Cambone', funcao: 'cambone' },
    },
    giras: {
      '2026-09-05': { data: '2026-09-05', entidade: 'Exus', presenca: { a1: true, n1: 'nc', n2: false }, pares: [{ m: 'a1', c: 'n2', fixo: true }], passes: [] },
    },
  };
  assert.equal((await api('POST', '/api/giras', USER, { ...backup, acao: 'importar' })).status, 403);
  const r = await api('POST', '/api/giras', ADMIN, { ...backup, acao: 'importar' });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.pessoasCriadas, 2);
  const g = (await api('GET', '/api/giras/2026-09-05', ADMIN)).json;
  assert.equal(g.entidade, 'Exus');
  assert.equal(g.pares.length, 1);
  assert.deepEqual(Object.values(g.presenca).sort(), ['a', 'sup']);
  // O app anterior chama a rota antiga, que o vercel.json reescreve para a ação.
  assert.equal((await api('POST', '/api/importar', ADMIN, backup)).json.giras, 1);
});

caso(100, 'rota antiga /sortear e /remanejar (app da versão anterior) chega na ação pelo rewrite do vercel.json', async () => {
  const d = '2027-09-04';
  await api('PUT', `/api/giras/${d}`, ADMIN, { entidade: 'caboclos' });
  assert.equal((await api('POST', `/api/giras/${d}/sortear`, USER)).status, 403);
  const s = await api('POST', `/api/giras/${d}/sortear`, ADMIN);
  assert.equal(s.status, 200);
  assert.ok(s.json.mensagem);
  assert.equal((await api('POST', `/api/giras/${d}/remanejar`, ADMIN)).status, 200);
  assert.equal((await api('POST', `/api/giras/${d}/outra`, ADMIN)).status, 404);
  await api('DELETE', `/api/giras/${d}`, ADMIN);
});

caso(101, 'v160: visitas de várias abas numa chamada e pessoas_listar com { id }', async () => {
  const chave = 'p:00000000-0000-4000-8000-0000000000aa';
  sql(`delete from visitas_abas where chave = '${chave}'`);
  sql(`select visitas_registrar('{"chave": "${chave}", "nome": "Teste", "abas": ["gira", "ervas", "gira"]}'::jsonb)`);
  sql(`select visitas_registrar('{"chave": "${chave}", "nome": "Teste", "abas": ["gira"]}'::jsonb)`);
  assert.equal(sql(`select string_agg(aba || '=' || vezes, ',' order by aba) from visitas_abas where chave = '${chave}'`), 'ervas=1,gira=2');
  const todas = JSON.parse(sql(`select pessoas_listar('{"todas": true}'::jsonb)`));
  assert.ok(todas.length > 1);
  const uma = JSON.parse(sql(`select pessoas_listar('{"todas": true, "id": "${todas[1].id}"}'::jsonb)`));
  assert.deepEqual(uma, [todas[1]]);
  assert.deepEqual(JSON.parse(sql(`select pessoas_listar('{"id": "00000000-0000-4000-8000-000000000000"}'::jsonb)`)), []);
});

caso(104, 'v161: abertura com ?parcial=1 traz 12 meses de giras e, na volta, só a parte que mudou', async () => {
  const d = (dias) => new Date(Date.now() - dias * 86400000).toISOString().slice(0, 10);
  const antiga = '2001-03-03', recente = d(10);
  await api('PUT', '/api/giras/' + antiga, ADMIN, { titulo: 'Antiga v161' });
  await api('PUT', '/api/giras/' + recente, ADMIN, { titulo: 'Recente v161' });
  const r = (await api('GET', '/api/auth/inicio?parcial=1', USER)).json;
  assert.ok(r.girasDesde);
  assert.ok(r.giras.some((g) => g.data === recente) && !r.giras.some((g) => g.data === antiga), 'só os últimos 12 meses');
  assert.ok((await api('GET', '/api/giras', USER)).json.some((g) => g.data === antiga), 'o histórico inteiro continua em /api/giras');
  assert.ok((await api('GET', '/api/auth/inicio', USER)).json.giras.some((g) => g.data === antiga), 'sem parcial (app anterior): todas');
  const volta = (v) => api('GET', '/api/auth/inicio?atualizar=1&parcial=1&versao=' + encodeURIComponent(v), USER).then((x) => x.json);
  assert.equal((await volta(r.versao)).semMudanca, true);
  // Gira mudou: só as giras (sem pessoas, eventos e orações).
  await api('PUT', '/api/giras/' + recente, ADMIN, { titulo: 'Recente v161 2' });
  const g = await volta(r.versao);
  assert.ok(g.giras.some((x) => x.data === recente && x.titulo === 'Recente v161 2'));
  assert.deepEqual([g.pessoas, g.eventos, g.oracoes], [undefined, undefined, undefined]);
  // Pessoa mudou: o resto, sem as giras.
  const p = (await api('POST', '/api/pessoas', ADMIN, { nome: 'Parcial v161', funcao: 'senha' })).json.pessoas.find((x) => x.nome === 'Parcial v161');
  const pe = await volta(g.versao);
  assert.ok(pe.pessoas.some((x) => x.id === p.id));
  assert.equal(pe.giras, undefined);
  await api('DELETE', '/api/pessoas/' + p.id, ADMIN);
  await api('DELETE', '/api/giras/' + antiga, ADMIN);
  await api('DELETE', '/api/giras/' + recente, ADMIN);
});
