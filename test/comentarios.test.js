import test from 'node:test';
import assert from 'node:assert/strict';
import { tirarComentariosJs as js, tirarComentariosCss as css } from '../scripts/comentarios.js';

test('JS: tira comentários e mantém as linhas', () => {
  assert.equal(js('// a\nx = 1; // b\n/* c\nd */\ny = /* e */ 2;\n'), '\nx = 1;\n\n\ny =   2;\n');
  assert.equal(js('return /* a\n */ 1'), 'return\n 1');
});

test('JS: não mexe no que só parece comentário', () => {
  for (const s of [
    "u = 'http://x'; v = \"/* y */\";", 'h = `// a ${b ? `http://${c}/*` : "//"} /* d */`;',
    'r = /\\/\\/|[/*"\'`]/g;', "a = b / c / d; e = '//';", 'x.replace(/"/g, "//")', "k = (a + b) / 2; s = 'it\\'s //';",
    'f = () => /["`]/.test(s);', 'o = `${{ a: { b: 1 } }.a} // fica`;',
  ]) assert.equal(js(s), s);
});

test('JS: na dúvida, lança erro em vez de arriscar', () => {
  for (const s of ['a = `x', "a = 'x\n'", '/* x', 'if (a) /"/.test(b)', 'a }', '{']) assert.throws(() => js(s));
});

test('CSS: tira comentários, poupa textos e url()', () => {
  assert.equal(css('/* a */\n.b{c:d} /* e */\n'), '\n.b{c:d}\n');
  for (const s of ['.a::before{content:"/* x */"}', ".b{background:url(data:image/svg+xml,/*x*/)}"]) assert.equal(css(s), s);
});
