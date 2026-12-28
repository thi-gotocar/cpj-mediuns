// Testes de integração da API: fila de senhas.
// Roda pelo test/api.test.js (ordem e banco compartilhados): veja test/api/contexto.js.

import { caso, assert, api, base, ADMIN, USER, TERREIRO, tokenCorrente } from './contexto.js';

caso(105, 'v164: fila de senhas — sem login, no terreiro, preferencial primeiro, limite só no atendimento', async () => {
  const { hojeBR } = await import('../../api/_lib/http.js');
  const hoje = hojeBR();
  const rota = '/api/giras/' + hoje;
  // Pedido de um celular: o token dele vai no cabeçalho X-Fila-Token.
  const cel = async (token, metodo, corpo, auth) => {
    const r = await fetch(base + rota + (metodo === 'GET' ? '?lista=fila' : ''), {
      method: metodo,
      headers: { 'X-Fila-Token': token, ...(auth ? { Authorization: 'Bearer ' + auth } : {}), ...(corpo ? { 'Content-Type': 'application/json' } : {}) },
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
    return { status: r.status, json: await r.json().catch(() => null) };
  };
  const aqui = { lat: TERREIRO.lat, lon: TERREIRO.lon };
  const entrar = (token, tipo, nome) => cel(token, 'POST', { acao: 'filaEntrar', tipo, nome, ...aqui });
  const [T1, T2, T3] = ['aparelho-um-0000000000001', 'aparelho-dois-000000000002', 'aparelho-tres-000000000003'];

  await api('DELETE', rota, ADMIN);
  assert.equal((await cel(T1, 'GET')).json.existe, false, 'sem gira hoje');
  await api('PUT', rota, ADMIN, { titulo: 'Gira da fila' });
  assert.equal((await cel(T1, 'GET')).json.aberta, false);
  assert.equal((await entrar(T1, 'atendimento', 'Ana')).status, 409, 'fila fechada');

  // Controlam a fila: função Senha (cadastro ou troca do dia), quem edita a Gira e o root; cambone não.
  await api('POST', '/api/pessoas', ADMIN, { nome: 'Fila Senha', funcao: 'senha' });
  await api('POST', '/api/pessoas', ADMIN, { nome: 'Fila Cambone', funcao: 'cambone' });
  const SENHA = await tokenCorrente('Fila Senha');
  const CAMB = await tokenCorrente('Fila Cambone');
  assert.equal((await api('POST', rota, CAMB, { acao: 'filaConfig', aberta: true })).status, 403);
  assert.equal((await api('GET', rota + '?lista=filaPainel')).status, 401);
  const cfg = await api('POST', rota, SENHA, { acao: 'filaConfig', aberta: true, limite: 1 });
  assert.equal(cfg.status, 200, JSON.stringify(cfg.json));
  assert.deepEqual([cfg.json.aberta, cfg.json.limite], [true, 1]);
  assert.equal((await api('POST', rota, SENHA, { acao: 'filaConfig', limite: 5000 })).status, 400);

  // Fora do terreiro, recusa; no terreiro, pega a senha.
  assert.equal((await cel(T1, 'POST', { acao: 'filaEntrar', tipo: 'atendimento', nome: 'Ana', lat: 0, lon: 0 })).status, 403);
  const a1 = await entrar(T1, 'atendimento', 'Ana');
  assert.equal(a1.status, 200, JSON.stringify(a1.json));
  assert.deepEqual([a1.json.minha.tipo, a1.json.minha.numero, a1.json.minha.aFrente], ['atendimento', 1, 0]);
  // O mesmo celular com senha aguardando recebe a mesma (não pega outra).
  assert.equal((await entrar(T1, 'preferencial', 'Ana')).json.minha.numero, 1);
  assert.equal((await entrar(T1, 'preferencial', 'Ana')).json.minha.tipo, 'atendimento');

  // Atendimento lotou: sobra o passe. Preferencial fica fora do limite.
  const lotado = await entrar(T2, 'atendimento', 'Bia');
  assert.equal(lotado.status, 409);
  assert.match(lotado.json.erro, /passe/);
  assert.equal((await cel(T2, 'GET')).json.atendimentoLotado, true);
  assert.equal((await entrar(T2, 'passe', 'Bia')).json.minha.numero, 1);
  assert.equal((await entrar(T3, 'preferencial', 'Cida')).json.minha.tipo, 'preferencial');
  assert.equal((await cel(T1, 'GET')).json.minha.aFrente, 1, 'a preferencial passa na frente do atendimento');

  // v171: o resumo é igual para todos (sem a própria senha nem nomes), com os números aguardando, e a Vercel pode guardá-lo.
  const rr = await fetch(base + rota + '?lista=filaResumo');
  assert.equal(rr.status, 200);
  assert.match(rr.headers.get('cache-control'), /public.*s-maxage=3/);
  const semGira = await fetch(base + '/api/giras/2001-01-01?lista=filaResumo');
  assert.match(semGira.headers.get('cache-control'), /public.*s-maxage=600/, 'dia sem gira fica mais tempo na Vercel');
  assert.equal((await semGira.json()).existe, false);
  const res = await rr.json();
  assert.equal(res.minha, undefined);
  assert.equal(res.eu, undefined);
  assert.deepEqual(res.espera, { preferencial: [1], atendimento: [1], passe: [1] });
  assert.equal(res.aberta, true);
  assert.ok(!JSON.stringify(res).includes('Ana'), 'o resumo não tem nomes');

  // Balcão: sem celular e sem localização; o painel tem nome e telefone.
  const bal = await api('POST', rota, SENHA, { acao: 'filaBalcao', tipo: 'preferencial', nome: 'Dona Maria', telefone: '(11) 9999-0000' });
  assert.equal(bal.status, 200, JSON.stringify(bal.json));
  assert.equal(bal.json.senhas.length, 4);
  assert.equal(bal.json.senhas.find((s) => s.nome === 'Dona Maria').telefone, '1199990000');
  assert.equal((await api('POST', rota, CAMB, { acao: 'filaBalcao', tipo: 'passe', nome: 'X' })).status, 403);

  // Chamar: as preferenciais primeiro (na ordem), depois o atendimento; o passe é outra fila.
  const chamar = (fila) => api('POST', rota, ADMIN, { acao: 'filaChamar', fila });
  const quem = (r) => { const c = r.json.chamadas[0]; return c.tipo + c.numero; };
  assert.equal(quem(await chamar('atendimento')), 'preferencial1');
  assert.equal(quem(await chamar('atendimento')), 'preferencial2');
  assert.equal(quem(await chamar('atendimento')), 'atendimento1');
  assert.equal((await chamar('atendimento')).status, 409, 'ninguém aguardando');
  assert.equal(quem(await chamar('passe')), 'passe1');
  const pub = (await cel(T1, 'GET')).json;
  assert.equal(pub.minha.status, 'chamada');
  // v176: a TV mostra o nome de quem está sendo chamado agora; telefone, nunca.
  assert.ok(pub.chamadas.every((c) => !('telefone' in c)), 'o público não vê o telefone');
  assert.equal(pub.chamadas.find((c) => c.tipo === 'atendimento' && c.numero === 1)?.nome, 'Ana');
  // OK (atendida): sai das chamadas (e da TV).
  const idAna = bal.json.senhas.find((s) => s.nome === 'Ana').id;
  const ok = await api('POST', rota, SENHA, { acao: 'filaMarcar', id: idAna, status: 'atendida' });
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  assert.ok(!ok.json.chamadas.some((c) => c.tipo === 'atendimento' && c.numero === 1), 'atendida sai da TV');
  assert.equal(ok.json.senhas.find((s) => s.id === idAna).status, 'atendida');
  await api('POST', rota, SENHA, { acao: 'filaMarcar', id: idAna, status: 'chamada' });

  // Ausente e volta para a fila; desistir libera a vaga do atendimento.
  const idA1 = bal.json.senhas.find((s) => s.nome === 'Ana').id;
  await api('POST', rota, SENHA, { acao: 'filaMarcar', id: idA1, status: 'aguardando' });
  assert.equal((await cel(T1, 'GET')).json.minha.status, 'aguardando');
  assert.equal((await cel(T1, 'POST', { acao: 'filaDesistir' })).json.minha, null);
  assert.equal((await entrar(T2, 'atendimento', 'Bia')).json.minha.numero, 2, 'o passe já chamado não impede outra senha');

  // Trocar a data da gira leva a fila junto; encerrada, a fila fecha.
  const amanha = new Date(Date.parse(hoje + 'T12:00:00Z') + 86400000).toISOString().slice(0, 10);
  await api('DELETE', '/api/giras/' + amanha, ADMIN);
  assert.equal((await api('POST', rota, ADMIN, { acao: 'mudarData', para: amanha })).status, 200);
  assert.equal((await api('GET', '/api/giras/' + amanha + '?lista=filaPainel', ADMIN)).json.senhas.length, 5);
  await api('DELETE', '/api/giras/' + amanha, ADMIN);
  for (const n of ['Fila Senha', 'Fila Cambone']) {
    const p = (await api('GET', '/api/pessoas', ADMIN)).json.find((x) => x.nome === n);
    if (p) await api('DELETE', '/api/pessoas/' + p.id, ADMIN);
  }
});

caso(106, 'v165/v167: chamar várias senhas de uma vez — um tipo por lote (preferenciais primeiro), na ordem, só as que aguardam', async () => {
  const { hojeBR } = await import('../../api/_lib/http.js');
  const rota = '/api/giras/' + hojeBR();
  await api('DELETE', rota, ADMIN);
  await api('PUT', rota, ADMIN, { titulo: 'Gira do lote' });
  const balcao = (tipo, nome) => api('POST', rota, ADMIN, { acao: 'filaBalcao', tipo, nome });
  for (const n of ['A1', 'A2', 'A3']) await balcao('atendimento', n);
  await balcao('preferencial', 'P1');
  await balcao('preferencial', 'P2');
  await balcao('passe', 'S1');
  assert.equal((await api('POST', rota, ADMIN, { acao: 'filaChamar', fila: 'atendimento', quantidade: 21 })).status, 400);
  assert.equal((await api('POST', rota, ADMIN, { acao: 'filaChamar', fila: 'atendimento', quantidade: 1.5 })).status, 400);
  const r = await api('POST', rota, ADMIN, { acao: 'filaChamar', fila: 'atendimento', quantidade: 10 });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  // Pediu 10 com 2 preferenciais e 3 atendimentos: o lote é só das preferenciais (até acabar); o atendimento espera.
  const nomes = (x, st) => x.json.senhas.filter((s) => s.status === st).map((s) => s.nome).sort();
  assert.deepEqual(nomes(r, 'chamada'), ['P1', 'P2']);
  assert.deepEqual(r.json.chamadas.map((c) => c.tipo + c.numero), ['preferencial2', 'preferencial1'], 'a última chamada vem primeiro');
  // Acabaram as preferenciais: o próximo lote é de atendimento; o passe fica.
  const r2 = await api('POST', rota, ADMIN, { acao: 'filaChamar', fila: 'atendimento', quantidade: 10 });
  assert.deepEqual(nomes(r2, 'chamada'), ['A1', 'A2', 'A3', 'P1', 'P2']);
  assert.equal(r2.json.chamadas[0].tipo + r2.json.chamadas[0].numero, 'atendimento3');
  assert.equal(r2.json.senhas.find((s) => s.nome === 'S1').status, 'aguardando');
  assert.equal((await api('POST', rota, ADMIN, { acao: 'filaChamar', fila: 'atendimento', quantidade: 10 })).status, 409);
  await api('DELETE', rota, ADMIN);
});

caso(107, 'v166: a página /fila recebe o nome e o telefone do cadastro de quem está logado (e só os dela)', async () => {
  const { hojeBR } = await import('../../api/_lib/http.js');
  const rota = '/api/giras/' + hojeBR() + '?lista=fila';
  const ver = async (auth) => (await fetch(base + rota, { headers: { 'X-Fila-Token': 'aparelho-cadastro-0000000001', ...(auth ? { Authorization: 'Bearer ' + auth } : {}) } })).json();
  await api('POST', '/api/pessoas', ADMIN, { nome: 'Fila Cadastro', funcao: 'cambone' });
  const p = (await api('GET', '/api/pessoas', ADMIN)).json.find((x) => x.nome === 'Fila Cadastro');
  await api('POST', '/api/auth/perfil', ADMIN, { pessoaId: p.id, info: { celular: '11987650001' } });
  const tok = await tokenCorrente('Fila Cadastro');
  assert.deepEqual((await ver(tok)).eu, { nome: 'Fila Cadastro', telefone: '11987650001', corrente: true });
  assert.equal((await ver(null)).eu, undefined, 'sem login, nada do cadastro');
  assert.equal((await ver('token-que-nao-vale')).eu, undefined, 'login inválido segue como quem não tem cadastro');
  // Logado, a sessão e a fila vão numa ida só: a senha pega com o login aparece em outro aparelho com o mesmo login.
  await api('DELETE', '/api/giras/' + hojeBR(), ADMIN);
  await api('PUT', '/api/giras/' + hojeBR(), ADMIN, { titulo: 'Gira do cadastro' });
  await api('POST', '/api/giras/' + hojeBR(), ADMIN, { acao: 'filaConfig', aberta: true });
  const pega = await fetch(base + '/api/giras/' + hojeBR(), { method: 'POST', headers: { 'X-Fila-Token': 'aparelho-cadastro-0000000001', Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' },
    body: JSON.stringify({ acao: 'filaEntrar', tipo: 'passe', lat: TERREIRO.lat, lon: TERREIRO.lon }) });
  assert.equal(pega.status, 200);
  const outro = await (await fetch(base + rota, { headers: { 'X-Fila-Token': 'aparelho-outro-00000000000002', Authorization: 'Bearer ' + tok } })).json();
  assert.equal(outro.minha?.nome, 'Fila Cadastro');
  assert.equal((await (await fetch(base + rota, { headers: { 'X-Fila-Token': 'aparelho-outro-00000000000002' } })).json()).minha, null);
  await api('DELETE', '/api/giras/' + hojeBR(), ADMIN);
  await api('DELETE', '/api/pessoas/' + p.id, ADMIN);
});

caso(108, 'v194: senha pega para outra pessoa: telefone obrigatório e a pessoa vê a senha ao entrar com esse celular', async () => {
  const { hojeBR } = await import('../../api/_lib/http.js');
  const g = '/api/giras/' + hojeBR();
  const cel = async (aparelho, auth, corpo) => {
    const r = await fetch(base + g + (corpo ? '' : '?lista=fila'), { method: corpo ? 'POST' : 'GET',
      headers: { 'X-Fila-Token': aparelho, Authorization: 'Bearer ' + auth, ...(corpo ? { 'Content-Type': 'application/json' } : {}) },
      body: corpo ? JSON.stringify({ ...corpo, lat: TERREIRO.lat, lon: TERREIRO.lon }) : undefined });
    return { status: r.status, json: await r.json() };
  };
  await api('POST', '/api/pessoas', ADMIN, { nome: 'Fila Quem Pega', funcao: 'cambone' });
  await api('POST', '/api/pessoas', ADMIN, { nome: 'Lurdes Depois', funcao: 'cambone' });
  const ps = (await api('GET', '/api/pessoas', ADMIN)).json;
  const quem = ps.find((x) => x.nome === 'Fila Quem Pega');
  const lurdes = ps.find((x) => x.nome === 'Lurdes Depois');
  await api('POST', '/api/auth/perfil', ADMIN, { pessoaId: lurdes.id, info: { celular: '(11) 98765-0002' } });
  const T1 = await tokenCorrente('Fila Quem Pega');
  const T2 = await tokenCorrente('Lurdes Depois');
  await api('DELETE', g, ADMIN);
  await api('PUT', g, ADMIN, { titulo: 'Gira para outra pessoa' });
  await api('POST', g, ADMIN, { acao: 'filaConfig', aberta: true });
  const pedido = { acao: 'filaEntrar', tipo: 'passe', nome: 'Dona Lurdes', outra: true };
  assert.equal((await cel('aparelho-quem-pega-000000001', T1, pedido)).status, 400, 'sem telefone não pega para outra pessoa');
  assert.equal((await cel('aparelho-root-00000000000003', ADMIN, { ...pedido, telefone: '11987650002' })).status, 403, 'só a corrente pega para outra pessoa');
  assert.equal((await cel('aparelho-quem-pega-000000001', T1)).json.eu.corrente, true);
  const r = await cel('aparelho-quem-pega-000000001', T1, { ...pedido, telefone: '+55 11 98765-0002' });
  assert.equal(r.status, 200);
  assert.equal(r.json.minha.quem, 'paraOutra');
  // A pessoa entra no app (outro celular) com esse número no cadastro: vê a senha; pedir de novo devolve a mesma.
  const v = (await cel('aparelho-lurdes-0000000000002', T2)).json;
  assert.equal(v.minha?.nome, 'Dona Lurdes');
  assert.equal(v.minha.quem, 'porOutro');
  const de = await cel('aparelho-lurdes-0000000000002', T2, { acao: 'filaEntrar', tipo: 'atendimento', nome: 'Lurdes Depois' });
  assert.equal(de.json.minha.numero, r.json.minha.numero);
  assert.equal((await api('GET', g + '?lista=filaPainel', ADMIN)).json.senhas.length, 1);
  // Sem "para outra pessoa", o telefone digitado não liga a senha a ninguém.
  await api('POST', g, ADMIN, { acao: 'filaBalcao', tipo: 'passe', nome: 'Outra Lurdes', telefone: '11987650002' });
  assert.equal((await cel('aparelho-lurdes-0000000000002', T2)).json.minha.nome, 'Dona Lurdes');
  // Ela pode desistir; some para os dois.
  assert.equal((await cel('aparelho-lurdes-0000000000002', T2, { acao: 'filaDesistir' })).json.minha, null);
  assert.equal((await cel('aparelho-quem-pega-000000001', T1)).json.minha, null);
  await api('DELETE', g, ADMIN);
  await api('DELETE', '/api/pessoas/' + quem.id, ADMIN);
  await api('DELETE', '/api/pessoas/' + lurdes.id, ADMIN);
});

caso(109, 'v234: senha pelo QR do dia — sem localização, telefone obrigatório, QR novo invalida o antigo e a senha se liga ao cadastro', async () => {
  const { hojeBR } = await import('../../api/_lib/http.js');
  const g = '/api/giras/' + hojeBR();
  const cel = async (aparelho, corpo, auth) => {
    const r = await fetch(base + g + (corpo ? '' : '?lista=fila'), { method: corpo ? 'POST' : 'GET',
      headers: { 'X-Fila-Token': aparelho, ...(auth ? { Authorization: 'Bearer ' + auth } : {}), ...(corpo ? { 'Content-Type': 'application/json' } : {}) },
      body: corpo ? JSON.stringify(corpo) : undefined });
    return { status: r.status, json: await r.json().catch(() => null) };
  };
  const [A1, A2, A3, A4] = ['aparelho-qr-um-0000000000001', 'aparelho-qr-dois-00000000002', 'aparelho-qr-tres-00000000003', 'aparelho-qr-quatro-000000004'];
  await api('POST', '/api/pessoas', ADMIN, { nome: 'Fila Pelo QR', funcao: 'cambone' });
  const p = (await api('GET', '/api/pessoas', ADMIN)).json.find((x) => x.nome === 'Fila Pelo QR');
  await api('POST', '/api/auth/perfil', ADMIN, { pessoaId: p.id, info: { celular: '(21) 99876-5432' } });
  await api('DELETE', g, ADMIN);
  await api('PUT', g, ADMIN, { titulo: 'Gira do QR' });
  await api('POST', g, ADMIN, { acao: 'filaConfig', aberta: true });

  // Modo localização (o padrão): o painel dá a chave da TV, sem código; pedido com código é recusado.
  let painel = (await api('GET', g + '?lista=filaPainel', ADMIN)).json;
  assert.equal(painel.modo, 'local');
  assert.equal(painel.qr.codigo, null);
  assert.ok(painel.qr.chave);
  assert.equal(painel.qrVersao, undefined, 'a versão do QR não sai do servidor');
  const pedido = { acao: 'filaEntrar', tipo: 'atendimento', nome: 'Visitante QR', telefone: '(21) 99876-5432' };
  assert.equal((await cel(A1, { ...pedido, codigo: 'qualquer12' })).status, 409);

  // Modo QR.
  assert.equal((await api('POST', g, ADMIN, { acao: 'filaConfig', modo: 'outro' })).status, 400);
  painel = (await api('POST', g, ADMIN, { acao: 'filaConfig', modo: 'qr' })).json;
  const codigo = painel.qr.codigo;
  assert.match(codigo, /^[\w-]{10}$/);
  // A TV e o cartaz leem o código só com a chave do painel.
  assert.equal((await fetch(base + g + '?lista=filaQr&k=errada')).status, 404);
  assert.equal((await (await fetch(base + g + '?lista=filaQr&k=' + painel.qr.chave)).json()).codigo, codigo);
  assert.equal((await cel(A1, { ...pedido, lat: TERREIRO.lat, lon: TERREIRO.lon })).status, 409, 'no modo QR, a localização não basta');
  assert.equal((await cel(A1, { ...pedido, codigo: 'errado1234' })).status, 403);
  assert.equal((await cel(A1, { ...pedido, telefone: '', codigo })).status, 400, 'telefone obrigatório');
  assert.equal((await cel(A1, { ...pedido, telefone: '998765432', codigo })).status, 400, 'telefone sem DDD');
  const r = await cel(A1, { ...pedido, codigo });
  assert.equal(r.status, 200);
  assert.equal(r.json.minha.nome, 'Visitante QR');
  assert.equal(r.json.modo, 'qr');
  // Uma senha aguardando por telefone: outro celular com o mesmo número é recusado.
  assert.equal((await cel(A2, { ...pedido, nome: 'Outro Nome', telefone: '+55 21 99876-5432', codigo })).status, 409);
  assert.equal((await api('GET', g + '?lista=filaPainel', ADMIN)).json.senhas[0].qr, true);

  // A pessoa entra no app (outro aparelho) com esse celular no cadastro: vê a senha e pedir de novo devolve a mesma.
  const tok = await tokenCorrente('Fila Pelo QR');
  const v = (await cel(A3, null, tok)).json;
  assert.equal(v.minha?.numero, r.json.minha.numero);
  assert.equal(v.minha.quem, 'peloTelefone');
  assert.equal((await cel(A3, { ...pedido, codigo }, tok)).json.minha.numero, r.json.minha.numero);

  // Gerar QR novo (só quem controla a fila): o código antigo para de valer.
  assert.equal((await api('POST', g, tok, { acao: 'filaNovoQr' })).status, 403);
  const novo = (await api('POST', g, ADMIN, { acao: 'filaNovoQr' })).json.qr.codigo;
  assert.notEqual(novo, codigo);
  assert.equal((await cel(A4, { ...pedido, telefone: '21911112222', codigo })).status, 403);
  assert.equal((await cel(A4, { ...pedido, telefone: '21911112222', codigo: novo })).status, 200);

  // Os dois: vale o QR ou a localização.
  await api('POST', g, ADMIN, { acao: 'filaConfig', modo: 'ambos' });
  assert.equal((await cel(A2, { ...pedido, tipo: 'passe', telefone: '21933334444', lat: TERREIRO.lat, lon: TERREIRO.lon })).status, 200);

  // Desistir pelo app libera a senha pega pelo QR.
  assert.equal((await cel(A3, { acao: 'filaDesistir' }, tok)).json.minha, null);
  assert.equal((await cel(A1)).json.minha, null);
  await api('DELETE', g, ADMIN);
  await api('DELETE', '/api/pessoas/' + p.id, ADMIN);
});

caso(111, 'v168: a fila na aba Geral tem o interruptor Visível para todos, só do root (começa desligado)', async () => {
  const { hojeBR } = await import('../../api/_lib/http.js');
  const publico = async () => (await fetch(base + '/api/giras/' + hojeBR() + '?lista=fila')).json();
  assert.deepEqual((await api('GET', '/api/giras?lista=filaGeral', ADMIN)).json, { ativa: false });
  assert.equal((await publico()).blocoGeral, false);
  assert.equal((await api('GET', '/api/giras?lista=filaGeral', USER)).status, 403);
  // Também no lote dos blocos da Geral (parte fila), com a mesma recusa para quem não é root.
  assert.deepEqual((await api('GET', '/api/oferendas?lista=geral&partes=fila', ADMIN)).json.fila, { ativa: false });
  assert.equal((await api('GET', '/api/oferendas?lista=geral&partes=fila', USER)).json.fila.status, 403);
  assert.equal((await api('POST', '/api/giras', USER, { acao: 'filaGeral', ativa: true })).status, 403);
  assert.equal((await api('POST', '/api/giras', ADMIN, { acao: 'filaGeral', ativa: 'sim' })).status, 400);
  assert.deepEqual((await api('POST', '/api/giras', ADMIN, { acao: 'filaGeral', ativa: true })).json, { ativa: true });
  assert.equal((await publico()).blocoGeral, true, 'o bloco lê pela rota da fila');
  await api('POST', '/api/giras', ADMIN, { acao: 'filaGeral', ativa: false });
});

caso(114, 'v174: fila só com senha manual — o celular não pega senha; o balcão emite', async () => {
  const { hojeBR } = await import('../../api/_lib/http.js');
  const rota = '/api/giras/' + hojeBR();
  await api('DELETE', rota, ADMIN);
  await api('PUT', rota, ADMIN, { titulo: 'Gira só no balcão' });
  const cfg = await api('POST', rota, ADMIN, { acao: 'filaConfig', aberta: true, manual: true });
  assert.equal(cfg.status, 200, JSON.stringify(cfg.json));
  assert.equal(cfg.json.manual, true);
  assert.equal((await api('POST', rota, ADMIN, { acao: 'filaConfig', manual: 'sim' })).status, 400);
  const cel = await fetch(base + rota, { method: 'POST', headers: { 'X-Fila-Token': 'aparelho-manual-000000000001', 'Content-Type': 'application/json' },
    body: JSON.stringify({ acao: 'filaEntrar', tipo: 'atendimento', nome: 'Ana', lat: TERREIRO.lat, lon: TERREIRO.lon }) });
  assert.equal(cel.status, 409);
  assert.match((await cel.json()).erro, /balcão/);
  assert.equal((await (await fetch(base + rota + '?lista=filaResumo')).json()).manual, true, 'a página e a TV sabem');
  const bal = await api('POST', rota, ADMIN, { acao: 'filaBalcao', tipo: 'atendimento', nome: 'Dona Rosa' });
  assert.equal(bal.status, 200);
  assert.equal(bal.json.senhas.length, 1);
  await api('DELETE', rota, ADMIN);
});

caso(117, 'v177: chamar em lote por tipo — Chamar Atendimento chama só atendimento, mesmo com preferencial aguardando', async () => {
  const { hojeBR } = await import('../../api/_lib/http.js');
  const rota = '/api/giras/' + hojeBR();
  await api('DELETE', rota, ADMIN);
  await api('PUT', rota, ADMIN, { titulo: 'Gira do lote por tipo' });
  const balcao = (tipo, nome) => api('POST', rota, ADMIN, { acao: 'filaBalcao', tipo, nome });
  for (const n of ['A1', 'A2']) await balcao('atendimento', n);
  await balcao('preferencial', 'P1');
  await balcao('passe', 'S1');
  assert.equal((await api('POST', rota, ADMIN, { acao: 'filaChamar', fila: 'atendimento', tipo: 'outro', quantidade: 10 })).status, 400);
  const r = await api('POST', rota, ADMIN, { acao: 'filaChamar', fila: 'atendimento', tipo: 'atendimento', quantidade: 10 });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const chamadas = (x) => x.json.senhas.filter((s) => s.status === 'chamada').map((s) => s.nome).sort();
  assert.deepEqual(chamadas(r), ['A1', 'A2'], 'só as de atendimento (as 2 que havia), a preferencial espera');
  const p = await api('POST', rota, ADMIN, { acao: 'filaChamar', fila: 'atendimento', tipo: 'preferencial', quantidade: 10 });
  assert.deepEqual(chamadas(p), ['A1', 'A2', 'P1']);
  assert.equal((await api('POST', rota, ADMIN, { acao: 'filaChamar', fila: 'atendimento', tipo: 'atendimento', quantidade: 10 })).status, 409, 'ninguém mais de atendimento');
  await api('DELETE', rota, ADMIN);
});
