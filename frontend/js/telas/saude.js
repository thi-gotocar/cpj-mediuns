// Diário: as peças de saúde (glicemia, pressão, remédios e refeições) montadas na tela do Diário (diario.js). Usam o
// mesmo registro (estado.diario; regras em shared/diario.js), o mesmo dia aberto e os mesmos rascunhos do Diário.
// Anotar e linha do tempo: saudeHoje.js; Meus remédios: saudeRemedios.js; Histórico: saudeHistorico.js, com o card Sua
// glicemia de diarioGlicemia.js. Pressão (saudePressao.js), remédios e refeições são para todos; a glicemia, para quem
// liga o acompanhamento.

import { ui as di } from './diarioComum.js';
import { telaGlicemia } from './diarioGlicemia.js';
import { telaHoje } from './saudeHoje.js';
import { telaHistorico } from './saudeHistorico.js';
import { telaPressao } from './saudePressao.js';
import { telaRemedios } from './saudeRemedios.js';

// abre, ed, rem, ref, det: o formulário aberto (saudeHoje.js). O dia e os rascunhos são os do Diário.
const ui = { abre: null, ed: null, rem: null, ref: null, det: false, get dia() { return di.dia; }, get rasc() { return di.rasc; } };
export const glic = telaGlicemia(ui, () => hist.cartoes());
export const pres = telaPressao(ui, glic);
export const hist = telaHistorico(glic, pres);
export const anotar = telaHoje(ui, glic, pres);
export const rem = telaRemedios(ui, glic);

// Fecha os formulários do dia aberto: chamar antes de trocar de dia ou de parte.
export function fechar() { anotar.fechar(); rem.limpar(); pres.limpar(); }
// O mês aberto no Histórico fica ao ir completar um dia e voltar; some só aqui.
export function limpar() { fechar(); glic.limpar(); hist.limpar(); }

// Um envio por formulário de cada vez: dois toques em Salvar, com a internet lenta, anotavam em dobro.
const enviando = new Set();
export async function enviar(form) {
  const { id } = form;
  if (enviando.has(id)) return;
  enviando.add(id);
  try { await (id === 'f-sd-rem' ? rem : id === 'f-sd-meta' ? pres : id.startsWith('f-sd-') ? anotar : glic).enviar(form); } finally { enviando.delete(id); }
}

export const cliquesSaude = { ...glic.cliques, ...anotar.cliques, ...rem.cliques, ...pres.cliques, ...hist.cliques };
export const mudancasSaude = { ...glic.mudancas, ...anotar.mudancas, ...rem.mudancas };
