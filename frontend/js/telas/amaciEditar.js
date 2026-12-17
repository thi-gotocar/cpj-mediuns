// Amaci (admin): novo amaci, editar a data e excluir.

import { estado, carregarEventosTipos, cadastrarAmaciPassado, acaoEventos, avisar } from '../estado.js';
import { esc, toast, hoje, dShort } from '../util.js';
import { ui } from './amaciComum.js';

// Root: corrige o nome e a data de um amaci (o mesmo evento do ＋ Evento da Geral; o tipo continua o mesmo).
export function formEditar(ev) {
  const E = ui.editar;
  const carregando = estado.eventosTipos === null;   // os eventos (com o tipo de cada um) chegam pelo ameditar
  const dis = carregando ? ' disabled' : '';
  return `<form id="f-amaci-ed" class="am-novo am-padm-edf" data-id="${ev.id}" autocomplete="off">
    <div class="am-novo-l">
      <label class="field">Data<input type="text" name="data" inputmode="numeric" maxlength="10" data-mascara="data" placeholder="31/10/2026" required value="${esc(E.data)}"${dis}></label>
    </div>
    <label class="field">Nome<input type="text" name="nome" maxlength="120" required value="${esc(E.nome)}"${dis}></label>
    <div class="row" style="justify-content:flex-end;gap:8px"><button type="button" class="btn small" data-act="ameditarcancel">Cancelar</button><button class="btn small primary" type="submit"${ui.editSalvando || carregando ? ' disabled' : ''}>${ui.editSalvando ? 'Salvando…' : carregando ? 'Carregando…' : 'Salvar'}</button></div>
  </form>`;
}

// "31/10/2026" ou "31/10/26" → 'AAAA-MM-DD'; "31/10" fica no ano que já estava. Data que não existe → null.
function dataEditada(txt, anoAtual) {
  const m = String(txt || '').trim().match(/^(\d{1,2})\s*[/.-]\s*(\d{1,2})(?:\s*[/.-]\s*(\d{2}|\d{4}))?$/);
  if (!m) return null;
  const d = Number(m[1]), mes = Number(m[2]);
  const a = m[3] ? Number(m[3].length === 2 ? '20' + m[3] : m[3]) : Number(anoAtual);
  const x = new Date(Date.UTC(a, mes - 1, d));
  return x.getUTCFullYear() === a && x.getUTCMonth() === mes - 1 && x.getUTCDate() === d ? x.toISOString().slice(0, 10) : null;
}

export async function enviarEdicao(form) {
  if (ui.editSalvando) return;
  const id = form.dataset.id;
  const ev = (estado.amaci?.presencaAdmin?.amacis || []).find((x) => x.id === id);
  const tipo = (estado.eventos || []).find((x) => x.id === id)?.tipo;
  ui.editar = { id, data: form.elements.data.value, nome: form.elements.nome.value };
  const data = dataEditada(ui.editar.data, (ev?.data || hoje()).slice(0, 4));
  const nome = ui.editar.nome.replace(/\s+/g, ' ').trim();
  if (!data) { toast('Data inválida. Use o formato 31/10/2026.'); return; }
  if (!nome) { toast('Digite o nome do amaci.'); return; }
  if (!tipo) { toast('Não achei o amaci nos eventos. Abra a aba de novo e tente outra vez.'); return; }
  const hojeData = estado.amaci?.presencaAdmin?.hoje || hoje();
  ui.editSalvando = true;
  avisar();
  const ok = await acaoEventos('evento', { id, data, nome, tipo });
  ui.editSalvando = false;
  if (ok) {
    ui.editar = null;
    estado.amaci = null;   // busca de novo com o nome e a data novos
    toast(data > hojeData ? 'Amaci alterado. Com data futura, ele sai desta lista até o dia.' : 'Amaci alterado.');
  }
  avisar();
}

// Tipos de evento de amaci (com "Amaci" no nome) em que a turma está marcada: é neles que o amaci da turma é cadastrado.
const tiposAmaciDa = (turmaId) => (estado.eventosTipos?.tipos || [])
  .filter((t) => (t.chave === 'amaci' || /amaci/i.test(t.nome)) && (t.turmas || []).includes(turmaId));

// Root: cadastra aqui um amaci que já aconteceu (data digitada, sem calendário), no tipo de amaci da turma escolhida;
// depois marca a presença na lista.
export function blocoNovoAmaci(turma) {
  const msg = ui.novoMsg ? `<p class="am-novo-msg ${ui.novoMsg.ok ? 'ok' : 'erro'}" role="${ui.novoMsg.ok ? 'status' : 'alert'}">${esc(ui.novoMsg.texto)}</p>` : '';
  if (!ui.novo) return `${msg}<button class="btn small am-novo-bt" data-act="amnovo">＋ Cadastrar amaci que já passou</button>`;
  if (estado.eventosTipos === null) { carregarEventosTipos(); return '<p class="muted am-pres-nota">Carregando os tipos de evento…</p>'; }
  const tipos = tiposAmaciDa(turma.id);
  if (!tipos.length) {
    return `<div class="am-novo"><p class="muted am-pres-nota">A ${esc(turma.nome)} não está marcada em nenhum tipo de amaci. Crie o tipo (ex.: <b>${esc(turma.nome)} - Amaci</b>) em Geral → ＋ Evento → Tipos de evento e marque a turma nele.</p>
      <button class="btn small" data-act="amnovocancel">Fechar</button></div>`;
  }
  const V = ui.novoRasc || {};
  return `<form id="f-amaci-novo" class="am-novo" autocomplete="off">
    <b>Amaci que já passou · ${esc(turma.nome)}</b>
    ${msg}
    <div class="am-novo-l">
      <label class="field">Data<input type="text" name="data" inputmode="numeric" maxlength="10" data-mascara="data" placeholder="31/10/2026" required value="${esc(V.data || '')}"></label>
      ${tipos.length > 1 ? `<label class="field">Tipo<select name="tipo">${tipos.map((t) => `<option value="${esc(t.chave)}"${t.chave === V.tipo ? ' selected' : ''}>${esc(t.nome)}</option>`).join('')}</select></label>` : `<input type="hidden" name="tipo" value="${esc(tipos[0].chave)}">`}
    </div>
    <label class="field">Nome<input type="text" name="nome" maxlength="120" placeholder="Ex.: Amaci de Oxalá" required value="${esc(V.nome || '')}"></label>
    <div class="row" style="justify-content:flex-end;gap:8px"><button type="button" class="btn small" data-act="amnovocancel">Cancelar</button><button class="btn small primary" type="submit"${ui.novoSalvando ? ' disabled' : ''}>${ui.novoSalvando ? 'Cadastrando…' : 'Cadastrar'}</button></div>
  </form>`;
}

// "31/10/2026", "31/10/26" ou "31/10" (sem o ano: a data mais recente que já passou) → 'AAAA-MM-DD', ou null.
function dataPassada(txt, hojeData) {
  const m = String(txt || '').trim().match(/^(\d{1,2})\s*[/.-]\s*(\d{1,2})(?:\s*[/.-]\s*(\d{2}|\d{4}))?$/);
  if (!m) return null;
  const d = Number(m[1]), mes = Number(m[2]);
  const montar = (a) => {
    const x = new Date(Date.UTC(a, mes - 1, d));
    return x.getUTCFullYear() === a && x.getUTCMonth() === mes - 1 && x.getUTCDate() === d ? x.toISOString().slice(0, 10) : null;
  };
  const ano = Number(hojeData.slice(0, 4));
  if (m[3]) return montar(Number(m[3].length === 2 ? '20' + m[3] : m[3]));
  const este = montar(ano);
  return este && este <= hojeData ? este : montar(ano - 1);
}

export async function enviarNovoAmaci(form) {
  if (ui.novoSalvando) return;
  const hojeData = estado.amaci?.presencaAdmin?.hoje || hoje();
  ui.novoRasc = { data: form.elements.data.value, nome: form.elements.nome.value, tipo: form.elements.tipo.value };
  const data = dataPassada(ui.novoRasc.data, hojeData);
  const nome = ui.novoRasc.nome.replace(/\s+/g, ' ').trim();
  const erro = (texto) => { ui.novoMsg = { ok: false, texto }; avisar(); };
  if (!data) return erro('Não cadastrado: data inválida. Use o formato 31/10/2026.');
  if (data > hojeData) return erro('Não cadastrado: aqui é só amaci que já passou. Amaci futuro vai no ＋ Evento da aba Geral.');
  if (!nome) return erro('Não cadastrado: digite o nome do amaci.');
  ui.novoSalvando = true;
  ui.novoMsg = null;
  avisar();
  const r = await cadastrarAmaciPassado({ data, nome, tipo: ui.novoRasc.tipo });
  ui.novoSalvando = false;
  if (!r.ok) return erro('Não cadastrado: ' + r.erro);
  const dBR = `${data.slice(8, 10)}/${data.slice(5, 7)}/${data.slice(0, 4)}`;
  ui.novo = false;
  ui.novoRasc = null;
  ui.novoMsg = { ok: true, texto: `✅ Amaci cadastrado: ${nome} · ${dBR}. Ele já está aberto na lista para marcar a presença.` };
  ui.abrirNovo = { data, nome };
  ui.presQ = null;
  estado.amaci = null;   // busca de novo: o amaci novo entra na lista
  toast(`Amaci cadastrado em ${dBR}.`);
  avisar();
}

export const cliquesEditar = {
  amnovo() { ui.novo = true; ui.novoMsg = null; avisar(); },
  ameditar(el) {
    const ev = (estado.amaci?.presencaAdmin?.amacis || []).find((x) => x.id === el.dataset.id);
    ui.editar = ui.editar?.id === el.dataset.id || !ev ? null : { id: ev.id, data: dShort(ev.data), nome: ev.nome };
    ui.excluir = null;
    if (ui.editar && estado.eventosTipos === null) carregarEventosTipos();
    avisar();
  },
  ameditarcancel() { ui.editar = null; avisar(); },
  amexcluir(el) { ui.editar = null; ui.excluir = ui.excluir === el.dataset.id ? null : el.dataset.id; avisar(); },
  amexcluircancel() { ui.excluir = null; avisar(); },
  async amexcluirok(el) {
    if (ui.excluindo) return;
    ui.excluindo = true;
    avisar();
    const ok = await acaoEventos('excluirEvento', { id: el.dataset.id });
    ui.excluindo = false;
    ui.excluir = null;
    if (ok) {
      if (ui.presEv === el.dataset.id) ui.presEv = null;
      ui.novoMsg = null;
      estado.amaci = null;   // busca de novo sem o amaci excluído
      toast('Amaci excluído.');
    }
    avisar();
  },
  amnovocancel() { ui.novo = false; ui.novoRasc = null; ui.novoMsg = null; avisar(); },
};
