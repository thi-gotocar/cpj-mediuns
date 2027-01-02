// Diário → Histórico: as doses marcadas por remédio, as refeições (glicemia antes e depois, alimentos), o card Sua
// glicemia (diarioGlicemia.js) e o relatório em imagem para a consulta. As contas ficam em shared/diario.js.
//   telaHistorico(glic, pres) → { render, cartoes }; cartoes() são os do relatório depois dos da glicemia (pressão, remédios e
//   refeições). O card Sua pressão vem de saudePressao.js.

import { estado } from '../estado.js';
import { esc, hoje, dDM } from '../util.js';
import { REFEICOES, remediosDoDia, resumoDoses, refeicoesComGlicemia, alimentosComGlicemia, alimentosFrequentes, mediaRefeicoes, resumoRefeicoes, jejuns, textoJejum } from '/shared/diario.js';
import { maisDias } from './diarioComum.js';

const DIAS = 30;
const SEM_MARCA = 'Dose sem marcação não quer dizer que não foi tomada.';
const nomeRefeicao = (t) => REFEICOES.find(([k]) => k === t)?.[1] || '';
const vezes = (n) => `${n} ${n === 1 ? 'vez' : 'vezes'}`;
const sinal = (n) => `${n > 0 ? '+' : ''}${n}`;
const curto = (t, max = 70) => (t.length > max ? t.slice(0, max).trimEnd() + '…' : t);
const comDose = (r) => `${r.nome}${r.dose ? ` ${r.dose}` : ''}`;

export function telaHistorico(glic, pres) {
  const dias = () => estado.diario?.dias || [];
  const doMes = () => { const hj = hoje(), de = maisDias(hj, 1 - DIAS); return dias().filter((x) => x.data >= de && x.data <= hj); };
  // Refeições dos últimos 30 dias com medição de depois, da mais recente.
  const medidas = () => doMes().flatMap((x) => refeicoesComGlicemia(x.dados).filter((r) => r.depois).map((r) => ({ data: x.data, ...r }))).reverse();
  const contarExtras = () => doMes().reduce((s, x) => s + (x.dados.refeicoes || []).filter((r) => r.t === 'extra').length, 0);

  // ---------- remédios ----------
  function cardDoses() {
    const R = resumoDoses(dias(), hoje(), DIAS);
    const simples = doMes().filter((x) => x.dados.remedio).length;
    const linhas = R.remedios.map((r) => `<li><div class="sd-hr"><span class="sd-n">${esc(r.nome)}${r.dose ? ` <small class="muted">${esc(r.dose)}</small>` : ''}</span>
        <span>${r.previstas ? `<b>${r.tomadas}</b> de ${r.previstas}` : ''}${r.previstas && r.avulsas ? ' · ' : ''}${r.avulsas ? `${vezes(r.avulsas)}${r.previstas ? ' a mais' : ''}` : ''}</span></div>
        ${r.previstas ? `<div class="sd-barra" aria-hidden="true"><i style="width:${Math.round((100 * r.tomadas) / r.previstas)}%"></i></div>` : ''}</li>`).join('');
    const corpo = linhas ? `<ul class="sd-hl">${linhas}</ul><p class="muted di-ac-nota">Doses marcadas nos últimos ${DIAS} dias; as previstas vão até ontem e não contam o dia em que o remédio ou os horários mudaram. ${SEM_MARCA}</p>`
      : simples ? '' : `<p class="muted di-ac-vazio">${remediosDoDia(dias(), hoje()).length ? 'As doses começam a contar amanhã.' : 'Cadastre em Meus remédios para acompanhar as doses.'}</p>`;
    return `<div class="card di-acomp"><h2>💊 Seus remédios</h2>${corpo}${simples ? `<p class="di-gl-res">Marcou “tomei os remédios” em <b>${simples}</b> ${simples === 1 ? 'dia' : 'dias'} dos últimos ${DIAS}.</p>` : ''}</div>`;
  }

  // ---------- refeições ----------
  const temRefeicao = () => doMes().some((x) => x.dados.refeicoes?.length || x.dados.puladas?.length);
  const pct = (n, t) => Math.round((100 * n) / t);
  function alimentacao() {
    const R = resumoRefeicoes(dias(), hoje(), DIAS), C = R.classif;
    const linha = (nome, n, t, nao) => `<li><div class="sd-hr"><span class="sd-n">${nome}${nao ? `<small class="muted">não comi: ${nao} ${nao === 1 ? 'dia' : 'dias'}</small>` : ''}</span><span><b>${n}</b> de ${t}</span></div><div class="sd-barra" aria-hidden="true"><i style="width:${pct(n, t)}%"></i></div></li>`;
    return `<div class="di-ac-sec"><h3>Café, almoço e jantar</h3>${R.dias ? `<ul class="sd-hl">${R.principais.map((x) => linha(x.nome, x.n, R.dias, x.nao)).join('')}</ul>
        <p class="muted di-ac-nota">Dias em que você comeu cada uma, entre os que têm alguma refeição anotada (${DIAS} dias, até ontem). Sem anotação não quer dizer que não comeu: para isso, marque Não comi.</p>` : '<p class="muted di-ac-vazio">Começa a contar amanhã.</p>'}</div>
      <div class="di-ac-sec"><h3>Refeições saudáveis</h3>${C.total ? `<p class="di-gl-res"><b>${C.sim}</b> de ${C.total} saudáveis (${pct(C.sim, C.total)}%)</p><ul class="sd-hl">${R.porTipo.map((x) => linha(x.nome, x.sim, x.total)).join('')}</ul>
        <p class="muted di-ac-nota">Pela sua classificação, só das refeições classificadas (${DIAS} dias).</p>` : '<p class="muted di-ac-vazio">Marque Saudável ou Não saudável em Comida e o resumo aparece aqui.</p>'}</div>`;
  }
  // Média, menor e maior jejum da noite, em texto.
  const resumoJejum = (J) => { const T = J.map((x) => x.min); return [T.reduce((s, x) => s + x, 0) / T.length, Math.min(...T), Math.max(...T)].map((x) => textoJejum(Math.round(x))); };
  function tempoJejum() {
    const J = jejuns(dias(), hoje(), DIAS);
    if (!J.length) return '<div class="di-ac-sec"><h3>Tempo de jejum</h3><p class="muted di-ac-vazio">Aparece quando você anotar o jantar e o café do dia seguinte.</p></div>';
    const [media, menor, maior] = resumoJejum(J);
    return `<div class="di-ac-sec"><h3>Tempo de jejum</h3><p class="di-gl-res">Média: <b>${media}</b>${J.length > 1 ? ` · menor ${menor} · maior ${maior}` : ''} <span class="muted">(${J.length} ${J.length === 1 ? 'noite' : 'noites'})</span></p>
      <ul class="sd-hl">${J.slice(0, 7).map((x) => `<li><div class="sd-hr"><span class="sd-n">${dDM(x.data)} <small class="muted">${x.de} → ${x.ate}</small></span><span><b>${textoJejum(x.min)}</b></span></div></li>`).join('')}</ul>
      <p class="muted di-ac-nota">Da última comida até a primeira do dia seguinte (${DIAS} dias). Só as noites com jantar e café anotados, ou marcados como Não comi.</p></div>`;
  }
  function cardRefeicoes() {
    const F = alimentosFrequentes(dias(), hoje());
    const tem = temRefeicao();
    let h = '';
    if (!tem) h = '<p class="muted di-ac-vazio">Anote o que comeu em Comida, no seu dia, e o resumo aparece aqui.</p>';
    else {
      const n = contarExtras();
      const Md = mediaRefeicoes(dias(), hoje());
      const media = [[Md.prot, 'g de proteína'], [Md.kcal, 'kcal']].filter(([x]) => x.dias)
        .map(([x, t]) => `<b>${x.media.toLocaleString('pt-BR')}</b> ${t} <span class="muted">(${x.dias} ${x.dias === 1 ? 'dia' : 'dias'})</span>`).join(' · ');
      h = `${F.length ? `<p class="di-rot">O que você mais anota</p><div class="di-chips">${F.map((x) => `<span class="di-chip sd-ch">${esc(x.nome)} <small class="muted">${x.n}×</small></span>`).join('')}</div>` : ''}
        <p class="di-gl-res">Extras, fora das refeições: <b>${vezes(n)}</b> em ${DIAS} dias.</p>
        ${media ? `<p class="di-gl-res">Média por dia: ${media}</p><p class="muted di-ac-nota">Dos últimos 7 dias, até ontem, só do que você detalhou.</p>` : ''}${alimentacao()}${tempoJejum()}`;
    }
    if (tem && glic.ativo()) {
      const M = medidas().slice(0, 8);
      const A = alimentosComGlicemia(dias(), hoje()).slice(0, 8);
      h += `<div class="di-ac-sec"><h3>Antes e depois de comer</h3>${M.length ? `<ul class="sd-hl">${M.map((r) => `<li><div class="sd-hr"><span class="sd-n">${nomeRefeicao(r.t)} <small class="muted">${dDM(r.data)} ${r.h}</small>${r.itens ? `<small class="muted">${esc(curto(r.itens.join(', ')))}</small>` : ''}</span>
          <span class="sd-ad">${r.antes ? `${r.antes.v} → ` : ''}<b>${r.depois.v}</b>${r.variacao !== null ? `<small class="muted">${sinal(r.variacao)}</small>` : '<small class="muted">só depois</small>'}</span></div></li>`).join('')}</ul>
          <p class="muted di-ac-nota">Em mg/dL. Antes: até 1 h antes de comer. Depois: de 1 a 3 h, sem outra comida no meio.</p>`
        : '<p class="muted di-ac-vazio">Meça cerca de 2 h depois de comer e a comparação aparece aqui.</p>'}</div>
        <div class="di-ac-sec"><h3>Alimentos e a glicemia depois <small class="muted">(90 dias)</small></h3>${A.length ? `<div class="di-gl-tab"><div class="cab"><span>Alimento</span><span>Média</span><span>Acima</span></div>
          ${A.map((x) => `<div><span>${esc(x.nome)} <small class="muted">(${x.n})</small></span><b>${x.media}</b><span>${x.acima}%</span></div>`).join('')}</div>
          <p class="muted di-ac-nota">Mostra o que aparece junto, não a causa: a refeição inteira, o remédio e o movimento também contam.</p>`
        : '<p class="muted di-ac-vazio">Aparece quando um alimento tiver 5 medições depois de comer.</p>'}</div>`;
    }
    return `<div class="card di-acomp di-gl-card"><h2>🍽️ Suas refeições</h2>${h}</div>`;
  }

  // ---------- relatório ----------
  function cartoes() {
    const COR = { azul: '#2c4ea3', verde: '#24785a', ouro: '#a8771c' };
    const L = remediosDoDia(dias(), hoje());
    const R = resumoDoses(dias(), hoje(), DIAS);
    const out = pres.cartoes();
    if (L.length || R.remedios.length) {
      out.push({ titulo: 'Remédios', direita: `${DIAS} dias`, cor: COR.azul,
        ...(R.previstas ? { quadros: [['Doses previstas', R.previstas, COR.azul], ['Doses marcadas', R.tomadas, COR.verde]], nota: SEM_MARCA } : {}),
        grupos: [
          { titulo: 'Lista de hoje', cor: COR.azul, linhas: L.map((r) => `${comDose(r)}: ${r.horas ? r.horas.join(', ') : 'só quando precisa'}`) },
          { titulo: 'Marcadas por remédio', cor: COR.verde, linhas: R.remedios.filter((r) => r.previstas).map((r) => `${comDose(r)}: ${r.tomadas} de ${r.previstas}`) },
          { titulo: 'Avulsas (sem horário previsto)', cor: COR.ouro, linhas: R.remedios.filter((r) => r.avulsas).map((r) => `${comDose(r)}: ${vezes(r.avulsas)}`) }] });
    }
    const F = alimentosFrequentes(dias(), hoje());
    if (temRefeicao()) {
      const J = jejuns(dias(), hoje(), DIAS), jj = J.length ? resumoJejum(J) : [];
      const S = resumoRefeicoes(dias(), hoje(), DIAS);
      const M = glic.ativo() ? medidas().slice(0, 10) : [];
      const A = glic.ativo() ? alimentosComGlicemia(dias(), hoje()).slice(0, 8) : [];
      out.push({ titulo: 'Refeições', direita: `${DIAS} dias`, cor: COR.verde, grupos: [
        { titulo: 'Glicemia antes e depois de comer', cor: COR.azul, linhas: M.map((r) => `${dDM(r.data)} ${r.h} · ${nomeRefeicao(r.t)}: ${r.antes ? `${r.antes.v} → ${r.depois.v} (${sinal(r.variacao)})` : `${r.depois.v} depois`}${r.itens ? ` · ${curto(r.itens.join(', '))}` : ''}`) },
        { titulo: 'Alimentos e a glicemia depois', legenda: '90 dias', cor: COR.ouro, linhas: A.map((x) => `${x.nome}: média ${x.media} mg/dL · ${x.acima}% acima · ${x.n} medições`) },
        { titulo: 'Café, almoço e jantar', legenda: 'dias anotados', cor: COR.azul, linhas: S.dias ? S.principais.map((x) => `${x.nome}: ${x.n} de ${S.dias} dias com anotação${x.nao ? ` · não comeu em ${x.nao}` : ''}`) : [] },
        { titulo: 'Refeições saudáveis', legenda: 'classificação da pessoa', cor: COR.verde, linhas: S.porTipo.map((x) => `${x.nome}: ${x.sim} de ${x.total}`) },
        { titulo: 'Jejum da noite', cor: COR.azul, linhas: J.length ? [`Média ${jj[0]} · menor ${jj[1]} · maior ${jj[2]} (${J.length} ${J.length === 1 ? 'noite' : 'noites'})`] : [] },
        { titulo: 'O que mais anotou', cor: COR.verde, linhas: [...(F.length ? [F.map((x) => `${x.nome} (${x.n})`).join(', ')] : []), `Extras, fora das refeições: ${vezes(contarExtras())}`] }] });
    }
    return out;
  }

  const render = () => `${glic.ativo() ? glic.card() : ''}${pres.card()}${cardDoses()}${cardRefeicoes()}${glic.secaoRelatorio()}${glic.ativo() ? '' : glic.formAtivar()}`;
  return { render, cartoes };
}
