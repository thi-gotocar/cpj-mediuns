// Variáveis das duas contas do ASAAS (só no servidor), pelo prefixo de cada uma:
//   conta A — ASAAS_COMPRAS_*     (Compras, Oráculo, PDFs, Amaci extra)
//   conta B — ASAAS_MENSALIDADE_* (mensalidades e doações)
// Cada uma tem _API_KEY, _WEBHOOK_TOKEN e _API_URL (sem a URL, usa o sandbox).
// Os nomes antigos (ASAAS_* e ASAAS2_*) valem quando o novo não existe: a casa que ainda não trocou na Vercel não para.
export const PREFIXO = { A: 'ASAAS_COMPRAS', B: 'ASAAS_MENSALIDADE' };
const ANTIGO = { ASAAS_COMPRAS: 'ASAAS', ASAAS_MENSALIDADE: 'ASAAS2' };

// Sem os espaços e quebras de linha das pontas, que vêm junto ao colar na Vercel e fazem o token não bater.
const ler = (nome) => (process.env[nome] || '').trim();
export const varAsaas = (prefixo, nome) => ler(`${prefixo}_${nome}`) || ler(`${ANTIGO[prefixo]}_${nome}`);
