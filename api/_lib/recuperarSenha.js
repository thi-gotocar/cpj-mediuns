// Esqueci a senha pelo WhatsApp. A pessoa escreve para o número da casa (o login abre a conversa com o texto pronto), o
// webhook da Meta acha o cadastro pelo número de quem escreveu e responde com um código; no login, celular + código +
// senha nova. O código só chega a quem tem o aparelho: saber o CPF ou o e-mail de alguém não troca a senha.
//
// Sem custo: quem começa a conversa é a pessoa, então a resposta é mensagem de atendimento, com cota gratuita por mês
// na Meta (1.000 por número). POR_MES para antes dela.
import { randomInt } from 'node:crypto';
import { db } from './db.js';
import { HttpError } from './http.js';
import { gerarHash, conferirSenha } from './senhas.js';

const MINUTOS = 10;
const TENTATIVAS = 3;
const POR_HORA = 3;
const POR_MES = 900;

export const TEXTO_PEDIDO = 'Esqueci a senha';
const PEDIU = /\b(esqueci|recuperar|redefinir)\b.*\bsenha\b/i;
const INVALIDO = 'Código errado ou vencido. Confira o celular e o código ou peça outro pelo WhatsApp.';

// Número brasileiro só com DDD, sem o 55. Inválido: ''.
function numeroBR(s) {
  let d = String(s ?? '').replace(/\D/g, '');
  if (d.length >= 12 && d.startsWith('55')) d = d.slice(2);
  return d.length === 10 || d.length === 11 ? d : '';
}

// { ativo, numero: o WhatsApp da casa que responde, contato: o da administração (para quem não consegue pelo código) }.
export const normalizarRecuperacao = (r) => ({ ativo: r?.ativo === true, numero: numeroBR(r?.numero), contato: numeroBR(r?.contato) });

export function validarRecuperacao(r) {
  if (!r || typeof r !== 'object' || Array.isArray(r)) throw new HttpError(400, 'Configuração inválida.');
  const n = normalizarRecuperacao(r);
  if (String(r.numero ?? '').trim() && !n.numero) throw new HttpError(400, 'WhatsApp da casa inválido (com DDD).');
  if (String(r.contato ?? '').trim() && !n.contato) throw new HttpError(400, 'WhatsApp da administração inválido (com DDD).');
  if (n.ativo && !n.numero) throw new HttpError(400, 'Para ligar, informe o WhatsApp da casa que responde.');
  return n;
}

// O que o login (sem sessão) precisa saber. config: a da integração do WhatsApp; nada a mostrar: undefined.
export function recuperacaoPublica(config) {
  const r = normalizarRecuperacao(config?.recuperacao);
  const numero = config?.ativo === true && r.ativo ? r.numero : '';
  return numero || r.contato ? { numero, texto: TEXTO_PEDIDO, contato: r.contato } : undefined;
}

// Celular do cadastro (DDD + 8 últimos, como celular_chave) de quem escreveu. A Meta manda sempre com o país: sem
// conferir o 55, um número de outro país viraria um celular brasileiro.
export function celularDeQuemEscreveu(de) {
  const d = String(de ?? '');
  return /^55\d{10,11}$/.test(d) ? d.slice(2, 4) + d.slice(-8) : '';
}

// Pedido novo de código nesta mensagem recebida? Entrega atrasada da Meta não vale: a pessoa já desistiu ou pediu outra.
export function ehPedido(m, agora = Date.now()) {
  return m?.type === 'text' && typeof m.id === 'string' && PEDIU.test(String(m.text?.body || ''))
    && agora / 1000 - Number(m.timestamp) < MINUTOS * 60;
}

// enviar(texto): responde na conversa de quem escreveu. Número sem cadastro ou acima do limite fica sem resposta.
export async function responderPedido(m, enviar) {
  const celular = celularDeQuemEscreveu(m.from);
  if (!celular) return;
  const codigo = String(randomInt(1e6)).padStart(6, '0');
  const { status } = await db.rpc('senha_codigo_criar', { celular, mensagem: m.id, hash: await gerarHash(codigo),
    minutos: MINUTOS, porHora: POR_HORA, porMes: POR_MES });
  if (status === 'ok') {
    await enviar(`Seu código para criar a senha nova: *${codigo}*\n\nVolte ao app e digite o código. Ele vale por ${MINUTOS} minutos.\nNão passe este código para ninguém. Se não foi você que pediu, ignore esta mensagem.`);
  } else if (status === 'varios') {
    await enviar('Este celular está em mais de um cadastro, por isso não dá para trocar a senha por aqui. Fale com a administração da casa.');
  }
}

// → { tipo, id, nome, versao } de quem trocou a senha. A mensagem de erro é uma só: não diz se o celular tem cadastro.
export async function trocarComCodigo(celular, codigo, senha) {
  const t = await db.rpc('senha_codigo_tentar', { celular, max: TENTATIVAS });
  if (!(await conferirSenha(codigo, t.hash))) throw new HttpError(400, INVALIDO);
  const c = await db.rpc('senha_codigo_usar', { id: t.id, celular, pinHash: await gerarHash(senha) });
  if (!c.id) throw new HttpError(400, INVALIDO);
  return c;
}
