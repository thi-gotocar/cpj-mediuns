// Perfis (tabela perfis) que podem ser dados a um usuário com e-mail.
// O "corrente" é só do acesso pelo nome, não vai para usuários.
import { db } from './db.js';
import { PERFIS_DO_CADASTRO } from '../../shared/permissoes.js';

export async function papelValido(papel) {
  // Corrente, Consulentes, Alunos e Ex-alunos são de quem entra pelo próprio cadastro: não vão para um usuário.
  if (!papel || PERFIS_DO_CADASTRO.includes(papel)) return false;
  return (await db.rpc('perfis_config')).some((f) => f.chave === papel);
}
