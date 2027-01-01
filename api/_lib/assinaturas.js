// Assinaturas (sub-aba do Financeiro): cria no ASAAS, na conta Compras, a assinatura mensal por Pix dos alunos de uma turma.
//   GET  ?lista=assinaturas                → { ambiente, configurada, mensalidade, modelo, turmas: [{ id, nome, total }] }  (mensalidade: a conta B tem chave)
//   GET  ?lista=assinaturas&turma=<id>     → { alunos: [{ id, nome }] } (só o banco)
//   POST { acao: 'assinaturas', op: 'conferir', turma, ids } → { itens } (ver situar)
//   POST { acao: 'assinaturas', op: 'gerar', turma, itens: [{ id, vistas? }], valor, vencimento, descricao, parcelas | semFim, juros?, multaFixa? }  (ASAAS → Editar)
//   POST { acao: 'assinaturas', op: 'modelo', valor, descricao, parcelas | semFim, juros?, multaFixa? } → { modelo }  (ASAAS → Editar): o que o formulário já traz preenchido
//   POST { acao: 'assinaturas', op: 'juros', turma, juros?, multaFixa?, pendentes, itens: [{ id, assinaturas: [{ id, conta, antes, antesMulta }] }] } → { itens, resultados: { sub: { ok, texto, parar? } } }
//        (ASAAS → Editar): muda só os juros (% ao mês) e a multa (valor fixo, em R$) das assinaturas ativas, nas duas contas (o que não vier fica como está); pendentes: também as cobranças já geradas
// A tela pede poucos alunos por vez (a função tem 15 s).
//
// O ASAAS não recusa assinatura repetida: quem impede é o app. Antes de criar, confere no ASAAS todos os clientes com o CPF
// da pessoa, nas duas contas (na Mensalidade, só lê, fora os juros e a multa); reserva a linha no banco (uma em aberto por aluno e por CPF) e manda a referência 'assin:<id da reserva>'.
// Sem resposta do ASAAS, a reserva continua presa até uma conferência achar (ou não) a assinatura por essa referência.
import { HttpError, validarId, validarData, hojeBR } from './http.js';
import { db } from './db.js';
import { PREFIXO, varAsaas } from './asaasEnv.js';
import { chamarAsaas, guardarClientes, mesmoNome, valorDaBusca } from './asaas.js';
import { pode } from '../../shared/permissoes.js';
import { cpfValido } from '../../shared/perfil.js';
import { soDigitos, NOME_CONTA } from '../../shared/formato.js';
import { decifrar, hashCpf } from './cpf.js';

const CONTA = PREFIXO.A;
const MAX_CONFERIR = 5;
const MAX_GERAR = 3;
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
const enxuta = (s) => ({ id: s.id, valor: Number(s.value) || 0, descricao: String(s.description || ''), proximo: s.nextDueDate || '', status: s.status || '', ciclo: s.cycle || '', juros: Number(s.interest?.value) || 0, multa: Number(s.fine?.value) || 0, multaTipo: s.fine?.type || '' });
// A documentação não diz que a resposta traz o tipo da multa: logo depois de mandar em R$, vale o que foi mandado.
const comMulta = (s, multa) => (multa === undefined || s.fine?.type ? s : { ...s, fine: { ...s.fine, type: 'FIXED' } });
// Resposta 200 sem a lista não pode passar por "não tem nada".
async function lista(caminho, conta = 'A') {
  try {
    const r = await chamarAsaas(PREFIXO[conta], 'GET', caminho, null, ESPERA_LEITURA_MS);
    if (!Array.isArray(r?.data)) throw new HttpError(502, 'O ASAAS respondeu de um jeito inesperado. Tente de novo em instantes.');
    return r.data.filter((x) => !x.deleted);
  } catch (e) {
    if (conta === 'B' && e instanceof HttpError) throw new HttpError(e.status, 'Conta Mensalidade: ' + e.message);
    throw e;
  }
}

const temMensalidade = () => !!varAsaas(PREFIXO.B, 'API_KEY');
const viva = (s) => s.status !== 'EXPIRED';
const ABERTA = ['PENDING', 'OVERDUE', 'AWAITING_RISK_ANALYSIS'];
const PAGA = ['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH'];
const aberta = (c) => ABERTA.includes(c.status);
// Cobrança que o app criou (Compras, doação, Oráculo...): a referência é o id da reserva. Não é mensalidade.
const doApp = (c) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(c.externalReference || '');
const desde = () => new Date(Date.parse(hojeBR()) - DIAS_COBRANCAS * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

// Os clientes com o CPF numa conta, cada um com as assinaturas e as cobranças que vencem (ou venceram) de DIAS_COBRANCAS para cá.
// outro: cliente a ler também (o da assinatura que o app criou, se o CPF mudou no ASAAS). O ASAAS pode ignorar o filtro e
// devolver clientes quaisquer: o CPF tem de ser o dela.
async function lerConta(conta, cpf, lidos, outro = null) {
  const clientes = cpf ? (await lista(`/customers?cpfCnpj=${cpf}&limit=100`, conta)).filter((c) => soDigitos(c.cpfCnpj) === cpf) : [];
  lidos?.[conta].push(...clientes);
  if (clientes.length > MAX_CLIENTES) throw new HttpError(400, `Este CPF tem ${clientes.length} clientes na conta ${NOME_CONTA[conta]} do ASAAS. Resolva no painel do ASAAS.`);
  const ids = [...new Set([...clientes.map((c) => c.id), ...(outro ? [outro] : [])])];
  const partes = await Promise.all(ids.map(async (id) => {
    const de = `customer=${encodeURIComponent(id)}&limit=100`;
    const [assinaturas, cobrancas] = await Promise.all([lista(`/subscriptions?${de}`, conta), lista(`/payments?${de}&${encodeURIComponent('dueDate[ge]')}=${desde()}`, conta)]);
    return { id, assinaturas, cobrancas };
  }));
  const parteDe = new Map(partes.map((x) => [x.id, x]));
  return {
    assinaturas: partes.flatMap((x) => x.assinaturas),
    cobrancas: partes.flatMap((x) => x.cobrancas).filter((c) => !doApp(c)),
    clientes: clientes.map((c) => ({ ...fichaTela(conta, c), assinaturas: parteDe.get(c.id).assinaturas.filter(viva).length, cobrancas: parteDe.get(c.id).cobrancas.filter(aberta).length })),
  };
}
const fichaTela = (conta, c) => ({ id: c.id, conta, nome: String(c.name || ''), email: String(c.email || ''), criado: String(c.dateCreated || '') });

// Clientes com o nome do aluno e sem o CPF dele: podem ser dele (CPF errado ou em branco no ASAAS) ou de outra pessoa.
// É só um aviso: null = não deu para procurar.
async function procurarPeloNome(nome, cpf) {
  try {
    const contas = temMensalidade() ? ['A', 'B'] : ['A'];
    const achados = await Promise.all(contas.map(async (conta) => (await lista(`/customers?name=${encodeURIComponent(nome)}&limit=50`, conta))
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
// lidos: recebe os clientes que o ASAAS devolveu (a conferência os guarda).
async function situar(aluno, { valorMensalidade = 0, lidos = null } = {}) {
  const base = { id: aluno.id, nome: aluno.nome, detalhe: '', clientes: [], clientesB: [], parecidos: [], assinaturas: [], mensalidade: [], cobrancas: [], pode: false };
  try {
    let reg = aluno.registro;
    // A linha em aberto pode ser de outro cadastro com o mesmo CPF.
    const deOutro = reg?.outro ? `Feita no cadastro de ${reg.outro}, com o mesmo CPF.` : '';
    if (reg?.status === 'criando') {
      const achada = (await lista(`/subscriptions?externalReference=${encodeURIComponent(refAssinatura(reg.id))}&limit=10`))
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
      lerConta('A', cpf, lidos, minha?.cliente),
      temMensalidade() ? lerConta('B', cpf, lidos) : nada,
      lidos ? procurarPeloNome(aluno.nome, cpf) : [],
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
    return { ...base, situacao: 'falha', detalhe: e instanceof HttpError ? e.message : 'Não deu para conferir. Tente de novo.' };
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
// O que não pode mudar junto com os juros e a multa; o que não foi pedido deles também conta (a documentação não garante que o campo não enviado fica como estava).
const restoDa = (s, { juros, multa }) => JSON.stringify([Number(s.value), s.nextDueDate, s.description || '', s.cycle, s.billingType, s.status, s.endDate || '', s.maxPayments ?? null, juros === undefined && enxuta(s).juros, multa === undefined && [enxuta(s).multa, enxuta(s).multaTipo], Number(s.discount?.value) || 0]);
async function mudarJuros({ conta, id, antes, antesMulta }, d) {
  const { juros, multa, pendentes } = d;
  const vale = (s, j, m) => (juros === undefined || enxuta(s).juros === j) && (multa === undefined || enxuta(s).multa === m);
  const oQue = juros === undefined ? 'Multa mudada' : multa === undefined ? 'Juros mudados' : 'Juros e multa mudados';
  const caminho = `/subscriptions/${encodeURIComponent(id)}`;
  try {
    const atual = await chamarAsaas(PREFIXO[conta], 'GET', caminho, null, ESPERA_LEITURA_MS);
    if (atual?.id !== id || atual.deleted || atual.status !== 'ACTIVE') return { ok: false, texto: 'Não está mais ativa no ASAAS. Não mudei.' };
    if (!vale(atual, antes, antesMulta)) return { ok: false, texto: 'Os juros ou a multa mudaram depois que a tela foi aberta. Confira de novo.' };
    if (multa > enxuta(atual).valor) return { ok: false, texto: 'A multa é maior que o valor da assinatura. Não mudei.' };
    let r;
    try {
      r = await chamarAsaas(PREFIXO[conta], 'PUT', caminho, { ...(juros === undefined ? {} : { interest: { value: juros } }), ...(multa === undefined ? {} : { fine: { value: multa, type: 'FIXED' } }), ...(pendentes ? { updatePendingPayments: true } : {}) }, ESPERA_MUDAR_MS);
    } catch (e) {
      if (e instanceof HttpError && e.status === 400 && e.asaas !== 408) throw e;
      return { ok: false, texto: 'O ASAAS não confirmou. Confira de novo para ver como ficou.' };
    }
    if (r?.id !== id || !vale(r, juros, multa) || (multa && r.fine?.type === 'PERCENTAGE')) return { ok: false, texto: 'O ASAAS não confirmou. Confira de novo para ver como ficou.' };
    if (restoDa(r, d) !== restoDa(atual, d)) return { ok: false, parar: true, texto: 'Mudou, mas outra parte da assinatura também. Confira no painel do ASAAS.', nova: enxuta(comMulta(r, multa)) };
    return { ok: true, texto: oQue + (pendentes ? ', também nas cobranças já geradas.' : '.'), nova: enxuta(comMulta(r, multa)) };
  } catch (e) {
    if (!(e instanceof HttpError)) console.error('[assinaturas] juros', e?.message || e);
    return { ok: false, texto: e instanceof HttpError ? e.message : 'Não deu para mudar. Tente de novo.' };
  }
}
// A assinatura tem de ser do aluno: vale a que a conferência acha pelo CPF, nunca só o id que a tela mandou.
async function jurosDoAluno(aluno, pedidas, d) {
  const s = await situar(aluno);
  const resultados = {};
  await Promise.all(pedidas.map(async (pedida) => {
    const { id, conta } = pedida;
    const L = conta === 'B' ? s.mensalidade : s.assinaturas, i = L.findIndex((x) => x.id === id);
    if (i < 0) { resultados[id] = { ok: false, texto: s.situacao === 'falha' ? s.detalhe : 'Não achei esta assinatura no ASAAS. Não mudei.' }; return; }
    const { nova, ...r } = await mudarJuros(pedida, d);
    if (nova) L[i] = nova;
    resultados[id] = r;
  }));
  return { item: s, resultados };
}
async function acaoJuros(b, turmaId) {
  const d = { juros: b.juros == null ? undefined : porcento(b.juros, 'Juros'), multa: multaFixa(b), pendentes: b.pendentes === true };
  if (d.juros === undefined && d.multa === undefined) throw new HttpError(400, 'Informe os juros ou a multa.');
  const itens = Array.isArray(b.itens) ? b.itens : [];
  if (!itens.length || itens.length > MAX_GERAR) throw new HttpError(400, `Envie de 1 a ${MAX_GERAR} alunos por vez.`);
  const pedidas = new Map(itens.map((x) => {
    const L = Array.isArray(x?.assinaturas) ? x.assinaturas : [];
    if (!L.length || L.length > MAX_SUBS || L.some((s) => typeof s?.id !== 'string' || !['A', 'B'].includes(s.conta) || (d.juros !== undefined && typeof s.antes !== 'number') || (d.multa !== undefined && typeof s.antesMulta !== 'number'))) throw new HttpError(400, 'Assinatura inválida.');
    return [validarId(x.id, 'Aluno'), L];
  }));
  const alunos = await db.rpc('assinaturas_alunos', { turmaId, ids: [...pedidas.keys()] });
  const feitos = await Promise.all(alunos.map((a) => jurosDoAluno(a, pedidas.get(a.id), d)));
  return { itens: feitos.map((x) => x.item), resultados: Object.assign({}, ...feitos.map((x) => x.resultados)) };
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
  if (!['conferir', 'gerar', 'modelo', 'juros'].includes(b.op)) throw new HttpError(400, 'Ação inválida.');
  if (b.op !== 'conferir' && !pode(eu, 'asaas:editar')) throw new HttpError(403, 'Seu perfil só pode olhar as assinaturas.');
  if (b.op === 'modelo') return { modelo: await db.rpc('assinaturas_modelo_salvar', { modelo: dadosModelo(b) }) };
  exigirChave();
  const turmaId = validarId(b.turma, 'Turma');
  if (b.op === 'juros') return acaoJuros(b, turmaId);
  const pedidos = b.op === 'gerar' ? b.itens : Array.isArray(b.ids) ? b.ids.map((id) => ({ id })) : null;
  const max = b.op === 'gerar' ? MAX_GERAR : MAX_CONFERIR;
  if (!Array.isArray(pedidos) || !pedidos.length || pedidos.length > max) throw new HttpError(400, `Envie de 1 a ${max} alunos por vez.`);
  const vistasDe = new Map(pedidos.map((x) => [validarId(x?.id, 'Aluno'), Array.isArray(x.vistas) ? x.vistas : []]));
  const d = b.op === 'gerar' ? dadosAssinatura(b) : null;
  const [alunos, { valorMensalidade }] = await Promise.all([db.rpc('assinaturas_alunos', { turmaId, ids: [...vistasDe.keys()] }), db.rpc('assinaturas_config')]);
  const lidos = { A: [], B: [] };
  const itens = await Promise.all(alunos.map((a) => (d ? gerarUma(a, vistasDe.get(a.id), d, eu, valorMensalidade).catch((e) => {
    // Falha depois da reserva: pode ter sido criada; quem diz é a próxima conferência.
    console.error('[assinaturas] gerar', e?.message || e);
    return { id: a.id, nome: a.nome, situacao: 'conferindo', detalhe: ESPERANDO, clientes: [], clientesB: [], parecidos: [], assinaturas: [], mensalidade: [], cobrancas: [], pode: false };
  }) : situar(a, { valorMensalidade, lidos }))));
  // Para as outras buscas do Financeiro. Quem decide se gera é sempre a leitura do ASAAS na hora, nunca o que está guardado.
  await Promise.all(['A', 'B'].map((conta) => guardarClientes(conta, lidos[conta])))
    .catch((e) => console.error('[assinaturas] guardar clientes', e?.message || e));
  return { itens };
}
