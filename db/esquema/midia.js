// Migrações: Fotos e Vídeos.
// Cada item é [N, comando]; N é a posição na lista MIGRACOES (db/esquema.js junta as áreas na ordem de N).

export default [
  // ================================================== v58: aba Vídeos (vídeos do YouTube das giras)
  // youtube = o código do vídeo (11 letras); classes = orixás/linhas marcados pelo admin, para a busca.
  [162, `create table if not exists videos (
     id         uuid primary key default gen_random_uuid(),
     data       date not null,
     evento     text not null check (length(btrim(evento)) between 1 and 120),
     youtube    text not null check (youtube ~ '^[A-Za-z0-9_-]{11}$'),
     classes    text[] not null default '{}',
     criado_em  timestamptz not null default now()
   )`],
  [163, `create index if not exists videos_por_data on videos (data)`],
  [164, `create or replace function videos_listar(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(jsonb_build_object('id', id, 'data', data, 'evento', evento, 'youtube', youtube, 'classes', to_jsonb(classes))
                               order by data desc, criado_em desc), '[]'::jsonb)
     from videos
   $$`],
  // p = { id?, data, evento, youtube, classes: [..] } — sem id cria.
  [165, `create or replace function video_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_classes text[] := array(select jsonb_array_elements_text(coalesce(p -> 'classes', '[]'::jsonb)));
   begin
     if coalesce(p ->> 'id', '') = '' then
       insert into videos (data, evento, youtube, classes) values ((p ->> 'data')::date, btrim(p ->> 'evento'), p ->> 'youtube', v_classes);
     else
       update videos set data = (p ->> 'data')::date, evento = btrim(p ->> 'evento'), youtube = p ->> 'youtube', classes = v_classes
       where id = (p ->> 'id')::uuid;
       if not found then raise exception 'Vídeo não encontrado.'; end if;
     end if;
     return videos_listar();
   end;
   $$`],
  [166, `create or replace function video_excluir(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     delete from videos where id = (p ->> 'id')::uuid;
     return videos_listar();
   end;
   $$`],
  [168, `create table if not exists fotos_albuns (
     id         uuid primary key default gen_random_uuid(),
     data       date not null,
     nome       text not null check (length(btrim(nome)) between 1 and 120),
     criado_em  timestamptz not null default now()
   )`],
  [169, `create unique index if not exists fotos_albuns_unico on fotos_albuns (data, lower(btrim(nome)))`],
  // chave = caminho no R2 sem a extensão (a foto é chave.jpg e a miniatura, chave-p.jpg).
  // autor = 'p:<pessoa>' (quem tem cadastro na corrente) ou 'u:<usuário>': é quem pode apagar a própria foto.
  [170, `create table if not exists fotos (
     id          uuid primary key default gen_random_uuid(),
     album_id    uuid not null references fotos_albuns (id) on delete cascade,
     chave       text not null unique,
     autor       text not null,
     autor_nome  text not null default '',
     tamanho     integer not null default 0,
     largura     integer not null default 0,
     altura      integer not null default 0,
     criado_em   timestamptz not null default now()
   )`],
  [171, `create index if not exists fotos_por_album on fotos (album_id, criado_em)`],
  [172, `create or replace function fotos_estado(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object(
       'albuns', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'data', data, 'nome', nome) order by data desc, lower(nome)) from fotos_albuns), '[]'::jsonb),
       'fotos', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'albumId', album_id, 'chave', chave, 'autor', autor, 'autorNome', autor_nome,
                                                             'largura', largura, 'altura', altura, 'criadoEm', criado_em) order by criado_em) from fotos), '[]'::jsonb),
       'usado', (select coalesce(sum(tamanho), 0) from fotos))
   $$`],
  // p = { id?, data, nome } → { id }. Sem id cria; se já existe um álbum com a mesma data e nome, devolve esse.
  [173, `create or replace function foto_album_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_id uuid;
   begin
     if coalesce(p ->> 'id', '') = '' then
       select id into v_id from fotos_albuns where data = (p ->> 'data')::date and lower(btrim(nome)) = lower(btrim(p ->> 'nome'));
       if v_id is null then
         insert into fotos_albuns (data, nome) values ((p ->> 'data')::date, btrim(p ->> 'nome')) returning id into v_id;
       end if;
     else
       update fotos_albuns set data = (p ->> 'data')::date, nome = btrim(p ->> 'nome') where id = (p ->> 'id')::uuid returning id into v_id;
       if v_id is null then raise exception 'Álbum não encontrado.'; end if;
     end if;
     return jsonb_build_object('id', v_id);
   exception when unique_violation then
     raise exception 'Já existe um álbum com essa data e esse nome.';
   end;
   $$`],
  // Devolve as chaves das fotos que saíram (o servidor apaga os arquivos no R2).
  [174, `create or replace function foto_album_excluir(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_chaves jsonb;
   begin
     select coalesce(jsonb_agg(chave), '[]'::jsonb) into v_chaves from fotos where album_id = (p ->> 'id')::uuid;
     delete from fotos_albuns where id = (p ->> 'id')::uuid;
     return v_chaves;
   end;
   $$`],
  [175, `create or replace function foto_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if not exists (select 1 from fotos_albuns where id = (p ->> 'albumId')::uuid) then raise exception 'Álbum não encontrado.'; end if;
     insert into fotos (album_id, chave, autor, autor_nome, tamanho, largura, altura)
     values ((p ->> 'albumId')::uuid, p ->> 'chave', p ->> 'autor', coalesce(p ->> 'autorNome', ''),
             (p ->> 'tamanho')::integer, (p ->> 'largura')::integer, (p ->> 'altura')::integer);
     return jsonb_build_object('ok', true);
   end;
   $$`],
  // p = { id, autor, admin } — quem não é admin só apaga a própria foto. Devolve a chave (o servidor apaga no R2).
  [176, `create or replace function foto_excluir(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_chave text;
   begin
     delete from fotos where id = (p ->> 'id')::uuid and (coalesce((p ->> 'admin')::boolean, false) or autor = p ->> 'autor')
     returning chave into v_chave;
     if v_chave is null then raise exception 'Foto não encontrada, ou você só pode apagar as fotos que enviou.'; end if;
     return to_jsonb(v_chave);
   end;
   $$`],
  [178, `create or replace function videos_publicada(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select to_jsonb(coalesce((select valor = 'true' from sistema where chave = 'videos_publicada'), false))
   $$`],
  [179, `create or replace function videos_publicar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into sistema (chave, valor) values ('videos_publicada', case when (p ->> 'publicada')::boolean then 'true' else 'false' end)
     on conflict (chave) do update set valor = excluded.valor;
     return videos_publicada();
   end;
   $$`],
];
