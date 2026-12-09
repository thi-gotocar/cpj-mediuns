// Ervas: ajudantes usados pela tela e pelas peças (preço, porção, quantidade).

import { centavos, reais } from '/shared/ervas.js';
import { estado, pode } from '../estado.js';

// De quem é o pedido na tela: o da pessoa escolhida no combo (admin) ou o da própria pessoa.
export const paraOutro = () => (pode('ervas:gerenciar') ? estado.ervasPara : null);

export function alvo(E) {
  const P = paraOutro();
  if (!P) return { chave: E.eu.chave, nome: E.eu.nome, itens: E.minhas || [] };
  return { chave: P.chave || 'p:' + P.pessoaId, nome: P.nome, outro: true, itens: Object.entries(P.itens).map(([ervaId, quantidade]) => ({ ervaId, quantidade })) };
}

export const qtdDe = (ervaId) => alvo(estado.ervas).itens.find((m) => m.ervaId === ervaId)?.quantidade || 0;

// Só pessoas da corrente pedem ervas: quem está logado sem cadastro na corrente não tem pedido próprio
// (o admin escolhe a pessoa no combo), e o pedido antigo de fora da corrente só diminui.
export const souDaCorrente = () => !!estado.me?.pessoaId && !estado.me?.grupo;

export const semPedidoProprio = () => !paraOutro() && !souDaCorrente();

export const maxDe = (ervaId) => { const P = paraOutro(); return P?.max ? P.max[ervaId] || 0 : 99; };

export const serveTxt = (e) => (Number(e.pessoasPorcao) ? ` (serve ${e.pessoasPorcao})` : '');

export const precoTxt = (v) => (v === null || v === undefined ? 'preço a definir' : reais(centavos(v)));

export const precoCampo = (v) => (v === null || v === undefined ? '' : Number(v).toFixed(2).replace('.', ','));

// Preço estimado (do cadastro): referência até o admin pôr o preço real no bloco Compra.
export const temEstimado = (e) => e.precoEstimado !== null && e.precoEstimado !== undefined && e.precoEstimado !== '';

export const val = (id) => document.getElementById(id)?.value ?? '';
