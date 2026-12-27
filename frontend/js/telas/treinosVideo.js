// Vídeo do exercício tocando dentro do app, por cima da tela. Fica fora do <main>: marcar um exercício redesenha a tela e pararia o vídeo.

import { esc } from '../util.js';
import { linkVideo } from '/shared/treino.js';

export function abrirVideo(codigo, nome) {
  document.getElementById('tn-video')?.remove();
  const d = document.createElement('dialog');
  d.id = 'tn-video';
  d.className = 'tn-vd';
  d.setAttribute('aria-label', `Vídeo: ${nome}`);
  d.innerHTML = `<div class="tn-vd-box"><div class="tn-vd-h"><b>${esc(nome)}</b><button type="button" class="btn small" data-fechar aria-label="Fechar o vídeo">✕</button></div>
    <div class="vd-player"><iframe src="https://www.youtube-nocookie.com/embed/${esc(codigo)}?rel=0&playsinline=1&autoplay=1" title="${esc(nome)}" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div>
    <a class="btn link small" href="${linkVideo(esc(codigo))}" target="_blank" rel="noopener">Não abriu? Ver no YouTube ↗</a></div>`;
  d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-fechar]')) d.close(); });
  d.addEventListener('close', () => d.remove());   // tirar da tela para o som
  document.body.append(d);
  d.showModal();
}
