// Testes de integração da API: cadastro da corrente, alunos, turmas, curimba e licença.
// Roda pelo test/api.test.js (ordem e banco compartilhados): veja test/api/contexto.js.

import { caso, assert, sql, api, base, ADMIN, USER, RESP, tokenCorrente, tokenAluno, entrarComSenha, definirResp, LINHA_KEYS, emitirTokenGrupo } from './contexto.js';

caso(10, 'excluir pessoa: sai das listas, o histórico fica e cadastrar de novo traz de volta', async () => {
  await api('POST', '/api/pessoas', ADMIN, { nome: 'Pessoa Que Sai', funcao: 'cambone' });
  const achar = async () => (await api('GET', '/api/pessoas', ADMIN)).json.find((x) => x.nome === 'Pessoa Que Sai');
  const p = await achar();
  const tAntes = await tokenCorrente('Pessoa Que Sai');
  const d = '2025-02-01';
  await api('PUT', `/api/giras/${d}`, ADMIN, { presenca: { [p.id]: 'f' } });
  assert.equal((await api('DELETE', '/api/pessoas/' + p.id, ADMIN)).status, 200);
  assert.ok((await achar()).saida, 'continua na lista completa, com a data de saída');
  assert.equal((await api('GET', `/api/giras/${d}`, ADMIN)).json.presenca[p.id], 'f', 'a presença antiga fica');
  assert.equal((await api('GET', '/api/auth/me', tAntes)).status, 401, 'quem saiu não entra');
  const volta = await api('POST', '/api/pessoas', ADMIN, { nome: 'Pessoa Que Sai', funcao: 'senha' });
  assert.equal(volta.json.criadas, 1);
  const depois = await achar();
  assert.equal(depois.id, p.id);
  assert.equal(depois.saida, null);
  assert.equal(depois.funcao, 'senha');
  await api('DELETE', `/api/giras/${d}`, ADMIN);
  await api('DELETE', '/api/pessoas/' + p.id, ADMIN);
});

caso(13, 'admin cadastra a corrente; usuário só lê', async () => {
  const add = (nome, funcao) => api('POST', '/api/pessoas', ADMIN, { nome, funcao });
  assert.equal((await add('Ana, Bruno; Carla, Diego, ana', 'medium')).json.criadas, 4);
  await add('Elisa, Fábio, Gabi', 'cambone');
  await add('Helena, Kátia', 'passe');
  await add('Igor', 'senha');
  await add('Júlia', 'extra');
  assert.equal((await api('POST', '/api/pessoas', USER, { nome: 'Hacker', funcao: 'medium' })).status, 403);
  assert.equal((await api('POST', '/api/pessoas', ADMIN, { nome: 'X', funcao: 'pai' })).status, 400);

  const lista = (await api('GET', '/api/pessoas', USER)).json;
  assert.equal(lista.length, 12, '11 + o Zé (cadastrado para ter usuário)');
  const ana = lista.find((p) => p.nome === 'Ana');
  const bruno = lista.find((p) => p.nome === 'Bruno');
  definirResp(ana.id);
  for (const p of [ana, bruno]) {
    assert.equal((await api('PATCH', '/api/pessoas/' + p.id, ADMIN, { experiente: true })).json.experiente, true);
  }
  assert.equal((await api('PATCH', '/api/pessoas/' + ana.id, USER, { experiente: false })).status, 403);
  assert.equal((await api('PATCH', '/api/pessoas/' + ana.id, ADMIN, { nome: 'Bruno' })).status, 409);
  assert.equal((await api('PATCH', '/api/pessoas/nao-e-uuid', ADMIN, { nome: 'Z' })).status, 400);
  const julia = lista.find((p) => p.nome === 'Júlia');
  assert.deepEqual(julia.linhas, []);
  const lj = await api('PATCH', '/api/pessoas/' + julia.id, ADMIN, { linhas: ['exu', 'caboclo', 'exu'] });
  assert.deepEqual(lj.json.linhas, ['caboclo', 'exu']);
  assert.equal((await api('PATCH', '/api/pessoas/' + julia.id, ADMIN, { linhas: ['oxossi'] })).status, 400);
  assert.equal((await api('PATCH', '/api/pessoas/' + julia.id, USER, { linhas: [] })).status, 403);
  assert.deepEqual((await api('GET', '/api/pessoas', USER)).json.find((p) => p.nome === 'Júlia').linhas, ['caboclo', 'exu']);
  await api('PATCH', '/api/pessoas/' + julia.id, ADMIN, { linhas: LINHA_KEYS }); // Todas: atua em todas as giras nos próximos testes
});

caso(18, 'licença: fora do sorteio entre início e fim; só admin cadastra', async () => {
  const ps = (await api('GET', '/api/pessoas', ADMIN)).json;
  const bruno = ps.find((p) => p.nome === 'Bruno');
  assert.equal((await api('POST', '/api/pessoas', USER, { acao: 'licenca', pessoaId: bruno.id, inicio: '2027-02-01', fim: '2027-02-28' })).status, 403);
  assert.equal((await api('POST', '/api/pessoas', ADMIN, { acao: 'licenca', pessoaId: bruno.id, inicio: '2027-02-28', fim: '2027-02-01' })).status, 400);
  const lista = (await api('POST', '/api/pessoas', ADMIN, { acao: 'licenca', pessoaId: bruno.id, inicio: '2027-02-01', fim: '2027-02-28', motivo: '  Férias  ' })).json;
  const lic = lista.find((p) => p.id === bruno.id).licencas;
  assert.deepEqual(lic.map((l) => [l.inicio, l.fim, l.motivo]), [['2027-02-01', '2027-02-28', 'Férias']]);
  const dentro = (await api('POST', '/api/giras/2027-02-13', ADMIN, { acao: 'sortear' })).json.gira;
  assert.ok(!dentro.pares.some((p) => p.m === bruno.id || p.c === bruno.id), 'de licença não entra no sorteio');
  const fora = (await api('POST', '/api/giras/2027-03-06', ADMIN, { acao: 'sortear' })).json.gira;
  assert.ok(fora.pares.some((p) => p.m === bruno.id), 'depois da licença volta ao sorteio');
  const ed = (await api('POST', '/api/pessoas', ADMIN, { acao: 'editarLicenca', id: lic[0].id, inicio: '2027-02-01', fim: '2027-03-10' })).json;
  assert.equal(ed.find((p) => p.id === bruno.id).licencas[0].fim, '2027-03-10');
  assert.equal(ed.find((p) => p.id === bruno.id).licencas[0].motivo, 'Férias', 'editar sem motivo mantém o motivo');
  const ed2 = (await api('POST', '/api/pessoas', ADMIN, { acao: 'editarLicenca', id: lic[0].id, inicio: '2027-02-01', fim: '2027-03-10', motivo: 'Gravidez' })).json;
  assert.equal(ed2.find((p) => p.id === bruno.id).licencas[0].motivo, 'Gravidez');
  assert.equal((await api('POST', '/api/pessoas', USER, { acao: 'editarLicenca', id: lic[0].id, inicio: '2027-02-01', fim: '2027-03-10' })).status, 403);
  const sem = (await api('POST', '/api/pessoas', ADMIN, { acao: 'removerLicenca', id: lic[0].id })).json;
  assert.deepEqual(sem.find((p) => p.id === bruno.id).licencas, []);
  await api('DELETE', '/api/giras/2027-02-13', ADMIN);
  await api('DELETE', '/api/giras/2027-03-06', ADMIN);
});

caso(24, 'curimba: alunos da corrente e de fora, aulas e presença; o aluno vê as próprias aulas', async () => {
  assert.equal((await api('GET', '/api/pessoas?lista=curimba', USER)).status, 403);
  assert.equal((await api('POST', '/api/pessoas', USER, { acao: 'curimbaAluno', nome: 'X' })).status, 403);
  await api('POST', '/api/pessoas', ADMIN, { nome: 'Aluna Curimba', funcao: 'senha' });
  const pe = (await api('GET', '/api/pessoas', ADMIN)).json.find((p) => p.nome === 'Aluna Curimba');
  await api('POST', '/api/usuarios', ADMIN, { pessoaId: pe.id, email: 'cur@corrente.org', senha: 'senha-forte-9', papel: 'admin_curimba' });
  const cur = (await api('POST', '/api/auth/entrar', null, { email: 'cur@corrente.org', senha: 'senha-forte-9' })).json.token;
  assert.equal((await api('GET', '/api/pessoas?lista=minhaCurimba', cur)).json?.aulas, undefined, 'ainda não é aluna');
  let C = (await api('POST', '/api/pessoas', cur, { acao: 'curimbaAluno', pessoaId: pe.id })).json;
  assert.equal((await api('POST', '/api/pessoas', cur, { acao: 'curimbaAluno', pessoaId: pe.id })).status, 400, 'já é aluna');
  assert.match((await api('POST', '/api/pessoas', cur, { acao: 'curimbaAluno', nome: 'aluna curimba' })).json.erro, /já existe|da corrente/i);
  C = (await api('POST', '/api/pessoas', cur, { acao: 'curimbaAluno', nome: 'Visitante de Fora' })).json;
  assert.equal(C.alunos.length, 2);
  const visitante = (await api('GET', '/api/pessoas?lista=alunos', ADMIN)).json;
  const alunoVisitante = visitante.alunos.find((a) => a.nome === 'Visitante de Fora');
  assert.equal(alunoVisitante?.turmaId, visitante.turmas.find((t) => t.nome === 'Curimba').id, 'quem não é da corrente vira aluno da turma Curimba');
  assert.equal(C.alunos.find((a) => a.nome === 'Visitante de Fora').alunoId, alunoVisitante.id);
  assert.equal(C.alunos.find((a) => a.nome === 'Aluna Curimba').pessoaId, pe.id);
  assert.equal((await api('POST', '/api/pessoas', cur, { acao: 'curimbaAluno', nome: 'visitante de fora' })).status, 400, 'nome repetido');
  C = (await api('POST', '/api/pessoas', cur, { acao: 'curimbaAula', data: '2026-03-07', nome: 'Toques' })).json;
  assert.equal((await api('POST', '/api/pessoas', cur, { acao: 'curimbaAula', data: '2026-03-07' })).status, 400, 'uma aula por dia');
  const aula = C.aulas[0];
  const [eu, fora] = [C.alunos.find((a) => a.pessoaId), C.alunos.find((a) => !a.pessoaId)];
  await api('POST', '/api/pessoas', cur, { acao: 'curimbaPresenca', aulaId: aula.id, alunoId: eu.id, status: 'p' });
  C = (await api('POST', '/api/pessoas', cur, { acao: 'curimbaPresenca', aulaId: aula.id, alunoId: fora.id, status: 'f' })).json;
  assert.equal(C.presencas.length, 2);
  assert.equal((await api('POST', '/api/pessoas', cur, { acao: 'curimbaPresenca', aulaId: aula.id, alunoId: eu.id, status: 'a' })).status, 400);
  assert.deepEqual((await api('GET', '/api/pessoas?lista=minhaCurimba', cur)).json.aulas, [{ data: '2026-03-07', nome: 'Toques', status: 'p' }]);
  assert.equal((await api('GET', '/api/pessoas?lista=curimba', ADMIN)).status, 200, 'o root vê');
  C = (await api('POST', '/api/pessoas', cur, { acao: 'curimbaPresenca', aulaId: aula.id, alunoId: fora.id, status: '' })).json;
  assert.equal(C.presencas.length, 1, 'vazio tira a marcação');
  C = (await api('POST', '/api/pessoas', cur, { acao: 'curimbaExcluirAula', id: aula.id })).json;
  assert.equal(C.presencas.length, 0, 'excluir a aula leva as presenças');
  for (const a of C.alunos) C = (await api('POST', '/api/pessoas', cur, { acao: 'curimbaExcluirAluno', id: a.id })).json;
  assert.equal(C.alunos.length, 0);
});

caso(30, 'acessos alunos e curimba: dados restritos, eventos sem avisos e o aluno da curimba vê as aulas', async () => {
  await api('POST', '/api/pessoas', ADMIN, { acao: 'alunos', nome: 'Aluna da CPJ, Outra Aluna' });
  const turmaAlunos = (await api('GET', '/api/pessoas?lista=alunos', ADMIN)).json;
  const aluna = turmaAlunos.alunos.find((x) => x.nome === 'Aluna da CPJ');
  const tAlunaSemSenha = await tokenAluno('aluna da cpj');
  assert.equal((await api('GET', '/api/auth/me', tAlunaSemSenha)).json.grupo, 'alunos');
  const meusAlunos = await api('GET', '/api/pessoas?lista=alunos', tAlunaSemSenha);
  assert.deepEqual(meusAlunos.json.alunos.map((x) => x.id), [aluna.id]);
  assert.equal((await api('GET', '/api/pessoas', tAlunaSemSenha)).status, 403);
  assert.equal((await api('GET', '/api/giras', tAlunaSemSenha)).status, 403);
  assert.equal((await api('GET', '/api/giras?lista=eventos', tAlunaSemSenha)).status, 200);
  assert.equal((await api('POST', '/api/auth/senha', tAlunaSemSenha, { atual: 'x', nova: 'senha-forte-1' })).status, 403);
  // Orações: o aluno pede e vê só os próprios pedidos; não reage nem exclui. A corrente vê o pedido marcado como de aluno.
  await api('POST', '/api/giras', ADMIN, { acao: 'oracao', texto: 'Pedido da corrente' });
  const pedido = await api('POST', '/api/giras', tAlunaSemSenha, { acao: 'oracao', texto: 'Oração da aluna' });
  assert.equal(pedido.status, 200, JSON.stringify(pedido.json));
  assert.deepEqual(pedido.json.map((o) => o.texto), ['Oração da aluna'], 'aluno só vê os próprios pedidos');
  assert.equal(pedido.json[0].deAluno, true);
  assert.equal(pedido.json[0].apagar, false, 'aluno não exclui');
  assert.deepEqual((await api('GET', '/api/giras?lista=oracoes', tAlunaSemSenha)).json.map((o) => o.texto), ['Oração da aluna']);
  assert.equal((await api('POST', '/api/giras', tAlunaSemSenha, { acao: 'reagirOracao', id: pedido.json[0].id })).status, 403);
  const vistas = (await api('GET', '/api/giras?lista=oracoes', ADMIN)).json;
  assert.equal(vistas.find((o) => o.texto === 'Oração da aluna').deAluno, true);
  assert.equal(vistas.find((o) => o.texto === 'Pedido da corrente').deAluno, false);
  for (const o of vistas) await api('POST', '/api/giras', ADMIN, { acao: 'excluirOracao', id: o.id });

  await api('POST', '/api/pessoas', ADMIN, { acao: 'curimbaAluno', nome: 'Aluna de Curimba' });
  await api('POST', '/api/pessoas', ADMIN, { acao: 'curimbaAluno', nome: 'Outra Aluna de Curimba' });
  const curimba = (await api('GET', '/api/pessoas?lista=curimba', ADMIN)).json;
  const minha = curimba.alunos.find((x) => x.nome === 'Aluna de Curimba');
  const aula = await api('POST', '/api/pessoas', ADMIN, { acao: 'curimbaAula', data: '2034-05-10', nome: 'Toques' });
  const aulaId = aula.json.aulas.find((x) => x.data === '2034-05-10').id;
  await api('POST', '/api/pessoas', ADMIN, { acao: 'curimbaPresenca', aulaId, alunoId: minha.id, status: 'p' });
  await api('POST', '/api/pessoas', ADMIN, { acao: 'curimbaPresenca', aulaId, alunoId: curimba.alunos.find((x) => x.nome === 'Outra Aluna de Curimba').id, status: 'f' });
  await api('POST', '/api/giras', ADMIN, { acao: 'evento', data: '2034-05-11', nome: 'Aviso interno', tipo: 'aviso' });
  await api('POST', '/api/giras', ADMIN, { acao: 'evento', data: '2034-05-12', nome: 'Festa da casa', tipo: 'evento' });
  // A palavra-passe curimba acabou: quem era de fora agora é aluno da turma Curimba e entra como os outros alunos.
  assert.match((await api('POST', '/api/auth/entrar', null, { email: 'curimba', senha: 'aluna de curimba' })).json.erro, /palavra-passe acabou/);
  assert.equal((await api('GET', '/api/auth/me', await emitirTokenGrupo('curimba', minha.id, 'Aluna de Curimba', 0))).status, 401, 'a sessão antiga de curimba cai');
  const A = (await api('GET', '/api/pessoas?lista=alunos', ADMIN)).json;
  assert.equal(A.alunos.find((x) => x.nome === 'Aluna de Curimba').turmaId, A.turmas.find((t) => t.nome === 'Curimba').id, 'virou aluna da turma Curimba');
  const tCurimba = await tokenAluno('Aluna de Curimba');
  const abertura = (await api('GET', '/api/auth/inicio', tCurimba)).json;
  assert.deepEqual(abertura.minhaCurimba.aulas, [{ data: '2034-05-10', nome: 'Toques', status: 'p' }], 'a abertura traz as aulas');
  assert.deepEqual(abertura.me, (await api('GET', '/api/auth/me', tCurimba)).json, 'o lote da abertura decide as abas como o /auth/me');
  // v172: na volta ao app, o aluno manda a versão; sem mudança, só semMudanca; um evento novo traz as listas de novo.
  assert.ok(abertura.versao);
  const voltaAluno = (v) => api('GET', '/api/auth/inicio?atualizar=1&parcial=1&versao=' + encodeURIComponent(v), tCurimba).then((x) => x.json);
  assert.deepEqual(await voltaAluno(abertura.versao), { versao: abertura.versao, semMudanca: true });
  const evVolta = (await api('POST', '/api/giras', ADMIN, { acao: 'evento', data: '2034-05-12', nome: 'Festa da volta', tipo: 'evento' })).json
    .find((x) => x.nome === 'Festa da volta');
  const mudouAluno = await voltaAluno(abertura.versao);
  assert.notEqual(mudouAluno.versao, abertura.versao);
  assert.ok(mudouAluno.eventos.some((x) => x.nome === 'Festa da volta'));
  await api('POST', '/api/giras', ADMIN, { acao: 'excluirEvento', id: evVolta.id });
  const minhasAulas = await api('GET', '/api/pessoas?lista=minhaCurimba', tCurimba);
  assert.deepEqual(minhasAulas.json.aulas, [{ data: '2034-05-10', nome: 'Toques', status: 'p' }]);
  const eventos = await api('GET', '/api/giras?lista=eventos', tCurimba);
  assert.equal(eventos.status, 200);
  assert.ok(eventos.json.some((x) => x.nome === 'Festa da casa'));
  assert.ok(!eventos.json.some((x) => x.tipo === 'aviso'));
  assert.equal((await api('GET', '/api/pessoas?lista=curimba', tCurimba)).status, 403);
  assert.equal((await api('GET', '/api/giras', tCurimba)).status, 403);
  assert.equal((await api('POST', '/api/auth/entrar', null, { email: 'ervas', senha: 'qualquer nome' })).status, 400);
  // Aba Compras: alunos e curimba pedem quando ela está visível para todos; desligada, não entram.
  await api('POST', '/api/oferendas', ADMIN, { acao: 'guias', op: 'publicar', publicada: false });
  assert.equal((await api('GET', '/api/oferendas?lista=guias', tAlunaSemSenha)).status, 403);
  assert.equal((await api('GET', '/api/oferendas?lista=guias', tCurimba)).status, 403);
  await api('POST', '/api/oferendas', ADMIN, { acao: 'guias', op: 'publicar', publicada: true });
  // Como no Perfil: sem senha, o aluno não usa a aba Compras; depois de criar a senha, usa.
  const semSenhaCompras = await api('GET', '/api/oferendas?lista=guias', tAlunaSemSenha);
  assert.equal(semSenhaCompras.status, 403);
  assert.match(semSenhaCompras.json.erro, /senha/);
  assert.equal((await api('POST', '/api/oferendas', tAlunaSemSenha, { acao: 'guias', op: 'pedir', itemId: '11111111-1111-1111-1111-111111111111', quantidade: 1 })).status, 403, 'nem pede');
  await api('POST', '/api/pessoas', ADMIN, { acao: 'aluno', id: aluna.id, celular: '11981230001' });
  const tokAluna = (await api('POST', '/api/auth/criarSenha', tAlunaSemSenha, { senha: '13571357', celular: '(11) 98123-0001' })).json.token;
  const comprasAluna = await api('GET', '/api/oferendas?lista=guias', tokAluna);
  assert.equal(comprasAluna.status, 200, JSON.stringify(comprasAluna.json));
  assert.equal(comprasAluna.json.admin, false);
  assert.equal((await api('POST', '/api/oferendas', tokAluna, { acao: 'guias', op: 'encerrar' })).status, 403, 'aluno não administra');
  await api('POST', '/api/oferendas', ADMIN, { acao: 'guias', op: 'publicar', publicada: false });
});

caso(38, 'turma da limpeza: na pessoa e na gira (1 a 7)', async () => {
  const ps = (await api('GET', '/api/pessoas', ADMIN)).json;
  const lista = Array.isArray(ps) ? ps : ps.pessoas;
  const p = lista[0];
  assert.equal((await api('PATCH', '/api/pessoas/' + p.id, ADMIN, { limpeza: 8 })).status, 400);
  assert.equal((await api('PATCH', '/api/pessoas/' + p.id, USER, { limpeza: 3 })).status, 403);
  assert.equal((await api('PATCH', '/api/pessoas/' + p.id, ADMIN, { limpeza: 3 })).json.limpeza, 3);
  const depois = (await api('GET', '/api/pessoas', ADMIN)).json;
  assert.equal((Array.isArray(depois) ? depois : depois.pessoas).find((x) => x.id === p.id).limpeza, 3);
  assert.equal((await api('PATCH', '/api/pessoas/' + p.id, ADMIN, { limpeza: null })).json.limpeza, null);
  assert.equal((await api('PUT', '/api/giras/2028-01-05', ADMIN, { limpeza: 0 })).status, 400);
  assert.equal((await api('PUT', '/api/giras/2028-01-05', ADMIN, { limpeza: 5 })).json.limpeza, 5);
  assert.equal((await api('PUT', '/api/giras/2028-01-05', ADMIN, { entidade: 'Exu' })).json.limpeza, 5, 'outros campos não apagam a turma');
  assert.equal((await api('PUT', '/api/giras/2028-01-05', ADMIN, { limpeza: null })).json.limpeza, null);
  // orixá: só os da lista
  assert.equal((await api('PUT', '/api/giras/2028-01-05', ADMIN, { orixa: 'Fulano' })).status, 400);
  assert.equal((await api('PUT', '/api/giras/2028-01-05', ADMIN, { orixa: 'Oxóssi' })).json.orixa, 'Oxóssi');
  assert.equal((await api('PUT', '/api/giras/2028-01-05', ADMIN, { orixa: '' })).json.orixa, '');
  // gira encerrada: a turma ainda pode mudar, o resto não (nem o orixá)
  await api('PUT', '/api/giras/2028-01-05', ADMIN, { presenca: Object.fromEntries(lista.map((x) => [x.id, 'p'])) });
  assert.equal((await api('POST', '/api/giras/2028-01-05', ADMIN, { acao: 'encerrar', atendimentos: { preferencial: 0, normal: 0, passe: 0 } })).status, 200);
  assert.equal((await api('PUT', '/api/giras/2028-01-05', ADMIN, { limpeza: 6 })).json.limpeza, 6);
  assert.equal((await api('PUT', '/api/giras/2028-01-05', ADMIN, { limpeza: 6, entidade: 'Caboclo' })).status, 409);
  assert.equal((await api('PUT', '/api/giras/2028-01-05', USER, { limpeza: 2 })).status, 403);
  assert.equal((await api('PUT', '/api/giras/2028-01-05', ADMIN, { orixa: 'Oxóssi' })).status, 409);
});

caso(41, 'curimba: cadastro e turma da limpeza', async () => {
  const r = (await api('POST', '/api/pessoas', ADMIN, { nome: 'Tambor Um, Tambor Dois', funcao: 'curimba' })).json;
  const cs = r.pessoas.filter((p) => p.funcao === 'curimba');
  assert.ok(cs.length >= 2);
  assert.equal((await api('PATCH', '/api/pessoas/' + cs[0].id, ADMIN, { limpeza: 4 })).json.limpeza, 4);
  assert.equal((await api('POST', '/api/pessoas', ADMIN, { nome: 'X', funcao: 'tambor' })).status, 400);
});

caso(48, 'alunos da CPJ: turmas 09 a 11, fora da corrente; admin oferendas cadastra alunos mas não a corrente', async () => {
  const A = (await api('GET', '/api/pessoas?lista=alunos', ADMIN)).json;
  assert.deepEqual(A.turmas.map((t) => t.nome).filter((n) => n !== 'Curimba'), ['Turma 09', 'Turma 10', 'Turma 11']);
  assert.ok(A.turmas.some((t) => t.nome === 'Curimba'), 'e a turma Curimba (v131)');
  assert.equal((await api('GET', '/api/pessoas?lista=alunos', USER)).status, 403);
  const t10 = A.turmas.find((t) => t.nome === 'Turma 10').id;
  const r = (await api('POST', '/api/pessoas', ADMIN, { acao: 'alunos', nome: 'Aluno Um, Aluno Dois', turmaId: t10 })).json;
  assert.equal(r.criadas, 2);
  assert.ok(r.alunos.filter((a) => ['Aluno Um', 'Aluno Dois'].includes(a.nome)).every((a) => a.turmaId === t10));
  // Não entram na corrente.
  assert.ok(!(await api('GET', '/api/pessoas', ADMIN)).json.some((p) => p.nome === 'Aluno Um'));
  const t12 = (await api('POST', '/api/pessoas', ADMIN, { acao: 'turma', nome: 'Turma 12' })).json.turmas.find((t) => t.nome === 'Turma 12');
  assert.ok(t12);
  assert.equal((await api('POST', '/api/pessoas', ADMIN, { acao: 'turma', nome: 'turma 12' })).status, 400);
  // Renomear: mesmo id, nome novo; nome de outra turma não pode.
  const ren = (await api('POST', '/api/pessoas', ADMIN, { acao: 'turma', id: t12.id, nome: 'Turma 12 B' })).json.turmas;
  assert.equal(ren.find((t) => t.id === t12.id).nome, 'Turma 12 B');
  assert.equal((await api('POST', '/api/pessoas', ADMIN, { acao: 'turma', id: t12.id, nome: 'Turma 10' })).status, 400);
  await api('POST', '/api/pessoas', ADMIN, { acao: 'turma', id: t12.id, nome: 'Turma 12' });
  // Admin oferendas: alunos sim, corrente não.
  const of = (await api('POST', '/api/auth/entrar', null, { email: 'of@corrente.org', senha: 'senha-forte-9' })).json.token;
  const me = (await api('GET', '/api/auth/me', of)).json;
  assert.ok(me.permissoes.includes('alunos:editar') && !me.permissoes.includes('pessoas:ver'));
  const um = r.alunos.find((a) => a.nome === 'Aluno Um');
  assert.equal((await api('POST', '/api/pessoas', of, { acao: 'aluno', id: um.id, turmaId: t12.id })).status, 200);
  assert.equal((await api('POST', '/api/pessoas', of, { nome: 'Corrente Nova', funcao: 'medium' })).status, 403);
  const fim = (await api('POST', '/api/pessoas', of, { acao: 'excluirAluno', id: um.id })).json;
  assert.ok(!fim.alunos.some((a) => a.id === um.id));
  const turma13 = (await api('POST', '/api/pessoas', ADMIN, { acao: 'turma', nome: 'Turma 13' })).json.turmas.find((t) => t.nome === 'Turma 13');
  const alunoTurma13 = (await api('POST', '/api/pessoas', ADMIN, { acao: 'alunos', nome: 'Aluno Turma Treze', turmaId: turma13.id })).json;
  const treze = alunoTurma13.alunos.find((a) => a.nome === 'Aluno Turma Treze');
  await api('POST', '/api/pessoas', ADMIN, { acao: 'amaci', op: 'turma', turmaId: turma13.id, orixas: ['oxala'] });
  const tTreze = await tokenAluno(treze.nome);
  assert.equal((await api('GET', '/api/auth/me', tTreze)).status, 200);
  assert.equal((await api('POST', '/api/pessoas', USER, { acao: 'excluirTurma', id: turma13.id })).status, 403);
  const removida = (await api('POST', '/api/pessoas', ADMIN, { acao: 'excluirTurma', id: turma13.id })).json;
  assert.ok(!removida.turmas.some((t) => t.id === turma13.id));
  // Os alunos da turma removida vão para Ex-alunos e continuam no app (a turma fica arquivada, com os orixás dela).
  assert.ok(!removida.alunos.some((a) => a.id === treze.id));
  assert.ok(removida.alunos.some((a) => a.nome === 'Aluno Dois' && a.turmaId === t10), 'os das outras turmas ficam');
  const eu = await api('GET', '/api/auth/me', tTreze);
  assert.equal(eu.status, 200, 'ex-aluno não perde o acesso');
  assert.ok(!eu.json.aguardando);
  assert.equal(sql(`select nome || ':' || (removida_em is not null) from turmas_alunos where id = '${turma13.id}'`), 'Turma 13 (removida):true');
  assert.equal(sql(`select orixas::text || ':' || concluida from amaci_turmas where turma_id = '${turma13.id}'`), '["oxala"]:true');
  const ex = async () => (await api('GET', '/api/pessoas?lista=alunos', ADMIN)).json.exAlunos.find((a) => a.id === treze.id);
  assert.deepEqual([(await ex()).turmaNome, (await ex()).bloqueado], ['Turma 13 (removida)', false]);
  // O root vê o app como o ex-aluno (Ver como).
  const como = await fetch(base + '/api/auth/me', { headers: { Authorization: 'Bearer ' + ADMIN, 'X-Ver-Como': 'a:' + treze.id } });
  assert.equal(como.status, 200);
  assert.equal((await como.json()).nome, treze.nome);
  // Só o bloqueio tira o acesso, também em Ex-alunos.
  await api('POST', '/api/pessoas', ADMIN, { acao: 'aluno', id: treze.id, bloqueado: true });
  assert.equal((await ex()).bloqueado, true);
  assert.equal((await api('GET', '/api/auth/me', tTreze)).status, 401);
  await api('POST', '/api/pessoas', ADMIN, { acao: 'aluno', id: treze.id, bloqueado: false });
  assert.equal((await api('GET', '/api/auth/me', tTreze)).status, 200);
  // O nome fica livre e a turma sem ninguém é apagada de verdade.
  const outra13 = (await api('POST', '/api/pessoas', ADMIN, { acao: 'turma', nome: 'Turma 13' })).json.turmas.find((t) => t.nome === 'Turma 13');
  await api('POST', '/api/pessoas', ADMIN, { acao: 'excluirTurma', id: outra13.id });
  assert.equal(sql(`select count(*) from turmas_alunos where id = '${outra13.id}'`), '0');
  const volta = (await api('POST', '/api/pessoas', ADMIN, { acao: 'reativarAluno', id: treze.id })).json;
  assert.equal(volta.alunos.find((a) => a.id === treze.id).turmaId, null);
});

caso(49, 'promover aluno para CPJ como Cambone mantém o acesso e preserva o histórico de oferendas', async () => {
  const A = (await api('GET', '/api/pessoas?lista=alunos', ADMIN)).json;
  const turmaId = A.turmas.find((t) => t.nome === 'Turma 09').id;
  const criado = (await api('POST', '/api/pessoas', ADMIN, { acao: 'alunos', nome: 'Aluno Transferido Cambone', turmaId })).json;
  const aluno = criado.alunos.find((a) => a.nome === 'Aluno Transferido Cambone');
  const tAcessoAluno = await tokenAluno(aluno.nome);
  assert.equal((await api('GET', '/api/auth/me', tAcessoAluno)).status, 200);
  const oferta = (await api('POST', '/api/oferendas', ADMIN, {
    acao: 'salvar', responsavelId: RESP(), titulo: 'Histórico aluno transferido', data: '2038-05-01', porMedium: true, grupos: ['alunos'],
  })).json.oferendas.find((o) => o.titulo === 'Histórico aluno transferido');
  let r = (await api('POST', '/api/oferendas', ADMIN, { acao: 'medium', oferendaId: oferta.id, pessoaId: 'a:' + aluno.id, pagamento: 'pago', entrega: 'entregue' })).json;
  let atual = r.oferendas.find((o) => o.id === oferta.id);
  const item = (await api('POST', '/api/oferendas', ADMIN, { acao: 'item', oferendaId: oferta.id, nome: 'Flores', quantidade: 2, entrega: '' })).json.oferendas.find((o) => o.id === oferta.id).itens[0];
  await api('POST', '/api/oferendas', ADMIN, { acao: 'doarPor', itemId: item.id, pessoaId: 'a:' + aluno.id, quantidade: 1 });

  const of = (await api('POST', '/api/auth/entrar', null, { email: 'of@corrente.org', senha: 'senha-forte-9' })).json.token;
  assert.equal((await api('POST', '/api/pessoas', of, { acao: 'promoverAlunoCPJ', id: aluno.id })).status, 403);
  const transferido = await api('POST', '/api/pessoas', ADMIN, { acao: 'promoverAlunoCPJ', id: aluno.id });
  assert.equal(transferido.status, 200, JSON.stringify(transferido.json));
  assert.ok(!transferido.json.alunos.some((a) => a.id === aluno.id));
  const pessoa = transferido.json.pessoas.find((p) => p.nome === aluno.nome);
  assert.equal(pessoa.funcao, 'cambone');
  assert.equal((await api('GET', '/api/pessoas?lista=alunos', tAcessoAluno)).status, 401, 'a sessão antiga de aluno é encerrada');
  // Agora é da corrente, com o mesmo nome.
  assert.equal(await tokenAluno(aluno.nome), undefined, 'não é mais aluno');
  const meCPJ = (await api('GET', '/api/auth/me', await tokenCorrente(aluno.nome))).json;
  assert.equal(meCPJ.papel, 'corrente');
  assert.equal(meCPJ.nome, aluno.nome, 'o mesmo nome é mantido');

  atual = (await api('GET', '/api/oferendas', ADMIN)).json.oferendas.find((o) => o.id === oferta.id);
  const membro = atual.mediuns.find((m) => m.pessoaId === pessoa.id);
  assert.deepEqual([membro.pagamento, membro.entrega], ['pago', 'entregue']);
  const doacao = atual.itens[0].doacoes.find((d) => d.chave === 'p:' + pessoa.id);
  assert.equal(doacao.quantidade, 1);
  await api('POST', '/api/oferendas', ADMIN, { acao: 'excluir', id: oferta.id });
});

caso(67, 'alunos: dados (CPF cifrado, nome completo, e-mail, celular) e pendências ligadas pelo CPF', async () => {
  const chaveAntes = process.env.CPF_CHAVE;
  process.env.CPF_CHAVE = 'chave-de-teste-do-cpf-com-32-letras-ou-mais';
  try {
    const t09 = (await api('GET', '/api/pessoas?lista=alunos', ADMIN)).json.turmas.find((t) => t.nome === 'Turma 09').id;
    const al = (b) => api('POST', '/api/pessoas', ADMIN, { acao: 'alunos', turmaId: t09, ...b });
    assert.equal((await al({ nome: 'Dados Um, Dados Dois', email: 'x@y.com' })).status, 400, 'dados só com um aluno');
    assert.equal((await al({ nome: 'Dados Um', email: 'sem-arroba' })).status, 400, 'e-mail inválido');
    assert.equal((await al({ nome: 'Dados Um', cpf: '111.111.111-11' })).status, 400, 'CPF inválido');
    const r = await al({ nome: 'Dados Um', nomeCompleto: '  Dados  Um da Silva ', cpf: '529.982.247-25', email: 'Dados@Exemplo.com', celular: '(11) 98888-7777' });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    const id = r.json.alunos.find((a) => a.nome === 'Dados Um').id;
    assert.deepEqual(r.json.dados[id], { nomeCompleto: 'Dados Um da Silva', celular: '11988887777', email: 'dados@exemplo.com', temCpf: true, turmaOrigem: '', repor: false, cpf: '•••.•••.•••-25' });
    assert.ok(!sql(`select cifrado from alunos_cpf where aluno_id = '${id}'`).includes('52998224725'), 'o CPF fica cifrado');
    assert.equal((await api('POST', '/api/pessoas', ADMIN, { acao: 'alunoCpf', id })).json.cpf, '52998224725');
    assert.equal((await api('POST', '/api/pessoas', USER, { acao: 'alunoCpf', id })).status, 403, 'só quem edita Alunos');
    assert.equal((await api('GET', '/api/pessoas?lista=alunos', USER)).status, 403, 'sem a aba Alunos, nada');

    // Pendência: cobrança vencida cujo cliente tem o mesmo CPF (pelo hash) aparece no aluno e no bloco de atrasos.
    const { createHash, createHmac } = await import('node:crypto');
    const hash = createHmac('sha256', createHash('sha256').update(process.env.CPF_CHAVE).digest()).update('52998224725').digest('hex');
    sql(`insert into asaas2_atrasos (conta, id, nome, valor, vencimento, descricao, cpf_hash) values ('B', 'pay_aluno', 'Cliente', 80, '2026-10-05', 'Mensalidade do aluno', '${hash}')`);
    const lido = (await api('GET', '/api/pessoas?lista=alunos', ADMIN)).json;
    assert.deepEqual(lido.pendencias[id].map((x) => [x.descricao, x.valor]), [['Mensalidade do aluno', 80]]);
    assert.equal(sql(`select (atrasos_ler() -> 'itens') @> '[{"id": "pay_aluno", "nome": "Dados Um", "ligado": true}]'`), 't', 'o bloco de atrasos dá o nome do aluno');

    // Editar: troca o e-mail e remove o CPF (a pendência deixa de ligar).
    const ed = (await api('POST', '/api/pessoas', ADMIN, { acao: 'aluno', id, email: '', cpf: '' })).json;
    assert.deepEqual([ed.dados[id].email, ed.dados[id].temCpf], ['', false]);
    assert.equal(ed.pendencias[id], undefined);
    sql("delete from asaas2_atrasos where id = 'pay_aluno'");
    await api('POST', '/api/pessoas', ADMIN, { acao: 'excluirAluno', id });
  } finally {
    if (chaveAntes === undefined) delete process.env.CPF_CHAVE; else process.env.CPF_CHAVE = chaveAntes;
  }
});

caso(90, 'turma Curimba: o aluno posto nela entra nas aulas; no UP CPJ as aulas vão para a pessoa', async () => {
  const A = (await api('GET', '/api/pessoas?lista=alunos', ADMIN)).json;
  const turmaCurimba = A.turmas.find((t) => t.nome === 'Curimba').id;
  // Cadastrou sozinho (aluno sem turma); o admin põe na turma Curimba.
  const criado = (await api('POST', '/api/pessoas', ADMIN, { acao: 'alunos', nome: 'Tamboreira Nova' })).json.alunos.find((a) => a.nome === 'Tamboreira Nova');
  assert.ok(!(await api('GET', '/api/pessoas?lista=curimba', ADMIN)).json.alunos.some((a) => a.alunoId === criado.id), 'sem turma, ainda não');
  await api('POST', '/api/pessoas', ADMIN, { acao: 'aluno', id: criado.id, turmaId: turmaCurimba });
  let C = (await api('GET', '/api/pessoas?lista=curimba', ADMIN)).json;
  const linha = C.alunos.find((a) => a.alunoId === criado.id);
  assert.equal(linha?.nome, 'Tamboreira Nova', 'na turma Curimba, entra nos alunos de curimba');
  C = (await api('POST', '/api/pessoas', ADMIN, { acao: 'curimbaAula', data: '2035-01-06', nome: 'Ijexá' })).json;
  const aula = C.aulas.find((a) => a.data === '2035-01-06');
  await api('POST', '/api/pessoas', ADMIN, { acao: 'curimbaPresenca', aulaId: aula.id, alunoId: linha.id, status: 'p' });
  const minhaAula = (tok) => api('GET', '/api/pessoas?lista=minhaCurimba', tok).then((x) => x.json.aulas.filter((a) => a.data === '2035-01-06'));
  assert.deepEqual(await minhaAula(await tokenAluno('Tamboreira Nova')), [{ data: '2035-01-06', nome: 'Ijexá', status: 'p' }]);
  // UP CPJ: vira pessoa da corrente e as aulas continuam com ela.
  const up = await api('POST', '/api/pessoas', ADMIN, { acao: 'promoverAlunoCPJ', id: criado.id });
  assert.equal(up.status, 200, JSON.stringify(up.json));
  const pessoa = up.json.pessoas.find((p) => p.nome === 'Tamboreira Nova');
  C = (await api('GET', '/api/pessoas?lista=curimba', ADMIN)).json;
  assert.equal(C.alunos.find((a) => a.id === linha.id)?.pessoaId, pessoa.id);
  assert.deepEqual(await minhaAula(await tokenCorrente('Tamboreira Nova')), [{ data: '2035-01-06', nome: 'Ijexá', status: 'p' }]);
  await api('POST', '/api/pessoas', ADMIN, { acao: 'curimbaExcluirAula', id: aula.id });
  await api('POST', '/api/pessoas', ADMIN, { acao: 'curimbaExcluirAluno', id: linha.id });
  await api('DELETE', '/api/pessoas/' + pessoa.id, ADMIN);
});

caso(151, 'corrente com o acesso bloqueado: não entra, a sessão aberta cai (também com perfil) e desbloquear devolve', async () => {
  await api('POST', '/api/pessoas', ADMIN, { nome: 'Bruna Bloqueio', funcao: 'cambone' });
  const lista = async () => (await api('GET', '/api/pessoas', ADMIN)).json;
  const id = (await lista()).find((p) => p.nome === 'Bruna Bloqueio').id;
  const bloq = (v, token = ADMIN, alvo = id) => api('POST', '/api/pessoas', token, { acao: 'bloquearPessoa', id: alvo, bloqueado: v });
  const token = await entrarComSenha('Bruna Bloqueio', '24681357');
  const celular = sql(`select perfil -> 'info' ->> 'celular' from pessoas where id = '${id}'`);
  const entrar = () => api('POST', '/api/auth/entrar', null, { email: celular, senha: '24681357' });
  assert.equal((await entrar()).status, 200);
  assert.equal((await bloq('sim')).status, 400);
  assert.equal((await bloq(true, USER)).status, 403, 'só quem edita Pessoas');
  assert.equal((await api('GET', '/api/pessoas?lista=bloqueados', USER)).status, 403);
  assert.deepEqual((await bloq(true)).json.bloqueados, [id]);
  assert.ok(!('bloqueado' in (await lista()).find((p) => p.id === id)), 'a lista da corrente não conta quem está bloqueado');
  const me = await api('GET', '/api/auth/me', token);
  assert.equal(me.status, 401);
  assert.match(me.json.erro, /bloqueado/);
  assert.equal((await entrar()).status, 403);
  await bloq(false);
  assert.equal((await api('GET', '/api/auth/me', token)).status, 200, 'desbloqueada: a mesma sessão volta a valer');
  // Com um perfil (Acessos e perfis), o bloqueio vale igual.
  assert.equal((await api('POST', '/api/usuarios', ADMIN, { papel: 'usuario', pessoaId: id })).status, 200);
  const comPerfil = (await entrar()).json.token;
  assert.equal((await api('GET', '/api/auth/me', comPerfil)).status, 200);
  await bloq(true);
  assert.equal((await api('GET', '/api/auth/me', comPerfil)).status, 401);
  assert.equal((await entrar()).status, 403);
  // O root nunca fica bloqueado.
  sql(`update usuarios set papel = 'root' where pessoa_id = '${id}'`);
  assert.equal((await entrar()).status, 200, 'root não fica de fora');
  await bloq(false);
  assert.ok((await bloq(true)).status >= 400, 'root não pode ser bloqueado');
  sql(`delete from usuarios where pessoa_id = '${id}'`);
  await api('DELETE', '/api/pessoas/' + id, ADMIN);
});
