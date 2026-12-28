// Vídeo do exercício tocando dentro do app, por cima da tela. Fica fora do <main>: marcar um exercício redesenha a tela e pararia o vídeo.

import { esc } from '../util.js';
import { linkVideo } from '/shared/treino.js';

// O da casa (/exercicios/….mp4): sem som e em laço, com a capa enquanto carrega.
const daCasa = (v, nome) => `<video class="tn-vd-casa" src="${esc(v)}" poster="${esc(v.replace(/mp4$/, 'jpg'))}" aria-label="${esc(nome)}" autoplay muted loop playsinline controls></video>
    <p class="muted" data-falhou hidden>O vídeo não abriu. Confira a internet e tente de novo.</p>`;
const doYoutube = (v, nome) => `<div class="vd-player"><iframe src="https://www.youtube-nocookie.com/embed/${esc(v)}?rel=0&playsinline=1&autoplay=1" title="${esc(nome)}" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div>
    <a class="btn link small" href="${linkVideo(esc(v))}" target="_blank" rel="noopener">Não abriu? Ver no YouTube ↗</a>`;

// v: o de videoDe (shared/treino.js), endereço do vídeo da casa ou código do YouTube.
export function abrirVideo(v, nome) {
  document.getElementById('tn-video')?.remove();
  const d = document.createElement('dialog');
  d.id = 'tn-video';
  d.className = 'tn-vd';
  d.setAttribute('aria-label', `Vídeo: ${nome}`);
  d.innerHTML = `<div class="tn-vd-box"><div class="tn-vd-h"><b>${esc(nome)}</b><button type="button" class="btn small" data-fechar aria-label="Fechar o vídeo">✕</button></div>
    ${v.startsWith('/') ? daCasa(v, nome) : doYoutube(v, nome)}</div>`;
  d.querySelector('video')?.addEventListener('error', () => { d.querySelector('[data-falhou]').hidden = false; });
  d.addEventListener('click', (e) => { if (e.target === d || e.target.closest('[data-fechar]')) d.close(); });
  d.addEventListener('close', () => d.remove());   // tirar da tela para o som
  document.body.append(d);
  d.showModal();
}
