// Migrações: eventos, tipos de evento e listas de convidados.
// Cada item é [N, comando]; N é a posição na lista MIGRACOES (db/esquema.js junta as áreas na ordem de N).

export default [
  // ================================================== v38: eventos da casa (todos veem os da semana na aba Gira)
  [117, `create table if not exists eventos (
     id         uuid primary key default gen_random_uuid(),
     data       date not null,
     nome       text not null check (length(btrim(nome)) between 1 and 120),
     criado_em  timestamptz not null default now()
   )`],
  [118, `create index if not exists eventos_por_data on eventos (data)`],
  // ================================================== v40: tipo do evento
  [126, `alter table eventos add column if not exists tipo text not null default 'evento' check (tipo in ('gira', 'amaci', 'aviso', 'evento'))`],
  // ================================================== v116: tipos de evento cadastrados pelo root, com as turmas de alunos que veem
  // A corrente vê todos os tipos. Alunos: gira e evento, todos; os outros tipos, só as turmas marcadas no tipo.
  [402, `create table if not exists eventos_tipos (
     chave      text primary key,
     nome       text not null check (length(btrim(nome)) between 1 and 40),
     turmas     uuid[] not null default '{}',
     criado_em  timestamptz not null default now()
   )`],
  [403, `create unique index if not exists eventos_tipos_nome_unico on eventos_tipos (lower(btrim(nome)))`],
  [404, `insert into eventos_tipos (chave, nome) values ('gira', 'Gira'), ('amaci', 'Amaci'), ('aviso', 'Aviso'), ('evento', 'Evento') on conflict do nothing`],
  [405, `alter table eventos drop constraint if exists eventos_tipo_check`],
  [406, `do $$ begin
     if not exists (select 1 from pg_constraint where conname = 'eventos_tipo_fk') then
       alter table eventos add constraint eventos_tipo_fk foreign key (tipo) references eventos_tipos (chave);
     end if;
   end $$`],
  // Renomear um tipo muda o selo que a corrente vê: sobe a versão dos dados.
  [407, `drop trigger if exists versao_dados on eventos_tipos`],
  [408, `create trigger versao_dados after insert or update or delete on eventos_tipos for each row execute function versao_dados_subir()`],
  // p = { aluno?: true, turmaId? } — com aluno, só os tipos que a turma vê.
  [409, `create or replace function eventos_listar(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'data', e.data, 'nome', e.nome, 'tipo', e.tipo, 'tipoNome', t.nome)
                     order by e.data, lower(e.nome)), '[]'::jsonb)
       from eventos e join eventos_tipos t on t.chave = e.tipo
      where not coalesce((p ->> 'aluno')::boolean, false)
         or e.tipo in ('gira', 'evento')
         or nullif(p ->> 'turmaId', '')::uuid = any(t.turmas)
   $$`],
  // ================================================== v117: excluir tipo de evento
  // Os quatro de sempre ficam (o app usa as chaves); tipo com eventos só sai depois de os eventos mudarem de tipo.
  [412, `create or replace function evento_tipo_excluir(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_qtd int;
   begin
     if p ->> 'chave' in ('gira', 'amaci', 'aviso', 'evento') then raise exception 'Este tipo não pode ser excluído.'; end if;
     select count(*) into v_qtd from eventos where tipo = p ->> 'chave';
     if v_qtd > 0 then
       raise exception '% com este tipo: mude o tipo deles antes de excluir.', case when v_qtd = 1 then 'Há 1 evento' else 'Há ' || v_qtd || ' eventos' end;
     end if;
     delete from eventos_tipos where chave = p ->> 'chave';
     if not found then raise exception 'Tipo não encontrado.'; end if;
     return eventos_tipos_estado();
   end;
   $$`],
  // ================================================== v136: tipos de evento por turma (T09 - Amaci…) e turmas com acesso à aba
  // ================================================== v137: amaci que já passou, cadastrado pelo root na aba Amaci
  // O evento criado pelo root em Presenças → "Cadastrar amaci que já passou" fica marcado (retroativo): nele o aluno
  // marca a própria presença sem a localização. Os outros amacis passados (cadastro normal de Eventos) só o root marca.
  [502, `alter table eventos add column if not exists retroativo boolean not null default false`],
  [701, `create table if not exists convite_eventos (
     id         uuid primary key default gen_random_uuid(),
     nome       text not null check (length(btrim(nome)) between 1 and 80),
     data       date not null,
     criado_em  timestamptz not null default now()
   )`],
  [702, `create table if not exists convite_pessoas (
     evento_id  uuid not null references convite_eventos (id) on delete cascade,
     chave      text not null,
     nome       text not null,
     lista      text not null,
     criado_em  timestamptz not null default now(),
     primary key (evento_id, chave)
   )`],
  [703, `create or replace function convite_evento_excluir(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     delete from convite_eventos where id = (p ->> 'id')::uuid;
     if not found then raise exception 'Evento não encontrado.'; end if;
     return convites_listar();
   end;
   $$`],
  // p = { eventoId, pessoas: [{ chave, nome, lista }] } — quem já está na lista fica como está.
  [704, `create or replace function convite_incluir(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if not exists (select 1 from convite_eventos where id = (p ->> 'eventoId')::uuid) then raise exception 'Evento não encontrado.'; end if;
     insert into convite_pessoas (evento_id, chave, nome, lista)
       select (p ->> 'eventoId')::uuid, x ->> 'chave', x ->> 'nome', x ->> 'lista'
       from jsonb_array_elements(coalesce(p -> 'pessoas', '[]'::jsonb)) x
     on conflict (evento_id, chave) do nothing;
     return convites_listar();
   end;
   $$`],
  // p = { eventoId, chave }
  [705, `create or replace function convite_remover(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     delete from convite_pessoas where evento_id = (p ->> 'eventoId')::uuid and chave = p ->> 'chave';
     if not found then raise exception 'Pessoa não encontrada na lista.'; end if;
     return convites_listar();
   end;
   $$`],
  // ---------- v188: sub-aba Eventos — a corrente responde (Vou / Não vou / Desisti) e põe convidados ----------
  // resposta: '' (o admin pôs e a pessoa não respondeu), 'vou', 'nao', 'desisti'. por: a chave de quem convidou
  // (só nos convidados que a própria pessoa da corrente pôs; o admin continua pondo e tirando qualquer um).
  [714, `alter table convite_pessoas add column if not exists resposta text not null default ''`],
  [715, `alter table convite_pessoas drop constraint if exists convite_pessoas_resposta_check`],
  [716, `alter table convite_pessoas add constraint convite_pessoas_resposta_check check (resposta in ('', 'vou', 'nao', 'desisti'))`],
  [717, `alter table convite_pessoas add column if not exists por text`],
  // Os eventos (os de hoje em diante primeiro, por data; depois os que passaram, do mais recente) com as pessoas, a
  // resposta de cada uma e quem convidou (com o nome do cadastro). Substitui a da v185.
  // O evento ainda aberto (de hoje em diante): a corrente só responde e convida nele.
  [718, `create or replace function convite_aberto(p_id uuid)
   returns void language plpgsql as $$
   begin
     if not exists (select 1 from convite_eventos where id = p_id) then raise exception 'Evento não encontrado.'; end if;
     if (select data from convite_eventos where id = p_id) < (now() at time zone 'America/Sao_Paulo')::date then
       raise exception 'Este evento já passou.';
     end if;
   end;
   $$`],
  // p = { eventoId, chave, nome, lista, resposta } — a resposta da própria pessoa (entra na lista se ainda não está).
  // Desisti só vale para quem tinha dito Vou.
  [719, `create or replace function convite_responder(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_atual text;
   begin
     perform convite_aberto((p ->> 'eventoId')::uuid);
     select resposta into v_atual from convite_pessoas where evento_id = (p ->> 'eventoId')::uuid and chave = p ->> 'chave';
     if p ->> 'resposta' = 'desisti' and coalesce(v_atual, '') <> 'vou' then raise exception 'Desisti é para quem tinha marcado Vou.'; end if;
     insert into convite_pessoas (evento_id, chave, nome, lista, resposta)
     values ((p ->> 'eventoId')::uuid, p ->> 'chave', p ->> 'nome', p ->> 'lista', p ->> 'resposta')
     on conflict (evento_id, chave) do update set resposta = excluded.resposta;
     return convites_listar();
   end;
   $$`],
  // p = { eventoId, por, chave, nome } — convidado de uma pessoa da corrente (vai para Convidados, já como Vou).
  [720, `create or replace function convite_convidar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     perform convite_aberto((p ->> 'eventoId')::uuid);
     if (select count(*) from convite_pessoas where evento_id = (p ->> 'eventoId')::uuid and por = p ->> 'por') >= 10 then
       raise exception 'Cada pessoa pode pôr até 10 convidados.';
     end if;
     insert into convite_pessoas (evento_id, chave, nome, lista, resposta, por)
     values ((p ->> 'eventoId')::uuid, p ->> 'chave', p ->> 'nome', 'Convidados', 'vou', p ->> 'por')
     on conflict (evento_id, chave) do nothing;
     if not found then raise exception 'Esse nome já está na lista.'; end if;
     return convites_listar();
   end;
   $$`],
  // p = { eventoId, chave, por } — a pessoa tira um convidado dela.
  [721, `create or replace function convite_tirar_convidado(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     perform convite_aberto((p ->> 'eventoId')::uuid);
     delete from convite_pessoas where evento_id = (p ->> 'eventoId')::uuid and chave = p ->> 'chave' and por = p ->> 'por';
     if not found then raise exception 'Convidado não encontrado.'; end if;
     return convites_listar();
   end;
   $$`],
  // Sub-aba Eventos: o evento também aparece na aba Geral (Vou / Não vou) e ganha uma descrição de até 5 linhas. v200.
  [781, `alter table convite_eventos add column if not exists geral boolean not null default false`],
  [782, `alter table convite_eventos add column if not exists descricao text not null default ''`],
  // p = { id?, nome, data, descricao? } (já validados no servidor; sem descricao, a de antes fica)
  [783, `create or replace function convite_evento_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if nullif(p ->> 'id', '') is null then
       insert into convite_eventos (nome, data, descricao) values (btrim(p ->> 'nome'), (p ->> 'data')::date, coalesce(p ->> 'descricao', ''));
     else
       update convite_eventos set nome = btrim(p ->> 'nome'), data = (p ->> 'data')::date,
         descricao = case when p ? 'descricao' then p ->> 'descricao' else descricao end
       where id = (p ->> 'id')::uuid;
       if not found then raise exception 'Evento não encontrado.'; end if;
     end if;
     return convites_listar();
   end;
   $$`],
  [784, `create or replace function convites_listar(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'nome', e.nome, 'data', e.data, 'geral', e.geral, 'descricao', e.descricao,
       'pessoas', (select coalesce(jsonb_agg(jsonb_build_object('chave', x.chave, 'nome', x.nome, 'lista', x.lista, 'resposta', x.resposta, 'por', x.por,
                     'porNome', (select pe.nome from pessoas pe where 'p:' || pe.id::text = x.por)) order by lower(x.nome)), '[]'::jsonb)
                     from convite_pessoas x where x.evento_id = e.id))
       order by (e.data < (now() at time zone 'America/Sao_Paulo')::date), case when e.data >= (now() at time zone 'America/Sao_Paulo')::date then e.data end, e.data desc), '[]'::jsonb)
     from convite_eventos e
   $$`],
  // p = { id, geral }
  [785, `create or replace function convite_evento_geral(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update convite_eventos set geral = coalesce((p ->> 'geral')::boolean, false) where id = (p ->> 'id')::uuid;
     if not found then raise exception 'Evento não encontrado.'; end if;
     return convites_listar();
   end;
   $$`],
  // ================================================== v223: foto do evento
  // eventos.foto: '' (sem foto), 'f:<id>' (eventos_fotos) ou 'o:<orixá>' (ponto riscado, arquivo do app). A imagem fica
  // fora da tabela eventos e o id é o md5 dela: a mesma foto em vários eventos é guardada uma vez só, e o endereço nunca muda.
  [890, `create table if not exists eventos_fotos (
     id         uuid primary key,
     foto       text not null,
     criado_em  timestamptz not null default now()
   )`],
  [891, `alter table eventos add column if not exists foto text not null default ''`],
  [892, `create or replace function eventos_listar(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'data', e.data, 'nome', e.nome, 'tipo', e.tipo, 'tipoNome', t.nome)
                     || case when e.foto = '' then '{}'::jsonb else jsonb_build_object('foto', e.foto) end
                     order by e.data, lower(e.nome)), '[]'::jsonb)
       from eventos e join eventos_tipos t on t.chave = e.tipo
      where not coalesce((p ->> 'aluno')::boolean, false)
         or e.tipo in ('gira', 'evento')
         or nullif(p ->> 'turmaId', '')::uuid = any(t.turmas)
   $$`],
  // p = { ..., fotoNova?: base64, foto?: '' | 'f:<id>' | 'o:<orixá>' | 'g:<item das Compras>' }. Sem os dois, a foto fica como está.
  // A foto das Compras é copiada: excluir ou trocar a do item não muda a do evento. Foto que nenhum evento usa sai do banco.
  [893, `create or replace function evento_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_foto text := p ->> 'foto'; v_img text := p ->> 'fotoNova';
   begin
     if not exists (select 1 from eventos_tipos where chave = p ->> 'tipo') then raise exception 'Escolha o tipo do evento.'; end if;
     if v_img is null and v_foto like 'g:%' then
       select foto into v_img from guias_itens where id = substr(v_foto, 3)::uuid;
       if v_img is null then raise exception 'Foto não encontrada.'; end if;
     end if;
     if v_img is not null then
       insert into eventos_fotos (id, foto) values (md5(v_img)::uuid, v_img) on conflict do nothing;
       v_foto := 'f:' || md5(v_img)::uuid;
     elsif v_foto like 'f:%' and not exists (select 1 from eventos_fotos where id = substr(v_foto, 3)::uuid) then
       raise exception 'Foto não encontrada.';
     end if;
     if coalesce(p ->> 'id', '') = '' then
       insert into eventos (data, nome, tipo, retroativo, foto)
       values ((p ->> 'data')::date, btrim(p ->> 'nome'), p ->> 'tipo', coalesce((p ->> 'retroativo')::boolean, false), coalesce(v_foto, ''));
     else
       update eventos set data = (p ->> 'data')::date, nome = btrim(p ->> 'nome'), tipo = p ->> 'tipo', foto = coalesce(v_foto, foto)
        where id = (p ->> 'id')::uuid;
       if not found then raise exception 'Evento não encontrado.'; end if;
     end if;
     delete from eventos_fotos f where not exists (select 1 from eventos e where e.foto = 'f:' || f.id);
     return eventos_listar();
   end;
   $$`],
  [894, `create or replace function evento_excluir(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     delete from eventos where id = (p ->> 'id')::uuid;
     delete from eventos_fotos f where not exists (select 1 from eventos e where e.foto = 'f:' || f.id);
     return eventos_listar();
   end;
   $$`],
  [895, `create or replace function evento_foto(p jsonb)
   returns jsonb language sql stable as $$
     select to_jsonb(foto) from eventos_fotos where id = (p ->> 'id')::uuid
   $$`],
  // Para o root reaproveitar: as fotos dos eventos (mais novas primeiro) e as dos itens das Compras. Só os endereços.
  [896, `create or replace function eventos_fotos_listar(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object(
       'eventos', coalesce((select jsonb_agg(jsonb_build_object('ref', 'f:' || f.id,
                    'nome', (select e.nome from eventos e where e.foto = 'f:' || f.id order by e.data desc limit 1)) order by f.criado_em desc)
                  from eventos_fotos f), '[]'::jsonb),
       'compras', coalesce((select jsonb_agg(jsonb_build_object('ref', 'g:' || i.id, 'v', i.foto_v, 'nome', i.descricao) order by lower(i.descricao))
                  from guias_itens i where i.foto_v is not null), '[]'::jsonb))
   $$`],
  [955, `create index if not exists eventos_tipo_idx on eventos (tipo)`],
  // ---------- v241: evento com presença — a corrente marca ✓ presença / ✕ falta (como o Vou ao amaci) ----------
  [982, `alter table eventos add column if not exists presenca boolean not null default false`],
  // p.presenca: true/false liga ou desliga; sem ela, fica como está (como a foto).
  [984, `create or replace function evento_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_foto text := p ->> 'foto'; v_img text := p ->> 'fotoNova';
   begin
     if not exists (select 1 from eventos_tipos where chave = p ->> 'tipo') then raise exception 'Escolha o tipo do evento.'; end if;
     if v_img is null and v_foto like 'g:%' then
       select foto into v_img from guias_itens where id = substr(v_foto, 3)::uuid;
       if v_img is null then raise exception 'Foto não encontrada.'; end if;
     end if;
     if v_img is not null then
       insert into eventos_fotos (id, foto) values (md5(v_img)::uuid, v_img) on conflict do nothing;
       v_foto := 'f:' || md5(v_img)::uuid;
     elsif v_foto like 'f:%' and not exists (select 1 from eventos_fotos where id = substr(v_foto, 3)::uuid) then
       raise exception 'Foto não encontrada.';
     end if;
     if coalesce(p ->> 'id', '') = '' then
       insert into eventos (data, nome, tipo, retroativo, foto, presenca)
       values ((p ->> 'data')::date, btrim(p ->> 'nome'), p ->> 'tipo', coalesce((p ->> 'retroativo')::boolean, false), coalesce(v_foto, ''),
               coalesce((p ->> 'presenca')::boolean, false));
     else
       update eventos set data = (p ->> 'data')::date, nome = btrim(p ->> 'nome'), tipo = p ->> 'tipo', foto = coalesce(v_foto, foto),
              presenca = coalesce((p ->> 'presenca')::boolean, presenca)
        where id = (p ->> 'id')::uuid;
       if not found then raise exception 'Evento não encontrado.'; end if;
     end if;
     delete from eventos_fotos f where not exists (select 1 from eventos e where e.foto = 'f:' || f.id);
     return eventos_listar();
   end;
   $$`],
  // O Vou ao amaci (amaci_vou) vale também para o evento com presença: ✓ presença, ✕ falta, até o dia.
  [985, `create or replace function amaci_vou_marcar(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_ev uuid := (p ->> 'eventoId')::uuid;
     v_data date;
   begin
     select e.data into v_data from eventos e join eventos_tipos t on t.chave = e.tipo
      where e.id = v_ev and (e.presenca or t.chave = 'amaci' or t.nome ilike '%amaci%');
     if not found then raise exception using errcode = 'SM404', message = 'Evento sem marcação de presença.'; end if;
     if v_data < (now() at time zone 'America/Sao_Paulo')::date then
       raise exception using errcode = 'SM409', message = 'Este evento já passou.';
     end if;
     if p ->> 'vou' is null then
       delete from amaci_vou where evento_id = v_ev and pessoa_id = (p ->> 'pessoaId')::uuid;
     else
       insert into amaci_vou (evento_id, pessoa_id, vou) values (v_ev, (p ->> 'pessoaId')::uuid, (p ->> 'vou')::boolean)
       on conflict (evento_id, pessoa_id) do update set vou = excluded.vou;
     end if;
     return amaci_vou_listar(p);
   end;
   $$`],
  // ---------- v261: os perfis que veem cada tipo de evento ----------
  // Guarda os perfis que NÃO veem: perfil criado depois já vê os eventos. Começa como era: gira e evento, todos; os outros
  // tipos, sem Alunos, Ex-alunos e Consulentes. A turma marcada no tipo vê mesmo com o perfil dela desmarcado.
  [1075, `do $$ begin
     if not exists (select 1 from information_schema.columns
                     where table_schema = current_schema() and table_name = 'eventos_tipos' and column_name = 'perfis_ocultos') then
       alter table eventos_tipos add column perfis_ocultos text[] not null default '{aluno,ex_aluno,consulente}';
       update eventos_tipos set perfis_ocultos = '{}' where chave in ('gira', 'evento');
     end if;
   end $$`],
  // p = { papel?, turmaId? } — sem papel (ou root), todos. p.aluno é de quem chamava antes da v261.
  [1076, `create or replace function eventos_listar(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     with q as (select coalesce(nullif(p ->> 'papel', ''), case when (p ->> 'aluno')::boolean then 'aluno' end, 'root') as papel)
     select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'data', e.data, 'nome', e.nome, 'tipo', e.tipo, 'tipoNome', t.nome)
                     || case when e.foto = '' then '{}'::jsonb else jsonb_build_object('foto', e.foto) end
                     || case when e.presenca then jsonb_build_object('presenca', true) else '{}'::jsonb end
                     order by e.data, lower(e.nome)), '[]'::jsonb)
       from q, eventos e join eventos_tipos t on t.chave = e.tipo
      where q.papel = 'root'
         or q.papel <> all(t.perfis_ocultos)
         or nullif(p ->> 'turmaId', '')::uuid = any(t.turmas)
   $$`],
  // Para o root: os tipos (os quatro de sempre primeiro) com os perfis e as turmas que veem, os perfis (menos o root, que
  // vê tudo), as turmas de alunos e os eventos (o selo muda ao renomear).
  [1077, `create or replace function eventos_tipos_estado(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object(
       'tipos', coalesce((select jsonb_agg(jsonb_build_object('chave', t.chave, 'nome', t.nome,
           'perfis', coalesce((select jsonb_agg(f.chave order by f.ordem, lower(f.nome)) from perfis f
                                where f.chave <> 'root' and f.chave <> all(t.perfis_ocultos)), '[]'::jsonb),
           'turmas', coalesce((select jsonb_agg(ta.id order by lower(ta.nome)) from turmas_alunos ta where ta.id = any(t.turmas)), '[]'::jsonb))
           order by array_position(array['gira', 'amaci', 'aviso', 'evento'], t.chave) nulls last, lower(t.nome))
         from eventos_tipos t), '[]'::jsonb),
       'perfis', coalesce((select jsonb_agg(jsonb_build_object('chave', chave, 'nome', nome) order by chave <> 'corrente', ordem, lower(nome))
         from perfis where chave <> 'root'), '[]'::jsonb),
       'turmas', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'nome', nome) order by lower(nome)) from turmas_alunos), '[]'::jsonb),
       'eventos', eventos_listar())
   $$`],
  // p = { chave?, nome, turmas: [id..], perfis?: [chave..] } — sem chave cria. Turma que não existe é ignorada.
  // perfis são os que veem; sem a lista, ficam como estão (no tipo novo, o padrão da coluna).
  [1078, `create or replace function evento_tipo_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_chave text := coalesce(p ->> 'chave', '');
     v_turmas uuid[] := array(select ta.id from turmas_alunos ta
                               where ta.id::text in (select jsonb_array_elements_text(coalesce(p -> 'turmas', '[]'::jsonb))));
   begin
     if v_chave = '' then
       v_chave := 't' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 10);
       insert into eventos_tipos (chave, nome, turmas) values (v_chave, btrim(p ->> 'nome'), v_turmas);
     else
       update eventos_tipos set nome = btrim(p ->> 'nome'), turmas = v_turmas where chave = v_chave;
       if not found then raise exception 'Tipo não encontrado.'; end if;
     end if;
     if jsonb_typeof(p -> 'perfis') = 'array' then
       update eventos_tipos set perfis_ocultos = array(select f.chave from perfis f where f.chave <> 'root' and not (p -> 'perfis') ? f.chave)
        where chave = v_chave;
     end if;
     return eventos_tipos_estado();
   exception when unique_violation then
     raise exception 'Esse tipo já existe.';
   end;
   $$`],
];
