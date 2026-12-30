// Corrida e caminhada (sub-aba Treinos): registra distância e tempo no dia aberto e mostra os totais, as últimas semanas e os recordes.
// As contas ficam em shared/corrida.js. Só a própria pessoa vê; sem meta e sem comparar com os outros.
//   telaCorrida({ dia, rasc, dadosDe, gravar, limpar }) → { card, fechar, salvar, digitando, cliques }

import { estado, avisar } from '../estado.js';
import { esc, toast, hoje, dDM } from '../util.js';
import { TIPOS_CORRIDA, MAX_CORRIDAS_DIA, lerCorrida, textoKm, textoTempo, textoRitmo, resumoCorridas, recordesBatidos, atividadeAuto, temExercicio, passarAuto } from '/shared/corrida.js';

const CAMPOS = ['km', 'h', 'min', 'seg'];
const NOMES = { corrida: ['corrida', 'corridas'], caminhada: ['caminhada', 'caminhadas'] };
const vezes = (tp, n) => `${n} ${NOMES[tp][n === 1 ? 0 : 1]}`;

export function telaCorrida({ dia, rasc, dadosDe, gravar, limpar }) {
  // tp: tipo na tela (null: o do último registro); form: null ou { i: posição no dia (-1 = novo), tp }; tirar: pedindo a confirmação.
  const cr = { tp: null, form: null, tirar: false };
  const dias = () => estado.diario?.dias || [];
  const doDia = () => dadosDe(dia()).corridas || [];
  const ultimoTipo = () => dias().filter((x) => x.dados.corridas?.length && x.data <= hoje()).at(-1)?.dados.corridas.at(-1).tp || 'corrida';
  const tipo = () => cr.tp || ultimoTipo();
  function soltar() { cr.form = null; cr.tirar = false; limpar(); }
  function fechar() { soltar(); cr.tp = null; }

  const chips = (act, sel) => `<div class="di-chips">${TIPOS_CORRIDA.map(([k, n, ic]) => `<button type="button" class="di-chip" data-act="${act}" data-v="${k}" aria-pressed="${k === sel}">${ic} ${n}</button>`).join('')}</div>`;

  function inicial(k) {
    const x = doDia()[cr.form.i];
    if (!x) return '';
    const v = { km: String(x.m / 1000).replace('.', ','), h: Math.floor(x.s / 3600), min: Math.floor(x.s / 60) % 60, seg: x.s % 60 }[k];
    return v || '';
  }
  const digitado = (k) => document.getElementById(`di-tr-cr-${k}`)?.value;
  const lido = (de) => lerCorrida(Object.fromEntries(CAMPOS.map((k) => [k, de(k)])));
  const textoVivo = (L) => (L.erro ? 'O ritmo aparece aqui.' : `Ritmo: ${textoRitmo(L.m, L.s)}`);
  // Sem redesenhar: o ritmo muda enquanto a pessoa digita.
  function digitando() { const el = document.getElementById('tn-cr-ritmo'); if (el) el.textContent = textoVivo(lido(digitado)); }

  function form() {
    const val = (k) => rasc(`tr-cr-${k}`) ?? inicial(k);
    const campo = (k, rot, max, ex, modo = 'numeric') => `<label class="field">${rot}<input type="text" inputmode="${modo}" id="di-tr-cr-${k}" data-diario="tr-cr-${k}" value="${esc(val(k))}" maxlength="${max}" placeholder="${ex}" autocomplete="off"></label>`;
    const novo = cr.form.i < 0;
    return `<form id="f-tn-corrida" class="di-gl-form tn-cr-form"><p class="di-rot">${novo ? 'Registrar' : 'Corrigir'} ${dia() === hoje() ? 'hoje' : `em ${dDM(dia())}`}</p>
      ${chips('tncrform', cr.form.tp)}
      ${campo('km', 'Distância (km)', 6, 'Ex.: 5,2', 'decimal')}
      <div class="ta-pl">${campo('h', 'Horas', 2, '0')}${campo('min', 'Minutos', 3, '30')}${campo('seg', 'Segundos', 2, '0')}</div>
      <p class="muted di-ac-nota" id="tn-cr-ritmo" role="status">${textoVivo(lido(val))}</p>
      <div class="di-gl-bts"><button class="btn primary">Salvar</button><button type="button" class="btn" data-act="tncrfechar">Cancelar</button></div>
      ${novo ? '' : cr.tirar ? `<p class="di-aviso">Excluir este registro?</p><div class="di-gl-bts"><button type="button" class="btn danger" data-act="tncrtirar" data-v="sim">Excluir</button><button type="button" class="btn" data-act="tncrtirar" data-v="nao">Voltar</button></div>`
    : '<button type="button" class="btn link small di-gl-parar" data-act="tncrtirar" data-v="pedir">Excluir registro</button>'}</form>`;
  }

  function comparar({ semana, anterior }) {
    if (!anterior.m) return '';
    const dif = semana.m - anterior.m;
    if (dif > 0) return `<p class="tn-cr-cmp sobe">▲ ${textoKm(dif)} a mais que na semana passada</p>`;
    return `<p class="tn-cr-cmp">${dif ? `Faltam ${textoKm(-dif)} para igualar a semana passada (${textoKm(anterior.m)})` : 'Igual à semana passada'}</p>`;
  }
  function barras(S) {
    const maior = Math.max(...S.map((x) => x.m));
    if (S.filter((x) => x.m).length < 2) return '';
    return `<div><p class="di-rot">Últimas ${S.length} semanas <span class="muted">(km)</span></p><ol class="tn-cr-bars">${S.map((x, i) => `<li class="${i === S.length - 1 ? 'atual' : ''}" aria-label="Semana de ${dDM(x.ini)}: ${textoKm(x.m)}, ${textoTempo(x.s)}">
      <b>${x.m ? (x.m / 1000).toLocaleString('pt-BR', { maximumFractionDigits: x.m < 100000 ? 1 : 0 }) : ''}</b><i style="height:${x.m ? Math.max(4, Math.round(x.m / maior * 72)) : 2}px"></i><small>${dDM(x.ini)}</small></li>`).join('')}</ol></div>`;
  }
  // O total da semana, o botão e o dia vêm antes: registrar é o que se faz toda vez.
  function numeros(tp) {
    const R = resumoCorridas(dias(), tp, hoje());
    if (!R.total) return `<p class="muted di-ac-vazio">Anote a primeira ${NOMES[tp][0]}: a distância e o tempo. O app soma a semana, o mês e o ano para você.</p>${registrar(tp)}${lista()}`;
    const quadro = (r, x) => `<div class="di-gl-q"><small>${r}</small><b>${textoKm(x.m)}</b><span>${textoTempo(x.s)} · ${vezes(tp, x.n)}</span></div>`;
    const recorde = (r, x, t) => (x ? `<li><span class="sd-n">🏅 ${r}<small class="muted">em ${dDM(x.data)}/${x.data.slice(2, 4)}</small></span><b class="sd-v">${t}</b></li>` : '');
    return `<div class="tn-cr-sem"><small>Esta semana</small><b>${textoKm(R.semana.m)}</b><span>${R.semana.n ? `${textoTempo(R.semana.s)} · ${vezes(tp, R.semana.n)}` : 'A semana está começando para você.'}</span>${comparar(R)}
        ${R.seguidas > 1 ? `<p class="tn-cr-seg">🔥 ${R.seguidas} semanas seguidas</p>` : ''}</div>
      ${registrar(tp)}${lista()}
      <div class="di-gl-qs dois">${quadro('Este mês', R.mes)}${quadro('Este ano', R.ano)}</div>
      ${barras(R.semanas)}
      ${R.total > 1 ? `<ul class="sd-l tn-cr-rec">${recorde('Maior distância', R.longe, textoKm(R.longe.m))}${R.rapido ? recorde('Melhor ritmo', R.rapido, textoRitmo(R.rapido.m, R.rapido.s)) : ''}</ul>` : ''}`;
  }
  function lista() {
    const L = doDia();
    if (!L.length) return '';
    return `<div><p class="di-rot">${dia() === hoje() ? 'Hoje' : `Dia ${dDM(dia())}`}</p><ul class="sd-l">${L.map((x, i) => `<li><button type="button" class="sd-lin" data-act="tncreditar" data-i="${i}"><span class="sd-n">${TIPOS_CORRIDA.find(([k]) => k === x.tp)[2]} ${textoKm(x.m)} em ${textoTempo(x.s)}<small class="muted">${textoRitmo(x.m, x.s)}</small></span><span class="sd-ed">Corrigir</span></button></li>`).join('')}</ul></div>`;
  }
  const registrar = (tp) => (doDia().length < MAX_CORRIDAS_DIA ? `<button type="button" class="btn primary tn-cr-novo" data-act="tncrnovo">＋ Registrar ${NOMES[tp][0]}${dia() === hoje() ? '' : ` em ${dDM(dia())}`}</button>` : '');
  function card() {
    const tp = tipo();
    return `<div class="card di-gl di-gl-card"><h2>🏃 Corrida e caminhada</h2>
      ${cr.form ? form() : `${chips('tncrtipo', tp)}
      ${numeros(tp)}`}</div>`;
  }

  async function salvar() {
    if (!cr.form) return;
    const L = lido(digitado), { i, tp } = cr.form;
    if (L.erro) { toast(L.erro); document.getElementById(`di-tr-cr-${L.campo}`)?.focus(); return; }
    const data = dia(), novo = { tp, m: L.m, s: L.s };
    const bateu = i < 0 ? recordesBatidos(dias(), novo) : [];
    document.activeElement?.blur();
    const ok = await gravar(data, (d) => {
      const C = d.corridas || [];
      if (i < 0) {
        if (!d.habitos?.atividade && !temExercicio(d)) { d.habitos = { ...(d.habitos || {}), atividade: true }; novo.auto = true; }
        C.push(novo);
      } else C[i] = { ...C[i], ...novo };
      d.corridas = C;
    });
    if (!ok) return;
    soltar();
    cr.tp = tp;
    toast(bateu.length ? `🏅 Novo recorde: ${bateu.map((b) => (b === 'ritmo' ? `melhor ritmo, ${textoRitmo(L.m, L.s)}` : `maior distância, ${textoKm(L.m)}`)).join(' e ')}!` : i < 0 ? `${textoKm(L.m)} registrados. Boa!` : 'Corrigido.');
    avisar();
  }

  const cliques = {
    tncrtipo(el) { cr.tp = el.dataset.v; avisar(); },
    tncrnovo() { limpar(); cr.form = { i: -1, tp: tipo() }; avisar(); document.getElementById('di-tr-cr-km')?.focus(); },
    tncreditar(el) { const i = Number(el.dataset.i); limpar(); cr.tirar = false; cr.form = { i, tp: doDia()[i].tp }; avisar(); },
    tncrform(el) { cr.form.tp = el.dataset.v; avisar(); },
    tncrfechar() { soltar(); avisar(); },
    async tncrtirar(el) {
      if (el.dataset.v !== 'sim') { cr.tirar = el.dataset.v === 'pedir'; avisar(); return; }
      const { i } = cr.form;
      soltar();
      if (await gravar(dia(), (d) => {
        const auto = atividadeAuto(d);
        d.corridas = (d.corridas || []).filter((_, j) => j !== i);
        if (!d.corridas.length) delete d.corridas;
        passarAuto(d, auto);
      })) toast('Registro excluído.');
    },
  };
  return { card, fechar, salvar, digitando, cliques };
}
