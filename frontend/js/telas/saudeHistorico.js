// Diário → Histórico: as doses marcadas por remédio, as refeições (glicemia antes e depois, alimentos), o card Sua
// glicemia (diarioGlicemia.js) e o relatório em imagem para a consulta. As contas ficam em shared/diario.js.
// Seus remédios e Suas refeições fecham por mês do calendário (setas ◂ ▸); o relatório continua nos últimos 30 dias.
//   telaHistorico(glic, pres) → { render, cartoes, limpar, cliques }; cartoes() são os do relatório depois dos da glicemia (pressão, remédios e
//   refeições). O card Sua pressão vem de saudePressao.js.

import { estado, avisar } from '../estado.js';
import { esc, toast, hoje, dDM, dLong, ajustarRolagem } from '../util.js';
import { mesMais, setasMes } from '../calendario.js';
import { MAX_TOMADOS, REFEICOES, remediosDoDia, resumoDoses, usoRemedios, textoDias, refeicoesComGlicemia, alimentosComGlicemia, alimentosFrequentes, mediaRefeicoes, resumoRefeicoes, jejuns, textoJejum, periodoDoMes } from '/shared/diario.js';
import { maisDias } from './diarioComum.js';

const DIAS = 30;
const SEM_MARCA = 'Dose sem marcação não quer dizer que não foi tomada.';
const nomeRefeicao = (t) => REFEICOES.find(([k]) => k === t)?.[1] || '';
const semana = (data) => new Date(data + 'T12:00').toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '');
const maiuscula = (t) => t.replace(/^./, (c) => c.toUpperCase());
const vezes = (n) => `${n} ${n === 1 ? 'vez' : 'vezes'}`;
const sinal = (n) => `${n > 0 ? '+' : ''}${n}`;
const curto = (t, max = 70) => (t.length > max ? t.slice(0, max).trimEnd() + '…' : t);
const comDose = (r) => `${r.nome}${r.dose ? ` ${r.dose}` : ''}`;

export function telaHistorico(glic, pres) {
  const dias = () => estado.diario?.dias || [];
  const doMes = () => { const hj = hoje(), de = maisDias(hj, 1 - DIAS); return dias().filter((x) => x.data >= de && x.data <= hj); };
  // Refeições com medição de depois, da mais recente.
  const medidas = (L = doMes()) => L.flatMap((x) => refeicoesComGlicemia(x.dados).filter((r) => r.depois).map((r) => ({ data: x.data, ...r }))).reverse();
  const contarExtras = (L = doMes()) => L.reduce((s, x) => s + (x.dados.refeicoes || []).filter((r) => r.t === 'extra').length, 0);

  // ---------- remédios ----------
  let mesRem = null;   // mês aberto em Seus remédios (null: o de hoje)
  // Um remédio: em quantos dias tomou, as doses e a última vez; tocar abre os dias, com a dose que ficou sem marcar.
  function linhaRemedio(r) {
    const k = 'r:' + r.id, aberto = sem === k;
    const sub = r.doses ? `${r.doses} ${r.doses === 1 ? 'dose' : 'doses'} · última em ${dDM(r.ultima)}` : 'nenhuma dose marcada';
    return `<li><button type="button" class="sd-hr sd-rm" data-act="sdhsem" data-v="${k}" aria-expanded="${aberto}"><span class="sd-n">${esc(r.nome)}${r.dose ? ` ${esc(r.dose)}` : ''}<small class="muted">${sub}</small></span>
        <span><b>${r.usos}</b> ${r.usos === 1 ? 'dia' : 'dias'} <i aria-hidden="true">${aberto ? '▴' : '▾'}</i></span></button>${aberto ? diasDoRemedio(r) : ''}</li>`;
  }
  function diasDoRemedio(r) {
    return `<ul class="sd-sem" data-rolar="6">${r.dias.map((x) => `<li class="sd-rd"><span><b>${dDM(x.data)}</b> <small class="muted">${semana(x.data)}</small></span><span>${x.horas.length ? `✓ ${x.horas.join(' · ')}` : ''}</span>
        <span class="sd-bts">${x.faltas.map((p) => `<button type="button" class="btn small" data-act="sdhtomei" data-d="${x.data}" data-id="${r.id}" data-p="${p}" aria-label="Tomei ${esc(r.nome)} das ${p} de ${dDM(x.data)}">Tomei às ${p}</button>`).join('')}</span></li>`).join('')}</ul>
      ${r.dias.some((x) => x.faltas.length) ? `<p class="muted di-ac-nota">Tomou e esqueceu de marcar? Toque em Tomei. Não toma todo dia? Escolha os dias em Meus remédios.</p>` : ''}`;
  }
  function cardDoses() {
    const atual = hoje().slice(0, 7), m = mesRem || atual;
    const primeiro = dias().filter((x) => x.dados.medicacao?.length || x.dados.tomados?.length || x.dados.remedio).map((x) => x.data.slice(0, 7)).sort()[0];
    const P = periodoDoMes(dias(), m, hoje()), R = usoRemedios(dias(), m, hoje());
    const simples = P.dias.filter((x) => x.data.startsWith(m) && x.dados.remedio).length;
    let h = primeiro ? setasMes({ mes: m, acao: 'sdhmesrem', de: primeiro, ate: atual }) : '';
    if (R.length) {
      h += `<ul class="sd-hl">${R.map(linhaRemedio).join('')}</ul>`;
    } else if (!simples) {
      h += !primeiro ? '<p class="muted di-ac-vazio">Cadastre os seus remédios e veja aqui em que dias tomou cada um.</p><button type="button" class="btn small di-mais" data-act="sdsec" data-v="remedios">Cadastrar meus remédios</button>'
        : `<p class="muted di-ac-vazio">${'Nenhuma dose marcada neste mês.'}</p>`;
    }
    if (simples) h += `<p class="di-gl-res">Marcou “tomei os remédios” em <b>${simples}</b> ${simples === 1 ? 'dia' : 'dias'}.</p>`;
    return `<div class="card di-acomp di-gl-card"><h2>💊 Seus remédios</h2>${h}</div>`;
  }

  // ---------- refeições ----------
  const anotou = (x) => !!(x.dados.refeicoes?.length || x.dados.puladas?.length);
  const temRefeicao = () => doMes().some(anotou);
  let mes = null;   // mês aberto em Suas refeições (null: o de hoje)
  let sem = null;   // detalhe aberto, um por vez: 'cafe' | 'almoco' | 'jantar' | 'jejum' | 'r:<id do remédio>' (null: tudo fechado)
  const registros = (n) => (n === 1 ? 'registro' : 'registros');
  const pct = (n, t) => Math.round((100 * n) / t);
  // Café, almoço e jantar: três quadrados; o tocado abre embaixo os números e os dias sem registro, para completar.
  function principais(R, aberto) {
    const x = R.principais.find((y) => y.t === sem);
    return `<div class="sd-sqs">${R.principais.map((y) => `<button type="button" class="sd-sq" data-act="sdhsem" data-v="${y.t}" aria-expanded="${sem === y.t}"><span>${y.nome.replace(' da manhã', '')} <i aria-hidden="true">${sem === y.t ? '▴' : '▾'}</i></span><b>${y.n}</b><small>${registros(y.n)}</small><small${y.sem.length ? ' class="falta"' : ''}>${y.sem.length} sem registro</small></button>`).join('')}</div>
      ${x ? `<div class="sd-sq-det"><p class="di-gl-res"><b>${x.nome}</b>: ${x.n} ${registros(x.n)} · não comi: ${x.nao} · sem registro: ${x.sem.length}</p>${x.sem.length ? diasSem(x) : ''}
        <p class="muted di-ac-nota">Em ${R.dias} ${R.dias === 1 ? 'dia' : 'dias'} com alguma refeição anotada${aberto ? ', até ontem' : ''}. Sem registro não quer dizer que não comeu.</p></div>` : ''}`;
  }
  function diasSem(x) {
    const nome = x.nome.toLowerCase();
    return `<p class="muted di-ac-nota">Esqueceu de anotar? Complete aqui.</p><ul class="sd-sem" data-rolar="4">${x.sem.map((data) => {
      const d = dias().find((y) => y.data === data)?.dados || {};
      const feito = [...(d.refeicoes || []).map((r) => `${r.h} ${nomeRefeicao(r.t)}${r.itens ? `: ${curto(r.itens.join(', '))}` : ''}`), ...(d.puladas || []).map((t) => `${nomeRefeicao(t)}: não comi`)];
      return `<li><b>${maiuscula(dLong(data))}</b>${feito.map((t) => `<small class="muted">${esc(t)}</small>`).join('')}
        <span class="sd-bts"><button type="button" class="btn small primary" data-act="sdhanotar" data-d="${data}" data-v="${x.t}" aria-label="Anotar o ${nome} de ${dDM(data)}">Anotar</button>
          <button type="button" class="btn small" data-act="sdhnao" data-d="${data}" data-v="${x.t}" aria-label="Não comi o ${nome} de ${dDM(data)}">Não comi</button></span></li>`;
    }).join('')}</ul>`;
  }
  function alimentacao(P) {
    const R = resumoRefeicoes(P.dias, P.hoje, P.n), C = R.classif;
    return `<div class="di-ac-sec"><h3>Café, almoço e jantar</h3>${R.dias ? principais(R, P.aberto) : '<p class="muted di-ac-vazio">Começa a contar amanhã.</p>'}</div>
      <div class="di-ac-sec"><h3>Almoço e jantar saudáveis</h3>${C.total ? `<p class="di-gl-res"><b>${C.sim}</b> de ${C.total} saudáveis (${pct(C.sim, C.total)}%)</p>
        <div class="sd-barra" aria-hidden="true"><i style="width:${pct(C.sim, C.total)}%"></i></div>
        <p class="muted di-ac-nota">${R.porTipo.map((x) => `${x.nome}: <b>${x.sim}</b> de ${x.total}`).join(' · ')}</p>` : '<p class="muted di-ac-vazio">Marque Saudável ou Não saudável no almoço e no jantar e o resumo aparece aqui.</p>'}</div>`;
  }
  // Média, menor e maior jejum da noite, em texto.
  const resumoJejum = (J) => { const T = J.map((x) => x.min); return [T.reduce((s, x) => s + x, 0) / T.length, Math.min(...T), Math.max(...T)].map((x) => textoJejum(Math.round(x))); };
  function tempoJejum(P) {
    const J = jejuns(P.dias, P.hoje, P.n);
    if (!J.length) return '<div class="di-ac-sec"><h3>Tempo de jejum</h3><p class="muted di-ac-vazio">Aparece quando você anotar o jantar e o café do dia seguinte.</p></div>';
    const [media, menor, maior] = resumoJejum(J);
    return `<div class="di-ac-sec"><h3>Tempo de jejum</h3><p class="di-gl-res">Média: <b>${media}</b>${J.length > 1 ? ` · menor ${menor} · maior ${maior}` : ''} <span class="muted">(${J.length} ${J.length === 1 ? 'noite' : 'noites'})</span></p>
      <button type="button" class="btn small di-mais" data-act="sdhsem" data-v="jejum" aria-expanded="${sem === 'jejum'}">${sem === 'jejum' ? 'Fechar ▴' : 'Ver por noite ▾'}</button>
      ${sem === 'jejum' ? `<ul class="sd-hl" data-rolar="5">${J.map((x) => `<li><div class="sd-hr"><span class="sd-n">${dDM(x.data)} <small class="muted">${x.de} → ${x.ate}</small></span><span><b>${textoJejum(x.min)}</b></span></div></li>`).join('')}</ul>
      <p class="muted di-ac-nota">Da última comida até a primeira do dia seguinte. Só as noites com jantar e café anotados, ou marcados como Não comi.</p>` : ''}</div>`;
  }
  function cardRefeicoes() {
    const atual = hoje().slice(0, 7), m = mes || atual, primeiro = dias().filter(anotou).map((x) => x.data.slice(0, 7)).sort()[0];
    const P = periodoDoMes(dias(), m, hoje());
    const L = P.dias.filter((x) => x.data.startsWith(m) && x.data <= P.hoje);
    const F = alimentosFrequentes(P.dias, P.hoje, 3, P.n);
    const tem = L.some(anotou);
    let h = primeiro ? setasMes({ mes: m, acao: 'sdhmes', de: primeiro, ate: atual }) : '';
    if (!tem) h += `<p class="muted di-ac-vazio">${primeiro ? 'Nenhuma refeição anotada neste mês.' : 'Anote o que comeu em Comida, no seu dia, e o resumo aparece aqui.'}</p>`;
    else {
      const n = contarExtras(L);
      const Md = mediaRefeicoes(P.dias, P.hoje, P.n - 1);
      const media = [[Md.prot, 'g de proteína'], [Md.kcal, 'kcal']].filter(([x]) => x.dias)
        .map(([x, t]) => `<b>${x.media.toLocaleString('pt-BR')}</b> ${t} <span class="muted">(${x.dias} ${x.dias === 1 ? 'dia' : 'dias'})</span>`).join(' · ');
      h += `${alimentacao(P)}${tempoJejum(P)}<div class="di-ac-sec">${F.length ? `<h3>O que você mais anota</h3><div class="di-chips">${F.map((x) => `<span class="di-chip sd-ch">${esc(x.nome)} <small class="muted">${x.n}×</small></span>`).join('')}</div>` : ''}
        <p class="di-gl-res">Extras, fora das refeições: <b>${vezes(n)}</b>${P.aberto ? ' até agora' : ' no mês'}.</p>
        ${media ? `<p class="di-gl-res">Média por dia: ${media}</p><p class="muted di-ac-nota">${P.aberto ? 'Até ontem, só' : 'Só'} dos dias que você detalhou.</p>` : ''}</div>`;
    }
    if (tem && glic.ativo()) {
      const M = medidas(L).slice(0, 8);
      const A = alimentosComGlicemia(P.dias, P.hoje).slice(0, 8);
      h += `<div class="di-ac-sec"><h3>Antes e depois de comer</h3>${M.length ? `<ul class="sd-hl">${M.map((r) => `<li><div class="sd-hr"><span class="sd-n">${nomeRefeicao(r.t)} <small class="muted">${dDM(r.data)} ${r.h}</small>${r.itens ? `<small class="muted">${esc(curto(r.itens.join(', ')))}</small>` : ''}</span>
          <span class="sd-ad">${r.antes ? `${r.antes.v} → ` : ''}<b>${r.depois.v}</b>${r.variacao !== null ? `<small class="muted">${sinal(r.variacao)}</small>` : '<small class="muted">só depois</small>'}</span></div></li>`).join('')}</ul>
          <p class="muted di-ac-nota">Em mg/dL. Antes: até 1 h antes de comer. Depois: de 1 a 3 h, sem outra comida no meio.</p>`
        : '<p class="muted di-ac-vazio">Meça cerca de 2 h depois de comer e a comparação aparece aqui.</p>'}</div>
        <div class="di-ac-sec"><h3>Alimentos e a glicemia depois <small class="muted">(90 dias${P.aberto ? '' : ' até o fim do mês'})</small></h3>${A.length ? `<div class="di-gl-tab"><div class="cab"><span>Alimento</span><span>Média</span><span>Acima</span></div>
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
          { titulo: 'Lista de hoje', cor: COR.azul, linhas: L.map((r) => `${comDose(r)}: ${r.horas ? `${textoDias(r) ? `${textoDias(r)}, ` : ''}${r.horas.join(', ')}` : 'só quando precisa'}`) },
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
        { titulo: 'Café, almoço e jantar', legenda: `${S.dias} ${S.dias === 1 ? 'dia anotado' : 'dias anotados'}`, cor: COR.azul, linhas: S.dias ? S.principais.map((x) => `${x.nome}: ${x.n} ${registros(x.n)} · não comeu: ${x.nao} · sem registro: ${x.sem.length}`) : [] },
        { titulo: 'Almoço e jantar saudáveis', legenda: 'classificação da pessoa', cor: COR.verde, linhas: S.porTipo.map((x) => `${x.nome}: ${x.sim} de ${x.total}`) },
        { titulo: 'Jejum da noite', cor: COR.azul, linhas: J.length ? [`Média ${jj[0]} · menor ${jj[1]} · maior ${jj[2]} (${J.length} ${J.length === 1 ? 'noite' : 'noites'})`] : [] },
        { titulo: 'O que mais anotou', cor: COR.verde, linhas: [...(F.length ? [F.map((x) => `${x.nome} (${x.n})`).join(', ')] : []), `Extras, fora das refeições: ${vezes(contarExtras())}`] }] });
    }
    return out;
  }

  const render = () => {
    setTimeout(ajustarRolagem, 0);
    return `${glic.ativo() ? glic.card() : ''}${pres.card()}${cardDoses()}${cardRefeicoes()}${glic.secaoRelatorio()}${glic.ativo() ? '' : glic.formAtivar()}`;
  };
  const cliques = {
    sdhmes(el) { const m = mesMais(mes || hoje().slice(0, 7), Number(el.dataset.v)); if (m <= hoje().slice(0, 7)) mes = m; sem = null; avisar(); },
    sdhmesrem(el) { const m = mesMais(mesRem || hoje().slice(0, 7), Number(el.dataset.v)); if (m <= hoje().slice(0, 7)) mesRem = m; sem = null; avisar(); },
    // Dose de um dia que passou: vale a hora prevista, com o nome e a dose daquele dia.
    async sdhtomei(el) {
      const { d: data, id, p } = el.dataset, r = remediosDoDia(dias(), data).find((x) => x.id === id);
      if (!r) return;
      if ((dias().find((x) => x.data === data)?.dados.tomados || []).length >= MAX_TOMADOS) { toast(`Máximo de ${MAX_TOMADOS} doses por dia.`); return; }
      if (await glic.gravar(data, (d) => { d.tomados = [...(d.tomados || []).filter((x) => !(x.id === id && x.p === p)), { id, nome: r.nome, ...(r.dose ? { dose: r.dose } : {}), p, h: p }].sort((a, b) => a.h.localeCompare(b.h)); })) toast(`Marcado em ${dDM(data)}, às ${p}.`);
    },
    sdhsem(el) { sem = sem === el.dataset.v ? null : el.dataset.v; avisar(); },
    async sdhnao(el) {
      const { d: data, v: t } = el.dataset;
      if (await glic.gravar(data, (d) => { d.puladas = [...new Set([...(d.puladas || []), t])]; })) toast(`Anotado em ${dDM(data)}: não comi.`);
    },
  };
  return { render, cartoes, limpar: () => { mes = null; mesRem = null; sem = null; }, cliques };
}
