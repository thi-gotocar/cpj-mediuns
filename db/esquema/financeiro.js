// Migrações: ASAAS, atrasos, convite do grupo, Transparência.
// Cada item é [N, comando]; N é a posição na lista MIGRACOES (db/esquema.js junta as áreas na ordem de N).

export default [
  [379, `create or replace function asaas_ativo(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select to_jsonb(coalesce((select valor = 'true' from sistema where chave = 'asaas_ativo'), false))
   $$`],
  [380, `create or replace function asaas_ativar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into sistema (chave, valor) values ('asaas_ativo', case when (p ->> 'ativo')::boolean then 'true' else 'false' end)
     on conflict (chave) do update set valor = excluded.valor;
     return asaas_ativo();
   end;
   $$`],
  // Cliente do ASAAS de cada pessoa (chave como em guias_linhas). O CPF fica só no ASAAS.
  [381, `create table if not exists asaas_clientes (
     chave       text primary key,
     cliente_id  text not null,
     criado_em   timestamptz not null default now()
   )`],
  // Uma cobrança Pix cobre linhas de um pedido de uma pessoa. 'criando' = linhas reservadas enquanto o ASAAS responde.
  [382, `create table if not exists asaas_cobrancas (
     id          uuid primary key default gen_random_uuid(),
     chave       text not null,
     nome        text not null,
     pedido      int not null,
     valor       numeric(10, 2) not null check (valor > 0),
     status      text not null default 'criando' check (status in ('criando', 'pendente', 'paga', 'vencida', 'cancelada', 'estornada')),
     asaas_id    text unique,
     link        text,
     pix_payload text,
     pix_imagem  text,
     vencimento  date,
     criado_em   timestamptz not null default now(),
     pago_em     timestamptz
   )`],
  [383, `create index if not exists asaas_cobrancas_chave on asaas_cobrancas (chave, criado_em desc)`],
  // Eventos recebidos do ASAAS, como vieram; o id do evento é a chave (o ASAAS reenvia até receber 200).
  [386, `create table if not exists asaas_eventos (
     id           text primary key,
     evento       text not null,
     dados        jsonb not null,
     recebido_em  timestamptz not null default now()
   )`],
  [387, `alter table asaas_eventos add column if not exists cobranca_id uuid`],
  [388, `alter table asaas_eventos add column if not exists resultado text`],
  [389, `create index if not exists asaas_eventos_recebido on asaas_eventos (recebido_em desc)`],
  // O ASAAS recusou: apaga a reserva (as linhas voltam a ficar livres pelo on delete set null).
  [391, `create or replace function asaas_cobranca_desfazer(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     delete from asaas_cobrancas where id = (p ->> 'id')::uuid and status = 'criando';
     return jsonb_build_object('ok', true);
   end;
   $$`],
  // ================================================== v114: pagamentos em atraso da conta B do ASAAS (aba Geral)
  // Última leitura das cobranças vencidas da conta B (api/_lib/atrasos.js), trocada inteira a cada leitura.
  // pessoa_id vem do CPF do Perfil (null = cliente do ASAAS que não bate com ninguém da corrente).
  [398, `create table if not exists asaas2_atrasos (
     id          text primary key,
     pessoa_id   uuid references pessoas(id) on delete set null,
     nome        text not null default '',
     telefone    text not null default '',
     valor       numeric(10, 2) not null default 0,
     vencimento  date,
     descricao   text not null default '',
     link        text not null default ''
   )`],
  // ================================================== v115: funções dos atrasos sem número no nome
  // db.rpc só aceita nomes com letras e _: as da v114 (asaas2_atrasos_*) nunca podiam ser chamadas; agora são atrasos_*.
  [400, `drop function if exists asaas2_atrasos_salvar(jsonb)`],
  [401, `drop function if exists asaas2_atrasos_ler(jsonb)`],
  // Aba ASAAS: o grupo de cada cobrança (pelas linhas) e, no retorno do webhook, o que foi comprado
  // (itens da cobrança) e a descrição que o ASAAS mandou, para saber do que se trata.

  // ================================================== v120: pagamentos atrasados também da conta A (Compras)
  // O mesmo bloco lê as vencidas das duas contas. Na conta A, a cobrança feita pelo app (referência = id da cobrança)
  // só conta enquanto ainda tem item por pagar ligado a ela: link vencido que a pessoa já trocou por outro, ou de
  // item cancelado ou pago, continua OVERDUE no ASAAS mas não é dívida.
  [425, `alter table asaas2_atrasos add column if not exists conta text not null default 'B'`],
  [426, `alter table asaas2_atrasos add column if not exists referencia text not null default ''`],
  [427, `alter table asaas2_atrasos drop constraint if exists asaas2_atrasos_pkey`],
  [428, `do $$ begin
     if not exists (select 1 from pg_constraint where conname = 'asaas2_atrasos_conta_id') then
       alter table asaas2_atrasos add constraint asaas2_atrasos_conta_id primary key (conta, id);
     end if;
   end $$`],
  // p = { chave } — o Pix da pessoa: se está ligado, o cliente no ASAAS e as cobranças.
  [431, `create or replace function asaas_pessoa(p jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object('ativo', asaas_ativo(), 'minhas', asaas_minhas(p))
   $$`],
  [434, `alter table asaas2_atrasos add column if not exists cpf_hash text not null default ''`],
  [435, `alter table asaas2_atrasos add column if not exists aluno_id uuid references alunos (id) on delete set null`],
  // Valores de um mês: débitos e créditos digitados (linhas { nome, valor }, uma por campo) e o aporte da Mãe Vê.
  // Mês sem linha herda o último mês anterior que tem.
  [463, `create table if not exists transparencia_meses (
     mes            text primary key check (mes ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
     debitos        jsonb not null default '[]'::jsonb,
     creditos       jsonb not null default '[]'::jsonb,
     aporte         numeric(12, 2) not null default 0,
     atualizado_em  timestamptz not null default now(),
     por            text not null default ''
   )`],
  // Leitura da conta B do ASAAS por mês (mensalidades e doações), guardada para não chamar o ASAAS a cada abertura.
  [464, `create table if not exists transparencia_asaas (
     mes            text primary key check (mes ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
     dados          jsonb not null,
     atualizado_em  timestamptz not null default now()
   )`],
  [465, `create or replace function transparencia_publicada(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select to_jsonb(coalesce((select (valor::jsonb ->> 'publicada')::boolean from sistema where chave = 'transparencia'), false))
   $$`],
  // p = { config }: troca a configuração inteira (o backend já conferiu os campos).
  [466, `create or replace function transparencia_config_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update sistema set valor = (p -> 'config')::text where chave = 'transparencia';
     return transparencia_estado();
   end;
   $$`],
  [467, `create or replace function transparencia_mes_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into transparencia_meses (mes, debitos, creditos, aporte, atualizado_em, por)
     values (p ->> 'mes', coalesce(p -> 'debitos', '[]'::jsonb), coalesce(p -> 'creditos', '[]'::jsonb), coalesce((p ->> 'aporte')::numeric, 0),
             now(), coalesce(p ->> 'por', ''))
     on conflict (mes) do update set debitos = excluded.debitos, creditos = excluded.creditos, aporte = excluded.aporte,
             atualizado_em = now(), por = excluded.por;
     return transparencia_estado();
   end;
   $$`],
  [468, `create or replace function transparencia_asaas_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into transparencia_asaas (mes, dados, atualizado_em) values (p ->> 'mes', p -> 'dados', now())
     on conflict (mes) do update set dados = excluded.dados, atualizado_em = now();
     return jsonb_build_object('ok', true);
   end;
   $$`],
  [471, `update transparencia_meses set debitos = replace(replace(debitos::text, '"Luz (média)"', '"Luz"'), '"Água (média)"', '"Água"')::jsonb
   where debitos::text like '%"Luz (média)"%' or debitos::text like '%"Água (média)"%'`],
  // Campo renomeado pelo root (na edição da própria tela): o nome novo vai para os valores de todos os meses lançados.
  // p = { tipo: 'debitos' | 'creditos', de, para }.
  [472, `create or replace function transparencia_renomear(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if p ->> 'tipo' = 'debitos' then
       update transparencia_meses set debitos = (
         select coalesce(jsonb_agg(case when e ->> 'nome' = p ->> 'de' then jsonb_set(e, '{nome}', to_jsonb(p ->> 'para')) else e end), '[]'::jsonb)
           from jsonb_array_elements(debitos) e)
       where debitos @> jsonb_build_array(jsonb_build_object('nome', p ->> 'de'));
     elsif p ->> 'tipo' = 'creditos' then
       update transparencia_meses set creditos = (
         select coalesce(jsonb_agg(case when e ->> 'nome' = p ->> 'de' then jsonb_set(e, '{nome}', to_jsonb(p ->> 'para')) else e end), '[]'::jsonb)
           from jsonb_array_elements(creditos) e)
       where creditos @> jsonb_build_array(jsonb_build_object('nome', p ->> 'de'));
     end if;
     return jsonb_build_object('ok', true);
   end;
   $$`],
  // ================================================== v138: Pgto atrasado com a turma do aluno
  // O bloco CPJ - Pgto atrasado (aba Geral) filtra por grupo: Corrente, cada turma de alunos, aluno sem turma e sem ligação.
  [504, `create or replace function atrasos_ler(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object(
       'atualizadoEm', (select to_char(valor::timestamptz at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') from sistema where chave = 'asaas2_atualizado'),
       'itens', coalesce((select jsonb_agg(jsonb_build_object(
           'id', a.id, 'conta', a.conta, 'pessoaId', a.pessoa_id, 'alunoId', al.id, 'ligado', pe.id is not null or al.id is not null,
           'turmaId', al.turma_id, 'turmaNome', t.nome,
           'nome', coalesce(pe.nome, al.nome, a.nome),
           'telefone', coalesce(nullif(pe.perfil -> 'info' ->> 'celular', ''), nullif(al.perfil -> 'info' ->> 'celular', ''), a.telefone),
           'valor', a.valor::float8, 'vencimento', a.vencimento, 'descricao', a.descricao, 'link', a.link)
           order by a.vencimento nulls last, lower(coalesce(pe.nome, al.nome, a.nome)))
         from atrasos_validos() a
         left join pessoas pe on pe.id = a.pessoa_id and pe.saida is null
         left join alunos al on al.id = a.aluno_id and al.saida is null and pe.id is null
         left join turmas_alunos t on t.id = al.turma_id), '[]'::jsonb))
   $$`],
  // Leitura do ASAAS mais leve: os dados dos clientes (nome, telefone, hash do CPF — nunca o CPF aberto — e a referência)
  // ficam guardados; cada leitura busca só as cobranças e os clientes novos.
  // A pessoa é achada pelo hash do CPF do Perfil, sem decifrar os CPFs da corrente.
  [505, `create table if not exists asaas_clientes_info (
     conta          text not null,
     id             text not null,
     nome           text not null default '',
     telefone       text not null default '',
     cpf_hash       text not null default '',
     referencia     text not null default '',
     atualizado_em  timestamptz not null default now(),
     primary key (conta, id)
   )`],
  // p = { conta, itens: [{ id, nome, telefone, cpfHash, referencia }] }
  [506, `create or replace function asaas_clientes_info_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into asaas_clientes_info (conta, id, nome, telefone, cpf_hash, referencia)
     select p ->> 'conta', x ->> 'id', coalesce(x ->> 'nome', ''), coalesce(x ->> 'telefone', ''), coalesce(x ->> 'cpfHash', ''), coalesce(x ->> 'referencia', '')
       from jsonb_array_elements(coalesce(p -> 'itens', '[]'::jsonb)) x
     on conflict (conta, id) do update set nome = excluded.nome, telefone = excluded.telefone, cpf_hash = excluded.cpf_hash,
       referencia = excluded.referencia, atualizado_em = now();
     return jsonb_build_object('ok', true);
   end;
   $$`],
  // ================================================== v140: Transparência — a curimba que está na corrente conta
  // O quadradinho Na corrente (e a lista de quem ficou fora das mensalidades) passa a contar a curimba que tem turma da
  // limpeza; a curimba sem turma da limpeza continua fora.
  [510, `create or replace function transparencia_corrente(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(jsonb_build_object('id', pe.id, 'nome', pe.nome,
              'temCpf', exists (select 1 from pessoas_cpf c where c.pessoa_id = pe.id)) order by lower(pe.nome)), '[]'::jsonb)
       from pessoas pe where pe.saida is null and (pe.funcao <> 'curimba' or pe.limpeza is not null)
   $$`],
  // Abertura mais leve: a leitura do ASAAS vem inteira (com as listas de nomes) só no mês pedido (p.mes); dos outros meses,
  // só os totais que o saldo usa e o formato (para saber se já foi lido).
  [511, `create or replace function transparencia_estado(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object(
       'config', coalesce((select valor::jsonb from sistema where chave = 'transparencia'), '{}'::jsonb),
       'meses', coalesce((select jsonb_agg(jsonb_build_object('mes', mes, 'debitos', debitos, 'creditos', creditos, 'aporte', aporte::float8,
                  'atualizadoEm', atualizado_em, 'por', por) order by mes) from transparencia_meses), '[]'::jsonb),
       'asaas', coalesce((select jsonb_agg(jsonb_build_object('mes', a.mes, 'atualizadoEm', a.atualizado_em, 'dados',
                  case when a.mes = coalesce(p ->> 'mes', '') then a.dados
                       else jsonb_build_object('formato', a.dados -> 'formato',
                              'mensalidades', jsonb_build_object('totalPago', a.dados -> 'mensalidades' -> 'totalPago'),
                              'doacoes', jsonb_build_object('total', a.dados -> 'doacoes' -> 'total'),
                              'aporte', case when a.dados ? 'aporte' then jsonb_build_object('total', a.dados -> 'aporte' -> 'total') end) end)
                  order by a.mes) from transparencia_asaas a), '[]'::jsonb))
   $$`],
  // ================================================== v141: sub-aba Pagamentos (aba Compras)
  // O histórico de cobranças do ASAAS de cada pessoa (pela chave dela: p:<pessoa> ou a:<aluno>), guardado para a próxima
  // abertura; e o interruptor "Visível para todos" do root.
  [512, `create table if not exists asaas_historico (
     chave          text primary key,
     dados          jsonb not null default '[]'::jsonb,
     atualizado_em  timestamptz not null default now()
   )`],
  [513, `create or replace function asaas_historico_ler(p jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object('dados', dados, 'atualizadoEm', to_char(atualizado_em at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'))
       from asaas_historico where chave = p ->> 'chave'
   $$`],
  [514, `create or replace function asaas_historico_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into asaas_historico (chave, dados, atualizado_em) values (p ->> 'chave', coalesce(p -> 'dados', '[]'::jsonb), now())
     on conflict (chave) do update set dados = excluded.dados, atualizado_em = now();
     return asaas_historico_ler(jsonb_build_object('chave', p ->> 'chave'));
   end;
   $$`],
  [515, `create or replace function pagamentos_publicada(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select to_jsonb(coalesce((select valor = 'true' from sistema where chave = 'pagamentos_publicada'), false))
   $$`],
  [516, `create or replace function pagamentos_publicar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into sistema (chave, valor) values ('pagamentos_publicada', case when (p ->> 'publicada')::boolean then 'true' else 'false' end)
     on conflict (chave) do update set valor = excluded.valor;
     return pagamentos_publicada();
   end;
   $$`],
  [518, `alter table asaas_cobrancas add column if not exists conta text not null default 'A'`],
  [519, `alter table asaas_clientes add column if not exists conta text not null default 'A'`],
  [520, `do $$ begin
     if exists (select 1 from pg_constraint where conname = 'asaas_clientes_pkey' and array_length(conkey, 1) = 1) then
       alter table asaas_clientes drop constraint asaas_clientes_pkey;
       alter table asaas_clientes add constraint asaas_clientes_pkey primary key (chave, conta);
     end if;
   end $$`],
  // p = { chave, conta, clienteId }
  [522, `create or replace function asaas_cliente_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into asaas_clientes (chave, conta, cliente_id) values (p ->> 'chave', coalesce(nullif(p ->> 'conta', ''), 'A'), p ->> 'clienteId')
     on conflict (chave, conta) do update set cliente_id = excluded.cliente_id;
     return jsonb_build_object('ok', true);
   end;
   $$`],
  // p = { chave } — reservas da pessoa paradas há mais de 20 s (a função da Vercel não passa de 15 s), com a conta.
  [523, `create or replace function asaas_reservas_paradas(p jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(jsonb_build_object('id', id, 'pedido', pedido, 'conta', conta) order by criado_em), '[]'::jsonb) from asaas_cobrancas
      where chave = p ->> 'chave' and status = 'criando' and criado_em < now() - interval '20 seconds'
   $$`],
  // p = { chave, pedido } — as contas que têm algo a pagar no pedido (linhas não pagas, sem link pendente ou criando).
  [524, `create or replace function asaas_contas_a_pagar(p jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(distinct guia_linha_conta(l.item_id)), '[]'::jsonb)
       from guias_linhas l left join asaas_cobrancas c on c.id = l.cobranca_id
      where l.pedido = (p ->> 'pedido')::int and l.chave = p ->> 'chave' and l.pago_em is null
        and (c.id is null or c.status in ('vencida', 'cancelada', 'estornada'))
   $$`],
  // p = { chave, nome, pedido, conta } — reserva, numa cobrança nova, as linhas não pagas da pessoa no pedido que são
  // daquela conta (inclusive de cobrança vencida ou cancelada) e devolve o valor somado no banco. No máximo 20 por hora.
  [525, `create or replace function asaas_cobranca_reservar(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_id uuid;
     v_valor numeric(10, 2);
     v_conta text := coalesce(nullif(p ->> 'conta', ''), 'A');
   begin
     if (select count(*) from asaas_cobrancas where chave = p ->> 'chave' and criado_em > now() - interval '1 hour') >= 20 then
       raise exception 'Muitos links de pagamento gerados em pouco tempo. Tente de novo mais tarde.';
     end if;
     perform 1 from guias_linhas where pedido = (p ->> 'pedido')::int and chave = p ->> 'chave' for update;
     select coalesce(sum(l.valor * l.quantidade), 0) into v_valor
       from guias_linhas l left join asaas_cobrancas c on c.id = l.cobranca_id
      where l.pedido = (p ->> 'pedido')::int and l.chave = p ->> 'chave' and l.pago_em is null and guia_linha_conta(l.item_id) = v_conta
        and (c.id is null or c.status in ('vencida', 'cancelada', 'estornada'));
     if v_valor <= 0 then
       if exists (select 1 from guias_linhas l join asaas_cobrancas c on c.id = l.cobranca_id
                   where l.pedido = (p ->> 'pedido')::int and l.chave = p ->> 'chave' and l.pago_em is null and c.status = 'criando') then
         raise exception 'O link deste pedido ainda está sendo gerado pelo ASAAS. Aguarde uns segundos e tente de novo.';
       end if;
       if exists (select 1 from guias_linhas l join asaas_cobrancas c on c.id = l.cobranca_id
                   where l.pedido = (p ->> 'pedido')::int and l.chave = p ->> 'chave' and l.pago_em is null and c.status = 'pendente') then
         raise exception 'O link de pagamento deste pedido já foi gerado. Use o que está na tela.';
       end if;
       raise exception 'Não há nada a pagar neste pedido.';
     end if;
     insert into asaas_cobrancas (chave, nome, pedido, valor, conta) values (p ->> 'chave', p ->> 'nome', (p ->> 'pedido')::int, v_valor, v_conta) returning id into v_id;
     update guias_linhas l set cobranca_id = v_id
      where l.pedido = (p ->> 'pedido')::int and l.chave = p ->> 'chave' and l.pago_em is null and guia_linha_conta(l.item_id) = v_conta
        and (l.cobranca_id is null or exists (select 1 from asaas_cobrancas c where c.id = l.cobranca_id and c.status in ('vencida', 'cancelada', 'estornada')));
     return jsonb_build_object('id', v_id, 'valor', v_valor);
   end;
   $$`],
  [526, `create or replace function asaas_cobranca(p jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object('id', c.id, 'status', c.status, 'asaasId', c.asaas_id, 'conta', c.conta) from asaas_cobrancas c where c.id = (p ->> 'id')::uuid
   $$`],
  // Pgto atrasado: a cobrança que o app criou (em qualquer conta) só conta enquanto tem item por pagar ligado a ela.
  [527, `create or replace function atrasos_validos()
   returns table (conta text, id text, pessoa_id uuid, aluno_id uuid, nome text, telefone text, valor numeric, vencimento date, descricao text, link text)
   language sql stable as $$
     select a.conta, a.id, a.pessoa_id,
            coalesce(a.aluno_id, (select c.aluno_id from alunos_cpf c where a.cpf_hash <> '' and c.hash = a.cpf_hash limit 1)),
            a.nome, a.telefone, a.valor, a.vencimento, a.descricao, a.link
       from asaas2_atrasos a
      where not (exists (select 1 from asaas_cobrancas c where c.id::text = a.referencia)
                 and not exists (select 1 from guias_linhas l where l.cobranca_id::text = a.referencia and l.pago_em is null))
   $$`],
  // ================================================== v157: quem gera link com cartão de crédito (aba ASAAS)
  // Lista de pessoas (corrente ou aluno, pela chave p:/a:) que, nas Compras (conta A), geram a cobrança com a forma
  // "cliente escolhe" do ASAAS (UNDEFINED): na fatura, Pix ou cartão de crédito (e o que mais estiver ligado na conta).
  // Os outros continuam só com Pix; doação (conta B) é sempre Pix. forma guarda como a cobrança foi gerada.
  [582, `create table if not exists asaas_credito (
     chave  text primary key,
     nome   text not null default '',
     por    text not null default '',
     em     timestamptz not null default now()
   )`],
  [583, `alter table asaas_cobrancas add column if not exists forma text not null default 'PIX'`],
  // p = { chave, por } inclui (a pessoa ativa da corrente ou o aluno ativo; o nome vem do cadastro); { chave, remover: true } tira.
  [584, `create or replace function asaas_credito_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_nome text;
   begin
     if coalesce((p ->> 'remover')::boolean, false) then
       delete from asaas_credito where chave = p ->> 'chave';
       return jsonb_build_object('ok', true);
     end if;
     select nome into v_nome from pessoas where 'p:' || id::text = p ->> 'chave' and saida is null;
     if v_nome is null then select nome into v_nome from alunos where 'a:' || id::text = p ->> 'chave' and saida is null; end if;
     if v_nome is null then raise exception 'Pessoa não encontrada no cadastro.'; end if;
     insert into asaas_credito (chave, nome, por) values (p ->> 'chave', v_nome, coalesce(p ->> 'por', ''))
     on conflict (chave) do nothing;
     return jsonb_build_object('ok', true);
   end;
   $$`],
  [585, `create or replace function asaas_cobranca_criada(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update asaas_cobrancas set status = 'pendente', asaas_id = p ->> 'asaasId', link = p ->> 'link',
       pix_payload = p ->> 'payload', pix_imagem = p ->> 'imagem', vencimento = nullif(p ->> 'vencimento', '')::date,
       forma = coalesce(nullif(p ->> 'forma', ''), forma)
      where id = (p ->> 'id')::uuid and status = 'criando';
     return jsonb_build_object('ok', true);
   end;
   $$`],
  // ================================================== v158: cobrança cancelada cancela os itens dela
  // O Cancelar da aba ASAAS (ou a exclusão no painel do ASAAS) cancelava só o link: os itens continuavam pedidos e a
  // pessoa via "Gerar link de pagamento" no Falta pagar. Agora os itens não pagos da cobrança saem do pedido (como no ✕
  // do Painel) e o estoque volta. A cobrança guarda o que tinha (itens e grupos) para continuar legível na aba ASAAS.
  [586, `alter table asaas_cobrancas add column if not exists itens_cancelados jsonb`],
  [587, `alter table asaas_cobrancas add column if not exists grupos_cancelados jsonb`],
  [588, `create or replace function asaas_cobranca_cancelar_itens(p_id uuid)
   returns void language plpgsql as $$
   begin
     update asaas_cobrancas c set
       itens_cancelados = coalesce(c.itens_cancelados, (select jsonb_agg(l.quantidade || 'x ' || l.descricao order by l.criado_em)
                                                         from guias_linhas l where l.cobranca_id = p_id and l.pago_em is null)),
       grupos_cancelados = coalesce(c.grupos_cancelados, (select jsonb_agg(distinct g.descricao) from guias_linhas l join guias_grupos g on g.id = l.grupo_id
                                                           where l.cobranca_id = p_id and l.pago_em is null))
      where c.id = p_id;
     update guias_itens i set quantidade = i.quantidade + x.q
       from (select item_id, sum(quantidade) as q from guias_linhas where cobranca_id = p_id and pago_em is null and item_id is not null group by item_id) x
      where i.id = x.item_id;
     delete from guias_linhas where cobranca_id = p_id and pago_em is null;
   end;
   $$`],
  [589, `create or replace function asaas_cobranca_cancelar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update asaas_cobrancas set status = 'cancelada', pix_payload = null, pix_imagem = null where id = (p ->> 'id')::uuid and status = 'pendente';
     if found then perform asaas_cobranca_cancelar_itens((p ->> 'id')::uuid); end if;
     return jsonb_build_object('ok', true);
   end;
   $$`],
  [590, `create or replace function asaas_evento_processar(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_c asaas_cobrancas%rowtype;
     v_res text;
     v_n int;
   begin
     insert into asaas_eventos (id, evento, dados) values (p ->> 'id', p ->> 'evento', coalesce(p -> 'dados', '{}'::jsonb))
     on conflict (id) do nothing;
     if not found then return jsonb_build_object('repetido', true); end if;
     delete from asaas_eventos where recebido_em < now() - interval '180 days';
     select * into v_c from asaas_cobrancas where asaas_id = p ->> 'paymentId' for update;
     -- Reserva que ainda não recebeu a resposta do ASAAS (ele demorou): é a mesma cobrança, pela referência.
     if not found and p ->> 'paymentId' is not null and coalesce(p ->> 'referencia', '') ~ '^[0-9a-f-]{36}$' then
       update asaas_cobrancas set status = 'pendente', asaas_id = p ->> 'paymentId', link = p -> 'dados' -> 'payment' ->> 'invoiceUrl',
         vencimento = nullif(p -> 'dados' -> 'payment' ->> 'dueDate', '')::date
        where id = (p ->> 'referencia')::uuid and status = 'criando';
       select * into v_c from asaas_cobrancas where asaas_id = p ->> 'paymentId' for update;
     end if;
     if not found then
       v_res := 'ignorado (cobrança que não é do app)';
     elsif p ->> 'evento' in ('PAYMENT_RECEIVED', 'PAYMENT_CONFIRMED') then
       if p -> 'conferido' is null then
         v_res := 'não conferido (sem ASAAS_API_KEY)';
       elsif coalesce(p -> 'conferido' ->> 'status', '') not in ('RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH') then
         v_res := 'não liberado: no ASAAS está ' || coalesce(p -> 'conferido' ->> 'status', '?');
       elsif (p -> 'conferido' ->> 'valor')::numeric is distinct from v_c.valor then
         v_res := 'não liberado: valor diferente (' || coalesce(p -> 'conferido' ->> 'valor', '?') || ')';
       elsif v_c.status = 'paga' then
         v_res := 'já estava paga';
       else
         update asaas_cobrancas set status = 'paga', pago_em = now(), pix_payload = null, pix_imagem = null where id = v_c.id;
         update guias_linhas set pago_em = now() where cobranca_id = v_c.id and pago_em is null;
         get diagnostics v_n = row_count;
         v_res := case when v_n > 0 then 'paga' else 'paga, mas os itens não estão mais nesta cobrança: conferir' end;
       end if;
     elsif p ->> 'evento' = 'PAYMENT_OVERDUE' then
       update asaas_cobrancas set status = 'vencida', pix_payload = null, pix_imagem = null where id = v_c.id and status = 'pendente';
       v_res := 'vencida';
     elsif p ->> 'evento' = 'PAYMENT_DELETED' then
       update asaas_cobrancas set status = 'cancelada', pix_payload = null, pix_imagem = null where id = v_c.id and status in ('pendente', 'vencida');
       -- Excluída no painel do ASAAS: os itens também saem (o Cancelar do app já fez isso antes do aviso chegar).
       if found then perform asaas_cobranca_cancelar_itens(v_c.id); end if;
       v_res := 'cancelada';
     elsif p ->> 'evento' in ('PAYMENT_REFUNDED', 'PAYMENT_CHARGEBACK_REQUESTED') then
       update asaas_cobrancas set status = 'estornada' where id = v_c.id;
       update guias_linhas set pago_em = null where cobranca_id = v_c.id;
       v_res := 'estornada';
     else
       v_res := 'só registrado';
     end if;
     update asaas_eventos set cobranca_id = v_c.id, resultado = v_res where id = p ->> 'id';
     return jsonb_build_object('ok', true, 'resultado', v_res);
   end;
   $$`],
  // As que já tinham sido canceladas: os itens que ficaram sem link (a pessoa não gerou outro) saem uma vez só.
  [591, `do $$
   begin
     if not exists (select 1 from sistema where chave = 'v158_cancelados') then
       perform asaas_cobranca_cancelar_itens(c.id) from asaas_cobrancas c where c.status = 'cancelada';
       insert into sistema (chave, valor) values ('v158_cancelados', 'ok');
     end if;
   end $$`],
  // ================================================== v161: menos dados guardados e lidos (QR do Pix, oferendas, giras)
  // A imagem do QR do Pix só aparece enquanto a cobrança aguarda pagamento: paga, vencida, cancelada ou estornada,
  // o banco apaga a imagem (o link e o código continuam). Uma limpeza única tira as que já tinham saído de pendente.
  [595, `create or replace function asaas_cobranca_sem_qr()
   returns trigger language plpgsql as $$
   begin
     if new.status not in ('criando', 'pendente') then new.pix_imagem := null; end if;
     return new;
   end;
   $$`],
  [596, `drop trigger if exists asaas_cobranca_sem_qr on asaas_cobrancas`],
  [597, `create trigger asaas_cobranca_sem_qr before insert or update on asaas_cobrancas for each row execute function asaas_cobranca_sem_qr()`],
  [598, `update asaas_cobrancas set pix_imagem = null where pix_imagem is not null and status not in ('criando', 'pendente')`],
  // v162: os clientes guardados valem sem prazo (nome e CPF quase nunca mudam); o ASAAS só é consultado para cliente novo.
  // p = { conta, ids }
  [617, `create or replace function asaas_clientes_info_ler(p jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'nome', c.nome, 'telefone', c.telefone, 'cpfHash', c.cpf_hash, 'referencia', c.referencia)), '[]'::jsonb)
       from asaas_clientes_info c
      where c.conta = p ->> 'conta'
        and c.id in (select jsonb_array_elements_text(coalesce(p -> 'ids', '[]'::jsonb)))
   $$`],
  // Atualizar contatos (aba ASAAS): os clientes guardados ainda não buscados desde o início do Atualizar, os mais antigos
  // primeiro. p = { conta, desde, limite } → { ids, total }
  [618, `create or replace function asaas_clientes_info_pendentes(p jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object(
       'ids', coalesce((select jsonb_agg(x.id order by x.atualizado_em) from (
                select c.id, c.atualizado_em from asaas_clientes_info c
                 where c.conta = p ->> 'conta' and c.atualizado_em < (p ->> 'desde')::timestamptz
                 order by c.atualizado_em limit greatest(coalesce((p ->> 'limite')::int, 50), 0)) x), '[]'::jsonb),
       'total', (select count(*) from asaas_clientes_info c
                  where c.conta = p ->> 'conta' and c.atualizado_em < (p ->> 'desde')::timestamptz))
   $$`],
  // Cliente que o ASAAS recusou no Atualizar contatos: fica com os dados que tinha e sai da fila. p = { conta, ids }
  [619, `create or replace function asaas_clientes_info_tocar(p jsonb)
   returns jsonb language sql as $$
     update asaas_clientes_info set atualizado_em = now()
      where conta = p ->> 'conta' and id in (select jsonb_array_elements_text(coalesce(p -> 'ids', '[]'::jsonb)));
     select jsonb_build_object('ok', true)
   $$`],
  // A cobrança do Oráculo usa a mesma tabela (conta A) e o mesmo webhook das Compras, sem pedido (0).
  [660, `alter table asaas_cobrancas add column if not exists oraculo_id uuid references oraculo_consultas(id) on delete set null`],
  [661, `alter table asaas_cobrancas add column if not exists oraculo_tipo text`],
  [676, `drop trigger if exists oraculo_cobranca_paga on asaas_cobrancas`],
  [677, `create trigger oraculo_cobranca_paga after update of status on asaas_cobrancas
   for each row when (new.oraculo_id is not null) execute function oraculo_cobranca_paga()`],
  [679, `drop trigger if exists oraculo_evento_resultado on asaas_eventos`],
  [680, `create trigger oraculo_evento_resultado before update of resultado on asaas_eventos
   for each row execute function oraculo_evento_resultado()`],
  [737, `alter table asaas_cobrancas add column if not exists ebook_id uuid references ebook_compras(id) on delete set null`],
  [743, `drop trigger if exists ebook_cobranca_paga on asaas_cobrancas`],
  [744, `create trigger ebook_cobranca_paga after update of status on asaas_cobrancas
   for each row when (new.ebook_id is not null) execute function ebook_cobranca_paga()`],
  // Buscar (aba Financeiro): o que o app já guarda — links das Compras e vencidas da última leitura — e os clientes do ASAAS a
  // consultar. Um tipo por busca: nome (do cadastro, do Perfil ou do cliente no ASAAS), a pessoa escolhida do cadastro (chave:
  // só ela, pelo cliente das Compras e pelo hash do CPF), descrição (da cobrança, itens e "pedido nº"), valor ou link (iguais).
  // Nome e descrição já vêm com % e _ escapados. v216: a chave.
  // p = { contas, nome?, chave?, descricao?, valor?, link? } → { cobrancas, atrasos, clientes, gente }
  [837, `create or replace function asaas_buscar(p jsonb)
   returns jsonb language sql stable as $$
     with par as (
       select array(select jsonb_array_elements_text(coalesce(p -> 'contas', '["A","B"]'::jsonb))) as contas,
              '%' || nullif(btrim(p ->> 'nome'), '') || '%' as t,
              '%' || nullif(btrim(p ->> 'descricao'), '') || '%' as d,
              coalesce((select coalesce(nullif(valor::jsonb ->> 'sigla', ''), nullif(valor::jsonb ->> 'nome', '')) from sistema where chave = 'casa'), 'Nosso terreiro') as casa,
              nullif(p ->> 'valor', '')::numeric as valor,
              nullif(btrim(p ->> 'link'), '') as link,
              nullif(p ->> 'chave', '') as ch
     ),
     gente as (
       select 'p:' || pe.id::text as chave, pe.nome, nullif(pe.perfil -> 'info' ->> 'celular', '') as celular,
              (select c.hash from pessoas_cpf c where c.pessoa_id = pe.id and c.hash <> '') as hash
         from pessoas pe, par
        where pe.saida is null and (('p:' || pe.id::text) = par.ch or (par.ch is null and par.t is not null
          and (pe.nome ilike par.t or coalesce(pe.perfil -> 'info' ->> 'nome', '') ilike par.t)))
       union all
       select 'a:' || al.id::text, al.nome, nullif(al.perfil -> 'info' ->> 'celular', ''),
              (select c.hash from alunos_cpf c where c.aluno_id = al.id and c.hash <> '')
         from alunos al, par
        where al.saida is null and (('a:' || al.id::text) = par.ch or (par.ch is null and par.t is not null
          and (al.nome ilike par.t or coalesce(al.perfil -> 'info' ->> 'nome', '') ilike par.t)))
     )
     select jsonb_build_object(
       'cobrancas', coalesce((select jsonb_agg(x.j) from (
           select jsonb_build_object('id', c.asaas_id, 'conta', c.conta, 'nome', coalesce(pe.nome, al.nome, c.nome),
                    'telefone', coalesce(nullif(pe.perfil -> 'info' ->> 'celular', ''), nullif(al.perfil -> 'info' ->> 'celular', ''), ''),
                    'status', c.status, 'valor', c.valor::float8, 'vencimento', c.vencimento, 'link', coalesce(c.link, ''),
                    'descricao', par.casa || ' · ' || case when c.conta = 'B' then 'Doação' else 'Compras' end || ' · pedido nº ' || c.pedido
                      || coalesce(' · ' || coalesce((select string_agg(l.quantidade || 'x ' || l.descricao, ', ' order by l.criado_em) from guias_linhas l where l.cobranca_id = c.id),
                                                    (select string_agg(v, ', ') from jsonb_array_elements_text(coalesce(c.itens_cancelados, '[]'::jsonb)) v)), '')) as j
             from asaas_cobrancas c cross join par
             left join pessoas pe on c.chave = 'p:' || pe.id::text
             left join alunos al on c.chave = 'a:' || al.id::text
            where c.status <> 'criando' and c.conta = any (par.contas)
              and ((par.valor is not null and c.valor = par.valor)
                or (par.link is not null and c.link = par.link)
                or (par.ch is not null and c.chave = par.ch)
                or (par.t is not null and (c.nome ilike par.t or c.chave in (select g.chave from gente g)))
                or (par.d is not null and ((par.casa || ' · ' || case when c.conta = 'B' then 'Doação' else 'Compras' end || ' · pedido nº ' || c.pedido) ilike par.d
                      or c.id in (select l.cobranca_id from guias_linhas l where l.descricao ilike par.d)
                      or exists (select 1 from jsonb_array_elements_text(coalesce(c.itens_cancelados, '[]'::jsonb)) v where v ilike par.d))))
            order by c.criado_em desc limit 30) x), '[]'::jsonb),
       'atrasos', coalesce((select jsonb_agg(x.j) from (
           select jsonb_build_object('id', a.id, 'conta', a.conta, 'nome', coalesce(pe.nome, al.nome, a.nome),
                    'telefone', coalesce(nullif(pe.perfil -> 'info' ->> 'celular', ''), nullif(al.perfil -> 'info' ->> 'celular', ''), a.telefone),
                    'status', 'OVERDUE', 'valor', a.valor::float8, 'vencimento', a.vencimento, 'link', a.link, 'descricao', a.descricao) as j
             from atrasos_validos() a cross join par
             left join pessoas pe on pe.id = a.pessoa_id and pe.saida is null
             left join alunos al on al.id = a.aluno_id and al.saida is null and pe.id is null
            where a.conta = any (par.contas)
              and ((par.valor is not null and a.valor = par.valor)
                or (par.link is not null and a.link = par.link)
                or (par.ch is not null and (('p:' || a.pessoa_id::text) = par.ch or ('a:' || a.aluno_id::text) = par.ch))
                or (par.t is not null and (a.nome ilike par.t
                      or ('p:' || a.pessoa_id::text) in (select g.chave from gente g)
                      or ('a:' || a.aluno_id::text) in (select g.chave from gente g)))
                or (par.d is not null and a.descricao ilike par.d))
            order by a.vencimento desc nulls last limit 30) x), '[]'::jsonb),
       'clientes', coalesce((select jsonb_agg(jsonb_build_object('conta', y.conta, 'id', y.id)) from (
           select k.conta, k.cliente_id as id from asaas_clientes k, par
            where k.conta = any (par.contas) and k.chave in (select g.chave from gente g)
           union
           select i.conta, i.id from asaas_clientes_info i, par
            where (par.t is not null or par.ch is not null) and i.conta = any (par.contas)
              and ((par.ch is null and i.nome ilike par.t) or (i.cpf_hash <> '' and i.cpf_hash in (select g.hash from gente g where g.hash is not null)))
            limit 20) y), '[]'::jsonb),
       'gente', coalesce((select jsonb_agg(jsonb_build_object('chave', g.chave, 'nome', g.nome, 'celular', coalesce(g.celular, ''), 'hash', coalesce(g.hash, ''))) from gente g), '[]'::jsonb))
   $$`],
  // E-mail do perfil da pessoa ou do aluno ('p:<id>' / 'a:<id>'), para achar o cliente no ASAAS na busca do Financeiro. v217.
  [838, `create or replace function asaas_email_da_chave(p jsonb)
   returns text language sql stable as $$
     select coalesce(
       (select nullif(lower(btrim(pe.perfil -> 'info' ->> 'email')), '') from pessoas pe where 'p:' || pe.id::text = p ->> 'chave'),
       (select nullif(lower(btrim(al.perfil -> 'info' ->> 'email')), '') from alunos al where 'a:' || al.id::text = p ->> 'chave'))
   $$`],
  [850, `alter table asaas_cobrancas add column if not exists amaci_id uuid references amaci_extra_compras (id) on delete set null`],
  [861, `drop trigger if exists amaci_extra_cobranca_paga on asaas_cobrancas`],
  [862, `create trigger amaci_extra_cobranca_paga after update of status on asaas_cobrancas
   for each row when (new.amaci_id is not null) execute function amaci_extra_cobranca_paga()`],
  // O Pix da pessoa nas Compras também não mostra as cobranças do amaci extra.
  [864, `create or replace function asaas_minhas(p jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object(
       'cliente', (select cliente_id from asaas_clientes where chave = p ->> 'chave' and conta = 'A'),
       'clienteB', (select cliente_id from asaas_clientes where chave = p ->> 'chave' and conta = 'B'),
       'credito', exists (select 1 from asaas_credito where chave = p ->> 'chave'),
       'cobrancas', coalesce((select jsonb_agg(x.j order by x.ordem) from (
           select row_number() over (order by (c.status = 'pendente') desc, c.criado_em desc) as ordem,
                  jsonb_build_object('id', c.id, 'conta', c.conta, 'pedido', c.pedido, 'valor', c.valor, 'status', c.status, 'link', c.link, 'forma', c.forma,
                    'pixPayload', case when c.status = 'pendente' then c.pix_payload end,
                    'pixImagem', case when c.status = 'pendente' then c.pix_imagem end,
                    'vencimento', c.vencimento, 'criadoEm', c.criado_em, 'pagoEm', c.pago_em,
                    'itens', coalesce((select jsonb_agg(l.quantidade || 'x ' || l.descricao order by l.criado_em) from guias_linhas l where l.cobranca_id = c.id), c.itens_cancelados, '[]'::jsonb)) as j
             from asaas_cobrancas c where c.chave = p ->> 'chave' and c.status <> 'criando' and c.oraculo_id is null and c.ebook_id is null and c.amaci_id is null
            order by (c.status = 'pendente') desc, c.criado_em desc limit 10) x), '[]'::jsonb))
   $$`],
  // ================================================== v229: aviso de cobrança a vencer (aba Geral)
  // A mesma leitura do ASAAS guarda também as pendentes que vencem nos próximos dias (pendente = true). Elas não são
  // atraso: atrasos_validos() continua só com as vencidas (Financeiro, Pedidos, selo do aluno e busca), e as pendentes
  // saem por atrasos_a_vencer(), com o mesmo filtro das cobranças que o app criou.
  [910, `alter table asaas2_atrasos add column if not exists pendente boolean not null default false`],
  [911, `create or replace function atrasos_validos()
   returns table (conta text, id text, pessoa_id uuid, aluno_id uuid, nome text, telefone text, valor numeric, vencimento date, descricao text, link text)
   language sql stable as $$
     select a.conta, a.id, a.pessoa_id,
            coalesce(a.aluno_id, (select c.aluno_id from alunos_cpf c where a.cpf_hash <> '' and c.hash = a.cpf_hash limit 1)),
            a.nome, a.telefone, a.valor, a.vencimento, a.descricao, a.link
       from asaas2_atrasos a
      where not a.pendente
        and not (exists (select 1 from asaas_cobrancas c where c.id::text = a.referencia)
                 and not exists (select 1 from guias_linhas l where l.cobranca_id::text = a.referencia and l.pago_em is null))
   $$`],
  [912, `create or replace function atrasos_a_vencer()
   returns table (conta text, id text, pessoa_id uuid, aluno_id uuid, valor numeric, vencimento date, descricao text, link text)
   language sql stable as $$
     select a.conta, a.id, a.pessoa_id,
            coalesce(a.aluno_id, (select c.aluno_id from alunos_cpf c where a.cpf_hash <> '' and c.hash = a.cpf_hash limit 1)),
            a.valor, a.vencimento, a.descricao, a.link
       from asaas2_atrasos a
      where a.pendente
        and not (exists (select 1 from asaas_cobrancas c where c.id::text = a.referencia)
                 and not exists (select 1 from guias_linhas l where l.cobranca_id::text = a.referencia and l.pago_em is null))
   $$`],
  [913, `create or replace function atrasos_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_conta text := coalesce(nullif(p ->> 'conta', ''), 'B');
   begin
     delete from asaas2_atrasos where conta = v_conta;
     insert into asaas2_atrasos (conta, id, pessoa_id, aluno_id, nome, telefone, valor, vencimento, descricao, link, referencia, cpf_hash, pendente)
     select v_conta, x ->> 'id', nullif(x ->> 'pessoaId', '')::uuid,
            (select al.id from alunos al where al.id::text = nullif(x ->> 'alunoId', '')),
            coalesce(x ->> 'nome', ''), coalesce(x ->> 'telefone', ''),
            coalesce((x ->> 'valor')::numeric, 0), nullif(x ->> 'vencimento', '')::date, coalesce(x ->> 'descricao', ''), coalesce(x ->> 'link', ''),
            coalesce(x ->> 'referencia', ''), coalesce(x ->> 'cpfHash', ''), coalesce((x ->> 'pendente')::boolean, false)
       from jsonb_array_elements(coalesce(p -> 'itens', '[]'::jsonb)) x
     on conflict (conta, id) do nothing;
     insert into sistema (chave, valor) values ('asaas2_atualizado', now()::text)
     on conflict (chave) do update set valor = excluded.valor;
     return jsonb_build_object('ok', true);
   end;
   $$`],
  // ================================================== v231: Convite para o grupo (Financeiro, só o root)
  // Cobranças (conta + id do ASAAS) cujo pagador já recebeu o link do grupo; a busca salva fica em sistema.grupo_whats.
  [915, `create table if not exists asaas_convites (
     conta        text not null,
     cobranca     text not null,
     enviado_em   timestamptz not null default now(),
     primary key (conta, cobranca)
   )`],
  [916, `create or replace function asaas_grupo_ler(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select coalesce((select valor::jsonb from sistema where chave = 'grupo_whats'), '{}'::jsonb)
         || jsonb_build_object('enviados', coalesce((select jsonb_object_agg(c.conta || ':' || c.cobranca,
              to_char(c.enviado_em at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')) from asaas_convites c), '{}'::jsonb))
   $$`],
  // p = { pagamento, valor, de, ate, descricao, link, mensagem } (já validado no servidor)
  [917, `create or replace function asaas_grupo_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into sistema (chave, valor) values ('grupo_whats', p::text)
     on conflict (chave) do update set valor = excluded.valor;
     return jsonb_build_object('ok', true);
   end;
   $$`],
  // p = { conta, cobranca, enviado } → { em } (null = desmarcado)
  [918, `create or replace function asaas_convite_marcar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     delete from asaas_convites where conta = p ->> 'conta' and cobranca = p ->> 'cobranca';
     if not coalesce((p ->> 'enviado')::boolean, false) then return jsonb_build_object('em', null); end if;
     insert into asaas_convites (conta, cobranca) values (p ->> 'conta', p ->> 'cobranca')
     on conflict (conta, cobranca) do update set enviado_em = now();
     return jsonb_build_object('em', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'));
   end;
   $$`],
  // ================================================== v232: Convite para o grupo — aviso no aparelho de quem pagou pelo link
  // Aparelhos do root que pediram o aviso; cobranças já avisadas (o ASAAS manda CONFIRMED e RECEIVED da mesma cobrança).
  [919, `create table if not exists grupo_push (
     endpoint  text primary key,
     chave     text not null,
     criado_em timestamptz not null default now()
   )`],
  [920, `create table if not exists grupo_avisos (
     conta      text not null,
     cobranca   text not null,
     avisado_em timestamptz not null default now(),
     primary key (conta, cobranca)
   )`],
  [921, `create or replace function grupo_push_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if coalesce((p ->> 'remover')::boolean, false) then
       delete from grupo_push where endpoint = p ->> 'endpoint';
     else
       insert into grupo_push (endpoint, chave) values (p ->> 'endpoint', p ->> 'chave')
       on conflict (endpoint) do update set chave = excluded.chave, criado_em = now();
     end if;
     return jsonb_build_object('ok', true);
   end;
   $$`],
  // p = { codigo, conta, id } — conta e id do link no ASAAS ('' = não existe), enquanto o link salvo for o mesmo.
  [924, `create or replace function grupo_link_guardar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update sistema set valor = (valor::jsonb || jsonb_build_object('linkCodigo', p ->> 'codigo', 'linkConta', p ->> 'conta', 'linkId', p ->> 'id'))::text
      where chave = 'grupo_whats' and substring(coalesce(valor::jsonb ->> 'pagamento', '') from '/c/([A-Za-z0-9_-]+)') = p ->> 'codigo';
     return jsonb_build_object('ok', true);
   end;
   $$`],
  [942, `create index if not exists asaas2_atrasos_pessoa_idx on asaas2_atrasos (pessoa_id) where pessoa_id is not null`],
  [943, `create index if not exists asaas2_atrasos_aluno_idx on asaas2_atrasos (aluno_id) where aluno_id is not null`],
  [944, `create index if not exists asaas_cobrancas_oraculo_idx on asaas_cobrancas (oraculo_id) where oraculo_id is not null`],
  [945, `create index if not exists asaas_cobrancas_ebook_idx on asaas_cobrancas (ebook_id) where ebook_id is not null`],
  [946, `create index if not exists asaas_cobrancas_amaci_idx on asaas_cobrancas (amaci_id) where amaci_id is not null`],
  // Compras: se o aviso do webhook (conta A ou B) se perder, a abertura da aba pergunta ao ASAAS pelas cobranças em
  // aberto da pessoa (guias_conferir_pendentes).
  [964, `alter table asaas_cobrancas add column if not exists conferido_em timestamptz`],
  // ================================================== v246: Convite para o grupo — lista de quem pagou guardada
  // Uma linha por cobrança paga da busca salva. dados = o que a tela mostra (null: o webhook avisou, falta ler no ASAAS);
  // base = a data que o ASAAS filtra (criação, por link; vencimento, por valor). A busca e a hora da última leitura
  // ficam em sistema.grupo_copia: { busca, em }.
  [1014, `create table if not exists grupo_pagos (
     conta     text not null,
     cobranca  text not null,
     dados     jsonb,
     base      date,
     lido_em   timestamptz not null default now(),
     primary key (conta, cobranca)
   )`],
  // A busca salva em uma linha: mudou, a lista guardada não vale mais.
  [1015, `create or replace function grupo_busca()
   returns text language sql stable as $$
     select coalesce((select coalesce(valor::jsonb ->> 'pagamento', '') || '|' || coalesce(valor::jsonb ->> 'valor', '') || '|'
                             || coalesce(valor::jsonb ->> 'de', '') || '|' || coalesce(valor::jsonb ->> 'ate', '')
                        from sistema where chave = 'grupo_whats'), '')
   $$`],
  // → { grupo, busca, agora, em, emDia (em Brasília), lista: [dados], pendentes: [{ conta, id }] (até 20 por vez) }
  [1016, `create or replace function grupo_copia_ler(p jsonb default '{}'::jsonb)
   returns jsonb language plpgsql stable as $$
   declare
     v_busca text := grupo_busca();
     c jsonb;
     r jsonb;
   begin
     r := jsonb_build_object('grupo', coalesce((select valor::jsonb from sistema where chave = 'grupo_whats'), '{}'::jsonb),
                             'busca', v_busca, 'agora', now()::text, 'em', null, 'emDia', null, 'lista', '[]'::jsonb, 'pendentes', '[]'::jsonb);
     select valor::jsonb into c from sistema where chave = 'grupo_copia';
     if c ->> 'busca' is distinct from v_busca then return r; end if;
     return r || jsonb_build_object(
       'em', to_char((c ->> 'em')::timestamptz at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
       'emDia', to_char((c ->> 'em')::timestamptz at time zone 'America/Sao_Paulo', 'YYYY-MM-DD'),
       'lista', coalesce((select jsonb_agg(g.dados order by g.dados ->> 'vencimento' desc nulls last, g.dados ->> 'nome') from grupo_pagos g where g.dados is not null), '[]'::jsonb),
       'pendentes', coalesce((select jsonb_agg(jsonb_build_object('conta', x.conta, 'id', x.cobranca))
                                from (select conta, cobranca from grupo_pagos where dados is null order by lido_em limit 20) x), '[]'::jsonb));
   end;
   $$`],
  // p = { busca, desde, completa, parcial, inicio, lidos: [ids], lista: [{ base, dados }] } → a lista guardada (grupo_copia_ler)
  // O que foi relido e não está mais pago sai (estorno), menos o que chegou depois do início da leitura. Leitura parcial só junta.
  [1017, `create or replace function grupo_copia_guardar(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     c jsonb;
     v_nova boolean;
     v_parcial boolean := coalesce((p ->> 'parcial')::boolean, false);
     v_inicio timestamptz := (p ->> 'inicio')::timestamptz;
   begin
     perform pg_advisory_xact_lock(hashtext('grupo_copia'));
     if p ->> 'busca' is distinct from grupo_busca() then return grupo_copia_ler(); end if;
     select valor::jsonb into c from sistema where chave = 'grupo_copia';
     v_nova := c ->> 'busca' is distinct from p ->> 'busca';
     if v_nova then delete from grupo_pagos where true; end if;
     delete from grupo_pagos g where g.dados is null and p -> 'lidos' ? g.cobranca;
     if not v_parcial then
       delete from grupo_pagos g
        where g.lido_em < v_inicio
          and ((p ->> 'completa')::boolean or (g.dados is not null and g.base >= (p ->> 'desde')::date))
          and not exists (select 1 from jsonb_array_elements(p -> 'lista') x where x -> 'dados' ->> 'conta' = g.conta and x -> 'dados' ->> 'id' = g.cobranca);
     end if;
     insert into grupo_pagos (conta, cobranca, dados, base)
       select x -> 'dados' ->> 'conta', x -> 'dados' ->> 'id', x -> 'dados', nullif(x ->> 'base', '')::date from jsonb_array_elements(p -> 'lista') x
       on conflict (conta, cobranca) do update set dados = excluded.dados, base = excluded.base, lido_em = now();
     insert into sistema (chave, valor)
       values ('grupo_copia', jsonb_build_object('busca', p ->> 'busca', 'em', case when not v_parcial then now()::text when v_nova then null else c ->> 'em' end)::text)
       on conflict (chave) do update set valor = excluded.valor;
     return grupo_copia_ler();
   end;
   $$`],
  // p = { conta, id, link } (cobrança paga, conferida no ASAAS, e o id do link de pagamento dela)
  // → {} (nada a fazer) · { codigo } (falta guardar o id do link salvo) · { inscricoes } (avisar; cada cobrança uma vez só)
  // Paga pelo link salvo, entra na lista guardada para ser lida na próxima abertura, mesmo sem aparelho inscrito.
  [1018, `create or replace function grupo_pago(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     g jsonb;
     v_codigo text;
     v_push boolean := exists (select 1 from grupo_push);
     v_copia boolean := exists (select 1 from sistema where chave = 'grupo_copia' and valor::jsonb ->> 'busca' = grupo_busca());
   begin
     if not v_push and not v_copia then return '{}'::jsonb; end if;
     select valor::jsonb into g from sistema where chave = 'grupo_whats';
     v_codigo := substring(coalesce(g ->> 'pagamento', '') from '/c/([A-Za-z0-9_-]+)');
     if v_codigo is null then return '{}'::jsonb; end if;
     if g ->> 'linkCodigo' is distinct from v_codigo then return jsonb_build_object('codigo', v_codigo); end if;
     if g ->> 'linkConta' is distinct from p ->> 'conta' or g ->> 'linkId' is distinct from p ->> 'link' then return '{}'::jsonb; end if;
     if v_copia then insert into grupo_pagos (conta, cobranca) values (p ->> 'conta', p ->> 'id') on conflict do nothing; end if;
     if not v_push then return '{}'::jsonb; end if;
     insert into grupo_avisos (conta, cobranca) values (p ->> 'conta', p ->> 'id') on conflict do nothing;
     if not found then return '{}'::jsonb; end if;
     delete from grupo_avisos where avisado_em < now() - interval '400 days';
     return jsonb_build_object('inscricoes', coalesce((select jsonb_agg(endpoint) from grupo_push), '[]'::jsonb));
   end;
   $$`],
  // ================================================== v252: Webhooks recebidos (Financeiro), por conta e dia
  [1038, `alter table asaas_eventos add column if not exists conta text`],
  // Eventos de antes da coluna: a conta sai da cobrança do app ou do cliente guardado; sem nenhum dos dois, fica sem conta.
  [1039, `update asaas_eventos e set conta = x.conta
     from (select ev.id, coalesce((select c.conta from asaas_cobrancas c where c.id = ev.cobranca_id),
                    (select min(i.conta) from asaas_clientes_info i where i.id = ev.dados -> 'payment' ->> 'customer')) as conta
             from asaas_eventos ev where ev.conta is null) x
    where x.id = e.id and x.conta is not null`],
  // Webhook do ASAAS: processa o evento, guarda de que conta ele veio e, na mesma ida ao banco, diz se o WhatsApp da casa
  // está ligado. Desligado, o aviso não custa nenhum pedido a mais.
  [1040, `create or replace function asaas_evento_webhook(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_r jsonb;
   begin
     v_r := asaas_evento_processar(p);
     update asaas_eventos set conta = p ->> 'conta' where id = p ->> 'id' and conta is distinct from p ->> 'conta';
     return v_r || jsonb_build_object('whatsapp', coalesce((select (i.config ->> 'ativo')::boolean
       from integracoes i where i.casa = coalesce(p ->> 'casa', 'cpj') and i.tipo = 'whatsapp'), false));
   end;
   $$`],
  // 'conferido:<pagamento>' é o próprio app que grava (conferirPagamento), não veio do ASAAS: fica fora das duas.
  // → [{ conta ('' = não identificada), dia, total }], do dia mais novo para o mais antigo
  [1041, `create or replace function asaas_webhooks_dias(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(jsonb_build_object('conta', x.conta, 'dia', x.dia, 'total', x.total) order by x.dia desc, x.conta), '[]'::jsonb)
       from (select coalesce(e.conta, '') as conta, (e.recebido_em at time zone 'America/Sao_Paulo')::date as dia, count(*) as total
               from asaas_eventos e where e.id not like 'conferido:%' group by 1, 2) x
   $$`],
  // p = { conta, dia } → os eventos daquele dia, do mais novo para o mais antigo
  [1042, `create or replace function asaas_webhooks_dia(p jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'evento', e.evento, 'recebidoEm', e.recebido_em, 'resultado', e.resultado,
              'paymentId', e.dados -> 'payment' ->> 'id', 'valor', e.dados -> 'payment' ->> 'value', 'status', e.dados -> 'payment' ->> 'status',
              'descricao', e.dados -> 'payment' ->> 'description', 'link', e.dados -> 'payment' ->> 'invoiceUrl', 'pedido', c.pedido,
              'nome', coalesce(c.nome, (select nullif(i.nome, '') from asaas_clientes_info i where i.conta = e.conta and i.id = e.dados -> 'payment' ->> 'customer')))
              order by e.recebido_em desc, e.id), '[]'::jsonb)
       from asaas_eventos e left join asaas_cobrancas c on c.id = e.cobranca_id
      where e.id not like 'conferido:%' and coalesce(e.conta, '') = coalesce(p ->> 'conta', '')
        and e.recebido_em >= (p ->> 'dia')::date::timestamp at time zone 'America/Sao_Paulo'
        and e.recebido_em < ((p ->> 'dia')::date + 1)::timestamp at time zone 'America/Sao_Paulo'
   $$`],
  // ================================================== v255: Cobranças do app (Financeiro) por mês
  // p = { mes: 'AAAA-MM' } (sem mês, o atual), pelo dia em que a cobrança foi gerada, no horário de Brasília. Todas as do mês,
  // sem corte; as do Oráculo, dos PDFs e do Amaci (sem pedido) vêm com grupo e descrição.
  // meses: os que têm cobrança (e sempre o atual e o escolhido), do mais novo para o mais antigo.
  [1055, `create or replace function asaas_cobrancas_mes(p jsonb)
   returns jsonb language sql stable as $$
     with par as (
       select coalesce(nullif(p ->> 'mes', ''), to_char(now() at time zone 'America/Sao_Paulo', 'YYYY-MM')) as mes
     )
     select jsonb_build_object(
       'mes', par.mes,
       'meses', (select jsonb_agg(jsonb_build_object('mes', m.mes, 'total', m.total, 'pendentes', m.pendentes) order by m.mes desc) from (
           select u.mes, sum(u.total) as total, sum(u.pendentes) as pendentes from (
             select to_char(c.criado_em at time zone 'America/Sao_Paulo', 'YYYY-MM') as mes, count(*) as total, count(*) filter (where c.status = 'pendente') as pendentes
               from asaas_cobrancas c where c.status <> 'criando' group by 1
             union all select par.mes, 0, 0
             union all select to_char(now() at time zone 'America/Sao_Paulo', 'YYYY-MM'), 0, 0) u
            group by u.mes) m),
       'cobrancas', coalesce((select jsonb_agg(x.j order by x.criado_em desc) from (
           select c.criado_em, jsonb_build_object('id', c.id, 'conta', c.conta, 'nome', c.nome, 'pedido', c.pedido, 'valor', c.valor, 'status', c.status, 'forma', c.forma,
                    'asaasId', c.asaas_id, 'link', c.link, 'vencimento', c.vencimento, 'criadoEm', c.criado_em, 'pagoEm', c.pago_em,
                    'grupos', coalesce((select jsonb_agg(distinct g.descricao) from guias_linhas l join guias_grupos g on g.id = l.grupo_id where l.cobranca_id = c.id), c.grupos_cancelados,
                                       case when c.oraculo_tipo is not null then '["Oráculo"]'::jsonb when c.ebook_id is not null then '["PDFs"]'::jsonb when c.amaci_id is not null then '["Amaci"]'::jsonb end,
                                       -- Link vencido trocado por outro: os itens foram para o novo; o grupo é o do mesmo pedido.
                                       (select jsonb_agg(distinct g.descricao) from guias_linhas l join guias_grupos g on g.id = l.grupo_id where l.pedido = c.pedido and l.chave = c.chave), '[]'::jsonb),
                    'itens', coalesce((select jsonb_agg(l.quantidade || 'x ' || l.descricao order by l.criado_em) from guias_linhas l where l.cobranca_id = c.id), c.itens_cancelados,
                                      case when c.oraculo_tipo is not null then jsonb_build_array(case c.oraculo_tipo when 'presencial' then 'Atendimento presencial' else 'Consulta' end || coalesce(' · ' || to_char(oc.data, 'DD/MM/YYYY'), ''))
                                           when ep.id is not null then jsonb_build_array(ep.titulo)
                                           when am.id is not null then jsonb_build_array(case when am.tipo = 'plano' then 'Plano anual ' || coalesce(am.ano::text, '') else coalesce(am.evento_nome, 'Aula avulsa') || coalesce(' · ' || to_char(am.evento_data, 'DD/MM/YYYY'), '') end) end,
                                      '[]'::jsonb)) as j
             from asaas_cobrancas c
             left join oraculo_consultas oc on oc.id = c.oraculo_id
             left join ebook_compras ec on ec.id = c.ebook_id
             left join ebook_produtos ep on ep.id = ec.produto_id
             left join amaci_extra_compras am on am.id = c.amaci_id
            where c.status <> 'criando'
              and c.criado_em >= (par.mes || '-01')::date::timestamp at time zone 'America/Sao_Paulo'
              and c.criado_em < ((par.mes || '-01')::date + interval '1 month') at time zone 'America/Sao_Paulo') x), '[]'::jsonb))
       from par
   $$`],
  [1056, `create or replace function asaas_estado(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object(
       'ativo', asaas_ativo(),
       -- Quem gera link com cartão de crédito e Pix (conta A), com o CPF cifrado para a API mostrar só o final.
       'credito', coalesce((select jsonb_agg(jsonb_build_object('chave', k.chave, 'nome', coalesce(pe.nome, al.nome, k.nome),
                       'aluno', k.chave like 'a:%', 'em', k.em, 'por', k.por,
                       'cifrado', case when pe.id is not null then (select pc.cifrado from pessoas_cpf pc where pc.pessoa_id = pe.id)
                                       else (select ac.cifrado from alunos_cpf ac where ac.aluno_id = al.id) end) order by lower(coalesce(pe.nome, al.nome, k.nome)))
                   from asaas_credito k
                   left join pessoas pe on k.chave = 'p:' || pe.id::text and pe.saida is null
                   left join alunos al on k.chave = 'a:' || al.id::text and al.saida is null), '[]'::jsonb),
       -- Para escolher no cadastro: a corrente e os alunos (sem os grupos escondidos), quem ainda não está na lista.
       'candidatos', coalesce((select jsonb_agg(x.j order by x.grupo, lower(x.nome)) from (
           select 1 as grupo, pe.nome, jsonb_build_object('chave', 'p:' || pe.id::text, 'nome', pe.nome, 'aluno', false) as j
             from pessoas pe where pe.saida is null and not exists (select 1 from asaas_credito k where k.chave = 'p:' || pe.id::text)
           union all
           select 2, al.nome, jsonb_build_object('chave', 'a:' || al.id::text, 'nome', al.nome, 'aluno', true)
             from alunos al where al.saida is null and al.turma_id is distinct from (select turma_consulentes_id())
              and al.turma_id is distinct from (select turma_oferenda_id())
              and not exists (select 1 from asaas_credito k where k.chave = 'a:' || al.id::text)) x), '[]'::jsonb)
       -- As cobranças de um mês só (mes, meses e cobrancas).
       ) || asaas_cobrancas_mes(p)
   $$`],
  // ================================================== v267: assinaturas mensais por turma (conta Compras)
  // Uma linha por tentativa. 'criando' = reservada antes de chamar o ASAAS (a referência lá é 'assin:<id>'); 'encerrada' =
  // não vale mais no ASAAS (removida ou terminou). Os índices impedem duas em aberto para o mesmo aluno ou o mesmo CPF.
  [1099, `create table if not exists asaas_assinaturas (
     id             uuid primary key default gen_random_uuid(),
     aluno_id       uuid references alunos (id) on delete set null,
     nome           text not null,
     cpf_hash       text not null,
     cliente_id     text not null,
     valor          numeric(10, 2) not null check (valor > 0),
     vencimento     date not null,
     parcelas       int check (parcelas > 0),
     descricao      text not null,
     status         text not null default 'criando' check (status in ('criando', 'criada', 'erro', 'encerrada')),
     asaas_id       text unique,
     erro           text not null default '',
     por            text not null default '',
     criado_em      timestamptz not null default now(),
     atualizado_em  timestamptz not null default now()
   )`],
  [1100, `create unique index if not exists asaas_assinaturas_aluno_aberta on asaas_assinaturas (aluno_id) where status in ('criando', 'criada')`],
  [1101, `create unique index if not exists asaas_assinaturas_cpf_aberta on asaas_assinaturas (cpf_hash) where status in ('criando', 'criada')`],
  // As turmas com aluno ativo (sem Consulentes e Oferenda).
  [1102, `create or replace function assinaturas_turmas(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'nome', x.nome, 'total', x.total) order by lower(x.nome)), '[]'::jsonb)
       from (select t.id, t.nome, count(*) as total from turmas_alunos t join alunos a on a.turma_id = t.id and a.saida is null
              where t.removida_em is null and t.id is distinct from (select turma_consulentes_id()) and t.id is distinct from (select turma_oferenda_id())
              group by t.id, t.nome) x
   $$`],
  // p = { alunoId, nome, hash, cliente, valor, vencimento, parcelas?, descricao, por } → { id } ou { ocupado: true } (já há uma em aberto)
  [1104, `create or replace function assinatura_reservar(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_id uuid;
   begin
     insert into asaas_assinaturas (aluno_id, nome, cpf_hash, cliente_id, valor, vencimento, parcelas, descricao, por)
     values ((p ->> 'alunoId')::uuid, p ->> 'nome', p ->> 'hash', p ->> 'cliente', (p ->> 'valor')::numeric, (p ->> 'vencimento')::date,
             (p ->> 'parcelas')::int, p ->> 'descricao', coalesce(p ->> 'por', ''))
     returning id into v_id;
     return jsonb_build_object('id', v_id);
   exception when unique_violation then
     return jsonb_build_object('ocupado', true);
   end;
   $$`],
  // p = { id, status: 'criada' | 'erro' | 'encerrada', asaasId?, erro? } — só sai de 'criando'; 'encerrada', só de 'criada'.
  [1105, `create or replace function assinatura_resultado(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update asaas_assinaturas set status = p ->> 'status', asaas_id = coalesce(p ->> 'asaasId', asaas_id),
            erro = left(coalesce(p ->> 'erro', ''), 300), atualizado_em = now()
      where id = (p ->> 'id')::uuid and status = case when p ->> 'status' = 'encerrada' then 'criada' else 'criando' end;
     return jsonb_build_object('ok', found);
   end;
   $$`],
  // ================================================== v268: assinaturas — a linha em aberto vale para o CPF, não só para o aluno
  // p = { turmaId, ids? } — os alunos ativos da turma, com o CPF cifrado e a última tentativa: a em aberto (dele ou de outro
  // cadastro com o mesmo CPF; outro = o nome desse cadastro) ou, sem ela, a mais nova dele. idade: segundos desde a última mudança.
  [1106, `create or replace function assinaturas_alunos(p jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'nome', a.nome, 'cifrado', c.cifrado, 'registro', r.j) order by lower(a.nome)), '[]'::jsonb)
       from alunos a
       left join alunos_cpf c on c.aluno_id = a.id
       left join lateral (select jsonb_build_object('id', s.id, 'status', s.status, 'cliente', s.cliente_id, 'asaasId', s.asaas_id, 'valor', s.valor,
                                   'vencimento', s.vencimento, 'parcelas', s.parcelas, 'descricao', s.descricao, 'erro', s.erro,
                                   'outro', case when s.aluno_id is distinct from a.id then s.nome end,
                                   'idade', extract(epoch from now() - s.atualizado_em)::int) as j
                            from asaas_assinaturas s
                           where s.aluno_id = a.id or (s.cpf_hash = c.hash and s.status in ('criando', 'criada'))
                           order by (s.status in ('criando', 'criada')) desc, (s.aluno_id is not distinct from a.id) desc, s.criado_em desc limit 1) r on true
      where a.saida is null and a.turma_id = (p ->> 'turmaId')::uuid
        and a.turma_id is distinct from (select turma_consulentes_id()) and a.turma_id is distinct from (select turma_oferenda_id())
        and (p -> 'ids' is null or a.id::text in (select jsonb_array_elements_text(p -> 'ids')))
   $$`],
  // ================================================== v269: assinaturas — o modelo do formulário
  // → { valorMensalidade (o da Transparência; 0 = não cobra), modelo: { valor, descricao, parcelas (null = sem fim) } | null }
  [1107, `create or replace function assinaturas_config(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object(
       'valorMensalidade', coalesce((select (valor::jsonb ->> 'valorMensalidade')::numeric from sistema where chave = 'transparencia'), 0),
       'modelo', (select valor::jsonb from sistema where chave = 'assinaturas_modelo'))
   $$`],
  // p = { modelo } — um só, para todos que geram.
  [1108, `create or replace function assinaturas_modelo_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into sistema (chave, valor) values ('assinaturas_modelo', (p -> 'modelo')::text) on conflict (chave) do update set valor = excluded.valor;
     return p -> 'modelo';
   end;
   $$`],
  // ================================================== v270: menos consultas ao ASAAS
  // Uma leitura dos atrasos por vez: reserva por 30 s (a função da Vercel vive no máximo 15 s). → { ok } (ok: este pedido lê)
  [1109, `create or replace function atrasos_reservar(p jsonb default '{}'::jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into sistema (chave, valor) values ('asaas2_lendo', now()::text)
     on conflict (chave) do update set valor = excluded.valor where sistema.valor::timestamptz < now() - interval '30 seconds';
     return jsonb_build_object('ok', found);
   end;
   $$`],
  // Cobranças pendentes da pessoa para perguntar ao ASAAS: cada uma no máximo a cada p.segundos (2 min se não vier), como
  // nas Compras (guias_conferir_pendentes). p = { chave, segundos? }
  [1110, `create or replace function oraculo_pendentes(p jsonb)
   returns jsonb language sql as $$
     with u as (
       update asaas_cobrancas b set conferido_em = now()
         from oraculo_consultas c
        where c.id = b.oraculo_id and c.chave = p ->> 'chave' and b.status = 'pendente' and b.asaas_id is not null
          and (b.conferido_em is null or b.conferido_em < now() - make_interval(secs => coalesce((p ->> 'segundos')::int, 120)))
       returning b.id, b.asaas_id)
     select coalesce(jsonb_agg(jsonb_build_object('id', id, 'asaasId', asaas_id)), '[]'::jsonb) from u
   $$`],
  [1111, `create or replace function ebook_pendentes(p jsonb)
   returns jsonb language sql as $$
     with u as (
       update asaas_cobrancas b set conferido_em = now()
         from ebook_compras c
        where c.id = b.ebook_id and c.chave = p ->> 'chave' and b.status = 'pendente' and b.asaas_id is not null
          and (b.conferido_em is null or b.conferido_em < now() - make_interval(secs => coalesce((p ->> 'segundos')::int, 120)))
       returning b.id, b.asaas_id)
     select coalesce(jsonb_agg(jsonb_build_object('id', id, 'asaasId', asaas_id)), '[]'::jsonb) from u
   $$`],
  // Compras em aberto da pessoa para perguntar ao ASAAS: as 5 mais recentes dos últimos 30 dias. No primeiro dia do link, ou com
  // p.agora (janela de pagamento e Atualizar), cada uma no máximo a cada 2 minutos; depois, a cada 6 horas (o webhook avisa antes).
  // p = { chave, agora? } → [{ asaasId, conta }] (e já marca como conferidas agora)
  [1112, `create or replace function guias_conferir_pendentes(p jsonb)
   returns jsonb language sql as $$
     with u as (
       update asaas_cobrancas set conferido_em = now()
        where id in (select c.id from asaas_cobrancas c
                      where c.chave = p ->> 'chave' and c.status in ('pendente', 'vencida') and c.asaas_id is not null
                        and c.oraculo_id is null and c.ebook_id is null and c.amaci_id is null
                        and c.criado_em > now() - interval '30 days'
                        and (c.conferido_em is null or c.conferido_em < now() - case
                              when coalesce((p ->> 'agora')::boolean, false) or c.criado_em > now() - interval '1 day' then interval '2 minutes'
                              else interval '6 hours' end)
                      order by c.criado_em desc limit 5)
       returning asaas_id, conta)
     select coalesce(jsonb_agg(jsonb_build_object('asaasId', asaas_id, 'conta', conta)), '[]'::jsonb) from u
   $$`],
  // ================================================== v281: assinaturas — excluir clientes repetidos do ASAAS
  // Quem comprava com o cliente que vai ser excluído passa a usar o que fica (mesmo CPF).   p = { conta, de, para }
  [1165, `create or replace function asaas_cliente_trocar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update asaas_clientes set cliente_id = p ->> 'para' where conta = p ->> 'conta' and cliente_id = p ->> 'de';
     return '{}'::jsonb;
   end;
   $$`],
  // ================================================== v283: atrasadas e a vencer com os itens do pedido das Compras
  // O ASAAS só tem "pedido nº X": os itens saem das linhas ligadas à cobrança do app (referencia). null = não é das Compras.
  [1166, `create or replace function atrasos_itens(p_referencia text)
   returns jsonb language sql stable as $$
     select jsonb_agg(jsonb_build_object('descricao', l.descricao, 'quantidade', l.quantidade, 'valor', (l.valor * l.quantidade)::float8) order by l.criado_em, l.descricao)
       from guias_linhas l
      where l.pago_em is null
        and l.cobranca_id = case when p_referencia ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then p_referencia::uuid end
   $$`],
  // nomeCompleto: o do Perfil; sem ele, o do cliente no ASAAS (só de quem está ligado: sem ligação, o nome já é esse).
  // As duas listas vêm com o nome, o telefone, a turma e se estão ligadas a alguém (as sem ligação também vêm: só o admin vê).
  [1167, `create or replace function atrasos_ler(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object(
       'atualizadoEm', (select to_char(valor::timestamptz at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') from sistema where chave = 'asaas2_atualizado'),
       'aVencer', coalesce((select jsonb_agg(jsonb_build_object(
           'id', v.id, 'conta', v.conta, 'pessoaId', v.pessoa_id, 'alunoId', al.id, 'ligado', pe.id is not null or al.id is not null,
           'turmaId', al.turma_id, 'turmaNome', t.nome,
           'nome', coalesce(pe.nome, al.nome, x.nome),
           'nomeCompleto', case when pe.id is not null or al.id is not null then coalesce(nullif(btrim(pe.perfil -> 'info' ->> 'nome'), ''), nullif(btrim(al.perfil -> 'info' ->> 'nome'), ''), nullif(x.nome, '')) end,
           'telefone', coalesce(nullif(pe.perfil -> 'info' ->> 'celular', ''), nullif(al.perfil -> 'info' ->> 'celular', ''), x.telefone),
           'valor', v.valor::float8, 'vencimento', v.vencimento, 'descricao', v.descricao, 'link', v.link, 'itens', atrasos_itens(x.referencia))
           order by v.vencimento nulls last, lower(coalesce(pe.nome, al.nome, x.nome)))
         from atrasos_a_vencer() v
         join asaas2_atrasos x on x.conta = v.conta and x.id = v.id
         left join pessoas pe on pe.id = v.pessoa_id and pe.saida is null
         left join alunos al on al.id = v.aluno_id and al.apagado_em is null and pe.id is null
         left join turmas_alunos t on t.id = al.turma_id), '[]'::jsonb),
       'itens', coalesce((select jsonb_agg(jsonb_build_object(
           'id', a.id, 'conta', a.conta, 'pessoaId', a.pessoa_id, 'alunoId', al.id, 'ligado', pe.id is not null or al.id is not null,
           'turmaId', al.turma_id, 'turmaNome', t.nome,
           'nome', coalesce(pe.nome, al.nome, a.nome),
           'nomeCompleto', case when pe.id is not null or al.id is not null then coalesce(nullif(btrim(pe.perfil -> 'info' ->> 'nome'), ''), nullif(btrim(al.perfil -> 'info' ->> 'nome'), ''), nullif(x.nome, '')) end,
           'telefone', coalesce(nullif(pe.perfil -> 'info' ->> 'celular', ''), nullif(al.perfil -> 'info' ->> 'celular', ''), a.telefone),
           'valor', a.valor::float8, 'vencimento', a.vencimento, 'descricao', a.descricao, 'link', a.link, 'itens', atrasos_itens(x.referencia))
           order by a.vencimento nulls last, lower(coalesce(pe.nome, al.nome, a.nome)))
         from atrasos_validos() a
         join asaas2_atrasos x on x.conta = a.conta and x.id = a.id
         left join pessoas pe on pe.id = a.pessoa_id and pe.saida is null
         left join alunos al on al.id = a.aluno_id and al.apagado_em is null and pe.id is null
         left join turmas_alunos t on t.id = al.turma_id), '[]'::jsonb))
   $$`],
];
