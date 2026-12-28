// Migrações: Oráculo.
// Cada item é [N, comando]; N é a posição na lista MIGRACOES (db/esquema.js junta as áreas na ordem de N).

export default [
  // Limite de consultas sem login (Criar cadastro, e-mail/celular que não existe no login), por IP (guardado só o hash).
  // p = { chave, max, minutos }: conta mais uma; a janela começa na primeira consulta. Devolve { ok, restantes }.
  [452, `create table if not exists consultas_limite (
     chave      text primary key,
     total      integer not null default 0,
     desde      timestamptz not null default now()
   )`],
  [453, `create or replace function consulta_contar(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_total int; v_max int := coalesce((p ->> 'max')::int, 10);
   begin
     delete from consultas_limite where desde < now() - interval '1 day';
     insert into consultas_limite (chave, total, desde) values (p ->> 'chave', 1, now())
     on conflict (chave) do update set
       total = case when consultas_limite.desde < now() - make_interval(mins => coalesce((p ->> 'minutos')::int, 60)) then 1
                    else consultas_limite.total + 1 end,
       desde = case when consultas_limite.desde < now() - make_interval(mins => coalesce((p ->> 'minutos')::int, 60)) then now()
                    else consultas_limite.desde end
     returning total into v_total;
     return jsonb_build_object('ok', v_total <= v_max, 'restantes', greatest(v_max - v_total, 0));
   end;
   $$`],
  // ---------- v181: Oráculo de Maria Mulambo (agenda de consultas pagas) ----------
  // Uma linha por consulta. 'reservada' segura o horário até expira_em (15 min ao tocar em Confirmar; 30 min depois de
  // gerar o link); o pagamento confirmado (gatilho na cobrança) vira 'confirmada'. Pago depois de a reserva vencer e com
  // o horário já tomado vira 'conflito': a pessoa escolhe outro horário sem pagar de novo. A agenda (horários, dias,
  // limite por dia, valor) fica em sistema.oraculo_config; os bloqueios da admin, em oraculo_bloqueios (hora '' = dia todo).
  [655, `create table if not exists oraculo_consultas (
     id               uuid primary key default gen_random_uuid(),
     chave            text not null,
     data             date not null,
     hora             text not null check (hora ~ '^[0-2][0-9]:[0-5][0-9]$'),
     status           text not null default 'reservada' check (status in ('reservada', 'confirmada', 'conflito', 'cancelada', 'expirada')),
     expira_em        timestamptz,
     nome             text not null default '',
     nascimento       text not null default '',
     mae              text not null default '',
     whatsapp         text not null default '',
     presencial       text not null default '' check (presencial in ('', 'pedido', 'aceito', 'recusado', 'pago')),
     presencial_valor numeric(10, 2),
     motivo           text not null default '',
     avisar           boolean not null default false,
     criado_em        timestamptz not null default now(),
     pago_em          timestamptz,
     cancelado_em     timestamptz
   )`],
  [656, `create index if not exists oraculo_consultas_data on oraculo_consultas (data, hora)`],
  [657, `create index if not exists oraculo_consultas_chave on oraculo_consultas (chave, criado_em desc)`],
  [658, `create table if not exists oraculo_bloqueios (
     data  date not null,
     hora  text not null default '',
     primary key (data, hora)
   )`],
  [664, `create or replace function oraculo_publicado(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select to_jsonb(coalesce((select valor = 'true' from sistema where chave = 'oraculo_publicado'), false))
   $$`],
  [665, `create or replace function oraculo_publicar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into sistema (chave, valor) values ('oraculo_publicado', case when (p ->> 'publicado')::boolean then 'true' else 'false' end)
     on conflict (chave) do update set valor = excluded.valor;
     return oraculo_publicado();
   end;
   $$`],
  [666, `create or replace function oraculo_config()
   returns jsonb language sql stable as $$
     select coalesce((select valor::jsonb from sistema where chave = 'oraculo_config'), '{}'::jsonb)
   $$`],
  [667, `create or replace function oraculo_hoje()
   returns date language sql stable as $$ select (now() at time zone 'America/Sao_Paulo')::date $$`],
  [668, `create or replace function oraculo_agora_hora()
   returns text language sql stable as $$ select to_char(now() at time zone 'America/Sao_Paulo', 'HH24:MI') $$`],
  // A consulta ocupa o horário: confirmada, ou reservada ainda segura.
  [669, `create or replace function oraculo_ocupa(c oraculo_consultas)
   returns boolean language sql stable as $$
     select c.status = 'confirmada' or (c.status = 'reservada' and c.expira_em > now())
   $$`],
  [670, `create or replace function oraculo_expirar()
   returns void language sql as $$
     update oraculo_consultas set status = 'expirada' where status = 'reservada' and expira_em < now()
   $$`],
  // Nome completo e celular do cadastro de quem está logado (pessoa, aluno ou usuário sem cadastro).
  [671, `create or replace function oraculo_contato(p_chave text)
   returns jsonb language sql stable as $$
     select coalesce(
       (select jsonb_build_object('nome', coalesce(nullif(btrim(perfil -> 'info' ->> 'nome'), ''), nome), 'celular', coalesce(perfil -> 'info' ->> 'celular', ''))
          from pessoas where left(p_chave, 2) = 'p:' and id::text = substr(p_chave, 3)),
       (select jsonb_build_object('nome', coalesce(nullif(btrim(perfil -> 'info' ->> 'nome'), ''), nome), 'celular', coalesce(perfil -> 'info' ->> 'celular', ''))
          from alunos where left(p_chave, 2) = 'a:' and id::text = substr(p_chave, 3)),
       (select jsonb_build_object('nome', nome, 'celular', '') from usuarios where left(p_chave, 2) = 'u:' and id::text = substr(p_chave, 3)),
       jsonb_build_object('nome', '', 'celular', ''))
   $$`],
  // p = { id, chave, nome, nascimento, mae, whatsapp, presencial } — os dados do formulário (antes de gerar o link).
  [673, `create or replace function oraculo_dados(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update oraculo_consultas set nome = p ->> 'nome', nascimento = p ->> 'nascimento', mae = p ->> 'mae', whatsapp = p ->> 'whatsapp',
            presencial = case when coalesce((p ->> 'presencial')::boolean, false) then 'pedido' else '' end
      where id = (p ->> 'id')::uuid and chave = p ->> 'chave' and status = 'reservada' and expira_em > now();
     if not found then raise exception 'Sua reserva expirou. Escolha o horário de novo.'; end if;
     return jsonb_build_object('ok', true);
   end;
   $$`],
  // p = { id, chave, nome, tipo: 'consulta' | 'presencial' } — prende a cobrança antes de chamar o ASAAS. O valor sai daqui
  // (da agenda ou da taxa que a admin aceitou), nunca do navegador. Já existe uma pendente: devolve { existe }.
  [674, `create or replace function oraculo_cobranca_reservar(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v oraculo_consultas%rowtype;
     v_tipo text := p ->> 'tipo';
     v_valor numeric;
     v_id uuid;
   begin
     if (select count(*) from asaas_cobrancas where chave = p ->> 'chave' and criado_em > now() - interval '1 hour') >= 20 then
       raise exception 'Muitos links de pagamento em pouco tempo. Tente de novo mais tarde.';
     end if;
     select * into v from oraculo_consultas where id = (p ->> 'id')::uuid and chave = p ->> 'chave' for update;
     if not found then raise exception 'Consulta não encontrada.'; end if;
     if exists (select 1 from asaas_cobrancas where oraculo_id = v.id and oraculo_tipo = v_tipo and status in ('criando', 'pendente', 'paga')) then
       return jsonb_build_object('existe', true);
     end if;
     if v_tipo = 'consulta' then
       if v.status <> 'reservada' or v.expira_em <= now() then raise exception 'Sua reserva expirou. Escolha o horário de novo.'; end if;
       if v.nascimento = '' or v.mae = '' then raise exception 'Preencha a data de nascimento e o nome da mãe.'; end if;
       v_valor := coalesce((oraculo_config() ->> 'valor')::numeric, 290);
       update oraculo_consultas set expira_em = now() + interval '30 minutes' where id = v.id;
     elsif v_tipo = 'presencial' then
       if v.status <> 'confirmada' or v.presencial <> 'aceito' or coalesce(v.presencial_valor, 0) <= 0 then
         raise exception 'A taxa do atendimento presencial não está disponível.';
       end if;
       v_valor := v.presencial_valor;
     else
       raise exception 'Tipo de cobrança inválido.';
     end if;
     insert into asaas_cobrancas (chave, nome, pedido, valor, conta, oraculo_id, oraculo_tipo)
     values (p ->> 'chave', p ->> 'nome', 0, v_valor, 'A', v.id, v_tipo) returning id into v_id;
     return jsonb_build_object('id', v_id, 'valor', v_valor);
   end;
   $$`],
  // A cobrança do Oráculo virou paga (webhook ou a conferência da tela): confirma a consulta ou o presencial e marca para
  // avisar (notificação). Pago com a reserva vencida: confirma se o horário ainda está livre e não passou; senão, conflito.
  [675, `create or replace function oraculo_cobranca_paga()
   returns trigger language plpgsql as $$
   declare v oraculo_consultas%rowtype;
   begin
     if new.status <> 'paga' or old.status = 'paga' then return new; end if;
     select * into v from oraculo_consultas where id = new.oraculo_id for update;
     if not found then return new; end if;
     if new.oraculo_tipo = 'presencial' then
       update oraculo_consultas set presencial = 'pago', avisar = true where id = v.id;
     elsif v.status <> 'confirmada' then
       update oraculo_consultas set pago_em = now(), avisar = true,
         status = case
           when v.status = 'reservada' and v.expira_em > now() then 'confirmada'
           when (v.data > oraculo_hoje() or (v.data = oraculo_hoje() and v.hora > oraculo_agora_hora()))
                and not exists (select 1 from oraculo_consultas c where c.data = v.data and c.hora = v.hora and c.id <> v.id and oraculo_ocupa(c)) then 'confirmada'
           else 'conflito' end
        where id = v.id;
     end if;
     return new;
   end;
   $$`],
  // No retorno do webhook (aba ASAAS), a cobrança do Oráculo não tem itens: não é "conferir", é paga.
  [678, `create or replace function oraculo_evento_resultado()
   returns trigger language plpgsql as $$
   begin
     if new.resultado like 'paga, mas %' and exists (select 1 from asaas_cobrancas where id = new.cobranca_id and oraculo_id is not null) then
       new.resultado := 'paga (Oráculo)';
     end if;
     return new;
   end;
   $$`],
  // Consultas pagas ainda não avisadas: marca como avisadas e devolve quantas e os aparelhos inscritos.
  [681, `create or replace function oraculo_avisos(p jsonb default '{}'::jsonb)
   returns jsonb language plpgsql as $$
   declare v_n int;
   begin
     update oraculo_consultas set avisar = false where avisar;
     get diagnostics v_n = row_count;
     return jsonb_build_object('pagos', v_n,
       'inscricoes', case when v_n > 0 then coalesce((select jsonb_agg(endpoint) from push_inscricoes), '[]'::jsonb) else '[]'::jsonb end);
   end;
   $$`],
  // A cobrança pendente da consulta (a tela pergunta ao ASAAS se já foi paga).
  [682, `create or replace function oraculo_pendentes(p jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'asaasId', b.asaas_id)), '[]'::jsonb)
       from asaas_cobrancas b join oraculo_consultas c on c.id = b.oraculo_id
      where b.status = 'pendente' and b.asaas_id is not null
        and (c.chave = p ->> 'chave' or (p ->> 'id') is not null) and (p ->> 'id' is null or c.id = (p ->> 'id')::uuid)
   $$`],
  // ---------- admin do Oráculo ----------
  [683, `create or replace function oraculo_config_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into sistema (chave, valor) values ('oraculo_config', (p -> 'config')::text)
     on conflict (chave) do update set valor = excluded.valor;
     return jsonb_build_object('ok', true);
   end;
   $$`],
  // p = { data, hora ('' = dia todo), bloquear }
  [684, `create or replace function oraculo_bloqueio(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if coalesce((p ->> 'bloquear')::boolean, false) then
       insert into oraculo_bloqueios (data, hora) values ((p ->> 'data')::date, coalesce(p ->> 'hora', '')) on conflict do nothing;
     else
       delete from oraculo_bloqueios where data = (p ->> 'data')::date and hora = coalesce(p ->> 'hora', '');
     end if;
     delete from oraculo_bloqueios where data < oraculo_hoje() - 1;
     return jsonb_build_object('ok', true);
   end;
   $$`],
  // p = { id, motivo, chave? } — cancela (com chave: a própria pessoa desistindo de uma reserva ainda não paga).
  // Devolve a consulta (para a mensagem) e as cobranças pendentes, que o servidor cancela no ASAAS.
  [685, `create or replace function oraculo_cancelar(p jsonb)
   returns jsonb language plpgsql as $$
   declare v oraculo_consultas%rowtype;
   begin
     select * into v from oraculo_consultas where id = (p ->> 'id')::uuid and (p ->> 'chave' is null or chave = p ->> 'chave') for update;
     if not found then raise exception 'Consulta não encontrada.'; end if;
     if p ->> 'chave' is not null and v.status <> 'reservada' then raise exception 'Para cancelar uma consulta paga, fale com a casa.'; end if;
     if v.status not in ('reservada', 'confirmada', 'conflito') then raise exception 'Esta consulta já não está marcada.'; end if;
     update oraculo_consultas set status = 'cancelada', motivo = coalesce(p ->> 'motivo', ''), cancelado_em = now() where id = v.id returning * into v;
     return jsonb_build_object('consulta', oraculo_json(v, false),
       'pendentes', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'asaasId', asaas_id)) from asaas_cobrancas where oraculo_id = v.id and status = 'pendente'), '[]'::jsonb));
   end;
   $$`],
  // p = { id, chave } — a pessoa pede atendimento presencial depois de marcar.
  [686, `create or replace function oraculo_presencial_pedir(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update oraculo_consultas set presencial = 'pedido'
      where id = (p ->> 'id')::uuid and chave = p ->> 'chave' and status = 'confirmada' and presencial = '';
     if not found then raise exception 'Não dá para pedir o atendimento presencial nesta consulta.'; end if;
     return jsonb_build_object('ok', true);
   end;
   $$`],
  // p = { id, aceitar, valor } — a admin responde ao pedido de presencial (aceitar com a taxa a mais).
  [687, `create or replace function oraculo_presencial_responder(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update oraculo_consultas set presencial = case when (p ->> 'aceitar')::boolean then 'aceito' else 'recusado' end,
            presencial_valor = case when (p ->> 'aceitar')::boolean then (p ->> 'valor')::numeric end
      where id = (p ->> 'id')::uuid and presencial in ('pedido', 'aceito', 'recusado') and status in ('reservada', 'confirmada')
        and not exists (select 1 from asaas_cobrancas where oraculo_id = (p ->> 'id')::uuid and oraculo_tipo = 'presencial' and status in ('criando', 'pendente', 'paga'));
     if not found then raise exception 'Não dá para mudar a resposta: o pedido não existe ou a taxa já foi gerada.'; end if;
     return jsonb_build_object('ok', true);
   end;
   $$`],
  // p = { endpoint, chave } inscreve o aparelho; { endpoint, remover } tira.

  // ---------- v182: oraculo_avisos recebe o jsonb do db.rpc ----------
  // A v181 criou a função sem parâmetro; o db.rpc sempre manda um jsonb, então o aviso de consulta paga falhava (a
  // consulta era confirmada, só a notificação não saía). A de cima já recebe p; esta tira a antiga.
  [688, `drop function if exists oraculo_avisos()`],
  // ---------- v183: agenda da admin do Oráculo (compromissos manuais) ----------
  // Compromisso que a admin põe na agenda (consulta marcada por telefone, um evento): início e fim, nome, telefone e
  // anotação. Ocupa os horários de consulta que encosta (o cliente não agenda por cima), sem contar no limite do dia.
  [689, `create table if not exists oraculo_eventos (
     id         uuid primary key default gen_random_uuid(),
     data       date not null,
     inicio     text not null check (inicio ~ '^[0-2][0-9]:[0-5][0-9]$'),
     fim        text not null check (fim ~ '^[0-2][0-9]:[0-5][0-9]$'),
     nome       text not null,
     telefone   text not null default '',
     nota       text not null default '',
     criado_em  timestamptz not null default now(),
     check (fim > inicio)
   )`],
  [690, `create index if not exists oraculo_eventos_data on oraculo_eventos (data, inicio)`],
  // p = { id?, data, inicio, fim, nome, telefone, nota } — grava (sem id: cria) o compromisso. Já validado no servidor.
  [694, `create or replace function oraculo_evento_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if nullif(p ->> 'id', '') is null then
       insert into oraculo_eventos (data, inicio, fim, nome, telefone, nota)
       values ((p ->> 'data')::date, p ->> 'inicio', p ->> 'fim', p ->> 'nome', coalesce(p ->> 'telefone', ''), coalesce(p ->> 'nota', ''));
     else
       update oraculo_eventos set data = (p ->> 'data')::date, inicio = p ->> 'inicio', fim = p ->> 'fim', nome = p ->> 'nome',
              telefone = coalesce(p ->> 'telefone', ''), nota = coalesce(p ->> 'nota', '')
        where id = (p ->> 'id')::uuid;
       if not found then raise exception 'Compromisso não encontrado.'; end if;
     end if;
     delete from oraculo_eventos where data < oraculo_hoje() - 400;
     return jsonb_build_object('ok', true);
   end;
   $$`],
  [695, `create or replace function oraculo_evento_excluir(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     delete from oraculo_eventos where id = (p ->> 'id')::uuid;
     return jsonb_build_object('ok', true);
   end;
   $$`],
  // ---------- v192: Oráculo — a pessoa corrige os próprios dados depois de reservar ----------
  // p = { id, chave, nome, nascimento, mae, whatsapp } — reserva ainda segura (aguardando pagamento), consulta marcada ou
  // em conflito. Não mexe no horário, no pagamento nem no pedido de presencial.
  [749, `create or replace function oraculo_dados_editar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update oraculo_consultas set nome = p ->> 'nome', nascimento = p ->> 'nascimento', mae = p ->> 'mae', whatsapp = p ->> 'whatsapp'
      where id = (p ->> 'id')::uuid and chave = p ->> 'chave'
        and (status in ('confirmada', 'conflito') or (status = 'reservada' and expira_em > now()));
     if not found then raise exception 'Não dá para editar os dados desta consulta.'; end if;
     return jsonb_build_object('ok', true);
   end;
   $$`],
  // p = { de, ate, bloquear } — bloqueia (ou libera) o dia todo em cada dia do período (férias, viagem). v196.
  [773, `create or replace function oraculo_bloqueio_periodo(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if coalesce((p ->> 'bloquear')::boolean, false) then
       insert into oraculo_bloqueios (data, hora)
       select d::date, '' from generate_series((p ->> 'de')::date, (p ->> 'ate')::date, interval '1 day') d
       on conflict do nothing;
     else
       delete from oraculo_bloqueios where hora = '' and data between (p ->> 'de')::date and (p ->> 'ate')::date;
     end if;
     delete from oraculo_bloqueios where data < oraculo_hoje() - 1;
     return jsonb_build_object('ok', true);
   end;
   $$`],
  // Agenda do Oráculo assinada no calendário do celular (v197). A chave secreta do link fica em sistema; p = { nova? }
  // troca a chave (o link antigo para de funcionar) e devolve a atual ('' = ainda não gerada).
  [774, `create or replace function oraculo_agenda_chave(p jsonb default '{}'::jsonb)
   returns jsonb language plpgsql as $$
   begin
     if coalesce(p ->> 'nova', '') <> '' then
       insert into sistema (chave, valor) values ('oraculo_agenda_chave', p ->> 'nova')
       on conflict (chave) do update set valor = excluded.valor;
     end if;
     return to_jsonb(coalesce((select valor from sistema where chave = 'oraculo_agenda_chave'), ''));
   end;
   $$`],
  // p = { id?, tipo, titulo, descricao, valor (null no link sem valor e no aviso), link, visivel, popup, capa? ('' apaga) }.
  // O tipo não muda em PDF com compra. O aviso só existe no popup: Visível acompanha o Destaque.
  // ================================================== v213: Carta do dia (aba Diário, dia de gira)
  // A carta tirada fica no próprio dia do diário (dados.carta). Aqui só o interruptor do root: começa desligado.
  [829, `create or replace function cartas_publicada(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select to_jsonb(coalesce((select valor = 'true' from sistema where chave = 'cartas_publicada'), false))
   $$`],
  [830, `create or replace function cartas_publicar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into sistema (chave, valor) values ('cartas_publicada', case when (p ->> 'publicada')::boolean then 'true' else 'false' end)
     on conflict (chave) do update set valor = excluded.valor;
     return cartas_publicada();
   end;
   $$`],
  [863, `create or replace function oraculo_evento_resultado()
   returns trigger language plpgsql as $$
   begin
     if new.resultado like 'paga, mas %' then
       if exists (select 1 from asaas_cobrancas where id = new.cobranca_id and oraculo_id is not null) then new.resultado := 'paga (Oráculo)';
       elsif exists (select 1 from asaas_cobrancas where id = new.cobranca_id and ebook_id is not null) then new.resultado := 'paga (E-book)';
       elsif exists (select 1 from asaas_cobrancas where id = new.cobranca_id and amaci_id is not null) then new.resultado := 'paga (Amaci)';
       end if;
     end if;
     return new;
   end;
   $$`],
  // ================================================== v242: aviso da consulta marcada pelo WhatsApp
  // marcada_em: quando a consulta ficou marcada neste dia e horário (pagou ou reagendou). Consulta de antes fica sem.
  [986, `alter table oraculo_consultas add column if not exists marcada_em timestamptz`],
  [987, `create or replace function oraculo_marcada()
   returns trigger language plpgsql as $$
   begin
     if new.status = 'confirmada' and (old.status <> 'confirmada' or new.data <> old.data or new.hora <> old.hora) then
       new.marcada_em := now();
     end if;
     return new;
   end;
   $$`],
  [988, `create or replace trigger oraculo_marcada_tg before update on oraculo_consultas for each row execute function oraculo_marcada()`],
  // p = { casa, dia? } — consultas marcadas ainda sem o aviso. Sem dia: as marcadas nas últimas 2 horas (ligar o aviso não
  // manda para as antigas). Com dia: o lembrete das consultas daquele dia. ref: a do aviso em notificacoes (não repete).
  [989, `create or replace function oraculo_whats_pendentes(p jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(jsonb_build_object('ref', x.ref, 'nome', x.nome, 'whatsapp', x.whatsapp,
              'data', to_char(x.data, 'YYYY-MM-DD'), 'hora', x.hora, 'presencial', x.presencial) order by x.hora), '[]'::jsonb)
       from (select c.*, 'oraculo:' || c.id || case when p ->> 'dia' is null then ':marcada:' || floor(extract(epoch from c.marcada_em))::bigint
                           else ':lembrete:' || c.data || ':' || c.hora end as ref
               from oraculo_consultas c
              where c.status = 'confirmada' and c.data >= oraculo_hoje()
                and case when p ->> 'dia' is null then c.marcada_em > now() - interval '2 hours' else c.data = (p ->> 'dia')::date end) x
      where not exists (select 1 from notificacoes n where n.casa = p ->> 'casa' and n.ref = x.ref)
   $$`],
  // ================================================== v265: duração da consulta (sistema.oraculo_config.duracao, padrão 60)
  // Cada consulta guarda a duração de quando foi reservada (ou reagendada): mudar a agenda não mexe nas marcadas.
  [1085, `alter table oraculo_consultas add column if not exists duracao int not null default 60 check (duracao between 5 and 480)`],
  // 'HH:MM' + minutos; depois da meia-noite, fica em 24:00 para comparar como texto.
  [1086, `create or replace function oraculo_fim(h text, m int)
   returns text language sql immutable as $$
     select case when x >= 1440 then '24:00' else lpad((x / 60)::text, 2, '0') || ':' || lpad((x % 60)::text, 2, '0') end
       from (select left(h, 2)::int * 60 + right(h, 2)::int + m as x) q
   $$`],
  // A consulta para a tela. pix: manda o QR das cobranças pendentes (só para a própria pessoa).
  [1087, `create or replace function oraculo_json(c oraculo_consultas, pix boolean)
   returns jsonb language sql stable as $$
     select jsonb_build_object('id', c.id, 'data', c.data, 'hora', c.hora, 'duracao', c.duracao, 'status', c.status, 'expiraEm', c.expira_em,
       'nome', c.nome, 'nascimento', c.nascimento, 'mae', c.mae, 'whatsapp', c.whatsapp,
       'presencial', c.presencial, 'presencialValor', c.presencial_valor, 'motivo', c.motivo,
       'criadoEm', c.criado_em, 'pagoEm', c.pago_em, 'canceladoEm', c.cancelado_em,
       'cobrancas', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'tipo', b.oraculo_tipo, 'valor', b.valor, 'status', b.status,
             'link', b.link, 'criadoEm', b.criado_em, 'pagoEm', b.pago_em,
             'pixPayload', case when pix and b.status = 'pendente' then b.pix_payload end,
             'pixImagem', case when pix and b.status = 'pendente' then b.pix_imagem end) order by b.criado_em)
           from asaas_cobrancas b where b.oraculo_id = c.id and b.status in ('criando', 'pendente', 'paga', 'estornada')), '[]'::jsonb))
   $$`],
  // Pago com a reserva vencida: o horário só está livre se nenhuma outra consulta encosta nele. Substitui a 675 (o gatilho nasce com ela).
  [1088, `create or replace function oraculo_cobranca_paga()
   returns trigger language plpgsql as $$
   declare v oraculo_consultas%rowtype;
   begin
     if new.status <> 'paga' or old.status = 'paga' then return new; end if;
     select * into v from oraculo_consultas where id = new.oraculo_id for update;
     if not found then return new; end if;
     if new.oraculo_tipo = 'presencial' then
       update oraculo_consultas set presencial = 'pago', avisar = true where id = v.id;
     elsif v.status <> 'confirmada' then
       update oraculo_consultas set pago_em = now(), avisar = true,
         status = case
           when v.status = 'reservada' and v.expira_em > now() then 'confirmada'
           when (v.data > oraculo_hoje() or (v.data = oraculo_hoje() and v.hora > oraculo_agora_hora()))
                and not exists (select 1 from oraculo_consultas c where c.data = v.data and c.hora < oraculo_fim(v.hora, v.duracao) and oraculo_fim(c.hora, c.duracao) > v.hora
                                  and c.id <> v.id and oraculo_ocupa(c)) then 'confirmada'
           else 'conflito' end
        where id = v.id;
     end if;
     return new;
   end;
   $$`],
  // p = { chave, admin } — tudo o que a aba precisa numa ida: agenda, horários ocupados e compromissos da admin (sem
  // nomes), as consultas da pessoa e, para quem administra, as consultas e os compromissos de todos (de 60 dias atrás em diante).
  [1089, `create or replace function oraculo_tela(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     perform oraculo_expirar();
     return jsonb_build_object(
       'config', oraculo_config(),
       'publicado', oraculo_publicado(),
       'hoje', oraculo_hoje(),
       'bloqueios', coalesce((select jsonb_agg(jsonb_build_object('data', data, 'hora', hora) order by data, hora) from oraculo_bloqueios where data >= oraculo_hoje()), '[]'::jsonb),
       'ocupados', coalesce((select jsonb_agg(jsonb_build_object('data', c.data, 'hora', c.hora, 'duracao', c.duracao)) from oraculo_consultas c where c.data >= oraculo_hoje() and oraculo_ocupa(c)), '[]'::jsonb),
       'tomados', coalesce((select jsonb_agg(jsonb_build_object('data', data, 'inicio', inicio, 'fim', fim)) from oraculo_eventos where data >= oraculo_hoje()), '[]'::jsonb),
       'contato', oraculo_contato(p ->> 'chave'),
       'cliente', exists (select 1 from asaas_clientes where chave = p ->> 'chave' and conta = 'A'),
       'minhas', coalesce((select jsonb_agg(oraculo_json(c, true) order by c.criado_em desc) from oraculo_consultas c
                            where c.chave = p ->> 'chave' and (c.status in ('reservada', 'confirmada', 'conflito') or c.criado_em > now() - interval '30 days')), '[]'::jsonb),
       'todas', case when coalesce((p ->> 'admin')::boolean, false) then
                  coalesce((select jsonb_agg(oraculo_json(c, false) order by c.data, c.hora) from oraculo_consultas c
                             where c.data >= oraculo_hoje() - 60 and c.status <> 'expirada'), '[]'::jsonb) end,
       'eventos', case when coalesce((p ->> 'admin')::boolean, false) then
                  coalesce((select jsonb_agg(jsonb_build_object('id', id, 'data', data, 'inicio', inicio, 'fim', fim, 'nome', nome, 'telefone', telefone, 'nota', nota) order by data, inicio)
                             from oraculo_eventos where data >= oraculo_hoje() - 60), '[]'::jsonb) end);
   end;
   $$`],
  // p = { chave, nome, whatsapp, data, hora, consultaId? } — segura o horário (ou, com consultaId, reagenda a consulta paga).
  // O servidor já conferiu a agenda (dia, horário, bloqueio); aqui a trava do dia garante que dois pedidos juntos não
  // peguem horários que se encontram nem passem do limite do dia, nem caiam em cima de um compromisso da admin.
  [1090, `create or replace function oraculo_reservar(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_data date := (p ->> 'data')::date;
     v_hora text := p ->> 'hora';
     v_id uuid := nullif(p ->> 'consultaId', '')::uuid;
     v oraculo_consultas%rowtype;
     v_limite int := coalesce((oraculo_config() ->> 'limiteDia')::int, 4);
     v_dur int := coalesce((oraculo_config() ->> 'duracao')::int, 60);
   begin
     perform pg_advisory_xact_lock(hashtext('oraculo:' || v_data::text));
     perform oraculo_expirar();
     if v_id is null then
       -- Reserva ainda segura da mesma pessoa: troca o horário dela (não cria outra).
       select * into v from oraculo_consultas where chave = p ->> 'chave' and status = 'reservada' order by criado_em desc limit 1 for update;
       if found then
         if exists (select 1 from asaas_cobrancas where oraculo_id = v.id and status in ('criando', 'pendente')) then
           raise exception 'Você já gerou um link de pagamento. Pague ou cancele esse pedido antes de escolher outro horário.';
         end if;
         v_id := v.id;
       elsif exists (select 1 from oraculo_consultas where chave = p ->> 'chave' and (status = 'conflito' or (status = 'confirmada' and data >= oraculo_hoje()))) then
         raise exception 'Você já tem uma consulta marcada. Para mudar o dia, use Reagendar.';
       end if;
     else
       select * into v from oraculo_consultas where id = v_id and chave = p ->> 'chave' for update;
       if not found then raise exception 'Consulta não encontrada.'; end if;
       if v.status not in ('confirmada', 'conflito') then raise exception 'Só dá para reagendar uma consulta já paga.'; end if;
     end if;
     if exists (select 1 from oraculo_consultas c where c.data = v_data and c.hora < oraculo_fim(v_hora, v_dur) and oraculo_fim(c.hora, c.duracao) > v_hora and c.id is distinct from v_id and oraculo_ocupa(c)) then
       raise exception 'Este horário acabou de ser reservado. Escolha outro.';
     end if;
     if exists (select 1 from oraculo_eventos e where e.data = v_data and e.inicio < oraculo_fim(v_hora, v_dur) and e.fim > v_hora) then
       raise exception 'Este horário acabou de ser reservado. Escolha outro.';
     end if;
     if (select count(*) from oraculo_consultas c where c.data = v_data and c.id is distinct from v_id and oraculo_ocupa(c)) >= v_limite then
       raise exception 'Este dia acabou de lotar. Escolha outro dia.';
     end if;
     if v_id is null then
       insert into oraculo_consultas (chave, data, hora, duracao, nome, whatsapp, expira_em)
       values (p ->> 'chave', v_data, v_hora, v_dur, coalesce(p ->> 'nome', ''), coalesce(p ->> 'whatsapp', ''), now() + interval '15 minutes');
     elsif v.status = 'reservada' then
       update oraculo_consultas set data = v_data, hora = v_hora, duracao = v_dur, expira_em = now() + interval '15 minutes' where id = v_id;
     else
       update oraculo_consultas set data = v_data, hora = v_hora, duracao = v_dur, status = 'confirmada' where id = v_id;
     end if;
     return oraculo_tela(jsonb_build_object('chave', p ->> 'chave'));
   end;
   $$`],
  // p = { chave } — o que vai no calendário (consultas confirmadas e compromissos da admin, do último mês em diante);
  // null quando a chave não confere.
  [1091, `create or replace function oraculo_agenda_ics(p jsonb)
   returns jsonb language sql stable as $$
     select case when coalesce(p ->> 'chave', '') <> '' and p ->> 'chave' = (select valor from sistema where chave = 'oraculo_agenda_chave') then
       jsonb_build_object(
         'consultas', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'data', data, 'hora', hora, 'duracao', duracao, 'nome', nome, 'presencial', presencial) order by data, hora)
                                from oraculo_consultas where status = 'confirmada' and data >= oraculo_hoje() - 30), '[]'::jsonb),
         'eventos', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'data', data, 'inicio', inicio, 'fim', fim, 'nome', nome, 'nota', nota) order by data, inicio)
                              from oraculo_eventos where data >= oraculo_hoje() - 30), '[]'::jsonb))
     end
   $$`],
  [1092, `drop function if exists oraculo_mais_hora(text)`],
];
