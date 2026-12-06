import { MODULO_KEYS } from './permissoes.js';

// Configurações da casa que o admin root ajusta (aba Admin root; tabela sistema, chave config_casa).
// Campo vazio usa o padrão.

export const CONFIG_PADRAO = {
  responsavel: 'administração',
  dirigente: '',
  sugestao: 'da casa',
  saudacao: '*Bom dia corrente* ✨',
  saudacao2: '_Boa semana para nós_',
  encerramento: 'Contamos com vocês. Axé! 🙏',
  // Dia da semana das giras (0 = domingo … 6 = sábado). Não é campo das Configurações da casa: o root marca nas
  // Regras da casa (Admin root), e o servidor guarda à parte (sistema.dia_gira).
  diaGira: '3',
  // Recado para a corrente: um só, no topo da aba Gira em todos os dias (quem edita a Gira escreve; sistema.recado_corrente).
  recado: '',
};
export const DIAS_SEMANA = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];

// [chave, rótulo, tamanho máximo, dica]
export const CAMPOS_CONFIG = [
  ['responsavel', 'Responsável pela escala', 40, 'Aparece nos avisos da aba Gira, como “só a administração altera”.'],
  ['dirigente', 'Dirigente', 80, 'Igual ao nome cadastrado em Pessoas: vem primeiro na lista de médiuns e aparece no resumo do evento.'],
  ['sugestao', 'Nome do bloco Sugestão', 40, 'Aparece como “Sugestão …” na aba Gira.'],
  ['saudacao', 'Prévia Gira: primeira linha', 120, 'No WhatsApp, *asteriscos* viram negrito e _sublinhados_ viram itálico.'],
  ['saudacao2', 'Prévia Gira: segunda linha', 120, ''],
  ['encerramento', 'Prévia Gira: encerramento', 120, ''],
];

// Regras da casa (Admin root → Regras da casa): o jeito de cada terreiro conduzir a escala e a limpeza. Ficam numa chave
// própria (sistema.regras_casa) e chegam em config().regras. Sem valor guardado, vale o padrão (o jeito da CPJ).
export const SEGUNDO_CAMBONE = [
  ['passe', 'O médium com médium de passe junto'],
  ['todos', 'Qualquer médium'],
  ['nenhum', 'Ninguém (só quando o Suporte passa do máximo)'],
];
// suporteMaximo 0 = sem limite (o jeito de antes: quem sobra vai todo para o Suporte).
export const REGRAS_PADRAO = { suporteMinimo: 1, suporteMaximo: 2, segundoCambone: 'passe', turmasLimpeza: 7 };
export const LIMITES_REGRAS = { suporteMinimo: [0, 5], suporteMaximo: [0, 10], turmasLimpeza: [1, 12] };
const inteiroEntre = (v, [min, max]) => { const n = Number(v); return Number.isInteger(n) && n >= min && n <= max ? n : null; };
export function regrasCasa(r) {
  const o = r && typeof r === 'object' ? r : {};
  return {
    suporteMinimo: inteiroEntre(o.suporteMinimo, LIMITES_REGRAS.suporteMinimo) ?? REGRAS_PADRAO.suporteMinimo,
    suporteMaximo: inteiroEntre(o.suporteMaximo, LIMITES_REGRAS.suporteMaximo) ?? REGRAS_PADRAO.suporteMaximo,
    segundoCambone: SEGUNDO_CAMBONE.some(([k]) => k === o.segundoCambone) ? o.segundoCambone : REGRAS_PADRAO.segundoCambone,
    turmasLimpeza: inteiroEntre(o.turmasLimpeza, LIMITES_REGRAS.turmasLimpeza) ?? REGRAS_PADRAO.turmasLimpeza,
  };
}

// Identidade da casa (Admin root → Identidade da casa): sistema.casa, chega em config().casa. O padrão é neutro: serve para
// a casa que ainda não preencheu. Sem lat/lon, ninguém confirma presença nem pega senha pelo celular.
export const CASA_PADRAO = { nome: 'Nosso terreiro', sigla: '', endereco: '', lat: null, lon: null, raio: 200, logo: '', oraculo: '' };
// [chave, rótulo, tamanho máximo, dica]
export const CAMPOS_CASA = [
  ['nome', 'Nome da casa', 60, ''],
  ['sigla', 'Sigla ou nome curto', 12, 'Aparece embaixo do ícone do app no celular e nos textos do app, como “Corrente …”.'],
  ['endereco', 'Endereço', 120, 'Aparece nas consultas presenciais do Oráculo.'],
  ['oraculo', 'Oráculo: nome da entidade', 60, 'Aparece como “Oráculo de …”. Em branco, só “Oráculo”.'],
];
export const LIMITES_RAIO = [50, 1000];
const LOGO_NEUTRA = '/img/casa.svg';
// A logo que veio com o app (a da CPJ, preto e branco) ou a enviada pelo root.
export const LOGO_DO_APP = '/img/terreiro.png';
const LOGO_VALIDA = /^(\/img\/terreiro\.png|\/api\/auth\/logo\?id=[0-9a-f-]{36})$/;
const coordenada = (v, max) => (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= max ? v : null);

export function dadosCasa(c) {
  const o = c && typeof c === 'object' ? c : {};
  const lat = coordenada(o.lat, 90), lon = coordenada(o.lon, 180);
  return {
    ...Object.fromEntries(CAMPOS_CASA.map(([k, , max]) => [k, (typeof o[k] === 'string' && o[k].trim().slice(0, max)) || CASA_PADRAO[k]])),
    lat: lon === null ? null : lat,
    lon: lat === null ? null : lon,
    raio: inteiroEntre(o.raio, LIMITES_RAIO) ?? CASA_PADRAO.raio,
    logo: LOGO_VALIDA.test(o.logo || '') ? o.logo : '',
  };
}

// "-23.65749, -46.66805" (como o Google Maps copia) → { lat, lon }; vazio → sem localização; inválido → null.
export function lerLocal(texto) {
  const t = String(texto ?? '').trim();
  if (!t) return { lat: null, lon: null };
  const m = t.match(/^\(?\s*(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)\s*\)?$/);
  const lat = m ? coordenada(Number(m[1]), 90) : null, lon = m ? coordenada(Number(m[2]), 180) : null;
  return lat === null || lon === null ? null : { lat, lon };
}

// O que o formulário manda ({ nome, sigla, endereco, local, raio }) → { casa } ou { erro }.
export function validarCasa(d) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return { erro: 'Dados da casa inválidos.' };
  const casa = {};
  for (const [k, rotulo, max] of CAMPOS_CASA) {
    casa[k] = String(d[k] ?? '').replace(/\s+/g, ' ').trim();
    if (casa[k].length > max) return { erro: `${rotulo}: até ${max} letras.` };
  }
  if (!casa.nome) return { erro: 'Informe o nome da casa.' };
  const local = lerLocal(d.local);
  if (!local) return { erro: 'Localização inválida. Use latitude e longitude, como -23.55052, -46.63331.' };
  const raio = inteiroEntre(d.raio, LIMITES_RAIO);
  if (raio === null) return { erro: `Distância: de ${LIMITES_RAIO[0]} a ${LIMITES_RAIO[1]} metros.` };
  return { casa: { ...casa, ...local, raio } };
}

export const configCasa = (c) => ({
  ...Object.fromEntries(Object.entries(CONFIG_PADRAO)
    .map(([k, padrao]) => [k, typeof c?.[k] === 'string' && c[k].trim() ? c[k].trim() : padrao])),
  regras: regrasCasa(c?.regras),
  casa: dadosCasa(c?.casa),
  // Módulos que a casa não usa (shared/permissoes.js MODULOS).
  desligados: MODULO_KEYS.filter((k) => Array.isArray(c?.desligados) && c.desligados.includes(k)),
});

let atual = configCasa({});
// Config sem a casa (a demonstração, por exemplo): fica a que já estava.
export const definirConfig = (c) => { atual = configCasa({ ...c, casa: c?.casa ?? atual.casa }); };
export const config = () => atual;
export const moduloLigado = (k) => !atual.desligados.includes(k);
export const logoCasa = () => atual.casa.logo || LOGO_NEUTRA;
// Nos textos: a sigla (sem ela, o outro texto), "Corrente CPJ" e "da Casa do Pai João" / "do Templo X" / "de Ilê Y".
export const siglaOu = (outro) => atual.casa.sigla || outro;
export const rotuloCorrente = () => ['Corrente', atual.casa.sigla].filter(Boolean).join(' ');
export const daCasa = () => {
  const { nome } = atual.casa;
  const fim = nome.split(/\s+/)[0].slice(-1).toLowerCase();
  return `${fim === 'a' ? 'da' : fim === 'o' ? 'do' : 'de'} ${nome}`;
};
export const temLocal = () => atual.casa.lat !== null;
// O recado que vale para uma gira: o da casa (o mesmo em todos os dias) enquanto ela está aberta; a encerrada guarda o
// recado que tinha (giras.recado), para o resumo e as imagens de antes não mudarem.
export const recadoDaGira = (g) => (g?.encerrada ? g.recado || '' : atual.recado || '');
// O dia da semana das giras, de 0 a 6.
export const diaDaGira = () => { const n = Number(atual.diaGira); return Number.isInteger(n) && n >= 0 && n <= 6 ? n : 3; };
