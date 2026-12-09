// Tira os comentários de JS e CSS no build. Cautela acima de economia: cada linha continua na mesma posição (os erros
// do navegador apontam a linha certa do fonte) e, na menor dúvida, lança erro (o build publica o arquivo original).

const ANTES_DE_REGEX = new Set(['return', 'typeof', 'case', 'in', 'of', 'delete', 'void', 'throw', 'new', 'else', 'do', 'instanceof', 'await', 'yield', 'default']);
const REGEX = /\/(?![*/])(?:[^\\/[\n\r]|\\[^\n\r]|\[(?:[^\]\\\n\r]|\\[^\n\r])*\])+\/[a-z]*/y;
const TEXTO = /'(?:[^'\\\n\r]|\\[^])*'|"(?:[^"\\\n\r]|\\[^])*"/y;
const PALAVRA = /[\w$\u0080-\uffff]+/y;

const ler = (re, s, i) => { re.lastIndex = i; return re.exec(s)?.[0]; };
const quebras = (s) => s.replace(/[^\r\n]+/g, '');

// Sai sem o comentário e sem os espaços que sobraram antes dele na linha.
function semComentario(saida, comentario, resto) {
  const fimDeLinha = /^[ \t]*(?:\r?\n|$)/.test(resto);
  const q = quebras(comentario);
  return (fimDeLinha || q ? saida.replace(/[ \t]+$/, '') : saida) + (q || (fimDeLinha ? '' : ' '));
}

export function tirarComentariosJs(s) {
  let saida = '', i = 0, anterior = ''; // anterior: último pedaço de código, para saber se "/" abre regex ou divide
  const pilha = []; // '{' comum ou '`' (dentro de ${ } de um texto com crase)
  const falha = (o) => { throw new Error(`${o} na linha ${s.slice(0, i).split('\n').length}`); };
  const pegar = (t, tipo = t) => { saida += t; i += t.length; anterior = tipo; };

  // Corpo do texto com crase: vai até a crase final ou até o próximo ${.
  const crase = (j) => {
    for (; j < s.length; j++) {
      if (s[j] === '\\') j++;
      else if (s[j] === '`') return pegar(s.slice(i, j + 1), 'valor');
      else if (s[j] === '$' && s[j + 1] === '{') { pilha.push('`'); return pegar(s.slice(i, j + 2), '{'); }
    }
    falha('crase sem fim');
  };

  while (i < s.length) {
    const c = s[i], d = s[i + 1];
    if (/\s/.test(c)) { saida += c; i++; continue; }
    if (c === '/' && (d === '/' || d === '*')) {
      let fim;
      if (d === '/') { const m = /[\r\n]/.exec(s.slice(i)); fim = m ? i + m.index : s.length; }
      else { fim = s.indexOf('*/', i + 2) + 2; if (fim === 1) falha('comentário sem fim'); }
      const bruto = s.slice(i, fim);
      saida = semComentario(saida, bruto, s.slice(fim, fim + 200));
      i = fim;
      continue;
    }
    if (c === '"' || c === "'") { pegar(ler(TEXTO, s, i) ?? falha('texto sem fim'), 'valor'); continue; }
    if (c === '`') { crase(i + 1); continue; }
    if (c === '/') {
      const valor = /^(?:valor|[\])}]|\+\+|--)$/.test(anterior) || (/^[\w$\u0080-\uffff]/.test(anterior) && !ANTES_DE_REGEX.has(anterior));
      // Depois de ")" ou "}" só o contexto diz se é regex ou divisão: ")  /" com espaço depois é conta; o resto é dúvida.
      if (valor && /[)}]/.test(anterior) && !/[ \d\w(=]/.test(d)) falha('barra ambígua');
      pegar(valor ? c : ler(REGEX, s, i) ?? falha('regex sem fim'), valor ? c : 'valor');
      continue;
    }
    if (c === '{') pilha.push('{');
    if (c === '}') {
      const abriu = pilha.pop() ?? falha('chave sobrando');
      if (abriu === '`') { crase(i + 1); continue; }
    }
    const p = ler(PALAVRA, s, i);
    // x.return, x.of: depois de ponto é nome de campo, não palavra da linguagem.
    if (p) pegar(p, anterior === '.' ? 'valor' : p);
    else pegar((c === '+' || c === '-') && d === c ? c + d : c);
  }
  if (pilha.length) falha('chave sem fechar');
  return saida;
}

export function tirarComentariosCss(s) {
  let saida = '', i = 0;
  while (i < s.length) {
    if (s.startsWith('/*', i)) {
      const fim = s.indexOf('*/', i + 2) + 2;
      if (fim === 1) throw new Error('comentário sem fim');
      saida = semComentario(saida, s.slice(i, fim), s.slice(fim, fim + 200));
      i = fim;
      continue;
    }
    const t = s[i] === '"' || s[i] === "'" ? ler(TEXTO, s, i) : s.startsWith('url(', i) ? s.slice(i).match(/^url\((?:"[^"]*"|'[^']*'|[^)]*)\)/)?.[0] : s[i];
    if (!t) throw new Error('texto sem fim');
    saida += t;
    i += t.length;
  }
  return saida;
}

// Minifica CSS preservando textos entre aspas, url(...) e espaços dentro de calc().
export function minificarCss(s) {
  let saida = '', i = 0;
  const partes = [];
  while (i < s.length) {
    if (s[i] === '"' || s[i] === "'") {
      const t = ler(TEXTO, s, i);
      if (!t) throw new Error('texto sem fim');
      partes.push({ literal: true, t });
      i += t.length;
    } else if (s.startsWith('url(', i)) {
      const t = s.slice(i).match(/^url\((?:"[^"]*"|'[^']*'|[^)]*)\)/)?.[0];
      if (!t) throw new Error('url sem fim');
      partes.push({ literal: true, t });
      i += t.length;
    } else {
      let j = i;
      while (j < s.length && s[j] !== '"' && s[j] !== "'" && !s.startsWith('url(', j)) j++;
      partes.push({ literal: false, t: s.slice(i, j) });
      i = j;
    }
  }
  for (const p of partes) {
    if (p.literal) { saida += p.t; continue; }
    saida += p.t
      .replace(/\s+/g, ' ')
      .replace(/\s*([{};,>~])\s*/g, '$1')
      .replace(/:\s+/g, ':')
      .replace(/;}/g, '}');
  }
  return saida.trim();
}
