// Migrações: compra coletiva de ervas.
// Cada item é [N, comando]; N é a posição na lista MIGRACOES (db/esquema.js junta as áreas na ordem de N).

export default [
  // ================================================== v3: compra de ervas
  [47, `create table if not exists ervas (
     id         uuid primary key default gen_random_uuid(),
     nome       text not null check (length(btrim(nome)) between 1 and 60),
     preco      numeric(10, 2) check (preco >= 0 and preco <= 100000),  -- vazio = preço a definir
     criado_em  timestamptz not null default now()
   )`],
  [48, `create unique index if not exists ervas_nome_unico on ervas (lower(btrim(nome)))`],
  // v5: o preço pode ficar para o fim da compra
  [49, `alter table ervas alter column preco drop not null`],
  // Quem escolheu o quê. pessoa_chave: "u:<id do usuário>" ou "n:<nome>" (acesso da corrente)
  [50, `create table if not exists ervas_escolhas (
     pessoa_chave   text not null check (length(pessoa_chave) between 3 and 120),
     pessoa_nome    text not null check (length(btrim(pessoa_nome)) between 1 and 80),
     erva_id        uuid not null references ervas (id) on delete cascade,
     quantidade     integer not null check (quantidade between 1 and 99),
     atualizado_em  timestamptz not null default now(),
     primary key (pessoa_chave, erva_id)
   )`],
  [55, `create or replace function erva_excluir(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     delete from ervas where id = (p ->> 'id')::uuid;
     return ervas_estado();
   end;
   $$`],
  [56, `create or replace function ervas_config(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if p ? 'frete' then
       update sistema set valor = ((p ->> 'frete')::numeric(10, 2))::text where chave = 'ervas_frete';
     end if;
     if p ? 'gira' then
       update sistema set valor = p ->> 'gira' where chave = 'ervas_gira';
     end if;
     if p ? 'data' then
       update sistema set valor = p ->> 'data' where chave = 'ervas_data';
     end if;
     if p ? 'aberta' then
       update sistema set valor = case when (p ->> 'aberta')::boolean then 'true' else 'false' end where chave = 'ervas_aberta';
     end if;
     return ervas_estado();
   end;
   $$`],
  // Substitui as escolhas de uma pessoa. Só com a lista aberta (o admin pode com ela fechada: forcar).
  // v8: admin monta o pedido de outra pessoa (forcar).
  [57, `create or replace function ervas_escolher(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_chave text := p ->> 'chave';
   begin
     if not coalesce((p ->> 'forcar')::boolean, false)
        and (select valor from sistema where chave = 'ervas_aberta') <> 'true' then
       raise exception 'A lista de ervas está fechada. Fale com um admin.';
     end if;
     delete from ervas_escolhas where pessoa_chave = v_chave;
     insert into ervas_escolhas (pessoa_chave, pessoa_nome, erva_id, quantidade)
     select v_chave, btrim(p ->> 'nome'), (i ->> 'ervaId')::uuid, (i ->> 'quantidade')::integer
     from jsonb_array_elements(coalesce(p -> 'itens', '[]'::jsonb)) i
     where exists (select 1 from ervas e where e.id = (i ->> 'ervaId')::uuid)
     on conflict (pessoa_chave, erva_id) do update set quantidade = excluded.quantidade;
     return ervas_estado();
   end;
   $$`],
  // O que o usuário preencheu com a conta passa para o cadastro da pessoa (o mesmo do acesso da corrente).
  [78, `insert into ervas_escolhas (pessoa_chave, pessoa_nome, erva_id, quantidade)
   select 'p:' || u.pessoa_id, x.pessoa_nome, x.erva_id, x.quantidade
     from ervas_escolhas x join usuarios u on x.pessoa_chave = 'u:' || u.id::text
    where u.pessoa_id is not null
   on conflict (pessoa_chave, erva_id) do nothing`],
  [79, `delete from ervas_escolhas x using usuarios u where x.pessoa_chave = 'u:' || u.id::text and u.pessoa_id is not null`],
  // ================================================== v50: ervas: quantidade da compra (o admin monta o pedido no bloco Compra)
  // e quantas pessoas uma porção serve (vazio = uma porção atende todos). O preço passa a ser o de uma porção.
  [142, `alter table ervas add column if not exists qtd_compra integer not null default 0 check (qtd_compra between 0 and 999)`],
  [143, `alter table ervas add column if not exists pessoas_porcao integer check (pessoas_porcao between 1 and 999)`],
  // Salva o bloco Compra de uma vez: gira, data, frete e a quantidade/preço de cada erva.
  [144, `create or replace function ervas_compra_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   declare i jsonb;
   begin
     perform ervas_config(p - 'itens' - 'aberta');
     for i in select * from jsonb_array_elements(coalesce(p -> 'itens', '[]'::jsonb)) loop
       update ervas set qtd_compra = (i ->> 'quantidade')::integer, preco = (i ->> 'preco')::numeric
        where id = (i ->> 'id')::uuid;
     end loop;
     return ervas_estado();
   end;
   $$`],
  // Nova compra: apaga as escolhas, zera as quantidades da compra e reabre a lista (o catálogo, os preços e o frete ficam).
  [145, `create or replace function ervas_nova_compra(p jsonb default '{}'::jsonb)
   returns jsonb language plpgsql as $$
   begin
     delete from ervas_escolhas;
     update ervas set qtd_compra = 0 where qtd_compra <> 0;
     update sistema set valor = 'true' where chave = 'ervas_aberta';
     return ervas_estado();
   end;
   $$`],
  // ================================================== v53: ervas: histórico de compras (encerrar guarda o retrato da compra)
  [148, `create table if not exists ervas_compras (
     id           uuid primary key default gen_random_uuid(),
     gira         text not null default '',
     data         text not null default '',             -- data do evento ('AAAA-MM-DD' ou vazio)
     resumo       jsonb not null,                       -- shared/ervas.js resumoCompra (valores em centavos)
     encerrada_em timestamptz not null default now()
   )`],
  [150, `create or replace function ervas_historico(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'gira', c.gira, 'data', c.data, 'resumo', c.resumo, 'encerradaEm', c.encerrada_em,
                                                  'atual', c.id::text = (select valor from sistema where chave = 'ervas_compra_atual'))
                               order by c.encerrada_em desc), '[]'::jsonb)
     from ervas_compras c
   $$`],
  [151, `create or replace function ervas_compra_encerrar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     perform ervas_compra_guardar(p);
     update sistema set valor = '' where chave = 'ervas_compra_atual';
     return ervas_nova_compra();
   end;
   $$`],
  [152, `create or replace function ervas_compra_descartar(p jsonb default '{}'::jsonb)
   returns jsonb language plpgsql as $$
   begin
     delete from ervas_compras where id::text = (select valor from sistema where chave = 'ervas_compra_atual');
     update sistema set valor = '' where chave = 'ervas_compra_atual';
     return ervas_nova_compra();
   end;
   $$`],
  // ================================================== v55: ervas: o histórico não repete nome de gira + data
  // Guardar (fechar a lista ou encerrar) procura no histórico uma compra com o mesmo nome de gira e a mesma data
  // (sem diferença de maiúscula) e atualiza essa linha — pode ser a mesma compra, reaberta e alterada.
  // Se a compra atual já tinha outra linha, ela some (fica uma só).
  [153, `create or replace function ervas_compra_guardar(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_atual uuid;
     v_id uuid;
     v_gira text := coalesce(p ->> 'gira', '');
     v_data text := coalesce(p ->> 'data', '');
   begin
     select c.id into v_atual from ervas_compras c
      where c.id::text = (select valor from sistema where chave = 'ervas_compra_atual');
     select c.id into v_id from ervas_compras c
      where lower(btrim(c.gira)) = lower(btrim(v_gira)) and c.data = v_data
      order by (c.id = v_atual) desc nulls last, c.encerrada_em desc limit 1;
     v_id := coalesce(v_id, v_atual);
     if v_id is null then
       insert into ervas_compras (gira, data, resumo) values (v_gira, v_data, p -> 'resumo') returning id into v_id;
     else
       update ervas_compras set gira = v_gira, data = v_data, resumo = p -> 'resumo', encerrada_em = now() where id = v_id;
       delete from ervas_compras where id = v_atual and id <> v_id;
     end if;
     update sistema set valor = v_id::text where chave = 'ervas_compra_atual';
     return ervas_estado();
   end;
   $$`],
  // ================================================== v61: ervas: preço estimado (cadastro), separado do preço real (bloco Compra)
  [180, `alter table ervas add column if not exists preco_estimado numeric(10, 2) check (preco_estimado >= 0)`],
  // Uma vez só: quem já tinha preço começa com ele como estimado.
  [181, `update ervas set preco_estimado = preco
    where preco is not null and preco_estimado is null
      and not exists (select 1 from sistema where chave = 'v61_preco_estimado')`],
  [183, `create or replace function ervas_estado(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object(
       'frete', coalesce((select valor::numeric from sistema where chave = 'ervas_frete'), 0),
       'aberta', coalesce((select valor = 'true' from sistema where chave = 'ervas_aberta'), true),
       'gira', coalesce((select valor from sistema where chave = 'ervas_gira'), ''),
       'data', coalesce((select valor from sistema where chave = 'ervas_data'), ''),
       'ervas', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'nome', e.nome, 'preco', e.preco, 'precoEstimado', e.preco_estimado,
                                                     'qtdCompra', e.qtd_compra, 'pessoasPorcao', e.pessoas_porcao) order by lower(e.nome))
                          from ervas e), '[]'::jsonb),
       -- Quem tem conta aparece sempre com o nome cadastrado atual.
       'escolhas', coalesce((select jsonb_agg(jsonb_build_object('chave', x.pessoa_chave,
                                                                 'nome', coalesce(u.nome, pe.nome, x.pessoa_nome),
                                                                 'ervaId', x.erva_id, 'quantidade', x.quantidade)
                                              order by lower(coalesce(u.nome, pe.nome, x.pessoa_nome)))
                             from ervas_escolhas x
                             left join usuarios u on x.pessoa_chave = 'u:' || u.id::text
                             left join pessoas pe on x.pessoa_chave = 'p:' || pe.id::text), '[]'::jsonb)
     );
   $$`],
  // Cadastro: nome, pessoas por porção e preço estimado (cada campo só muda se vier).
  [184, `create or replace function erva_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if nullif(p ->> 'id', '') is null then
       insert into ervas (nome, preco, preco_estimado, pessoas_porcao)
       values (btrim(p ->> 'nome'), (p ->> 'preco')::numeric, (p ->> 'precoEstimado')::numeric, (p ->> 'pessoasPorcao')::integer);
     else
       update ervas set nome = btrim(p ->> 'nome'),
                        preco = case when p ? 'preco' then (p ->> 'preco')::numeric else preco end,
                        preco_estimado = case when p ? 'precoEstimado' then (p ->> 'precoEstimado')::numeric else preco_estimado end,
                        pessoas_porcao = case when p ? 'pessoasPorcao' then (p ->> 'pessoasPorcao')::integer else pessoas_porcao end
        where id = (p ->> 'id')::uuid;
       if not found then raise exception 'Erva não encontrada.'; end if;
     end if;
     return ervas_estado();
   exception when unique_violation then
     raise exception 'Já existe uma erva com esse nome.';
   end;
   $$`],
  [245, `create or replace function ervas_publicada(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select to_jsonb(coalesce((select valor = 'true' from sistema where chave = 'ervas_publicada'), true))
   $$`],
  [246, `create or replace function ervas_publicar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into sistema (chave, valor) values ('ervas_publicada', case when (p ->> 'publicada')::boolean then 'true' else 'false' end)
     on conflict (chave) do update set valor = excluded.valor;
     return ervas_publicada();
   end;
   $$`],
  // ---------- v174: ervas — quem já pagou a cobrança ----------
  // Passo Cobrar a turma (aba Ervas, admin): um checkbox por pessoa da cobrança. Tabela própria (e não sistema, que sobe a
  // versão dos dados da abertura a cada gravação). Vale para a compra atual: Nova compra / Encerrar limpa.
  [635, `create table if not exists ervas_pagos (
     chave   text primary key,
     pago_em timestamptz not null default now()
   )`],
  [636, `create or replace function ervas_pagos(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(chave order by chave), '[]'::jsonb) from ervas_pagos
   $$`],
  // p = { chave, pago } → a lista de chaves pagas.
  [637, `create or replace function ervas_pago_marcar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if coalesce((p ->> 'pago')::boolean, false) then
       insert into ervas_pagos (chave) values (p ->> 'chave') on conflict (chave) do nothing;
     else
       delete from ervas_pagos where chave = p ->> 'chave';
     end if;
     return ervas_pagos();
   end;
   $$`],
  [638, `create or replace function ervas_pagos_limpar(p jsonb default '{}'::jsonb)
   returns jsonb language plpgsql as $$
   begin
     delete from ervas_pagos;
     return '[]'::jsonb;
   end;
   $$`],
  [957, `create index if not exists ervas_escolhas_erva_idx on ervas_escolhas (erva_id)`],
];
