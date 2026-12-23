// Testes de integração da API: oferendas, itens, doações e oferenda por pessoa.
// Roda pelo test/api.test.js (ordem e banco compartilhados): veja test/api/contexto.js.

import { caso, assert, sql, api, ADMIN, USER, RESP, tokenCorrente, compromissosDe } from './contexto.js';

caso(20, 'perfil admin oferendas: administra as oferendas e as ervas (sub-aba), e mais nada', async () => {
  const novo = async (email, papel) => {
    await api('POST', '/api/pessoas', ADMIN, { nome: 'Pessoa ' + papel, funcao: 'senha' });
    const pe = (await api('GET', '/api/pessoas', ADMIN)).json.find((p) => p.nome === 'Pessoa ' + papel);
    assert.equal((await api('POST', '/api/usuarios', ADMIN, { pessoaId: pe.id, email, senha: 'senha-forte-9', papel })).status, 200);
    return (await api('POST', '/api/auth/entrar', null, { email, senha: 'senha-forte-9' })).json.token;
  };
  const of = await novo('of@corrente.org', 'admin_oferendas');
  assert.equal((await api('POST', '/api/oferendas', of, { acao: 'salvar', responsavelId: RESP(), titulo: 'Teste', data: '2027-01-01' })).status, 200);
  assert.equal((await api('POST', '/api/ervas', of, { acao: 'config', frete: '0' })).status, 200, 'administra as ervas');
  assert.equal((await api('POST', '/api/ervas', USER, { acao: 'config', frete: '0' })).status, 403);
  // Fora disso, é como usuário: não edita a escala nem os usuários.
  for (const t of [of]) {
    assert.equal((await api('POST', '/api/giras/2027-01-02', t, { acao: 'sortear' })).status, 403);
    assert.equal((await api('GET', '/api/usuarios', t)).status, 403);
    assert.equal((await api('GET', '/api/giras', t)).status, 200);
  }
  assert.equal((await api('POST', '/api/usuarios', ADMIN, { nome: 'X', email: 'x@corrente.org', senha: 'senha-forte-9', papel: 'chefe' })).status, 400);
  const lista = (await api('GET', '/api/oferendas', ADMIN)).json.oferendas;
  for (const o of lista.filter((x) => x.titulo === 'Teste')) await api('POST', '/api/oferendas', ADMIN, { acao: 'excluir', id: o.id });
});

caso(21, 'oferendas: Detalhes da sub-aba — só o admin escreve, todos leem', async () => {
  const of = (tok, b) => api('POST', '/api/oferendas', tok, { acao: 'abaDetalhes', ...b });
  const abas = (await api('GET', '/api/oferendas', ADMIN)).json.abas;
  const gerais = abas.find((a) => a.nome === 'Gerais');
  assert.equal(gerais.detalhes, '');
  assert.equal((await of(USER, { id: gerais.id, detalhes: 'Oi' })).status, 403);
  assert.equal((await of(ADMIN, { id: gerais.id, detalhes: Array(11).fill('linha').join('\n') })).status, 400, 'mais de 10 linhas');
  assert.equal((await of(ADMIN, { id: gerais.id })).status, 400);
  const r = await of(ADMIN, { id: gerais.id, detalhes: '\nRoupa branca.  \r\nChegar 19h\n' });
  assert.equal(r.status, 200);
  assert.equal(r.json.abas.find((a) => a.id === gerais.id).detalhes, 'Roupa branca.\nChegar 19h');
  assert.equal((await api('GET', '/api/oferendas', USER)).json.abas.find((a) => a.id === gerais.id).detalhes, 'Roupa branca.\nChegar 19h');
  assert.equal((await of(ADMIN, { id: gerais.id, detalhes: '' })).json.abas.find((a) => a.id === gerais.id).detalhes, '');
});

caso(34, 'oferendas: admin cria itens, todos doam até o limite, admin marca entregue', async () => {
  const of = (b, tok = ADMIN) => api('POST', '/api/oferendas', tok, b);
  assert.equal((await of({ acao: 'salvar', responsavelId: RESP(), titulo: 'X', data: '2026-11-07' }, USER)).status, 403);
  let r = (await of({ acao: 'salvar', responsavelId: RESP(), titulo: 'Oferenda de Iemanjá', data: '2026-12-08' })).json;
  const o = r.oferendas.find((x) => x.titulo === 'Oferenda de Iemanjá');
  assert.equal(o.responsavel, 'Ana', 'responsável é uma pessoa da corrente');
  assert.equal((await of({ acao: 'salvar', titulo: 'Sem responsável', data: '2026-12-08' })).status, 400);
  r = (await of({ acao: 'item', oferendaId: o.id, nome: 'Rosas brancas', quantidade: 10, entrega: '' })).json;
  r = (await of({ acao: 'item', oferendaId: o.id, nome: 'Velas', quantidade: 3, entrega: '2026-12-06' })).json;
  const [rosas, velas] = r.oferendas.find((x) => x.id === o.id).itens;
  assert.equal(rosas.entrega, null, 'sem data = no dia do evento');
  assert.equal(velas.entrega, '2026-12-06');
  const ana = (await tokenCorrente('Ana'));
  // Nova oferenda começa "aguardando publicação": a corrente não vê nem doa.
  assert.equal(r.oferendas.find((x) => x.id === o.id).status, 'aguardando');
  assert.ok(!(await api('GET', '/api/oferendas', ana)).json.oferendas.some((x) => x.id === o.id));
  assert.match((await of({ acao: 'doar', itemId: velas.id, quantidade: 1 }, ana)).json.erro, /não está aberta/);
  assert.equal((await of({ acao: 'status', id: o.id, status: 'publicado' }, USER)).status, 403);
  assert.equal((await of({ acao: 'status', id: o.id, status: 'xyz' })).status, 400);
  await of({ acao: 'status', id: o.id, status: 'encerrado' });
  assert.ok(!(await api('GET', '/api/oferendas', ana)).json.oferendas.some((x) => x.id === o.id), 'encerrada não aparece para a corrente');
  // Bloqueada: a corrente vê a oferenda, mas sem os itens, e não doa.
  await of({ acao: 'status', id: o.id, status: 'rascunho' });
  const bloq = (await api('GET', '/api/oferendas', ana)).json.oferendas.find((x) => x.id === o.id);
  assert.deepEqual([bloq.status, bloq.itens.length], ['rascunho', 0]);
  assert.match((await of({ acao: 'doar', itemId: velas.id, quantidade: 1 }, ana)).json.erro, /não está aberta/);
  await of({ acao: 'status', id: o.id, status: 'publicado' });
  assert.ok((await api('GET', '/api/oferendas', ana)).json.oferendas.some((x) => x.id === o.id), 'publicada aparece');
  assert.equal((await api('GET', '/api/oferendas', ADMIN)).json.oferendas.find((x) => x.id === o.id).publicada, true, 'fica marcada como publicada');
  assert.equal((await of({ acao: 'doar', itemId: velas.id, quantidade: 2 }, ana)).status, 200);
  const passou = await of({ acao: 'doar', itemId: velas.id, quantidade: 2 }, USER);
  assert.equal(passou.status, 400);
  assert.match(passou.json.erro, /Só faltam 1/);
  r = (await of({ acao: 'doar', itemId: velas.id, quantidade: 1 }, USER)).json;
  const v = r.oferendas.find((x) => x.id === o.id).itens.find((i) => i.id === velas.id);
  assert.deepEqual(v.doacoes.map((d) => [d.nome, d.quantidade]), [['Ana', 2], ['José Carlos', 1]]);
  assert.match((await of({ acao: 'doar', itemId: velas.id, quantidade: 1 }, ADMIN)).json.erro, /completo/);
  // Quem já doou pode diminuir; o admin não pode baixar a quantidade abaixo do prometido.
  assert.equal((await of({ acao: 'doar', itemId: velas.id, quantidade: 1 }, ana)).status, 200);
  assert.equal((await of({ acao: 'item', id: velas.id, nome: 'Velas', quantidade: 1, entrega: '2026-12-06' })).status, 400);
  r = (await of({ acao: 'entregue', id: velas.id, entregue: true })).json;
  assert.equal(r.oferendas.find((x) => x.id === o.id).itens.find((i) => i.id === velas.id).entregue, true);
  assert.match((await of({ acao: 'doar', itemId: velas.id, quantidade: 0 }, ana)).json.erro, /entregue/);
  assert.equal((await of({ acao: 'entregue', id: velas.id, entregue: true }, USER)).status, 403);
  // Admin registra, muda e exclui a doação de alguém da corrente (mesmo com o item entregue).
  const bruno = (await api('GET', '/api/pessoas', ADMIN)).json.find((p) => p.nome === 'Bruno');
  assert.equal((await of({ acao: 'doarPor', itemId: rosas.id, pessoaId: bruno.id, quantidade: 4 }, USER)).status, 403);
  r = (await of({ acao: 'doarPor', itemId: rosas.id, pessoaId: bruno.id, quantidade: 4 })).json;
  let dr = r.oferendas.find((x) => x.id === o.id).itens.find((i) => i.id === rosas.id).doacoes;
  assert.deepEqual(dr.map((d) => [d.nome, d.quantidade, d.chave]), [['Bruno', 4, 'p:' + bruno.id]]);
  assert.match((await of({ acao: 'doarPor', itemId: rosas.id, pessoaId: bruno.id, quantidade: 11 })).json.erro, /Só faltam 10/);
  r = (await of({ acao: 'doarPor', itemId: rosas.id, chave: 'p:' + bruno.id, quantidade: 6 })).json;
  dr = r.oferendas.find((x) => x.id === o.id).itens.find((i) => i.id === rosas.id).doacoes;
  assert.equal(dr[0].quantidade, 6);
  r = (await of({ acao: 'doarPor', itemId: velas.id, chave: 'p:' + (await api('GET', '/api/pessoas', ADMIN)).json.find((p) => p.nome === 'Ana').id, quantidade: 0 })).json;
  assert.ok(!r.oferendas.find((x) => x.id === o.id).itens.find((i) => i.id === velas.id).doacoes.some((d) => d.nome === 'Ana'), 'admin exclui mesmo com o item entregue');
  r = (await of({ acao: 'excluir', id: o.id })).json;
  assert.ok(!r.oferendas.some((x) => x.id === o.id));
});

caso(37, 'oferendas: duas pessoas doando o último ao mesmo tempo, só uma consegue', async () => {
  const of = (b, tok = ADMIN) => api('POST', '/api/oferendas', tok, b);
  let r = (await of({ acao: 'salvar', responsavelId: RESP(), titulo: 'Corrida', data: '2027-03-01' })).json;
  const o = r.oferendas.find((x) => x.titulo === 'Corrida');
  await of({ acao: 'status', id: o.id, status: 'publicado' });
  r = (await of({ acao: 'item', oferendaId: o.id, nome: 'Vela', quantidade: 1, entrega: '' })).json;
  const item = r.oferendas.find((x) => x.id === o.id).itens[0];
  const toks = [];
  for (const n of ['Ana', 'Bruno', 'Carla', 'Diego']) toks.push(await tokenCorrente(n));
  const res = await Promise.all(toks.map((t) => of({ acao: 'doar', itemId: item.id, quantidade: 1 }, t)));
  assert.equal(res.filter((x) => x.status === 200).length, 1, 'só uma doação passa');
  for (const x of res.filter((y) => y.status !== 200)) assert.match(x.json.erro, /completo|Só faltam/);
  const fim = (await api('GET', '/api/oferendas', ADMIN)).json.oferendas.find((x) => x.id === o.id).itens[0];
  assert.equal(fim.doacoes.reduce((a, d) => a + d.quantidade, 0), 1, 'nunca passa da quantidade pedida');
  await of({ acao: 'excluir', id: o.id });
});

caso(40, 'oferendas: uma linha para cada médium, admin marca a situação', async () => {
  const ps0 = (await api('GET', '/api/pessoas', ADMIN)).json;
  const ps = Array.isArray(ps0) ? ps0 : ps0.pessoas;
  const mediuns = ps;   // todos os cadastrados
  assert.ok(mediuns.length >= 1);
  const r = (await api('POST', '/api/oferendas', ADMIN, { acao: 'salvar', responsavelId: RESP(), titulo: 'Por médium', data: '2029-03-03', porMedium: true })).json;
  const of = r.oferendas.find((o) => o.titulo === 'Por médium');
  assert.equal(of.porMedium, true);
  assert.deepEqual(of.mediuns.map((m) => m.pessoaId).sort(), mediuns.map((p) => p.id).sort(), 'todos os cadastrados');
  assert.ok(of.mediuns.every((m) => m.pagamento === 'nao_pago' && m.entrega === 'pendente'), 'começa Não pago e Pendente');
  const m0 = of.mediuns[0];
  assert.equal((await api('POST', '/api/oferendas', ADMIN, { acao: 'medium', oferendaId: of.id, pessoaId: m0.pessoaId, pagamento: 'talvez' })).status, 400);
  assert.equal((await api('POST', '/api/oferendas', ADMIN, { acao: 'medium', oferendaId: of.id, pessoaId: m0.pessoaId, entrega: 'pago' })).status, 400);
  assert.equal((await api('POST', '/api/oferendas', USER, { acao: 'medium', oferendaId: of.id, pessoaId: m0.pessoaId, pagamento: 'pago' })).status, 403);
  // As duas conferências são separadas: mudar uma não mexe na outra.
  await api('POST', '/api/oferendas', ADMIN, { acao: 'medium', oferendaId: of.id, pessoaId: m0.pessoaId, pagamento: 'pago' });
  const r2 = (await api('POST', '/api/oferendas', ADMIN, { acao: 'medium', oferendaId: of.id, pessoaId: m0.pessoaId, entrega: 'entregue' })).json;
  const l0 = r2.oferendas.find((o) => o.id === of.id).mediuns.find((m) => m.pessoaId === m0.pessoaId);
  assert.deepEqual([l0.pagamento, l0.entrega], ['pago', 'entregue']);
  // tirar um médium da lista: some, e não volta com "Incluir novos médiuns"
  const m1 = of.mediuns[1];
  assert.equal((await api('POST', '/api/oferendas', USER, { acao: 'excluirMedium', oferendaId: of.id, pessoaId: m1.pessoaId })).status, 403);
  const rx = (await api('POST', '/api/oferendas', ADMIN, { acao: 'excluirMedium', oferendaId: of.id, pessoaId: m1.pessoaId })).json;
  assert.ok(!rx.oferendas.find((o) => o.id === of.id).mediuns.some((m) => m.pessoaId === m1.pessoaId));
  // médium cadastrado depois entra com "Incluir novos médiuns"; quem já estava continua igual
  await api('POST', '/api/pessoas', ADMIN, { nome: 'Médium Novo Oferenda', funcao: 'extra' });
  const r3 = (await api('POST', '/api/oferendas', ADMIN, { acao: 'atualizarMediuns', id: of.id })).json;
  const of3 = r3.oferendas.find((o) => o.id === of.id);
  assert.equal(of3.mediuns.length, mediuns.length, '+1 novo, -1 tirado');
  assert.ok(!of3.mediuns.some((m) => m.pessoaId === m1.pessoaId), 'quem foi tirado não volta');
  assert.equal(of3.mediuns.find((m) => m.pessoaId === m0.pessoaId).pagamento, 'pago');
  // sem a opção, a oferenda não tem linhas de médium
  const r4 = (await api('POST', '/api/oferendas', ADMIN, { acao: 'salvar', responsavelId: RESP(), titulo: 'Sem médium', data: '2029-03-04' })).json;
  const of4 = r4.oferendas.find((o) => o.titulo === 'Sem médium');
  assert.equal(of4.porMedium, false);
  assert.deepEqual(of4.mediuns, []);
});

caso(50, 'oferenda 100% há mais de um dia: só o responsável altera; o card mostra o percentual', async () => {
  const of = (b, tok = ADMIN) => api('POST', '/api/oferendas', tok, b);
  let r = (await of({ acao: 'salvar', responsavelId: RESP(), titulo: 'Oferenda Completa', data: '2027-03-01' })).json;
  const o = r.oferendas.find((x) => x.titulo === 'Oferenda Completa');
  r = (await of({ acao: 'item', oferendaId: o.id, nome: 'Flores', quantidade: 2, entrega: '' })).json;
  const item = r.oferendas.find((x) => x.id === o.id).itens[0];
  await of({ acao: 'status', id: o.id, status: 'publicado' });
  const ana = (await tokenCorrente('Ana'));   // a responsável
  r = (await of({ acao: 'doar', itemId: item.id, quantidade: 1 }, USER)).json;
  let x = r.oferendas.find((y) => y.id === o.id);
  assert.equal(x.completaEm, null);
  const { percentualDoado } = await import('../../shared/oferendas.js');
  assert.equal(percentualDoado(x), 50);
  r = (await of({ acao: 'doar', itemId: item.id, quantidade: 1 }, ana)).json;
  x = r.oferendas.find((y) => y.id === o.id);
  assert.ok(x.completaEm, 'marcou quando ficou completa');
  assert.equal(x.fechada, false, 'no primeiro dia ainda dá para alterar');
  assert.equal(percentualDoado(x), 100);
  // Passou um dia.
  sql(`update oferendas set completa_em = now() - interval '25 hours' where id = '${o.id}'`);
  const tentar = await of({ acao: 'doar', itemId: item.id, quantidade: 0 }, USER);
  assert.equal(tentar.status, 400);
  assert.match(tentar.json.erro, /fechadas.*responsável \(Ana\)/);
  assert.equal((await api('GET', '/api/oferendas', USER)).json.oferendas.find((y) => y.id === o.id).fechada, true);
  // A responsável altera; continua fechada mesmo sem estar mais 100%.
  r = (await of({ acao: 'doar', itemId: item.id, quantidade: 0 }, ana)).json;
  x = r.oferendas.find((y) => y.id === o.id);
  assert.equal(x.fechada, true);
  assert.equal((await of({ acao: 'doar', itemId: item.id, quantidade: 1 }, USER)).status, 400);
  // O admin ainda corrige pelo "doação por alguém".
  assert.equal((await of({ acao: 'doarPor', itemId: item.id, pessoaId: RESP(), quantidade: 1 })).status, 200);
  await of({ acao: 'excluir', id: o.id });
});

caso(62, 'oferenda por pessoa: escolhe os grupos (funções e alunos); doação por aluno', async () => {
  const of = (b) => api('POST', '/api/oferendas', ADMIN, b);
  const A = (await api('GET', '/api/pessoas?lista=alunos', ADMIN)).json;
  if (!A.alunos.length) await api('POST', '/api/pessoas', ADMIN, { acao: 'alunos', nome: 'Aluna Oferenda', turmaId: A.turmas.find((t) => t.nome === 'Turma 09').id });
  const alunos = (await api('GET', '/api/pessoas?lista=alunos', ADMIN)).json.alunos;
  const ps = (await api('GET', '/api/pessoas', ADMIN)).json;
  assert.equal((await of({ acao: 'salvar', responsavelId: RESP(), titulo: 'Grupos', data: '2029-05-05', porMedium: true, grupos: ['xyz'] })).status, 400);
  let r = (await of({ acao: 'salvar', responsavelId: RESP(), titulo: 'Grupos', data: '2029-05-05', porMedium: true, grupos: ['cambone', 'alunos'] })).json;
  let o = r.oferendas.find((x) => x.titulo === 'Grupos');
  const cambones = ps.filter((p) => p.funcao === 'cambone');
  assert.deepEqual(o.grupos, ['cambone', 'alunos']);
  // "Exibir no resumo": começa desligado; só o admin liga.
  assert.equal(o.noResumo, false);
  assert.equal((await of({ acao: 'resumo', id: o.id, noResumo: 'sim' })).status, 400);
  assert.equal((await api('POST', '/api/oferendas', USER, { acao: 'resumo', id: o.id, noResumo: true })).status, 403);
  assert.equal((await of({ acao: 'resumo', id: o.id, noResumo: true })).json.oferendas.find((x) => x.id === o.id).noResumo, true);
  assert.equal(o.mediuns.filter((m) => !m.aluno).length, cambones.length, 'só os cambones da corrente');
  assert.equal(o.mediuns.filter((m) => m.aluno).length, alunos.length, 'e todos os alunos');
  const la = o.mediuns.find((m) => m.aluno);
  assert.ok(la.pessoaId.startsWith('a:'));
  r = (await of({ acao: 'medium', oferendaId: o.id, pessoaId: la.pessoaId, pagamento: 'pago' })).json;
  assert.equal(r.oferendas.find((x) => x.id === o.id).mediuns.find((m) => m.pessoaId === la.pessoaId).pagamento, 'pago');
  // "Incluir novos cadastrados" respeita os grupos.
  await api('POST', '/api/pessoas', ADMIN, { nome: 'Médium Fora do Grupo', funcao: 'medium' });
  r = (await of({ acao: 'atualizarMediuns', id: o.id })).json;
  assert.ok(!r.oferendas.find((x) => x.id === o.id).mediuns.some((m) => m.nome === 'Médium Fora do Grupo'));
  // Quem é cadastrado depois num grupo da oferenda entra sozinho ao ler a lista.
  await api('POST', '/api/pessoas', ADMIN, { nome: 'Cambone Novo Oferenda', funcao: 'cambone' });
  const lidas = (await api('GET', '/api/oferendas', ADMIN)).json.oferendas.find((x) => x.id === o.id).mediuns;
  assert.ok(lidas.some((m) => m.nome === 'Cambone Novo Oferenda'), 'novo cambone entra sozinho');
  assert.ok(!lidas.some((m) => m.nome === 'Médium Fora do Grupo'), 'quem não é dos grupos continua fora');
  r = (await of({ acao: 'excluirMedium', oferendaId: o.id, pessoaId: la.pessoaId })).json;
  assert.ok(!r.oferendas.find((x) => x.id === o.id).mediuns.some((m) => m.pessoaId === la.pessoaId));
  // Incluir escolhendo as listas: acrescenta os médiuns, não traz de volta quem foi tirado.
  assert.equal((await of({ acao: 'atualizarMediuns', id: o.id, grupos: [] })).status, 400);
  r = (await of({ acao: 'atualizarMediuns', id: o.id, grupos: ['medium', 'alunos'] })).json;
  o = r.oferendas.find((x) => x.id === o.id);
  assert.ok(o.mediuns.some((m) => m.nome === 'Médium Fora do Grupo'));
  assert.ok(!o.mediuns.some((m) => m.pessoaId === la.pessoaId));
  assert.deepEqual(o.grupos, ['cambone', 'alunos', 'medium']);
  // Adicionar uma pessoa do cadastro: quem tinha sido tirado volta para a lista.
  r = (await of({ acao: 'incluirMedium', oferendaId: o.id, pessoaId: la.pessoaId })).json;
  assert.ok(r.oferendas.find((x) => x.id === o.id).mediuns.some((m) => m.pessoaId === la.pessoaId));
  const fora = ps.find((p) => !o.mediuns.some((m) => m.pessoaId === p.id));
  if (fora) {
    r = (await of({ acao: 'incluirMedium', oferendaId: o.id, pessoaId: fora.id })).json;
    assert.ok(r.oferendas.find((x) => x.id === o.id).mediuns.some((m) => m.pessoaId === fora.id));
  }
  // Doação por alguém: um aluno.
  r = (await of({ acao: 'item', oferendaId: o.id, nome: 'Velas', quantidade: 2, entrega: '' })).json;
  const item = r.oferendas.find((x) => x.id === o.id).itens[0];
  r = (await of({ acao: 'doarPor', itemId: item.id, pessoaId: 'a:' + alunos[0].id, quantidade: 1 })).json;
  const d = r.oferendas.find((x) => x.id === o.id).itens[0].doacoes[0];
  assert.deepEqual([d.chave, d.nome], ['a:' + alunos[0].id, alunos[0].nome]);
  await of({ acao: 'excluir', id: o.id });
});

caso(74, 'oferendas: o item tem unidade (da lista); sem unidade continua valendo', async () => {
  const of = (b) => api('POST', '/api/oferendas', ADMIN, b);
  let r = (await of({ acao: 'salvar', responsavelId: RESP(), titulo: 'Oferenda com unidade', data: '2026-12-20' })).json;
  const o = r.oferendas.find((x) => x.titulo === 'Oferenda com unidade');
  assert.equal((await of({ acao: 'item', oferendaId: o.id, nome: 'Rosas', quantidade: 24, unidade: 'balde' })).status, 400, 'unidade fora da lista');
  r = (await of({ acao: 'item', oferendaId: o.id, nome: 'Rosas', quantidade: 24, unidade: 'unidade' })).json;
  const rosas = r.oferendas.find((x) => x.id === o.id).itens.find((i) => i.nome === 'Rosas');
  assert.equal(rosas.unidade, 'unidade');
  r = (await of({ acao: 'item', id: rosas.id, nome: 'Rosas', quantidade: 2, unidade: 'dúzia' })).json;
  assert.equal(r.oferendas.find((x) => x.id === o.id).itens.find((i) => i.id === rosas.id).unidade, 'dúzia');
  r = (await of({ acao: 'item', oferendaId: o.id, nome: 'Velas', quantidade: 3 })).json;
  assert.equal(r.oferendas.find((x) => x.id === o.id).itens.find((i) => i.nome === 'Velas').unidade, '', 'sem unidade, como antes');
  await of({ acao: 'excluir', id: o.id });
});

caso(78, 'oferendas: kg e litro aceitam quantidade quebrada; as outras unidades só inteira', async () => {
  const of = (b) => api('POST', '/api/oferendas', ADMIN, b);
  let r = (await of({ acao: 'salvar', responsavelId: RESP(), titulo: 'Oferenda em kg', data: '2026-12-21' })).json;
  const o = r.oferendas.find((x) => x.titulo === 'Oferenda em kg');
  assert.equal((await of({ acao: 'item', oferendaId: o.id, nome: 'Velas', quantidade: 1.5, unidade: 'pacote' })).status, 400);
  r = await of({ acao: 'item', oferendaId: o.id, nome: 'Arroz', quantidade: '1,5', unidade: 'kg' });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const arroz = r.json.oferendas.find((x) => x.id === o.id).itens.find((i) => i.nome === 'Arroz');
  assert.equal(Number(arroz.quantidade), 1.5);
  r = await of({ acao: 'doarPor', itemId: arroz.id, pessoaId: RESP(), quantidade: 0.5 });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(Number(r.json.oferendas.find((x) => x.id === o.id).itens.find((i) => i.id === arroz.id).doacoes[0].quantidade), 0.5);
  assert.equal((await of({ acao: 'doarPor', itemId: arroz.id, pessoaId: RESP(), quantidade: 2 })).status, 400, 'não passa do que falta');
  await of({ acao: 'excluir', id: o.id });
});

caso(91, 'oferendas: o nome de quem doou vem do cadastro; chave fora do formato não quebra a lista', async () => {
  const of = (b, tok = ADMIN) => api('POST', '/api/oferendas', tok, b);
  let r = (await of({ acao: 'salvar', responsavelId: RESP(), titulo: 'Nomes das doações', data: '2039-01-01' })).json;
  const o = r.oferendas.find((x) => x.titulo === 'Nomes das doações');
  await of({ acao: 'status', id: o.id, status: 'publicado' });
  r = (await of({ acao: 'item', oferendaId: o.id, nome: 'Flores', quantidade: 20, entrega: '' })).json;
  const item = r.oferendas.find((x) => x.id === o.id).itens[0];
  assert.equal((await of({ acao: 'doar', itemId: item.id, quantidade: 1 })).status, 200);
  assert.equal((await of({ acao: 'doar', itemId: item.id, quantidade: 2 }, await tokenCorrente('Ana'))).status, 200);
  // Doações antigas: só com o nome digitado e com uma chave fora do formato.
  sql(`insert into oferenda_doacoes (item_id, pessoa_chave, pessoa_nome, quantidade) values ('${item.id}', 'n:fulano', 'Fulano', 1), ('${item.id}', 'p:antiga', 'Zé Antigo', 1)`);
  const lido = await api('GET', '/api/oferendas', ADMIN);
  assert.equal(lido.status, 200, JSON.stringify(lido.json));
  // As duas antigas entram no mesmo instante: a ordem entre elas não importa.
  const nomes = lido.json.oferendas.find((x) => x.id === o.id).itens[0].doacoes.map((d) => [d.nome, d.quantidade]);
  const admin = (await api('GET', '/api/auth/me', ADMIN)).json.nome;
  assert.deepEqual(nomes.slice(0, 2), [[admin, 1], ['Ana', 2]]);
  assert.deepEqual(nomes.slice(2).sort(), [['Fulano', 1], ['Zé Antigo', 1]]);
  await of({ acao: 'excluir', id: o.id });
});

caso(95, 'grupo Oferenda: vê as oferendas sem doar; o item de Todos vira compromisso de cada pessoa da lista', async () => {
  const chaveAntes = process.env.CPF_CHAVE;
  process.env.CPF_CHAVE = 'chave-de-teste-do-cpf-com-32-letras-ou-mais';
  let of;
  try {
    const cad = await api('POST', '/api/auth/cadastrar', null, { nome: 'Oferenda Teste', celular: '11977002200', email: 'grupo.oferenda@exemplo.com', cpf: '11144477735', senha: '13571357' });
    assert.equal(cad.status, 200, JSON.stringify(cad.json));
    let A = (await api('GET', '/api/pessoas?lista=alunos', ADMIN)).json;
    const novo = A.cadastros.novos.find((c) => c.nome === 'Oferenda Teste');
    assert.ok(A.cadastros.turmaOferenda && !A.turmas.some((t) => t.id === A.cadastros.turmaOferenda), 'a turma do grupo Oferenda não aparece nas turmas');

    // O admin põe no grupo Oferenda: sai dos Novos e da lista de alunos, e vai para a lista à parte.
    assert.equal((await api('POST', '/api/pessoas', ADMIN, { acao: 'aluno', id: novo.id, turmaId: A.cadastros.turmaOferenda })).status, 200);
    A = (await api('GET', '/api/pessoas?lista=alunos', ADMIN)).json;
    assert.ok(A.cadastros.oferenda.some((c) => c.id === novo.id), 'aparece no quadradinho Oferenda');
    assert.ok(!A.alunos.some((a) => a.id === novo.id), 'não aparece entre os alunos');
    assert.ok(A.grupoOferenda.some((a) => a.id === novo.id), 'vem na lista do grupo Oferenda');

    // Entra e só lê as oferendas (Geral e Oferendas); doar é recusado.
    const tok = (await api('POST', '/api/auth/entrar', null, { email: 'grupo.oferenda@exemplo.com', senha: '13571357' })).json.token;
    const me = (await api('GET', '/api/auth/me', tok)).json;
    assert.equal(me.grupoOferenda, true);
    assert.equal(me.aguardando, undefined);
    assert.deepEqual(me.permissoes.sort(), ['alunos:ver', 'oferendas:ver']);
    assert.equal((await api('GET', '/api/oferendas', tok)).status, 200);
    assert.equal((await api('GET', '/api/pessoas?lista=alunos', tok)).json.grupoOferenda, undefined, 'não recebe a lista do grupo');

    // Oferenda para Alunos não leva o grupo Oferenda; o admin põe a pessoa na lista.
    of = (await api('POST', '/api/oferendas', ADMIN, { acao: 'salvar', responsavelId: RESP(), titulo: 'Com o grupo', data: '2040-02-02', porMedium: true, grupos: ['alunos'] })).json.oferendas.find((o) => o.titulo === 'Com o grupo');
    assert.ok(!of.mediuns.some((m) => m.pessoaId === 'a:' + novo.id), 'fora das oferendas dos alunos');
    await api('POST', '/api/oferendas', ADMIN, { acao: 'incluirMedium', oferendaId: of.id, pessoaId: 'a:' + novo.id });
    await api('POST', '/api/oferendas', ADMIN, { acao: 'status', id: of.id, status: 'publicado' });
    // A oferenda por pessoa aceita item; Todos tira as doações e o item fica completo.
    let r = (await api('POST', '/api/oferendas', ADMIN, { acao: 'item', oferendaId: of.id, nome: 'Vela', quantidade: 2, unidade: 'unidade', entrega: '' })).json;
    const item = r.oferendas.find((o) => o.id === of.id).itens[0];
    assert.equal((await api('POST', '/api/oferendas', ADMIN, { acao: 'doarPor', itemId: item.id, pessoaId: 'a:' + novo.id, quantidade: 1 })).status, 200, 'o admin atribui ao grupo Oferenda');
    assert.equal((await api('POST', '/api/oferendas', tok, { acao: 'doar', itemId: item.id, quantidade: 1 })).status, 403, 'o grupo Oferenda não escolhe');
    r = (await api('POST', '/api/oferendas', ADMIN, { acao: 'itemTodos', id: item.id, todos: true })).json;
    const it = r.oferendas.find((o) => o.id === of.id).itens[0];
    assert.equal(it.todos, true);
    assert.deepEqual(it.doacoes, []);
    assert.equal((await api('POST', '/api/oferendas', ADMIN, { acao: 'doarPor', itemId: item.id, pessoaId: 'a:' + novo.id, quantidade: 1 })).status, 400, 'item de todos não recebe doação');
    const vista = (await api('GET', '/api/oferendas', tok)).json;
    const minha = vista.oferendas.find((o) => o.id === of.id);
    assert.equal(compromissosDe([minha], vista.eu.chave, '2030-01-01')[0].itens[0].q, 2, 'o item de todos é compromisso de quem está na lista');
    // Todos direto no cadastro do item; desmarcar na edição volta à escolha por pessoa.
    r = (await api('POST', '/api/oferendas', ADMIN, { acao: 'item', oferendaId: of.id, nome: 'Flores', quantidade: 1, unidade: 'maço', entrega: '', todos: true })).json;
    const flores = r.oferendas.find((o) => o.id === of.id).itens.find((i) => i.nome === 'Flores');
    assert.equal(flores.todos, true);
    r = (await api('POST', '/api/oferendas', ADMIN, { acao: 'item', id: flores.id, nome: 'Flores', quantidade: 1, unidade: 'maço', entrega: '', todos: false })).json;
    assert.equal(r.oferendas.find((o) => o.id === of.id).itens.find((i) => i.id === flores.id).todos, false);
    // Todos só vale na oferenda por pessoa.
    const comum = (await api('POST', '/api/oferendas', ADMIN, { acao: 'salvar', responsavelId: RESP(), titulo: 'Comum todos', data: '2040-02-03' })).json.oferendas.find((o) => o.titulo === 'Comum todos');
    const ic = (await api('POST', '/api/oferendas', ADMIN, { acao: 'item', oferendaId: comum.id, nome: 'Rosa', quantidade: 1, unidade: 'unidade', entrega: '' })).json.oferendas.find((o) => o.id === comum.id).itens[0];
    assert.equal((await api('POST', '/api/oferendas', ADMIN, { acao: 'itemTodos', id: ic.id, todos: true })).status, 400);
    assert.equal((await api('POST', '/api/oferendas', ADMIN, { acao: 'item', oferendaId: comum.id, nome: 'Cravo', quantidade: 1, unidade: 'unidade', entrega: '', todos: true })).status, 400);
    await api('POST', '/api/oferendas', ADMIN, { acao: 'excluir', id: comum.id });

    await api('POST', '/api/pessoas', ADMIN, { acao: 'excluirAluno', id: novo.id });
    await api('POST', '/api/pessoas', ADMIN, { acao: 'apagarAluno', id: novo.id });
  } finally {
    if (of) await api('POST', '/api/oferendas', ADMIN, { acao: 'excluir', id: of.id });
    if (chaveAntes === undefined) delete process.env.CPF_CHAVE; else process.env.CPF_CHAVE = chaveAntes;
  }
});

caso(103, 'v161: oferendas encerradas de antes de hoje só vêm com ?anteriores=1; novos cadastrados entram pelo cadastro', async () => {
  const of = (b) => api('POST', '/api/oferendas', ADMIN, b);
  const r = (await of({ acao: 'salvar', responsavelId: RESP(), titulo: 'Antiga encerrada', data: '2020-02-02' })).json;
  const o = r.oferendas.find((x) => x.titulo === 'Antiga encerrada');
  assert.ok(o, 'aberta, mesmo antiga, continua vindo');
  const enc = (await of({ acao: 'status', id: o.id, status: 'encerrado' })).json;
  assert.ok(!enc.oferendas.some((x) => x.id === o.id), 'encerrada e antiga sai da resposta');
  const g = (await api('GET', '/api/oferendas', ADMIN)).json;
  assert.ok(!g.oferendas.some((x) => x.id === o.id));
  assert.ok(g.anterioresTotal[o.abaId || ''] >= 1, 'o número das anteriores vem à parte');
  assert.ok((await api('GET', '/api/oferendas?anteriores=1', ADMIN)).json.oferendas.some((x) => x.id === o.id));
  assert.ok((await of({ acao: 'status', id: o.id, status: 'encerrado', anteriores: true })).json.oferendas.some((x) => x.id === o.id),
    'com as anteriores abertas, a gravação devolve todas');
  // Por pessoa: quem entra na corrente depois entra na lista sem ninguém abrir a aba.
  const pm = (await of({ acao: 'salvar', responsavelId: RESP(), titulo: 'Por pessoa v161', data: '2041-01-01', porMedium: true, grupos: ['senha'] })).json
    .oferendas.find((x) => x.titulo === 'Por pessoa v161');
  const nova = (await api('POST', '/api/pessoas', ADMIN, { nome: 'Entrou Depois', funcao: 'senha' })).json.pessoas.find((p) => p.nome === 'Entrou Depois');
  assert.equal(sql(`select count(*) from oferenda_mediuns where oferenda_id = '${pm.id}' and pessoa_id = '${nova.id}'`), '1');
  await of({ acao: 'excluir', id: pm.id });
  await of({ acao: 'excluir', id: o.id });
  await api('DELETE', '/api/pessoas/' + nova.id, ADMIN);
});

caso(138, 'v254: a última sub-aba de lista pode ser excluída, e a oferenda não cai na Eventos nem na do modelo', () => {
  // Numa transação desfeita: as outras áreas usam as oferendas e a sub-aba Gerais.
  const lista = 'not iemanja and not convites and not modelo';
  const saida = sql(`begin;
    delete from oferendas;
    do $$
    declare v_id uuid;
    begin
      for v_id in select id from oferenda_abas where ${lista} loop
        perform oferenda_aba_excluir(jsonb_build_object('id', v_id));
      end loop;
      begin
        perform oferenda_salvar('{"titulo": "Sem lugar", "data": "2027-01-10"}'::jsonb);
        raise exception 'salvou sem sub-aba';
      exception when others then
        if sqlerrm not like 'Não há sub-aba de lista%' then raise; end if;
      end;
    end $$;
    select count(*) filter (where ${lista}) || '|' || count(*) filter (where convites) || '|' || count(*) filter (where iemanja) from oferenda_abas;
    rollback;`);
  assert.equal(saida, '0|1|1');
  assert.notEqual(sql(`select count(*) from oferenda_abas where ${lista}`), '0', 'nada mudou de verdade');
});
