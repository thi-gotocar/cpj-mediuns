// Botão Pix do WhatsApp (modelo da Meta com o botão "order details"): o que a mensagem leva para a pessoa copiar o
// código e pagar. Sem ele, a Meta recusa o envio desse modelo (erro 131008).
import { randomBytes } from 'node:crypto';
import { chamarAsaas } from './asaas.js';
import { PREFIXO } from './asaasEnv.js';

// Lê um campo do código Pix (id de 2 dígitos, tamanho de 2 dígitos, valor). 59 = nome de quem recebe.
export function campoPix(codigo, id) {
  const s = String(codigo || '');
  for (let i = 0; i + 4 <= s.length;) {
    const n = Number(s.slice(i + 2, i + 4));
    if (!Number.isInteger(n)) return '';
    if (s.slice(i, i + 2) === id) return s.slice(i + 4, i + 4 + n);
    i += 4 + n;
  }
  return '';
}

// { id, valor, descricao, pix?: { codigo, chave, tipo }, link? } → order_details do botão.
// O reference_id não pode repetir entre mensagens (o reenvio também conta): leva um final sorteado.
export function pedidoPix({ id, valor, descricao, pix, link }) {
  const total = { value: Math.round(Number(valor) * 100), offset: 100 };
  const forma = pix
    ? { type: 'pix_dynamic_code', pix_dynamic_code: { code: pix.codigo, merchant_name: campoPix(pix.codigo, '59') || 'Recebedor', key: pix.chave, key_type: pix.tipo } }
    : { type: 'payment_link', payment_link: { uri: link } };
  return {
    reference_id: `${String(id).replace(/[^A-Za-z0-9_.-]/g, '').slice(0, 50)}-${randomBytes(4).toString('hex')}`,
    type: 'digital-goods', payment_type: 'br', payment_settings: [forma], currency: 'BRL', total_amount: total,
    order: {
      status: 'pending', subtotal: total, tax: { value: 0, offset: 100 },
      items: [{ retailer_id: '1', name: String(descricao || 'Cobrança').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Cobrança', amount: total, quantity: 1 }],
    },
  };
}

// A chave Pix da conta (vai na mensagem; o que vale é o código). Prefere a aleatória e deixa o CPF por último. Guardada na instância.
const PREFERENCIA = ['EVP', 'CNPJ', 'EMAIL', 'PHONE', 'CPF'];
const chaves = new Map();
async function chavePix(conta) {
  if (chaves.has(conta)) return chaves.get(conta);
  const r = await chamarAsaas(PREFIXO[conta], 'GET', '/pix/addressKeys?status=ACTIVE&limit=100', null, 3000);
  const k = (r?.data || []).filter((x) => x.key && PREFERENCIA.includes(x.type)).sort((a, b) => PREFERENCIA.indexOf(a.type) - PREFERENCIA.indexOf(b.type))[0];
  if (!k) return null;
  const v = { chave: k.key, tipo: k.type };
  chaves.set(conta, v);
  return v;
}

// Botão de uma cobrança do ASAAS. Sem código ou sem chave Pix, vai o link da fatura.
export async function pedidoDaCobranca(conta, pg) {
  const [qr, chave] = await Promise.all([
    chamarAsaas(PREFIXO[conta], 'GET', `/payments/${encodeURIComponent(pg.id)}/pixQrCode`, null, 3000).catch(() => null),
    chavePix(conta).catch(() => null),
  ]);
  const pix = qr?.payload && chave ? { codigo: qr.payload, ...chave } : null;
  const link = /^https:\/\//.test(pg.invoiceUrl || '') ? pg.invoiceUrl : '';
  if (!pix && !link) throw new Error('Sem código Pix nem link da cobrança para o botão.');
  return pedidoPix({ id: pg.id, valor: pg.value, descricao: pg.description, pix, link });
}

// Teste: código bem formado, mas de uma chave que não existe (ninguém consegue pagar).
const CHAVE_TESTE = '00000000-0000-4000-8000-000000000000';
function crcPix(s) {
  let c = 0xffff;
  for (const b of Buffer.from(s)) { c ^= b << 8; for (let i = 0; i < 8; i++) c = (c & 0x8000 ? (c << 1) ^ 0x1021 : c << 1) & 0xffff; }
  return c.toString(16).toUpperCase().padStart(4, '0');
}
export function pedidoTeste() {
  const t = (id, v) => id + String(v.length).padStart(2, '0') + v;
  const corpo = t('00', '01') + t('26', t('00', 'br.gov.bcb.pix') + t('01', CHAVE_TESTE)) + t('52', '0000') + t('53', '986') + t('54', '5.00')
    + t('58', 'BR') + t('59', 'TESTE NAO PAGAR') + t('60', 'SAO PAULO') + t('62', t('05', 'TESTE')) + '6304';
  return pedidoPix({ id: 'teste', valor: 5, descricao: 'Mensagem de teste, não é uma cobrança', pix: { codigo: corpo + crcPix(corpo), chave: CHAVE_TESTE, tipo: 'EVP' } });
}

// Reenvio: a ref do aviso diz a cobrança ("asaas:<conta>:<id>:<aviso>"); a de teste, nenhuma.
export async function pedidoDaRef(ref) {
  const m = /^asaas:([AB]):([^:]+):/.exec(ref || '');
  if (!m) return pedidoTeste();
  return pedidoDaCobranca(m[1], await chamarAsaas(PREFIXO[m[1]], 'GET', `/payments/${encodeURIComponent(m[2])}`, null, 3000));
}
