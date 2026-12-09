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

export function subabas() {
  if (!veLista()) return veIemanja() ? [ABA_IEMANJA] : [];
  return (estado.oferendas.abas || []).filter((a) => (a.iemanja ? veIemanja() : a.visivel || pode('oferendas:gerenciar')));
}

export const abaAtiva = () => { const l = subabas(); return l.find((a) => a.id === U().aba) || l[0]; };

export const daAba = (aba) => estado.oferendas.oferendas.filter((o) => o.abaId === aba?.id);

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
