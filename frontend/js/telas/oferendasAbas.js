// Eventos (oferendas): barra das sub-abas e a janela de criar, renomear e excluir sub-aba.

import { estado, acaoOferendas, avisar } from '../estado.js';
import { esc, toast } from '../util.js';
import { rotuloCorrente } from '/shared/config.js';
import { U } from './oferendaComum.js';
import { veLista, souRoot, subabas, abaAtiva, daAba } from './oferendasComum.js';

// Sub-abas; o + e Renomear/Excluir são só do root.
export function barraAbas(aba) {
  const l = subabas();
  const root = souRoot() && veLista();
  if (l.length < 2 && !root) return '';
  const nome = (a) => `${a.iemanja || a.visivel ? '' : '<span title="Só os admins veem" aria-label="Oculta">🔒</span> '}${esc(a.nome)}`;
  const botoes = l.map((a) => `<button class="subaba" role="tab" data-act="ofaba" data-id="${a.id}" aria-selected="${a.id === aba.id}">${nome(a)}</button>`);
  return `<div class="subabas" role="tablist" aria-label="Sub-abas de oferendas">${botoes.join('')}${root ? '<button class="subaba mais" data-act="ofabanova" aria-label="Criar sub-aba" title="Criar sub-aba">＋</button>' : ''}</div>
    ${root && !aba.iemanja ? `<div class="subaba-adm"><label class="of-sw"><input type="checkbox" role="switch" data-act="ofabavisivel" data-id="${aba.id}" ${aba.visivel ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span><b>${aba.convites ? 'Visível para a ' + esc(rotuloCorrente().replace('C', 'c')) : 'Visível para todos'}</b></label><span class="subaba-bts"><button class="btn link small" data-act="ofabaeditar">✎ Renomear</button>${aba.convites ? '' : '<button class="btn link small danger" data-act="ofabaexcluir">Excluir sub-aba</button>'}</span></div>` : ''}`;
}

export function janelaAba() {
  const j = U().abaJanela;
  if (!j) return '';
  const rodape = (bt, act, cor) => `<div class="row" style="justify-content:flex-end;gap:8px"><button class="btn" data-act="ofabajanelanao">Voltar</button><button class="btn ${cor}" data-act="${act}">${bt}</button></div>`;
  if (j.t === 'excluir') return `<div class="modal-fundo" role="dialog" aria-modal="true" aria-labelledby="aba-t"><div class="modal"><h3 id="aba-t">Excluir esta sub-aba?</h3><p style="margin:0"><b>${esc(j.nome)}</b> sai da aba Oferendas.</p>${rodape('Excluir', 'ofabaconfirma', 'danger')}</div></div>`;
  return `<div class="modal-fundo" role="dialog" aria-modal="true" aria-labelledby="aba-t"><div class="modal"><h3 id="aba-t">${j.t === 'nova' ? 'Nova sub-aba' : 'Renomear sub-aba'}</h3><label class="field">Nome<input type="text" id="ofaba-nome" maxlength="40" value="${esc(j.nome)}"></label>${rodape('Salvar', 'ofabasalvar', 'primary')}</div></div>`;
}

export const cliquesAbas = {
  ofaba(el) { U().aba = el.dataset.id; U().novaAberta = undefined; U().novaRascunho = null; avisar(); },
  ofabanova() { U().abaJanela = { t: 'nova', nome: '' }; avisar(); },
  ofabaeditar() { const a = abaAtiva(); U().abaJanela = { t: 'renomear', id: a.id, nome: a.nome }; avisar(); },
  ofabaexcluir() {
    const a = abaAtiva();
    if (daAba(a).length) { toast('Mova ou exclua as oferendas desta sub-aba antes.'); return; }
    U().abaJanela = { t: 'excluir', id: a.id, nome: a.nome }; avisar();
  },
  ofabajanelanao() { U().abaJanela = null; avisar(); },
  async ofabasalvar() {
    const j = U().abaJanela;
    const nome = document.getElementById('ofaba-nome').value.trim();
    if (!nome) { toast('Escreva o nome da sub-aba.'); return; }
    const antes = new Set(estado.oferendas.abas.map((a) => a.id));
    if (await acaoOferendas('abaSalvar', { id: j.id, nome })) {
      U().abaJanela = null;
      const nova = estado.oferendas.abas.find((a) => !antes.has(a.id));
      if (nova) U().aba = nova.id;
      toast(j.id ? 'Sub-aba renomeada.' : 'Sub-aba criada. Ligue Visível para todos quando estiver pronta.');
      avisar();
    }
  },
  async ofabaconfirma() {
    const { id } = U().abaJanela;
    U().abaJanela = null;
    if (await acaoOferendas('abaExcluir', { id })) toast('Sub-aba excluída.');
    avisar();
  },
};

export const mudancasAbas = {
  async ofabavisivel(t) {
    const visivel = t.checked;
    if (await acaoOferendas('abaVisivel', { id: t.dataset.id, visivel })) toast(visivel ? 'Sub-aba visível para todos.' : 'Sub-aba oculta: só os admins veem.');
    else t.checked = !visivel;
  },
};
