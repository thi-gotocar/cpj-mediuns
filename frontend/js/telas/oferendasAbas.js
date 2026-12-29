// Eventos (oferendas): barra das sub-abas e a janela de criar, renomear e excluir sub-aba.

import { estado, acaoOferendas, publicarEventos, carregarIemanja, avisar } from '../estado.js';
import { esc, toast } from '../util.js';
import { rotuloCorrente } from '/shared/config.js';
import { U } from './oferendaComum.js';
import { veLista, souRoot, subabas, abaAtiva, daAba, anterioresFora } from './oferendasComum.js';

// Topo da aba (só o root): a aba Eventos inteira, por cima do Visível para todos de cada sub-aba.
export function cardVisivel() {
  if (!souRoot()) return '';
  const oculta = !!estado.me.eventosOcultos;
  return `<div class="card adm"><label class="of-sw"><input type="checkbox" role="switch" data-act="ofeventosvisivel" ${oculta ? '' : 'checked'}><span class="of-sw-t" aria-hidden="true"></span><b>Mostrar a aba Eventos</b></label>
    <p class="muted" style="margin:0;font-size:.85rem">${oculta ? '🔒 Oculta: só quem administra os eventos vê a aba. O que é dela também não aparece na Geral.' : 'Sem evento cadastrado, desligue para esconder a aba de todos.'}</p></div>`;
}

// Sub-abas; o + e Renomear/Excluir são só do root. A nova nasce no modelo da Iemanjá (modelo), com o próprio evento;
// nela e na Iemanjá, o Visível para todos é o do evento em andamento (sem evento, não aparece).
export function barraAbas(aba) {
  const l = subabas();
  const root = souRoot() && veLista();
  if (l.length < 2 && !root) return '';
  const doEvento = aba.iemanja || aba.modelo;
  const ev = doEvento && estado.iemanja?.eventos?.find((e) => !e.encerradoEm && (e.abaId || null) === (aba.iemanja ? null : aba.id));
  const [actVis, idVis, visivel] = doEvento ? ['iemvisivel', ev?.id, ev?.visivel] : ['ofabavisivel', aba.id, aba.visivel];
  const nome = (a) => `${a.visivel ? '' : '<span title="Só os admins veem" aria-label="Oculta">🔒</span> '}${esc(a.nome)}`;
  const botoes = l.map((a) => `<button class="subaba" role="tab" data-act="ofaba" data-id="${a.id}" aria-selected="${a.id === aba.id}">${nome(a)}</button>`);
  return `<div class="subabas" role="tablist" aria-label="Sub-abas de oferendas">${botoes.join('')}${root ? '<button class="subaba mais" data-act="ofabanova" aria-label="Criar sub-aba" title="Criar sub-aba">＋</button>' : ''}</div>
    ${root ? `<div class="subaba-adm">${doEvento && !ev ? '' : `<label class="of-sw"><input type="checkbox" role="switch" data-act="${actVis}" data-id="${idVis}" ${visivel ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><b>${aba.convites ? 'Visível para a ' + esc(rotuloCorrente().replace('C', 'c')) : 'Visível para todos'}</b></label>`}<span class="subaba-bts"><button class="btn link small" data-act="ofabaeditar">✎ Renomear</button>${aba.convites ? '' : '<button class="btn link small danger" data-act="ofabaexcluir">Excluir sub-aba</button>'}</span></div>` : ''}`;
}

export function janelaAba() {
  const j = U().abaJanela;
  if (!j) return '';
  const rodape = (bt, act, cor) => `<div class="row" style="justify-content:flex-end;gap:8px"><button class="btn" data-act="ofabajanelanao">Voltar</button><button class="btn ${cor}" data-act="${act}">${bt}</button></div>`;
  if (j.t === 'excluir') return `<div class="modal-fundo" role="dialog" aria-modal="true" aria-labelledby="aba-t"><div class="modal"><h3 id="aba-t">Excluir esta sub-aba?</h3><p style="margin:0"><b>${esc(j.nome)}</b> sai da aba Oferendas.${j.iemanja ? ' O bloco 🌊 Festa de Iemanjá sai junto e não dá para criar de novo.' : j.ultima ? ' É a última sub-aba de lista: as novas nascem no modelo da Iemanjá, então não dá para criar outra igual.' : ''}</p>${rodape('Excluir', 'ofabaconfirma', 'danger')}</div></div>`;
  return `<div class="modal-fundo" role="dialog" aria-modal="true" aria-labelledby="aba-t"><div class="modal"><h3 id="aba-t">${j.t === 'nova' ? 'Nova sub-aba' : 'Renomear sub-aba'}</h3><label class="field">Nome<input type="text" id="ofaba-nome" maxlength="40" value="${esc(j.nome)}"></label>${j.t === 'nova' ? `<label class="field">Data do evento<input type="date" id="ofaba-data" value="${esc(j.data || '')}"></label><p class="muted" style="margin:0;font-size:.88rem">Começa vazia, no modelo da Iemanjá: 5 oferendas em branco, sorteio, itens e transporte.</p>` : ''}${rodape('Salvar', 'ofabasalvar', 'primary')}</div></div>`;
}

const ehLista = (a) => !a.iemanja && !a.convites && !a.modelo;

export const cliquesAbas = {
  ofaba(el) { U().aba = el.dataset.id; U().novaAberta = undefined; U().novaRascunho = null; avisar(); },
  ofabanova() { U().abaJanela = { t: 'nova', nome: '' }; avisar(); },
  ofabaeditar() { const a = abaAtiva(); U().abaJanela = { t: 'renomear', id: a.id, nome: a.nome }; avisar(); },
  ofabaexcluir() {
    const a = abaAtiva();
    const n = daAba(a).length + anterioresFora(a);
    if (n) { toast(`Esta sub-aba tem ${n} ${n === 1 ? 'oferenda' : 'oferendas'}, contando as anteriores. Mova ou exclua antes.`); return; }
    U().abaJanela = { t: 'excluir', id: a.id, nome: a.nome, iemanja: a.iemanja, ultima: ehLista(a) && estado.oferendas.abas.filter(ehLista).length === 1 }; avisar();
  },
  ofabajanelanao() { U().abaJanela = null; avisar(); },
  async ofabasalvar() {
    const j = U().abaJanela;
    const nome = document.getElementById('ofaba-nome').value.trim();
    if (!nome) { toast('Escreva o nome da sub-aba.'); return; }
    const data = j.id ? '' : document.getElementById('ofaba-data').value;
    if (!j.id && !data) { toast('Escolha a data do evento.'); return; }
    Object.assign(j, { nome, data });   // um redesenho (ou erro) não apaga o que foi escrito
    const antes = new Set(estado.oferendas.abas.map((a) => a.id));
    if (await acaoOferendas('abaSalvar', { id: j.id, nome, ...(j.id ? {} : { data }) })) {
      U().abaJanela = null;
      await carregarIemanja();   // o evento da sub-aba nova, ou o nome novo dela
      const nova = estado.oferendas.abas.find((a) => !antes.has(a.id));
      if (nova) U().aba = nova.id;
      toast(j.id ? 'Sub-aba renomeada.' : 'Sub-aba criada. Ligue Visível para todos quando estiver pronta.');
      avisar();
    }
  },
  async ofabaconfirma() {
    const { id } = U().abaJanela;
    U().abaJanela = null;
    if (await acaoOferendas('abaExcluir', { id })) {
      await carregarIemanja();   // o evento dela saiu junto
      toast('Sub-aba excluída.');
    }
    avisar();
  },
};

export const mudancasAbas = {
  async ofeventosvisivel(t) {
    const visivel = t.checked;
    if (await publicarEventos(visivel)) toast(visivel ? 'Aba Eventos visível.' : 'Aba Eventos oculta: só quem administra os eventos vê.');
    else t.checked = !visivel;
  },
  async ofabavisivel(t) {
    const visivel = t.checked;
    if (await acaoOferendas('abaVisivel', { id: t.dataset.id, visivel })) toast(visivel ? 'Sub-aba visível para todos.' : 'Sub-aba oculta: só os admins veem.');
    else t.checked = !visivel;
  },
};
