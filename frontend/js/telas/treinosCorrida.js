// Corrida e caminhada (sub-aba Treinos): registra distância e tempo no dia aberto e mostra os totais por período, o gráfico, o histórico e os recordes.
// As contas ficam em shared/corrida.js. Só a própria pessoa vê; sem meta e sem comparar com os outros.
// Cronômetro: Iniciar, Pausar, Continuar e Finalizar; o tempo vai para o formulário e a pessoa só digita os km.
//   telaCorrida({ dia, rasc, dadosDe, gravar, limpar, relogio, mostrador, irPara }) → { card, aviso, contando, ultimo, escolher, fechar, salvar, digitando, cliques }
//   relogio(s) e mostrador(desde em ms): o tempo parado e o que anda sozinho (treinos.js)

import { estado, avisar } from '../estado.js';
import { esc, toast, hoje, dDM, pd } from '../util.js';
import { TIPOS_CORRIDA, ESFORCOS, FAIXAS, PERIODOS, MAX_CORRIDAS_DIA, MAX_OBS, extras, lerCorrida, textoKm, textoTempo, textoRitmo, minSeg, resumoCorridas, evolucaoRitmo, porMes, recordesBatidos, SAIDA_LONGA, segundosSaida, pausarSaida, saidaAberta, atividadeAuto, temExercicio, passarAuto } from '/shared/corrida.js';
import { energiaCorrida, MIN_COMPARAR } from '/shared/diario.js';
import { maisDias } from './diarioComum.js';
import { abrir, secao, cartao } from './treinosBloco.js';
import { graficoLinha } from './treinosGrafico.js';

const CAMPOS = ['km', 'h', 'min', 'seg'];
const NOMES = { corrida: ['corrida', 'corridas'], caminhada: ['caminhada', 'caminhadas'] };
const ATALHOS = [3, 5, 10];
const DIAS = [['S', 'segunda'], ['T', 'terça'], ['Q', 'quarta'], ['Q', 'quinta'], ['S', 'sexta'], ['S', 'sábado'], ['D', 'domingo']];
const ROTULO = { semana: 'Esta semana', mes: 'Este mês', ano: 'Este ano', tudo: 'Desde o primeiro registro' };
const DIAS_ENERGIA = 90;
const NA_TELA = 3;   // saídas recentes no bloco; as outras ficam no histórico
const mesNome = (ym) => { const s = pd(`${ym}-01`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }); return s[0].toUpperCase() + s.slice(1); };
const mesCurto = (iso) => pd(iso).toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
const vezes = (tp, n) => `${n} ${NOMES[tp][n === 1 ? 0 : 1]}`;

export function telaCorrida({ dia, rasc, dadosDe, gravar, limpar, relogio, mostrador, irPara }) {
  // O tipo na tela é o da seção aberta (treinosBloco.js). form: null ou { data, i: posição no dia (-1 = novo), tp, e: esforço, s: segundos do cronômetro, saida: veio dele }; tirar: pedindo a
  // confirmação; per: período; un: o que o gráfico mostra (m ou s); barra: a tocada (null: a atual); hist: histórico aberto; mes: o mês
  // aberto nele; rec: recordes abertos; evo: evolução aberta; fx: a faixa nela (null: a que tem mais dias); descartar: pedindo a confirmação.
  const INICIO = { form: null, tirar: false, per: 'semana', un: 'm', barra: null, hist: false, mes: null, rec: false, evo: false, fx: null, descartar: false };
  const cr = { ...INICIO };
  const dias = () => estado.diario?.dias || [];
  const doDia = (data = dia()) => dadosDe(data).corridas || [];
  const ultimoTipo = () => dias().filter((x) => x.dados.corridas?.length && x.data <= hoje()).at(-1)?.dados.corridas.at(-1).tp;
  const tipo = () => secao();
  function soltar() { cr.form = null; cr.tirar = cr.descartar = false; limpar(); }
  function fechar() { soltar(); Object.assign(cr, INICIO); }

  const botoes = (act, L, sel, rot) => `<div class="di-chips" role="group" aria-label="${rot}">${L.map(([k, n, ic]) => `<button type="button" class="di-chip" data-act="${act}" data-v="${k}" aria-pressed="${k === sel}">${ic ? `${ic} ` : ''}${n}</button>`).join('')}</div>`;
  const chips = (act, sel) => botoes(act, TIPOS_CORRIDA, sel, 'Tipo');

  function inicial(k) {
    const x = doDia(cr.form.data)[cr.form.i] || (cr.form.s ? { s: cr.form.s } : null);
    if (!x) return '';
    if (k === 'obs') return x.obs || '';
    if (k === 'km' && !x.m) return '';
    const v = { km: String(x.m / 1000).replace('.', ','), h: Math.floor(x.s / 3600), min: Math.floor(x.s / 60) % 60, seg: x.s % 60 }[k];
    return v || '';
  }
  const digitado = (k) => document.getElementById(`di-tr-cr-${k}`)?.value;
  const lido = (de) => lerCorrida(Object.fromEntries(CAMPOS.map((k) => [k, de(k)])));
  const textoVivo = (L) => (L.erro ? '– por km' : textoRitmo(L.m, L.s));
  // Sem redesenhar: o ritmo muda enquanto a pessoa digita.
  function digitando() { const el = document.getElementById('tn-cr-ritmo'); if (el) el.textContent = textoVivo(lido(digitado)); }

  function form() {
    const val = (k) => rasc(`tr-cr-${k}`) ?? inicial(k);
    const campo = (k, rot, max, ex, modo = 'numeric') => `<label class="field">${rot}<input type="text" inputmode="${modo}" id="di-tr-cr-${k}" data-diario="tr-cr-${k}" value="${esc(val(k))}" maxlength="${max}" placeholder="${ex}" autocomplete="off"></label>`;
    const novo = cr.form.i < 0, { data } = cr.form;
    return `<form id="f-tn-corrida" class="di-gl-form tn-cr-form"><p class="di-rot">${novo ? 'Registrar' : 'Corrigir'} ${data === hoje() ? 'hoje' : `em ${dDM(data)}`}</p>
      ${chips('tncrform', cr.form.tp)}
      ${campo('km', 'Distância (km)', 6, 'Ex.: 5,2', 'decimal')}
      <div class="di-chips" role="group" aria-label="Distâncias comuns">${ATALHOS.map((k) => `<button type="button" class="di-chip" data-act="tncrkm" data-v="${k}">${k} km</button>`).join('')}</div>
      <div class="ta-pl">${campo('h', 'Horas', 2, '0')}${campo('min', 'Minutos', 3, '30')}${campo('seg', 'Segundos', 2, '0')}</div>
      <p class="tn-cr-rit"><small>Ritmo</small><b id="tn-cr-ritmo" role="status">${textoVivo(lido(val))}</b></p>
      <div><p class="di-rot tn-cr-r">Esforço <span class="muted">(opcional)</span></p>${botoes('tncresf', ESFORCOS, cr.form.e, 'Esforço')}</div>
      <label class="field">Observação (opcional)<textarea id="di-tr-cr-obs" data-diario="tr-cr-obs" rows="2" maxlength="${MAX_OBS}" placeholder="Ex.: no parque, com calor">${esc(val('obs'))}</textarea></label>
      <div class="di-gl-bts"><button class="btn primary">Salvar</button><button type="button" class="btn" data-act="tncrfechar">Cancelar</button></div>
      ${novo ? '' : cr.tirar ? `<p class="di-aviso">Excluir este registro?</p><div class="di-gl-bts"><button type="button" class="btn danger" data-act="tncrtirar" data-v="sim">Excluir</button><button type="button" class="btn" data-act="tncrtirar" data-v="nao">Voltar</button></div>`
    : '<button type="button" class="btn link small di-gl-parar" data-act="tncrtirar" data-v="pedir">Excluir registro</button>'}</form>`;
  }

  function comparar(R) {
    if (cr.per === 'tudo') return '';
    const antes = R.antes[cr.per], dif = R[cr.per].m - antes.m;
    if (!antes.m) return '';
    if (cr.per === 'semana') {
      if (dif > 0) return `<p class="tn-cr-cmp sobe">▲ ${textoKm(dif)} a mais que na semana passada</p>`;
      return `<p class="tn-cr-cmp">${dif ? `Faltam ${textoKm(-dif)} para igualar a semana passada (${textoKm(antes.m)})` : 'Igual à semana passada'}</p>`;
    }
    const ate = `${cr.per === 'mes' ? 'no mês passado' : 'no ano passado'} até esta data`;
    if (!dif) return `<p class="tn-cr-cmp">Igual ao que tinha ${ate}</p>`;
    return `<p class="tn-cr-cmp${dif > 0 ? ' sobe' : ''}">${dif > 0 ? '▲ ' : ''}${textoKm(Math.abs(dif))} a ${dif > 0 ? 'mais' : 'menos'} que ${ate}</p>`;
  }
  function semana(R) {
    const foi = DIAS.filter((_, i) => R.diasSemana[i]).map(([, n]) => n);
    return `<ol class="tn-cr-dias" role="img" aria-label="${foi.length ? `Dias com registro: ${foi.join(', ')}` : 'Nenhum dia com registro nesta semana'}">${DIAS.map(([l], i) => `<li class="${R.diasSemana[i] ? 'foi' : ''}">${l}</li>`).join('')}</ol>`;
  }
  function destaque(R, tp) {
    const x = R[cr.per], col = (r, v) => `<div><small>${r}</small><b>${v}</b></div>`;
    return `<div class="tn-cr-sem"><small>${ROTULO[cr.per]}</small><b class="tn-cr-km">${textoKm(x.m)}</b>
        ${x.n ? `<div class="tn-cr-cols">${col('Tempo', textoTempo(x.s))}${col('Ritmo médio', textoRitmo(x.m, x.s))}${col(NOMES[tp][1], x.n)}</div>` : '<span>Nada registrado ainda.</span>'}
        ${comparar(R)}${cr.per === 'semana' ? semana(R) : ''}
        ${cr.per === 'semana' && R.seguidas > 1 ? `<p class="tn-cr-seg">🔥 ${R.seguidas} semanas seguidas</p>` : ''}</div>`;
  }
  // Tocar numa barra mostra os números dela embaixo.
  function grafico(R, tp) {
    const S = R.grafico[cr.per], un = cr.un, maior = Math.max(...S.map((x) => x[un]));
    if (S.filter((x) => x.n).length < 2) return '';
    const nome = { semana: (x) => `Semana de ${dDM(x.ini)}`, mes: (x) => mesNome(x.ini.slice(0, 7)) }[cr.per] || ((x) => x.ini.slice(0, 4));
    const pe = { semana: (x) => dDM(x.ini), mes: (x) => mesCurto(x.ini) }[cr.per] || ((x) => x.ini.slice(0, 4));
    const valor = (x) => { const v = un === 'm' ? x.m / 1000 : x.s / 3600; return v.toLocaleString('pt-BR', { maximumFractionDigits: v < 100 ? 1 : 0 }); };
    const texto = (x) => (x.n ? `${textoKm(x.m)} · ${textoTempo(x.s)} · ${textoRitmo(x.m, x.s)} · ${vezes(tp, x.n)}` : 'nada registrado');
    const sel = S[cr.barra] ? cr.barra : S.length - 1;
    return `<div class="tn-cr-graf"><div class="tn-cr-gt"><p class="di-rot">${{ semana: 'Por semana', mes: 'Por mês' }[cr.per] || 'Por ano'} <span class="muted">(${un === 'm' ? 'km' : 'horas'})</span></p>${botoes('tncrun', [['m', 'Km'], ['s', 'Tempo']], un, 'O que o gráfico mostra')}</div>
      <ol class="tn-cr-bars" style="grid-template-columns:repeat(${S.length},minmax(0,1fr))">${S.map((x, i) => `<li><button type="button" data-act="tncrbarra" data-i="${i}" aria-pressed="${i === sel}" aria-label="${nome(x)}: ${texto(x)}">
        <b>${x.n ? valor(x) : ''}</b><i style="height:${x.n ? Math.max(4, Math.round(x[un] / maior * 72)) : 2}px"></i><small>${pe(x)}</small></button></li>`).join('')}</ol>
      <p class="tn-cr-det" role="status"><b>${nome(S[sel])}</b> ${texto(S[sel])}</p></div>`;
  }
  function linha(x) {
    const esf = ESFORCOS.find(([k]) => k === x.e)?.[1];
    return `<li><button type="button" class="sd-lin" data-act="tncreditar" data-d="${x.data}" data-i="${x.i}"><span class="sd-n">${TIPOS_CORRIDA.find(([k]) => k === x.tp)[2]} ${textoKm(x.m)} em ${textoTempo(x.s)}<small class="muted">${x.data === hoje() ? 'Hoje' : `${dDM(x.data)}/${x.data.slice(2, 4)}`} · ${textoRitmo(x.m, x.s)}${esf ? ` · esforço ${esf.toLowerCase()}` : ''}${x.obs ? `<br>${esc(x.obs)}` : ''}</small></span><span class="sd-ed">Corrigir</span></button></li>`;
  }
  const lista = (L) => `<ul class="sd-l">${L.map(linha).join('')}</ul>`;
  // Outro dia aberto: o que foi feito nele, dos dois tipos. O de hoje já aparece nas últimas.
  function diaAberto() {
    const L = doDia();
    return dia() === hoje() || !L.length ? '' : `<div><p class="di-rot tn-cr-r">Dia ${dDM(dia())}</p>${lista(L.map((x, i) => ({ ...x, i, data: dia() })))}</div>`;
  }
  function ultimas(R) {
    return `<div><p class="di-rot tn-cr-r">${R.total > 1 ? 'Últimas saídas' : 'Última saída'}</p>${lista(R.recentes.slice(0, NA_TELA))}
      ${R.total > NA_TELA ? `<button type="button" class="btn small tn-cr-todas" data-act="tncrhist">Ver todas (${R.total})</button>` : ''}</div>`;
  }
  function recordes(R) {
    if (R.total < 2) return '';
    const item = (r, x, t) => `<li><span class="sd-n">🏅 ${r}<small class="muted">${textoKm(x.m)} em ${dDM(x.data)}/${x.data.slice(2, 4)}</small></span><b class="sd-v">${t}</b></li>`;
    return `<div><button type="button" class="btn small tn-cr-todas" data-act="tncrrec" aria-expanded="${cr.rec}">🏅 Recordes ${cr.rec ? '▴' : '▾'}</button>
      ${cr.rec ? `<ul class="sd-l tn-cr-rec">${item('Maior distância', R.longe, textoKm(R.longe.m))}${R.ritmos.map((x) => item(`Melhor ritmo, ${FAIXAS[x.faixa][1]}`, x, textoRitmo(x.m, x.s))).join('')}</ul>` : ''}</div>`;
  }
  // Só mostra: não diz se correr é a causa da energia.
  function energia(tp) {
    const E = energiaCorrida(dias(), tp, { desde: maisDias(hoje(), 1 - DIAS_ENERGIA), ate: hoje() });
    const nota = (t) => `<p class="muted di-ac-nota">${t}</p>`, titulo = `<p class="di-rot tn-cr-r">${NOMES[tp][0][0].toUpperCase()}${NOMES[tp][0].slice(1)} e energia <span class="muted">(últimos ${DIAS_ENERGIA} dias)</span></p>`;
    if (!E.ok) return `<div>${titulo}${nota(`Marque a energia no Diário para comparar. Dias com energia marcada: ${Math.min(E.nCom, MIN_COMPARAR)} de ${MIN_COMPARAR} com ${NOMES[tp][0]} e ${Math.min(E.nSem, MIN_COMPARAR)} de ${MIN_COMPARAR} sem.`)}</div>`;
    const barra = (r, v, n, cls) => `<div class="di-ac-l"><span class="di-ac-nome">${r} <small class="muted">${n} dias</small></span><span class="di-ac-trilho"><span class="di-ac-barra ${cls}" style="width:${Math.round(v / 5 * 100)}%"></span></span><b class="di-ac-v">${v.toLocaleString('pt-BR')}</b></div>`;
    return `<div class="tn-cr-en">${titulo}${barra('Com', E.com, E.nCom, 'en')}${barra('Sem', E.sem, E.nSem, 'en sem')}${nota('Energia média do dia no seu Diário, de 1 a 5. "Sem" são os dias sem corrida nem caminhada.')}</div>`;
  }
  function evolucao(tp) {
    const E = evolucaoRitmo(dias(), tp, hoje());
    if (!E.length) return '';
    const e = E.find((x) => x.faixa === cr.fx) || E.reduce((a, x) => (x.pontos.length > a.pontos.length ? x : a));
    const nome = FAIXAS[e.faixa][1];
    const mudou = e.dif === null ? '' : e.dif ? `<p class="tn-cr-det"><b>${minSeg(Math.abs(e.dif))} por km mais ${e.dif > 0 ? 'rápido' : 'lento'}</b>, dos 3 primeiros dias para os 3 últimos.</p>` : '<p class="tn-cr-det">Mesmo ritmo dos 3 primeiros dias para os 3 últimos.</p>';
    return `<div><button type="button" class="btn small tn-cr-todas" data-act="tncrevo" aria-expanded="${cr.evo}">📈 Evolução do ritmo ${cr.evo ? '▴' : '▾'}</button>
      ${cr.evo ? `<div class="tn-cr-evo">${botoes('tncrfx', E.map((x) => [x.faixa, FAIXAS[x.faixa][1]]), e.faixa, 'Faixa de distância')}${graficoLinha(e.pontos, `Ritmo de ${nome}`, 'por km', { fmt: minSeg, inverte: true })}${mudou}
        <p class="muted di-ac-nota">Minutos por km, o melhor de cada dia. Quanto mais alto no gráfico, mais rápido.</p></div>` : ''}</div>`;
  }
  function historico(R, tp) {
    const M = porMes(R.recentes), aberto = cr.mes ?? M[0]?.mes;
    return `<div class="tn-cr-gt"><p class="di-rot">Histórico de ${NOMES[tp][1]}</p><button type="button" class="btn small" data-act="tncrhist">Voltar</button></div>
      ${M.map((g) => `<div><button type="button" class="tn-cr-mes" data-act="tncrmes" data-v="${g.mes}" aria-expanded="${g.mes === aberto}"><b>${mesNome(g.mes)}</b><span>${textoKm(g.m)} · ${vezes(tp, g.n)} ${g.mes === aberto ? '▴' : '▾'}</span></button>${g.mes === aberto ? lista(g.itens) : ''}</div>`).join('')}`;
  }
  // ---------- cronômetro ----------
  const aberta = () => saidaAberta(dias(), hoje());
  const contando = () => (aberta()?.x.ini ? aberta().x.tp : '');
  const icone = (tp) => TIPOS_CORRIDA.find(([k]) => k === tp)[2];
  const tempo = (x) => (x.ini ? mostrador(x.ini - (x.s || 0) * 1000) : `<b class="tn-rel">${relogio(x.s)}</b>`);
  function cronometro({ data, x }) {
    const quando = data === hoje() ? '' : ` · começou em ${dDM(data)}`;
    return `<div class="tn-cr-cron" id="tn-cr-cron"><small>${icone(x.tp)} ${NOMES[x.tp][0][0].toUpperCase()}${NOMES[x.tp][0].slice(1)} ${x.ini ? 'em andamento' : 'em pausa'}${quando}</small>${tempo(x)}
      ${cr.descartar ? '<p class="di-aviso">Descartar este tempo?</p><div class="di-gl-bts"><button type="button" class="btn danger" data-act="tncrdesc" data-v="sim">Descartar</button><button type="button" class="btn" data-act="tncrdesc" data-v="nao">Voltar</button></div>'
    : `<div class="di-gl-bts"><button type="button" class="btn primary" data-act="tncrfim">Finalizar</button><button type="button" class="btn" data-act="tncrpausa">${x.ini ? 'Pausar' : 'Continuar'}</button></div>
      ${x.ini ? '' : '<button type="button" class="btn link small" data-act="tncrdesc" data-v="pedir">Descartar</button>'}`}</div>`;
  }
  // No topo da aba, quando a seção dele não está aberta.
  function aviso() {
    const A = aberta();
    return A && secao() !== A.x.tp && !(cr.form?.saida && cr.form.tp === secao()) ? `<div class="card di-gl tn-corre"><div class="tn-tempo"><span>${icone(A.x.tp)} ${tempo(A.x)}${A.x.ini ? '' : ' <small>em pausa</small>'}</span><button type="button" class="btn" data-act="tncrver">Abrir</button></div></div>` : '';
  }
  // Com o cronômetro aberto, os botões dele tomam o lugar destes (menos em outro dia, que é para anotar o que passou).
  function registrar(tp) {
    if (doDia().length >= MAX_CORRIDAS_DIA || (dia() === hoje() && aberta())) return '';
    const novo = (cls, txt) => `<button type="button" class="btn${cls} tn-cr-novo" data-act="tncrnovo">${txt}</button>`;
    if (dia() !== hoje()) return novo(' primary', `＋ Registrar ${NOMES[tp][0]} em ${dDM(dia())}`);
    return `<div class="tn-cr-ir"><button type="button" class="btn primary" data-act="tncrini">▶ Iniciar ${NOMES[tp][0]}</button>${novo('', '＋ Registrar')}</div>`;
  }
  // O botão e o que foi feito vêm antes: registrar é o que se faz toda vez.
  function numeros(tp) {
    const R = resumoCorridas(dias(), tp, hoje());
    if (!R.total) return `<p class="muted di-ac-vazio">Anote a primeira ${NOMES[tp][0]}: a distância e o tempo. O app soma a semana, o mês e o ano para você.</p>${registrar(tp)}${diaAberto()}`;
    if (cr.hist) return historico(R, tp);
    return `${registrar(tp)}${diaAberto()}${botoes('tncrper', PERIODOS, cr.per, 'Período')}${destaque(R, tp)}${grafico(R, tp)}${ultimas(R)}${evolucao(tp)}${recordes(R)}${energia(tp)}`;
  }
  function card() {
    const tp = tipo(), A = aberta();
    const [, n, ic] = TIPOS_CORRIDA.find(([k]) => k === tp);
    return cartao(`${ic} ${n}`, cr.form?.tp === tp ? form() : `${A?.x.tp === tp ? cronometro(A) : ''}${numeros(tp)}`, 'di-gl-card');
  }

  // Trocou de seção pelo botão. Registro novo que já estava sendo digitado continua, no tipo escolhido.
  function escolher(tp) {
    if (cr.form?.i < 0) { if (!cr.form.saida) cr.form.tp = tp; } else soltar();
    Object.assign(cr, { hist: false, barra: null, mes: null, fx: null });
  }

  async function salvar() {
    if (!cr.form) return;
    const L = lido(digitado), { data, i, tp, e, saida } = cr.form;
    if (L.erro) { toast(L.erro); document.getElementById(`di-tr-cr-${L.campo}`)?.focus(); return; }
    if (i < 0 && doDia(data).length >= MAX_CORRIDAS_DIA) { toast(`Máximo de ${MAX_CORRIDAS_DIA} registros por dia.`); return; }
    const novo = { tp, m: L.m, s: L.s, ...extras({ e, obs: digitado('obs') }) };
    const bateu = i < 0 ? recordesBatidos(dias(), novo) : {};
    document.activeElement?.blur();
    const ok = await gravar(data, (d) => {
      const C = d.corridas || [];
      if (i < 0) {
        if (!d.habitos?.atividade && !temExercicio(d)) { d.habitos = { ...(d.habitos || {}), atividade: true }; novo.auto = true; }
        C.push(novo);
        if (saida) delete d.saida;
      } else C[i] = { ...novo, ...(C[i].auto ? { auto: true } : {}) };
      d.corridas = C;
    });
    if (!ok) return;
    soltar();
    abrir(tp);
    const medalhas = [bateu.distancia && `maior distância, ${textoKm(L.m)}`, bateu.faixa && `melhor ritmo de ${bateu.faixa}, ${textoRitmo(L.m, L.s)}`].filter(Boolean);
    toast(medalhas.length ? `🏅 Novo recorde: ${medalhas.join(' e ')}!` : i < 0 ? `${textoKm(L.m)} registrados. Boa!` : 'Corrigido.');
    avisar();
  }

  const cliques = {
    tncrevo() { cr.evo = !cr.evo; avisar(); },
    tncrfx(el) { cr.fx = Number(el.dataset.v); avisar(); },
    tncrper(el) { cr.per = el.dataset.v; cr.barra = null; avisar(); },
    tncrun(el) { cr.un = el.dataset.v; avisar(); },
    tncrbarra(el) { cr.barra = Number(el.dataset.i); avisar(); },
    tncrhist() { cr.hist = !cr.hist; cr.mes = null; avisar(); },
    // '' = todos fechados.
    tncrmes(el) { cr.mes = el.getAttribute('aria-expanded') === 'true' ? '' : el.dataset.v; avisar(); },
    tncrrec() { cr.rec = !cr.rec; avisar(); },
    tncrkm(el) { const c = document.getElementById('di-tr-cr-km'); c.value = el.dataset.v; c.dispatchEvent(new Event('input', { bubbles: true })); },
    tncresf(el) { cr.form.e = cr.form.e === el.dataset.v ? undefined : el.dataset.v; avisar(); },
    tncrnovo() { limpar(); cr.form = { data: dia(), i: -1, tp: tipo() }; avisar(); document.getElementById('di-tr-cr-km')?.focus(); },
    tncreditar(el) { const i = Number(el.dataset.i), data = el.dataset.d, x = doDia(data)[i]; limpar(); abrir(x.tp); cr.tirar = false; cr.form = { data, i, tp: x.tp, e: x.e }; avisar(); document.getElementById('f-tn-corrida')?.scrollIntoView({ block: 'nearest' }); },
    tncrini() {
      if (aberta()) return;
      gravar(hoje(), (d) => { d.saida = { tp: tipo(), ini: Date.now() }; });
    },
    tncrpausa() {
      const A = aberta();
      if (A) gravar(A.data, (d) => { d.saida = A.x.ini ? pausarSaida(A.x, Date.now()) : { ...A.x, ini: Date.now() }; });
    },
    // Para o relógio e leva o tempo ao formulário; Cancelar volta para a pausa, sem perder o tempo.
    tncrfim() {
      const A = aberta();
      if (!A) return;
      const x = pausarSaida(A.x, Date.now()), longa = x.s > SAIDA_LONGA;
      soltar();
      cr.form = { data: A.data, i: -1, tp: x.tp, s: longa ? 0 : x.s, saida: true };
      if (A.x.ini) gravar(A.data, (d) => { d.saida = x; }); else avisar();
      if (longa) toast('Esqueceu de finalizar? Escreva quanto tempo durou.');
      document.getElementById('f-tn-corrida')?.scrollIntoView({ block: 'nearest' });
      document.getElementById('di-tr-cr-km')?.focus();
    },
    async tncrdesc(el) {
      const A = aberta();
      cr.descartar = el.dataset.v === 'pedir';
      if (el.dataset.v !== 'sim' || !A) { avisar(); return; }
      if (await gravar(A.data, (d) => { delete d.saida; })) toast('Tempo descartado.');
    },
    tncrver() { if (dia() !== hoje()) irPara(hoje()); const tp = cr.form?.saida ? cr.form.tp : aberta()?.x.tp; if (!tp) return; abrir(tp); avisar(); document.getElementById('tn-cr-cron')?.scrollIntoView({ block: 'center' }); },
    tncrform(el) { cr.form.tp = el.dataset.v; abrir(el.dataset.v); avisar(); },
    tncrfechar() { soltar(); avisar(); },
    async tncrtirar(el) {
      if (el.dataset.v !== 'sim') { cr.tirar = el.dataset.v === 'pedir'; avisar(); return; }
      const { data, i } = cr.form;
      soltar();
      if (await gravar(data, (d) => {
        const auto = atividadeAuto(d);
        d.corridas = (d.corridas || []).filter((_, j) => j !== i);
        if (!d.corridas.length) delete d.corridas;
        passarAuto(d, auto);
      })) toast('Registro excluído.');
    },
  };
  return { card, aviso, contando, ultimo: ultimoTipo, escolher, fechar, salvar, digitando, cliques };
}
