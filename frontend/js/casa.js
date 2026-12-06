// Identidade da casa na tela: nome e logo do topo, o ícone e o nome do app instalado.
// Fica guardada no aparelho para o topo e o login já abrirem certos, antes de o servidor responder.
import { config, definirConfig, logoCasa, LOGO_DO_APP } from '/shared/config.js';

const CHAVE = 'sortmediuns:casa';
let aplicada = '';

export function lembrarCasa() {
  try {
    const casa = JSON.parse(localStorage.getItem(CHAVE) || 'null');
    if (casa) { definirConfig({ casa }); aplicarCasa(); }
  } catch { /* sem armazenamento */ }
}

export function aplicarCasa() {
  const { nome, sigla, logo } = config().casa;
  const atual = JSON.stringify({ nome, sigla, logo });
  if (atual === aplicada) return;
  aplicada = atual;
  try { localStorage.setItem(CHAVE, atual); } catch { /* sem armazenamento */ }
  document.querySelectorAll('[data-casa="nome"]').forEach((e) => { e.textContent = nome; });
  document.querySelectorAll('img[data-casa="logo"]').forEach((e) => { e.src = logoCasa(); e.hidden = false; });
  const trocar = (rel, href) => {
    const l = document.querySelector(`link[rel="${rel}"]`);
    if (!l) return;
    l.href = href;
  };
  // A logo que veio com o app já tem o manifesto e os ícones prontos.
  if (logo === LOGO_DO_APP) {
    trocar('manifest', '/manifest.webmanifest');
    trocar('icon', '/favicon.png');
    trocar('apple-touch-icon', '/apple-touch-icon.png');
    document.querySelector('meta[name="apple-mobile-web-app-title"]')?.setAttribute('content', 'Sort Médiuns');
    return;
  }
  trocar('manifest', '/api/auth/manifest');
  trocar('icon', logoCasa());
  trocar('apple-touch-icon', logoCasa());
  document.querySelector('meta[name="apple-mobile-web-app-title"]')?.setAttribute('content', sigla || nome);
}
