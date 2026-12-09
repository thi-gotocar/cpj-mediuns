// Eventos (oferendas): compartilhar a oferenda (texto para o WhatsApp e imagem).

import { avisar } from '../estado.js';
import { toast, baixar, podeCompartilharImagem, compartilharImagem } from '../util.js';
import { gerarImagemOferenda } from '../imagemOferenda.js';
import { U, textoCompartilhar } from './oferendaComum.js';
import { achar } from './oferendasComum.js';

export const cliquesCompartilhar = {
  compartilhar(el) { U().compartilhar = U().compartilhar === el.dataset.id ? null : el.dataset.id; avisar(); },
  copiarof(el) {
    const t = document.getElementById('of-txt-' + el.dataset.id);
    const fb = () => { t.focus(); t.select(); toast('Lista selecionada. Copie com o menu do aparelho.'); };
    try { navigator.clipboard.writeText(t.value).then(() => toast('Copiado. Cole no grupo do WhatsApp.'), fb); } catch { fb(); }
  },
  async imgof(el) {
    const { of } = achar(el.dataset.id);
    try {
      const blob = await gerarImagemOferenda(of);
      if (U().img) URL.revokeObjectURL(U().img.url);
      U().img = { id: of.id, chave: textoCompartilhar(of), blob, url: URL.createObjectURL(blob), nome: 'oferenda-' + of.data + '.png' };
      avisar();
    } catch (e) { toast(e.message); }
  },
  // Gera a imagem e já abre o compartilhar do aparelho; se não der, mostra a imagem para salvar.
  async imgofdireto(el) {
    const { of } = achar(el.dataset.id);
    try {
      const blob = await gerarImagemOferenda(of);
      if (U().img) URL.revokeObjectURL(U().img.url);
      U().img = { id: of.id, chave: textoCompartilhar(of), blob, url: URL.createObjectURL(blob), nome: 'oferenda-' + of.data + '.png' };
      if (podeCompartilharImagem(blob, U().img.nome)) {
        compartilharImagem(blob, U().img.nome, of.titulo);
      } else {
        U().compartilhar = of.id;
        toast('Imagem pronta: toque em Salvar imagem.');
      }
      avisar();
    } catch (e) { toast(e.message); }
  },
  saveimgof() { const i = U().img; if (i) baixar(i.url, i.nome); },
  async shareimgof() {
    const i = U().img;
    if (i && !(await compartilharImagem(i.blob, i.nome, 'Oferenda'))) toast('Não deu para compartilhar daqui. Use Salvar imagem.');
  },
};
