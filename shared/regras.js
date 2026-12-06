// Regras de negócio do Sort Médiuns, sem dependência de banco nem de tela.
// Usado pelo backend (sorteio, remanejamento, validação) e pelo frontend
// (exibição, selos, exportação).
//
// Formato de uma gira:
//   { data: 'AAAA-MM-DD', entidade: '', presenca: { [pessoaId]: status },
//     pares:  [{ m: mediumId, c: camboneId, fixo, remanejado }],
//     passes: [{ m: mediumId, c: passeId,   fixo, remanejado }] }
// Status: p = Presente (padrão), na = Não atende, sup = Suporte, f = Falta, a = Ausente.

import { config } from './config.js';

export const FUNCOES = [
  { k: 'medium', label: 'Médium', pl: 'Médiuns' },
  { k: 'cambone', label: 'Cambone', pl: 'Cambones' },
  { k: 'passe', label: 'Passe', pl: 'Passe' },
  { k: 'senha', label: 'Senha', pl: 'Senha' },
  { k: 'extra', label: 'Extra', pl: 'Extras' },
];
// Curimba: cadastrada em Pessoas e nas turmas da limpeza, mas fora da presença, do sorteio e das contagens.
export const CURIMBA = 'curimba';
export const ehCurimba = (p) => p?.funcao === CURIMBA;
export const contaNaPresenca = (p) => !ehCurimba(p);
export const FUNCAO_KEYS = [...FUNCOES.map((f) => f.k), CURIMBA];
export const STATUS = { pend: 'Pendente', p: 'Presente', na: 'Não atende', sup: 'Suporte', f: 'Falta', a: 'Ausente' };
export const STATUS_KEYS = Object.keys(STATUS);

// Linhas (entidades) de trabalho. A entidade da gira é uma delas.
export const LINHAS = [
  {
    grupo: 'Linhas',
    itens: [
      ['preto-velho', 'Preto Velho'], ['malandro', 'Malandro'], ['baiano', 'Baiano'], ['cigano', 'Cigano'],
      ['marinheiro', 'Marinheiro'], ['boiadeiro', 'Boiadeiro'], ['eres', 'Erês'], ['caboclo', 'Caboclo'], ['mista', 'Encontro das Linhas'],
    ],
  },
  {
    grupo: 'Esquerda',
    itens: [['exu', 'Exu'], ['pomba-gira', 'Pomba Gira'], ['exu-mirim', 'Exu Mirim']],
  },
];
// Giras que não são de uma linha (gira interna, reunião). Nelas ninguém é convertido:
// cada um atua na própria função cadastrada.
export const GIRAS_ESPECIAIS = [['interna', 'Gira interna'], ['reuniao', 'Reunião obrigatória']];
const ESPECIAL_LABEL = Object.fromEntries(GIRAS_ESPECIAIS);
const ESPECIAIS_APELIDOS = { 'gira interna': 'interna', interna: 'interna', 'reuniao obrigatoria': 'reuniao', reuniao: 'reuniao' };
// Chave da gira especial ('interna', 'reuniao') ou null.
export const giraEspecial = (entidade) => ESPECIAIS_APELIDOS[normalizar(entidade)] || null;
export const ehGiraInterna = (entidade) => giraEspecial(entidade) === 'interna';
// Giras que juntam mais de uma linha. Só existem como gira (não se marcam na pessoa):
// quem tem qualquer uma das linhas juntas atua na própria função.
export const GIRAS_JUNTAS = [['exus-pombagira', 'Exus & Pombagira', ['exu', 'pomba-gira']]];
const JUNTAS = Object.fromEntries(GIRAS_JUNTAS.map(([k, , ls]) => [k, ls]));
// Nome do guia de atendimento da pessoa na linha desta gira (aba Perfil → Guias de atendimento).
// Gira junta (Exus & Pombagira): os das linhas dela. Sem nome cadastrado: ''.
// Se a pessoa escolheu a entidade da gira: "Exu : Tranca Rua", ou só "Exu" sem nome cadastrado nessa linha.
export function guiaNaGira(p, g) {
  const ls = linhasDaGira(g);
  if (!ls.length || !p) return '';
  const G = p.guiasAtendimento || {};
  const escolhida = entidadeEscolhida(p, g);
  if (escolhida) {
    const nomeGuia = typeof G[escolhida] === 'string' ? G[escolhida].trim() : '';
    return nomeGuia ? `${LINHA_LABEL[escolhida]} : ${nomeGuia}` : LINHA_LABEL[escolhida];
  }
  return ls.map((k) => G[k]).filter((x) => typeof x === 'string' && x.trim()).join(' / ');
}
// Linhas que a corrente pode escolher atender (todas menos o Encontro das Linhas), como [chave, nome].
export const LINHAS_ESCOLHA = LINHAS.flatMap((x) => x.itens).filter(([k]) => k !== 'mista');
// Entidades das giras (Admin root): o nome alternativo pode trazer as linhas que a corrente escolhe (atende).
let apelidosGira = [];
export const definirApelidosEntidade = (lista) => { apelidosGira = Array.isArray(lista) ? lista : []; };
// Entidade nova (sem linha correspondente): a gira guarda o nome dela em g.entidade.
export const entidadeNova = (entidade) => (entidade ? apelidosGira.find((x) => !x.linha && normalizar(x.nome) === normalizar(entidade)) || null : null);
// Linhas que valem na gira: a da entidade (com as da gira junta) ou, na entidade nova, as que a corrente escolhe.
function linhasDaGira(g) {
  const l = linhaDaEntidade(g?.entidade);
  if (l) return [l, ...(JUNTAS[l] || [])];
  return entidadeNova(g?.entidade)?.atende || [];
}
// Gira com mais de uma linha: as entidades que a pessoa pode escolher atender, como [chave, nome].
// Nome alternativo com linhas marcadas: só elas. Senão, Encontro das Linhas: todas as linhas; gira junta: só as dela;
// as outras giras (e evento): nenhuma.
export function linhasParaEscolher(g) {
  if (g?.evento) return [];
  const l = linhaDaEntidade(g?.entidade);
  const atende = l ? (g?.entidadeNome ? apelidoEntidade(g.entidadeNome, apelidosGira)?.atende : null) : entidadeNova(g?.entidade)?.atende;
  if (!l && !atende?.length) return [];
  if (Array.isArray(atende) && atende.length) return LINHAS_ESCOLHA.filter(([k]) => atende.includes(k));
  if (l === 'mista') return LINHAS_ESCOLHA;
  return (JUNTAS[l] || []).map((k) => [k, LINHA_LABEL[k]]);
}
// Ignora escolha que deixou de valer (ex.: o admin trocou a entidade da gira).
export function entidadeEscolhida(p, g) {
  const k = (g?.atende || {})[p?.id];
  return k && linhasParaEscolher(g).some(([x]) => x === k) ? k : '';
}
// Opções do seletor "Gira / entidade do dia": as linhas, as juntas (na Esquerda) e as especiais.
export const OPCOES_GIRA = [
  ...LINHAS.map((g) => (g.grupo === 'Esquerda' ? { ...g, itens: [...g.itens, ...GIRAS_JUNTAS.map(([k, l]) => [k, l])] } : g)),
  { grupo: 'Outras', itens: GIRAS_ESPECIAIS },
];
const ENTIDADE_POR_CHAVE = Object.fromEntries([
  ...OPCOES_GIRA.flatMap((g) => g.itens),
]);
// Apelidos configuráveis mantêm a linha canônica para as regras da gira.
// Entidades novas (sem linha) entram num grupo próprio, antes de Outras, com o próprio nome como valor.
export function opcoesGira(aliases = []) {
  const novas = aliases.filter((x) => !x.linha && x.nome).map((x) => [x.nome, x.nome, '']);
  const grupos = OPCOES_GIRA.map((grupo) => {
    const chaves = new Set(grupo.itens.map(([chave]) => chave));
    const itens = grupo.itens.map(([, nome]) => [nome, nome, '']);
    aliases.filter((x) => chaves.has(x.linha)).forEach((x) => {
      const canonica = ENTIDADE_POR_CHAVE[x.linha];
      if (canonica && x.nome && x.nome !== canonica) itens.push([canonica, x.nome, x.nome]);
    });
    return { grupo: grupo.grupo, itens };
  });
  if (novas.length) grupos.splice(grupos.length - 1, 0, { grupo: 'Entidades da casa', itens: novas });
  return grupos;
}

// Orixás (em ordem alfabética). Só as giras das linhas (não Esquerda nem Outras) têm orixá.
export const ORIXAS = ['Iansã', 'Iemanjá', 'Nanã', 'Obá', 'Obaluaê', 'Ogum', 'Omulu', 'Oroiná', 'Oxalá', 'Oxóssi', 'Oxum', 'Oxumaré', 'Xangô'];
export const temOrixa = (g) => {
  const l = linhaDaEntidade(g?.entidade);
  return !!l && LINHAS.find((x) => x.grupo === 'Linhas').itens.some(([k]) => k === l);
};
// Orixá da gira para mostrar (vazio se a gira não leva orixá).
export const orixaDaGira = (g) => (temOrixa(g) && ORIXAS.includes(g.orixa) ? g.orixa : '');

// Linhas que dá para marcar no cadastro de Extra/Passe: todas as giras, menos Gira interna e Reunião.
export const LINHAS_CADASTRO = OPCOES_GIRA.filter((g) => g.grupo !== 'Outras');
export const LINHA_KEYS = LINHAS_CADASTRO.flatMap((g) => g.itens.map(([k]) => k));
export const LINHA_LABEL = Object.fromEntries([...LINHAS.flatMap((g) => g.itens), ...GIRAS_JUNTAS.map(([k, l]) => [k, l])]);

const normalizar = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z]+/g, ' ').trim();
const APELIDOS = {};
LINHAS.flatMap((g) => g.itens).forEach(([k, label]) => {
  const n = normalizar(label);
  APELIDOS[n] = k;
  APELIDOS[n.split(' ').map((w) => (w.endsWith('m') ? w.slice(0, -1) + 'ns' : w + 's')).join(' ')] = k;   // plural: "Pretos Velhos", "Exus Mirins"
  APELIDOS[n.replace(/ /g, '')] = k;                           // junto: "Pombagira"
});
APELIDOS[normalizar('Ere')] = 'eres';
APELIDOS[normalizar('Mista')] = 'mista';            // nome antigo de "Encontro das Linhas"
APELIDOS[normalizar('Gira mista')] = 'mista';
['Exus & Pombagira', 'Exus e Pombagiras', 'Exu e Pomba Gira', 'Exus e Pombas Giras', 'Exu & Pombagira', 'Exus e Pombagira']
  .forEach((t) => { APELIDOS[normalizar(t)] = 'exus-pombagira'; });
APELIDOS[normalizar('Erê')] = 'eres';

// Linha correspondente ao texto da entidade da gira (ou null se não for uma das linhas).
export function linhaDaEntidade(entidade) {
  return APELIDOS[normalizar(entidade)] || null;
}

// Nome para mostrar da gira (atualiza nomes antigos, ex.: "Mista" → "Encontro das Linhas").
export function nomeGira(entidade) {
  const l = linhaDaEntidade(entidade);
  if (l) return LINHA_LABEL[l];
  const e = giraEspecial(entidade);
  return e ? ESPECIAL_LABEL[e] : String(entidade || '');
}
export const nomeEntidadeGira = (g) => g?.entidadeNome || nomeGira(g?.entidade);
// Nome da gira na aba Gira e em "Você nesta gira": o que o admin escreveu ou, sem isso, o automático.
export function tituloAutomaticoGira(g) {
  const nome = nomeEntidadeGira(g);
  if (g?.evento) return `Evento${g.entidade ? ` · ${nome}` : ''}`;
  if (!g?.entidade) return 'Gira';
  return giraEspecial(g.entidade) ? nome : `Gira de ${nome}`;
}
export const tituloGira = (g) => g?.titulo || tituloAutomaticoGira(g);
export const apelidoEntidade = (nome, aliases = []) => {
  const alvo = normalizar(nome);
  return aliases.find((x) => normalizar(x.nome) === alvo) || null;
};

// Extra e Passe marcam as linhas em que atuam nessa função ("Todas" = todas marcadas). Nas outras giras, cambonam.
// Nenhuma linha marcada = não está apto a nenhuma: cambona em toda gira de linha.
export const usaLinhas = (p) => (p.funcao === 'extra' || p.funcao === 'passe') && Array.isArray(p.linhas);

// Extra/Passe numa gira de linha que não marcou no cadastro.
export function foraDaLinha(p, g) {
  if (!usaLinhas(p)) return false;
  const linha = linhaDaEntidade(g.entidade);
  if (!linha) {
    // Entidade nova com linhas para escolher: vale quem marcou qualquer uma delas (ou a gira junta que a contém).
    const ls = entidadeNova(g.entidade)?.atende;
    if (!ls?.length) return false; // gira sem entidade definida: ninguém é convertido
    return !p.linhas.some((l) => [l, ...(JUNTAS[l] || [])].some((x) => ls.includes(x)));
  }
  // Gira junta (ex.: Exus & Pombagira): vale quem marcou a própria gira junta ou qualquer uma das linhas dela.
  return ![linha, ...(JUNTAS[linha] || [])].some((l) => p.linhas.includes(l));
}
// Trocas de função só nesta gira (2º combo da presença): 'pas' → Passe (Extra, Cambone, Senha),
// 'ext' → At. Extra (Passe), 'sen' → Senha (qualquer função da escala: a Senha não é sorteada, o admin escolhe).
// 'na' (Cambone / Não atende) cambona.
export const TROCAS_DIA = { pas: ['passe', ['extra', 'cambone', 'senha']], ext: ['extra', ['passe']], sen: ['senha', ['cambone', 'passe', 'extra', 'medium']] };
export function funcaoNaGira(p, g) {
  // Já convertida (pessoasDaGira): não converte de novo.
  if (p.funcaoCadastro) return p.funcao;
  p = pessoaNaGira(p, g);
  const r = (g.papeis || {})[p.id];
  if (TROCAS_DIA[r] && TROCAS_DIA[r][1].includes(p.funcao)) return TROCAS_DIA[r][0];
  // O admin pode manter a função do cadastro mesmo fora da linha (papeis[id] = 'cad').
  if ((g.papeis || {})[p.id] === 'cad') return p.funcao;
  return foraDaLinha(p, g) ? 'cambone' : p.funcao;
}

// Lista de pessoas com a função que cada uma exerce nesta gira.
// Entrada na corrente: antes dessa data a pessoa não conta na gira (nem presença, nem sorteio, nem limpeza).
// Saída: da data em diante também não; as giras anteriores continuam com ela.
export const naCorrenteEm = (p, data) => !data || ((!p?.entrada || p.entrada <= data) && (!p?.saida || data < p.saida));
// Gira encerrada com retrato: quem está nela é quem está no retrato (ver retratoDaGira).
export const daGira = (pessoas, g) => (temRetrato(g) ? pessoasDe(pessoas, g) : pessoas.filter((p) => naCorrenteEm(p, g.data)));
// A pessoa conta nesta gira? (para quem percorre pessoa por pessoa, ex.: Histórico)
export const naGira = (p, g) => (temRetrato(g) ? !!p && Object.prototype.hasOwnProperty.call(g.retrato, p.id) : naCorrenteEm(p, g.data));
// Quem entra pelo acesso da corrente declara a própria ausência: só em gira já criada e em aberto,
// estando Pendente, até o dia anterior ao evento (hoje = 'AAAA-MM-DD'), e enquanto ninguém marcou
// a presença dela (o último status vale; depois que está na lista de presença, só o admin muda).
export const statusMarcado = (p, g) => !!p && !!g && Object.prototype.hasOwnProperty.call(g.presenca || {}, p.id);
// Quem está cadastrado como Médium, At. Extra ou Passe escolhe a entidade enquanto a gira estiver aberta, mesmo que a
// escala o ponha para cambonar (fora da linha, Não atende, Suporte): a escolha vale se ele atuar na função. Não escolhe
// quem não vem (ausência, falta ou licença).
const FUNCOES_COM_ENTIDADE = ['medium', 'extra', 'passe'];
export const podeEscolherEntidade = (p, g) => !!p && !!g && !g.encerrada && linhasParaEscolher(g).length > 0
  && naCorrenteEm(p, g.data) && ['p', 'pend'].includes(presencaDe(p, g))
  && FUNCOES_COM_ENTIDADE.includes(p.funcaoCadastro || pessoaNaGira(p, g).funcao);
export const podeDeclararAusencia = (p, g, hoje) => !!p && !!g && !g.encerrada && !ehCurimba(p)
  && naCorrenteEm(p, g.data) && hoje < g.data && presencaDe(p, g) === 'pend' && !statusMarcado(p, g);

export function pessoasDaGira(pessoas, g) {
  return daGira(pessoas, g).map((p) => {
    const f = funcaoNaGira(p, g);
    return f === p.funcao ? p : { ...p, funcao: f, funcaoCadastro: p.funcao };
  });
}

export function giraVazia(data) {
  return { data, entidade: '', presenca: {}, papeis: {}, pares: [], passes: [], pendentePadrao: true };
}

export function ordenarPessoas(ps) {
  return [...ps].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

// Licença: a pessoa fica fora da gira (não entra no sorteio nem na escala) entre início e fim.
export function licencaEm(p, data) {
  if (!data) return null;
  return (p.licencas || []).find((l) => l.inicio <= data && data <= l.fim) || null;
}

// ---- Retrato da gira encerrada
// Ao encerrar, a gira guarda quem estava nela e como estava no cadastro naquele dia: { pessoaId: { nome, funcao,
// experiente, linhas, limpeza, licenca } } (licenca = a licença que cobria a data, ou null). Encerrada, a gira lê
// a pessoa do retrato: mudar o cadastro depois (nome, função, linhas, licença) ou apagar a pessoa não muda a gira.
// Reabrir apaga o retrato e a gira volta a seguir o cadastro.
// Formato compacto (lista de giras na abertura do app): só o que difere do cadastro atual; campo ausente = igual
// ao cadastro; quem não está mais no cadastro vem completo.
const CAMPOS_RETRATO = ['nome', 'funcao', 'experiente', 'linhas', 'limpeza'];
function valorRetrato(p, c) {
  if (c === 'experiente') return !!p.experiente;
  if (c === 'limpeza') return p.limpeza ? Number(p.limpeza) : null;
  if (c === 'linhas') return Array.isArray(p.linhas) ? [...p.linhas] : null;
  return p[c];
}
const licRetrato = (l) => (l ? { id: l.id, inicio: l.inicio, fim: l.fim, motivo: l.motivo || '' } : null);
const igualRetrato = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export function retratoDaGira(pessoas, g) {
  const r = {};
  for (const p of daGira(pessoas, { ...g, retrato: null })) {
    const e = {};
    for (const c of CAMPOS_RETRATO) e[c] = valorRetrato(p, c);
    e.licenca = licRetrato(licencaEm(p, g.data));
    r[p.id] = e;
  }
  return r;
}

// Só gira encerrada usa o retrato (aberta segue o cadastro).
export const temRetrato = (g) => !!(g?.encerrada && g.retrato);

export function compactarRetrato(pessoas, g) {
  if (!temRetrato(g)) return g;
  const porId = new Map(pessoas.map((p) => [p.id, p]));
  const r = {};
  for (const [id, e] of Object.entries(g.retrato)) {
    const cad = porId.get(id);
    if (!cad) { r[id] = e; continue; }
    const d = {};
    for (const c of CAMPOS_RETRATO) if (!igualRetrato(e[c], valorRetrato(cad, c))) d[c] = e[c];
    if (!igualRetrato(e.licenca, licRetrato(licencaEm(cad, g.data)))) d.licenca = e.licenca ?? null;
    r[id] = d;
  }
  return { ...g, retrato: r };
}
export const compactarRetratos = (pessoas, giras) => giras.map((g) => compactarRetrato(pessoas, g));
// O app recebe o retrato compacto e completa na hora com o cadastro que veio junto: daí em diante não depende
// mais do cadastro (que pode mudar ou chegar filtrado nas telas).
export function expandirRetrato(pessoas, g) {
  if (!temRetrato(g)) return g;
  const porId = new Map(pessoas.map((p) => [p.id, p]));
  const r = {};
  for (const [id, e] of Object.entries(g.retrato)) {
    const cad = porId.get(id);
    if (!cad) { r[id] = e; continue; }
    const x = {};
    for (const c of CAMPOS_RETRATO) x[c] = c in e ? e[c] : valorRetrato(cad, c);
    x.licenca = 'licenca' in e ? e.licenca : licRetrato(licencaEm(cad, g.data));
    r[id] = x;
  }
  return { ...g, retrato: r };
}

// Pessoa como estava na gira (com retrato); guardada por retrato para não refazer a cada chamada.
const cacheRetrato = new WeakMap();
function doRetrato(cad, id, g) {
  let m = cacheRetrato.get(g.retrato);
  if (!m) cacheRetrato.set(g.retrato, (m = new Map()));
  const c = m.get(id);
  if (c && c.cad === cad) return c.p;
  const { licenca, ...resto } = g.retrato[id];
  const base = cad || { id };
  const lic = licenca !== undefined ? licenca : licencaEm(base, g.data);
  const p = { ...base, ...resto, id, licencas: lic ? [lic] : [], entrada: null, saida: null, retratada: true };
  m.set(id, { cad, p });
  return p;
}
// Pessoas da gira: com retrato, as do retrato (por cima do cadastro; quem foi apagado vem só do retrato).
export function pessoasDe(pessoas, g) {
  if (!temRetrato(g)) return pessoas;
  let m = cacheRetrato.get(g.retrato);
  if (!m) cacheRetrato.set(g.retrato, (m = new Map()));
  if (m.lista && m.pessoas === pessoas) return m.lista;
  const porId = new Map(pessoas.map((p) => [p.id, p]));
  m.lista = Object.keys(g.retrato).map((id) => doRetrato(porId.get(id), id, g));
  m.pessoas = pessoas;
  return m.lista;
}
// A pessoa com os dados do retrato desta gira (sem retrato, ou se já é do retrato, ela mesma).
export const pessoaNaGira = (p, g) => (p && !p.retratada && temRetrato(g) && Object.prototype.hasOwnProperty.call(g.retrato, p.id)
  ? doRetrato(p, p.id, g) : p);

// Na gira, cada pessoa tem duas coisas separadas:
//  - presença (g.presenca): pendente, presente, falta ou ausente ('lic' = de licença, vale sobre tudo);
//  - função do dia (g.papeis): a do cadastro, 'sup' (Suporte, fora do sorteio), 'na' (Não atende: cambona;
//    para o médium de passe aparece como "Cambone") ou 'pas' (Extra que atua como Passe nesta gira).
// Giras antigas guardavam 'sup'/'na' na própria presença: continuam valendo (como presente).
export function presencaDe(p, g) {
  p = pessoaNaGira(p, g);
  if (licencaEm(p, g.data)) return 'lic';
  const v = (g.presenca || {})[p.id];
  if (v === 'sup' || v === 'na') return 'p';
  return ['pend', 'p', 'f', 'a'].includes(v) ? v : g.pendentePadrao ? 'pend' : 'p';
}
export function papelDe(p, g) {
  p = pessoaNaGira(p, g);
  const r = (g.papeis || {})[p.id];
  if (r === 'sup' || r === 'na' || r === 'cad') return r;
  if (TROCAS_DIA[r] && TROCAS_DIA[r][1].includes(p.funcao)) return r;
  const v = (g.presenca || {})[p.id];
  if (v === 'sup' || v === 'na') return v;
  // Extra/Passe fora das linhas que marcou: entra como "Não atende" (está na gira e cambona).
  return foraDaLinha(p, g) ? 'na' : 'cad';
}
// Status para a escala: falta, ausência e licença valem primeiro; depois Suporte / Não atende; senão a presença.
export function status(p, g) {
  const pr = presencaDe(p, g);
  if (pr === 'lic' || pr === 'f' || pr === 'a') return pr;
  const papel = papelDe(p, g);
  return papel === 'cad' || TROCAS_DIA[papel] ? pr : papel;
}
// Pendente (presença ainda não confirmada) conta como presente na escala e no sorteio.
export const presente = (p, g) => { const s = status(p, g); return s === 'p' || s === 'pend'; };

// ---- Turma da limpeza (1 a 7)
// Cada pessoa pode ser de uma turma; o admin escolhe a turma responsável pela gira.
// Quem era da turma da gira anterior e não foi (Falta ou Ausente) ajuda a turma da gira atual.
// "Gira anterior" = a última gira antes desta com turma da limpeza definida
// (gira interna e reunião não têm limpeza e não contam).
// Turmas da limpeza: de 1 até o número que a casa usa (Regras da casa; padrão 7).
export const turmasLimpeza = () => Array.from({ length: config().regras.turmasLimpeza }, (_, i) => i + 1);
// Gira com turma definida. Vale qualquer turma já gravada, mesmo acima do número de hoje (a casa pode ter diminuído).
const temTurma = (g) => Number.isInteger(Number(g?.limpeza)) && Number(g.limpeza) >= 1;
export const temLimpeza = (g) => !giraEspecial(g?.entidade);

// Turma sugerida para uma gira nova: a seguinte à da última gira encerrada (antes desta data) com turma,
// em rodízio de 1 até a última turma, pulando turmas sem ninguém cadastrado. Sem histórico, a primeira turma com gente.
export function proximaTurma(pessoas, giras, data) {
  const turmas = turmasLimpeza();
  const comGente = turmas.filter((t) => pessoas.some((p) => Number(p.limpeza) === t));
  if (!comGente.length) return null;
  const ultima = (giras || []).filter((g) => g.encerrada && g.data < data && temTurma(g))
    .sort((a, b) => b.data.localeCompare(a.data))[0];
  if (!ultima) return comGente[0];
  const t = Number(ultima.limpeza);
  return comGente.find((x) => x > t) ?? comGente[0];
}

// Última gira antes desta com turma da limpeza definida (ignora gira interna e reunião).
export function giraAnteriorComLimpeza(giras, data) {
  return (giras || []).filter((x) => x.data < data && temLimpeza(x) && temTurma(x))
    .sort((a, b) => b.data.localeCompare(a.data))[0] || null;
}

// { turma, membros, deLicenca, ajudantes, anterior } ou null se a gira não tem turma definida.
export function limpezaDaGira(todas, g, giras) {
  const pessoas = daGira(todas, g);
  if (!temLimpeza(g) || !temTurma(g)) return null;
  const turma = Number(g.limpeza);
  const porNome = (a, b) => a.nome.localeCompare(b.nome, 'pt-BR');
  const daTurma = pessoas.filter((p) => Number(p.limpeza) === turma).sort(porNome);
  const membros = daTurma.filter((p) => !licencaEm(p, g.data));
  const deLicenca = daTurma.filter((p) => licencaEm(p, g.data));
  const anterior = giraAnteriorComLimpeza(giras, g.data);
  const ajudantes = anterior
    ? pessoas.filter((p) => !ehCurimba(p) && Number(p.limpeza) === Number(anterior.limpeza) && Number(p.limpeza) !== turma
      && ['f', 'a'].includes(status(p, anterior)) && !licencaEm(p, g.data)).sort(porNome)
    : [];
  return { turma, membros, deLicenca, ajudantes, anterior };
}
export const cambonaHoje = (p, g) => {
  const s = status(p, g);
  return ((s === 'p' || s === 'pend') && funcaoNaGira(p, g) === 'cambone') || s === 'na';
};
export const recebe = (p) => p.funcao === 'medium' || p.funcao === 'extra';
export const ehCambone = (p) => p.funcao === 'cambone';
// A dirigente da casa (Configurações da casa) vem sempre primeiro na lista de médiuns.
export const ehDirigente = (p) => !!config().dirigente && normalizar(p?.nome) === normalizar(config().dirigente);
export function ordRecebe(a, b) {
  return (a.funcao === b.funcao ? 0 : a.funcao === 'medium' ? -1 : 1) || ehDirigente(b) - ehDirigente(a) || a.nome.localeCompare(b.nome, 'pt-BR');
}

function shuffle(a) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Histórico de cada dupla em giras ANTERIORES a "ate".
// Só na função em que aparece (campo): é o que os selos da escala mostram.
// Giras recentes pesam mais: a última pesa 1, a anterior 1/2, depois 1/3...
export function custos(giras, ate, campo = 'pares') {
  const h = giras
    .filter((g) => g.data < ate && g[campo] && g[campo].length)
    .sort((a, b) => b.data.localeCompare(a.data));
  const map = {};
  const ultimaDoMedium = {};
  h.forEach((g, k) => {
    g[campo].forEach((p) => {
      const key = p.m + '|' + p.c;
      const e = map[key] || (map[key] = { n: 0, peso: 0, ultima: null, recente: false });
      e.n++;
      e.peso += 1 / (k + 1);
      if (!e.ultima) e.ultima = g.data;
      if (ultimaDoMedium[p.m] === undefined) ultimaDoMedium[p.m] = g.data;
      if (ultimaDoMedium[p.m] === g.data) e.recente = true;
    });
  });
  return map;
}
// Quem esteve junto em giras ANTERIORES a "ate": o médium, os cambones e os médiuns de passe dele formam um grupo, e
// conta cada dupla dentro do grupo, em qualquer função (quem hoje camboneia pode ter sido o passe ou o médium).
// Giras recentes pesam mais: a última pesa 1, a anterior 1/2, depois 1/3...
export const chaveDupla = (a, b) => (a < b ? a + '|' + b : b + '|' + a);
export function custosGrupo(giras, ate) {
  const h = giras
    .filter((g) => g.data < ate && ((g.pares || []).length || (g.passes || []).length))
    .sort((a, b) => b.data.localeCompare(a.data));
  const map = {};
  const ultimaDe = {};   // última gira em que a pessoa esteve na escala
  h.forEach((g, k) => {
    const grupos = {};
    [...(g.pares || []), ...(g.passes || [])].forEach((p) => { (grupos[p.m] || (grupos[p.m] = new Set([p.m]))).add(p.c); });
    const nestaGira = new Set();   // cambone com dois médiuns não conta duas vezes
    Object.values(grupos).forEach((grupo) => {
      const ids = [...grupo];
      ids.forEach((id) => { if (ultimaDe[id] === undefined) ultimaDe[id] = g.data; });
      ids.forEach((a, i) => ids.slice(i + 1).forEach((b) => {
        const key = chaveDupla(a, b);
        if (nestaGira.has(key)) return;
        nestaGira.add(key);
        const e = map[key] || (map[key] = { n: 0, peso: 0, recente: false });
        e.n++;
        e.peso += 1 / (k + 1);
        if (ultimaDe[a] === g.data || ultimaDe[b] === g.data) e.recente = true;
      }));
    });
  });
  return map;
}
// Custo da dupla = 4 × soma dos pesos + nº de vezes + 6 se foi na última gira de um dos dois.
export function custo(map, a, b) {
  const e = map[chaveDupla(a, b)];
  return e ? e.peso * 4 + e.n + (e.recente ? 6 : 0) : 0;
}
// Custo de pôr "id" com o médium m: a dupla com o médium e, com peso menor, com quem já está no grupo dele.
const PESO_GRUPO = 0.5;
export function custoGrupo(map, m, id, junto = []) {
  return junto.reduce((total, o) => (o === id ? total : total + PESO_GRUPO * custo(map, o, id)), custo(map, m, id));
}

// Distribui cada item de "big" entre os de "small" por igual, com o menor custo total.
// prefere (opcional): os de "small" que ficam com as sobras quando cada um recebe 1 e alguns recebem 2
// (médiuns com médium de passe junto ficam com o 2º cambone antes dos outros).
function balancear(big, small, cost, fixos, prefere = null) {
  const base = Math.floor(big.length / small.length);
  const extra = big.length % small.length;
  let best = [];
  let bestCost = Infinity;
  for (let t = 0; t < 600; t++) {
    const cnt = Object.fromEntries(small.map((s) => [s, 0]));
    const usados = new Set();
    const res = [];
    let total = 0;
    fixos.forEach((f) => {
      if (usados.has(f.b) || !(f.s in cnt)) return;
      usados.add(f.b);
      cnt[f.s]++;
      total += cost(f.b, f.s, res);
      res.push({ b: f.b, s: f.s, fixo: true });
    });
    let acima = small.filter((s) => cnt[s] > base).length;
    for (const b of shuffle(big.filter((x) => !usados.has(x)))) {
      let pick = null;
      let pc = Infinity;
      for (const s of small) {
        if (!(cnt[s] < base || (cnt[s] === base && acima < extra))) continue;
        const sobra = prefere && base === 1 && cnt[s] === base && !prefere.has(s) ? 1000 : 0;
        const v = cost(b, s, res) + sobra + Math.random() * 0.6;
        if (v < pc) { pc = v; pick = s; }
      }
      if (pick === null) {
        for (const s of small) {
          const v = Math.random();
          if (v < pc) { pc = v; pick = s; }
        }
      }
      if (cnt[pick] === base) acima++;
      cnt[pick]++;
      total += cost(b, pick, res);
      res.push({ b, s: pick, fixo: false });
    }
    if (total < bestCost - 1e-9) { bestCost = total; best = res; }
  }
  return best;
}

// Quem o sorteio (ou o Remanejar) pôs no Suporte guarda em suporteAuto a função do dia de antes ('cad', 'na' ou outra
// troca), para voltar quando sortear de novo ou cancelar o sorteio. Só volta quem ainda está no Suporte.
// Encerrar guarda o do sorteio em suporteAuto._sorteio (o resto é de quem o encerramento pôs lá); reabrir devolve.
export const autoDoSorteio = (g) => Object.fromEntries(Object.entries(g.suporteAuto || {}).filter(([id]) => id !== '_sorteio'));
export function desfazerAuto(g) {
  const papeis = { ...(g.papeis || {}) };
  for (const [id, antes] of Object.entries(autoDoSorteio(g))) {
    if (papeis[id] !== 'sup') continue;
    if (antes === 'na' || TROCAS_DIA[antes]) papeis[id] = antes; else delete papeis[id];
  }
  return papeis;
}

// Histórico de quem ficou no Suporte nas giras ANTERIORES a "ate", com o mesmo peso das duplas: a última gira com escala
// pesa 1, a anterior 1/2… e "recente" se esteve lá na última. Serve para rodar o Suporte entre os cambones: quem esteve
// lá há pouco (ou muitas vezes) volta a cambonar.
export function custosSuporte(giras, ate) {
  const h = (giras || []).filter((g) => g.data < ate && ((g.pares || []).length || (g.passes || []).length))
    .sort((a, b) => b.data.localeCompare(a.data));
  const map = {};
  h.forEach((g, k) => {
    const ids = new Set(Object.entries(g.papeis || {}).filter(([, v]) => v === 'sup').map(([id]) => id));
    Object.entries(g.presenca || {}).forEach(([id, v]) => { if (v === 'sup') ids.add(id); });   // formato antigo
    ids.forEach((id) => {
      const e = map[id] || (map[id] = { n: 0, peso: 0, recente: false });
      e.n++;
      e.peso += 1 / (k + 1);
      if (k === 0) e.recente = true;
    });
  });
  return map;
}
export const custoSuporte = (map, id) => { const e = map[id]; return e ? e.peso * 4 + e.n + (e.recente ? 6 : 0) : 0; };

// Regra da escala (nesta ordem de prioridade; os números e quem recebe o 2º cambone vêm das Regras da casa):
//  1) todo médium (e At. Extra) recebe 1 cambone — faltando cambone, um cambone acompanha mais de um médium;
//  2) o mínimo de pessoas no Suporte (padrão 1): faltando gente lá, cambones que sobram vão para o Suporte;
//  3) o 2º cambone, se ainda sobrar: padrão, só o médium com médium de passe junto (ou qualquer médium, ou ninguém);
//  4) quem sobrar depois disso vai para o Suporte, até o máximo da casa (padrão 2);
//  5) passando do máximo, o 2º cambone vai para qualquer médium; só com todo médium já com dois o Suporte passa do máximo.
// A Senha não entra no sorteio: é quem tem a função Senha no cadastro ou foi escolhido antes na troca do dia.
// O Suporte roda entre os cambones (custosSuporte), junto com o custo de repetir as duplas; das 600 tentativas, fica a de
// menor custo total.
// Médiuns que podem receber o 2º cambone, pela regra da casa.
function comSegundo(meds, comPasse) {
  const r = config().regras.segundoCambone;
  return r === 'todos' ? meds : r === 'nenhum' ? [] : meds.filter((m) => comPasse.has(m));
}
// Quantos ainda faltam no Suporte para chegar ao mínimo da casa.
const faltamNoSuporte = (jaLa) => Math.max(0, config().regras.suporteMinimo - jaLa);
// Quantos ainda cabem no Suporte até o máximo da casa (0 = sem limite; o máximo nunca fica abaixo do mínimo).
function cabemNoSuporte(jaLa) {
  const { suporteMinimo, suporteMaximo } = config().regras;
  return suporteMaximo ? Math.max(0, Math.max(suporteMaximo, suporteMinimo) - jaLa) : Infinity;
}

function distribuirCambones(meds, cams, passes, map, fixos, faltam, mapSup, cabem = Infinity) {
  const comPasse = new Set(passes.map((p) => p.m));
  const passesDe = (m) => passes.filter((p) => p.m === m).map((p) => p.c);
  const sobra = cams.length - meds.length;
  if (sobra <= 0) {
    // Cambones não bastam (ou bastam certinho): todos cambonam; médiuns repartem cambone se faltar.
    const mm = meds.length >= cams.length;
    const r = mm
      ? balancear(meds, cams, (b, s) => custoGrupo(map, b, s, passesDe(b)), fixos.map((f) => ({ b: f.m, s: f.c })))
      : balancear(cams, meds, (b, s, res) => custoGrupo(map, s, b, [...passesDe(s), ...res.filter((x) => x.s === s).map((x) => x.b)]),
        fixos.map((f) => ({ b: f.c, s: f.m })));
    return { pares: r.map((x) => (mm ? { m: x.b, c: x.s, fixo: x.fixo } : { m: x.s, c: x.b, fixo: x.fixo })), suporte: [] };
  }
  const presos = new Set(fixos.map((f) => f.c));   // dupla fixada não vai para o Suporte
  const hosts = comSegundo(meds, comPasse);
  const nSegundo = Math.min(hosts.length, Math.max(0, sobra - faltam));
  // Passando do máximo no Suporte, o 2º cambone vai também para os outros médiuns.
  const outros = meds.filter((m) => !hosts.includes(m));
  const nExtra = Math.min(outros.length, Math.max(0, sobra - nSegundo - cabem));
  const nFora = sobra - nSegundo - nExtra;   // vão para o Suporte (inclui o obrigatório)
  let melhor = null;
  for (let t = 0; t < 600; t++) {
    // Primeiro quem fica no Suporte: os que estiveram lá há mais tempo (com um pouco de sorteio para desempatar).
    const suporte = cams.filter((c) => !presos.has(c))
      .map((c) => [c, custoSuporte(mapSup, c) + Math.random() * 1.5]).sort((a, b) => a[1] - b[1]).slice(0, nFora).map(([c]) => c);
    let total = suporte.reduce((s2, c) => s2 + custoSuporte(mapSup, c), 0);
    // Depois as duplas com quem sobrou: o 1º cambone de cada médium e, em seguida, o 2º de quem tem passe junto.
    const vagas = Object.fromEntries(meds.map((m) => [m, 1]));
    shuffle(hosts).slice(0, nSegundo).forEach((m) => { vagas[m] = 2; });
    shuffle(outros).slice(0, nExtra).forEach((m) => { vagas[m] = 2; });
    const usados = new Set(suporte);
    const pares = [];
    const custoCom = (m, c) => custoGrupo(map, m, c, [...passesDe(m), ...pares.filter((p) => p.m === m).map((p) => p.c)]);
    fixos.forEach((f) => {
      if (usados.has(f.c) || !(vagas[f.m] > 0)) return;
      total += custoCom(f.m, f.c); usados.add(f.c); vagas[f.m]--; pares.push({ m: f.m, c: f.c, fixo: true });
    });
    for (const rodada of [1, 2]) {
      for (const m of shuffle(meds)) {
        if (!(vagas[m] > 0) || pares.filter((p) => p.m === m).length >= rodada) continue;
        let pick = null, pc = Infinity;
        for (const c of cams) {
          if (usados.has(c)) continue;
          const v = custoCom(m, c) + Math.random() * 0.6;
          if (v < pc) { pc = v; pick = c; }
        }
        if (pick === null) continue;
        total += custoCom(m, pick); usados.add(pick); vagas[m]--; pares.push({ m, c: pick, fixo: false });
      }
    }
    // Cambone que ainda sobrou (duplas fixadas mudam as contas): vai para o Suporte também.
    const resto = cams.filter((c) => !usados.has(c));
    if (total < (melhor?.total ?? Infinity) - 1e-9) melhor = { total, pares, suporte: [...suporte, ...resto] };
  }
  return melhor;
}

// Sorteio completo. Mantém só as duplas fixadas. Retorna o que mudar na gira: duplas, médiuns de passe e quem foi para o
// Suporte (papeis + suporteAuto, para desfazer). Antes, desfaz o Suporte que o sorteio anterior tinha posto.
export function sortear(pessoas, giras, g0) {
  const papeisLimpos = desfazerAuto(g0);
  const g = { ...g0, papeis: papeisLimpos };
  const ps = ordenarPessoas(pessoasDaGira(pessoas, g));
  const pres = ps.filter((p) => presente(p, g));
  const meds = pres.filter(recebe).map((p) => p.id);
  const cams = ps.filter((p) => cambonaHoje(p, g)).map((p) => p.id);
  const passes = pres.filter((p) => p.funcao === 'passe').map((p) => p.id);
  const hosts = pres.filter((p) => p.funcao === 'medium' && p.experiente).map((p) => p.id);
  const msgs = [];
  const patch = {};
  const map = custosGrupo(giras, g.data);

  // Primeiro os médiuns de passe: quem fica com passe junto tem preferência para ter 2 cambones.
  const msgPasse = [];
  if (passes.length) {
    if (hosts.length) {
      const fx = (g.passes || []).filter((p) => p.fixo && hosts.includes(p.m) && passes.includes(p.c));
      const r = balancear(passes, hosts, (b, s, res) => custoGrupo(map, s, b, res.filter((x) => x.s === s).map((x) => x.b)), fx.map((f) => ({ b: f.c, s: f.m })));
      patch.passes = r.map((x) => ({ m: x.s, c: x.b, fixo: x.fixo }));
      msgPasse.push(patch.passes.length + ' médiuns de passe distribuídos');
    } else {
      msgPasse.push('nenhum médium marcado para ter passe junto');
    }
  }

  const papeis = { ...papeisLimpos };
  const auto = {};
  if (meds.length && cams.length) {
    const fx = (g.pares || []).filter((p) => p.fixo && meds.includes(p.m) && cams.includes(p.c));
    const jaLa = ps.filter((p) => status(p, g) === 'sup').length;
    const faltam = faltamNoSuporte(jaLa);
    const r = distribuirCambones(meds, cams, patch.passes || [], map, fx, faltam, custosSuporte(giras, g.data), cabemNoSuporte(jaLa));
    patch.pares = r.pares;
    const nome = (id) => ps.find((p) => p.id === id)?.nome || '';
    r.suporte.forEach((id) => { auto[id] = papelDe(ps.find((p) => p.id === id), g); papeis[id] = 'sup'; });
    msgs.push(patch.pares.filter((p) => !map[chaveDupla(p.m, p.c)]).length + ' de ' + patch.pares.length + ' duplas novas');
    if (r.suporte.length) msgs.push(`no Suporte: ${r.suporte.map(nome).join(', ')}`);
    else if (faltam) msgs.push('ninguém no Suporte (não sobrou cambone)');
  } else {
    msgs.push(!meds.length ? 'nenhum médium presente' : 'nenhum cambone presente');
  }
  // A Senha vem do cadastro ou da troca do dia; o sorteio só avisa quando não há ninguém.
  if (!pres.some((p) => p.funcao === 'senha')) msgs.push('ninguém na Senha: escolha no Função nesta gira');
  patch.papeis = papeis;
  patch.suporteAuto = auto;
  msgs.push(...msgPasse);
  return { patch, mensagem: 'Sorteado: ' + msgs.join('; ') + '.' };
}

// Remanejamento de última hora: mantém as duplas válidas e realoca só quem foi afetado.
export function remanejar(pessoas, giras, g) {
  const all = ordenarPessoas(pessoasDaGira(pessoas, g));
  const nome = (id) => all.find((p) => p.id === id)?.nome || '(removido)';
  const pr = { ...(g.presenca || {}) };
  const pa = { ...(g.papeis || {}) };
  const gx = { ...g, presenca: pr, papeis: pa };
  const R = all.filter((p) => presente(p, gx) && recebe(p)).map((p) => p.id);
  const C = new Set(all.filter((p) => cambonaHoje(p, gx)).map((p) => p.id));
  if (!R.length) return { patch: null, mensagem: 'Nenhum médium presente.' };

  const map = custosGrupo(giras, g.data);
  // Médiuns de passe que continuam com o médium de antes (os soltos são realocados mais abaixo).
  const hosts = all.filter((p) => presente(p, gx) && p.funcao === 'medium' && p.experiente).map((p) => p.id);
  const passeIds = all.filter((p) => presente(p, gx) && p.funcao === 'passe').map((p) => p.id);
  const passes = (g.passes || []).filter((p) => hosts.includes(p.m) && passeIds.includes(p.c)).map((p) => ({ ...p }));
  let pares = (g.pares || []).filter((p) => R.includes(p.m) && C.has(p.c)).map((p) => ({ ...p }));
  const notas = [];
  const camsDe = (m) => pares.filter((p) => p.m === m);
  const medsDe = (c) => pares.filter((p) => p.c === c);
  const best = (xs, f) => {
    let b = null;
    let bv = Infinity;
    xs.forEach((x) => {
      const v = f(x) + Math.random() * 0.3;
      if (v < bv) { bv = v; b = x; }
    });
    return b;
  };
  const add = (m, c) => pares.push({ m, c, fixo: false, remanejado: true });
  const tira = (p) => { pares = pares.filter((x) => x !== p); };
  const custoCom = (m, c) => custoGrupo(map, m, c, [...camsDe(m), ...passes.filter((p) => p.m === m)].map((p) => p.c));
  let livres = [...C].filter((c) => !medsDe(c).length);

  // 1) nenhum médium sem cambone
  for (const m of shuffle(R.filter((m) => !camsDe(m).length))) {
    if (livres.length) {
      const c = best(livres, (c) => custoCom(m, c));
      livres = livres.filter((x) => x !== c);
      add(m, c);
      continue;
    }
    const doa = pares.filter((p) => camsDe(p.m).length >= 2);
    if (doa.length) {
      const pp = best(doa, (p) => (p.fixo ? 1000 : 0) + custoCom(m, p.c));
      tira(pp);
      add(m, pp.c);
      notas.push(nome(pp.c) + ' saiu de ' + nome(pp.m));
      continue;
    }
    const sup = all.filter((p) => status(p, gx) === 'sup');
    if (sup.length) {
      const s = best(sup, (p) => (p.funcao === 'cambone' ? 0 : 5) + custoCom(m, p.id));
      if (pr[s.id] === 'sup') pr[s.id] = 'p';   // formato antigo
      if (s.funcao === 'cambone') delete pa[s.id]; else pa[s.id] = 'na';
      C.add(s.id);
      add(m, s.id);
      notas.push(s.nome + ' saiu do suporte');
      continue;
    }
    if (C.size) {
      const c = best([...C], (c) => medsDe(c).length * 1000 + custoCom(m, c));
      add(m, c);
      notas.push(nome(c) + ' acompanha dois médiuns');
      continue;
    }
    notas.push(nome(m) + ' ficou sem cambone');
  }
  // 2) cambones livres aliviam quem acompanha dois médiuns
  while (livres.length) {
    const comp = pares.filter((p) => !p.fixo && medsDe(p.c).length >= 2);
    if (!comp.length) break;
    const pp = best(comp, (p) => -medsDe(p.c).length);
    const c = best(livres, (c) => custoCom(pp.m, c));
    tira(pp);
    add(pp.m, c);
    livres = livres.filter((x) => x !== c);
  }
  // Médiuns de passe cujo médium faltou vão para o médium experiente com menos passes (antes do 2º cambone, que segue
  // quem fica com passe junto).
  passeIds
    .filter((id) => !passes.some((p) => p.c === id))
    .forEach((id) => {
      if (!hosts.length) { notas.push(nome(id) + ' (passe) ficou sem médium'); return; }
      const m = best(hosts, (h) => passes.filter((p) => p.m === h).length * 100 + custoGrupo(map, h, id, [...camsDe(h), ...passes.filter((p) => p.m === h)].map((p) => p.c)));
      passes.push({ m, c: id, fixo: false, remanejado: true });
    });

  // A regra da escala (ver distribuirCambones): o mínimo no Suporte, o 2º cambone pela regra da casa, o resto no Suporte
  // até o máximo e, passando dele, o 2º cambone de qualquer médium. Quem vai para o Suporte guarda a função de antes em
  // suporteAuto (o Sortear e o Cancelar desfazem).
  const auto = {};
  const mapSup = custosSuporte(giras, g.data);
  const paraSuporte = (c) => {
    auto[c] = papelDe(all.find((p) => p.id === c), gx);
    if (pr[c] === 'na') pr[c] = 'p';   // formato antigo
    pa[c] = 'sup';
    notas.push(nome(c) + ' foi para o suporte');
  };
  const noSuporte = () => all.filter((p) => status(p, gx) === 'sup').length;
  const faltam = () => faltamNoSuporte(noSuporte());
  // Os livres em ordem: quem esteve no Suporte há mais tempo primeiro (vai para lá); quem esteve há pouco, por último (cambona).
  livres.sort((a, b) => custoSuporte(mapSup, a) - custoSuporte(mapSup, b));
  // 3) abaixo do mínimo no Suporte: os primeiros livres vão.
  while (faltam() && livres.length) paraSuporte(livres.shift());
  // 4) o 2º cambone (máximo dois) de quem a regra da casa deixa ter, com quem esteve no Suporte há menos tempo.
  const podeSegundo = new Set(comSegundo(R, new Set(passes.map((p) => p.m))));
  const segundo = (pode) => {
    while (livres.length) {
      const alvo = R.filter((m) => pode(m) && camsDe(m).length < 2);
      if (!alvo.length) break;
      const c = livres.pop();
      add(best(alvo, (m) => custoCom(m, c)), c);
    }
  };
  segundo((m) => podeSegundo.has(m));
  // 5) o resto vai para o Suporte até o máximo; passando dele, o 2º cambone de qualquer médium; e o que ainda sobrar, Suporte.
  while (livres.length && cabemNoSuporte(noSuporte()) > 0) paraSuporte(livres.shift());
  segundo(() => true);
  livres.forEach(paraSuporte);
  // Ainda abaixo do mínimo no Suporte (não sobrou livre): sai o 2º cambone de um médium que tem dois (não fixado).
  while (faltam()) {
    const dois = pares.filter((p) => !p.fixo && camsDe(p.m).length >= 2);
    if (!dois.length) break;
    const pp = best(dois, (p) => custoSuporte(mapSup, p.c));
    tira(pp);
    paraSuporte(pp.c);
  }

  const n = pares.filter((p) => p.remanejado).length + passes.filter((p) => p.remanejado).length;
  const mensagem = n || notas.length
    ? 'Remanejado: ' + n + ' ajuste(s)' + (notas.length ? '. ' + notas.join('; ') : '') + '.'
    : 'Nada a remanejar.';
  return { patch: { pares, passes, presenca: pr, papeis: pa, suporteAuto: { ...autoDoSorteio(g), ...auto } }, mensagem };
}

// Agrupa as duplas válidas por médium, para exibir e exportar.
export function paresPorMedium(pessoas, g) {
  const ps = ordenarPessoas(pessoasDaGira(pessoas, g));
  const pres = ps.filter((p) => presente(p, g));
  const ids = new Set(ps.filter((p) => presente(p, g) || status(p, g) === 'na').map((p) => p.id));
  const meds = pres.filter(recebe).sort(ordRecebe);
  const validos = (g.pares || []).filter((p) => ids.has(p.m) && ids.has(p.c));
  const passeIds = pres.filter((p) => p.funcao === 'passe').map((p) => p.id);
  const passesV = (g.passes || []).filter((p) => ids.has(p.m) && passeIds.includes(p.c));
  const invalidos = (g.pares || []).length - validos.length + (g.passes || []).length - passesV.length;
  const semPasse = passeIds.filter((id) => !passesV.some((p) => p.c === id));
  return {
    meds, validos, passesV, semPasse, invalidos,
    lista: meds.map((m) => ({ m, cams: validos.filter((p) => p.m === m.id), passes: passesV.filter((p) => p.m === m.id) })),
  };
}

// Escala travada: marcar falta ou ausência não muda a escala. Para mostrar (tela, texto e imagem),
// quem está nas duplas segue como foi sorteado. Na gira sem trava, nada muda.
export function escalaDaGira(g) {
  if (!g.travada) return g;
  const presenca = { ...(g.presenca || {}) };
  [...(g.pares || []), ...(g.passes || [])].flatMap((p) => [p.m, p.c]).forEach((id) => {
    if (presenca[id] === 'f' || presenca[id] === 'a') presenca[id] = 'p';
  });
  return { ...g, presenca };
}

// Escala travada: a função do dia mudou (ex.: foi para o Suporte). Diferente da falta, é escolha do admin:
// a pessoa sai só das duplas que não combinam mais com a função nova; o resto da escala fica como está.
// Devolve { pares, passes } quando algo muda; senão, {}.
export function duplasDaFuncao(pessoas, g, id) {
  const p = (pessoas || []).find((x) => x.id === id);
  if (!p) return {};
  const fn = funcaoNaGira(p, g);
  const ok = presente(p, g);
  const atende = ok && (fn === 'medium' || fn === 'extra');
  const pares = (g.pares || []).filter((x) => (x.m !== id || atende) && (x.c !== id || cambonaHoje(p, g)));
  const passes = (g.passes || []).filter((x) => (x.m !== id || (ok && fn === 'medium')) && (x.c !== id || (ok && fn === 'passe')));
  return pares.length === (g.pares || []).length && passes.length === (g.passes || []).length ? {} : { pares, passes };
}

// Encerrar a gira: todo presente precisa aparecer na escala.
// Quem estava para cambonar (ou médium de passe) e não ficou com nenhum médium vai para o Suporte.
// Quem ainda está com a presença pendente (não pode encerrar a gira assim).
export const pendentesDaGira = (pessoas, g) => daGira(pessoas, g).filter((p) => contaNaPresenca(p) && presencaDe(p, g) === 'pend');

// Duplas que envolvem quem faltou ou mudou de status são descartadas.
export function encerrar(pessoas, g) {
  const ps = ordenarPessoas(pessoasDaGira(pessoas, g));
  const { validos, passesV } = paresPorMedium(pessoas, g);
  const cambonando = new Set(validos.map((p) => p.c));
  const comMedium = new Set(passesV.map((p) => p.c));
  const presenca = { ...(g.presenca || {}) };
  const papeis = { ...(g.papeis || {}) };
  const movidos = [];
  const suporteAuto = {};   // id -> função do dia de antes ('cad' ou 'na'), para voltar ao reabrir
  // Quem ainda estava pendente ao encerrar fica como presente.
  ps.forEach((p) => { if (presencaDe(p, g) === 'pend' && contaNaPresenca(p)) presenca[p.id] = 'p'; });
  ps.forEach((p) => {
    const semCambonar = cambonaHoje(p, g) && !cambonando.has(p.id);
    const passeSolto = presente(p, g) && p.funcao === 'passe' && !comMedium.has(p.id);
    if (semCambonar || passeSolto) {
      suporteAuto[p.id] = papelDe(p, g);
      if (presenca[p.id] === 'na') presenca[p.id] = 'p';   // formato antigo
      papeis[p.id] = 'sup';
      movidos.push(p.nome);
    }
  });
  const mensagem = 'Gira encerrada.' + (movidos.length
    ? ` ${movidos.length === 1 ? 'Foi' : 'Foram'} para o Suporte (sem médium): ${movidos.join(', ')}.`
    : ' Todos os presentes estão na escala.');
  // Retrato tirado com a gira como fica encerrada (presença e função do dia não entram: ficam na própria gira).
  const retrato = retratoDaGira(pessoas, g);
  // O Suporte posto pelo sorteio fica guardado à parte, para o reabrir devolver e o Sortear/Cancelar poderem desfazer.
  const doSorteio = autoDoSorteio(g);
  if (Object.keys(doSorteio).length) suporteAuto._sorteio = doSorteio;
  return { patch: { presenca, papeis, pares: validos, passes: passesV, encerrada: true, suporteAuto, retrato }, movidos, mensagem };
}

// Reabrir: quem foi para o Suporte ao encerrar (e ainda está lá) volta ao status de antes.
export function reabrir(pessoas, g) {
  const presenca = { ...(g.presenca || {}) };
  const papeis = { ...(g.papeis || {}) };
  const nomes = [];
  const ps = pessoasDe(pessoas, g);   // nomes como estavam na gira (mesmo de quem já foi apagado)
  for (const [id, antes] of Object.entries(g.suporteAuto || {})) {
    if (id === '_sorteio') continue;
    if (papeis[id] === 'sup') {
      if (antes === 'na' || TROCAS_DIA[antes]) papeis[id] = antes; else delete papeis[id];
    } else if (presenca[id] === 'sup') {
      presenca[id] = antes === 'cad' ? 'p' : antes;   // formato antigo
    } else continue;
    const p = ps.find((x) => x.id === id);
    if (p) nomes.push(p.nome);
  }
  nomes.sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const mensagem = 'Gira reaberta.' + (nomes.length ? ` ${nomes.length === 1 ? 'Voltou' : 'Voltaram'} do Suporte: ${nomes.join(', ')}.` : '');
  // Reaberta, a gira volta a seguir o cadastro (encerrar de novo tira um retrato novo).
  return { patch: { presenca, papeis, encerrada: false, suporteAuto: g.suporteAuto?._sorteio || {}, retrato: null }, mensagem };
}

// Sugestão de Passe / Atendimento extra para a gira (aba Gira, admin), pelo que cada um marcou no Perfil
// ("100% de afinidade e segurança") para a linha da gira. Quem já é Passe no cadastro não entra no Passe.
// PASSE: Cambone que marcou a linha no bloco Passe; At. Extra que NÃO marcou a linha no Atendimento extra
// (quem marcou "Todas" não entra; quem não marcou nenhuma entra).
// ATENDIMENTO EXTRA: Passe que marcou a linha no bloco Atendimento extra. Cada um vem com o nome da entidade,
// a presença no ano (pct) e quantas giras desta linha já foi (nGiras), contando as giras anteriores a esta.
// perfis ({ [pessoaId]: perfil }, só o admin tem): oferendas feitas do orixá de frente, ancestral, adjunto,
// do guia chefe e do guia de frente (null sem perfis).
// Ordem: oferenda do orixá de frente; mais oferendas de orixás; mais oferendas de guias; Guia chefe, Guia de frente,
// sem rótulo; quem tem nome da entidade; maior presença; mais giras da linha; nome.
export function sugestoesDaGira(pessoas, g, giras = [], perfis = null) {
  const l = linhaDaEntidade(g?.entidade);
  if (!l) return null;
  const alvo = [l, ...(JUNTAS[l] || [])];
  const tem = (arr) => (arr || []).some((x) => alvo.includes(x));
  const fora = (p) => !naCorrenteEm(p, g.data) || ['lic', 'f', 'a'].includes(presencaDe(p, g));
  const antes = (giras || []).filter((x) => x.data < g.data);
  const daLinha = antes.filter((x) => { const lx = linhaDaEntidade(x.entidade); return alvo.includes(lx) || (JUNTAS[lx] || []).includes(l); });
  // guias: rótulos "Guia chefe" / "Guia de frente" quando o guia do Perfil é da linha da gira (não muda quem aparece).
  const guias = (p) => [alvo.includes(p.guiaChefe) && 'Guia chefe', alvo.includes(p.guiaFrente) && 'Guia de frente'].filter(Boolean);
  const oferendas = (p) => {
    if (!perfis) return null;
    const pf = perfis[p.id] || {};
    const o = (k) => !!pf.orixas?.[k]?.oferenda;
    return { frente: o('frente'), ancestral: o('ancestral'), adjunto: o('adjunto'), chefe: !!pf.guias?.chefe?.oferenda, guiaFrente: !!pf.guias?.frente?.oferenda };
  };
  const item = (p) => {
    const nomeEnt = guiaNaGira(p, g);
    return { id: p.id, nome: p.nome, funcao: p.funcao, entidade: nomeEnt || LINHA_LABEL[l], temNome: !!nomeEnt, guias: guias(p),
      ...presencaNoAno(p, antes, g.data), nGiras: daLinha.filter((x) => naCorrenteEm(p, x.data) && presencaDe(p, x) === 'p').length,
      oferendas: oferendas(p) };
  };
  const nivel = (x) => (x.guias.includes('Guia chefe') ? 0 : x.guias.length ? 1 : 2);
  const of = (x, k) => (x.oferendas?.[k] ? 1 : 0);
  const ord = (a, b) => of(b, 'frente') - of(a, 'frente')
    || (of(b, 'ancestral') + of(b, 'adjunto')) - (of(a, 'ancestral') + of(a, 'adjunto'))
    || (of(b, 'chefe') + of(b, 'guiaFrente')) - (of(a, 'chefe') + of(a, 'guiaFrente'))
    || nivel(a) - nivel(b) || b.temNome - a.temNome || (b.pct ?? -1) - (a.pct ?? -1)
    || b.nGiras - a.nGiras || a.nome.localeCompare(b.nome, 'pt-BR');
  const passe = pessoas.filter((p) => !fora(p) && ((p.funcao === 'cambone' && tem(p.afinidadePasse)) || (p.funcao === 'extra' && !tem(p.linhas)))).map(item).sort(ord);
  const extra = pessoas.filter((p) => !fora(p) && p.funcao === 'passe' && tem(p.afinidadeExtra)).map(item).sort(ord);
  return { linha: l, passe, extra };
}

// Presença da pessoa no ano de "data", nas giras antes dessa data: { pres, base, pct } (licença e pendente não contam).
export function presencaNoAno(p, giras, data) {
  let pres = 0, base = 0;
  (giras || []).forEach((g) => {
    if (g.data >= data || g.data.slice(0, 4) !== data.slice(0, 4) || !naCorrenteEm(p, g.data)) return;
    const st = presencaDe(p, g);
    if (st === 'lic' || st === 'pend') return;
    base++;
    if (st === 'p') pres++;
  });
  return { pres, base, pct: base ? Math.round((pres / base) * 100) : null };
}
