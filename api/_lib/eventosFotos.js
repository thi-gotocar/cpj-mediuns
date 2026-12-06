// Foto do evento (capa do cartão na aba Gira): enviada pelo root, reaproveitada de outro evento ou das Compras, ou um ponto riscado.
import { db } from './db.js';
import { HttpError, validarId } from './http.js';
import { ORIXA_KEYS } from '../../shared/amaci.js';

const FOTO_MAX = 600 * 1024;

// A imagem, sem sessão (a tag <img> não manda o token). O id é o md5 dela: o conteúdo do endereço nunca muda.
export async function fotoEvento(req, res) {
  const b64 = await db.rpc('evento_foto', { id: validarId(req.query.id, 'Foto') });
  if (!b64) throw new HttpError(404, 'Foto não encontrada.');
  const buf = Buffer.from(b64, 'base64');
  res.statusCode = 200;
  res.setHeader('Content-Type', 'image/jpeg');
  res.setHeader('Content-Length', String(buf.length));
  res.setHeader('Cache-Control', 'public, max-age=31536000, s-maxage=31536000, immutable');
  res.end(buf);
}

// O que o cadastro mandou sobre a foto: { fotoNova } | { foto } | {} (não mexe na foto).
export function fotoDoPedido(b) {
  if (b.fotoNova !== undefined) {
    const foto = typeof b.fotoNova === 'string' ? b.fotoNova : '';
    if (!foto || foto.length > Math.ceil(FOTO_MAX / 3) * 4) throw new HttpError(400, 'Foto grande demais.');
    const buf = Buffer.from(foto, 'base64');
    if (buf.length < 100 || buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) throw new HttpError(400, 'Foto inválida (envie JPEG).');
    return { fotoNova: buf.toString('base64') };
  }
  if (b.foto === undefined) return {};
  const ref = String(b.foto);
  if (ref === '') return { foto: '' };
  if (ref.startsWith('o:') && ORIXA_KEYS.includes(ref.slice(2))) return { foto: ref };
  if (/^[fg]:/.test(ref)) return { foto: ref.slice(0, 2) + validarId(ref.slice(2), 'Foto').toLowerCase() };
  throw new HttpError(400, 'Foto inválida.');
}
