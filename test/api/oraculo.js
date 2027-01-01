// Testes de integração da API: Oráculo.
// Roda pelo test/api.test.js (ordem e banco compartilhados): veja test/api/contexto.js.

import { caso, assert, sql, api, base, ADMIN, USER } from './contexto.js';

caso(118, 'v181: Oráculo — agenda, reserva travada, pagamento conferido no ASAAS, reagendar, presencial e cancelar', async () => {
  const { somarDias, agoraBR } = await import('../../shared/oraculo.js');
  const fetchReal = globalThis.fetch;
  const falso = { status: 'PENDING', n: 0, valores: {}, value: 0, deletados: [] };
  globalThis.fetch = async (url, op = {}) => {
    const u = String(url);
    if (!u.startsWith('http://asaas.teste/v3')) return fetchReal(url, op);
    const caminho = u.slice('http://asaas.teste/v3'.length);
    const json = (st, j) => new Response(JSON.stringify(j), { status: st, headers: { 'Content-Type': 'application/json' } });
    if (op.method === 'POST' && caminho === '/customers') return json(200, { id: 'cus_oraculo' });
    if (op.method === 'POST' && caminho === '/payments') {
      const b = JSON.parse(op.body);
      const id = 'pay_or' + (++falso.n);
      falso.valores[id] = b.value;
      falso.value = b.value;
      falso.descricao = b.description;
      return json(200, { id, value: b.value, dueDate: b.dueDate, invoiceUrl: 'https://sandbox.asaas.com/i/' + id, externalReference: b.externalReference, billingType: 'PIX' });
    }
    if (op.method === 'GET' && caminho.endsWith('/pixQrCode')) return json(200, { payload: '00020126ORACULO', encodedImage: 'iVBORw0KGgo=' });
    if (op.method === 'GET' && caminho.startsWith('/payments/')) { const id = caminho.split('/')[2]; return json(200, { id, status: falso.status, value: falso.valores[id] }); }
    if (op.method === 'DELETE') { falso.deletados.push(caminho); return json(200, { deleted: true }); }
    return json(404, { errors: [{ description: 'não encontrado' }] });
  };
  const nomes = ['ASAAS_COMPRAS_API_KEY', 'ASAAS_COMPRAS_WEBHOOK_TOKEN', 'ASAAS_COMPRAS_API_URL'];
  const env = Object.fromEntries(nomes.map((k) => [k, process.env[k]]));
  Object.assign(process.env, { ASAAS_COMPRAS_API_KEY: 'chave-teste', ASAAS_COMPRAS_WEBHOOK_TOKEN: 'token-teste', ASAAS_COMPRAS_API_URL: 'http://asaas.teste/v3' });
  const or = (tok, b) => api('POST', '/api/oferendas', tok, { acao: 'oraculo', ...b });
  const tela = (tok, extra = '') => api('GET', '/api/oferendas?lista=oraculo' + extra, tok);
  const hook = (corpo) => fetchReal(base + '/api/oferendas?webhook=asaas', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'asaas-access-token': 'token-teste' }, body: JSON.stringify(corpo),
  }).then((r) => r.status);
  try {
    // Nasce desligado: só quem administra vê; quem administra liga o Visível para todos.
    assert.equal((await tela(USER)).status, 403);
    assert.equal((await or(USER, { op: 'reservar', data: '2030-01-01', hora: '14:00' })).status, 403);
    assert.equal((await api('GET', '/api/auth/me', USER)).json.oraculoPublicado, false);
    assert.equal((await or(USER, { op: 'publicar', publicado: true })).status, 403);
    let p = await or(ADMIN, { op: 'publicar', publicado: true });
    assert.equal(p.json.publicado, true, JSON.stringify(p.json));
    assert.equal((await api('GET', '/api/auth/me', USER)).json.oraculoPublicado, true);
    // Só quem administra mexe na agenda; a configuração é validada no servidor.
    const config = { horarios: ['14:00', '15:30'], dias: [0, 1, 2, 3, 4, 5, 6], limiteDia: 1, diasFuturos: 30, valor: '290', contato: '11985546979' };
    assert.equal((await or(USER, { op: 'config', config })).status, 403);
    assert.match((await or(ADMIN, { op: 'config', config: { ...config, horarios: ['14:00', '14:30'] } })).json.erro, /1 hora/);
    let r = await or(ADMIN, { op: 'config', config });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.deepEqual(r.json.config.horarios, ['14:00', '15:30']);
    assert.ok(Array.isArray(r.json.todas), 'o root vê as consultas de todos');
    r = await tela(USER);
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal(r.json.todas, null, 'quem não administra não vê as consultas dos outros');
    assert.equal(r.json.admin, false);

    const d1 = somarDias(agoraBR().data, 2);
    const d2 = somarDias(agoraBR().data, 3);
    assert.equal((await or(USER, { op: 'reservar', data: somarDias(agoraBR().data, -1), hora: '14:00' })).status, 400, 'dia que passou');
    assert.equal((await or(USER, { op: 'reservar', data: d1, hora: '09:00' })).status, 400, 'horário fora da agenda');
    r = await or(USER, { op: 'reservar', data: d1, hora: '14:00' });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    let c = r.json.minhas[0];
    assert.deepEqual([c.data, c.hora, c.status], [d1, '14:00', 'reservada']);
    // O horário fica preso para os outros; o limite do dia (1) também fecha o 15:30.
    assert.equal((await or(ADMIN, { op: 'reservar', data: d1, hora: '14:00' })).status, 409);
    assert.equal((await or(ADMIN, { op: 'reservar', data: d1, hora: '15:30' })).status, 409, 'dia cheio');
    assert.ok((await tela(ADMIN)).json.ocupados.some((o) => o.data === d1 && o.hora === '14:00'));

    // Dados e link de pagamento: o valor vem da agenda, nunca do navegador.
    assert.match((await or(USER, { op: 'pagar', id: c.id, nome: 'Cliente Teste', nascimento: '31/02/90', mae: 'Mãe Teste', whatsapp: '11999990000' })).json.erro, /nascimento/);
    r = await or(USER, { op: 'pagar', id: c.id, nome: 'Cliente Teste', nascimento: '05/03/88', mae: 'Maria Teste', whatsapp: '(11) 99999-0000', cpf: '529.982.247-25', presencial: false, valor: 1 });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.deepEqual([falso.value, falso.descricao], [290, 'Oráculo - Maria Teste']);
    c = r.json.minhas[0];
    assert.deepEqual([c.nascimento, c.whatsapp, c.cobrancas[0].status, c.cobrancas[0].pixPayload], ['05/03/1988', '11999990000', 'pendente', '00020126ORACULO']);
    assert.equal(sql(`select count(*) from asaas_cobrancas where oraculo_id = '${c.id}'`), '1');
    assert.equal((await or(USER, { op: 'pagar', id: c.id, nome: 'Cliente Teste', nascimento: '05/03/88', mae: 'Maria Teste', whatsapp: '11999990000' })).status, 200);
    assert.equal(sql(`select count(*) from asaas_cobrancas where oraculo_id = '${c.id}'`), '1', 'tocar de novo não gera outro link');
    // A pessoa corrige os próprios dados (aguardando pagamento); outra pessoa não mexe; a data é validada.
    const novos = { id: c.id, nome: 'Cliente Corrigido', nascimento: '06/03/1988', mae: 'Maria Corrigida', whatsapp: '(11) 98888-7777' };
    assert.match((await or(USER, { op: 'editarDados', ...novos, nascimento: '31/02/88' })).json.erro, /nascimento/);
    assert.equal((await or(ADMIN, { op: 'editarDados', ...novos })).status, 400, 'consulta de outra pessoa');
    r = await or(USER, { op: 'editarDados', ...novos });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    c = r.json.minhas[0];
    assert.deepEqual([c.nome, c.nascimento, c.mae, c.whatsapp, c.status], ['Cliente Corrigido', '06/03/1988', 'Maria Corrigida', '11988887777', 'reservada']);
    // O Financeiro mostra a cobrança do Oráculo com grupo e descrição, e não corta nos 100 links mais novos.
    sql(`insert into asaas_cobrancas (chave, nome, pedido, valor, status) select 'p:teste-links', 'Links', 1, 10, 'paga' from generate_series(1, 120)`);
    const links = (await api('GET', '/api/oferendas?lista=asaas', ADMIN)).json.cobrancas;
    // A lista é a do mês atual em Brasília: o teste das Compras deixa um link de 2 dias atrás, que no começo do mês é do mês passado.
    const doMes = `to_char(criado_em at time zone 'America/Sao_Paulo', 'YYYY-MM') = to_char(now() at time zone 'America/Sao_Paulo', 'YYYY-MM')`;
    assert.equal(links.length, Number(sql(`select count(*) from asaas_cobrancas where status <> 'criando' and ${doMes}`)));
    const doOraculo = links.find((x) => x.valor === 290);
    assert.deepEqual(doOraculo.grupos, ['Oráculo']);
    assert.match(doOraculo.itens[0], /^Consulta · /);
    sql(`delete from asaas_cobrancas where chave = 'p:teste-links'`);
    // As Compras não mostram a cobrança do Oráculo.
    assert.ok(!((await api('GET', '/api/oferendas?lista=guias', USER)).json.cobrancas || []).some((x) => x.valor === 290));

    // A tela pergunta ao ASAAS: pendente não confirma; pago confirma e marca o aviso como dado.
    assert.equal((await tela(USER, '&conferir=1')).json.minhas[0].status, 'reservada');
    falso.status = 'RECEIVED';
    // Perguntou há pouco: a espera automática (2 min) não pergunta de novo; o "Já paguei" só espera 10 s.
    const haSegundos = (n) => sql(`update asaas_cobrancas set conferido_em = now() - interval '${n} seconds' where asaas_id = 'pay_or1'`);
    assert.equal((await tela(USER, '&conferir=agora')).json.minhas[0].status, 'reservada', 'toque repetido');
    haSegundos(30);
    assert.equal((await tela(USER, '&conferir=1')).json.minhas[0].status, 'reservada', 'automática, antes dos 2 min');
    r = await tela(USER, '&conferir=agora');
    c = r.json.minhas[0];
    assert.equal(c.status, 'confirmada', JSON.stringify(c));
    assert.ok(c.pagoEm);
    assert.equal(sql(`select avisar from oraculo_consultas where id = '${c.id}'`), 'f', 'o aviso foi consumido');
    assert.equal(sql(`select resultado from asaas_eventos where id = 'conferido:pay_or1'`), 'paga (Oráculo)');
    // O webhook que chega depois não repete nada.
    assert.equal(await hook({ id: 'evt_or1', event: 'PAYMENT_RECEIVED', payment: { id: 'pay_or1', value: 290 } }), 200);
    assert.equal(sql(`select resultado from asaas_eventos where id = 'evt_or1'`), 'já estava paga');

    // Com consulta marcada, não reserva outra: reagenda sem pagar de novo.
    assert.match((await or(USER, { op: 'reservar', data: d2, hora: '14:00' })).json.erro, /Reagendar/);
    r = await or(USER, { op: 'reservar', data: d2, hora: '15:30', consultaId: c.id });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.deepEqual([r.json.minhas[0].data, r.json.minhas[0].hora, r.json.minhas[0].status], [d2, '15:30', 'confirmada']);
    assert.equal(sql(`select count(*) from asaas_cobrancas where oraculo_id = '${c.id}'`), '1');
    assert.ok(!(await tela(ADMIN)).json.ocupados.some((o) => o.data === d1), 'o horário antigo ficou livre');

    // Presencial: o cliente pede, a admin aceita com a taxa, o cliente paga; o webhook confirma.
    assert.equal((await or(USER, { op: 'presencial', id: c.id })).status, 200);
    assert.equal((await or(USER, { op: 'responderPresencial', id: c.id, aceitar: true, valor: '80' })).status, 403);
    assert.equal((await or(ADMIN, { op: 'responderPresencial', id: c.id, aceitar: true, valor: '' })).status, 400);
    r = await or(ADMIN, { op: 'responderPresencial', id: c.id, aceitar: true, valor: '80,00' });
    const naAgenda = r.json.todas.find((x) => x.id === c.id);
    assert.deepEqual([naAgenda.presencial, naAgenda.presencialValor], ['aceito', 80]);
    falso.status = 'PENDING';
    r = await or(USER, { op: 'pagarPresencial', id: c.id });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal(falso.value, 80);
    falso.status = 'RECEIVED';
    assert.equal(await hook({ id: 'evt_or2', event: 'PAYMENT_RECEIVED', payment: { id: 'pay_or2', value: 80 } }), 200);
    assert.equal((await tela(USER)).json.minhas[0].presencial, 'pago');
    // Com a consulta marcada, a pessoa ainda corrige os dados (o presencial pago continua).
    r = await or(USER, { op: 'editarDados', id: c.id, nome: 'Cliente Teste', nascimento: '05/03/88', mae: 'Maria Teste', whatsapp: '11999990000' });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.deepEqual([r.json.minhas[0].status, r.json.minhas[0].presencial, r.json.minhas[0].nome], ['confirmada', 'pago', 'Cliente Teste']);

    // A admin cancela: sai a mensagem para o WhatsApp do cliente e o horário fica livre.
    r = await or(ADMIN, { op: 'cancelar', id: c.id, motivo: 'imprevisto da casa' });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.match(r.json.cancelada.mensagem, /Precisamos cancelar.*\n\nMotivo: imprevisto da casa/s);
    assert.match(r.json.cancelada.mensagem, /não perde o que pagou/);
    assert.equal(r.json.cancelada.whatsapp, '11999990000');
    assert.equal((await tela(USER)).json.minhas[0].status, 'cancelada');

    // Reserva ainda não paga: desistir cancela o link no ASAAS; bloqueio da admin fecha o horário.
    falso.status = 'PENDING';
    r = await or(USER, { op: 'reservar', data: d1, hora: '14:00' });
    c = r.json.minhas.find((x) => x.status === 'reservada');
    await or(USER, { op: 'pagar', id: c.id, nome: 'Cliente Teste', nascimento: '05/03/88', mae: 'Maria Teste', whatsapp: '11999990000' });
    assert.match((await or(USER, { op: 'reservar', data: d2, hora: '14:00' })).json.erro, /link de pagamento/);
    assert.equal((await or(USER, { op: 'desistir', id: c.id })).status, 200);
    assert.ok(falso.deletados.includes('/payments/pay_or3'));
    assert.equal((await or(USER, { op: 'bloquear', data: d2, hora: '14:00', bloquear: true })).status, 403);
    assert.equal((await or(ADMIN, { op: 'bloquear', data: d2, hora: '14:00', bloquear: true })).status, 200);
    assert.equal((await or(USER, { op: 'reservar', data: d2, hora: '14:00' })).status, 409, 'horário bloqueado');
    assert.equal((await or(ADMIN, { op: 'bloquear', data: d2, hora: '', bloquear: true })).status, 200);
    assert.equal((await or(USER, { op: 'reservar', data: d2, hora: '15:30' })).status, 400, 'dia todo bloqueado');
    // Bloquear um período (férias): o dia todo em cada dia; liberar devolve os dias.
    const d3 = somarDias(d2, 1), d4 = somarDias(d2, 3);
    assert.equal((await or(USER, { op: 'bloquearPeriodo', de: d3, ate: d4, bloquear: true })).status, 403);
    assert.match((await or(ADMIN, { op: 'bloquearPeriodo', de: d4, ate: d3, bloquear: true })).json.erro, /depois do começo/);
    r = await or(ADMIN, { op: 'bloquearPeriodo', de: d3, ate: d4, bloquear: true });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.deepEqual(r.json.bloqueios.filter((x) => !x.hora && x.data >= d3 && x.data <= d4).map((x) => x.data), [d3, somarDias(d3, 1), d4]);
    r = await or(ADMIN, { op: 'bloquearPeriodo', de: d3, ate: d4, bloquear: false });
    assert.equal(r.json.bloqueios.filter((x) => !x.hora && x.data >= d3).length, 0);

    // Compromisso da admin (agenda): só quem administra; ocupa o horário de consulta que encosta.
    assert.equal((await or(USER, { op: 'evento', data: d1, inicio: '15:00', fim: '16:00', nome: 'Pelo telefone' })).status, 403);
    assert.match((await or(ADMIN, { op: 'evento', data: d1, inicio: '16:00', fim: '15:00', nome: 'X' })).json.erro, /depois do início/);
    r = await or(ADMIN, { op: 'evento', data: d1, inicio: '15:00', fim: '16:00', nome: 'Pelo telefone', telefone: '(11) 97777-6666', nota: 'trazer foto' });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    const ev = r.json.eventos.find((e) => e.nome === 'Pelo telefone');
    assert.deepEqual([ev.telefone, ev.nota], ['11977776666', 'trazer foto']);
    let U = (await tela(USER)).json;
    assert.ok(U.tomados.some((t) => t.data === d1 && t.inicio === '15:00') && !JSON.stringify(U.tomados).includes('Pelo telefone'), 'o cliente vê o horário tomado, sem o nome');
    assert.equal(U.eventos, null);
    assert.equal((await or(USER, { op: 'reservar', data: d1, hora: '15:30' })).status, 409, 'compromisso das 15h às 16h ocupa o das 15:30');
    r = await or(ADMIN, { op: 'evento', id: ev.id, data: d1, inicio: '09:00', fim: '10:00', nome: 'Pelo telefone' });
    assert.equal(r.json.eventos.find((e) => e.id === ev.id).inicio, '09:00');
    assert.equal((await or(ADMIN, { op: 'eventoExcluir', id: ev.id })).json.eventos.some((e) => e.id === ev.id), false);

    // Aviso no aparelho: só quem administra inscreve; endereço precisa ser https.
    assert.equal((await or(USER, { op: 'push', endpoint: 'https://push.teste/1' })).status, 403);
    assert.equal((await or(ADMIN, { op: 'push', endpoint: 'http://push.teste/1' })).status, 400);
    assert.equal((await or(ADMIN, { op: 'push', endpoint: 'https://push.teste/1' })).status, 200);
    assert.equal((await or(ADMIN, { op: 'push', endpoint: 'https://push.teste/1', remover: true })).status, 200);
    // Aviso de teste: só quem administra; sem as chaves VAPID, diz que falta configurar.
    assert.equal((await or(USER, { op: 'pushTeste', endpoint: 'https://push.teste/1' })).status, 403);
    assert.equal((await or(ADMIN, { op: 'pushTeste', endpoint: 'https://push.teste/1' })).status, 503);
  } finally {
    globalThis.fetch = fetchReal;
    for (const k of nomes) { if (env[k] === undefined) delete process.env[k]; else process.env[k] = env[k]; }
    sql(`update sistema set valor = '{}' where chave = 'oraculo_config'`);
    sql('delete from oraculo_bloqueios');
    sql('delete from oraculo_eventos');
    sql(`update sistema set valor = 'false' where chave = 'oraculo_publicado'`);
  }
});

caso(130, 'v242: Oráculo — aviso da consulta marcada e lembrete pelo WhatsApp, só o root configura', async () => {
  const { somarDias, agoraBR } = await import('../../shared/oraculo.js');
  const fetchReal = globalThis.fetch;
  const enviadas = [];
  globalThis.fetch = async (url, op = {}) => {
    const cus = String(url).match(/^http:\/\/asaasb\.teste\/v3\/customers\/(cus_wa_\w+)$/)?.[1];
    if (cus) return new Response(JSON.stringify({ id: cus, name: 'Cliente Teste', mobilePhone: cus === 'cus_wa_novo' ? '11933332222' : null }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (!String(url).startsWith('https://graph.facebook.com/')) return fetchReal(url, op);
    enviadas.push(JSON.parse(op.body));
    return new Response(JSON.stringify({ messages: [{ id: 'wamid.' + enviadas.length }] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const nomes = ['SEGREDOS_CHAVE', 'CRON_SECRET', 'ASAAS_MENSALIDADE_API_KEY', 'ASAAS_MENSALIDADE_API_URL'];
  const env = Object.fromEntries(nomes.map((k) => [k, process.env[k]]));
  Object.assign(process.env, { SEGREDOS_CHAVE: 's'.repeat(40), CRON_SECRET: 'cron-teste' });
  const wa = (tok, b) => api('POST', '/api/usuarios', tok, { acao: 'whatsapp', origem: 'oraculo', ...b });
  const cron = (chave, qual = 'oraculo') => fetchReal(base + '/api/oferendas?cron=' + qual, { headers: { Authorization: 'Bearer ' + chave } }).then(async (r) => ({ status: r.status, json: await r.json() }));
  const textos = (m) => m.template.components[0].parameters.map((p) => p.text);
  const amanha = somarDias(agoraBR().data, 1), depois = somarDias(agoraBR().data, 2);
  const nova = (data, hora) => sql(`insert into oraculo_consultas (chave, data, hora, nome, whatsapp, expira_em)
    values ('p:teste-wa', '${data}', '${hora}', 'Bia Teste', '11955554444', now() + interval '15 minutes') returning id`).split('\n')[0];
  try {
    const { avisarMarcadas } = await import('../../api/_lib/oraculoWhats.js');
    assert.equal((await api('GET', '/api/usuarios?lista=whatsapp&origem=oraculo', USER)).status, 403);
    assert.equal((await wa(USER, { op: 'oraculo', oraculo: {} })).status, 403);
    const marcada = { ativo: true, modelo: 'oraculo_marcada', idioma: 'pt_BR', variaveis: 4 };
    const lembrete = { ativo: true, modelo: 'oraculo_lembrete', idioma: 'pt_BR', variaveis: 3 };
    let r = await wa(ADMIN, { op: 'oraculo', oraculo: { dias: 1, marcada, lembrete } });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    // Salvar a conta no Admin root não apaga os avisos do Oráculo.
    r = await wa(ADMIN, { op: 'salvar', config: { phoneNumberId: '123', versao: 'v22.0' }, token: 'token-teste' });
    assert.deepEqual([r.json.config.oraculo.marcada.modelo, r.json.config.ativo], ['oraculo_marcada', false], JSON.stringify(r.json));

    // Conta desligada: nada sai. Ligada: a consulta que acabou de ser marcada recebe uma vez só.
    const id = nova(amanha, '14:00');
    sql(`update oraculo_consultas set status = 'confirmada' where id = '${id}'`);
    // A ref do aviso usa o segundo da marcação: recua 1 minuto para o reagendamento não cair no mesmo.
    sql(`update oraculo_consultas set marcada_em = marcada_em - interval '1 minute' where id = '${id}'`);
    await avisarMarcadas();
    assert.equal(enviadas.length, 0);
    assert.equal((await wa(ADMIN, { op: 'ativar', ativo: true })).json.config.ativo, true);
    await avisarMarcadas(); await avisarMarcadas();
    assert.equal(enviadas.length, 1);
    assert.deepEqual([enviadas[0].to, enviadas[0].template.name], ['5511955554444', 'oraculo_marcada']);
    assert.deepEqual([textos(enviadas[0])[0], ...textos(enviadas[0]).slice(2)], ['Bia', '14:00', 'a distância']);
    // Reagendou: sai de novo. Marcada há mais de 2 horas (antes de ligar o aviso): não sai.
    sql(`update oraculo_consultas set hora = '15:30' where id = '${id}'`);
    await avisarMarcadas();
    assert.deepEqual([enviadas.length, textos(enviadas[1])[2]], [2, '15:30']);
    const velha = nova(depois, '14:00');
    sql(`update oraculo_consultas set status = 'confirmada' where id = '${velha}'`);
    sql(`update oraculo_consultas set marcada_em = now() - interval '3 hours' where id = '${velha}'`);
    await avisarMarcadas();
    assert.equal(enviadas.length, 2);

    // Lembrete: só com o segredo do cron, só as de amanhã, uma vez.
    assert.equal((await cron('errado')).status, 401);
    const c = await cron('cron-teste');
    assert.equal(c.status, 200, JSON.stringify(c.json));
    assert.deepEqual([enviadas.length, enviadas[2].template.name, textos(enviadas[2]).length], [3, 'oraculo_lembrete', 3]);
    assert.equal((await cron('cron-teste')).json.enviados, 0);
    // O cron das 9h leva os dois lembretes juntos.
    assert.equal((await cron('errado', 'diario')).status, 401);
    const dois = await cron('cron-teste', 'diario');
    assert.deepEqual([dois.status, dois.json.lembretes?.ok, dois.json.oraculo?.enviados], [200, true, 0], JSON.stringify(dois.json));
    assert.equal(enviadas.length, 3);

    // Teste pela tela e o painel só com as mensagens do Oráculo.
    r = await wa(ADMIN, { op: 'oraculoTeste', telefone: '(11) 94444-3333', aviso: 'marcada' });
    assert.equal(r.json.teste.ok, true, JSON.stringify(r.json));
    r = await wa(ADMIN, { op: 'teste', telefone: '11944443333' });
    assert.deepEqual([r.json.teste.ok, enviadas.at(-1).template.name], [true, 'hello_world']);
    sql(`insert into notificacoes (ref, origem, evento, modelo, idioma) values ('asaas:x', 'asaas', 'paga', 'm', 'pt_BR')`);
    r = await api('GET', '/api/usuarios?lista=whatsapp&origem=oraculo', ADMIN);
    assert.equal(r.json.painel.ultimas.length, 5);
    assert.equal((await api('GET', '/api/usuarios?lista=whatsapp', ADMIN)).json.painel.ultimas.length, 6);

    // Aviso de cobrança com o botão Pix: o teste leva o pedido; sem marcar, não leva.
    const eventos = { lembrete: { modelo: 'pagamento_a_vencer', variaveis: 2, contas: ['B'], pix: true }, paga: { modelo: 'pago', variaveis: 1 } };
    r = await wa(ADMIN, { op: 'salvar', config: { phoneNumberId: '123', versao: 'v22.0', eventos } });
    assert.deepEqual([r.json.config.eventos.lembrete.pix, r.json.config.eventos.paga.pix], [true, false]);
    const antesPix = enviadas.length;
    for (const aviso of ['lembrete', 'paga']) assert.equal((await wa(ADMIN, { op: 'avisoTeste', telefone: '11955554444', aviso })).json.teste.ok, true);
    const [comPix, semPix] = enviadas.slice(antesPix).map((m) => m.template.components);
    assert.deepEqual(comPix.map((x) => x.sub_type || x.type), ['body', 'order_details']);
    assert.equal(comPix[1].parameters[0].action.order_details.total_amount.value, 500);
    assert.deepEqual(semPix.map((x) => x.type), ['body']);

    // Painel: a lista traz as mais recentes de cada situação, mesmo com muitas de outra.
    sql(`insert into notificacoes (ref, origem, evento, modelo, idioma, status, criado_em) values ('asaas:antiga', 'asaas', 'paga', 'm', 'pt_BR', 'lida', now() - interval '5 days')`);
    sql(`insert into notificacoes (ref, origem, evento, modelo, idioma, status) select 'asaas:ig' || g, 'asaas', 'paga', 'm', 'pt_BR', 'ignorada' from generate_series(1, 60) g`);
    const cheio = (await api('GET', '/api/usuarios?lista=whatsapp', ADMIN)).json.painel;
    const da = (s) => cheio.ultimas.filter((n) => n.status === s).length;
    assert.deepEqual([da('ignorada'), cheio.contagem.ignorada, da('lida'), cheio.contagem.lida], [50, 60, 1, 1]);

    // Por conta: a do ASAAS sai da ref; o lembrete de vencidos soma as contas e fica à parte.
    sql(`insert into notificacoes (ref, origem, evento, modelo, idioma, status) values ('asaas:A:pay_1:paga', 'asaas', 'paga', 'm', 'pt_BR', 'entregue'),
      ('asaas:B:pay_2:paga', 'asaas', 'paga', 'm', 'pt_BR', 'entregue'), ('asaas:B:pay_3:paga', 'asaas', 'paga', 'm', 'pt_BR', 'lida'), ('semanal:2026-01-05:x', 'asaas', 'semanal', 'm', 'pt_BR', 'entregue')`);
    const contas = (await api('GET', '/api/usuarios?lista=whatsapp', ADMIN)).json.painel;
    assert.deepEqual([contas.porConta.A, contas.porConta.B, contas.porConta.semanal, contas.contagem.entregue], [{ entregue: 1 }, { entregue: 1, lida: 1 }, { entregue: 1 }, 3]);
    assert.equal(contas.ultimas.filter((n) => n.conta === 'B').length, 2);
    // Por tipo de aviso, e as 50 mais recentes são de cada tipo: muitas de um não escondem as de outro.
    sql(`insert into notificacoes (ref, origem, evento, modelo, idioma, status, criado_em) values ('asaas:A:pay_9:criada', 'asaas', 'criada', 'm', 'pt_BR', 'entregue', now() - interval '3 days')`);
    sql(`insert into notificacoes (ref, origem, evento, modelo, idioma, status) select 'asaas:A:pg' || g || ':vencida', 'asaas', 'vencida', 'm', 'pt_BR', 'entregue' from generate_series(1, 55) g`);
    const tipos = (await api('GET', '/api/usuarios?lista=whatsapp', ADMIN)).json.painel;
    assert.deepEqual([tipos.porTipo.A, tipos.porConta.A], [{ entregue: { paga: 1, criada: 1, vencida: 55 } }, { entregue: 57 }]);
    const daA = (e) => tipos.ultimas.filter((n) => n.conta === 'A' && n.evento === e).length;
    assert.deepEqual([daA('criada'), daA('vencida')], [1, 50]);
    sql("delete from notificacoes where ref like 'asaas:A:pg%' or ref = 'asaas:A:pay_9:criada'");
    assert.deepEqual(Object.keys((await api('GET', '/api/usuarios?lista=whatsapp&origem=oraculo', ADMIN)).json.painel.porConta), ['oraculo']);

    // Limpar as que falharam: somem do painel e da fila de reenvio, mas a linha fica (o aviso repetido não sai de novo).
    sql(`insert into notificacoes (ref, origem, evento, modelo, idioma, telefone, status) values ('asaas:falha', 'asaas', 'vencida', 'm', 'pt_BR', '5511955554444', 'falhou')`);
    const antesLimpar = (await api('GET', '/api/usuarios?lista=whatsapp', ADMIN)).json.painel;
    assert.equal(antesLimpar.contagem.falhou, 1);
    assert.equal((await wa(USER, { op: 'limparFalhas' })).status, 403);
    r = await wa(ADMIN, { op: 'limparFalhas' });
    assert.deepEqual([r.json.limpas, r.json.painel.contagem.falhou, r.json.painel.ultimas.length], [1, undefined, antesLimpar.ultimas.length - 1], JSON.stringify(r.json));
    const enviadasAntes = enviadas.length;
    assert.equal((await wa(ADMIN, { op: 'reenviar' })).json.reenviadas, 0);
    assert.equal(enviadas.length, enviadasAntes);
    assert.equal(sql(`select count(*) from notificacoes where ref = 'asaas:falha'`), '1');

    // Aviso de cobrança: o cliente guardado sem telefone é buscado de novo no ASAAS; sem número nenhum, o histórico diz o motivo.
    const { avisoDoWebhook } = await import('../../api/_lib/avisosCobranca.js');
    Object.assign(process.env, { ASAAS_MENSALIDADE_API_KEY: 'chave-b', ASAAS_MENSALIDADE_API_URL: 'http://asaasb.teste/v3' });
    r = await wa(ADMIN, { op: 'salvar', config: { phoneNumberId: '123', versao: 'v22.0', eventos: { paga: { modelo: 'pago', variaveis: 1, contas: ['B'] } } } });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    sql(`insert into asaas_clientes_info (conta, id, nome, telefone, cpf_hash, referencia) values ('B', 'cus_wa_novo', 'Caio Teste', '', '', ''), ('B', 'cus_wa_sem', 'Davi Teste', '', '', '')`);
    const paga = (id) => avisoDoWebhook({ query: {}, body: { event: 'PAYMENT_RECEIVED', payment: { id: 'pay_' + id, customer: id, value: 10, dueDate: '2026-12-10' } } }, 'B');
    await paga('cus_wa_novo');
    assert.deepEqual([enviadas.length, enviadas.at(-1).to], [enviadasAntes + 1, '5511933332222']);
    await paga('cus_wa_sem');
    assert.equal(enviadas.length, enviadasAntes + 1);
    assert.match(sql(`select erro from notificacoes where ref = 'asaas:B:pay_cus_wa_sem:paga'`), /não ligado ao cadastro/);
  } finally {
    globalThis.fetch = fetchReal;
    await wa(ADMIN, { op: 'ativar', ativo: false });
    for (const k of nomes) { if (env[k] === undefined) delete process.env[k]; else process.env[k] = env[k]; }
    sql(`delete from oraculo_consultas where chave = 'p:teste-wa'`);
    sql('delete from notificacoes'); sql('delete from integracoes');
    sql(`delete from asaas_clientes_info where id in ('cus_wa_novo', 'cus_wa_sem')`);
  }
});

caso(146, 'Oráculo — horários por dia da semana, ajuste de uma data e consulta que ocupa a hora inteira', async () => {
  const { somarDias, agoraBR } = await import('../../shared/oraculo.js');
  const or = (tok, b) => api('POST', '/api/oferendas', tok, { acao: 'oraculo', ...b });
  const d = somarDias(agoraBR().data, 2);
  const turno = { inicio: '14:00', fim: '18:00', descanso: 0, pausas: [{ inicio: '15:00', fim: '16:00' }] };
  const semana = Array(7).fill(turno);
  try {
    assert.equal((await or(ADMIN, { op: 'publicar', publicado: true })).status, 200);
    assert.equal((await or(USER, { op: 'semana', semana })).status, 403);
    assert.equal((await or(USER, { op: 'dia', data: d, pausas: [], extras: [] })).status, 403);
    assert.equal((await or(ADMIN, { op: 'semana', semana: Array(7).fill(null) })).status, 400);
    let r = await or(ADMIN, { op: 'semana', semana });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.deepEqual(r.json.config.semana[0], turno);
    // Salvar valor e limite não apaga os horários por dia (nem precisa mandá-los).
    r = await or(ADMIN, { op: 'config', config: { valor: '300', limiteDia: 5, diasFuturos: 30, contato: '11985546979' } });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.deepEqual([r.json.config.valor, r.json.config.semana[0].inicio], [300, '14:00']);
    assert.equal((await or(ADMIN, { op: 'dia', data: somarDias(d, -5), pausas: [], extras: [] })).status, 400, 'dia que passou');
    r = await or(ADMIN, { op: 'dia', data: d, pausas: [{ inicio: '17:00', fim: '18:00' }], extras: ['10:00'] });
    assert.deepEqual(r.json.config.datas[d], { pausas: [{ inicio: '17:00', fim: '18:00' }], extras: ['10:00'] });
    assert.equal((await or(USER, { op: 'reservar', data: d, hora: '15:00' })).status, 400, 'pausa da semana');
    assert.equal((await or(USER, { op: 'reservar', data: d, hora: '17:00' })).status, 409, 'pausa só nesta data');
    // A consulta das 15:30 ocupa a hora inteira: o horário das 16:00 não abre por cima.
    sql(`insert into oraculo_consultas (chave, data, hora, nome, status) values ('p:teste-hora', '${d}', '15:30', 'Outra pessoa', 'confirmada')`);
    assert.equal((await or(USER, { op: 'reservar', data: d, hora: '16:00' })).status, 409);
    // Duração: refaz os horários; a consulta marcada guarda a dela e ocupa só esse tempo; a nova leva a da agenda.
    assert.equal((await or(ADMIN, { op: 'semana', semana, duracao: 5 })).status, 400);
    r = await or(ADMIN, { op: 'semana', semana, duracao: 30 });
    assert.equal(r.json.config.duracao, 30, JSON.stringify(r.json));
    assert.equal(r.json.ocupados.find((o) => o.data === d).duracao, 60);
    assert.equal((await or(USER, { op: 'reservar', data: d, hora: '16:00' })).status, 409, 'a de 1 hora das 15:30 vai até 16:30');
    r = await or(USER, { op: 'reservar', data: d, hora: '16:30' });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    const nova = r.json.minhas.find((x) => x.data === d && x.hora === '16:30');
    assert.deepEqual([nova.duracao, nova.status], [30, 'reservada']);
    assert.equal(sql(`select oraculo_fim('23:45', 30) || ' ' || oraculo_fim('09:50', 45)`), '24:00 10:35');
    // A trava do banco também vê o encontro (dois pedidos juntos, depois da conferência do servidor).
    assert.equal(sql(`do $$ begin perform oraculo_reservar('{"chave":"p:teste-hora2","data":"${d}","hora":"16:15"}'); raise exception 'passou'; exception when others then if sqlerrm not like '%acabou de ser reservado%' then raise; end if; end $$; select 'travou'`).split('\n').pop(), 'travou');
    assert.equal((await or(ADMIN, { op: 'config', config: { valor: '300', limiteDia: 5, diasFuturos: 30, contato: '11985546979' } })).json.config.duracao, 30);
    assert.equal((await or(USER, { op: 'desistir', id: nova.id })).status, 200);
    // Horários mudados à mão: valem para o cliente; os que se encontram são recusados.
    const horas = ['14:00', '15:00', '16:45'];
    assert.match((await or(ADMIN, { op: 'semana', semana: Array(7).fill({ ...turno, pausas: [], horas: ['14:00', '14:20'] }) })).json.erro, /se encontram/);
    r = await or(ADMIN, { op: 'semana', semana: Array(7).fill({ ...turno, pausas: [], horas }) });
    assert.deepEqual(r.json.config.semana[0].horas, horas, JSON.stringify(r.json));
    assert.equal((await or(USER, { op: 'reservar', data: somarDias(d, 1), hora: '14:30' })).status, 400, 'fora da lista');
    r = await or(USER, { op: 'reservar', data: somarDias(d, 1), hora: '16:45' });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal((await or(USER, { op: 'desistir', id: r.json.minhas.find((x) => x.hora === '16:45').id })).status, 200);
    // Sem ajuste, a data volta à semana; semana null volta à agenda antiga.
    r = await or(ADMIN, { op: 'dia', data: d, pausas: [], extras: [] });
    assert.deepEqual(r.json.config.datas, {});
    assert.equal((await or(ADMIN, { op: 'semana', semana: null, duracao: 60 })).json.config.semana, null);
  } finally {
    sql(`delete from oraculo_consultas where chave = 'p:teste-hora'`);
    sql(`update sistema set valor = '{}' where chave = 'oraculo_config'`);
    sql(`update sistema set valor = 'false' where chave = 'oraculo_publicado'`);
  }
});
