// Migrações: Perfil, Anamnese, afinidade e conduta.
// Cada item é [N, comando]; N é a posição na lista MIGRACOES (db/esquema.js junta as áreas na ordem de N).

export default [
  [88, `create or replace function perfil_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update pessoas set perfil = coalesce(p -> 'perfil', '{}'::jsonb) where id = (p ->> 'pessoaId')::uuid;
     if not found then raise exception 'Pessoa não encontrada.'; end if;
     return perfil_ler(p);
   end;
   $$`],
  [95, `create or replace function perfis_config(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(jsonb_build_object('chave', f.chave, 'nome', f.nome, 'abas', f.abas,
                     'usuarios', (select count(*) from usuarios u where u.papel = f.chave)) order by f.ordem, lower(f.nome)), '[]'::jsonb)
     from perfis f
   $$`],
  [96, `create or replace function perfil_config_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if coalesce(p ->> 'chave', '') = '' then
       insert into perfis (chave, nome, abas, ordem)
       values ('p_' || substr(md5(random()::text || clock_timestamp()::text), 1, 10), btrim(p ->> 'nome'), coalesce(p -> 'abas', '{}'::jsonb), 50);
     else
       update perfis set
         nome = case when p ? 'nome' then btrim(p ->> 'nome') else nome end,
         abas = case when p ? 'abas' then p -> 'abas' else abas end
       where chave = p ->> 'chave';
       if not found then raise exception 'Perfil não encontrado.'; end if;
     end if;
     return perfis_config();
   exception when unique_violation then
     raise exception 'Já existe um perfil com esse nome.';
   end;
   $$`],
  [97, `create or replace function perfil_config_excluir(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if exists (select 1 from usuarios where papel = p ->> 'chave') then
       raise exception 'Ainda há usuários com esse perfil. Troque o perfil deles antes.';
     end if;
     delete from perfis where chave = p ->> 'chave';
     if not found then raise exception 'Perfil não encontrado.'; end if;
     return perfis_config();
   end;
   $$`],
  [129, `create or replace function perfil_ler(p jsonb)
   returns jsonb language plpgsql as $$
   declare r jsonb;
   begin
     select jsonb_build_object('pessoaId', id, 'nome', nome, 'perfil', perfil, 'funcao', funcao, 'linhas', to_jsonb(linhas),
                               'afinidadeExtra', to_jsonb(afinidade_extra), 'afinidadePasse', to_jsonb(afinidade_passe)) into r
     from pessoas where id = (p ->> 'pessoaId')::uuid;
     if r is null then raise exception 'Pessoa não encontrada.'; end if;
     return r;
   end;
   $$`],
  [130, `create or replace function afinidade_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_l text[] := array(select distinct jsonb_array_elements_text(coalesce(p -> 'linhas', '[]'::jsonb)) order by 1);
   begin
     if p ->> 'campo' = 'linhas' then update pessoas set linhas = v_l where id = (p ->> 'pessoaId')::uuid;
     elsif p ->> 'campo' = 'extra' then update pessoas set afinidade_extra = v_l where id = (p ->> 'pessoaId')::uuid;
     elsif p ->> 'campo' = 'passe' then update pessoas set afinidade_passe = v_l where id = (p ->> 'pessoaId')::uuid;
     else raise exception 'Campo inválido.'; end if;
     if not found then raise exception 'Pessoa não encontrada.'; end if;
     return perfil_ler(p);
   end;
   $$`],
  // ================================================== v70: anamnese (aba Perfil)
  // Perguntas que o admin do perfil cadastra (texto numa linha; resposta em texto ou sim/não) e as respostas de cada pessoa.
  [202, `create table if not exists anamnese_perguntas (
     id        uuid primary key default gen_random_uuid(),
     texto     text not null check (length(btrim(texto)) between 1 and 120),
     tipo      text not null check (tipo in ('texto', 'simnao')),
     criado_em timestamptz not null default now()
   )`],
  [203, `create table if not exists anamnese_respostas (
     pessoa_id     uuid not null references pessoas (id) on delete cascade,
     pergunta_id   uuid not null references anamnese_perguntas (id) on delete cascade,
     resposta      text not null,
     atualizado_em timestamptz not null default now(),
     primary key (pessoa_id, pergunta_id)
   )`],
  [204, `create or replace function anamnese_pergunta_excluir(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     delete from anamnese_perguntas where id = (p ->> 'id')::uuid;
     if not found then raise exception 'Pergunta não encontrada.'; end if;
     return anamnese_estado();
   end;
   $$`],
  // ================================================== v76: questionário da anamnese (opções, obrigatoriedade e respostas longas)
  [213, `alter table anamnese_perguntas add column if not exists opcoes jsonb not null default '[]'::jsonb`],
  [214, `alter table anamnese_perguntas add column if not exists obrigatoria boolean not null default true`],
  [215, `alter table anamnese_perguntas drop constraint if exists anamnese_perguntas_texto_check`],
  [216, `alter table anamnese_perguntas add constraint anamnese_perguntas_texto_check check (length(btrim(texto)) between 1 and 500)`],
  [217, `alter table anamnese_perguntas drop constraint if exists anamnese_perguntas_tipo_check`],
  [218, `alter table anamnese_perguntas add constraint anamnese_perguntas_tipo_check check (tipo in ('texto', 'data', 'simnao', 'opcao', 'multipla'))`],
  [219, `do $$
   begin
     if not exists (select 1 from sistema where chave = 'v76_anamnese_forms_seed') then
       insert into anamnese_perguntas (texto, tipo, opcoes, obrigatoria, criado_em)
       select v.texto, v.tipo, v.opcoes::jsonb, v.obrigatoria, now() + v.n * interval '1 millisecond'
       from (select row_number() over () as n, x.* from (values
         ('Nome Completo', 'texto', '[]', true),
         ('Data de Nascimento', 'data', '[]', true),
         ('RG', 'texto', '[]', false),
         ('CPF', 'texto', '[]', false),
         ('Número Carteira do SUS', 'texto', '[]', false),
         ('Estado Civil', 'texto', '[]', false),
         ('Profissão', 'texto', '[]', true),
         ('Gênero / Identidade de Gênero', 'texto', '[]', true),
         ('Endereço Residencial', 'texto', '[]', true),
         ('Telefone', 'texto', '[]', true),
         ('E-mail', 'texto', '[]', true),
         ('Possui convênio?', 'simnao', '[]', true),
         ('Se sim, qual seu convênio?', 'texto', '[]', false),
         ('Nos informe 1 (um) contato de emergência (nome da pessoa; telefone; parentesco):', 'texto', '[]', true),
         ('Doenças Anteriores', 'texto', '[]', true),
         ('Já realizou alguma cirurgia (de qualquer porte)?', 'simnao', '[]', true),
         ('Cirurgias já realizadas (de qualquer porte):', 'texto', '[]', false),
         ('Alérgico(a) a algum medicamento?', 'simnao', '[]', true),
         ('Se sim, qual (quais)?', 'texto', '[]', false),
         ('Utiliza algum medicamento de forma contínua?', 'simnao', '[]', true),
         ('Se sim, qual (quais)?', 'texto', '[]', false),
         ('Sua família possui alguma doença hereditária (câncer, diabetes, entre outros)?', 'simnao', '[]', true),
         ('Se sim, qual (quais)?', 'texto', '[]', false),
         ('Ingere bebidas alcoólicas?', 'opcao', '["Sim, frequentemente.", "Sim, socialmente.", "Já experimentei, somente.", "Não mais.", "Nunca bebi."]', true),
         ('Se sim, qual (quais)?', 'texto', '[]', false),
         ('Fuma?', 'opcao', '["Sim, frequentemente.", "Sim, socialmente.", "Já experimentei, somente.", "Não mais.", "Nunca fumei."]', true),
         ('Se sim, qual (quais)?', 'texto', '[]', false),
         ('Vacinas em dia?', 'simnao', '[]', true),
         ('Possui alguma doença psicológica ou distúrbio do neurodesenvolvimento diagnosticada? Selecione quais se enquadram.', 'multipla', '["Sim, TDAH.", "Sim, Depressão.", "Sim, Transtorno do Espectro Autista.", "Sim, Ansiedade.", "Sim, Transtorno Obsessivo-Compulsivo (TOC).", "Sim, Transtorno Bipolar.", "Sim, Transtorno de Personalidade Borderline (TPB).", "Sim, Transtorno de Estresse Pós-Traumático (TEPT).", "Sim, Esquizofrenia.", "Sim, Transtorno de Pânico.", "Sim, Transtorno de Aprendizagem (como dislexia, discalculia).", "Sim, Transtorno Esquizoafetivo.", "Sim, Transtorno de Ansiedade Generalizada (TAG).", "Sim, Transtorno de Compulsão Alimentar.", "Sim, Fobia Social (Ansiedade Social).", "Sim, Anorexia ou Bulimia Nervosa.", "Só tenho suspeita.", "Estou realizando exames para descobrir.", "Não tenho certeza (nunca procurei saber).", "Nenhuma acima (assinale somente caso tenha confirmação médica)."]', true),
         ('Possui algum outro não listado acima? Se sim, qual?', 'texto', '[]', false),
         ('Já teve COVID?', 'opcao', '["Sim, com sequelas.", "Sim, não tive sequelas.", "Não, nunca tive."]', true),
         ('Se sim, com sequelas, quais?', 'texto', '[]', false),
         ('Possui dor frequente em alguma região do corpo?', 'simnao', '[]', true),
         ('Se sim, em qual região? (Especificar)', 'texto', '[]', false),
         ('Já foi internado?', 'simnao', '[]', true),
         ('Se sim, por qual motivo? (Especificar)', 'texto', '[]', false),
         ('Já teve lesão muscular, articular ou óssea?', 'simnao', '[]', true),
         ('Já teve entorse, fratura ou problema de coluna?', 'simnao', '[]', true),
         ('Possui histórico de pressão alta ou problemas cardíacos?', 'simnao', '[]', true),
         ('Caso haja alguma informação extra (surdez, hérnia, instabilidade nos joelhos, problemas motores, entre outros), informe abaixo:', 'texto', '[]', false)
       ) as x(texto, tipo, opcoes, obrigatoria)) v
       where not exists (select 1 from anamnese_perguntas q where lower(q.texto) = lower(v.texto));
       insert into sistema (chave, valor) values ('v76_anamnese_forms_seed', 'ok') on conflict (chave) do nothing;
     end if;
   end;
   $$`],
  [222, `create or replace function anamnese_visibilidade(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update sistema set valor = case when (p ->> 'visivel')::boolean then 'true' else 'false' end
      where chave = 'anamnese_visivel';
     if not found then raise exception 'Configuração de visibilidade da Anamnese não encontrada.'; end if;
     return anamnese_estado();
   end;
   $$`],
  // ================================================== v79: ordem persistida das perguntas
  [223, `alter table anamnese_perguntas add column if not exists ordem integer`],
  [224, `with ordenadas as (
     select id, row_number() over (order by criado_em, id)::integer as n from anamnese_perguntas
   )
   update anamnese_perguntas q set ordem = o.n from ordenadas o where q.id = o.id and q.ordem is null`],
  [225, `alter table anamnese_perguntas alter column ordem set default 2147483647`],
  [226, `alter table anamnese_perguntas alter column ordem set not null`],
  [229, `create or replace function anamnese_perguntas_reordenar(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_total integer;
     v_ids jsonb := p -> 'ids';
   begin
     if v_ids is null then raise exception 'Lista de perguntas inválida.'; end if;
     if jsonb_typeof(v_ids) <> 'array' then raise exception 'Lista de perguntas inválida.'; end if;
     if jsonb_array_length(v_ids) > 500 then raise exception 'Lista de perguntas inválida.'; end if;
     select count(*) into v_total from anamnese_perguntas;
     if jsonb_array_length(v_ids) <> v_total then raise exception 'A lista de perguntas mudou; atualize e tente novamente.'; end if;
     if (select count(distinct value) from jsonb_array_elements_text(v_ids)) <> v_total then
       raise exception 'A lista contém perguntas repetidas.';
     end if;
     if exists (
       select 1 from jsonb_array_elements_text(v_ids) e
       where not exists (select 1 from anamnese_perguntas q where q.id = e.value::uuid)
     ) then raise exception 'A lista contém uma pergunta que não existe.'; end if;
     update anamnese_perguntas q set ordem = e.pos
       from (select value::uuid as id, ordinality::integer as pos
         from jsonb_array_elements_text(v_ids) with ordinality) e
       where q.id = e.id;
     return anamnese_estado();
   end;
   $$`],
  // ================================================== v95: Gestão de Conduta e Risco (aba Geral, último bloco)
  // Qualquer pessoa logada abre relatos; só o admin root lê todos (com o nome). Quem abriu edita enquanto não foi lido.
  // O root marca como lido e escreve a resposta: fica como rascunho até publicar; publicada, só quem abriu vê e não muda mais.
  // autor = 'p:<pessoa>' ou 'u:<usuário>', como nas orações.
  [299, `create table if not exists condutas (
     id            uuid primary key default gen_random_uuid(),
     texto         text not null check (length(btrim(texto)) between 1 and 1500),
     autor         text not null,
     autor_nome    text not null default '',
     criado_em     timestamptz not null default now(),
     editado_em    timestamptz,
     lido_em       timestamptz,
     resposta      text not null default '' check (length(resposta) <= 1500),
     publicada_em  timestamptz
   )`],
  [300, `create or replace function condutas_listar(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'texto', c.texto, 'autor', c.autor, 'autorNome', c.autor_nome,
                                                  'criadoEm', c.criado_em, 'editadoEm', c.editado_em, 'lidoEm', c.lido_em,
                                                  'resposta', c.resposta, 'publicadaEm', c.publicada_em)
                               order by c.criado_em desc), '[]'::jsonb)
     from condutas c;
   $$`],
  // p = { id?, texto, autor, autorNome } — sem id abre um relato; com id, só quem abriu edita, e só antes de ser lido.
  [301, `create or replace function conduta_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if coalesce(p ->> 'id', '') = '' then
       insert into condutas (texto, autor, autor_nome) values (btrim(p ->> 'texto'), p ->> 'autor', coalesce(p ->> 'autorNome', ''));
     else
       update condutas set texto = btrim(p ->> 'texto'), editado_em = now()
         where id = (p ->> 'id')::uuid and autor = p ->> 'autor' and lido_em is null;
       if not found then raise exception 'Este relato já foi lido pela direção e não pode mais ser editado.'; end if;
     end if;
     return condutas_listar();
   end;
   $$`],
  // p = { id } — o root marca como lido (não volta a não lido).
  [302, `create or replace function conduta_ler(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update condutas set lido_em = coalesce(lido_em, now()) where id = (p ->> 'id')::uuid;
     if not found then raise exception 'Relato não encontrado.'; end if;
     return condutas_listar();
   end;
   $$`],
  // p = { id, resposta, publicar } — rascunho (publicar false) ou publicada; só depois de lido e antes de publicar.
  [303, `create or replace function conduta_responder(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update condutas set resposta = btrim(coalesce(p ->> 'resposta', '')),
                         publicada_em = case when coalesce((p ->> 'publicar')::boolean, false) then now() end
       where id = (p ->> 'id')::uuid and lido_em is not null and publicada_em is null;
     if not found then raise exception 'Marque o relato como lido antes de responder (resposta publicada não muda mais).'; end if;
     return condutas_listar();
   end;
   $$`],
  [305, `create or replace function conduta_ativa(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select to_jsonb(coalesce((select valor = 'true' from sistema where chave = 'conduta_ativa'), false))
   $$`],
  [306, `create or replace function conduta_ativar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into sistema (chave, valor) values ('conduta_ativa', case when (p ->> 'ativa')::boolean then 'true' else 'false' end)
     on conflict (chave) do update set valor = excluded.valor;
     return conduta_ativa();
   end;
   $$`],
  // ================================================== v107: Gestão de Conduta: cancelar o envio e excluir relato
  // p = { id, autor } — com autor: quem abriu cancela o envio, só antes de ser lido; autor vazio: o root exclui qualquer um.
  [369, `create or replace function conduta_excluir(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if coalesce(p ->> 'autor', '') = '' then
       delete from condutas where id = (p ->> 'id')::uuid;
       if not found then raise exception 'Relato não encontrado.'; end if;
     else
       delete from condutas where id = (p ->> 'id')::uuid and autor = p ->> 'autor' and lido_em is null;
       if not found then raise exception 'Este relato já foi lido pela comissão e o envio não pode mais ser cancelado.'; end if;
     end if;
     return condutas_listar();
   end;
   $$`],
  [956, `create index if not exists anamnese_respostas_pergunta_idx on anamnese_respostas (pergunta_id)`],
  // ================================================== v239: Gestão de Conduta: comissão cadastrada pelo root (lista de pessoas)
  // Antes a comissão era o root e todo perfil Admin perfil; quem já tinha esse perfil (e pessoa ligada) entra na lista.
  [976, `insert into sistema (chave, valor)
     select 'conduta_comissao', coalesce(jsonb_agg(distinct u.pessoa_id::text), '[]'::jsonb)::text
       from usuarios u where u.papel = 'admin_perfil' and u.pessoa_id is not null
     on conflict (chave) do nothing`],
  // { ativa, comissao: [pessoaId] } numa leitura só (a abertura e cada ação leem os dois juntos).
  [977, `create or replace function conduta_config(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object(
       'ativa', coalesce((select valor = 'true' from sistema where chave = 'conduta_ativa'), false),
       'comissao', coalesce((select valor::jsonb from sistema where chave = 'conduta_comissao'), '[]'::jsonb))
   $$`],
  [978, `create or replace function conduta_ativar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into sistema (chave, valor) values ('conduta_ativa', case when (p ->> 'ativa')::boolean then 'true' else 'false' end)
     on conflict (chave) do update set valor = excluded.valor;
     return conduta_config();
   end;
   $$`],
  // p = { pessoaId, incluir } — o root põe ou tira alguém da comissão; só entra pessoa cadastrada.
  [979, `create or replace function conduta_comissao_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     pid text := p ->> 'pessoaId';
   begin
     if coalesce((p ->> 'incluir')::boolean, false) and not exists (select 1 from pessoas where id = pid::uuid) then
       raise exception 'Pessoa não encontrada.';
     end if;
     insert into sistema (chave, valor) values ('conduta_comissao', '[]') on conflict (chave) do nothing;
     update sistema set valor = (case when coalesce((p ->> 'incluir')::boolean, false)
         then (valor::jsonb - pid) || jsonb_build_array(pid)
         else valor::jsonb - pid end)::text
       where chave = 'conduta_comissao';
     return conduta_config();
   end;
   $$`],
  // ================================================== v256: perguntas casadas da Anamnese
  // depende_de: a pergunta (de escolha) que abre esta; quando: as respostas dela que abrem. Excluir a de cima leva a casada.
  [1057, `alter table anamnese_perguntas add column if not exists depende_de uuid references anamnese_perguntas (id) on delete cascade`],
  [1058, `alter table anamnese_perguntas add column if not exists quando jsonb not null default '[]'::jsonb`],
  // Uma vez só: as "Se sim, …" que já vinham logo abaixo de uma pergunta de escolha passam a depender dela.
  [1059, `do $$
   begin
     if not exists (select 1 from sistema where chave = 'v256_anamnese_casadas') then
       with o as (
         select id, texto, tipo,
                lag(id) over w as pai, lag(tipo) over w as pai_tipo, lag(texto) over w as pai_texto, lag(opcoes) over w as pai_opcoes
         from anamnese_perguntas window w as (order by ordem, criado_em, id)
       )
       update anamnese_perguntas q set depende_de = o.pai,
         quando = case when o.pai_tipo = 'simnao' then '["sim"]'::jsonb
           else coalesce((select jsonb_agg(e) from jsonb_array_elements_text(o.pai_opcoes) e
                          where e ilike 'sim%' and (o.texto not ilike '%com sequelas%' or e ilike '%com sequelas%')), o.pai_opcoes) end
       from o
       where q.id = o.id and q.depende_de is null and o.tipo = 'texto' and o.pai_tipo in ('simnao', 'opcao')
         and (o.texto ilike 'se sim%' or (o.texto ilike 'cirurgias já realizadas%' and o.pai_texto ilike '%cirurgia%'))
         and (o.texto not ilike '%convênio%' or o.pai_texto ilike '%convênio%')
         and (o.texto not ilike '%com sequelas%' or o.pai_texto ilike '%covid%')
         and (o.texto not ilike '%região%' or o.pai_texto ilike '%região%')
         and (o.texto not ilike '%motivo%' or o.pai_texto ilike '%internado%');
       insert into sistema (chave, valor) values ('v256_anamnese_casadas', 'ok') on conflict (chave) do nothing;
     end if;
   end;
   $$`],
  // ================================================== v257: pergunta da Anamnese respondida pelo Perfil
  // do_perfil: a informação do Perfil que responde (chaves de ANAMNESE_PERFIL, em shared/perfil.js).
  [1063, `alter table anamnese_perguntas add column if not exists do_perfil text`],
  // Uma vez só (depois o admin liga e desliga): as do formulário original que o Perfil já tem.
  [1064, `do $$
   begin
     if not exists (select 1 from sistema where chave = 'v257_anamnese_do_perfil') then
       update anamnese_perguntas set do_perfil = case
           when lower(btrim(texto)) = 'nome completo' then 'nome'
           when lower(btrim(texto)) = 'data de nascimento' then 'nascimento'
           when lower(btrim(texto)) in ('telefone', 'celular') then 'celular'
           when lower(btrim(texto)) in ('e-mail', 'email') then 'email'
           when texto ilike '%contato de emergência%' then 'contato' end
        where depende_de is null and (tipo = 'texto' or (tipo = 'data' and lower(btrim(texto)) = 'data de nascimento'));
       insert into sistema (chave, valor) values ('v257_anamnese_do_perfil', 'ok') on conflict (chave) do nothing;
     end if;
   end;
   $$`],
  // p = { texto, tipo, obrigatoria?, doPerfil?, casada?: { texto, quando } } — a casada é criada junto, como descrição.
  [1066, `create or replace function anamnese_pergunta_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_id uuid;
     v_ordem integer := coalesce((select max(ordem) from anamnese_perguntas), 0) + 1;
     v_obr boolean := coalesce((p ->> 'obrigatoria')::boolean, true);
   begin
     insert into anamnese_perguntas (texto, tipo, opcoes, obrigatoria, ordem, do_perfil)
     values (btrim(p ->> 'texto'), p ->> 'tipo', coalesce(p -> 'opcoes', '[]'::jsonb), v_obr, v_ordem, p ->> 'doPerfil')
     returning id into v_id;
     if jsonb_typeof(p -> 'casada') = 'object' then
       insert into anamnese_perguntas (texto, tipo, obrigatoria, ordem, depende_de, quando)
       values (btrim(p #>> '{casada,texto}'), 'texto', v_obr, v_ordem + 1, v_id, p #> '{casada,quando}');
     end if;
     return anamnese_estado();
   end;
   $$`],
  // p = { id, texto, obrigatoria?, doPerfil?: chave ou null, casada?: { texto, quando }, dependeDe?: id ou null, quando? } — o que não vem fica como está.
  // O tipo não muda (as respostas guardadas são dele). Uma casada por pergunta, e casada não abre outra.
  [1067, `create or replace function anamnese_pergunta_editar(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_q anamnese_perguntas%rowtype;
     v_pai anamnese_perguntas%rowtype;
   begin
     perform pg_advisory_xact_lock(hashtext('anamnese_perguntas'));
     select * into v_q from anamnese_perguntas where id = (p ->> 'id')::uuid;
     if not found then raise exception 'Pergunta não encontrada.'; end if;
     update anamnese_perguntas set texto = btrim(p ->> 'texto'), obrigatoria = coalesce((p ->> 'obrigatoria')::boolean, obrigatoria),
                                   do_perfil = case when p ? 'doPerfil' then p ->> 'doPerfil' else do_perfil end
      where id = v_q.id;
     if p ? 'dependeDe' then
       if p ->> 'dependeDe' is null then
         update anamnese_perguntas set depende_de = null, quando = '[]'::jsonb where id = v_q.id;
       else
         select * into v_pai from anamnese_perguntas where id = (p ->> 'dependeDe')::uuid;
         if not found then raise exception 'Pergunta não encontrada.'; end if;
         if v_q.tipo <> 'texto' or v_pai.id = v_q.id or v_pai.depende_de is not null or v_pai.tipo not in ('simnao', 'opcao', 'multipla') then
           raise exception 'Estas duas perguntas não podem ser casadas.';
         end if;
         if exists (select 1 from anamnese_perguntas where depende_de = v_pai.id and id <> v_q.id) then
           raise exception 'Esta pergunta já abre outro campo.';
         end if;
         update anamnese_perguntas set depende_de = v_pai.id, quando = p -> 'quando' where id = v_q.id;
       end if;
     end if;
     if jsonb_typeof(p -> 'casada') = 'object' then
       if v_q.tipo not in ('simnao', 'opcao', 'multipla') or v_q.depende_de is not null then
         raise exception 'Esta pergunta não pode abrir outro campo.';
       end if;
       update anamnese_perguntas set texto = btrim(p #>> '{casada,texto}'), quando = p #> '{casada,quando}' where depende_de = v_q.id;
       if not found then
         insert into anamnese_perguntas (texto, tipo, obrigatoria, ordem, depende_de, quando)
         values (btrim(p #>> '{casada,texto}'), 'texto', coalesce((p ->> 'obrigatoria')::boolean, v_q.obrigatoria), v_q.ordem, v_q.id, p #> '{casada,quando}');
       end if;
     end if;
     return anamnese_estado();
   end;
   $$`],
  // ================================================== v258: perguntas de saúde que faltavam e o consentimento
  // Uma vez só: entram depois da pergunta dos medicamentos de uso contínuo (sem ela, no fim), cada uma com a sua casada.
  [1068, `do $$
   declare
     r record;
     v_id uuid;
     v_ordem integer;
   begin
     if not exists (select 1 from sistema where chave = 'v258_anamnese_saude') then
       select max(q.ordem) into v_ordem from anamnese_perguntas q
        where q.texto ilike 'utiliza algum medicamento%'
           or q.depende_de in (select id from anamnese_perguntas where texto ilike 'utiliza algum medicamento%');
       if v_ordem is null then select coalesce(max(ordem), 0) into v_ordem from anamnese_perguntas; end if;
       update anamnese_perguntas set ordem = ordem + 100 where ordem > v_ordem;
       for r in select * from (values
         (1, 'Tem alergia a ervas, alimentos, fumaça ou perfume?', 'A quê? O que acontece?', true),
         (2, 'Tem alguma restrição alimentar?', 'Qual (quais)?', true),
         (3, 'Tem asma ou outro problema respiratório?', 'Qual? O que costuma provocar a crise?', true),
         (4, 'Tem epilepsia ou já teve convulsão?', 'Quando foi a última? Como podemos ajudar?', true),
         (5, 'Tem diabetes?', 'Qual o tipo? Usa insulina?', true),
         (6, 'Costuma ter dor no peito, tontura ou desmaio?', 'Conte quando acontece:', true),
         (7, 'Carrega algum remédio de emergência (bombinha, insulina ou outro)?', 'Qual? Onde fica guardado?', true),
         (8, 'Está grávida ou pode estar?', 'De quanto tempo? Precisa de algum cuidado?', false)
       ) as v(n, texto, casada, obrigatoria) order by n loop
         if not exists (select 1 from anamnese_perguntas q where lower(btrim(q.texto)) = lower(r.texto)) then
           insert into anamnese_perguntas (texto, tipo, obrigatoria, ordem)
           values (r.texto, 'simnao', r.obrigatoria, v_ordem + r.n * 2 - 1) returning id into v_id;
           insert into anamnese_perguntas (texto, tipo, obrigatoria, ordem, depende_de, quando)
           values (r.casada, 'texto', r.obrigatoria, v_ordem + r.n * 2, v_id, '["sim"]'::jsonb);
         end if;
       end loop;
       insert into sistema (chave, valor) values ('v258_anamnese_saude', 'ok') on conflict (chave) do nothing;
     end if;
   end;
   $$`],
  // Autorização da pessoa para a casa guardar a ficha (dado de saúde e de religião). versao: a do texto que ela aceitou.
  [1069, `create table if not exists anamnese_consentimentos (
     pessoa_id uuid primary key references pessoas (id) on delete cascade,
     versao    integer not null,
     aceito_em timestamptz not null default now()
   )`],
  [1070, `create or replace function anamnese_estado(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object(
       'perguntas', coalesce((select jsonb_agg(jsonb_build_object(
         'id', id, 'texto', texto, 'tipo', tipo, 'opcoes', opcoes, 'obrigatoria', obrigatoria,
         'dependeDe', depende_de, 'quando', quando, 'doPerfil', do_perfil) order by ordem, criado_em, id)
         from anamnese_perguntas), '[]'::jsonb),
       'respostas', coalesce((select jsonb_agg(jsonb_build_object('pessoaId', pessoa_id, 'perguntaId', pergunta_id, 'resposta', resposta))
         from anamnese_respostas), '[]'::jsonb),
       'consentimentos', coalesce((select jsonb_agg(jsonb_build_object('pessoaId', pessoa_id, 'versao', versao, 'em', aceito_em))
         from anamnese_consentimentos), '[]'::jsonb),
       'visivel', coalesce((select valor = 'true' from sistema where chave = 'anamnese_visivel'), true));
   $$`],
  // p = { pessoaId, respostas: { perguntaId: resposta }, consentimento?: versão aceita agora } — resposta vazia apaga.
  [1071, `create or replace function anamnese_responder(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_p uuid := (p ->> 'pessoaId')::uuid;
   begin
     if p ->> 'consentimento' is not null then
       insert into anamnese_consentimentos (pessoa_id, versao) values (v_p, (p ->> 'consentimento')::integer)
       on conflict (pessoa_id) do update set versao = excluded.versao, aceito_em = now();
     end if;
     delete from anamnese_respostas r using jsonb_each_text(coalesce(p -> 'respostas', '{}'::jsonb)) e
      where r.pessoa_id = v_p and r.pergunta_id = e.key::uuid and btrim(e.value) = '';
     insert into anamnese_respostas (pessoa_id, pergunta_id, resposta)
     select v_p, e.key::uuid, e.value from jsonb_each_text(coalesce(p -> 'respostas', '{}'::jsonb)) e
      where btrim(e.value) <> '' and exists (select 1 from anamnese_perguntas q where q.id = e.key::uuid)
     on conflict (pessoa_id, pergunta_id) do update set resposta = excluded.resposta, atualizado_em = now();
     return anamnese_estado();
   end;
   $$`],
  // p = { pessoaId } — retira a autorização e apaga as respostas da pessoa.
  [1072, `create or replace function anamnese_retirar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     delete from anamnese_respostas where pessoa_id = (p ->> 'pessoaId')::uuid;
     delete from anamnese_consentimentos where pessoa_id = (p ->> 'pessoaId')::uuid;
     return anamnese_estado();
   end;
   $$`],
];
