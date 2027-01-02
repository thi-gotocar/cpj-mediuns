// Assinaturas (sub-aba do Financeiro): cria no ASAAS, na conta Compras, a assinatura mensal por Pix dos alunos de uma turma.
//   GET  ?lista=assinaturas                → { ambiente, ambienteB, configurada, mensalidade, modelo, turmas: [{ id, nome, total }] }  (mensalidade: a conta B tem chave)
//   GET  ?lista=assinaturas&turma=<id>     → { alunos: [{ id, nome }] } (só o banco)
//   POST { acao: 'assinaturas', op: 'conferir', turma, ids } → { itens } (ver situar)
//        com deUmaVez: a turma toda num pedido só, lendo as listas inteiras das contas (ver fonteTurma) → { itens, lidoEm } ou { grande: true } (conta grande demais: a tela vai em lotes)
//        as listas lidas valem 10 min na memória da função; deNovo: lê tudo outra vez
//   POST { acao: 'assinaturas', op: 'excluir', turma, itens: [{ id, clientes: [{ id, conta }] }] } → { resultados: { cus: { ok, texto } } }
//        (ASAAS → Editar): exclui no ASAAS os clientes repetidos (mesmo CPF) sem assinatura nem cobrança pendente (ver separar)
//   POST { acao: 'assinaturas', op: 'gerar', turma, itens: [{ id, vistas? }], valor, vencimento, descricao, parcelas | semFim, juros?, multaFixa? }  (ASAAS → Editar)
//   POST { acao: 'assinaturas', op: 'modelo', valor, descricao, parcelas | semFim, juros?, multaFixa? } → { modelo }  (ASAAS → Editar): o que o formulário já traz preenchido
//   POST { acao: 'assinaturas', op: 'juros', turma, juros?, multaFixa?, pendentes, itens: [{ id, assinaturas: [{ id, conta, antes, antesMulta }] }] } → { itens: [], resultados: { sub: { ok, texto, nova?, parar?, bloqueado? } } }
//        (ASAAS → Editar): muda só os juros (% ao mês) e a multa (valor fixo, em R$) das assinaturas ativas, nas duas contas (o que não vier fica como está); pendentes: também as cobranças já geradas
//   POST { acao: 'assinaturas', op: 'editar', turma, id, assinatura: { id, conta }, antes: {…}, novo: { valor?, proximo?, descricao?, juros?, multa? }, pendentes } → { itens: [], resultados }  (ASAAS → Editar): uma assinatura ativa;
//        antes traz o que a tela mostrava nos mesmos campos; a multa é em R$
// turma: 'corrente' (Corrente e Curimba) lê só a conta Mensalidade e aceita só conferir, juros e editar: ali o app não gera nem exclui.
//   GET → { alunos: [{ id, nome, curimba }] } · conferir → itens de situarCorrente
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
// Leitura da turma de uma vez: páginas de 100 no total (todas as listas), quantas juntas em cada conta (10 juntas já deram
// bloqueio), até quando começa página nova (a função tem 15 s) e por quanto tempo a lista lida vale para as outras turmas.
const MAX_PAGINAS = 100;
const PAGINAS_JUNTAS = 3;
const TEMPO_PAGINAS_MS = 8000;
const LISTAS_VALEM_MS = 10 * 60 * 1000;
const LEITURAS_POR_ALUNO = 4;   // por conta; aluno a aluno, cada um custa isto: com mais páginas, não compensa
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

// De onde a conferência lê. falta(conta): o erro, quando as cobranças dela não vieram; idade: há quantos segundos foi lido. direta: uma consulta ao ASAAS por pergunta (gerar, juros e poucos alunos).
const direta = {
  clientes: (conta, cpf) => lista(`/customers?cpfCnpj=${cpf}&limit=100`, conta),
  porNome: (conta, nome) => lista(`/customers?name=${encodeURIComponent(nome)}&limit=50`, conta),
  assinaturas: (conta, id) => lista(`/subscriptions?customer=${encodeURIComponent(id)}&limit=100`, conta),
  cobrancas: (conta, id) => lista(`/payments?customer=${encodeURIComponent(id)}&limit=100&${encodeURIComponent('dueDate[ge]')}=${desde()}`, conta),
  daReserva: (ref) => lista(`/subscriptions?externalReference=${encodeURIComponent(ref)}&limit=10`),
  falta: () => null,
  idade: 0,
};

// As listas inteiras já lidas, só na memória desta função (têm CPF aberto: não vão para o banco). Outra instância não as vê.
// 'conta:caminho' → { em, itens }. O que o app grava no ASAAS muda aqui também; na dúvida, esquece tudo.
const LISTA_CLIENTES = '/customers?limit=100';
const LISTA_ASSINATURAS = '/subscriptions?limit=100';
let guardadas = new Map();
export const esquecerListas = () => { guardadas = new Map(); };
function lembrarAssinatura(conta, s) {
  const L = guardadas.get(`${conta}:${LISTA_ASSINATURAS}`)?.itens;
  L?.set(s.id, { ...L.get(s.id), ...s });
}

// Página que o ASAAS não respondeu (ou respondeu torto) vai mais uma vez; recusa e bloqueio, não.
async function paginaFirme(caminho, conta, ate) {
  try { return await pagina(caminho, conta); } catch (e) {
    if (e?.status !== 502 || Date.now() > ate) throw e;
    return pagina(caminho, conta);
  }
}

// fonteTurma: lê as listas inteiras das contas (clientes, assinaturas e cobranças recentes), de 100 em 100, e responde da memória.
// Aluno a aluno são umas 8 consultas cada, e o ASAAS bloqueia com turma grande. null: páginas demais, ou não deu tempo.
// Sem os clientes ou as assinaturas não há o que mostrar (erro); sem as cobranças, mostra o resto (ver falta).
// semCobrancas: nem lê as cobranças.
async function fonteTurma(alunos, deNovo, { contas = temMensalidade() ? ['A', 'B'] : ['A'], semCobrancas = false } = {}) {
  const inicio = Date.now(), ate = inicio + TEMPO_PAGINAS_MS;
  // Atualizar esquece só as contas que vai ler.
  if (deNovo) guardadas = new Map([...guardadas].filter(([k]) => !contas.includes(k[0])));
  const guarda = guardadas;
  const recentes = `/payments?limit=100&${encodeURIComponent('dueDate[ge]')}=${desde()}`;
  // Cobranças por último: é onde o ASAAS bloqueia. Na Compras só as em aberto contam (o ASAAS aceita um status por consulta); na
  // Mensalidade, as pagas também. O que ficar de fora, gerar e excluir leem na hora.
  const listas = contas.flatMap((conta) => [
    { tipo: 'clientes', caminho: LISTA_CLIENTES },
    { tipo: 'assinaturas', caminho: LISTA_ASSINATURAS },
    ...(semCobrancas ? [] : conta === 'A' ? ['PENDING', 'OVERDUE'].map((st) => ({ tipo: 'cobrancas', caminho: `${recentes}&status=${st}` })) : [{ tipo: 'cobrancas', caminho: recentes }]),
  ].map((l) => {
    const g = guarda.get(`${conta}:${l.caminho}`);
    return { ...l, conta, ...(g && inicio - g.em < LISTAS_VALEM_MS ? g : { em: inicio, itens: null, lendo: new Map() }) };
  }));
  const faltam = listas.filter((l) => !l.itens);

  // Cada conta tem a sua fila. Bloqueio para a fila toda da conta; outra falha, só a lista dela.
  const ler = (paginas) => Promise.all(contas.map(async (conta) => {
    const fila = paginas.filter((p) => p.l.conta === conta);
    await Promise.all(Array.from({ length: PAGINAS_JUNTAS }, async () => {
      for (let p = fila.shift(); p; p = fila.shift()) {
        const { l, offset } = p;
        if (l.erro) continue;
        if (Date.now() > ate) { l.erro = Object.assign(new HttpError(502, 'Não deu tempo de ler tudo no ASAAS. Tente de novo.'), { tempo: true }); continue; }
        try {
          const r = await paginaFirme(l.caminho + (offset ? `&offset=${offset}` : ''), conta, ate);
          // Por id: se a lista andar durante a leitura, o mesmo item pode vir em duas páginas.
          r.itens.forEach((x) => l.lendo.set(x.id, x));
          if (!offset) l.paginas = !r.mais ? 1 : r.total ? Math.ceil(r.total / 100) : Infinity;
        } catch (e) {
          l.erro = e;
          if (e?.bloqueio) fila.splice(0).forEach((x) => { x.l.erro ||= e; });
        }
      }
    }));
  }));
  const essencial = () => faltam.find((l) => l.erro && l.tipo !== 'cobrancas')?.erro;
  const guardar = () => faltam.forEach((l) => {
    if (l.erro) return;
    l.itens = l.lendo;
    guarda.set(`${l.conta}:${l.caminho}`, { em: l.em, itens: l.itens });
  });

  await ler(faltam.map((l) => ({ l, offset: 0 })));
  if (!essencial()) {
    const certas = faltam.filter((l) => !l.erro);
    if (certas.reduce((n, l) => n + l.paginas, 0) > Math.min(MAX_PAGINAS, Math.max(listas.length, alunos * LEITURAS_POR_ALUNO * contas.length))) return null;
    await ler(certas.flatMap((l) => Array.from({ length: l.paginas - 1 }, (_, n) => ({ l, offset: (n + 1) * 100 }))));
    guardar();
  }
  const erro = essencial();
  if (erro?.tempo) return null;
  if (erro) throw erro;

  const indice = (tipo, chaves) => {
    const m = new Map();
    for (const conta of contas) {
      const itens = new Map(listas.filter((l) => l.tipo === tipo && l.conta === conta && l.itens).flatMap((l) => [...l.itens]));
      for (const x of itens.values()) for (const k of chaves(x)) { const c = `${conta}:${k}`; if (m.has(c)) m.get(c).push(x); else m.set(c, [x]); }
    }
    return (conta, k) => m.get(`${conta}:${k}`) || [];
  };
  const porPalavra = indice('clientes', (c) => new Set(palavrasDoNome(c.name)));
  const daReserva = indice('assinaturas', (s) => [s.externalReference || '']);
  const lidoEm = Math.min(...listas.filter((l) => l.itens).map((l) => l.em));
  return {
    clientes: indice('clientes', (c) => [soDigitos(c.cpfCnpj)]),
    // Quem tem alguma palavra do nome; quem chama confere o nome.
    porNome: (conta, nome) => [...new Set(palavrasDoNome(nome).flatMap((w) => porPalavra(conta, w)))],
    assinaturas: indice('assinaturas', (s) => [s.customer]),
    cobrancas: indice('cobrancas', (c) => [c.customer]),
    daReserva: (ref) => daReserva('A', ref),
    falta: (conta) => listas.find((l) => l.conta === conta && l.erro)?.erro || null,
    idade: (inicio - lidoEm) / 1000,
    lidoEm,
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
  // Sem as cobranças, não dá para dizer que algum está sem uso.
  const falta = ids.length ? fonte.falta(conta) : null;
  const { sobram } = separar(clientes, (id) => !!falta || id === outro || emUso(parteDe.get(id)));
  return {
    falta,
    assinaturas: partes.flatMap((x) => x.assinaturas),
    cobrancas: partes.flatMap((x) => x.cobrancas).filter((c) => !doApp(c)),
    clientes: clientes.map((c) => ({ ...fichaTela(conta, c), assinaturas: parteDe.get(c.id).assinaturas.filter(viva).length, cobrancas: falta ? null : parteDe.get(c.id).cobrancas.filter(aberta).length, sobra: sobram.includes(c) })),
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
      if (reg.idade - fonte.idade < ESPERA_LISTA_S) return { ...base, situacao: 'conferindo', detalhe: `${ESPERANDO}${deOutro ? ' ' + deOutro : ''}` };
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
      if (!dela && minha.idade - fonte.idade < ESPERA_LISTA_S) return { ...r, situacao: 'criada', detalhe, assinaturas: [{ id: minha.asaasId, valor: Number(minha.valor), descricao: minha.descricao, proximo: minha.vencimento, status: 'ACTIVE', ciclo: 'MONTHLY' }] };
      await db.rpc('assinatura_resultado', { id: minha.id, status: 'encerrada' });
    }
    const vivas = A.assinaturas.filter(viva);
    if (vivas.length) return { ...r, situacao: 'tem', detalhe: nasDuas, assinaturas: vivas.map(enxuta) };
    if (r.mensalidade.length) return { ...r, situacao: 'mensalidade' };
    if (!cpf) return { ...r, situacao: 'sem_cpf', detalhe: 'Cadastre o CPF em Pessoas → Alunos.' };
    if (!A.clientes.length) return { ...r, situacao: 'sem_cliente', detalhe: 'Nenhum cliente com este CPF na conta Compras do ASAAS.' };
    if (A.clientes.length > 1) return { ...r, situacao: 'varios', detalhe: 'Deixe só um cliente com este CPF no painel do ASAAS e confira de novo.' };
    // Daqui para baixo depende das cobranças.
    const falta = A.falta || B.falta;
    if (falta) return { ...r, situacao: 'falha', detalhe: `Faltou ler as cobranças. ${falta.message}`, ...(falta.bloqueio ? { bloqueado: true } : {}) };
    if (A.assinaturas.length) return { ...r, situacao: 'terminada', assinaturas: A.assinaturas.map(enxuta), pode: true };
    if (r.cobrancas.length) return { ...r, situacao: 'cobranca', pode: true };
    if (reg?.status === 'erro') return { ...r, situacao: 'erro', detalhe: reg.erro, pode: true };
    return { ...r, situacao: 'pronto', pode: true };
  } catch (e) {
    if (!(e instanceof HttpError)) console.error('[assinaturas] conferir', e?.message || e);
    return { ...base, situacao: 'falha', detalhe: e instanceof HttpError ? e.message : 'Não deu para conferir. Tente de novo.', ...(e?.bloqueio ? { bloqueado: true } : {}) };
  }
}

// ---------- Corrente e Curimba, na conta Mensalidade ----------
const CORRENTE = 'corrente';
// Quem está na turma (ou na corrente), no formato de assinaturas_alunos.
async function pessoasDe(turma, ids) {
  if (turma !== CORRENTE) return db.rpc('assinaturas_alunos', { turmaId: turma, ...(ids ? { ids } : {}) });
  const [gente, cpfs] = await Promise.all([db.rpc('pessoas_listar'), ids ? db.rpc('cpf_todos') : []]);
  const cifrado = new Map(cpfs.map((c) => [c.pessoaId, c.cifrado]));
  return gente.filter((p) => !ids || ids.includes(p.id)).map((p) => ({ id: p.id, nome: p.nome, curimba: p.funcao === 'curimba', cifrado: cifrado.get(p.id) || null, registro: null }));
}
// situacao: ativa · suspensa · terminada · sem (tem cliente, sem assinatura) · sem_cliente · sem_cpf · falha. As assinaturas vêm em mensalidade e os
// clientes em clientesB, como em situar. Não lê as cobranças: quem paga por cobrança avulsa também fica em 'sem'.
async function situarCorrente(pessoa, fonte) {
  const base = { id: pessoa.id, nome: pessoa.nome, detalhe: '', clientes: [], clientesB: [], parecidos: [], assinaturas: [], mensalidade: [], cobrancas: [], pode: false };
  try {
    const cpf = pessoa.cifrado ? cpfValido(decifrar(pessoa.cifrado, pessoa.id)) : null;
    if (!cpf) return { ...base, situacao: 'sem_cpf', detalhe: 'Falta o CPF no Perfil: sem ele, não dá para achar a pessoa no ASAAS.' };
    const clientes = (await fonte.clientes('B', cpf)).filter((c) => soDigitos(c.cpfCnpj) === cpf);
    if (!clientes.length) return { ...base, situacao: 'sem_cliente', detalhe: 'Nenhum cliente com este CPF na conta Mensalidade do ASAAS.' };
    if (clientes.length > MAX_CLIENTES) throw new HttpError(400, `Este CPF tem ${clientes.length} clientes na conta Mensalidade do ASAAS. Resolva no painel do ASAAS.`);
    const todas = (await Promise.all(clientes.map((c) => fonte.assinaturas('B', c.id)))).flat();
    const r = { ...base, clientesB: clientes.map((c) => fichaTela('B', c)) };
    const vivas = todas.filter(viva), ativas = vivas.filter((s) => s.status === 'ACTIVE').length;
    if (vivas.length) return { ...r, situacao: ativas ? 'ativa' : 'suspensa', detalhe: ativas > 1 ? `Atenção: tem ${ativas} assinaturas ativas.` : '', mensalidade: vivas.map(enxuta) };
    return { ...r, situacao: todas.length ? 'terminada' : 'sem', mensalidade: todas.map(enxuta) };
  } catch (e) {
    if (!(e instanceof HttpError)) console.error('[assinaturas] corrente', e?.message || e);
    return { ...base, situacao: 'falha', detalhe: e instanceof HttpError ? e.message : 'Não deu para conferir. Tente de novo.', ...(e?.bloqueio ? { bloqueado: true } : {}) };
  }
}
async function conferirCorrente(b) {
  const deUmaVez = b.deUmaVez === true, max = deUmaVez ? MAX_TURMA : MAX_CONFERIR;
  if (!Array.isArray(b.ids) || !b.ids.length || b.ids.length > max) throw new HttpError(400, `Envie de 1 a ${max} pessoas por vez.`);
  const gente = await pessoasDe(CORRENTE, b.ids.map((id) => validarId(id, 'Pessoa')));
  const fonte = deUmaVez ? await fonteTurma(gente.length, b.deNovo === true, { contas: ['B'], semCobrancas: true }) : direta;
  if (!fonte) return { grande: true };
  return { itens: await Promise.all(gente.map((p) => situarCorrente(p, fonte))), ...(deUmaVez ? { lidoEm: fonte.lidoEm } : {}) };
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
      return { ...s, situacao: 'erro', detalhe: e.message, ...(e.bloqueio ? { bloqueado: true } : {}) };
    }
  }
  if (!criada?.id) return { ...s, pode: false, situacao: 'conferindo', detalhe: ESPERANDO };
  lembrarAssinatura('A', comMulta(criada, d.multaFixa));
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
async function mudarAssinatura(aluno, { conta, id, antes, novo, pendentes, feito }) {
  const vale = (s, d) => { const e = enxuta(s); return Object.keys(novo).every((k) => e[k] === d[k]); };
  const caminho = `/subscriptions/${encodeURIComponent(id)}`;
  if (conta === 'B' && !temMensalidade()) return { ok: false, texto: 'A conta Mensalidade não está ligada. Não mudei.' };
  try {
    const atual = await chamarAsaas(PREFIXO[conta], 'GET', caminho, null, ESPERA_LEITURA_MS);
    if (!await ehDoAluno(aluno, conta, atual)) return { ok: false, texto: 'Não achei esta assinatura no ASAAS com o CPF da pessoa. Não mudei.' };
    if (atual.id !== id || atual.deleted || atual.status !== 'ACTIVE') return { ok: false, texto: 'Não está mais ativa no ASAAS. Não mudei.' };
    if (!vale(atual, antes)) return { ok: false, texto: 'A assinatura mudou no ASAAS depois que a tela foi aberta. Confira de novo.' };
    const e = enxuta(atual);
    if ((novo.multa ?? (e.multaTipo === 'FIXED' ? e.multa : 0)) > (novo.valor ?? e.valor)) return { ok: false, texto: 'A multa é maior que o valor da assinatura. Não mudei.' };
    let r;
    try {
      r = await chamarAsaas(PREFIXO[conta], 'PUT', caminho, { ...Object.assign({}, ...Object.entries(novo).map(([k, v]) => PARA_ASAAS[k](v))), ...(pendentes ? { updatePendingPayments: true } : {}) }, ESPERA_MUDAR_MS);
    } catch (x) {
      if (x instanceof HttpError && x.status === 400 && x.asaas !== 408) throw x;
      esquecerListas();
      return { ok: false, texto: 'O ASAAS não confirmou. Confira de novo para ver como ficou.' };
    }
    if (r?.id === id) lembrarAssinatura(conta, comMulta(r, novo.multa)); else esquecerListas();
    if (r?.id !== id || !vale(r, novo) || (novo.multa && r.fine?.type === 'PERCENTAGE')) return { ok: false, texto: 'O ASAAS não confirmou. Confira de novo para ver como ficou.' };
    const nova = enxuta(comMulta(r, novo.multa));
    if (restoDa(r, novo) !== restoDa(atual, novo)) return { ok: false, parar: true, texto: 'Mudou, mas outra parte da assinatura também. Confira no painel do ASAAS.', nova };
    return { ok: true, texto: feito + (pendentes ? ', também nas cobranças já geradas.' : '.'), nova };
  } catch (e) {
    if (!(e instanceof HttpError)) console.error('[assinaturas] mudar', e?.message || e);
    return { ok: false, texto: e instanceof HttpError ? e.message : 'Não deu para mudar. Tente de novo.', ...(e?.bloqueio ? { bloqueado: true } : {}) };
  }
}
// A assinatura tem de ser do aluno, nunca vale só o id que a tela mandou: é a que o app criou para ele (ou está no mesmo cliente), ou o
// dono dela no ASAAS tem o CPF dele.
async function ehDoAluno(aluno, conta, s) {
  if (!s?.customer) return false;
  const reg = aluno.registro;
  if (conta === 'A' && reg?.status === 'criada' && reg.cliente === s.customer) return true;
  const cpf = aluno.cifrado ? cpfValido(decifrar(aluno.cifrado, aluno.id)) : null;
  if (!cpf) return false;
  const c = await chamarAsaas(PREFIXO[conta], 'GET', `/customers/${encodeURIComponent(s.customer)}`, null, ESPERA_LEITURA_MS);
  return c?.id === s.customer && !c.deleted && soDigitos(c.cpfCnpj) === cpf;
}
// → { sub: { ok, texto, nova? } }; nova: como a assinatura ficou (a tela troca só ela).
async function mudarDoAluno(aluno, pedidas) {
  return Object.fromEntries(await Promise.all(pedidas.map(async (p) => [p.id, await mudarAssinatura(aluno, p)])));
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
  const alunos = await pessoasDe(turmaId, [...pedidas.keys()]);
  const feitos = await Promise.all(alunos.map((a) => mudarDoAluno(a, pedidas.get(a.id))));
  return { itens: [], resultados: Object.assign({}, ...feitos) };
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
  const [aluno] = await pessoasDe(turmaId, [validarId(b.id, 'Aluno')]);
  if (!aluno) throw new HttpError(404, 'A pessoa não está mais nesta lista.');
  const resultados = await mudarDoAluno(aluno, [{ id: s.id, conta: s.conta, antes, novo, pendentes: b.pendentes === true, feito: 'Assinatura mudada' }]);
  return { itens: [], resultados };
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
          if (r?.deleted === true) guardadas.get(`${conta}:${LISTA_CLIENTES}`)?.itens.delete(id); else esquecerListas();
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
    const alunos = await pessoasDe(query.turma === CORRENTE ? CORRENTE : validarId(query.turma, 'Turma'));
    return { alunos: alunos.map(({ id, nome, curimba }) => ({ id, nome, ...(curimba ? { curimba } : {}) })) };
  }
  const ambiente = (prefixo) => { const url = varAsaas(prefixo, 'API_URL'); return url && !/sandbox/i.test(url) ? 'Produção' : 'Sandbox (testes)'; };
  const [turmas, { modelo }] = await Promise.all([db.rpc('assinaturas_turmas'), db.rpc('assinaturas_config')]);
  return { ambiente: ambiente(CONTA), ambienteB: ambiente(PREFIXO.B), configurada: !!varAsaas(CONTA, 'API_KEY'), mensalidade: temMensalidade(), modelo, turmas };
}

export async function acaoAssinaturas(eu, b) {
  if (!pode(eu, 'asaas:ver')) throw new HttpError(403, 'Seu perfil não tem a aba Financeiro.');
  if (!['conferir', 'gerar', 'modelo', 'juros', 'editar', 'excluir'].includes(b.op)) throw new HttpError(400, 'Ação inválida.');
  if (b.op !== 'conferir' && !pode(eu, 'asaas:editar')) throw new HttpError(403, 'Seu perfil só pode olhar as assinaturas.');
  if (b.op === 'modelo') return { modelo: await db.rpc('assinaturas_modelo_salvar', { modelo: dadosModelo(b) }) };
  if (b.turma === CORRENTE) {
    if (!temMensalidade()) throw new HttpError(400, 'Configure ASAAS_MENSALIDADE_API_KEY na Vercel.');
    if (b.op === 'conferir') return conferirCorrente(b);
    const daMensalidade = b.op === 'juros' ? (Array.isArray(b.itens) ? b.itens : []).every((x) => (Array.isArray(x?.assinaturas) ? x.assinaturas : []).every((s) => s?.conta === 'B')) : b.assinatura?.conta === 'B';
    if (!['juros', 'editar'].includes(b.op) || !daMensalidade) throw new HttpError(400, 'Na corrente, o app só confere, edita e muda os juros das assinaturas da conta Mensalidade.');
    return b.op === 'juros' ? acaoJuros(b, CORRENTE) : acaoEditar(b, CORRENTE);
  }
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
  const fonte = deUmaVez ? await fonteTurma(alunos.length, b.deNovo === true) : direta;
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
  return { itens, ...(deUmaVez ? { lidoEm: fonte.lidoEm } : {}) };
}
