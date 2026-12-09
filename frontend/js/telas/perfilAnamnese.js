// Perfil: Anamnese (perguntas do admin, respostas de cada pessoa e a visão de todos).

import { ANAMNESE_TIPOS, ANAMNESE_PERGUNTA_MAX, ANAMNESE_TEXTO_MAX, ANAMNESE_SIMNAO, ANAMNESE_TIPO_LABEL, anamnesePreenchida, respostasPorPessoa, textoAnamnese, valorAnamnese } from '/shared/perfil.js';
import { estado, avisar, acaoAnamnese } from '../estado.js';
import { esc, toast, baixar, hoje } from '../util.js';
import { U, admin, selo } from './perfilComum.js';

// ---------- Anamnese ----------
// Pessoa: as perguntas cadastradas. Fica travado; "Editar" libera os campos e "Salvar" grava
// (os dois pedem confirmação numa janela). O selo considera apenas perguntas obrigatórias.
function campoAnamnese(q, i, v, ed) {
  const rot = `<span class="ana-q">${i + 1}. ${esc(q.texto)}${q.obrigatoria === false ? ' <span class="muted">(opcional)</span>' : ' <span class="ana-obrig">*</span>'}</span>`;
  if (q.tipo === 'simnao' || q.tipo === 'opcao' || q.tipo === 'multipla') {
    const opcoes = q.tipo === 'simnao' ? ANAMNESE_SIMNAO : (q.opcoes || []).map((x) => [x, x]);
    let selecionadas = [];
    if (q.tipo === 'multipla') {
      if (Array.isArray(v)) selecionadas = v;
      else try { selecionadas = JSON.parse(v); } catch { selecionadas = []; }
    }
    const multi = q.tipo === 'multipla';
    const marcadas = multi ? selecionadas : [v];
    return `<fieldset class="ana-item"${multi ? ` data-multipla="${q.id}"` : ''}${ed ? '' : ' disabled'}><legend>${rot}</legend><span class="ana-sn">${opcoes.map(([k, l]) => `<label class="check"><input type="${multi ? 'checkbox' : 'radio'}" name="ana-${q.id}" value="${esc(k)}" data-act="anaresp" data-q="${q.id}" ${marcadas.includes(k) ? 'checked' : ''}> ${esc(l)}</label>`).join('')}</span></fieldset>`;
  }
  if (q.tipo === 'data') return `<label class="ana-item">${rot}<input type="date" value="${esc(v)}" data-act="anaresp" data-q="${q.id}"${ed ? '' : ' disabled'}></label>`;
  return `<label class="ana-item">${rot}<textarea rows="4" maxlength="${ANAMNESE_TEXTO_MAX}" data-act="anaresp" data-q="${q.id}"${ed ? ' placeholder="Sua resposta (até 20 linhas)"' : ' readonly placeholder="—"'}>${esc(v)}</textarea></label>`;
}

export function cardAnamnese() {
  const A = estado.anamnese;
  if (A?.visivel === false && !admin()) return null;
  if (!A || A.erro) return { k: 'anamnese', titulo: 'Anamnese', resumo: A?.erro ? 'Não carregou' : 'Carregando…', ok: false, selo: '', corpo: () => `<p class="muted" style="margin:0">${A?.erro ? esc(A.erro) : 'Carregando…'}</p>` };
  const ok = anamnesePreenchida(A.perguntas, A.minhas);
  const ed = !!U().anaEdit;
  const vals = ed ? U().anaRasc || {} : A.minhas || {};
  return { k: 'anamnese', titulo: 'Anamnese', resumo: 'Ficha para apoio em emergências', ok, selo: A.perguntas.length ? selo(ok ? true : 'apreencher') : '', corpo: () => (!A.perguntas.length
    ? '<p class="muted" style="margin:0">Nenhuma pergunta cadastrada ainda.</p>'
    : `<p class="ana-instr">Ficha para apoio em emergências. Contém dados pessoais e de saúde: só você e administradores do Perfil podem consultar as respostas. Preencha as perguntas obrigatórias (<b>*</b>); campos opcionais ou iniciados por “Se sim” podem ficar em branco quando não se aplicarem.</p>
      <div class="ana-lista">${A.perguntas.map((q, i) => campoAnamnese(q, i, vals[q.id] || '', ed)).join('')}</div>
      <div class="row ana-bts">${ed ? '<button class="btn primary" data-act="anasalvar">Salvar</button><button class="btn" data-act="anacancelar">Cancelar</button>'
        : '<button class="btn" data-act="anaeditar">Editar</button>'}</div>`) };
}

// Anamnese de outra pessoa (admin): as respostas dela, travadas, sem Editar.
export function cardAnamneseDe(x) {
  const A = estado.anamnese;
  if (!A || A.erro) return { k: 'anamnese', titulo: 'Anamnese', resumo: A?.erro ? 'Não carregou' : 'Carregando…', selo: '', corpo: () => `<p class="muted" style="margin:0">${A?.erro ? esc(A.erro) : 'Carregando…'}</p>` };
  const R = respostasPorPessoa(A.todas)[x.pessoaId] || {};
  return { k: 'anamnese', titulo: 'Anamnese', resumo: 'Só visualização', selo: A.perguntas.length ? selo(anamnesePreenchida(A.perguntas, R) ? true : 'apreencher') : '', corpo: () => (!A.perguntas.length
    ? '<p class="muted" style="margin:0">Nenhuma pergunta cadastrada ainda.</p>'
    : `<div class="ana-lista">${A.perguntas.map((q, i) => campoAnamnese(q, i, R[q.id] || '', false)).join('')}</div>`) };
}

// Os valores que estão na tela (antes de abrir a janela de Salvar).
function lerAnamneseTela() {
  const r = { ...(U().anaRasc || {}) };
  document.querySelectorAll('.ana-lista textarea[data-q], .ana-lista input[type=date][data-q]').forEach((t) => { r[t.dataset.q] = t.value; });
  document.querySelectorAll('.ana-lista input[type=radio][data-q]:checked').forEach((t) => { r[t.dataset.q] = t.value; });
  const multiplas = new Map();
  document.querySelectorAll('.ana-lista [data-multipla]').forEach((grupo) => {
    multiplas.set(grupo.dataset.multipla,
      [...grupo.querySelectorAll('input[type=checkbox]:checked')].map((t) => t.value));
  });
  multiplas.forEach((xs, id) => { r[id] = xs; });
  return r;
}

export function janelaAnamnese() {
  const c = U().anaConf;
  if (!c) return '';
  const [t, txt, bt] = c === 'editar'
    ? ['Editar a anamnese?', 'Os campos ficam liberados para alterar. Nada muda até tocar em Salvar.', 'Editar']
    : ['Salvar as respostas?', 'As respostas da sua anamnese serão gravadas.', 'Salvar'];
  return `<div class="modal-fundo" role="dialog" aria-modal="true" aria-labelledby="ana-t"><div class="modal">
    <h3 id="ana-t">${t}</h3><p style="margin:0">${txt}</p>
    <div class="row" style="justify-content:flex-end;gap:8px"><button class="btn" data-act="anaconfnao">Cancelar</button><button class="btn primary" data-act="anaconfsim">${bt}</button></div>
  </div></div>`;
}

// Admin: % de quem já preencheu, as perguntas (＋ Adicionar pergunta, excluir), as respostas de uma pessoa
// e o arquivo com todas as respostas para mandar no WhatsApp.
// Bloco Anamnese do admin (moldura ADMIN PERFIL): o resumo vai no título do bloco; corpo() é o conteúdo.
export function anamneseAdmin(todos) {
  const A = estado.anamnese;
  if (!A || A.erro) return null;
  const R = respostasPorPessoa(A.todas);
  const responderam = todos.filter((x) => anamnesePreenchida(A.perguntas, R[x.pessoaId]));
  const faltam = todos.filter((x) => !anamnesePreenchida(A.perguntas, R[x.pessoaId]));
  const pct = todos.length && A.perguntas.length ? Math.round((responderam.length / todos.length) * 100) : 0;
  const u = U();
  const x = todos.find((t) => t.pessoaId === u.anaPessoa);
  const grupoAberto = u.anamneseGrupo;
  const listaAberta = grupoAberto === 'responderam' ? responderam : grupoAberto === 'faltam' ? faltam : null;
  const tituloLista = grupoAberto === 'responderam' ? 'Responderam' : 'Ainda não responderam';
  const val = valorAnamnese;
  return { pct, n: responderam.length, total: todos.length, corpo: () => `
    <div class="ana-adm-blocos">
    <section class="ana-adm-bloco">
      <div class="ana-adm-bloco-titulo">Acompanhamento</div>
      <label class="of-sw ana-vis-toggle"><input type="checkbox" role="switch" data-act="anavisibilidade" ${A.visivel !== false ? 'checked' : ''}><span class="of-sw-t" aria-hidden="true"></span>Exibir bloco para usuários</label>
      <div class="pf-of-totais pf-resp-totais" aria-label="Status das respostas da anamnese">
        <button class="pf-of-total pf-resp-total fn-respondeu${grupoAberto === 'responderam' ? ' selecionado' : ''}" type="button" data-act="pfanamnese" data-grupo="responderam" aria-expanded="${grupoAberto === 'responderam'}" aria-label="Responderam à anamnese: ${responderam.length} pessoas"${responderam.length ? '' : ' disabled'}><b>${responderam.length}</b><span>Responderam</span></button>
        <button class="pf-of-total pf-resp-total fn-faltam${grupoAberto === 'faltam' ? ' selecionado' : ''}" type="button" data-act="pfanamnese" data-grupo="faltam" aria-expanded="${grupoAberto === 'faltam'}" aria-label="Faltam responder à anamnese: ${faltam.length} pessoas"${faltam.length ? '' : ' disabled'}><b>${faltam.length}</b><span>Faltam</span></button>
      </div>
      ${listaAberta ? `<div class="pf-grupo"><div class="pf-gt">${tituloLista}<span class="count">${listaAberta.length}</span></div><ul class="pf-lista">${listaAberta.map((p) => `<li>${esc(p.nome)}</li>`).join('')}</ul></div>` : ''}
    </section>
    <section class="ana-adm-bloco">
      <div class="ana-adm-bloco-titulo">Respostas individuais</div>
      <label class="field">Ver as respostas de<select data-act="anapessoa" aria-label="De quem são as respostas">
        <option value="">— escolha a pessoa —</option>
        ${todos.map((t) => `<option value="${t.pessoaId}" ${t.pessoaId === u.anaPessoa ? 'selected' : ''}>${esc(t.nome)}${anamnesePreenchida(A.perguntas, R[t.pessoaId]) ? ' ✓' : ''}</option>`).join('')}</select></label>
      ${x ? `<div class="ana-ver">${A.perguntas.map((q, i) => { const v = val(q, (R[x.pessoaId] || {})[q.id]); return `<div><span class="ana-q">${i + 1}. ${esc(q.texto)}</span><span class="${v ? 'ana-r' : 'muted'}">${esc(v || 'sem resposta')}</span></div>`; }).join('')}</div>` : '<p class="muted" style="margin:0">Escolha uma pessoa para consultar as respostas.</p>'}
    </section>
    <section class="ana-adm-bloco">
    <div class="ana-adm-h"><b>Perguntas</b> <span class="muted">(${A.perguntas.length})</span>
      <button class="btn link small" type="button" data-act="anaperguntas" aria-expanded="${!!u.anamneseAdminAberta}" aria-controls="ana-adm-conteudo">${u.anamneseAdminAberta ? 'Ocultar perguntas' : 'Ver perguntas'}</button></div>
    <div id="ana-adm-conteudo" ${u.anamneseAdminAberta ? '' : 'hidden'}>
    ${u.anaNova || u.anaEditPergunta ? '' : '<div class="row" style="justify-content:flex-end"><button class="btn small" data-act="ananova"><span aria-hidden="true">＋</span> Adicionar pergunta</button></div>'}
    ${A.perguntas.length > 1 && !u.anaNova && !u.anaEditPergunta ? '<p class="ana-instr">Use as setas para mudar a ordem. Se preferir, também pode arrastar pelo ícone ⠿.</p>' : ''}
    ${u.anaNova ? `<div class="ana-nova">
      <label class="field">Pergunta<input type="text" id="ana-texto" maxlength="${ANAMNESE_PERGUNTA_MAX}" placeholder="Cabe numa linha" autocomplete="off"></label>
      <span class="ana-sn"><span class="muted">Resposta:</span>${ANAMNESE_TIPOS.map(([k, l], i) => `<label class="check"><input type="radio" name="ana-tipo" value="${k}" ${i ? '' : 'checked'}> ${l}</label>`).join('')}</span>
      <span class="row"><button class="btn small primary" data-act="anaperg">Salvar pergunta</button><button class="btn small" data-act="ananova">Cancelar</button></span></div>` : ''}
    ${A.perguntas.length ? `<ol class="ana-perg">${A.perguntas.map((q, i) => u.anaEditPergunta === q.id
      ? `<li class="ana-editando" data-pergunta-id="${q.id}"><label class="ana-edit-field">Pergunta<input type="text" id="ana-editar-texto" maxlength="${ANAMNESE_PERGUNTA_MAX}" value="${esc(q.texto)}"></label>
          <span class="row"><button class="btn small primary" data-act="anasalvarpergunta" data-id="${q.id}">Salvar</button><button class="btn small" data-act="anacancelareditar">Cancelar</button></span></li>`
      : `<li data-pergunta-id="${q.id}"><span class="ana-ordem"><button type="button" class="ana-mover" data-act="anamover" data-id="${q.id}" data-direcao="-1" aria-label="Mover pergunta ${i + 1} para cima" title="Mover para cima" ${i === 0 || u.anaReordenando ? 'disabled' : ''}>↑</button>
          <button type="button" class="ana-mover" data-act="anamover" data-id="${q.id}" data-direcao="1" aria-label="Mover pergunta ${i + 1} para baixo" title="Mover para baixo" ${i === A.perguntas.length - 1 || u.anaReordenando ? 'disabled' : ''}>↓</button></span>
          <button type="button" class="ana-arrastar" data-ana-arrastar aria-label="Arrastar para reordenar" title="Arraste para reordenar">⠿</button>
          <span>${esc(q.texto)} <span class="tag">${ANAMNESE_TIPO_LABEL[q.tipo] || 'Texto'}${q.obrigatoria === false ? ' · opcional' : ''}</span></span>
          ${estado.confirm === 'anaq:' + q.id ? `<button class="btn small danger" data-act="anaexcluir" data-id="${q.id}">Excluir</button>`
            : `<span class="ana-acoes"><button class="btn small" data-act="anaeditarpergunta" data-id="${q.id}" title="Editar pergunta" aria-label="Editar pergunta">Editar</button><button class="btn small lock-x" data-act="askdel" data-k="anaq:${q.id}" title="Excluir a pergunta (as respostas dela também saem)" aria-label="Excluir a pergunta">✕</button></span>`}</li>`).join('')}</ol>`
      : '<p class="muted" style="margin:0;font-size:.88rem">Nenhuma pergunta ainda.</p>'}
    <p class="ana-instr">O arquivo contém informações pessoais e de saúde. Compartilhe apenas com pessoas autorizadas.</p>
    <button class="btn" data-act="anacompartilhar"><span aria-hidden="true">📄</span> Compartilhar todas as respostas (arquivo)</button>
    </div>
    </section>
    </div>` };
}

export async function salvarOrdemAnamnese(ids) {
  if (await acaoAnamnese('reordenar', { ids })) toast('Ordem das perguntas atualizada.');
}

export const cliquesAnamnese = {
  // Anamnese (pessoa): Editar e Salvar abrem a janela de confirmação.
  anaeditar() { U().anaConf = 'editar'; avisar(); },
  anasalvar() { U().anaRasc = lerAnamneseTela(); U().anaConf = 'salvar'; avisar(); },
  anacancelar() { U().anaEdit = false; U().anaRasc = null; avisar(); },
  anaconfnao() { U().anaConf = null; avisar(); },
  async anaconfsim() {
    const u = U();
    const A = estado.anamnese;
    if (u.anaConf === 'editar') {
      u.anaConf = null; u.anaEdit = true; u.anaRasc = { ...(A.minhas || {}) }; u.abertos.anamnese = true;
      avisar();
      return;
    }
    u.anaConf = null;
    const r = u.anaRasc || {};
    if (await acaoAnamnese('responder', { respostas: Object.fromEntries(A.perguntas.map((q) => [q.id, r[q.id] || ''])) })) {
      u.anaEdit = false; u.anaRasc = null;
      toast('Anamnese salva.');
      avisar();
    }
  },
  // Anamnese (admin): perguntas, respostas de uma pessoa e o arquivo para o WhatsApp.
  ananova() { U().anaNova = !U().anaNova; avisar(); if (U().anaNova) document.getElementById('ana-texto')?.focus(); },
  anaeditarpergunta(el) {
    U().anaNova = false;
    U().anaEditPergunta = el.dataset.id;
    avisar();
    document.getElementById('ana-editar-texto')?.focus();
  },
  anacancelareditar() { U().anaEditPergunta = null; avisar(); },
  async anasalvarpergunta(el) {
    const texto = (document.getElementById('ana-editar-texto')?.value || '').replace(/\s+/g, ' ').trim();
    if (!texto) { toast('Escreva a pergunta.'); return; }
    if (await acaoAnamnese('editarPergunta', { id: el.dataset.id, texto })) {
      U().anaEditPergunta = null;
      toast('Pergunta atualizada.');
      avisar();
    }
  },
  async anaperg() {
    const texto = (document.getElementById('ana-texto')?.value || '').replace(/\s+/g, ' ').trim();
    const tipo = document.querySelector('input[name=ana-tipo]:checked')?.value;
    if (!texto) { toast('Escreva a pergunta.'); return; }
    if (await acaoAnamnese('pergunta', { texto, tipo })) { U().anaNova = false; toast('Pergunta adicionada.'); avisar(); }
  },
  async anamover(el) {
    if (U().anaReordenando) return;
    const perguntas = estado.anamnese?.perguntas || [];
    const origem = perguntas.findIndex((q) => q.id === el.dataset.id);
    const destino = origem + Number(el.dataset.direcao);
    if (origem < 0 || destino < 0 || destino >= perguntas.length) return;
    const ids = perguntas.map((q) => q.id);
    [ids[origem], ids[destino]] = [ids[destino], ids[origem]];
    U().anaReordenando = true;
    avisar();
    try { await salvarOrdemAnamnese(ids); }
    finally { U().anaReordenando = false; avisar(); }
  },
  async anaexcluir(el) { estado.confirm = null; if (await acaoAnamnese('excluirPergunta', { id: el.dataset.id })) toast('Pergunta excluída.'); },
  // Um arquivo de texto com as respostas de todos: o celular oferece o WhatsApp; sem isso, baixa o arquivo.
  async anacompartilhar() {
    const A = estado.anamnese;
    const pessoas = (estado.perfil.todos || []).map((t) => ({ id: t.pessoaId, nome: t.nome }));
    const txt = textoAnamnese(A.perguntas, pessoas, respostasPorPessoa(A.todas), hoje());
    const nome = `anamnese-${hoje()}.txt`;
    try {
      const f = new File([txt], nome, { type: 'text/plain' });
      if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: 'Anamnese' }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    baixar(new Blob([txt], { type: 'text/plain' }), nome);
    toast('Arquivo baixado: anexe no WhatsApp.');
  },
  anaperguntas() {
    U().anamneseAdminAberta = !U().anamneseAdminAberta;
    avisar();
  },
};

export const mudancasAnamnese = {
  async anavisibilidade(t) {
    if (await acaoAnamnese('visibilidade', { visivel: t.checked })) {
      toast(t.checked ? 'Anamnese exibida para os usuários.' : 'Anamnese ocultada dos usuários.');
    }
  },
  // Anamnese: guarda o que foi escolhido/digitado (sem redesenhar).
  anaresp(t) {
    if (!U().anaEdit) return;
    const r = (U().anaRasc ||= {});
    if (t.type === 'checkbox') {
      r[t.dataset.q] = [...document.querySelectorAll(`.ana-lista input[type=checkbox][data-q="${t.dataset.q}"]:checked`)].map((x) => x.value);
    } else r[t.dataset.q] = t.value;
  },
  anapessoa(t) { U().anaPessoa = t.value; avisar(); },
};
