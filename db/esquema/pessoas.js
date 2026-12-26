// Migrações: corrente (pessoas), licenças, alunos, turmas e curimba.
// Cada item é [N, comando]; N é a posição na lista MIGRACOES (db/esquema.js junta as áreas na ordem de N).

export default [
  // ---------------------------------------------------------------- corrente
  [6, `create table if not exists pessoas (
     id          uuid primary key default gen_random_uuid(),
     nome        text not null check (length(btrim(nome)) between 1 and 80),
     funcao      text not null check (funcao in ('medium', 'cambone', 'passe', 'senha', 'extra')),
     experiente  boolean not null default false,
     criado_em   timestamptz not null default now()
   )`],
  [7, `create unique index if not exists pessoas_nome_unico on pessoas (lower(btrim(nome)))`],
  // v26: curimba — entra nas turmas da limpeza, mas não na presença, no sorteio nem nas contagens
  [8, `alter table pessoas drop constraint if exists pessoas_funcao_check`],
  [9, `alter table pessoas add constraint pessoas_funcao_check check (funcao in ('medium', 'cambone', 'passe', 'senha', 'extra', 'curimba'))`],
  // v2: linhas em que Extra/Passe atuam na própria função (nas outras, cambonam)
  [10, `alter table pessoas add column if not exists linhas text[] not null default '{}'`],
  // v23: turma da limpeza (1 a 7) da pessoa e a turma responsável pela gira
  [11, `alter table pessoas add column if not exists limpeza smallint check (limpeza between 1 and 7)`],
  // v30: entrada na corrente: antes dessa data a pessoa não conta nas giras (vazio = sempre contou)
  [12, `alter table pessoas add column if not exists entrada date`],
  // v10: licenças (a pessoa fica fora das giras entre início e fim, inclusive)
  [15, `create table if not exists licencas (
     id         uuid primary key default gen_random_uuid(),
     pessoa_id  uuid not null references pessoas (id) on delete cascade,
     inicio     date not null,
     fim        date not null,
     criado_em  timestamptz not null default now(),
     check (fim >= inicio)
   )`],
  [16, `create index if not exists licencas_pessoa on licencas (pessoa_id)`],
  // v22: motivo da licença (aparece no resumo da gira)
  [17, `alter table licencas add column if not exists motivo text not null default '' check (length(motivo) <= 200)`],
  // ---------------------------------------------------------------- pessoas
  [41, `create or replace function licenca_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into licencas (pessoa_id, inicio, fim, motivo)
     values ((p ->> 'pessoaId')::uuid, (p ->> 'inicio')::date, (p ->> 'fim')::date, coalesce(p ->> 'motivo', ''));
     return pessoas_listar('{"todas": true}'::jsonb);
   end;
   $$`],
  // v11: editar o período de uma licença
  [42, `create or replace function licenca_atualizar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update licencas set inicio = (p ->> 'inicio')::date, fim = (p ->> 'fim')::date,
       motivo = case when p ? 'motivo' then coalesce(p ->> 'motivo', '') else motivo end where id = (p ->> 'id')::uuid;
     if not found then raise exception 'Licença não encontrada.'; end if;
     return pessoas_listar('{"todas": true}'::jsonb);
   end;
   $$`],
  [43, `create or replace function licenca_excluir(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     delete from licencas where id = (p ->> 'id')::uuid;
     return pessoas_listar('{"todas": true}'::jsonb);
   end;
   $$`],
  // v33: perfil da pessoa (orixás, guias e outros guias) — só ela vê e edita, na aba Perfil.
  [87, `alter table pessoas add column if not exists perfil jsonb not null default '{}'::jsonb`],
  // ================================================== v35: senha (PIN) de quem entra pelo acesso da corrente
  [98, `alter table pessoas add column if not exists pin_hash text`],
  [99, `alter table pessoas add column if not exists pin_versao integer not null default 0`],
  // ================================================== v35: alunos da CPJ (fora da corrente: só o cadastro por turma)
  [102, `create table if not exists turmas_alunos (
     id         uuid primary key default gen_random_uuid(),
     nome       text not null check (length(btrim(nome)) between 1 and 40),
     criado_em  timestamptz not null default now()
   )`],
  [103, `create unique index if not exists turmas_alunos_nome_unico on turmas_alunos (lower(btrim(nome)))`],
  // As turmas da CPJ: só em banco de antes da v224 com gente (casa nova começa sem turma).
  [104, `insert into turmas_alunos (nome) select n from unnest(array['Turma 09', 'Turma 10', 'Turma 11']) n
    where exists (select 1 from usuarios) and not exists (select 1 from sistema where chave = 'casa')
   on conflict do nothing`],
  [105, `create table if not exists alunos (
     id         uuid primary key default gen_random_uuid(),
     nome       text not null check (length(btrim(nome)) between 1 and 80),
     turma_id   uuid references turmas_alunos (id) on delete set null,
     criado_em  timestamptz not null default now()
   )`],
  [106, `create unique index if not exists alunos_nome_unico on alunos (lower(btrim(nome)))`],
  [107, `create or replace function aluno_atualizar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update alunos set
       nome     = case when p ? 'nome' then btrim(p ->> 'nome') else nome end,
       turma_id = case when p ? 'turmaId' then nullif(p ->> 'turmaId', '')::uuid else turma_id end
     where id = (p ->> 'id')::uuid;
     if not found then raise exception 'Aluno não encontrado.'; end if;
     return alunos_estado();
   exception when unique_violation then
     raise exception 'Já existe um aluno com esse nome.';
   end;
   $$`],
  [108, `create or replace function turma_aluno_criar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into turmas_alunos (nome) values (btrim(p ->> 'nome'));
     return alunos_estado();
   exception when unique_violation then
     raise exception 'Essa turma já existe.';
   end;
   $$`],
  // ================================================== v41: afinidade com as entidades (aba Perfil)
  // A da própria função fica em pessoas.linhas (Extra → atendimento extra; Passe → passe).
  // As outras: Passe marca também o atendimento extra; Cambone marca o passe.
  [127, `alter table pessoas add column if not exists afinidade_extra text[] not null default '{}'`],
  [128, `alter table pessoas add column if not exists afinidade_passe text[] not null default '{}'`],
  // ================================================== v45: pessoas com afinidade (sugestão de passe/atendimento extra) e aniversário (só dia/mês)

  // ================================================== v46: na aba Pessoas, o admin também altera as afinidades
  [139, `create or replace function pessoas_atualizar(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_id uuid := (p ->> 'id')::uuid;
   begin
     update pessoas set
       nome       = case when p ? 'nome'       then btrim(p ->> 'nome')            else nome end,
       funcao     = case when p ? 'funcao'     then p ->> 'funcao'                 else funcao end,
       experiente = case when p ? 'experiente' then (p ->> 'experiente')::boolean else experiente end,
       linhas     = case when p ? 'linhas'
                         then array(select distinct jsonb_array_elements_text(p -> 'linhas') order by 1)
                         else linhas end,
       afinidade_extra = case when p ? 'afinidadeExtra'
                         then array(select distinct jsonb_array_elements_text(p -> 'afinidadeExtra') order by 1)
                         else afinidade_extra end,
       afinidade_passe = case when p ? 'afinidadePasse'
                         then array(select distinct jsonb_array_elements_text(p -> 'afinidadePasse') order by 1)
                         else afinidade_passe end,
       limpeza    = case when p ? 'limpeza' then nullif(p ->> 'limpeza', '')::smallint else limpeza end,
       entrada    = case when p ? 'entrada' then nullif(p ->> 'entrada', '')::date else entrada end,
       saida      = case when p ? 'saida' then nullif(p ->> 'saida', '')::date else saida end
     where id = v_id;
     if not found then raise exception 'Pessoa não encontrada.'; end if;
     return (select to_jsonb(x) from (select id, nome, funcao, experiente, linhas, limpeza, entrada,
                                             afinidade_extra as "afinidadeExtra", afinidade_passe as "afinidadePasse" from pessoas where id = v_id) x);
   end;
   $$`],
  // ================================================== v47: Extra/Passe sem nenhuma linha marcada passa a ser "não apto a nenhuma".
  // Quem estava assim (antes valia "em todas as giras") ganha todas as linhas marcadas, uma vez só (marca em sistema).
  [140, `do $$
   begin
     if not exists (select 1 from sistema where chave = 'v47_linhas_todas') then
       update pessoas set linhas = '{preto-velho,malandro,baiano,cigano,marinheiro,boiadeiro,eres,caboclo,mista,exu,pomba-gira,exu-mirim,exus-pombagira}'::text[]
        where funcao in ('extra', 'passe') and coalesce(array_length(linhas, 1), 0) = 0;
       insert into sistema (chave, valor) values ('v47_linhas_todas', 'ok');
     end if;
   end $$`],
  // v56: trocar a data programada de uma gira (gira_mudar_data) — a definição que vale é a da v190.

  // ================================================== v57: aba Curimba (controle à parte: alunos, aulas e presença)
  // O aluno pode ser alguém da corrente (pessoa_id: o nome vem do cadastro) ou de fora (só o nome).
  [154, `create table if not exists curimba_alunos (
     id         uuid primary key default gen_random_uuid(),
     nome       text not null check (length(btrim(nome)) between 1 and 80),
     pessoa_id  uuid references pessoas (id) on delete set null,
     criado_em  timestamptz not null default now()
   )`],
  [155, `create unique index if not exists curimba_alunos_pessoa on curimba_alunos (pessoa_id) where pessoa_id is not null`],
  // Uma aula por dia.
  [156, `create table if not exists curimba_aulas (
     id         uuid primary key default gen_random_uuid(),
     data       date not null unique,
     nome       text not null default '' check (length(nome) <= 120),
     criado_em  timestamptz not null default now()
   )`],
  [157, `create table if not exists curimba_presencas (
     aula_id   uuid not null references curimba_aulas (id) on delete cascade,
     aluno_id  uuid not null references curimba_alunos (id) on delete cascade,
     status    text not null check (status in ('p', 'f')),
     primary key (aula_id, aluno_id)
   )`],
  [158, `create or replace function curimba_aluno_excluir(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     delete from curimba_alunos where id = (p ->> 'id')::uuid;
     return curimba_estado();
   end;
   $$`],
  [159, `create or replace function curimba_aula_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if coalesce(p ->> 'id', '') = '' then
       insert into curimba_aulas (data, nome) values ((p ->> 'data')::date, btrim(coalesce(p ->> 'nome', '')));
     else
       update curimba_aulas set data = (p ->> 'data')::date, nome = btrim(coalesce(p ->> 'nome', '')) where id = (p ->> 'id')::uuid;
       if not found then raise exception 'Aula não encontrada.'; end if;
     end if;
     return curimba_estado();
   exception when unique_violation then
     raise exception 'Já existe uma aula nesta data.';
   end;
   $$`],
  [160, `create or replace function curimba_aula_excluir(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     delete from curimba_aulas where id = (p ->> 'id')::uuid;
     return curimba_estado();
   end;
   $$`],
  // p = { aulaId, alunoId, status: 'p' | 'f' | '' } — vazio tira a marcação.
  [161, `create or replace function curimba_presenca(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if coalesce(p ->> 'status', '') = '' then
       delete from curimba_presencas where aula_id = (p ->> 'aulaId')::uuid and aluno_id = (p ->> 'alunoId')::uuid;
     else
       insert into curimba_presencas (aula_id, aluno_id, status) values ((p ->> 'aulaId')::uuid, (p ->> 'alunoId')::uuid, p ->> 'status')
       on conflict (aula_id, aluno_id) do update set status = excluded.status;
     end if;
     return curimba_estado();
   end;
   $$`],
  // ================================================== v63: foto da pessoa (aba Perfil, bloco Informações)
  // Foto pequena (o celular reduz para um quadrado de 320 px antes de enviar), em base64: cabe no banco sem custo.
  [187, `create table if not exists pessoas_fotos (
     pessoa_id     uuid primary key references pessoas (id) on delete cascade,
     foto          text not null,
     atualizado_em timestamptz not null default now()
   )`],
  [188, `create or replace function pessoa_foto_ler(p jsonb)
   returns jsonb language sql stable as $$
     select to_jsonb(foto) from pessoas_fotos where pessoa_id = (p ->> 'pessoaId')::uuid
   $$`],
  // p = { pessoaId, foto } — foto vazia (ou ausente) apaga.
  [189, `create or replace function pessoa_foto_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if not exists (select 1 from pessoas where id = (p ->> 'pessoaId')::uuid) then raise exception 'Pessoa não encontrada.'; end if;
     if coalesce(p ->> 'foto', '') = '' then
       delete from pessoas_fotos where pessoa_id = (p ->> 'pessoaId')::uuid;
     else
       insert into pessoas_fotos (pessoa_id, foto) values ((p ->> 'pessoaId')::uuid, p ->> 'foto')
       on conflict (pessoa_id) do update set foto = excluded.foto, atualizado_em = now();
     end if;
     return pessoa_foto_ler(p);
   end;
   $$`],
  // ================================================== v66: oferenda por pessoa segue o cadastro

  // ================================================== v67: renomear turma dos alunos (as oferendas guardam o id, não o nome)
  [195, `create or replace function turma_aluno_renomear(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update turmas_alunos set nome = btrim(p ->> 'nome') where id = (p ->> 'id')::uuid;
     if not found then raise exception 'Turma não encontrada.'; end if;
     return alunos_estado();
   exception when unique_violation then
     raise exception 'Essa turma já existe.';
   end;
   $$`],
  // ================================================== v81: login limitado para alunos da CPJ e alunos de curimba
  [235, `create or replace function curimba_aluno_acesso(p jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object('id', a.id, 'nome', coalesce(pe.nome, a.nome), 'pessoaId', a.pessoa_id)
     from curimba_alunos a left join pessoas pe on pe.id = a.pessoa_id
     where a.id = (p ->> 'id')::uuid
   $$`],
  // ================================================== v91: perfil, foto e senha dos alunos (cada aluno só vê os próprios dados)
  [278, `alter table alunos add column if not exists perfil jsonb not null default '{}'::jsonb`],
  [279, `alter table alunos add column if not exists foto text`],
  [280, `alter table alunos add column if not exists pin_hash text`],
  [281, `alter table alunos add column if not exists pin_versao int not null default 0`],
  [284, `create or replace function aluno_perfil_ler(p jsonb)
   returns jsonb language sql stable as $$
     select perfil from alunos where id = (p ->> 'alunoId')::uuid
   $$`],
  [285, `create or replace function aluno_perfil_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update alunos set perfil = coalesce(p -> 'perfil', '{}'::jsonb) where id = (p ->> 'alunoId')::uuid;
     if not found then raise exception 'Aluno não encontrado.'; end if;
     return aluno_perfil_ler(p);
   end;
   $$`],
  [286, `create or replace function aluno_foto_ler(p jsonb)
   returns jsonb language sql stable as $$
     select to_jsonb(foto) from alunos where id = (p ->> 'alunoId')::uuid
   $$`],
  [287, `create or replace function aluno_foto_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update alunos set foto = nullif(p ->> 'foto', '') where id = (p ->> 'alunoId')::uuid;
     if not found then raise exception 'Aluno não encontrado.'; end if;
     return aluno_foto_ler(p);
   end;
   $$`],
  // ================================================== v92: quem sai da corrente some das listas, mas o histórico fica
  // saida: a partir dessa data a pessoa não conta mais (a gira do próprio dia, se já encerrada, ainda conta: ver pessoas_excluir).
  [288, `alter table pessoas add column if not exists saida date`],
  [289, `alter table alunos add column if not exists saida date`],
  // p = { nomes: [...], funcao, entrada?, reativar? }. Nomes repetidos são ignorados.
  // reativar: quem tinha saído e é cadastrado de novo volta com o mesmo registro (o nome é único) e a função informada.
  [292, `create or replace function pessoas_criar(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_n int; v_volta int := 0;
   begin
     if coalesce((p ->> 'reativar')::boolean, false) then
       update pessoas set saida = null, funcao = p ->> 'funcao'
       where saida is not null
         and lower(btrim(nome)) in (select lower(btrim(n)) from jsonb_array_elements_text(coalesce(p -> 'nomes', '[]'::jsonb)) n);
       get diagnostics v_volta = row_count;
     end if;
     with novos as (
       select distinct on (lower(btrim(n))) btrim(n) as nome
       from jsonb_array_elements_text(coalesce(p -> 'nomes', '[]'::jsonb)) n
       where btrim(n) <> ''
     ), ins as (
       insert into pessoas (nome, funcao, experiente, entrada)
       select nome, p ->> 'funcao', false, nullif(p ->> 'entrada', '')::date from novos
       on conflict do nothing
       returning 1
     )
     select count(*) into v_n from ins;
     return jsonb_build_object('criadas', v_n + v_volta);
   end;
   $$`],
  // Excluir: o passado fica (giras encerradas, oferendas passadas ou encerradas); sai do que ainda vai acontecer.
  // Os dados pessoais (perfil, foto, Anamnese, senha) são apagados, como antes.
  [293, `create or replace function pessoas_excluir(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_id uuid := (p ->> 'id')::uuid;
     v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
     v_saida date := v_hoje;
   begin
     -- A gira de hoje já encerrada continua contando para quem saiu hoje.
     if exists (select 1 from giras where data = v_hoje and encerrada) then v_saida := v_hoje + 1; end if;
     update pessoas set saida = v_saida, limpeza = null, perfil = '{}'::jsonb, pin_hash = null, pin_versao = pin_versao + 1
     where id = v_id and saida is null;
     if not found then return jsonb_build_object('ok', false); end if;
     delete from pessoas_fotos where pessoa_id = v_id;
     delete from anamnese_respostas where pessoa_id = v_id;
     delete from anamnese_consentimentos where pessoa_id = v_id;
     delete from ausencias_previas where pessoa_id = v_id;
     update usuarios set pessoa_id = null where pessoa_id = v_id;
     update curimba_alunos set pessoa_id = null where pessoa_id = v_id;
     delete from presencas where pessoa_id = v_id and gira_data in (select data from giras where not encerrada and data >= v_saida);
     delete from duplas where v_id in (pessoa_id, medium_id) and gira_data in (select data from giras where not encerrada and data >= v_saida);
     update oferenda_mediuns om set excluido = true from oferendas o
     where om.pessoa_id = v_id and o.id = om.oferenda_id and o.status <> 'encerrado' and o.data >= v_hoje;
     update oferendas set responsavel_id = null where responsavel_id = v_id and status <> 'encerrado' and data >= v_hoje;
     update iemanja_grupos set responsavel_id = null
     where responsavel_id = v_id and evento_id in (select id from iemanja_eventos where encerrado_em is null);
     return jsonb_build_object('ok', true);
   end;
   $$`],
  // Apagar de vez quem foi excluído: o histórico (presença, duplas, linhas de oferenda) não some junto com o
  // cadastro — as encerradas têm o retrato. Tira as chaves estrangeiras com "on delete cascade" dessas tabelas.
  [323, `do $$ declare r record;
   begin
     for r in select c.conname, t.relname from pg_constraint c join pg_class t on t.oid = c.conrelid
              where c.contype = 'f' and t.relname in ('presencas', 'duplas', 'oferenda_mediuns', 'oferenda_alunos')
                and c.confrelid in ('pessoas'::regclass, 'alunos'::regclass)
     loop
       execute format('alter table %I drop constraint %I', r.relname, r.conname);
     end loop;
   end $$`],
  // ================================================== v110: Pedir já gera o link de pagamento (ASAAS)
  // ================================================== v111: a linha do pedido guarda "Grupo · Item"
  // ================================================== v112: CPF no Perfil
  // Fica fora do perfil (jsonb), numa tabela só dele, e cifrado pelo backend (api/_lib/cpf.js):
  // não vai nas listas de perfis, no backup nem para quem administra o Perfil. O banco nunca vê o número.
  [392, `create table if not exists pessoas_cpf (
     pessoa_id      uuid primary key references pessoas(id) on delete cascade,
     cifrado        text not null,
     atualizado_em  timestamptz not null default now(),
     atualizado_por text not null default ''
   )`],
  // Excluir a pessoa (saida preenchida) apaga o CPF junto com o perfil, a foto e a senha.
  [394, `create or replace function pessoas_cpf_saida()
   returns trigger language plpgsql as $$
   begin
     if new.saida is not null and old.saida is null then delete from pessoas_cpf where pessoa_id = new.id; end if;
     return new;
   end;
   $$`],
  [395, `drop trigger if exists pessoas_cpf_saida on pessoas`],
  [396, `create trigger pessoas_cpf_saida after update of saida on pessoas
   for each row execute function pessoas_cpf_saida()`],
  // ================================================== v123: dados dos alunos (CPF, nome completo, e-mail, celular) e pendências
  // Nome completo, celular e e-mail ficam no perfil do aluno (info.nome / info.celular / info.email, os mesmos que ele
  // preenche no Perfil); o CPF fica cifrado em alunos_cpf, como o da corrente, com um hash (HMAC da CPF_CHAVE) para
  // ligar o aluno às cobranças vencidas do ASAAS sem decifrar: o atraso guarda o hash do CPF do cliente.
  [432, `create table if not exists alunos_cpf (
     aluno_id       uuid primary key references alunos (id) on delete cascade,
     cifrado        text not null,
     hash           text not null,
     atualizado_em  timestamptz not null default now(),
     por            text not null default ''
   )`],
  [433, `create index if not exists alunos_cpf_hash on alunos_cpf (hash)`],
  // p = { id, nomeCompleto?, celular?, email? } — só muda o que vier.
  [436, `create or replace function aluno_dados_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update alunos set
       perfil = coalesce(perfil, '{}'::jsonb) || jsonb_build_object('info', coalesce(perfil -> 'info', '{}'::jsonb)
                 || case when p ? 'nomeCompleto' then jsonb_build_object('nome', p ->> 'nomeCompleto') else '{}'::jsonb end
                 || case when p ? 'celular' then jsonb_build_object('celular', p ->> 'celular') else '{}'::jsonb end
                 || case when p ? 'email' then jsonb_build_object('email', p ->> 'email') else '{}'::jsonb end)
     where id = (p ->> 'id')::uuid and saida is null;
     if not found then raise exception 'Aluno não encontrado.'; end if;
     return jsonb_build_object('ok', true);
   end;
   $$`],
  // p = { id, cifrado, hash, por } — cifrado '' apaga.
  [437, `create or replace function aluno_cpf_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if coalesce(p ->> 'cifrado', '') = '' then
       delete from alunos_cpf where aluno_id = (p ->> 'id')::uuid;
     else
       insert into alunos_cpf (aluno_id, cifrado, hash, por) values ((p ->> 'id')::uuid, p ->> 'cifrado', p ->> 'hash', coalesce(p ->> 'por', ''))
       on conflict (aluno_id) do update set cifrado = excluded.cifrado, hash = excluded.hash, por = excluded.por, atualizado_em = now();
     end if;
     return jsonb_build_object('ok', true);
   end;
   $$`],
  [438, `create or replace function aluno_cpf_ler(p jsonb)
   returns jsonb language sql stable as $$
     select to_jsonb(cifrado) from alunos_cpf where aluno_id = (p ->> 'id')::uuid
   $$`],
  // Cadastro feito pela própria pessoa na tela de login: entra como aluno sem turma (o admin depois põe no lugar certo).
  [442, `alter table alunos add column if not exists autocadastro_em timestamptz`],
  // ================================================== v125: ex-alunos (excluir guarda o cadastro; apagar de vez é um segundo passo)
  // Excluir o aluno leva para Ex-alunos: sai das listas, do login e das próximas oferendas, mas perfil, foto, senha e
  // CPF ficam guardados (pode voltar). Excluir dos Ex-alunos apaga os dados na hora (apagado_em) e o registro some de vez
  // quando nada aberto depende dele (apagar_excluidos); o que foi encerrado continua pelo retrato.
  [443, `alter table alunos add column if not exists apagado_em timestamptz`],
  // Apagar de vez (só ex-aluno): perfil, foto, senha e CPF somem na hora; o nome é trocado para liberar o original
  // (é único) e o registro sai quando nada aberto depender dele.
  [446, `create or replace function aluno_apagar(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_id uuid := (p ->> 'id')::uuid;
   begin
     update alunos set apagado_em = now(), perfil = '{}'::jsonb, foto = null, pin_hash = null, pin_versao = pin_versao + 1,
                       nome = left(nome, 50) || ' (apagado ' || to_char(now() at time zone 'America/Sao_Paulo', 'DD/MM/YY HH24:MI:SS') || ')'
     where id = v_id and saida is not null and apagado_em is null;
     if not found then raise exception 'Só dá para apagar de vez quem está em Ex-alunos.'; end if;
     delete from alunos_cpf where aluno_id = v_id;
     update asaas2_atrasos set aluno_id = null where aluno_id = v_id;
     delete from login_falhas where email = 'pina:' || v_id::text;
     perform apagar_excluidos();
     return alunos_estado();
   end;
   $$`],
  // Cadastrar de novo o nome de um ex-aluno o traz de volta (com o que tinha); quem foi apagado de vez não volta.
  [448, `create or replace function alunos_criar(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_n int; v_volta int;
   begin
     update alunos set saida = null, turma_id = nullif(p ->> 'turmaId', '')::uuid
     where saida is not null and apagado_em is null
       and lower(btrim(nome)) in (select lower(btrim(n)) from jsonb_array_elements_text(coalesce(p -> 'nomes', '[]'::jsonb)) n);
     get diagnostics v_volta = row_count;
     with novos as (
       select distinct on (lower(btrim(n))) btrim(n) as nome
       from jsonb_array_elements_text(coalesce(p -> 'nomes', '[]'::jsonb)) n where btrim(n) <> ''
     ), ins as (
       insert into alunos (nome, turma_id) select nome, nullif(p ->> 'turmaId', '')::uuid from novos
       on conflict do nothing returning 1
     )
     select count(*) into v_n from ins;
     return alunos_estado() || jsonb_build_object('criadas', v_n + v_volta);
   end;
   $$`],
  // ================================================== v126: UP CPJ leva o CPF; limite de consultas por IP no login e no Criar cadastro
  // O CPF do aluno é cifrado com o id do aluno; na corrente, com o id da pessoa. O backend decifra antes, gera o id da
  // pessoa e manda o CPF já cifrado para ela (p.pessoaId, p.cpfCifrado): tudo numa transação só, sem perder o CPF.
  [451, `create or replace function aluno_transferir_cambone(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_id uuid := (p ->> 'id')::uuid;
     v_aluno alunos%rowtype;
     v_pessoa_id uuid := coalesce(nullif(p ->> 'pessoaId', '')::uuid, gen_random_uuid());
   begin
     select * into v_aluno from alunos where id = v_id and saida is null for update;
     if not found then raise exception 'Aluno não encontrado.'; end if;
     if exists (select 1 from pessoas where lower(btrim(nome)) = lower(btrim(v_aluno.nome))) then
       raise exception 'Já existe uma pessoa da corrente com esse nome.';
     end if;

     insert into pessoas (id, nome, funcao, perfil, pin_hash, pin_versao, entrada)
       values (v_pessoa_id, v_aluno.nome, 'cambone', v_aluno.perfil, v_aluno.pin_hash, v_aluno.pin_versao, (now() at time zone 'America/Sao_Paulo')::date);
     if v_aluno.foto is not null then
       insert into pessoas_fotos (pessoa_id, foto) values (v_pessoa_id, v_aluno.foto);
     end if;
     if coalesce(p ->> 'cpfCifrado', '') <> '' then
       insert into pessoas_cpf (pessoa_id, cifrado, atualizado_em, atualizado_por) values (v_pessoa_id, p ->> 'cpfCifrado', now(), 'UP CPJ');
     end if;
     insert into oferenda_mediuns (oferenda_id, pessoa_id, pagamento, entrega, excluido, atualizado_em)
       select oa.oferenda_id, v_pessoa_id, oa.pagamento, oa.entrega, oa.excluido, oa.atualizado_em
       from oferenda_alunos oa join oferendas o on o.id = oa.oferenda_id
       where oa.aluno_id = v_id and o.status <> 'encerrado'
       on conflict (oferenda_id, pessoa_id) do update set
         pagamento = excluded.pagamento, entrega = excluded.entrega,
         excluido = excluded.excluido, atualizado_em = excluded.atualizado_em;
     delete from oferenda_alunos oa using oferendas o
       where oa.aluno_id = v_id and o.id = oa.oferenda_id and o.status <> 'encerrado';
     update oferenda_doacoes d set pessoa_chave = 'p:' || v_pessoa_id::text
       from oferenda_itens i join oferendas o on o.id = i.oferenda_id
       where d.item_id = i.id and o.status <> 'encerrado' and d.pessoa_chave = 'a:' || v_id::text;
     delete from alunos where id = v_id;

     return alunos_estado() || jsonb_build_object('pessoas', pessoas_listar('{"todas": true}'::jsonb));
   exception when unique_violation then
     raise exception 'Já existe uma pessoa da corrente com esse nome.';
   end;
   $$`],
  [456, `create or replace function pessoas_celular_unico()
   returns trigger language plpgsql as $$
   declare v_cel text := celular_chave(new.perfil -> 'info' ->> 'celular');
   begin
     if v_cel = '' or new.saida is not null then return new; end if;
     if tg_op = 'UPDATE' and old.saida is null and celular_chave(old.perfil -> 'info' ->> 'celular') = v_cel then return new; end if;
     if celular_em_uso(v_cel, new.id, null, new.nome) then
       raise exception 'Este celular já está em outro cadastro. Cada celular só pode ter um cadastro.';
     end if;
     return new;
   end;
   $$`],
  [457, `drop trigger if exists pessoas_celular_unico on pessoas`],
  [458, `create trigger pessoas_celular_unico before insert or update of perfil, saida on pessoas
   for each row execute function pessoas_celular_unico()`],
  [459, `create or replace function alunos_celular_unico()
   returns trigger language plpgsql as $$
   declare v_cel text := celular_chave(new.perfil -> 'info' ->> 'celular');
   begin
     if v_cel = '' or new.apagado_em is not null then return new; end if;
     if tg_op = 'UPDATE' and old.apagado_em is null and celular_chave(old.perfil -> 'info' ->> 'celular') = v_cel then return new; end if;
     if celular_em_uso(v_cel, null, new.id, new.nome) then
       raise exception 'Este celular já está em outro cadastro. Cada celular só pode ter um cadastro.';
     end if;
     return new;
   end;
   $$`],
  [460, `drop trigger if exists alunos_celular_unico on alunos`],
  [461, `create trigger alunos_celular_unico before insert or update of perfil, saida, apagado_em on alunos
   for each row execute function alunos_celular_unico()`],
  // ================================================== v130: Criar cadastro acha o cadastro pelo CPF
  // O CPF da corrente ganha um hash (HMAC da CPF_CHAVE, como o dos alunos) para achar o cadastro sem decifrar todos.
  // As linhas de antes (e as do UP CPJ) ficam com hash '': o backend preenche na busca (o banco não tem a chave).
  [473, `alter table pessoas_cpf add column if not exists hash text not null default ''`],
  [474, `create index if not exists pessoas_cpf_hash on pessoas_cpf (hash)`],
  // ================================================== v131: alunos de curimba de fora da corrente viram alunos (turma Curimba)
  // Quem é da corrente continua ligado à pessoa (pessoa_id). Quem era "de fora" (só o nome, entrava pela palavra-passe
  // curimba, que acabou) vira aluno da turma Curimba em Alunos e entra como os outros alunos (e-mail, celular ou CPF).
  // As aulas e a presença continuam na mesma linha de curimba_alunos, agora ligada ao aluno (aluno_id).
  [479, `alter table curimba_alunos add column if not exists aluno_id uuid references alunos (id) on delete set null`],
  [480, `create unique index if not exists curimba_alunos_aluno on curimba_alunos (aluno_id) where aluno_id is not null`],
  // A turma Curimba: guardada pelo id (o admin pode renomear); se foi removida, é criada de novo quando precisar.
  [481, `create or replace function turma_curimba()
   returns uuid language plpgsql as $$
   declare v uuid;
   begin
     select t.id into v from sistema s join turmas_alunos t on t.id::text = s.valor where s.chave = 'turma_curimba';
     if v is null then
       select id into v from turmas_alunos where lower(btrim(nome)) = 'curimba';
       if v is null then insert into turmas_alunos (nome) values ('Curimba') returning id into v; end if;
       insert into sistema (chave, valor) values ('turma_curimba', v::text)
       on conflict (chave) do update set valor = excluded.valor;
     end if;
     return v;
   end;
   $$`],
  [482, `select turma_curimba()`],
  // Aluno que entra na turma Curimba (cadastro, mudança de turma) vira aluno de curimba: liga à linha de mesmo nome
  // ainda sem cadastro (de antes desta versão) ou cria uma linha nova.
  [483, `create or replace function alunos_turma_curimba()
   returns trigger language plpgsql as $$
   declare v_turma uuid;
   begin
     select t.id into v_turma from sistema s join turmas_alunos t on t.id::text = s.valor where s.chave = 'turma_curimba';
     if v_turma is null or new.turma_id is distinct from v_turma or new.saida is not null then return new; end if;
     if tg_op = 'UPDATE' and old.turma_id is not distinct from new.turma_id then return new; end if;
     if exists (select 1 from curimba_alunos where aluno_id = new.id) then return new; end if;
     update curimba_alunos set aluno_id = new.id
      where id = (select id from curimba_alunos where aluno_id is null and pessoa_id is null
                   and lower(btrim(nome)) = lower(btrim(new.nome)) limit 1);
     if not found then insert into curimba_alunos (nome, aluno_id) values (new.nome, new.id); end if;
     return new;
   end;
   $$`],
  [484, `drop trigger if exists alunos_turma_curimba on alunos`],
  [485, `create trigger alunos_turma_curimba after insert or update of turma_id on alunos
   for each row execute function alunos_turma_curimba()`],
  // UP CPJ: o aluno vira pessoa da corrente com o mesmo nome; as aulas de curimba vão junto (a linha passa para a pessoa).
  [486, `create or replace function pessoas_curimba_do_aluno()
   returns trigger language plpgsql as $$
   begin
     if not exists (select 1 from curimba_alunos where pessoa_id = new.id) then
       update curimba_alunos ca set pessoa_id = new.id
         from alunos al
        where ca.aluno_id = al.id and ca.pessoa_id is null and lower(btrim(al.nome)) = lower(btrim(new.nome));
     end if;
     return new;
   end;
   $$`],
  [487, `drop trigger if exists pessoas_curimba_do_aluno on pessoas`],
  [488, `create trigger pessoas_curimba_do_aluno after insert on pessoas
   for each row execute function pessoas_curimba_do_aluno()`],
  // Os de fora de antes: liga ao aluno de mesmo nome que já existir; os outros viram alunos da turma Curimba (o gatilho liga).
  [489, `update curimba_alunos ca set aluno_id = al.id
     from alunos al
    where ca.pessoa_id is null and ca.aluno_id is null and lower(btrim(al.nome)) = lower(btrim(ca.nome))
      and not exists (select 1 from curimba_alunos x where x.aluno_id = al.id)`],
  [490, `insert into alunos (nome, turma_id)
   select btrim(ca.nome), turma_curimba() from curimba_alunos ca
    where ca.pessoa_id is null and ca.aluno_id is null
   on conflict do nothing`],
  [491, `create or replace function curimba_estado(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object(
       'alunos', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'nome', coalesce(pe.nome, al.nome, a.nome), 'pessoaId', a.pessoa_id,
                                                               'alunoId', a.aluno_id)
                                            order by lower(coalesce(pe.nome, al.nome, a.nome)))
                           from curimba_alunos a left join pessoas pe on pe.id = a.pessoa_id left join alunos al on al.id = a.aluno_id
                          where al.id is null or al.saida is null), '[]'::jsonb),
       'aulas', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'data', data, 'nome', nome) order by data) from curimba_aulas), '[]'::jsonb),
       'presencas', coalesce((select jsonb_agg(jsonb_build_object('aulaId', aula_id, 'alunoId', aluno_id, 'status', status)) from curimba_presencas), '[]'::jsonb))
   $$`],
  // p = { pessoaId } (da corrente) ou { nome } (aluno: o de mesmo nome, ou um novo na turma Curimba).
  [492, `create or replace function curimba_aluno_criar(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_pessoa uuid := nullif(p ->> 'pessoaId', '')::uuid;
     v_nome text := btrim(coalesce(p ->> 'nome', ''));
     v_aluno uuid;
   begin
     if v_pessoa is not null then
       select nome into v_nome from pessoas where id = v_pessoa;
       if not found then raise exception 'Pessoa não encontrada.'; end if;
       if exists (select 1 from curimba_alunos where pessoa_id = v_pessoa) then raise exception 'Essa pessoa já é aluna da curimba.'; end if;
       insert into curimba_alunos (nome, pessoa_id) values (v_nome, v_pessoa);
       return curimba_estado();
     end if;
     if v_nome = '' then raise exception 'Digite o nome.'; end if;
     if exists (select 1 from curimba_alunos a left join pessoas pe on pe.id = a.pessoa_id left join alunos al on al.id = a.aluno_id
                 where lower(btrim(coalesce(pe.nome, al.nome, a.nome))) = lower(v_nome)) then
       raise exception 'Já existe um aluno com esse nome.';
     end if;
     if exists (select 1 from pessoas where saida is null and lower(btrim(nome)) = lower(v_nome)) then
       raise exception 'Essa pessoa é da corrente: escolha em "Da corrente".';
     end if;
     select id into v_aluno from alunos where lower(btrim(nome)) = lower(v_nome);
     if v_aluno is null then
       insert into alunos (nome, turma_id) values (v_nome, turma_curimba()) returning id into v_aluno;
     elsif exists (select 1 from alunos where id = v_aluno and saida is not null) then
       raise exception 'Esse nome é de um ex-aluno: traga de volta em Pessoas → Alunos → Ex-alunos e ponha na turma Curimba.';
     end if;
     insert into curimba_alunos (nome, aluno_id) select v_nome, v_aluno
      where not exists (select 1 from curimba_alunos where aluno_id = v_aluno);
     return curimba_estado();
   end;
   $$`],
  // As aulas de quem está logado: { alunoId } (linha de curimba_alunos), { aluno } (aluno de Alunos) ou { pessoaId }.
  [493, `create or replace function curimba_minha(p jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object('aulas', coalesce((select jsonb_agg(jsonb_build_object('data', au.data, 'nome', au.nome, 'status', cp.status) order by au.data)
                                                  from curimba_aulas au left join curimba_presencas cp on cp.aula_id = au.id and cp.aluno_id = a.id), '[]'::jsonb))
     from curimba_alunos a
     where case when nullif(p ->> 'alunoId', '') is not null then a.id = (p ->> 'alunoId')::uuid
                when nullif(p ->> 'aluno', '') is not null then a.aluno_id = (p ->> 'aluno')::uuid
                else a.pessoa_id = nullif(p ->> 'pessoaId', '')::uuid end
   $$`],
  // ================================================== v134: consulentes e Cadastros pelo login (aba Pessoas)
  // Quem se cadastra pelo login entra como aluno sem turma ("novo"). O admin decide para onde vai: uma turma de alunos,
  // Consulentes ou a corrente (UP CPJ). Consulente é o mesmo cadastro (login, senha, CPF, Perfil) numa turma escondida,
  // Consulentes: fica fora das listas de alunos, das oferendas e da Iemanjá. O que ele vê é o perfil Consulentes.
  [497, `create or replace function turma_consulentes()
   returns uuid language plpgsql as $$
   declare v uuid;
   begin
     select t.id into v from sistema s join turmas_alunos t on t.id::text = s.valor where s.chave = 'turma_consulentes';
     if v is null then
       select id into v from turmas_alunos where lower(btrim(nome)) = 'consulentes';
       if v is null then insert into turmas_alunos (nome) values ('Consulentes') returning id into v; end if;
       insert into sistema (chave, valor) values ('turma_consulentes', v::text)
       on conflict (chave) do update set valor = excluded.valor;
     end if;
     return v;
   end;
   $$`],
  [498, `select turma_consulentes()`],
  [499, `create or replace function turma_consulentes_id()
   returns uuid language sql stable as $$
     select t.id from sistema s join turmas_alunos t on t.id::text = s.valor where s.chave = 'turma_consulentes'
   $$`],
  // ================================================== v139: bloquear o acesso do aluno ao app
  // Quem edita Alunos marca "Bloquear acesso ao app": o login recusa e a sessão aberta cai no próximo pedido.
  // O cadastro, as presenças e o resto ficam como estão; desmarcar devolve o acesso.
  [508, `alter table alunos add column if not exists bloqueado boolean not null default false`],
  [539, `drop trigger if exists diario_pessoa_apagada on pessoas`],
  [540, `create trigger diario_pessoa_apagada after delete on pessoas for each row execute function diario_apagar_trg('p:')`],
  [541, `drop trigger if exists diario_aluno_apagado on alunos`],
  [542, `create trigger diario_aluno_apagado after delete on alunos for each row execute function diario_apagar_trg('a:')`],
  // ================================================== v154: foto das pessoas com versão
  // A foto pequena do "Você nesta gira" e do Perfil vinha do banco a cada abertura do app, uma ida por pessoa.
  // Agora a lista de pessoas leva a versão (fotoV, coluna gerada como nas Compras; nula = sem foto, nem busca) e o
  // endereço com ?v= fica guardado no aparelho. Trocar a foto sobe a versão dos dados, para a lista nova chegar.
  [561, `alter table pessoas_fotos add column if not exists foto_v text generated always as (substr(md5(foto), 1, 10)) stored`],
  [562, `drop trigger if exists versao_dados on pessoas_fotos`],
  [563, `create trigger versao_dados after insert or update or delete on pessoas_fotos for each row execute function versao_dados_subir()`],
  [573, `create or replace function aluno_no_grupo(t uuid, g text[])
   returns boolean language sql stable as $$
     select coalesce((t is not null and ('turma:' || t::text) = any(g))
       or (t is distinct from turma_consulentes_id() and t is distinct from turma_oferenda_id()
           and ('alunos' = any(g) or (t is null and 'alunos:sem' = any(g)))), false)
   $$`],
  // ================================================== v160: menos idas e menos dados lidos (visitas, uma pessoa, doar)
  // As abas abertas que pegam carona na abertura do app: uma chamada para todas, em vez de uma por aba.
  // Igual à v154, com { id } para ler uma pessoa só (quem procurava uma pessoa lia a corrente inteira).
  [593, `create or replace function pessoas_listar(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(to_jsonb(x) order by lower(x.nome)), '[]'::jsonb) from (
       select pe.id, pe.nome, pe.funcao, pe.experiente, pe.linhas, pe.limpeza, pe.entrada, pe.saida,
              coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'inicio', l.inicio, 'fim', l.fim, 'motivo', l.motivo) order by l.inicio)
                        from licencas l where l.pessoa_id = pe.id), '[]'::jsonb) as licencas,
              coalesce(pe.perfil -> 'outros', '{}'::jsonb) as "guiasAtendimento",
              nullif(pe.perfil -> 'guias' -> 'chefe' ->> 'linha', '') as "guiaChefe",
              nullif(pe.perfil -> 'guias' -> 'frente' ->> 'linha', '') as "guiaFrente",
              pe.afinidade_extra as "afinidadeExtra", pe.afinidade_passe as "afinidadePasse",
              case when (pe.perfil -> 'info' ->> 'nascimento') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
                   then substring(pe.perfil -> 'info' ->> 'nascimento' from 6 for 5) end as aniversario,
              (select f.foto_v from pessoas_fotos f where f.pessoa_id = pe.id) as "fotoV"
       from pessoas pe
       where (pe.saida is null or coalesce((p ->> 'todas')::boolean, false))
         and (nullif(p ->> 'id', '') is null or pe.id = (p ->> 'id')::uuid)
     ) x;
   $$`],
  [601, `drop trigger if exists oferendas_incluir_pessoas on pessoas`],
  [602, `create trigger oferendas_incluir_pessoas after insert or update of funcao, saida on pessoas
   for each statement execute function oferendas_incluir_novos_gatilho()`],
  [603, `drop trigger if exists oferendas_incluir_alunos on alunos`],
  [604, `create trigger oferendas_incluir_alunos after insert or update of turma_id, saida on alunos
   for each statement execute function oferendas_incluir_novos_gatilho()`],
  // p = { eventoId } → [{ pessoaId, nome }] de quem vai (ativos na corrente), por nome.

  // ================================================== v170: versão do app de cada pessoa e "forçar atualização" (saiu na v186)

  // ---------- v171: resumo público da fila (guardado pela Vercel) ----------
  // p = { data } — o mesmo para todos: o resumo sem a própria senha e os números aguardando de cada tipo, em ordem,
  // para a página /fila calcular sozinha quantos estão na frente (a mesma conta de fila_json). Sem nomes.
  // (fila_resumo foi redefinida na v184 e mora lá.)

  // ---------- v172: o aluno volta ao app com a versão dos dados ----------
  // O que o aluno recebe (eventos, tipos de evento, orações, curimba, config) sobe versao_dados(): com a mesma versão,
  // a volta ao app responde só "sem mudança". Em jsonb para ir no lote da sessão (db.lote chama f($1::jsonb)).
  [631, `create or replace function aluno_versao(p jsonb default '{}'::jsonb)
   returns jsonb language sql volatile as $$
     select to_jsonb(versao_dados())
   $$`],
  [645, `alter table pessoas drop constraint if exists pessoas_limpeza_check`],
  [646, `alter table pessoas add constraint pessoas_limpeza_check check (limpeza between 1 and 12)`],
  // ---------- v187: perfil Alunos (o que os alunos veem, como o de Consulentes) e sai o perfil Usuário ----------
  // O perfil Alunos entra pela lista dos perfis padrão (shared/permissoes.js), nascendo com o que era fixo antes. A
  // sessão do aluno lê as abas dele (substitui a aluno_acesso da v134). O Usuário sai só se ninguém estiver nele.
  // Vale também para o ex-aluno (v243): só quem foi apagado de vez não entra.
  [712, `create or replace function aluno_acesso(p jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object('id', a.id, 'nome', a.nome, 'turmaId', a.turma_id, 'temSenha', a.pin_hash is not null, 'pinVersao', a.pin_versao,
                               'consulente', a.turma_id is not distinct from turma_consulentes_id() and a.turma_id is not null,
                               'grupoOferenda', a.turma_id is not distinct from turma_oferenda_id() and a.turma_id is not null,
                               'abasConsulente', (select abas from perfis where chave = 'consulente'),
                               'abasAluno', (select abas from perfis where chave = 'aluno'),
                               'abasExAluno', (select abas from perfis where chave = 'ex_aluno'), 'bloqueado', a.bloqueado,
                               'exAluno', a.saida is not null)
     from alunos a where a.id = (p ->> 'id')::uuid and a.apagado_em is null
   $$`],
  // ================================================== v236: índices nas FKs mais consultadas
  [941, `create index if not exists alunos_turma_idx on alunos (turma_id) where turma_id is not null`],
  [951, `create index if not exists curimba_presencas_aluno_idx on curimba_presencas (aluno_id)`],
  // ================================================== v243: ex-aluno continua entrando no app; só o bloqueio tira o acesso
  // Remover a turma leva os alunos dela para Ex-alunos. Com gente nela, a turma não é apagada: fica arquivada
  // (removida_em) e concluída, para o ex-aluno manter os orixás e os eventos que ela tinha. Sai das listas de Alunos.
  [992, `alter table turmas_alunos add column if not exists removida_em timestamptz`],
  // A lista do grupo Oferenda vai à parte (grupoOferenda), para o admin das oferendas pôr essas pessoas numa oferenda.
  [994, `create or replace function alunos_estado(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object(
       'turmas', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'nome', nome) order by lower(nome)) from turmas_alunos
                           where removida_em is null and id is distinct from (select turma_consulentes_id()) and id is distinct from (select turma_oferenda_id())), '[]'::jsonb),
       'alunos', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'nome', nome, 'turmaId', turma_id, 'bloqueado', bloqueado) order by lower(nome)) from alunos
                           where saida is null and turma_id is distinct from (select turma_consulentes_id()) and turma_id is distinct from (select turma_oferenda_id())), '[]'::jsonb),
       'grupoOferenda', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'nome', nome) order by lower(nome)) from alunos
                           where saida is null and turma_id = (select turma_oferenda_id())), '[]'::jsonb))
   $$`],
  // Excluir o aluno leva para Ex-alunos: sai das listas e das próximas oferendas, mas continua entrando no app.
  [996, `create or replace function aluno_excluir(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_id uuid := (p ->> 'id')::uuid;
     v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
   begin
     update alunos set saida = v_hoje
     where id = v_id and saida is null;
     update oferenda_alunos oa set excluido = true from oferendas o
     where oa.aluno_id = v_id and o.id = oa.oferenda_id and o.status <> 'encerrado' and o.data >= v_hoje;
     return alunos_estado();
   end;
   $$`],
  // Ex-aluno volta para os alunos com tudo o que tinha (a turma de antes, se ainda existir).
  [997, `create or replace function aluno_reativar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update alunos set saida = null,
            turma_id = case when exists (select 1 from turmas_alunos t where t.id = alunos.turma_id and t.removida_em is null) then turma_id end
     where id = (p ->> 'id')::uuid and saida is not null and apagado_em is null;
     if not found then raise exception 'Ex-aluno não encontrado.'; end if;
     return alunos_estado();
   end;
   $$`],
  // p = { id, bloqueado }
  [998, `create or replace function aluno_bloquear(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update alunos set bloqueado = coalesce((p ->> 'bloqueado')::boolean, false) where id = (p ->> 'id')::uuid and apagado_em is null;
     if not found then raise exception 'Aluno não encontrado.'; end if;
     return alunos_estado();
   end;
   $$`],
  // Autocadastro: aluno e ex-aluno já têm cadastro, então entram com ele em vez de criar outro.
  [999, `create or replace function aluno_autocadastro(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_nome text := btrim(p ->> 'nome');
     v_email text := lower(btrim(coalesce(p ->> 'email', '')));
     v_cel text := celular_chave(p ->> 'celular');
     v_id uuid; v_versao int;
     v_perfil jsonb := jsonb_build_object('info', jsonb_build_object('nome', btrim(p ->> 'nome'), 'celular', p ->> 'celular', 'email', v_email));
   begin
     if (select count(*) from alunos where autocadastro_em > now() - interval '1 hour') >= 20 then
       raise exception 'Muitos cadastros na última hora. Tente de novo mais tarde.';
     end if;
     if exists (select 1 from alunos where lower(btrim(nome)) = lower(v_nome) and apagado_em is null) then
       raise exception 'Já existe um aluno com esse nome. Se for você, entre com o seu e-mail ou celular; senão, coloque o sobrenome.';
     end if;
     if v_email <> '' and (exists (select 1 from usuarios where email = v_email)
        or exists (select 1 from pessoas where saida is null and lower(btrim(perfil -> 'info' ->> 'email')) = v_email)
        or exists (select 1 from alunos where apagado_em is null and lower(btrim(perfil -> 'info' ->> 'email')) = v_email)) then
       raise exception 'Já existe um cadastro com esse e-mail. Entre com ele ou fale com a administração.';
     end if;
     if v_cel <> '' and (exists (select 1 from pessoas where saida is null and celular_chave(perfil -> 'info' ->> 'celular') = v_cel)
        or exists (select 1 from alunos where apagado_em is null and celular_chave(perfil -> 'info' ->> 'celular') = v_cel)) then
       raise exception 'Já existe um cadastro com esse celular. Entre com ele ou fale com a administração.';
     end if;
     if coalesce(p ->> 'cpfHash', '') <> '' and exists (select 1 from alunos_cpf c join alunos a on a.id = c.aluno_id and a.apagado_em is null
                                                       where c.hash = p ->> 'cpfHash') then
       raise exception 'Já existe um cadastro com esse CPF. Fale com a administração.';
     end if;
     insert into alunos (id, nome, perfil, pin_hash, pin_versao, autocadastro_em)
     values ((p ->> 'id')::uuid, v_nome, v_perfil, p ->> 'pinHash', 1, now())
     returning id, pin_versao into v_id, v_versao;
     return jsonb_build_object('id', v_id, 'nome', v_nome, 'pinVersao', v_versao);
   exception when unique_violation then
     raise exception 'Já existe um cadastro com esse nome. Coloque o sobrenome ou fale com a administração.';
   end;
   $$`],
  // ================================================== v244: turma de origem do ex-aluno e autorização para repor amaci sem custo
  // turma_origem: de que turma veio quem está na turma "Ex-alunos" (as faltas de amaci são dela).
  [1003, `alter table alunos add column if not exists turma_origem uuid references turmas_alunos (id) on delete set null`],
  [1004, `alter table alunos add column if not exists repor_gratis boolean not null default false`],
  // O mesmo critério de nomeDeExAlunos (shared/amaci.js).
  [1005, `create or replace function turma_de_ex(v_nome text)
   returns boolean language sql immutable as $$
     select coalesce(v_nome, '') ~* '^[[:space:]]*ex[[:space:]-]*alun'
   $$`],
  // Ao entrar na turma Ex-alunos, guarda a turma de onde veio; ao ir para outra turma, esquece.
  [1006, `create or replace function alunos_turma_origem()
   returns trigger language plpgsql as $$
   begin
     if new.turma_id is null or new.turma_id is not distinct from old.turma_id then return new; end if;
     if not turma_de_ex((select nome from turmas_alunos where id = new.turma_id)) then
       new.turma_origem := null;
     elsif old.turma_id is not null and old.turma_id is distinct from turma_consulentes_id() and old.turma_id is distinct from turma_oferenda_id()
       and not turma_de_ex((select nome from turmas_alunos where id = old.turma_id)) then
       new.turma_origem := old.turma_id;
     end if;
     return new;
   end;
   $$`],
  // O nome da turma arquivada ganha "(removida)" para liberar o original (é único). Turma de origem de alguém também fica.
  [1007, `create or replace function turma_aluno_excluir(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_turma uuid := (p ->> 'id')::uuid;
     v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
     v_ids uuid[];
     v_nome text;
     v_novo text;
     v_n int := 1;
   begin
     select nome into v_nome from turmas_alunos where id = v_turma and removida_em is null
        and id is distinct from turma_consulentes_id() and id is distinct from turma_oferenda_id() for update;
     if not found then raise exception 'Turma não encontrada.'; end if;
     v_ids := array(select id from alunos where turma_id = v_turma and saida is null);
     update alunos set saida = v_hoje where id = any(v_ids);
     update oferenda_alunos oa set excluido = true from oferendas o
     where oa.aluno_id = any(v_ids) and o.id = oa.oferenda_id and o.status <> 'encerrado' and o.data >= v_hoje;
     if not exists (select 1 from alunos where (turma_id = v_turma or turma_origem = v_turma) and apagado_em is null) then
       delete from turmas_alunos where id = v_turma;
       return alunos_estado();
     end if;
     v_novo := left(btrim(v_nome), 26) || ' (removida)';
     while exists (select 1 from turmas_alunos where lower(btrim(nome)) = lower(v_novo)) loop
       v_n := v_n + 1;
       v_novo := left(btrim(v_nome), 26) || ' (removida ' || v_n || ')';
     end loop;
     update turmas_alunos set nome = v_novo, removida_em = now() where id = v_turma;
     insert into amaci_turmas (turma_id, concluida) values (v_turma, true)
     on conflict (turma_id) do update set concluida = true, atualizado_em = now();
     -- A turma Curimba é criada de novo quando precisar (turma_curimba).
     delete from sistema where chave = 'turma_curimba' and valor = v_turma::text;
     return alunos_estado();
   end;
   $$`],
  // Para quem edita Alunos: os dados, as pendências e a lista de ex-alunos (nome, turma de antes e data em que saiu).
  [1008, `create or replace function alunos_extras(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object(
       'dados', coalesce((select jsonb_agg(jsonb_build_object('id', al.id, 'nomeCompleto', coalesce(al.perfil -> 'info' ->> 'nome', ''),
                   'celular', coalesce(al.perfil -> 'info' ->> 'celular', ''), 'email', coalesce(al.perfil -> 'info' ->> 'email', ''), 'cifrado', c.cifrado,
                   'turmaOrigem', al.turma_origem, 'repor', al.repor_gratis))
                 from alunos al left join alunos_cpf c on c.aluno_id = al.id where al.saida is null), '[]'::jsonb),
       'pendencias', coalesce((select jsonb_agg(jsonb_build_object('alunoId', x.aluno_id, 'itens', x.itens))
                 from (select a.aluno_id, jsonb_agg(jsonb_build_object('conta', a.conta, 'valor', a.valor::float8, 'vencimento', a.vencimento,
                         'descricao', a.descricao, 'link', a.link) order by a.vencimento nulls last) as itens
                         from atrasos_validos() a join alunos al on al.id = a.aluno_id and al.saida is null
                        where a.pessoa_id is null group by a.aluno_id) x), '[]'::jsonb),
       'exAlunos', coalesce((select jsonb_agg(jsonb_build_object('id', al.id, 'nome', al.nome, 'turmaId', al.turma_id, 'saida', al.saida, 'bloqueado', al.bloqueado, 'repor', al.repor_gratis,
                   'turmaOrigem', al.turma_origem, 'turmaNome', coalesce((select t.nome from turmas_alunos t where t.id = al.turma_id), ''),
                   'nomeCompleto', coalesce(al.perfil -> 'info' ->> 'nome', '')) order by lower(al.nome))
                 from alunos al where al.saida is not null and al.apagado_em is null), '[]'::jsonb),
       -- De onde o ex-aluno pode ter vindo: também as turmas removidas (arquivadas).
       'turmasOrigem', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'nome', t.nome) order by lower(t.nome)) from turmas_alunos t
                 where not turma_de_ex(t.nome) and t.id is distinct from (select turma_consulentes_id()) and t.id is distinct from (select turma_oferenda_id())), '[]'::jsonb),
       'atualizadoEm', (select to_char(valor::timestamptz at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') from sistema where chave = 'asaas2_atualizado'))
   $$`],
  [1009, `drop trigger if exists alunos_turma_origem on alunos`],
  [1010, `create trigger alunos_turma_origem before update of turma_id on alunos
   for each row execute function alunos_turma_origem()`],
  // p = { id, turmaOrigem?, repor? } — só o que veio.
  [1011, `create or replace function aluno_amaci_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update alunos set
       turma_origem = case when p ? 'turmaOrigem' then nullif(p ->> 'turmaOrigem', '')::uuid else turma_origem end,
       repor_gratis = case when p ? 'repor' then (p ->> 'repor')::boolean else repor_gratis end
     where id = (p ->> 'id')::uuid and apagado_em is null;
     if not found then raise exception 'Aluno não encontrado.'; end if;
     return alunos_estado();
   exception when foreign_key_violation then
     raise exception 'Turma não encontrada.';
   end;
   $$`],
  // ================================================== v260: Amaci do ex-aluno
  // turmaOrigem: a última turma de quem está na turma Ex-alunos (os orixás são dela). turmaEx: a turma é de ex-alunos
  // (concluída ou chamada Ex-alunos), então a aba Amaci segue o perfil Ex-alunos (api/_lib/sessao.js).
  [1074, `create or replace function aluno_acesso(p jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object('id', a.id, 'nome', a.nome, 'turmaId', a.turma_id, 'temSenha', a.pin_hash is not null, 'pinVersao', a.pin_versao,
                               'consulente', a.turma_id is not distinct from turma_consulentes_id() and a.turma_id is not null,
                               'grupoOferenda', a.turma_id is not distinct from turma_oferenda_id() and a.turma_id is not null,
                               'abasConsulente', (select abas from perfis where chave = 'consulente'),
                               'abasAluno', (select abas from perfis where chave = 'aluno'),
                               'abasExAluno', (select abas from perfis where chave = 'ex_aluno'), 'bloqueado', a.bloqueado,
                               'exAluno', a.saida is not null, 'turmaOrigem', a.turma_origem,
                               'turmaEx', coalesce((select turma_de_ex(t.nome) or coalesce(m.concluida, false)
                                                      from turmas_alunos t left join amaci_turmas m on m.turma_id = t.id where t.id = a.turma_id), false))
     from alunos a where a.id = (p ->> 'id')::uuid and a.apagado_em is null
   $$`],
];
