// Migrações: Compras (guias), Pedidos, matéria-prima e PDFs à venda.
// Cada item é [N, comando]; N é a posição na lista MIGRACOES (db/esquema.js junta as áreas na ordem de N).

export default [
  [334, `create or replace function guias_publicada(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select to_jsonb(coalesce((select valor = 'true' from sistema where chave = 'guias_publicada'), false))
   $$`],
  [335, `create or replace function guias_publicar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into sistema (chave, valor) values ('guias_publicada', case when (p ->> 'publicada')::boolean then 'true' else 'false' end)
     on conflict (chave) do update set valor = excluded.valor;
     return guias_publicada();
   end;
   $$`],
  [337, `create table if not exists guias_grupos (
     id         uuid primary key default gen_random_uuid(),
     descricao  text not null check (length(btrim(descricao)) between 1 and 80),
     visivel    boolean not null default true,
     criado_em  timestamptz not null default now()
   )`],
  // foto: JPEG pequeno em base64 (como a foto do Perfil); quantidade = o que ainda está disponível.
  [338, `create table if not exists guias_itens (
     id          uuid primary key default gen_random_uuid(),
     grupo_id    uuid not null references guias_grupos(id) on delete cascade,
     descricao   text not null check (length(btrim(descricao)) between 1 and 120),
     foto        text,
     quantidade  int not null default 0 check (quantidade >= 0),
     valor       numeric(10, 2) not null default 0 check (valor >= 0),
     visivel     boolean not null default true,
     criado_em   timestamptz not null default now()
   )`],
  // Cada pedido tem um número sequencial; no máximo um aberto (encerrado_em nulo) recebe os pedidos.
  [339, `create table if not exists guias_pedidos (
     numero        int primary key,
     criado_em     timestamptz not null default now(),
     encerrado_em  timestamptz
   )`],
  [340, `insert into guias_pedidos (numero) values (1) on conflict (numero) do nothing`],
  // Linha = o que uma pessoa pediu de um item num pedido. Descrição e valor ficam gravados (o item pode mudar ou sair).
  [341, `create table if not exists guias_linhas (
     id          uuid primary key default gen_random_uuid(),
     pedido      int not null references guias_pedidos(numero),
     item_id     uuid references guias_itens(id) on delete set null,
     descricao   text not null,
     valor       numeric(10, 2) not null,
     quantidade  int not null check (quantidade > 0),
     chave       text not null,
     nome        text not null,
     ok          boolean not null default false,
     criado_em   timestamptz not null default now()
   )`],
  [342, `create index if not exists guias_linhas_pedido on guias_linhas (pedido)`],
  [343, `create or replace function guia_item_excluir(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     delete from guias_itens where id = (p ->> 'id')::uuid;
     return guias_estado();
   end;
   $$`],
  [344, `create or replace function guia_linha_ok(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update guias_linhas set ok = (p ->> 'ok')::boolean where id = (p ->> 'id')::uuid;
     if not found then raise exception 'Pedido não encontrado.'; end if;
     return guias_estado();
   end;
   $$`],
  [384, `alter table guias_linhas add column if not exists cobranca_id uuid references asaas_cobrancas(id) on delete set null`],
  [385, `alter table guias_linhas add column if not exists pago_em timestamptz`],
  // Cancelar: não cancela linha paga nem com Pix pendente (substitui a da v103).
  [390, `create or replace function guia_linha_cancelar(p jsonb)
   returns jsonb language plpgsql as $$
   declare v guias_linhas%rowtype;
   begin
     select * into v from guias_linhas where id = (p ->> 'id')::uuid for update;
     if not found then raise exception 'Pedido não encontrado.'; end if;
     if v.pago_em is not null then raise exception 'Este pedido já foi pago pelo Pix. Faça o estorno no ASAAS antes de cancelar.'; end if;
     if exists (select 1 from asaas_cobrancas where id = v.cobranca_id and status in ('criando', 'pendente')) then
       raise exception 'Este pedido tem um Pix pendente. Cancele a cobrança na aba ASAAS antes.';
     end if;
     delete from guias_linhas where id = v.id;
     if v.item_id is not null then update guias_itens set quantidade = quantidade + v.quantidade where id = v.item_id; end if;
     return guias_estado();
   end;
   $$`],
  // ================================================== v113: item de Compras exclusivo da corrente (CPJ)
  // cpj = só quem está cadastrado na corrente vê e pede o item (quem filtra é api/_lib/guias.js). Nasce desligado.
  [397, `alter table guias_itens add column if not exists cpj boolean not null default false`],
  // ================================================== v118: link do ASAAS sem repetir quando ele demora

  // ================================================== v119: Compras com pedido próprio por grupo
  // Cada grupo tem o seu pedido aberto, com Encerrar e Novo pedido próprios. O número continua único (Guias nº 8, Velas nº 9).
  // guias_pedido_grupos diz quais grupos cada pedido atende e se o grupo já encerrou nele; o pedido encerra quando
  // todos os grupos dele encerram. O pedido que estava aberto na troca atende todos os grupos (nenhum número muda).
  [413, `alter table guias_linhas add column if not exists grupo_id uuid references guias_grupos(id) on delete set null`],
  [414, `update guias_linhas l set grupo_id = i.grupo_id from guias_itens i where i.id = l.item_id and l.grupo_id is null`],
  // Linha cujo item saiu: o grupo pelo começo da descrição ("Grupo · Item").
  [415, `update guias_linhas l set grupo_id = g.id from guias_grupos g where l.grupo_id is null and l.descricao like g.descricao || ' · %'`],
  [416, `create table if not exists guias_pedido_grupos (
     pedido        int not null references guias_pedidos(numero) on delete cascade,
     grupo_id      uuid not null references guias_grupos(id) on delete cascade,
     criado_em     timestamptz not null default now(),
     encerrado_em  timestamptz,
     primary key (pedido, grupo_id)
   )`],
  [417, `create index if not exists guias_pedido_grupos_grupo on guias_pedido_grupos (grupo_id) where encerrado_em is null`],
  // Uma vez só: os pedidos antigos ficam com os grupos que tiveram linhas; o aberto, com todos os grupos.
  [418, `do $$ begin
     if not exists (select 1 from sistema where chave = 'v119_pedidos_por_grupo') then
       insert into guias_pedido_grupos (pedido, grupo_id, criado_em, encerrado_em)
       select distinct l.pedido, l.grupo_id, pe.criado_em, pe.encerrado_em
         from guias_linhas l join guias_pedidos pe on pe.numero = l.pedido where l.grupo_id is not null
       on conflict do nothing;
       insert into guias_pedido_grupos (pedido, grupo_id, criado_em)
       select pe.numero, g.id, pe.criado_em from guias_pedidos pe cross join guias_grupos g where pe.encerrado_em is null
       on conflict do nothing;
       insert into sistema (chave, valor) values ('v119_pedidos_por_grupo', now()::text);
     end if;
   end $$`],
  // O pedido aberto de um grupo (ou null).
  [419, `create or replace function guia_pedido_do_grupo(p_grupo uuid)
   returns int language sql stable as $$
     select pedido from guias_pedido_grupos where grupo_id = p_grupo and encerrado_em is null order by pedido desc limit 1
   $$`],
  // Abre um pedido para o grupo: aproveita o pedido aberto que ainda não atende nenhum grupo (o nº 1 da instalação),
  // senão cria o próximo número.
  [420, `create or replace function guia_pedido_abrir(p_grupo uuid)
   returns int language plpgsql as $$
   declare v int;
   begin
     select numero into v from guias_pedidos pe
      where pe.encerrado_em is null and not exists (select 1 from guias_pedido_grupos pg where pg.pedido = pe.numero)
        and not exists (select 1 from guias_linhas l where l.pedido = pe.numero)
      order by numero limit 1;
     if v is null then
       insert into guias_pedidos (numero) select coalesce(max(numero), 0) + 1 from guias_pedidos returning numero into v;
     end if;
     insert into guias_pedido_grupos (pedido, grupo_id) values (v, p_grupo);
     return v;
   end;
   $$`],
  // Pedir: entra no pedido aberto do grupo do item. Devolve também o número do pedido (para gerar o Pix dele).
  // p = { grupoId } — encerra o pedido aberto do grupo; o pedido encerra quando não sobra grupo aberto nele.
  [421, `create or replace function guia_pedido_encerrar(p jsonb default '{}'::jsonb)
   returns jsonb language plpgsql as $$
   declare v int;
   begin
     update guias_pedido_grupos set encerrado_em = now()
      where grupo_id = (p ->> 'grupoId')::uuid and encerrado_em is null returning pedido into v;
     if v is null then raise exception 'Não há pedido aberto neste grupo.'; end if;
     update guias_pedidos set encerrado_em = now()
      where numero = v and encerrado_em is null and not exists (select 1 from guias_pedido_grupos where pedido = v and encerrado_em is null);
     return guias_estado();
   end;
   $$`],
  // p = { grupoId } — abre o próximo pedido do grupo (o anterior tem de estar encerrado).
  [422, `create or replace function guia_pedido_novo(p jsonb default '{}'::jsonb)
   returns jsonb language plpgsql as $$
   declare v int;
   begin
     if not exists (select 1 from guias_grupos where id = (p ->> 'grupoId')::uuid) then raise exception 'Grupo não encontrado.'; end if;
     v := guia_pedido_do_grupo((p ->> 'grupoId')::uuid);
     if v is not null then raise exception 'O pedido nº % deste grupo ainda está aberto. Encerre antes de começar outro.', v; end if;
     perform guia_pedido_abrir((p ->> 'grupoId')::uuid);
     return guias_estado();
   end;
   $$`],
  // Grupo novo já nasce com o seu pedido aberto.
  [423, `create or replace function guia_grupo_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_id uuid := nullif(p ->> 'id', '')::uuid;
   begin
     if v_id is null then
       insert into guias_grupos (descricao, visivel) values (p ->> 'descricao', coalesce((p ->> 'visivel')::boolean, true)) returning id into v_id;
       perform guia_pedido_abrir(v_id);
     else
       update guias_grupos set
         descricao = case when p ? 'descricao' then p ->> 'descricao' else descricao end,
         visivel = case when p ? 'visivel' then (p ->> 'visivel')::boolean else visivel end
       where id = v_id;
       if not found then raise exception 'Grupo não encontrado.'; end if;
     end if;
     return guias_estado();
   end;
   $$`],
  // Excluir o grupo: as linhas ficam (sem grupo) e o pedido que ficou sem grupo aberto encerra.
  [424, `create or replace function guia_grupo_excluir(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     delete from guias_grupos where id = (p ->> 'id')::uuid;
     update guias_pedidos pe set encerrado_em = now()
      where pe.encerrado_em is null
        and exists (select 1 from guias_linhas l where l.pedido = pe.numero)
        and not exists (select 1 from guias_pedido_grupos pg where pg.pedido = pe.numero and pg.encerrado_em is null);
     return guias_estado();
   end;
   $$`],
  // ================================================== v122: aba Compras mais leve
  // A foto do item sai da resposta (ia inteira, em base64, a cada abertura e a cada ação): vai só a versão (fotoV),
  // e a imagem vem por um link próprio, guardado em cache pelo celular (guia_foto). A abertura da aba lê tudo numa
  // ida só ao banco (guias_tela), e o Pix da pessoa também (asaas_pessoa).
  [430, `create or replace function guia_foto(p jsonb)
   returns jsonb language sql stable as $$
     select to_jsonb(foto) from guias_itens where id = (p ->> 'id')::uuid and foto is not null
   $$`],
  // ================================================== v142: item de doação nas Compras vai para a conta B do ASAAS
  // O item marcado "Doação (conta B)" é cobrado na conta B; os outros continuam na A. Um pedido com os dois vira duas
  // cobranças (uma por conta). O cliente do ASAAS passa a ser por pessoa e por conta. O que já existe fica na conta A.
  [517, `alter table guias_itens add column if not exists doacao boolean not null default false`],
  // Conta do ASAAS de uma linha de pedido: B se o item é doação; A nos outros casos (inclusive item excluído).
  [521, `create or replace function guia_linha_conta(item uuid)
   returns text language sql stable as $$
     select case when coalesce((select doacao from guias_itens where id = item), false) then 'B' else 'A' end
   $$`],
  // ================================================== v143: doação com o valor que a pessoa digita
  // Item de doação: a pessoa digita o valor (com centavos); vira uma linha nova com esse valor e quantidade 1, sem estoque
  // (doação não esgota). Os outros itens continuam com o preço do item e o estoque.
  [528, `create or replace function guia_pedir(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_pedido int;
     v_item guias_itens%rowtype;
     v_grupo text;
     v_qtd int := (p ->> 'quantidade')::int;
     v_linha uuid;
     v_valor numeric(10, 2);
   begin
     select i.* into v_item from guias_itens i join guias_grupos g on g.id = i.grupo_id
      where i.id = (p ->> 'itemId')::uuid and i.visivel and g.visivel for update of i;
     if not found then raise exception 'Este item não está disponível.'; end if;
     select descricao into v_grupo from guias_grupos where id = v_item.grupo_id;
     v_pedido := guia_pedido_do_grupo(v_item.grupo_id);
     if v_pedido is null then raise exception 'Os pedidos de % estão fechados no momento.', v_grupo; end if;
     if v_item.doacao then
       v_valor := nullif(p ->> 'valor', '')::numeric;
       if v_valor is null or v_valor <= 0 then raise exception 'Digite o valor da doação.'; end if;
       insert into guias_linhas (pedido, item_id, grupo_id, descricao, valor, quantidade, chave, nome)
       values (v_pedido, v_item.id, v_item.grupo_id, v_grupo || ' · ' || v_item.descricao, v_valor, 1, p ->> 'chave', p ->> 'nome');
       return guias_estado() || jsonb_build_object('pedidoFeito', v_pedido);
     end if;
     if v_item.quantidade < 1 then raise exception 'Este item esgotou.'; end if;
     if v_qtd < 1 or v_qtd > v_item.quantidade then raise exception 'Só restam % deste item.', v_item.quantidade; end if;
     update guias_itens set quantidade = quantidade - v_qtd where id = v_item.id;
     select id into v_linha from guias_linhas
      where pedido = v_pedido and item_id = v_item.id and chave = p ->> 'chave' and valor = v_item.valor
        and cobranca_id is null and pago_em is null limit 1;
     if v_linha is not null then
       update guias_linhas set quantidade = quantidade + v_qtd, nome = p ->> 'nome', ok = false where id = v_linha;
     else
       insert into guias_linhas (pedido, item_id, grupo_id, descricao, valor, quantidade, chave, nome)
       values (v_pedido, v_item.id, v_item.grupo_id, v_grupo || ' · ' || v_item.descricao, v_item.valor, v_qtd, p ->> 'chave', p ->> 'nome');
     end if;
     return guias_estado() || jsonb_build_object('pedidoFeito', v_pedido);
   end;
   $$`],
  // ================================================== v144: aba Compras mais leve
  // A versão da foto (fotoV) era um md5 da foto inteira, calculado a cada abertura e a cada ação: o banco lia todas as
  // fotos. Agora é uma coluna gerada, calculada só quando a foto muda (o mesmo valor de antes: os links não mudam).
  [529, `alter table guias_itens add column if not exists foto_v text generated always as (substr(md5(foto), 1, 10)) stored`],
  [530, `create index if not exists guias_linhas_chave on guias_linhas (chave)`],
  // p = { chave? } — com a chave (quem não administra), só os pedidos e as linhas da pessoa; sem ela, tudo (admin).
  [531, `create or replace function guias_estado(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object(
       'publicada', guias_publicada(),
       'grupos', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'descricao', g.descricao, 'visivel', g.visivel,
           'aberto', guia_pedido_do_grupo(g.id),
           'itens', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'descricao', i.descricao,
                       'fotoV', i.foto_v, 'quantidade', i.quantidade,
                       'valor', i.valor, 'visivel', i.visivel, 'cpj', i.cpj, 'doacao', i.doacao) order by i.criado_em), '[]'::jsonb)
                     from guias_itens i where i.grupo_id = g.id)) order by g.criado_em), '[]'::jsonb)
                  from guias_grupos g),
       'pedidos', (select coalesce(jsonb_agg(jsonb_build_object('numero', pe.numero, 'criadoEm', pe.criado_em, 'encerradoEm', pe.encerrado_em,
           'grupos', (select coalesce(jsonb_agg(jsonb_build_object('grupoId', pg.grupo_id, 'criadoEm', pg.criado_em, 'encerradoEm', pg.encerrado_em)), '[]'::jsonb)
                      from guias_pedido_grupos pg where pg.pedido = pe.numero),
           'linhas', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'itemId', l.item_id, 'grupoId', l.grupo_id, 'descricao', l.descricao, 'valor', l.valor,
                       'quantidade', l.quantidade, 'chave', l.chave, 'nome', l.nome, 'ok', l.ok, 'criadoEm', l.criado_em,
                       'pago', l.pago_em is not null,
                       'pix', case when l.pago_em is not null then null when c.status = 'criando' then 'pendente' else c.status end) order by lower(l.nome), l.criado_em), '[]'::jsonb)
                      from guias_linhas l left join asaas_cobrancas c on c.id = l.cobranca_id
                     where l.pedido = pe.numero and (not (p ? 'chave') or l.chave = p ->> 'chave'))) order by pe.numero desc), '[]'::jsonb)
                   from guias_pedidos pe
                  where not (p ? 'chave') or exists (select 1 from guias_linhas l2 where l2.pedido = pe.numero and l2.chave = p ->> 'chave')))
   $$`],
  // p = { chave, admin? } — a abertura da aba; quem não administra recebe só as próprias linhas.
  [532, `create or replace function guias_tela(p jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object(
       'publicada', e -> 'publicada',
       'ativo', asaas_ativo(),
       'paradas', exists (select 1 from asaas_cobrancas where chave = p ->> 'chave' and status = 'criando' and criado_em < now() - interval '20 seconds'),
       'estado', e,
       'minhas', asaas_minhas(p))
     from (select guias_estado(case when (p ->> 'admin')::boolean then '{}'::jsonb else jsonb_build_object('chave', p ->> 'chave') end) as e) x
   $$`],
  // ================================================== v146: sub-aba Pedidos (Compras)
  // Cada linha das Compras ganha o andamento (confecção e entrega), que o admin das Compras muda na sub-aba Pedidos.
  // As doações ficam de fora (não têm o que confeccionar).
  [545, `alter table guias_linhas add column if not exists andamento text not null default 'pendente'
     check (andamento in ('pendente', 'em_confeccao', 'falta_materia', 'concluido', 'entregue'))`],
  // p = { id, andamento }
  [546, `create or replace function guia_linha_andamento(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update guias_linhas set andamento = p ->> 'andamento' where id = (p ->> 'id')::uuid;
     if not found then raise exception 'Pedido não encontrado.'; end if;
     return guias_pedidos_andamento();
   end;
   $$`],
  // Sub-aba Pedidos (Compras): a mesma coisa, com a coluna que as Compras já têm desde a v144 (aqui tinha ficado o md5).
  [559, `create or replace function guias_pedidos_andamento(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'pedido', l.pedido, 'descricao', l.descricao, 'quantidade', l.quantidade,
              'valor', l.valor::float8, 'chave', l.chave, 'nome', l.nome, 'pago', l.pago_em is not null, 'andamento', l.andamento, 'criadoEm', l.criado_em,
              'itemId', l.item_id, 'fotoV', i.foto_v,
              'grupoId', l.grupo_id, 'grupo', g.descricao)
              order by l.criado_em, lower(l.nome)), '[]'::jsonb)
       from guias_linhas l
       left join guias_itens i on i.id = l.item_id
       left join guias_grupos g on g.id = l.grupo_id
      where not coalesce(i.doacao, false)
        and translate(lower(btrim(coalesce(g.descricao, ''))), 'áàâãéêíóôõúç', 'aaaaeeiooouc') <> 'axe'
   $$`],
  // Linhas por cobrança: usado pela aba ASAAS (itens de cada link), pelo Falta pagar e pela busca; antes era varredura.
  [620, `create index if not exists guias_linhas_cobranca on guias_linhas (cobranca_id) where cobranca_id is not null`],
  // ---------- v189: Compras → Pedidos: lista de compras da matéria-prima ----------
  // O que falta comprar para confeccionar os pedidos (descrição e quantidade), com a caixinha de comprado. Uma lista só,
  // de quem administra as Compras.
  [722, `create table if not exists compras_materia (
     id         uuid primary key default gen_random_uuid(),
     descricao  text not null check (length(btrim(descricao)) between 1 and 80),
     quantidade numeric(10, 2) not null check (quantidade > 0),
     comprado   boolean not null default false,
     criado_em  timestamptz not null default now()
   )`],
  // Os que faltam comprar primeiro (na ordem em que entraram), depois os comprados.
  [723, `create or replace function compras_materia_listar(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(jsonb_build_object('id', id, 'descricao', descricao, 'quantidade', quantidade::float8, 'comprado', comprado)
       order by comprado, criado_em), '[]'::jsonb) from compras_materia
   $$`],
  // p = { descricao, quantidade } (já validados no servidor)
  [724, `create or replace function compras_materia_incluir(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into compras_materia (descricao, quantidade) values (btrim(p ->> 'descricao'), (p ->> 'quantidade')::numeric);
     return compras_materia_listar();
   end;
   $$`],
  // p = { id, comprado }
  [725, `create or replace function compras_materia_marcar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update compras_materia set comprado = (p ->> 'comprado')::boolean where id = (p ->> 'id')::uuid;
     if not found then raise exception 'Item não encontrado na lista de compras.'; end if;
     return compras_materia_listar();
   end;
   $$`],
  [726, `create or replace function compras_materia_excluir(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     delete from compras_materia where id = (p ->> 'id')::uuid;
     if not found then raise exception 'Item não encontrado na lista de compras.'; end if;
     return compras_materia_listar();
   end;
   $$`],
  // ---------- v191: E-book (popup do app, cobrança no ASAAS e download com marca d'água) ----------
  // Uma compra por pessoa (chave p:/a:/u:), sem contar as canceladas. Paga pelo gatilho na cobrança (como o Oráculo).
  // downloads/liberados: o download conta 1; o root libera mais um quando o da pessoa falhou.
  [734, `create table if not exists ebook_compras (
     id          uuid primary key default gen_random_uuid(),
     chave       text not null,
     nome        text not null default '',
     email       text not null default '',
     status      text not null default 'aguardando' check (status in ('aguardando', 'paga', 'cancelada')),
     downloads   int not null default 0,
     liberados   int not null default 1,
     criado_em   timestamptz not null default now(),
     pago_em     timestamptz,
     baixado_em  timestamptz
   )`],
  // Uma compra por pessoa só até haver vários PDFs (ebook_compras_chave_produto, mais adiante, troca este índice).
  // Sem a condição, toda migração recriava o índice antigo e travava quando alguém comprava dois PDFs.
  [735, `do $$ begin
     if to_regclass('ebook_compras_chave_produto') is null then
       create unique index if not exists ebook_compras_chave on ebook_compras (chave) where status <> 'cancelada';
     end if;
   end $$`],
  // O PDF original (o repositório é público, então ele não vai no código): base64 em pedaços, por versão do upload,
  // para um upload pela metade não estragar o download de quem está baixando. A versão em uso fica em sistema.ebook_pdf.
  [736, `create table if not exists ebook_partes (
     versao  text not null,
     parte   int not null,
     dados   text not null,
     primary key (versao, parte)
   )`],
  [739, `create or replace function ebook_popup(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select to_jsonb(coalesce((select valor = 'true' from sistema where chave = 'ebook_popup'), false))
   $$`],
  // Nome completo e e-mail do cadastro de quem está logado (pessoa, aluno ou usuário sem cadastro).
  [740, `create or replace function ebook_contato(p_chave text)
   returns jsonb language sql stable as $$
     select coalesce(
       (select jsonb_build_object('nome', coalesce(nullif(btrim(perfil -> 'info' ->> 'nome'), ''), nome), 'email', coalesce(perfil -> 'info' ->> 'email', ''))
          from pessoas where left(p_chave, 2) = 'p:' and id::text = substr(p_chave, 3)),
       (select jsonb_build_object('nome', coalesce(nullif(btrim(perfil -> 'info' ->> 'nome'), ''), nome), 'email', coalesce(perfil -> 'info' ->> 'email', ''))
          from alunos where left(p_chave, 2) = 'a:' and id::text = substr(p_chave, 3)),
       (select jsonb_build_object('nome', nome, 'email', coalesce(email, '')) from usuarios where left(p_chave, 2) = 'u:' and id::text = substr(p_chave, 3)),
       jsonb_build_object('nome', '', 'email', ''))
   $$`],
  // A compra para a tela. pix: manda o QR da cobrança pendente (só para a própria pessoa).
  [741, `create or replace function ebook_json(c ebook_compras, pix boolean)
   returns jsonb language sql stable as $$
     select jsonb_build_object('id', c.id, 'chave', c.chave, 'status', c.status, 'nome', c.nome, 'email', c.email,
       'downloads', c.downloads, 'liberados', c.liberados, 'criadoEm', c.criado_em, 'pagoEm', c.pago_em, 'baixadoEm', c.baixado_em,
       'cobrancas', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'valor', b.valor, 'status', b.status, 'link', b.link,
             'criadoEm', b.criado_em, 'pagoEm', b.pago_em,
             'pixPayload', case when pix and b.status = 'pendente' then b.pix_payload end,
             'pixImagem', case when pix and b.status = 'pendente' then b.pix_imagem end) order by b.criado_em)
           from asaas_cobrancas b where b.ebook_id = c.id and b.status in ('criando', 'pendente', 'paga', 'estornada')), '[]'::jsonb))
   $$`],
  [742, `create or replace function ebook_cobranca_paga()
   returns trigger language plpgsql as $$
   begin
     if new.status <> 'paga' or old.status = 'paga' then return new; end if;
     update ebook_compras set status = 'paga', pago_em = now() where id = new.ebook_id and status <> 'paga';
     return new;
   end;
   $$`],
  // No retorno do webhook (aba ASAAS), a cobrança do Oráculo e a do e-book não têm itens: não é "conferir", é paga.
  // O Pix da pessoa nas Compras não mostra as cobranças do Oráculo nem a do e-book (substitui a da v181).
  [745, `create or replace function ebook_pendentes(p jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'asaasId', b.asaas_id)), '[]'::jsonb)
       from asaas_cobrancas b join ebook_compras c on c.id = b.ebook_id
      where b.status = 'pendente' and b.asaas_id is not null and c.chave = p ->> 'chave'
   $$`],
  [746, `create or replace function ebook_pdf_parte(p jsonb)
   returns jsonb language sql stable as $$
     select to_jsonb(dados) from ebook_partes where versao = p ->> 'versao' and parte = (p ->> 'parte')::int
   $$`],
  // ---------- Admin root ----------
  [747, `create or replace function ebook_popup_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into sistema (chave, valor) values ('ebook_popup', case when (p ->> 'visivel')::boolean then 'true' else 'false' end)
     on conflict (chave) do update set valor = excluded.valor;
     return ebook_admin();
   end;
   $$`],
  [748, `create or replace function ebook_pdf_juntar(p jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(dados order by parte), '[]'::jsonb) from ebook_partes where versao = p ->> 'versao'
   $$`],
  // ---------- v195: PDFs à venda na aba Compras (o e-book vira o primeiro de uma lista; o popup vira destaque por PDF) ----------
  // Cada PDF tem título, descrição, valor (o servidor cobra daqui; quem muda é o root), capa, o arquivo (meta do envio, como
  // era sistema.ebook_pdf), Visível e Destaque no popup. As compras e os pedaços do arquivo passam a ser por PDF.
  [757, `create table if not exists ebook_produtos (
     id         uuid primary key default gen_random_uuid(),
     titulo     text not null,
     descricao  text not null default '',
     valor      numeric(10,2) not null check (valor > 0),
     cobranca   text not null default '',
     capa       text,
     pdf        jsonb,
     visivel    boolean not null default false,
     popup      boolean not null default false,
     ordem      int not null default 0,
     criado_em  timestamptz not null default now()
   )`],
  [758, `alter table ebook_compras add column if not exists produto_id uuid references ebook_produtos(id) on delete cascade`],
  [759, `alter table ebook_partes add column if not exists produto_id uuid references ebook_produtos(id) on delete cascade`],
  // O e-book que já existia vira o primeiro PDF (só se o PDF foi enviado ou houve compra), com as compras e o arquivo dele.
  [760, `insert into ebook_produtos (id, titulo, descricao, valor, cobranca, pdf, visivel, popup)
   select '00000000-0000-4000-8000-0000000eb001', 'A Linha da Esquerda na Umbanda',
          E'Guia visual e prático, feito pela Casa do Pai João, para quem está começando.\n- Exus, Pombagiras e as falanges\n- Pontos riscados, velas e firmezas\n- Ervas, banhos, tronqueira e padê',
          19, 'ebook Linha Esquerda', (select valor::jsonb from sistema where chave = 'ebook_pdf'),
          exists (select 1 from sistema where chave = 'ebook_pdf'),
          coalesce((select valor = 'true' from sistema where chave = 'ebook_popup'), false) and exists (select 1 from sistema where chave = 'ebook_pdf')
    where exists (select 1 from sistema where chave = 'ebook_pdf') or exists (select 1 from ebook_compras)
   on conflict (id) do nothing`],
  [761, `update ebook_compras set produto_id = '00000000-0000-4000-8000-0000000eb001' where produto_id is null`],
  [762, `update ebook_partes set produto_id = '00000000-0000-4000-8000-0000000eb001' where produto_id is null and exists (select 1 from ebook_produtos where id = '00000000-0000-4000-8000-0000000eb001')`],
  [763, `drop index if exists ebook_compras_chave`],
  [764, `create unique index if not exists ebook_compras_chave_produto on ebook_compras (chave, produto_id) where status <> 'cancelada'`],
  [765, `create or replace function ebook_produto_json(x ebook_produtos, admin boolean)
   returns jsonb language sql stable as $$
     select jsonb_build_object('id', x.id, 'titulo', x.titulo, 'descricao', x.descricao, 'valor', x.valor, 'capa', x.capa,
       'paginas', (x.pdf ->> 'paginas')::int, 'temPdf', x.pdf is not null, 'visivel', x.visivel, 'popup', x.popup)
       || case when admin then jsonb_build_object('cobranca', x.cobranca, 'pdf', x.pdf - 'versao') else '{}'::jsonb end
   $$`],
  // p = { chave, produtoId, nome } — prende a cobrança antes de chamar o ASAAS; o valor e a descrição vêm do PDF no banco.
  [766, `create or replace function ebook_cobranca_reservar(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v ebook_compras%rowtype;
     x ebook_produtos%rowtype;
     v_id uuid;
   begin
     if (select count(*) from asaas_cobrancas where chave = p ->> 'chave' and criado_em > now() - interval '1 hour') >= 20 then
       raise exception 'Muitos links de pagamento em pouco tempo. Tente de novo mais tarde.';
     end if;
     select * into v from ebook_compras where chave = p ->> 'chave' and produto_id = (p ->> 'produtoId')::uuid and status <> 'cancelada' for update;
     if not found then raise exception 'Preencha os seus dados para gerar o link.'; end if;
     if v.status = 'paga' then raise exception 'Você já comprou este PDF. Ele está na aba Compras.'; end if;
     if exists (select 1 from asaas_cobrancas where ebook_id = v.id and status in ('criando', 'pendente', 'paga')) then
       return jsonb_build_object('existe', true);
     end if;
     select * into x from ebook_produtos where id = v.produto_id;
     insert into asaas_cobrancas (chave, nome, pedido, valor, conta, ebook_id)
     values (p ->> 'chave', p ->> 'nome', 0, x.valor, 'A', v.id) returning id into v_id;
     return jsonb_build_object('id', v_id, 'valor', x.valor, 'descricao', coalesce(nullif(x.cobranca, ''), left('PDF ' || x.titulo, 100)));
   end;
   $$`],
  [767, `create or replace function ebook_cancelar(p jsonb)
   returns jsonb language plpgsql as $$
   declare v ebook_compras%rowtype;
   begin
     select * into v from ebook_compras where chave = p ->> 'chave' and produto_id = (p ->> 'produtoId')::uuid and status = 'aguardando' for update;
     if not found then raise exception 'Não há pedido deste PDF aguardando pagamento.'; end if;
     if exists (select 1 from asaas_cobrancas where ebook_id = v.id and status = 'criando') then
       raise exception 'O link ainda está sendo gerado. Tente de novo em instantes.';
     end if;
     update ebook_compras set status = 'cancelada' where id = v.id;
     return jsonb_build_object('pendentes', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'asaasId', asaas_id))
       from asaas_cobrancas where ebook_id = v.id and status = 'pendente'), '[]'::jsonb));
   end;
   $$`],
  [768, `create or replace function ebook_download(p jsonb)
   returns jsonb language plpgsql as $$
   declare v ebook_compras%rowtype;
   begin
     select * into v from ebook_compras where chave = p ->> 'chave' and produto_id = (p ->> 'produtoId')::uuid and status = 'paga' for update;
     if not found then raise exception using errcode = 'SM404', message = 'Compra deste PDF não encontrada ou ainda não paga.'; end if;
     if v.downloads >= v.liberados then
       raise exception using errcode = 'SM409', message = 'O download deste PDF já foi feito. Se não conseguiu baixar, fale com a casa.';
     end if;
     if coalesce((p ->> 'consumir')::boolean, false) then
       update ebook_compras set downloads = downloads + 1, baixado_em = now() where id = v.id;
     end if;
     return jsonb_build_object('id', v.id, 'nome', v.nome, 'email', v.email, 'pagoEm', v.pago_em,
       'titulo', (select titulo from ebook_produtos where id = v.produto_id),
       'pdf', (select pdf from ebook_produtos where id = v.produto_id));
   end;
   $$`],
  // ---------- Admin (root) ----------
  [769, `create or replace function ebook_admin(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object('produtos', coalesce((select jsonb_agg(ebook_produto_json(x, true) || jsonb_build_object('compras',
         coalesce((select jsonb_agg(ebook_json(c, false) order by c.criado_em desc) from ebook_compras c
            where c.id in (select id from ebook_compras where produto_id = x.id and (status <> 'cancelada' or criado_em > now() - interval '30 days')
                           order by criado_em desc limit 300)), '[]'::jsonb)) order by x.ordem, x.criado_em) from ebook_produtos x), '[]'::jsonb))
   $$`],
  [770, `create or replace function ebook_liberar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update ebook_compras set liberados = downloads + 1 where id = (p ->> 'id')::uuid and status = 'paga';
     if not found then raise exception using errcode = 'SM404', message = 'Compra paga não encontrada.'; end if;
     return ebook_admin();
   end;
   $$`],
  // Upload em pedaços, por PDF: cada pedaço de uma versão nova; apaga as versões velhas deste PDF que não estão em uso.
  [771, `create or replace function ebook_pdf_enviar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if not exists (select 1 from ebook_produtos where id = (p ->> 'produtoId')::uuid) then
       raise exception using errcode = 'SM404', message = 'PDF não encontrado.';
     end if;
     insert into ebook_partes (versao, parte, dados, produto_id) values (p ->> 'versao', (p ->> 'parte')::int, p ->> 'dados', (p ->> 'produtoId')::uuid)
     on conflict (versao, parte) do update set dados = excluded.dados, produto_id = excluded.produto_id;
     delete from ebook_partes where produto_id = (p ->> 'produtoId')::uuid and versao <> p ->> 'versao'
       and versao <> coalesce((select pdf ->> 'versao' from ebook_produtos where id = (p ->> 'produtoId')::uuid), '');
     return jsonb_build_object('ok', true);
   end;
   $$`],
  [772, `create or replace function ebook_pdf_usar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if (select count(*) from ebook_partes where versao = p -> 'meta' ->> 'versao' and produto_id = (p ->> 'produtoId')::uuid) <> (p -> 'meta' ->> 'partes')::int then
       raise exception 'O envio do PDF ficou incompleto. Envie de novo.';
     end if;
     update ebook_produtos set pdf = p -> 'meta' where id = (p ->> 'produtoId')::uuid;
     delete from ebook_partes where produto_id = (p ->> 'produtoId')::uuid and versao <> p -> 'meta' ->> 'versao';
     return ebook_admin();
   end;
   $$`],
  // Compras: o item também aparece na aba Geral (vitrine). v199. Substituem as funções de cima com o campo geral.
  [779, `alter table guias_itens add column if not exists geral boolean not null default false`],
  [780, `create or replace function guia_item_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_id uuid := nullif(p ->> 'id', '')::uuid;
   begin
     if v_id is null then
       if not exists (select 1 from guias_grupos where id = (p ->> 'grupoId')::uuid) then raise exception 'Grupo não encontrado.'; end if;
       insert into guias_itens (grupo_id, descricao, foto, quantidade, valor, visivel, cpj, doacao, geral)
       values ((p ->> 'grupoId')::uuid, p ->> 'descricao', nullif(p ->> 'foto', ''), (p ->> 'quantidade')::int, (p ->> 'valor')::numeric,
               coalesce((p ->> 'visivel')::boolean, true), coalesce((p ->> 'cpj')::boolean, false), coalesce((p ->> 'doacao')::boolean, false), coalesce((p ->> 'geral')::boolean, false));
     else
       update guias_itens set
         descricao = case when p ? 'descricao' then p ->> 'descricao' else descricao end,
         foto = case when p ? 'foto' then nullif(p ->> 'foto', '') else foto end,
         quantidade = case when p ? 'quantidade' then (p ->> 'quantidade')::int else quantidade end,
         valor = case when p ? 'valor' then (p ->> 'valor')::numeric else valor end,
         visivel = case when p ? 'visivel' then (p ->> 'visivel')::boolean else visivel end,
         cpj = case when p ? 'cpj' then (p ->> 'cpj')::boolean else cpj end,
         doacao = case when p ? 'doacao' then (p ->> 'doacao')::boolean else doacao end,
         geral = case when p ? 'geral' then (p ->> 'geral')::boolean else geral end
       where id = v_id;
       if not found then raise exception 'Item não encontrado.'; end if;
     end if;
     return guias_estado();
   end;
   $$`],
  // ================================================== v212: Cadastro de pop up — PDF, link de pagamento ou aviso
  // tipo 'pdf' (como antes: o app cobra o valor e o download sai com a marca), 'link' (sem arquivo: o botão abre um link
  // de pagamento já criado no ASAAS; o valor é só mostrado, e pode ficar vazio) ou 'aviso' (sem arquivo nem cobrança: só o
  // popup). Pronto para ligar Visível e Destaque: o PDF com arquivo; o link com o link; o aviso sempre (e só no popup).
  [817, `alter table ebook_produtos add column if not exists tipo text not null default 'pdf' check (tipo in ('pdf', 'link', 'aviso'))`],
  [818, `alter table ebook_produtos add column if not exists link text not null default ''`],
  [819, `alter table ebook_produtos alter column valor drop not null`],
  [820, `create or replace function ebook_pronto(x ebook_produtos)
   returns boolean language sql immutable as $$
     select case x.tipo when 'pdf' then x.pdf is not null when 'link' then x.link <> '' else true end
   $$`],
  [821, `create or replace function ebook_me(p jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object(
       'destaque', (select x.id from ebook_produtos x where x.popup and x.visivel and ebook_pronto(x)
                      and not exists (select 1 from ebook_compras c where c.produto_id = x.id and c.chave = p ->> 'chave' and c.status = 'paga')
                    order by x.ordem, x.criado_em limit 1),
       'comprou', exists (select 1 from ebook_compras where chave = p ->> 'chave' and status <> 'cancelada'))
   $$`],
  // Na lista: os PDFs e links à venda; o aviso só vem quando está no popup (a tela não o põe na lista das Compras).
  [822, `create or replace function ebook_tela(p jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object(
       'contato', ebook_contato(p ->> 'chave'),
       'cliente', exists (select 1 from asaas_clientes where chave = p ->> 'chave' and conta = 'A'),
       'cpf', exists (select 1 from pessoas_cpf where left(p ->> 'chave', 2) = 'p:' and pessoa_id::text = substr(p ->> 'chave', 3))
           or exists (select 1 from alunos_cpf where left(p ->> 'chave', 2) = 'a:' and aluno_id::text = substr(p ->> 'chave', 3)),
       'produtos', coalesce((select jsonb_agg(ebook_produto_json(x, false) || jsonb_build_object('compra', ebook_json(c, true)) order by x.ordem, x.criado_em)
          from ebook_produtos x left join ebook_compras c on c.produto_id = x.id and c.chave = p ->> 'chave' and c.status <> 'cancelada'
         where (x.visivel and ebook_pronto(x) and (x.tipo <> 'aviso' or x.popup)) or c.id is not null), '[]'::jsonb))
   $$`],
  // Compra só de PDF (link e aviso não passam pelo app).
  [823, `create or replace function ebook_dados(p jsonb)
   returns jsonb language plpgsql as $$
   declare v ebook_compras%rowtype;
   begin
     select * into v from ebook_compras where chave = p ->> 'chave' and produto_id = (p ->> 'produtoId')::uuid and status <> 'cancelada' for update;
     if not found then
       if not exists (select 1 from ebook_produtos where id = (p ->> 'produtoId')::uuid and tipo = 'pdf' and visivel and pdf is not null) then
         raise exception using errcode = 'SM404', message = 'Este PDF não está à venda.';
       end if;
       insert into ebook_compras (chave, produto_id, nome, email) values (p ->> 'chave', (p ->> 'produtoId')::uuid, p ->> 'nome', p ->> 'email') returning * into v;
     elsif v.status = 'paga' then
       raise exception 'Você já comprou este PDF. Ele está na aba Compras.';
     else
       update ebook_compras set nome = p ->> 'nome', email = p ->> 'email' where id = v.id;
     end if;
     return jsonb_build_object('id', v.id);
   end;
   $$`],
  // Link de pagamento do pop up vira também um item do grupo Axé das Compras (o grupo com esse nome, sem diferença de
  // maiúscula e acento): título, capa, valor e Visível acompanham o pop up a cada salvar; o botão do item abre o link
  // (guias_itens.link) e não gera pedido (quantidade 0). Trocar o tipo ou excluir o pop up apaga o item (se não tiver pedido).
  [824, `alter table guias_itens add column if not exists link text not null default ''`],
  [825, `alter table ebook_produtos add column if not exists item_id uuid references guias_itens(id) on delete set null`],
  [826, `create or replace function ebook_item_axe(p_id uuid)
   returns void language plpgsql as $$
   declare
     x ebook_produtos%rowtype;
     v_grupo uuid;
     v_item uuid;
   begin
     select * into x from ebook_produtos where id = p_id;
     if not found then return; end if;
     v_item := x.item_id;
     if v_item is not null and not exists (select 1 from guias_itens where id = v_item) then v_item := null; end if;
     if x.tipo <> 'link' then
       if v_item is not null then
         delete from guias_itens where id = v_item and not exists (select 1 from guias_linhas where item_id = v_item);
         update ebook_produtos set item_id = null where id = x.id;
       end if;
       return;
     end if;
     select id into v_grupo from guias_grupos
      where translate(lower(btrim(descricao)), 'áàâãéêíóôõúç', 'aaaaeeiooouc') = 'axe' order by criado_em limit 1;
     if v_grupo is null then raise exception 'Crie o grupo Axé na aba Compras: o link de pagamento entra como item dele.'; end if;
     if v_item is null then
       insert into guias_itens (grupo_id, descricao, foto, quantidade, valor, visivel, link)
       values (v_grupo, left(x.titulo, 120), x.capa, 0, coalesce(x.valor, 0), x.visivel, x.link) returning id into v_item;
       update ebook_produtos set item_id = v_item where id = x.id;
     else
       update guias_itens set descricao = left(x.titulo, 120), foto = x.capa, quantidade = 0, valor = coalesce(x.valor, 0),
         visivel = x.visivel, link = x.link where id = v_item;
     end if;
   end;
   $$`],
  [827, `create or replace function ebook_produto_excluir(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_item uuid := (select item_id from ebook_produtos where id = (p ->> 'id')::uuid);
   begin
     if exists (select 1 from ebook_compras where produto_id = (p ->> 'id')::uuid and status <> 'cancelada') then
       raise exception 'Este PDF já tem compras: desligue o Visível para tirar da venda.';
     end if;
     delete from asaas_cobrancas where ebook_id in (select id from ebook_compras where produto_id = (p ->> 'id')::uuid) and status <> 'paga';
     delete from ebook_produtos where id = (p ->> 'id')::uuid;
     if v_item is not null then delete from guias_itens where id = v_item and not exists (select 1 from guias_linhas where item_id = v_item); end if;
     return ebook_admin();
   end;
   $$`],
  [828, `create or replace function guias_estado(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object(
       'publicada', guias_publicada(),
       'grupos', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'descricao', g.descricao, 'visivel', g.visivel,
           'aberto', guia_pedido_do_grupo(g.id),
           'itens', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'descricao', i.descricao,
                       'fotoV', i.foto_v, 'quantidade', i.quantidade,
                       'valor', i.valor, 'visivel', i.visivel, 'cpj', i.cpj, 'doacao', i.doacao, 'geral', i.geral,
                       'link', nullif(i.link, '')) order by i.criado_em), '[]'::jsonb)
                     from guias_itens i where i.grupo_id = g.id)) order by g.criado_em), '[]'::jsonb)
                  from guias_grupos g),
       'pedidos', (select coalesce(jsonb_agg(jsonb_build_object('numero', pe.numero, 'criadoEm', pe.criado_em, 'encerradoEm', pe.encerrado_em,
           'grupos', (select coalesce(jsonb_agg(jsonb_build_object('grupoId', pg.grupo_id, 'criadoEm', pg.criado_em, 'encerradoEm', pg.encerrado_em)), '[]'::jsonb)
                      from guias_pedido_grupos pg where pg.pedido = pe.numero),
           'linhas', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'itemId', l.item_id, 'grupoId', l.grupo_id, 'descricao', l.descricao, 'valor', l.valor,
                       'quantidade', l.quantidade, 'chave', l.chave, 'nome', l.nome, 'ok', l.ok, 'criadoEm', l.criado_em,
                       'pago', l.pago_em is not null,
                       'pix', case when l.pago_em is not null then null when c.status = 'criando' then 'pendente' else c.status end) order by lower(l.nome), l.criado_em), '[]'::jsonb)
                      from guias_linhas l left join asaas_cobrancas c on c.id = l.cobranca_id
                     where l.pedido = pe.numero and (not (p ? 'chave') or l.chave = p ->> 'chave'))) order by pe.numero desc), '[]'::jsonb)
                   from guias_pedidos pe
                  where not (p ? 'chave') or exists (select 1 from guias_linhas l2 where l2.pedido = pe.numero and l2.chave = p ->> 'chave')))
   $$`],
  // ================================================== v233: Pop up com limite de vezes
  // Quantas vezes o pop up aparece para cada um (0 = sempre). A contagem fica no aparelho (a tela), não no banco.
  [925, `alter table ebook_produtos add column if not exists popup_vezes int not null default 3 check (popup_vezes between 0 and 99)`],
  [926, `create or replace function ebook_produto_json(x ebook_produtos, admin boolean)
   returns jsonb language sql stable as $$
     select jsonb_build_object('id', x.id, 'tipo', x.tipo, 'titulo', x.titulo, 'descricao', x.descricao, 'valor', x.valor, 'capa', x.capa,
       'link', nullif(x.link, ''), 'paginas', (x.pdf ->> 'paginas')::int, 'temPdf', x.pdf is not null, 'visivel', x.visivel, 'popup', x.popup, 'vezes', x.popup_vezes)
       || case when admin then jsonb_build_object('cobranca', x.cobranca, 'pdf', x.pdf - 'versao') else '{}'::jsonb end
   $$`],
  [927, `create or replace function ebook_produto_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_id uuid := nullif(p ->> 'id', '')::uuid;
     v_tipo text := coalesce(nullif(p ->> 'tipo', ''), 'pdf');
   begin
     if v_id is null then
       insert into ebook_produtos (tipo, titulo, descricao, valor, link, ordem) values (v_tipo, p ->> 'titulo', p ->> 'descricao',
         nullif(p ->> 'valor', '')::numeric, coalesce(p ->> 'link', ''), coalesce((select max(ordem) + 1 from ebook_produtos), 0)) returning id into v_id;
     else
       if exists (select 1 from ebook_produtos where id = v_id and tipo <> v_tipo)
          and exists (select 1 from ebook_compras where produto_id = v_id and status <> 'cancelada') then
         raise exception 'Este PDF já tem compras: o tipo não muda.';
       end if;
       update ebook_produtos set tipo = v_tipo, titulo = p ->> 'titulo', descricao = p ->> 'descricao', valor = nullif(p ->> 'valor', '')::numeric,
         link = coalesce(p ->> 'link', '') where id = v_id;
       if not found then raise exception using errcode = 'SM404', message = 'Item não encontrado.'; end if;
     end if;
     if p ? 'capa' then update ebook_produtos set capa = nullif(p ->> 'capa', '') where id = v_id; end if;
     update ebook_produtos x set
       popup = coalesce((p ->> 'popup')::boolean, false) and ebook_pronto(x),
       visivel = case when v_tipo = 'aviso' then coalesce((p ->> 'popup')::boolean, false)
                      else coalesce((p ->> 'visivel')::boolean, false) and ebook_pronto(x) end,
       popup_vezes = case when p ? 'vezes' then least(greatest((p ->> 'vezes')::int, 0), 99) else x.popup_vezes end
      where id = v_id;
     perform ebook_item_axe(v_id);
     return ebook_admin() || jsonb_build_object('id', v_id);
   end;
   $$`],
  [947, `create index if not exists guias_itens_grupo_idx on guias_itens (grupo_id)`],
  [948, `create index if not exists guias_linhas_grupo_idx on guias_linhas (grupo_id) where grupo_id is not null`],
  [949, `create index if not exists guias_linhas_item_idx on guias_linhas (item_id) where item_id is not null`],
  [962, `create index if not exists ebook_compras_produto_idx on ebook_compras (produto_id) where produto_id is not null`],
  [963, `create index if not exists ebook_partes_produto_idx on ebook_partes (produto_id) where produto_id is not null`],
  // ================================================== v247: Compras — item com Pix direto (sem ASAAS)
  // Item pago fora do ASAAS: o admin informa a chave Pix e o favorecido no cadastro do item. Ao pedir, não gera cobrança
  // no ASAAS nem pede CPF; o app mostra a chave/código Pix para a pessoa pagar e o admin marca como pago manualmente.
  [1019, `alter table guias_itens add column if not exists pix_direto boolean not null default false`],
  [1020, `alter table guias_itens add column if not exists pix_chave text not null default ''`],
  [1021, `alter table guias_itens add column if not exists pix_favorecido text not null default ''`],
  [1022, `create or replace function guia_linha_conta(item uuid)
   returns text language sql stable as $$
     select case
       when coalesce((select pix_direto from guias_itens where id = item), false) then null
       when coalesce((select doacao from guias_itens where id = item), false) then 'B'
       else 'A'
     end
   $$`],
  [1023, `create or replace function asaas_contas_a_pagar(p jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(distinct guia_linha_conta(l.item_id)), '[]'::jsonb)
       from guias_linhas l left join asaas_cobrancas c on c.id = l.cobranca_id
      where l.pedido = (p ->> 'pedido')::int and l.chave = p ->> 'chave' and l.pago_em is null
        and guia_linha_conta(l.item_id) is not null
        and (c.id is null or c.status in ('vencida', 'cancelada', 'estornada'))
   $$`],
  [1024, `create or replace function guia_item_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_id uuid := nullif(p ->> 'id', '')::uuid;
   begin
     if v_id is null then
       if not exists (select 1 from guias_grupos where id = (p ->> 'grupoId')::uuid) then raise exception 'Grupo não encontrado.'; end if;
       insert into guias_itens (grupo_id, descricao, foto, quantidade, valor, visivel, cpj, doacao, geral, pix_direto, pix_chave, pix_favorecido)
       values ((p ->> 'grupoId')::uuid, p ->> 'descricao', nullif(p ->> 'foto', ''), (p ->> 'quantidade')::int, (p ->> 'valor')::numeric,
               coalesce((p ->> 'visivel')::boolean, true), coalesce((p ->> 'cpj')::boolean, false), coalesce((p ->> 'doacao')::boolean, false),
               coalesce((p ->> 'geral')::boolean, false), coalesce((p ->> 'pixDireto')::boolean, false),
               coalesce(p ->> 'pixChave', ''), coalesce(p ->> 'pixFavorecido', ''));
     else
       update guias_itens set
         descricao = case when p ? 'descricao' then p ->> 'descricao' else descricao end,
         foto = case when p ? 'foto' then nullif(p ->> 'foto', '') else foto end,
         quantidade = case when p ? 'quantidade' then (p ->> 'quantidade')::int else quantidade end,
         valor = case when p ? 'valor' then (p ->> 'valor')::numeric else valor end,
         visivel = case when p ? 'visivel' then (p ->> 'visivel')::boolean else visivel end,
         cpj = case when p ? 'cpj' then (p ->> 'cpj')::boolean else cpj end,
         doacao = case when p ? 'doacao' then (p ->> 'doacao')::boolean else doacao end,
         geral = case when p ? 'geral' then (p ->> 'geral')::boolean else geral end,
         pix_direto = case when p ? 'pixDireto' then (p ->> 'pixDireto')::boolean else pix_direto end,
         pix_chave = case when p ? 'pixChave' then coalesce(p ->> 'pixChave', '') else pix_chave end,
         pix_favorecido = case when p ? 'pixFavorecido' then coalesce(p ->> 'pixFavorecido', '') else pix_favorecido end
       where id = v_id;
       if not found then raise exception 'Item não encontrado.'; end if;
     end if;
     return guias_estado();
   end;
   $$`],
  [1025, `create or replace function guias_estado(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object(
       'publicada', guias_publicada(),
       'grupos', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'descricao', g.descricao, 'visivel', g.visivel,
           'aberto', guia_pedido_do_grupo(g.id),
           'itens', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'descricao', i.descricao,
                       'fotoV', i.foto_v, 'quantidade', i.quantidade,
                       'valor', i.valor, 'visivel', i.visivel, 'cpj', i.cpj, 'doacao', i.doacao, 'geral', i.geral,
                       'pixDireto', i.pix_direto, 'pixChave', nullif(i.pix_chave, ''), 'pixFavorecido', nullif(i.pix_favorecido, ''),
                       'link', nullif(i.link, '')) order by i.criado_em), '[]'::jsonb)
                     from guias_itens i where i.grupo_id = g.id)) order by g.criado_em), '[]'::jsonb)
                  from guias_grupos g),
       'pedidos', (select coalesce(jsonb_agg(jsonb_build_object('numero', pe.numero, 'criadoEm', pe.criado_em, 'encerradoEm', pe.encerrado_em,
           'grupos', (select coalesce(jsonb_agg(jsonb_build_object('grupoId', pg.grupo_id, 'criadoEm', pg.criado_em, 'encerradoEm', pg.encerrado_em)), '[]'::jsonb)
                      from guias_pedido_grupos pg where pg.pedido = pe.numero),
           'linhas', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'itemId', l.item_id, 'grupoId', l.grupo_id, 'descricao', l.descricao, 'valor', l.valor,
                       'quantidade', l.quantidade, 'chave', l.chave, 'nome', l.nome, 'ok', l.ok, 'criadoEm', l.criado_em,
                       'pago', l.pago_em is not null,
                       'pixDireto', coalesce(i.pix_direto, false),
                       'pixChave', nullif(i.pix_chave, ''),
                       'pixFavorecido', nullif(i.pix_favorecido, ''),
                       'pix', case when l.pago_em is not null then null when c.status = 'criando' then 'pendente' else c.status end) order by lower(l.nome), l.criado_em), '[]'::jsonb)
                      from guias_linhas l left join asaas_cobrancas c on c.id = l.cobranca_id left join guias_itens i on i.id = l.item_id
                     where l.pedido = pe.numero and (not (p ? 'chave') or l.chave = p ->> 'chave'))) order by pe.numero desc), '[]'::jsonb)
                   from guias_pedidos pe
                  where not (p ? 'chave') or exists (select 1 from guias_linhas l2 where l2.pedido = pe.numero and l2.chave = p ->> 'chave')))
   $$`],
  [1026, `create or replace function guias_pedidos_andamento(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'pedido', l.pedido, 'descricao', l.descricao, 'quantidade', l.quantidade,
              'valor', l.valor::float8, 'chave', l.chave, 'nome', l.nome, 'pago', l.pago_em is not null, 'andamento', l.andamento, 'criadoEm', l.criado_em,
              'pixDireto', coalesce(i.pix_direto, false),
              'itemId', l.item_id, 'fotoV', i.foto_v,
              'grupoId', l.grupo_id, 'grupo', g.descricao)
              order by l.criado_em, lower(l.nome)), '[]'::jsonb)
       from guias_linhas l
       left join guias_itens i on i.id = l.item_id
       left join guias_grupos g on g.id = l.grupo_id
      where not coalesce(i.doacao, false)
        and translate(lower(btrim(coalesce(g.descricao, ''))), 'áàâãéêíóôõúç', 'aaaaeeiooouc') <> 'axe'
   $$`],
  [1027, `create or replace function guia_linha_pago(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v guias_linhas%rowtype;
     v_pago boolean := coalesce((p ->> 'pago')::boolean, false);
   begin
     select * into v from guias_linhas where id = (p ->> 'id')::uuid for update;
     if not found then raise exception 'Pedido não encontrado.'; end if;
     if v.cobranca_id is not null and exists (select 1 from asaas_cobrancas where id = v.cobranca_id and status in ('criando', 'pendente', 'paga')) then
       raise exception 'Este pedido é pago pelo ASAAS: a confirmação vem automaticamente do banco.';
     end if;
     update guias_linhas set pago_em = case when v_pago then now() else null end where id = v.id;
     if p ->> 'volta' = 'pedidos' then return guias_pedidos_andamento(); end if;
     return guias_estado();
   end;
   $$`],
];
