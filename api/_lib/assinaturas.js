// Assinaturas (sub-aba do Financeiro): cria no ASAAS, na conta Compras, a assinatura mensal por Pix dos alunos de uma turma.
//   GET  ?lista=assinaturas                → { ambiente, configurada, mensalidade, modelo, turmas: [{ id, nome, total }] }  (mensalidade: a conta B tem chave)
//   GET  ?lista=assinaturas&turma=<id>     → { alunos: [{ id, nome }] } (só o banco)
//   POST { acao: 'assinaturas', op: 'conferir', turma, ids } → { itens } (ver situar)
//        com deUmaVez: a turma toda num pedido só, lendo as listas inteiras das contas (ver fonteTurma) → { itens } ou { grande: true } (conta grande demais: a tela vai em lotes)
//   POST { acao: 'assinaturas', op: 'excluir', turma, itens: [{ id, clientes: [{ id, conta }] }] } → { resultados: { cus: { ok, texto } } }
//        (ASAAS → Editar): exclui no ASAAS os clientes repetidos (mesmo CPF) sem assinatura nem cobrança pendente (ver separar)
//   POST { acao: 'assinaturas', op: 'gerar', turma, itens: [{ id, vistas? }], valor, vencimento, descricao, parcelas | semFim, juros?, multaFixa? }  (ASAAS → Editar)
//   POST { acao: 'assinaturas', op: 'modelo', valor, descricao, parcelas | semFim, juros?, multaFixa? } → { modelo }  (ASAAS → Editar): o que o formulário já traz preenchido
//   POST { acao: 'assinaturas', op: 'juros', turma, juros?, multaFixa?, pendentes, itens: [{ id, assinaturas: [{ id, conta, antes, antesMulta }] }] } → { itens, resultados: { sub: { ok, texto, parar? } } }
//        (ASAAS → Editar): muda só os juros (% ao mês) e a multa (valor fixo, em R$) das assinaturas ativas, nas duas contas (o que não vier fica como está); pendentes: também as cobranças já geradas
//   POST { acao: 'assinaturas', op: 'editar', turma, id, assinatura: { id, conta }, antes: {…}, novo: { valor?, proximo?, descricao?, juros?, multa? }, pendentes } → { itens, resultados }  (ASAAS → Editar): uma assinatura ativa;
//        antes traz o que a tela mostrava nos mesmos campos; a multa é em R$
// A tela pede poucos alunos por vez (a função tem 15 s).
//
// O ASAAS não recusa assinatura repetida: quem impede é o app. Antes de criar, confere no ASAAS todos os clientes com o CPF
// da pessoa, nas duas contas (na Mensalidade, só lê, fora editar a assinatura e a exclusão dos repetidos); reserva a linha no banco (uma em aberto por aluno e por CPF) e manda a referência 'assin:<id da reserva>'.
// Sem resposta do ASAAS, a reserva continua presa até uma conferência achar (ou não) a assinatura por essa referência.
import { HttpError, validarId, validarData, hojeBR } from './http.js';
import { db } from './db.js';
import { PREFIXO, varAsaas } from './asaasEnv.js';
import { chamarAsaas, guardarClientes, mesmoNome, palavrasDoNome, valorDaBusca } from './asaas.js';
import { pode } from '../../shared/permissoes.js';
import { cpfValido } from '../../shared/perfil.js';
import { soDigitos, NOME_CONTA } from '../../shared/formato.js';
import { decifrar, hashCpf } from './cpf.js';

const CONTA = PREFIXO.A;
const MAX_CONFERIR = 5;
const MAX_GERAR = 3;
const MAX_TURMA = 300;
// Leitura da turma de uma vez: páginas de 100 no total (todas as listas), quantas juntas (o ASAAS aceita 50 GETs ao mesmo tempo
// por conta) e até quando começa página nova (a função tem 15 s).
const MAX_PAGINAS = 60;
const PAGINAS_JUNTAS = 10;
const TEMPO_PAGINAS_MS = 8000;
const LEITURAS_POR_ALUNO = 5;   // aluno a aluno, cada um custa pelo menos isto: com mais páginas, não compensa
const MAX_JUROS = 10;   // % ao mês: o ASAAS não diz o máximo; segura um 100 digitado no lugar de 1,00
const MAX_SUBS = 5;
const MAX_CLIENTES = 10;
const MAX_PARCELAS = 120;
const DIAS_COBRANCAS = 60;
const ESPERA_LEITURA_MS = 3000;
const ESPERA_CRIAR_MS = 7000;
const ESPERA_MUDAR_MS = 5000;   // com as leituras antes, cabe nos 15 s
// A lista do ASAAS pode atrasar. Só depois deste tempo a reserva sem resposta é dada como não criada, e a criada que não
// aparece na lista, como removida.
const ESPERA_LISTA_S = 600;

const ESPERANDO = 'O ASAAS não confirmou. Confira de novo em 1 minuto; se ele não criou, libera em 10 minutos (não vai sair repetida).';

export const refAssinatura = (id) => 'assin:' + id;
const enxuta = (s) => ({ id: s.id, valor: Number(s.value) || 0, descricao: String(s.description || ''), proximo: s.nextDueDate || '', status: s.status || '', ciclo: s.cycle || '', juros: Number(s.interest?.value) || 0, multa: Number(s.fine?.value) || 0, multaTipo: s.fine?.type || '', forma: s.billingType || '', parcelas: Number(s.maxPayments) || 0, fim: s.endDate || '', criada: s.dateCreated || '' });
// A documentação não diz que a resposta traz o tipo da multa: logo depois de mandar em R$, vale o que foi mandado.
const comMulta = (s, multa) => (multa === undefined || s.fine?.type ? s : { ...s, fine: { ...s.fine, type: 'FIXED' } });
// Resposta 200 sem a lista não pode passar por "não tem nada".
async function pagina(caminho, conta = 'A') {
  try {
    const r = await chamarAsaas(PREFIXO[conta], 'GET', caminho, null, ESPERA_LEITURA_MS);
    if (!Array.isArray(r?.data)) throw new HttpError(502, 'O ASAAS respondeu de um jeito inesperado. Tente de novo em instantes.');
    return { itens: r.data.filter((x) => !x.deleted), mais: !!r.hasMore, total: Number(r.totalCount) || 0 };
  } catch (e) {
    if (conta === 'B' && e instanceof HttpError) throw Object.assign(new HttpError(e.status, 'Conta Mensalidade: ' + e.message), { bloqueio: e.bloqueio });
    throw e;
  }
}
const lista = async (caminho, conta) => (await pagina(caminho, conta)).itens;

const temMensalidade = () => !!varAsaas(PREFIXO.B, 'API_KEY');
const viva = (s) => s.status !== 'EXPIRED';
const ABERTA = ['PENDING', 'OVERDUE', 'AWAITING_RISK_ANALYSIS'];
const PAGA = ['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH'];
const aberta = (c) => ABERTA.includes(c.status);
// Cobrança que o app criou (Compras, doação, Oráculo...): a referência é o id da reserva. Não é mensalidade.
const doApp = (c) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(c.externalReference || '');
const desde = () => new Date(Date.parse(hojeBR()) - DIAS_COBRANCAS * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

// De onde a conferência lê. direta: uma consulta ao ASAAS por pergunta (gerar, juros e poucos alunos).
const direta = {
  clientes: (conta, cpf) => lista(`/customers?cpfCnpj=${cpf}&limit=100`, conta),
  porNome: (conta, nome) => lista(`/customers?name=${encodeURIComponent(nome)}&limit=50`, conta),
  assinaturas: (conta, id) => lista(`/subscriptions?customer=${encodeURIComponent(id)}&limit=100`, conta),
  cobrancas: (conta, id) => lista(`/payments?customer=${encodeURIComponent(id)}&limit=100&${encodeURIComponent('dueDate[ge]')}=${desde()}`, conta),
  daReserva: (ref) => lista(`/subscriptions?externalReference=${encodeURIComponent(ref)}&limit=10`),
};

// fonteTurma: lê as listas inteiras das contas (clientes, assinaturas e cobranças recentes), de 100 em 100, e responde da memória.
// Aluno a aluno são umas 8 consultas cada, e o ASAAS bloqueia com turma grande. null: páginas demais, ou não deu tempo.
async function fonteTurma(alunos) {
  const ate = Date.now() + TEMPO_PAGINAS_MS;
  const listas = (temMensalidade() ? ['A', 'B'] : ['A']).flatMap((conta) => [
    { conta, tipo: 'clientes', caminho: '/customers?limit=100' },
    { conta, tipo: 'assinaturas', caminho: '/subscriptions?limit=100' },
    { conta, tipo: 'cobrancas', caminho: `/payments?limit=100&${encodeURIComponent('dueDate[ge]')}=${desde()}` },
  ]);
  const primeiras = await Promise.all(listas.map((l) => pagina(l.caminho, l.conta)));
  if (primeiras.some((p) => p.mais && !p.total)) return null;
  const fila = listas.flatMap((l, i) => (primeiras[i].mais ? Array.from({ length: Math.ceil(primeiras[i].total / 100) - 1 }, (_, n) => ({ l, offset: (n + 1) * 100 })) : []));
  if (fila.length + listas.length > Math.min(MAX_PAGINAS, Math.max(listas.length, alunos * LEITURAS_POR_ALUNO))) return null;
  // Por id: se a lista andar durante a leitura, o mesmo item pode vir em duas páginas.
  listas.forEach((l, i) => { l.itens = new Map(primeiras[i].itens.map((x) => [x.id, x])); });
  while (fila.length) {
    if (Date.now() > ate) return null;
    await Promise.all(fila.splice(0, PAGINAS_JUNTAS).map(async ({ l, offset }) => {
      (await pagina(`${l.caminho}&offset=${offset}`, l.conta)).itens.forEach((x) => l.itens.set(x.id, x));
    }));
  }
  const indice = (tipo, chaves) => {
    const m = new Map();
    for (const l of listas.filter((x) => x.tipo === tipo)) for (const x of l.itens.values()) for (const k of chaves(x)) { const c = `${l.conta}:${k}`; if (m.has(c)) m.get(c).push(x); else m.set(c, [x]); }
    return (conta, k) => m.get(`${conta}:${k}`) || [];
  };
  const porPalavra = indice('clientes', (c) => new Set(palavrasDoNome(c.name)));
  const daReserva = indice('assinaturas', (s) => [s.externalReference || '']);
  return {
    clientes: indice('clientes', (c) => [soDigitos(c.cpfCnpj)]),
    // Quem tem alguma palavra do nome; quem chama confere o nome.
    porNome: (conta, nome) => [...new Set(palavrasDoNome(nome).flatMap((w) => porPalavra(conta, w)))],
    assinaturas: indice('assinaturas', (s) => [s.customer]),
    cobrancas: indice('cobrancas', (c) => [c.customer]),
    daReserva: (ref) => daReserva('A', ref),
  };
}

// Clientes com o mesmo CPF numa conta: quais ficam e quais sobram. Fica todo o que tem assinatura (ativa ou suspensa) ou cobrança que não
// está encerrada; se nenhum tem, fica um: o que o app criou, senão o mais antigo. → { ficam, sobram }, o preferido primeiro.
const ENCERRADA = ['RECEIVED', 'RECEIVED_IN_CASH', 'REFUNDED'];
const emUso = (p) => p.assinaturas.some(viva) || p.cobrancas.some((c) => !ENCERRADA.includes(c.status));
function separar(clientes, usado) {
  const doCadastro = (c) => /^[pa]:/.test(c.externalReference || '');
  const ordem = [...clientes].sort((x, y) => usado(y.id) - usado(x.id) || doCadastro(y) - doCadastro(x)
    || String(x.dateCreated || '').localeCompare(String(y.dateCreated || '')) || String(x.id).localeCompare(String(y.id)));
  const ficam = ordem.filter((c, i) => i === 0 || usado(c.id));
  return { ficam, sobram: ordem.filter((c) => !ficam.includes(c)) };
}

// Os clientes com o CPF numa conta, cada um com as assinaturas e as cobranças que vencem (ou venceram) de DIAS_COBRANCAS para cá.
// outro: cliente a ler também (o da assinatura que o app criou, se o CPF mudou no ASAAS). O ASAAS pode ignorar o filtro e
// devolver clientes quaisquer: o CPF tem de ser o dela.
async function lerConta(fonte, conta, cpf, lidos, outro = null) {
  const clientes = cpf ? (await fonte.clientes(conta, cpf)).filter((c) => soDigitos(c.cpfCnpj) === cpf) : [];
  lidos?.[conta].push(...clientes);
  if (clientes.length > MAX_CLIENTES) throw new HttpError(400, `Este CPF tem ${clientes.length} clientes na conta ${NOME_CONTA[conta]} do ASAAS. Resolva no painel do ASAAS.`);
  const ids = [...new Set([...clientes.map((c) => c.id), ...(outro ? [outro] : [])])];
  const partes = await Promise.all(ids.map(async (id) => {
    const [assinaturas, cobrancas] = await Promise.all([fonte.assinaturas(conta, id), fonte.cobrancas(conta, id)]);
    return { id, assinaturas, cobrancas };
  }));
  const parteDe = new Map(partes.map((x) => [x.id, x]));
  const { sobram } = separar(clientes, (id) => id === outro || emUso(parteDe.get(id)));
  return {
    assinaturas: partes.flatMap((x) => x.assinaturas),
    cobrancas: partes.flatMap((x) => x.cobrancas).filter((c) => !doApp(c)),
    clientes: clientes.map((c) => ({ ...fichaTela(conta, c), assinaturas: parteDe.get(c.id).assinaturas.filter(viva).length, cobrancas: parteDe.get(c.id).cobrancas.filter(aberta).length, sobra: sobram.includes(c) })),
  };
}
const fichaTela = (conta, c) => ({ id: c.id, conta, nome: String(c.name || ''), email: String(c.email || ''), criado: String(c.dateCreated || '') });

// Clientes com o nome do aluno e sem o CPF dele: podem ser dele (CPF errado ou em branco no ASAAS) ou de outra pessoa.
// É só um aviso: null = não deu para procurar.
async function procurarPeloNome(fonte, nome, cpf) {
  try {
    const contas = temMensalidade() ? ['A', 'B'] : ['A'];
    const achados = await Promise.all(contas.map(async (conta) => (await fonte.porNome(conta, nome))
      .filter((c) => mesmoNome(c.name, nome) && !(cpf && soDigitos(c.cpfCnpj) === cpf))
      .map((c) => ({ ...fichaTela(conta, c), semCpf: !soDigitos(c.cpfCnpj) }))));
    return achados.flat().slice(0, MAX_CLIENTES);
  } catch { return null; }
}

// Situação de um aluno. situacao:
//   sem_cpf · sem_cliente · varios (mais de um cliente na conta Compras: arrumar no painel) · pronto · terminada (a que tinha já
//   acabou) · cobranca (tem cobrança fora do app: em aberto, ou mensalidade paga há pouco na conta Mensalidade) · mensalidade
//   (tem assinatura na conta Mensalidade) · tem (assinatura feita fora do app) · criada · conferindo (o ASAAS não confirmou) ·
//   erro (recusou na última vez) · falha (não deu para conferir)
// pode: dá para gerar agora. clientes / clientesB: os do CPF em cada conta; parecidos: ver procurarPeloNome (só ao conferir).
// lidos: recebe os clientes que o ASAAS devolveu (a conferência os guarda). bloqueado: o ASAAS recusou por excesso de consultas.
async function situar(aluno, { valorMensalidade = 0, lidos = null, fonte = direta } = {}) {
  const base = { id: aluno.id, nome: aluno.nome, detalhe: '', clientes: [], clientesB: [], parecidos: [], assinaturas: [], mensalidade: [], cobrancas: [], pode: false };
  try {
    let reg = aluno.registro;
    // A linha em aberto pode ser de outro cadastro com o mesmo CPF.
    const deOutro = reg?.outro ? `Feita no cadastro de ${reg.outro}, com o mesmo CPF.` : '';
    if (reg?.status === 'criando') {
      const achada = (await fonte.daReserva(refAssinatura(reg.id)))
        .find((s) => s.externalReference === refAssinatura(reg.id));
      if (achada) {
        await db.rpc('assinatura_resultado', { id: reg.id, status: 'criada', asaasId: achada.id });
        return { ...base, situacao: 'criada', detalhe: deOutro, assinaturas: [enxuta(achada)] };
      }
      if (reg.idade < ESPERA_LISTA_S) return { ...base, situacao: 'conferindo', detalhe: `${ESPERANDO}${deOutro ? ' ' + deOutro : ''}` };
      const erro = 'O ASAAS não respondeu e a assinatura não foi criada.';
      await db.rpc('assinatura_resultado', { id: reg.id, status: 'erro', erro });
      reg = { ...reg, status: 'erro', erro };
    }

    const cpf = aluno.cifrado ? cpfValido(decifrar(aluno.cifrado, aluno.id)) : null;
    const minha = reg?.status === 'criada' ? reg : null;
    const nada = { clientes: [], assinaturas: [], cobrancas: [] };
    const [A, B, parecidos] = await Promise.all([
      lerConta(fonte, 'A', cpf, lidos, minha?.cliente),
      temMensalidade() ? lerConta(fonte, 'B', cpf, lidos) : nada,
      lidos ? procurarPeloNome(fonte, aluno.nome, cpf) : [],
    ]);
    const mensalPaga = (c) => PAGA.includes(c.status) && valorMensalidade > 0 && Number(c.value) === valorMensalidade;
    const deCobranca = (conta) => (c) => ({ id: c.id, conta, valor: Number(c.value) || 0, descricao: String(c.description || ''), vencimento: c.dueDate || '', paga: !aberta(c) });
    const r = {
      ...base, clientes: A.clientes, clientesB: B.clientes, parecidos,
      mensalidade: B.assinaturas.filter(viva).map(enxuta),
      cobrancas: [...A.cobrancas.filter(aberta).map(deCobranca('A')), ...B.cobrancas.filter((c) => aberta(c) || mensalPaga(c)).map(deCobranca('B'))],
    };
    // Já saiu na conta Compras e também tem na Mensalidade: paga nas duas.
    const nasDuas = r.mensalidade.length ? 'Atenção: também tem assinatura na conta Mensalidade.' : '';

    if (minha) {
      const dela = A.assinaturas.find((s) => s.id === minha.asaasId);
      const detalhe = [deOutro, nasDuas].filter(Boolean).join(' ');
      if (dela && viva(dela)) return { ...r, situacao: 'criada', detalhe, assinaturas: [dela, ...A.assinaturas.filter((s) => s !== dela && viva(s))].map(enxuta) };
      if (!dela && minha.idade < ESPERA_LISTA_S) return { ...r, situacao: 'criada', detalhe, assinaturas: [{ id: minha.asaasId, valor: Number(minha.valor), descricao: minha.descricao, proximo: minha.vencimento, status: 'ACTIVE', ciclo: 'MONTHLY' }] };
      await db.rpc('assinatura_resultado', { id: minha.id, status: 'encerrada' });
    }
    const vivas = A.assinaturas.filter(viva);
    if (vivas.length) return { ...r, situacao: 'tem', detalhe: nasDuas, assinaturas: vivas.map(enxuta) };
    if (r.mensalidade.length) return { ...r, situacao: 'mensalidade' };
    if (!cpf) return { ...r, situacao: 'sem_cpf', detalhe: 'Cadastre o CPF em Pessoas → Alunos.' };
    if (!A.clientes.length) return { ...r, situacao: 'sem_cliente', detalhe: 'Nenhum cliente com este CPF na conta Compras do ASAAS.' };
    if (A.clientes.length > 1) return { ...r, situacao: 'varios', detalhe: 'Deixe só um cliente com este CPF no painel do ASAAS e confira de novo.' };
    if (A.assinaturas.length) return { ...r, situacao: 'terminada', assinaturas: A.assinaturas.map(enxuta), pode: true };
    if (r.cobrancas.length) return { ...r, situacao: 'cobranca', pode: true };
    if (reg?.status === 'erro') return { ...r, situacao: 'erro', detalhe: reg.erro, pode: true };
    return { ...r, situacao: 'pronto', pode: true };
  } catch (e) {
    if (!(e instanceof HttpError)) console.error('[assinaturas] conferir', e?.message || e);
    return { ...base, situacao: 'falha', detalhe: e instanceof HttpError ? e.message : 'Não deu para conferir. Tente de novo.', ...(e?.bloqueio ? { bloqueado: true } : {}) };
  }
}

// vistas: os ids das assinaturas terminadas e das cobranças que a tela mostrava. Uma terminada que ela não tinha visto pode ter acabado de
// sair em outra tela (com poucas parcelas, o ASAAS encerra cedo): não cria outra sem a pessoa ver.
async function gerarUma(aluno, vistas, d, eu, valorMensalidade) {
  const s = await situar(aluno, { valorMensalidade });
  if (!s.pode) return s;
  if ([...s.assinaturas, ...s.cobrancas].some((x) => !vistas.includes(x.id))) return { ...s, detalhe: 'Há assinatura terminada ou cobrança que a tela não mostrava. Veja e, para criar mesmo assim, marque de novo.' };
  const [cliente] = s.clientes;
  const { id: alunoId, nome } = aluno;
  const hash = hashCpf(cpfValido(decifrar(aluno.cifrado, alunoId)));
  const reserva = await db.rpc('assinatura_reservar', { alunoId, nome, hash, cliente: cliente.id, ...d, por: eu.nome || '' });
  if (!reserva?.id) return { ...s, pode: false, situacao: 'conferindo', detalhe: 'Já há uma assinatura em aberto para este aluno ou para este CPF. Confira de novo.' };

  let criada = null;
  try {
    criada = await chamarAsaas(CONTA, 'POST', '/subscriptions', {
      customer: cliente.id, billingType: 'PIX', cycle: 'MONTHLY', value: d.valor, nextDueDate: d.vencimento, description: d.descricao,
      ...(d.parcelas ? { maxPayments: d.parcelas } : {}),
      ...(d.juros === undefined ? {} : { interest: { value: d.juros } }), ...(d.multaFixa === undefined ? {} : { fine: { value: d.multaFixa, type: 'FIXED' } }), externalReference: refAssinatura(reserva.id),
    }, ESPERA_CRIAR_MS);
  } catch (e) {
    // 400: o ASAAS recusou, nada foi criado. Qualquer outra falha (e o 408, tempo esgotado) é dúvida: a reserva fica presa.
    if (e instanceof HttpError && e.status === 400 && e.asaas !== 408) {
      await db.rpc('assinatura_resultado', { id: reserva.id, status: 'erro', erro: e.message });
      return { ...s, situacao: 'erro', detalhe: e.message };
    }
  }
  if (!criada?.id) return { ...s, pode: false, situacao: 'conferindo', detalhe: ESPERANDO };
  await db.rpc('assinatura_resultado', { id: reserva.id, status: 'criada', asaasId: criada.id });
  return { ...s, pode: false, situacao: 'criada', detalhe: '', assinaturas: [enxuta(comMulta(criada, d.multaFixa))] };
}

function porcento(n, nome) {
  if (typeof n !== 'number' || !(n >= 0 && n <= MAX_JUROS) || Math.round(n * 100) / 100 !== n) throw new HttpError(400, `${nome} de 0 a ${MAX_JUROS}%, com até 2 casas.`);
  return n;
}
// Multa em R$. 'multa' era a da versão em %, de uma tela aberta antes da troca.
function multaFixa(b) {
  if (b.multa != null) throw new HttpError(400, 'A multa agora é em reais. Feche e abra o app.');
  const n = b.multaFixa;
  if (n == null) return undefined;
  if (typeof n !== 'number' || !(n >= 0 && n <= 1000) || Math.round(n * 100) / 100 !== n) throw new HttpError(400, 'Multa inválida. Ex.: 5 ou 5,50.');
  return n;
}
// Muda numa assinatura só os campos de novo (com os nomes de enxuta: valor, proximo, descricao, juros, multa em R$).
// antes: o que a tela mostrava nesses campos; se já não é isso no ASAAS, não mexe.
const PARA_ASAAS = {
  valor: (v) => ({ value: v }), proximo: (v) => ({ nextDueDate: v }), descricao: (v) => ({ description: v }),
  juros: (v) => ({ interest: { value: v } }), multa: (v) => ({ fine: { value: v, type: 'FIXED' } }),
};
// O que não pode mudar junto: todo campo que não foi pedido (a documentação não garante que o campo não enviado fica como estava).
const restoDa = (s, novo) => {
  const e = enxuta(s);
  return JSON.stringify([...Object.keys(PARA_ASAAS).map((k) => !(k in novo) && (k === 'multa' ? [e.multa, e.multaTipo] : e[k])), s.cycle, s.billingType, s.status, s.endDate || '', s.maxPayments ?? null, Number(s.discount?.value) || 0]);
};
async function mudarAssinatura({ conta, id, antes, novo, pendentes, feito }) {
  const vale = (s, d) => { const e = enxuta(s); return Object.keys(novo).every((k) => e[k] === d[k]); };
  const caminho = `/subscriptions/${encodeURIComponent(id)}`;
  try {
    const atual = await chamarAsaas(PREFIXO[conta], 'GET', caminho, null, ESPERA_LEITURA_MS);
    if (atual?.id !== id || atual.deleted || atual.status !== 'ACTIVE') return { ok: false, texto: 'Não está mais ativa no ASAAS. Não mudei.' };
    if (!vale(atual, antes)) return { ok: false, texto: 'A assinatura mudou no ASAAS depois que a tela foi aberta. Confira de novo.' };
    const e = enxuta(atual);
    if ((novo.multa ?? (e.multaTipo === 'FIXED' ? e.multa : 0)) > (novo.valor ?? e.valor)) return { ok: false, texto: 'A multa é maior que o valor da assinatura. Não mudei.' };
    let r;
    try {
      r = await chamarAsaas(PREFIXO[conta], 'PUT', caminho, { ...Object.assign({}, ...Object.entries(novo).map(([k, v]) => PARA_ASAAS[k](v))), ...(pendentes ? { updatePendingPayments: true } : {}) }, ESPERA_MUDAR_MS);
    } catch (x) {
      if (x instanceof HttpError && x.status === 400 && x.asaas !== 408) throw x;
      return { ok: false, texto: 'O ASAAS não confirmou. Confira de novo para ver como ficou.' };
    }
    if (r?.id !== id || !vale(r, novo) || (novo.multa && r.fine?.type === 'PERCENTAGE')) return { ok: false, texto: 'O ASAAS não confirmou. Confira de novo para ver como ficou.' };
    const nova = enxuta(comMulta(r, novo.multa));
    if (restoDa(r, novo) !== restoDa(atual, novo)) return { ok: false, parar: true, texto: 'Mudou, mas outra parte da assinatura também. Confira no painel do ASAAS.', nova };
    return { ok: true, texto: feito + (pendentes ? ', também nas cobranças já geradas.' : '.'), nova };
  } catch (e) {
    if (!(e instanceof HttpError)) console.error('[assinaturas] mudar', e?.message || e);
    return { ok: false, texto: e instanceof HttpError ? e.message : 'Não deu para mudar. Tente de novo.' };
  }
}
// A assinatura tem de ser do aluno: vale a que a conferência acha pelo CPF, nunca só o id que a tela mandou.
async function mudarDoAluno(aluno, pedidas) {
  const s = await situar(aluno);
  const resultados = {};
  await Promise.all(pedidas.map(async (pedida) => {
    const { id, conta } = pedida;
    const L = conta === 'B' ? s.mensalidade : s.assinaturas, i = L.findIndex((x) => x.id === id);
    if (i < 0) { resultados[id] = { ok: false, texto: s.situacao === 'falha' ? s.detalhe : 'Não achei esta assinatura no ASAAS. Não mudei.' }; return; }
    const { nova, ...r } = await mudarAssinatura(pedida);
    if (nova) L[i] = nova;
    resultados[id] = r;
  }));
  return { item: s, resultados };
}
async function acaoJuros(b, turmaId) {
  const d = { juros: b.juros == null ? undefined : porcento(b.juros, 'Juros'), multa: multaFixa(b), pendentes: b.pendentes === true };
  if (d.juros === undefined && d.multa === undefined) throw new HttpError(400, 'Informe os juros ou a multa.');
  const novo = { ...(d.juros === undefined ? {} : { juros: d.juros }), ...(d.multa === undefined ? {} : { multa: d.multa }) };
  const feito = d.juros === undefined ? 'Multa mudada' : d.multa === undefined ? 'Juros mudados' : 'Juros e multa mudados';
  const itens = Array.isArray(b.itens) ? b.itens : [];
  if (!itens.length || itens.length > MAX_GERAR) throw new HttpError(400, `Envie de 1 a ${MAX_GERAR} alunos por vez.`);
  const pedidas = new Map(itens.map((x) => {
    const L = Array.isArray(x?.assinaturas) ? x.assinaturas : [];
    if (!L.length || L.length > MAX_SUBS || L.some((s) => typeof s?.id !== 'string' || !['A', 'B'].includes(s.conta) || (d.juros !== undefined && typeof s.antes !== 'number') || (d.multa !== undefined && typeof s.antesMulta !== 'number'))) throw new HttpError(400, 'Assinatura inválida.');
    return [validarId(x.id, 'Aluno'), L.map((s) => ({ id: s.id, conta: s.conta, antes: { juros: s.antes, multa: s.antesMulta }, novo, pendentes: d.pendentes, feito }))];
  }));
  const alunos = await db.rpc('assinaturas_alunos', { turmaId, ids: [...pedidas.keys()] });
  const feitos = await Promise.all(alunos.map((a) => mudarDoAluno(a, pedidas.get(a.id))));
  return { itens: feitos.map((x) => x.item), resultados: Object.assign({}, ...feitos.map((x) => x.resultados)) };
}

// Editar uma assinatura: só os campos que vieram em novo.
async function acaoEditar(b, turmaId) {
  const { assinatura: s, antes } = b, n = b.novo && typeof b.novo === 'object' ? b.novo : {};
  const novo = {};
  if (n.valor != null) {
    if (typeof n.valor !== 'number' || !(n.valor > 0 && n.valor <= 100000) || Math.round(n.valor * 100) / 100 !== n.valor) throw new HttpError(400, 'Valor inválido. Ex.: 110 ou 110,50.');
    novo.valor = n.valor;
  }
  if (n.proximo != null) {
    novo.proximo = validarData(n.proximo);
    if (novo.proximo < hojeBR()) throw new HttpError(400, 'O próximo vencimento já passou.');
  }
  if (n.descricao != null) {
    novo.descricao = String(n.descricao).replace(/\s+/g, ' ').trim();
    if (!novo.descricao || novo.descricao.length > 500) throw new HttpError(400, 'Escreva a descrição (até 500 letras).');
  }
  if (n.juros != null) novo.juros = porcento(n.juros, 'Juros');
  const multa = multaFixa({ multaFixa: n.multa });
  if (multa !== undefined) novo.multa = multa;
  const campos = Object.keys(novo);
  if (!campos.length) throw new HttpError(400, 'Nada para mudar.');
  if (!/^sub_\w{1,60}$/.test(String(s?.id || '')) || !['A', 'B'].includes(s.conta) || !antes || campos.some((k) => typeof antes[k] !== typeof novo[k])) throw new HttpError(400, 'Assinatura inválida.');
  const [aluno] = await db.rpc('assinaturas_alunos', { turmaId, ids: [validarId(b.id, 'Aluno')] });
  if (!aluno) throw new HttpError(404, 'O aluno não está mais nesta turma.');
  const { item, resultados } = await mudarDoAluno(aluno, [{ id: s.id, conta: s.conta, antes, novo, pendentes: b.pendentes === true, feito: 'Assinatura mudada' }]);
  return { itens: [item], resultados };
}

// Exclui os repetidos pedidos de um aluno. Lê de novo antes: excluir um cliente no ASAAS leva junto as assinaturas e as cobranças pendentes ou
// vencidas dele, então aqui as cobranças são todas, não só as recentes. O cadastro do app que usava o excluído passa para o que fica.
async function excluirDoAluno(aluno, pedidos) {
  const resultados = {};
  const todos = (texto, L = pedidos) => L.forEach((c) => { resultados[c.id] = { ok: false, texto }; });
  const cpf = aluno.cifrado ? cpfValido(decifrar(aluno.cifrado, aluno.id)) : null;
  if (!cpf) { todos('Aluno sem CPF no cadastro. Não excluí.'); return resultados; }
  const reg = aluno.registro;
  if (reg?.status === 'criando') { todos('Há uma assinatura esperando o ASAAS confirmar. Confira de novo antes.'); return resultados; }
  await Promise.all(['A', 'B'].map(async (conta) => {
    const meus = pedidos.filter((c) => c.conta === conta);
    if (!meus.length) return;
    try {
      const clientes = (await direta.clientes(conta, cpf)).filter((c) => soDigitos(c.cpfCnpj) === cpf);
      if (clientes.length > MAX_CLIENTES) throw new HttpError(400, `Este CPF tem ${clientes.length} clientes. Resolva no painel do ASAAS.`);
      const usados = new Set((await Promise.all(clientes.map(async ({ id }) => {
        const [assinaturas, p] = await Promise.all([direta.assinaturas(conta, id), pagina(`/payments?customer=${encodeURIComponent(id)}&limit=100`, conta)]);
        // Mais de uma página de cobranças: não dá para garantir que nenhuma está pendente.
        return p.mais || emUso({ assinaturas, cobrancas: p.itens }) || (conta === 'A' && reg?.status === 'criada' && reg.cliente === id) ? id : null;
      }))).filter(Boolean));
      const { ficam, sobram } = separar(clientes, (id) => usados.has(id));
      await Promise.all(meus.map(async ({ id }) => {
        if (!clientes.some((c) => c.id === id)) { resultados[id] = { ok: false, texto: 'Não achei este cadastro no ASAAS com o CPF do aluno.' }; return; }
        if (!sobram.some((c) => c.id === id)) { resultados[id] = { ok: false, texto: 'Tem assinatura ou cobrança pendente, ou é o único que fica. Não excluí.' }; return; }
        try {
          await db.rpc('asaas_cliente_trocar', { conta, de: id, para: ficam[0].id });
          const r = await chamarAsaas(PREFIXO[conta], 'DELETE', `/customers/${encodeURIComponent(id)}`, null, ESPERA_MUDAR_MS);
          resultados[id] = r?.deleted === true ? { ok: true, texto: 'Excluído.' } : { ok: false, texto: 'O ASAAS não confirmou. Confira de novo.' };
        } catch (e) {
          if (!(e instanceof HttpError)) console.error('[assinaturas] excluir', e?.message || e);
          resultados[id] = { ok: false, texto: e instanceof HttpError ? e.message : 'Não deu para excluir. Tente de novo.', ...(e?.bloqueio ? { bloqueado: true } : {}) };
        }
      }));
    } catch (e) {
      if (!(e instanceof HttpError)) console.error('[assinaturas] excluir', e?.message || e);
      todos(e instanceof HttpError ? e.message : 'Não deu para conferir. Não excluí.', meus);
      if (e?.bloqueio) meus.forEach((c) => { resultados[c.id].bloqueado = true; });
    }
  }));
  return resultados;
}
async function acaoExcluir(b, turmaId) {
  const itens = Array.isArray(b.itens) ? b.itens : [];
  if (!itens.length || itens.length > MAX_GERAR) throw new HttpError(400, `Envie de 1 a ${MAX_GERAR} alunos por vez.`);
  const pedidos = new Map(itens.map((x) => {
    const L = Array.isArray(x?.clientes) ? x.clientes : [];
    if (!L.length || L.length > MAX_CLIENTES * 2 || L.some((c) => !/^cus_\w{1,60}$/.test(String(c?.id || '')) || !['A', 'B'].includes(c.conta))) throw new HttpError(400, 'Cadastro inválido.');
    return [validarId(x.id, 'Aluno'), L];
  }));
  const alunos = await db.rpc('assinaturas_alunos', { turmaId, ids: [...pedidos.keys()] });
  return { resultados: Object.assign({}, ...await Promise.all(alunos.map((a) => excluirDoAluno(a, pedidos.get(a.id))))) };
}

// O que o modelo guarda: tudo menos o vencimento (uma data antiga voltaria sem ninguém notar).
function dadosModelo(b) {
  const valor = valorDaBusca(String(b.valor ?? '').trim());
  if (!valor || valor > 100000) throw new HttpError(400, 'Valor inválido. Ex.: 110 ou 110,50.');
  const descricao = String(b.descricao || '').replace(/\s+/g, ' ').trim();
  if (!descricao || descricao.length > 200) throw new HttpError(400, 'Escreva a descrição (até 200 letras).');
  // Em branco, não vai para o ASAAS.
  const taxas = {};
  if (b.juros != null) taxas.juros = porcento(b.juros, 'Juros');
  const multa = multaFixa(b);
  if (multa > valor) throw new HttpError(400, 'A multa é maior que o valor da assinatura.');
  if (multa !== undefined) taxas.multaFixa = multa;
  if (b.semFim === true) return { valor, descricao, parcelas: null, ...taxas };
  const parcelas = Number(b.parcelas);
  if (!Number.isInteger(parcelas) || parcelas < 1 || parcelas > MAX_PARCELAS) throw new HttpError(400, `Informe quantas parcelas (1 a ${MAX_PARCELAS}) ou marque Sem fim.`);
  return { valor, descricao, parcelas, ...taxas };
}
function dadosAssinatura(b) {
  const d = dadosModelo(b);
  const vencimento = validarData(b.vencimento);
  if (vencimento < hojeBR()) throw new HttpError(400, 'O primeiro vencimento já passou.');
  return { ...d, vencimento };
}

function exigirChave() {
  if (!varAsaas(CONTA, 'API_KEY')) throw new HttpError(400, 'Configure ASAAS_COMPRAS_API_KEY na Vercel.');
}

export async function respostaAssinaturas(eu, query) {
  if (!pode(eu, 'asaas:ver')) throw new HttpError(403, 'Seu perfil não tem a aba Financeiro.');
  if (query.turma) {
    const alunos = await db.rpc('assinaturas_alunos', { turmaId: validarId(query.turma, 'Turma') });
    return { alunos: alunos.map(({ id, nome }) => ({ id, nome })) };
  }
  const url = varAsaas(CONTA, 'API_URL');
  const [turmas, { modelo }] = await Promise.all([db.rpc('assinaturas_turmas'), db.rpc('assinaturas_config')]);
  return { ambiente: url && !/sandbox/i.test(url) ? 'Produção' : 'Sandbox (testes)', configurada: !!varAsaas(CONTA, 'API_KEY'), mensalidade: temMensalidade(), modelo, turmas };
}

export async function acaoAssinaturas(eu, b) {
  if (!pode(eu, 'asaas:ver')) throw new HttpError(403, 'Seu perfil não tem a aba Financeiro.');
  if (!['conferir', 'gerar', 'modelo', 'juros', 'editar', 'excluir'].includes(b.op)) throw new HttpError(400, 'Ação inválida.');
  if (b.op !== 'conferir' && !pode(eu, 'asaas:editar')) throw new HttpError(403, 'Seu perfil só pode olhar as assinaturas.');
  if (b.op === 'modelo') return { modelo: await db.rpc('assinaturas_modelo_salvar', { modelo: dadosModelo(b) }) };
  exigirChave();
  const turmaId = validarId(b.turma, 'Turma');
  if (b.op === 'juros') return acaoJuros(b, turmaId);
  if (b.op === 'editar') return acaoEditar(b, turmaId);
  if (b.op === 'excluir') return acaoExcluir(b, turmaId);
  const pedidos = b.op === 'gerar' ? b.itens : Array.isArray(b.ids) ? b.ids.map((id) => ({ id })) : null;
  const deUmaVez = b.op === 'conferir' && b.deUmaVez === true;
  const max = b.op === 'gerar' ? MAX_GERAR : deUmaVez ? MAX_TURMA : MAX_CONFERIR;
  if (!Array.isArray(pedidos) || !pedidos.length || pedidos.length > max) throw new HttpError(400, `Envie de 1 a ${max} alunos por vez.`);
  const vistasDe = new Map(pedidos.map((x) => [validarId(x?.id, 'Aluno'), Array.isArray(x.vistas) ? x.vistas : []]));
  const d = b.op === 'gerar' ? dadosAssinatura(b) : null;
  const [alunos, { valorMensalidade }] = await Promise.all([db.rpc('assinaturas_alunos', { turmaId, ids: [...vistasDe.keys()] }), db.rpc('assinaturas_config')]);
  const fonte = deUmaVez ? await fonteTurma(alunos.length) : direta;
  if (!fonte) return { grande: true };
  const lidos = { A: [], B: [] };
  const itens = await Promise.all(alunos.map((a) => (d ? gerarUma(a, vistasDe.get(a.id), d, eu, valorMensalidade).catch((e) => {
    // Falha depois da reserva: pode ter sido criada; quem diz é a próxima conferência.
    console.error('[assinaturas] gerar', e?.message || e);
    return { id: a.id, nome: a.nome, situacao: 'conferindo', detalhe: ESPERANDO, clientes: [], clientesB: [], parecidos: [], assinaturas: [], mensalidade: [], cobrancas: [], pode: false };
  }) : situar(a, { valorMensalidade, lidos, fonte }))));
  // Para as outras buscas do Financeiro. Quem decide se gera é sempre a leitura do ASAAS na hora, nunca o que está guardado.
  await Promise.all(['A', 'B'].map((conta) => guardarClientes(conta, lidos[conta])))
    .catch((e) => console.error('[assinaturas] guardar clientes', e?.message || e));
  return { itens };
}
