// Imagem PNG dos aniversariantes do dia (aba Geral, bloco Eventos, só o root) para mandar no WhatsApp.
// Sem cabeçalho: fundo claro com confetes e um cartão por pessoa — a foto do perfil (sem foto, um balão), o nome e a mensagem, diferente para cada um.
import { quebrar, retangulo, gerarPng } from './canvas.js';

const C = {
  topo: '#fff0f3', fim: '#fff8e9', nome: '#8a2d55', ink: '#3a2c38', card: '#ffffff', borda: '#f5dbe4', fio: '#c9a9b6',
};
// Uma cor de balão por pessoa (repete depois da última).
const BALOES = ['#ef6f8e', '#f2a93b', '#5aa9e6', '#8e6bd6', '#3dba8c', '#ee8a4f'];
const CONFETE = ['#ef6f8e', '#f2c14e', '#5aa9e6', '#8e6bd6', '#3dba8c'];
const FD = '"Alegreya",Georgia,serif';
const FB = '"Alegreya Sans",system-ui,sans-serif';
const W = 560;
const P = 26;
const CW = W - 2 * P;
const LARGURA_PNG = 1440;

// Balão desenhado (não depende do emoji do aparelho): corpo, brilho, nó e fio ondulado.
function balao(ctx, x, y, cor) {
  ctx.save();
  ctx.strokeStyle = C.fio; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(x, y + 30);
  ctx.bezierCurveTo(x - 5, y + 38, x + 5, y + 44, x, y + 52); ctx.stroke();
  ctx.fillStyle = cor;
  ctx.beginPath(); ctx.ellipse(x, y + 12, 13, 17, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.moveTo(x - 3, y + 31); ctx.lineTo(x + 3, y + 31); ctx.lineTo(x, y + 27); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.55)';
  ctx.beginPath(); ctx.ellipse(x - 5, y + 5, 3, 6, -0.5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
// Confetes espalhados pelo fundo (sempre no mesmo lugar para a mesma altura).
function confetes(ctx, H) {
  let s = 7;
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const n = Math.round(H / 14);
  for (let i = 0; i < n; i++) {
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = CONFETE[i % CONFETE.length];
    ctx.translate(r() * W, r() * H);
    ctx.rotate(r() * Math.PI);
    if (i % 3) ctx.fillRect(-4, -1.5, 8, 3); else { ctx.beginPath(); ctx.arc(0, 0, 2.6, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }
}

// Foto do perfil recortada em círculo, com um anel da cor da pessoa.
const FOTO = 96;
function fotoRedonda(ctx, img, x, y, cor) {
  const r = FOTO / 2, lado = Math.min(img.width, img.height);
  ctx.save();
  ctx.beginPath(); ctx.arc(x + r, y + r, r, 0, Math.PI * 2); ctx.clip();
  ctx.drawImage(img, (img.width - lado) / 2, (img.height - lado) / 2, lado, lado, x, y, FOTO, FOTO);
  ctx.restore();
  ctx.strokeStyle = cor; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(x + r, y + r, r, 0, Math.PI * 2); ctx.stroke();
}
async function abrirFoto(url) {
  if (!url) return null;
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } catch { return null; }
}

// lista: [{ nome, mensagem, img }]. Em cima, a foto (ou o balão) com o nome ao lado; embaixo, a mensagem na largura toda.
function desenhar(ctx, lista, pintar) {
  const fonte = (w, s, f, it = '') => { ctx.font = `${it}${w} ${s}px ${f || FB}`; };
  let y = P;
  const X = P + 22;
  const TW = CW - 44;
  lista.forEach(({ nome, mensagem, img }, k) => {
    const cor = BALOES[k % BALOES.length];
    const NX = X + (img ? FOTO + 18 : 44);
    fonte(700, 32, FD);
    const nomeL = quebrar(ctx, nome, P + CW - 20 - NX);
    fonte(400, 19, FB, 'italic ');
    const msgL = quebrar(ctx, mensagem, TW);
    const topoH = Math.max(img ? FOTO : 56, nomeL.length * 36);
    const h = 20 + topoH + 14 + msgL.length * 26 + 18;
    if (pintar) {
      ctx.save();
      ctx.shadowColor = 'rgba(138,45,85,.13)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 5;
      ctx.fillStyle = C.card; retangulo(ctx, P, y, CW, h, 18); ctx.fill();
      ctx.restore();
      ctx.strokeStyle = C.borda; ctx.lineWidth = 1; retangulo(ctx, P, y, CW, h, 18); ctx.stroke();
      if (img) fotoRedonda(ctx, img, X, y + 20, cor); else balao(ctx, X + 14, y + 22, cor);
      fonte(700, 32, FD); ctx.fillStyle = C.nome;
      nomeL.forEach((l, i) => ctx.fillText(l, NX, y + 20 + (topoH - nomeL.length * 36) / 2 + i * 36));
      fonte(400, 19, FB, 'italic '); ctx.fillStyle = C.ink;
      msgL.forEach((l, i) => ctx.fillText(l, X, y + 20 + topoH + 14 + i * 26));
    }
    y += h + 14;
  });
  return y - 14 + P;
}

// lista: [{ nome, mensagem, foto }] (foto: data URL ou vazio)
export async function gerarImagemAniversario(lista) {
  const comFoto = await Promise.all(lista.map(async (p) => ({ ...p, img: await abrirFoto(p.foto) })));
  return gerarPng({
    largura: W, escala: LARGURA_PNG / W,
    fontes: ['700 32px Alegreya', 'italic 400 19px "Alegreya Sans"'],
    fundo: (ctx, H) => {
      const fundo = ctx.createLinearGradient(0, 0, 0, H);
      fundo.addColorStop(0, C.topo);
      fundo.addColorStop(1, C.fim);
      ctx.fillStyle = fundo;
      ctx.fillRect(0, 0, W, H + 2);   // +2: cobre a última linha de pixels (arredondamento da escala)
      confetes(ctx, H);
    },
    desenho: (ctx, pintar) => desenhar(ctx, comFoto, pintar),
  });
}
