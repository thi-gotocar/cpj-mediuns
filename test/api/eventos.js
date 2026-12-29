// Testes de integração da API: aba Eventos, tipos de evento e listas de pessoas.
// Roda pelo test/api.test.js (ordem e banco compartilhados): veja test/api/contexto.js.

import { caso, assert, sql, api, base, ADMIN, USER, tokenCorrente, tokenAluno } from './contexto.js';

caso(54, 'eventos: o admin cadastra, edita e exclui; todos leem', async () => {
  const r = await api('POST', '/api/giras', ADMIN, { acao: 'evento', data: '2027-05-13', nome: '  Festa   dos Pretos Velhos ', tipo: 'evento' });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const ev = r.json.find((e) => e.nome === 'Festa dos Pretos Velhos');
  assert.equal(ev.data, '2027-05-13');
  assert.equal((await api('POST', '/api/giras', USER, { acao: 'evento', data: '2027-05-13', nome: 'X', tipo: 'evento' })).status, 403);
  const ana = (await tokenCorrente('Ana'));
  assert.ok((await api('GET', '/api/giras?lista=eventos', ana)).json.some((e) => e.id === ev.id), 'a corrente vê os eventos');
  assert.equal((await api('POST', '/api/giras', ADMIN, { acao: 'evento', data: '13/05', nome: 'X', tipo: 'evento' })).status, 400);
  assert.equal((await api('POST', '/api/giras', ADMIN, { acao: 'evento', data: '2027-05-13', nome: 'X', tipo: 'festa' })).status, 400);
  const ed = (await api('POST', '/api/giras', ADMIN, { acao: 'evento', id: ev.id, data: '2027-05-14', nome: 'Festa', tipo: 'amaci' })).json;
  assert.equal(ed.find((e) => e.id === ev.id).data, '2027-05-14');
  assert.equal(ed.find((e) => e.id === ev.id).tipo, 'amaci');
  const fim = (await api('POST', '/api/giras', ADMIN, { acao: 'excluirEvento', id: ev.id })).json;
  assert.ok(!fim.some((e) => e.id === ev.id));
});

caso(55, 'eventos: foto enviada, reaproveitada, mantida e tirada', async () => {
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(200, 7)]).toString('base64');
  const salvar = (x) => api('POST', '/api/giras', ADMIN, { acao: 'evento', data: '2036-03-01', tipo: 'evento', ...x });
  const a = (await salvar({ nome: 'Com foto', fotoNova: jpeg })).json.find((e) => e.nome === 'Com foto');
  assert.match(a.foto, /^f:/);
  assert.equal((await api('GET', '/api/giras?lista=eventosFotos', USER)).status, 403);
  assert.ok((await api('GET', '/api/giras?lista=eventosFotos', ADMIN)).json.eventos.some((x) => x.ref === a.foto));
  const b = (await salvar({ nome: 'Reaproveita', foto: a.foto })).json.find((e) => e.nome === 'Reaproveita');
  assert.equal(b.foto, a.foto);
  assert.equal((await salvar({ id: a.id, nome: 'Com foto 2' })).json.find((e) => e.id === a.id).foto, a.foto, 'sem mandar a foto, ela fica');
  assert.equal((await salvar({ id: a.id, nome: 'Com foto', foto: 'o:ogum' })).json.find((e) => e.id === a.id).foto, 'o:ogum');
  assert.equal((await salvar({ id: a.id, nome: 'Com foto', foto: '' })).json.find((e) => e.id === a.id).foto, undefined);
  assert.equal((await salvar({ nome: 'X', foto: 'o:nada' })).status, 400);
  assert.equal((await salvar({ nome: 'X', fotoNova: 'AAAA' })).status, 400);
  for (const id of [a.id, b.id]) await api('POST', '/api/giras', ADMIN, { acao: 'excluirEvento', id });
  assert.ok(!(await api('GET', '/api/giras?lista=eventosFotos', ADMIN)).json.eventos.some((x) => x.ref === a.foto), 'sem uso, a foto sai');
});

caso(56, 'tipos de evento: o root cria e edita; alunos veem gira, evento e os tipos da própria turma', async () => {
  const est = (await api('GET', '/api/giras?lista=eventosTipos', ADMIN)).json;
  assert.deepEqual(est.tipos.slice(0, 4).map((t) => t.chave), ['gira', 'amaci', 'aviso', 'evento']);
  const t9 = est.turmas.find((t) => t.nome === 'Turma 09');
  const t10 = est.turmas.find((t) => t.nome === 'Turma 10');
  assert.equal((await api('GET', '/api/giras?lista=eventosTipos', USER)).status, 403);
  assert.equal((await api('POST', '/api/giras', USER, { acao: 'eventoTipo', nome: 'Festa' })).status, 403);
  const criado = await api('POST', '/api/giras', ADMIN, { acao: 'eventoTipo', nome: '  Festa   da T9 ', turmas: [t9.id] });
  assert.equal(criado.status, 200, JSON.stringify(criado.json));
  const festa = criado.json.tipos.find((t) => t.nome === 'Festa da T9');
  assert.deepEqual(festa.turmas, [t9.id]);
  assert.equal((await api('POST', '/api/giras', ADMIN, { acao: 'eventoTipo', nome: 'festa da t9' })).status, 400, 'nome repetido');
  assert.equal((await api('POST', '/api/giras', ADMIN, { acao: 'evento', data: '2035-01-10', nome: 'X', tipo: 'naoexiste' })).status, 400);

  const datas = { gira: '2035-01-11', amaci: '2035-01-12', aviso: '2035-01-13', evento: '2035-01-14', [festa.chave]: '2035-01-15' };
  for (const [tipo, data] of Object.entries(datas)) await api('POST', '/api/giras', ADMIN, { acao: 'evento', data, nome: 'Teste ' + tipo, tipo });
  const doTeste = (lista) => lista.filter((e) => e.data >= '2035-01-11' && e.data <= '2035-01-15').map((e) => e.tipo).sort();

  await api('POST', '/api/pessoas', ADMIN, { acao: 'alunos', nome: 'Aluno Nove, Aluno Dez' });
  const als = (await api('GET', '/api/pessoas?lista=alunos', ADMIN)).json.alunos;
  await api('POST', '/api/pessoas', ADMIN, { acao: 'aluno', id: als.find((a) => a.nome === 'Aluno Nove').id, turmaId: t9.id });
  await api('POST', '/api/pessoas', ADMIN, { acao: 'aluno', id: als.find((a) => a.nome === 'Aluno Dez').id, turmaId: t10.id });
  const nove = (await tokenAluno('aluno nove'));
  const dez = (await tokenAluno('aluno dez'));
  const ana = (await tokenCorrente('Ana'));

  assert.deepEqual(doTeste((await api('GET', '/api/giras?lista=eventos', nove)).json), ['evento', festa.chave, 'gira'].sort());
  assert.deepEqual(doTeste((await api('GET', '/api/giras?lista=eventos', dez)).json), ['evento', 'gira']);
  assert.deepEqual(doTeste((await api('GET', '/api/auth/inicio', nove)).json.eventos), ['evento', festa.chave, 'gira'].sort(), 'na abertura do app também');
  assert.deepEqual(doTeste((await api('GET', '/api/giras?lista=eventos', ana)).json), Object.keys(datas).sort(), 'a corrente vê todos');

  // Editar: marca a T10 no amaci e renomeia o tipo novo (o selo muda).
  await api('POST', '/api/giras', ADMIN, { acao: 'eventoTipo', chave: 'amaci', nome: 'Amaci', turmas: [t10.id] });
  const ed = (await api('POST', '/api/giras', ADMIN, { acao: 'eventoTipo', chave: festa.chave, nome: 'Festa', turmas: [t9.id, t10.id] })).json;
  assert.equal(ed.eventos.find((e) => e.tipo === festa.chave).tipoNome, 'Festa');
  assert.deepEqual(doTeste((await api('GET', '/api/giras?lista=eventos', dez)).json), ['amaci', 'evento', festa.chave, 'gira'].sort());

  // Excluir: os quatro de sempre não; tipo com eventos só depois de os eventos saírem.
  assert.equal((await api('POST', '/api/giras', ADMIN, { acao: 'excluirEventoTipo', chave: 'aviso' })).status, 400);
  assert.equal((await api('POST', '/api/giras', USER, { acao: 'excluirEventoTipo', chave: festa.chave })).status, 403);
  const comEvento = await api('POST', '/api/giras', ADMIN, { acao: 'excluirEventoTipo', chave: festa.chave });
  assert.equal(comEvento.status, 400);
  assert.match(comEvento.json.erro, /Há 1 evento/);
  for (const e of ed.eventos.filter((x) => x.nome.startsWith('Teste '))) await api('POST', '/api/giras', ADMIN, { acao: 'excluirEvento', id: e.id });
  const semFesta = (await api('POST', '/api/giras', ADMIN, { acao: 'excluirEventoTipo', chave: festa.chave })).json;
  assert.ok(!semFesta.tipos.some((t) => t.chave === festa.chave));
  await api('POST', '/api/giras', ADMIN, { acao: 'eventoTipo', chave: 'amaci', nome: 'Amaci', turmas: [] });
});

caso(119, 'v185: sub-aba Eventos — listas de pessoas por evento (cadastro e de fora), tirar e só quem administra mexe', async () => {
  const { textoWhatsConvites } = await import('../../shared/convites.js');
  const cv = (tok, b) => api('POST', '/api/oferendas', tok, { acao: 'convites', ...b });
  const abas = (await api('GET', '/api/oferendas', ADMIN)).json.abas;
  const aba = abas.find((a) => a.convites);
  assert.ok(aba, 'a sub-aba Eventos existe');
  assert.equal(aba.visivel, false, 'nasce oculta');
  assert.equal((await api('GET', '/api/oferendas?lista=convites', USER)).status, 403, 'oculta: só quem administra');
  assert.match((await api('POST', '/api/oferendas', ADMIN, { acao: 'abaExcluir', id: aba.id })).json.erro, /fixa/);
  let r = await api('GET', '/api/oferendas?lista=convites', ADMIN);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.admin, true);
  // Blocos da aba Geral num pedido só: cada parte igual à rota própria; a que falha volta { status, erro } sem derrubar as outras.
  for (const tok of [ADMIN, USER]) {
    const geral = (await api('GET', '/api/oferendas?lista=geral&partes=oferendas,convites,guias', tok)).json;
    for (const [parte, rotaPropria] of [['oferendas', '/api/oferendas'], ['convites', '/api/oferendas?lista=convites'], ['guias', '/api/oferendas?lista=guias']]) {
      const propria = await api('GET', rotaPropria, tok);
      assert.deepEqual(geral[parte], propria.status === 200 ? propria.json : { status: propria.status, erro: propria.json.erro }, parte);
    }
  }
  assert.equal((await api('GET', '/api/oferendas?lista=geral&partes=convites', USER)).json.convites.status, 403, 'oculta: só quem administra');
  assert.deepEqual(Object.keys((await api('GET', '/api/oferendas?lista=geral&partes=convites', ADMIN)).json), ['convites'], 'só as partes pedidas');

  assert.equal((await cv(USER, { op: 'eventoSalvar', nome: 'Festa', data: '2030-06-20' })).status, 403);
  assert.equal((await cv(ADMIN, { op: 'eventoSalvar', nome: 'X', data: '2030-06-20' })).status, 400, 'nome curto');
  r = await cv(ADMIN, { op: 'eventoSalvar', nome: 'Festa de Caboclo', data: '2030-06-20' });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const ev = r.json.eventos.find((e) => e.nome === 'Festa de Caboclo');
  assert.deepEqual([ev.data, ev.pessoas], ['2030-06-20', []]);

  // Do cadastro: o servidor pega o nome e a lista do cadastro (o navegador só manda as chaves).
  const cad = (await api('GET', '/api/oferendas?lista=convites&cadastro=1', ADMIN)).json.cadastro;
  const corrente = cad.find((g) => g.lista === 'Corrente');
  assert.ok(corrente?.pessoas.length >= 2, JSON.stringify(cad.map((g) => g.lista)));
  const duas = corrente.pessoas.slice(0, 2);
  assert.equal((await cv(ADMIN, { op: 'incluir', eventoId: ev.id, chaves: ['p:00000000-0000-0000-0000-000000000000'] })).status, 400, 'quem não está no cadastro');
  r = await cv(ADMIN, { op: 'incluir', eventoId: ev.id, chaves: duas.map((p) => p.chave) });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  r = await cv(ADMIN, { op: 'incluir', eventoId: ev.id, chaves: [duas[0].chave] });
  assert.equal(r.json.eventos.find((e) => e.id === ev.id).pessoas.length, 2, 'quem já está não repete');
  // De fora: vai para Convidados.
  assert.equal((await cv(ADMIN, { op: 'incluir', eventoId: ev.id, nome: 'A' })).status, 400);
  r = await cv(ADMIN, { op: 'incluir', eventoId: ev.id, nome: '  Visita   de Fora ' });
  let lista = r.json.eventos.find((e) => e.id === ev.id).pessoas;
  assert.deepEqual(lista.find((p) => p.lista === 'Convidados'), { chave: 'n:visita de fora', nome: 'Visita de Fora', lista: 'Convidados', resposta: '', por: null, porNome: null });
  assert.deepEqual(lista.filter((p) => p.lista === 'Corrente').map((p) => p.nome).sort(), duas.map((p) => p.nome).sort());

  // O WhatsApp: uma lista só, na ordem dos grupos (Corrente antes de Convidados), com o total.
  const txt = textoWhatsConvites(r.json.eventos.find((e) => e.id === ev.id));
  assert.match(txt, /^\*Festa de Caboclo\*\n📅 20\/06\/2030\n\n1\. /);
  assert.ok(txt.indexOf('Visita de Fora') > txt.indexOf(duas[0].nome) && txt.indexOf('Visita de Fora') > txt.indexOf(duas[1].nome));
  assert.match(txt, /\n3\. Visita de Fora\n\nTotal: 3 pessoas$/);
  assert.ok(!txt.includes('Corrente') && !txt.includes('Convidados'), 'sem os títulos dos grupos');

  // Visível para todos: quem vê a aba lê, sem as listas do cadastro e sem mexer.
  assert.equal((await api('POST', '/api/oferendas', ADMIN, { acao: 'abaVisivel', id: aba.id, visivel: true })).status, 200);
  r = await api('GET', '/api/oferendas?lista=convites&cadastro=1', USER);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual([r.json.admin, 'cadastro' in r.json], [false, false]);
  assert.equal(r.json.eventos.find((e) => e.id === ev.id).pessoas.length, 3);
  assert.equal((await cv(USER, { op: 'remover', eventoId: ev.id, chave: 'n:visita de fora' })).status, 403);

  // Tirar da lista e excluir o evento.
  r = await cv(ADMIN, { op: 'remover', eventoId: ev.id, chave: 'n:visita de fora' });
  assert.equal(r.json.eventos.find((e) => e.id === ev.id).pessoas.length, 2);
  assert.equal((await cv(ADMIN, { op: 'remover', eventoId: ev.id, chave: 'n:visita de fora' })).status, 400, 'já tinha saído');
  r = await cv(ADMIN, { op: 'eventoSalvar', id: ev.id, nome: 'Festa de Caboclo 2030', data: '2030-06-21' });
  assert.equal(r.json.eventos.find((e) => e.id === ev.id).nome, 'Festa de Caboclo 2030');
  // Descrição (até 5 linhas; sem o campo, a de antes fica) e o interruptor Mostrar na aba Geral (só quem administra).
  r = await cv(ADMIN, { op: 'eventoSalvar', id: ev.id, nome: 'Festa de Caboclo 2030', data: '2030-06-21', descricao: '  Traga um prato.\nComeça às 19h.  \n\n' });
  assert.equal(r.json.eventos.find((e) => e.id === ev.id).descricao, 'Traga um prato.\nComeça às 19h.');
  assert.equal((await cv(ADMIN, { op: 'eventoSalvar', id: ev.id, nome: 'Festa de Caboclo 2030', data: '2030-06-21', descricao: 'a\nb\nc\nd\ne\nf' })).status, 400, 'mais de 5 linhas');
  r = await cv(ADMIN, { op: 'eventoSalvar', id: ev.id, nome: 'Festa de Caboclo 2030', data: '2030-06-21' });
  assert.equal(r.json.eventos.find((e) => e.id === ev.id).descricao, 'Traga um prato.\nComeça às 19h.');
  assert.equal(r.json.eventos.find((e) => e.id === ev.id).geral, false);
  assert.equal((await cv(USER, { op: 'eventoGeral', id: ev.id, geral: true })).status, 403);
  r = await cv(ADMIN, { op: 'eventoGeral', id: ev.id, geral: true });
  assert.equal(r.json.eventos.find((e) => e.id === ev.id).geral, true);
  r = await cv(ADMIN, { op: 'eventoExcluir', id: ev.id });
  assert.ok(!r.json.eventos.some((e) => e.id === ev.id));
  assert.equal(sql(`select count(*) from convite_pessoas where evento_id = '${ev.id}'`), '0', 'as pessoas saem junto');
  await api('POST', '/api/oferendas', ADMIN, { acao: 'abaVisivel', id: aba.id, visivel: false });
});

caso(120, 'v188: sub-aba Eventos — a corrente responde (Vou / Não vou / Desisti) e põe convidados; os admins veem', async () => {
  const { textoWhatsConvites, contagem } = await import('../../shared/convites.js');
  const cv = (tok, b) => api('POST', '/api/oferendas', tok, { acao: 'convites', ...b });
  const aba = (await api('GET', '/api/oferendas', ADMIN)).json.abas.find((a) => a.convites);
  await api('POST', '/api/oferendas', ADMIN, { acao: 'abaVisivel', id: aba.id, visivel: true });
  try {
    let r = await cv(ADMIN, { op: 'eventoSalvar', nome: 'Confra CPJ', data: '2030-12-13' });
    const ev = r.json.eventos.find((e) => e.nome === 'Confra CPJ');
    r = await cv(ADMIN, { op: 'eventoSalvar', nome: 'Confra antiga', data: '2020-12-13' });
    const antigo = r.json.eventos.find((e) => e.nome === 'Confra antiga');
    const doEv = (x) => x.json.eventos.find((e) => e.id === ev.id).pessoas;

    // Quem não é da corrente (o root sem cadastro) só lê.
    assert.equal((await cv(ADMIN, { op: 'responder', eventoId: ev.id, resposta: 'vou' })).status, 403);
    const eu = (await api('GET', '/api/oferendas?lista=convites', USER)).json.eu;
    assert.match(eu?.chave || '', /^p:/, 'a pessoa da corrente sabe a própria chave');
    assert.match((await cv(USER, { op: 'responder', eventoId: ev.id, resposta: 'desisti' })).json.erro, /Vou/, 'Desisti só depois de Vou');
    assert.equal((await cv(USER, { op: 'responder', eventoId: ev.id, resposta: 'talvez' })).status, 400);
    r = await cv(USER, { op: 'responder', eventoId: ev.id, resposta: 'vou' });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    let eu1 = doEv(r).find((p) => p.chave === eu.chave);
    assert.equal(eu1.resposta, 'vou');
    assert.ok(['Corrente', 'Curimba'].includes(eu1.lista));
    // Convidado: vai para Convidados, já como Vou, com quem convidou.
    assert.equal((await cv(USER, { op: 'convidar', eventoId: ev.id, nome: 'A' })).status, 400);
    r = await cv(USER, { op: 'convidar', eventoId: ev.id, nome: 'Primo do Zé' });
    const primo = doEv(r).find((p) => p.nome === 'Primo do Zé');
    assert.deepEqual([primo.lista, primo.resposta, primo.por, primo.porNome], ['Convidados', 'vou', eu.chave, eu1.nome]);
    assert.match((await cv(USER, { op: 'convidar', eventoId: ev.id, nome: 'primo do zé' })).json.erro, /já está na lista/);
    // O convidado que o admin pôs não é dela: não tira.
    await cv(ADMIN, { op: 'incluir', eventoId: ev.id, nome: 'Visita da Casa' });
    assert.equal((await cv(USER, { op: 'tirarConvidado', eventoId: ev.id, chave: 'n:visita da casa' })).status, 400);
    // Desistir: sai do WhatsApp e aparece para os admins.
    r = await cv(USER, { op: 'responder', eventoId: ev.id, resposta: 'desisti' });
    eu1 = doEv(r).find((p) => p.chave === eu.chave);
    assert.equal(eu1.resposta, 'desisti');
    const evAgora = r.json.eventos.find((e) => e.id === ev.id);
    assert.ok(!textoWhatsConvites(evAgora).includes(eu1.nome), 'quem desistiu fica fora do WhatsApp');
    assert.ok(textoWhatsConvites(evAgora).includes('Primo do Zé'));
    assert.deepEqual(contagem(evAgora.pessoas), { vao: 2, confirmados: 1, nao: 0, desistiram: 1, semResposta: 1 });
    const visto = (await api('GET', '/api/oferendas?lista=convites', ADMIN)).json.eventos.find((e) => e.id === ev.id).pessoas.find((p) => p.chave === eu.chave);
    assert.equal(visto.resposta, 'desisti', 'a lista dos admins mostra a resposta');
    // Tira o próprio convidado; evento que já passou não aceita resposta.
    r = await cv(USER, { op: 'tirarConvidado', eventoId: ev.id, chave: primo.chave });
    assert.ok(!doEv(r).some((p) => p.chave === primo.chave));
    assert.match((await cv(USER, { op: 'responder', eventoId: antigo.id, resposta: 'vou' })).json.erro, /já passou/);
    await cv(ADMIN, { op: 'eventoExcluir', id: ev.id });
    await cv(ADMIN, { op: 'eventoExcluir', id: antigo.id });
  } finally {
    await api('POST', '/api/oferendas', ADMIN, { acao: 'abaVisivel', id: aba.id, visivel: false });
  }
});

caso(145, 'tipos de evento: o root escolhe os perfis que veem cada tipo', async () => {
  const tipo = (b) => api('POST', '/api/giras', ADMIN, { acao: 'eventoTipo', ...b });
  const est = (await api('GET', '/api/giras?lista=eventosTipos', ADMIN)).json;
  const de = (chave) => est.tipos.find((t) => t.chave === chave).perfis;
  assert.ok(!est.perfis.some((f) => f.chave === 'root'));
  assert.equal(de('gira').length, est.perfis.length, 'gira começa com todos');
  assert.ok(de('aviso').includes('corrente') && !de('aviso').some((k) => ['aluno', 'ex_aluno', 'consulente'].includes(k)));
  assert.equal((await tipo({ chave: 'gira', nome: 'Gira', perfis: ['a b'] })).status, 400);

  const nome = 'Teste perfis';
  await api('POST', '/api/giras', ADMIN, { acao: 'evento', data: '2035-02-10', nome, tipo: 'gira' });
  const ana = await tokenCorrente('Ana'), nove = await tokenAluno('aluno nove');
  const ve = async (tok, rota = '/api/giras?lista=eventos') => {
    const r = (await api('GET', rota, tok)).json;
    return (r.eventos || r).some((e) => e.nome === nome);
  };
  const noCalendario = async (tok) => {
    const L = (await api('GET', '/api/giras?lista=eventosLink', tok)).json;
    return (await (await fetch(`${base}/api/giras?lista=eventos-ics&p=${L.p}&chave=${L.chave}`)).text()).includes(nome);
  };
  const confere = async (esperado, msg) => {
    for (const [quem, tok] of Object.entries({ root: ADMIN, usuario: USER, corrente: ana, aluno: nove })) {
      assert.equal(await ve(tok), esperado[quem], `${msg}: ${quem}`);
      assert.equal(await ve(tok, '/api/auth/inicio'), esperado[quem], `${msg}: ${quem}, na abertura`);
      assert.equal(await noCalendario(tok), esperado[quem], `${msg}: ${quem}, no calendário`);
    }
  };
  const papel = (await api('GET', '/api/auth/me', USER)).json.papel;
  try {
    await confere({ root: true, usuario: true, corrente: true, aluno: true }, 'todos');
    const L = (await api('GET', '/api/giras?lista=eventosLink', ADMIN)).json;
    const arq = await fetch(`${base}/api/giras?lista=eventos-ics&p=${L.p}&chave=${L.chave}&baixar=1`);
    assert.match(arq.headers.get('content-disposition'), /^attachment/);
    assert.ok((await arq.text()).includes(nome), 'o arquivo para importar traz o evento');
    await tipo({ chave: 'gira', nome: 'Gira', turmas: [], perfis: ['aluno'] });
    await confere({ root: true, usuario: false, corrente: false, aluno: true }, 'só alunos');
    await tipo({ chave: 'gira', nome: 'Gira', turmas: [], perfis: [papel] });
    await confere({ root: true, usuario: true, corrente: false, aluno: false }, 'só o perfil do usuário');
    const t9 = est.turmas.find((t) => t.nome === 'Turma 09');
    await tipo({ chave: 'gira', nome: 'Gira', turmas: [t9.id], perfis: ['corrente'] });
    await confere({ root: true, usuario: false, corrente: true, aluno: true }, 'corrente e a turma');
    const sem = (await tipo({ chave: 'gira', nome: 'Gira', turmas: [] })).json.tipos.find((t) => t.chave === 'gira');
    assert.deepEqual(sem.perfis, ['corrente'], 'sem mandar os perfis, ficam como estão');
  } finally {
    const fim = (await tipo({ chave: 'gira', nome: 'Gira', turmas: [], perfis: est.perfis.map((f) => f.chave) })).json;
    await api('POST', '/api/giras', ADMIN, { acao: 'excluirEvento', id: fim.eventos.find((e) => e.nome === nome).id });
  }
});

caso(150, 'v273: o root esconde a aba Eventos inteira; só quem administra os eventos continua vendo', async () => {
  const visivel = (tok, v) => api('POST', '/api/oferendas', tok, { acao: 'eventosVisivel', visivel: v });
  const me = async (tok) => (await api('GET', '/api/auth/me', tok)).json;
  assert.equal((await api('GET', '/api/oferendas', USER)).status, 200);
  assert.equal((await me(USER)).eventosOcultos, false, 'nasce visível');
  assert.equal((await visivel(USER, false)).status, 403);
  assert.equal((await visivel(ADMIN, 'nao')).status, 400);
  try {
    assert.deepEqual((await visivel(ADMIN, false)).json, { visivel: false });
    const eu = await me(USER);
    assert.equal(eu.eventosOcultos, true);
    assert.ok(!eu.permissoes.some((p) => p.startsWith('oferendas:')));
    for (const rota of ['', '?lista=iemanja', '?lista=convites', '?lista=festaIemanja']) {
      assert.equal((await api('GET', '/api/oferendas' + rota, USER)).status, 403, rota || 'a aba');
    }
    assert.equal((await api('GET', '/api/oferendas?lista=iemanja', await tokenAluno('aluno nove'))).status, 403, 'aluno');
    // O root continua vendo; o resto do app segue igual para os outros.
    assert.equal((await api('GET', '/api/oferendas', ADMIN)).status, 200);
    assert.ok((await me(ADMIN)).permissoes.includes('oferendas:gerenciar'));
    assert.equal((await api('GET', '/api/giras?lista=eventos', USER)).status, 200);
    const geral = (await api('GET', '/api/oferendas?lista=geral&partes=oferendas,convites', USER)).json;
    assert.ok(geral.oferendas.erro && geral.convites.erro);
  } finally {
    assert.equal((await visivel(ADMIN, true)).status, 200);
  }
  assert.equal((await api('GET', '/api/oferendas', USER)).status, 200);
});
