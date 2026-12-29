// Estado e chamadas das oferendas (aba Eventos) e da Festa de Iemanjá. O estado.js reexporta.

import { api } from './api.js';
import { token } from './auth.js';
import { toast } from './util.js';
import { pedirNaGeral } from './estadoGeral.js';
import { estado, avisar } from './estado.js';

// ---------- oferendas ----------
// As encerradas de antes de hoje só vêm depois que o admin abre "Oferendas anteriores" (oferendasAnteriores):
// daí em diante a leitura e as gravações pedem todas. Sem elas, anterioresTotal ({ abaId: n }) dá o número do título;
// as gravações não trazem esse número, então fica o da última leitura.
export const rotaOferendas = () => '/oferendas' + (estado.oferendasAnteriores ? '?anteriores=1' : '');

const comAnteriores = (corpo) => (estado.oferendasAnteriores ? { ...corpo, anteriores: true } : corpo);

export const juntarOferendas = (r) => ({ ...r, anterioresTotal: r.anterioresTotal ?? estado.oferendas?.anterioresTotal ?? {} });

export function abrirOferendasAnteriores() {
  if (estado.oferendasAnteriores) return;
  estado.oferendasAnteriores = true;
  carregandoOferendas = null;
  carregarOferendas();
}

// Pode ser chamada a cada desenho enquanto não há dados: só faz um pedido por vez.
// A resposta de quem já saiu da conta é ignorada (senão a próxima pessoa veria os compromissos da anterior).
// naGeral: pedido de Seus compromissos, que vai junto com os outros blocos da aba Geral (pedirNaGeral).
let carregandoOferendas = null;

export function carregarOferendas({ naGeral = false } = {}) {
  if (carregandoOferendas) return carregandoOferendas;
  const sessao = token();
  carregandoOferendas = (async () => {
    try {
      const r = await (naGeral && !estado.oferendasAnteriores ? pedirNaGeral('oferendas') : api('GET', rotaOferendas()));
      if (token() === sessao) estado.oferendas = juntarOferendas(r);
    } catch (e) {
      if (token() === sessao) { toast(e.message); estado.oferendas = estado.oferendas || { oferendas: [], eu: {} }; }
    }
    carregandoOferendas = null;
    avisar();
  })();
  return carregandoOferendas;
}

// ---------- aba Iemanjá ----------
let carregandoIemanja = false;

export async function carregarIemanja() {
  if (carregandoIemanja) return;
  carregandoIemanja = true;
  try { estado.iemanja = await api('GET', '/oferendas?lista=iemanja'); } catch (e) { estado.iemanja = { erro: e.message }; }
  carregandoIemanja = false;
  avisar();
}

export async function acaoIemanja(op, dados = {}) {
  try {
    estado.iemanja = await api('POST', '/oferendas', { acao: 'iemanja', op, ...dados });
    estado.me = { ...estado.me, iemanjaPublica: estado.iemanja.publica };
    avisar();
    return true;
  } catch (e) { toast(e.message); return false; }
}

export async function acaoOferendas(acao, dados = {}) {
  try {
    estado.oferendas = juntarOferendas(await api('POST', '/oferendas', comAnteriores({ acao, ...dados })));
    avisar();
    return true;
  } catch (e) {
    toast(e.message);
    return false;
  }
}

// Root: a aba Eventos inteira visível para todos ou só para quem administra.
export async function publicarEventos(visivel) {
  try {
    const r = await api('POST', '/oferendas', { acao: 'eventosVisivel', visivel });
    estado.me = { ...estado.me, eventosOcultos: !r.visivel };
    avisar();
    return true;
  } catch (e) { toast(e.message); return false; }
}

// Minha doação num item: muda na tela na hora e envia em seguida (só o último valor).
export const timersDoacao = {};

let filaDoacao = Promise.resolve();

export function doarItem(itemId, quantidade) {
  const O = estado.oferendas;
  const eu = O.eu;
  for (const of of O.oferendas) {
    const item = of.itens.find((i) => i.id === itemId);
    if (!item) continue;
    const resto = item.doacoes.filter((d) => d.chave !== eu.chave);
    const minha = item.doacoes.find((d) => d.chave === eu.chave);
    item.doacoes = quantidade > 0 ? (minha ? item.doacoes.map((d) => (d.chave === eu.chave ? { ...d, quantidade } : d)) : [...resto, { chave: eu.chave, nome: eu.nome, quantidade }]) : resto;
  }
  avisar();
  clearTimeout(timersDoacao[itemId]);
  timersDoacao[itemId] = setTimeout(() => {
    timersDoacao[itemId] = null;
    filaDoacao = filaDoacao.then(async () => {
      try {
        estado.oferendas = juntarOferendas(await api('POST', '/oferendas', comAnteriores({ acao: 'doar', itemId, quantidade })));
        toast(quantidade > 0 ? 'Doação registrada. Obrigado!' : 'Doação retirada.');
      } catch (e) {
        toast(e.message);
        try { estado.oferendas = juntarOferendas(await api('GET', rotaOferendas())); } catch { /* mantém */ }
      }
      avisar();
    });
  }, 500);
}
