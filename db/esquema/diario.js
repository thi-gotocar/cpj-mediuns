// Migrações: Diário, galeria e Gratidão.
// Cada item é [N, comando]; N é a posição na lista MIGRACOES (db/esquema.js junta as áreas na ordem de N).

export default [
  // ================================================== v145: aba Diário
  // Um registro por pessoa e por dia (chave como nas ervas: p:, a:, u:). Os dados do dia vêm limpos do servidor
  // (shared/diario.js normalizarDia); dia sem nada é apagado. Só a própria pessoa lê e grava.
  [533, `create table if not exists diario (
     chave         text not null,
     data          date not null,
     dados         jsonb not null default '{}'::jsonb,
     atualizado_em timestamptz not null default now(),
     primary key (chave, data)
   )`],
  [534, `create or replace function diario_listar(p jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(jsonb_build_object('data', to_char(data, 'YYYY-MM-DD'), 'dados', dados) order by data), '[]'::jsonb)
       from diario where chave = p ->> 'chave'
   $$`],
  [535, `create or replace function diario_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if coalesce(p -> 'dados', '{}'::jsonb) = '{}'::jsonb then
       delete from diario where chave = p ->> 'chave' and data = (p ->> 'data')::date;
     else
       insert into diario (chave, data, dados) values (p ->> 'chave', (p ->> 'data')::date, p -> 'dados')
       on conflict (chave, data) do update set dados = excluded.dados, atualizado_em = now();
     end if;
     return jsonb_build_object('data', p ->> 'data', 'dados', coalesce(p -> 'dados', '{}'::jsonb));
   end;
   $$`],
  [536, `create or replace function diario_publicada(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select to_jsonb(coalesce((select valor = 'true' from sistema where chave = 'diario_publicada'), false))
   $$`],
  [537, `create or replace function diario_publicar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into sistema (chave, valor) values ('diario_publicada', case when (p ->> 'publicada')::boolean then 'true' else 'false' end)
     on conflict (chave) do update set valor = excluded.valor;
     return diario_publicada();
   end;
   $$`],
  // Cadastro apagado de vez (pessoa, aluno ou usuário): o diário dele vai junto.
  [538, `create or replace function diario_apagar_trg()
   returns trigger language plpgsql as $$
   begin
     delete from diario where chave = tg_argv[0] || old.id::text;
     return old;
   end;
   $$`],
  // ================================================== v147: sub-aba Pedidos com a foto do item
  // ================================================== v148: sub-aba Pedidos sem o grupo Axé
  // ================================================== v149: Diário — Galeria de fotos da corrente
  // Uma foto por pessoa (até 2 desde a v198; chave p:/a:/u:), guardada no banco (JPEG em base64, reduzida no aparelho) e curtidas.
  // Toda terça-feira (horário de Brasília) as fotos da semana anterior são apagadas: a limpeza roda a cada leitura e
  // envio, então não precisa de agendamento.
  [547, `create table if not exists diario_fotos (
     id        uuid primary key default gen_random_uuid(),
     chave     text not null unique,
     nome      text not null default '',
     descricao text not null default '',
     foto      text not null,
     criado_em timestamptz not null default now()
   )`],
  [548, `create table if not exists diario_curtidas (
     foto_id uuid not null references diario_fotos(id) on delete cascade,
     chave   text not null,
     primary key (foto_id, chave)
   )`],
  // Começo da semana da galeria: a terça-feira mais recente, 0h em Brasília.
  // p = { chave } → [{ id, nome, descricao, criadoEm, v, curtidas, curti, minha }] (mais nova primeiro)
  // p = { id, chave, admin }: a própria pessoa apaga a sua; o root, qualquer uma.
  [549, `create or replace function diario_foto_excluir(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     delete from diario_fotos where id = (p ->> 'id')::uuid and (coalesce((p ->> 'admin')::boolean, false) or chave = p ->> 'chave');
     if not found then raise exception 'Foto não encontrada.'; end if;
     return diario_fotos(p);
   end;
   $$`],
  // p = { id, chave }: curte ou descurte.
  [550, `create or replace function diario_foto_curtir(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if not exists (select 1 from diario_fotos where id = (p ->> 'id')::uuid) then raise exception 'Foto não encontrada.'; end if;
     delete from diario_curtidas where foto_id = (p ->> 'id')::uuid and chave = p ->> 'chave';
     if not found then insert into diario_curtidas (foto_id, chave) values ((p ->> 'id')::uuid, p ->> 'chave'); end if;
     return diario_fotos(p);
   end;
   $$`],
  [551, `create or replace function diario_foto(p jsonb)
   returns jsonb language sql stable as $$
     select to_jsonb(foto) from diario_fotos where id = (p ->> 'id')::uuid
   $$`],
  // Cadastro apagado de vez: o diário, a foto da galeria e as curtidas dele vão juntos.
  [552, `create or replace function diario_apagar_trg()
   returns trigger language plpgsql as $$
   begin
     delete from diario where chave = tg_argv[0] || old.id::text;
     delete from diario_fotos where chave = tg_argv[0] || old.id::text;
     delete from diario_curtidas where chave = tg_argv[0] || old.id::text;
     return old;
   end;
   $$`],
  // Orientador do Diário (sugestão de banho no card Banho): o root liga e desliga; sem a chave, fica visível.
  [553, `create or replace function diario_orientador(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select to_jsonb(coalesce((select valor = 'true' from sistema where chave = 'diario_orientador'), true))
   $$`],
  [554, `create or replace function diario_orientador_mudar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into sistema (chave, valor) values ('diario_orientador', case when (p ->> 'visivel')::boolean then 'true' else 'false' end)
     on conflict (chave) do update set valor = excluded.valor;
     return diario_orientador();
   end;
   $$`],
  // p = { chave, aba, nome }: soma uma entrada de hoje e apaga o que passou dos 3 dias.
  // Últimos 3 dias, com o nome e o grupo de hoje no cadastro: Corrente CPJ ou Curimba (pessoas), a turma do aluno
  // (ou "Alunos sem turma") e "Outros" (usuário sem cadastro).

  // ================================================== v152: galeria do Diário mais leve
  // A versão da foto (v) era um md5 da foto inteira, calculado a cada listagem: o banco lia todas as fotos.
  // Agora é uma coluna gerada, calculada só quando a foto é gravada (o mesmo valor de antes: os links não mudam).
  [557, `alter table diario_fotos add column if not exists foto_v text generated always as (substr(md5(foto), 1, 10)) stored`],
  [558, `create or replace function diario_fotos(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     perform diario_fotos_limpar();
     return coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'nome', f.nome, 'descricao', f.descricao, 'criadoEm', f.criado_em,
              'v', f.foto_v,
              'curtidas', (select count(*) from diario_curtidas c where c.foto_id = f.id),
              'curti', exists (select 1 from diario_curtidas c where c.foto_id = f.id and c.chave = p ->> 'chave'),
              'minha', f.chave = p ->> 'chave') order by f.criado_em desc)
       from diario_fotos f), '[]'::jsonb);
   end;
   $$`],
  // ---------- v179: galeria do Diário — cada foto fica 6 dias ----------
  // Antes, toda terça-feira (0h de Brasília) apagava as fotos da semana, e quem subia na segunda via a foto sumir no
  // dia seguinte. Agora cada foto fica 6 dias (144 h) desde o envio. A limpeza continua rodando a cada leitura e envio.
  [650, `create or replace function diario_fotos_limpar()
   returns void language sql as $$
     delete from diario_fotos where criado_em < now() - interval '6 days'
   $$`],
  // Galeria do Diário: até 2 fotos por pessoa (antes, 1: a chave era única). v198. Substitui a função original, lá em cima.
  [776, `alter table diario_fotos drop constraint if exists diario_fotos_chave_key`],
  [777, `create index if not exists diario_fotos_chave on diario_fotos (chave)`],
  [778, `create or replace function diario_foto_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     perform pg_advisory_xact_lock(hashtext('diario_foto:' || (p ->> 'chave')));
     perform diario_fotos_limpar();
     if (select count(*) from diario_fotos where chave = p ->> 'chave') >= 2 then
       raise exception 'Você já tem 2 fotos na galeria: exclua uma para subir outra.';
     end if;
     insert into diario_fotos (chave, nome, descricao, foto) values (p ->> 'chave', coalesce(p ->> 'nome', ''), coalesce(p ->> 'descricao', ''), p ->> 'foto');
     return diario_fotos(p);
   end;
   $$`],
  // ================================================== v210: sub-aba Gratidão 21 dias (dentro do Diário)
  // As gratidões ficam no próprio dia do diário (dados.gratidao). Aqui só o interruptor do root: começa desligado.
  [813, `create or replace function gratidao_publicada(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select to_jsonb(coalesce((select valor = 'true' from sistema where chave = 'gratidao_publicada'), false))
   $$`],
  [814, `create or replace function gratidao_publicar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into sistema (chave, valor) values ('gratidao_publicada', case when (p ->> 'publicada')::boolean then 'true' else 'false' end)
     on conflict (chave) do update set valor = excluded.valor;
     return gratidao_publicada();
   end;
   $$`],
  // ================================================== v240: Sino de Exu e Pomba Gira (aba Diário)
  // A carta fica só no aparelho da pessoa. Aqui só o interruptor do root: começa desligado.
  [980, `create or replace function sino_publicada(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select to_jsonb(coalesce((select valor = 'true' from sistema where chave = 'sino_publicada'), false))
   $$`],
  [981, `create or replace function sino_publicar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into sistema (chave, valor) values ('sino_publicada', case when (p ->> 'publicada')::boolean then 'true' else 'false' end)
     on conflict (chave) do update set valor = excluded.valor;
     return sino_publicada();
   end;
   $$`],
  // ================================================== v262: Treinos (sub-aba do Diário)
  // A ficha e os treinos ficam no próprio dia do diário (shared/treino.js). Aqui só o interruptor do root: começa desligado.
  [1079, `create or replace function treinos_publicada(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select to_jsonb(coalesce((select valor = 'true' from sistema where chave = 'treinos_publicada'), false))
   $$`],
  [1080, `create or replace function treinos_publicar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into sistema (chave, valor) values ('treinos_publicada', case when (p ->> 'publicada')::boolean then 'true' else 'false' end)
     on conflict (chave) do update set valor = excluded.valor;
     return treinos_publicada();
   end;
   $$`],
  // ================================================== v263: cadastro de treinos (exercícios com vídeo e treinos prontos)
  // Um documento só, validado no servidor (shared/treino.js catalogoTreinos): só o root edita e a tela grava ele inteiro.
  // rev: quem grava por cima de uma versão que não viu recebe o aviso, em vez de apagar o que o outro aparelho salvou.
  [1081, `create or replace function treinos_catalogo(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select coalesce((select valor::jsonb from sistema where chave = 'treinos_catalogo'), '{"rev":0,"exercicios":[],"treinos":[]}'::jsonb)
   $$`],
  [1082, `create or replace function treinos_catalogo_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   declare atual int;
   begin
     perform pg_advisory_xact_lock(hashtext('treinos_catalogo'));
     atual := (treinos_catalogo() ->> 'rev')::int;
     if atual <> (p ->> 'rev')::int then
       raise exception 'O cadastro mudou em outro aparelho. Abra a sub-aba de novo e refaça a mudança.';
     end if;
     insert into sistema (chave, valor) values ('treinos_catalogo', ((p -> 'dados') || jsonb_build_object('rev', atual + 1))::text)
     on conflict (chave) do update set valor = excluded.valor;
     return treinos_catalogo();
   end;
   $$`],
  // ================================================== v264: quem testa os Treinos com o interruptor desligado
  // Lista de chaves da pessoa ('p:<id>' da corrente, 'a:<id>' de aluno; shared/ervas.js chavePessoa).
  [1083, `create or replace function treinos_testadores(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select coalesce((select valor::jsonb from sistema where chave = 'treinos_testadores'), '[]'::jsonb)
   $$`],
  // p = { chave, incluir }: só entra pessoa ou aluno cadastrado; tirar vale também para quem já foi removido.
  [1084, `create or replace function treinos_testador_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     k text := p ->> 'chave';
     entra boolean := coalesce((p ->> 'incluir')::boolean, false);
   begin
     if entra and not exists (select 1 from pessoas where 'p:' || id::text = k union all select 1 from alunos where 'a:' || id::text = k) then
       raise exception 'Pessoa não encontrada.';
     end if;
     insert into sistema (chave, valor) values ('treinos_testadores', '[]') on conflict (chave) do nothing;
     update sistema set valor = (case when entra then (valor::jsonb - k) || jsonb_build_array(k) else valor::jsonb - k end)::text
       where chave = 'treinos_testadores';
     return treinos_testadores();
   end;
   $$`],
];
