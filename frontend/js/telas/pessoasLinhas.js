// Pessoas: linhas de cada pessoa (resumo e editor com "Todas").

import { LINHAS_CADASTRO, LINHA_LABEL, LINHA_KEYS } from '/shared/regras.js';
import { config } from '/shared/config.js';
import { estado, atualizarPessoa } from '../estado.js';
import { esc } from '../util.js';
import { nomeFuncao, estadoAberto } from './pessoasComum.js';

// Escolhas de entidades de cada função, nesta ordem:
// "linhas": as do cadastro (valem no sorteio; nenhuma marcada = em todas as giras).
// "afinidadePasse" / "afinidadeExtra": as mesmas do Perfil (100% de afinidade e segurança).
const CAMPOS_LINHAS = { extra: ['linhas', 'afinidadePasse'], passe: ['linhas', 'afinidadeExtra'], cambone: ['afinidadePasse'] };

const NOME_CAMPO = { afinidadePasse: 'médium de passe', afinidadeExtra: 'atendimento extra' };

export const camposDe = (p) => CAMPOS_LINHAS[p.funcao] || [];

// "Todas" = todas as entidades marcadas. Nenhuma marcada = não está apto a nenhuma.
const todasMarcadas = (c, ls) => LINHA_KEYS.every((k) => ls.includes(k));

const rotLinhas = (ls) => (LINHA_KEYS.every((k) => ls.includes(k)) ? 'todas as giras' : ls.map((l) => LINHA_LABEL[l] || l).join(', '));

export function resumoLinhas(p) {
  return camposDe(p).map((c) => {
    const ls = p[c] || [];
    const t = c === 'linhas'
      ? (!ls.length ? `⚠️ Nenhuma marcada: não atua como ${nomeFuncao(p)} em nenhuma gira (cambona).`
        : todasMarcadas(c, ls) ? `Como ${nomeFuncao(p)} em todas as giras.` : `Como ${nomeFuncao(p)} em: ${rotLinhas(ls)}. Nas outras giras, cambona.`)
      : (ls.length ? `Confiante como ${NOME_CAMPO[c]} em: ${rotLinhas(ls)}.` : `Como ${NOME_CAMPO[c]}: nenhuma marcada (não apto).`);
    return `<span class="muted">${t}</span>`;
  }).join('');
}

export function editorLinhas(p, c) {
  const ls = p[c] || [];
  const chave = p.id + ':' + c;
  const resumo = c === 'linhas'
    ? (!ls.length ? `⚠️ Como ${nomeFuncao(p)}: nenhuma marcada (não apto) · escolher`
      : todasMarcadas(c, ls) ? `Como ${nomeFuncao(p)} em todas as giras` : `Como ${nomeFuncao(p)} em ${ls.length} linha${ls.length > 1 ? 's' : ''}: ${rotLinhas(ls)}`)
    : (ls.length ? `Confiante como ${NOME_CAMPO[c]} em: ${rotLinhas(ls)}` : `Como ${NOME_CAMPO[c]}: nenhuma marcada (não apto) · escolher`);
  const texto = c === 'linhas'
    ? `Marque as linhas em que atua como ${nomeFuncao(p)}. Nas giras das outras linhas, entra no sorteio como cambone. Marque “Todas” para atuar em todas as giras. Sem nenhuma marcada, não está apto a nenhuma: cambona em todas.`
    : `Marque as entidades em que tem 100% de afinidade e segurança como ${NOME_CAMPO[c]} (o mesmo que a pessoa marca no Perfil). Vale para a Sugestão ${esc(config().sugestao)}.`;
  return `<details class="linhas"${estadoAberto.has(chave) ? ' open' : ''} data-id="${chave}">
    <summary>${resumo}</summary>
    <p class="nota" style="margin:6px 0">${texto}</p>
    <label class="chip chip-todas"><input type="checkbox" id="ln-${p.id}-${c}-todas" data-act="lnedit" data-c="${c}" data-todas="1" ${todasMarcadas(c, ls) ? 'checked' : ''}> Todas</label>
    ${LINHAS_CADASTRO.map((grp) => `<div class="lgrp"><span class="tag">${grp.grupo}</span><div class="lchips">${grp.itens.map(([k, label]) =>
      `<label class="chip"><input type="checkbox" id="ln-${p.id}-${c}-${k}" data-act="lnedit" data-c="${c}" data-l="${k}" ${ls.includes(k) ? 'checked' : ''}> ${k === 'mista' ? 'Encontro das Linhas (Mista)' : label}</label>`).join('')}</div></div>`).join('')}
  </details>`;
}

export const mudancasLinhas = {
  // Em Editar: marca/desmarca na tela (grava só no Salvar). "Todas" marca ou desmarca todas da mesma escolha.
  lnedit(t) {
    const box = t.closest('details');
    if (!box) return;
    const itens = [...box.querySelectorAll(`input[data-act="lnedit"][data-c="${t.dataset.c}"][data-l]`)];
    const todas = box.querySelector(`input[data-act="lnedit"][data-c="${t.dataset.c}"][data-todas]`);
    if (t.dataset.todas) itens.forEach((i) => { i.checked = t.checked; });
    else if (todas) todas.checked = itens.every((i) => i.checked);
  },
  linhatodas(t) {
    const p = estado.pessoas.find((x) => x.id === t.dataset.id);
    if (!p) return;
    const c = t.dataset.c;
    atualizarPessoa(p.id, { [c]: t.checked ? [...LINHA_KEYS].sort() : [] });
  },
  linha(t) {
    const p = estado.pessoas.find((x) => x.id === t.dataset.id);
    if (!p) return;
    const c = t.dataset.c || 'linhas';
    const atuais = new Set(p[c] || []);
    if (t.checked) atuais.add(t.dataset.l); else atuais.delete(t.dataset.l);
    atualizarPessoa(p.id, { [c]: [...atuais].sort() });
  },
};
