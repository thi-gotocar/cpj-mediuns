// Pessoas: licenças (as de agora e o histórico), com editar, remover e o rascunho que um redesenho não apaga.

import { estado, salvarLicenca, editarLicenca, removerLicenca, avisar } from '../estado.js';
import { esc, toast, hoje } from '../util.js';
import { dBR } from './pessoasComum.js';

export function listaLicencas(ps, editar) {
  const hj = hoje();
  const lics = ps.flatMap((p) => (p.licencas || []).filter((l) => l.fim >= hj).map((l) => ({ ...l, pessoa: p })))
    .sort((a, b) => a.inicio.localeCompare(b.inicio) || a.pessoa.nome.localeCompare(b.pessoa.nome, 'pt-BR'));
  if (!lics.length) return '';
  return `<div class="lic-lista">${lics.map((l) => {
    if (editar && estado.editLic === l.id) {
      return `<div class="lic-mini lic-ed"><div class="lic-l1"><span class="cruz-vermelha" aria-hidden="true">✚</span><span class="nm">${esc(l.pessoa.nome)}</span></div>
        <div class="row"><label class="field" style="flex:1 1 130px">Início<input type="date" id="el-i" value="${l.inicio}"></label>
        <label class="field" style="flex:1 1 130px">Fim<input type="date" id="el-f" value="${l.fim}"></label>
        <label class="field" style="flex:2 1 200px">Motivo<input type="text" id="el-m" maxlength="200" value="${esc(l.motivo || '')}"></label></div>
        <div class="row"><button class="btn small primary" data-act="salvarlic" data-id="${l.id}">Salvar</button><button class="btn small" data-act="cancelarlic">Cancelar</button>
          <button class="btn small danger" data-act="excluirask" data-tipo="lic" data-id="${l.id}">Remover</button></div></div>`;
    }
    return `<div class="lic-mini"><div class="lic-l1"><span class="cruz-vermelha" aria-hidden="true">✚</span><span class="lic-txt"><span class="nm">${esc(l.pessoa.nome)}</span> <span class="lic-datas">${dBR(l.inicio)} a ${dBR(l.fim)}</span></span>
        ${editar ? `<button class="btn small pp-ico" data-act="editlic" data-id="${l.id}" aria-label="Editar licença de ${esc(l.pessoa.nome)}" title="Editar"><span aria-hidden="true">✎</span></button>` : ''}</div>
      ${l.motivo ? `<div class="lic-mot muted">${esc(l.motivo)}</div>` : ''}</div>`;
  }).join('')}</div>`;
}

// Adicionar → Licença: ao escolher a pessoa, o histórico de todas as licenças dela (uma por linha), com Editar.
export function historicoLicencas(p) {
  if (!p) return '';
  const lics = [...(p.licencas || [])].sort((a, b) => b.inicio.localeCompare(a.inicio));
  const hj = hoje();
  return `<div class="lic-hist"><div class="grp-h"><h3>Histórico de licenças · ${esc(p.nome)}</h3><span class="count">${lics.length}</span></div>
    ${lics.length ? lics.map((l) => {
      if (estado.editLicH === l.id) {
        return `<div class="lic-h-l lic-ed"><div class="lic-datas-f"><label class="field">Início<input type="date" id="elh-i" value="${l.inicio}"></label>
          <label class="field">Fim<input type="date" id="elh-f" value="${l.fim}"></label></div>
          <label class="field">Motivo<input type="text" id="elh-m" maxlength="200" value="${esc(l.motivo || '')}"></label>
          <div class="row"><button class="btn small primary" type="button" data-act="salvarlich" data-id="${l.id}">Salvar</button><button class="btn small" type="button" data-act="cancelarlich">Cancelar</button>
            <button class="btn small danger" type="button" data-act="excluirask" data-tipo="lic" data-id="${l.id}">Remover</button></div></div>`;
      }
      const sit = l.fim < hj ? '' : l.inicio <= hj ? ' <span class="badge lic">em andamento</span>' : ' <span class="badge rep">futura</span>';
      return `<div class="lic-h-l"><span class="lic-h-t"><b>${dBR(l.inicio)} a ${dBR(l.fim)}</b>${sit}${l.motivo ? `<span class="muted"> · ${esc(l.motivo)}</span>` : ''}</span>
        <button class="btn small pp-ico" type="button" data-act="editlich" data-id="${l.id}" aria-label="Editar licença de ${dBR(l.inicio)} a ${dBR(l.fim)}" title="Editar"><span aria-hidden="true">✎</span></button></div>`;
    }).join('') : '<p class="nota">Nenhuma licença registrada.</p>'}</div>`;
}

// Guarda o que já foi digitado no cadastro de licença antes de redesenhar.
export function guardarRascunhoLic() {
  const i = document.getElementById('lic-i');
  if (i) estado.licRasc = { i: i.value, f: document.getElementById('lic-f')?.value || '', m: document.getElementById('lic-m')?.value || '' };
}

export async function enviarLicenca() {
  const pessoa = document.getElementById('lic-p').value;
  const inicio = document.getElementById('lic-i').value;
  const fim = document.getElementById('lic-f').value;
  if (!pessoa) { toast('Escolha a pessoa.'); return; }
  if (!inicio || !fim) { toast('Informe o início e o fim da licença.'); return; }
  if (fim < inicio) { toast('A data final é antes do início.'); return; }
  guardarRascunhoLic();
  estado.licPessoa = pessoa;
  if (await salvarLicenca(pessoa, inicio, fim, document.getElementById('lic-m').value.trim())) { estado.licRasc = null; toast('Licença cadastrada.'); avisar(); }
}

export const cliquesLicencas = {
  editlich(el) { guardarRascunhoLic(); estado.editLicH = el.dataset.id; avisar(); },
  cancelarlich() { guardarRascunhoLic(); estado.editLicH = null; avisar(); },
  async salvarlich(el) {
    guardarRascunhoLic();
    const inicio = document.getElementById('elh-i').value;
    const fim = document.getElementById('elh-f').value;
    if (!inicio || !fim) { toast('Informe o início e o fim da licença.'); return; }
    if (fim < inicio) { toast('A data final é antes do início.'); return; }
    if (await editarLicenca(el.dataset.id, inicio, fim, document.getElementById('elh-m').value.trim())) { estado.editLicH = null; toast('Licença alterada.'); avisar(); }
  },
  editlic(el) { estado.editLic = el.dataset.id; avisar(); },
  cancelarlic() { estado.editLic = null; avisar(); },
  async salvarlic(el) {
    const inicio = document.getElementById('el-i').value;
    const fim = document.getElementById('el-f').value;
    if (!inicio || !fim) { toast('Informe o início e o fim da licença.'); return; }
    if (fim < inicio) { toast('A data final é antes do início.'); return; }
    if (await editarLicenca(el.dataset.id, inicio, fim, document.getElementById('el-m').value.trim())) { estado.editLic = null; toast('Licença alterada.'); avisar(); }
  },
  dellic(el) { estado.confirm = null; estado.editLic = null; removerLicenca(el.dataset.id); },
};

export const mudancasLicencas = {
  licpessoa(t) { guardarRascunhoLic(); estado.licPessoa = t.value; estado.editLicH = null; avisar(); },
};
