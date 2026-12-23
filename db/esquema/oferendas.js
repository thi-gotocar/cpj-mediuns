// Migrações: oferendas, itens, doações e sub-abas.
// Cada item é [N, comando]; N é a posição na lista MIGRACOES (db/esquema.js junta as áreas na ordem de N).

export default [
  // ================================================== v13: oferendas
  [58, `create table if not exists oferendas (
     id         uuid primary key default gen_random_uuid(),
     titulo     text not null check (length(btrim(titulo)) between 1 and 120),
     data       date not null,
     criado_em  timestamptz not null default now()
   )`],
  // v19: situação da oferenda. Só "publicado" aparece para a corrente.
  // As que já existiam ficam publicadas (já estavam visíveis); as novas começam "aguardando publicação".
  [59, `alter table oferendas add column if not exists status text`],
  [60, `update oferendas set status = 'publicado' where status is null`],
  [61, `alter table oferendas alter column status set default 'aguardando'`],
  [62, `alter table oferendas alter column status set not null`],
  [63, `alter table oferendas drop constraint if exists oferendas_status_check`],
  [64, `alter table oferendas add constraint oferendas_status_check check (status in ('rascunho', 'aguardando', 'publicado', 'encerrado'))`],
  // v20: responsável pela oferenda (uma pessoa da corrente)
  [65, `alter table oferendas add column if not exists responsavel_id uuid references pessoas (id) on delete set null`],
  // v21: depois de publicada, fica publicada (bloquear e desbloquear não tiram isso)
  [66, `alter table oferendas add column if not exists publicada boolean not null default false`],
  [67, `update oferendas set publicada = true where status = 'publicado' and not publicada`],
  // entrega vazia = no dia do evento
  [68, `create table if not exists oferenda_itens (
     id           uuid primary key default gen_random_uuid(),
     oferenda_id  uuid not null references oferendas (id) on delete cascade,
     nome         text not null check (length(btrim(nome)) between 1 and 80),
     quantidade   integer not null check (quantidade between 1 and 10000),
     entrega      date,
     entregue     boolean not null default false,
     criado_em    timestamptz not null default now()
   )`],
  [69, `create index if not exists oferenda_itens_oferenda on oferenda_itens (oferenda_id)`],
  [70, `create table if not exists oferenda_doacoes (
     item_id        uuid not null references oferenda_itens (id) on delete cascade,
     pessoa_chave   text not null check (length(pessoa_chave) between 3 and 120),
     pessoa_nome    text not null check (length(btrim(pessoa_nome)) between 1 and 80),
     quantidade     integer not null check (quantidade between 1 and 10000),
     atualizado_em  timestamptz not null default now(),
     primary key (item_id, pessoa_chave)
   )`],
  [71, `create or replace function oferenda_excluir(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     delete from oferendas where id = (p ->> 'id')::uuid;
     return oferendas_estado();
   end;
   $$`],
  [72, `create or replace function oferenda_item_excluir(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     delete from oferenda_itens where id = (p ->> 'id')::uuid;
     return oferendas_estado();
   end;
   $$`],
  [73, `create or replace function oferenda_item_entregue(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update oferenda_itens set entregue = (p ->> 'entregue')::boolean where id = (p ->> 'id')::uuid;
     if not found then raise exception 'Item não encontrado.'; end if;
     return oferendas_estado();
   end;
   $$`],
  [80, `insert into oferenda_doacoes (item_id, pessoa_chave, pessoa_nome, quantidade)
   select x.item_id, 'p:' || u.pessoa_id, x.pessoa_nome, x.quantidade
     from oferenda_doacoes x join usuarios u on x.pessoa_chave = 'u:' || u.id::text
    where u.pessoa_id is not null
   on conflict (item_id, pessoa_chave) do nothing`],
  [81, `delete from oferenda_doacoes x using usuarios u where x.pessoa_chave = 'u:' || u.id::text and u.pessoa_id is not null`],
  // ================================================== v19

  // ================================================== v24: oferenda com uma linha para cada médium
  // Cada médium (Médium, Extra e Passe) tem uma situação: pendente, entregue, pago, não pago ou não vai.
  [82, `alter table oferendas add column if not exists por_medium boolean not null default false`],
  [83, `create table if not exists oferenda_mediuns (
     oferenda_id    uuid not null references oferendas (id) on delete cascade,
     pessoa_id      uuid not null references pessoas (id) on delete cascade,
     status         text not null default 'pendente' check (status in ('pendente', 'entregue', 'pago', 'nao_pago', 'nao_vai')),
     atualizado_em  timestamptz not null default now(),
     primary key (oferenda_id, pessoa_id)
   )`],
  // v31: médium tirado da lista da oferenda (continua marcado para não voltar com "Incluir novos médiuns")
  [84, `alter table oferenda_mediuns add column if not exists excluido boolean not null default false`],
  [86, `create or replace function oferenda_medium_excluir(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update oferenda_mediuns set excluido = true, atualizado_em = now()
     where oferenda_id = (p ->> 'oferendaId')::uuid and pessoa_id = (p ->> 'pessoaId')::uuid;
     if not found then raise exception 'Médium não está nesta oferenda.'; end if;
     return oferendas_estado();
   end;
   $$`],
  // ================================================== v36: oferenda completa (100%) há mais de um dia: fecha as doações
  [109, `alter table oferendas add column if not exists completa_em timestamptz`],
  // Marca quando todos os itens ficaram completos (e desmarca se voltar a faltar),
  // mas depois de fechada (um dia completa) continua fechada.
  [110, `create or replace function oferenda_completa_trg()
   returns trigger language plpgsql as $$
   declare v_of uuid;
   begin
     if tg_table_name = 'oferenda_itens' then
       v_of := case when tg_op = 'DELETE' then old.oferenda_id else new.oferenda_id end;
     else
       select oferenda_id into v_of from oferenda_itens
       where id = case when tg_op = 'DELETE' then old.item_id else new.item_id end;
     end if;
     if v_of is not null then perform oferenda_conferir_completa(v_of); end if;
     return null;
   end;
   $$`],
  [111, `drop trigger if exists oferenda_doacoes_completa on oferenda_doacoes`],
  [112, `create trigger oferenda_doacoes_completa after insert or update or delete on oferenda_doacoes
   for each row execute function oferenda_completa_trg()`],
  [113, `drop trigger if exists oferenda_itens_completa on oferenda_itens`],
  [114, `create trigger oferenda_itens_completa after insert or update of quantidade or delete on oferenda_itens
   for each row execute function oferenda_completa_trg()`],
  // As que já estavam completas: conta desde a última doação.
  [115, `update oferendas o set completa_em = (select max(d.atualizado_em) from oferenda_doacoes d join oferenda_itens i on i.id = d.item_id where i.oferenda_id = o.id)
   where o.completa_em is null
     and exists (select 1 from oferenda_itens i where i.oferenda_id = o.id)
     and not exists (select 1 from oferenda_itens i where i.oferenda_id = o.id
                     and i.quantidade > coalesce((select sum(d.quantidade) from oferenda_doacoes d where d.item_id = i.id), 0))`],
  // ================================================== v39: oferenda por pessoa: pagamento (Pago/Não pago) e entrega (Pendente/Entregue) separados
  [120, `alter table oferenda_mediuns add column if not exists pagamento text not null default 'nao_pago' check (pagamento in ('pago', 'nao_pago'))`],
  [121, `alter table oferenda_mediuns add column if not exists entrega text not null default 'pendente' check (entrega in ('pendente', 'entregue'))`],
  [122, `alter table oferenda_mediuns drop constraint if exists oferenda_mediuns_status_check`],
  // Passa a situação antiga (um status só) para as duas conferências, uma vez ("Não vai" sai da lista).
  [123, `update oferenda_mediuns set
     pagamento = case when status = 'pago' then 'pago' else 'nao_pago' end,
     entrega   = case when status = 'entregue' then 'entregue' else 'pendente' end,
     excluido  = excluido or status = 'nao_vai',
     status    = 'v39'
   where status in ('pendente', 'entregue', 'pago', 'nao_pago', 'nao_vai')`],
  [124, `alter table oferenda_mediuns alter column status set default 'v39'`],
  [125, `create or replace function oferenda_medium_status(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update oferenda_mediuns set
       pagamento = case when p ? 'pagamento' then p ->> 'pagamento' else pagamento end,
       entrega   = case when p ? 'entrega' then p ->> 'entrega' else entrega end,
       atualizado_em = now()
     where oferenda_id = (p ->> 'oferendaId')::uuid and pessoa_id = (p ->> 'pessoaId')::uuid;
     if not found then raise exception 'Pessoa não está nesta oferenda.'; end if;
     return oferendas_estado();
   end;
   $$`],
  // ================================================== v43: a lista de pessoas leva o nome dos guias de atendimento (todos veem)

  // ================================================== v44: oferenda "uma linha por pessoa" com os grupos escolhidos
  // grupos: funções da corrente ('medium', 'extra', 'passe', 'cambone', 'senha', 'curimba') e/ou 'alunos'. Nulo = toda a corrente (as antigas).
  [135, `alter table oferendas add column if not exists grupos text[]`],
  [136, `create table if not exists oferenda_alunos (
     oferenda_id    uuid not null references oferendas (id) on delete cascade,
     aluno_id       uuid not null references alunos (id) on delete cascade,
     pagamento      text not null default 'nao_pago' check (pagamento in ('pago', 'nao_pago')),
     entrega        text not null default 'pendente' check (entrega in ('pendente', 'entregue')),
     excluido       boolean not null default false,
     atualizado_em  timestamptz not null default now(),
     primary key (oferenda_id, aluno_id)
   )`],
  [137, `create or replace function oferenda_aluno_status(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update oferenda_alunos set
       pagamento = case when p ? 'pagamento' then p ->> 'pagamento' else pagamento end,
       entrega   = case when p ? 'entrega' then p ->> 'entrega' else entrega end,
       atualizado_em = now()
     where oferenda_id = (p ->> 'oferendaId')::uuid and aluno_id = (p ->> 'alunoId')::uuid;
     if not found then raise exception 'Aluno não está nesta oferenda.'; end if;
     return oferendas_estado();
   end;
   $$`],
  [138, `create or replace function oferenda_aluno_excluir(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update oferenda_alunos set excluido = true, atualizado_em = now()
     where oferenda_id = (p ->> 'oferendaId')::uuid and aluno_id = (p ->> 'alunoId')::uuid;
     if not found then raise exception 'Aluno não está nesta oferenda.'; end if;
     return oferendas_estado();
   end;
   $$`],
  // ================================================== v48: "Incluir novos cadastrados" com a escolha dos grupos

  // ================================================== v49: oferenda por pessoa: acrescentar uma pessoa do cadastro (ou aluno) na lista
  [141, `create or replace function oferenda_pessoa_incluir(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_of uuid := (p ->> 'oferendaId')::uuid;
   begin
     if not exists (select 1 from oferendas where id = v_of and por_medium) then raise exception 'Oferenda não encontrada.'; end if;
     if p ? 'alunoId' then
       if not exists (select 1 from alunos where id = (p ->> 'alunoId')::uuid) then raise exception 'Aluno não encontrado.'; end if;
       insert into oferenda_alunos (oferenda_id, aluno_id) values (v_of, (p ->> 'alunoId')::uuid)
       on conflict (oferenda_id, aluno_id) do update set excluido = false, atualizado_em = now();
     else
       if not exists (select 1 from pessoas where id = (p ->> 'pessoaId')::uuid) then raise exception 'Pessoa não encontrada.'; end if;
       insert into oferenda_mediuns (oferenda_id, pessoa_id) values (v_of, (p ->> 'pessoaId')::uuid)
       on conflict (oferenda_id, pessoa_id) do update set excluido = false, atualizado_em = now();
     end if;
     return oferendas_estado();
   end;
   $$`],
  // ================================================== v62: oferenda por pessoa: alunos por turma
  [185, `create or replace function oferenda_mediuns_atualizar(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_id uuid := (p ->> 'id')::uuid;
     v_g text[];
   begin
     if p ? 'grupos' then
       update oferendas set por_medium = true, grupos = array(select jsonb_array_elements_text(p -> 'grupos')) where id = v_id;
     else
       update oferendas set por_medium = true where id = v_id;
     end if;
     if not found then raise exception 'Oferenda não encontrada.'; end if;
     select grupos into v_g from oferendas where id = v_id;
     if p ? 'grupos' then
       delete from oferenda_mediuns om using pessoas pe
       where om.oferenda_id = v_id and pe.id = om.pessoa_id and not (pe.funcao = any(v_g));
       delete from oferenda_alunos oa using alunos a
       where oa.oferenda_id = v_id and a.id = oa.aluno_id and not aluno_no_grupo(a.turma_id, v_g);
     end if;
     insert into oferenda_mediuns (oferenda_id, pessoa_id)
     select v_id, id from pessoas where saida is null and (v_g is null or funcao = any(v_g))
     on conflict do nothing;
     if v_g is not null then
       insert into oferenda_alunos (oferenda_id, aluno_id) select v_id, a.id from alunos a where a.saida is null and aluno_no_grupo(a.turma_id, v_g) on conflict do nothing;
     end if;
     return oferendas_estado();
   end;
   $$`],
  [186, `create or replace function oferenda_mediuns_incluir(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_id uuid := (p ->> 'id')::uuid;
     v_novos text[] := array(select jsonb_array_elements_text(p -> 'grupos'));
     v_g text[];
   begin
     select coalesce(grupos, array['medium', 'extra', 'passe', 'cambone', 'senha', 'curimba']) into v_g
       from oferendas where id = v_id and por_medium;
     if not found then raise exception 'Oferenda não encontrada.'; end if;
     update oferendas set grupos = v_g || array(select g from unnest(v_novos) g where not (g = any(v_g))) where id = v_id;
     insert into oferenda_mediuns (oferenda_id, pessoa_id)
     select v_id, id from pessoas where saida is null and funcao = any(v_novos)
     on conflict do nothing;
     insert into oferenda_alunos (oferenda_id, aluno_id)
     select v_id, a.id from alunos a where a.saida is null and aluno_no_grupo(a.turma_id, v_novos)
     on conflict do nothing;
     return oferendas_estado();
   end;
   $$`],
  // ================================================== v68: oferenda por pessoa "Exibir no resumo" (tabela do admin em Seus compromissos)
  [196, `alter table oferendas add column if not exists no_resumo boolean not null default false`],
  [197, `create or replace function oferenda_resumo(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update oferendas set no_resumo = (p ->> 'noResumo')::boolean where id = (p ->> 'id')::uuid and por_medium;
     if not found then raise exception 'Oferenda não encontrada.'; end if;
     return oferendas_estado();
   end;
   $$`],
  // Sub-abas de Oferendas. As encerradas até esta versão vão para Caboclos; as demais, para Gerais.
  [268, `create table if not exists oferenda_abas (
     id        uuid primary key default gen_random_uuid(),
     nome      text not null check (length(btrim(nome)) between 1 and 40),
     ordem     int not null,
     iemanja   boolean not null default false,
     criado_em timestamptz not null default now()
   )`],
  [269, `create unique index if not exists oferenda_abas_nome on oferenda_abas (lower(nome))`],
  [270, `alter table oferendas add column if not exists aba_id uuid references oferenda_abas (id)`],
  [271, `do $$
   declare v_gerais uuid; v_caboclos uuid;
   begin
     if not exists (select 1 from sistema where chave = 'v89_abas') then
       insert into oferenda_abas (nome, ordem) values ('Gerais', 1) returning id into v_gerais;
       insert into oferenda_abas (nome, ordem, iemanja) values ('Iemanjá', 2, true);
       if exists (select 1 from usuarios) then insert into oferenda_abas (nome, ordem) values ('Caboclos', 3) returning id into v_caboclos; end if;
       update oferendas set aba_id = case when status = 'encerrado' then v_caboclos else v_gerais end where aba_id is null;
       insert into sistema (chave, valor) values ('v89_abas', 'ok');
     end if;
   end;
   $$`],
  [272, `alter table oferendas alter column aba_id set not null`],
  // ================================================== v90: sub-aba de Oferendas com Visível para todos
  // As que já existem continuam visíveis; as criadas daqui em diante nascem ocultas.
  [275, `alter table oferenda_abas add column if not exists visivel boolean not null default true`],
  [276, `alter table oferenda_abas alter column visivel set default false`],
  [277, `create or replace function oferenda_aba_visivel(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update oferenda_abas set visivel = (p ->> 'visivel')::boolean where id = (p ->> 'id')::uuid and not iemanja;
     if not found then raise exception 'Sub-aba não encontrada.'; end if;
     return oferenda_abas_listar();
   end;
   $$`],
  // Oferenda encerrada guarda o nome de quem participou, do responsável e de quem doou: { "p:<id>" | "a:<id>" |
  // chave da doação | "responsavel": nome }. Pagamento, entrega e itens continuam na oferenda (podem ser acertados depois).
  [315, `alter table oferendas add column if not exists retrato jsonb`],
  [316, `create or replace function oferenda_retrato(p_id uuid)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_object_agg(x.k, x.n), '{}'::jsonb) from (
       select 'p:' || pe.id::text as k, pe.nome as n
       from oferenda_mediuns om join pessoas pe on pe.id = om.pessoa_id where om.oferenda_id = p_id
       union
       select 'a:' || al.id::text, al.nome
       from oferenda_alunos oa join alunos al on al.id = oa.aluno_id where oa.oferenda_id = p_id
       union
       select 'p:' || pe.id::text, pe.nome
       from oferendas o join pessoas pe on pe.id = o.responsavel_id where o.id = p_id
       union
       -- também sem o id: apagar o responsável zera responsavel_id (on delete set null)
       select 'responsavel', pe.nome
       from oferendas o join pessoas pe on pe.id = o.responsavel_id where o.id = p_id
       union
       select d.pessoa_chave, coalesce(u.nome, pe.nome, al.nome, d.pessoa_nome)
       from oferenda_doacoes d join oferenda_itens i on i.id = d.item_id
       left join usuarios u on d.pessoa_chave = 'u:' || u.id::text
       left join pessoas pe on d.pessoa_chave = 'p:' || pe.id::text
       left join alunos al on d.pessoa_chave = 'a:' || al.id::text
       where i.oferenda_id = p_id
     ) x where x.n is not null
   $$`],
  [317, `update oferendas set retrato = oferenda_retrato(id) where status = 'encerrado' and retrato is null`],
  // Encerrar tira o retrato (já encerrada, mantém o que tinha); sair de encerrado apaga. Encerrar também libera
  // quem só faltava nela para ser apagado (apagar_excluidos).
  [324, `create or replace function oferenda_status(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update oferendas set status = p ->> 'status', publicada = publicada or (p ->> 'status') = 'publicado',
       retrato = case when (p ->> 'status') = 'encerrado'
                      then coalesce(case when status = 'encerrado' then retrato end, oferenda_retrato(id)) end
      where id = (p ->> 'id')::uuid;
     if not found then raise exception 'Oferenda não encontrada.'; end if;
     if (p ->> 'status') = 'encerrado' then perform apagar_excluidos(); end if;
     return oferendas_estado();
   end;
   $$`],
  // ================================================== v100: Detalhes de cada sub-aba de Oferendas (texto do admin para o pessoal)
  [329, `alter table oferenda_abas add column if not exists detalhes text not null default ''`],
  [330, `create or replace function oferenda_aba_detalhes(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update oferenda_abas set detalhes = coalesce(p ->> 'detalhes', '') where id = (p ->> 'id')::uuid and not iemanja;
     if not found then raise exception 'Sub-aba não encontrada.'; end if;
     return oferenda_abas_listar();
   end;
   $$`],
  // ================================================== v104: unidade do item das oferendas e da Iemanjá (vazio = sem unidade, como antes)
  [345, `alter table oferenda_itens add column if not exists unidade text not null default ''`],
  // ================================================== v105: quantidade quebrada (kg e litro: 1,5 kg) e troca de pessoas entre grupos da Iemanjá
  // A quantidade do item e da doação passa a aceitar até 2 casas; a API só deixa fração nas unidades kg e litro.
  // O gatilho "update of quantidade" impede trocar o tipo da coluna: sai antes e volta depois.
  [347, `drop trigger if exists oferenda_itens_completa on oferenda_itens`],
  [348, `alter table oferenda_itens drop constraint if exists oferenda_itens_quantidade_check`],
  [349, `alter table oferenda_itens alter column quantidade type numeric(10, 2)`],
  [350, `alter table oferenda_itens add constraint oferenda_itens_quantidade_check check (quantidade > 0 and quantidade <= 10000)`],
  [351, `alter table oferenda_doacoes drop constraint if exists oferenda_doacoes_quantidade_check`],
  [352, `alter table oferenda_doacoes alter column quantidade type numeric(10, 2)`],
  [353, `alter table oferenda_doacoes add constraint oferenda_doacoes_quantidade_check check (quantidade > 0 and quantidade <= 10000)`],
  [360, `create trigger oferenda_itens_completa after insert or update of quantidade or delete on oferenda_itens
   for each row execute function oferenda_completa_trg()`],
  // ================================================== v155: item "de todos" na oferenda por pessoa e o grupo Oferenda
  // 1) Na oferenda com uma linha por pessoa, o admin pode dar um item a Todos: cada pessoa da lista fica responsável por
  //    ele (sem quantidade por pessoa; o item é compartilhado). O item de todos conta como completo e não recebe doação.
  [564, `alter table oferenda_itens add column if not exists todos boolean not null default false`],
  [565, `create or replace function oferenda_conferir_completa(v_of uuid)
   returns void language plpgsql as $$
   declare v_completa boolean;
   begin
     select exists (select 1 from oferenda_itens i where i.oferenda_id = v_of)
        and not exists (select 1 from oferenda_itens i where i.oferenda_id = v_of and not i.todos
                        and i.quantidade > coalesce((select sum(d.quantidade) from oferenda_doacoes d where d.item_id = i.id), 0))
       into v_completa;
     update oferendas set completa_em = case
         when completa_em is not null and completa_em <= now() - interval '1 day' then completa_em
         when v_completa then coalesce(completa_em, now())
         else null end
     where id = v_of;
   end;
   $$`],
  [566, `drop trigger if exists oferenda_itens_completa on oferenda_itens`],
  [567, `create trigger oferenda_itens_completa after insert or update of quantidade, todos or delete on oferenda_itens
   for each row execute function oferenda_completa_trg()`],
  // p = { id, todos }. Todos apaga as doações do item (ele passa a ser de cada pessoa da lista).
  [568, `create or replace function oferenda_item_todos(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_todos boolean := coalesce((p ->> 'todos')::boolean, false);
   begin
     if v_todos and not exists (select 1 from oferenda_itens i join oferendas o on o.id = i.oferenda_id
                                 where i.id = (p ->> 'id')::uuid and o.por_medium) then
       raise exception 'Todos só vale na oferenda com uma linha por pessoa.';
     end if;
     if v_todos then delete from oferenda_doacoes where item_id = (p ->> 'id')::uuid; end if;
     update oferenda_itens set todos = v_todos where id = (p ->> 'id')::uuid;
     if not found then raise exception 'Item não encontrado.'; end if;
     return oferendas_estado();
   end;
   $$`],
  // Item de todos não recebe doação (nem pelo admin): para escolher uma pessoa, tire o Todos antes.
  [569, `create or replace function oferenda_doar(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_item uuid := (p ->> 'itemId')::uuid;
     v_chave text := p ->> 'chave';
     v_qtd numeric := (p ->> 'quantidade')::numeric;
     v_total numeric; v_entregue boolean; v_outros numeric; v_todos boolean;
     v_completa timestamptz; v_resp uuid;
   begin
     select quantidade, entregue, todos into v_total, v_entregue, v_todos from oferenda_itens where id = v_item for update;
     if not found then raise exception 'Item não encontrado.'; end if;
     if v_todos and v_qtd > 0 then raise exception 'Este item é de todos da lista.'; end if;
     if not coalesce((p ->> 'forcar')::boolean, false)
        and (select o.status from oferendas o join oferenda_itens i on i.oferenda_id = o.id where i.id = v_item) <> 'publicado' then
       raise exception 'Esta oferenda não está aberta para doações.';
     end if;
     if v_entregue and not coalesce((p ->> 'forcar')::boolean, false) then raise exception 'Este item já foi entregue.'; end if;
     if not coalesce((p ->> 'forcar')::boolean, false) then
       select o.completa_em, o.responsavel_id into v_completa, v_resp
       from oferendas o join oferenda_itens i on i.oferenda_id = o.id where i.id = v_item;
       if v_completa is not null and v_completa <= now() - interval '1 day' and v_chave is distinct from 'p:' || v_resp::text then
         raise exception 'Esta oferenda está completa há mais de um dia: as doações estão fechadas. Só o responsável%pode alterar.',
           coalesce(' (' || (select nome from pessoas where id = v_resp) || ') ', ' ');
       end if;
     end if;
     select coalesce(sum(quantidade), 0) into v_outros from oferenda_doacoes where item_id = v_item and pessoa_chave <> v_chave;
     if v_qtd > 0 and v_outros + v_qtd > v_total then
       if v_total - v_outros <= 0 then raise exception 'Este item já está completo.'; end if;
       raise exception 'Só faltam % deste item.', v_total - v_outros;
     end if;
     if v_qtd > 0 then
       insert into oferenda_doacoes (item_id, pessoa_chave, pessoa_nome, quantidade)
       values (v_item, v_chave, btrim(p ->> 'nome'), v_qtd)
       on conflict (item_id, pessoa_chave) do update set quantidade = excluded.quantidade, pessoa_nome = excluded.pessoa_nome, atualizado_em = now();
     else
       delete from oferenda_doacoes where item_id = v_item and pessoa_chave = v_chave;
     end if;
     return oferendas_estado();
   end;
   $$`],
  // 2) Grupo Oferenda: quem se cadastrou pelo login e o admin pôs no grupo Oferenda (turma escondida, como Consulentes).
  //    Vê só a Geral e a aba Oferendas, não escolhe nada; o admin o põe nas oferendas. Fica fora das listas de alunos,
  //    dos grupos "Alunos"/"Alunos sem turma" das oferendas, da Iemanjá e do Amaci.
  [570, `create or replace function turma_oferenda()
   returns uuid language plpgsql as $$
   declare v uuid;
   begin
     select t.id into v from sistema s join turmas_alunos t on t.id::text = s.valor where s.chave = 'turma_oferenda';
     if v is null then
       select id into v from turmas_alunos where lower(btrim(nome)) = 'grupo oferenda';
       if v is null then insert into turmas_alunos (nome) values ('Grupo Oferenda') returning id into v; end if;
       insert into sistema (chave, valor) values ('turma_oferenda', v::text)
       on conflict (chave) do update set valor = excluded.valor;
     end if;
     return v;
   end;
   $$`],
  [571, `select turma_oferenda()`],
  [572, `create or replace function turma_oferenda_id()
   returns uuid language sql stable as $$
     select t.id from sistema s join turmas_alunos t on t.id::text = s.valor where s.chave = 'turma_oferenda'
   $$`],
  // ================================================== v156: responsável Todos no cadastro e na edição do item
  // p.todos (opcional, só na oferenda com uma linha por pessoa): true deixa o item de todos da lista (as doações saem),
  // false volta à escolha por pessoa; sem p.todos, o item fica como está. Tudo numa ida só ao banco.
  [577, `create or replace function oferenda_item_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_doado numeric;
     v_id uuid := nullif(p ->> 'id', '')::uuid;
     v_todos boolean := (p ->> 'todos')::boolean;
   begin
     if v_todos and not exists (select 1 from oferendas o
                                 where o.por_medium and o.id = coalesce(nullif(p ->> 'oferendaId', '')::uuid,
                                                                       (select oferenda_id from oferenda_itens where id = v_id))) then
       raise exception 'Todos só vale na oferenda com uma linha por pessoa.';
     end if;
     if v_id is null then
       insert into oferenda_itens (oferenda_id, nome, quantidade, unidade, entrega, todos)
       values ((p ->> 'oferendaId')::uuid, btrim(p ->> 'nome'), (p ->> 'quantidade')::numeric, coalesce(p ->> 'unidade', ''),
               nullif(p ->> 'entrega', '')::date, coalesce(v_todos, false));
     else
       if v_todos then delete from oferenda_doacoes where item_id = v_id; end if;
       select coalesce(sum(quantidade), 0) into v_doado from oferenda_doacoes where item_id = v_id;
       if (p ->> 'quantidade')::numeric < v_doado then
         raise exception 'Já foram prometidos % deste item; a quantidade não pode ser menor.', v_doado;
       end if;
       update oferenda_itens set nome = btrim(p ->> 'nome'), quantidade = (p ->> 'quantidade')::numeric,
              unidade = coalesce(p ->> 'unidade', ''), entrega = nullif(p ->> 'entrega', '')::date,
              todos = coalesce(v_todos, todos)
       where id = v_id;
       if not found then raise exception 'Item não encontrado.'; end if;
     end if;
     return oferendas_estado();
   end;
   $$`],
  // Sub-aba da oferenda de um item: o doar de quem não administra confere se ela está visível sem ler todas as oferendas.
  [594, `create or replace function oferenda_item_aba(p jsonb)
   returns jsonb language sql stable as $$
     select to_jsonb(o.aba_id) from oferenda_itens i join oferendas o on o.id = i.oferenda_id where i.id = (p ->> 'itemId')::uuid;
   $$`],
  // Oferendas: quem entra na corrente (ou numa turma) entrava nas listas por pessoa a cada leitura da aba
  // (oferendas_sincronizar gravava em toda leitura). Agora entra quando o cadastro muda: gatilhos em pessoas, alunos
  // e oferendas chamam a mesma inclusão (só acrescenta; quem o admin tirou da lista continua fora).
  [599, `create or replace function oferendas_incluir_novos()
   returns void language plpgsql as $$
   declare
     v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
     v_ocultas uuid[] := array_remove(array[turma_consulentes_id(), turma_oferenda_id()], null);
   begin
     insert into oferenda_mediuns (oferenda_id, pessoa_id)
     select o.id, pe.id from oferendas o join pessoas pe on pe.funcao = any(o.grupos) and pe.saida is null
     where o.por_medium and o.status <> 'encerrado' and o.data >= v_hoje
     on conflict do nothing;
     insert into oferenda_alunos (oferenda_id, aluno_id)
     select o.id, a.id from oferendas o join alunos a on a.saida is null
       and ((a.turma_id is not null and ('turma:' || a.turma_id::text) = any(o.grupos))
            or ((a.turma_id is null or a.turma_id <> all(v_ocultas))
                and ('alunos' = any(o.grupos) or (a.turma_id is null and 'alunos:sem' = any(o.grupos)))))
     where o.por_medium and o.status <> 'encerrado' and o.data >= v_hoje
     on conflict do nothing;
   end;
   $$`],
  [600, `create or replace function oferendas_incluir_novos_gatilho()
   returns trigger language plpgsql as $$
   begin
     perform oferendas_incluir_novos();
     return null;
   end;
   $$`],
  [605, `drop trigger if exists oferendas_incluir_oferendas on oferendas`],
  [606, `create trigger oferendas_incluir_oferendas after insert or update of grupos, status, por_medium, data on oferendas
   for each statement execute function oferendas_incluir_novos_gatilho()`],
  [607, `select oferendas_incluir_novos()`],
  [608, `create or replace function oferendas_sincronizar(p jsonb default '{}'::jsonb)
   returns jsonb language plpgsql as $$
   begin
     perform oferendas_incluir_novos();
     return oferendas_estado(p);
   end;
   $$`],
  // Igual à anterior, sem as oferendas encerradas de antes de hoje (a aba mostra em "Oferendas anteriores", que o admin
  // abre); { anteriores: true } traz todas. As gravações devolvem oferendas_estado() sem elas.
  [609, `create or replace function oferendas_estado(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(jsonb_build_object(
       'id', o.id, 'titulo', o.titulo, 'data', o.data, 'status', o.status, 'publicada', o.publicada, 'abaId', o.aba_id,
       'responsavelId', o.responsavel_id,
       'responsavel', case when o.responsavel_id is null then o.retrato ->> 'responsavel'
                           else coalesce(o.retrato ->> ('p:' || o.responsavel_id::text), (select nome from pessoas where id = o.responsavel_id)) end,
       'porMedium', o.por_medium, 'noResumo', o.no_resumo,
       'completaEm', o.completa_em, 'fechada', o.completa_em is not null and o.completa_em <= now() - interval '1 day',
       'grupos', to_jsonb(o.grupos),
       'mediuns', coalesce((select jsonb_agg(x.j order by lower(x.nome)) from (
           select n.nome, jsonb_build_object('pessoaId', om.pessoa_id::text, 'nome', n.nome, 'pagamento', om.pagamento, 'entrega', om.entrega) as j
           from oferenda_mediuns om left join pessoas pe on pe.id = om.pessoa_id
           cross join lateral (select coalesce(o.retrato ->> ('p:' || om.pessoa_id::text), pe.nome) as nome) n
           where om.oferenda_id = o.id and not om.excluido and n.nome is not null
           union all
           select n.nome, jsonb_build_object('pessoaId', 'a:' || oa.aluno_id::text, 'nome', n.nome, 'pagamento', oa.pagamento, 'entrega', oa.entrega, 'aluno', true)
           from oferenda_alunos oa left join alunos al on al.id = oa.aluno_id
           cross join lateral (select coalesce(o.retrato ->> ('a:' || oa.aluno_id::text), al.nome) as nome) n
           where oa.oferenda_id = o.id and not oa.excluido and n.nome is not null) x), '[]'::jsonb),
       'itens', coalesce((select jsonb_agg(jsonb_build_object(
           'id', i.id, 'nome', i.nome, 'quantidade', i.quantidade, 'unidade', i.unidade, 'entrega', i.entrega, 'entregue', i.entregue, 'todos', i.todos,
           'doacoes', coalesce((select jsonb_agg(jsonb_build_object('chave', d.pessoa_chave,
                                                                    'nome', coalesce(o.retrato ->> d.pessoa_chave, u.nome, pe.nome, al.nome, d.pessoa_nome),
                                                                    'quantidade', d.quantidade) order by d.atualizado_em)
                                from oferenda_doacoes d
                                left join usuarios u on u.id = case when d.pessoa_chave ~ '^u:[0-9a-f-]{36}$' then substr(d.pessoa_chave, 3)::uuid end
                                left join pessoas pe on pe.id = case when d.pessoa_chave ~ '^p:[0-9a-f-]{36}$' then substr(d.pessoa_chave, 3)::uuid end
                                left join alunos al on al.id = case when d.pessoa_chave ~ '^a:[0-9a-f-]{36}$' then substr(d.pessoa_chave, 3)::uuid end
                                where d.item_id = i.id), '[]'::jsonb)
         ) order by i.criado_em) from oferenda_itens i where i.oferenda_id = o.id), '[]'::jsonb)
     ) order by o.data, o.criado_em), '[]'::jsonb) from oferendas o
     where coalesce((p ->> 'anteriores')::boolean, false) or o.status <> 'encerrado'
        or o.data >= (now() at time zone 'America/Sao_Paulo')::date;
   $$`],
  // Quantas encerradas de antes de hoje ficaram fora, por sub-aba ({ abaId: n }): o número de "Oferendas anteriores"
  // antes de o admin abrir.
  [610, `create or replace function oferendas_anteriores_total(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_object_agg(x.aba, x.n), '{}'::jsonb) from (
       select coalesce(o.aba_id::text, '') as aba, count(*) as n from oferendas o
       where o.status = 'encerrado' and o.data < (now() at time zone 'America/Sao_Paulo')::date
       group by 1) x;
   $$`],
  // ---------- v185: sub-aba Eventos (listas de convidados) na aba Oferendas, que passa a se chamar Eventos ----------
  // Sub-aba fixa como a Iemanjá (marcada em oferenda_abas.convites), nasce oculta. Cada evento tem nome, data e a lista
  // de pessoas: do cadastro (chave p:/a:, com a lista de onde veio) ou de fora (chave n:, lista "Convidados").
  [697, `alter table oferenda_abas add column if not exists convites boolean not null default false`],
  [698, `do $$
   begin
     if not exists (select 1 from sistema where chave = 'v185_convites') then
       insert into oferenda_abas (nome, ordem, visivel, convites)
       select case when exists (select 1 from oferenda_abas where lower(nome) = 'eventos') then 'Convidados' else 'Eventos' end,
              coalesce(max(ordem), 0) + 1, false, true from oferenda_abas;
       insert into sistema (chave, valor) values ('v185_convites', 'ok');
     end if;
   end $$`],
  [950, `create index if not exists oferendas_aba_idx on oferendas (aba_id) where aba_id is not null`],
  // ================================================== v253: sub-aba nova no modelo da Iemanjá (modelo)
  // Os eventos dela ficam em iemanja_eventos (aba_id), com o próprio Visível para todos: aqui, visivel diz se há algum visível.
  [1049, `alter table oferenda_abas add column if not exists modelo boolean not null default false`],
  [1050, `create or replace function oferenda_abas_listar(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'nome', a.nome, 'iemanja', a.iemanja, 'convites', a.convites, 'modelo', a.modelo,
       'visivel', case when a.modelo then exists (select 1 from iemanja_eventos e where e.aba_id = a.id and e.visivel) else a.visivel end,
       'detalhes', a.detalhes) order by a.ordem), '[]'::jsonb) from oferenda_abas a
   $$`],
  // p = { id?, nome, data } — sem id, cria no modelo da Iemanjá, com o primeiro evento (oculto) na data.
  [1051, `create or replace function oferenda_aba_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_id uuid;
   begin
     if nullif(p ->> 'id', '') is null then
       insert into oferenda_abas (nome, ordem, modelo) select btrim(p ->> 'nome'), coalesce(max(ordem), 0) + 1, true from oferenda_abas returning id into v_id;
       perform iemanja_evento_novo(jsonb_build_object('data', p ->> 'data', 'nome', p ->> 'nome', 'abaId', v_id));
     else
       update oferenda_abas set nome = btrim(p ->> 'nome') where id = (p ->> 'id')::uuid;
       if not found then raise exception 'Sub-aba não encontrada.'; end if;
     end if;
     return oferenda_abas_listar();
   exception when unique_violation then
     raise exception 'Já existe uma sub-aba com esse nome.';
   end;
   $$`],
  // ================================================== v254: a última sub-aba de lista também pode sair (se vazia)
  // A sub-aba Eventos é fixa; a Iemanjá e as do modelo só saem vazias (sem pessoas, itens, transportes nem histórico).
  // Os eventos da Iemanjá têm aba_id nulo: saem aqui; os do modelo, em cascata.
  [1053, `create or replace function oferenda_aba_excluir(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_id uuid := (p ->> 'id')::uuid; v_modelo boolean; v_iemanja boolean;
   begin
     if exists (select 1 from oferendas where aba_id = v_id) then
       raise exception 'Mova ou exclua as oferendas desta sub-aba antes.';
     end if;
     if exists (select 1 from oferenda_abas where id = v_id and convites) then
       raise exception 'A sub-aba Eventos é fixa: não pode ser excluída.';
     end if;
     select modelo, iemanja into v_modelo, v_iemanja from oferenda_abas where id = v_id;
     if v_modelo or v_iemanja then
       if exists (select 1 from iemanja_eventos e where (e.aba_id = v_id or (v_iemanja and e.aba_id is null)) and (e.encerrado_em is not null
            or exists (select 1 from iemanja_transportes t where t.evento_id = e.id)
            or exists (select 1 from iemanja_grupos g where g.evento_id = e.id
                 and (exists (select 1 from iemanja_membros m where m.grupo_id = g.id) or exists (select 1 from iemanja_itens i where i.grupo_id = g.id))))) then
         raise exception 'Esta sub-aba já tem pessoas, itens, transportes ou histórico. Desligue Visível para todos para escondê-la.';
       end if;
       if v_iemanja then delete from iemanja_eventos where aba_id is null; end if;
     end if;
     delete from oferenda_abas where id = v_id and not convites;
     if not found then raise exception 'Sub-aba não encontrada.'; end if;
     return oferenda_abas_listar();
   end;
   $$`],
  // Sem escolha, vai para a primeira sub-aba de lista (pode não haver nenhuma); ao editar, sem escolha, fica onde está.
  [1054, `create or replace function oferenda_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_id uuid; v_aba uuid := nullif(p ->> 'abaId', '')::uuid;
   begin
     if nullif(p ->> 'id', '') is null then
       v_aba := coalesce(v_aba, (select id from oferenda_abas where not iemanja and not convites and not modelo order by ordem limit 1));
       if v_aba is null then raise exception 'Não há sub-aba de lista para receber a oferenda.'; end if;
       insert into oferendas (titulo, data, responsavel_id, por_medium, aba_id)
       values (btrim(p ->> 'titulo'), (p ->> 'data')::date, nullif(p ->> 'responsavelId', '')::uuid,
               coalesce((p ->> 'porMedium')::boolean, false),
               v_aba)
       returning id into v_id;
       if coalesce((p ->> 'porMedium')::boolean, false) then
         insert into oferenda_mediuns (oferenda_id, pessoa_id)
         select v_id, id from pessoas where saida is null;
       end if;
     else
       update oferendas set titulo = btrim(p ->> 'titulo'), data = (p ->> 'data')::date,
              responsavel_id = case when p ? 'responsavelId' then nullif(p ->> 'responsavelId', '')::uuid else responsavel_id end,
              aba_id = coalesce(v_aba, aba_id)
       where id = (p ->> 'id')::uuid;
       if not found then raise exception 'Oferenda não encontrada.'; end if;
     end if;
     return oferendas_estado();
   end;
   $$`],
];
