// Aba Vídeos: vídeos do YouTube das giras (por enquanto só o root).
// Um bloco por classificação (momento da gira, orixá, linha), todos fechados; dentro, a capa de cada vídeo: tocar abre o vídeo.
// O admin classifica cada vídeo; a busca olha o evento e a classificação e já abre os blocos com resultado.

import { lerDataCurta, dataCurta } from '/shared/eventos.js';
import { CLASSES_VIDEO, videosPorClasse, idDoYoutube } from '/shared/videos.js';
import { estado, pode, carregarVideos, acaoVideos, publicarVideos, avisar } from '../estado.js';
import { esc, toast, hoje, semAcento } from '../util.js';

const ICONES = { 'Abertura de gira': '🔔', Defumação: '🌿', Curimba: '🥁' };
const dataCheia = (d) => `${dataCurta(d)}/${d.slice(0, 4)}`;
// aberto: 'classificação|id' (o mesmo vídeo pode estar em vários blocos; o player abre só onde a pessoa tocou).
const U = () => (estado.vidUi ||= { novo: false, blocos: new Set(), aberto: null, editar: null, busca: '', confirmar: null });
const cabDobra = (act, titulo, count, aberto) => `<button class="grp-h dobra" data-act="${act}" aria-expanded="${aberto}"><h2>${titulo}</h2><span class="count">${count} <span class="seta" aria-hidden="true">${aberto ? '▾' : '▸'}</span></span></button>`;

// Formulário de publicar (f-video) ou de editar (f-video-ed).
function formulario(v) {
  const marcadas = v ? v.classes : [];
  return `<form id="${v ? 'f-video-ed' : 'f-video'}" class="vd-form" ${v ? `data-id="${v.id}"` : ''} autocomplete="off">
    <div class="ev-form">
      <label class="field ev-data">Data<input type="text" ${v ? '' : 'id="vid-data"'} name="data" inputmode="numeric" maxlength="10" data-mascara="data" required placeholder="31/10" value="${v ? `${dataCurta(v.data)}/${v.data.slice(0, 4)}` : ''}"></label>
      <label class="field grow">Evento de gira<input type="text" name="evento" maxlength="120" required placeholder="Ex.: Gira de Ogum" value="${v ? esc(v.evento) : ''}"></label>
    </div>
    <label class="field">Link do YouTube<input type="text" name="youtube" inputmode="url" required placeholder="https://youtu.be/…" value="${v ? `https://youtu.be/${v.youtube}` : ''}"></label>
    <div class="vd-classes"><span class="muted" style="font-size:.85rem">Classificação (o vídeo aparece no bloco de cada uma):</span>
      ${CLASSES_VIDEO.map((g) => `<div class="vd-cl-grupo"><span class="vd-cl-nome">${g.grupo}</span>${g.itens.map((c) => `<label class="chip"><input type="checkbox" name="classe" value="${esc(c)}" ${marcadas.includes(c) ? 'checked' : ''}> ${esc(c)}</label>`).join('')}</div>`).join('')}
    </div>
    <span class="row ev-bts"><button class="btn primary" type="submit">${v ? 'Salvar' : 'Publicar'}</button>${v ? '<button class="btn" type="button" data-act="vidcancelar">Cancelar</button>' : ''}</span>
  </form>`;
}

function linha(v, classe, editar) {
  const u = U();
  const k = `${classe}|${v.id}`;
  const aberto = u.aberto === k;
  const outras = v.classes.filter((c) => c !== classe);
  let h = `<div class="vd-l${aberto ? ' aberto' : ''}"><button class="vd-cab" data-act="vidabrir" data-k="${esc(k)}" aria-expanded="${aberto}">
    ${aberto ? '' : `<span class="vd-capa" aria-hidden="true"><img src="https://i.ytimg.com/vi/${v.youtube}/mqdefault.jpg" alt="" loading="lazy" referrerpolicy="no-referrer"><i>▶</i></span>`}
    <span class="vd-tit"><b>${esc(v.evento)}</b><small class="muted">${dataCheia(v.data)}</small>
      ${outras.length ? `<span class="vd-tags">${outras.map((c) => `<span class="cur-tag">${esc(c)}</span>`).join('')}</span>` : ''}</span>
    ${aberto ? '<span class="seta" aria-hidden="true">▾</span>' : ''}</button>`;
  if (!aberto) return h + '</div>';
  if (editar && u.editar === v.id) return h + formulario(v) + '</div>';
  h += `<div class="vd-player"><iframe src="https://www.youtube-nocookie.com/embed/${v.youtube}?rel=0" title="${esc(v.evento)}" loading="lazy"
    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div>
    <div class="vd-acts"><a class="btn small" href="https://youtu.be/${v.youtube}" target="_blank" rel="noopener">Abrir no YouTube ↗</a>
    ${editar ? `<button class="btn small" data-act="videditar" data-id="${v.id}">Editar / classificar</button><button class="btn small" data-act="videxcluir" data-id="${v.id}">Excluir</button>` : ''}</div>`;
  return h + '</div>';
}

function bloco({ nome, videos }, editar, buscando) {
  const aberto = buscando || U().blocos.has(nome);
  const titulo = `${ICONES[nome] ? `<span aria-hidden="true">${ICONES[nome]}</span> ` : ''}${esc(nome)}`;
  return `<div class="card vd-card"><button class="grp-h dobra" data-act="vidbloco" data-k="${esc(nome)}" aria-expanded="${aberto}" ${buscando ? 'disabled' : ''}><h2>${titulo}</h2>
    <span class="count">${videos.length} ${videos.length === 1 ? 'vídeo' : 'vídeos'} <span class="seta" aria-hidden="true">${aberto ? '▾' : '▸'}</span></span></button>
    ${aberto ? `<div class="vd-lista">${videos.map((v) => linha(v, nome, editar)).join('')}</div>` : ''}</div>`;
}

function lista(V, editar) {
  const u = U();
  const topo = `<div class="card vd-card"><div class="grp-h"><h2><span aria-hidden="true">🎬</span> Vídeos das giras</h2><span class="count">${V.length}</span></div>
    ${V.length ? `<input type="text" id="vid-busca" enterkeyhint="search" placeholder="Buscar: Ogum, defumação…" value="${esc(u.busca)}" aria-label="Buscar pelo evento ou pela classificação">` : '<p class="muted" style="margin:0">Nenhum vídeo publicado.</p>'}</div>`;
  if (!V.length) return topo;
  const busca = semAcento(u.busca).trim();
  // Achou pelo evento: o vídeo aparece em todos os blocos dele. Achou pela classificação: só naquele bloco.
  const grupos = videosPorClasse(V).map((g) => ({ ...g, blocos: g.blocos
    .map((b) => ({ ...b, videos: !busca || semAcento(b.nome).includes(busca) ? b.videos : b.videos.filter((v) => semAcento(v.evento).includes(busca)) }))
    .filter((b) => b.videos.length) })).filter((g) => g.blocos.length);
  if (!grupos.length) return topo + '<p class="muted" style="margin:0">Nenhum vídeo com essa busca.</p>';
  return topo + grupos.map((g) => `<div class="vd-grupo"><h3>${g.grupo}</h3>${g.blocos.map((b) => bloco(b, editar, !!busca)).join('')}</div>`).join('');
}

function janela() {
  const id = U().confirmar;
  const v = id && (estado.videos || []).find((x) => x.id === id);
  if (!v) return '';
  return `<div class="modal-fundo" role="dialog" aria-modal="true" aria-labelledby="vd-t"><div class="modal">
    <h3 id="vd-t">Excluir vídeo</h3><p style="margin:0">Excluir o vídeo <b>${dataCurta(v.data)} - ${esc(v.evento)}</b>? Ele sai só daqui; no YouTube continua.</p>
    <div class="row" style="justify-content:flex-end;gap:8px"><button class="btn" data-act="vidnaoexcluir">Cancelar</button><button class="btn danger" data-act="vidsimexcluir">Excluir</button></div>
  </div></div>`;
}

export function render() {
  const V = estado.videos;
  if (V === null) { estado.videos = undefined; carregarVideos(); }
  if (!V) return '<section class="panel"><div class="loading">Carregando os vídeos…</div></section>';
  const editar = pode('videos:editar');
  const u = U();
  const pub = !!estado.me?.videosPublicada;
  // Quando publicada, a aba fica visível para CPJ, Curimba e todos os perfis de admin.
  const aba = editar ? `<div class="card adm"><label class="check vd-pub"><input type="checkbox" data-act="vidpublicar" ${pub ? 'checked' : ''}>
    <span><b>Aba publicada</b><br><span class="muted">${pub ? 'Toda a corrente (com a Curimba) e os admins veem a aba Vídeos.' : 'Só os perfis com acesso administrativo veem a aba Vídeos.'}</span></span></label></div>` : '';
  const novo = editar ? `<div class="card adm">${cabDobra('vidnovo', '＋ Publicar vídeo', '', u.novo)}${u.novo ? formulario(null) : ''}</div>` : '';
  return `<section class="panel">${aba}${novo}${lista(V, editar)}${janela()}</section>`;
}

export const cliques = {
  vidnovo() { U().novo = !U().novo; avisar(); if (U().novo) document.getElementById('vid-data')?.focus(); },
  vidbloco(el) { const b = U().blocos, k = el.dataset.k; if (!b.delete(k)) b.add(k); avisar(); },
  // Um vídeo aberto por vez (abrir outro fecha o que estava aberto).
  vidabrir(el) { const u = U(); u.aberto = u.aberto === el.dataset.k ? null : el.dataset.k; u.editar = null; avisar(); },
  videditar(el) { U().editar = el.dataset.id; avisar(); },
  vidcancelar() { U().editar = null; avisar(); },
  videxcluir(el) { U().confirmar = el.dataset.id; avisar(); },
  vidnaoexcluir() { U().confirmar = null; avisar(); },
  async vidsimexcluir() {
    const id = U().confirmar;
    U().confirmar = null;
    if (id && (await acaoVideos('excluirVideo', { id }))) toast('Vídeo excluído.');
  },
};

export const mudancas = {
  async vidpublicar(el) {
    const pub = el.checked;
    // Se não gravou, desfaz a marcação (a tela não é redesenhada quando nada mudou).
    if (!(await publicarVideos(pub))) { el.checked = !pub; return; }
    toast(pub ? 'Aba Vídeos publicada: toda a corrente vê.' : 'Aba Vídeos só para os admins.');
  },
};

export function buscar(el) { U().busca = el.value; avisar(); }

// Publicar (f-video) ou salvar a edição (f-video-ed).
export async function enviar(form) {
  const data = lerDataCurta(form.elements.data.value, hoje());
  const evento = form.elements.evento.value.replace(/\s+/g, ' ').trim();
  const youtube = idDoYoutube(form.elements.youtube.value);
  const classes = [...form.querySelectorAll('input[name="classe"]:checked')].map((x) => x.value);
  if (!data) { toast('Data inválida. Use o formato 31/10.'); form.elements.data.focus(); return; }
  if (!evento) { toast('Digite o evento da gira.'); form.elements.evento.focus(); return; }
  if (!youtube) { toast('Link do YouTube inválido.'); form.elements.youtube.focus(); return; }
  const id = form.dataset.id || '';
  if (!(await acaoVideos('video', { id, data, evento, youtube, classes }))) return;
  if (id) { U().editar = null; toast('Vídeo alterado.'); avisar(); return; }
  toast(`Vídeo publicado em ${dataCurta(data)}/${data.slice(0, 4)}.`);
  document.getElementById('vid-data')?.focus();
}
