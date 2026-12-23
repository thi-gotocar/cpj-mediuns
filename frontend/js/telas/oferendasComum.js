// Eventos (oferendas): ajudantes usados pela tela e pelas peças (sub-aba aberta, achar oferenda e item).

import { estado, pode, veIemanja, visaoAtiva } from '../estado.js';
import { esc } from '../util.js';
import { U } from './oferendaComum.js';
import * as iemanja from './iemanja.js';

// Quem só tem a Iemanjá (alunos) não usa as listas de oferendas.
// O grupo Oferenda (oferendas:ver) vê as listas, mas não doa.
export const veLista = () => (pode('oferendas:doar') || pode('oferendas:ver')) && (visaoAtiva() !== 'alunos' || !!estado.me?.grupoOferenda);

export const souRoot = () => estado.me?.papel === 'root' && estado.visaoRoot === 'root';

const ABA_IEMANJA = { id: 'iemanja', nome: 'Iemanjá', iemanja: true };

// Eventos da Iemanjá e das sub-abas no modelo dela que a visão atual enxerga (nas visões CPJ/Alunos do root, só os visíveis).
const eventosVistos = () => (veIemanja() && estado.iemanja?.eventos || []).filter((e) => e.visivel || estado.me?.papel !== 'root' || estado.visaoRoot === 'root');

// A Iemanjá e as do modelo aparecem para quem vê algum evento delas (o root, sempre). Quem não recebe a lista de sub-abas
// (alunos, responsável de evento oculto) monta as do modelo pelos próprios eventos.
export function subabas() {
  const evs = eventosVistos();
  const comEvento = new Map(evs.filter((e) => e.abaId).map((e) => [e.abaId, { id: e.abaId, nome: e.abaNome, modelo: true }]));
  const veAba = (a) => {
    if (a.iemanja) return veIemanja() && (souRoot() || !estado.iemanja?.eventos || evs.some((e) => !e.abaId));
    return a.modelo ? souRoot() || comEvento.has(a.id) : a.visivel || pode('oferendas:gerenciar');
  };
  const l = (veLista() ? estado.oferendas.abas || [] : [ABA_IEMANJA]).filter(veAba)
    .map((a) => {
      if (!a.modelo && !(a.iemanja && estado.iemanja?.eventos)) return a;
      const meus = evs.filter((e) => (e.abaId || null) === (a.iemanja ? null : a.id));
      return { ...a, nome: meus[0]?.abaNome || a.nome, visivel: meus.some((e) => e.visivel) };
    });
  const ja = new Set(l.map((a) => a.id));
  return [...l, ...[...comEvento.values()].filter((a) => !ja.has(a.id)).map((a) => ({ ...a, visivel: true }))];
}

export const abaAtiva = () => { const l = subabas(); return l.find((a) => a.id === U().aba) || l[0]; };

export const daAba = (aba) => estado.oferendas.oferendas.filter((o) => o.abaId === aba?.id);
// Quantas encerradas antigas da sub-aba ainda não baixaram.
export const anterioresFora = (aba) => (estado.oferendasAnteriores ? 0 : Number(estado.oferendas.anterioresTotal?.[aba?.id || ''] || 0));

// Grupo Oferenda (cadastros pelo login que o admin pôs no grupo): fora da lista de alunos, só entra pelo admin.
export const grupoOferendaLivres = (ja) => (estado.alunos?.grupoOferenda || []).filter((a) => !ja.has('a:' + a.id));

export const optGrupoOferenda = (l) => (l.length ? `<optgroup label="Grupo Oferenda">${l.map((a) => `<option value="a:${a.id}">${esc(a.nome)}</option>`).join('')}</optgroup>` : '');

export const achar = (id) => {
  for (const of of estado.oferendas?.oferendas || []) {
    if (of.id === id) return { of };
    const i = of.itens.find((x) => x.id === id);
    if (i) return { of, item: i };
  }
  // Grupo da Iemanjá, para compartilhar com as mesmas ações.
  const of = iemanja.comoOferenda(id);
  return of ? { of } : {};
};
