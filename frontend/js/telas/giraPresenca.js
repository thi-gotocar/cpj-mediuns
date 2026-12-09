// Aba Gira: presença (caixa amarela e lista), função do dia (passo Escala), faltas do sorteio e Suporte.

import { STATUS, status, presencaDe, papelDe, foraDaLinha, licencaEm, duplasDaFuncao, pessoasDaGira } from '/shared/regras.js';
import { estado, pessoasOrd, nome, giraAtual, editarGira, remanejar, avisar } from '../estado.js';
import { esc, dDM, toast } from '../util.js';
import { htmlStatus } from './giraComum.js';
import { atualizarJanela } from './giraJanelas.js';

// Faltas e ausentes: na tela, para todos conferirem (não entram no texto nem na imagem do evento).
// Sorteio (admin): botão "Falta" de cada pessoa da escala e a confirmação logo abaixo.
export const botaoFalta = (id) => `<button class="lock falta-bt" data-act="faltaask" data-id="${id}" title="${giraAtual().travada ? 'Marcar falta (a escala não muda)' : 'Marcar falta e refazer a escala'}">Falta</button>`;

export function confirmaFalta(id) {
  if (estado.faltaConf !== id) return '';
  return `<div class="falta-conf"><span>Marcar <b>falta</b> de <b>${esc(nome(id))}</b>? A lista de presença muda para Falta${giraAtual().travada ? '; a escala fica como está (Trava ligada).' : ' e a escala é refeita como no Remanejar faltas.'}</span>
    <span class="row" style="gap:6px"><button class="btn small danger" data-act="faltaok" data-id="${id}">Confirmar falta</button><button class="btn small" data-act="faltacancel">Cancelar</button></span></div>`;
}

// 2º combo da presença (função nesta gira), conforme o cadastro:
// Cambone → Cambone / Passe / Senha / Suporte · Passe → Passe / Cambone / At. Extra / Senha / Suporte
// Senha → Senha / Cambone / Passe / Suporte · Extra → At. Extra / Passe / Cambone / Senha / Suporte
// Médium → Médium / Cambone / Senha / Suporte. A Senha não é sorteada: qualquer um pode ir para ela.
const NOME_FUNCAO = { medium: 'Médium', cambone: 'Cambone', passe: 'Passe', extra: 'At. Extra', senha: 'Senha' };

export function opcoesPapel(p) {
  const cad = ['cad', NOME_FUNCAO[p.funcao] || p.funcao];
  if (p.funcao === 'cambone') return [cad, ['pas', 'Passe'], ['sen', 'Senha'], ['sup', 'Suporte']];
  if (p.funcao === 'passe') return [cad, ['na', 'Cambone'], ['ext', 'At. Extra'], ['sen', 'Senha'], ['sup', 'Suporte']];
  if (p.funcao === 'senha') return [cad, ['na', 'Cambone'], ['pas', 'Passe'], ['sup', 'Suporte']];
  if (p.funcao === 'extra') return [cad, ['pas', 'Passe'], ['na', 'Cambone'], ['sen', 'Senha'], ['sup', 'Suporte']];
  if (p.funcao === 'medium') return [cad, ['na', 'Cambone'], ['sen', 'Senha'], ['sup', 'Suporte']];
  return [cad, ['na', 'Cambone'], ['sup', 'Suporte']];
}

export const htmlPapel = (p, papel) => opcoesPapel(p).map(([k, t]) => `<option value="${k}" ${k === papel ? 'selected' : ''}>${t}</option>`).join('');

// Admin, no topo da presença (caixa amarela): escolhe a pessoa, o status e a função; grava no OK, depois de confirmar.
export function presencaRapida(ps, g, antesDoDia) {
  const r = estado.presRapida?.data === g.data ? estado.presRapida : null;
  const p = r && ps.find((x) => x.id === r.id);
  return `<div class="warnbox pres-rap"><select class="pr-pessoa" data-act="rappessoa" aria-label="Pessoa para dar presença">
      <option value="">&lt;escolha a pessoa&gt;</option>${ps.filter((x) => !licencaEm(x, g.data)).map((x) => `<option value="${x.id}" ${x.id === p?.id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select>
    ${p ? `<span class="pr-ctl"><select data-act="rapst" aria-label="Status de ${esc(p.nome)}">${htmlStatus(g, r.st, status(p, g), antesDoDia)}</select>
      <select data-act="rappapel" aria-label="Função de ${esc(p.nome)} nesta gira">${htmlPapel(p, r.papel)}</select>
      <button class="btn small bt-ok" data-act="rapok">OK</button></span>` : ''}</div>`;
}

// Passo Escala (admin): trocar a função de alguém só nesta gira, antes (ou depois) de sortear. Embaixo, as trocas do dia
// e quem não vem (ausência, falta, licença), para conferir tudo o que muda a escala num lugar só. O sorteio e o
// Remanejar faltas usam a função do dia (shared/regras.js funcaoNaGira / status).
export function blocoFuncoes(ps, g, temDuplas) {
  const r = estado.funcDia?.data === g.data ? estado.funcDia : null;
  const vem = ps.filter((p) => !licencaEm(p, g.data) && !['a', 'f'].includes(presencaDe(p, g)));
  const p = r && vem.find((x) => x.id === r.id);
  const nomeDe = (x, papel) => opcoesPapel(x).find(([k]) => k === papel)?.[1] || STATUS[papel] || papel;
  const muda = p && (r.papel === 'aus' || r.papel !== papelDe(p, g));
  const aviso = muda && temDuplas ? `<small class="muted fn-nota">${g.travada ? (r.papel === 'aus' ? 'Escala travada: as duplas não mudam.' : 'Escala travada: a pessoa sai só das duplas que não cabem na função nova; o resto não muda.') : 'A escala já foi sorteada: as duplas são refeitas (Remanejar faltas).'}</small>` : '';
  const combo = `<div class="warnbox pres-rap fn-rap"><select class="pr-pessoa" data-act="fnpessoa" aria-label="Pessoa para trocar a função nesta gira">
      <option value="">&lt;escolha a pessoa&gt;</option>${vem.map((x) => `<option value="${x.id}" ${x.id === p?.id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select>
    ${p ? `<span class="pr-ctl"><select data-act="fnpapel" aria-label="Função de ${esc(p.nome)} nesta gira">${htmlPapel(p, r.papel)}
        <optgroup label="Não vem"><option value="aus" ${r.papel === 'aus' ? 'selected' : ''}>Ausente</option></optgroup></select>
      <button class="btn small bt-ok" data-act="fnok" ${muda ? '' : 'disabled'}>OK</button></span>${aviso}` : ''}</div>`;
  // Trocas do dia: quem não está na função do cadastro (Extra/Passe fora da linha entram sozinhos como Cambone).
  const trocas = vem.filter((x) => papelDe(x, g) !== 'cad');
  const linhaTroca = (x) => {
    const papel = papelDe(x, g);
    const auto = papel === 'na' && !(g.papeis || {})[x.id] && foraDaLinha(x, g);
    return `<div class="fn-l"><span class="nm-mudou">${esc(x.nome)}</span><span class="fn-de">${esc(NOME_FUNCAO[x.funcao] || x.funcao)} → <b>${esc(nomeDe(x, papel))}</b>${auto ? ' <small class="muted">(fora da linha)</small>' : ''}</span>
      ${auto ? '' : `<button class="btn small" data-act="fnvolta" data-id="${x.id}" aria-label="${esc(x.nome)} volta para a função do cadastro" title="Volta para a função do cadastro">✕</button>`}</div>`;
  };
  const aus = ps.filter((x) => status(x, g) === 'a');
  const fal = ps.filter((x) => status(x, g) === 'f');
  const lic = ps.filter((x) => licencaEm(x, g.data));
  const nomes = (l) => l.map((x) => esc(x.nome)).join(', ');
  const fora = aus.length || fal.length || lic.length ? `<div class="fn-fora">
      ${aus.length ? `<p><b>Ausência</b> ${nomes(aus)}</p>` : ''}${fal.length ? `<p><b>Falta</b> ${nomes(fal)}</p>` : ''}
      ${lic.length ? `<p><b>Licença</b> ${lic.map((x) => `${esc(x.nome)} <span class="muted">até ${dDM(licencaEm(x, g.data).fim)}</span>`).join(', ')}</p>` : ''}</div>` : '';
  return `<div class="gira-sec fn-dia"><div class="grp-h"><h3>🔁 Função nesta gira</h3></div>${combo}
    ${trocas.length ? `<div class="fn-lista">${trocas.map(linhaTroca).join('')}</div>` : '<p class="muted fn-nota">Todos na função do cadastro.</p>'}
    ${fora}</div>`;
}

// Escala publicada: quem troca de função fica marcado (↻ / 🔄 na escala), como quem entra no Remanejar faltas.
const marcaTroca = (g, id) => (g.publicada && ((g.pares || []).length || (g.passes || []).length) && !(g.trocados || []).includes(id)
  ? { trocados: [...(g.trocados || []), id] } : {});

// Grava a função do dia (como o 2º combo da presença) ou a ausência ('aus': presença Ausente, que tira a troca do dia,
// como na Presença) e, com a escala já sorteada e sem trava, refaz as duplas.
async function gravarFuncao(id, papel) {
  const g = giraAtual();
  const p = estado.pessoas.find((x) => x.id === id);
  if (!p) return;
  const pa = { ...(g.papeis || {}) };
  const pr = { ...(g.presenca || {}) };
  if (papel === 'aus') {
    pr[id] = 'a';
    if (!g.travada) delete pa[id];   // com a trava, a pessoa segue na escala como foi sorteada
  } else {
    if (papel === 'cad') { if (foraDaLinha(p, g)) pa[id] = 'cad'; else delete pa[id]; } else pa[id] = papel;
    if (pr[id] === 'sup' || pr[id] === 'na') pr[id] = 'p';   // formato antigo
  }
  const temDuplas = (g.pares || []).length || (g.passes || []).length;
  // Travada: ausência não muda a escala; a troca de função tira a pessoa só das duplas que não cabem mais.
  const duplas = temDuplas && g.travada && papel !== 'aus' ? duplasDaFuncao(estado.pessoas, { ...g, papeis: pa, presenca: pr }, id) : {};
  editarGira({ papeis: pa, presenca: pr, ...duplas, ...(papel === 'aus' ? {} : marcaTroca(g, id)) });
  const fn = papel === 'aus' ? 'Ausente' : opcoesPapel(p).find(([k]) => k === papel)?.[1] || papel;
  if (temDuplas && !g.travada) { await remanejar(`${p.nome}: ${fn} nesta gira. Escala refeita.`); return; }
  toast(`${p.nome}: ${fn} nesta gira.${!temDuplas ? '' : duplas.pares ? ' Saiu da dupla; o resto da escala (travada) não mudou.' : ' A escala está travada e não mudou.'}`);
  avisar();
}

export function blocosFora(ps, g) {
  // Faltaram e Ausentes (quem vê a escala sem editar); a licença fica em Quem não vem.
  return [['f', 'Faltaram'], ['a', 'Ausentes']].map(([st, titulo]) => {
    const quem = ps.filter((p) => status(p, g) === st);
    return quem.length ? `<div class="grp fora"><div class="grp-h"><h3>${titulo}</h3><span class="count">${quem.length}</span></div><p style="margin:0">${quem.map((p) => esc(p.nome)).join(', ')}</p></div>` : '';
  }).join('');
}

// Quem estava no Suporte e foi posto como cambone volta para a gira:
// cambone (na função do dia) fica Presente; outra função fica "Não atende" (cambona).
export function saiDoSuporte(g, id) {
  const p = pessoasDaGira(estado.pessoas, g).find((x) => x.id === id);
  if (!p || status(p, g) !== 'sup') return {};
  const papeis = { ...(g.papeis || {}) };
  if (p.funcao === 'cambone') delete papeis[id]; else papeis[id] = 'na';
  const presenca = { ...(g.presenca || {}) };
  if (presenca[id] === 'sup') presenca[id] = 'p';   // formato antigo
  return { papeis, presenca };
}

// Grava a presença (e tira Suporte / Não atende de quem faltou ou está ausente).
export function gravarPresenca(id, valor) {
  const g = giraAtual();
  const pr = { ...(g.presenca || {}) };
  pr[id] = valor;
  const pa = { ...(g.papeis || {}) };
  if ((valor === 'f' || valor === 'a') && !g.travada) delete pa[id];   // com a trava, a pessoa segue na escala como foi sorteada
  editarGira({ presenca: pr, papeis: pa });
  avisar();
}

// Caixa amarela confirmada: grava status e função de uma vez (só o que mudou) e volta para "<escolha a pessoa>".
function gravarRapida(c) {
  const g = giraAtual();
  const p = estado.pessoas.find((x) => x.id === c.id);
  estado.presRapida = null;
  if (!p) { avisar(); return; }
  const pr = { ...(g.presenca || {}) };
  const pa = { ...(g.papeis || {}) };
  if (c.valor !== presencaDe(p, g)) pr[c.id] = c.valor;
  if (c.papel !== papelDe(p, g)) {
    if (c.papel === 'cad') { if (foraDaLinha(p, g)) pa[c.id] = 'cad'; else delete pa[c.id]; } else pa[c.id] = c.papel;
    if (pr[c.id] === 'sup' || pr[c.id] === 'na') pr[c.id] = 'p';   // formato antigo
  }
  if ((c.valor === 'f' || c.valor === 'a') && !g.travada) delete pa[c.id];
  const mudouFuncao = c.papel !== papelDe(p, g);
  const temDuplas = (g.pares || []).length || (g.passes || []).length;
  // Travada: falta e ausência não mudam a escala; a troca de função tira a pessoa só das duplas que não cabem mais.
  const duplas = mudouFuncao && temDuplas && g.travada && c.valor !== 'f' && c.valor !== 'a' ? duplasDaFuncao(estado.pessoas, { ...g, presenca: pr, papeis: pa }, c.id) : {};
  editarGira({ presenca: pr, papeis: pa, ...duplas, ...(mudouFuncao && c.valor !== 'f' && c.valor !== 'a' ? marcaTroca(g, c.id) : {}) });
  // Mudou a função do dia (ex.: Suporte) com a escala sorteada e sem trava: refaz as duplas para ela sair delas.
  if (mudouFuncao && temDuplas && !g.travada) { remanejar(`${p.nome}: ${STATUS[c.valor]}. Escala refeita.`); return; }
  toast(`${p.nome}: ${STATUS[c.valor]}.`);
  avisar();
}

export const cliquesPresenca = {
  todos(el) {
    const g = giraAtual();
    const pr = { ...(g.presenca || {}) };
    pessoasOrd().filter((p) => p.funcao === el.dataset.f).forEach((p) => {
      pr[p.id] = el.dataset.v === 'p' ? 'p' : 'a';
    });
    editarGira({ presenca: pr });
    avisar();
  },
  // Suporte liga/desliga (desligado volta para Presente).
  presok() {
    const c = estado.confPres; estado.confPres = null; atualizarJanela();
    if (c?.rapida) gravarRapida(c); else if (c) gravarPresenca(c.id, c.valor);
  },
  // Presença pela caixa amarela: OK abre a janela de confirmação.
  rapok() {
    const r = estado.presRapida;
    if (!r || r.data !== giraAtual().data) return;
    estado.confPres = { id: r.id, valor: r.st, papel: r.papel, rapida: true };
    atualizarJanela();
  },
  prescancel() { estado.confPres = null; atualizarJanela(); avisar(); },
  // Passo Escala: grava a função do dia escolhida no combo; ✕ na lista volta a pessoa para a função do cadastro.
  fnok() {
    const r = estado.funcDia;
    estado.funcDia = null;
    if (r) gravarFuncao(r.id, r.papel);
  },
  fnvolta(el) { if (estado.funcDia?.id === el.dataset.id) estado.funcDia = null; gravarFuncao(el.dataset.id, 'cad'); },
  faltaask(el) { estado.faltaConf = el.dataset.id; avisar(); },
  faltacancel() { estado.faltaConf = null; avisar(); },
  // Confirmou: presença vira Falta e a escala é refeita (Remanejar faltas).
  async faltaok(el) {
    const id = el.dataset.id;
    estado.faltaConf = null;
    const g = giraAtual();
    editarGira({ presenca: { ...(g.presenca || {}), [id]: 'f' } });
    if (g.travada) { toast(`Falta de ${nome(id)} marcada. A escala não mudou.`); avisar(); return; }
    await remanejar(`Falta de ${nome(id)} marcada. Escala refeita.`);
  },
};

export const mudancasPresenca = {
  // Função na gira: a do cadastro (volta para Presente, ou Pendente antes do dia), Suporte ou Não atende.
  // Não mexe na presença. Com a escala sorteada e sem trava, refaz as duplas (quem foi ao Suporte sai delas).
  papel(t) {
    t.blur();
    const g = giraAtual();
    const pa = { ...(g.papeis || {}) };
    const p = estado.pessoas.find((x) => x.id === t.dataset.id);
    // Função do cadastro: fora da linha precisa ficar guardada ('cad'); senão é o padrão.
    if (t.value === 'cad') { if (p && foraDaLinha(p, g)) pa[t.dataset.id] = 'cad'; else delete pa[t.dataset.id]; }
    else pa[t.dataset.id] = t.value;
    const pr = { ...(g.presenca || {}) };
    if (pr[t.dataset.id] === 'sup' || pr[t.dataset.id] === 'na') pr[t.dataset.id] = 'p';   // formato antigo
    const temDuplas = (g.pares || []).length || (g.passes || []).length;
    // Travada: a pessoa sai só das duplas que não cabem mais na função nova.
    const duplas = p && temDuplas && g.travada ? duplasDaFuncao(estado.pessoas, { ...g, papeis: pa, presenca: pr }, p.id) : {};
    editarGira({ papeis: pa, presenca: pr, ...duplas, ...(p ? marcaTroca(g, p.id) : {}) });
    if (p && temDuplas && !g.travada) { remanejar(`${p.nome}: função do dia mudou. Escala refeita.`); return; }
    avisar();
  },
  // Caixa amarela: escolher a pessoa já traz o status e a função atuais dela.
  rappessoa(t) {
    const g = giraAtual();
    const p = t.value && estado.pessoas.find((x) => x.id === t.value);
    estado.presRapida = p ? { data: g.data, id: p.id, st: presencaDe(p, g), papel: papelDe(p, g) } : null;
    avisar();
  },
  rapst(t) { if (estado.presRapida) estado.presRapida.st = t.value; },
  // Passo Escala: escolher a pessoa traz a função do dia dela; trocar a função liga o OK.
  fnpessoa(t) {
    const g = giraAtual();
    const p = t.value && estado.pessoas.find((x) => x.id === t.value);
    estado.funcDia = p ? { data: g.data, id: p.id, papel: papelDe(p, g) } : null;
    avisar();
  },
  fnpapel(t) { if (estado.funcDia) { estado.funcDia.papel = t.value; avisar(); } },
  rappapel(t) { if (estado.presRapida) estado.presRapida.papel = t.value; },
  // Quem estava Pendente: pede confirmação antes de gravar.
  status(t) {
    const g = giraAtual();
    const p = estado.pessoas.find((x) => x.id === t.dataset.id);
    if (p && presencaDe(p, g) === 'pend' && t.value !== 'pend') {
      estado.confPres = { id: t.dataset.id, valor: t.value };
      t.blur();   // fecha a lista do combo (no celular ela ficava por cima da janela)
      avisar();   // o combo volta para Pendente até confirmar
      atualizarJanela();   // na aba Geral (root no "Você nesta gira") o render não redesenha a janela
      return;
    }
    gravarPresenca(t.dataset.id, t.value);
  },
};
