// Aba Vídeos: vídeos do YouTube das giras, agrupados pela classificação (momento da gira, orixá ou linha).

import { ORIXAS, LINHAS } from './regras.js';

// Classificações que o admin pode marcar num vídeo (um vídeo pode ter várias).
export const CLASSES_VIDEO = [
  { grupo: 'Momentos da gira', itens: ['Abertura de gira', 'Defumação', 'Curimba'] },
  { grupo: 'Orixás', itens: ORIXAS },
  ...LINHAS.map((g) => ({ grupo: g.grupo, itens: g.itens.map(([, label]) => label) })),
];
export const CLASSES_VIDEO_TODAS = CLASSES_VIDEO.flatMap((g) => g.itens);

// Os blocos da aba, na ordem das classificações e só os que têm vídeo: [{ grupo, blocos: [{ nome, videos }] }].
// Vídeo com várias classificações aparece em cada uma; sem nenhuma, em "Sem classificação", no fim.
export const SEM_CLASSE = 'Sem classificação';
export function videosPorClasse(lista) {
  const grupos = CLASSES_VIDEO.map(({ grupo, itens }) => ({ grupo, blocos: itens.map((nome) => ({ nome, videos: lista.filter((v) => v.classes.includes(nome)) })) }));
  grupos.push({ grupo: 'Outros', blocos: [{ nome: SEM_CLASSE, videos: lista.filter((v) => !v.classes.some((c) => CLASSES_VIDEO_TODAS.includes(c))) }] });
  return grupos.map((g) => ({ ...g, blocos: g.blocos.filter((b) => b.videos.length) })).filter((g) => g.blocos.length);
}

// Link do YouTube (watch?v=, youtu.be/, shorts/, live/, embed/) ou o próprio código → código de 11 letras (ou null).
export function idDoYoutube(txt) {
  const s = String(txt || '').trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  let u;
  try { u = new URL(/^https?:\/\//i.test(s) ? s : 'https://' + s); } catch { return null; }
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  let id = null;
  if (host === 'youtu.be') id = u.pathname.split('/')[1];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    id = u.searchParams.get('v') || (u.pathname.match(/^\/(?:shorts|live|embed)\/([^/?#]+)/) || [])[1];
  }
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}
