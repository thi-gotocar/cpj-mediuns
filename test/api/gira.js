// Testes de integração da API: sorteio, remanejar, encerrar, escala, presença, data da gira, recado, orações e tarefas.
// Roda pelo test/api.test.js (ordem e banco compartilhados): veja test/api/contexto.js.

import { caso, assert, sql, api, ADMIN, USER, RESP, tokenCorrente, entrarComSenha } from './contexto.js';

caso(14, 'sorteio, rodízio e permissões da gira', async () => {
  const d1 = '2026-10-24', d2 = '2026-10-31';
  assert.equal((await api('POST', `/api/giras/${d1}`, USER, { acao: 'sortear' })).status, 403);
  assert.equal((await api('PUT', `/api/giras/${d1}`, USER, { entidade: 'X' })).status, 403);

  const s1 = await api('POST', `/api/giras/${d1}`, ADMIN, { acao: 'sortear' });
  assert.equal(s1.status, 200, JSON.stringify(s1.json));
  assert.equal(s1.json.gira.pares.length, 5);       // 4 médiuns + 1 extra recebem cambone
  assert.equal(s1.json.gira.passes.length, 2);      // 2 passes nos 2 experientes
  assert.match(s1.json.mensagem, /5 de 5 duplas novas/);

  const s2 = await api('POST', `/api/giras/${d2}`, ADMIN, { acao: 'sortear' });
  const anteriores = new Set(s1.json.gira.pares.map((p) => p.m + '|' + p.c));
  const repetidas = s2.json.gira.pares.filter((p) => anteriores.has(p.m + '|' + p.c)).length;
  assert.ok(repetidas <= 1, 'o rodízio deve evitar repetir a gira anterior (repetidas: ' + repetidas + ')');

  const put = await api('PUT', `/api/giras/${d2}`, ADMIN, { entidade: 'Pretos Velhos' });
  assert.equal(put.json.entidade, 'Pretos Velhos');
  assert.equal(put.json.pares.length, 5, 'salvar só a entidade não pode apagar as duplas');
  assert.equal((await api('PUT', `/api/giras/${d2}`, ADMIN, { presenca: { x: 'p' } })).status, 400);
  assert.equal((await api('PUT', `/api/giras/2026-02-30`, ADMIN, { entidade: 'x' })).status, 400);

  const lista = (await api('GET', '/api/giras', USER)).json;
  assert.deepEqual(lista.map((g) => g.data), [d2, d1]);
});

caso(15, 'remanejar falta mantém as outras duplas', async () => {
  const d = '2026-10-31';
  const g = (await api('GET', `/api/giras/${d}`, ADMIN)).json;
  const alvo = g.pares[0];
  const presenca = { ...g.presenca, [alvo.m]: 'f' };
  await api('PUT', `/api/giras/${d}`, ADMIN, { presenca });
  const r = await api('POST', `/api/giras/${d}`, ADMIN, { acao: 'remanejar' });
  assert.equal(r.status, 200);
  const novas = r.json.gira.pares;
  assert.ok(!novas.some((p) => p.m === alvo.m), 'quem faltou não pode ter cambone');
  // Todo médium/extra presente continua com cambone.
  const presentes = new Set(g.pares.map((p) => p.m).filter((m) => m !== alvo.m));
  for (const m of presentes) assert.ok(novas.some((p) => p.m === m), 'médium ficou sem cambone');
  // Dupla válida só muda para aliviar cambone que estava com dois médiuns (regra 6.2). Podem ser várias:
  // nesta gira (Pretos Velhos) os passes sem a linha viram "Não atende" e sobram como cambones livres.
  const depois = new Set(novas.map((p) => p.m + '|' + p.c));
  const cargaAntes = {};
  g.pares.filter((p) => p.m !== alvo.m).forEach((p) => { cargaAntes[p.c] = (cargaAntes[p.c] || 0) + 1; });
  const mudaram = g.pares.filter((p) => p.m !== alvo.m && !depois.has(p.m + '|' + p.c));
  for (const p of mudaram) assert.ok(cargaAntes[p.c] >= 2, 'dupla válida alterada sem precisar: ' + p.m + '|' + p.c);
  // Ninguém acompanha mais de um médium se há cambones suficientes.
  const carga = {};
  novas.forEach((p) => { carga[p.c] = (carga[p.c] || 0) + 1; });
  assert.ok(Math.max(...Object.values(carga)) <= 2);
});

caso(16, 'encerrar gira: quem não cambonou vai para o Suporte; encerrada não muda até reabrir', async () => {
  const d = '2027-01-02';
  const ps = (await api('GET', '/api/pessoas', ADMIN)).json;
  const id = (n) => ps.find((p) => p.nome === n).id;
  await api('PUT', `/api/giras/${d}`, ADMIN, { pares: [{ m: id('Ana'), c: id('Elisa') }], passes: [{ m: id('Ana'), c: id('Helena') }] });
  assert.equal((await api('POST', `/api/giras/${d}`, USER, { acao: 'encerrar' })).status, 403);
  // gira nova: não encerra com presença pendente
  const pend = await api('POST', `/api/giras/${d}`, ADMIN, { acao: 'encerrar', atendimentos: { preferencial: 0, normal: 0, passe: 0 } });
  assert.equal(pend.status, 409);
  assert.match(pend.json.erro || pend.json.message || JSON.stringify(pend.json), /pendente/);
  const todos = Object.fromEntries(ps.map((p) => [p.id, 'p']));
  await api('PUT', `/api/giras/${d}`, ADMIN, { presenca: todos });
  assert.equal((await api('POST', `/api/giras/${d}`, ADMIN, { acao: 'encerrar' })).status, 400, 'precisa informar os atendimentos');
  const r = await api('POST', `/api/giras/${d}`, ADMIN, { acao: 'encerrar', atendimentos: { preferencial: 4, normal: 30, passe: 12 } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.gira.encerrada, true);
  assert.deepEqual(r.json.gira.atendimentos, { preferencial: 4, normal: 30, passe: 12 });
  const pr = r.json.gira.presenca;
  // Suporte agora é a função do dia (papeis); a presença continua Presente.
  for (const n of ['Fábio', 'Gabi', 'Kátia']) { assert.equal(r.json.gira.papeis[id(n)], 'sup', n + ' devia ir para o Suporte'); assert.equal(pr[id(n)], 'p'); }
  // gira nova: quem estava pendente fica como presente ao encerrar
  assert.equal(r.json.gira.pendentePadrao, true);
  for (const n of ['Elisa', 'Helena', 'Ana', 'Bruno', 'Igor']) assert.equal(pr[id(n)], 'p', n + ' continua presente');
  assert.match(r.json.mensagem, /Suporte/);
  assert.equal((await api('PUT', `/api/giras/${d}`, ADMIN, { entidade: 'X' })).status, 409);
  assert.equal((await api('POST', `/api/giras/${d}`, ADMIN, { acao: 'sortear' })).status, 409);
  assert.equal((await api('POST', `/api/giras/${d}`, ADMIN, { acao: 'remanejar' })).status, 409);
  // Ao reabrir, quem foi para o Suporte ao encerrar volta a Presente.
  const re = await api('POST', `/api/giras/${d}`, ADMIN, { acao: 'reabrir' });
  assert.equal(re.json.gira.encerrada, false);
  for (const n of ['Fábio', 'Gabi', 'Kátia']) { assert.equal(re.json.gira.presenca[id(n)], 'p', n + ' devia voltar a Presente'); assert.equal(re.json.gira.papeis[id(n)], undefined); }
  assert.match(re.json.mensagem, /Voltaram do Suporte/);
  assert.equal(re.json.gira.retrato, null, 'reaberta, volta a seguir o cadastro');
  assert.equal((await api('PUT', `/api/giras/${d}`, ADMIN, { entidade: 'Caboclo' })).status, 200);
  await api('DELETE', `/api/giras/${d}`, ADMIN);
});

caso(17, 'encerrado não muda com o cadastro; excluído sem nada aberto é apagado de vez', async () => {
  const d = '2027-03-06';
  // Entrada hoje: giras abertas de antes (de outros testes) não seguram a pessoa.
  await api('POST', '/api/pessoas', ADMIN, { nome: 'Retrato Rita', funcao: 'cambone', entradaHoje: true });
  const ps = (await api('GET', '/api/pessoas', ADMIN)).json;
  const rita = ps.find((p) => p.nome === 'Retrato Rita');
  await api('PUT', `/api/giras/${d}`, ADMIN, { presenca: Object.fromEntries(ps.map((p) => [p.id, 'p'])) });
  const enc = await api('POST', `/api/giras/${d}`, ADMIN, { acao: 'encerrar', atendimentos: { preferencial: 0, normal: 0, passe: 0 } });
  assert.equal(enc.status, 200, JSON.stringify(enc.json));
  assert.deepEqual(enc.json.gira.retrato[rita.id], { nome: 'Retrato Rita', funcao: 'cambone', experiente: false, linhas: [], limpeza: null, licenca: null });

  // Depois de encerrada: nome, função e licença mudam no cadastro; a gira continua como estava.
  assert.equal((await api('PATCH', '/api/pessoas/' + rita.id, ADMIN, { nome: 'Rita Renomeada', funcao: 'medium' })).status, 200);
  await api('POST', '/api/pessoas', ADMIN, { acao: 'licenca', pessoaId: rita.id, inicio: d, fim: d });
  const g = (await api('GET', `/api/giras/${d}`, ADMIN)).json;
  assert.deepEqual(g.retrato[rita.id], enc.json.gira.retrato[rita.id]);
  // Na lista (vai inteira para o app), o retrato vai só com o que difere do cadastro.
  const naLista = (await api('GET', '/api/giras', ADMIN)).json.find((x) => x.data === d);
  assert.deepEqual(naLista.retrato[rita.id], { nome: 'Retrato Rita', funcao: 'cambone', licenca: null });

  // Excluída e sem nada aberto: apagada de vez; a gira encerrada continua com ela pelo retrato.
  assert.equal((await api('DELETE', '/api/pessoas/' + rita.id, ADMIN)).status, 200);
  assert.equal(sql(`select count(*) from pessoas where id = '${rita.id}'`), '0', 'apagada do banco');
  const g2 = (await api('GET', `/api/giras/${d}`, ADMIN)).json;
  assert.equal(g2.presenca[rita.id], 'p', 'a presença fica');
  assert.equal(g2.retrato[rita.id].nome, 'Retrato Rita');
  assert.equal((await api('GET', '/api/giras', ADMIN)).json.find((x) => x.data === d).retrato[rita.id].nome, 'Retrato Rita', 'apagada vai completa na lista');

  // Oferenda encerrada guarda os nomes: renomear não muda; o aluno excluído é apagado e continua nela.
  const turmaId = (await api('GET', '/api/pessoas?lista=alunos', ADMIN)).json.turmas.find((t) => t.nome === 'Turma 09').id;
  const al = (await api('POST', '/api/pessoas', ADMIN, { acao: 'alunos', nome: 'Aluno Retrato', turmaId })).json.alunos.find((a) => a.nome === 'Aluno Retrato');
  const of = (await api('POST', '/api/oferendas', ADMIN, {
    acao: 'salvar', responsavelId: RESP(), titulo: 'Oferenda retrato', data: '2038-06-01', porMedium: true, grupos: ['alunos'],
  })).json.oferendas.find((o) => o.titulo === 'Oferenda retrato');
  await api('POST', '/api/oferendas', ADMIN, { acao: 'medium', oferendaId: of.id, pessoaId: 'a:' + al.id, pagamento: 'pago' });
  assert.equal((await api('POST', '/api/oferendas', ADMIN, { acao: 'status', id: of.id, status: 'encerrado' })).status, 200);
  await api('POST', '/api/pessoas', ADMIN, { acao: 'aluno', id: al.id, nome: 'Aluno Renomeado' });
  await api('POST', '/api/pessoas', ADMIN, { acao: 'excluirAluno', id: al.id });
  assert.equal(sql(`select count(*) from alunos where id = '${al.id}'`), '1', 'excluir manda para Ex-alunos (o cadastro fica)');
  await api('POST', '/api/pessoas', ADMIN, { acao: 'apagarAluno', id: al.id });
  assert.equal(sql(`select count(*) from alunos where id = '${al.id}'`), '0', 'apagado de vez sai do banco');
  const fechada = (await api('GET', '/api/oferendas', ADMIN)).json.oferendas.find((o) => o.id === of.id);
  const linha = fechada.mediuns.find((m) => m.pessoaId === 'a:' + al.id);
  assert.deepEqual([linha.nome, linha.pagamento], ['Aluno Retrato', 'pago']);
  // Reabrir a oferenda apaga o retrato (quem foi apagado sai dela).
  const aberta = (await api('POST', '/api/oferendas', ADMIN, { acao: 'status', id: of.id, status: 'publicado' })).json.oferendas.find((o) => o.id === of.id);
  assert.ok(!aberta.mediuns.some((m) => m.pessoaId === 'a:' + al.id));
  await api('POST', '/api/oferendas', ADMIN, { acao: 'excluir', id: of.id });
  await api('DELETE', `/api/giras/${d}`, ADMIN);
});

caso(19, 'gira antiga: cadastro direto já encerrado, com atendidos e sem escala', async () => {
  const d = '2025-06-14';
  const ps = (await api('GET', '/api/pessoas', ADMIN)).json;
  const r = await api('PUT', `/api/giras/${d}`, ADMIN, { entidade: 'Caboclo', presenca: { [ps[0].id]: 'a' }, atendimentos: { preferencial: 2, normal: 10, passe: 5 }, encerrada: true });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.encerrada, true);
  assert.deepEqual(r.json.atendimentos, { preferencial: 2, normal: 10, passe: 5 });
  assert.deepEqual(r.json.pares, []);
  assert.equal((await api('PUT', `/api/giras/${d}`, ADMIN, { entidade: 'X' })).status, 409, 'fica encerrada');
  assert.equal((await api('PUT', '/api/giras/2025-06-21', ADMIN, { atendimentos: { normal: -1 } })).status, 400);
  await api('POST', `/api/giras/${d}`, ADMIN, { acao: 'reabrir' });
  await api('DELETE', `/api/giras/${d}`, ADMIN);
});

caso(39, 'apelidos de entidade: root configura e a gira preserva o nome ligado à linha', async () => {
  const apelidos = [{ nome: 'Caboclo de Pena', linha: 'caboclo' }];
  const salvo = await api('POST', '/api/giras', ADMIN, { acao: 'entidadesApelidos', apelidos });
  assert.equal(salvo.status, 200, JSON.stringify(salvo.json));
  assert.deepEqual(salvo.json, apelidos);
  assert.equal((await api('POST', '/api/giras', USER, { acao: 'entidadesApelidos', apelidos: [] })).status, 403);
  assert.equal((await api('POST', '/api/giras', ADMIN, { acao: 'entidadesApelidos', apelidos: [{ nome: 'Caboclo', linha: 'caboclo' }] })).status, 400);
  assert.equal((await api('POST', '/api/giras', ADMIN, { acao: 'entidadesApelidos', apelidos: [{ nome: 'X', linha: 'caboclo', atende: ['mista'] }] })).status, 400, 'Encontro das Linhas não se escolhe');
  const comAtende = await api('POST', '/api/giras', ADMIN, { acao: 'entidadesApelidos', apelidos: [...apelidos, { nome: 'Girão de Esquerda', linha: 'exus-pombagira', atende: ['exu-mirim', 'exu', 'exu'] }] });
  assert.equal(comAtende.status, 200, JSON.stringify(comAtende.json));
  assert.deepEqual(comAtende.json[1], { nome: 'Girão de Esquerda', linha: 'exus-pombagira', atende: ['exu', 'exu-mirim'] });
  const nova = await api('POST', '/api/giras', ADMIN, { acao: 'entidadesApelidos', apelidos: [...apelidos, { nome: 'Girão de Esquerda', linha: '', atende: ['exu'] }] });
  assert.equal(nova.status, 200, JSON.stringify(nova.json));
  assert.deepEqual(nova.json[1], { nome: 'Girão de Esquerda', linha: '', atende: ['exu'] }, 'entidade nova: sem linha');
  assert.equal((await api('POST', '/api/giras', ADMIN, { acao: 'entidadesApelidos', apelidos: [{ nome: 'Exu & Pombagira', linha: '' }] })).status, 400, 'nome de gira existente sem linha');
  assert.equal((await api('POST', '/api/giras', ADMIN, { acao: 'entidadesApelidos', apelidos })).status, 200);
  const data = '2032-01-02';
  const criada = await api('PUT', '/api/giras/' + data, ADMIN, { entidade: 'Caboclo', entidadeNome: 'Caboclo de Pena' });
  assert.equal(criada.status, 200, JSON.stringify(criada.json));
  assert.equal(criada.json.entidade, 'Caboclo');
  assert.equal(criada.json.entidadeNome, 'Caboclo de Pena');
  const listada = (await api('GET', '/api/giras', USER)).json.find((g) => g.data === data);
  assert.equal(listada.entidade, 'Caboclo', 'as regras continuam usando a linha canônica');
  assert.equal(listada.entidadeNome, 'Caboclo de Pena');
  assert.deepEqual((await api('GET', '/api/giras?lista=entidades', USER)).json, apelidos);
  // Nome da gira escrito pelo admin: todos veem; só quem edita a gira altera.
  const comTitulo = await api('PUT', '/api/giras/' + data, ADMIN, { titulo: '  Festa   de Oxóssi ' });
  assert.equal(comTitulo.status, 200, JSON.stringify(comTitulo.json));
  assert.equal(comTitulo.json.titulo, 'Festa de Oxóssi');
  assert.equal((await api('GET', '/api/giras', USER)).json.find((g) => g.data === data).titulo, 'Festa de Oxóssi');
  assert.equal((await api('PUT', '/api/giras/' + data, USER, { titulo: 'x' })).status, 403);
  assert.equal((await api('PUT', '/api/giras/' + data, ADMIN, { titulo: 'x'.repeat(121) })).status, 400);
  assert.equal((await api('PUT', '/api/giras/' + data, ADMIN, { titulo: '' })).json.titulo, '');
});

caso(42, 'cancelar o sorteio: apaga as duplas (também as fixadas); com a escala publicada, recusa', async () => {
  const d = '2029-06-13';
  await api('PUT', `/api/giras/${d}`, ADMIN, { entidade: 'Caboclo', orixa: 'Oxóssi' });
  const s1 = (await api('POST', `/api/giras/${d}`, ADMIN, { acao: 'sortear' })).json.gira;
  assert.ok(s1.pares.length > 0, 'sorteou');
  await api('POST', `/api/giras/${d}`, ADMIN, { acao: 'publicar' });
  assert.equal((await api('POST', `/api/giras/${d}`, USER, { acao: 'cancelarSorteio' })).status, 403);
  // Escala publicada: sorteio, gira, orixá, Evento e data ficam como estão.
  assert.equal((await api('POST', `/api/giras/${d}`, ADMIN, { acao: 'cancelarSorteio' })).status, 409);
  assert.equal((await api('PUT', `/api/giras/${d}`, ADMIN, { entidade: 'Exu' })).status, 409);
  assert.equal((await api('PUT', `/api/giras/${d}`, ADMIN, { orixa: 'Ogum' })).status, 409);
  assert.equal((await api('PUT', `/api/giras/${d}`, ADMIN, { evento: true })).status, 409);
  assert.equal((await api('POST', `/api/giras/${d}`, ADMIN, { acao: 'mudarData', para: '2029-06-14' })).status, 409);
  assert.equal((await api('PUT', `/api/giras/${d}`, ADMIN, { entidade: 'Caboclo', orixa: 'Oxóssi', evento: false })).status, 200, 'o mesmo valor passa');
  await api('POST', `/api/giras/${d}`, ADMIN, { acao: 'publicar', publicada: false });
  const r = (await api('POST', `/api/giras/${d}`, ADMIN, { acao: 'cancelarSorteio' })).json;
  assert.deepEqual(r.gira.pares, []);
  assert.deepEqual(r.gira.passes || [], []);
  assert.equal(r.gira.publicada, false);
  assert.equal(r.gira.entidade, 'Caboclo', 'o resto da gira fica');
  assert.equal((await api('POST', '/api/giras/2029-06-20', ADMIN, { acao: 'cancelarSorteio' })).status, 404);
  await api('DELETE', `/api/giras/${d}`, ADMIN);
});

caso(43, 'mudar a data da gira: leva presença, duplas e o resto para a data nova', async () => {
  const d = '2029-07-04', nova = '2029-07-11', ocupada = '2029-07-18';
  const ps = (await api('GET', '/api/pessoas', ADMIN)).json;
  await api('PUT', `/api/giras/${d}`, ADMIN, { entidade: 'Caboclo', orixa: 'Oxóssi', limpeza: 3, presenca: { [ps[0].id]: 'a' } });
  const sorteada = (await api('POST', `/api/giras/${d}`, ADMIN, { acao: 'sortear' })).json.gira;
  await api('PUT', `/api/giras/${ocupada}`, ADMIN, { entidade: 'Baiano' });
  assert.equal((await api('POST', `/api/giras/${d}`, USER, { acao: 'mudarData', para: nova })).status, 403);
  assert.equal((await api('POST', `/api/giras/${d}`, ADMIN, { acao: 'mudarData', para: '2029-02-30' })).status, 400);
  assert.equal((await api('POST', `/api/giras/${d}`, ADMIN, { acao: 'mudarData', para: ocupada })).status, 409);
  assert.equal((await api('POST', '/api/giras/2029-07-25', ADMIN, { acao: 'mudarData', para: nova })).status, 404);
  const r = (await api('POST', `/api/giras/${d}`, ADMIN, { acao: 'mudarData', para: nova })).json;
  assert.equal(r.gira.data, nova);
  assert.equal(r.gira.entidade, 'Caboclo');
  assert.equal(r.gira.orixa, 'Oxóssi');
  assert.equal(r.gira.limpeza, 3);
  assert.equal(r.gira.presenca[ps[0].id], 'a');
  assert.deepEqual(r.gira.pares, sorteada.pares);
  assert.equal((await api('GET', `/api/giras/${d}`, ADMIN)).json.entidade, '', 'a data antiga ficou vazia');
  await api('DELETE', `/api/giras/${nova}`, ADMIN);
  await api('DELETE', `/api/giras/${ocupada}`, ADMIN);
});

caso(44, 'mudar a data: gira encerrada não muda', async () => {
  const d = '2029-08-01';
  await api('PUT', `/api/giras/${d}`, ADMIN, { atendimentos: { preferencial: 1, normal: 2, passe: 3 }, encerrada: true });
  assert.equal((await api('POST', `/api/giras/${d}`, ADMIN, { acao: 'mudarData', para: '2029-08-08' })).status, 409);
  await api('DELETE', `/api/giras/${d}`, ADMIN);
});

caso(52, 'a própria pessoa escolhe a entidade que vai atender em gira com mais de uma linha', async () => {
  const d = '2099-02-04';
  const anaId = (await api('GET', '/api/pessoas', ADMIN)).json.find((p) => p.nome === 'Ana').id;
  const ana = (await tokenCorrente('Ana'));
  const escolher = (linha) => api('POST', '/api/giras/' + d, ana, { acao: 'minhaEntidade', linha });
  assert.equal((await escolher('exu')).status, 404, 'gira ainda não criada');
  await api('PUT', '/api/giras/' + d, ADMIN, { entidade: 'Exus & Pombagira' });
  const r = await escolher('exu');
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.gira.atende[anaId], 'exu');
  assert.equal((await escolher('caboclo')).status, 400, 'fora das linhas desta gira');
  assert.equal((await escolher('')).json.gira.atende[anaId], undefined, 'pode tirar a escolha');
  await api('PUT', '/api/giras/' + d, ADMIN, { entidade: 'Caboclo' });
  assert.equal((await escolher('exu')).status, 400, 'gira de uma linha só não tem escolha');
  // Nome alternativo com linhas marcadas (Admin root → Entidades das giras): vale só o que foi marcado.
  const antes = (await api('GET', '/api/giras?lista=entidades', ADMIN)).json;
  await api('POST', '/api/giras', ADMIN, { acao: 'entidadesApelidos', apelidos: [...antes, { nome: 'Girão de Esquerda', linha: 'exus-pombagira', atende: ['exu', 'exu-mirim'] }] });
  await api('PUT', '/api/giras/' + d, ADMIN, { entidade: 'Exus & Pombagira', entidadeNome: 'Girão de Esquerda' });
  const mirim = await escolher('exu-mirim');
  assert.equal(mirim.status, 200, JSON.stringify(mirim.json));
  assert.equal(mirim.json.gira.atende[anaId], 'exu-mirim');
  assert.equal((await escolher('pomba-gira')).status, 400, 'não marcada no nome alternativo');
  // Entidade nova (sem linha): a gira guarda o próprio nome e a corrente escolhe entre as marcadas.
  await api('POST', '/api/giras', ADMIN, { acao: 'entidadesApelidos', apelidos: [...antes, { nome: 'Gira da Casa', atende: ['preto-velho', 'baiano'] }] });
  const g = await api('PUT', '/api/giras/' + d, ADMIN, { entidade: 'Gira da Casa', entidadeNome: '' });
  assert.equal(g.status, 200, JSON.stringify(g.json));
  const baiano = await escolher('baiano');
  assert.equal(baiano.status, 200, JSON.stringify(baiano.json));
  assert.equal(baiano.json.gira.atende[anaId], 'baiano');
  assert.equal((await escolher('exu')).status, 400, 'não marcada na entidade nova');
  const sorteio = await api('POST', '/api/giras/' + d, ADMIN, { acao: 'sortear' });
  assert.ok(sorteio.status < 500, JSON.stringify(sorteio.json));
  await api('POST', '/api/giras', ADMIN, { acao: 'entidadesApelidos', apelidos: antes });
  await api('DELETE', '/api/giras/' + d, ADMIN);
});

caso(53, 'acesso da corrente declara a própria ausência (Pendente → Ausente) até a véspera', async () => {
  const d = '2099-01-07';
  const ausencia = (tok, data = d) => api('POST', '/api/giras/' + data, tok, { acao: 'ausencia' });
  const ana = (await tokenCorrente('Ana'));
  assert.equal((await ausencia(ana)).status, 404, 'gira ainda não criada');
  await api('PUT', '/api/giras/' + d, ADMIN, { entidade: 'Caboclo' });
  // Quem tem perfil e é da corrente (Zé) também declara a própria; o root sem pessoa ligada, não.
  assert.equal((await ausencia(ADMIN)).status, 403, 'só quem é da corrente');
  const r = await ausencia(ana);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.gira.presenca[RESP()], 'a');
  assert.equal((await ausencia(ana)).status, 400, 'já está ausente: só a Michelle muda');
  // Outras presenças não mudam.
  assert.equal(Object.keys(r.json.gira.presenca).length, 1);
  // Depois que o admin marcou a presença (qualquer status), só o admin muda.
  const ps = (await api('GET', '/api/pessoas', ADMIN)).json;
  const outra = ps.find((p) => p.id !== RESP() && p.funcao !== 'curimba' && p.nome === 'Bruno');
  const bruno = (await tokenCorrente('Bruno'));
  await api('PUT', '/api/giras/' + d, ADMIN, { presenca: { [RESP()]: 'a', [outra.id]: 'p' } });
  const bloq = await ausencia(bruno);
  assert.equal(bloq.status, 400, 'admin já marcou');
  assert.match(bloq.json.erro, /já foi definida/);
  // No dia (ou depois) não pode mais.
  const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  await api('PUT', '/api/giras/' + hoje, ADMIN, { entidade: 'Baiano' });
  const noDia = await ausencia(ana, hoje);
  assert.equal(noDia.status, 400);
  assert.match(noDia.json.erro, /dia anterior/);
  for (const x of [d, hoje]) await api('DELETE', '/api/giras/' + x, ADMIN);
});

caso(60, 'escala: o sorteio só aparece para todos depois de publicado', async () => {
  const d = '2099-02-04';
  await api('PUT', '/api/giras/' + d, ADMIN, { entidade: 'Caboclo' });
  const s = await api('POST', `/api/giras/${d}`, ADMIN, { acao: 'sortear' });
  assert.equal(s.status, 200, JSON.stringify(s.json));
  const adm = (await api('GET', '/api/giras/' + d, ADMIN)).json;
  assert.equal(adm.publicada, false);
  assert.ok(adm.pares.length > 0, 'admin vê o sorteio');
  const ana = await entrarComSenha('Ana');
  for (const t of [USER, ana]) {
    assert.deepEqual((await api('GET', '/api/giras/' + d, t)).json.pares, [], 'antes de publicar, ninguém mais vê');
    assert.deepEqual((await api('GET', '/api/giras', t)).json.find((g) => g.data === d).pares, []);
  }
  assert.equal((await api('POST', '/api/giras/' + d, USER, { acao: 'publicar' })).status, 403);
  const pub = await api('POST', '/api/giras/' + d, ADMIN, { acao: 'publicar' });
  assert.equal(pub.json.gira.publicada, true);
  assert.equal((await api('GET', '/api/giras/' + d, ana)).json.pares.length, adm.pares.length);
  await api('POST', '/api/giras/' + d, ADMIN, { acao: 'publicar', publicada: false });
  assert.deepEqual((await api('GET', '/api/giras/' + d, ana)).json.pares, []);
  await api('DELETE', '/api/giras/' + d, ADMIN);
});

caso(61, 'evento na gira: remove limpeza e escala, e bloqueia operações de escala', async () => {
  const d = '2099-02-11';
  const pessoas = (await api('GET', '/api/pessoas', ADMIN)).json;
  const id = (nome) => pessoas.find((p) => p.nome === nome).id;
  const pares = [{ m: id('Ana'), c: id('Elisa') }];
  const passes = [{ m: id('Ana'), c: id('Helena') }];

  const criada = await api('PUT', `/api/giras/${d}`, ADMIN, {
    entidade: 'Caboclo', limpeza: 3, pares, passes,
  });
  assert.equal(criada.status, 200, JSON.stringify(criada.json));
  assert.equal((await api('POST', `/api/giras/${d}`, ADMIN, { acao: 'publicar' })).status, 200);
  // Com a escala publicada, não vira evento; ocultando a escala, pode.
  assert.equal((await api('PUT', `/api/giras/${d}`, ADMIN, { evento: true, entidade: 'Festa' })).status, 409);
  assert.equal((await api('POST', `/api/giras/${d}`, ADMIN, { acao: 'publicar', publicada: false })).status, 200);

  const evento = await api('PUT', `/api/giras/${d}`, ADMIN, { evento: true, entidade: 'Festa' });
  assert.equal(evento.status, 200, JSON.stringify(evento.json));
  assert.equal(evento.json.evento, true);
  assert.equal(evento.json.entidade, 'Festa', 'o checkbox pode salvar junto com outro campo pendente');
  assert.equal(evento.json.limpeza, null, 'evento não mantém turma da limpeza');
  assert.deepEqual(evento.json.pares, [], 'evento não mantém escala');
  assert.deepEqual(evento.json.passes, [], 'evento não mantém passes');
  assert.equal(evento.json.publicada, false, 'a escala deixa de ser publicada');
  assert.equal((await api('PUT', `/api/giras/${d}`, ADMIN, { participantes: 12.5 })).status, 400, 'participantes devem ser inteiros');
  const comParticipantes = await api('PUT', `/api/giras/${d}`, ADMIN, { participantes: 27 });
  assert.equal(comParticipantes.status, 200, JSON.stringify(comParticipantes.json));
  assert.equal(comParticipantes.json.participantes, 27);
  assert.deepEqual((await api('GET', `/api/giras/${d}`, USER)).json.pares, []);
  assert.deepEqual((await api('GET', `/api/giras/${d}`, USER)).json.passes, []);

  assert.equal((await api('POST', `/api/giras/${d}`, ADMIN, { acao: 'sortear' })).status, 409);
  assert.equal((await api('POST', `/api/giras/${d}`, ADMIN, { acao: 'remanejar' })).status, 409);
  assert.equal((await api('POST', `/api/giras/${d}`, ADMIN, { acao: 'publicar' })).status, 409);
  assert.equal((await api('POST', `/api/giras/${d}`, ADMIN, { acao: 'cancelarSorteio' })).status, 409);
  assert.equal((await api('PUT', `/api/giras/${d}`, ADMIN, { pares })).status, 409);
  assert.equal((await api('PUT', `/api/giras/${d}`, ADMIN, { limpeza: 4 })).status, 409);

  const normal = await api('PUT', `/api/giras/${d}`, ADMIN, { evento: false });
  assert.equal(normal.status, 200, JSON.stringify(normal.json));
  assert.equal(normal.json.evento, false);
  assert.equal(normal.json.limpeza, null, 'desmarcar evento não restaura turma removida');
  assert.deepEqual(normal.json.pares, [], 'desmarcar evento não restaura escala removida');
  assert.deepEqual(normal.json.passes, []);
  assert.deepEqual((await api('GET', `/api/giras/${d}`, USER)).json.pares, [], 'a escala segue privada até ser publicada de novo');

  await api('PUT', `/api/giras/${d}`, ADMIN, { evento: true });
  await api('PUT', `/api/giras/${d}`, ADMIN, { presenca: Object.fromEntries(pessoas.map((p) => [p.id, 'p'])) });
  assert.equal((await api('POST', `/api/giras/${d}`, ADMIN, { acao: 'encerrar' })).status, 400, 'evento exige informar o total de participantes');
  const encerrado = await api('POST', `/api/giras/${d}`, ADMIN, { acao: 'encerrar', participantes: 31 });
  assert.equal(encerrado.status, 200, JSON.stringify(encerrado.json));
  assert.equal(encerrado.json.gira.participantes, 31);
  await api('DELETE', `/api/giras/${d}`, ADMIN);
});

caso(63, 'ausência antecipada: data futura ainda sem gira; ao criar a gira, a pessoa já entra Ausente', async () => {
  const d = '2031-02-05';
  const p = (await api('GET', '/api/pessoas', ADMIN)).json[0];
  assert.equal((await api('POST', '/api/giras', USER, { acao: 'ausenciaPrevia', data: d, pessoaId: p.id })).status, 403);
  assert.equal((await api('POST', '/api/giras', ADMIN, { acao: 'ausenciaPrevia', data: '2020-01-01', pessoaId: p.id })).status, 400, 'data passada não');
  let r = (await api('POST', '/api/giras', ADMIN, { acao: 'ausenciaPrevia', data: d, pessoaId: p.id })).json;
  assert.ok(r.some((x) => x.data === d && x.pessoaId === p.id));
  const g = (await api('PUT', '/api/giras/' + d, ADMIN, { entidade: '' })).json;
  assert.equal(g.presenca[p.id], 'a', 'entra Ausente ao criar a gira');
  r = (await api('GET', '/api/giras?lista=ausencias', ADMIN)).json;
  assert.ok(!r.some((x) => x.data === d), 'as antecipadas da data saem');
  assert.equal((await api('POST', '/api/giras', ADMIN, { acao: 'ausenciaPrevia', data: d, pessoaId: p.id })).status, 409, 'com gira, marca na Presença');
  await api('DELETE', '/api/giras/' + d, ADMIN);
});

caso(65, 'recado do admin: até 5 linhas, só quem edita a gira e todos leem', async () => {
  const d = '2031-02-05';
  assert.equal((await api('POST', '/api/giras/' + d, ADMIN, { acao: 'recado', recado: 'Oi' })).status, 404, 'sem gira');
  await api('PUT', '/api/giras/' + d, ADMIN, { entidade: 'Caboclo' });
  assert.equal((await api('POST', '/api/giras/' + d, USER, { acao: 'recado', recado: 'Oi' })).status, 403);
  assert.equal((await api('POST', '/api/giras/' + d, ADMIN, { acao: 'recado', recado: 'a\nb\nc\nd\ne\nf' })).status, 400, '6 linhas');
  assert.equal((await api('POST', '/api/giras/' + d, ADMIN, { acao: 'recado', recado: 'x'.repeat(301) })).status, 400);
  const r = (await api('POST', '/api/giras/' + d, ADMIN, { acao: 'recado', recado: '  Levar vela \n\nAxé\n' })).json;
  assert.equal(r.gira.recado, 'Levar vela\n\nAxé');
  assert.equal((await api('GET', '/api/giras/' + d, USER)).json.recado, 'Levar vela\n\nAxé');
  // outros campos não apagam o recado e, na gira encerrada, ele não muda
  assert.equal((await api('PUT', '/api/giras/' + d, ADMIN, { entidade: 'Exu' })).json.recado, 'Levar vela\n\nAxé');
  await api('PUT', '/api/giras/2031-02-12', ADMIN, { entidade: 'Exu', atendimentos: { preferencial: 0, normal: 0, passe: 0 }, encerrada: true });
  assert.equal((await api('POST', '/api/giras/2031-02-12', ADMIN, { acao: 'recado', recado: 'Oi' })).status, 409);
});

caso(66, 'trava da escala: só quem edita liga; com ela não dá para remanejar; cancelar o sorteio tira a trava', async () => {
  const d = '2031-03-05';
  await api('PUT', '/api/giras/' + d, ADMIN, { entidade: 'Caboclo' });
  const s = await api('POST', `/api/giras/${d}`, ADMIN, { acao: 'sortear' });
  assert.equal(s.status, 200, JSON.stringify(s.json));
  assert.equal((await api('POST', '/api/giras/' + d, USER, { acao: 'travar', travada: true })).status, 403);
  assert.equal((await api('POST', '/api/giras/' + d, ADMIN, { acao: 'travar', travada: 'sim' })).status, 400);
  const r = (await api('POST', '/api/giras/' + d, ADMIN, { acao: 'travar', travada: true })).json;
  assert.equal(r.gira.travada, true);
  assert.equal((await api('POST', `/api/giras/${d}`, ADMIN, { acao: 'remanejar' })).status, 409);
  assert.equal((await api('POST', '/api/giras/' + d, ADMIN, { acao: 'cancelarSorteio' })).json.gira.travada, false);
  await api('DELETE', '/api/giras/' + d, ADMIN);
});

caso(79, 'orações: some em até 4 dias ou na sexta seguinte ao dia em que foi pedida (horário de Brasília)', async () => {
  const exp = (iso) => sql(`select to_char(oracao_expira('${iso}'::timestamptz) at time zone 'America/Sao_Paulo', 'YYYY-MM-DD HH24:MI')`);
  assert.equal(exp('2026-11-16 12:00-03'), '2026-11-20 00:00', 'segunda: vai até a 0h de sexta (antes dos 4 dias)');
  assert.equal(exp('2026-11-19 12:00-03'), '2026-11-20 00:00', 'quinta: some na sexta');
  assert.equal(exp('2026-11-20 10:00-03'), '2026-11-24 10:00', 'pedida na sexta: passa por aquela sexta e vale 4 dias');
  assert.equal(exp('2026-11-21 09:00-03'), '2026-11-25 09:00', 'sábado: 4 dias');
});

caso(113, 'v173: dia da semana das giras — só o root marca; vem na config e o Salvar do root não apaga', async () => {
  const inicio = async (tok) => (await api('GET', '/api/auth/inicio', tok)).json.config;
  assert.equal((await inicio(ADMIN)).diaGira, '3', 'começa na quarta');
  assert.equal((await api('POST', '/api/giras', USER, { acao: 'diaGira', dia: 6 })).status, 403);
  assert.equal((await api('POST', '/api/giras', ADMIN, { acao: 'diaGira', dia: 7 })).status, 400);
  assert.equal((await api('POST', '/api/giras', ADMIN, { acao: 'diaGira', dia: 'x' })).status, 400);
  const r = await api('POST', '/api/giras', ADMIN, { acao: 'diaGira', dia: 6 });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.diaGira, '6');
  assert.equal((await inicio(USER)).diaGira, '6', 'a corrente recebe na abertura');
  // As Configurações da casa (root) regravam o JSON inteiro: o dia da gira fica à parte e continua.
  await api('POST', '/api/usuarios', ADMIN, { acao: 'config', config: { responsavel: 'Michelle' } });
  assert.equal((await inicio(ADMIN)).diaGira, '6');
  await api('POST', '/api/giras', ADMIN, { acao: 'diaGira', dia: 3 });
});

caso(116, 'v175: recado para a corrente — um só para todos os dias, vem na config; quem edita a Gira escreve', async () => {
  const config = async (tok) => (await api('GET', '/api/auth/inicio', tok)).json.config;
  assert.equal((await api('POST', '/api/giras', USER, { acao: 'recadoCorrente', recado: 'x' })).status, 403);
  assert.equal((await api('POST', '/api/giras', ADMIN, { acao: 'recadoCorrente', recado: '1\n2\n3\n4\n5\n6' })).status, 400, 'até 5 linhas');
  assert.equal((await api('POST', '/api/giras', ADMIN, { acao: 'recadoCorrente', recado: 'x'.repeat(301) })).status, 400, 'até 300 letras');
  const r = await api('POST', '/api/giras', ADMIN, { acao: 'recadoCorrente', recado: '  Venham de branco.  \n Tragam uma vela. ' });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.recado, 'Venham de branco.\nTragam uma vela.');
  assert.equal((await config(USER)).recado, 'Venham de branco.\nTragam uma vela.', 'a corrente recebe na abertura');
  // As Configurações da casa (root) regravam o JSON inteiro: o recado fica à parte e continua.
  await api('POST', '/api/usuarios', ADMIN, { acao: 'config', config: { responsavel: 'Michelle' } });
  assert.equal((await config(ADMIN)).recado, 'Venham de branco.\nTragam uma vela.');
  assert.equal((await api('POST', '/api/giras', ADMIN, { acao: 'recadoCorrente', recado: '' })).json.recado, '', 'em branco tira');
});

caso(122, 'v190: Tarefas da corrente — lista fixa em blocos, o feito é por gira; o responsável marca a própria, o admin cadastra e ordena', async () => {
  const d = '2031-05-10', outra = '2031-05-17', nova = '2031-05-24';
  const tf = (tok, b, data = d) => api('POST', '/api/giras', tok, { acao: 'tarefas', data, ...b });
  const ler = (tok, data = d) => api('GET', '/api/giras?lista=tarefas&data=' + data, tok);
  await api('POST', '/api/pessoas', ADMIN, { nome: 'Faz A Vela', funcao: 'cambone' });
  await api('POST', '/api/pessoas', ADMIN, { nome: 'Outro Da Corrente', funcao: 'medium' });
  const faz = (await api('GET', '/api/pessoas', ADMIN)).json.find((x) => x.nome === 'Faz A Vela');
  const FAZ = await tokenCorrente('Faz A Vela');
  const OUTRO = await tokenCorrente('Outro Da Corrente');
  try {
    // A lista da casa já vem cadastrada pela migração.
    let r = await ler(FAZ);
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.deepEqual(r.json.slice(0, 2).map((g) => g.nome), ['Pré Gira', 'Pós Gira']);
    assert.equal(r.json[0].tarefas[0].descricao, 'Velas Congá');
    assert.equal((await ler(FAZ, '2031-02-30')).status, 400);
    // Só quem edita a Gira cadastra.
    assert.equal((await tf(FAZ, { op: 'grupo', nome: 'Teste' })).status, 403);
    assert.equal((await tf(ADMIN, { op: 'grupo', nome: '' })).status, 400);
    r = await tf(ADMIN, { op: 'grupo', nome: '  Bloco   de teste ' });
    const g = r.json.find((x) => x.nome === 'Bloco de teste');
    assert.ok(g, 'nome limpo');
    assert.equal(r.json[r.json.length - 1].id, g.id, 'bloco novo vai para o fim');
    r = await tf(ADMIN, { op: 'tarefa', grupoId: g.id, descricao: 'Acender vela', responsavelId: faz.id });
    r = await tf(ADMIN, { op: 'tarefa', grupoId: g.id, descricao: 'Varrer' });
    let tarefas = r.json.find((x) => x.id === g.id).tarefas;
    assert.deepEqual(tarefas.map((t) => [t.descricao, t.responsavel, t.feito]), [['Acender vela', 'Faz A Vela', false], ['Varrer', null, false]]);
    const [vela, varrer] = tarefas;
    // Ordenar: Varrer sobe; o bloco sobe.
    r = await tf(ADMIN, { op: 'mover', id: varrer.id, delta: -1 });
    assert.deepEqual(r.json.find((x) => x.id === g.id).tarefas.map((t) => t.descricao), ['Varrer', 'Acender vela']);
    assert.equal((await tf(ADMIN, { op: 'mover', id: varrer.id, delta: 2 })).status, 400);
    const pos = (lista) => lista.findIndex((x) => x.id === g.id);
    const antes = pos(r.json);
    r = await tf(ADMIN, { op: 'grupoMover', id: g.id, delta: -1 });
    assert.equal(pos(r.json), antes - 1);
    // Marcar: só com a gira criada; só o responsável (ou o admin).
    assert.equal((await tf(FAZ, { op: 'marcar', id: vela.id, feito: true })).status, 404, 'gira ainda não criada');
    await api('PUT', `/api/giras/${d}`, ADMIN, { entidade: 'Caboclo' });
    await api('PUT', `/api/giras/${outra}`, ADMIN, { entidade: 'Baiano' });
    assert.equal((await tf(OUTRO, { op: 'marcar', id: vela.id, feito: true })).status, 403, 'não é o responsável');
    assert.equal((await tf(FAZ, { op: 'marcar', id: varrer.id, feito: true })).status, 403, 'tarefa sem responsável: só o admin');
    assert.equal((await tf(FAZ, { op: 'marcar', id: vela.id, feito: 'sim' })).status, 400);
    r = await tf(FAZ, { op: 'marcar', id: vela.id, feito: true });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.deepEqual(['feito', 'por'].map((k) => r.json.find((x) => x.id === g.id).tarefas.find((t) => t.id === vela.id)[k]), [true, 'Faz A Vela']);
    r = await tf(ADMIN, { op: 'marcar', id: varrer.id, feito: true });
    assert.equal(r.json.find((x) => x.id === g.id).tarefas.find((t) => t.id === varrer.id).feito, true);
    // A outra gira começa por fazer.
    assert.ok((await ler(OUTRO, outra)).json.find((x) => x.id === g.id).tarefas.every((t) => !t.feito));
    r = await tf(ADMIN, { op: 'marcar', id: varrer.id, feito: false });
    assert.equal(r.json.find((x) => x.id === g.id).tarefas.find((t) => t.id === varrer.id).feito, false);
    // Mudar a data da gira leva o feito junto.
    await api('POST', `/api/giras/${d}`, ADMIN, { acao: 'mudarData', para: nova });
    assert.equal((await ler(FAZ, nova)).json.find((x) => x.id === g.id).tarefas.find((t) => t.id === vela.id).feito, true);
    // Editar: trocar de bloco vai para o fim do outro; tirar o responsável.
    const pre = r.json.find((x) => x.nome === 'Pré Gira');
    r = await tf(ADMIN, { op: 'tarefa', id: vela.id, grupoId: pre.id, descricao: 'Acender a vela', responsavelId: '' }, nova);
    const noPre = r.json.find((x) => x.id === pre.id).tarefas;
    assert.deepEqual([noPre[noPre.length - 1].descricao, noPre[noPre.length - 1].responsavel], ['Acender a vela', null]);
    r = await tf(ADMIN, { op: 'tarefaExcluir', id: vela.id }, nova);
    assert.ok(!r.json.some((x) => x.tarefas.some((t) => t.id === vela.id)));
    r = await tf(ADMIN, { op: 'grupoExcluir', id: g.id }, nova);
    assert.ok(!r.json.some((x) => x.id === g.id), 'o bloco sai com as tarefas');
    assert.equal(sql(`select count(*) from tarefas where id = '${varrer.id}'`), '0');
  } finally {
    for (const x of [d, outra, nova]) await api('DELETE', `/api/giras/${x}`, ADMIN);
    for (const n of ['Faz A Vela', 'Outro Da Corrente']) {
      const p = (await api('GET', '/api/pessoas', ADMIN)).json.find((x) => x.nome === n);
      if (p) await api('DELETE', '/api/pessoas/' + p.id, ADMIN);
    }
  }
});
