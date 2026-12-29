// Testes de integração da API: login, sessões, senhas, perfis de acesso, Admin root, ver como e cadastro pelo login.
// Roda pelo test/api.test.js (ordem e banco compartilhados): veja test/api/contexto.js.

import { entrarComSenha, caso, assert, sql, api, base, ADMIN, USER, RESP, tokenCorrente, tokenAluno, definirUser, MIGRACOES, emitirTokenCorrente } from './contexto.js';

caso(7, 'login: senha certa, errada e bloqueio', async () => {
  // Usuário é uma pessoa da corrente: sem escolher a pessoa, não cria.
  assert.equal((await api('POST', '/api/usuarios', ADMIN, { email: 'user@corrente.org', nome: 'Zé', senha: 'senha-do-ze', papel: 'usuario' })).status, 400);
  await api('POST', '/api/pessoas', ADMIN, { nome: 'Zé', funcao: 'senha' });
  const zePessoa = (await api('GET', '/api/pessoas', ADMIN)).json.find((p) => p.nome === 'Zé');
  const criado = await api('POST', '/api/usuarios', ADMIN, { email: 'user@corrente.org', pessoaId: zePessoa.id, senha: 'senha-do-ze', papel: 'usuario' });
  assert.equal(criado.status, 200, JSON.stringify(criado.json));
  assert.equal((await api('POST', '/api/usuarios', ADMIN, { email: 'outro@corrente.org', pessoaId: zePessoa.id, senha: 'senha-do-ze', papel: 'usuario' })).json.erro, 'Essa pessoa já tem um usuário.');
  const errado = await api('POST', '/api/auth/entrar', null, { email: 'user@corrente.org', senha: 'nao' });
  assert.equal(errado.status, 401);
  assert.equal((await api('POST', '/api/auth/entrar', null, { email: 'ninguem@x.org', senha: 'nao' })).status, 404, 'e-mail sem cadastro: diz que não achou');
  const ok = await api('POST', '/api/auth/entrar', null, { email: ' USER@corrente.org ', senha: 'senha-do-ze' });
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.json.usuario.permissoes, ['pessoas:ler', 'giras:ler', 'pessoas:ver', 'historico:ver', 'escala:completa', 'ervas:escolher', 'oferendas:doar', 'guias:pedir', 'perfil:ver', 'amaci:ver', 'fotos:ver']);
  definirUser(ok.json.token);
  // 3 senhas erradas bloqueiam por 15 minutos, mesmo com a senha certa depois (um aluno, para não travar o Zé).
  const alvoId = (await api('POST', '/api/pessoas', ADMIN, { acao: 'alunos', nome: 'Aluno Alvo', celular: '11966665555' })).json.alunos.find((a) => a.nome === 'Aluno Alvo').id;
  assert.equal((await api('POST', '/api/usuarios', ADMIN, { acao: 'pinAluno', alunoId: alvoId, senha: '13572468' })).status, 200);
  const alvo = (senha) => api('POST', '/api/auth/entrar', null, { email: '(11) 96666-5555', senha });
  assert.equal((await alvo('000000')).status, 401);
  assert.equal((await alvo('000001')).status, 401);
  assert.equal((await alvo('000002')).status, 429);
  assert.equal((await alvo('13572468')).status, 429, 'bloqueado mesmo com a senha certa');
  await api('POST', '/api/pessoas', ADMIN, { acao: 'excluirAluno', id: alvoId });
  sql(`delete from login_falhas where email = 'pina:${alvoId}'`);
  assert.equal((await alvo('13572468')).status, 200, 'ex-aluno continua entrando');
  await api('POST', '/api/pessoas', ADMIN, { acao: 'aluno', id: alvoId, bloqueado: true });
  assert.equal((await alvo('13572468')).status, 403, 'bloqueado não entra');
  await api('POST', '/api/pessoas', ADMIN, { acao: 'apagarAluno', id: alvoId });
});

caso(8, 'sem login: 401; token inválido ou adulterado: 401', async () => {
  assert.equal((await api('GET', '/api/pessoas')).status, 401);
  assert.equal((await api('GET', '/api/pessoas', 'lixo')).status, 401);
  const [corpo, ass] = ADMIN.split('.');
  const falso = Buffer.from(JSON.stringify({ u: JSON.parse(Buffer.from(corpo, 'base64url')).u, v: 1, exp: 9e9 })).toString('base64url');
  assert.equal((await api('GET', '/api/pessoas', falso + '.' + ass)).status, 401);
});

caso(9, '/api/auth/me mostra papel e permissões', async () => {
  const a = await api('GET', '/api/auth/me', ADMIN);
  assert.equal(a.status, 200);
  assert.equal(a.json.papel, 'root');
  assert.ok(a.json.permissoes.includes('giras:sortear'));
  const u = await api('GET', '/api/auth/me', USER);
  assert.equal(u.json.papel, 'usuario');
  assert.deepEqual(u.json.permissoes, ['pessoas:ler', 'giras:ler', 'pessoas:ver', 'historico:ver', 'escala:completa', 'ervas:escolher', 'oferendas:doar', 'guias:pedir', 'perfil:ver', 'amaci:ver', 'fotos:ver']);
});

caso(25, 'perfil para quem já é da corrente: entra pelo login da corrente e já abre com o perfil', async () => {
  await api('POST', '/api/pessoas', ADMIN, { nome: 'Admin Pessoa', funcao: 'senha' });
  const pe = (await api('GET', '/api/pessoas', ADMIN)).json.find((p) => p.nome === 'Admin Pessoa');
  await api('POST', '/api/auth/perfil', ADMIN, { pessoaId: pe.id, info: { email: 'adm2@corrente.org' } });
  await api('POST', '/api/usuarios', ADMIN, { acao: 'pin', pessoaId: pe.id, senha: '13572468' });
  // A sessão da corrente aberta antes de ganhar o perfil cai (entra de novo para abrir com o perfil).
  const antes = await tokenCorrente('Admin Pessoa');
  assert.equal((await api('GET', '/api/auth/me', antes)).json.papel, 'corrente');
  // Só quem está na corrente: sem a pessoa, não dá acesso.
  assert.equal((await api('POST', '/api/usuarios', ADMIN, { papel: 'admin' })).status, 400);
  const dado = await api('POST', '/api/usuarios', ADMIN, { pessoaId: pe.id, papel: 'admin' });
  assert.equal(dado.status, 200, JSON.stringify(dado.json));
  const u = dado.json.find((x) => x.pessoaId === pe.id);
  assert.equal(u.email, null, 'sem e-mail próprio');
  assert.equal((await api('GET', '/api/auth/me', antes)).status, 401);
  // Entra como sempre (e-mail do Perfil e a senha de números) e já é admin.
  const ent = (await api('POST', '/api/auth/entrar', null, { email: 'adm2@corrente.org', senha: '13572468' })).json;
  assert.equal(ent.usuario.papel, 'admin');
  assert.equal(ent.usuario.pessoaId, pe.id);
  assert.equal((await api('POST', '/api/giras/2027-05-01', ent.token, { acao: 'sortear' })).status, 200, 'admin sorteia');
  await api('DELETE', '/api/giras/2027-05-01', ADMIN);
  // A aba Usuários é só do admin root; e não tem senha própria para trocar.
  assert.equal((await api('GET', '/api/usuarios', ent.token)).status, 403);
  assert.equal((await api('POST', '/api/auth/senha', ent.token, { atual: '13572468', nova: 'outra-senha-9' })).status, 400);
  assert.equal((await api('PATCH', '/api/usuarios/' + u.id, ADMIN, { senha: 'senha-forte-9' })).status, 400);
  assert.equal((await api('PATCH', '/api/usuarios/' + u.id, ADMIN, { pessoaId: '' })).status, 400);
  // O root limpar a senha da pessoa derruba a sessão do perfil, como a da corrente.
  await api('POST', '/api/usuarios', ADMIN, { acao: 'pin', pessoaId: pe.id, limpar: true });
  assert.equal((await api('GET', '/api/auth/me', ent.token)).status, 401);
  // Sem o perfil, volta a entrar como corrente.
  await api('DELETE', '/api/usuarios/' + u.id, ADMIN);
  await api('POST', '/api/usuarios', ADMIN, { acao: 'pin', pessoaId: pe.id, senha: '13572468' });
  assert.equal((await api('POST', '/api/auth/entrar', null, { email: 'adm2@corrente.org', senha: '13572468' })).json.usuario.papel, 'corrente');
});

caso(26, 'gestão de usuários: só admin root, com travas', async () => {
  assert.equal((await api('GET', '/api/usuarios', USER)).status, 403);
  await api('POST', '/api/pessoas', ADMIN, { nome: 'Novo', funcao: 'senha' });
  const pNovo = (await api('GET', '/api/pessoas', ADMIN)).json.find((p) => p.nome === 'Novo');
  const novo = await api('POST', '/api/usuarios', ADMIN, { email: 'Novo@Corrente.org', pessoaId: pNovo.id, senha: '12345678', papel: 'usuario' });
  assert.equal(novo.status, 200, JSON.stringify(novo.json));
  assert.equal(novo.json.length, 5, "root, Zé, admin oferendas, admin curimba e o novo");
  assert.ok(!('sessaoVersao' in novo.json[0]) && !('senhaHash' in novo.json[0]));
  assert.equal((await api('POST', '/api/usuarios', ADMIN, { email: 'novo@corrente.org', pessoaId: pNovo.id, senha: '12345678', papel: 'usuario' })).status, 400);
  assert.equal((await api('POST', '/api/usuarios', ADMIN, { email: 'z@z.org', pessoaId: pNovo.id, senha: '1', papel: 'usuario' })).status, 400);
  // O nome do usuário é sempre o do cadastro de pessoas.
  const nu = novo.json.find((u) => u.email === 'novo@corrente.org');
  assert.equal((await api('PATCH', '/api/usuarios/' + nu.id, ADMIN, { nome: 'Outro nome' })).status, 400);
  await api('PATCH', '/api/pessoas/' + pNovo.id, ADMIN, { nome: 'Novo Silva' });
  assert.equal((await api('GET', '/api/usuarios', ADMIN)).json.find((u) => u.id === nu.id).nome, 'Novo Silva');
  // Dar acesso: só a quem está na corrente, até o root (v180). Um root que já existe pode ficar sem cadastro.
  assert.match((await api('POST', '/api/usuarios', ADMIN, { email: 'root2@corrente.org', nome: 'Suporte TI', senha: '12345678', papel: 'root' })).json.erro, /pessoa da corrente/);
  await api('POST', '/api/pessoas', ADMIN, { nome: 'Root Pessoa', funcao: 'senha' });
  const pr = (await api('GET', '/api/pessoas', ADMIN)).json.find((p) => p.nome === 'Root Pessoa');
  const root2 = await api('POST', '/api/usuarios', ADMIN, { email: 'root2@corrente.org', pessoaId: pr.id, senha: '12345678', papel: 'root' });
  assert.equal(root2.status, 200, JSON.stringify(root2.json));
  const r2 = root2.json.find((u) => u.email === 'root2@corrente.org');
  assert.deepEqual([r2.nome, r2.pessoaId, r2.papel], ['Root Pessoa', pr.id, 'root']);
  // No root a pessoa é opcional: desliga e liga de novo.
  const des = (await api('PATCH', '/api/usuarios/' + r2.id, ADMIN, { pessoaId: '' })).json;
  assert.equal(des.pessoaId, null, JSON.stringify(des));
  assert.equal((await api('PATCH', '/api/usuarios/' + r2.id, ADMIN, { papel: 'usuario' })).status, 400, 'sem cadastro só pode ser root');
  assert.equal((await api('PATCH', '/api/usuarios/' + r2.id, ADMIN, { nome: 'Suporte' })).json.nome, 'Suporte');
  assert.equal((await api('PATCH', '/api/usuarios/' + r2.id, ADMIN, { pessoaId: nu.pessoaId })).status, 400, 'a pessoa do Novo já tem usuário');
  const lig = (await api('PATCH', '/api/usuarios/' + r2.id, ADMIN, { pessoaId: pr.id })).json;
  assert.deepEqual([lig.nome, lig.pessoaId, lig.papel], ['Root Pessoa', pr.id, 'root']);
  assert.equal((await api('PATCH', '/api/usuarios/' + nu.id, ADMIN, { pessoaId: '' })).status, 400, 'quem não é root não fica sem cadastro');
  await api('DELETE', '/api/usuarios/' + r2.id, ADMIN);

  const eu = (await api('GET', '/api/auth/me', ADMIN)).json;
  assert.equal((await api('PATCH', '/api/usuarios/' + eu.id, ADMIN, { papel: 'usuario' })).status, 400);
  assert.equal((await api('DELETE', '/api/usuarios/' + eu.id, ADMIN)).status, 400);

  const user = novo.json.find((u) => u.email === 'novo@corrente.org');
  const tokNovo = (await api('POST', '/api/auth/entrar', null, { email: 'novo@corrente.org', senha: '12345678' })).json.token;
  assert.equal((await api('GET', '/api/auth/me', tokNovo)).status, 200);
  // Mudar o perfil encerra as sessões abertas daquela pessoa.
  assert.equal((await api('PATCH', '/api/usuarios/' + user.id, ADMIN, { papel: 'admin' })).json.papel, 'admin');
  assert.equal((await api('GET', '/api/auth/me', tokNovo)).status, 401);
  // Admin redefine a senha.
  assert.equal((await api('PATCH', '/api/usuarios/' + user.id, ADMIN, { senha: 'outra-senha' })).status, 200);
  assert.equal((await api('POST', '/api/auth/entrar', null, { email: 'novo@corrente.org', senha: 'outra-senha' })).status, 200);
  assert.equal((await api('DELETE', '/api/usuarios/' + user.id, ADMIN)).status, 200);
  assert.equal(sql("select count(*) from usuarios where email = 'novo@corrente.org'"), '0');
});

caso(27, 'trocar a própria senha encerra as outras sessões', async () => {
  const outra = (await api('POST', '/api/auth/entrar', null, { email: 'user@corrente.org', senha: 'senha-do-ze' })).json.token;
  assert.equal((await api('POST', '/api/auth/senha', USER, { atual: 'errada', nova: 'nova-senha-ze' })).status, 400);
  const r = await api('POST', '/api/auth/senha', USER, { atual: 'senha-do-ze', nova: 'nova-senha-ze' });
  assert.equal(r.status, 200);
  assert.equal((await api('GET', '/api/auth/me', outra)).status, 401);
  assert.equal((await api('GET', '/api/auth/me', r.json.token)).status, 200);
  definirUser(r.json.token);
});

caso(29, 'palavra-passe cpj e alunos acabou; a sessão da corrente lê mas não administra', async () => {
  await api('POST', '/api/pessoas', ADMIN, { nome: 'Dona Maria, Maria, Lúcia', funcao: 'senha' });
  for (const email of ['cpj', ' CPJ ', 'corrente-cpj', 'alunos']) {
    const r = await api('POST', '/api/auth/entrar', null, { email, senha: 'Lúcia' });
    assert.equal(r.status, 400, email);
    assert.match(r.json.erro, /palavra-passe acabou/);
    assert.equal(r.json.token, undefined);
  }
  // Sessão antiga do acesso da corrente (sem a pessoa) pede para entrar de novo.
  assert.equal((await api('GET', '/api/auth/me', await emitirTokenCorrente('Lúcia'))).status, 401);
  const tok = await tokenCorrente('Dona Maria');
  const me = (await api('GET', '/api/auth/me', tok)).json;
  assert.equal(me.nome, 'Dona Maria');
  assert.equal(me.corrente, true);
  assert.equal((await api('GET', '/api/giras', tok)).status, 200);
  assert.equal((await api('POST', '/api/pessoas', tok, { nome: 'X', funcao: 'medium' })).status, 403);
  assert.equal((await api('GET', '/api/usuarios', tok)).status, 403);
  assert.equal((await api('POST', '/api/auth/senha', tok, { atual: 'x', nova: 'yyyyyyyy' })).status, 400);
});

caso(36, 'acesso da corrente: tudo o que a pessoa preencheu aparece quando ela entra', async () => {
  const lista = (await api('GET', '/api/ervas', ADMIN)).json;
  const erva = lista.ervas[0];
  const lucia = (await api('GET', '/api/pessoas', ADMIN)).json.find((p) => p.nome === 'Lúcia');
  // Pedido antigo, gravado com o nome digitado (antes de ligar à pessoa).
  sql(`insert into ervas_escolhas (pessoa_chave, pessoa_nome, erva_id, quantidade) values ('n:lucia', 'lucia', '${erva.id}', 2)`);
  // O admin faz um pedido por ela: vai para o cadastro da pessoa.
  await api('POST', '/api/ervas', ADMIN, { acao: 'config', aberta: true });
  // Ela entra pelo celular e a senha: o login junta no cadastro o que estava só com o nome.
  await api('POST', '/api/auth/perfil', ADMIN, { pessoaId: lucia.id, info: { celular: '11977776666' } });
  assert.equal((await api('POST', '/api/usuarios', ADMIN, { acao: 'pin', pessoaId: lucia.id, senha: '24682468' })).status, 200);
  const tok = (await api('POST', '/api/auth/entrar', null, { email: '(11) 97777-6666', senha: '24682468' })).json.token;
  const minhas = (await api('GET', '/api/ervas', tok)).json.minhas;
  assert.deepEqual(minhas, [{ ervaId: erva.id, quantidade: 2 }], 'o pedido antigo aparece para ela');
  assert.equal(sql("select count(*) from ervas_escolhas where pessoa_chave = 'n:lucia'"), '0');
  assert.equal(sql(`select count(*) from ervas_escolhas where pessoa_chave = 'p:${lucia.id}'`), '1');
  // Renomear a pessoa não perde o que ela preencheu.
  await api('PATCH', '/api/pessoas/' + lucia.id, ADMIN, { nome: 'Lúcia Helena' });
  const tok2 = (await tokenCorrente('Lúcia Helena'));
  assert.deepEqual((await api('GET', '/api/ervas', tok2)).json.minhas, [{ ervaId: erva.id, quantidade: 2 }]);
  assert.equal((await api('GET', '/api/ervas', ADMIN)).json.pedidos.pessoas.find((p) => p.chave === 'p:' + lucia.id).nome, 'Lúcia Helena');
});

caso(45, 'entrada na corrente: só o admin root altera', async () => {
  const ps = (await api('GET', '/api/pessoas', ADMIN)).json;
  const p = ps[0];
  assert.equal((await api('PATCH', '/api/pessoas/' + p.id, ADMIN, { entrada: '2026-02-30' })).status, 400);
  assert.equal((await api('PATCH', '/api/pessoas/' + p.id, ADMIN, { entrada: '2026-03-01' })).json.entrada, '2026-03-01');
  assert.equal((await api('PATCH', '/api/pessoas/' + p.id, USER, { entrada: '2026-03-01' })).status, 403);
  assert.equal((await api('PATCH', '/api/pessoas/' + p.id, ADMIN, { entrada: null })).json.entrada, null);
});

caso(46, 'perfis no banco: o root cria um perfil, marca as abas e as permissões valem na hora', async () => {
  const perfis = (await api('GET', '/api/usuarios?lista=perfis', ADMIN)).json;
  assert.ok(['root', 'admin', 'usuario', 'admin_oferendas', 'admin_curimba', 'admin_perfil', 'corrente'].every((k) => perfis.some((f) => f.chave === k)));
  assert.ok(!perfis.some((f) => f.chave === 'admin_ervas'), 'o Admin ervas saiu (v133)');
  assert.equal((await api('GET', '/api/usuarios?lista=perfis', USER)).status, 403);
  const criado = (await api('POST', '/api/usuarios', ADMIN, { acao: 'perfil', nome: 'Admin giras', abas: { gira: { editar: true } } })).json;
  const ag = criado.find((f) => f.nome === 'Admin giras');
  assert.deepEqual(ag.abas.gira, { ver: true, editar: true }, 'editar inclui ver');
  assert.equal((await api('POST', '/api/usuarios', ADMIN, { acao: 'perfil', nome: 'admin giras' })).status, 400, 'nome repetido');
  await api('POST', '/api/pessoas', ADMIN, { nome: 'Gil Giras', funcao: 'senha' });
  const pe = (await api('GET', '/api/pessoas', ADMIN)).json.find((p) => p.nome === 'Gil Giras');
  assert.equal((await api('POST', '/api/usuarios', ADMIN, { pessoaId: pe.id, email: 'gil@corrente.org', senha: 'senha-forte-9', papel: ag.chave })).status, 200);
  assert.equal((await api('POST', '/api/usuarios', ADMIN, { pessoaId: pe.id, email: 'gil2@corrente.org', senha: 'senha-forte-9', papel: 'corrente' })).status, 400, 'corrente não é perfil de usuário');
  const gil = (await api('POST', '/api/auth/entrar', null, { email: 'gil@corrente.org', senha: 'senha-forte-9' })).json.token;
  const me = (await api('GET', '/api/auth/me', gil)).json;
  assert.equal(me.papelNome, 'Admin giras');
  assert.ok(me.permissoes.includes('giras:sortear') && !me.permissoes.includes('historico:ver'));
  assert.equal((await api('GET', '/api/ervas', gil)).status, 403);
  // O root libera Ervas: vale na próxima chamada, sem entrar de novo.
  await api('POST', '/api/usuarios', ADMIN, { acao: 'perfil', chave: ag.chave, abas: { gira: { editar: true }, ervas: { ver: true } } });
  assert.equal((await api('GET', '/api/ervas', gil)).status, 200);
  assert.equal((await api('POST', '/api/usuarios', ADMIN, { acao: 'perfil', chave: 'root', abas: {} })).status, 400);
  assert.equal((await api('POST', '/api/usuarios', ADMIN, { acao: 'excluirPerfil', chave: 'admin' })).status, 400);
  assert.equal((await api('POST', '/api/usuarios', ADMIN, { acao: 'excluirPerfil', chave: ag.chave })).status, 400, 'ainda tem usuário');
  const gilU = (await api('GET', '/api/usuarios', ADMIN)).json.find((u) => u.email === 'gil@corrente.org');
  await api('DELETE', '/api/usuarios/' + gilU.id, ADMIN);
  assert.equal((await api('POST', '/api/usuarios', ADMIN, { acao: 'excluirPerfil', chave: ag.chave })).status, 200);
});

caso(47, 'senha da corrente (PIN): cria uma vez, entra pelo celular com ela, o root troca', async () => {
  await api('POST', '/api/pessoas', ADMIN, { nome: 'Penha Pin', funcao: 'medium' });
  const entrar = (senha) => api('POST', '/api/auth/entrar', null, { email: '(11) 95555-4444', senha });
  const t1 = await tokenCorrente('Penha Pin');
  assert.ok(t1);
  assert.equal((await api('GET', '/api/auth/me', t1)).json.temSenha, false);
  assert.equal((await api('POST', '/api/auth/criarSenha', t1, { senha: '12' })).status, 400);
  assert.equal((await api('POST', '/api/auth/criarSenha', t1, { senha: 'abcd' })).status, 400);
  assert.equal((await api('POST', '/api/auth/criarSenha', ADMIN, { senha: '1234' })).status, 400, 'só o acesso da corrente');
  // Para criar a senha, o celular digitado tem de bater com o do cadastro (Perfil); sem celular no cadastro, não cria.
  assert.match((await api('POST', '/api/auth/criarSenha', t1, { senha: '432143' })).json.erro, /Atualize o app/, 'app antigo (sem o campo celular)');
  assert.match((await api('POST', '/api/auth/criarSenha', t1, { senha: '432143', celular: '' })).json.erro, /celular com DDD/, 'celular em branco');
  assert.match((await api('POST', '/api/auth/criarSenha', t1, { senha: '432143', celular: '11987654321' })).json.erro, /não está no cadastro/);
  const penha = (await api('GET', '/api/pessoas', ADMIN)).json.find((p) => p.nome === 'Penha Pin').id;
  await api('POST', '/api/auth/perfil', ADMIN, { pessoaId: penha, info: { celular: '11955554444' } });
  assert.match((await api('POST', '/api/auth/criarSenha', t1, { senha: '432143', celular: '11912345678' })).json.erro, /não confere/);
  assert.equal((await api('GET', '/api/auth/me', t1)).json.temSenha, false, 'celular errado não cria');
  const c = await api('POST', '/api/auth/criarSenha', t1, { senha: '432143', celular: '(11) 5555-4444' });   // sem o 9 também confere
  assert.equal(c.status, 200);
  assert.equal((await api('GET', '/api/auth/me', t1)).status, 401, 'a sessão antiga caiu');
  const t2 = c.json.token;
  assert.equal((await api('GET', '/api/auth/me', t2)).json.temSenha, true);
  assert.equal((await api('POST', '/api/auth/criarSenha', t2, { senha: '999999', celular: '11955554444' })).status, 400, 'só cria uma vez');
  assert.equal((await entrar('')).status, 400, 'com senha, pede a senha');
  assert.equal((await entrar('000000')).status, 401);
  assert.ok((await entrar('432143')).json.token);
  // Root vê quem tem senha (sem a senha) e troca.
  const lista = (await api('GET', '/api/usuarios?lista=senhas', ADMIN)).json;
  const pe = lista.find((x) => x.nome === 'Penha Pin');
  assert.equal(pe.temSenha, true);
  assert.ok(!JSON.stringify(lista).includes('scrypt'));
  assert.equal((await api('POST', '/api/usuarios', ADMIN, { acao: 'pin', pessoaId: pe.pessoaId, senha: '12a4' })).status, 400);
  assert.equal((await api('POST', '/api/usuarios', USER, { acao: 'pin', pessoaId: pe.pessoaId, senha: '5555' })).status, 403);
  assert.equal((await api('POST', '/api/usuarios', ADMIN, { acao: 'pin', pessoaId: pe.pessoaId, senha: '55556666' })).status, 200);
  assert.equal((await entrar('432143')).status, 401);
  assert.ok((await entrar('55556666')).json.token);
});

caso(70, 'ver como: o root vê o app como uma pessoa ou um aluno, só leitura; os outros não', async () => {
  const comVerComo = async (token, alvo, metodo = 'GET', rota = '/api/auth/me', corpo) => {
    const r = await fetch(base + rota, { method: metodo, body: corpo ? JSON.stringify(corpo) : undefined,
      headers: { Authorization: 'Bearer ' + token, 'X-Ver-Como': alvo, ...(corpo ? { 'Content-Type': 'application/json' } : {}) } });
    return { status: r.status, json: await r.json().catch(() => null) };
  };
  const ana = (await api('GET', '/api/pessoas', ADMIN)).json.find((p) => p.nome === 'Ana');
  const t09 = (await api('GET', '/api/pessoas?lista=alunos', ADMIN)).json.turmas.find((t) => t.nome === 'Turma 09').id;
  await api('POST', '/api/pessoas', ADMIN, { acao: 'alunos', nome: 'Aluno Visto', turmaId: t09 });
  const aluno = (await api('GET', '/api/pessoas?lista=alunos', ADMIN)).json.alunos.find((a) => a.nome === 'Aluno Visto');
  const comoAna = (await comVerComo(ADMIN, 'p:' + ana.id)).json;
  assert.equal(comoAna.nome, 'Ana');
  assert.equal(comoAna.papel, 'corrente');
  assert.ok(!comoAna.permissoes.includes('usuarios:gerenciar'), 'com as permissões da pessoa');
  const comoAluno = (await comVerComo(ADMIN, 'a:' + aluno.id)).json;
  assert.equal(comoAluno.nome, 'Aluno Visto');
  assert.equal(comoAluno.grupo, 'alunos');
  // Só leitura: qualquer gravação é recusada.
  assert.equal((await comVerComo(ADMIN, 'p:' + ana.id, 'POST', '/api/giras', { acao: 'oracao', texto: 'teste' })).status, 403);
  assert.equal((await comVerComo(ADMIN, 'x:123')).status, 400);
  assert.equal((await comVerComo(ADMIN, 'p:00000000-0000-4000-8000-000000000000')).status, 404);
  // Quem não é root: o cabeçalho é ignorado.
  assert.notEqual((await comVerComo(USER, 'p:' + ana.id)).json.nome, 'Ana');
});

caso(71, 'aluno com o acesso bloqueado: não entra e a sessão aberta cai; desbloquear devolve', async () => {
  const t09 = (await api('GET', '/api/pessoas?lista=alunos', ADMIN)).json.turmas.find((t) => t.nome === 'Turma 09').id;
  await api('POST', '/api/pessoas', ADMIN, { acao: 'alunos', nome: 'Aluno Bloqueado', turmaId: t09 });
  const aluno = await tokenAluno('aluno bloqueado');
  const id = (await api('GET', '/api/pessoas?lista=alunos', ADMIN)).json.alunos.find((a) => a.nome === 'Aluno Bloqueado').id;
  const bloq = (v) => api('POST', '/api/pessoas', ADMIN, { acao: 'aluno', id, bloqueado: v });
  assert.equal((await api('GET', '/api/auth/me', aluno)).status, 200);
  assert.equal((await api('POST', '/api/pessoas', ADMIN, { acao: 'aluno', id, bloqueado: 'sim' })).status, 400);
  assert.equal((await api('POST', '/api/pessoas', USER, { acao: 'aluno', id, bloqueado: true })).status, 403, 'só quem edita Alunos');
  const r = (await bloq(true)).json;
  assert.equal(r.alunos.find((a) => a.id === id).bloqueado, true);
  const me = await api('GET', '/api/auth/me', aluno);
  assert.equal(me.status, 401);
  assert.match(me.json.erro, /bloqueado/);
  await bloq(false);
  assert.equal((await api('GET', '/api/auth/me', aluno)).status, 200, 'desbloqueado: a mesma sessão volta a valer');
  await api('POST', '/api/pessoas', ADMIN, { acao: 'excluirAluno', id });
});

caso(89, 'Criar cadastro começa pelo CPF: quem já tem cadastro só entra ou cria a senha', async () => {
  const chaveAntes = process.env.CPF_CHAVE;
  process.env.CPF_CHAVE = 'chave-de-teste-do-cpf-com-32-letras-ou-mais';
  const cad = (b) => api('POST', '/api/auth/cadastrar', null, b);
  const CIDA = '100.007.919-89';
  const ALUNO = '10001583816';
  try {
    // Pessoa da corrente com o CPF gravado sem hash (como os de antes da v130): a busca preenche.
    await api('POST', '/api/pessoas', ADMIN, { nome: 'Cida Cpf', funcao: 'medium' });
    const cida = (await api('GET', '/api/pessoas', ADMIN)).json.find((p) => p.nome === 'Cida Cpf').id;
    await api('POST', '/api/auth/perfil', ADMIN, { pessoaId: cida, info: { celular: '11944443333' } });
    assert.equal((await api('POST', '/api/auth/cpf', ADMIN, { pessoaId: cida, cpf: CIDA })).status, 200);
    sql(`update pessoas_cpf set hash = '' where pessoa_id = '${cida}'`);

    assert.equal((await cad({ cpf: '111.111.111-11', verificar: true })).status, 400, 'CPF inválido');
    assert.deepEqual((await cad({ cpf: ALUNO, verificar: true })).json, { existe: false });
    assert.deepEqual((await cad({ cpf: CIDA, verificar: true })).json, { existe: true, temSenha: false, confirmar: 'celular' });
    assert.notEqual(sql(`select hash from pessoas_cpf where pessoa_id = '${cida}'`), '', 'a busca preencheu o hash');

    // Não cria outro cadastro com o mesmo CPF.
    const dup = await cad({ nome: 'Outra Pessoa', celular: '11933332222', email: 'outra.cpf@exemplo.com', cpf: CIDA, senha: '123456' });
    assert.equal(dup.status, 400);
    assert.match(dup.json.erro, /já tem cadastro com esse CPF/);

    // Sem senha: confirma o celular do cadastro e cria a senha; o cadastro continua o mesmo.
    const cs = (b) => api('POST', '/api/auth/criarSenhaContato', null, { cpf: CIDA, ...b });
    assert.match((await cs({ confirmacao: '11900000000', senha: '135790' })).json.erro, /não confere/);
    const criada = await cs({ confirmacao: '(11) 94444-3333', senha: '135790' });
    assert.equal(criada.status, 200, JSON.stringify(criada.json));
    assert.equal(criada.json.usuario.papel, 'corrente');
    assert.equal(criada.json.usuario.pessoaId, cida);
    assert.equal((await cs({ confirmacao: '(11) 94444-3333', senha: '135790' })).status, 400, 'só cria uma vez');

    // Com senha: entra pelo CPF.
    assert.deepEqual((await cad({ cpf: CIDA, verificar: true })).json, { existe: true, temSenha: true });
    assert.equal((await api('POST', '/api/auth/entrar', null, { cpf: CIDA, senha: '000000' })).status, 401);
    const ent = await api('POST', '/api/auth/entrar', null, { cpf: '10000791989', senha: '135790' });
    assert.equal(ent.status, 200, JSON.stringify(ent.json));
    assert.equal(ent.json.usuario.pessoaId, cida);
    // As abas seguem o cadastro: a mesma sessão (e as mesmas permissões) do antigo acesso cpj.
    const meCpf = (await api('GET', '/api/auth/me', ent.json.token)).json;
    const meCorrente = (await api('GET', '/api/auth/me', await tokenCorrente('Cida Cpf'))).json;
    assert.equal(meCpf.corrente, true);
    assert.equal(meCpf.grupo, undefined);
    assert.deepEqual(meCpf.permissoes, meCorrente.permissoes);

    // Aluno novo pelo Criar cadastro: depois, o mesmo CPF acha o aluno.
    const novo = await cad({ nome: 'Aluno Cpf Novo', celular: '11922221111', email: 'aluno.cpf@exemplo.com', cpf: ALUNO, senha: '246810' });
    assert.equal(novo.status, 200, JSON.stringify(novo.json));
    assert.deepEqual((await cad({ cpf: ALUNO, verificar: true })).json, { existe: true, temSenha: true });
    const entAluno = (await api('POST', '/api/auth/entrar', null, { cpf: ALUNO, senha: '246810' })).json;
    // Ainda sem turma, já compra (a tela mostra Geral, Compras e Reformas).
    const meNovo = (await api('GET', '/api/auth/me', entAluno.token)).json;
    assert.deepEqual([meNovo.aguardando, meNovo.permissoes.includes('guias:pedir')], [true, true]);
    assert.equal(entAluno.usuario.grupo, 'alunos');
    // As abas seguem o cadastro: a mesma sessão do antigo acesso alunos.
    const meAluno = (await api('GET', '/api/auth/me', entAluno.token)).json;
    assert.equal(meAluno.grupo, 'alunos');
    assert.equal(meAluno.corrente, false);
    assert.deepEqual(meAluno.permissoes, (await api('GET', '/api/auth/me', await tokenAluno('Aluno Cpf Novo'))).json.permissoes);
    assert.equal((await api('GET', '/api/giras', entAluno.token)).status, 403, 'aluno não vê a aba Gira');

    // Nome de alguém da corrente não vira aluno (a pessoa da corrente sem CPF no cadastro).
    const mesmoNome = await cad({ nome: 'cida cpf', celular: '11911110000', email: 'cida2@exemplo.com', cpf: '10002375753', senha: '123456' });
    assert.equal(mesmoNome.status, 400);
    assert.match(mesmoNome.json.erro, /alguém da corrente/);

    const alunoId = (await api('GET', '/api/pessoas?lista=alunos', ADMIN)).json.alunos.find((a) => a.nome === 'Aluno Cpf Novo').id;
    await api('POST', '/api/pessoas', ADMIN, { acao: 'excluirAluno', id: alunoId });
    await api('DELETE', '/api/pessoas/' + cida, ADMIN);
  } finally {
    if (chaveAntes === undefined) delete process.env.CPF_CHAVE; else process.env.CPF_CHAVE = chaveAntes;
  }
});

caso(92, 'Admin root: usuários, perfis e senhas numa chamada só (lista=tudo)', async () => {
  assert.equal((await api('GET', '/api/usuarios?lista=tudo', USER)).status, 403);
  const tudo = (await api('GET', '/api/usuarios?lista=tudo', ADMIN)).json;
  const [u, f, s] = await Promise.all(['', '?lista=perfis', '?lista=senhas'].map((q) => api('GET', '/api/usuarios' + q, ADMIN).then((r) => r.json)));
  assert.deepEqual(tudo, { usuarios: u, perfis: f, senhas: s });
  assert.ok(!JSON.stringify(tudo.usuarios).includes('sessaoVersao'), 'sem a versão da sessão, como na lista de sempre');
});

caso(93, 'v133: quem era do Admin ervas vai para o Admin oferendas e o perfil sai', async () => {
  // Um banco de antes da v133: o perfil Admin ervas com uma pessoa.
  const abasOf = sql("select abas::text from perfis where chave = 'admin_oferendas'");
  sql(`update perfis set abas = abas || '{"ervas": {"ver": true, "editar": false}}'::jsonb where chave = 'admin_oferendas'`);
  sql(`insert into perfis (chave, nome, abas, ordem) values ('admin_ervas', 'Admin ervas', '{"ervas": {"ver": true, "editar": true}}'::jsonb, 4)`);
  await api('POST', '/api/pessoas', ADMIN, { nome: 'Pessoa Ervas Antiga', funcao: 'senha' });
  const pe = (await api('GET', '/api/pessoas', ADMIN)).json.find((p) => p.nome === 'Pessoa Ervas Antiga');
  assert.equal((await api('POST', '/api/usuarios', ADMIN, { pessoaId: pe.id, email: 'ervas.antiga@corrente.org', senha: 'senha-forte-9', papel: 'admin_ervas' })).status, 200);
  const antes = (await api('POST', '/api/auth/entrar', null, { email: 'ervas.antiga@corrente.org', senha: 'senha-forte-9' })).json.token;

  // As instruções da v133 (as que falam do Admin ervas), como rodam no deploy; de novo não muda nada.
  const v133 = MIGRACOES.filter((q) => q.includes('admin_ervas'));
  assert.equal(v133.length, 3);
  for (let i = 0; i < 2; i++) for (const q of v133) sql(q);

  assert.equal(sql("select papel from usuarios where email = 'ervas.antiga@corrente.org'"), 'admin_oferendas');
  assert.equal(sql("select count(*) from perfis where chave = 'admin_ervas'"), '0');
  assert.equal(sql("select abas -> 'ervas' ->> 'editar' from perfis where chave = 'admin_oferendas'"), 'true');
  assert.equal((await api('GET', '/api/auth/me', antes)).status, 401, 'a sessão do perfil antigo cai');
  const depois = (await api('POST', '/api/auth/entrar', null, { email: 'ervas.antiga@corrente.org', senha: 'senha-forte-9' })).json.token;
  assert.equal((await api('POST', '/api/ervas', depois, { acao: 'config', frete: '0' })).status, 200, 'continua administrando as ervas');

  const u = (await api('GET', '/api/usuarios', ADMIN)).json.find((x) => x.email === 'ervas.antiga@corrente.org');
  await api('DELETE', '/api/usuarios/' + u.id, ADMIN);
  sql(`update perfis set abas = '${abasOf.replace(/'/g, "''")}'::jsonb where chave = 'admin_oferendas'`);
});

caso(94, 'cadastros pelo login: novo vira consulente; o consulente vê só o que o perfil Consulentes permite', async () => {
  const chaveAntes = process.env.CPF_CHAVE;
  process.env.CPF_CHAVE = 'chave-de-teste-do-cpf-com-32-letras-ou-mais';
  const abasAntes = sql("select abas::text from perfis where chave = 'consulente'");
  try {
    const cad = await api('POST', '/api/auth/cadastrar', null, { nome: 'Consulente Teste', celular: '11977001100', email: 'consulente@exemplo.com', cpf: '10003167003', senha: '24682468' });
    assert.equal(cad.status, 200, JSON.stringify(cad.json));
    let A = (await api('GET', '/api/pessoas?lista=alunos', ADMIN)).json;
    const novo = A.cadastros.novos.find((c) => c.nome === 'Consulente Teste');
    assert.ok(novo, 'aparece em Novos');
    assert.equal(novo.email, 'consulente@exemplo.com');
    assert.ok(!A.turmas.some((t) => t.id === A.cadastros.turmaConsulentes), 'a turma Consulentes não aparece nas turmas');
    assert.equal((await api('GET', '/api/pessoas?lista=alunos', USER)).json?.cadastros, undefined, 'só quem edita alunos');

    // O admin põe em Consulentes: sai dos Novos e da lista de alunos.
    assert.equal((await api('POST', '/api/pessoas', ADMIN, { acao: 'aluno', id: novo.id, turmaId: A.cadastros.turmaConsulentes })).status, 200);
    A = (await api('GET', '/api/pessoas?lista=alunos', ADMIN)).json;
    assert.ok(!A.cadastros.novos.some((c) => c.id === novo.id));
    assert.ok(A.cadastros.consulentes.some((c) => c.id === novo.id), 'aparece em Consulentes');
    assert.ok(!A.alunos.some((a) => a.id === novo.id), 'não aparece entre os alunos');

    // O consulente entra pelo cadastro e vê só o que o perfil Consulentes permite (começa só com o Perfil).
    const tok = (await api('POST', '/api/auth/entrar', null, { email: 'consulente@exemplo.com', senha: '24682468' })).json.token;
    let me = (await api('GET', '/api/auth/me', tok)).json;
    assert.equal(me.consulente, true);
    assert.deepEqual(me.permissoes.sort(), ['alunos:ver', 'perfil:ver']);
    assert.equal((await api('GET', '/api/pessoas', tok)).status, 403, 'não vê os nomes da corrente');
    assert.equal((await api('GET', '/api/giras', tok)).status, 403, 'nem a escala');
    // O root marca Compras no perfil Consulentes: vale na hora.
    const abas = JSON.parse(abasAntes);
    assert.equal((await api('POST', '/api/usuarios', ADMIN, { acao: 'perfil', chave: 'consulente', abas: { ...abas, guias: { ver: true, editar: true }, pessoas: { ver: true, editar: false } } })).status, 200);
    me = (await api('GET', '/api/auth/me', tok)).json;
    assert.deepEqual(me.permissoes.sort(), ['alunos:ver', 'guias:pedir', 'perfil:ver'], 'só o Ver das abas dos consulentes (Pessoas e Editar não valem)');
    // O perfil Consulentes não vai para um usuário de e-mail.
    await api('POST', '/api/pessoas', ADMIN, { nome: 'Pessoa Consulente Email', funcao: 'senha' });
    const pe = (await api('GET', '/api/pessoas', ADMIN)).json.find((p) => p.nome === 'Pessoa Consulente Email');
    assert.equal((await api('POST', '/api/usuarios', ADMIN, { pessoaId: pe.id, email: 'nao@exemplo.com', senha: 'senha-forte-9', papel: 'consulente' })).status, 400);

    // Oferenda para "Alunos" não leva o consulente.
    const of = (await api('POST', '/api/oferendas', ADMIN, { acao: 'salvar', responsavelId: RESP(), titulo: 'Só alunos', data: '2040-01-01', porMedium: true, grupos: ['alunos'] })).json.oferendas.find((o) => o.titulo === 'Só alunos');
    assert.ok(!of.mediuns.some((m) => m.pessoaId === 'a:' + novo.id), 'consulente fora das oferendas dos alunos');
    await api('POST', '/api/oferendas', ADMIN, { acao: 'excluir', id: of.id });

    await api('POST', '/api/pessoas', ADMIN, { acao: 'excluirAluno', id: novo.id });
    await api('POST', '/api/pessoas', ADMIN, { acao: 'apagarAluno', id: novo.id });
  } finally {
    sql(`update perfis set abas = '${abasAntes.replace(/'/g, "''")}'::jsonb where chave = 'consulente'`);
    if (chaveAntes === undefined) delete process.env.CPF_CHAVE; else process.env.CPF_CHAVE = chaveAntes;
  }
});

caso(143, 'perfil Ex-alunos: as abas do ex-aluno são escolhidas à parte das dos alunos', async () => {
  const perfis = async () => (await api('GET', '/api/usuarios?lista=perfis', ADMIN)).json;
  const de = (l, chave) => l.find((p) => p.chave === chave);
  const antes = await perfis();
  assert.deepEqual(de(antes, 'ex_aluno').abas, de(antes, 'aluno').abas, 'nasce com as abas dos alunos');
  const r = (await api('POST', '/api/pessoas', ADMIN, { acao: 'alunos', nome: 'Aluna Perfil Ex' })).json;
  const id = r.alunos.find((a) => a.nome === 'Aluna Perfil Ex').id;
  const t = await tokenAluno('Aluna Perfil Ex');
  const eu = async () => (await api('GET', '/api/auth/me', t)).json;
  const salvar = (chave, abas) => api('POST', '/api/usuarios', ADMIN, { acao: 'perfil', chave, abas });
  try {
    // Só o perfil Ex-alunos muda: a aluna continua igual até virar ex-aluna.
    assert.equal((await salvar('ex_aluno', { ...de(antes, 'aluno').abas, guias: { ver: false, editar: false }, videos: { ver: true, editar: true }, pessoas: { ver: true, editar: true } })).status, 200);
    let e = await eu();
    assert.equal(e.papelNome, 'Aluno');
    assert.ok(e.permissoes.includes('guias:pedir') && !e.permissoes.includes('videos:ver'));
    await api('POST', '/api/pessoas', ADMIN, { acao: 'excluirAluno', id });
    e = await eu();
    assert.equal(e.papelNome, 'Ex-aluno');
    assert.deepEqual(e.permissoes.sort(), ['alunos:ver', 'amaci:ver', 'videos:ver'], 'só o Ver das abas de aluno');
    assert.equal((await api('POST', '/api/usuarios', ADMIN, { acao: 'excluirPerfil', chave: 'ex_aluno' })).status, 400);
    assert.equal((await api('POST', '/api/usuarios', ADMIN, { papel: 'ex_aluno', pessoaId: RESP() })).status, 400, 'não vai para um usuário');
  } finally {
    await salvar('ex_aluno', de(antes, 'ex_aluno').abas);
    await api('POST', '/api/pessoas', ADMIN, { acao: 'apagarAluno', id });
  }
});

caso(147, 'Esqueci a senha pelo WhatsApp: código só para quem escreve do celular do cadastro, uma vez só', async () => {
  const { createHmac } = await import('node:crypto');
  const fetchReal = globalThis.fetch;
  const enviadas = [];
  globalThis.fetch = async (url, o) => {
    if (new URL(url).hostname !== 'graph.facebook.com') return fetchReal(url, o);
    enviadas.push(JSON.parse(o.body));
    return new Response(JSON.stringify({ messages: [{ id: 'wamid.r' + enviadas.length }] }), { status: 200 });
  };
  const chaveAntes = process.env.SEGREDOS_CHAVE;
  process.env.SEGREDOS_CHAVE = 's'.repeat(40);
  const wa = (b, tok = ADMIN) => api('POST', '/api/usuarios', tok, { acao: 'whatsapp', ...b });
  let n = 0;
  const receber = async (from, body = 'Esqueci a senha', extra = {}, segredo = 'app-secret', numero = '123') => {
    const corpo = JSON.stringify({ entry: [{ changes: [{ value: { metadata: { phone_number_id: numero },
      messages: [{ id: 'wamid.p' + ++n, from, type: 'text', timestamp: String(Math.floor(Date.now() / 1000)), text: { body }, ...extra }] } }] }] });
    const r = await fetchReal(base + '/api/oferendas?webhook=meta', { method: 'POST', body: corpo,
      headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': 'sha256=' + createHmac('sha256', segredo).update(corpo).digest('hex') } });
    return r.status;
  };
  const codigo = () => enviadas.at(-1).text.body.match(/\*(\d{6})\*/)?.[1];
  const errado = (c) => String((Number(c) + 1) % 1e6).padStart(6, '0');
  const trocar = (b) => api('POST', '/api/auth/redefinirSenha', null, { celular: '(11) 97123-4567', senha: '565656', ...b });
  const entrar = (senha, email = '11971234567') => api('POST', '/api/auth/entrar', null, { email, senha });
  const zerar = () => sql(`delete from senha_codigos; delete from consultas_limite where chave like 'redefinir:%'`);
  let id, aluno;
  try {
    await api('POST', '/api/pessoas', ADMIN, { nome: 'Rita Recupera', funcao: 'cambone' });
    id = (await api('GET', '/api/pessoas', ADMIN)).json.find((p) => p.nome === 'Rita Recupera').id;
    await api('POST', '/api/auth/perfil', ADMIN, { pessoaId: id, info: { celular: '11971234567' } });
    const sessaoVelha = await entrarComSenha('Rita Recupera', '121212');
    assert.equal((await api('GET', '/api/auth/me', sessaoVelha)).status, 200);

    // Só o root liga, e só com o WhatsApp habilitado, o App Secret e o número da casa. Desligado, o login não oferece.
    const rec = { ativo: true, numero: '(11) 90000-0001', contato: '11900000002' };
    assert.equal((await wa({ op: 'recuperacao', recuperacao: rec }, USER)).status, 403);
    await wa({ op: 'salvar', config: { phoneNumberId: '123', versao: 'v22.0' }, token: 'token-teste' });
    assert.match((await wa({ op: 'recuperacao', recuperacao: rec })).json.erro, /habilite antes/);
    await wa({ op: 'ativar', ativo: true });
    assert.match((await wa({ op: 'recuperacao', recuperacao: rec })).json.erro, /App Secret/);
    await wa({ op: 'salvar', config: { phoneNumberId: '123', versao: 'v22.0' }, appSecret: 'app-secret' });
    assert.match((await wa({ op: 'recuperacao', recuperacao: { ativo: true } })).json.erro, /WhatsApp da casa/);
    assert.equal(await receber('5511971234567'), 200);
    assert.equal(enviadas.length, 0, 'desligado não responde');
    assert.equal((await api('GET', '/api/auth/estado')).json.recuperar, undefined);
    assert.equal((await wa({ op: 'recuperacao', recuperacao: rec })).status, 200);
    // Salvar a conta não apaga esta configuração.
    await wa({ op: 'salvar', config: { phoneNumberId: '123', versao: 'v22.0' } });
    assert.deepEqual((await api('GET', '/api/auth/estado')).json.recuperar, { numero: '11900000001', texto: 'Esqueci a senha', contato: '11900000002' });

    // WhatsApp da casa desligado: o login volta a mandar falar com a administração e ninguém recebe código.
    await wa({ op: 'ativar', ativo: false });
    assert.equal((await api('GET', '/api/auth/estado')).json.recuperar.numero, '');
    await receber('5511971234567');
    assert.equal(enviadas.length, 0);
    await wa({ op: 'ativar', ativo: true });

    // Sem resposta: assinatura errada, outro número da conta, outro assunto, mensagem velha, sem cadastro, outro país.
    assert.equal(await receber('5511971234567', undefined, {}, 'outro'), 401);
    await receber('5511971234567', undefined, {}, 'app-secret', '999');
    await receber('5511971234567', 'Oi, tudo bem?');
    await receber('5511971234567', undefined, { timestamp: String(Math.floor(Date.now() / 1000) - 3600) });
    await receber('5511900009999');
    await receber('11971234567');
    assert.equal(enviadas.length, 0);
    assert.equal(sql('select count(*) from senha_codigos'), '0');

    // Do celular do cadastro (a Meta às vezes manda sem o 9): o código vai para quem escreveu. Entrega repetida não repete.
    await receber('551171234567', undefined, { id: 'wamid.igual' });
    await receber('551171234567', undefined, { id: 'wamid.igual' });
    assert.deepEqual([enviadas.length, enviadas[0].to, enviadas[0].type], [1, '551171234567', 'text']);
    const c1 = codigo();
    assert.ok(!sql('select hash from senha_codigos').includes(c1), 'no banco só o hash');

    // Pedido novo cancela o anterior; senha fraca não gasta tentativa.
    await receber('5511971234567');
    const c2 = codigo();
    if (c1 !== c2) assert.equal((await trocar({ codigo: c1 })).status, 400);
    assert.equal((await trocar({ codigo: c2, senha: '1234' })).status, 400);
    // O bloqueio por senha errada sai com a troca, as sessões antigas caem e a senha velha não entra mais.
    for (let i = 0; i < 3; i++) await entrar('000000');
    assert.equal((await entrar('121212')).status, 429);
    const ok = await trocar({ codigo: c2 });
    assert.equal(ok.status, 200, JSON.stringify(ok.json));
    assert.equal(ok.json.usuario.pessoaId, id);
    assert.equal((await api('GET', '/api/auth/me', ok.json.token)).status, 200);
    assert.equal((await api('GET', '/api/auth/me', sessaoVelha)).status, 401);
    assert.equal((await entrar('121212')).status, 401);
    assert.equal((await entrar('565656')).status, 200);
    assert.equal((await trocar({ codigo: c2, senha: '787878' })).status, 400, 'código usado não vale de novo');

    // Três erros matam o código, com a mesma mensagem de quem não tem cadastro.
    zerar();
    await receber('5511971234567');
    const c3 = codigo();
    for (let i = 0; i < 3; i++) assert.equal((await trocar({ codigo: errado(c3) })).status, 400);
    const morto = await trocar({ codigo: c3 });
    assert.equal(morto.status, 400);
    assert.deepEqual((await trocar({ celular: '11900009999', codigo: c3 })).json, morto.json);

    // Vencido não vale.
    zerar();
    await receber('5511971234567');
    sql(`update senha_codigos set expira_em = now() - interval '1 second'`);
    assert.equal((await trocar({ codigo: codigo() })).status, 400);

    // No máximo 3 por hora por celular, e a cota do mês.
    zerar();
    let antes = enviadas.length;
    for (let i = 0; i < 4; i++) await receber('5511971234567');
    assert.equal(enviadas.length, antes + 3);
    zerar();
    sql(`insert into senha_codigos (celular, mensagem, expira_em, criado_em) select '1100000000', 'cota' || g, now(), now() - interval '2 days' from generate_series(1, 900) g`);
    antes = enviadas.length;
    await receber('5511971234567');
    assert.equal(enviadas.length, antes, 'cota do mês cheia');

    // Limite por IP.
    zerar();
    for (let i = 0; i < 10; i++) await trocar({ codigo: '000000' });
    assert.equal((await trocar({ codigo: '000000' })).status, 429);

    // Aluno também troca; celular repetido em duas pessoas (de antes da regra) não recebe código.
    zerar();
    aluno = (await api('POST', '/api/pessoas', ADMIN, { acao: 'alunos', nome: 'Aluno Recupera', celular: '11972345678' })).json.alunos.find((a) => a.nome === 'Aluno Recupera').id;
    await receber('5511972345678');
    const al = await trocar({ celular: '11972345678', codigo: codigo() });
    assert.deepEqual([al.status, al.json.usuario?.papel], [200, 'alunos'], JSON.stringify(al.json));
    assert.equal((await entrar('565656', '11972345678')).status, 200);
    sql(`alter table alunos disable trigger alunos_celular_unico;
      update alunos set perfil = jsonb_set(perfil, '{info,celular}', '"11971234567"') where id = '${aluno}';
      alter table alunos enable trigger alunos_celular_unico;`);
    await receber('5511971234567');
    assert.equal(codigo(), undefined);
    assert.match(enviadas.at(-1).text.body, /mais de um cadastro/);
  } finally {
    globalThis.fetch = fetchReal;
    if (chaveAntes === undefined) delete process.env.SEGREDOS_CHAVE; else process.env.SEGREDOS_CHAVE = chaveAntes;
    await wa({ op: 'ativar', ativo: false });
    zerar();
    sql('delete from notificacoes; delete from integracoes');
    if (id) await api('DELETE', '/api/pessoas/' + id, ADMIN);
    if (aluno) { await api('POST', '/api/pessoas', ADMIN, { acao: 'excluirAluno', id: aluno }); await api('POST', '/api/pessoas', ADMIN, { acao: 'apagarAluno', id: aluno }); }
  }
});

caso(149, 'v272: cadastro novo pelo login avisa os aparelhos de quem edita alunos', async () => {
  const { generateKeyPairSync } = await import('node:crypto');
  const jwk = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ format: 'jwk' });
  const nomes = ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'CPF_CHAVE'];
  const env = Object.fromEntries(nomes.map((k) => [k, process.env[k]]));
  const fetchReal = globalThis.fetch;
  const pushes = [];
  let status = 201;
  globalThis.fetch = async (url, op) => {
    if (!String(url).startsWith('https://push.teste/')) return fetchReal(url, op);
    pushes.push(String(url));
    return new Response(null, { status });
  };
  const inscrever = (tok, b) => api('POST', '/api/pessoas', tok, { acao: 'avisoCadastro', ...b });
  const tipo = async (endpoint) => (await api('POST', '/api/auth/avisoTipo', null, { endpoint })).json.tipo;
  const cadastrar = (nome, celular, cpf) => api('POST', '/api/auth/cadastrar', null, { nome, celular, email: celular + '@exemplo.com', cpf, senha: '24682468' });
  const EP = 'https://push.teste/cad1';
  try {
    Object.assign(process.env, { VAPID_PUBLIC_KEY: Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]).toString('base64url'),
      VAPID_PRIVATE_KEY: jwk.d, CPF_CHAVE: 'chave-de-teste-do-cpf-com-32-letras-ou-mais' });
    sql("delete from consultas_limite where chave like 'cadastro:%'");
    assert.equal((await inscrever(USER, { endpoint: EP })).status, 403);
    assert.equal((await inscrever(ADMIN, { endpoint: 'http://push.teste/cad1' })).status, 400);
    assert.equal((await inscrever(ADMIN, { endpoint: EP })).status, 200);
    assert.equal((await api('GET', '/api/pessoas?lista=alunos', ADMIN)).json.cadastros.push, process.env.VAPID_PUBLIC_KEY);
    assert.equal(await tipo(EP), 'pagamento', 'sem cadastro novo, o aviso é de pagamento');

    let r = await cadastrar('Aviso Primeiro', '11966001101', '52998224725');
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.deepEqual(pushes, [EP]);
    assert.equal(await tipo(EP), 'cadastro');
    assert.equal(await tipo(EP), 'pagamento', 'a marca vale para um aviso só');

    // Aparelho que não existe mais sai da lista, e o cadastro continua valendo.
    status = 410;
    r = await cadastrar('Aviso Segundo', '11966001102', '15350946056');
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal(sql('select count(*) from cadastro_push'), '0');

    // Desligado, não avisa.
    await inscrever(ADMIN, { endpoint: EP });
    assert.equal((await inscrever(ADMIN, { endpoint: EP, remover: true })).status, 200);
    assert.equal(sql('select count(*) from cadastro_push'), '0');
  } finally {
    globalThis.fetch = fetchReal;
    for (const k of nomes) { if (env[k] === undefined) delete process.env[k]; else process.env[k] = env[k]; }
    sql("delete from cadastro_push; delete from alunos where nome like 'Aviso %'");
  }
});
