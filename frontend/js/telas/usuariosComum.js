// Admin root: ajudantes usados pela tela e pelas peças (blocos que dobram, busca por nome).



export const secao = (titulo) => `<h3 class="root-secao">${titulo}</h3>`;

export const paraBusca = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('pt-BR');

// Todos os blocos da aba começam minimizados; tocar no título expande e recolhe (enquanto o app estiver aberto).
export const abertosRoot = new Set();

export const cabRoot = (k, titulo, count = '', ab = abertosRoot.has(k)) => `<button class="grp-h dobra" data-act="dobrarroot" data-k="${k}" aria-expanded="${ab}"><h2>${titulo}</h2><span class="count">${count} <span class="seta" aria-hidden="true">${ab ? '▾' : '▸'}</span></span></button>`;

// ---------- acessos: um bloco só, por perfil ----------
// Cada perfil é um grupo que minimiza, com as pessoas que têm acesso por e-mail nele, o ＋ para dar acesso a mais
// alguém já nesse perfil e, em ⚙️, o que o perfil pode ver e editar em cada aba (Renomear e Excluir perfil também).
