// Segredos das integrações (token da Meta, App Secret…) guardados no banco, cifrados com AES-256-GCM (node:crypto).
// A chave fica só na variável SEGREDOS_CHAVE da Vercel (32 letras ou mais): quem tiver só o banco ou um backup não lê
// os segredos. O dado autenticado é '<casa>:<tipo>', então o segredo de uma casa não abre na linha de outra.
// Trocar a SEGREDOS_CHAVE torna ilegíveis os segredos guardados: é só digitá-los de novo no Admin root.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { HttpError } from './http.js';

export const segredosConfigurado = () => (process.env.SEGREDOS_CHAVE || '').length >= 32;

function chave() {
  if (!segredosConfigurado()) throw new HttpError(503, 'Falta a variável SEGREDOS_CHAVE (32 letras ou mais) na Vercel.');
  return createHash('sha256').update(process.env.SEGREDOS_CHAVE).digest();
}

// objeto → 'v1.<iv>.<tag>.<cifrado>' (base64url).
export function cifrarSegredos(obj, aad) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', chave(), iv);
  c.setAAD(Buffer.from(aad));
  const dados = Buffer.concat([c.update(JSON.stringify(obj || {}), 'utf8'), c.final()]);
  return ['v1', ...[iv, c.getAuthTag(), dados].map((b) => b.toString('base64url'))].join('.');
}

// '' → {}. Chave trocada ou linha adulterada: erro (não devolve nada pela metade).
export function decifrarSegredos(texto, aad) {
  if (!texto) return {};
  const [v, iv, tag, dados] = String(texto).split('.');
  if (v !== 'v1' || !iv || !tag || !dados) throw new HttpError(500, 'Segredo guardado em formato desconhecido.');
  try {
    const d = createDecipheriv('aes-256-gcm', chave(), Buffer.from(iv, 'base64url'));
    d.setAAD(Buffer.from(aad));
    d.setAuthTag(Buffer.from(tag, 'base64url'));
    return JSON.parse(Buffer.concat([d.update(Buffer.from(dados, 'base64url')), d.final()]).toString('utf8'));
  } catch {
    throw new HttpError(500, 'Não foi possível ler os segredos guardados (a SEGREDOS_CHAVE mudou?). Digite-os de novo.');
  }
}
