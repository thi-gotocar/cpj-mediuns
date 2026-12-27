// Sub-aba Saúde → Meus remédios: a lista (nome, dose como está na receita e horários). Vale de hoje em diante: mudar
// não mexe nos dias que já passaram. O app só registra: não sugere remédio, dose nem horário.
//   telaRemedios(ui, glic) → { render, limpar, enviar, cliques, mudancas }; ui é o da sub-aba.

import { estado, avisar } from '../estado.js';
import { esc, toast, hoje } from '../util.js';
import { MAX_REMEDIOS, MAX_HORARIOS, MAX_NOME_REMEDIO, MAX_DOSE, medicacaoEm } from '/shared/diario.js';

const HORAS = ['06:00', '07:00', '08:00', '12:00', '14:00', '18:00', '20:00', '22:00'];
const novoId = () => Math.random().toString(36).slice(2, 10) || 'r1';

export function telaRemedios(ui, glic) {
  // id: remédio aberto ('' = novo; null = nenhum); horas: horários marcados; tirar: pedindo a confirmação.
  const rm = { id: null, horas: [], tirar: false };
  const lista = () => medicacaoEm(estado.diario?.dias, hoje());
  const rasc = (k) => ui.rasc[ui.dia]?.[k];
  function limpar() { rm.id = null; rm.horas = []; rm.tirar = false; ['rmNome', 'rmDose'].forEach((k) => { if (ui.rasc[ui.dia]) delete ui.rasc[ui.dia][k]; }); }

  function form(r) {
    const horas = [...new Set([...HORAS, ...rm.horas])].sort();
    return `<form id="f-sd-rem" class="card di-gl di-gl-form"><h3>${r ? 'Editar remédio' : 'Novo remédio'}</h3>
      <label class="field">Nome<input type="text" id="di-rmNome" data-diario="rmNome" maxlength="${MAX_NOME_REMEDIO}" value="${esc(rasc('rmNome') ?? r?.nome ?? '')}" autocomplete="off"></label>
      <label class="field"><span>Dose <span class="muted">(como está na receita; opcional)</span></span><input type="text" id="di-rmDose" data-diario="rmDose" maxlength="${MAX_DOSE}" value="${esc(rasc('rmDose') ?? r?.dose ?? '')}" placeholder="Ex.: 500 mg, 1 comprimido" autocomplete="off"></label>
      <p class="di-rot">Horários <span class="muted">(toque nos que você usa)</span></p>
      <div class="di-chips">${horas.map((h) => `<button type="button" class="di-chip" data-act="sdrmhora" data-v="${h}" aria-pressed="${rm.horas.includes(h)}">${h}</button>`).join('')}</div>
      <div class="di-add sd-outra"><input type="time" id="di-rmHora" aria-label="Outro horário"><button type="button" class="btn small" data-act="sdrmoutra">Incluir horário</button></div>
      <p class="muted di-ac-nota">${rm.horas.length ? `Todos os dias às ${rm.horas.join(', ')}.` : 'Sem horário: fica para marcar só quando precisar.'}</p>
      <div class="di-gl-bts"><button class="btn primary">Salvar</button><button type="button" class="btn" data-act="sdrmfechar">Cancelar</button></div>
      ${!r ? '' : rm.tirar ? `<p class="di-aviso">Tirar <b>${esc(r.nome)}</b> da lista? As doses já marcadas continuam nos dias.</p>
        <div class="di-gl-bts"><button type="button" class="btn danger" data-act="sdrmtirar" data-v="sim">Tirar da lista</button><button type="button" class="btn" data-act="sdrmtirar" data-v="nao">Voltar</button></div>`
    : '<button type="button" class="btn link small di-gl-parar" data-act="sdrmtirar" data-v="pedir">Não tomo mais este remédio</button>'}</form>`;
  }

  function render() {
    const L = lista();
    const corpo = L.length ? `<ul class="sd-l">${L.map((r) => `<li><button type="button" class="sd-lin" data-act="sdrmabrir" data-v="${r.id}" aria-expanded="${rm.id === r.id}">
        <span class="sd-i" aria-hidden="true">💊</span><span class="sd-n">${esc(r.nome)}${r.dose ? ` <small class="muted">${esc(r.dose)}</small>` : ''}<small class="muted">${r.horas ? r.horas.join(' · ') : 'só quando precisar'}</small></span><span class="sd-ed">Editar</span></button></li>`).join('')}</ul>`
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
    // Horário escolhido em "outro" sem tocar em Incluir: entra também.
    const outra = document.getElementById('di-rmHora')?.value;
    if (outra && !rm.horas.includes(outra)) {
      if (rm.horas.length >= MAX_HORARIOS) { toast(`Máximo de ${MAX_HORARIOS} horários por remédio.`); return; }
      rm.horas = [...rm.horas, outra].sort();
    }
    document.activeElement?.blur();
    const L = lista();
    const r = { id: rm.id || novoId(), nome, ...(dose ? { dose } : {}), ...(rm.horas.length ? { horas: rm.horas } : {}) };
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
      if (!fechou) { rm.id = id; rm.horas = [...(lista().find((r) => r.id === id)?.horas || [])]; }
      avisar();
      document.getElementById('f-sd-rem')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    },
    sdrmfechar() { limpar(); avisar(); },
    sdrmhora(el) { marcarHora(el.dataset.v); },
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
  return { render, limpar, enviar: (f) => (f.id === 'f-sd-rem' ? salvar() : undefined), cliques, mudancas: {} };
}
