// GET  /api/usuarios               lista quem tem acesso
// GET  /api/usuarios?lista=perfis   perfis e o que cada um vê/edita por aba
// GET  /api/usuarios?lista=senhas   pessoas da corrente e se têm senha (PIN)
// GET  /api/usuarios?lista=tudo     { usuarios, perfis, senhas } numa chamada só (abertura da aba Admin root)
// GET  /api/usuarios?lista=whatsapp configuração e últimas mensagens do WhatsApp (Meta) da casa (api/_lib/whatsapp.js)
// GET  /api/usuarios?lista=visitas  quem entrou em cada aba nos últimos 7 dias: [{ chave, aba, dia, nome, grupo, vezes, ultima }]
// POST /api/usuarios   { papel, pessoaId }  põe uma pessoa da corrente num perfil (ela entra pelo login da corrente)
//                      { acao: 'perfil', chave?, nome, abas }  cria ou edita um perfil → perfis
//                      { acao: 'excluirPerfil', chave }        → perfis
//                      { acao: 'pin', pessoaId, senha | limpar: true }  troca ou limpa a senha (PIN) de uma pessoa → senhas
//                      { acao: 'pinAluno', alunoId, senha }    troca a senha de um aluno
//                      { acao: 'config', config }              Configurações da casa (shared/config.js) → config completa
//                      { acao: 'whatsapp', op: 'salvar' | 'teste' | 'reenviar' | 'limparFalhas', ... }  WhatsApp (Meta) → como o GET
//                      { acao: 'casa', casa } · { acao: 'casaLogo', logo: base64 PNG }  Identidade da casa → config completa
//                      { acao: 'modulosAbrir', senha }         confere a senha dos módulos (variável SENHA_ROOT) → { ok }
//                      { acao: 'ensaioBanco', senha }          roda a migração e desfaz (db.ensaiarMigracao) → { ok, indice?, detalhe?, … }
//                      { acao: 'modulos', senha, desligados: [chave] }  Módulos que a casa não usa (shared/permissoes.js MODULOS) → config completa
//                      { acao: 'regras', regras }              Regras da casa (shared/config.js REGRAS_PADRAO) → config completa
import { rota, corpo, validarId, HttpError } from '../_lib/http.js';
import { exigir, exigirComLeitura } from '../_lib/sessao.js';
import { db } from '../_lib/db.js';
import { gerarHash, iguaisSeguro, limitarPorIp, SENHA_MINIMA } from '../_lib/senhas.js';
import { papelValido } from '../_lib/perfis.js';
import { MODULO_KEYS, PERFIS_SISTEMA, PIN_NOVO, PIN_NOVO_MSG, normalizarAbas } from '../../shared/permissoes.js';
import { salvarCasa, salvarLogo } from '../_lib/casa.js';
import { respostaWhatsapp, acaoWhatsapp, casaDe } from '../_lib/whatsapp.js';
import { CAMPOS_CONFIG, configCasa, LIMITES_REGRAS, SEGUNDO_CAMBONE } from '../../shared/config.js';

// Senha que o root define (6 a 8 números) ou '' para limpar.
async function hashPinNovo(b) {
  if (b.limpar === true) return '';
  const senha = String(b.senha ?? '');
  if (!PIN_NOVO.test(senha)) throw new HttpError(400, PIN_NOVO_MSG);
  return gerarHash(senha);
}

// Módulos: além de ser root, pede a senha de quem cuida do app (só na Vercel; o root da casa não a vê nem a troca).
// Toda tentativa conta, certa ou errada: depois do limite, nem a certa passa.
async function exigirSenhaRoot(req, b) {
  const certa = (process.env.SENHA_ROOT || '').trim();
  if (!certa) throw new HttpError(503, 'Falta a variável SENHA_ROOT na Vercel (Settings > Environment Variables). Cadastre e faça um Redeploy.');
  await limitarPorIp(req, 'senharoot', 15, 60, 'Muitas tentativas da senha root. Tente de novo em uma hora.');
  if (!iguaisSeguro(String(b.senha ?? '').trim(), certa)) throw new HttpError(403, 'Senha root incorreta.');   // 401 derrubaria a sessão
}

const semVersao = (lista) => lista.map(({ sessaoVersao, abas, ...u }) => u);

// Só os campos conhecidos; vazio não é guardado (vale o padrão).
function validarConfig(c) {
  if (!c || typeof c !== 'object' || Array.isArray(c)) throw new HttpError(400, 'Configurações inválidas.');
  const r = {};
  for (const [k, rotulo, max] of CAMPOS_CONFIG) {
    const v = String(c[k] ?? '').replace(/\s+/g, ' ').trim();
    if (v.length > max) throw new HttpError(400, `${rotulo}: até ${max} letras.`);
    if (v) r[k] = v;
  }
  return r;
}

// Regras da casa: cada campo dentro do limite. Não deixa ter menos turmas da limpeza do que as que já têm gente.
async function validarRegras(r) {
  if (!r || typeof r !== 'object' || Array.isArray(r)) throw new HttpError(400, 'Regras inválidas.');
  const inteiro = (k, rotulo) => {
    const n = Number(r[k]);
    const [min, max] = LIMITES_REGRAS[k];
    if (!Number.isInteger(n) || n < min || n > max) throw new HttpError(400, `${rotulo}: de ${min} a ${max}.`);
    return n;
  };
  const suporteMinimo = inteiro('suporteMinimo', 'Mínimo no Suporte');
  const suporteMaximo = inteiro('suporteMaximo', 'Máximo no Suporte');
  if (suporteMaximo && suporteMaximo < suporteMinimo) throw new HttpError(400, 'O máximo no Suporte não pode ser menor que o mínimo.');
  const turmasLimpeza = inteiro('turmasLimpeza', 'Turmas da limpeza');
  if (!SEGUNDO_CAMBONE.some(([k]) => k === r.segundoCambone)) throw new HttpError(400, 'Escolha quem recebe o 2º cambone.');
  const maior = Math.max(0, ...(await db.rpc('pessoas_listar')).map((p) => Number(p.limpeza) || 0));
  if (turmasLimpeza < maior) throw new HttpError(400, `Há gente na turma ${maior} da limpeza. Mude a turma dessas pessoas antes de diminuir.`);
  return { suporteMinimo, suporteMaximo, segundoCambone: r.segundoCambone, turmasLimpeza };
}

async function acaoPerfil(b) {
  if (b.acao === 'excluirPerfil') {
    if (PERFIS_SISTEMA.includes(b.chave)) throw new HttpError(400, 'Esse perfil já vem com o app e não pode ser excluído.');
    return db.rpc('perfil_config_excluir', { chave: String(b.chave || '') });
  }
  const p = {};
  if (b.chave) {
    if (b.chave === 'root') throw new HttpError(400, 'O Admin root sempre pode tudo.');
    p.chave = String(b.chave);
  }
  if ('nome' in b || !b.chave) {
    const nome = String(b.nome || '').replace(/\s+/g, ' ').trim();
    if (!nome || nome.length > 40) throw new HttpError(400, 'Informe o nome do perfil (até 40 letras).');
    if (b.chave === 'corrente') throw new HttpError(400, 'O nome do acesso da corrente não muda.');
    p.nome = nome;
  }
  if ('abas' in b || !b.chave) p.abas = normalizarAbas(b.abas);
  return db.rpc('perfil_config_salvar', p);
}

export default rota({
  GET: async (req) => {
    if (req.query.lista === 'whatsapp') return respostaWhatsapp(casaDe(await exigir(req, 'usuarios:gerenciar')), req.query.origem);
    if (req.query.lista === 'tudo') {
      const [, usuarios, perfis, senhas] = await exigirComLeitura(req, 'usuarios:gerenciar', () => [
        { funcao: 'usuarios_listar' }, { funcao: 'perfis_config' }, { funcao: 'senhas_listar' },
      ]);
      return { usuarios: semVersao(usuarios), perfis, senhas };
    }
    if (req.query.lista === 'visitas') {
      const [, dados] = await exigirComLeitura(req, 'usuarios:gerenciar', () => [{ funcao: 'visitas_listar' }]);
      return dados;
    }
    if (req.query.lista === 'perfis') {
      const [, dados] = await exigirComLeitura(req, 'usuarios:gerenciar', () => [{ funcao: 'perfis_config' }]);
      return dados;
    }
    if (req.query.lista === 'senhas') {
      const [, dados] = await exigirComLeitura(req, 'usuarios:gerenciar', () => [{ funcao: 'senhas_listar' }]);
      return dados;
    }
    const [, usuarios] = await exigirComLeitura(req, 'usuarios:gerenciar', () => [{ funcao: 'usuarios_listar' }]);
    return semVersao(usuarios);
  },
  POST: async (req) => {
    const eu = await exigir(req, 'usuarios:gerenciar');
    const b = corpo(req);
    if (b.acao === 'whatsapp') return acaoWhatsapp(casaDe(eu), b);
    if (b.acao === 'perfil' || b.acao === 'excluirPerfil') return acaoPerfil(b);
    if (b.acao === 'config') return configCasa(await db.rpc('config_casa_salvar', { config: validarConfig(b.config) }));
    if (b.acao === 'casa') return salvarCasa(b);
    if (b.acao === 'casaLogo') return salvarLogo(b);
    if (b.acao === 'modulosAbrir') { await exigirSenhaRoot(req, b); return { ok: true }; }
    if (b.acao === 'ensaioBanco') { await exigirSenhaRoot(req, b); return db.ensaiarMigracao(); }
    if (b.acao === 'modulos') {
      await exigirSenhaRoot(req, b);
      if (!Array.isArray(b.desligados) || b.desligados.some((k) => !MODULO_KEYS.includes(k))) throw new HttpError(400, 'Módulo inválido.');
      return configCasa(await db.rpc('modulos_salvar', { desligados: [...new Set(b.desligados)] }));
    }
    if (b.acao === 'regras') return configCasa(await db.rpc('regras_casa_salvar', { regras: await validarRegras(b.regras) }));
    // limpar: apaga a senha (as sessões abertas caem); a pessoa cria outra ao entrar (e-mail, celular ou CPF,
    // confirmando o celular ou o e-mail do cadastro).
    if (b.acao === 'pinAluno') {
      return db.rpc('aluno_pin_definir', { alunoId: validarId(b.alunoId, 'Aluno'), pinHash: await hashPinNovo(b) });
    }
    if (b.acao === 'pin') {
      await db.rpc('pin_definir', { pessoaId: validarId(b.pessoaId, 'Pessoa'), pinHash: await hashPinNovo(b) });
      return db.rpc('senhas_listar');
    }
    // Dar acesso: só a quem já está na corrente. Sem e-mail e senha próprios: a pessoa entra pelo login da corrente
    // (e-mail, celular ou CPF e a senha de números) e já abre com o perfil. O nome é sempre o do cadastro.
    if (!(await papelValido(b.papel))) throw new HttpError(400, 'Perfil inválido.');
    if (!b.pessoaId) throw new HttpError(400, 'Escolha a pessoa da corrente.');
    const id = validarId(b.pessoaId, 'Pessoa');
    const pessoa = (await db.rpc('pessoas_listar', { id })).find((p) => p.id === id);
    if (!pessoa) throw new HttpError(400, 'Pessoa não encontrada na corrente.');
    // E-mail e senha próprios (o jeito de antes) ainda são aceitos pela API, mas a tela não pede mais.
    let email = null, senhaHash = null;
    if (b.email || b.senha) {
      email = String(b.email || '').trim().toLowerCase();
      const senha = String(b.senha || '');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'E-mail inválido.');
      if (senha.length < SENHA_MINIMA || senha.length > 200) throw new HttpError(400, `A senha precisa ter pelo menos ${SENHA_MINIMA} caracteres.`);
      senhaHash = await gerarHash(senha);
    }
    await db.rpc('usuario_criar', { email, nome: pessoa.nome, papel: b.papel, pessoaId: pessoa.id, senhaHash });
    return semVersao(await db.rpc('usuarios_listar'));
  },
});
