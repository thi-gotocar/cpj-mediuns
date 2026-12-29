// WhatsApp (Meta): as partes puras do serviço, sem banco nem rede.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { telefoneMeta, corpoModelo, imagemDoAviso, imagemDoModelo, pixDoModelo, normalizarConfig, assinaturaValida, casaValida, urlMensagens, validarOraculoWhats } from '../api/_lib/whatsapp.js';
import { campoPix, pedidoPix, pedidoTeste, pedidoDaCobranca, pedidoDaRef } from '../api/_lib/whatsappPix.js';
import { variaveisCobranca, somarDias, cabeLembrete, cronLembretes, cronSemanal } from '../api/_lib/avisosCobranca.js';
import { db } from '../api/_lib/db.js';
import { hojeBR } from '../shared/formato.js';
import { definirConfig } from '../shared/config.js';
import { variaveisConsulta, textoModelo } from '../shared/oraculoWhats.js';
import { agruparDevedores, variaveisSemanal, textoModeloSemanal, proximoSemanal } from '../shared/avisoSemanal.js';
import { diaDaSemana } from '../shared/oraculo.js';
import { cifrarSegredos, decifrarSegredos } from '../api/_lib/segredos.js';

test('celular no formato da Meta: põe o 55 no número brasileiro e recusa o inválido', () => {
  assert.equal(telefoneMeta('(11) 98765-4321'), '5511987654321');
  assert.equal(telefoneMeta('1133334444'), '551133334444');
  assert.equal(telefoneMeta('+55 21 99999-0000'), '5521999990000');
  assert.equal(telefoneMeta('123'), '');
  assert.equal(telefoneMeta(''), '');
});

test('modelo com variáveis: sem quebra de linha e nunca vazia', () => {
  const c = corpoModelo({ telefone: '5511987654321', modelo: 'cobranca', idioma: 'pt_BR', params: ['Ana', 'linha 1\nlinha 2', ''] });
  assert.equal(c.to, '5511987654321');
  assert.equal(c.template.name, 'cobranca');
  assert.deepEqual(c.template.components[0].parameters.map((p) => p.text), ['Ana', 'linha 1 linha 2', '-']);
  assert.equal(corpoModelo({ telefone: '1', modelo: 'hello_world', idioma: 'en_US', params: [] }).template.components, undefined);
});

test('modelo com imagem no topo: a imagem vai antes do texto, só no aviso marcado, e também no reenvio', () => {
  const cfg = normalizarConfig({ imagemUrl: ' https://x.com/i.png ', eventos: { criada: { modelo: 'cobranca', imagem: true }, paga: { modelo: 'pago' } } });
  assert.equal(imagemDoAviso(cfg, cfg.eventos.criada), 'https://x.com/i.png');
  assert.equal(imagemDoAviso(cfg, cfg.eventos.paga), '');
  assert.equal(imagemDoModelo(cfg, 'cobranca'), 'https://x.com/i.png');
  assert.equal(imagemDoModelo(cfg, 'pago'), '');
  assert.equal(imagemDoModelo(cfg, 'hello_world'), '');
  const c = corpoModelo({ telefone: '1', modelo: 'cobranca', idioma: 'pt_BR', params: ['Ana'], imagem: cfg.imagemUrl }).template.components;
  assert.deepEqual(c.map((x) => x.type), ['header', 'body']);
  assert.deepEqual(c[0].parameters, [{ type: 'image', image: { link: 'https://x.com/i.png' } }]);
});

test('modelo com botão Pix: leva o pedido no botão, só no aviso marcado', () => {
  const cfg = normalizarConfig({ eventos: { lembrete: { modelo: 'pagamento_a_vencer', pix: true }, paga: { modelo: 'pago' } } });
  assert.deepEqual([pixDoModelo(cfg, 'pagamento_a_vencer'), pixDoModelo(cfg, 'pago'), pixDoModelo(cfg, 'hello_world')], [true, false, false]);
  const pedido = pedidoTeste();
  const c = corpoModelo({ telefone: '1', modelo: 'pagamento_a_vencer', idioma: 'pt_BR', params: ['Ana'], pedido }).template.components;
  assert.deepEqual(c[1], { type: 'button', sub_type: 'order_details', index: 0, parameters: [{ type: 'action', action: { order_details: pedido } }] });
  const pix = pedido.payment_settings[0].pix_dynamic_code;
  assert.deepEqual([pix.merchant_name, pix.key_type, campoPix(pix.code, '54')], ['TESTE NAO PAGAR', 'EVP', '5.00']);
  assert.match(pix.code, /6304[0-9A-F]{4}$/);
});

test('pedido do botão Pix: regras da Meta (centavos, soma, referência única e limites)', () => {
  const dados = { id: 'pay_123', valor: 120.55, descricao: 'x'.repeat(90), link: 'https://a.com/i' };
  const p = pedidoPix(dados);
  assert.equal(p.total_amount.value, 12055);
  assert.equal(p.order.subtotal.value + p.order.tax.value, p.total_amount.value);
  assert.equal(p.order.items[0].name.length, 60);
  assert.match(p.reference_id, /^[A-Za-z0-9_.-]{1,60}$/);
  assert.notEqual(p.reference_id, pedidoPix(dados).reference_id);
  assert.deepEqual(p.payment_settings, [{ type: 'payment_link', payment_link: { uri: 'https://a.com/i' } }]);
});

test('pedido da cobrança: código e chave do ASAAS; sem o código, o link da fatura; o reenvio busca a cobrança', async () => {
  const antes = globalThis.fetch;
  let semPix = false;
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes('/pix/addressKeys')) return Response.json({ data: [{ key: '52998224725', type: 'CPF', status: 'ACTIVE' }, { key: 'casa@x.com', type: 'EMAIL', status: 'ACTIVE' }] });
    if (u.endsWith('/pixQrCode')) return semPix ? Response.json({ errors: [{ description: 'x' }] }, { status: 400 }) : Response.json({ payload: '5904CASA' });
    if (u.endsWith('/payments/pay_9')) return Response.json({ id: 'pay_9', value: 7, description: 'Mensalidade', invoiceUrl: 'https://a.com/9' });
    throw new Error('inesperado ' + u);
  };
  try {
    const pg = { id: 'pay_1', value: 10, invoiceUrl: 'https://a.com/1' };
    assert.deepEqual((await pedidoDaCobranca('B', pg)).payment_settings[0].pix_dynamic_code, { code: '5904CASA', merchant_name: 'CASA', key: 'casa@x.com', key_type: 'EMAIL' });
    assert.equal((await pedidoDaRef('asaas:B:pay_9:criada')).total_amount.value, 700);
    assert.match((await pedidoDaRef('teste:1:a')).reference_id, /^teste-/);
    semPix = true;
    assert.equal((await pedidoDaCobranca('B', pg)).payment_settings[0].payment_link.uri, 'https://a.com/1');
    await assert.rejects(pedidoDaCobranca('B', { id: 'pay_1', value: 10 }), /Sem código Pix/);
  } finally { globalThis.fetch = antes; }
});

test('configuração: padrão do que falta, contas só A e B', () => {
  const c = normalizarConfig({ ativo: true, eventos: { vencida: { modelo: 'x', contas: ['B', 'Z'], variaveis: 9 } } });
  assert.equal(c.ativo, true);
  assert.deepEqual(c.lembreteDias, { A: 5, B: 5 });
  assert.deepEqual(normalizarConfig({ lembreteDias: 2 }).lembreteDias, { A: 2, B: 2 }, 'configuração antiga: um número para as duas');
  assert.deepEqual(normalizarConfig({ lembreteDias: { A: 3, B: 4 } }).lembreteDias, { A: 3, B: 4 });
  assert.deepEqual(c.eventos.vencida.contas, ['B']);
  assert.equal(c.eventos.vencida.variaveis, 5);
  assert.equal(c.eventos.criada.modelo, '');
  assert.equal(c.eventos.criada.idioma, 'pt_BR');
  assert.equal(normalizarConfig({ ativo: 'sim' }).ativo, false);
});

test('variáveis da cobrança: nome, valor, vencimento, descrição e link', () => {
  const v = variaveisCobranca({ value: 120.5, dueDate: '2026-12-10', description: 'Mensalidade', invoiceUrl: 'https://www.asaas.com/i/abc' });
  assert.equal(v[0], '{{nome}}');
  assert.match(v[1], /^R\$\s?120,50$/);
  assert.deepEqual(v.slice(2), ['10/12/2026', 'Mensalidade', 'https://www.asaas.com/i/abc']);
  assert.equal(variaveisCobranca({ invoiceUrl: 'javascript:x' })[4], '-');
});

test('somar dias atravessa mês e ano', () => {
  assert.equal(somarDias('2026-12-30', 2), '2027-01-01');
  assert.equal(somarDias('2026-02-27', 2), '2026-03-01');
});

test('casa: padrão cpj e só letras minúsculas, números e hífen', () => {
  assert.equal(casaValida(undefined), 'cpj');
  assert.equal(casaValida('casa-2'), 'casa-2');
  assert.throws(() => casaValida('CPJ; drop'));
});

test('assinatura da Meta: confere o HMAC, também com o JSON remontado', () => {
  const segredo = 'app-secret';
  const cru = '{"entry":[{"changes":[{"value":{"text":"a\\u00e7\\u00e3o","url":"https:\\/\\/x"}}]}]}';
  const sig = 'sha256=' + createHmac('sha256', segredo).update(cru).digest('hex');
  // Corpo cru (string) e corpo já lido pela Vercel (objeto): os dois batem.
  assert.equal(assinaturaValida({ headers: { 'x-hub-signature-256': sig }, body: cru }, segredo), true);
  assert.equal(assinaturaValida({ headers: { 'x-hub-signature-256': sig }, body: JSON.parse(cru) }, segredo), true);
  assert.equal(assinaturaValida({ headers: { 'x-hub-signature-256': sig }, body: JSON.parse(cru) }, 'outro'), false);
  assert.equal(assinaturaValida({ headers: {}, body: cru }, segredo), false);
});

test('segredos: cifra e decifra só na mesma casa', () => {
  const antes = process.env.SEGREDOS_CHAVE;
  process.env.SEGREDOS_CHAVE = 'x'.repeat(40);
  try {
    const c = cifrarSegredos({ token: 'abc' }, 'cpj:whatsapp');
    assert.deepEqual(decifrarSegredos(c, 'cpj:whatsapp'), { token: 'abc' });
    assert.throws(() => decifrarSegredos(c, 'outra:whatsapp'));
    assert.deepEqual(decifrarSegredos('', 'cpj:whatsapp'), {});
  } finally { if (antes === undefined) delete process.env.SEGREDOS_CHAVE; else process.env.SEGREDOS_CHAVE = antes; }
});

test('URL da Meta: com App Secret leva o appsecret_proof do token', () => {
  const cfg = { versao: 'v21.0', phoneNumberId: '123' };
  assert.equal(urlMensagens(cfg, { token: 't' }), 'https://graph.facebook.com/v21.0/123/messages');
  const prova = createHmac('sha256', 's').update('t').digest('hex');
  assert.equal(urlMensagens(cfg, { token: 't', appSecret: 's' }), 'https://graph.facebook.com/v21.0/123/messages?appsecret_proof=' + prova);
});

test('avisos do Oráculo: nascem desligados, com 1 dia de antecedência; ligar exige o modelo', () => {
  const o = normalizarConfig({}).oraculo;
  assert.deepEqual([o.dias, o.marcada.ativo, o.lembrete.ativo, o.marcada.variaveis, o.marcada.idioma], [1, false, false, 4, 'pt_BR']);
  assert.throws(() => validarOraculoWhats({ marcada: { ativo: true } }), /nome do modelo/);
  assert.throws(() => validarOraculoWhats({ lembrete: { modelo: 'Com Espaço' } }), /letras minúsculas/);
  assert.equal(validarOraculoWhats({ dias: 3, marcada: { ativo: true, modelo: 'oraculo_marcada' } }).dias, 3);
});

test('avisos do Oráculo: variáveis na ordem do texto do modelo', () => {
  definirConfig({ casa: { nome: 'Casa Teste', endereco: 'Rua A, 1' } });
  const v = variaveisConsulta({ data: '2030-01-04', hora: '14:00', presencial: '' });
  assert.deepEqual([v[0], v[2], v[3]], ['{{nome}}', '14:00', 'a distância']);
  assert.match(v[1], /^sexta-feira, 4 de janeiro/);
  assert.equal(variaveisConsulta({ data: '2030-01-04', hora: '14:00', presencial: 'pago' })[3], 'presencial, Rua A, 1');
  for (const k of ['marcada', 'lembrete']) {
    assert.deepEqual(textoModelo(k).match(/\{\{\d\}\}/g), ['{{1}}', '{{2}}', '{{3}}', '{{4}}']);
    assert.doesNotMatch(textoModelo(k), /^\{\{|\}\}$/);
  }
});

test('lembrete: só a cobrança criada com pelo menos N dias até o vencimento', () => {
  assert.equal(cabeLembrete({ dateCreated: '2030-01-05', dueDate: '2030-01-10' }, 5), true);
  assert.equal(cabeLembrete({ dateCreated: '2030-01-09', dueDate: '2030-01-10' }, 5), false);
  assert.equal(cabeLembrete({ dueDate: '2030-01-10' }, 5), true);
});

test('lembretes: 250 no mesmo dia saem em mais de uma rodada, das duas contas, sem repetir nem perder', async () => {
  const antes = { fetch: globalThis.fetch, rpc: db.rpc, now: Date.now, env: { ...process.env } };
  Object.assign(process.env, { SEGREDOS_CHAVE: 'x'.repeat(40), CRON_SECRET: 'cron', ASAAS_COMPRAS_API_KEY: 'a', ASAAS_MENSALIDADE_API_KEY: 'b' });
  // Compras 3 dias antes, Mensalidade 4. A que vence um dia depois do prazo da conta ainda não sai.
  const vence = { A: somarDias(hojeBR(), 3), B: somarDias(hojeBR(), 4) };
  const pagamentos = (conta, n) => Array.from({ length: n }, (_, i) => ({ id: conta + i, customer: 'cus' + conta + i, value: 10, dueDate: vence[conta], dateCreated: '2020-01-01' }));
  const contas = { a: [...pagamentos('A', 10), { id: 'novo', customer: 'cusn', value: 1, dueDate: somarDias(hojeBR(), 1), dateCreated: hojeBR() },
    { id: 'cedo', customer: 'cusc', value: 1, dueDate: vence.B, dateCreated: '2020-01-01' }], b: pagamentos('B', 240) };
  const refs = new Set(); let relogio = 0; let mensagens = 0; let falhaCliente = 'cusB3';
  Date.now = () => antes.now() + relogio;
  db.rpc = async (nome, p) => {
    if (nome === 'integracao_ler') return { config: { ativo: true, phoneNumberId: '1', versao: 'v22.0', lembreteDias: { A: 3, B: 4 }, eventos: { lembrete: { modelo: 'vence', contas: ['A', 'B'] } } }, segredos: cifrarSegredos({ token: 't' }, 'cpj:whatsapp') };
    if (nome === 'asaas_clientes_info_ler') return p.ids.filter((id) => id !== falhaCliente).map((id) => ({ id, nome: 'Ana', telefone: '11987654321' }));
    if (nome === 'notificacao_criar') { if (refs.has(p.ref)) return { repetido: true }; refs.add(p.ref); return { id: p.ref, status: 'pendente', telefone: '5511987654321', params: [] }; }
    if (nome === 'notificacoes_reenviar') return [];
    return {};
  };
  globalThis.fetch = async (url, o) => {
    const u = new URL(url);
    if (u.hostname === 'graph.facebook.com') { mensagens++; relogio += 80; return Response.json({ messages: [{ id: 'w' + mensagens }] }); }
    if (u.pathname.includes('/customers/')) return Response.json({}, { status: 500 });
    const de = u.searchParams.get('dueDate[ge]'); const ate = u.searchParams.get('dueDate[le]'); const ini = Number(u.searchParams.get('offset'));
    const l = contas[o.headers.access_token].filter((pg) => pg.dueDate >= de && pg.dueDate <= ate);
    return Response.json({ data: l.slice(ini, ini + 100), hasMore: l.length > ini + 100 });
  };
  try {
    const rodar = () => cronLembretes({ headers: { authorization: 'Bearer cron' } });
    const r1 = await rodar();
    assert.ok(r1.enviados > 0 && r1.enviados < 249, 'a primeira rodada para no tempo: ' + r1.enviados);
    await rodar();
    assert.equal(mensagens, 249, 'todas, menos a do cliente que o ASAAS não devolveu');
    falhaCliente = '';
    assert.equal((await rodar()).enviados, 1);
    assert.equal((await rodar()).enviados, 0);
    assert.deepEqual([mensagens, refs.size], [250, 250]);
    assert.ok(![...refs].some((r) => r.includes('novo') || r.includes('cedo')));
  } finally {
    globalThis.fetch = antes.fetch; db.rpc = antes.rpc; Date.now = antes.now;
    for (const k of ['SEGREDOS_CHAVE', 'CRON_SECRET', 'ASAAS_COMPRAS_API_KEY', 'ASAAS_MENSALIDADE_API_KEY']) { if (antes.env[k] === undefined) delete process.env[k]; else process.env[k] = antes.env[k]; }
  }
});

test('semanal: junta por pessoa, soma e escolhe o link', () => {
  const c = (o) => ({ valor: 10, vencimento: '2026-10-10', descricao: 'Mensalidade', link: 'https://a.com/1', nome: 'Ana', telefone: '1', ...o });
  const g = agruparDevedores([c({ pessoaId: 'x', conta: 'B' }), c({ pessoaId: 'x', conta: 'A', vencimento: '2026-09-10', valor: 5.5, link: 'https://a.com/2' }), c({ alunoId: 'x' }), c({}), c({ nome: 'Bia' })]);
  assert.deepEqual([...g].map(([k, l]) => [k, l.length]), [['p:x', 2], ['a:x', 1], ['s:Ana|1', 1], ['s:Bia|1', 1]]);
  const v = variaveisSemanal(g.get('p:x'), 'https://app');
  assert.deepEqual([v[0], v[1], v[4]], ['{{nome}}', '2 pagamentos vencidos', 'https://app']);
  assert.match(v[2], /^R\$\s?15,50$/);
  assert.match(v[3], /^Mensalidade \(venceu em 10\/09\/2026\); /);
  assert.deepEqual([variaveisSemanal(g.get('a:x'), 'https://app')[1], variaveisSemanal(g.get('a:x'), 'https://app')[4]], ['1 pagamento vencido', 'https://a.com/1']);
  assert.equal(variaveisSemanal([c({}), c({})], 'https://app')[4], 'https://a.com/1', 'sem ligação não vê as cobranças no app');
  assert.match(variaveisSemanal(Array.from({ length: 6 }, () => c({})))[3], /e mais 2$/);
  assert.deepEqual(textoModeloSemanal().match(/\{\{\d\}\}/g), ['{{1}}', '{{2}}', '{{3}}', '{{4}}', '{{5}}']);
  assert.equal(normalizarConfig({}).semanalDia, 1);
  assert.equal(normalizarConfig({ eventos: { semanal: { pix: true } } }).eventos.semanal.pix, false);
});

test('lembrete de vencidos: intervalo em semanas, contado do primeiro envio', () => {
  // 2026-12-28 é segunda.
  const c = { semanalDia: 1, semanalCada: 3, semanalInicio: '2026-12-28' };
  assert.equal(proximoSemanal(c, '2026-12-20'), '2026-12-28');
  assert.equal(proximoSemanal(c, '2026-12-28'), '2026-12-28');
  for (const d of ['2026-12-29', '2027-01-04', '2027-01-11', '2027-01-18']) assert.equal(proximoSemanal(c, d), '2027-01-18', d);
  assert.equal(proximoSemanal(c, '2027-01-19'), '2027-02-08');
  assert.equal(proximoSemanal({ ...c, semanalCada: 1 }, '2026-12-29'), '2027-01-04');
  assert.equal(proximoSemanal({ semanalDia: 1, semanalCada: 1, semanalInicio: '' }, '2026-12-29'), '2027-01-04', 'configuração salva antes do intervalo');
  assert.deepEqual([normalizarConfig({}).semanalCada, normalizarConfig({ semanalCada: 99 }).semanalCada, normalizarConfig({ semanalCada: 4 }).semanalCada], [1, 1, 4]);
});

test('semanal: só no dia, uma por pessoa, sem repetir; sem o ASAAS não sai e a hora seguinte tenta', async () => {
  const antes = { fetch: globalThis.fetch, rpc: db.rpc, now: Date.now, env: { ...process.env } };
  Object.assign(process.env, { SEGREDOS_CHAVE: 'x'.repeat(40), CRON_SECRET: 'cron', ASAAS_COMPRAS_API_KEY: 'a', ASAAS_MENSALIDADE_API_KEY: 'b' });
  const hoje = diaDaSemana(hojeBR());
  let dia = (hoje + 1) % 7; let relogio = 0; let foraDoAr = true;
  const refs = new Set(); const criadas = []; const mensagens = [];
  Date.now = () => antes.now() + relogio;
  const item = (o) => ({ valor: 10, vencimento: '2026-10-10', descricao: 'x', link: 'https://a.com/1', nome: 'Ana', telefone: '11987654321', ligado: true, ...o });
  const itens = [item({ conta: 'A', pessoaId: 'p1' }), item({ conta: 'B', pessoaId: 'p1' }), item({ conta: 'B', alunoId: 'a1' }), item({ conta: 'B', ligado: false, nome: '', telefone: '' })];
  db.rpc = async (nome, p) => {
    if (nome === 'integracao_ler') return { config: { ativo: true, phoneNumberId: '1', versao: 'v22.0', semanalDia: dia, eventos: { semanal: { modelo: 'semana', contas: ['A', 'B'] } } }, segredos: cifrarSegredos({ token: 't' }, 'cpj:whatsapp') };
    if (nome === 'atrasos_ler') return { itens };
    if (nome === 'cpf_hashes' || nome === 'cpf_sem_hash') return [];
    if (nome === 'notificacao_criar') { if (refs.has(p.ref)) return { repetido: true }; refs.add(p.ref); criadas.push(p); return { id: p.ref, status: 'pendente', telefone: '5511987654321', params: p.params }; }
    return {};
  };
  globalThis.fetch = async (url, o) => {
    if (String(url).startsWith('https://graph.facebook.com')) { mensagens.push(JSON.parse(o.body)); return Response.json({ messages: [{ id: 'w' }] }); }
    if (foraDoAr && o.headers.access_token === 'b') return Response.json({}, { status: 500 });
    return Response.json({ data: [], hasMore: false });
  };
  try {
    const rodar = () => { relogio += 61000; return cronSemanal({ headers: { authorization: 'Bearer cron' } }); };   // a configuração fica guardada 1 min
    await assert.rejects(cronSemanal({ headers: { authorization: 'Bearer x' } }), /Não autorizado/);
    assert.equal((await rodar()).desligado, true, 'outro dia da semana');
    dia = hoje;
    await assert.rejects(rodar());
    assert.equal(mensagens.length, 0);
    foraDoAr = false;
    assert.equal((await rodar()).enviados, 2);
    assert.equal((await rodar()).enviados, 0);
    assert.deepEqual(criadas.map((c) => [c.chave, c.params[1]]), [['p:p1', '2 pagamentos vencidos'], ['a:a1', '1 pagamento vencido']]);
    assert.equal(mensagens[0].template.name, 'semana');
  } finally {
    globalThis.fetch = antes.fetch; db.rpc = antes.rpc; Date.now = antes.now;
    for (const k of ['SEGREDOS_CHAVE', 'CRON_SECRET', 'ASAAS_COMPRAS_API_KEY', 'ASAAS_MENSALIDADE_API_KEY']) { if (antes.env[k] === undefined) delete process.env[k]; else process.env[k] = antes.env[k]; }
  }
});
