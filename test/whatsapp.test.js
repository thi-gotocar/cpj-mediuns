// WhatsApp (Meta): as partes puras do serviço, sem banco nem rede.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { telefoneMeta, corpoModelo, imagemDoAviso, imagemDoModelo, normalizarConfig, assinaturaValida, casaValida, urlMensagens, validarOraculoWhats } from '../api/_lib/whatsapp.js';
import { variaveisCobranca, somarDias } from '../api/_lib/avisosCobranca.js';
import { definirConfig } from '../shared/config.js';
import { variaveisConsulta, textoModelo } from '../shared/oraculoWhats.js';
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

test('configuração: padrão do que falta, contas só A e B', () => {
  const c = normalizarConfig({ ativo: true, eventos: { vencida: { modelo: 'x', contas: ['B', 'Z'], variaveis: 9 } } });
  assert.equal(c.ativo, true);
  assert.equal(c.lembreteDias, 2);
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
