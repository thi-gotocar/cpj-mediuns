// Testes de integração da API: Perfil, Anamnese, conduta e CPF.
// Roda pelo test/api.test.js (ordem e banco compartilhados): veja test/api/contexto.js.

import { caso, assert, sql, api, ADMIN, USER, RESP, entrarComSenha } from './contexto.js';

caso(12, 'perfil: cada um vê e salva só o seu; root sem cadastro não tem', async () => {
  const root = (await api('GET', '/api/auth/perfil', ADMIN)).json;
  assert.equal(root.eu, null, 'root sem pessoa não tem perfil próprio');
  assert.ok(root.todos.some((x) => x.nome === 'Zé'), 'admin vê o perfil de todos');
  assert.equal((await api('POST', '/api/auth/perfil', ADMIN, { perfil: {} })).status, 400);
  const vazio = (await api('GET', '/api/auth/perfil', USER)).json;
  assert.equal(vazio.todos, undefined, 'usuário não vê o dos outros');
  assert.equal(vazio.eu.nome, 'Zé');
  assert.deepEqual(vazio.eu.perfil.orixas.frente, { nome: '', oferenda: false });
  const contato = vazio.contatos.find((x) => x.nome === 'Zé');
  assert.deepEqual(Object.keys(contato).sort(), ['contatoNome', 'contatoTelefone', 'nome', 'pessoaId']);
  assert.equal(contato.contatoNome, vazio.eu.perfil.info.contatoNome);
  assert.equal(contato.contatoTelefone, vazio.eu.perfil.info.contatoTelefone);
  const salvo = await api('POST', '/api/auth/perfil', USER, { perfil: { orixas: { frente: { nome: 'Oxum', oferenda: true } }, guias: { chefe: { linha: 'exu' } }, outros: { caboclo: 'Sete Flechas', x: 'y' } } });
  assert.equal(salvo.status, 200, JSON.stringify(salvo.json));
  const lido = (await api('GET', '/api/auth/perfil', USER)).json.eu.perfil;
  assert.deepEqual((await api('GET', '/api/auth/perfil', ADMIN)).json.todos.find((x) => x.nome === 'Zé').perfil, lido);
  assert.deepEqual(lido.orixas.frente, { nome: 'Oxum', oferenda: true });
  assert.deepEqual(lido.guias.chefe, { linha: 'exu', oferenda: false });
  assert.deepEqual(lido.outros, { caboclo: 'Sete Flechas' });
  // Guias da corrente: todos veem só o guia chefe e o de frente de cada um.
  const gs = (await api('GET', '/api/auth/perfil', USER)).json.guias;
  assert.deepEqual(gs.find((x) => x.nome === 'Zé'), { pessoaId: vazio.eu.pessoaId, nome: 'Zé', chefe: 'exu', frente: '' });
  assert.ok(!JSON.stringify(gs).includes('Sete Flechas'));
  // O perfil não aparece na lista de pessoas (é só de quem é).
  assert.ok(!('perfil' in (await api('GET', '/api/pessoas', ADMIN)).json.find((p) => p.nome === 'Zé')));
  // Estatísticas do Histórico: só contagens do Perfil (sem nomes).
  const est = await api('GET', '/api/pessoas?lista=perfis', USER);
  assert.equal(est.status, 200);
  assert.ok(est.json.total >= 1);
  assert.ok(est.json.chefe.some((x) => x.nome === 'Exu' && x.qtd >= 1));
  assert.ok(est.json.orixa.some((x) => x.nome === 'Oxum' && x.qtd >= 1));
  assert.ok(!JSON.stringify(est.json).includes('Zé'));
});

caso(57, 'perfil: a própria pessoa salva só as informações; outra pessoa, só o admin', async () => {
  const ps = (await api('GET', '/api/pessoas', ADMIN)).json;
  const ana = ps.find((p) => p.nome === 'Ana').id;
  const outra = ps.find((p) => p.nome !== 'Ana').id;
  const tok = await entrarComSenha('Ana');
  const antes = (await api('GET', '/api/auth/perfil', tok)).json.eu.perfil;
  const r = await api('POST', '/api/auth/perfil', tok, { pessoaId: ana, info: { contatoNome: 'Dona Lia' } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.perfil.info.contatoNome, 'Dona Lia');
  assert.deepEqual(r.json.perfil.orixas, antes.orixas, 'o resto do perfil fica igual');
  assert.equal((await api('POST', '/api/auth/perfil', tok, { pessoaId: outra, info: { contatoNome: 'X' } })).status, 403);
});

caso(58, 'perfil: admin ajusta a data de nascimento de outra pessoa (Ajustes)', async () => {
  const ana = RESP();
  const r = await api('POST', '/api/auth/perfil', ADMIN, { pessoaId: ana, info: { nascimento: '1990-10-31' } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.perfil.info.nascimento, '1990-10-31');
  assert.equal((await api('POST', '/api/auth/perfil', ADMIN, { pessoaId: ana, info: { nascimento: '2999-01-01' } })).status, 400);
  assert.equal((await api('POST', '/api/auth/perfil', USER, { pessoaId: ana, info: { nascimento: '1990-10-31' } })).status, 403);
  const r2 = await api('POST', '/api/auth/perfil', ADMIN, { pessoaId: ana, info: { celular: '11987654321', contatoNome: 'Mãe', contatoTelefone: '1134567890' } });
  assert.deepEqual(r2.json.perfil.info, { nome: '', nascimento: '1990-10-31', celular: '11987654321', email: '', contatoNome: 'Mãe', contatoTelefone: '1134567890' }, 'só muda o que veio');
  assert.equal((await api('POST', '/api/auth/perfil', ADMIN, { pessoaId: ana, info: { celular: '123' } })).status, 400);
  // E-mail: guardado em minúsculas; inválido é recusado.
  assert.equal((await api('POST', '/api/auth/perfil', ADMIN, { pessoaId: ana, info: { email: 'Ana@Exemplo.com' } })).json.perfil.info.email, 'ana@exemplo.com');
  assert.equal((await api('POST', '/api/auth/perfil', ADMIN, { pessoaId: ana, info: { email: 'sem-arroba' } })).status, 400);
  // O resto do perfil não muda.
  const todos = (await api('GET', '/api/auth/perfil', ADMIN)).json.todos;
  assert.equal(todos.find((t) => t.pessoaId === ana).perfil.info.nascimento, '1990-10-31');
});

caso(59, 'perfil: afinidade com as entidades por função (extra, passe, cambone)', async () => {
  const add = async (nome, funcao) => {
    await api('POST', '/api/pessoas', ADMIN, { nome, funcao });
    return entrarComSenha(nome);
  };
  const passe = await add('Paula Passe', 'passe');
  const camb = await add('Caio Cambone', 'cambone');
  const med = await add('Mara Medium', 'medium');
  const eu = (await api('GET', '/api/auth/perfil', passe)).json.eu;
  assert.equal(eu.funcao, 'passe');
  // Passe: o bloco Passe vai para as linhas do cadastro (vale no sorteio); o de atendimento extra fica à parte.
  let r = (await api('POST', '/api/auth/perfil', passe, { acao: 'afinidade', tipo: 'passe', linhas: ['caboclo', 'exu'] })).json;
  assert.deepEqual(r.linhas, ['caboclo', 'exu']);
  r = (await api('POST', '/api/auth/perfil', passe, { acao: 'afinidade', tipo: 'extra', linhas: ['baiano'] })).json;
  assert.deepEqual([r.linhas, r.afinidadeExtra], [['caboclo', 'exu'], ['baiano']]);
  assert.deepEqual((await api('GET', '/api/pessoas', ADMIN)).json.find((p) => p.nome === 'Paula Passe').linhas, ['caboclo', 'exu']);
  // Cambone: só o bloco Passe (guardado à parte; o cadastro não muda).
  r = (await api('POST', '/api/auth/perfil', camb, { acao: 'afinidade', tipo: 'passe', linhas: ['eres'] })).json;
  assert.deepEqual([r.afinidadePasse, r.linhas], [['eres'], []]);
  assert.equal((await api('POST', '/api/auth/perfil', camb, { acao: 'afinidade', tipo: 'extra', linhas: ['eres'] })).status, 400);
  assert.equal((await api('POST', '/api/auth/perfil', med, { acao: 'afinidade', tipo: 'passe', linhas: [] })).status, 400, 'médium não tem esses blocos');
  assert.equal((await api('POST', '/api/auth/perfil', passe, { acao: 'afinidade', tipo: 'passe', linhas: ['xyz'] })).status, 400);
});

caso(64, 'anamnese: o admin do perfil cadastra perguntas; cada pessoa responde as suas', async () => {
  const pq = (t, b) => api('POST', '/api/auth/anamnese', t, b.acao === 'responder' ? { consentimento: true, ...b } : b);
  assert.equal((await pq(USER, { acao: 'pergunta', texto: 'Tem alergia?', tipo: 'simnao' })).status, 403);
  assert.equal((await pq(ADMIN, { acao: 'pergunta', texto: 'x'.repeat(501), tipo: 'texto' })).status, 400, 'limite de 500 letras');
  assert.equal((await pq(ADMIN, { acao: 'pergunta', texto: 'Tem alergia?', tipo: 'outro' })).status, 400);
  const inicial = (await api('GET', '/api/auth/anamnese', ADMIN)).json;
  const dataNasc = inicial.perguntas.find((q) => q.texto === 'Data de Nascimento');
  const escolha = inicial.perguntas.find((q) => q.tipo === 'opcao');
  const mental = inicial.perguntas.find((q) => q.tipo === 'multipla');
  assert.ok(dataNasc && escolha?.opcoes?.length && mental?.opcoes?.length > 10, 'migra o formulário, incluindo data e escolhas');
  const textos = inicial.perguntas.map((q) => q.texto);
  assert.equal(textos[0], 'Nome Completo', 'casa nova: as perguntas nascem na ordem do formulário');
  assert.equal(textos.indexOf('Se sim, qual seu convênio?'), textos.indexOf('Possui convênio?') + 1);
  let r = (await pq(ADMIN, { acao: 'pergunta', texto: '  Tem   alergia? ', tipo: 'simnao' })).json;
  r = (await pq(ADMIN, { acao: 'pergunta', texto: 'Toma algum remédio?', tipo: 'texto' })).json;
  const [q1, q2] = r.perguntas.slice(-2);
  assert.deepEqual([q1.texto, q1.tipo, q2.tipo], ['Tem alergia?', 'simnao', 'texto']);
  assert.ok(Array.isArray(r.todas), 'o admin recebe as respostas de todos');
  // Acesso da corrente: responde as próprias; não vê as dos outros.
  const ps = (await api('GET', '/api/pessoas', ADMIN)).json;
  const C = await entrarComSenha(ps[0].nome);
  assert.ok(C);
  assert.equal((await pq(C, { acao: 'visibilidade', visivel: false })).status, 403, 'só admin altera visibilidade');
  assert.equal((await pq(ADMIN, { acao: 'visibilidade', visivel: 'false' })).status, 400, 'visibilidade precisa ser boolean');
  r = (await pq(ADMIN, { acao: 'visibilidade', visivel: false })).json;
  assert.equal(r.visivel, false);
  const oculto = (await api('GET', '/api/auth/anamnese', C)).json;
  assert.equal(oculto.visivel, false);
  assert.deepEqual(oculto.perguntas, [], 'usuário não recebe perguntas quando o bloco está oculto');
  assert.equal(oculto.minhas, null, 'usuário não recebe respostas enquanto está oculto');
  assert.equal((await pq(C, { acao: 'responder', respostas: { [q2.id]: 'dipirona' } })).status, 409);
  r = (await pq(ADMIN, { acao: 'visibilidade', visivel: true })).json;
  assert.equal(r.visivel, true);
  assert.equal((await pq(C, { acao: 'responder', respostas: { [q1.id]: 'talvez' } })).status, 400);
  assert.equal((await pq(C, { acao: 'responder', respostas: { [q2.id]: Array.from({ length: 21 }, () => 'a').join('\n') } })).status, 400, 'até 20 linhas');
  assert.equal((await pq(C, { acao: 'responder', respostas: { [dataNasc.id]: '2026-02-29' } })).status, 400, 'data inexistente');
  assert.equal((await pq(C, { acao: 'responder', respostas: { [mental.id]: ['opção inválida'] } })).status, 400, 'opções validadas no servidor');
  const sel = mental.opcoes[0];
  assert.equal((await pq(C, { acao: 'responder', respostas: { [mental.id]: [sel] } })).status, 200);
  assert.equal((await pq(C, { acao: 'responder', respostas: { [dataNasc.id]: '2000-02-29', [escolha.id]: escolha.opcoes[0] } })).status, 200, 'data e escolha válidas');
  const m = (await pq(C, { acao: 'responder', respostas: { [q1.id]: 'sim', [q2.id]: ' dipirona ' } })).json;
  assert.deepEqual([m.minhas[q1.id], m.minhas[q2.id]], ['sim', 'dipirona']);
  assert.equal(m.todas, undefined, 'a corrente não vê as respostas dos outros');
  assert.equal((await pq(USER, { acao: 'editarPergunta', id: q2.id, texto: 'Pergunta alterada' })).status, 403);
  assert.equal((await pq(ADMIN, { acao: 'editarPergunta', id: q2.id, texto: 'x'.repeat(501) })).status, 400);
  r = (await pq(ADMIN, { acao: 'editarPergunta', id: q2.id, texto: '  Remédios   em uso? ' })).json;
  assert.equal(r.perguntas.find((q) => q.id === q2.id).texto, 'Remédios em uso?');
  assert.ok(r.todas.some((x) => x.perguntaId === q2.id && x.resposta === 'dipirona'), 'editar o texto preserva respostas existentes');
  const ordem = r.perguntas.map((q) => q.id).reverse();
  assert.equal((await pq(USER, { acao: 'reordenar', ids: ordem })).status, 403, 'só admin reordena');
  assert.equal((await pq(ADMIN, { acao: 'reordenar', ids: ordem.slice(1) })).status, 400, 'não permite perder perguntas da lista');
  assert.equal((await pq(ADMIN, { acao: 'reordenar', ids: [ordem[0], ordem[0], ...ordem.slice(2)] })).status, 400, 'não permite perguntas repetidas');
  r = (await pq(ADMIN, { acao: 'reordenar', ids: ordem })).json;
  assert.deepEqual(r.perguntas.map((q) => q.id), ordem, 'a nova ordem persiste');
  // Excluir a pergunta tira as respostas dela.
  r = (await pq(ADMIN, { acao: 'excluirPergunta', id: q1.id })).json;
  assert.ok(!r.perguntas.some((q) => q.id === q1.id) && !r.todas.some((x) => x.perguntaId === q1.id));
  await pq(ADMIN, { acao: 'excluirPergunta', id: q2.id });
});

caso(72, 'gestão de conduta e risco: interruptor do root; só a comissão (root e quem ele cadastra) lê; quem abriu edita até ser lido e vê só a resposta publicada', async () => {
  const ana = await entrarComSenha('Ana');
  const lista = async (t) => (await api('GET', '/api/giras?lista=conduta', t)).json.relatos;
  const relato = (t, dados) => api('POST', '/api/giras', t, { acao: 'conduta', ...dados });
  const ativar = (t, ativa) => api('POST', '/api/giras', t, { acao: 'condutaAtivar', ativa });
  // Começa desligado: a corrente não vê nem abre relato; só o root liga.
  assert.deepEqual((await api('GET', '/api/giras?lista=conduta', USER)).json, { ativa: false, relatos: [] });
  assert.equal((await relato(USER, { texto: 'antes de ativar' })).status, 403);
  assert.equal((await ativar(USER, true)).status, 403);
  assert.equal((await ativar(ADMIN, 'sim')).status, 400);
  assert.equal((await ativar(ADMIN, true)).json.ativa, true);
  assert.equal((await relato(USER, { texto: '   ' })).status, 400, 'vazio');
  assert.equal((await relato(USER, { texto: Array(11).fill('x').join('\n') })).status, 400, '11 linhas');
  const meus = (await relato(USER, { texto: '  Vi algo errado \n na gira ' })).json.relatos;
  assert.equal(meus.length, 1);
  assert.equal(meus[0].texto, 'Vi algo errado\nna gira');
  assert.equal(meus[0].autorNome, undefined, 'quem abriu não recebe o nome nem o autor');
  await relato(ana, { texto: 'Relato da Ana' });
  assert.deepEqual((await lista(USER)).map((c) => c.texto), ['Vi algo errado\nna gira'], 'cada um vê só os próprios');
  const id = meus[0].id;
  // Só quem abriu edita.
  assert.equal((await relato(ana, { id, texto: 'trocado' })).status, 400);
  assert.notEqual((await relato(USER, { id, texto: 'Vi algo errado na gira de ontem' })).json.relatos[0].editadoEm, null);
  // Root vê todos, com o nome; os outros não leem nem respondem.
  const doRoot = await lista(ADMIN);
  assert.equal(doRoot.length, 2);
  assert.ok(doRoot.find((c) => c.id === id).autorNome, 'root vê o nome');
  assert.equal((await api('POST', '/api/giras', USER, { acao: 'condutaLer', id })).status, 403);
  assert.equal((await api('POST', '/api/giras', USER, { acao: 'condutaResponder', id, resposta: 'x' })).status, 403);
  // Comissão: o root cadastra quem entra (o perfil Admin perfil sozinho não basta). Quem entra lê todos com o nome e
  // responde; não liga o bloco, não exclui nem mexe na comissão.
  await api('POST', '/api/pessoas', ADMIN, { nome: 'Cd Comissao', funcao: 'senha' });
  const comPessoa = (await api('GET', '/api/pessoas', ADMIN)).json.find((p) => p.nome === 'Cd Comissao');
  assert.equal((await api('POST', '/api/usuarios', ADMIN, { pessoaId: comPessoa.id, email: 'cdcomissao@corrente.org', senha: 'senha-forte-7', papel: 'admin_perfil' })).status, 200);
  const COM = (await api('POST', '/api/auth/entrar', null, { email: 'cdcomissao@corrente.org', senha: 'senha-forte-7' })).json.token;
  const comissao = (t, pessoaId, incluir) => api('POST', '/api/giras', t, { acao: 'condutaComissao', pessoaId, incluir });
  assert.deepEqual((await api('GET', '/api/giras?lista=conduta', COM)).json, { ativa: true, relatos: [] }, 'fora da comissão: só os próprios');
  assert.equal((await comissao(USER, comPessoa.id, true)).status, 403);
  assert.equal((await comissao(ADMIN, comPessoa.id, 'sim')).status, 400);
  assert.equal((await comissao(ADMIN, 'nao-e-id', true)).status, 400);
  const posta = (await comissao(ADMIN, comPessoa.id, true)).json;
  assert.ok(posta.membros.includes(comPessoa.id), 'o root vê quem está na comissão');
  assert.equal((await comissao(ADMIN, comPessoa.id, true)).json.membros.filter((x) => x === comPessoa.id).length, 1, 'sem repetir');
  const doComTudo = (await api('GET', '/api/giras?lista=conduta', COM)).json;
  assert.equal(doComTudo.comissao, true);
  assert.equal(doComTudo.membros, undefined, 'só o root recebe a lista da comissão');
  const doCom = doComTudo.relatos;
  assert.equal(doCom.length, 2);
  assert.ok(doCom.find((c) => c.id === id).autorNome, 'a comissão vê o nome');
  assert.equal((await comissao(COM, comPessoa.id, false)).status, 403, 'só o root mexe na comissão');
  assert.equal((await ativar(COM, false)).status, 403, 'só o root liga e desliga');
  assert.equal((await api('POST', '/api/giras', COM, { acao: 'condutaExcluir', id })).status, 403, 'só o root exclui');
  assert.equal((await api('POST', '/api/giras', COM, { acao: 'condutaResponder', id, resposta: 'antes de ler' })).status, 400, 'responder só depois de lido');
  assert.ok((await api('POST', '/api/giras', COM, { acao: 'condutaLer', id })).json.relatos.find((c) => c.id === id).lidoEm);
  assert.equal((await relato(USER, { id, texto: 'depois de lido' })).status, 400, 'lido: não edita mais');
  // Rascunho: a pessoa não vê; publicada: vê e não muda mais.
  assert.equal((await api('POST', '/api/giras', ADMIN, { acao: 'condutaResponder', id, resposta: '', publicar: true })).status, 400);
  await api('POST', '/api/giras', COM, { acao: 'condutaResponder', id, resposta: 'Rascunho' });
  assert.equal((await lista(ADMIN)).find((c) => c.id === id).resposta, 'Rascunho', 'a comissão vê o mesmo rascunho');
  const semResposta = (await lista(USER))[0];
  assert.equal(semResposta.resposta, undefined);
  assert.ok(semResposta.lidoEm);
  await api('POST', '/api/giras', ADMIN, { acao: 'condutaResponder', id, resposta: 'Obrigado, vamos conversar.', publicar: true });
  assert.equal((await lista(USER))[0].resposta, 'Obrigado, vamos conversar.');
  assert.equal((await lista(ana))[0].resposta, undefined, 'a resposta é só de quem abriu');
  assert.equal((await api('POST', '/api/giras', ADMIN, { acao: 'condutaResponder', id, resposta: 'outra' })).status, 400, 'publicada não muda');
  // Sem identificação: grava sem autor; quem mandou não vê na própria lista, e o root vê sem nome.
  assert.equal((await relato(ana, { id, texto: 'x', anonimo: true })).status, 400, 'anônimo não edita');
  const anon = await relato(ana, { texto: 'Prefiro não me identificar', anonimo: true });
  assert.deepEqual(anon.json.relatos.map((c) => c.texto), ['Relato da Ana'], 'o anônimo não volta para quem mandou');
  const anonRoot = (await lista(ADMIN)).find((c) => c.texto === 'Prefiro não me identificar');
  assert.equal(anonRoot.anonimo, true);
  assert.equal(anonRoot.autorNome, '');
  // Cancelar o envio: só quem abriu e só antes de lido; o root exclui qualquer um.
  const cancelar = (t, cid) => api('POST', '/api/giras', t, { acao: 'condutaCancelar', id: cid });
  const outro = (await relato(USER, { texto: 'Mandei sem querer' })).json.relatos.find((c) => c.texto === 'Mandei sem querer').id;
  assert.equal((await cancelar(ana, outro)).status, 400, 'só quem abriu cancela');
  assert.equal((await cancelar(USER, id)).status, 400, 'lido: não cancela mais');
  assert.ok(!(await cancelar(USER, outro)).json.relatos.some((c) => c.id === outro));
  assert.equal((await api('POST', '/api/giras', USER, { acao: 'condutaExcluir', id })).status, 403);
  const tmp = (await relato(ana, { texto: 'Para excluir' })).json.relatos.find((c) => c.texto === 'Para excluir').id;
  assert.ok(!(await api('POST', '/api/giras', ADMIN, { acao: 'condutaExcluir', id: tmp })).json.relatos.some((c) => c.id === tmp));
  // Desligar esconde de novo da corrente; o root continua vendo tudo.
  assert.equal((await ativar(ADMIN, false)).json.relatos.length, 3);
  assert.deepEqual((await api('GET', '/api/giras?lista=conduta', USER)).json, { ativa: false, relatos: [] });
  assert.equal((await lista(COM)).length, 3, 'desligado, a comissão continua vendo');
  // Fora da comissão: com o bloco desligado, não vê mais nada.
  assert.ok(!(await comissao(ADMIN, comPessoa.id, false)).json.membros.includes(comPessoa.id));
  assert.deepEqual((await api('GET', '/api/giras?lista=conduta', COM)).json, { ativa: false, relatos: [] });
});

caso(85, 'CPF do Perfil: cifrado, só a própria pessoa e o root', async () => {
  const chaveAntes = process.env.CPF_CHAVE;
  process.env.CPF_CHAVE = 'chave-de-teste-do-cpf-com-32-letras-ou-mais';
  try {
    await api('POST', '/api/pessoas', ADMIN, { nome: 'Cpf Dona, Cpf Vizinha', funcao: 'cambone' });
    // O admin do Perfil é uma terceira pessoa: quem ganha perfil perde a sessão da corrente (v180), e a vizinha segue comum.
    await api('POST', '/api/pessoas', ADMIN, { nome: 'Cpf Admin', funcao: 'senha' });
    const pes = (await api('GET', '/api/pessoas', ADMIN)).json;
    const dona = pes.find((p) => p.nome === 'Cpf Dona');
    const vizinha = pes.find((p) => p.nome === 'Cpf Vizinha');
    const admPessoa = pes.find((p) => p.nome === 'Cpf Admin');
    const tDona = await entrarComSenha('Cpf Dona');
    const tViz = await entrarComSenha('Cpf Vizinha');
    // Admin do Perfil (vê o perfil de todos), mas não é root.
    assert.equal((await api('POST', '/api/usuarios', ADMIN, { pessoaId: admPessoa.id, email: 'admperfil@corrente.org', senha: 'senha-forte-7', papel: 'admin_perfil' })).status, 200);
    const tAdmPerfil = (await api('POST', '/api/auth/entrar', null, { email: 'admperfil@corrente.org', senha: 'senha-forte-7' })).json.token;

    assert.deepEqual((await api('GET', '/api/auth/cpf', tDona)).json, { tem: false, mascarado: '', atualizadoEm: null });
    assert.equal((await api('POST', '/api/auth/cpf', tDona, { cpf: '111.111.111-11' })).status, 400, 'CPF inválido');
    assert.equal((await api('POST', '/api/auth/cpf', tDona, { cpf: '529.982.247-24' })).status, 400, 'dígito errado');
    const salvo = await api('POST', '/api/auth/cpf', tDona, { cpf: '529.982.247-25' });
    assert.equal(salvo.status, 200, JSON.stringify(salvo.json));
    assert.equal(salvo.json.mascarado, '•••.•••.•••-25');
    assert.ok(!('cpf' in salvo.json), 'salvar não devolve o número');
    assert.ok(!('cpf' in (await api('GET', '/api/auth/cpf', tDona)).json), 'sem ver=1, só mascarado');
    assert.equal((await api('GET', '/api/auth/cpf?ver=1', tDona)).json.cpf, '52998224725');

    // Ninguém mais além do root: nem outra pessoa, nem o admin do Perfil.
    for (const t of [tViz, tAdmPerfil, USER]) {
      assert.equal((await api('GET', `/api/auth/cpf?pessoaId=${dona.id}&ver=1`, t)).status, 403);
      assert.equal((await api('POST', '/api/auth/cpf', t, { pessoaId: dona.id, cpf: '' })).status, 403);
    }
    assert.equal((await api('GET', '/api/auth/cpf', ADMIN)).status, 400, 'root sem cadastro não tem CPF próprio');
    assert.equal((await api('GET', `/api/auth/cpf?pessoaId=${dona.id}&ver=1`, ADMIN)).json.cpf, '52998224725');
    assert.equal((await api('POST', '/api/auth/cpf', ADMIN, { pessoaId: dona.id, cpf: '153.509.460-56' })).json.mascarado, '•••.•••.•••-56');
    assert.equal((await api('GET', '/api/auth/cpf?ver=1', tDona)).json.cpf, '15350946056');

    // No banco, só cifrado; e não vaza pelo perfil de todos nem pela lista de pessoas.
    const noBanco = sql(`select cifrado from pessoas_cpf where pessoa_id = '${dona.id}'`);
    assert.match(noBanco, /^v1\./);
    assert.ok(!noBanco.includes('15350946056'));
    assert.ok(!JSON.stringify((await api('GET', '/api/auth/perfil', ADMIN)).json).includes('15350946056'));
    assert.ok(!JSON.stringify((await api('GET', '/api/pessoas', ADMIN)).json).includes('15350946056'));
    // Texto cifrado copiado para outra pessoa não abre.
    sql(`insert into pessoas_cpf (pessoa_id, cifrado) values ('${vizinha.id}', '${noBanco}')`);
    assert.equal((await api('GET', '/api/auth/cpf', tViz)).status, 500);
    assert.equal((await api('POST', '/api/auth/cpf', tViz, { cpf: '' })).json.tem, false, 'apagar o próprio');

    // Sem a chave no servidor, recusa.
    delete process.env.CPF_CHAVE;
    assert.equal((await api('POST', '/api/auth/cpf', tDona, { cpf: '529.982.247-25' })).status, 503);
    process.env.CPF_CHAVE = 'chave-de-teste-do-cpf-com-32-letras-ou-mais';

    // Excluir a pessoa apaga o CPF.
    assert.equal((await api('DELETE', '/api/pessoas/' + dona.id, ADMIN)).status, 200);
    assert.equal(sql(`select count(*) from pessoas_cpf where pessoa_id = '${dona.id}'`), '0');
  } finally {
    if (chaveAntes === undefined) delete process.env.CPF_CHAVE; else process.env.CPF_CHAVE = chaveAntes;
  }
});

caso(140, 'anamnese: pergunta casada abre com a resposta, limpa ao fechar e sai junto', async () => {
  const pq = (t, b) => api('POST', '/api/auth/anamnese', t, b.acao === 'responder' ? { consentimento: true, ...b } : b);
  const P0 = (await api('GET', '/api/auth/anamnese', ADMIN)).json.perguntas;
  const de = (P, texto) => P.find((q) => q.texto === texto);
  // A migração casou o formulário da casa.
  const convenio = de(P0, 'Se sim, qual seu convênio?');
  assert.deepEqual([convenio.dependeDe, convenio.quando], [de(P0, 'Possui convênio?').id, ['sim']]);
  assert.deepEqual(de(P0, 'Se sim, com sequelas, quais?').quando, ['Sim, com sequelas.']);
  assert.equal(de(P0, 'Cirurgias já realizadas (de qualquer porte):').dependeDe, de(P0, 'Já realizou alguma cirurgia (de qualquer porte)?').id);
  // Cadastro das duas juntas.
  const nova = { acao: 'pergunta', texto: 'Alergia a ervas?', tipo: 'simnao', obrigatoria: false };
  assert.equal((await pq(ADMIN, { ...nova, casada: { texto: 'Qual erva?', quando: [] } })).status, 400);
  assert.equal((await pq(ADMIN, { ...nova, casada: { texto: 'Qual erva?', quando: ['talvez'] } })).status, 400);
  assert.equal((await pq(ADMIN, { ...nova, tipo: 'texto', casada: { texto: 'Qual erva?', quando: ['sim'] } })).status, 400, 'descrição não abre outro campo');
  let r = (await pq(ADMIN, { ...nova, casada: { texto: ' Qual   erva? ', quando: ['sim'] } })).json;
  const [pai, filha] = r.perguntas.slice(-2);
  assert.deepEqual([pai.texto, pai.obrigatoria, filha.texto, filha.tipo, filha.dependeDe, filha.quando], ['Alergia a ervas?', false, 'Qual erva?', 'texto', pai.id, ['sim']]);
  // Respostas: fechou, limpou.
  const C = await entrarComSenha('Ana');
  let m = (await pq(C, { acao: 'responder', respostas: { [pai.id]: 'sim', [filha.id]: 'arruda' } })).json;
  assert.equal(m.minhas[filha.id], 'arruda');
  m = (await pq(C, { acao: 'responder', respostas: { [pai.id]: 'nao', [filha.id]: 'arruda' } })).json;
  assert.deepEqual([m.minhas[pai.id], m.minhas[filha.id]], ['nao', undefined]);
  // Edição: troca a casada sem criar outra; separar e casar de novo.
  r = (await pq(ADMIN, { acao: 'editarPergunta', id: pai.id, texto: pai.texto, obrigatoria: true, casada: { texto: 'Conte mais', quando: ['nao'] } })).json;
  assert.deepEqual(r.perguntas.filter((q) => q.dependeDe === pai.id).map((q) => [q.id, q.texto, q.quando]), [[filha.id, 'Conte mais', ['nao']]]);
  assert.equal(r.perguntas.find((q) => q.id === pai.id).obrigatoria, true);
  r = (await pq(ADMIN, { acao: 'editarPergunta', id: filha.id, texto: 'Solta', dependeDe: null })).json;
  assert.deepEqual([r.perguntas.find((q) => q.id === filha.id).dependeDe, r.perguntas.find((q) => q.id === filha.id).quando], [null, []]);
  assert.equal((await pq(ADMIN, { acao: 'editarPergunta', id: filha.id, texto: 'Solta', dependeDe: de(P0, 'Possui convênio?').id })).status, 400, 'uma casada por pergunta');
  r = (await pq(ADMIN, { acao: 'editarPergunta', id: filha.id, texto: 'Qual erva?', dependeDe: pai.id })).json;
  assert.deepEqual(r.perguntas.find((q) => q.id === filha.id).quando, ['sim']);
  // Excluir a de cima leva a casada.
  r = (await pq(ADMIN, { acao: 'excluirPergunta', id: pai.id })).json;
  assert.ok(!r.perguntas.some((q) => q.id === pai.id || q.id === filha.id));
});

caso(141, 'anamnese: pergunta ligada ao Perfil', async () => {
  const pq = (b) => api('POST', '/api/auth/anamnese', ADMIN, b);
  const P0 = (await api('GET', '/api/auth/anamnese', ADMIN)).json.perguntas;
  const campo = (texto) => P0.find((q) => q.texto === texto).doPerfil;
  assert.deepEqual(['Nome Completo', 'Data de Nascimento', 'Telefone', 'E-mail', 'CPF', 'Profissão'].map(campo), ['nome', 'nascimento', 'celular', 'email', null, null]);
  assert.equal(P0.find((q) => q.texto.includes('contato de emergência')).doPerfil, 'contato');
  assert.equal((await pq({ acao: 'pergunta', texto: 'Nome?', tipo: 'texto', doPerfil: 'cpf' })).status, 400, 'o CPF não sai do Perfil');
  assert.equal((await pq({ acao: 'pergunta', texto: 'Nome?', tipo: 'simnao', doPerfil: 'nome' })).status, 400);
  const q = (await pq({ acao: 'pergunta', texto: 'Seu nome?', tipo: 'texto', doPerfil: 'nome' })).json.perguntas.at(-1);
  assert.equal(q.doPerfil, 'nome');
  const editar = async (b) => (await pq({ acao: 'editarPergunta', id: q.id, texto: 'Seu nome?', ...b })).json.perguntas.find((x) => x.id === q.id).doPerfil;
  assert.equal(await editar({}), 'nome', 'sem o campo, fica como está');
  assert.equal(await editar({ doPerfil: 'email' }), 'email');
  assert.equal(await editar({ doPerfil: null }), null);
  await pq({ acao: 'excluirPergunta', id: q.id });
});

caso(142, 'anamnese: perguntas de saúde novas e consentimento', async () => {
  const pq = (t, b) => api('POST', '/api/auth/anamnese', t, b);
  const { perguntas } = (await api('GET', '/api/auth/anamnese', ADMIN)).json;
  const alergia = perguntas.find((q) => q.texto === 'Tem alergia a ervas, alimentos, fumaça ou perfume?');
  const qual = perguntas.find((q) => q.dependeDe === alergia.id);
  assert.deepEqual([alergia.tipo, alergia.obrigatoria, qual.tipo, qual.quando], ['simnao', true, 'texto', ['sim']]);
  assert.equal(perguntas.find((q) => q.texto === 'Está grávida ou pode estar?').obrigatoria, false);
  assert.equal(perguntas.filter((q) => q.texto === 'Tem diabetes?').length, 1);
  // Quem ainda não autorizou não salva; autoriza uma vez e fica guardado.
  const C = await entrarComSenha('Ana');
  await pq(C, { acao: 'retirarConsentimento' });
  assert.equal((await pq(C, { acao: 'responder', respostas: { [alergia.id]: 'nao' } })).status, 400);
  assert.equal((await pq(C, { acao: 'responder', respostas: { [alergia.id]: 'nao' }, consentimento: 'sim' })).status, 400);
  let m = (await pq(C, { acao: 'responder', respostas: { [alergia.id]: 'sim', [qual.id]: 'arruda' }, consentimento: true })).json;
  assert.equal(m.minhas[qual.id], 'arruda');
  assert.ok(m.consentimento.em && m.consentimento.versao >= 1);
  assert.equal(m.consentimentos, undefined, 'a corrente não vê a autorização dos outros');
  assert.equal((await pq(C, { acao: 'responder', respostas: { [alergia.id]: 'nao' } })).status, 200, 'não pede de novo');
  const id = m.consentimento.pessoaId;
  assert.ok((await api('GET', '/api/auth/anamnese', ADMIN)).json.consentimentos.some((c) => c.pessoaId === id));
  // Retirar apaga as respostas só dela.
  m = (await pq(C, { acao: 'retirarConsentimento' })).json;
  assert.deepEqual([m.minhas, m.consentimento], [{}, null]);
  assert.ok(!(await api('GET', '/api/auth/anamnese', ADMIN)).json.todas.some((r) => r.pessoaId === id));
});
