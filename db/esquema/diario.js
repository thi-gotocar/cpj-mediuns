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
  // ================================================== v275: pedido de treino (sub-aba Treinos)
  // Fora do diário: é a única parte dos Treinos que o root lê. Um pedido aberto por pessoa; cancelar apaga. Concluído, a dor,
  // a observação e a resposta são apagadas na hora, e o resto depois de 90 dias. dados e resposta vêm limpos (shared/treinoPedido.js).
  [1125, `create table if not exists treinos_pedidos (
     id            uuid primary key default gen_random_uuid(),
     chave         text not null,
     nome          text not null default '',
     dados         jsonb not null,
     situacao      text not null default 'novo' check (situacao in ('novo', 'andamento', 'enviado', 'concluido')),
     resposta      jsonb,
     fim           text,
     criado_em     timestamptz not null default now(),
     atualizado_em timestamptz not null default now()
   )`],
  [1126, `create unique index if not exists treinos_pedidos_aberto on treinos_pedidos (chave) where situacao <> 'concluido'`],
  // Aparelhos que pediram o aviso. adm: os do root (chegou pedido); os outros, os de quem pediu (chegou o treino).
  // pendente: o próximo aviso que chegar ao aparelho é este (o push vai sem conteúdo; veja push_tipo).
  [1127, `create table if not exists treinos_push (
     endpoint  text not null,
     adm       boolean not null,
     chave     text not null,
     pendente  boolean not null default false,
     criado_em timestamptz not null default now(),
     primary key (endpoint, adm)
   )`],
  [1128, `create or replace function treinos_push_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if coalesce((p ->> 'remover')::boolean, false) then
       delete from treinos_push where endpoint = p ->> 'endpoint' and adm = (p ->> 'adm')::boolean;
     else
       insert into treinos_push (endpoint, adm, chave) values (p ->> 'endpoint', (p ->> 'adm')::boolean, p ->> 'chave')
       on conflict (endpoint, adm) do update set chave = excluded.chave;
     end if;
     return jsonb_build_object('ok', true);
   end;
   $$`],
  // O pedido aberto da pessoa, ou null.
  [1129, `create or replace function treinos_pedido_meu(p jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object('id', id, 'situacao', situacao, 'dados', dados, 'resposta', resposta, 'criadoEm', criado_em)
       from treinos_pedidos where chave = p ->> 'chave' and situacao <> 'concluido'
   $$`],
  // Os do root: os abertos (mais antigos primeiro) e os últimos concluídos. adm false: null, sem ler a tabela.
  [1130, `create or replace function treinos_pedidos(p jsonb)
   returns jsonb language sql stable as $$
     select case when (p ->> 'adm')::boolean then
       coalesce((select jsonb_agg(jsonb_build_object('id', id, 'nome', nome, 'situacao', situacao, 'dados', dados, 'resposta', resposta, 'criadoEm', criado_em) order by criado_em)
         from treinos_pedidos where situacao <> 'concluido'), '[]'::jsonb)
       || coalesce((select jsonb_agg(x.j order by x.atualizado_em desc) from (
         select atualizado_em, jsonb_build_object('id', id, 'nome', nome, 'situacao', situacao, 'dados', dados, 'fim', fim, 'criadoEm', criado_em) as j
           from treinos_pedidos where situacao = 'concluido' order by atualizado_em desc limit 20) x), '[]'::jsonb) end
   $$`],
  // p = { chave, nome, dados } → { pedido, avisar: aparelhos do root }
  [1131, `create or replace function treinos_pedido_criar(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_avisar jsonb;
   begin
     delete from treinos_pedidos where situacao = 'concluido' and atualizado_em < now() - interval '90 days';
     insert into treinos_pedidos (chave, nome, dados) values (p ->> 'chave', coalesce(p ->> 'nome', ''), p -> 'dados')
     on conflict (chave) where situacao <> 'concluido' do nothing;
     if not found then raise exception 'Você já tem um pedido aberto.'; end if;
     with m as (update treinos_push set pendente = true where adm returning endpoint) select jsonb_agg(endpoint) into v_avisar from m;
     return jsonb_build_object('pedido', treinos_pedido_meu(p), 'avisar', coalesce(v_avisar, '[]'::jsonb));
   end;
   $$`],
  // A própria pessoa: p = { chave, id, fim }. cancelar apaga o que ainda não foi respondido; usou ou dispensou conclui o respondido.
  [1132, `create or replace function treinos_pedido_fechar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if p ->> 'fim' = 'cancelar' then
       delete from treinos_pedidos where id = (p ->> 'id')::uuid and chave = p ->> 'chave' and situacao in ('novo', 'andamento');
     else
       update treinos_pedidos set situacao = 'concluido', fim = p ->> 'fim', dados = dados - 'dor' - 'obs', resposta = null, atualizado_em = now()
        where id = (p ->> 'id')::uuid and chave = p ->> 'chave' and situacao = 'enviado';
     end if;
     return jsonb_build_object('pedido', treinos_pedido_meu(p));
   end;
   $$`],
  // O root: p = { id, resposta } envia (ou corrige o que ainda não foi usado); sem resposta, marca que está atendendo.
  // → { pedidos, avisar: aparelhos da pessoa }
  [1133, `create or replace function treinos_pedido_atender(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_chave text;
     v_avisar jsonb;
   begin
     if p ? 'resposta' then
       update treinos_pedidos set situacao = 'enviado', resposta = p -> 'resposta', atualizado_em = now()
        where id = (p ->> 'id')::uuid and situacao <> 'concluido' returning chave into v_chave;
       if v_chave is null then raise exception 'Este pedido foi cancelado ou já foi concluído. Abra a sub-aba de novo.'; end if;
       with m as (update treinos_push set pendente = true where not adm and chave = v_chave returning endpoint) select jsonb_agg(endpoint) into v_avisar from m;
     else
       update treinos_pedidos set situacao = 'andamento', atualizado_em = now() where id = (p ->> 'id')::uuid and situacao = 'novo';
     end if;
     return jsonb_build_object('pedidos', treinos_pedidos('{"adm":true}'::jsonb), 'avisar', coalesce(v_avisar, '[]'::jsonb));
   end;
   $$`],
  // ================================================== v276: competições dos Treinos
  // O root cria e só entra quem quiser. O número de cada um é somado dos registros dele na hora da leitura, só de quem entrou e
  // só no período; nada é copiado. Regras em shared/treinoDisputa.js. Some 30 dias depois do fim (apagada na criação de outra).
  [1137, `create table if not exists treinos_disputas (
     id        uuid primary key default gen_random_uuid(),
     nome      text not null,
     tp        text not null check (tp in ('corrida', 'caminhada', 'dias')),
     ini       date not null,
     fim       date not null,
     criado_em timestamptz not null default now()
   )`],
  [1138, `create table if not exists treinos_disputas_gente (
     disputa uuid not null references treinos_disputas (id) on delete cascade,
     chave   text not null,
     nome    text not null default '',
     primary key (disputa, chave)
   )`],
  // ================================================== v277: desafios criados pelas pessoas
  // autor vazio: criada pelo root, publicada na hora. A de uma pessoa aguarda o root publicar ou recusar.
  [1144, `alter table treinos_disputas
     add column if not exists descricao  text not null default '',
     add column if not exists regras     text not null default '',
     add column if not exists premio     text not null default '',
     add column if not exists autor      text,
     add column if not exists autor_nome text not null default '',
     add column if not exists situacao   text not null default 'publicada' check (situacao in ('aguardando', 'publicada', 'recusada'))`],
  // Desligado (o começo), só o root vê e cria; ligar mostra para quem vê os Treinos.
  [1145, `create or replace function treinos_disputas_publicada(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select to_jsonb(coalesce((select valor = 'true' from sistema where chave = 'treinos_disputas_publicada'), false))
   $$`],
  // p = { nome, tp, ini, fim, descricao, regras, premio, autorNome, chave, adm, hoje } → a lista
  [1146, `create or replace function treinos_disputa_criar(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_adm boolean := (p ->> 'adm')::boolean;
   begin
     delete from treinos_disputas where fim < (p ->> 'hoje')::date - 30;
     if v_adm then
       perform treinos_disputa_vaga(p);
     else
       delete from treinos_disputas where autor = p ->> 'chave' and situacao = 'recusada';
       if exists (select 1 from treinos_disputas where autor = p ->> 'chave' and fim >= (p ->> 'hoje')::date) then
         raise exception 'Você já tem um desafio aberto. Espere terminar ou exclua o atual.';
       end if;
     end if;
     insert into treinos_disputas (nome, tp, ini, fim, descricao, regras, premio, autor, autor_nome, situacao)
     values (p ->> 'nome', p ->> 'tp', (p ->> 'ini')::date, (p ->> 'fim')::date, coalesce(p ->> 'descricao', ''), coalesce(p ->> 'regras', ''), coalesce(p ->> 'premio', ''),
       case when not v_adm then p ->> 'chave' end, case when v_adm then '' else coalesce(p ->> 'autorNome', '') end, case when v_adm then 'publicada' else 'aguardando' end);
     return treinos_disputas_ver(p);
   end;
   $$`],
  // O limite de abertas segura o custo da leitura (o placar é somado a cada abertura).
  [1147, `create or replace function treinos_disputa_vaga(p jsonb)
   returns void language plpgsql as $$
   begin
     if (select count(*) from treinos_disputas where situacao = 'publicada' and fim >= (p ->> 'hoje')::date) >= 8 then
       raise exception 'Já há 8 competições abertas. Espere uma terminar ou exclua uma.';
     end if;
   end;
   $$`],
  // Só o root: p = { id, publicar, chave, adm, hoje } → a lista
  [1148, `create or replace function treinos_disputa_publicar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if (p ->> 'publicar')::boolean then perform treinos_disputa_vaga(p); end if;
     update treinos_disputas set situacao = case when (p ->> 'publicar')::boolean then 'publicada' else 'recusada' end
      where id = (p ->> 'id')::uuid and situacao = 'aguardando' and (fim >= (p ->> 'hoje')::date or not (p ->> 'publicar')::boolean);
     if not found then raise exception 'Este desafio foi excluído, já foi respondido ou o prazo dele passou.'; end if;
     return treinos_disputas_ver(p);
   end;
   $$`],
  // A própria pessoa: p = { id, entrar, nome, chave, adm, hoje } → a lista. Sair vale mesmo depois do fim.
  [1149, `create or replace function treinos_disputa_entrar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if (p ->> 'entrar')::boolean then
       if not exists (select 1 from treinos_disputas where id = (p ->> 'id')::uuid and situacao = 'publicada' and fim >= (p ->> 'hoje')::date) then
         raise exception 'Esta competição já terminou ou foi excluída.';
       end if;
       insert into treinos_disputas_gente (disputa, chave, nome) values ((p ->> 'id')::uuid, p ->> 'chave', coalesce(p ->> 'nome', ''))
       on conflict (disputa, chave) do nothing;
     else
       delete from treinos_disputas_gente where disputa = (p ->> 'id')::uuid and chave = p ->> 'chave';
     end if;
     return treinos_disputas_ver(p);
   end;
   $$`],
  // O root exclui qualquer uma; a pessoa, a que ela criou.
  [1150, `create or replace function treinos_disputa_excluir(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     delete from treinos_disputas where id = (p ->> 'id')::uuid and ((p ->> 'adm')::boolean or autor = p ->> 'chave');
     return treinos_disputas_ver(p);
   end;
   $$`],
  // Cadastro apagado de vez: o pedido, os aparelhos e as competições dele vão junto com o diário.
  // O desafio publicado fica, sem o nome de quem criou: tem gente participando.
  [1151, `create or replace function diario_apagar_trg()
   returns trigger language plpgsql as $$
   begin
     delete from diario where chave = tg_argv[0] || old.id::text;
     delete from diario_fotos where chave = tg_argv[0] || old.id::text;
     delete from diario_curtidas where chave = tg_argv[0] || old.id::text;
     delete from treinos_pedidos where chave = tg_argv[0] || old.id::text;
     delete from treinos_push where chave = tg_argv[0] || old.id::text;
     delete from treinos_disputas_gente where chave = tg_argv[0] || old.id::text;
     delete from treinos_disputas where autor = tg_argv[0] || old.id::text and situacao <> 'publicada';
     update treinos_disputas set autor = null, autor_nome = '' where autor = tg_argv[0] || old.id::text;
     return old;
   end;
   $$`],
  [1153, `create or replace function treinos_disputas_publicar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into sistema (chave, valor) values ('treinos_disputas_publicada', case when (p ->> 'publicada')::boolean then 'true' else 'false' end)
     on conflict (chave) do update set valor = excluded.valor;
     return jsonb_build_object('desafios', treinos_disputas_publicada(), 'disputas', treinos_disputas_ver(p));
   end;
   $$`],
  // Foto do dia, o comprovante do desafio: uma por participante e por dia, só do dia de hoje. A imagem é apagada 7 dias depois (na
  // próxima vez que alguém abre ou manda foto), para o banco não crescer; a linha fica, para contar os dias com foto. Sair do desafio
  // ou excluir o desafio apaga tudo.
  [1154, `create table if not exists treinos_disputas_fotos (
     id      uuid primary key default gen_random_uuid(),
     disputa uuid not null,
     chave   text not null,
     data    date not null,
     foto    text,
     vale    boolean not null default false,
     unique (disputa, chave, data),
     foreign key (disputa, chave) references treinos_disputas_gente (disputa, chave) on delete cascade
   )`],
  // Joinhas: a foto vale com 3 de outros participantes; com menos de 4 no desafio, com a de todos os outros (treinos_disputa_precisa).
  // Quem sai leva as joinhas, mas a foto que já valeu continua valendo.
  [1160, `create table if not exists treinos_disputas_joinhas (
     foto    uuid not null references treinos_disputas_fotos (id) on delete cascade,
     disputa uuid not null,
     chave   text not null,
     primary key (foto, chave),
     foreign key (disputa, chave) references treinos_disputas_gente (disputa, chave) on delete cascade
   )`],
  // p = { id: disputa, chave, adm, hoje } → { fotos: [{ id, nome, data, eu, tem, vale, joinhas, dei }], precisa }, sem as imagens. Só para participantes e o root;
  // com o interruptor desligado, cada um só vê as suas.
  [1155, `create or replace function treinos_disputa_fotos(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_id uuid := (p ->> 'id')::uuid;
     v_precisa int;
     v_ve boolean;
   begin
     select greatest(1, least(3, count(*) - 1)) into v_precisa from treinos_disputas_gente where disputa = v_id;
     update treinos_disputas_fotos f set vale = true
      where f.disputa = v_id and not f.vale and f.foto is not null and (select count(*) from treinos_disputas_joinhas k where k.foto = f.id) >= v_precisa;
     update treinos_disputas_fotos set foto = null where foto is not null and data <= (p ->> 'hoje')::date - 7;
     v_ve := treinos_disputas_publicada() = 'true'::jsonb and ((p ->> 'adm')::boolean
       or exists (select 1 from treinos_disputas_gente where disputa = v_id and chave = p ->> 'chave'));
     return jsonb_build_object('precisa', v_precisa, 'fotos', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'nome', g.nome, 'data', to_char(f.data, 'YYYY-MM-DD'),
         'eu', f.chave = p ->> 'chave', 'tem', f.foto is not null, 'vale', f.vale,
         'joinhas', (select count(*) from treinos_disputas_joinhas k where k.foto = f.id),
         'dei', exists (select 1 from treinos_disputas_joinhas k where k.foto = f.id and k.chave = p ->> 'chave')) order by f.data desc, g.nome), '[]'::jsonb)
       from treinos_disputas_fotos f join treinos_disputas_gente g on g.disputa = f.disputa and g.chave = f.chave
      where f.disputa = v_id and (v_ve or f.chave = p ->> 'chave')));
   end;
   $$`],
  // p = { id: foto, chave, adm, hoje } → a imagem em base64, ou null
  [1156, `create or replace function treinos_disputa_foto(p jsonb)
   returns jsonb language sql stable as $$
     select to_jsonb(f.foto) from treinos_disputas_fotos f
      where f.id = (p ->> 'id')::uuid and f.data > (p ->> 'hoje')::date - 7 and (f.chave = p ->> 'chave' or (treinos_disputas_publicada() = 'true'::jsonb
        and ((p ->> 'adm')::boolean or exists (select 1 from treinos_disputas_gente g where g.disputa = f.disputa and g.chave = p ->> 'chave'))))
   $$`],
  // p = { id: disputa, foto, chave, adm, hoje } → o mesmo de treinos_disputa_fotos. com as competições. Mandar de novo no
  // mesmo dia troca a foto e zera as joinhas: elas eram da outra.
  [1157, `create or replace function treinos_disputa_foto_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if not exists (select 1 from treinos_disputas d join treinos_disputas_gente g on g.disputa = d.id and g.chave = p ->> 'chave'
                     where d.id = (p ->> 'id')::uuid and (p ->> 'hoje')::date between d.ini and d.fim) then
       raise exception 'A foto do dia é só para quem participa, enquanto o desafio está valendo.';
     end if;
     insert into treinos_disputas_fotos (disputa, chave, data, foto) values ((p ->> 'id')::uuid, p ->> 'chave', (p ->> 'hoje')::date, p ->> 'foto')
     on conflict (disputa, chave, data) do update set foto = excluded.foto, vale = false;
     delete from treinos_disputas_joinhas k using treinos_disputas_fotos f
      where k.foto = f.id and f.disputa = (p ->> 'id')::uuid and f.chave = p ->> 'chave' and f.data = (p ->> 'hoje')::date;
     return treinos_disputa_fotos_placar(p);
   end;
   $$`],
  // p = { id: foto, chave, adm, hoje }: a própria pessoa ou o root.
  [1158, `create or replace function treinos_disputa_foto_excluir(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_disputa uuid;
   begin
     delete from treinos_disputas_fotos where id = (p ->> 'id')::uuid and ((p ->> 'adm')::boolean or chave = p ->> 'chave') returning disputa into v_disputa;
     if v_disputa is null then raise exception 'Foto não encontrada.'; end if;
     return treinos_disputa_fotos_placar(p || jsonb_build_object('id', v_disputa));
   end;
   $$`],
  // p = { id: foto, dar, chave, adm, hoje }: só outro participante, enquanto a imagem existe (depois, não há o que conferir).
  [1159, `create or replace function treinos_disputa_joinha(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_disputa uuid;
   begin
     select f.disputa into v_disputa from treinos_disputas_fotos f join treinos_disputas_gente g on g.disputa = f.disputa and g.chave = p ->> 'chave'
      where f.id = (p ->> 'id')::uuid and f.chave <> p ->> 'chave' and f.foto is not null and f.data > (p ->> 'hoje')::date - 7;
     if v_disputa is null then raise exception 'A joinha é só dos outros participantes, enquanto a foto está no ar.'; end if;
     if (p ->> 'dar')::boolean then
       insert into treinos_disputas_joinhas (foto, disputa, chave) values ((p ->> 'id')::uuid, v_disputa, p ->> 'chave') on conflict (foto, chave) do nothing;
     else
       delete from treinos_disputas_joinhas where foto = (p ->> 'id')::uuid and chave = p ->> 'chave';
       if found then update treinos_disputas_fotos set vale = false where id = (p ->> 'id')::uuid; end if;   -- a leitura abaixo confere de novo
     end if;
     return treinos_disputa_fotos_placar(p || jsonb_build_object('id', v_disputa));
   end;
   $$`],
  // p = { chave, adm, hoje }. fotos: dias comprovados. O placar só vai para quem participa e para o root. O que não foi publicado só vai para quem
  // criou e, enquanto aguarda, para o root. valorDisputa faz a mesma conta na tela.
  // Interruptor desligado: só o root recebe, e sem o número dos outros (só o dele, se entrou).
  [1161, `create or replace function treinos_disputas_ver(p jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'nome', d.nome, 'tp', d.tp, 'ini', to_char(d.ini, 'YYYY-MM-DD'), 'fim', to_char(d.fim, 'YYYY-MM-DD'),
       'n', (select count(*) from treinos_disputas_gente g where g.disputa = d.id), 'participo', d.participo,
       'descricao', d.descricao, 'regras', d.regras, 'premio', d.premio, 'autor', d.autor_nome, 'meu', coalesce(d.autor = p ->> 'chave', false), 'situacao', d.situacao,
       'placar', case when d.participo or (p ->> 'adm')::boolean then (
         select coalesce(jsonb_agg(jsonb_build_object('nome', g.nome, 'eu', g.chave = p ->> 'chave',
           'fotos', (select count(*) from treinos_disputas_fotos f where f.disputa = d.id and f.chave = g.chave and f.vale), 'v', coalesce(
           case when d.tp = 'dias' then
             (select count(*) from diario r where r.chave = g.chave and r.data between d.ini and least(d.fim, (p ->> 'hoje')::date)
                and (jsonb_path_exists(r.dados, '$.treinos[*].ex[*]') or jsonb_path_exists(r.dados, '$.corridas[*]')))
           else
             (select sum((c ->> 'm')::int) from diario r, jsonb_path_query(r.dados, '$.corridas[*]') c
               where r.chave = g.chave and r.data between d.ini and least(d.fim, (p ->> 'hoje')::date) and c ->> 'tp' = d.tp)
           end, 0)) order by g.nome), '[]'::jsonb)
           from treinos_disputas_gente g where g.disputa = d.id and (d.ligada or g.chave = p ->> 'chave')) end) order by d.fim desc, d.criado_em desc), '[]'::jsonb)
       from (select x.*, v.ligada, exists (select 1 from treinos_disputas_gente e where e.disputa = x.id and e.chave = p ->> 'chave') as participo
               from treinos_disputas x, (select treinos_disputas_publicada() = 'true'::jsonb as ligada) v
              where (v.ligada or (p ->> 'adm')::boolean) and x.fim >= (p ->> 'hoje')::date - 30
                and (x.situacao = 'publicada' or x.autor = p ->> 'chave' or (x.situacao = 'aguardando' and (p ->> 'adm')::boolean))) d
   $$`],
  // As fotos e o placar. Em dois comandos: num só, o placar (stable) não veria a foto que acabou de valer.
  [1162, `create or replace function treinos_disputa_fotos_placar(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_fotos jsonb;
   begin
     v_fotos := treinos_disputa_fotos(p);
     return v_fotos || jsonb_build_object('disputas', treinos_disputas_ver(p));
   end;
   $$`],
];
