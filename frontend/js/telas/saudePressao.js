// Pressão arterial na sub-aba Saúde: o formulário do Medi (saudeHoje.js), o aviso de pressão muito alta, o card Sua pressão
// do Histórico e o cartão do relatório (saudeHistorico.js). Para todos, sem ligar nada. As regras e as contas ficam em
// shared/diario.js. O app só registra: não diz se a pessoa tem hipertensão nem sugere remédio.
//   telaPressao(ui, glic) → { campos, ler, aviso, resumo, card, cartoes, limpar, enviar, cliques }; ui é o da sub-aba.

import { estado, avisar } from '../estado.js';
import { esc, toast, hoje, dDM } from '../util.js';
import { META_PRESSAO, BATIMENTOS_MIN, BATIMENTOS_MAX, lerPressao, metaPressao, metaPressaoEm, classificarPressao, analisePressao } from '/shared/diario.js';
import { dadosDe, maisDias } from './diarioComum.js';

const SITUACAO = { alvo: 'na meta', alta: 'fora da meta', grave: 'muito alta' };
const COR = { alvo: 'alvo', alta: 'alta', grave: 'hipo' };   // as cores da glicemia
const par = (p) => `${p.s}/${p.d}`;

export function telaPressao(ui, glic) {
  const pr = { form: false };   // form: mudando a meta
  const dias = () => estado.diario?.dias || [];
  const rasc = (k) => ui.rasc[ui.dia]?.[k];
  function limpar() { pr.form = false; ['mtS', 'mtD'].forEach((k) => { if (ui.rasc[ui.dia]) delete ui.rasc[ui.dia][k]; }); }
  const campo = (k, rotulo, valor, extra) => `<label class="field"><span>${rotulo}</span><input type="text" id="di-${k}" data-diario="${k}" value="${esc(rasc(k) ?? valor ?? '')}" autocomplete="off" ${extra}></label>`;

  // ---------- Medi ----------
  const campos = () => `<div class="sd-pr">${campo('prS', 'Máxima', ui.ed?.s, 'inputmode="decimal" maxlength="8" placeholder="Ex.: 120"')}
      ${campo('prD', 'Mínima', ui.ed?.d, 'inputmode="decimal" maxlength="4" placeholder="Ex.: 80"')}
      ${campo('prB', 'Batimentos <span class="muted">(opcional)</span>', ui.ed?.b, 'inputmode="numeric" maxlength="3" placeholder="Ex.: 72"')}</div>
    <p class="muted di-ac-nota">12 por 8 também vale. Meça sentado, com o braço apoiado, depois de 5 minutos de descanso.</p>
    <p class="muted di-ac-nota">Na gravidez, 160 ou 110 para cima já pede atendimento sem demora.</p>`;
  // Os valores digitados, ou null (com o recado do que falta).
  function ler() {
    const v = (k) => document.getElementById('di-' + k)?.value.trim() || '';
    const p = lerPressao(v('prS'), v('prD'));
    if (!p) { toast('Confira a máxima e a mínima (ex.: 120 e 80).'); document.getElementById('di-prS')?.focus(); return null; }
    if (!v('prB')) return p;
    const b = Number(v('prB'));
    if (!(b >= BATIMENTOS_MIN && b <= BATIMENTOS_MAX)) { toast(`Batimentos por minuto, de ${BATIMENTOS_MIN} a ${BATIMENTOS_MAX}.`); return null; }
    return { ...p, b: Math.round(b) };
  }

  // Só hoje e só se a última medição do dia estiver muito alta (medir de novo e baixar tira o aviso).
  function aviso() {
    const p = ui.dia === hoje() ? (dadosDe(ui.dia).pressao || []).at(-1) : null;
    if (!p || classificarPressao(p, META_PRESSAO) !== 'grave') return '';
    return `<div class="card di-gl sd-grave" role="alert"><h3>⚠️ Pressão muito alta: ${p.s} por ${p.d}</h3>
      <p><b>Ligue 192 (SAMU) ou vá à emergência agora</b> se tiver dor no peito, falta de ar, dor nas costas, fraqueza ou dormência, alteração na visão ou dificuldade para falar. Não espere baixar.</p>
      <p>Sem esses sintomas: descanse alguns minutos e meça de novo. Se continuar alta, fale com seu médico o quanto antes. Não tome remédio a mais por conta própria.</p></div>`;
  }

  // Medição na linha do tempo.
  function resumo(p) {
    const c = classificarPressao(p, metaPressaoEm(dias(), hoje()));
    return { nome: 'Pressão', sub: p.b ? `${p.b} bpm` : '', valor: `<b class="di-gl-v ${COR[c]}">${par(p)}</b> <small class="${COR[c]}">${SITUACAO[c]}</small>` };
  }

  // ---------- Histórico ----------
  // Os 14 dias até hoje: cada medição é uma barra da mínima à máxima; a ponta na meta ou acima dela vira triângulo (a forma repete
  // a cor). As duas linhas são a meta de hoje.
  function grafico(meta) {
    const datas = Array.from({ length: 14 }, (_, i) => maisDias(hoje(), i - 13));
    const med = datas.flatMap((data) => (dadosDe(data).pressao || []).map((p) => ({ data, ...p })));
    if (!med.length) return '<p class="muted di-ac-vazio">Sem medições nos últimos 14 dias.</p>';
    const W = 326, H = 180, E = 30, D = 6, T = 8, B = 20;
    const min = Math.floor((Math.min(60, meta.d, ...med.map((p) => p.d)) - 5) / 10) * 10;
    const max = Math.ceil((Math.max(150, meta.s, ...med.map((p) => p.s)) + 5) / 10) * 10;
    const larg = (W - E - D) / 14;
    const y = (v) => T + (H - T - B) * (1 - (v - min) / (max - min));
    const ponta = (px, v, m) => { const py = y(v); return v < m ? `<circle class="di-gl-p alvo" cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="3"/>` : `<path class="di-gl-p alta" d="M${px.toFixed(1)} ${(py - 4).toFixed(1)}l4 7h-8z"/>`; };
    const marca = (p) => {
      const [h, mi] = p.h.split(':').map(Number);
      const px = E + larg * (datas.indexOf(p.data) + 0.15 + 0.7 * ((h * 60 + mi) / 1440));
      return `<g><line class="sd-pr-b" x1="${px.toFixed(1)}" x2="${px.toFixed(1)}" y1="${y(p.s).toFixed(1)}" y2="${y(p.d).toFixed(1)}"/>${ponta(px, p.s, meta.s)}${ponta(px, p.d, meta.d)}<title>${dDM(p.data)} ${p.h} · ${par(p)}</title></g>`;
    };
    const comRotulo = [];
    for (const v of [meta.d, meta.s, min, max]) if (comRotulo.every((u) => Math.abs(y(u) - y(v)) >= 10)) comRotulo.push(v);
    const eixo = [...new Set([min, meta.d, meta.s, max])].map((v) => `<line class="di-gl-grade${v === meta.d || v === meta.s ? ' sd-pr-m' : ''}" x1="${E}" x2="${W - D}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/>${comRotulo.includes(v) ? `<text x="${E - 4}" y="${(y(v) + 3).toFixed(1)}" text-anchor="end">${v}</text>` : ''}`).join('');
    const rotulos = [0, 4, 9, 13].map((i) => `<text x="${(E + larg * (i + 0.5)).toFixed(1)}" y="${H - 5}" text-anchor="middle">${dDM(datas[i])}</text>`).join('');
    return `<svg class="di-gl-graf" viewBox="0 0 ${W} ${H}" role="img" aria-label="Pressão nos últimos 14 dias: ${med.length} ${med.length === 1 ? 'medição' : 'medições'}; meta abaixo de ${meta.s} por ${meta.d}">${eixo}${rotulos}${med.map(marca).join('')}</svg>
      <p class="di-gl-leg muted"><span>Da mínima à máxima</span><span><i class="alvo">●</i> na meta</span><span><i class="alta">▲</i> fora da meta</span></p>`;
  }

  const formMeta = (meta) => `<form id="f-sd-meta" class="di-gl-form"><p class="di-rot">Sua meta: abaixo de</p>
      <div class="sd-pr">${campo('mtS', 'Máxima', meta.s, 'inputmode="decimal" maxlength="5"')}${campo('mtD', 'Mínima', meta.d, 'inputmode="decimal" maxlength="4"')}</div>
      <p class="muted di-ac-nota">Já vem ${META_PRESSAO.s} por ${META_PRESSAO.d}, a referência brasileira para medidas em casa. Se o seu médico indicou outra, troque.</p>
      <div class="di-gl-bts"><button class="btn primary small">Salvar</button><button type="button" class="btn small" data-act="sdmeta">Cancelar</button></div></form>`;

  function card() {
    const A = analisePressao(dias(), hoje());
    const quadro = (rotulo, p) => `<div class="di-gl-q"><small>${rotulo}</small><b>${p.n ? par(p) : '—'}</b><span>${p.n ? `${p.noAlvo}% na meta` : 'sem medição'}</span></div>`;
    const [, mes] = A.periodos;
    const corpo = !A.total ? '<p class="muted di-ac-vazio">Anote em Hoje → Medi → Pressão e o resumo aparece aqui.</p>'
      : `<div class="di-gl-qs dois">${A.periodos.map((p) => quadro(`${p.dias} dias`, p)).join('')}</div>
        <p class="muted di-ac-nota">Média da máxima e da mínima. Meta: abaixo de ${A.meta.s} por ${A.meta.d}.${mes.b ? ` Batimentos: média de ${mes.b} em 30 dias.` : ''}</p>
        <div class="di-ac-sec"><h3>Últimos 14 dias</h3>${grafico(A.meta)}</div>
        ${A.turnos.length ? `<div class="di-ac-sec"><h3>Por período do dia <small class="muted">(30 dias)</small></h3><div class="di-gl-tab"><div class="cab"><span>Período</span><span>Média</span><span>Na meta</span></div>
          ${A.turnos.map((t) => `<div><span>${t.nome} <small class="muted">(${t.n})</small></span><b>${par(t)}</b><span>${t.noAlvo}%</span></div>`).join('')}</div></div>` : ''}
        ${pr.form ? `<div class="di-ac-sec">${formMeta(A.meta)}</div>` : '<button type="button" class="btn link small di-mais" data-act="sdmeta">⚙️ Mudar a meta</button>'}
        <p class="muted di-ac-nota">São os seus registros, não um diagnóstico.</p>`;
    return `<div class="card di-acomp di-gl-card"><h2>🫀 Sua pressão</h2>${corpo}</div>`;
  }

  // ---------- relatório ----------
  function cartoes() {
    const A = analisePressao(dias(), hoje());
    const [, mes] = A.periodos;
    if (!mes.n) return [];
    const azul = '#2c4ea3', verde = '#24785a', ouro = '#a8771c';
    const ult = A.medicoes.slice(-10).reverse();
    return [{ titulo: 'Pressão (mmHg)', direita: 'média, medida em casa', cor: azul, quadros: A.periodos.map((p) => [`${p.dias} dias`, p.n ? par(p) : '—', azul]), grupos: [
      { titulo: 'Em 30 dias', cor: verde, linhas: [`Meta: abaixo de ${A.meta.s}/${A.meta.d} · ${mes.noAlvo}% das medições na meta`,
        `Medições: ${mes.n}, em ${mes.diasCom} ${mes.diasCom === 1 ? 'dia' : 'dias'}`, ...(mes.b ? [`Batimentos: média de ${mes.b} por minuto`] : [])] },
      { titulo: 'Por período do dia', cor: azul, linhas: A.turnos.map((t) => `${t.nome}: ${par(t)} · ${t.noAlvo}% na meta · ${t.n} ${t.n === 1 ? 'medição' : 'medições'}`) },
      { titulo: 'Últimas medições', cor: ouro, linhas: ult.map((p) => `${dDM(p.data)} ${p.h} · ${par(p)}${p.b ? ` · ${p.b} batimentos` : ''}`) }] }];
  }

  async function enviar() {
    const p = lerPressao(document.getElementById('di-mtS')?.value, document.getElementById('di-mtD')?.value);
    const meta = metaPressao(p);
    if (!meta) { toast('Meta: máxima de 90 a 180 e mínima de 50 a 110.'); return; }
    if (await glic.gravar(hoje(), (d) => { d.metaPressao = meta; })) { limpar(); toast('Meta salva.'); avisar(); }
  }
  const cliques = { sdmeta() { const abrir = !pr.form; limpar(); pr.form = abrir; avisar(); } };
  return { campos, ler, aviso, resumo, card, cartoes, limpar, enviar, cliques };
}
