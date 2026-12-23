// Migrações: aba Reformas (pendências de obra da casa, aportes e saldo).
// Cada item é [N, comando]; N é a posição na lista MIGRACOES (db/esquema.js junta as áreas na ordem de N).
// A configuração (publicada, mensagem, admins da aba) fica em sistema, chave 'reformas'; o resto, em tabelas próprias.

export default [
  [966, `insert into sistema (chave, valor) values ('reformas', '{"publicada":false,"mensagem":"","admins":[]}')
   on conflict (chave) do nothing`],
  [967, `create table if not exists reformas_aportes (
     id         uuid primary key default gen_random_uuid(),
     valor      numeric(10, 2) not null check (valor > 0),
     nome       text not null,
     data       date not null,
     criado_em  timestamptz not null default now()
   )`],
  [968, `create table if not exists reformas_itens (
     id              uuid primary key default gen_random_uuid(),
     nome            text not null,
     valor           numeric(10, 2) not null check (valor >= 0),
     data            date not null,
     status          text not null check (status in ('andamento', 'backlog', 'concluido')),
     responsavel_id  uuid references pessoas (id) on delete set null,
     criado_em       timestamptz not null default now()
   )`],
  // p = { pessoaId }: a aba está visível para todos? e a pessoa é administradora da aba?
  [969, `create or replace function reformas_me(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     with c as (select coalesce((select valor::jsonb from sistema where chave = 'reformas'), '{}'::jsonb) as v)
     select jsonb_build_object(
       'publicada', coalesce((c.v ->> 'publicada')::boolean, false),
       'admin', coalesce(p ->> 'pessoaId', '') <> '' and coalesce(c.v -> 'admins', '[]'::jsonb) ? (p ->> 'pessoaId'))
     from c
   $$`],
  // p = { config }: troca a configuração inteira (o backend já conferiu os campos).
  [971, `create or replace function reformas_config_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into sistema (chave, valor) values ('reformas', (p -> 'config')::text)
     on conflict (chave) do update set valor = excluded.valor;
     return reformas_estado();
   end;
   $$`],
  [972, `create or replace function reformas_aporte_add(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into reformas_aportes (valor, nome, data) values ((p ->> 'valor')::numeric, p ->> 'nome', (p ->> 'data')::date);
     return reformas_estado();
   end;
   $$`],
  [973, `create or replace function reformas_aporte_rem(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     delete from reformas_aportes where id = (p ->> 'id')::uuid;
     return reformas_estado();
   end;
   $$`],
  // p = { id?, nome, valor, data, status, responsavelId }: sem id, cria; com id, troca o item inteiro (o backend já mesclou).
  [974, `create or replace function reformas_item_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if coalesce(p ->> 'id', '') = '' then
       insert into reformas_itens (nome, valor, data, status, responsavel_id)
       values (p ->> 'nome', (p ->> 'valor')::numeric, (p ->> 'data')::date, p ->> 'status', nullif(p ->> 'responsavelId', '')::uuid);
     else
       update reformas_itens set nome = p ->> 'nome', valor = (p ->> 'valor')::numeric, data = (p ->> 'data')::date, status = p ->> 'status',
              responsavel_id = nullif(p ->> 'responsavelId', '')::uuid
        where id = (p ->> 'id')::uuid;
     end if;
     return reformas_estado();
   end;
   $$`],
  [975, `create or replace function reformas_item_rem(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     delete from reformas_itens where id = (p ->> 'id')::uuid;
     return reformas_estado();
   end;
   $$`],
  // Lista de materiais de um item: o custo do item passa a ser a soma de quantidade × valor unitário.
  [1034, `create table if not exists reformas_materiais (
     id          uuid primary key default gen_random_uuid(),
     item_id     uuid not null references reformas_itens (id) on delete cascade,
     nome        text not null,
     quantidade  numeric(10, 2) not null check (quantidade > 0),
     valor_unit  numeric(10, 2) not null check (valor_unit >= 0),
     criado_em   timestamptz not null default now()
   )`],
  // Tudo numa ida: configuração, administradores (com nome), aportes (mais recente primeiro), itens (com os materiais)
  // e a corrente ativa (combos). valor é o digitado no cadastro; a soma dos materiais é feita no backend (shared/reformas.js).
  [1035, `create or replace function reformas_estado(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     with c as (select coalesce((select valor::jsonb from sistema where chave = 'reformas'), '{}'::jsonb) as v)
     select jsonb_build_object(
       'config', c.v,
       'admins', coalesce((select jsonb_agg(jsonb_build_object('id', pe.id, 'nome', pe.nome) order by lower(pe.nome))
                   from pessoas pe where coalesce(c.v -> 'admins', '[]'::jsonb) ? pe.id::text), '[]'::jsonb),
       'aportes', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'valor', a.valor::float8, 'nome', a.nome, 'data', to_char(a.data, 'YYYY-MM-DD'))
                   order by a.data desc, a.criado_em desc) from reformas_aportes a), '[]'::jsonb),
       'itens', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'nome', i.nome, 'valor', i.valor::float8, 'data', to_char(i.data, 'YYYY-MM-DD'),
                   'status', i.status, 'responsavelId', i.responsavel_id, 'responsavelNome', pe.nome,
                   'materiais', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'nome', m.nome, 'quantidade', m.quantidade::float8,
                     'valorUnit', m.valor_unit::float8) order by m.criado_em, m.id) from reformas_materiais m where m.item_id = i.id), '[]'::jsonb)) order by i.data desc, i.criado_em desc)
                   from reformas_itens i left join pessoas pe on pe.id = i.responsavel_id), '[]'::jsonb),
       'pessoas', coalesce((select jsonb_agg(jsonb_build_object('id', pe.id, 'nome', pe.nome) order by lower(pe.nome))
                   from pessoas pe where pe.saida is null and (pe.funcao <> 'curimba' or pe.limpeza is not null)), '[]'::jsonb))
     from c
   $$`],
  // p = { id?, itemId, nome, quantidade, valorUnit }: sem id, inclui no item; com id, troca o material (o backend já conferiu).
  [1036, `create or replace function reformas_material_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if coalesce(p ->> 'id', '') = '' then
       insert into reformas_materiais (item_id, nome, quantidade, valor_unit)
       values ((p ->> 'itemId')::uuid, p ->> 'nome', (p ->> 'quantidade')::numeric, (p ->> 'valorUnit')::numeric);
     else
       update reformas_materiais set nome = p ->> 'nome', quantidade = (p ->> 'quantidade')::numeric, valor_unit = (p ->> 'valorUnit')::numeric
        where id = (p ->> 'id')::uuid;
     end if;
     return reformas_estado();
   end;
   $$`],
  [1037, `create or replace function reformas_material_rem(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     delete from reformas_materiais where id = (p ->> 'id')::uuid;
     return reformas_estado();
   end;
   $$`],
];
