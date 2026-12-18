// Desenhos da Carta do dia (Diário): um símbolo por baralho de shared/cartas.js e o verso. Traço na cor do texto
// (currentColor); class="f" é área com preenchimento leve. Baralho novo sem desenho usa o do Geral.
const raios = (n, de, ate, cx = 48, cy = 48) => Array.from({ length: n }, (_, i) => {
  const a = (i * 2 * Math.PI) / n;
  const p = (r) => `${(cx + r * Math.sin(a)).toFixed(1)} ${(cy - r * Math.cos(a)).toFixed(1)}`;
  return `M${p(de)}L${p(ate)}`;
}).join('');

const ARTE = {
  // vela acesa
  geral: `<path class="f" d="M38 46h20v36H38z"/><path d="M38 52c4 0 3 9 6 9s2-7 5-7"/><path d="M28 84h40M48 46v-6"/><path class="f" d="M48 15c8 9 10 14 10 18a10 9 0 0 1-20 0c0-4 2-9 10-18z"/><path d="M24 30l-8-3M72 30l8-3M30 14l-5-6M66 14l5-6"/>`,
  // cachimbo
  'preto-velho': `<path class="f" d="M18 50h28v15a14 14 0 0 1-28 0z"/><path d="M15 50h34"/><path class="f" d="M43 74c18 2 20-22 42-26v-6C60 44 58 62 46 64z"/><path d="M32 42c-8-8 8-11 1-19-5-6 3-9 0-14M42 40c-4-6 6-8 2-14"/>`,
  // arco e flecha
  caboclo: `<path class="f" d="M22 18C58 14 82 38 78 74 72 46 50 24 22 18z"/><path d="M22 18L34 62 78 74M20 76L84 12M84 12l-14 3M84 12l-3 14M27 69l-11 1M27 69l-1 11M34 62l-11 1M34 62l-1 11"/>`,
  // pipa
  eres: `<path class="f" d="M54 8l22 27-32 33-14-40z"/><path d="M54 8L44 68M30 28l46 7M44 68c-8 4-2 10-9 13s-8 2-13 7"/><path class="f" d="M38 78l-9-5 1 10zM38 78l8 5 1-9z"/>`,
  // coqueiro
  baiano: `<path class="f" d="M42 84c-2-20 1-34 8-46l5 2c-5 12-7 26-5 44z"/><path class="f" d="M52 36c-8-16-24-16-34-4 12-4 22-3 34 4zM52 36c10-14 26-12 34 2-12-5-22-6-34-2zM52 36c-2-14-12-22-24-22 10 5 17 11 24 22zM52 36c2-14 10-22 22-22-8 5-15 11-22 22zM52 36c-14-2-24 8-24 20 6-9 13-15 24-20zM52 36c14-1 22 8 22 20-5-9-11-15-22-20z"/><circle cx="48" cy="42" r="4"/><circle cx="57" cy="42" r="4"/><path d="M20 84h56"/>`,
  // berrante
  boiadeiro: `<path class="f" d="M14 20C10 58 40 88 76 86c-6-8-8-22-2-32C50 60 28 46 22 18z"/><ellipse class="f" cx="76" cy="70" rx="7" ry="16"/><path d="M13 20l10-3M17 46l10-9M33 70l9-14M50 81l4-23M34 34c8-3 10-10 8-16M46 40c12-4 18-14 16-26"/>`,
  // âncora
  marinheiro: `<circle cx="48" cy="17" r="8"/><path d="M48 25v59M32 36h32"/><path d="M48 84c-18-1-30-12-32-30l-5 5M16 54l8 4M48 84c18-1 30-12 32-30l5 5M80 54l-8 4"/>`,
  // roda da carroça
  cigano: `<circle class="f" cx="48" cy="48" r="37"/><circle cx="48" cy="48" r="30"/><circle cx="48" cy="48" r="8"/><circle cx="48" cy="48" r="2"/><path d="${raios(12, 8, 30)}"/>`,
  // chapéu panamá
  malandro: `<path class="f" d="M27 58c0-20 3-34 11-36 5-1 6 4 10 4s5-5 10-4c8 2 11 16 11 36"/><path d="M27 48c14 5 28 5 42 0v10c-14 5-28 5-42 0z" fill="currentColor"/><path class="f" d="M27 55C16 56 8 60 8 64c0 7 18 11 40 11s40-4 40-11c0-4-8-8-19-9v3c-14 5-28 5-42 0z"/>`,
  // chave
  exu: `<circle class="f" cx="48" cy="24" r="16"/><circle cx="48" cy="24" r="8"/><path class="f" d="M45 40h6v48h-6zM51 66h15v6h-6v4h6v8H51z"/><path d="M41 46h14"/>`,
  // rosa
  'pomba-gira': `<path class="f" d="M48 56c-15 0-23-9-23-20 0-6 3-11 8-13 2-7 9-11 15-11s13 4 15 11c5 2 8 7 8 13 0 11-8 20-23 20z"/><path d="M33 23c2 11 10 16 22 15M63 23c0 8-4 13-12 15M25 36c6 10 14 14 23 20M71 36c-3 9-9 15-23 20M42 22c2-5 11-5 12 0s-7 9-11 5M48 56v32"/><path class="f" d="M48 78c-3-11-11-15-21-13 3 9 11 14 21 13zM48 70c3-9 10-12 19-10-3 8-10 12-19 10z"/>`,
  // pião
  'exu-mirim': `<path class="f" d="M22 38c0-9 12-15 26-15s26 6 26 15c0 14-18 24-24 42h-4C40 62 22 52 22 38z"/><path d="M22 38c8 7 44 7 52 0M29 50c8 5 30 5 38 0M36 60c6 3 18 3 24 0M48 80v8M48 23V10M43 10h10M14 80c8 8 20 10 26 8M82 80c-8 8-20 10-26 8"/>`,
  // Pai Oxalá: opaxorô sagrado + halo de luz e paz
  oxala: `<circle class="f" cx="48" cy="48" r="36" opacity=".45"/><path d="${raios(12, 30, 38)}" opacity=".65"/><path d="M48 22v64M38 86h20"/><path class="f" d="M48 11l3 7 7 3-7 3-3 7-3-7-7-3 7-3z"/><path class="f" d="M31 38c5-4 29-4 34 0-5 5-29 5-34 0z"/><path class="f" d="M35 50c4-3 22-3 26 0-4 4-22 4-26 0z"/><path d="M38 61c3-2 17-2 20 0"/><circle cx="32" cy="42" r="2"/><circle cx="64" cy="42" r="2"/>`,
  // Mãe Logunã: espiral do tempo + ampulheta e estrelas
  loguna: `<circle cx="48" cy="48" r="37" stroke-dasharray="3 4" opacity=".6"/><path class="f" d="M34 24h28L48 48l14 24H34l14-24z"/><path d="M30 24h36M30 72h36"/><path d="M20 48c0-16 12-28 28-28M76 48c0 16-12 28-28 28"/><path d="M24 22l2 4 4 2-4 2-2 4-2-4-4-2 4-2zM72 62l2 4 4 2-4 2-2 4-2-4-4-2 4-2z"/>`,
  // Mãe Oxum: abebé (espelho dourado) com coração sobre águas doces
  oxum: `<circle class="f" cx="48" cy="36" r="21"/><circle cx="48" cy="36" r="15"/><path class="f" d="M48 43c-6-4-9-8-9-11a5 5 0 0 1 9-3 5 5 0 0 1 9 3c0 3-3 7-9 11z"/><path d="M48 57v25M42 66h12M43 82h10"/><path d="M16 74c6-4 12 4 18 0s12 4 18 0 12 4 18 0 10 3 12 1" opacity=".75"/><path d="M48 9v4M24 22l3 2M72 22l-3 2M21 36h4M71 36h4" opacity=".7"/>`,
  // Pai Oxumaré: arco-íris das 7 cores + movimento renovador
  oxumare: `<path class="f" d="M14 66a34 34 0 0 1 68 0"/><path d="M21 66a27 27 0 0 1 54 0"/><path d="M28 66a20 20 0 0 1 40 0"/><path d="M35 66a13 13 0 0 1 26 0"/><path class="f" d="M12 70c0-5 5-8 10-7 2-5 9-6 13-2 4-1 9 2 9 7H12zM52 70c0-5 5-8 10-7 2-5 9-6 13-2 4-1 9 2 9 7H52z"/><path d="M28 79c8-5 14 5 20 0s12 5 20 0"/><path d="M48 14l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"/>`,
  // Pai Oxóssi: ofá (arco e flecha) entre folhas da mata e estrela
  oxossi: `<path class="f" d="M26 70c2-26 18-46 44-46-4 24-20 42-44 46z"/><path d="M26 70L70 24M18 78L78 18M78 18l-13 2M78 18l-2 13"/><path class="f" d="M18 44c2-10 10-16 18-16-2 10-8 16-18 16zM78 52c-2 10-10 16-18 16 2-10 8-16 18-16z"/><path d="M48 11l2 4 4 2-4 2-2 4-2-4-4-2 4-2z" opacity=".8"/>`,
  // Mãe Obá: escudo firme, espada vertical e raízes
  oba: `<path class="f" d="M48 18l24 10v18c0 16-10 27-24 33-14-6-24-17-24-33V28z"/><path d="M48 11v66M37 32h22"/><path d="M48 77c-6 5-14 7-22 8M48 77c6 5 14 7 22 8M48 77v10M48 79c-3 5-8 8-12 9M48 79c3 5 8 8 12 9"/>`,
  // Pai Ogum: espada erguida e raios de abertura de caminho
  ogum: `<path d="${raios(8, 28, 39)}" opacity=".6"/><path class="f" d="M48 10l6 10v44H42V20z"/><path d="M48 10v54"/><path class="f" d="M30 64h36v6H30z"/><path class="f" d="M44 70h8v14h-8z"/><circle class="f" cx="48" cy="86" r="3"/><path d="M20 76l12-10M76 76L64 66" opacity=".7"/>`,
  // Mãe Iansã: raio luminoso e espirais de vento
  iansa: `<path class="f" d="M54 10L30 48h16l-6 38 26-42H50z"/><path d="M14 34c8-6 18-4 20 3 2 6-4 10-9 8M82 62c-8 6-18 4-20-3-2-6 4-10 9-8"/><path d="M16 56h12M68 38h14" opacity=".65"/>`,
  // Pai Xangô: oxê (machado duplo) sobre a pedreira e equilíbrio
  xango: `<path class="f" d="M45 18h6v62h-6z"/><path class="f" d="M45 30c-12-10-26-8-30 8 4 16 18 18 30 8zM51 30c12-10 26-8 30 8-4 16-18 18-30 8z"/><path class="f" d="M20 82l12-14 10 8 12-10 10 8 12 8z"/><path d="M48 10v5M24 22l4 4M72 22l-4 4" opacity=".7"/>`,
  // Mãe Oroiná: chama sagrada purificadora
  oroina: `<path class="f" d="M48 12c14 16 20 26 20 38a20 20 0 0 1-40 0c0-12 6-22 20-38z"/><path class="f" d="M48 30c8 10 11 16 11 22a11 11 0 0 1-22 0c0-6 3-12 11-22z"/><path d="M22 76h52M28 83h40"/><path d="M22 36l4 2M74 36l-4 2M28 20l4 4M68 20l-4 4" opacity=".7"/>`,
  // Pai Obaluayê: xaxará com flores de pipoca e halo de transmutação
  obaluaye: `<circle cx="48" cy="48" r="36" stroke-dasharray="4 4" opacity=".5"/><path class="f" d="M45 24h6v60h-6z"/><path d="M48 14v12M36 26c4-6 20-6 24 0M34 36c6-4 22-4 28 0M37 46c5-3 17-3 22 0"/><circle class="f" cx="24" cy="34" r="4"/><circle class="f" cx="72" cy="34" r="4"/><circle class="f" cx="22" cy="58" r="3.5"/><circle class="f" cx="74" cy="58" r="3.5"/><circle class="f" cx="48" cy="14" r="3.5"/>`,
  // Mãe Nanã: ibiri sagrado sobre águas calmas e flor de lótus
  nana: `<path d="M48 80V30c0-11 8-17 16-14 6 2 8 9 4 14-4 5-12 4-14-1"/><path d="M42 44h12M42 54h12M42 64h12"/><path class="f" d="M48 76c-10-4-16-10-18-16 8 0 14 4 18 10 4-6 10-10 18-10-2 6-8 12-18 16z"/><path d="M16 82c8-4 16 4 24 0s16 4 24 0 12 3 16 1" opacity=".75"/>`,
  // Mãe Iemanjá: estrela geradora (anis estrelado), lua crescente e ondas
  iemanja: `<path class="f" d="M48 12l5 17 15-9-9 15 17 5-17 5 9 15-15-9-5 17-5-17-15 9 9-15-17-5 17-5-9-15 15 9z"/><circle cx="48" cy="40" r="5"/><path d="M14 73c6-5 12 5 18 0s12 5 18 0 12 5 18 0 10 3 14 0"/><path d="M18 82c6-4 12 4 18 0s12 4 18 0 12 4 18 0 8 2 10 0" opacity=".7"/>`,
  // Pai Omolu: arco de palha da costa, cruz da terra e ramos curadores
  omolu: `<path class="f" d="M22 44c0-16 12-28 26-28s26 12 26 28v10c-8-4-44-4-52 0z"/><path d="M28 26v24M38 19v29M48 16v32M58 19v29M68 26v24" opacity=".65"/><path d="M48 54v30M36 68h24"/><path class="f" d="M20 80c6-8 14-10 20-6-4 7-12 10-20 6zM76 80c-6-8-14-10-20-6 4 7 12 10 20 6z"/>`,
};
const VERSO = `<circle cx="48" cy="48" r="38"/><circle class="f" cx="48" cy="48" r="27"/><path d="${raios(16, 31, 38)}"/><path class="f" d="M48 14l8 26 26 8-26 8-8 26-8-26-26-8 26-8z"/><path d="M48 14v68M14 48h68"/><circle cx="48" cy="48" r="4"/>`;

const svg = (d, cls) => `<svg class="${cls}" viewBox="0 0 96 96" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const arteDaCarta = (linha) => svg(ARTE[linha] || ARTE.geral, 'di-arte');
export const versoDaCarta = () => svg(VERSO, 'di-verso');
