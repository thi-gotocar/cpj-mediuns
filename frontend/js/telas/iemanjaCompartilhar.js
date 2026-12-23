// Iemanjá: imagens e textos para compartilhar (pessoas, itens, presença, transporte, resumo) e as janelas deles.

import { estado, avisar } from '../estado.js';
import { esc, toast, baixar, podeCompartilharImagem, compartilharImagem } from '../util.js';
import { porListaIemanja, itensPendentes } from '/shared/iemanja.js';
import { gerarImagemPessoas, gerarImagemOferenda, gerarImagemResumo } from '../imagemOferenda.js';
import { dataBR, qtdAntes } from '/shared/oferendas.js';
import { textoCompartilhar } from './oferendaComum.js';
import { ICONE_WHATS } from './giraComum.js';
import { ui, icone, nomeGrupo, temItemNo, paraCompartilhar, sitFesta, temFesta, grupoDe, eventoAberto } from './iemanjaComum.js';

const arquivo = (g) => nomeGrupo(g).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-');

// Abre o compartilhar do aparelho com o PNG; onde não der, baixa a imagem.
function compartilharPng(blob, nome, titulo) {
  if (podeCompartilharImagem(blob, nome)) {
    compartilharImagem(blob, nome, titulo);
  } else {
    baixar(blob, nome);
    toast('Imagem salva no aparelho.');
  }
}

// Dados da imagem "Lista pessoas" de um grupo (a mesma do botão do grupo e do "todos os grupos" do Sorteio).
// Com status (escolhido na janela "de qual oferenda?"): cada nome leva a situação na Festa de Iemanjá.
const STATUS_IMG = { pago: 'Pago', diferenca: 'Falta diferença', pendente: 'Pendente', sem: 'Sem link' };

const nomeImg = (m) => {
  const s = ui.comStatus && STATUS_IMG[sitFesta(m.chave)];
  return s ? { nome: m.nome, status: [[s, s === STATUS_IMG.pago]] } : m.nome;
};

const dadosPessoas = (ev, g) => ({ titulo: `${ev.nome} · ${nomeGrupo(g)}`, data: ev.data, responsavel: g.responsavel,
  ...(ui.comStatus ? { rotulo: 'PESSOAS DO GRUPO · PAGAMENTO DA FESTA' } : {}),
  listas: porListaIemanja(g.membros).map(([lista, ms]) => [lista, ms.map(nomeImg)]) });

// Imagem do bloco Pessoas do grupo, separada por resposta (Vai / Não vai / Não respondeu): o aviso de quem não vai com
// item pendente, o pagamento da festa (como na tela: quem não vai só mostra se pagou) e os itens de cada pessoa (✓ = recebido).
const RESPOSTAS_IMG = [['Vai', true], ['Não vai', false], ['Não respondeu', null]];

const statusImg = (g, m, comPagamento) => {
  const s = comPagamento ? sitFesta(m.chave) : null;
  const st = [
    ...(m.vai === false && itensPendentes(g.itens, m.chave).length ? [['Item pendente', false, '#b3322e']] : []),
    ...(STATUS_IMG[s] && (m.vai !== false || s === 'pago') ? [[`Festa: ${STATUS_IMG[s]}`, s === 'pago']] : []),
  ];
  return st.length ? st : undefined;
};

const itensImg = (g, m) => g.itens.flatMap((i) => {
  const d = i.doacoes.find((x) => x.chave === m.chave);
  return d ? [`${qtdAntes(d.quantidade, i.unidade)} ${i.nome}${i.entregue ? ' ✓' : ''}`] : [];
});

const dadosPresenca = (ev, g, comPagamento) => ({ todos: g.itens.filter((i) => i.todos).map((i) => `${qtdAntes(i.quantidade, i.unidade)} ${i.nome}${i.entregue ? ' ✓' : ''}`),
  titulo: `${ev.nome} · ${nomeGrupo(g)}`, data: ev.data, responsavel: g.responsavel, rotulo: 'PESSOAS DO GRUPO · PRESENÇA',
  listas: RESPOSTAS_IMG.map(([titulo, vai]) => [titulo, g.membros.filter((m) => (m.vai ?? null) === vai)
    .map((m) => ({ nome: m.nome, status: statusImg(g, m, comPagamento), itens: itensImg(g, m) }))]).filter(([, ps]) => ps.length) });

// ---------- Listas de todas as oferendas — uma imagem por grupo, compartilhadas de uma vez ----------
// tipo 'pessoas' (Lista de pessoas) ou 'itens' (Lista de itens). As imagens são feitas quando a janela abre:
// o compartilhar do celular só funciona logo depois de um toque.
const gruposComGente = (ev) => ev.grupos.filter((g) => g.membros.length);

const transportesComGente = (ev) => (ev.transportes || []).filter((t) => t.pessoas.length);

const dadosTransporte = (ev, t) => ({ titulo: `${ev.nome} · ${t.descricao}`, data: ev.data, responsavel: t.responsavel, rotulo: 'TRANSPORTE',
  listas: porListaIemanja(t.pessoas).map(([lista, ps]) => [lista, ps.map((p) => ({ nome: p.nome, status: [[p.pago ? 'Pago' : 'Não pago', p.pago], [p.pulseira ? 'Pulseira ok' : 'Pulseira pendente', p.pulseira]] }))]) });

const gruposComItens = (ev) => ev.grupos.filter((g) => g.itens.length);

const gruposPara = (ev, tipo) => (tipo === 'itens' ? gruposComItens(ev) : gruposComGente(ev));

const dadosDe = (ev, g, tipo) => (tipo === 'itens' ? paraCompartilhar(ev, g) : dadosPessoas(ev, g));

const tipoTodas = () => ui.todas?.tipo || 'pessoas';

const chaveTodas = (ev) => JSON.stringify([tipoTodas(), ...gruposPara(ev, tipoTodas()).map((g) => dadosDe(ev, g, tipoTodas())),
  ...(tipoTodas() === 'pessoas' ? transportesComGente(ev).map((t) => dadosTransporte(ev, t)) : [])]);

const todasProntas = (ev) => !!(ui.todas?.imgs && ui.todas.key === chaveTodas(ev));

async function prepararTodas(ev) {
  if (!ev || todasProntas(ev) || ui.todas.gerando) return;
  ui.todas.gerando = true;
  const key = chaveTodas(ev);
  const tipo = tipoTodas();
  try {
    const imgs = [];
    for (const g of gruposPara(ev, tipo)) {
      const blob = tipo === 'itens' ? await gerarImagemOferenda(paraCompartilhar(ev, g)) : await gerarImagemPessoas(dadosPessoas(ev, g));
      imgs.push({ blob, url: URL.createObjectURL(blob), nome: `${tipo}-${arquivo(g)}-${ev.data}.png`, grupo: nomeGrupo(g) });
    }
    if (tipo === 'pessoas') {
      for (const t of transportesComGente(ev)) {
        const blob = await gerarImagemPessoas(dadosTransporte(ev, t));
        imgs.push({ blob, url: URL.createObjectURL(blob), nome: `transporte-${arquivo({ nome: t.descricao })}-${ev.data}.png`, grupo: '🚗 ' + t.descricao });
      }
    }
    (ui.todas.imgs || []).forEach((i) => URL.revokeObjectURL(i.url));
    ui.todas.imgs = imgs;
    ui.todas.key = key;
  } catch (e) { toast(e.message); }
  ui.todas.gerando = false;
  avisar();
  // Trocou de tipo enquanto preparava: prepara de novo.
  if (ui.todas.aberta && !todasProntas(ev)) prepararTodas(ev);
}

// Imagem da lista de um transporte (nomes e status, em duas colunas).
async function imgTransporte(id) {
  const ev = eventoAberto();
  const t = (ev?.transportes || []).find((x) => x.id === id);
  if (!t) return;
  try { compartilharPng(await gerarImagemPessoas(dadosTransporte(ev, t)), `transporte-${arquivo({ nome: t.descricao })}-${ev.data}.png`, `${ev.nome} · ${t.descricao}`); } catch (e) { toast(e.message); }
}

const abrirTodas = (tipo) => { ui.todas = { ...(ui.todas || {}), tipo, aberta: true }; avisar(); prepararTodas(eventoAberto()); };

const arquivosTodas = () => ui.todas.imgs.map((i) => new File([i.blob], i.nome, { type: 'image/png' }));

function podeCompartilharTodas(ev) {
  try { return !!(todasProntas(ev) && navigator.canShare && navigator.canShare({ files: arquivosTodas() })); } catch { return false; }
}

export function janelaTodas() {
  const ev = ui.todas?.aberta ? eventoAberto() : null;
  if (!ev) return '';
  const pronta = todasProntas(ev);
  const itens = tipoTodas() === 'itens';
  const n = gruposPara(ev, tipoTodas()).length;
  return `<div class="modal-fundo" role="dialog" aria-modal="true" aria-labelledby="iem-todas-t"><div class="modal or-modal">
    <h3 id="iem-todas-t"><span class="wa-ico" aria-hidden="true">${ICONE_WHATS}</span> ${itens ? 'Listas de itens' : 'Listas de pessoas'}</h3>
    <p class="muted" style="margin:0;font-size:.88rem">${n} ${n === 1 ? 'oferenda' : 'oferendas'} · uma imagem para cada, enviadas juntas.</p>
    ${pronta ? `<div class="or-previa iem-todas">${ui.todas.imgs.map((i) => `<figure><img src="${i.url}" alt="${itens ? 'Itens' : 'Pessoas'} da oferenda ${esc(i.grupo)}"><figcaption>${esc(i.grupo)}</figcaption></figure>`).join('')}</div>` : '<div class="loading">Preparando as imagens…</div>'}
    <div class="row" style="justify-content:flex-end;gap:8px"><button class="btn" data-act="iemtodasfechar">Fechar</button>
      ${pronta ? `<button class="btn" data-act="iemtodassalvar">Salvar imagens</button>${podeCompartilharTodas(ev) ? '<button class="btn primary" data-act="iemtodascompartilhar">Compartilhar</button>' : ''}` : ''}</div>
  </div></div>`;
}

// ⚙️ Configurações → Lista de pessoas / Lista de itens: de qual oferenda (ou todas)?
export function janelaEscolha() {
  const ev = ui.escolha ? eventoAberto() : null;
  if (!ev) return '';
  const itens = ui.escolha === 'itens';
  const com = gruposPara(ev, ui.escolha);
  const opStatus = (v, rotulo) => `<button class="btn ${!!ui.comStatus === v ? 'primary' : ''}" data-act="iemcomstatus" data-v="${v ? 1 : 0}" aria-pressed="${!!ui.comStatus === v}" ${v && !temFesta() ? 'disabled' : ''}>${rotulo}</button>`;
  const status = itens || ui.abaId ? '' : `<span class="ofg-tit">Pagamento da festa nas oferendas</span><div class="cp-bts">${opStatus(false, 'Sem status')}${opStatus(true, 'Com status')}</div>
    ${temFesta() ? '' : '<p class="muted" style="margin:0;font-size:.85rem">Com status indisponível: a lista da festa ainda não foi lida ou está desligada.</p>'}`;
  const n = (g) => (itens ? `${g.itens.length} ${g.itens.length === 1 ? 'item' : 'itens'}` : `${g.membros.length} ${g.membros.length === 1 ? 'pessoa' : 'pessoas'}`);
  return `<div class="modal-fundo" role="dialog" aria-modal="true" aria-labelledby="iem-esc-t"><div class="modal">
    <h3 id="iem-esc-t"><span class="wa-ico" aria-hidden="true">${ICONE_WHATS}</span> ${itens ? 'Lista de itens' : 'Lista de pessoas'}</h3>
    ${status}
    <p style="margin:0">De qual oferenda?</p>
    <div class="iem-escolha"><button class="btn wa-bt" data-act="iemescolhe" data-g="todas" ${com.length || (!itens && transportesComGente(ev).length) ? '' : 'disabled'}><b>${itens ? 'Todas as oferendas' : 'Todas (oferendas e transportes)'}</b> <small>· ${com.length + (itens ? 0 : transportesComGente(ev).length)}</small></button>
      ${ev.grupos.map((g) => `<button class="btn" data-act="iemescolhe" data-g="${g.id}" ${com.includes(g) ? '' : 'disabled'}><b>${esc(nomeGrupo(g))}</b> <small class="muted">· ${n(g)}</small></button>`).join('')}
      ${itens ? '' : (ev.transportes || []).map((t) => `<button class="btn" data-act="iemescolhe" data-g="tr:${t.id}" ${t.pessoas.length ? '' : 'disabled'}><b>🚗 ${esc(t.descricao)}</b> <small class="muted">· ${t.pessoas.length} ${t.pessoas.length === 1 ? 'pessoa' : 'pessoas'}</small></button>`).join('')}</div>
    <div class="row" style="justify-content:flex-end"><button class="btn" data-act="iemescolhafechar">Voltar</button></div></div></div>`;
}

async function enviarPresenca(id, comPagamento) {
  const { ev, g } = grupoDe(id);
  if (!g) return;
  try { compartilharPng(await gerarImagemPessoas(dadosPresenca(ev, g, comPagamento)), `presenca-${arquivo(g)}-${ev.data}.png`, `${ev.nome} · ${nomeGrupo(g)}`); } catch (e) { toast(e.message); }
}

// "Enviar imagem" das Pessoas do grupo: com ou sem o pagamento da festa?
export function janelaPresenca() {
  const g = ui.presenca && grupoDe(ui.presenca).g;
  if (!g) return '';
  return `<div class="modal-fundo" role="dialog" aria-modal="true" aria-labelledby="iem-pr-t"><div class="modal">
    <h3 id="iem-pr-t"><span class="wa-ico" aria-hidden="true">${ICONE_WHATS}</span> Enviar imagem</h3>
    <p style="margin:0">Mostrar o status de pagamento na imagem?</p>
    <div class="row" style="justify-content:flex-end;gap:8px"><button class="btn" data-act="iempresfechar">Cancelar</button><button class="btn" data-act="iempresenviar" data-g="${g.id}" data-v="0">Não</button><button class="btn primary" data-act="iempresenviar" data-g="${g.id}" data-v="1">Sim</button></div></div></div>`;
}

// Janela do "Lista de itens": texto (abre o WhatsApp) ou imagem — de uma oferenda ou de todas.
export function janelaItens() {
  if (!ui.compItens) return '';
  const todas = ui.compItens === 'todas';
  const ev = todas ? eventoAberto() : grupoDe(ui.compItens).ev;
  const grupos = todas ? (ev ? gruposComItens(ev) : []) : [grupoDe(ui.compItens).g].filter(Boolean);
  if (!ev || !grupos.length) return '';
  const txt = grupos.map((g) => textoCompartilhar(paraCompartilhar(ev, g))).join('\n\n— — —\n\n');
  return `<div class="modal-fundo" role="dialog" aria-modal="true" aria-labelledby="iem-ci-t"><div class="modal">
    <h3 id="iem-ci-t"><span class="wa-ico" aria-hidden="true">${ICONE_WHATS}</span> Lista de itens</h3>
    <p style="margin:0"><b>${todas ? 'Todas as oferendas' : esc(nomeGrupo(grupos[0]))}</b>: compartilhar como texto ou como imagem?</p>
    <div class="iem-wa-bts"><a class="btn wa-bt" href="https://wa.me/?text=${encodeURIComponent(txt)}" target="_blank" rel="noopener" data-act="iemcompfechar">${icone('📝', 'Texto')}</a><button class="btn wa-bt" data-act="iemcompimg" data-g="${todas ? 'todas' : grupos[0].id}">${icone('🖼️', todas ? 'Imagens' : 'Imagem')}</button></div>
    <div class="row" style="justify-content:flex-end"><button class="btn" data-act="iemcompfechar">Voltar</button></div></div></div>`;
}

// ---------- Resumo do evento encerrado (texto ou imagem) ----------
function dadosResumo(ev) {
  const chaves = new Set(ev.grupos.flatMap((g) => g.membros.map((m) => m.chave)));
  return {
    titulo: ev.nome, data: ev.data, participantes: chaves.size,
    oferendas: ev.grupos.map((g) => ({
      nome: nomeGrupo(g), responsavel: g.responsavel || '', pessoas: g.membros.map((m) => m.nome),
      contribuiram: g.membros.filter((m) => temItemNo(g, m.chave)).length,
      itens: g.itens.length, entregues: g.itens.filter((i) => i.entregue).length,
    })),
    transportes: (ev.transportes || []).map((t) => ({ descricao: t.descricao, responsavel: t.responsavel || '', pessoas: t.pessoas.length })),
  };
}

const barraTxt = (feito, total) => {
  const pct = total ? Math.round((feito * 100) / total) : 0;
  const n = Math.round(pct / 10);
  return `${'▰'.repeat(n)}${'▱'.repeat(10 - n)} ${pct}%`;
};

function textoResumo(ev) {
  const r = dadosResumo(ev);
  const L = [`*RESUMO · ${r.titulo}*`, `${dataBR(r.data)} · ✅ Concluído`, `👥 ${r.participantes} participantes · 🕯️ ${r.oferendas.length} ${r.oferendas.length === 1 ? 'oferenda' : 'oferendas'}`, ''];
  r.oferendas.forEach((o) => {
    const mais = o.pessoas.length > 8 ? ` e mais ${o.pessoas.length - 8}` : '';
    L.push(`*${o.nome}* · Resp.: ${o.responsavel || '—'}`);
    L.push(`Pessoas (${o.pessoas.length}): ${o.pessoas.slice(0, 8).join(', ') || '—'}${mais}`);
    L.push(`🙋 Contribuíram: ${o.contribuiram} de ${o.pessoas.length}  ${barraTxt(o.contribuiram, o.pessoas.length)}`);
    L.push(`📦 Itens recebidos: ${o.entregues} de ${o.itens}  ${barraTxt(o.entregues, o.itens)}`, '');
  });
  if (r.transportes.length) {
    L.push('🚗 *Transporte*');
    r.transportes.forEach((t) => L.push(`• ${t.descricao} — Resp.: ${t.responsavel || '—'} (${t.pessoas} ${t.pessoas === 1 ? 'pessoa' : 'pessoas'})`));
  }
  return L.join('\n').trimEnd();
}

export function janelaResumo() {
  const ev = ui.resumo && estado.iemanja.eventos.find((e) => e.id === ui.resumo);
  if (!ev) return '';
  return `<div class="modal-fundo" role="dialog" aria-modal="true" aria-labelledby="iem-res-t"><div class="modal">
    <h3 id="iem-res-t"><span class="wa-ico" aria-hidden="true">${ICONE_WHATS}</span> Resumo do evento</h3>
    <p style="margin:0"><b>${esc(ev.nome)}</b>: compartilhar como texto ou como imagem?</p>
    <div class="iem-wa-bts"><a class="btn wa-bt" href="https://wa.me/?text=${encodeURIComponent(textoResumo(ev))}" target="_blank" rel="noopener" data-act="iemresumofechar">${icone('📝', 'Texto')}</a><button class="btn wa-bt" data-act="iemresumoimg" data-id="${ev.id}">${icone('🖼️', 'Imagem')}</button></div>
    <div class="row" style="justify-content:flex-end"><button class="btn" data-act="iemresumofechar">Voltar</button></div></div></div>`;
}

export const cliquesCompartilhar = {
  // "Lista pessoas": imagem das pessoas do grupo, por lista.
  async iemimgpessoas(el) {
    const { ev, g } = grupoDe(el.dataset.g);
    if (!g) return;
    try {
      compartilharPng(await gerarImagemPessoas(dadosPessoas(ev, g)), `pessoas-${arquivo(g)}${ui.comStatus ? '-status' : ''}-${ev.data}.png`, `${ev.nome} · ${nomeGrupo(g)}`);
    } catch (e) { toast(e.message); }
  },
  // Sem a lista da festa não há pagamento para mostrar: envia direto.
  iemimgpresenca(el) { if (temFesta()) { ui.presenca = el.dataset.g; avisar(); } else enviarPresenca(el.dataset.g, false); },
  iempresfechar() { ui.presenca = null; avisar(); },
  iempresenviar(el) { ui.presenca = null; avisar(); return enviarPresenca(el.dataset.g, el.dataset.v === '1'); },
  // Sorteio: "Listas de pessoas" de todos os grupos — abre a janela e já prepara as imagens.
  iemtodaspessoas() { abrirTodas('pessoas'); },
  // ⚙️ Configurações: Lista de pessoas / Lista de itens → escolhe a oferenda (ou todas).
  iemresumo(el) { ui.resumo = el.dataset.id; avisar(); },
  iemresumofechar() { ui.resumo = null; avisar(); },
  async iemresumoimg(el) {
    ui.resumo = null;
    avisar();
    const ev = estado.iemanja.eventos.find((e) => e.id === el.dataset.id);
    if (!ev) return;
    try { compartilharPng(await gerarImagemResumo(dadosResumo(ev)), `resumo-${arquivo({ nome: ev.nome })}-${ev.data}.png`, `Resumo · ${ev.nome}`); } catch (e) { toast(e.message); }
  },
  iemescolherpessoas() { ui.escolha = 'pessoas'; ui.comStatus = false; avisar(); },
  iemcomstatus(el) { ui.comStatus = el.dataset.v === '1'; avisar(); },
  iemescolheritens() { ui.escolha = 'itens'; avisar(); },
  iemescolhafechar() { ui.escolha = null; avisar(); },
  iemescolhe(el) {
    const tipo = ui.escolha;
    ui.escolha = null;
    const g = el.dataset.g;
    if (tipo === 'pessoas') {
      if (g === 'todas') abrirTodas('pessoas');
      else if (g.startsWith('tr:')) { avisar(); imgTransporte(g.slice(3)); }
      else { avisar(); cliquesCompartilhar.iemimgpessoas(el); }
      return;
    }
    ui.compItens = g;
    avisar();
  },
  iemtodasfechar() { ui.todas.aberta = false; avisar(); },
  iemtodassalvar() {
    if (!todasProntas(eventoAberto())) return;
    ui.todas.imgs.forEach((i, k) => setTimeout(() => baixar(i.blob, i.nome), k * 400));
    toast(ui.todas.imgs.length > 1 ? 'Imagens salvas. Abra o WhatsApp e anexe no grupo.' : 'Imagem salva. Abra o WhatsApp e anexe no grupo.');
  },
  iemtodascompartilhar() {
    const ev = eventoAberto();
    if (!todasProntas(ev)) return;
    navigator.share({ files: arquivosTodas(), title: `${ev.nome} · ${tipoTodas() === 'itens' ? 'listas de itens' : 'listas de pessoas'}` })
      .then(() => cliquesCompartilhar.iemtodasfechar())
      .catch((e) => { if (e?.name !== 'AbortError') toast('Não deu para compartilhar daqui. Use Salvar imagens.'); });
  },
  // "Lista de itens": abre a janela para escolher texto (WhatsApp) ou imagem.
  iemcompitens(el) { ui.compItens = el.dataset.g; avisar(); },
  iemcompfechar() { ui.compItens = null; avisar(); },
  async iemcompimg(el) {
    ui.compItens = null;
    if (el.dataset.g === 'todas') { abrirTodas('itens'); return; }
    avisar();
    const { ev, g } = grupoDe(el.dataset.g);
    if (!g) return;
    try {
      compartilharPng(await gerarImagemOferenda(paraCompartilhar(ev, g)), `itens-${arquivo(g)}-${ev.data}.png`, `${ev.nome} · ${nomeGrupo(g)}`);
    } catch (e) { toast(e.message); }
  },
};
