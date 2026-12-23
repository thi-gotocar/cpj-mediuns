// Migrações: Iemanjá e Festa de Iemanjá.
// Cada item é [N, comando]; N é a posição na lista MIGRACOES (db/esquema.js junta as áreas na ordem de N).

export default [
  // ================================================== v88: aba Iemanjá — evento com 5 grupos, sorteio das pessoas e itens assumidos
  // Não mexe no cadastro de ninguém: chave 'p:<pessoa>' ou 'a:<aluno>', como nas oferendas.
  [247, `create table if not exists iemanja_eventos (
     id           uuid primary key default gen_random_uuid(),
     data         date not null,
     visivel      boolean not null default false,
     sorteado     boolean not null default false,
     fora         text[] not null default '{}',
     encerrado_em timestamptz,
     criado_em    timestamptz not null default now()
   )`],
  [249, `create table if not exists iemanja_grupos (
     id             uuid primary key default gen_random_uuid(),
     evento_id      uuid not null references iemanja_eventos (id) on delete cascade,
     ordem          int not null check (ordem between 1 and 5),
     nome           text not null default '',
     responsavel_id uuid references pessoas (id) on delete set null,
     unique (evento_id, ordem)
   )`],
  [250, `create table if not exists iemanja_membros (
     grupo_id uuid not null references iemanja_grupos (id) on delete cascade,
     chave    text not null,
     nome     text not null,
     fixo     boolean not null default false,
     primary key (grupo_id, chave)
   )`],
  [251, `create table if not exists iemanja_itens (
     id         uuid primary key default gen_random_uuid(),
     grupo_id   uuid not null references iemanja_grupos (id) on delete cascade,
     nome       text not null check (length(btrim(nome)) between 1 and 80),
     quantidade int not null check (quantidade between 1 and 9999),
     criado_em  timestamptz not null default now()
   )`],
  [252, `create table if not exists iemanja_doacoes (
     item_id    uuid not null references iemanja_itens (id) on delete cascade,
     chave      text not null,
     nome       text not null,
     quantidade int not null check (quantidade > 0),
     primary key (item_id, chave)
   )`],
  [253, `create or replace function iemanja_estado(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(jsonb_build_object(
       'id', e.id, 'data', e.data, 'visivel', e.visivel, 'sorteado', e.sorteado, 'encerradoEm', e.encerrado_em, 'fora', to_jsonb(e.fora),
       'grupos', (select coalesce(jsonb_agg(jsonb_build_object(
           'id', g.id, 'ordem', g.ordem, 'nome', g.nome, 'responsavelId', g.responsavel_id,
           'responsavel', (select pe.nome from pessoas pe where pe.id = g.responsavel_id),
           'membros', (select coalesce(jsonb_agg(jsonb_build_object('chave', m.chave, 'nome', m.nome, 'fixo', m.fixo) order by lower(m.nome)), '[]'::jsonb)
                       from iemanja_membros m where m.grupo_id = g.id),
           'itens', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'nome', i.nome, 'quantidade', i.quantidade,
               'doacoes', (select coalesce(jsonb_agg(jsonb_build_object('chave', d.chave, 'nome', d.nome, 'quantidade', d.quantidade) order by lower(d.nome)), '[]'::jsonb)
                           from iemanja_doacoes d where d.item_id = i.id)) order by i.criado_em), '[]'::jsonb)
                     from iemanja_itens i where i.grupo_id = g.id)
         ) order by g.ordem), '[]'::jsonb) from iemanja_grupos g where g.evento_id = e.id)
     ) order by (e.encerrado_em is not null), e.encerrado_em desc nulls first, e.data desc), '[]'::jsonb)
     from iemanja_eventos e
   $$`],
  [254, `create or replace function iemanja_evento_novo(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_id uuid;
   begin
     if exists (select 1 from iemanja_eventos where encerrado_em is null) then
       raise exception 'Já existe um evento em andamento. Encerre antes de criar outro.';
     end if;
     insert into iemanja_eventos (data) values ((p ->> 'data')::date) returning id into v_id;
     insert into iemanja_grupos (evento_id, ordem) select v_id, n from generate_series(1, 5) n;
     return iemanja_estado();
   end;
   $$`],
  // Cada pessoa fica em um grupo só por evento; quem sai de um grupo deixa os itens que tinha assumido nele.
  [255, `create or replace function iemanja_membro(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_grupo uuid := (p ->> 'grupoId')::uuid;
     v_chave text := p ->> 'chave';
     v_evento uuid := (select evento_id from iemanja_grupos where id = v_grupo);
   begin
     delete from iemanja_doacoes d using iemanja_itens i, iemanja_grupos g
      where d.item_id = i.id and i.grupo_id = g.id and g.evento_id = v_evento and d.chave = v_chave
        and (coalesce((p ->> 'remover')::boolean, false) or g.id <> v_grupo);
     delete from iemanja_membros m using iemanja_grupos g
      where m.grupo_id = g.id and g.evento_id = v_evento and m.chave = v_chave
        and (coalesce((p ->> 'remover')::boolean, false) or g.id <> v_grupo);
     if not coalesce((p ->> 'remover')::boolean, false) then
       insert into iemanja_membros (grupo_id, chave, nome, fixo) values (v_grupo, v_chave, p ->> 'nome', coalesce((p ->> 'fixo')::boolean, false))
       on conflict (grupo_id, chave) do update set fixo = excluded.fixo;
       update iemanja_eventos set fora = array_remove(fora, v_chave) where id = v_evento;
     end if;
     return iemanja_estado();
   end;
   $$`],
  [256, `create or replace function iemanja_item_excluir(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     delete from iemanja_itens where id = (p ->> 'id')::uuid;
     return iemanja_estado();
   end;
   $$`],
  [257, `create or replace function iemanja_sorteio_gravar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into iemanja_membros (grupo_id, chave, nome, fixo)
       select (g ->> 'id')::uuid, m ->> 'chave', m ->> 'nome', coalesce((m ->> 'fixo')::boolean, false)
       from jsonb_array_elements(p -> 'grupos') g, jsonb_array_elements(g -> 'membros') m
     on conflict (grupo_id, chave) do nothing;
     update iemanja_eventos set sorteado = true where id = (p ->> 'id')::uuid;
     return iemanja_estado();
   end;
   $$`],
  [258, `create or replace function iemanja_sorteio_cancelar(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_id uuid := (p ->> 'id')::uuid;
   begin
     delete from iemanja_doacoes d using iemanja_itens i, iemanja_grupos g, iemanja_membros m
      where d.item_id = i.id and i.grupo_id = g.id and g.evento_id = v_id
        and m.grupo_id = g.id and m.chave = d.chave and not m.fixo;
     delete from iemanja_membros m using iemanja_grupos g where m.grupo_id = g.id and g.evento_id = v_id and not m.fixo;
     update iemanja_eventos set sorteado = false where id = v_id;
     return iemanja_estado();
   end;
   $$`],
  // O primeiro evento já vem criado (oculto), só uma vez.
  [259, `do $$
   begin
     if not exists (select 1 from sistema where chave = 'v88_iemanja') then
       if exists (select 1 from usuarios) then perform iemanja_evento_novo('{"data": "2026-12-12"}'::jsonb); end if;   -- casa nova: nenhum
       insert into sistema (chave, valor) values ('v88_iemanja', 'ok');
     end if;
   end;
   $$`],
  // ================================================== v89: Iemanjá (nome, listas do sorteio, grupos variáveis, itens completos) e sub-abas de Oferendas
  [260, `alter table iemanja_eventos add column if not exists nome text not null default 'Oferenda de Iemanjá'`],
  // listas: 'curimba' e ids de turmas que entram no sorteio; nulo = curimba, Turma 09 e Turma 10.
  [261, `alter table iemanja_eventos add column if not exists listas text[]`],
  [262, `alter table iemanja_grupos drop constraint if exists iemanja_grupos_ordem_check`],
  [263, `alter table iemanja_itens add column if not exists entrega date`],
  [264, `alter table iemanja_itens add column if not exists entregue boolean not null default false`],
  [265, `create or replace function iemanja_grupo_novo(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_id uuid := (p ->> 'id')::uuid;
   begin
     insert into iemanja_grupos (evento_id, ordem)
       select v_id, coalesce(max(ordem), 0) + 1 from iemanja_grupos where evento_id = v_id;
     return iemanja_estado();
   end;
   $$`],
  // Membros, itens e doações do grupo saem junto (on delete cascade).
  [266, `create or replace function iemanja_grupo_excluir(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     delete from iemanja_grupos where id = (p ->> 'id')::uuid;
     return iemanja_estado();
   end;
   $$`],
  [267, `create or replace function iemanja_item_entregue(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update iemanja_itens set entregue = (p ->> 'entregue')::boolean where id = (p ->> 'id')::uuid;
     if not found then raise exception 'Item não encontrado.'; end if;
     return iemanja_estado();
   end;
   $$`],
  // ================================================== v97: Iemanjá: categorias (Elemento, Flores, Frutas…)
  // O evento tem a lista, que vale para todas as oferendas (grupos); cada item guarda a sua (vazio = sem categoria).
  // A tela agrupa os itens do grupo na ordem da lista. Evento novo herda a lista do último evento.
  [307, `alter table iemanja_eventos add column if not exists categorias text[] not null default '{}'`],
  [308, `alter table iemanja_itens add column if not exists categoria text not null default ''`],
  // Oferenda de Iemanjá: membros e doações já guardam o nome; o responsável do grupo fica guardado ao encerrar.
  [318, `alter table iemanja_grupos add column if not exists responsavel_nome text`],
  [319, `create or replace function iemanja_encerrar_trg()
   returns trigger language plpgsql as $$
   begin
     if new.encerrado_em is not null and old.encerrado_em is null then
       update iemanja_grupos g set responsavel_nome = (select nome from pessoas where id = g.responsavel_id) where g.evento_id = new.id;
     end if;
     return null;
   end;
   $$`],
  [320, `drop trigger if exists iemanja_encerrar on iemanja_eventos`],
  [321, `create trigger iemanja_encerrar after update of encerrado_em on iemanja_eventos
   for each row execute function iemanja_encerrar_trg()`],
  [322, `update iemanja_grupos g set responsavel_nome = (select nome from pessoas where id = g.responsavel_id)
   from iemanja_eventos e where e.id = g.evento_id and e.encerrado_em is not null and g.responsavel_nome is null`],
  // ================================================== v101: Detalhes de cada evento da Iemanjá (evento novo começa vazio)
  [331, `alter table iemanja_eventos add column if not exists detalhes text not null default ''`],
  [332, `create or replace function iemanja_evento_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_id uuid := (p ->> 'id')::uuid;
   begin
     update iemanja_eventos set
       nome = case when p ? 'nome' then p ->> 'nome' else nome end,
       data = case when p ? 'data' then (p ->> 'data')::date else data end,
       visivel = case when p ? 'visivel' then (p ->> 'visivel')::boolean else visivel end,
       fora = case when p ? 'fora' then array(select jsonb_array_elements_text(p -> 'fora')) else fora end,
       listas = case when p ? 'listas' then array(select jsonb_array_elements_text(p -> 'listas')) else listas end,
       categorias = case when p ? 'categorias' then array(select jsonb_array_elements_text(p -> 'categorias')) else categorias end,
       detalhes = case when p ? 'detalhes' then coalesce(p ->> 'detalhes', '') else detalhes end,
       encerrado_em = case when (p ->> 'encerrar')::boolean then now() else encerrado_em end
     where id = v_id;
     update iemanja_grupos g set nome = x ->> 'nome', responsavel_id = nullif(x ->> 'responsavelId', '')::uuid
       from jsonb_array_elements(coalesce(p -> 'grupos', '[]'::jsonb)) x
      where g.id = (x ->> 'id')::uuid and g.evento_id = v_id;
     return iemanja_estado();
   end;
   $$`],
  [346, `alter table iemanja_itens add column if not exists unidade text not null default ''`],
  [354, `alter table iemanja_itens drop constraint if exists iemanja_itens_quantidade_check`],
  [355, `alter table iemanja_itens alter column quantidade type numeric(10, 2)`],
  [356, `alter table iemanja_itens add constraint iemanja_itens_quantidade_check check (quantidade > 0 and quantidade <= 9999)`],
  [357, `alter table iemanja_doacoes drop constraint if exists iemanja_doacoes_quantidade_check`],
  [358, `alter table iemanja_doacoes alter column quantidade type numeric(10, 2)`],
  [359, `alter table iemanja_doacoes add constraint iemanja_doacoes_quantidade_check check (quantidade > 0)`],
  // Troca duas pessoas de grupos diferentes do mesmo evento (cada uma vai para o grupo da outra).
  [361, `create or replace function iemanja_trocar(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_ga uuid; v_gb uuid;
   begin
     select m.grupo_id into v_ga from iemanja_membros m join iemanja_grupos g on g.id = m.grupo_id
      where g.evento_id = (p ->> 'id')::uuid and m.chave = p ->> 'a';
     select m.grupo_id into v_gb from iemanja_membros m join iemanja_grupos g on g.id = m.grupo_id
      where g.evento_id = (p ->> 'id')::uuid and m.chave = p ->> 'b';
     if v_ga is null or v_gb is null then raise exception 'Pessoa não encontrada nos grupos deste evento.'; end if;
     if v_ga = v_gb then raise exception 'Escolha pessoas de oferendas diferentes.'; end if;
     update iemanja_membros set grupo_id = case when grupo_id = v_ga then v_gb else v_ga end
      where (grupo_id = v_ga and chave = p ->> 'a') or (grupo_id = v_gb and chave = p ->> 'b');
     return iemanja_estado();
   end;
   $$`],
  // Transporte da Iemanjá: cada evento pode ter transportes (descrição + responsável da corrente) com a lista de quem vai,
  // separada pelo cadastro (lista: Corrente, Curimba, turma, Avulsos). pago e pulseira: o admin marca.
  [364, `create table if not exists iemanja_transportes (
     id               uuid primary key default gen_random_uuid(),
     evento_id        uuid not null references iemanja_eventos (id) on delete cascade,
     descricao        text not null check (length(btrim(descricao)) between 1 and 80),
     responsavel_id   uuid references pessoas (id) on delete set null,
     responsavel_nome text not null default '',
     criado_em        timestamptz not null default now()
   )`],
  [365, `create table if not exists iemanja_transporte_pessoas (
     transporte_id uuid not null references iemanja_transportes (id) on delete cascade,
     chave         text not null,
     nome          text not null,
     lista         text not null default 'Corrente',
     pago          boolean not null default false,
     pulseira      boolean not null default false,
     criado_em     timestamptz not null default now(),
     primary key (transporte_id, chave)
   )`],
  [366, `create or replace function iemanja_transporte_excluir(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     delete from iemanja_transportes where id = (p ->> 'id')::uuid;
     return iemanja_transportes_listar();
   end;
   $$`],
  // p = { transporteId, pessoas: [{ chave, nome, lista }] } — quem já está na lista fica como está.
  [367, `create or replace function iemanja_transporte_incluir(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into iemanja_transporte_pessoas (transporte_id, chave, nome, lista)
       select (p ->> 'transporteId')::uuid, x ->> 'chave', x ->> 'nome', coalesce(x ->> 'lista', 'Corrente')
       from jsonb_array_elements(coalesce(p -> 'pessoas', '[]'::jsonb)) x
     on conflict (transporte_id, chave) do nothing;
     return iemanja_transportes_listar();
   end;
   $$`],
  // p = { transporteId, chave, remover? | pago? | pulseira? }
  [368, `create or replace function iemanja_transporte_pessoa(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if coalesce((p ->> 'remover')::boolean, false) then
       delete from iemanja_transporte_pessoas where transporte_id = (p ->> 'transporteId')::uuid and chave = p ->> 'chave';
     else
       update iemanja_transporte_pessoas set
         pago = case when p ? 'pago' then (p ->> 'pago')::boolean else pago end,
         pulseira = case when p ? 'pulseira' then (p ->> 'pulseira')::boolean else pulseira end
       where transporte_id = (p ->> 'transporteId')::uuid and chave = p ->> 'chave';
     end if;
     if not found then raise exception 'Pessoa não encontrada neste transporte.'; end if;
     return iemanja_transportes_listar();
   end;
   $$`],
  // Iemanjá: o mesmo responsável Todos, valendo para cada pessoa do grupo (oferenda) do item.
  [578, `alter table iemanja_itens add column if not exists todos boolean not null default false`],
  // Itens com o campo todos (igual à v104).
  [579, `create or replace function iemanja_item_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_doado numeric;
     v_id uuid := nullif(p ->> 'id', '')::uuid;
     v_todos boolean := (p ->> 'todos')::boolean;
   begin
     if v_id is null then
       insert into iemanja_itens (grupo_id, nome, categoria, quantidade, unidade, entrega, todos)
       values ((p ->> 'grupoId')::uuid, p ->> 'nome', coalesce(p ->> 'categoria', ''), (p ->> 'quantidade')::numeric, coalesce(p ->> 'unidade', ''),
               nullif(p ->> 'entrega', '')::date, coalesce(v_todos, false));
     else
       if v_todos then delete from iemanja_doacoes where item_id = v_id; end if;
       select coalesce(sum(quantidade), 0) into v_doado from iemanja_doacoes where item_id = v_id;
       if (p ->> 'quantidade')::numeric < v_doado then
         raise exception 'Já foram assumidos % deste item; a quantidade não pode ser menor.', v_doado;
       end if;
       update iemanja_itens set nome = p ->> 'nome', categoria = coalesce(p ->> 'categoria', ''), quantidade = (p ->> 'quantidade')::numeric,
                                unidade = coalesce(p ->> 'unidade', ''), entrega = nullif(p ->> 'entrega', '')::date, todos = coalesce(v_todos, todos)
       where id = v_id;
       if not found then raise exception 'Item não encontrado.'; end if;
     end if;
     return iemanja_estado();
   end;
   $$`],
  // p = { id, todos }. Todos apaga quem tinha assumido o item.
  [580, `create or replace function iemanja_item_todos(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_todos boolean := coalesce((p ->> 'todos')::boolean, false);
   begin
     if v_todos then delete from iemanja_doacoes where item_id = (p ->> 'id')::uuid; end if;
     update iemanja_itens set todos = v_todos where id = (p ->> 'id')::uuid;
     if not found then raise exception 'Item não encontrado.'; end if;
     return iemanja_estado();
   end;
   $$`],
  // Item de todos do grupo não é assumido por ninguém (nem pelo admin): tire o Todos antes.
  [581, `create or replace function iemanja_assumir(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_item uuid := (p ->> 'itemId')::uuid;
     v_chave text := p ->> 'chave';
     v_qtd numeric := (p ->> 'quantidade')::numeric;
     v_pedido numeric; v_todos boolean;
   begin
     select quantidade, todos into v_pedido, v_todos from iemanja_itens where id = v_item for update;
     if v_todos and v_qtd > 0 then raise exception 'Este item é de todos do grupo.'; end if;
     if v_qtd = 0 then
       delete from iemanja_doacoes where item_id = v_item and chave = v_chave;
     else
       if v_qtd + (select coalesce(sum(quantidade), 0) from iemanja_doacoes where item_id = v_item and chave <> v_chave) > v_pedido then
         raise exception 'Este item já tem responsável para toda a quantidade.';
       end if;
       insert into iemanja_doacoes (item_id, chave, nome, quantidade) values (v_item, v_chave, p ->> 'nome', v_qtd)
       on conflict (item_id, chave) do update set quantidade = excluded.quantidade;
     end if;
     return iemanja_estado();
   end;
   $$`],
  // ================================================== v201: Festa de Iemanjá (aba Financeiro)
  // Todos da corrente e os alunos ativos, com o hash do CPF, para ligar quem pagou pelos links da festa (api/_lib/festaIemanja.js).
  // v205: o aluno vem com o nome da turma ('' sem turma), para a tela separar por turma.
  [786, `create or replace function festa_gente(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(x.j order by lower(x.nome)), '[]'::jsonb) from (
       select pe.nome, jsonb_build_object('chave', 'p:' || pe.id::text, 'grupo', 'corrente', 'nome', pe.nome,
                'celular', coalesce(pe.perfil -> 'info' ->> 'celular', ''),
                'hash', coalesce((select c.hash from pessoas_cpf c where c.pessoa_id = pe.id and c.hash <> ''), '')) as j
         from pessoas pe where pe.saida is null
       union all
       select al.nome, jsonb_build_object('chave', 'a:' || al.id::text, 'grupo', 'alunos', 'nome', al.nome,
                'turma', coalesce((select btrim(t.nome) from turmas_alunos t where t.id = al.turma_id), ''),
                'celular', coalesce(al.perfil -> 'info' ->> 'celular', ''),
                'hash', coalesce((select c.hash from alunos_cpf c where c.aluno_id = al.id and c.hash <> ''), ''))
         from alunos al where al.saida is null
     ) x
   $$`],
  // ================================================== v202: Festa de Iemanjá — leitura incremental do ASAAS
  // Ler as cobranças da conta A do ano todo num pedido só passava do tempo do ASAAS. Agora cada leitura varre alguns dias
  // (por data de criação) e guarda as cobranças da festa; varrido_ate diz até onde já foi. As pendentes são conferidas de novo.
  [787, `create table if not exists festa_cobrancas (
     id          text primary key,
     festa       text not null,
     customer    text not null default '',
     tipo        text not null,
     status      text not null,
     valor       numeric not null default 0,
     vencimento  date,
     pago_em     date,
     link        text not null default '',
     criado      date
   )`],
  [788, `create index if not exists festa_cobrancas_festa on festa_cobrancas (festa)`],
  [789, `create table if not exists festa_leitura (
     festa          text primary key,
     varrido_ate    date,
     links          jsonb not null default '{}'::jsonb,
     atualizado_em  timestamptz
   )`],
  // ================================================== v203: Festa de Iemanjá — interruptor, período e descrições
  // O admin desliga as consultas ao ASAAS ou troca o período e as descrições dos links. Sem valor gravado, vale o padrão do código.
  [790, `alter table festa_leitura add column if not exists ativo boolean not null default true`],
  [791, `alter table festa_leitura add column if not exists de date`],
  [792, `alter table festa_leitura add column if not exists ate date`],
  [793, `alter table festa_leitura add column if not exists nomes jsonb`],
  // ================================================== v206: Festa de Iemanjá aberta à corrente e aos alunos, com cache
  // A leitura guardada vale 10 min; vencida, só um pedido por vez lê o ASAAS: festa_reservar marca lendo_em (vale 30 s) e
  // festa_salvar solta. Os outros pedidos, enquanto isso, recebem o que está guardado.
  [794, `alter table festa_leitura add column if not exists lendo_em timestamptz`],
  // p = { festa } → { ok } (ok: este pedido pode ler o ASAAS)
  [795, `create or replace function festa_reservar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into festa_leitura (festa) values (p ->> 'festa') on conflict (festa) do nothing;
     update festa_leitura set lendo_em = now()
      where festa = p ->> 'festa' and (lendo_em is null or lendo_em < now() - interval '30 seconds');
     return jsonb_build_object('ok', found);
   end;
   $$`],
  // p = { festa, itens: [{ id, customer, tipo, status, valor, vencimento, pagoEm, link, criado }], varridoAte?, links? }
  // Na v202/v203 devolvia void, e o db.rpc não lê resposta vazia: o drop troca o tipo de retorno (v204).
  [796, `drop function if exists festa_salvar(jsonb)`],
  [797, `create or replace function festa_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into festa_cobrancas (id, festa, customer, tipo, status, valor, vencimento, pago_em, link, criado)
     select i ->> 'id', p ->> 'festa', coalesce(i ->> 'customer', ''), i ->> 'tipo', i ->> 'status', coalesce((i ->> 'valor')::numeric, 0),
            nullif(i ->> 'vencimento', '')::date, nullif(i ->> 'pagoEm', '')::date, coalesce(i ->> 'link', ''), nullif(i ->> 'criado', '')::date
       from jsonb_array_elements(coalesce(p -> 'itens', '[]'::jsonb)) i
     on conflict (id) do update set customer = excluded.customer, tipo = excluded.tipo, status = excluded.status, valor = excluded.valor,
       vencimento = excluded.vencimento, pago_em = excluded.pago_em, link = excluded.link, criado = coalesce(excluded.criado, festa_cobrancas.criado);
     insert into festa_leitura (festa, varrido_ate, links, atualizado_em)
     values (p ->> 'festa', nullif(p ->> 'varridoAte', '')::date, coalesce(p -> 'links', '{}'::jsonb), now())
     on conflict (festa) do update set
       varrido_ate = coalesce(nullif(p ->> 'varridoAte', '')::date, festa_leitura.varrido_ate),
       links = case when p ? 'links' then p -> 'links' else festa_leitura.links end,
       atualizado_em = now(), lendo_em = null;
     return '{}'::jsonb;
   end;
   $$`],
  // Botão para pagar (sub-aba Iemanjá): o link de pagamento do ASAAS e o valor que aparece no botão.
  [798, `alter table festa_leitura add column if not exists pagar_link text`],
  [799, `alter table festa_leitura add column if not exists pagar_valor numeric`],
  // p = { festa, ativo, de, ate, nomes, pagarLink, pagarValor, recomecar } — recomecar: período ou descrições mudaram;
  // apaga o que foi lido. pagarLink '' tira o botão (null = nunca gravado, vale o padrão). Na v203 devolvia void: o drop troca o tipo de retorno.
  [800, `drop function if exists festa_config(jsonb)`],
  [801, `create or replace function festa_config(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into festa_leitura (festa, ativo, de, ate, nomes, pagar_link, pagar_valor)
     values (p ->> 'festa', (p ->> 'ativo')::boolean, (p ->> 'de')::date, (p ->> 'ate')::date, p -> 'nomes',
             p ->> 'pagarLink', nullif(p ->> 'pagarValor', '')::numeric)
     on conflict (festa) do update set ativo = excluded.ativo, de = excluded.de, ate = excluded.ate, nomes = excluded.nomes,
       pagar_link = excluded.pagar_link, pagar_valor = excluded.pagar_valor;
     if coalesce((p ->> 'recomecar')::boolean, false) then
       delete from festa_cobrancas where festa = p ->> 'festa';
       update festa_leitura set varrido_ate = null, links = '{}'::jsonb, atualizado_em = null where festa = p ->> 'festa';
     end if;
     return '{}'::jsonb;
   end;
   $$`],
  // ================================================== v207: Festa de Iemanjá: sinal pelo link OFERENDA MATA 08/11
  // A leitura guardada já tinha passado de novembro sem guardar as cobranças desse link: uma vez só (marcador
  // festa_sinal_releitura), a leitura da festa recomeça do início do período (as cobranças guardadas ficam e são atualizadas).
  [802, `update festa_leitura set varrido_ate = null, atualizado_em = null
     where festa = 'iemanja2026' and not exists (select 1 from sistema where chave = 'festa_sinal_releitura')`],
  // ================================================== v208: Festa de Iemanjá: Oferenda Mata desde 01/10 e estornados
  // A leitura agora começa em 01/10 (cobranças da Mata de outubro) e guarda as estornadas desse link: uma vez só (marcador
  // festa_sinal_releitura2), a leitura da festa recomeça do início.
  [804, `update festa_leitura set varrido_ate = null, atualizado_em = null
     where festa = 'iemanja2026' and not exists (select 1 from sistema where chave = 'festa_sinal_releitura2')`],
  // ================================================== v209: Transporte da Iemanjá: vagas, valor, descrição e pedir vaga
  // vagas: limite de pessoas (null = ninguém pede vaga, só o admin põe na lista); valor por pessoa; detalhes: a descrição.
  // candidato: a própria pessoa pediu a vaga (pode desistir enquanto não pagou).
  [806, `alter table iemanja_transportes add column if not exists vagas int check (vagas is null or vagas between 1 and 999)`],
  [807, `alter table iemanja_transportes add column if not exists valor numeric(10,2) check (valor is null or valor >= 0)`],
  [808, `alter table iemanja_transportes add column if not exists detalhes text not null default ''`],
  [809, `alter table iemanja_transporte_pessoas add column if not exists candidato boolean not null default false`],
  [810, `create or replace function iemanja_transportes_listar(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'eventoId', t.evento_id, 'descricao', t.descricao,
       'responsavelId', t.responsavel_id, 'responsavel', coalesce((select pe.nome from pessoas pe where pe.id = t.responsavel_id), nullif(t.responsavel_nome, '')),
       'vagas', t.vagas, 'valor', t.valor::float8, 'detalhes', t.detalhes,
       'pessoas', (select coalesce(jsonb_agg(jsonb_build_object('chave', x.chave, 'nome', x.nome, 'lista', x.lista, 'pago', x.pago, 'pulseira', x.pulseira,
                      'candidato', x.candidato) order by lower(x.nome)), '[]'::jsonb) from iemanja_transporte_pessoas x where x.transporte_id = t.id)
     ) order by t.criado_em), '[]'::jsonb)
     from iemanja_transportes t
   $$`],
  [811, `create or replace function iemanja_transporte_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if nullif(p ->> 'id', '') is null then
       insert into iemanja_transportes (evento_id, descricao, responsavel_id, responsavel_nome, vagas, valor, detalhes)
       values ((p ->> 'eventoId')::uuid, p ->> 'descricao', nullif(p ->> 'responsavelId', '')::uuid, coalesce(p ->> 'responsavelNome', ''),
               (p ->> 'vagas')::int, (p ->> 'valor')::numeric, coalesce(p ->> 'detalhes', ''));
     else
       update iemanja_transportes set descricao = p ->> 'descricao', responsavel_id = nullif(p ->> 'responsavelId', '')::uuid,
              responsavel_nome = coalesce(p ->> 'responsavelNome', ''), vagas = (p ->> 'vagas')::int, valor = (p ->> 'valor')::numeric,
              detalhes = coalesce(p ->> 'detalhes', '')
       where id = (p ->> 'id')::uuid;
       if not found then raise exception 'Transporte não encontrado.'; end if;
     end if;
     return iemanja_transportes_listar();
   end;
   $$`],
  // p = { transporteId, chave, chaveNome, nome, lista, sair? } — a própria pessoa pede uma vaga (uma por evento, até o limite)
  // ou desiste da que pediu, enquanto não pagou. chaveNome: a chave de quando o admin a digitou pelo nome (Avulsos).
  // A trava na linha do evento evita passar do limite ou pegar duas vagas com pedidos juntos.
  [812, `create or replace function iemanja_transporte_vaga(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     t iemanja_transportes%rowtype;
   begin
     select * into t from iemanja_transportes where id = (p ->> 'transporteId')::uuid for update;
     if not found then raise exception 'Transporte não encontrado.'; end if;
     perform 1 from iemanja_eventos where id = t.evento_id for update;
     if coalesce((p ->> 'sair')::boolean, false) then
       delete from iemanja_transporte_pessoas where transporte_id = t.id and chave = p ->> 'chave' and candidato and not pago;
       if not found then raise exception 'Não dá para desistir desta vaga por aqui: fale com o responsável do transporte.'; end if;
     else
       if t.vagas is null then raise exception 'Este transporte não está aberto para pedir vaga.'; end if;
       if exists (select 1 from iemanja_transporte_pessoas x join iemanja_transportes o on o.id = x.transporte_id
                  where o.evento_id = t.evento_id and x.chave in (p ->> 'chave', p ->> 'chaveNome')) then
         raise exception 'Você já está num transporte deste evento.';
       end if;
       if (select count(*) from iemanja_transporte_pessoas where transporte_id = t.id) >= t.vagas then
         raise exception 'As vagas deste transporte acabaram.';
       end if;
       insert into iemanja_transporte_pessoas (transporte_id, chave, nome, lista, candidato)
       values (t.id, p ->> 'chave', p ->> 'nome', coalesce(p ->> 'lista', 'Avulsos'), true);
     end if;
     return iemanja_transportes_listar();
   end;
   $$`],
  // ================================================== v211: Festa de Iemanjá também na aba Geral
  // geral: interruptor "Mostrar na aba Geral" (sub-aba Iemanjá; começa desligado). Na Geral, só quem deve vê, com o botão de pagar.
  [815, `alter table festa_leitura add column if not exists geral boolean not null default false`],
  // p = { festa, geral }
  [816, `create or replace function festa_geral(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into festa_leitura (festa, geral) values (p ->> 'festa', (p ->> 'geral')::boolean)
     on conflict (festa) do update set geral = excluded.geral;
     return '{}'::jsonb;
   end;
   $$`],
  // ================================================== v215: Festa de Iemanjá — diferença paga em dinheiro
  // dinheiro: chaves ('p:<id>'/'a:<id>') de quem o admin marcou como pago em dinheiro; para o app, a pessoa fica Pago.
  [834, `alter table festa_leitura add column if not exists dinheiro jsonb not null default '[]'::jsonb`],
  [835, `create or replace function festa_ler(p jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object(
       'varridoAte', l.varrido_ate, 'links', coalesce(l.links, '{}'::jsonb), 'atualizadoEm', l.atualizado_em,
       'config', jsonb_build_object('ativo', coalesce(l.ativo, true), 'de', l.de, 'ate', l.ate, 'nomes', l.nomes,
                   'pagarLink', l.pagar_link, 'pagarValor', l.pagar_valor::float8, 'geral', coalesce(l.geral, false)),
       'dinheiro', coalesce(l.dinheiro, '[]'::jsonb),
       'cobrancas', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'customer', c.customer, 'tipo', c.tipo, 'status', c.status,
                      'valor', c.valor::float8, 'vencimento', c.vencimento, 'pagoEm', c.pago_em, 'link', c.link) order by c.criado, c.id)
                    from festa_cobrancas c where c.festa = p ->> 'festa'), '[]'::jsonb))
       from (select 1) um left join festa_leitura l on l.festa = p ->> 'festa'
   $$`],
  // p = { festa, chave, pago } — pago true acrescenta a chave (sem repetir); false tira. → { dinheiro }
  [836, `create or replace function festa_dinheiro(p jsonb)
   returns jsonb language plpgsql as $$
   declare d jsonb;
   begin
     insert into festa_leitura (festa) values (p ->> 'festa') on conflict (festa) do nothing;
     update festa_leitura set dinheiro = case
         when (p ->> 'pago')::boolean then
           case when dinheiro ? (p ->> 'chave') then dinheiro else dinheiro || jsonb_build_array(p ->> 'chave') end
         else dinheiro - (p ->> 'chave') end
       where festa = p ->> 'festa'
       returning dinheiro into d;
     return jsonb_build_object('dinheiro', d);
   end;
   $$`],
  // ================================================== v220: Iemanjá — Vai / Não vai de cada pessoa do grupo (nulo = sem resposta)
  [869, `alter table iemanja_membros add column if not exists vai boolean`],
  // p = { grupoId, chave, vai: true | false | null }.
  [870, `create or replace function iemanja_membro_vai(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update iemanja_membros set vai = (p ->> 'vai')::boolean where grupo_id = (p ->> 'grupoId')::uuid and chave = p ->> 'chave';
     if not found then raise exception 'Pessoa não encontrada neste grupo.'; end if;
     return iemanja_estado();
   end;
   $$`],
  // ================================================== v227: Festa de Iemanjá desligada em casa nova
  // Sem nada gravado, vale o padrão do código (os links e o período da CPJ). Só em banco novo (sem usuários).
  [908, `insert into festa_leitura (festa, ativo, nomes)
   select 'iemanja2026', false, '{"integral": "Festa de Iemanjá - Integral", "parcial": "Festa de Iemanjá - Parcial"}'::jsonb
    where not exists (select 1 from usuarios)
   on conflict (festa) do nothing`],
  [958, `create index if not exists iemanja_itens_grupo_idx on iemanja_itens (grupo_id)`],
  [959, `create index if not exists iemanja_transportes_evento_idx on iemanja_transportes (evento_id)`],
  // ================================================== v253: sub-aba nova de Oferendas no modelo da Iemanjá
  // aba_id: a sub-aba do evento (oferenda_abas.modelo); nulo = a própria Iemanjá. Um evento em andamento por sub-aba.
  // Sub-aba só sai se os eventos dela estão vazios (oferenda_aba_excluir); aí eles vão junto.
  [1043, `alter table iemanja_eventos add column if not exists aba_id uuid references oferenda_abas (id) on delete cascade`],
  [1044, `drop index if exists iemanja_um_aberto`],
  [1045, `create unique index if not exists iemanja_um_aberto_aba on iemanja_eventos ((coalesce(aba_id, '00000000-0000-0000-0000-000000000000'::uuid))) where encerrado_em is null`],
  // p = { data, nome?, abaId? }. Herda as categorias do último evento da sub-aba; sem nenhum, as do último da Iemanjá.
  [1046, `create or replace function iemanja_evento_novo(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_id uuid; v_aba uuid := nullif(p ->> 'abaId', '')::uuid;
   begin
     if exists (select 1 from iemanja_eventos where encerrado_em is null and aba_id is not distinct from v_aba) then
       raise exception 'Já existe um evento em andamento. Encerre antes de criar outro.';
     end if;
     insert into iemanja_eventos (data, nome, aba_id, categorias)
       values ((p ->> 'data')::date, coalesce(nullif(btrim(p ->> 'nome'), ''), 'Oferenda de Iemanjá'), v_aba,
               coalesce((select categorias from iemanja_eventos where aba_id is not distinct from v_aba order by data desc, criado_em desc limit 1),
                        (select categorias from iemanja_eventos where aba_id is null order by data desc, criado_em desc limit 1), '{}'))
       returning id into v_id;
     insert into iemanja_grupos (evento_id, ordem) select v_id, n from generate_series(1, 5) n;
     return iemanja_estado();
   end;
   $$`],
  // Iemanjá para decidir a aba (sem ler grupos, itens e doações): visível e quem é responsável em cada evento.
  [1047, `create or replace function iemanja_resumo(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(jsonb_build_object('abaId', e.aba_id, 'visivel', e.visivel,
       'responsaveis', coalesce((select jsonb_agg(g.responsavel_id) from iemanja_grupos g
                                 where g.evento_id = e.id and g.responsavel_id is not null), '[]'::jsonb))), '[]'::jsonb)
     from iemanja_eventos e
   $$`],
  [1048, `create or replace function iemanja_estado(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(jsonb_build_object(
       'id', e.id, 'abaId', e.aba_id, 'abaNome', (select a.nome from oferenda_abas a where a.id = e.aba_id or (e.aba_id is null and a.iemanja) limit 1), 'nome', e.nome, 'data', e.data, 'visivel', e.visivel, 'sorteado', e.sorteado, 'encerradoEm', e.encerrado_em, 'fora', to_jsonb(e.fora), 'listas', to_jsonb(e.listas), 'categorias', to_jsonb(e.categorias),
       'detalhes', e.detalhes,
       'grupos', (select coalesce(jsonb_agg(jsonb_build_object(
           'id', g.id, 'ordem', g.ordem, 'nome', g.nome, 'responsavelId', g.responsavel_id,
           'responsavel', case when e.encerrado_em is not null then g.responsavel_nome
                               else (select pe.nome from pessoas pe where pe.id = g.responsavel_id) end,
           'membros', (select coalesce(jsonb_agg(jsonb_build_object('chave', m.chave, 'nome', m.nome, 'fixo', m.fixo, 'vai', m.vai,
               'lista', case when m.chave like 'a:%'
                               then coalesce((select t.nome from alunos a join turmas_alunos t on t.id = a.turma_id where a.id::text = substr(m.chave, 3)), 'Alunos sem turma')
                             when (select pe.funcao from pessoas pe where pe.id::text = substr(m.chave, 3)) = 'curimba' then 'Curimba'
                             else 'Corrente' end) order by lower(m.nome)), '[]'::jsonb)
                       from iemanja_membros m where m.grupo_id = g.id),
           'itens', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'nome', i.nome, 'categoria', i.categoria, 'quantidade', i.quantidade, 'unidade', i.unidade, 'entrega', i.entrega, 'entregue', i.entregue, 'todos', i.todos,
               'doacoes', (select coalesce(jsonb_agg(jsonb_build_object('chave', d.chave, 'nome', d.nome, 'quantidade', d.quantidade) order by lower(d.nome)), '[]'::jsonb)
                           from iemanja_doacoes d where d.item_id = i.id)) order by i.criado_em), '[]'::jsonb)
                     from iemanja_itens i where i.grupo_id = g.id)
         ) order by g.ordem), '[]'::jsonb) from iemanja_grupos g where g.evento_id = e.id)
     ) order by (e.encerrado_em is not null), e.encerrado_em desc nulls first, e.data desc), '[]'::jsonb)
     from iemanja_eventos e
   $$`],
];
