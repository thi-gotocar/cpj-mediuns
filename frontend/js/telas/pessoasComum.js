// Pessoas: ajudantes usados pela tela e pelas peças (cabeçalho que dobra, data, nome da função).



export const cabDobra = (act, titulo, count, aberto) => `<button class="grp-h dobra" data-act="${act}" aria-expanded="${aberto}" aria-label="${aberto ? 'Minimizar' : 'Expandir'}">
  <h2>${titulo}</h2><span class="count">${count} <span class="seta" aria-hidden="true">${aberto ? '▾' : '▸'}</span></span></button>`;

export const dBR = (s) => { const [y, m, d] = s.split('-'); return `${d}/${m}/${y}`; };

// Licenças em vigor ou futuras (as que já terminaram saem da lista sozinhas), dentro do card da Corrente.
// Cada uma num mini bloco: cruz vermelha, nome, datas e Editar; embaixo, o motivo.
// Licença não mexe em gira encerrada (ela guarda o retrato de como estava ao encerrar).

export const nomeFuncao = (p) => (p.funcao === 'extra' ? 'at. extra' : 'médium de passe');

// Lembra quais editores de linhas estão abertos entre redesenhos.
export const estadoAberto = new Set();
document.addEventListener('toggle', (e) => {
  const d = e.target;
  if (d instanceof HTMLDetailsElement && d.classList.contains('linhas')) {
    if (d.open) estadoAberto.add(d.dataset.id); else estadoAberto.delete(d.dataset.id);
  }
}, true);
