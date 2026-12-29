// Oferendas: itens pedidos e quem vai doar o quê.
//   GET  /api/oferendas   { oferendas: [...], eu: { chave, nome }, anterioresTotal? }  sem as encerradas de antes de hoje;
//                         ?anteriores=1 traz todas (o admin abriu "Oferendas anteriores"; nas gravações, anteriores: true)
//   POST /api/oferendas   { acao, ... }
//        todos:  doar { itemId, quantidade }  (0 = desiste)
//        root:   abaSalvar { id?, nome } · abaVisivel { id, visivel } · abaExcluir { id }  (sub-abas) · eventosVisivel { visivel } → { visivel }  (a aba Eventos inteira)
//        admin:  salvar { id?, titulo, data, responsavelId, abaId?, porMedium? (só ao criar) } · excluir { id }
//                abaDetalhes { id, detalhes }  (texto da sub-aba, até 10 linhas)
//                medium { oferendaId, pessoaId, pagamento?: 'pago'|'nao_pago', entrega?: 'pendente'|'entregue' } · excluirMedium { oferendaId, pessoaId } · incluirMedium { oferendaId, pessoaId } · atualizarMediuns { id, grupos? } · resumo { id, noResumo }  (oferenda com uma linha por médium)
//                item { id?, oferendaId, nome, quantidade, entrega: 'AAAA-MM-DD' | '' (no dia do evento), todos? (oferenda por pessoa) }
//                excluirItem { id } · entregue { id, entregue } · itemTodos { id, todos }  (item de todos da lista, só na oferenda por pessoa)
//                status { id, status: 'rascunho' | 'aguardando' | 'publicado' | 'encerrado' }
// Aba Compras: GET ?lista=guias e POST { acao: 'guias', op, ... } (veja api/_lib/guias.js).
//              GET ?lista=doacoes e POST { acao: 'guias', op: 'doar' } — a doação do bloco da fila na Geral, para qualquer logado.
//              GET ?lista=guiaFoto&id=<item>&v=<versão> — a foto do item (JPEG, sem sessão, com cache longo).
//              GET ?lista=pedidos — sub-aba Pedidos (só quem administra as Compras); o andamento muda em POST { acao: 'guias', op: 'andamento' }.
// PDFs à venda (veja api/_lib/ebook.js): GET ?lista=ebook e ?lista=ebookAdmin (root); POST { acao: 'ebook', op, ... } (baixar devolve o PDF).
// Festa de Iemanjá (veja api/_lib/festaIemanja.js): GET ?lista=festaIemanja.
// Sub-aba Eventos (veja api/_lib/convites.js): GET ?lista=convites e POST { acao: 'convites', op, ... }.
// Oráculo (veja api/_lib/oraculo.js): GET ?lista=oraculo e POST { acao: 'oraculo', op, ... }; qualquer pessoa logada.
//          GET ?lista=oraculo-ics&chave=… — a agenda para o calendário do celular, sem sessão (a chave do link é a senha).
// ASAAS (veja api/_lib/asaas.js): webhook sem sessão, com token, em POST ?webhook=asaas; aba ASAAS (root e quem tem a aba no perfil) em GET ?lista=asaas e POST { acao: 'asaas', op, ... }.
// WhatsApp (veja api/_lib/whatsapp.js e avisosCobranca.js): os webhooks do ASAAS também mandam os avisos de cobrança;
//          GET/POST ?webhook=meta[&casa=] (sem sessão: verify token e assinatura da Meta); GET ?cron=diario | lembretes | oraculo (crons da Vercel, CRON_SECRET).
// Quem não administra as oferendas vê as publicadas (e doa nelas) e as bloqueadas (sem os itens).
// O grupo Oferenda (oferendas:ver) vê o mesmo, mas não doa: o admin é quem atribui.
//                doarPor { itemId, pessoaId | chave, quantidade }  — doação de outra pessoa (0 = exclui)
import { rota, corpo, validarId, validarData, HttpError, respostaDeErro } from '../_lib/http.js';
import { exigir, exigirComLeitura } from '../_lib/sessao.js';
import { db } from '../_lib/db.js';
import { pode, rotaDesligada } from '../../shared/permissoes.js';
import { chavePessoa } from '../../shared/ervas.js';
import { PAGAMENTO_KEYS, ENTREGA_KEYS, grupoOferendaValido, abasOcultas, temAbaPublica, limparDetalhes, detalhesOk, DETALHES_LINHAS, unidadeValida, quantidadeValida, aceitaFracao } from '../../shared/oferendas.js';
import { respostaIemanja, acaoIemanja } from '../_lib/iemanja.js';
import { respostaGuias, acaoGuias, fotoGuia, respostaPedidos, respostaDoacoes } from '../_lib/guias.js';
import { webhookAsaas, avisarConvite, respostaAsaas, acaoAsaas, buscaAsaas, convitePagos, pessoasAsaas, webhooksAsaas, linksAsaas } from '../_lib/asaas.js';
import { respostaAssinaturas, acaoAssinaturas } from '../_lib/assinaturas.js';
import { respostaAvisosAsaas, acaoAvisosAsaas } from '../_lib/avisosAsaas.js';
import { festaIemanja, acaoFesta, acaoFestaGeral, acaoFestaDinheiro } from '../_lib/festaIemanja.js';
import { respostaOraculo, acaoOraculo, avisarPagos, agendaIcs } from '../_lib/oraculo.js';
import { respostaConvites, acaoConvites } from '../_lib/convites.js';
import { respostaEbook, respostaEbookAdmin, acaoEbook } from '../_lib/ebook.js';
import { galeria } from '../_lib/galeria.js';
import { amaciVou } from '../_lib/amaciVou.js';
import { avisarAmaciPago } from '../_lib/amaciExtra.js';
import { cronOraculo } from '../_lib/oraculoWhats.js';
import { webhookMeta } from '../_lib/whatsapp.js';
import { avisoDoWebhook, cronLembretes, cronSemanal } from '../_lib/avisosCobranca.js';

const STATUS = ['rascunho', 'aguardando', 'publicado', 'encerrado'];
// abas: as sub-abas, quando já vieram junto (a leitura da aba busca as duas em paralelo).
async function resposta(oferendas, eu, abasProntas = null) {
  const chave = chavePessoa(eu);
  // Bloqueada: só os itens em que a pessoa se comprometeu (para "Seus compromissos"), sem os outros doadores.
  const soMeus = (o) => ({
    ...o, bloqueada: true,
    itens: o.itens.filter((i) => i.doacoes.some((d) => d.chave === chave)).map((i) => ({ ...i, doacoes: i.doacoes.filter((d) => d.chave === chave) })),
    mediuns: (o.mediuns || []).filter((m) => 'p:' + m.pessoaId === chave),
  });
  const abas = abasProntas || await db.rpc('oferenda_abas_listar');
  const admin = pode(eu, 'oferendas:gerenciar');
  const ocultas = abasOcultas(abas);
  return {
    // Quem não administra: vê as publicadas e as bloqueadas (estas sem a lista de itens), só das sub-abas visíveis.
    oferendas: admin ? oferendas : oferendas
      .filter((o) => (o.status === 'publicado' || o.status === 'rascunho') && !ocultas.has(o.abaId))
      .map((o) => (o.status === 'rascunho' ? soMeus(o) : o)),
    eu: { chave, nome: eu.nome },
    abas: admin ? abas : abas.filter((a) => !ocultas.has(a.id)),
    publica: temAbaPublica(abas),
  };
}

function texto(v, oque, max) {
  const s = String(v ?? '').replace(/\s+/g, ' ').trim();
  if (!s || s.length > max) throw new HttpError(400, `Informe ${oque}.`);
  return s;
}
// Unidade do item: uma da lista ou vazio (sem unidade).
function unidade(v) {
  const u = String(v ?? '').trim();
  if (!unidadeValida(u)) throw new HttpError(400, 'Unidade inválida.');
  return u;
}
// Quantidade do item (min 1) ou da doação (min 0): inteira; quebrada (até 2 casas) só em kg e litro e nas doações.
function qtd(v, un, min) {
  const n = quantidadeValida(v, un, min);
  if (n === null) throw new HttpError(400, min && !aceitaFracao(un) ? 'Quantidade inválida (número inteiro; fração só em kg e litro).' : 'Quantidade inválida.');
  return n;
}
function validarGrupos(v) {
  if (!Array.isArray(v) || !v.length || v.some((g) => !grupoOferendaValido(g))) throw new HttpError(400, 'Escolha de quais grupos vêm as pessoas.');
  return [...new Set(v)];
}

const leiturasOferendas = (anteriores) => [
  { funcao: 'oferendas_estado', p: { anteriores } }, { funcao: 'oferenda_abas_listar' }, { funcao: 'oferendas_anteriores_total' },
];
async function respostaOferendas(eu, oferendas, abas, total, anteriores) {
  if (!pode(eu, 'oferendas:doar') && !pode(eu, 'oferendas:ver')) throw new HttpError(403, 'Este acesso não tem permissão para isso.');
  return { ...(await resposta(oferendas, eu, abas)), ...(pode(eu, 'oferendas:gerenciar') ? { anterioresTotal: total, anteriores } : {}) };
}

// Blocos da aba Geral (Seus compromissos, eventos e vitrine das Compras), que eram três pedidos logo depois da abertura:
// vão num só, com uma conferência da sessão. ?partes=oferendas,convites,guias diz quais o app quer; cada parte responde
// como a rota própria, e a que falha (sem permissão, sub-aba oculta) volta { erro } sem derrubar as outras.
// fila: o interruptor do bloco da fila (só o root; antes GET /api/giras?lista=filaGeral). amaci:<id>: o "Vou ao amaci"
// de cada evento na tela (antes um GET /api/giras?lista=amaciVou por evento).
async function filaGeral(eu) {
  if (!pode(eu, 'usuarios:gerenciar')) throw new HttpError(403, 'Seu perfil não tem permissão para isso.');
  return { ativa: await db.rpc('fila_bloco_geral') };
}
const PARTES_GERAL = { convites: respostaConvites, guias: (eu) => respostaGuias(eu, { geral: '1' }), galeria, festa: (eu) => festaIemanja(eu, { geral: '1' }), fila: filaGeral };
async function respostaGeral(req) {
  const partes = new Set(String(req.query.partes || '').split(','));
  const [eu, ...leitura] = await exigirComLeitura(req, null, () => (partes.has('oferendas') ? leiturasOferendas(false) : []));
  const parte = (nome, fazer) => (partes.has(nome) ? Promise.resolve().then(() => {
    if (rotaDesligada(nome, eu.desligados)) throw new HttpError(403, 'Esta parte do app está desligada.');
    return fazer();
  }).catch((e) => {
    const r = respostaDeErro(e);
    if (r.status >= 500) console.error('[oferendas/geral]', nome, e);
    return r;
  }) : undefined);
  // Até 6: as caixas de destaque do card 📅 Eventos (3 amacis + 3 eventos com presença).
  const amacis = [...partes].filter((n) => /^amaci:[\w-]+$/.test(n)).slice(0, 6);
  const [oferendas, ...outras] = await Promise.all([
    parte('oferendas', () => respostaOferendas(eu, ...leitura, false)),
    ...Object.entries(PARTES_GERAL).map(([nome, fn]) => parte(nome, () => fn(eu))),
    ...amacis.map((nome) => parte(nome, () => amaciVou(eu, nome.slice(6)))),
  ]);
  const nomes = [...Object.keys(PARTES_GERAL), ...amacis];
  return { oferendas, ...Object.fromEntries(nomes.map((nome, i) => [nome, outras[i]])) };
}

// Crons: os lembretes, o aviso semanal e (às 9h) os do Oráculo num pedido só. Eram dois crons na mesma hora, mas o Hobby roda
// cada um num minuto qualquer dela e o banco acordava duas vezes. Juntos (em paralelo) cabem nos 15 s da função; a falha
// de um não impede o outro.
async function cronsJuntos(tarefas) {
  const nomes = Object.keys(tarefas);
  const rs = await Promise.allSettled(Object.values(tarefas));
  const falhas = rs.map((r, i) => ({ nome: nomes[i], e: r.reason, ruim: r.status === 'rejected' })).filter((f) => f.ruim);
  falhas.slice(1).forEach((f) => console.error('[cron]', f.nome, f.e?.message || f.e));
  if (falhas.length) throw falhas[0].e;
  return { ok: true, ...Object.fromEntries(nomes.map((n, i) => [n, rs[i].value])) };
}

export default rota({
  GET: async (req, res) => {
    if (req.query.webhook === 'meta') return webhookMeta(req, res);
    if (req.query.cron === 'diario') return cronsJuntos({ lembretes: cronLembretes(req), oraculo: cronOraculo(req), semanal: cronSemanal(req) });
    if (req.query.cron === 'lembretes') return cronsJuntos({ lembretes: cronLembretes(req), semanal: cronSemanal(req) });
    if (req.query.cron === 'oraculo') return cronOraculo(req);
    if (req.query.lista === 'iemanja') return respostaIemanja(await exigir(req));
    if (req.query.lista === 'guias') return respostaGuias(await exigir(req), req.query);
    // Doação pelo bloco da fila na Geral: qualquer pessoa logada (sem senha e sem a aba Compras).
    if (req.query.lista === 'doacoes') return respostaDoacoes(await exigir(req));
    if (req.query.lista === 'guiaFoto') return fotoGuia(req, res);
    if (req.query.lista === 'asaas') return respostaAsaas(await exigir(req), req.query);
    if (req.query.lista === 'oraculo') return respostaOraculo(await exigir(req), req.query);
    if (req.query.lista === 'oraculo-ics') return agendaIcs(req, res);
    if (req.query.lista === 'convites') return respostaConvites(await exigir(req), req.query);
    if (req.query.lista === 'ebook') return respostaEbook(await exigir(req), req.query);
    if (req.query.lista === 'ebookAdmin') return respostaEbookAdmin(await exigir(req));
    if (req.query.lista === 'asaasbusca') return buscaAsaas(await exigir(req), req.query);
    if (req.query.lista === 'grupopagos') return convitePagos(await exigir(req), req.query);
    if (req.query.lista === 'asaaswebhooks') return webhooksAsaas(await exigir(req), req.query);
    if (req.query.lista === 'asaaslinks') return linksAsaas(await exigir(req), req.query);
    if (req.query.lista === 'assinaturas') return respostaAssinaturas(await exigir(req), req.query);
    if (req.query.lista === 'asaaswhatsapp') return respostaAvisosAsaas(await exigir(req), req.query);
    if (req.query.lista === 'asaaspessoas') return pessoasAsaas(await exigir(req));
    if (req.query.lista === 'festaIemanja') return festaIemanja(await exigir(req), req.query);   // sub-aba Iemanjá (api/_lib/festaIemanja.js)
    if (req.query.lista === 'pedidos') return respostaPedidos(await exigir(req));
    if (req.query.lista === 'geral') return respostaGeral(req);
    // Sessão, oferendas, sub-abas e quantas anteriores ficaram fora numa ida só (só leitura: os novos cadastrados
    // entram nas listas por gatilho no cadastro). ?anteriores=1 (o admin abriu "Oferendas anteriores") traz todas.
    const anteriores = !!req.query.anteriores;
    const [eu, oferendas, abas, total] = await exigirComLeitura(req, null, () => leiturasOferendas(anteriores));
    return respostaOferendas(eu, oferendas, abas, total, anteriores);
  },
  POST: async (req, res) => {
    // Conta A: a cobrança do Oráculo ou do amaci extra paga avisa quem administra (notificação no aparelho).
    // Nas duas contas, quem pagou pelo link do Convite para o grupo avisa os aparelhos do root inscritos.
    // O aviso pelo WhatsApp só é chamado com ele ligado (a resposta do banco já diz): desligado, nenhum pedido a mais.
    if (req.query.webhook === 'asaas') {
      const r = await webhookAsaas(req);
      await avisarPagos(); await avisarAmaciPago();
      if (r.pago) await avisarConvite(r.pago);
      if (r.whatsapp) await avisoDoWebhook(req, 'A');
      return { ok: true };
    }
    if (req.query.webhook === 'asaas2') {   // conta B: mensalidades e Pix dos itens de doação
      const r = await webhookAsaas(req, 'B');
      if (r.pago) await avisarConvite(r.pago);
      if (r.whatsapp) await avisoDoWebhook(req, 'B');
      return { ok: true };
    }
    if (req.query.webhook === 'meta') return webhookMeta(req, res);
    const b = corpo(req);
    if (b.acao === 'iemanja') return acaoIemanja(await exigir(req), b);
    if (b.acao === 'guias') return acaoGuias(await exigir(req), b);
    if (b.acao === 'assinaturas') return acaoAssinaturas(await exigir(req), b);
    if (b.acao === 'asaaswhatsapp') return acaoAvisosAsaas(await exigir(req), b);
    if (b.acao === 'asaas') return acaoAsaas(await exigir(req), b);
    if (b.acao === 'festaIemanja') return acaoFesta(await exigir(req), b);   // sub-aba Iemanjá: interruptor, período e descrições
    if (b.acao === 'festaGeral') return acaoFestaGeral(await exigir(req), b);   // sub-aba Iemanjá: bloco da festa também na aba Geral
    if (b.acao === 'festaDinheiro') return acaoFestaDinheiro(await exigir(req), b);   // Festa de Iemanjá: pago em dinheiro (marca/desmarca)
    if (b.acao === 'oraculo') return acaoOraculo(await exigir(req), b);
    if (b.acao === 'convites') return acaoConvites(await exigir(req), b);
    if (b.acao === 'ebook') return acaoEbook(await exigir(req), b, res);
    if (b.acao === 'eventosVisivel') {
      await exigir(req, 'usuarios:gerenciar');
      if (typeof b.visivel !== 'boolean') throw new HttpError(400, 'Informe se a aba fica visível.');
      return db.rpc('eventos_aba_publicar', { visivel: b.visivel });
    }
    if (b.acao === 'doar') {
      // Sessão, sub-abas e a sub-aba do item numa ida só (antes: sessão, sub-abas e todas as oferendas, uma depois da outra).
      let itemId;
      const [eu, abas, abaDoItem] = await exigirComLeitura(req, 'oferendas:doar', () => [
        { funcao: 'oferenda_abas_listar' },
        { funcao: 'oferenda_item_aba', p: { itemId: (itemId = validarId(b.itemId, 'Item')) } },
      ]);
      if (!pode(eu, 'oferendas:gerenciar') && abasOcultas(abas).has(abaDoItem)) throw new HttpError(403, 'Esta oferenda não está disponível.');
      let estado = await db.rpc('oferenda_doar', { itemId, chave: chavePessoa(eu), nome: eu.nome, quantidade: qtd(b.quantidade, '', 0) });
      if (b.anteriores && pode(eu, 'oferendas:gerenciar')) estado = await db.rpc('oferendas_estado', { anteriores: true });
      return resposta(estado, eu, abas);
    }
    const eu = await exigir(req, 'oferendas:doar');
    if (!pode(eu, 'oferendas:gerenciar')) throw new HttpError(403, 'Só um admin pode alterar as oferendas.');
    let estado;
    switch (b.acao) {
      case 'abaSalvar':
      case 'abaVisivel':
      case 'abaExcluir':
        if (!pode(eu, 'usuarios:gerenciar')) throw new HttpError(403, 'Só o admin root altera as sub-abas.');
        if (b.acao === 'abaVisivel') await db.rpc('oferenda_aba_visivel', { id: validarId(b.id, 'Sub-aba'), visivel: b.visivel === true });
        else if (b.acao === 'abaSalvar') await db.rpc('oferenda_aba_salvar', { id: b.id ? validarId(b.id, 'Sub-aba') : null, nome: texto(b.nome, 'o nome da sub-aba', 40), ...(b.id ? {} : { data: validarData(String(b.data || '')) }) });
        else await db.rpc('oferenda_aba_excluir', { id: validarId(b.id, 'Sub-aba') });
        estado = await db.rpc('oferendas_estado');
        break;
      case 'abaDetalhes': {
        // Texto da sub-aba para o pessoal (vazio apaga).
        if (typeof b.detalhes !== 'string') throw new HttpError(400, 'Informe os detalhes.');
        const detalhes = limparDetalhes(b.detalhes);
        if (!detalhesOk(detalhes)) throw new HttpError(400, `Os detalhes têm no máximo ${DETALHES_LINHAS} linhas.`);
        await db.rpc('oferenda_aba_detalhes', { id: validarId(b.id, 'Sub-aba'), detalhes });
        estado = await db.rpc('oferendas_estado');
        break;
      }
      case 'salvar': {
        // Responsável: uma pessoa da corrente (obrigatório).
        const respId = validarId(b.responsavelId, 'Responsável');
        const resp = (await db.rpc('pessoas_listar', { id: respId })).find((p) => p.id === respId);
        if (!resp) throw new HttpError(400, 'Escolha o responsável (uma pessoa da corrente).');
        const porMedium = !b.id && b.porMedium === true;
        const grupos = porMedium && b.grupos !== undefined ? validarGrupos(b.grupos) : null;
        const antes = grupos ? new Set((await db.rpc('oferendas_estado')).map((o) => o.id)) : null;
        const abaId = b.abaId ? validarId(b.abaId, 'Sub-aba') : null;
        if (abaId && !(await db.rpc('oferenda_abas_listar')).some((a) => a.id === abaId && !a.iemanja && !a.convites && !a.modelo)) throw new HttpError(400, 'Sub-aba inválida.');
        estado = await db.rpc('oferenda_salvar', { id: b.id ? validarId(b.id, 'Oferenda') : null, titulo: texto(b.titulo, 'o título', 120), data: validarData(String(b.data || '')), responsavelId: resp.id, porMedium, abaId });
        // Uma linha por pessoa só dos grupos escolhidos (funções da corrente e/ou alunos).
        const nova = grupos && estado.find((o) => !antes.has(o.id));
        if (nova) estado = await db.rpc('oferenda_mediuns_atualizar', { id: nova.id, grupos });
        break;
      }
      case 'excluir':
        estado = await db.rpc('oferenda_excluir', { id: validarId(b.id, 'Oferenda') });
        break;
      case 'status':
        if (!STATUS.includes(b.status)) throw new HttpError(400, 'Situação inválida.');
        estado = await db.rpc('oferenda_status', { id: validarId(b.id, 'Oferenda'), status: b.status });
        break;
      case 'item':
        estado = await db.rpc('oferenda_item_salvar', {
          id: b.id ? validarId(b.id, 'Item') : null,
          oferendaId: b.id ? null : validarId(b.oferendaId, 'Oferenda'),
          nome: texto(b.nome, 'o item', 80),
          quantidade: qtd(b.quantidade, unidade(b.unidade), 1),
          unidade: unidade(b.unidade),
          entrega: b.entrega ? validarData(String(b.entrega)) : '',
          ...(typeof b.todos === 'boolean' ? { todos: b.todos } : {}),
        });
        break;
      case 'doarPor': {
        const itemId = validarId(b.itemId, 'Item');
        const quantidade = qtd(b.quantidade, '', 0);
        let chave, nome;
        if (typeof b.pessoaId === 'string' && b.pessoaId.startsWith('a:')) {
          // Aluno da CPJ (ou do grupo Oferenda, que fica fora da lista de alunos)
          const A = await db.rpc('alunos_estado');
          const aluno = [...A.alunos, ...(A.grupoOferenda || [])].find((a) => a.id === validarId(b.pessoaId.slice(2), 'Aluno'));
          if (!aluno) throw new HttpError(400, 'Aluno não encontrado.');
          chave = 'a:' + aluno.id;
          nome = aluno.nome;
        } else if (b.pessoaId) {
          const id = validarId(b.pessoaId, 'Pessoa');
          const pessoa = (await db.rpc('pessoas_listar', { id })).find((p) => p.id === id);
          if (!pessoa) throw new HttpError(400, 'Pessoa não encontrada na corrente.');
          chave = 'p:' + pessoa.id;
          nome = pessoa.nome;
        } else {
          const item = (await db.rpc('oferendas_estado', { anteriores: true })).flatMap((o) => o.itens).find((i) => i.id === itemId);
          const d = item?.doacoes.find((x) => x.chave === b.chave);
          if (!d) throw new HttpError(400, 'Doação não encontrada.');
          chave = d.chave;
          nome = d.nome;
        }
        estado = await db.rpc('oferenda_doar', { itemId, chave, nome, quantidade, forcar: true });
        break;
      }
      case 'medium': {
        // Linha de aluno vem como "a:<id>".
        const aluno = typeof b.pessoaId === 'string' && b.pessoaId.startsWith('a:');
        const p = aluno ? { oferendaId: validarId(b.oferendaId, 'Oferenda'), alunoId: validarId(b.pessoaId.slice(2), 'Aluno') }
          : { oferendaId: validarId(b.oferendaId, 'Oferenda'), pessoaId: validarId(b.pessoaId, 'Médium') };
        if ('pagamento' in b) {
          if (!PAGAMENTO_KEYS.includes(b.pagamento)) throw new HttpError(400, 'Pagamento inválido.');
          p.pagamento = b.pagamento;
        }
        if ('entrega' in b) {
          if (!ENTREGA_KEYS.includes(b.entrega)) throw new HttpError(400, 'Entrega inválida.');
          p.entrega = b.entrega;
        }
        if (!p.pagamento && !p.entrega) throw new HttpError(400, 'Informe o pagamento ou a entrega.');
        estado = await db.rpc(aluno ? 'oferenda_aluno_status' : 'oferenda_medium_status', p);
        break;
      }
      case 'excluirMedium':
        if (typeof b.pessoaId === 'string' && b.pessoaId.startsWith('a:')) {
          estado = await db.rpc('oferenda_aluno_excluir', { oferendaId: validarId(b.oferendaId, 'Oferenda'), alunoId: validarId(b.pessoaId.slice(2), 'Aluno') });
        } else {
          estado = await db.rpc('oferenda_medium_excluir', { oferendaId: validarId(b.oferendaId, 'Oferenda'), pessoaId: validarId(b.pessoaId, 'Médium') });
        }
        break;
      case 'incluirMedium':
        // Uma pessoa do cadastro (corrente ou 'a:' + aluno) na lista; quem tinha sido tirado volta.
        estado = await db.rpc('oferenda_pessoa_incluir', typeof b.pessoaId === 'string' && b.pessoaId.startsWith('a:')
          ? { oferendaId: validarId(b.oferendaId, 'Oferenda'), alunoId: validarId(b.pessoaId.slice(2), 'Aluno') }
          : { oferendaId: validarId(b.oferendaId, 'Oferenda'), pessoaId: validarId(b.pessoaId, 'Pessoa') });
        break;
      case 'atualizarMediuns':
        // Com grupos: só inclui quem é desses grupos (não tira ninguém); sem grupos: os grupos da oferenda.
        estado = b.grupos !== undefined
          ? await db.rpc('oferenda_mediuns_incluir', { id: validarId(b.id, 'Oferenda'), grupos: validarGrupos(b.grupos) })
          : await db.rpc('oferenda_mediuns_atualizar', { id: validarId(b.id, 'Oferenda') });
        break;
      case 'resumo':
        // Oferenda por pessoa: entra (ou sai) da tabela do admin em "Seus compromissos".
        if (typeof b.noResumo !== 'boolean') throw new HttpError(400, 'Informe se a oferenda aparece no resumo.');
        estado = await db.rpc('oferenda_resumo', { id: validarId(b.id, 'Oferenda'), noResumo: b.noResumo });
        break;
      case 'excluirItem':
        estado = await db.rpc('oferenda_item_excluir', { id: validarId(b.id, 'Item') });
        break;
      case 'itemTodos':
        estado = await db.rpc('oferenda_item_todos', { id: validarId(b.id, 'Item'), todos: b.todos === true });
        break;
      case 'entregue':
        estado = await db.rpc('oferenda_item_entregue', { id: validarId(b.id, 'Item'), entregue: !!b.entregue });
        break;
      default:
        throw new HttpError(400, 'Ação inválida.');
    }
    // As gravações devolvem só as atuais; com "Oferendas anteriores" aberta, o admin recebe todas (uma ida a mais).
    if (b.anteriores) estado = await db.rpc('oferendas_estado', { anteriores: true });
    return resposta(estado, eu);
  },
});
