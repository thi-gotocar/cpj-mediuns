// Migrações: fila de senhas.
// Cada item é [N, comando]; N é a posição na lista MIGRACOES (db/esquema.js junta as áreas na ordem de N).

export default [
  [623, `create table if not exists fila_senhas (
     id          uuid primary key default gen_random_uuid(),
     gira_data   date not null references giras (data) on delete cascade,
     tipo        text not null check (tipo in ('preferencial', 'atendimento', 'passe')),
     numero      integer not null check (numero > 0),
     nome        text not null check (length(btrim(nome)) between 1 and 80),
     telefone    text not null default '' check (length(telefone) <= 20),
     autor       text,
     aparelho    text,
     balcao      boolean not null default false,
     status      text not null default 'aguardando' check (status in ('aguardando', 'chamada', 'ausente', 'cancelada')),
     criada_em   timestamptz not null default now(),
     chamada_em  timestamptz,
     mudou_em    timestamptz not null default now(),
     unique (gira_data, tipo, numero)
   )`],
  [624, `create index if not exists fila_senhas_gira on fila_senhas (gira_data, status)`],
  // gira_mudar_data: a definição que vale é a da v190 (passa também as tarefas feitas).
  // O que qualquer pessoa vê da fila (sem nomes dos outros) e a própria senha, achada pelo aparelho ou pelo login.
  // aFrente: preferencial só tem preferencial na frente; atendimento tem todas as preferenciais aguardando e os números menores.
  [625, `create or replace function fila_json(v_data date, v_aparelho text, v_autor text)
   returns jsonb language sql stable as $$
     with g as (select data, fila_aberta, fila_limite, encerrada from giras where data = v_data),
     s as (select * from fila_senhas where gira_data = v_data),
     minha as (
       select * from s
        where status <> 'cancelada'
          and ((v_aparelho is not null and s.aparelho = v_aparelho) or (v_autor is not null and s.autor = v_autor))
        order by s.criada_em desc limit 1
     )
     select case when not exists (select 1 from g) then jsonb_build_object('existe', false) else jsonb_build_object(
       'existe', true,
       'aberta', (select fila_aberta and not encerrada from g),
       'encerrada', (select encerrada from g),
       'limite', (select fila_limite from g),
       'emitidas', jsonb_build_object(
         'preferencial', (select count(*) from s where tipo = 'preferencial' and status <> 'cancelada'),
         'atendimento', (select count(*) from s where tipo = 'atendimento' and status <> 'cancelada'),
         'passe', (select count(*) from s where tipo = 'passe' and status <> 'cancelada')),
       'aguardando', jsonb_build_object(
         'preferencial', (select count(*) from s where tipo = 'preferencial' and status = 'aguardando'),
         'atendimento', (select count(*) from s where tipo = 'atendimento' and status = 'aguardando'),
         'passe', (select count(*) from s where tipo = 'passe' and status = 'aguardando')),
       'atendimentoLotado', coalesce((select g.fila_limite is not null
           and (select count(*) from s where tipo = 'atendimento' and status <> 'cancelada') >= g.fila_limite from g), false),
       'chamadas', coalesce((select jsonb_agg(jsonb_build_object('tipo', c.tipo, 'numero', c.numero, 'chamadaEm', c.chamada_em) order by c.chamada_em desc)
           from (select * from s where status = 'chamada' order by chamada_em desc limit 10) c), '[]'::jsonb),
       'minha', (select jsonb_build_object('id', m.id, 'tipo', m.tipo, 'numero', m.numero, 'nome', m.nome, 'status', m.status,
                   'chamadaEm', m.chamada_em,
                   'aFrente', case when m.status <> 'aguardando' then null
                                   when m.tipo = 'atendimento' then (select count(*) from s where status = 'aguardando'
                                      and (tipo = 'preferencial' or (tipo = 'atendimento' and numero < m.numero)))
                                   else (select count(*) from s where status = 'aguardando' and tipo = m.tipo and numero < m.numero) end)
                   from minha m)
     ) end
   $$`],
  // Painel de quem controla a fila: o resumo e todas as senhas, com nome e telefone.
  // p = { data, id, status } — chamada (chamar fora da ordem ou chamar de novo), ausente, aguardando (volta ao lugar dela) ou cancelada.
  [626, `create or replace function fila_marcar(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_data date := (p ->> 'data')::date;
   begin
     update fila_senhas
        set status = p ->> 'status', mudou_em = now(),
            chamada_em = case when p ->> 'status' = 'chamada' then now() else chamada_em end
      where id = (p ->> 'id')::uuid and gira_data = v_data;
     if not found then raise exception using errcode = 'SM404', message = 'Senha não encontrada.'; end if;
     return fila_painel(jsonb_build_object('data', v_data));
   end;
   $$`],
  [628, `create or replace function fila_bloco_geral(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select to_jsonb(coalesce((select valor = 'true' from sistema where chave = 'fila_bloco_geral'), false))
   $$`],
  [629, `create or replace function fila_bloco_geral_ativar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into sistema (chave, valor) values ('fila_bloco_geral', case when (p ->> 'ativa')::boolean then 'true' else 'false' end)
     on conflict (chave) do update set valor = excluded.valor;
     return fila_bloco_geral();
   end;
   $$`],
  // ---------- v176: fila — OK (atendida) e o nome de quem está sendo chamado na TV ----------
  // OK no painel (lista Chamadas): a pessoa já foi para o atendimento; a senha sai das chamadas (e da TV) e vai para
  // Atendidas. As chamadas (só as que estão com status chamada) levam o nome, para a TV mostrar número e nome.
  [641, `alter table fila_senhas drop constraint if exists fila_senhas_status_check`],
  [642, `alter table fila_senhas add constraint fila_senhas_status_check check (status in ('aguardando', 'chamada', 'ausente', 'cancelada', 'atendida'))`],
  // ---------- v177: chamar em lote por tipo ----------
  // Os botões Chamar Preferencial / Atendimento / Passe do painel chamam até 10 daquele tipo (com menos, as que houver);
  // p.tipo diz o tipo exato. Sem p.tipo, como antes: na fila de atendimento, as preferenciais primeiro.
  [643, `create or replace function fila_chamar(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_data date := (p ->> 'data')::date;
     v_n integer := least(greatest(coalesce((p ->> 'quantidade')::integer, 1), 1), 20);
     v_i integer := 0;
     v_tipo text;
     r record;
   begin
     if exists (select 1 from giras where data = v_data and encerrada) then
       raise exception using errcode = 'SM409', message = 'A gira já foi encerrada.';
     end if;
     v_tipo := case when p ->> 'tipo' in ('preferencial', 'atendimento', 'passe') then p ->> 'tipo'
                    when p ->> 'fila' = 'passe' then 'passe'
                    when exists (select 1 from fila_senhas where gira_data = v_data and status = 'aguardando' and tipo = 'preferencial') then 'preferencial'
                    else 'atendimento' end;
     for r in select id from fila_senhas
               where gira_data = v_data and status = 'aguardando' and tipo = v_tipo
               order by numero
               limit v_n for update skip locked loop
       v_i := v_i + 1;
       update fila_senhas set status = 'chamada', chamada_em = now() + v_i * interval '1 millisecond', mudou_em = now() where id = r.id;
     end loop;
     if v_i = 0 then raise exception using errcode = 'SM409', message = 'Ninguém aguardando nesta fila.'; end if;
     return fila_painel(jsonb_build_object('data', v_data));
   end;
   $$`],
  // ---------- v184: o resumo público da fila sem os campos pessoais ----------
  // O resumo (igual para todos, guardado pela Vercel) vinha com minha: null e eu: null de fila_json; agora sai sem eles.
  // Substitui a da v171.
  [696, `create or replace function fila_resumo(p jsonb)
   returns jsonb language sql stable as $$
     select (fila_json((p ->> 'data')::date, null, null) - 'minha' - 'eu')
       || jsonb_build_object('espera', jsonb_build_object(
         'preferencial', coalesce((select jsonb_agg(numero order by numero) from fila_senhas
                                    where gira_data = (p ->> 'data')::date and tipo = 'preferencial' and status = 'aguardando'), '[]'::jsonb),
         'atendimento', coalesce((select jsonb_agg(numero order by numero) from fila_senhas
                                   where gira_data = (p ->> 'data')::date and tipo = 'atendimento' and status = 'aguardando'), '[]'::jsonb),
         'passe', coalesce((select jsonb_agg(numero order by numero) from fila_senhas
                             where gira_data = (p ->> 'data')::date and tipo = 'passe' and status = 'aguardando'), '[]'::jsonb)))
   $$`],
  // ---------- v194: senha pega para outra pessoa ----------
  // Logado, em "Para outra pessoa" o telefone dela é obrigatório (api/_lib/fila.js) e a senha sai com para_outra.
  // Quando a pessoa entra no app com esse celular no cadastro, vê a senha também (e pode desistir); quem pegou continua
  // vendo. O telefone compara como no login (DDD + 8 últimos dígitos; aceita +55). minha.quem: 'paraOutra' (eu peguei para alguém), 'porOutro'
  // (pegaram para mim) ou null. fila_json, fila_entrar e fila_desistir redefinidas aqui; só a última vale.
  [753, `alter table fila_senhas add column if not exists para_outra boolean not null default false`],
  [754, `create or replace function fila_tel(v text)
   returns text language sql immutable as $$
     select case when length(d) in (10, 11) then left(d, 2) || right(d, 8) end
       from (select case when length(x) in (12, 13) and x like '55%' then substr(x, 3) else x end as d
               from (select regexp_replace(coalesce(v, ''), '[^0-9]', '', 'g') as x) a) b
   $$`],
  [755, `create or replace function fila_tel_autor(v_autor text)
   returns text language sql stable as $$
     select fila_tel(x.c) from (
       select pe.perfil -> 'info' ->> 'celular' as c from pessoas pe
        where pe.saida is null and pe.id = case when v_autor like 'p:%' then substr(v_autor, 3)::uuid end
       union all
       select al.perfil -> 'info' ->> 'celular' from alunos al
        where al.apagado_em is null and al.id = case when v_autor like 'a:%' then substr(v_autor, 3)::uuid end) x
     limit 1
   $$`],
  // eu.corrente: só quem é da corrente vê o "Para outra pessoa" na /fila (o servidor confere em api/_lib/fila.js).
  [756, `create or replace function fila_obter(p jsonb)
   returns jsonb language sql stable as $$
     select fila_json((p ->> 'data')::date, nullif(p ->> 'aparelho', ''), nullif(p ->> 'autor', ''))
       || jsonb_build_object('blocoGeral', coalesce((select valor = 'true' from sistema where chave = 'fila_bloco_geral'), false))
       || coalesce((
       select jsonb_build_object('eu', jsonb_build_object('nome', x.nome, 'telefone', coalesce(x.celular, ''), 'corrente', p ->> 'autor' like 'p:%'))
         from (select pe.nome, pe.perfil -> 'info' ->> 'celular' as celular from pessoas pe
                where p ->> 'autor' like 'p:%' and pe.saida is null and pe.id = substr(p ->> 'autor', 3)::uuid
               union all
               select al.nome, al.perfil -> 'info' ->> 'celular' from alunos al
                where p ->> 'autor' like 'a:%' and al.apagado_em is null and al.id = substr(p ->> 'autor', 3)::uuid) x
        limit 1), '{}'::jsonb)
   $$`],
  [932, `alter table fila_senhas add column if not exists via_qr boolean not null default false`],
  // A senha que se liga a um cadastro pelo telefone: a pega para outra pessoa e a pega sem login (fora do balcão).
  [933, `create or replace function fila_liga_tel(v_tel text, v_telefone text, v_para_outra boolean, v_balcao boolean, v_autor text)
   returns boolean language sql immutable as $$
     select v_tel is not null and (v_para_outra or (not v_balcao and v_autor is null)) and fila_tel(v_telefone) = v_tel
   $$`],
  [934, `create or replace function fila_json(v_data date, v_aparelho text, v_autor text)
   returns jsonb language sql stable as $$
     with g as (select data, fila_aberta, fila_limite, fila_manual, fila_modo, encerrada from giras where data = v_data),
     s as (select * from fila_senhas where gira_data = v_data),
     t as (select fila_tel_autor(v_autor) as tel),
     minha as (
       select s.*, coalesce((v_aparelho is not null and s.aparelho = v_aparelho) or (v_autor is not null and s.autor = v_autor), false) as meu
         from s, t
        where s.status <> 'cancelada'
          and ((v_aparelho is not null and s.aparelho = v_aparelho) or (v_autor is not null and s.autor = v_autor)
               or fila_liga_tel(t.tel, s.telefone, s.para_outra, s.balcao, s.autor))
        order by s.criada_em desc limit 1
     )
     select case when not exists (select 1 from g) then jsonb_build_object('existe', false) else jsonb_build_object(
       'existe', true,
       'aberta', (select fila_aberta and not encerrada from g),
       'encerrada', (select encerrada from g),
       'limite', (select fila_limite from g),
       'manual', (select fila_manual from g),
       'modo', (select fila_modo from g),
       'emitidas', jsonb_build_object(
         'preferencial', (select count(*) from s where tipo = 'preferencial' and status <> 'cancelada'),
         'atendimento', (select count(*) from s where tipo = 'atendimento' and status <> 'cancelada'),
         'passe', (select count(*) from s where tipo = 'passe' and status <> 'cancelada')),
       'aguardando', jsonb_build_object(
         'preferencial', (select count(*) from s where tipo = 'preferencial' and status = 'aguardando'),
         'atendimento', (select count(*) from s where tipo = 'atendimento' and status = 'aguardando'),
         'passe', (select count(*) from s where tipo = 'passe' and status = 'aguardando')),
       'atendimentoLotado', coalesce((select g.fila_limite is not null
           and (select count(*) from s where tipo = 'atendimento' and status <> 'cancelada') >= g.fila_limite from g), false),
       'chamadas', coalesce((select jsonb_agg(jsonb_build_object('tipo', c.tipo, 'numero', c.numero, 'nome', c.nome, 'chamadaEm', c.chamada_em) order by c.chamada_em desc)
           from (select * from s where status = 'chamada' order by chamada_em desc limit 10) c), '[]'::jsonb),
       'minha', (select jsonb_build_object('id', m.id, 'tipo', m.tipo, 'numero', m.numero, 'nome', m.nome, 'status', m.status,
                   'chamadaEm', m.chamada_em,
                   'quem', case when not m.meu and m.para_outra then 'porOutro' when not m.meu then 'peloTelefone'
                                when m.para_outra then 'paraOutra' end,
                   'aFrente', case when m.status <> 'aguardando' then null
                                   when m.tipo = 'atendimento' then (select count(*) from s where status = 'aguardando'
                                      and (tipo = 'preferencial' or (tipo = 'atendimento' and numero < m.numero)))
                                   else (select count(*) from s where status = 'aguardando' and tipo = m.tipo and numero < m.numero) end)
                   from minha m)
     ) end
   $$`],
  // qrVersao vai só para quem controla a fila: a rota troca por { qr: { codigo, chave } } (api/_lib/fila.js).
  [935, `create or replace function fila_painel(p jsonb)
   returns jsonb language sql stable as $$
     select fila_json((p ->> 'data')::date, null, null)
       || jsonb_build_object('qrVersao', (select fila_qr_versao from giras where data = (p ->> 'data')::date))
       || jsonb_build_object('senhas', coalesce((
       select jsonb_agg(jsonb_build_object('id', s.id, 'tipo', s.tipo, 'numero', s.numero, 'nome', s.nome, 'telefone', s.telefone,
                                           'balcao', s.balcao, 'logado', s.autor is not null, 'qr', s.via_qr, 'status', s.status,
                                           'criadaEm', s.criada_em, 'chamadaEm', s.chamada_em) order by s.criada_em)
         from fila_senhas s where s.gira_data = (p ->> 'data')::date), '[]'::jsonb))
   $$`],
  [936, `create or replace function fila_config(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_data date := (p ->> 'data')::date;
   begin
     update giras
        set fila_aberta = case when p ? 'aberta' then (p ->> 'aberta')::boolean else fila_aberta end,
            fila_limite = case when p ? 'limite' then (p ->> 'limite')::integer else fila_limite end,
            fila_manual = case when p ? 'manual' then (p ->> 'manual')::boolean else fila_manual end,
            fila_modo = case when p ? 'modo' then p ->> 'modo' else fila_modo end
      where data = v_data;
     if not found then raise exception using errcode = 'SM404', message = 'Esta gira ainda não foi criada.'; end if;
     return fila_painel(jsonb_build_object('data', v_data));
   end;
   $$`],
  // O que a rota precisa para conferir o código do QR (leitura, vai no lote com a config da casa).
  [937, `create or replace function fila_qr_info(p jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object('modo', fila_modo, 'versao', fila_qr_versao) from giras where data = (p ->> 'data')::date
   $$`],
  [938, `create or replace function fila_qr_novo(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_data date := (p ->> 'data')::date;
   begin
     update giras set fila_qr_versao = fila_qr_versao + 1 where data = v_data;
     if not found then raise exception using errcode = 'SM404', message = 'Esta gira ainda não foi criada.'; end if;
     return fila_painel(jsonb_build_object('data', v_data));
   end;
   $$`],
  [939, `create or replace function fila_entrar(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_data date := (p ->> 'data')::date;
     v_tipo text := p ->> 'tipo';
     v_balcao boolean := coalesce((p ->> 'balcao')::boolean, false);
     v_aparelho text := nullif(p ->> 'aparelho', '');
     v_autor text := nullif(p ->> 'autor', '');
     v_outra boolean := coalesce((p ->> 'outra')::boolean, false) and not coalesce((p ->> 'balcao')::boolean, false);
     v_via text := coalesce(nullif(p ->> 'via', ''), 'local');
     v_tel text := fila_tel_autor(nullif(p ->> 'autor', ''));
     v_telnovo text := fila_tel(p ->> 'telefone');
     g giras;
   begin
     select * into g from giras where data = v_data for update;
     if not found then raise exception using errcode = 'SM404', message = 'Hoje não tem gira cadastrada.'; end if;
     if g.encerrada then raise exception using errcode = 'SM409', message = 'A gira já foi encerrada.'; end if;
     if not v_balcao then
       if not g.fila_aberta then raise exception using errcode = 'SM409', message = 'A fila ainda não está aberta.'; end if;
       if g.fila_manual then raise exception using errcode = 'SM409', message = 'Hoje as senhas são só no balcão. Peça a sua a quem está cuidando da fila.'; end if;
       if g.fila_modo = 'local' and v_via = 'qr' then
         raise exception using errcode = 'SM409', message = 'Hoje a senha não é pelo QR: permita a localização e tente de novo.';
       end if;
       if g.fila_modo = 'qr' and v_via <> 'qr' then
         raise exception using errcode = 'SM409', message = 'Hoje a senha é pelo QR que está no terreiro. Leia o QR de novo.';
       end if;
       if exists (select 1 from fila_senhas where gira_data = v_data and status in ('aguardando', 'ausente')
                    and ((v_aparelho is not null and aparelho = v_aparelho) or (v_autor is not null and autor = v_autor)
                         or fila_liga_tel(v_tel, telefone, para_outra, balcao, autor))) then
         return fila_json(v_data, v_aparelho, v_autor);
       end if;
       if v_telnovo is not null and exists (select 1 from fila_senhas where gira_data = v_data and status in ('aguardando', 'ausente')
                                              and fila_tel(telefone) = v_telnovo) then
         raise exception using errcode = 'SM409', message = 'Já tem uma senha aguardando com este telefone. Se for engano, procure quem está cuidando da fila.';
       end if;
     end if;
     if v_tipo = 'atendimento' and g.fila_limite is not null
        and (select count(*) from fila_senhas where gira_data = v_data and tipo = 'atendimento' and status <> 'cancelada') >= g.fila_limite then
       raise exception using errcode = 'SM409', message = 'As senhas de atendimento acabaram. Pegue uma senha de passe.';
     end if;
     insert into fila_senhas (gira_data, tipo, numero, nome, telefone, autor, aparelho, balcao, para_outra, via_qr)
     values (v_data, v_tipo,
             coalesce((select max(numero) from fila_senhas where gira_data = v_data and tipo = v_tipo), 0) + 1,
             btrim(p ->> 'nome'), btrim(coalesce(p ->> 'telefone', '')), v_autor, v_aparelho, v_balcao, v_outra,
             v_via = 'qr' and not v_balcao);
     if v_balcao then return fila_painel(jsonb_build_object('data', v_data)); end if;
     return fila_json(v_data, v_aparelho, v_autor);
   end;
   $$`],
  [940, `create or replace function fila_desistir(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_data date := (p ->> 'data')::date;
     v_aparelho text := nullif(p ->> 'aparelho', '');
     v_autor text := nullif(p ->> 'autor', '');
     v_tel text := fila_tel_autor(nullif(p ->> 'autor', ''));
   begin
     update fila_senhas set status = 'cancelada', mudou_em = now()
      where gira_data = v_data and status in ('aguardando', 'ausente')
        and ((v_aparelho is not null and aparelho = v_aparelho) or (v_autor is not null and autor = v_autor)
             or fila_liga_tel(v_tel, telefone, para_outra, balcao, autor));
     return fila_json(v_data, v_aparelho, v_autor);
   end;
   $$`],
];
