// Migrações: giras, presença, duplas, ausências, entidades, orações, recado e tarefas.
// Cada item é [N, comando]; N é a posição na lista MIGRACOES (db/esquema.js junta as áreas na ordem de N).

export default [
  // ------------------------------------------------------------------ giras
  [18, `create table if not exists giras (
     data            date primary key,
     entidade        text not null default '' check (length(entidade) <= 120),
     atualizado_em   timestamptz not null default now(),
     atualizado_por  uuid references usuarios (id) on delete set null
   )`],
  [19, `alter table giras add column if not exists limpeza smallint check (limpeza between 1 and 7)`],
  [20, `alter table giras add column if not exists pendente_padrao boolean not null default false`],
  // v29: função do dia separada da presença: { pessoaId: 'sup' | 'na' }
  [21, `alter table giras add column if not exists papeis jsonb not null default '{}'::jsonb`],
  // v25: orixá da gira (só nas giras das linhas; vazio = não definido)
  [22, `alter table giras add column if not exists orixa text not null default '' check (length(orixa) <= 40)`],
  // v6: gira encerrada (ninguém altera até reabrir)
  [23, `alter table giras add column if not exists encerrada boolean not null default false`],
  // v7: quem foi para o Suporte ao encerrar e o status que tinha antes (volta ao reabrir)
  [24, `alter table giras add column if not exists suporte_auto jsonb not null default '{}'::jsonb`],
  // v10: quantas pessoas foram atendidas (informado ao encerrar): { preferencial, normal, passe }
  [25, `alter table giras add column if not exists atendimentos jsonb`],
  // Status na gira. Sem linha = Presente. p, na (não atende), sup, f (falta), a (ausente)
  [26, `create table if not exists presencas (
     gira_data  date not null references giras (data) on delete cascade,
     pessoa_id  uuid not null references pessoas (id) on delete cascade,
     status     text not null check (status in ('p', 'na', 'sup', 'f', 'a')),
     primary key (gira_data, pessoa_id)
   )`],
  // v27: "pendente" (presença ainda não confirmada). Nas giras novas é o padrão de quem não foi marcado;
  // nas antigas o padrão continua "presente".
  [27, `alter table presencas drop constraint if exists presencas_status_check`],
  [28, `alter table presencas add constraint presencas_status_check check (status in ('pend', 'p', 'na', 'sup', 'f', 'a'))`],
  // tipo 'cambone': pessoa_id cambona medium_id; tipo 'passe': pessoa_id é passe junto de medium_id
  [29, `create table if not exists duplas (
     id          bigint generated always as identity primary key,
     gira_data   date not null references giras (data) on delete cascade,
     tipo        text not null check (tipo in ('cambone', 'passe')),
     medium_id   uuid not null references pessoas (id) on delete cascade,
     pessoa_id   uuid not null references pessoas (id) on delete cascade,
     fixo        boolean not null default false,
     remanejado  boolean not null default false
   )`],
  [30, `create index if not exists duplas_por_gira on duplas (gira_data)`],
  // ------------------------------------------------------------------ giras
  [44, `create or replace function gira_obter(p jsonb)
   returns jsonb language sql stable as $$
     select gira_json((p ->> 'data')::date);
   $$`],
  // Salva de uma vez; só substitui o que vier em p. Pessoas que não existem mais são ignoradas.
  [45, `create or replace function gira_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_data date := (p ->> 'data')::date;
     v_user uuid := nullif(p ->> 'usuario', '')::uuid;
   begin
     -- Gira nova (não cadastrada já encerrada): quem não foi marcado fica "pendente".
     insert into giras (data, entidade, encerrada, atendimentos, limpeza, orixa, pendente_padrao, atualizado_em, atualizado_por)
     values (v_data, coalesce(p ->> 'entidade', ''), coalesce((p ->> 'encerrada')::boolean, false),
             nullif(p -> 'atendimentos', 'null'::jsonb), nullif(p ->> 'limpeza', '')::smallint, coalesce(p ->> 'orixa', ''),
             coalesce((p ->> 'pendentePadrao')::boolean, not coalesce((p ->> 'encerrada')::boolean, false)), now(), v_user)
     on conflict (data) do update set
       entidade       = case when p ? 'entidade' then coalesce(p ->> 'entidade', '') else giras.entidade end,
       encerrada      = case when p ? 'encerrada' then (p ->> 'encerrada')::boolean else giras.encerrada end,
       suporte_auto   = case when p ? 'suporteAuto' then coalesce(p -> 'suporteAuto', '{}'::jsonb) else giras.suporte_auto end,
       atendimentos   = case when p ? 'atendimentos' then nullif(p -> 'atendimentos', 'null'::jsonb) else giras.atendimentos end,
       limpeza        = case when p ? 'limpeza' then nullif(p ->> 'limpeza', '')::smallint else giras.limpeza end,
       orixa          = case when p ? 'orixa' then coalesce(p ->> 'orixa', '') else giras.orixa end,
       papeis         = case when p ? 'papeis' then coalesce(p -> 'papeis', '{}'::jsonb) else giras.papeis end,
       atualizado_em  = now(),
       atualizado_por = excluded.atualizado_por;

     if p ? 'presenca' then
       delete from presencas where gira_data = v_data;
       insert into presencas (gira_data, pessoa_id, status)
       select v_data, e.key::uuid, e.value #>> '{}'
       from jsonb_each(coalesce(p -> 'presenca', '{}'::jsonb)) e
       -- o status padrão da gira não precisa ser guardado
       where e.value #>> '{}' <> (select case when pendente_padrao then 'pend' else 'p' end from giras where data = v_data)
         and exists (select 1 from pessoas ps where ps.id = e.key::uuid);
     end if;

     if p ? 'pares' then
       delete from duplas where gira_data = v_data and tipo = 'cambone';
       insert into duplas (gira_data, tipo, medium_id, pessoa_id, fixo, remanejado)
       select v_data, 'cambone', (e ->> 'm')::uuid, (e ->> 'c')::uuid,
              coalesce((e ->> 'fixo')::boolean, false), coalesce((e ->> 'remanejado')::boolean, false)
       from jsonb_array_elements(coalesce(p -> 'pares', '[]'::jsonb)) e
       where exists (select 1 from pessoas ps where ps.id = (e ->> 'm')::uuid)
         and exists (select 1 from pessoas ps where ps.id = (e ->> 'c')::uuid);
     end if;

     if p ? 'passes' then
       delete from duplas where gira_data = v_data and tipo = 'passe';
       insert into duplas (gira_data, tipo, medium_id, pessoa_id, fixo, remanejado)
       select v_data, 'passe', (e ->> 'm')::uuid, (e ->> 'c')::uuid,
              coalesce((e ->> 'fixo')::boolean, false), coalesce((e ->> 'remanejado')::boolean, false)
       from jsonb_array_elements(coalesce(p -> 'passes', '[]'::jsonb)) e
       where exists (select 1 from pessoas ps where ps.id = (e ->> 'm')::uuid)
         and exists (select 1 from pessoas ps where ps.id = (e ->> 'c')::uuid);
     end if;

     return gira_json(v_data);
   end;
   $$`],
  [46, `create or replace function gira_excluir(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     delete from giras where data = (p ->> 'data')::date;
     return jsonb_build_object('ok', found);
   end;
   $$`],
  // v28: giras ainda em aberto, de hoje em diante, passam a usar "pendente" como padrão
  // (quem não foi marcado deixa de contar como presente até o admin confirmar).
  [85, `update giras set pendente_padrao = true where not encerrada and not pendente_padrao and data >= current_date`],
  // ================================================== v37: a pessoa declara a própria ausência (só a presença dela muda)
  [116, `create or replace function presenca_marcar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into presencas (gira_data, pessoa_id, status)
     values ((p ->> 'data')::date, (p ->> 'pessoaId')::uuid, p ->> 'status')
     on conflict (gira_data, pessoa_id) do update set status = excluded.status;
     update giras set atualizado_em = now() where data = (p ->> 'data')::date;
     return gira_obter(jsonb_build_object('data', p ->> 'data'));
   end;
   $$`],
  // ================================================== v42: escala publicada (até publicar, só quem edita a gira vê o sorteio)
  [131, `alter table giras add column if not exists publicada boolean`],
  // As giras que já existiam continuam visíveis como antes (só roda uma vez: depois não há mais nulos).
  [132, `update giras set publicada = true where publicada is null`],
  [133, `alter table giras alter column publicada set default false`],
  [134, `create or replace function gira_publicar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update giras set publicada = coalesce((p ->> 'publicada')::boolean, true), atualizado_em = now() where data = (p ->> 'data')::date;
     if not found then raise exception 'Gira não encontrada.'; end if;
     return gira_json((p ->> 'data')::date);
   end;
   $$`],
  // ================================================== v64: orações (aba Gira, logo abaixo dos Eventos)
  // Qualquer pessoa logada pede uma oração; ela vale 7 dias e depois é apagada (a cada leitura da lista).
  // autor = 'p:<pessoa>' ou 'u:<usuário>': quem pediu pode excluir (o admin também).
  [190, `create table if not exists oracoes (
     id         uuid primary key default gen_random_uuid(),
     texto      text not null check (length(btrim(texto)) between 1 and 200),
     autor      text not null,
     autor_nome text not null default '',
     criado_em  timestamptz not null default now()
   )`],
  [191, `create or replace function oracao_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into oracoes (texto, autor, autor_nome) values (btrim(p ->> 'texto'), p ->> 'autor', coalesce(p ->> 'autorNome', ''));
     return oracoes_listar();
   end;
   $$`],
  // p = { id, autor, admin } — quem não é admin só exclui a própria.
  [192, `create or replace function oracao_excluir(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     delete from oracoes where id = (p ->> 'id')::uuid and (coalesce((p ->> 'admin')::boolean, false) or autor = p ->> 'autor');
     if not found then raise exception 'Oração não encontrada, ou só quem pediu pode excluir.'; end if;
     return oracoes_listar();
   end;
   $$`],
  // ================================================== v65: reação nas orações (🕯️ "acendi uma vela")
  // Uma por pessoa em cada oração; tocar de novo tira. Somem junto com a oração.
  [193, `create table if not exists oracoes_reacoes (
     oracao_id uuid not null references oracoes(id) on delete cascade,
     autor     text not null,
     criado_em timestamptz not null default now(),
     primary key (oracao_id, autor)
   )`],
  // p = { id, autor } — liga/desliga a reação de quem tocou.
  [194, `create or replace function oracao_reagir(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if not exists (select 1 from oracoes where id = (p ->> 'id')::uuid) then raise exception 'Oração não encontrada.'; end if;
     delete from oracoes_reacoes where oracao_id = (p ->> 'id')::uuid and autor = p ->> 'autor';
     if not found then
       insert into oracoes_reacoes (oracao_id, autor) values ((p ->> 'id')::uuid, p ->> 'autor');
     end if;
     return oracoes_listar();
   end;
   $$`],
  // ================================================== v69: ausência antecipada (data futura ainda sem gira)
  // O admin marca quem não vai numa data em que a gira ainda não foi criada; ao criar a gira, essas pessoas
  // já entram como Ausente (e as linhas da data saem daqui).
  [198, `create table if not exists ausencias_previas (
     data      date not null,
     pessoa_id uuid not null references pessoas (id) on delete cascade,
     criado_em timestamptz not null default now(),
     primary key (data, pessoa_id)
   )`],
  // De hoje em diante (as passadas não servem mais para nada).
  [199, `create or replace function ausencias_previas_listar(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(jsonb_build_object('data', data, 'pessoaId', pessoa_id) order by data), '[]'::jsonb)
     from ausencias_previas where data >= (now() at time zone 'America/Sao_Paulo')::date;
   $$`],
  // p = { data, pessoaId, ausente } — marca ou desmarca.
  [200, `create or replace function ausencia_previa_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if not exists (select 1 from pessoas where id = (p ->> 'pessoaId')::uuid) then raise exception 'Pessoa não encontrada.'; end if;
     if coalesce((p ->> 'ausente')::boolean, true) then
       insert into ausencias_previas (data, pessoa_id) values ((p ->> 'data')::date, (p ->> 'pessoaId')::uuid) on conflict do nothing;
     else
       delete from ausencias_previas where data = (p ->> 'data')::date and pessoa_id = (p ->> 'pessoaId')::uuid;
     end if;
     return ausencias_previas_listar();
   end;
   $$`],
  // Ao criar a gira: devolve quem tinha ausência antecipada na data e apaga essas linhas.
  [201, `create or replace function ausencias_previas_usar(p jsonb)
   returns jsonb language sql as $$
     with d as (delete from ausencias_previas where data = (p ->> 'data')::date returning pessoa_id)
     select coalesce(jsonb_agg(pessoa_id), '[]'::jsonb) from d;
   $$`],
  // ================================================== v72: trava da escala (marcar falta ou ausência não muda a escala)
  [207, `alter table giras add column if not exists travada boolean not null default false`],
  [208, `create or replace function gira_travar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update giras set travada = coalesce((p ->> 'travada')::boolean, false), atualizado_em = now() where data = (p ->> 'data')::date;
     if not found then raise exception 'Gira não encontrada.'; end if;
     return gira_json((p ->> 'data')::date);
   end;
   $$`],
  // ================================================== v73: recado do admin na gira (aparece para todos no evento em andamento)
  [209, `alter table giras add column if not exists recado text not null default '' check (length(recado) <= 300)`],
  [210, `create or replace function gira_recado(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update giras set recado = coalesce(p ->> 'recado', ''), atualizado_em = now() where data = (p ->> 'data')::date;
     if not found then raise exception 'Gira não encontrada.'; end if;
     return gira_json((p ->> 'data')::date);
   end;
   $$`],
  // ================================================== v74: evento sem limpeza, escala ou sugestões
  [211, `alter table giras add column if not exists evento boolean not null default false`],
  // ================================================== v80: apelidos de entidade vinculados a linhas existentes
  [230, `alter table giras add column if not exists entidade_nome text not null default '' check (length(entidade_nome) <= 120)`],
  [232, `create or replace function entidades_apelidos_listar(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select coalesce((select valor::jsonb from sistema where chave = 'entidades_apelidos'), '[]'::jsonb);
   $$`],
  [233, `create or replace function entidades_apelidos_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update sistema set valor = coalesce(p -> 'apelidos', '[]'::jsonb)::text where chave = 'entidades_apelidos';
     if not found then raise exception 'Configuração de entidades não encontrada.'; end if;
     return entidades_apelidos_listar();
   end;
   $$`],
  [234, `create or replace function gira_entidade_nome(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update giras set entidade_nome = coalesce(p ->> 'nome', ''), atualizado_em = now()
       where data = (p ->> 'data')::date;
     if not found then raise exception 'Gira não encontrada.'; end if;
     return gira_json((p ->> 'data')::date);
   end;
   $$`],
  // ================================================== v83: transferir aluno para a Corrente como Cambone sem perder histórico de oferendas
  // ================================================== v84: promover aluno para CPJ como Cambone, mantendo o nome usado no acesso
  // ================================================== v85: total de participantes dos eventos (separado dos atendimentos)
  [237, `alter table giras add column if not exists participantes integer check (participantes between 0 and 100000)`],
  [238, `update giras set limpeza = null, publicada = false, travada = false where evento`],
  [239, `delete from duplas where gira_data in (select data from giras where evento)`],
  [240, `create or replace function gira_evento(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_data date := (p ->> 'data')::date;
     v_evento boolean := (p ->> 'evento')::boolean;
   begin
     update giras set
       evento = v_evento,
       limpeza = case when v_evento then null else limpeza end,
       publicada = case when v_evento then false else publicada end,
       travada = case when v_evento then false else travada end,
       atualizado_em = now(),
       atualizado_por = nullif(p ->> 'usuario', '')::uuid
     where data = v_data;
     if not found then raise exception 'Gira não encontrada.'; end if;
     if v_evento then delete from duplas where gira_data = v_data; end if;
     return gira_json(v_data);
   end;
   $$`],
  [241, `create or replace function gira_participantes(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_data date := (p ->> 'data')::date;
   begin
     update giras set participantes = (p ->> 'participantes')::integer,
       atualizado_em = now(), atualizado_por = nullif(p ->> 'usuario', '')::uuid
     where data = v_data and evento;
     if not found then
       if not exists (select 1 from giras where data = v_data) then raise exception 'Gira não encontrada.'; end if;
       raise exception 'O total de participantes só pode ser registrado em um evento.';
     end if;
     return gira_json(v_data);
   end;
   $$`],
  // ================================================== v86: em gira com mais de uma linha, a entidade que cada pessoa vai atender
  // { pessoaId: linha }. Não entra em gira_salvar: quem grava é a própria pessoa, pela acao 'minhaEntidade'.
  [242, `alter table giras add column if not exists atende jsonb not null default '{}'::jsonb`],
  [243, `create or replace function gira_atende(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_data date := (p ->> 'data')::date;
   begin
     update giras set
       atende = case when coalesce(p ->> 'linha', '') = '' then atende - (p ->> 'pessoaId')
                     else atende || jsonb_build_object(p ->> 'pessoaId', p ->> 'linha') end,
       atualizado_em = now()
     where data = v_data;
     return gira_json(v_data);
   end;
   $$`],
  // ================================================== v94: nome da gira escrito pelo admin (vazio = nome automático, ver tituloGira em shared/regras.js)
  [297, `alter table giras add column if not exists titulo text not null default '' check (length(titulo) <= 120)`],
  [298, `create or replace function gira_titulo(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update giras set titulo = coalesce(p ->> 'titulo', ''), atualizado_em = now()
       where data = (p ->> 'data')::date;
     if not found then raise exception 'Gira não encontrada.'; end if;
     return gira_json((p ->> 'data')::date);
   end;
   $$`],
  // ================================================== v98: o que foi encerrado não muda mais com o cadastro
  // Gira encerrada guarda o retrato de quem estava nela (shared/regras.js retratoDaGira): nome, função, linhas,
  // + médium de passe, turma da limpeza e a licença daquele dia. Reabrir apaga o retrato.
  [310, `alter table giras add column if not exists retrato jsonb`],
  [311, `create or replace function gira_json(d date)
   returns jsonb language sql stable as $$
     select jsonb_build_object(
       'data', g.data,
       'entidade', g.entidade,
       'entidadeNome', g.entidade_nome,
       'titulo', g.titulo,
       'encerrada', g.encerrada,
       'suporteAuto', g.suporte_auto,
       'atendimentos', g.atendimentos,
       'participantes', g.participantes,
       'limpeza', g.limpeza,
       'orixa', g.orixa,
       'evento', g.evento,
       'pendentePadrao', g.pendente_padrao,
       'publicada', coalesce(g.publicada, false),
       'travada', g.travada,
       'recado', g.recado,
       'papeis', g.papeis,
       'atende', g.atende,
       'retrato', g.retrato,
       'atualizadoEm', g.atualizado_em,
       'presenca', coalesce((select jsonb_object_agg(pr.pessoa_id, pr.status)
                             from presencas pr where pr.gira_data = g.data), '{}'::jsonb),
       'pares', coalesce((select jsonb_agg(jsonb_build_object('m', du.medium_id, 'c', du.pessoa_id,
                                 'fixo', du.fixo, 'remanejado', du.remanejado) order by du.id)
                          from duplas du where du.gira_data = g.data and du.tipo = 'cambone'), '[]'::jsonb),
       'passes', coalesce((select jsonb_agg(jsonb_build_object('m', du.medium_id, 'c', du.pessoa_id,
                                  'fixo', du.fixo, 'remanejado', du.remanejado) order by du.id)
                           from duplas du where du.gira_data = g.data and du.tipo = 'passe'), '[]'::jsonb)
     )
     from giras g where g.data = d;
   $$`],
  // Retrato pelo cadastro de hoje (o mesmo que shared/regras.js retratoDaGira monta): para as giras já encerradas
  // e para a gira antiga cadastrada (ou importada) já encerrada.
  [312, `create or replace function gira_retrato_do_cadastro(d date)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_object_agg(pe.id::text, jsonb_build_object(
         'nome', pe.nome, 'funcao', pe.funcao, 'experiente', pe.experiente, 'linhas', to_jsonb(pe.linhas), 'limpeza', pe.limpeza,
         'licenca', (select jsonb_build_object('id', l.id, 'inicio', l.inicio, 'fim', l.fim, 'motivo', l.motivo)
                     from licencas l where l.pessoa_id = pe.id and l.inicio <= d and d <= l.fim order by l.inicio limit 1))), '{}'::jsonb)
     from pessoas pe
     where (pe.entrada is null or pe.entrada <= d) and (pe.saida is null or d < pe.saida)
   $$`],
  // p = { data, retrato } grava (com null, apaga) o retrato; { data, doCadastro: true } tira pelo cadastro de hoje.
  [313, `create or replace function gira_retrato(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_data date := (p ->> 'data')::date;
   begin
     update giras set retrato = case when coalesce((p ->> 'doCadastro')::boolean, false) then gira_retrato_do_cadastro(v_data)
                                     else nullif(p -> 'retrato', 'null'::jsonb) end
     where data = v_data;
     return gira_json(v_data);
   end;
   $$`],
  [314, `update giras set retrato = gira_retrato_do_cadastro(data) where encerrada and retrato is null`],
  // ================================================== v106: orações (até 4 dias; toda sexta a lista recomeça) e transporte da Iemanjá
  // A oração some no que vier primeiro: 4 dias depois de pedida ou à 0h da sexta seguinte ao dia em que foi pedida
  // (horário de Brasília) — a pedida numa sexta passa por aquela sexta e vai até a outra (ou os 4 dias).
  [362, `create or replace function oracao_expira(t timestamptz)
   returns timestamptz language sql stable as $$
     select least(t + interval '4 days',
       ((t at time zone 'America/Sao_Paulo')::date
         + coalesce(nullif((5 - extract(isodow from t at time zone 'America/Sao_Paulo')::int + 7) % 7, 0), 7))::timestamp at time zone 'America/Sao_Paulo')
   $$`],
  [363, `create or replace function oracoes_listar(p jsonb default '{}'::jsonb)
   returns jsonb language plpgsql as $$
   begin
     delete from oracoes where now() >= oracao_expira(criado_em);
     return coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'texto', o.texto, 'autor', o.autor,
                                                         'criadoEm', o.criado_em, 'expiraEm', oracao_expira(o.criado_em),
                                                         'reacoes', coalesce((select jsonb_agg(r.autor) from oracoes_reacoes r where r.oracao_id = o.id), '[]'::jsonb))
                                       order by o.criado_em desc)
                      from oracoes o), '[]'::jsonb);
   end;
   $$`],
  // ================================================== v159: menos idas ao banco (sessão junto com os dados; ações da gira)
  // Ações da gira (publicar, travar, recado, cancelarSorteio, mudarData) com as conferências aqui: uma ida em vez de
  // ler a gira e depois gravar. O erro leva o status da resposta no código (SM404 → 404, SM409 → 409; api/_lib/http.js).
  // Os textos são os que a rota mostrava antes (api/giras/[data]/index.js).
  [592, `create or replace function gira_acao(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_data date := (p ->> 'data')::date;
     v_acao text := p ->> 'acao';
     g giras%rowtype;
     v_escala boolean;
     v_encerrada constant text := 'Esta gira está encerrada. Toque em Reabrir para alterar.';
     v_publicada constant text := 'A escala já foi publicada. Para mudar isso, oculte a escala antes.';
   begin
     select * into g from giras where data = v_data for update;
     if not found then raise exception using errcode = 'SM404', message = 'Gira não encontrada.'; end if;
     v_escala := exists (select 1 from duplas where gira_data = v_data);
     if v_acao = 'publicar' then
       if g.evento then raise exception using errcode = 'SM409', message = 'Evento não tem escala para publicar.'; end if;
       return gira_publicar(jsonb_build_object('data', v_data, 'publicada', coalesce((p ->> 'publicada')::boolean, true)));
     end if;
     if g.encerrada then raise exception using errcode = 'SM409', message = v_encerrada; end if;
     if v_acao = 'travar' then
       if g.evento and coalesce((p ->> 'travada')::boolean, false) then
         raise exception using errcode = 'SM409', message = 'Evento não tem escala para travar.';
       end if;
       return gira_travar(jsonb_build_object('data', v_data, 'travada', coalesce((p ->> 'travada')::boolean, false)));
     elsif v_acao = 'recado' then
       return gira_recado(jsonb_build_object('data', v_data, 'recado', coalesce(p ->> 'recado', '')));
     elsif v_acao = 'cancelarSorteio' then
       if g.evento then raise exception using errcode = 'SM409', message = 'Evento não tem escala para cancelar.'; end if;
       if not v_escala then raise exception using errcode = 'SM409', message = 'Não há sorteio para cancelar.'; end if;
       if coalesce(g.publicada, false) then raise exception using errcode = 'SM409', message = v_publicada; end if;
       perform gira_publicar(jsonb_build_object('data', v_data, 'publicada', false));
       perform gira_travar(jsonb_build_object('data', v_data, 'travada', false));
       return gira_salvar(jsonb_build_object('data', v_data, 'usuario', p -> 'usuario', 'pares', '[]'::jsonb, 'passes', '[]'::jsonb));
     elsif v_acao = 'mudarData' then
       if coalesce(g.publicada, false) and v_escala then raise exception using errcode = 'SM409', message = v_publicada; end if;
       if (p ->> 'para')::date = v_data then return gira_json(v_data); end if;
       if exists (select 1 from giras where data = (p ->> 'para')::date) then
         raise exception using errcode = 'SM409', message = 'Já existe uma gira nesta data. Escolha outro dia.';
       end if;
       return gira_mudar_data(jsonb_build_object('data', v_data, 'para', p ->> 'para'));
     end if;
     raise exception 'Ação inválida.';
   end;
   $$`],
  // Giras: a abertura do app trazia todas as giras desde o início, e qualquer gravação (uma presença marcada) fazia
  // todo mundo baixar tudo de novo. Agora: { desde } nas giras (a abertura manda os últimos 12 meses; o histórico
  // inteiro vem por GET /api/giras quando a tela precisa) e uma versão só das giras (giras, presença e duplas), separada
  // da versão do resto: presença marcada reenvia só as giras, e uma pessoa editada não reenvia as giras.
  [611, `create or replace function giras_listar(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(gira_json(data) order by data desc), '[]'::jsonb) from giras
     where nullif(p ->> 'desde', '') is null or data >= (p ->> 'desde')::date;
   $$`],
  // ================================================== v164: fila digital de senhas (preferencial, atendimento e passe)
  // A fila é da gira do dia. Preferencial é chamada antes de atendimento e fica fora do limite; passe não tem limite.
  // "chamada" = a pessoa foi chamada (o atendimento é dela). aparelho = hash do token que o celular guarda (nunca o token).
  [621, `alter table giras add column if not exists fila_aberta boolean not null default false`],
  [622, `alter table giras add column if not exists fila_limite integer check (fila_limite between 0 and 1000)`],
  // p = { dia: 0 a 6 } → a config da casa, já com o dia novo.
  [633, `create or replace function dia_gira_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if (p ->> 'dia') is null or (p ->> 'dia') !~ '^[0-6]$' then
       raise exception 'Dia da semana inválido.';
     end if;
     insert into sistema (chave, valor) values ('dia_gira', p ->> 'dia')
     on conflict (chave) do update set valor = excluded.valor;
     return config_casa();
   end;
   $$`],
  // ---------- v174: fila só com senha manual (balcão) ----------
  // Interruptor do painel (Ajustes da fila): com a fila aberta, o celular não pega senha pelo QR; quem controla a fila
  // emite no balcão. A página e a TV continuam mostrando as chamadas e dizem que as senhas são no balcão.
  // fila_json ganha 'manual', fila_entrar recusa pelo celular e fila_config grava (redefinidas aqui; só a última vale).
  [634, `alter table giras add column if not exists fila_manual boolean not null default false`],
  // p = { recado } → a config da casa, já com o recado novo ('' tira o recado).
  [640, `create or replace function recado_corrente_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into sistema (chave, valor) values ('recado_corrente', coalesce(p ->> 'recado', ''))
     on conflict (chave) do update set valor = excluded.valor;
     return config_casa();
   end;
   $$`],
  [647, `alter table giras drop constraint if exists giras_limpeza_check`],
  [648, `alter table giras add constraint giras_limpeza_check check (limpeza between 1 and 12)`],
  // ================================================== v190: Tarefas da corrente (aba Gira)
  // A lista é uma só, para toda gira: blocos (Pré Gira, Pós Gira…) com as tarefas e o responsável fixo de cada uma.
  // O feito é por gira (tarefas_feitas), então cada gira começa com tudo por fazer.
  [727, `create table if not exists tarefas_grupos (
     id     uuid primary key default gen_random_uuid(),
     nome   text not null check (length(btrim(nome)) between 1 and 40),
     ordem  integer not null default 0
   )`],
  [728, `create table if not exists tarefas (
     id              uuid primary key default gen_random_uuid(),
     grupo_id        uuid not null references tarefas_grupos (id) on delete cascade,
     descricao       text not null check (length(btrim(descricao)) between 1 and 80),
     responsavel_id  uuid references pessoas (id) on delete set null,
     ordem           integer not null default 0
   )`],
  [729, `create table if not exists tarefas_feitas (
     gira_data  date not null references giras (data) on delete cascade,
     tarefa_id  uuid not null references tarefas (id) on delete cascade,
     por        text not null default '',
     em         timestamptz not null default now(),
     primary key (gira_data, tarefa_id)
   )`],
  // A lista que a casa usa hoje (uma vez só; depois o admin muda pela tela).
  [730, `do $$
   declare v_g uuid;
   begin
     if exists (select 1 from sistema where chave = 'v190_tarefas') then return; end if;
     insert into tarefas_grupos (nome, ordem) values ('Pré Gira', 1) returning id into v_g;
     insert into tarefas (grupo_id, descricao, ordem)
     select v_g, x.d, x.o from unnest(array['Velas Congá', 'Velas Tronqueira', 'Limpeza de portas velas', 'Cadeiras',
       'Ficha de atendimento', 'Defumador / Carvão']) with ordinality as x(d, o);
     insert into tarefas_grupos (nome, ordem) values ('Pós Gira', 2) returning id into v_g;
     insert into tarefas (grupo_id, descricao, ordem)
     select v_g, x.d, x.o from unnest(array['Limpeza parte de baixo', 'Limpeza parte de cima', 'Banheiros', 'Trocar lixo',
       'Repor água']) with ordinality as x(d, o);
     insert into sistema (chave, valor) values ('v190_tarefas', 'ok');
   end;
   $$`],
  // p = { data } → [{ id, nome, tarefas: [{ id, descricao, responsavelId, responsavel, feito, por }] }], na ordem.
  // Responsável que saiu da corrente aparece como sem responsável.
  [731, `create or replace function tarefas_listar(p jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'nome', g.nome, 'tarefas',
       (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'descricao', t.descricao,
           'responsavelId', pe.id, 'responsavel', pe.nome, 'feito', f.tarefa_id is not null, 'por', coalesce(f.por, ''))
           order by t.ordem, t.id), '[]'::jsonb)
          from tarefas t
          left join pessoas pe on pe.id = t.responsavel_id and pe.saida is null
          left join tarefas_feitas f on f.tarefa_id = t.id and f.gira_data = nullif(p ->> 'data', '')::date
         where t.grupo_id = g.id)) order by g.ordem, g.id), '[]'::jsonb)
       from tarefas_grupos g
   $$`],
  // p = { op, data, ... } (validado em api/_lib/tarefas.js) → tarefas_listar da data.
  //   marcar { id, feito, por, pessoaId, admin }: só o responsável ou quem edita a Gira (admin), com a gira criada.
  //   grupo { id?, nome } · grupoExcluir { id } · grupoMover { id, delta }
  //   tarefa { id?, grupoId, descricao, responsavelId } · tarefaExcluir { id } · mover { id, delta }
  //   delta -1 sobe e 1 desce: renumera o bloco (1..n) e troca de lugar com o vizinho.
  [732, `create or replace function tarefas_acao(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_op text := p ->> 'op';
     v_id uuid := nullif(p ->> 'id', '')::uuid;
     v_data date := nullif(p ->> 'data', '')::date;
     v_d integer := coalesce((p ->> 'delta')::integer, 0);
     v_grupo uuid;
     v_resp uuid;
     v_ordem integer;
   begin
     if v_op = 'marcar' then
       if not exists (select 1 from giras where data = v_data) then
         raise exception using errcode = 'SM404', message = 'A gira desta data ainda não foi criada.';
       end if;
       select responsavel_id into v_resp from tarefas where id = v_id;
       if not found then raise exception using errcode = 'SM404', message = 'Tarefa não encontrada.'; end if;
       if not coalesce((p ->> 'admin')::boolean, false) and v_resp is distinct from nullif(p ->> 'pessoaId', '')::uuid then
         raise exception using errcode = 'SM403', message = 'Só o responsável ou quem conduz a gira marca esta tarefa.';
       end if;
       if coalesce((p ->> 'feito')::boolean, false) then
         insert into tarefas_feitas (gira_data, tarefa_id, por) values (v_data, v_id, coalesce(p ->> 'por', '')) on conflict do nothing;
       else
         delete from tarefas_feitas where gira_data = v_data and tarefa_id = v_id;
       end if;
     elsif v_op = 'grupo' then
       if v_id is null then
         insert into tarefas_grupos (nome, ordem) values (btrim(p ->> 'nome'), (select coalesce(max(ordem), 0) + 1 from tarefas_grupos));
       else
         update tarefas_grupos set nome = btrim(p ->> 'nome') where id = v_id;
         if not found then raise exception using errcode = 'SM404', message = 'Bloco não encontrado.'; end if;
       end if;
     elsif v_op = 'grupoExcluir' then
       delete from tarefas_grupos where id = v_id;
       if not found then raise exception using errcode = 'SM404', message = 'Bloco não encontrado.'; end if;
     elsif v_op = 'grupoMover' then
       update tarefas_grupos g set ordem = r.n from (select id, row_number() over (order by ordem, id) as n from tarefas_grupos) r where g.id = r.id;
       select ordem into v_ordem from tarefas_grupos where id = v_id;
       if not found then raise exception using errcode = 'SM404', message = 'Bloco não encontrado.'; end if;
       update tarefas_grupos set ordem = case when id = v_id then v_ordem + v_d else v_ordem end where ordem in (v_ordem, v_ordem + v_d);
     elsif v_op = 'tarefa' then
       v_grupo := nullif(p ->> 'grupoId', '')::uuid;
       if not exists (select 1 from tarefas_grupos where id = v_grupo) then
         raise exception using errcode = 'SM404', message = 'Bloco não encontrado.';
       end if;
       if v_id is null then
         insert into tarefas (grupo_id, descricao, responsavel_id, ordem)
         values (v_grupo, btrim(p ->> 'descricao'), nullif(p ->> 'responsavelId', '')::uuid,
                 (select coalesce(max(ordem), 0) + 1 from tarefas where grupo_id = v_grupo));
       else
         -- Mudou de bloco: vai para o fim do bloco novo.
         update tarefas set descricao = btrim(p ->> 'descricao'), responsavel_id = nullif(p ->> 'responsavelId', '')::uuid,
                ordem = case when grupo_id = v_grupo then ordem else (select coalesce(max(ordem), 0) + 1 from tarefas where grupo_id = v_grupo) end,
                grupo_id = v_grupo
          where id = v_id;
         if not found then raise exception using errcode = 'SM404', message = 'Tarefa não encontrada.'; end if;
       end if;
     elsif v_op = 'tarefaExcluir' then
       delete from tarefas where id = v_id;
       if not found then raise exception using errcode = 'SM404', message = 'Tarefa não encontrada.'; end if;
     elsif v_op = 'mover' then
       select grupo_id into v_grupo from tarefas where id = v_id;
       if not found then raise exception using errcode = 'SM404', message = 'Tarefa não encontrada.'; end if;
       update tarefas t set ordem = r.n from (select id, row_number() over (order by ordem, id) as n from tarefas where grupo_id = v_grupo) r where t.id = r.id;
       select ordem into v_ordem from tarefas where id = v_id;
       update tarefas set ordem = case when id = v_id then v_ordem + v_d else v_ordem end
        where grupo_id = v_grupo and ordem in (v_ordem, v_ordem + v_d);
     else
       raise exception 'Ação inválida.';
     end if;
     return tarefas_listar(p);
   end;
   $$`],
  // A data é a chave da gira e presenças, duplas, senhas e tarefas feitas apontam para ela (sem "on update cascade"): cria
  // a gira na data nova com a mesma linha (todas as colunas, sem precisar listá-las), passa o que aponta para ela e apaga
  // a antiga. Quem chama confere antes que a gira existe, está em aberto e que a data nova está livre.
  [733, `create or replace function gira_mudar_data(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_de date := (p ->> 'data')::date;
     v_para date := (p ->> 'para')::date;
   begin
     insert into giras
     select (jsonb_populate_record(null::giras, to_jsonb(g) || jsonb_build_object('data', v_para, 'atualizado_em', now()))).*
       from giras g where g.data = v_de;
     update presencas set gira_data = v_para where gira_data = v_de;
     update duplas set gira_data = v_para where gira_data = v_de;
     update fila_senhas set gira_data = v_para where gira_data = v_de;
     update tarefas_feitas set gira_data = v_para where gira_data = v_de;
     delete from giras where data = v_de;
     return gira_obter(jsonb_build_object('data', v_para));
   end;
   $$`],
  // ================================================== v214: quem trocou de função com a escala publicada
  // Lista de ids (shared/regras.js): a escala marca essas pessoas com ↻ / 🔄 e avisa "Escala remanejada".
  [831, `alter table giras add column if not exists trocados jsonb not null default '[]'::jsonb`],
  [832, `create or replace function gira_json(d date)
   returns jsonb language sql stable as $$
     select jsonb_build_object(
       'data', g.data,
       'entidade', g.entidade,
       'entidadeNome', g.entidade_nome,
       'titulo', g.titulo,
       'encerrada', g.encerrada,
       'suporteAuto', g.suporte_auto,
       'atendimentos', g.atendimentos,
       'participantes', g.participantes,
       'limpeza', g.limpeza,
       'orixa', g.orixa,
       'evento', g.evento,
       'pendentePadrao', g.pendente_padrao,
       'publicada', coalesce(g.publicada, false),
       'travada', g.travada,
       'trocados', g.trocados,
       'recado', g.recado,
       'papeis', g.papeis,
       'atende', g.atende,
       'retrato', g.retrato,
       'atualizadoEm', g.atualizado_em,
       'presenca', coalesce((select jsonb_object_agg(pr.pessoa_id, pr.status)
                             from presencas pr where pr.gira_data = g.data), '{}'::jsonb),
       'pares', coalesce((select jsonb_agg(jsonb_build_object('m', du.medium_id, 'c', du.pessoa_id,
                                 'fixo', du.fixo, 'remanejado', du.remanejado) order by du.id)
                          from duplas du where du.gira_data = g.data and du.tipo = 'cambone'), '[]'::jsonb),
       'passes', coalesce((select jsonb_agg(jsonb_build_object('m', du.medium_id, 'c', du.pessoa_id,
                                  'fixo', du.fixo, 'remanejado', du.remanejado) order by du.id)
                           from duplas du where du.gira_data = g.data and du.tipo = 'passe'), '[]'::jsonb)
     )
     from giras g where g.data = d;
   $$`],
  [833, `create or replace function gira_trocados(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update giras set trocados = coalesce(p -> 'trocados', '[]'::jsonb), atualizado_em = now()
       where data = (p ->> 'data')::date;
     if not found then raise exception 'Gira não encontrada.'; end if;
     return gira_json((p ->> 'data')::date);
   end;
   $$`],
  // ================================================== v234: fila — senha pelo QR do dia, sem localização
  // fila_modo diz como o celular prova que está no terreiro: 'local' (a localização, como antes), 'qr' (o código do QR
  // do dia, conferido em api/_lib/fila.js, com telefone obrigatório) ou 'ambos'. O código é um HMAC da data e de
  // fila_qr_versao: Gerar QR novo sobe a versão e o QR que vazou para de valer. fila_entrar recebe 'via' e confere o
  // modo de novo (a rota leu o modo antes, fora da trava). Um telefone tem uma senha aguardando por vez (fora o balcão).
  // A senha pega sem login (não a do balcão) passa a se ligar ao cadastro pelo telefone, como a de para_outra: quem
  // pegou pelo QR e depois entra no app com o mesmo celular no cadastro vê a senha (minha.quem = 'peloTelefone').
  // fila_json, fila_painel, fila_config, fila_entrar e fila_desistir redefinidas aqui; só a última vale.
  [928, `alter table giras add column if not exists fila_modo text not null default 'local'`],
  [929, `alter table giras drop constraint if exists giras_fila_modo_check`],
  [930, `alter table giras add constraint giras_fila_modo_check check (fila_modo in ('local', 'qr', 'ambos'))`],
  [931, `alter table giras add column if not exists fila_qr_versao integer not null default 0`],
  [954, `create index if not exists ausencias_previas_pessoa_idx on ausencias_previas (pessoa_id)`],
  [960, `create index if not exists tarefas_grupo_idx on tarefas (grupo_id)`],
  [961, `create index if not exists tarefas_feitas_tarefa_idx on tarefas_feitas (tarefa_id)`],
];
