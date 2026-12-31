// Fotos do dia de um desafio, para a pessoa e o root. A lista vem sem imagens, ao abrir; cada imagem só é baixada quando alguém toca no nome.

import { avisar, fotosDesafio } from '../estado.js';
import { esc, toast, hoje, dDM } from '../util.js';
import { FOTO_DIAS, FOTO_MAX, textoJoinhas } from '/shared/treinoDisputa.js';

// A foto vale com as joinhas dos outros participantes; as que valeram aparecem no placar.
// id: desafio aberto; lista: null enquanto carrega; foto: a que está na tela ({ id, b64 }); tirar: pedindo a confirmação de excluir.
const fo = { id: null, lista: null, precisa: 3, foto: null, tirar: false, ocupado: false };
export function fechar() { Object.assign(fo, { id: null, lista: null, foto: null, tirar: false }); }

const entra = (r, foto = null) => Object.assign(fo, { lista: r.fotos, precisa: r.precisa, foto, tirar: false });
function aFoto(D) {
  const x = fo.foto && fo.lista.find((y) => y.id === fo.foto.id);
  if (!x) return '';
  const pode = x.eu || fo.root;
  return `<figure class="tn-ds-f"><img src="data:image/jpeg;base64,${esc(fo.foto.b64)}" alt="Foto de ${esc(x.nome)}, ${dDM(x.data)}"><figcaption class="muted">${esc(x.nome)} · ${dDM(x.data)}</figcaption></figure>
    <p class="di-ac-nota">${textoJoinhas(x, fo.precisa)}</p>
    ${D.participo && !x.eu ? `<button type="button" class="btn small di-mais" data-act="tndsjoinha" data-v="${x.dei ? '' : '1'}" aria-pressed="${x.dei}">${x.dei ? '👍 Você deu joinha · Tirar' : '👍 Dar joinha'}</button>` : ''}
    ${!pode ? '' : fo.tirar ? '<div class="di-gl-bts"><button type="button" class="btn danger" data-act="tndsftirar" data-v="sim">Excluir a foto</button><button type="button" class="btn" data-act="tndsftirar" data-v="">Voltar</button></div>' : '<button type="button" class="btn link small di-gl-parar" data-act="tndsftirar" data-v="pedir">Excluir esta foto</button>'}`;
}
export function bloco(D, root) {
  const ab = fo.id === D.id, h = hoje();
  const botao = `<button type="button" class="btn small di-mais" data-act="tndsfotos" data-id="${D.id}" aria-expanded="${ab}">📷 Fotos do dia ${ab ? '▴' : '▾'}</button>`;
  if (!ab) return botao;
  if (!fo.lista) return `${botao}<p class="muted di-ac-nota">Carregando…</p>`;
  fo.root = root;
  const vivas = fo.lista.filter((x) => x.tem), minha = vivas.some((x) => x.eu && x.data === h);
  const enviar = D.participo && h >= D.ini && h <= D.fim ? `<label class="btn ${minha ? '' : 'primary'} tn-ds-env">${fo.ocupado ? 'Enviando…' : minha ? 'Trocar a foto de hoje' : 'Enviar a foto de hoje'}<input type="file" accept="image/*" data-act="tndsfenviar" data-id="${D.id}" ${fo.ocupado ? 'disabled' : ''}></label>
    <p class="muted di-ac-nota">Só os participantes e a administração veem. Vale com ${fo.precisa === 1 ? '1 joinha' : `${fo.precisa} joinhas`} de outros participantes, em até ${FOTO_DIAS} dias; depois a imagem é apagada.${minha ? ' Trocar a foto zera as joinhas.' : ''}</p>` : '';
  const dias = [...new Set(vivas.map((x) => x.data))].map((d) => `<p class="di-rot">${d === h ? 'Hoje' : dDM(d)}</p><div class="di-chips">${vivas.filter((x) => x.data === d).map((x) => `<button type="button" class="di-chip" data-act="tndsfver" data-v="${x.id}" aria-pressed="${fo.foto?.id === x.id}">${esc(x.nome)} ${x.vale ? '✅' : `👍 ${x.joinhas}`}</button>`).join('')}</div>${fo.foto && vivas.some((x) => x.data === d && x.id === fo.foto.id) ? aFoto(D) : ''}`).join('');
  return `${botao}${enviar}${dias || '<p class="muted di-ac-nota">Nenhuma foto nos últimos dias.</p>'}`;
}

export const cliques = {
  async tndsfotos(el) {
    const { id } = el.dataset, abrir = fo.id !== id;
    fechar();
    if (!abrir) { avisar(); return; }
    fo.id = id; avisar();
    const r = await fotosDesafio('desafioFotos', { id });
    if (fo.id !== id) return;
    if (r) entra(r); else fechar();
    avisar();
  },
  async tndsfver(el) {
    const { v } = el.dataset, desafio = fo.id;
    fo.tirar = false;
    if (fo.foto?.id === v) { fo.foto = null; avisar(); return; }
    const r = await fotosDesafio('desafioFoto', { id: v });
    if (r && fo.id === desafio) { fo.foto = { id: v, b64: r.foto }; avisar(); }
  },
  async tndsftirar(el) {
    if (el.dataset.v !== 'sim') { fo.tirar = !!el.dataset.v; avisar(); return; }
    if (fo.ocupado || !fo.foto) return;
    fo.ocupado = true;
    const r = await fotosDesafio('desafioFotoExcluir', { id: fo.foto.id });
    fo.ocupado = false;
    if (r) { entra(r); toast('Foto excluída.'); }
    avisar();
  },
  async tndsjoinha(el) {
    if (fo.ocupado || !fo.foto) return;
    const { id, foto } = fo;
    fo.ocupado = true;
    const r = await fotosDesafio('desafioJoinha', { id: foto.id, dar: !!el.dataset.v });
    fo.ocupado = false;
    if (r && fo.id === id) entra(r, foto);
    avisar();
  },
};
export const mudancas = {
  async tndsfenviar(el) {
    const arquivo = el.files?.[0], { id } = el.dataset;
    el.value = '';
    if (!arquivo || fo.ocupado) return;
    fo.ocupado = true; avisar();
    try {
      const { abrirImagem, reduzirJpeg, base64 } = await import('../foto.js');
      let blob;
      try { ({ blob } = await reduzirJpeg(await abrirImagem(arquivo), { lado: 720, max: FOTO_MAX * 0.75, passo: 0.12 })); } catch { toast('Não consegui abrir essa imagem.'); return; }
      const r = await fotosDesafio('desafioFotoEnviar', { id, foto: await base64(blob) });
      if (r && fo.id === id) { entra(r); toast('Foto de hoje enviada.'); }
    } finally { fo.ocupado = false; avisar(); }
  },
};
