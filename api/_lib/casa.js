// Identidade da casa (Admin root): nome, sigla, endereço, localização e logo. O que é público (login, página /fila e
// o manifesto do app instalado) sai sem sessão.
import { HttpError, validarId } from './http.js';
import { db } from './db.js';
import { configCasa, dadosCasa, validarCasa } from '../../shared/config.js';

const LOGO_MAX = 600 * 1024;
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export const casaPublica = (c) => { const { nome, sigla, logo } = dadosCasa(c); return { nome, sigla, logo }; };

export async function salvarCasa(b) {
  const { casa, erro } = validarCasa(b.casa);
  if (erro) throw new HttpError(400, erro);
  return configCasa(await db.rpc('casa_salvar', { casa }));
}

export async function salvarLogo(b) {
  const s = typeof b.logo === 'string' ? b.logo : '';
  if (!s || s.length > Math.ceil(LOGO_MAX / 3) * 4) throw new HttpError(400, 'Logo grande demais.');
  const buf = Buffer.from(s, 'base64');
  if (buf.length < 100 || !buf.subarray(0, 8).equals(PNG)) throw new HttpError(400, 'Logo inválida (envie PNG).');
  return configCasa(await db.rpc('casa_logo_salvar', { logo: buf.toString('base64') }));
}

// A imagem, sem sessão. O id é o md5 dela: o conteúdo do endereço nunca muda.
export async function imagemLogo(req, res) {
  const b64 = await db.rpc('casa_logo', { id: validarId(req.query.id, 'Logo') });
  if (!b64) throw new HttpError(404, 'Logo não encontrada.');
  const buf = Buffer.from(b64, 'base64');
  res.statusCode = 200;
  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Content-Length', String(buf.length));
  res.setHeader('Cache-Control', 'public, max-age=31536000, s-maxage=31536000, immutable');
  res.end(buf);
}

export async function rotaCasa(res) {
  const { casa } = await db.rpc('config_casa');
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=3600');
  return casaPublica(casa);
}

// Nome e ícone do app instalado. A casa com a logo que veio com o app usa o manifest.webmanifest (frontend/js/casa.js).
export async function manifesto(res) {
  const { nome, sigla, logo } = dadosCasa((await db.rpc('config_casa')).casa);
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=3600');
  res.end(JSON.stringify({
    name: nome, short_name: sigla || nome, lang: 'pt-BR', start_url: '/', display: 'standalone',
    background_color: '#11151c', theme_color: '#11151c',
    icons: [logo.startsWith('/api/') ? { src: logo, sizes: '512x512', type: 'image/png', purpose: 'any' }
      : { src: '/img/casa.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
  }));
}
