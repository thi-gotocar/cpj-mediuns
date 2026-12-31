// Sub-aba Saúde → Meus remédios: a lista (nome, dose como está na receita e horários). Vale de hoje em diante: mudar
// não mexe nos dias que já passaram. O app só registra: não sugere remédio, dose nem horário.
//   telaRemedios(ui, glic) → { render, limpar, enviar, cliques, mudancas }; ui é o da sub-aba.

import { estado, avisar } from '../estado.js';
import { esc, toast, hoje, dDM } from '../util.js';
import { MAX_REMEDIOS, MAX_HORARIOS, MAX_NOME_REMEDIO, MAX_DOSE, INTERVALOS_DOSE, horasDoIntervalo, intervaloDasHoras, medicacaoEm } from '/shared/diario.js';

const HORAS = ['06:00', '07:00', '08:00', '12:00', '14:00', '18:00', '20:00', '22:00'];
const novoId = () => Math.random().toString(36).slice(2, 10) || 'r1';

export function telaRemedios(ui, glic) {
  // id: remédio aberto ('' = novo; null = nenhum); horas: horários marcados; prim: primeira dose do intervalo; tirar: pedindo a confirmação.
  const PRIMEIRA = '08:00';
  const rm = { id: null, horas: [], prim: PRIMEIRA, tirar: false };
  const lista = () => medicacaoEm(estado.diario?.dias, hoje());
  const rasc = (k) => ui.rasc[ui.dia]?.[k];
  function limpar() { rm.id = null; rm.horas = []; rm.prim = PRIMEIRA; rm.tirar = false; ['rmNome', 'rmDose', 'rmIni', 'rmFim'].forEach((k) => { if (ui.rasc[ui.dia]) delete ui.rasc[ui.dia][k]; }); }

  function form(r) {
    const cada = intervaloDasHoras(rm.horas);
    const horas = [...new Set([...HORAS, ...rm.horas])].sort();
    return `<form id="f-sd-rem" class="card di-gl di-gl-form"><h3>${r ? 'Editar remédio' : 'Novo remédio'}</h3>
      <label class="field">Nome<input type="text" id="di-rmNome" data-diario="rmNome" maxlength="${MAX_NOME_REMEDIO}" value="${esc(rasc('rmNome') ?? r?.nome ?? '')}" autocomplete="off"></label>
      <label class="field"><span>Dose <span class="muted">(como está na receita; opcional)</span></span><input type="text" id="di-rmDose" data-diario="rmDose" maxlength="${MAX_DOSE}" value="${esc(rasc('rmDose') ?? r?.dose ?? '')}" placeholder="Ex.: 500 mg, 1 comprimido" autocomplete="off"></label>
      <p class="di-rot">De quantas em quantas horas? <span class="muted">(se for por intervalo)</span></p>
      <div class="di-chips">${INTERVALOS_DOSE.map((n) => `<button type="button" class="di-chip" data-act="sdrmcada" data-v="${n}" aria-pressed="${cada === n}">${n} em ${n} h</button>`).join('')}</div>
      <label class="field">Primeira dose<input type="time" id="di-rmPrim" data-act="sdrmprim" value="${rm.prim}"></label>
      <p class="di-rot">Horários <span class="muted">(ou toque nos que você usa)</span></p>
      <div class="di-chips">${horas.map((h) => `<button type="button" class="di-chip" data-act="sdrmhora" data-v="${h}" aria-pressed="${rm.horas.includes(h)}">${h}</button>`).join('')}</div>
      <div class="di-add sd-outra"><input type="time" id="di-rmHora" aria-label="Outro horário"><button type="button" class="btn small" data-act="sdrmoutra">Incluir horário</button></div>
      <p class="muted di-ac-nota">${rm.horas.length ? `${cada ? `De ${cada} em ${cada} horas, todos` : 'Todos'} os dias: ${rm.horas.join(', ')}.${cada && rm.horas[0] < '05:00' ? ' Tem dose de madrugada; para mudar, troque a primeira dose.' : ''}` : 'Sem horário: fica para marcar só quando precisar.'}</p>
      <p class="di-rot">Tem prazo? <span class="muted">(opcional; ex.: antibiótico por 7 dias)</span></p>
      <div class="sd-pr">${[['rmIni', 'ini', 'Início'], ['rmFim', 'fim', 'Último dia']].map(([k, c, t]) => `<label class="field">${t}<input type="date" id="di-${k}" data-diario="${k}" value="${esc(rasc(k) ?? r?.[c] ?? '')}"></label>`).join('')}</div>
      <div class="di-gl-bts"><button class="btn primary">Salvar</button><button type="button" class="btn" data-act="sdrmfechar">Cancelar</button></div>
      ${!r ? '' : rm.tirar ? `<p class="di-aviso">Tirar <b>${esc(r.nome)}</b> da lista? As doses já marcadas continuam nos dias.</p>
        <div class="di-gl-bts"><button type="button" class="btn danger" data-act="sdrmtirar" data-v="sim">Tirar da lista</button><button type="button" class="btn" data-act="sdrmtirar" data-v="nao">Voltar</button></div>`
    : '<button type="button" class="btn link small di-gl-parar" data-act="sdrmtirar" data-v="pedir">Não tomo mais este remédio</button>'}</form>`;
  }

  // "de 02/01 a 08/01", "até 08/01", "terminou em 08/01"…
  const prazo = ({ ini, fim }) => (fim && fim < hoje() ? `terminou em ${dDM(fim)}` : ini > hoje() ? `começa em ${dDM(ini)}${fim ? `, até ${dDM(fim)}` : ''}` : fim ? `${ini ? `de ${dDM(ini)} a` : 'até'} ${dDM(fim)}` : ini ? `desde ${dDM(ini)}` : '');
  const quando = (H) => { const n = intervaloDasHoras(H); return H ? `${n ? `${n} em ${n} h: ` : ''}${H.join(' · ')}` : 'só quando precisar'; };
  function render() {
    const L = lista();
    const corpo = L.length ? `<ul class="sd-l">${L.map((r) => `<li><button type="button" class="sd-lin" data-act="sdrmabrir" data-v="${r.id}" aria-expanded="${rm.id === r.id}">
        <span class="sd-i" aria-hidden="true">💊</span><span class="sd-n">${esc(r.nome)}${r.dose ? ` <small class="muted">${esc(r.dose)}</small>` : ''}<small class="muted">${quando(r.horas)}${prazo(r) ? `<br>${prazo(r)}` : ''}</small></span><span class="sd-ed">Editar</span></button></li>`).join('')}</ul>`
      : '<p class="muted di-ac-vazio">Nenhum remédio na lista.</p>';
    const aberto = rm.id === null ? null : L.find((r) => r.id === rm.id);
    return `<div class="card di-gl"><div class="grp-h"><h2>💊 Meus remédios</h2>${L.length ? `<span class="count">${L.length}</span>` : ''}</div>
      <p class="muted di-ac-nota">Cadastre uma vez: eles aparecem no seu dia para marcar com um toque. Mudanças valem de hoje em diante.</p>${corpo}
      ${rm.id !== '' && !aberto && L.length < MAX_REMEDIOS ? '<button type="button" class="btn primary di-mais" data-act="sdrmabrir" data-v="">＋ Adicionar remédio</button>' : ''}</div>
      ${rm.id === '' || aberto ? form(aberto) : ''}
      <p class="muted di-ac-nota sd-pe">Siga sempre a receita do seu médico. O app só ajuda a lembrar o que foi tomado e não envia aviso na hora do remédio.</p>`;
  }

  const gravar = (L, aviso) => glic.gravar(hoje(), (d) => { d.medicacao = L; }).then((ok) => { if (ok) { limpar(); toast(aviso); avisar(); } });
  async function salvar() {
    const nome = document.getElementById('di-rmNome')?.value.replace(/\s+/g, ' ').trim();
    const dose = document.getElementById('di-rmDose')?.value.replace(/\s+/g, ' ').trim();
    if (!nome) { toast('Escreva o nome do remédio.'); document.getElementById('di-rmNome')?.focus(); return; }
    const ini = document.getElementById('di-rmIni')?.value, fim = document.getElementById('di-rmFim')?.value;
    if (ini && fim && fim < ini) { toast('O último dia não pode ser antes do início.'); document.getElementById('di-rmFim').focus(); return; }
    // Horário escolhido em "outro" sem tocar em Incluir: entra também.
    const outra = document.getElementById('di-rmHora')?.value;
    if (outra && !rm.horas.includes(outra)) {
      if (rm.horas.length >= MAX_HORARIOS) { toast(`Máximo de ${MAX_HORARIOS} horários por remédio.`); return; }
      rm.horas = [...rm.horas, outra].sort();
    }
    document.activeElement?.blur();
    const L = lista();
    const r = { id: rm.id || novoId(), nome, ...(dose ? { dose } : {}), ...(rm.horas.length ? { horas: rm.horas } : {}), ...(ini ? { ini } : {}), ...(fim ? { fim } : {}) };
    await gravar(rm.id ? L.map((x) => (x.id === rm.id ? r : x)) : [...L, r], 'Remédio salvo.');
  }
  function marcarHora(h) {
    if (!rm.horas.includes(h) && rm.horas.length >= MAX_HORARIOS) { toast(`Máximo de ${MAX_HORARIOS} horários por remédio.`); return; }
    rm.horas = (rm.horas.includes(h) ? rm.horas.filter((x) => x !== h) : [...rm.horas, h]).sort();
    avisar();
  }

  const cliques = {
    sdrmabrir(el) {
      const id = el.dataset.v, fechou = rm.id === id;
      limpar();
      if (!fechou) { rm.id = id; rm.horas = [...(lista().find((r) => r.id === id)?.horas || [])]; rm.prim = rm.horas.find((h) => h >= '05:00') || rm.horas[0] || PRIMEIRA; }
      avisar();
      document.getElementById('f-sd-rem')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    },
    sdrmfechar() { limpar(); avisar(); },
    sdrmhora(el) { marcarHora(el.dataset.v); },
    // Escolher o intervalo troca os horários; tocar de novo no mesmo limpa.
    sdrmcada(el) {
      const n = Number(el.dataset.v);
      rm.prim = document.getElementById('di-rmPrim')?.value || rm.prim;
      rm.horas = intervaloDasHoras(rm.horas) === n ? [] : horasDoIntervalo(rm.prim, n);
      avisar();
    },
    sdrmoutra() {
      const h = document.getElementById('di-rmHora')?.value;
      if (!h) { toast('Escolha a hora.'); return; }
      if (!rm.horas.includes(h)) marcarHora(h);
    },
    sdrmtirar(el) {
      if (el.dataset.v === 'sim') { gravar(lista().filter((r) => r.id !== rm.id), 'Remédio tirado da lista.'); return; }
      rm.tirar = el.dataset.v === 'pedir';
      avisar();
    },
  };
  const mudancas = {
    sdrmprim(el) {
      if (!el.value) return;
      const n = intervaloDasHoras(rm.horas);
      rm.prim = el.value;
      if (n) { rm.horas = horasDoIntervalo(rm.prim, n); avisar(); }
    },
  };
  return { render, limpar, enviar: (f) => (f.id === 'f-sd-rem' ? salvar() : undefined), cliques, mudancas };
}
