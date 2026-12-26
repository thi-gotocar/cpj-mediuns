// Testes de integração da API: Amaci, Vou ao amaci e amaci extra.
// Roda pelo test/api.test.js (ordem e banco compartilhados): veja test/api/contexto.js.

import { caso, assert, sql, api, ADMIN, USER, tokenCorrente, tokenAluno } from './contexto.js';

caso(68, 'amaci: Visível para todos; orixás liberados por turma; o aluno vê só os da turma dele', async () => {
  const am = (t) => api('GET', '/api/pessoas?lista=amaci', t);
  const acao = (t, b) => api('POST', '/api/pessoas', t, { acao: 'amaci', ...b });
  const t09 = (await api('GET', '/api/pessoas?lista=alunos', ADMIN)).json.turmas.find((t) => t.nome === 'Turma 09').id;
  await api('POST', '/api/pessoas', ADMIN, { acao: 'alunos', nome: 'Aluno do Amaci', turmaId: t09 });
  const aluno = (await tokenAluno('aluno do amaci'));
  // Começa desligada: só quem administra vê; os outros recebem 403.
  const r0 = (await am(ADMIN)).json;
  assert.equal(r0.publicada, false);
  assert.equal(r0.orixas.length, 14, 'quem administra vê os 14');
  assert.ok(r0.turmas.some((t) => t.id === t09));
  assert.ok(!r0.turmas.some((t) => t.nome === 'Consulentes'), 'Consulentes sem a aba Amaci no perfil: a turma não aparece');
  assert.equal((await am(USER)).status, 403);
  assert.equal((await am(aluno)).status, 403);
  assert.equal((await acao(USER, { op: 'publicar', publicada: true })).status, 403);
  assert.equal((await acao(aluno, { op: 'turma', turmaId: t09, orixas: ['oxala'] })).status, 403);
  assert.equal((await acao(ADMIN, { op: 'publicar', publicada: 'sim' })).status, 400);
  assert.equal((await acao(ADMIN, { op: 'publicar', publicada: true })).json.publicada, true);
  assert.equal((await api('GET', '/api/auth/me', USER)).json.amaciPublicada, true);
  // Turma sem nada liberado: o aluno não vê nenhum orixá.
  assert.deepEqual((await am(aluno)).json.liberados, []);
  assert.equal((await acao(ADMIN, { op: 'turma', turmaId: t09, orixas: ['xxx'] })).status, 400);
  const lib = (await acao(ADMIN, { op: 'turma', turmaId: t09, orixas: ['loguna', 'oxala', 'oxala'] })).json;
  assert.deepEqual(lib.turmas.find((t) => t.id === t09).orixas, ['oxala', 'loguna'], 'na ordem da apostila, sem repetir');
  // Ocultar a turma da lista: não mexe nos orixás liberados.
  assert.equal((await acao(aluno, { op: 'ocultar', turmaId: t09, oculta: true })).status, 403);
  assert.equal((await acao(ADMIN, { op: 'ocultar', turmaId: t09, oculta: 'sim' })).status, 400);
  const oc = (await acao(ADMIN, { op: 'ocultar', turmaId: t09, oculta: true })).json.turmas.find((t) => t.id === t09);
  assert.deepEqual([oc.oculta, oc.orixas], [true, ['oxala', 'loguna']]);
  await acao(ADMIN, { op: 'ocultar', turmaId: t09, oculta: false });
  const doAluno = (await am(aluno)).json;
  assert.deepEqual(doAluno.orixas.map((o) => o.k), ['oxala', 'loguna']);
  assert.equal(doAluno.turmaNome, 'Turma 09');
  assert.equal(doAluno.turmas, undefined, 'o aluno não recebe as turmas');
  assert.deepEqual(Object.keys(doAluno.orixas[0]).sort(), ['ervas', 'fatores', 'k', 'orientacao', 'pontos', 'velas'], 'só os blocos do padrão (e o recado)');
  assert.equal((await am(USER)).json.orixas.length, 14, 'a corrente vê os 14');
  // Orientação: até 10 linhas; vazia apaga.
  assert.equal((await acao(ADMIN, { op: 'orientacao', orixa: 'oxala', texto: Array(11).fill('x').join('\n') })).status, 400);
  await acao(ADMIN, { op: 'orientacao', orixa: 'oxala', texto: '  Trazer roupa branca  ' });
  assert.equal((await am(aluno)).json.orixas[0].orientacao, 'Trazer roupa branca');
  await acao(ADMIN, { op: 'orientacao', orixa: 'oxala', texto: '' });
  assert.equal((await am(aluno)).json.orixas[0].orientacao, '');
  await acao(ADMIN, { op: 'turma', turmaId: t09, orixas: [] });
  await acao(ADMIN, { op: 'publicar', publicada: false });
});

caso(69, 'amaci: presença do aluno no dia e no terreiro; o root marca presença ou falta; percentual', async () => {
  const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const t09 = (await api('GET', '/api/pessoas?lista=alunos', ADMIN)).json.turmas.find((t) => t.nome === 'Turma 09').id;
  await api('POST', '/api/pessoas', ADMIN, { acao: 'alunos', nome: 'Aluno da Presença', turmaId: t09 });
  const aluno = await tokenAluno('aluno da presença');
  const alunoId = (await api('GET', '/api/pessoas?lista=alunos', ADMIN)).json.alunos.find((a) => a.nome === 'Aluno da Presença').id;
  await api('POST', '/api/pessoas', ADMIN, { acao: 'amaci', op: 'publicar', publicada: true });
  const evs = async () => (await api('GET', '/api/giras?lista=eventos', ADMIN)).json;
  await api('POST', '/api/giras', ADMIN, { acao: 'evento', data: '2020-01-04', nome: 'Amaci antigo', tipo: 'amaci' });
  await api('POST', '/api/giras', ADMIN, { acao: 'evento', data: hoje, nome: 'Amaci de hoje', tipo: 'amaci' });
  const antigo = (await evs()).find((e) => e.nome === 'Amaci antigo');
  const deHoje = (await evs()).find((e) => e.nome === 'Amaci de hoje');
  const am = async (t) => (await api('GET', '/api/pessoas?lista=amaci', t)).json;
  const confirmar = (dados) => api('POST', '/api/pessoas', aluno, { acao: 'amaciPresenca', ...dados });
  const NO_TERREIRO = { lat: -23.6576, lon: -46.6681 };
  // Turma não marcada no tipo Amaci: o aluno não tem amacis nem confirma.
  assert.deepEqual((await am(aluno)).presenca.amacis, []);
  assert.equal((await confirmar({ eventoId: deHoje.id, ...NO_TERREIRO })).status, 404);
  await api('POST', '/api/giras', ADMIN, { acao: 'eventoTipo', chave: 'amaci', nome: 'Amaci', turmas: [t09] });
  const p0 = (await am(aluno)).presenca;
  assert.deepEqual(p0.amacis.filter((a) => a.nome.startsWith('Amaci ')).map((a) => [a.nome, a.status]), [['Amaci antigo', null], ['Amaci de hoje', null]]);
  assert.equal(p0.pct, 0, 'sem registro = ausente');
  // Fora do terreiro, em outro dia ou sem coordenadas: recusa.
  assert.equal((await confirmar({ eventoId: deHoje.id, lat: -23.55, lon: -46.63 })).status, 403);
  assert.equal((await confirmar({ eventoId: deHoje.id })).status, 403);
  // A precisão do GPS entra na conta só até 300 m: a 600 m, nem com ±5 km.
  assert.equal((await confirmar({ eventoId: deHoje.id, lat: -23.66288, lon: -46.66806, prec: 5000 })).status, 403);
  assert.equal((await confirmar({ eventoId: antigo.id, ...NO_TERREIRO })).status, 409);
  assert.equal((await api('POST', '/api/pessoas', USER, { acao: 'amaciPresenca', eventoId: deHoje.id, ...NO_TERREIRO })).status, 403, 'só aluno');
  // A 350 m com precisão de ±200 m (GPS dentro do prédio): pode estar lá, confirma.
  const p1 = (await confirmar({ eventoId: deHoje.id, lat: -23.66063, lon: -46.66806, prec: 200 })).json.presenca;
  assert.equal(p1.amacis.find((a) => a.id === deHoje.id).status, 'p');
  assert.equal(p1.pct, 50);
  // Geral (bloco 🕊️ Amaci): só a presença, mesmo com a aba Amaci fechada; quem não é aluno recebe vazio.
  await api('POST', '/api/pessoas', ADMIN, { acao: 'amaci', op: 'publicar', publicada: false });
  assert.equal((await api('GET', '/api/pessoas?lista=amaci', aluno)).status, 403);
  const pg = (await api('GET', '/api/pessoas?lista=amaciPresenca', aluno)).json;
  assert.deepEqual(Object.keys(pg), ['presenca']);
  assert.equal(pg.presenca.amacis.find((a) => a.id === deHoje.id).status, 'p');
  assert.deepEqual((await api('GET', '/api/pessoas?lista=amaciPresenca', ADMIN)).json, {});
  await api('POST', '/api/pessoas', ADMIN, { acao: 'amaci', op: 'publicar', publicada: true });
  // O root marca falta e presença; o aluno não usa a op do admin.
  assert.equal((await api('POST', '/api/pessoas', aluno, { acao: 'amaci', op: 'presenca', eventoId: antigo.id, alunoId, status: 'p' })).status, 403);
  assert.equal((await api('POST', '/api/pessoas', ADMIN, { acao: 'amaci', op: 'presenca', eventoId: antigo.id, alunoId, status: 'x' })).status, 400);
  const adm = (await api('POST', '/api/pessoas', ADMIN, { acao: 'amaci', op: 'presenca', eventoId: antigo.id, alunoId, status: 'p' })).json.presencaAdmin;
  assert.equal(adm.marcas[antigo.id][alunoId], 'p');
  assert.ok(adm.alunos.some((a) => a.id === alunoId));
  assert.equal((await am(aluno)).presenca.pct, 100);
  await api('POST', '/api/pessoas', ADMIN, { acao: 'amaci', op: 'presenca', eventoId: antigo.id, alunoId, status: '' });
  assert.equal((await am(aluno)).presenca.amacis.find((a) => a.id === antigo.id).status, null, 'vazio apaga');
  for (const e of [antigo, deHoje]) await api('POST', '/api/giras', ADMIN, { acao: 'excluirEvento', id: e.id });
  await api('POST', '/api/giras', ADMIN, { acao: 'eventoTipo', chave: 'amaci', nome: 'Amaci', turmas: [] });
  // Tipo criado por turma ("T09 - Amaci"): conta como amaci, com as turmas do próprio tipo.
  const tipos = (await api('POST', '/api/giras', ADMIN, { acao: 'eventoTipo', nome: 'Teste T09 - Amaci', turmas: [t09] })).json.tipos;
  const t09Amaci = tipos.find((t) => t.nome === 'Teste T09 - Amaci').chave;
  await api('POST', '/api/giras', ADMIN, { acao: 'evento', data: hoje, nome: 'Amaci da T09', tipo: t09Amaci });
  const daT09 = (await evs()).find((e) => e.nome === 'Amaci da T09');
  // Amaci que já passou cadastrado pelo root na aba Amaci (retroativo): o aluno marca sem localização; data futura recusa.
  assert.equal((await api('POST', '/api/giras', ADMIN, { acao: 'evento', data: '2099-01-01', nome: 'Retro futuro', tipo: t09Amaci, retroativo: true })).status, 400);
  await api('POST', '/api/giras', ADMIN, { acao: 'evento', data: '2021-03-06', nome: 'Amaci retroativo', tipo: t09Amaci, retroativo: true });
  const retro = (await evs()).find((e) => e.nome === 'Amaci retroativo');
  assert.equal((await am(aluno)).presenca.amacis.find((a) => a.id === retro.id).retroativo, true);
  assert.equal((await confirmar({ eventoId: retro.id })).json.presenca.amacis.find((a) => a.id === retro.id).status, 'p', 'sem localização');
  await api('POST', '/api/giras', ADMIN, { acao: 'excluirEvento', id: retro.id });
  assert.deepEqual((await am(aluno)).presenca.amacis.map((a) => a.nome).filter((n) => n === 'Amaci da T09'), ['Amaci da T09']);
  assert.equal((await confirmar({ eventoId: daT09.id, ...NO_TERREIRO })).json.presenca.pct, 100);
  await api('POST', '/api/giras', ADMIN, { acao: 'excluirEvento', id: daT09.id });
  await api('POST', '/api/giras', ADMIN, { acao: 'excluirEventoTipo', chave: t09Amaci });
  await api('POST', '/api/pessoas', ADMIN, { acao: 'amaci', op: 'publicar', publicada: false });
});

caso(112, 'v169: Vou ao amaci — só a corrente marca, até o dia; todos da corrente veem quem vai; não mexe na presença dos alunos', async () => {
  const ev = (await api('POST', '/api/giras', ADMIN, { acao: 'evento', data: '2035-03-10', nome: 'Amaci da corrente', tipo: 'amaci' })).json.find((e) => e.nome === 'Amaci da corrente');
  const outro = (await api('POST', '/api/giras', ADMIN, { acao: 'evento', data: '2035-03-11', nome: 'Festa sem amaci', tipo: 'evento' })).json.find((e) => e.nome === 'Festa sem amaci');
  await api('POST', '/api/pessoas', ADMIN, { nome: 'Vai Ao Amaci', funcao: 'cambone' });
  await api('POST', '/api/pessoas', ADMIN, { nome: 'Olha Quem Vai', funcao: 'medium' });
  const VAI = await tokenCorrente('Vai Ao Amaci');
  const OLHA = await tokenCorrente('Olha Quem Vai');
  const ler = (tok) => api('GET', '/api/giras?lista=amaciVou&evento=' + ev.id, tok);
  const marcar = (tok, vou, eventoId = ev.id) => api('POST', '/api/giras', tok, { acao: 'amaciVou', eventoId, vou });

  assert.deepEqual((await ler(VAI)).json, { pessoas: [], nao: [], eu: false, resposta: null, podeMarcar: true });
  assert.equal((await marcar(ADMIN, true)).status, 403, 'o root sem cadastro na corrente não marca');
  assert.equal((await marcar(VAI, 'sim')).status, 400);
  assert.equal((await marcar(VAI, true, outro.id)).status, 404, 'só evento de amaci');
  const m = await marcar(VAI, true);
  assert.equal(m.status, 200, JSON.stringify(m.json));
  assert.equal(m.json.eu, true);
  const visto = (await ler(OLHA)).json;
  assert.deepEqual(visto.pessoas.map((p) => p.nome), ['Vai Ao Amaci']);
  assert.equal(visto.eu, false);
  assert.equal((await ler(ADMIN)).json.podeMarcar, false, 'o root vê a lista');
  // O lote dos blocos da Geral (parte amaci:<id>) responde igual à rota própria, um evento ou vários num pedido só.
  const lote = (await api('GET', '/api/oferendas?lista=geral&partes=' + encodeURIComponent('amaci:' + ev.id) + ',fila', OLHA)).json;
  assert.deepEqual(lote['amaci:' + ev.id], visto);
  assert.equal(lote.fila.status, 403, 'uma parte recusada não derruba a outra');
  assert.equal(sql(`select count(*) from amaci_presencas where evento_id = '${ev.id}'`), '0', 'não é presença de aluno');
  const nao = (await marcar(VAI, false)).json;
  assert.deepEqual(nao.pessoas, []);
  assert.deepEqual(nao.nao.map((p) => p.nome), ['Vai Ao Amaci'], 'Não vou fica registrado');
  assert.equal(nao.resposta, 'nao');
  assert.equal(nao.eu, false);
  assert.deepEqual((await marcar(VAI, null)).json, { pessoas: [], nao: [], eu: false, resposta: null, podeMarcar: true }, 'null apaga a resposta');
  // Amaci que já passou: não marca mais.
  await marcar(VAI, true);
  sql(`update eventos set data = '2001-01-01' where id = '${ev.id}'`);
  assert.equal((await marcar(OLHA, true)).status, 409);
  assert.equal((await ler(OLHA)).json.pessoas.length, 1, 'a lista continua');
  await api('POST', '/api/giras', ADMIN, { acao: 'excluirEvento', id: ev.id });
  await api('POST', '/api/giras', ADMIN, { acao: 'excluirEvento', id: outro.id });
  for (const n of ['Vai Ao Amaci', 'Olha Quem Vai']) {
    const p = (await api('GET', '/api/pessoas', ADMIN)).json.find((x) => x.nome === n);
    if (p) await api('DELETE', '/api/pessoas/' + p.id, ADMIN);
  }
});

caso(129, 'evento com presença: a corrente marca presença ou falta no evento marcado; desligado, não', async () => {
  const salvar = (x) => api('POST', '/api/giras', ADMIN, { acao: 'evento', data: '2035-04-10', nome: 'Mutirão com presença', tipo: 'evento', ...x });
  assert.equal((await salvar({ presenca: 'sim' })).status, 400);
  const ev = (await salvar({ presenca: true })).json.find((e) => e.nome === 'Mutirão com presença');
  assert.equal(ev.presenca, true);
  await api('POST', '/api/pessoas', ADMIN, { nome: 'Marca Presenca', funcao: 'cambone' });
  const EU = await tokenCorrente('Marca Presenca');
  const marcar = (vou) => api('POST', '/api/giras', EU, { acao: 'amaciVou', eventoId: ev.id, vou });
  const m = await marcar(false);
  assert.equal(m.status, 200, JSON.stringify(m.json));
  assert.equal(m.json.resposta, 'nao');
  assert.equal((await salvar({ id: ev.id })).json.find((e) => e.id === ev.id).presenca, true, 'sem mandar, fica como está');
  assert.equal((await salvar({ id: ev.id, presenca: false })).json.find((e) => e.id === ev.id).presenca, undefined);
  assert.equal((await marcar(true)).status, 404, 'desligado, não marca');
  await api('POST', '/api/giras', ADMIN, { acao: 'excluirEvento', id: ev.id });
  const p = (await api('GET', '/api/pessoas', ADMIN)).json.find((x) => x.nome === 'Marca Presenca');
  if (p) await api('DELETE', '/api/pessoas/' + p.id, ADMIN);
});

caso(126, 'amaci extra: turma concluída, vagas, reposição confirmada pelo admin e plano', async () => {
  const post = (t, b) => api('POST', '/api/pessoas', t, b);
  const cfg = (b) => post(ADMIN, { acao: 'amaciExtra', ...b });
  const ver = async (t) => (await api('GET', '/api/pessoas?lista=amaciExtra', t)).json;
  const turma = async (nome) => (await post(ADMIN, { acao: 'turma', nome })).json;
  await turma('Turma Extra A');
  await turma('Turma Extra B');
  const turmas = (await api('GET', '/api/pessoas?lista=alunos', ADMIN)).json.turmas;
  const a = turmas.find((t) => t.nome === 'Turma Extra A').id;
  const b = turmas.find((t) => t.nome === 'Turma Extra B').id;
  await post(ADMIN, { acao: 'alunos', nome: 'Aluno Extra', turmaId: a });
  sql(`update alunos set pin_hash = 'x' where nome = 'Aluno Extra'`);   // pagar e repor pedem senha
  const aluno = await tokenAluno('aluno extra');
  const tipo = async (nome, id) => (await api('POST', '/api/giras', ADMIN, { acao: 'eventoTipo', nome, turmas: [id] })).json.tipos.find((t) => t.nome === nome).chave;
  const ta = await tipo('Extra A - Amaci', a);
  const tb = await tipo('Extra B - Amaci', b);
  const evento = async (data, nome, chave) => (await api('POST', '/api/giras', ADMIN, { acao: 'evento', data, nome, tipo: chave })).json.find((e) => e.nome === nome).id;
  const perdido = await evento('2020-03-07', 'Amaci de Oxum perdido', ta);
  const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const reposicao = await evento(hoje, 'Amaci de Oxum extra', tb);
  await post(ADMIN, { acao: 'amaci', op: 'publicar', publicada: true });

  assert.equal((await post(aluno, { acao: 'amaciExtra', op: 'config', valor: '1' })).status, 403);
  assert.equal((await cfg({ op: 'config', valor: 'x' })).status, 400);
  assert.equal((await cfg({ op: 'config', valor: '80,00', vagas: 0, planoValor: '500', planoVisivel: true })).json.config.valor, 80);

  // Aluno atual com falta: pode pagar ou repor; com o Repor desligado, só pagar.
  let t = await ver(aluno);
  assert.equal(t.concluido, false);
  assert.equal(t.eventos.find((e) => e.id === reposicao).origemId, perdido);
  const doDia = async () => (await ver(aluno)).eventos.find((e) => e.id === reposicao);
  assert.deepEqual([(await doDia()).podePagar, (await doDia()).podeRepor], [true, false], 'sem autorização, só pagando');
  assert.equal((await post(aluno, { acao: 'amaciExtra', op: 'repor', eventoId: reposicao })).status, 409);
  const idExtra = sql(`select id from alunos where nome = 'Aluno Extra'`);
  const cadastro = (d) => post(ADMIN, { acao: 'aluno', id: idExtra, ...d });
  assert.equal((await cadastro({ repor: 'sim' })).status, 400);
  assert.equal((await cadastro({ repor: true })).json.dados[idExtra].repor, true);
  assert.deepEqual([(await doDia()).podePagar, (await doDia()).podeRepor], [true, true]);
  await cfg({ op: 'config', valor: '80', vagas: 1, repor: false });
  assert.deepEqual([(await doDia()).podePagar, (await doDia()).podeRepor], [true, false]);
  assert.equal((await post(aluno, { acao: 'amaciExtra', op: 'repor', eventoId: reposicao })).status, 409);
  assert.equal((await post(aluno, { acao: 'amaciExtra', op: 'plano' })).status, 403, 'plano é só para ex-aluno');
  await cfg({ op: 'config', valor: '80', vagas: 0, planoValor: '500', planoVisivel: true });
  assert.equal((await post(aluno, { acao: 'amaciExtra', op: 'repor', eventoId: reposicao })).status, 400, 'sem vaga');
  await cfg({ op: 'vagas', eventoId: reposicao, vagas: 1 });
  t = (await post(aluno, { acao: 'amaciExtra', op: 'repor', eventoId: reposicao })).json;
  const pedido = t.compras.find((c) => c.tipo === 'reposicao');
  assert.equal(pedido.status, 'aguardando');
  assert.equal((await post(aluno, { acao: 'amaciExtra', op: 'presenca', id: pedido.id, presente: true })).status, 403);
  await cfg({ op: 'presenca', id: pedido.id, presente: true });
  assert.equal(sql(`select status || ':' || por from amaci_presencas where evento_id = '${perdido}'`), 'p:reposicao');
  await cfg({ op: 'presenca', id: pedido.id, presente: false });
  assert.equal(sql(`select count(*) from amaci_presencas where evento_id = '${perdido}'`), '0');
  t = (await post(aluno, { acao: 'amaciExtra', op: 'desistir', id: pedido.id })).json;
  assert.equal(t.compras.length, 0);

  // Turma concluída: vira ex-aluno; o plano pago confirma o dia sem pagar de novo.
  await post(ADMIN, { acao: 'amaci', op: 'concluir', turmaId: a, concluida: true });
  assert.equal((await ver(aluno)).concluido, true);
  const alunoId = sql(`select id from alunos where nome = 'Aluno Extra'`);
  assert.equal((await post(aluno, { acao: 'amaciExtra', op: 'usarPlano', eventoId: reposicao })).status, 400, 'sem plano');
  sql(`insert into amaci_extra_compras (aluno_id, tipo, ano, status) values ('${alunoId}', 'plano', ${hoje.slice(0, 4)}, 'paga')`);
  t = (await post(aluno, { acao: 'amaciExtra', op: 'usarPlano', eventoId: reposicao })).json;
  assert.equal(t.compras.find((c) => c.tipo === 'plano_dia').status, 'paga');
  const adm = await ver(ADMIN);
  assert.equal(adm.compras.find((c) => c.tipo === 'plano_dia').alunoNome, 'Aluno Extra');

  // A cobrança paga confirma a compra avulsa.
  sql(`delete from amaci_extra_compras where aluno_id = '${alunoId}'`);
  const r = sql(`select amaci_extra_cobrar('{"alunoId":"${alunoId}","nome":"Aluno Extra","eventoId":"${reposicao}"}'::jsonb) ->> 'id'`);
  sql(`update asaas_cobrancas set status = 'paga' where id = '${r}'`);
  assert.equal(sql(`select status || ':' || avisar from amaci_extra_compras where aluno_id = '${alunoId}'`), 'paga:true');
  // Pagou para repor a falta: a presença no extra também vale no amaci perdido.
  sql(`update amaci_extra_compras set origem_id = '${perdido}' where aluno_id = '${alunoId}'`);
  await cfg({ op: 'presenca', id: sql(`select id from amaci_extra_compras where aluno_id = '${alunoId}'`), presente: true });
  assert.equal(sql(`select status || ':' || por from amaci_presencas where evento_id = '${perdido}'`), 'p:reposicao');
  await post(ADMIN, { acao: 'amaci', op: 'concluir', turmaId: a, concluida: false });
  // Turma chamada Ex-aluno: vê a sub-aba e pode comprar, sem marcar como concluída.
  const nomeA = sql(`select nome from turmas_alunos where id = '${a}'`);
  sql(`delete from amaci_extra_compras where aluno_id = '${alunoId}'`);
  sql(`update turmas_alunos set nome = 'Ex-aluno' where id = '${a}'`);
  t = await ver(aluno);
  assert.deepEqual([t.visivel, t.concluido, t.eventos.find((e) => e.id === reposicao).podePagar], [true, true, true]);
  // Visível para os ex-alunos: desligado, some para quem não tem pedido; salvar o resto da configuração não mexe nele.
  assert.equal((await post(aluno, { acao: 'amaciExtra', op: 'visivel', visivel: true })).status, 403);
  assert.equal((await cfg({ op: 'visivel', visivel: 'nao' })).status, 400);
  assert.equal((await cfg({ op: 'visivel', visivel: false })).json.config.valor, 80);
  await cfg({ op: 'config', valor: '80', vagas: 0, planoValor: '500', planoVisivel: true });
  assert.equal((await ver(aluno)).visivel, false);
  sql(`insert into amaci_extra_compras (aluno_id, tipo, ano, status) values ('${alunoId}', 'plano', ${hoje.slice(0, 4)}, 'paga')`);
  assert.equal((await ver(aluno)).visivel, true, 'quem já tem compra continua vendo');
  sql(`delete from amaci_extra_compras where aluno_id = '${alunoId}'`);
  await cfg({ op: 'visivel', visivel: true });
  assert.equal((await ver(aluno)).visivel, true);
  sql(`update turmas_alunos set nome = '${nomeA}' where id = '${a}'`);

  // Mudou para a turma Ex-alunos: guarda a turma de origem, e a falta continua valendo para repor.
  sql(`delete from amaci_presencas where evento_id = '${perdido}'`);
  const exT = (await turma('Ex-alunos')).turmas.find((x) => x.nome === 'Ex-alunos').id;
  const origemDe = (r) => r.json.dados[idExtra].turmaOrigem;
  assert.equal(origemDe(await cadastro({ turmaId: exT })), a);
  assert.deepEqual([(await doDia()).origemId, (await doDia()).podeRepor], [perdido, true]);
  // Informada à mão; sem origem, não há falta (mas pode comprar).
  assert.equal(origemDe(await cadastro({ turmaOrigem: '' })), '');
  assert.deepEqual([(await doDia()).origemId, (await doDia()).podePagar], [undefined, true]);
  assert.equal(origemDe(await cadastro({ turmaOrigem: a })), a);
  assert.equal((await cadastro({ turmaOrigem: '00000000-0000-4000-8000-000000000000' })).status, 400);
  // A turma de origem removida fica arquivada, com as faltas; voltar para uma turma comum esquece a origem.
  await post(ADMIN, { acao: 'excluirTurma', id: a });
  assert.equal((await doDia()).origemId, perdido);
  assert.equal(origemDe(await cadastro({ turmaId: b })), '');
  await post(ADMIN, { acao: 'amaci', op: 'publicar', publicada: false });
});

caso(144, 'amaci do ex-aluno: orixás da última turma e o interruptor da aba', async () => {
  const post = (t, b) => api('POST', '/api/pessoas', t, b);
  const nova = async (nome) => (await post(ADMIN, { acao: 'turma', nome })).json.turmas.find((t) => t.nome === nome).id;
  const a = await nova('Turma Ultima');
  const ex = await nova('Ex alunos teste');
  const id = (await post(ADMIN, { acao: 'alunos', nome: 'Aluna Ultima Turma', turmaId: a })).json.alunos.find((x) => x.nome === 'Aluna Ultima Turma').id;
  const t = await tokenAluno('Aluna Ultima Turma');
  const tipo = (await api('POST', '/api/giras', ADMIN, { acao: 'eventoTipo', nome: 'Ultima - Amaci', turmas: [a] })).json.tipos.find((x) => x.nome === 'Ultima - Amaci').chave;
  await api('POST', '/api/giras', ADMIN, { acao: 'evento', data: '2020-05-02', nome: 'Amaci de Oxum ultima', tipo });
  await post(ADMIN, { acao: 'amaci', op: 'turma', turmaId: a, orixas: ['oxala'] });
  await post(ADMIN, { acao: 'amaci', op: 'publicar', publicada: true });
  const ver = () => api('GET', '/api/pessoas?lista=amaci', t);
  const liberados = async () => (await ver()).json.liberados;
  const aba = (visivel, quem = ADMIN) => post(quem, { acao: 'amaciExtra', op: 'aba', visivel });
  try {
    assert.deepEqual(await liberados(), ['oxala'], 'aluna atual: só os marcados');
    await post(ADMIN, { acao: 'aluno', id, turmaId: ex });
    assert.deepEqual(await liberados(), ['oxala', 'oxum'], 'os marcados e os já feitos pela última turma');
    // A turma Ex-alunos removida leva para o bloco Ex-alunos: a última turma continua valendo e dá para corrigir.
    await post(ADMIN, { acao: 'excluirTurma', id: ex });
    assert.deepEqual(await liberados(), ['oxala', 'oxum']);
    const exDe = async () => (await api('GET', '/api/pessoas?lista=alunos', ADMIN)).json.exAlunos.find((x) => x.id === id);
    assert.equal((await exDe()).turmaOrigem, a);
    await post(ADMIN, { acao: 'aluno', id, turmaOrigem: '' });
    assert.deepEqual(await liberados(), []);
    await post(ADMIN, { acao: 'aluno', id, turmaOrigem: a });
    assert.equal((await exDe()).turmaOrigem, a);
    // Interruptor: a aba inteira some, e o servidor recusa.
    assert.equal((await aba(false, t)).status, 403);
    assert.equal((await aba('nao')).status, 400);
    assert.equal((await aba(false)).json.abaExAlunos, false);
    assert.equal((await ver()).status, 403);
    assert.equal((await aba(true)).json.abaExAlunos, true);
    assert.equal((await ver()).status, 200);
    // De volta a uma turma concluída, ainda é ex-aluna no Amaci: o interruptor vale; reaberta, não.
    await post(ADMIN, { acao: 'reativarAluno', id });
    await post(ADMIN, { acao: 'aluno', id, turmaId: a });
    await aba(false);
    assert.equal((await ver()).status, 200, 'aluna atual não é afetada');
    await post(ADMIN, { acao: 'amaci', op: 'concluir', turmaId: a, concluida: true });
    assert.equal((await ver()).status, 403);
  } finally {
    await aba(true);
    await post(ADMIN, { acao: 'amaci', op: 'publicar', publicada: false });
    await post(ADMIN, { acao: 'excluirAluno', id });
    await post(ADMIN, { acao: 'apagarAluno', id });
  }
});
