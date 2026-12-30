// Migrações: usuários, login, sessões, senhas (PIN), CPF/celular únicos e perfis de acesso.
// Cada item é [N, comando]; N é a posição na lista MIGRACOES (db/esquema.js junta as áreas na ordem de N).

import { PERFIS_PADRAO } from '../../shared/permissoes.js';

export default [
  // --------------------------------------------------------------- usuários
  [3, `create table if not exists usuarios (
     id             uuid primary key default gen_random_uuid(),
     nome           text not null check (length(btrim(nome)) between 1 and 80),
     email          text not null check (email = lower(btrim(email)) and position('@' in email) > 1),
     papel          text not null check (papel in ('admin', 'usuario')),
     senha_hash     text not null,
     sessao_versao  integer not null default 1,
     criado_em      timestamptz not null default now()
   )`],
  [4, `create unique index if not exists usuarios_email_unico on usuarios (email)`],
  [5, `create table if not exists login_falhas (
     email          text primary key,
     tentativas     integer not null default 0,
     bloqueado_ate  timestamptz
   )`],
  // v17: o usuário é uma pessoa da corrente (o nome vem do cadastro); só o root pode não ter
  [13, `alter table usuarios add column if not exists pessoa_id uuid references pessoas (id) on delete set null`],
  [14, `create unique index if not exists usuarios_pessoa_unica on usuarios (pessoa_id) where pessoa_id is not null`],
  // --------------------------------------------------------------- usuários
  [33, `create or replace function usuario_obter(p jsonb)
   returns jsonb language sql stable as $$
     select usuario_json(u) from usuarios u where u.id = (p ->> 'id')::uuid;
   $$`],
  // Uso interno do login: inclui o hash da senha e o bloqueio por tentativas.
  [34, `create or replace function usuario_para_login(p jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object(
       'usuario', (select usuario_json(u) from usuarios u where u.email = lower(btrim(p ->> 'email'))),
       'senhaHash', (select senha_hash from usuarios where email = lower(btrim(p ->> 'email'))),
       'bloqueadoAte', (select bloqueado_ate from login_falhas
                         where email = lower(btrim(p ->> 'email')) and bloqueado_ate > now())
     );
   $$`],
  [35, `create or replace function usuarios_listar(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(usuario_json(u) order by lower(coalesce(pe.nome, u.nome))), '[]'::jsonb)
     from usuarios u left join pessoas pe on pe.id = u.pessoa_id;
   $$`],
  [36, `create or replace function usuario_criar(p jsonb)
   returns jsonb language plpgsql as $$
   declare v usuarios;
   begin
     insert into usuarios (nome, email, papel, senha_hash, pessoa_id)
     values (btrim(p ->> 'nome'), lower(btrim(p ->> 'email')), p ->> 'papel', p ->> 'senhaHash', nullif(p ->> 'pessoaId', '')::uuid)
     returning * into v;
     return usuario_json(v);
   exception when unique_violation then
     if exists (select 1 from usuarios where pessoa_id = nullif(p ->> 'pessoaId', '')::uuid) then
       raise exception 'Essa pessoa já tem um usuário.';
     end if;
     raise exception 'Já existe um usuário com esse e-mail.';
   end;
   $$`],
  // Instalação: cria o primeiro admin, só se ainda não houver nenhum usuário.
  [37, `create or replace function usuario_criar_primeiro(p jsonb)
   returns jsonb language plpgsql as $$
   declare v usuarios;
   begin
     lock table usuarios in share row exclusive mode;
     if exists (select 1 from usuarios) then
       raise exception 'O app já foi instalado. Entre com o seu e-mail e senha.';
     end if;
     insert into usuarios (nome, email, papel, senha_hash)
     values (btrim(p ->> 'nome'), lower(btrim(p ->> 'email')), 'root', p ->> 'senhaHash')
     returning * into v;
     return usuario_json(v);
   end;
   $$`],
  [38, `create or replace function usuario_atualizar(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_id uuid := (p ->> 'id')::uuid;
     v_atual text;
     v usuarios;
   begin
     select papel into v_atual from usuarios where id = v_id for update;
     if not found then raise exception 'Usuário não encontrado.'; end if;
     if p ? 'papel' and v_atual in ('admin', 'root') and (p ->> 'papel') not in ('admin', 'root')
        and (select count(*) from usuarios where papel in ('admin', 'root')) <= 1 then
       raise exception 'Precisa existir pelo menos um admin.';
     end if;
     if p ? 'pessoaId' and exists (select 1 from usuarios where pessoa_id = nullif(p ->> 'pessoaId', '')::uuid and id <> v_id) then
       raise exception 'Essa pessoa já tem um usuário.';
     end if;
     update usuarios set
       nome          = case when p ? 'nome' then btrim(p ->> 'nome') else nome end,
       pessoa_id     = case when p ? 'pessoaId' then nullif(p ->> 'pessoaId', '')::uuid else pessoa_id end,
       papel         = case when p ? 'papel' then p ->> 'papel' else papel end,
       senha_hash    = case when p ? 'senhaHash' then p ->> 'senhaHash' else senha_hash end,
       -- trocar a senha ou o perfil encerra as sessões abertas
       sessao_versao = case when p ? 'senhaHash' or (p ? 'papel' and p ->> 'papel' <> v_atual)
                            then sessao_versao + 1 else sessao_versao end
     where id = v_id
     returning * into v;
     return usuario_json(v);
   end;
   $$`],
  [39, `create or replace function usuario_excluir(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_papel text;
   begin
     select papel into v_papel from usuarios where id = (p ->> 'id')::uuid for update;
     if not found then raise exception 'Usuário não encontrado.'; end if;
     if v_papel in ('admin', 'root') and (select count(*) from usuarios where papel in ('admin', 'root')) <= 1 then
       raise exception 'Precisa existir pelo menos um admin.';
     end if;
     delete from usuarios where id = (p ->> 'id')::uuid;
     return jsonb_build_object('ok', true);
   end;
   $$`],
  [40, `create or replace function login_ok(p jsonb)
   returns jsonb language sql as $$
     delete from login_falhas where email = lower(btrim(p ->> 'email'));
     select jsonb_build_object('ok', true);
   $$`],
  // ================================================== v14: perfis admin_oferendas e admin_ervas
  [74, `alter table usuarios drop constraint if exists usuarios_papel_check`],
  // (v35: os perfis passaram para a tabela perfis; o check fixo saiu)

  // ================================================== v15: acesso da corrente ligado à pessoa cadastrada
  // Passa para a chave da pessoa ("p:<id>") o que foi preenchido com chaves antigas ("n:<nome>").
  [75, `create or replace function corrente_vincular(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_chave text := p ->> 'chave';
     v_nome text := p ->> 'nome';
     v_antigas text[] := array(select jsonb_array_elements_text(coalesce(p -> 'antigas', '[]'::jsonb)));
   begin
     insert into ervas_escolhas (pessoa_chave, pessoa_nome, erva_id, quantidade)
     select v_chave, v_nome, erva_id, quantidade from ervas_escolhas where pessoa_chave = any(v_antigas)
     on conflict (pessoa_chave, erva_id) do nothing;
     delete from ervas_escolhas where pessoa_chave = any(v_antigas);
     insert into oferenda_doacoes (item_id, pessoa_chave, pessoa_nome, quantidade)
     select item_id, v_chave, v_nome, quantidade from oferenda_doacoes where pessoa_chave = any(v_antigas)
     on conflict (item_id, pessoa_chave) do nothing;
     delete from oferenda_doacoes where pessoa_chave = any(v_antigas);
     return jsonb_build_object('ok', true);
   end;
   $$`],
  // ================================================== v17: usuário ligado ao cadastro de pessoas
  // Liga quem tem o mesmo nome de uma pessoa da corrente (os outros o admin liga na aba Usuários).
  [76, `update usuarios u set pessoa_id = pe.id
     from pessoas pe
    where u.pessoa_id is null and u.papel <> 'root'
      and lower(btrim(pe.nome)) = lower(btrim(u.nome))
      and not exists (select 1 from usuarios x where x.pessoa_id = pe.id)`],
  // Quem instalou o app (o primeiro admin, sem cadastro na corrente) vira o admin root.
  [77, `update usuarios set papel = 'root'
    where id = (select id from usuarios where papel = 'admin' and pessoa_id is null order by criado_em limit 1)
      and not exists (select 1 from usuarios where papel = 'root')`],
  // ================================================== v35: perfis no banco (o root cria e edita)
  [89, `create table if not exists perfis (
     chave      text primary key check (chave ~ '^[a-z0-9_]{2,40}$'),
     nome       text not null check (length(btrim(nome)) between 1 and 40),
     abas       jsonb not null default '{}'::jsonb,
     ordem      integer not null default 50,
     criado_em  timestamptz not null default now()
   )`],
  [90, `create unique index if not exists perfis_nome_unico on perfis (lower(btrim(nome)))`],
  [91, PERFIS_PADRAO.map((p) => `insert into perfis (chave, nome, abas, ordem)
     values ('${p.chave}', '${p.nome}', '${JSON.stringify(p.abas)}'::jsonb, ${p.ordem}) on conflict do nothing`)],
  [92, `alter table usuarios drop constraint if exists usuarios_papel_check`],
  [93, `alter table usuarios drop constraint if exists usuarios_papel_fk`],
  [94, `alter table usuarios add constraint usuarios_papel_fk foreign key (papel) references perfis (chave)`],
  [100, `create or replace function pessoa_pin(p jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object('pinHash', pe.pin_hash, 'pinVersao', pe.pin_versao,
                               'bloqueadoAte', (select bloqueado_ate from login_falhas where email = 'pin:' || pe.id::text and bloqueado_ate > now()))
     from pessoas pe where pe.id = (p ->> 'pessoaId')::uuid
   $$`],
  // p = { pessoaId, pinHash, soSeVazio }: cria (só se ainda não tiver) ou troca a senha.
  [101, `create or replace function pin_definir(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_versao int;
   begin
     if coalesce((p ->> 'soSeVazio')::boolean, false)
        and exists (select 1 from pessoas where id = (p ->> 'pessoaId')::uuid and pin_hash is not null) then
       raise exception 'Você já tem senha.';
     end if;
     update pessoas set pin_hash = nullif(p ->> 'pinHash', ''), pin_versao = pin_versao + 1
     where id = (p ->> 'pessoaId')::uuid returning pin_versao into v_versao;
     if not found then raise exception 'Pessoa não encontrada.'; end if;
     delete from login_falhas where email = 'pin:' || (p ->> 'pessoaId');
     return jsonb_build_object('pinVersao', v_versao);
   end;
   $$`],
  // O Admin já cuida da aba Eventos (os outros perfis, o root libera na aba Usuários).
  [119, `update perfis set abas = abas || '{"eventos": {"ver": true, "editar": true}}'::jsonb where chave = 'admin' and not (abas ? 'eventos')`],
  // ================================================== v59: aba Fotos (álbuns por gira/evento; os arquivos ficam no Cloudflare R2)
  // A aba entra nos perfis que já existem: todos veem; os perfis de admin também apagam qualquer foto.
  // Só mexe em quem ainda não tem a chave "fotos" (o que o root mudar depois fica).
  [167, `update perfis set abas = abas || jsonb_build_object('fotos', jsonb_build_object('ver', true, 'editar', chave = 'root' or chave like 'admin%'))
   where not abas ? 'fotos'`],
  // ================================================== v71: perfil "Admin perfil" (já vem com o app)
  // Se o root já criou um perfil com esse nome, fica o dele (on conflict do nothing).
  [206, PERFIS_PADRAO.filter((p) => p.chave === 'admin_perfil').map((p) => `insert into perfis (chave, nome, abas, ordem)
     values ('${p.chave}', '${p.nome}', '${JSON.stringify(p.abas)}'::jsonb, ${p.ordem}) on conflict do nothing`)],
  // ================================================== v82: Admin curimba publica e administra os vídeos da casa
  [236, `update perfis set abas = jsonb_set(coalesce(abas, '{}'::jsonb), '{videos}', '{"ver":true,"editar":true}'::jsonb, true)
    where chave = 'admin_curimba'`],
  [282, `create or replace function aluno_pin(p jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object('pinHash', a.pin_hash, 'pinVersao', a.pin_versao,
                               'bloqueadoAte', (select bloqueado_ate from login_falhas where email = 'pina:' || a.id::text and bloqueado_ate > now()))
     from alunos a where a.id = (p ->> 'alunoId')::uuid
   $$`],
  // p = { alunoId, pinHash, soSeVazio }: cria (só se ainda não tiver) ou troca a senha.
  [283, `create or replace function aluno_pin_definir(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_versao int;
   begin
     if coalesce((p ->> 'soSeVazio')::boolean, false)
        and exists (select 1 from alunos where id = (p ->> 'alunoId')::uuid and pin_hash is not null) then
       raise exception 'Você já tem senha.';
     end if;
     update alunos set pin_hash = nullif(p ->> 'pinHash', ''), pin_versao = pin_versao + 1
     where id = (p ->> 'alunoId')::uuid returning pin_versao into v_versao;
     if not found then raise exception 'Aluno não encontrado.'; end if;
     delete from login_falhas where email = 'pina:' || (p ->> 'alunoId');
     return jsonb_build_object('pinVersao', v_versao);
   end;
   $$`],
  [290, `create or replace function perfis_listar(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(jsonb_build_object('pessoaId', id, 'nome', nome, 'funcao', funcao, 'perfil', perfil)
                               order by lower(nome)), '[]'::jsonb)
     from pessoas where saida is null
   $$`],
  [291, `create or replace function senhas_listar(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(jsonb_build_object('pessoaId', id, 'nome', nome, 'temSenha', pin_hash is not null)
                               order by lower(nome)), '[]'::jsonb)
     from pessoas where saida is null
   $$`],
  // Todos os perfis veem a aba (menos o Admin curimba); só o root e o Admin administram. O que o root mudar depois fica.
  [336, `update perfis set abas = abas || jsonb_build_object('guias', jsonb_build_object('ver', chave <> 'admin_curimba', 'editar', chave in ('root', 'admin')))
   where not abas ? 'guias'`],
  // Todos os perfis veem a aba; só o root e o Admin administram. O que o root mudar depois fica.
  [372, `update perfis set abas = abas || jsonb_build_object('amaci', jsonb_build_object('ver', true, 'editar', chave in ('root', 'admin')))
   where not abas ? 'amaci'`],
  [393, `create or replace function cpf_ler(p jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object('cifrado', c.cifrado, 'atualizadoEm', c.atualizado_em)
       from pessoas_cpf c where c.pessoa_id = (p ->> 'pessoaId')::uuid
   $$`],
  // Os CPFs cifrados de quem está na corrente: o backend decifra para ligar cobrança e pessoa.
  [399, `create or replace function cpf_todos(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(jsonb_build_object('pessoaId', c.pessoa_id, 'cifrado', c.cifrado)), '[]'::jsonb)
       from pessoas_cpf c join pessoas pe on pe.id = c.pessoa_id where pe.saida is null
   $$`],
  // ================================================== v121: aba ASAAS nos perfis e o perfil "Admin financeiro"
  // A aba ASAAS passa a ser marcada por perfil (Ver / Editar). O Admin financeiro vem só com Ver; perfis que já existem
  // ficam sem a aba (o root marca na aba Admin root). Se o root já criou um perfil com esse nome, fica o dele.
  [429, PERFIS_PADRAO.filter((p) => p.chave === 'admin_financeiro').map((p) => `insert into perfis (chave, nome, abas, ordem)
     values ('${p.chave}', '${p.nome}', '${JSON.stringify(p.abas)}'::jsonb, ${p.ordem}) on conflict do nothing`)],
  // ================================================== v124: login por e-mail ou celular, 3 tentativas e autocadastro como aluno
  // Celular comparado por DDD + 8 últimos números (com ou sem o 9 da frente), como no Criar senha.
  [439, `create or replace function celular_chave(t text)
   returns text language sql immutable as $$
     select case when length(d) between 10 and 11 then left(d, 2) || right(d, 8) else '' end
       from (select regexp_replace(coalesce(t, ''), '[^0-9]', '', 'g') as d) x
   $$`],
  // 3 senhas erradas seguidas (num intervalo de 15 minutos) bloqueiam por 15 minutos. Devolve quantas restam.
  [440, `alter table login_falhas add column if not exists ultima_em timestamptz`],
  [441, `create or replace function login_falha(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_email text := lower(btrim(p ->> 'email')); v_t int;
   begin
     insert into login_falhas (email, tentativas, ultima_em) values (v_email, 1, now())
     on conflict (email) do update set
       tentativas = case when login_falhas.ultima_em is null or login_falhas.ultima_em < now() - interval '15 minutes' then 1
                         else login_falhas.tentativas + 1 end,
       ultima_em = now()
     returning tentativas into v_t;
     if v_t >= 3 then
       update login_falhas set tentativas = 0, bloqueado_ate = now() + interval '15 minutes' where email = v_email;
       return jsonb_build_object('restantes', 0);
     end if;
     return jsonb_build_object('restantes', 3 - v_t);
   end;
   $$`],
  // ================================================== v127: celular único; criar senha pelo login com e-mail ou celular
  // Para criar a senha sem estar logado: o e-mail confirma quem entrou pelo celular, e o celular quem entrou pelo e-mail.
  [454, `create or replace function login_candidatos(p jsonb)
   returns jsonb language sql stable as $$
     with k as (select lower(btrim(coalesce(p ->> 'email', ''))) as email, coalesce(p ->> 'celular', '') as cel),
     c as (
       select 1 as ordem, 'usuario' as tipo, u.id, u.nome, u.senha_hash as hash, 0 as versao, u.email as chave,
              '' as cel_cad, u.email as email_cad
         from usuarios u, k where k.email <> '' and u.email = k.email
       union all
       select 2, 'corrente', pe.id, pe.nome, pe.pin_hash, pe.pin_versao, 'pin:' || pe.id::text,
              celular_chave(pe.perfil -> 'info' ->> 'celular'), lower(btrim(coalesce(pe.perfil -> 'info' ->> 'email', '')))
         from pessoas pe, k where pe.saida is null
          and ((k.email <> '' and lower(btrim(pe.perfil -> 'info' ->> 'email')) = k.email)
            or (k.cel <> '' and celular_chave(pe.perfil -> 'info' ->> 'celular') = k.cel))
       union all
       select 3, 'aluno', al.id, al.nome, al.pin_hash, al.pin_versao, 'pina:' || al.id::text,
              celular_chave(al.perfil -> 'info' ->> 'celular'), lower(btrim(coalesce(al.perfil -> 'info' ->> 'email', '')))
         from alunos al, k where al.saida is null
          and ((k.email <> '' and lower(btrim(al.perfil -> 'info' ->> 'email')) = k.email)
            or (k.cel <> '' and celular_chave(al.perfil -> 'info' ->> 'celular') = k.cel))
     )
     select coalesce(jsonb_agg(jsonb_build_object('tipo', c.tipo, 'id', c.id, 'nome', c.nome, 'hash', c.hash, 'versao', c.versao,
              'chave', c.chave, 'celular', c.cel_cad, 'email', c.email_cad,
              'bloqueado', exists (select 1 from login_falhas f where f.email = c.chave and f.bloqueado_ate > now()))
              order by c.ordem, lower(c.nome)), '[]'::jsonb)
       from c
   $$`],
  // Cada celular só pode estar em um cadastro: pessoa ativa da corrente, aluno ou ex-aluno (o ex-aluno guarda o cadastro).
  // Só confere quando o celular muda ou o cadastro volta a valer; repetidos de antes desta regra não travam outras edições.
  // A mesma pessoa no UP CPJ (mesmo nome nas duas tabelas, na transferência) não conta como repetida.
  [455, `create or replace function celular_em_uso(v_cel text, v_pessoa uuid, v_aluno uuid, v_nome text)
   returns boolean language sql stable as $$
     select exists (select 1 from pessoas pe where pe.saida is null and celular_chave(pe.perfil -> 'info' ->> 'celular') = v_cel
                     and pe.id is distinct from v_pessoa and not (v_aluno is not null and lower(btrim(pe.nome)) = lower(btrim(v_nome))))
         or exists (select 1 from alunos al where al.apagado_em is null and celular_chave(al.perfil -> 'info' ->> 'celular') = v_cel
                     and al.id is distinct from v_aluno and not (v_pessoa is not null and lower(btrim(al.nome)) = lower(btrim(v_nome))))
   $$`],
  // A aba entra nos perfis: o root e o Admin financeiro editam os valores (a configuração é só do root); os outros perfis
  // veem quando está visível para a corrente.
  [469, `update perfis set abas = abas || jsonb_build_object('transparencia', jsonb_build_object('ver', chave in ('root', 'admin_financeiro'),
     'editar', chave in ('root', 'admin_financeiro')))
   where not abas ? 'transparencia'`],
  // p = { pessoaId, cifrado, hash, por }; cifrado '' apaga.
  [475, `create or replace function cpf_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_id uuid := (p ->> 'pessoaId')::uuid;
   begin
     if not exists (select 1 from pessoas where id = v_id and saida is null) then
       raise exception 'Pessoa não encontrada.';
     end if;
     if coalesce(p ->> 'cifrado', '') = '' then
       delete from pessoas_cpf where pessoa_id = v_id;
     else
       insert into pessoas_cpf (pessoa_id, cifrado, hash, atualizado_em, atualizado_por)
       values (v_id, p ->> 'cifrado', coalesce(p ->> 'hash', ''), now(), coalesce(p ->> 'por', ''))
       on conflict (pessoa_id) do update set cifrado = excluded.cifrado, hash = excluded.hash,
         atualizado_em = now(), atualizado_por = excluded.atualizado_por;
     end if;
     return cpf_ler(p);
   end;
   $$`],
  [476, `create or replace function cpf_sem_hash(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(jsonb_build_object('pessoaId', pessoa_id, 'cifrado', cifrado)), '[]'::jsonb)
       from pessoas_cpf where hash = ''
   $$`],
  // p = { itens: [{ pessoaId, hash }] } — só preenche quem ainda está sem hash.
  [477, `create or replace function cpf_hash_definir(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update pessoas_cpf c set hash = x ->> 'hash'
       from jsonb_array_elements(coalesce(p -> 'itens', '[]'::jsonb)) x
      where c.pessoa_id = (x ->> 'pessoaId')::uuid and c.hash = '' and coalesce(x ->> 'hash', '') <> '';
     return jsonb_build_object('ok', true);
   end;
   $$`],
  // Quem tem esse CPF (p = { hash }): pessoa ativa da corrente ou aluno ativo, no mesmo formato de login_candidatos.
  [478, `create or replace function cadastro_por_cpf(p jsonb)
   returns jsonb language sql stable as $$
     with c as (
       select 2 as ordem, 'corrente' as tipo, pe.id, pe.nome, pe.pin_hash as hash, pe.pin_versao as versao, 'pin:' || pe.id::text as chave,
              celular_chave(pe.perfil -> 'info' ->> 'celular') as cel_cad, lower(btrim(coalesce(pe.perfil -> 'info' ->> 'email', ''))) as email_cad
         from pessoas_cpf x join pessoas pe on pe.id = x.pessoa_id
        where pe.saida is null and x.hash <> '' and x.hash = p ->> 'hash'
       union all
       select 3, 'aluno', al.id, al.nome, al.pin_hash, al.pin_versao, 'pina:' || al.id::text,
              celular_chave(al.perfil -> 'info' ->> 'celular'), lower(btrim(coalesce(al.perfil -> 'info' ->> 'email', '')))
         from alunos_cpf x join alunos al on al.id = x.aluno_id
        where al.saida is null and x.hash <> '' and x.hash = p ->> 'hash'
     )
     select coalesce(jsonb_agg(jsonb_build_object('tipo', c.tipo, 'id', c.id, 'nome', c.nome, 'hash', c.hash, 'versao', c.versao,
              'chave', c.chave, 'celular', c.cel_cad, 'email', c.email_cad,
              'bloqueado', exists (select 1 from login_falhas f where f.email = c.chave and f.bloqueado_ate > now()))
              order by c.ordem, lower(c.nome)), '[]'::jsonb)
       from c
   $$`],
  // ================================================== v132: aba Oferendas mais leve
  // ================================================== v133: Ervas vira sub-aba de Oferendas; o perfil Admin ervas sai
  // O Admin oferendas passa a administrar as ervas e recebe quem era do Admin ervas; depois o Admin ervas é apagado.
  // Só enquanto o Admin ervas existir: se o root mudar o Admin oferendas depois, a migração não desfaz.
  [494, `update perfis set abas = abas || jsonb_build_object('ervas', jsonb_build_object('ver', true, 'editar', true))
    where chave = 'admin_oferendas' and exists (select 1 from perfis where chave = 'admin_ervas')`],
  // A versão da sessão muda: quem estava logado com o perfil antigo entra de novo, já com o novo.
  [495, `update usuarios set papel = 'admin_oferendas', sessao_versao = sessao_versao + 1 where papel = 'admin_ervas'`],
  [496, `delete from perfis where chave = 'admin_ervas'`],
  // Hash do CPF de cada pessoa ativa da corrente (para ligar a cobrança à pessoa sem decifrar).
  [507, `create or replace function cpf_hashes(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(jsonb_build_object('pessoaId', c.pessoa_id, 'hash', c.hash)), '[]'::jsonb)
       from pessoas_cpf c join pessoas pe on pe.id = c.pessoa_id where pe.saida is null and c.hash <> ''
   $$`],
  [543, `drop trigger if exists diario_usuario_apagado on usuarios`],
  [544, `create trigger diario_usuario_apagado after delete on usuarios for each row execute function diario_apagar_trg('u:')`],
  [574, `create or replace function cadastros_login(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object(
       'turmaConsulentes', turma_consulentes_id(),
       'turmaOferenda', turma_oferenda_id(),
       'novos', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'nome', a.nome, 'em', a.autocadastro_em,
                   'celular', coalesce(a.perfil -> 'info' ->> 'celular', ''), 'email', coalesce(a.perfil -> 'info' ->> 'email', ''))
                   order by a.autocadastro_em desc)
                 from alunos a where a.saida is null and a.autocadastro_em is not null and a.turma_id is null), '[]'::jsonb),
       'consulentes', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'nome', a.nome, 'em', a.autocadastro_em,
                   'celular', coalesce(a.perfil -> 'info' ->> 'celular', ''), 'email', coalesce(a.perfil -> 'info' ->> 'email', ''))
                   order by lower(a.nome))
                 from alunos a where a.saida is null and a.turma_id = (select turma_consulentes_id())), '[]'::jsonb),
       'oferenda', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'nome', a.nome, 'em', a.autocadastro_em,
                   'celular', coalesce(a.perfil -> 'info' ->> 'celular', ''), 'email', coalesce(a.perfil -> 'info' ->> 'email', ''))
                   order by lower(a.nome))
                 from alunos a where a.saida is null and a.turma_id = (select turma_oferenda_id())), '[]'::jsonb))
   $$`],
  // ---------- v180: perfil para quem já é da corrente, sem e-mail e senha próprios ----------
  // Admin root → Acessos e perfis só põe num perfil quem já está em Pessoas. A pessoa entra como sempre (e-mail,
  // celular ou CPF e a senha de números) e o login já abre a sessão do perfil (api/auth sessaoDe). Usuário sem e-mail
  // e sem senha é esse caso; os de e-mail e senha de antes continuam valendo.
  [651, `alter table usuarios alter column email drop not null`],
  [652, `alter table usuarios alter column senha_hash drop not null`],
  // Para quem entra pela senha da corrente, a versão da sessão soma a da senha: o root limpar a senha derruba a sessão
  // do perfil, como derruba a da corrente.
  [653, `create or replace function usuario_json(u usuarios)
   returns jsonb language sql stable as $$
     select jsonb_build_object('id', u.id, 'nome', coalesce((select nome from pessoas where id = u.pessoa_id), u.nome),
                               'pessoaId', u.pessoa_id, 'email', u.email, 'papel', u.papel,
                               'papelNome', (select nome from perfis where chave = u.papel),
                               'abas', (select abas from perfis where chave = u.papel),
                               'sessaoVersao', u.sessao_versao + case when u.email is null
                                 then coalesce((select pin_versao from pessoas where id = u.pessoa_id), 0) else 0 end,
                               'criadoEm', u.criado_em);
   $$`],
  // usuarioId: a pessoa tem um perfil (Acessos e perfis); o login da corrente abre a sessão desse perfil.
  [654, `create or replace function corrente_sessao(p jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object('nome', pe.nome, 'pinVersao', pe.pin_versao, 'temSenha', pe.pin_hash is not null,
                               'abas', (select abas from perfis where chave = 'corrente'),
                               'papelNome', (select nome from perfis where chave = 'corrente'),
                               'usuarioId', (select id from usuarios where pessoa_id = pe.id))
     from pessoas pe where pe.id = (p ->> 'pessoaId')::uuid
   $$`],
  [713, `delete from perfis where chave = 'usuario' and not exists (select 1 from usuarios where papel = 'usuario')`],
  // ================================================== v243: o ex-aluno entra no app como os alunos
  // Para criar a senha sem estar logado: o e-mail confirma quem entrou pelo celular, e o celular quem entrou pelo e-mail.
  [1000, `create or replace function login_candidatos(p jsonb)
   returns jsonb language sql stable as $$
     with k as (select lower(btrim(coalesce(p ->> 'email', ''))) as email, coalesce(p ->> 'celular', '') as cel),
     c as (
       select 1 as ordem, 'usuario' as tipo, u.id, u.nome, u.senha_hash as hash, 0 as versao, u.email as chave,
              '' as cel_cad, u.email as email_cad
         from usuarios u, k where k.email <> '' and u.email = k.email
       union all
       select 2, 'corrente', pe.id, pe.nome, pe.pin_hash, pe.pin_versao, 'pin:' || pe.id::text,
              celular_chave(pe.perfil -> 'info' ->> 'celular'), lower(btrim(coalesce(pe.perfil -> 'info' ->> 'email', '')))
         from pessoas pe, k where pe.saida is null
          and ((k.email <> '' and lower(btrim(pe.perfil -> 'info' ->> 'email')) = k.email)
            or (k.cel <> '' and celular_chave(pe.perfil -> 'info' ->> 'celular') = k.cel))
       union all
       select 3, 'aluno', al.id, al.nome, al.pin_hash, al.pin_versao, 'pina:' || al.id::text,
              celular_chave(al.perfil -> 'info' ->> 'celular'), lower(btrim(coalesce(al.perfil -> 'info' ->> 'email', '')))
         from alunos al, k where al.apagado_em is null
          and ((k.email <> '' and lower(btrim(al.perfil -> 'info' ->> 'email')) = k.email)
            or (k.cel <> '' and celular_chave(al.perfil -> 'info' ->> 'celular') = k.cel))
     )
     select coalesce(jsonb_agg(jsonb_build_object('tipo', c.tipo, 'id', c.id, 'nome', c.nome, 'hash', c.hash, 'versao', c.versao,
              'chave', c.chave, 'celular', c.cel_cad, 'email', c.email_cad,
              'bloqueado', exists (select 1 from login_falhas f where f.email = c.chave and f.bloqueado_ate > now()))
              order by c.ordem, lower(c.nome)), '[]'::jsonb)
       from c
   $$`],
  // Quem tem esse CPF (p = { hash }): pessoa ativa da corrente ou aluno (ou ex-aluno), no mesmo formato de login_candidatos.
  [1001, `create or replace function cadastro_por_cpf(p jsonb)
   returns jsonb language sql stable as $$
     with c as (
       select 2 as ordem, 'corrente' as tipo, pe.id, pe.nome, pe.pin_hash as hash, pe.pin_versao as versao, 'pin:' || pe.id::text as chave,
              celular_chave(pe.perfil -> 'info' ->> 'celular') as cel_cad, lower(btrim(coalesce(pe.perfil -> 'info' ->> 'email', ''))) as email_cad
         from pessoas_cpf x join pessoas pe on pe.id = x.pessoa_id
        where pe.saida is null and x.hash <> '' and x.hash = p ->> 'hash'
       union all
       select 3, 'aluno', al.id, al.nome, al.pin_hash, al.pin_versao, 'pina:' || al.id::text,
              celular_chave(al.perfil -> 'info' ->> 'celular'), lower(btrim(coalesce(al.perfil -> 'info' ->> 'email', '')))
         from alunos_cpf x join alunos al on al.id = x.aluno_id
        where al.apagado_em is null and x.hash <> '' and x.hash = p ->> 'hash'
     )
     select coalesce(jsonb_agg(jsonb_build_object('tipo', c.tipo, 'id', c.id, 'nome', c.nome, 'hash', c.hash, 'versao', c.versao,
              'chave', c.chave, 'celular', c.cel_cad, 'email', c.email_cad,
              'bloqueado', exists (select 1 from login_falhas f where f.email = c.chave and f.bloqueado_ate > now()))
              order by c.ordem, lower(c.nome)), '[]'::jsonb)
       from c
   $$`],
  // ================================================== v259: perfil Ex-alunos
  // O perfil entra pela lista dos perfis padrão (item 91). Uma vez só, copia o que o root já tinha marcado em Alunos,
  // para ninguém perder nem ganhar aba.
  [1073, `do $$
   begin
     if not exists (select 1 from sistema where chave = 'v259_perfil_ex_aluno') then
       update perfis set abas = (select abas from perfis where chave = 'aluno')
        where chave = 'ex_aluno' and exists (select 1 from perfis where chave = 'aluno');
       insert into sistema (chave, valor) values ('v259_perfil_ex_aluno', 'ok') on conflict (chave) do nothing;
     end if;
   end;
   $$`],
  // ================================================== v266: Esqueci a senha pelo WhatsApp
  // Uma linha por pedido respondido (a pessoa escreve para o número da casa e o app responde com o código).
  // hash '' = pedido respondido sem código (celular em mais de um cadastro). mensagem é o id da Meta: ela repete a entrega.
  [1093, `create table if not exists senha_codigos (
     id          uuid primary key default gen_random_uuid(),
     celular     text not null,
     mensagem    text not null unique,
     hash        text not null default '',
     tentativas  integer not null default 0,
     criado_em   timestamptz not null default now(),
     expira_em   timestamptz not null
   )`],
  [1094, `create index if not exists senha_codigos_celular on senha_codigos (celular, criado_em desc)`],
  // De quem é o celular: { pessoas: quantas pessoas diferentes, tipo, id, nome }. A mesma pessoa (mesmo nome) na corrente
  // e em Alunos conta uma vez, e vale a corrente, como no login.
  [1095, `create or replace function senha_celular_dono(p jsonb)
   returns jsonb language sql stable as $$
     with c as (
       select x, o from jsonb_array_elements(login_candidatos(jsonb_build_object('celular', p ->> 'celular'))) with ordinality t(x, o)
        where coalesce(p ->> 'celular', '') <> '' and x ->> 'tipo' in ('corrente', 'aluno')
     )
     select jsonb_build_object('pessoas', (select count(distinct lower(btrim(x ->> 'nome'))) from c))
         || coalesce((select jsonb_build_object('tipo', x ->> 'tipo', 'id', x ->> 'id', 'nome', x ->> 'nome') from c order by o limit 1), '{}'::jsonb)
   $$`],
  // p = { celular, mensagem, hash, minutos, porHora, porMes } → { status: 'ok' | 'varios' | 'sem' | 'repetido' | 'limite' }.
  // Só 'ok' e 'varios' são respondidos. porMes segura as respostas dentro da cota gratuita da Meta.
  [1096, `create or replace function senha_codigo_criar(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_cel text := p ->> 'celular'; v_pessoas int;
   begin
     v_pessoas := (senha_celular_dono(p) ->> 'pessoas')::int;
     if v_pessoas = 0 then return jsonb_build_object('status', 'sem'); end if;
     perform pg_advisory_xact_lock(hashtext('senha_codigos'));
     delete from senha_codigos where criado_em < now() - interval '31 days';
     if exists (select 1 from senha_codigos where mensagem = p ->> 'mensagem') then
       return jsonb_build_object('status', 'repetido');
     end if;
     if (select count(*) from senha_codigos where celular = v_cel and criado_em > now() - interval '1 hour') >= (p ->> 'porHora')::int
        or (select count(*) from senha_codigos) >= (p ->> 'porMes')::int then
       return jsonb_build_object('status', 'limite');
     end if;
     -- O código novo cancela o anterior.
     update senha_codigos set hash = '' where celular = v_cel and hash <> '';
     insert into senha_codigos (celular, mensagem, hash, expira_em)
     values (v_cel, p ->> 'mensagem', case when v_pessoas = 1 then p ->> 'hash' else '' end,
             now() + make_interval(mins => (p ->> 'minutos')::int));
     return jsonb_build_object('status', case when v_pessoas = 1 then 'ok' else 'varios' end);
   end;
   $$`],
  // Conta a tentativa antes de conferir: duas ao mesmo tempo não passam do limite. p = { celular, max } → { id, hash } ou {}.
  [1097, `create or replace function senha_codigo_tentar(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_id uuid; v_hash text;
   begin
     update senha_codigos set tentativas = tentativas + 1
      where celular = p ->> 'celular' and hash <> '' and expira_em > now() and tentativas < (p ->> 'max')::int
     returning id, hash into v_id, v_hash;
     if v_id is null then return '{}'::jsonb; end if;
     return jsonb_build_object('id', v_id, 'hash', v_hash);
   end;
   $$`],
  // Código conferido no servidor: gasta (uma vez só) e grava a senha nova, que derruba as sessões e tira o bloqueio.
  // p = { id, celular, pinHash } → { tipo, id, nome, versao } ou {} (já usado, trocado ou o cadastro mudou).
  [1098, `create or replace function senha_codigo_usar(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_dono jsonb; v_r jsonb;
   begin
     update senha_codigos set hash = '' where id = (p ->> 'id')::uuid and celular = p ->> 'celular' and hash <> '' and expira_em > now();
     if not found then return '{}'::jsonb; end if;
     v_dono := senha_celular_dono(p);
     if (v_dono ->> 'pessoas')::int <> 1 then return '{}'::jsonb; end if;
     if v_dono ->> 'tipo' = 'corrente' then
       v_r := pin_definir(jsonb_build_object('pessoaId', v_dono ->> 'id', 'pinHash', p ->> 'pinHash'));
     else
       v_r := aluno_pin_definir(jsonb_build_object('alunoId', v_dono ->> 'id', 'pinHash', p ->> 'pinHash'));
     end if;
     return (v_dono - 'pessoas') || jsonb_build_object('versao', v_r -> 'pinVersao');
   end;
   $$`],
  // ================================================== v273: a aba Eventos inteira visível ou não (o root liga e desliga)
  // Sem a chave, visível. p = { visivel }
  [1118, `create or replace function eventos_aba_publicar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into sistema (chave, valor) values ('eventos_aba_visivel', case when (p ->> 'visivel')::boolean then 'true' else 'false' end)
     on conflict (chave) do update set valor = excluded.valor;
     return jsonb_build_object('visivel', (p ->> 'visivel')::boolean);
   end;
   $$`],
  // ================================================== v274: bloquear o acesso de alguém da corrente (como o do aluno)
  [1120, `alter table pessoas add column if not exists bloqueado boolean not null default false`],
  // p = { pessoaId } ou { id } (o usuário, para quem entra com um perfil). O admin root nunca fica bloqueado.
  [1121, `create or replace function pessoa_bloqueada(p jsonb)
   returns jsonb language sql stable as $$
     select to_jsonb(exists (
       select 1 from pessoas pe
       where pe.bloqueado
         and pe.id = coalesce(nullif(p ->> 'pessoaId', '')::uuid, (select u.pessoa_id from usuarios u where u.id = nullif(p ->> 'id', '')::uuid))
         and not exists (select 1 from usuarios u where u.pessoa_id = pe.id and u.papel = 'root')))
   $$`],
  // Quem está sem acesso. Fica fora de pessoas_listar, que a corrente inteira recebe.
  [1122, `create or replace function pessoas_bloqueadas(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object('bloqueados', coalesce((select jsonb_agg(id order by lower(nome)) from pessoas where bloqueado and saida is null), '[]'::jsonb))
   $$`],
  // p = { id, bloqueado }
  [1123, `create or replace function pessoa_bloquear(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_bloquear boolean := coalesce((p ->> 'bloqueado')::boolean, false);
   begin
     if v_bloquear and exists (select 1 from usuarios where pessoa_id = (p ->> 'id')::uuid and papel = 'root') then
       raise exception 'O admin root não pode ser bloqueado.';
     end if;
     update pessoas set bloqueado = v_bloquear where id = (p ->> 'id')::uuid and saida is null;
     if not found then raise exception 'Pessoa não encontrada.'; end if;
     return pessoas_bloqueadas();
   end;
   $$`],
  // A sessão (api/_lib/sessao.js), os módulos desligados e se a aba Eventos está oculta numa ida só.
  // p = { tipo: 'aluno' | 'corrente' | 'usuario', id | pessoaId }
  [1124, `create or replace function sessao_ler(p jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object('registro', case p ->> 'tipo' when 'aluno' then aluno_acesso(p) when 'corrente' then corrente_sessao(p) else usuario_obter(p) end,
                               'bloqueado', case when p ->> 'tipo' = 'aluno' then 'false'::jsonb else pessoa_bloqueada(p) end,
                               'desligados', modulos_desligados(),
                               'eventosOcultos', coalesce((select valor = 'false' from sistema where chave = 'eventos_aba_visivel'), false))
   $$`],
];
