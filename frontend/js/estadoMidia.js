// Estado e chamadas das abas Vídeos e Fotos. O estado.js reexporta.

import { estado, avisar } from './estado.js';
import { api } from './api.js';
import { toast } from './util.js';

// ---------- aba Vídeos (vídeos do YouTube das giras) ----------
export async function carregarVideos() {
  try { estado.videos = await api('GET', '/giras?lista=videos'); } catch (e) { toast(e.message); estado.videos = estado.videos || []; }
  avisar();
}

// Aba Vídeos publicada (toda a corrente vê) ou só para quem tem a aba no perfil.
export async function publicarVideos(publicada) {
  try {
    const r = await api('POST', '/giras', { acao: 'videosPublicar', publicada });
    estado.me = { ...estado.me, videosPublicada: r.publicada };
    avisar();
    return true;
  } catch (e) { toast(e.message); return false; }
}

export async function acaoVideos(acao, dados = {}) {
  try {
    estado.videos = await api('POST', '/giras', { acao, ...dados });
    avisar();
    return true;
  } catch (e) { toast(e.message); avisar(); return false; }
}

// ---------- aba Fotos (álbuns por gira/evento; os arquivos ficam no Cloudflare R2) ----------
export async function carregarFotos() {
  try { estado.fotos = await api('GET', '/giras?lista=fotos'); } catch (e) { toast(e.message); estado.fotos = estado.fotos || { albuns: [], fotos: [], usado: 0, limite: 0, configurado: false }; }
  avisar();
}

// Devolve a resposta (ou null se deu erro); quando ela traz os álbuns, atualiza a tela.
export async function acaoFotos(acao, dados = {}) {
  try {
    const r = await api('POST', '/giras', { acao, ...dados });
    if (r && r.albuns) estado.fotos = r;
    avisar();
    return r;
  } catch (e) { toast(e.message); avisar(); return null; }
}
