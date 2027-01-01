// Relatório dos treinos em imagem (sub-aba Treinos; só da própria pessoa), com o mesmo gerador do resumo da gira. As contas
// ficam em shared/treino.js (relatorioTreinos).
//   telaRelatorio() → { card, soltar, cliques }; soltar(): a imagem pronta deixa de valer (algo foi gravado).

import { estado, avisar } from '../estado.js';
import { esc, toast, hoje, dShort, baixar, compartilharImagem, podeCompartilharImagem } from '../util.js';
import { relatorioTreinos, textoMudanca } from '/shared/treino.js';
import { maisDias } from './diarioComum.js';
import { bloco } from './treinosBloco.js';

const PERIODOS = [30, 90];
const MAX_LINHAS = 15;   // por grupo
const COR = { azul: '#2c4ea3', verde: '#24785a', ouro: '#a8771c' };

export function telaRelatorio() {
  // n: período em dias; versao: muda a cada gravação, para não mostrar uma imagem que já nasceu velha.
  const re = { n: PERIODOS[0], rel: null, gerando: false, versao: 0 };
  const dias = () => estado.diario?.dias || [];
  const desde = (n = re.n) => maisDias(hoje(), 1 - n);
  const conta = (n) => relatorioTreinos(dias(), desde(n), hoje());
  // Só se há treino no período, sem as contas do relatório: o bloco fechado passa por aqui a cada toque na aba.
  const tem = (n) => { const de = desde(n), hj = hoje(); return dias().some((x) => x.data >= de && x.data <= hj && x.dados.treinos?.some((t) => t.ex.length)); };

  function soltar() {
    re.versao++;
    if (re.rel) URL.revokeObjectURL(re.rel.url);
    re.rel = null;
  }

  const cortar = (L) => (L.length > MAX_LINHAS ? [...L.slice(0, MAX_LINHAS), `e mais ${L.length - MAX_LINHAS}`] : L);
  function dados() {
    const R = conta(re.n);
    const linha = (e) => `${e.n}: ${e.pontos[0].texto} → ${e.pontos.at(-1).texto}${textoMudanca(e) ? ` (${textoMudanca(e)})` : ''}`;
    const cartoes = [{ titulo: 'Resumo', direita: `${re.n} dias`, cor: COR.azul,
      quadros: [['Dias de treino', R.dias, COR.azul], ['Exercícios feitos', R.exercicios, COR.verde], ...(R.media ? [['Minutos em média', R.media, COR.ouro]] : [])],
      grupos: [{ titulo: 'Treinos feitos', cor: COR.azul, linhas: R.treinos.map((t) => `${t.t}: ${t.n} ${t.n === 1 ? 'vez' : 'vezes'}`) }] }];
    if (R.subiu.length || R.igual.length || R.desceu.length) {
      cartoes.push({ titulo: 'Evolução', direita: `${re.n} dias`, cor: COR.verde, nota: 'Do primeiro ao último registro do período.', grupos: [
        { titulo: 'Aumentou', cor: COR.verde, linhas: cortar(R.subiu.map(linha)) },
        { titulo: 'Igual', cor: COR.azul, linhas: cortar(R.igual.map(linha)) },
        { titulo: 'Diminuiu', cor: COR.ouro, linhas: cortar(R.desceu.map(linha)) }] });
    }
    if (R.recordes.length) {
      cartoes.push({ titulo: 'Recordes de carga', direita: `${re.n} dias`, cor: COR.ouro, estrela: true,
        grupos: [{ titulo: 'Acima de tudo o que veio antes', cor: COR.ouro, linhas: cortar(R.recordes.map((r) => `${r.n}: ${r.texto}`)) }] });
    }
    return { rotulo: 'RELATÓRIO DE TREINOS', titulo: estado.me?.nome || 'Meus treinos',
      subtitulo: `${dShort(desde())} a ${dShort(hoje())} · anotado pela própria pessoa`, cartoes };
  }

  async function gerar() {
    if (re.gerando) return;
    re.gerando = true;
    avisar();
    try {
      const { gerarImagemResumo } = await import('../imagemResumo.js');
      const { versao } = re;
      const blob = await gerarImagemResumo(dados());
      if (versao === re.versao) re.rel = { blob, url: URL.createObjectURL(blob), nome: `treinos-${hoje()}.png` };
    } catch (e) { toast(e.message); }
    re.gerando = false;
    avisar();
  }

  function card() {
    if (!tem(PERIODOS.at(-1))) return '';
    const vazio = !tem(re.n);
    const corpo = re.rel ? `<img class="di-gl-rel" src="${re.rel.url}" alt="Relatório dos treinos dos últimos ${re.n} dias">
      <div class="di-gl-bts">${podeCompartilharImagem(re.rel.blob, re.rel.nome) ? '<button type="button" class="btn primary small" data-act="tnrelenviar">Compartilhar</button>' : ''}
        <button type="button" class="btn small" data-act="tnrelbaixar">Salvar imagem</button></div>`
      : vazio ? '<p class="muted di-ac-vazio">Nenhum treino nesse período.</p>'
        : `<button type="button" class="btn primary di-mais" data-act="tnrel" ${re.gerando ? 'disabled' : ''}>${re.gerando ? 'Gerando…' : 'Gerar relatório em imagem'}</button>`;
    return bloco('relatorio', '📄 Relatório', 'Imagem para guardar ou mostrar', () => `<p class="muted di-ac-nota">Uma imagem com os seus treinos e a evolução, para guardar ou mostrar a quem você quiser.</p>
      <div class="di-chips">${PERIODOS.map((n) => `<button type="button" class="di-chip" data-act="tnreln" data-v="${n}" aria-pressed="${re.n === n}" ${re.gerando ? 'disabled' : ''}>${n} dias</button>`).join('')}</div>${corpo}`);
  }

  const cliques = {
    tnreln(el) { re.n = Number(el.dataset.v); soltar(); avisar(); },
    tnrel() { gerar(); },
    async tnrelenviar() { if (re.rel && !(await compartilharImagem(re.rel.blob, re.rel.nome, 'Relatório dos treinos'))) toast('Não deu para compartilhar daqui. Use Salvar imagem.'); },
    tnrelbaixar() { if (re.rel) baixar(re.rel.blob, re.rel.nome); },
  };
  return { card, soltar, cliques, dados };
}
