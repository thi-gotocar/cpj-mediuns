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
};
const VERSO = `<circle cx="48" cy="48" r="38"/><circle class="f" cx="48" cy="48" r="27"/><path d="${raios(16, 31, 38)}"/><path class="f" d="M48 14l8 26 26 8-26 8-8 26-8-26-26-8 26-8z"/><path d="M48 14v68M14 48h68"/><circle cx="48" cy="48" r="4"/>`;

const svg = (d, cls) => `<svg class="${cls}" viewBox="0 0 96 96" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const arteDaCarta = (linha) => svg(ARTE[linha] || ARTE.geral, 'di-arte');
export const versoDaCarta = () => svg(VERSO, 'di-verso');
