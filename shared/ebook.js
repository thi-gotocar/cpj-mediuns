// PDFs à venda na aba Compras (antes, só o e-book "A Linha da Esquerda na Umbanda"; regras em docs/regras/compras.md, seção PDFs).
// Título, descrição e valor de cada PDF ficam no banco (o root cadastra); o servidor cobra o valor de lá, nunca do navegador.

// O PDF guardado no banco vai em pedaços (o pedido à Vercel tem limite de 4,5 MB e o base64 cresce um terço).
export const EBOOK_PARTE = 700 * 1024;     // bytes por pedaço no upload
export const EBOOK_MAX = 4 * 1024 * 1024;  // tamanho máximo do PDF (a resposta do download também tem o limite de 4,5 MB)
export const PDF_TITULO_MAX = 120;
export const PDF_DESCRICAO_MAX = 1000;
export const PDF_VALOR_MAX = 10000;
export const PDF_CAPA_MAX = 200000;        // base64 da capa (o celular reduz antes de enviar)

export const emailValidoEbook = (s) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(s || '').trim());

// Nome do arquivo baixado: o título e o nome da casa, sem caracteres que o sistema de arquivos recusa.
const limpo = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w .,()-]+/g, '').trim().slice(0, 100);
export const arquivoPdf = (titulo, casa) => [limpo(titulo) || 'PDF', limpo(casa)].filter(Boolean).join(' - ') + '.pdf';

// Texto da marca d'água: nome e e-mail na diagonal; no rodapé, também o número da compra e a data.
export function textosMarca({ nome, email, id, data }) {
  const curto = String(id || '').replace(/-/g, '').slice(0, 8).toUpperCase();
  return {
    marca: `${nome} · ${email}`,
    rodape: `Licenciado para ${nome} (${email}) · compra ${curto} · ${data} · Uso pessoal: proibido copiar ou compartilhar`,
  };
}
