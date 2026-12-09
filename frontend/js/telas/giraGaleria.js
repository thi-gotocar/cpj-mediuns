// Galeria de fotos da aba Geral (servidor em api/_lib/galeria.js): carrossel de lado com nome, descrição e ❤️ curtir;
// tocar na foto abre em tela cheia. Até 2 fotos por pessoa, cada uma fica 6 dias. Quem subiu exclui as suas; o root,
// qualquer uma. Fica entre Eventos e Orações, só para a corrente, os alunos e o root (veGaleria).
import { estado, avisar, veGaleria, carregarGaleria, acaoGaleria } from '../estado.js';
import { esc, toast } from '../util.js';
import { GALERIA_POR_PESSOA } from '/shared/fotos.js';

// novo: foto escolhida (base64), descrição e envio; zoom: foto aberta em tela cheia.
const ui = { novo: { foto: null, desc: '', enviando: false }, zoom: null };

// src: só no modo demo (a foto fica na memória da página).
const fotoUrl = (f) => f.src || `/api/pessoas?lista=diarioFoto&id=${encodeURIComponent(f.id)}&v=${encodeURIComponent(f.v)}`;

export function cardGaleria() {
  if (!veGaleria()) return '';
  const G = estado.galeria;
  if (G == null) { carregarGaleria(); return ''; }
  if (!G.fotos) return '';
  const L = G.fotos, g = ui.novo;
  const podeSubir = L.filter((f) => f.minha).length < GALERIA_POR_PESSOA;
  const subir = podeSubir && !g.foto ? `<label class="btn small di-gal-subir">📷 Subir foto<input type="file" accept="image/*" data-act="galfoto" hidden></label>` : '';
  // Vazia: só o título e o Subir foto, numa linha.
  if (!L.length && !g.foto) return `<div class="card di-gal di-gal-vazia"><div class="grp-h"><h2>📸 Galeria da semana</h2>${subir}</div></div>`;
  let h = `<div class="card di-gal"><div class="grp-h"><h2>📸 Galeria da semana${L.length ? ` <span class="count"><span class="evs-qtd">${L.length}</span></span>` : ''}</h2>${subir}</div>
    <p class="muted di-gal-sub">Até ${GALERIA_POR_PESSOA} fotos por pessoa. Cada foto fica 6 dias desde o envio.</p>`;
  h += L.length ? `<div class="di-gal-l" role="list">${L.map((f) => {
    const apagar = f.minha || G.root;
    const conf = estado.confirm === 'gal:' + f.id;
    // Nome em cima, foto, curtir/excluir logo abaixo (alinhados entre os cards) e a descrição no fim, como legenda.
    return `<figure class="di-gal-i" role="listitem"><b class="di-gal-nome">${esc(f.nome)}</b><img class="di-gal-zoom" src="${fotoUrl(f)}" alt="${esc(f.descricao || 'Foto de ' + f.nome)}" loading="lazy" data-act="galzoom" data-id="${f.id}" role="button" tabindex="0" aria-label="Ampliar a foto de ${esc(f.nome)}">
      <div class="di-gal-a"><button type="button" class="di-cur" data-act="galcurtir" data-id="${f.id}" aria-pressed="${f.curti}" aria-label="${f.curti ? 'Descurtir' : 'Curtir'}">${f.curti ? '❤️' : '🤍'} ${f.curtidas}</button>
        ${apagar ? (conf ? `<button type="button" class="btn small danger" data-act="galexcluir" data-id="${f.id}">Excluir?</button>`
          : `<button type="button" class="btn small di-gal-x" data-act="askdel" data-k="gal:${f.id}" aria-label="Excluir foto" title="Excluir foto">🗑️</button>`) : ''}</div>
      ${f.descricao ? `<figcaption>${esc(f.descricao)}</figcaption>` : ''}</figure>`;
  }).join('')}</div>` : '<p class="muted" style="margin:0">Nenhuma foto nesta semana ainda.</p>';
  if (podeSubir && g.foto) {
    h += `<div class="di-gal-novo"><img class="di-gal-prev" src="data:image/jpeg;base64,${g.foto}" alt="Foto escolhida">
        <p class="di-gal-aviso">👀 Esta foto e a descrição ficam visíveis para a corrente e os alunos.</p>
        <label class="field">Descrição<input type="text" maxlength="200" data-galeria="desc" placeholder="Opcional" value="${esc(g.desc)}"></label>
        <div class="di-gal-bt"><button type="button" class="btn primary" data-act="galenviar" ${g.enviando ? 'disabled' : ''}>${g.enviando ? 'Enviando…' : 'Confirmar'}</button>
          <button type="button" class="btn" data-act="galcancelar" ${g.enviando ? 'disabled' : ''}>Cancelar</button></div></div>`;
  }
  return h + '</div>' + telaFoto(L);
}

// Foto em tela cheia (mesmo visual da aba Compras); tocar em qualquer lugar ou no ✕ fecha.
function telaFoto(L) {
  const f = ui.zoom && L.find((x) => String(x.id) === ui.zoom);
  if (!f) return '';
  return `<div class="ft-luz" role="dialog" aria-modal="true" aria-label="Foto de ${esc(f.nome)}" data-act="galzoomfechar">
    <div class="ft-luz-topo"><span class="ft-luz-tit">${esc(f.nome)}</span><button type="button" class="btn small" data-act="galzoomfechar" aria-label="Fechar">✕</button></div>
    <div class="ft-luz-img"><img src="${fotoUrl(f)}" alt="${esc(f.descricao || 'Foto de ' + f.nome)}"></div>
    <div class="ft-luz-rodape"><span>${esc(f.descricao || '')}</span></div></div>`;
}

export function digitarGaleria(t) { if (t.dataset.galeria === 'desc') ui.novo.desc = t.value; }

// A foto é reduzida no aparelho (maior lado 1280 px, JPEG até ~600 KB).
async function escolherFoto(arquivo) {
  try {
    const { abrirImagem, reduzirJpeg, base64 } = await import('../foto.js');
    let blob;
    try { ({ blob } = await reduzirJpeg(await abrirImagem(arquivo), { lado: 1280, max: 600 * 1024, passo: 0.12 })); } catch (e) {
      toast(e.message === 'foto grande demais' ? 'Foto grande demais.' : 'Não foi possível abrir essa foto.');
      return;
    }
    ui.novo.foto = await base64(blob);
    avisar();
  } catch { toast('Não foi possível abrir essa foto.'); }
}

export const cliquesGaleria = {
  galzoom(el) { ui.zoom = el.dataset.id; avisar(); },
  galzoomfechar() { ui.zoom = null; avisar(); },
  galcurtir(el) { acaoGaleria('fotoCurtir', { id: el.dataset.id }); },
  async galexcluir(el) { if (await acaoGaleria('fotoExcluir', { id: el.dataset.id })) toast('Foto excluída.'); },
  galcancelar() { ui.novo = { foto: null, desc: '', enviando: false }; avisar(); },
  async galenviar() {
    const g = ui.novo;
    if (!g.foto || g.enviando) return;
    g.enviando = true;
    avisar();
    const ok = await acaoGaleria('fotoEnviar', { foto: g.foto, descricao: g.desc });
    ui.novo = ok ? { foto: null, desc: '', enviando: false } : { ...g, enviando: false };
    if (ok) toast('Foto na galeria. 📸');
    avisar();
  },
};
export const mudancasGaleria = {
  galfoto(t) { const f = t.files?.[0]; t.value = ''; if (f) escolherFoto(f); },
};
