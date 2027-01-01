// Seu corpo (sub-aba Treinos): peso e medidas do dia aberto e a evolução de cada um. O peso é o mesmo do Histórico do Diário (dados.peso).
// Só registra: sem meta, sem IMC e sem dizer se a mudança é boa ou ruim.
//   telaCorpo({ dia, rasc, dadosDe, gravar, limpar }) → { card, fechar, salvar, cliques }

import { estado, avisar } from '../estado.js';
import { esc, toast, hoje, dDM } from '../util.js';
import { CORPO, lerCorpo, evolucaoCorpo, textoMudanca } from '/shared/treino.js';
import { graficoLinha, dataCurta } from './treinosGrafico.js';
import { bloco } from './treinosBloco.js';

const num = (n) => String(n).replace('.', ',');

export function telaCorpo({ dia, rasc, dadosDe, gravar, limpar }) {
  // form: digitando; aberto: medida com o gráfico aberto.
  const co = { form: false, aberto: null };
  const doDia = (k) => (k === 'peso' ? dadosDe(dia()).peso : dadosDe(dia()).medidas?.[k]);
  function fechar() { co.form = false; co.aberto = null; limpar(); }

  function linha(e) {
    const aberto = co.aberto === e.k, data = dataCurta(e.pontos);
    return `<li><button type="button" class="sd-lin" data-act="tncoabrir" data-v="${e.k}" aria-expanded="${aberto}"><span class="sd-n">${e.n}<small class="muted">em ${data(e.pontos.at(-1).data)}</small></span>
      <span class="sd-v"><b>${num(e.ultima)} ${e.un}</b><br><small class="muted">${textoMudanca(e) || (e.pontos.length > 1 ? 'igual ao início' : 'primeiro registro')}</small></span><span class="sd-ed" aria-hidden="true">${aberto ? '▴' : '▾'}</span></button>${aberto ? `<div class="sd-tr-g">${graficoLinha(e.pontos, e.n, e.un)}
      <p class="muted di-ac-nota">Últimas: ${e.pontos.slice(-4).reverse().map((p) => `${data(p.data)} ${p.texto}`).join(' · ')}.</p></div>` : ''}</li>`;
  }
  function form(E) {
    const campo = ([k, n, un]) => {
      const v = rasc(`tr-co-${k}`) ?? (doDia(k) ? num(doDia(k)) : ''), ult = E.find((e) => e.k === k)?.ultima;
      return `<label class="field">${n} (${un})<input type="text" inputmode="decimal" id="di-tr-co-${k}" data-diario="tr-co-${k}" value="${esc(v)}" maxlength="6" autocomplete="off"${ult ? ` placeholder="Última: ${num(ult)}"` : ''}></label>`;
    };
    return `<form id="f-tn-corpo" class="di-gl-form"><p class="di-rot">${dia() === hoje() ? 'Hoje' : `Dia ${dDM(dia())}`}</p>
      <div class="tn-co">${CORPO.map(campo).join('')}</div>
      <p class="muted di-ac-nota">Preencha só o que quiser; campo vazio não fica guardado neste dia. Meça sempre no mesmo lugar e do mesmo lado.</p>
      <div class="di-gl-bts"><button class="btn primary">Salvar</button><button type="button" class="btn" data-act="tncofechar">Cancelar</button></div></form>`;
  }
  function card() {
    const E = evolucaoCorpo(estado.diario?.dias, hoje()), tem = CORPO.some(([k]) => doDia(k));
    return bloco('corpo', '📏 Seu corpo', 'Peso e medidas', () => `${E.length ? `<p class="muted di-ac-nota">Cada medida comparada com o seu primeiro registro.</p><ul class="sd-l sd-tr-evo">${E.map(linha).join('')}</ul>` : '<p class="muted di-ac-vazio">Anote o peso e, se quiser, as medidas para ver a evolução.</p>'}
      ${co.form ? form(E) : `<button type="button" class="btn small di-mais" data-act="tncoform">${tem ? 'Corrigir' : '＋ Registrar'} ${dia() === hoje() ? 'hoje' : `em ${dDM(dia())}`}</button>`}
      <p class="muted di-ac-nota">Só você vê. O peso é o mesmo do Histórico do Diário. Os dados ficam no banco do app <b>sem criptografia</b>.</p>`, 'di-gl-card');
  }

  async function salvar() {
    const V = {};
    for (const [k, n, un, min, max] of CORPO) {
      const v = lerCorpo(k, document.getElementById(`di-tr-co-${k}`)?.value);
      if (v === null) { toast(`${n} em ${un}, de ${min} a ${max} (ex.: 72,5).`); document.getElementById(`di-tr-co-${k}`)?.focus(); return; }
      if (v) V[k] = v;
    }
    if (!Object.keys(V).length && !CORPO.some(([k]) => doDia(k))) { toast('Preencha pelo menos um campo.'); return; }
    document.activeElement?.blur();
    const { peso, ...medidas } = V;
    const ok = await gravar(dia(), (d) => {
      if (peso) d.peso = peso; else delete d.peso;
      if (Object.keys(medidas).length) d.medidas = medidas; else delete d.medidas;
    });
    if (ok) { co.form = false; limpar(); toast(Object.keys(V).length ? 'Salvo.' : 'Registro do dia tirado.'); avisar(); }
  }

  const cliques = {
    tncoform() { co.form = true; avisar(); },
    tncofechar() { co.form = false; limpar(); avisar(); },
    tncoabrir(el) { co.aberto = co.aberto === el.dataset.v ? null : el.dataset.v; avisar(); },
  };
  return { card, fechar, salvar, cliques };
}
