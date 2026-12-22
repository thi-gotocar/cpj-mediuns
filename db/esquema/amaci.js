// Migrações: Amaci, Vou ao amaci e amaci extra.
// Cada item é [N, comando]; N é a posição na lista MIGRACOES (db/esquema.js junta as áreas na ordem de N).

export default [
  [371, `create or replace function amaci_publicada(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select to_jsonb(coalesce((select valor = 'true' from sistema where chave = 'amaci_publicada'), false))
   $$`],
  // Orixás (chaves de shared/amaci.js) que cada turma de alunos já pode ver. Turma excluída leva junto a linha.
  [373, `create table if not exists amaci_turmas (
     turma_id      uuid primary key references turmas_alunos (id) on delete cascade,
     orixas        jsonb not null default '[]'::jsonb,
     atualizado_em timestamptz not null default now()
   )`],
  // Orientação do admin, uma por orixá (igual para todas as turmas).
  [374, `create table if not exists amaci_orientacoes (
     orixa         text primary key,
     texto         text not null default '',
     atualizado_em timestamptz not null default now()
   )`],
  // Toda turma cadastrada aparece (sem linha em amaci_turmas = nenhum orixá liberado).
  [375, `create or replace function amaci_publicar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into sistema (chave, valor) values ('amaci_publicada', case when (p ->> 'publicada')::boolean then 'true' else 'false' end)
     on conflict (chave) do update set valor = excluded.valor;
     return amaci_estado();
   end;
   $$`],
  // p = { turmaId, orixas: [..] } — a lista inteira da turma (o backend já validou as chaves).
  [376, `create or replace function amaci_turma(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if not exists (select 1 from turmas_alunos where id = (p ->> 'turmaId')::uuid) then raise exception 'Turma não encontrada.'; end if;
     insert into amaci_turmas (turma_id, orixas) values ((p ->> 'turmaId')::uuid, coalesce(p -> 'orixas', '[]'::jsonb))
     on conflict (turma_id) do update set orixas = excluded.orixas, atualizado_em = now();
     return amaci_estado();
   end;
   $$`],
  // p = { orixa, texto } — texto vazio apaga.
  [377, `create or replace function amaci_orientacao(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if coalesce(p ->> 'texto', '') = '' then
       delete from amaci_orientacoes where orixa = p ->> 'orixa';
     else
       insert into amaci_orientacoes (orixa, texto) values (p ->> 'orixa', p ->> 'texto')
       on conflict (orixa) do update set texto = excluded.texto, atualizado_em = now();
     end if;
     return amaci_estado();
   end;
   $$`],
  // ================================================== v135: presença dos alunos no amaci (aba Amaci)
  // Um registro por evento do tipo Amaci e aluno: 'p' presente, 'f' falta; sem registro = ausente.
  // O aluno marca a própria presença no dia, dentro do terreiro (a API confere); o admin root marca presença ou falta.
  [500, `create table if not exists amaci_presencas (
     evento_id  uuid not null references eventos (id) on delete cascade,
     aluno_id   uuid not null references alunos (id) on delete cascade,
     status     text not null check (status in ('p', 'f')),
     por        text not null default '',
     em         timestamptz not null default now(),
     primary key (evento_id, aluno_id)
   )`],
  // p = { eventoId, alunoId, status: 'p'|'f'|null (apaga), por }
  [501, `create or replace function amaci_presenca_marcar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if coalesce(p ->> 'status', '') = '' then
       delete from amaci_presencas where evento_id = (p ->> 'eventoId')::uuid and aluno_id = (p ->> 'alunoId')::uuid;
     else
       insert into amaci_presencas (evento_id, aluno_id, status, por)
       values ((p ->> 'eventoId')::uuid, (p ->> 'alunoId')::uuid, p ->> 'status', coalesce(p ->> 'por', ''))
       on conflict (evento_id, aluno_id) do update set status = excluded.status, por = excluded.por, em = now();
     end if;
     return jsonb_build_object('ok', true);
   end;
   $$`],
  // p = { alunoId? } — os amacis (tipo com "Amaci" no nome; cada um com as turmas do tipo e se é retroativo) e as presenças.
  [503, `create or replace function amaci_presencas_dados(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object(
       'eventos', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'data', e.data, 'nome', e.nome, 'tipoNome', t.nome, 'turmas', to_jsonb(t.turmas),
                                                                'retroativo', e.retroativo)
                                             order by e.data, lower(e.nome))
                            from eventos e join eventos_tipos t on t.chave = e.tipo
                           where t.chave = 'amaci' or t.nome ilike '%amaci%'), '[]'::jsonb),
       'presencas', coalesce((select jsonb_agg(jsonb_build_object('eventoId', x.evento_id, 'alunoId', x.aluno_id, 'status', x.status))
                              from amaci_presencas x
                             where nullif(p ->> 'alunoId', '') is null or x.aluno_id = (p ->> 'alunoId')::uuid), '[]'::jsonb))
   $$`],
  [575, `create or replace function amaci_estado(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object(
       'publicada', amaci_publicada(),
       'turmas', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'nome', t.nome, 'orixas', coalesce(a.orixas, '[]'::jsonb)) order by lower(t.nome))
                           from turmas_alunos t left join amaci_turmas a on a.turma_id = t.id
                          where t.id is distinct from (select turma_oferenda_id())
                            and (t.id is distinct from (select turma_consulentes_id())
                                 or coalesce((select (abas -> 'amaci' ->> 'ver')::boolean or (abas -> 'amaci' ->> 'editar')::boolean
                                              from perfis where chave = 'consulente'), false))), '[]'::jsonb),
       'orientacoes', coalesce((select jsonb_object_agg(o.orixa, o.texto) from amaci_orientacoes o where o.texto <> ''), '{}'::jsonb))
   $$`],
  // ================================================== v169: amaci — "Vou ao amaci" da corrente (aba Gira)
  // Só um controle da corrente: quem da corrente pretende ir. Não mexe na presença dos alunos (amaci_presencas).
  // Amaci = evento cujo tipo é o Amaci ou tem "Amaci" no nome (como em amaci_presencas_dados).
  [630, `create table if not exists amaci_vou (
     evento_id  uuid not null references eventos (id) on delete cascade,
     pessoa_id  uuid not null references pessoas (id) on delete cascade,
     criado_em  timestamptz not null default now(),
     primary key (evento_id, pessoa_id)
   )`],
  // ---------- v193: Vou ao amaci — também "Não vou" (aba Geral e aba Gira) ----------
  [750, `alter table amaci_vou add column if not exists vou boolean not null default true`],
  // p = { eventoId } → [{ pessoaId, nome, vou }] de quem respondeu (ativos na corrente), por nome.
  [751, `create or replace function amaci_vou_listar(p jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(jsonb_build_object('pessoaId', pe.id, 'nome', pe.nome, 'vou', v.vou) order by lower(pe.nome)), '[]'::jsonb)
       from amaci_vou v join pessoas pe on pe.id = v.pessoa_id and pe.saida is null
      where v.evento_id = (p ->> 'eventoId')::uuid
   $$`],
  // p = { eventoId, pessoaId, vou } — vou true/false grava a resposta, null apaga; até o dia do amaci.
  [752, `create or replace function amaci_vou_marcar(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_ev uuid := (p ->> 'eventoId')::uuid;
     v_data date;
   begin
     select e.data into v_data from eventos e join eventos_tipos t on t.chave = e.tipo
      where e.id = v_ev and (t.chave = 'amaci' or t.nome ilike '%amaci%');
     if not found then raise exception using errcode = 'SM404', message = 'Amaci não encontrado.'; end if;
     if v_data < (now() at time zone 'America/Sao_Paulo')::date then
       raise exception using errcode = 'SM409', message = 'Este amaci já passou.';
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
  // ================================================== v218: Amaci — ocultar turma da lista Orixás e visibilidade
  // Só some da lista da Configuração: o que os alunos da turma veem não muda.
  [839, `alter table amaci_turmas add column if not exists oculta boolean not null default false`],
  // p = { turmaId, oculta }
  [840, `create or replace function amaci_turma_ocultar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if not exists (select 1 from turmas_alunos where id = (p ->> 'turmaId')::uuid) then raise exception 'Turma não encontrada.'; end if;
     insert into amaci_turmas (turma_id, oculta) values ((p ->> 'turmaId')::uuid, (p ->> 'oculta')::boolean)
     on conflict (turma_id) do update set oculta = excluded.oculta, atualizado_em = now();
     return amaci_estado();
   end;
   $$`],
  // ================================================== v219: Amaci — sub-aba Ex-alunos (aula avulsa, plano anual, reposição)
  // Turma concluída: os alunos dela são os ex-alunos (continuam entrando no app) e os amacis dela saem do calendário.
  [841, `alter table amaci_turmas add column if not exists concluida boolean not null default false`],
  [842, `create or replace function amaci_estado(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object(
       'publicada', amaci_publicada(),
       'turmas', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'nome', t.nome, 'orixas', coalesce(a.orixas, '[]'::jsonb),
                                                              'oculta', coalesce(a.oculta, false), 'concluida', coalesce(a.concluida, false)) order by lower(t.nome))
                           from turmas_alunos t left join amaci_turmas a on a.turma_id = t.id
                          where t.id is distinct from (select turma_oferenda_id())
                            and (t.id is distinct from (select turma_consulentes_id())
                                 or coalesce((select (abas -> 'amaci' ->> 'ver')::boolean or (abas -> 'amaci' ->> 'editar')::boolean
                                              from perfis where chave = 'consulente'), false))), '[]'::jsonb),
       'orientacoes', coalesce((select jsonb_object_agg(o.orixa, o.texto) from amaci_orientacoes o where o.texto <> ''), '{}'::jsonb))
   $$`],
  [843, `create or replace function amaci_turma_concluir(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if not exists (select 1 from turmas_alunos where id = (p ->> 'turmaId')::uuid) then raise exception 'Turma não encontrada.'; end if;
     insert into amaci_turmas (turma_id, concluida) values ((p ->> 'turmaId')::uuid, (p ->> 'concluida')::boolean)
     on conflict (turma_id) do update set concluida = excluded.concluida, atualizado_em = now();
     return amaci_estado();
   end;
   $$`],
  // Cada linha é um lugar: aula avulsa (paga por Pix), plano anual (a compra), dia usado pelo plano ou pedido de reposição.
  // O retrato do evento (data e nome) fica, para a compra não sumir se o evento for excluído.
  [844, `create table if not exists amaci_extra_compras (
     id          uuid primary key default gen_random_uuid(),
     aluno_id    uuid references alunos (id) on delete set null,
     nome        text not null default '',
     tipo        text not null check (tipo in ('avulso', 'plano', 'plano_dia', 'reposicao')),
     evento_id   uuid references eventos (id) on delete set null,
     evento_data date,
     evento_nome text,
     ano         int,
     origem_id   uuid references eventos (id) on delete set null,
     valor       numeric(10,2) not null default 0,
     status      text not null default 'aguardando' check (status in ('aguardando', 'paga', 'cancelada')),
     presente    boolean not null default false,
     avisar      boolean not null default false,
     criado_em   timestamptz not null default now(),
     pago_em     timestamptz
   )`],
  [845, `create unique index if not exists amaci_extra_dia on amaci_extra_compras (aluno_id, evento_id) where status <> 'cancelada' and evento_id is not null`],
  [846, `create unique index if not exists amaci_extra_plano on amaci_extra_compras (aluno_id, ano) where status <> 'cancelada' and tipo = 'plano'`],
  [847, `create unique index if not exists amaci_extra_origem on amaci_extra_compras (aluno_id, origem_id) where status <> 'cancelada' and tipo = 'reposicao'`],
  // Vagas diferentes do padrão num amaci.
  [848, `create table if not exists amaci_extra_vagas (
     evento_id uuid primary key references eventos (id) on delete cascade,
     vagas     int not null check (vagas >= 0)
   )`],
  // Aparelhos de quem pediu aviso de pagamento do amaci extra.
  [849, `create table if not exists amaci_push (
     endpoint  text primary key,
     chave     text not null,
     criado_em timestamptz not null default now()
   )`],
  [851, `create or replace function amaci_extra_config(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object('valor', 0, 'vagas', 0, 'planoValor', 0, 'planoVisivel', false, 'repor', true)
            || coalesce((select valor::jsonb from sistema where chave = 'amaci_extra'), '{}'::jsonb)
   $$`],
  [852, `create or replace function amaci_extra_config_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into sistema (chave, valor) values ('amaci_extra', p::text) on conflict (chave) do update set valor = excluded.valor;
     return amaci_extra_config();
   end;
   $$`],
  [853, `create or replace function amaci_extra_vagas_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if p ->> 'vagas' is null then
       delete from amaci_extra_vagas where evento_id = (p ->> 'eventoId')::uuid;
     else
       insert into amaci_extra_vagas (evento_id, vagas) values ((p ->> 'eventoId')::uuid, (p ->> 'vagas')::int)
       on conflict (evento_id) do update set vagas = excluded.vagas;
     end if;
     return jsonb_build_object('ok', true);
   end;
   $$`],
  // Vagas tomadas: confirmadas, reposições aguardando e Pix gerado há menos de 24 horas.
  [854, `create or replace function amaci_extra_ocupadas(p_evento uuid)
   returns int language sql stable as $$
     select count(*)::int from amaci_extra_compras
      where evento_id = p_evento and (status = 'paga' or (status = 'aguardando' and (tipo = 'reposicao' or criado_em > now() - interval '24 hours')))
   $$`],
  // O amaci de hoje em diante, com o limite de vagas; trava para duas pessoas não pegarem a última vaga.
  [855, `create or replace function amaci_extra_evento(p_evento uuid)
   returns jsonb language plpgsql as $$
   declare v jsonb;
   begin
     perform pg_advisory_xact_lock(hashtext('amaci_extra'));
     select jsonb_build_object('data', e.data, 'nome', e.nome, 'limite', coalesce(g.vagas, (amaci_extra_config() ->> 'vagas')::int))
       into v
       from eventos e join eventos_tipos t on t.chave = e.tipo left join amaci_extra_vagas g on g.evento_id = e.id
      where e.id = p_evento and (t.chave = 'amaci' or t.nome ilike '%amaci%') and e.data >= (now() at time zone 'America/Sao_Paulo')::date;
     if v is null then raise exception 'Este amaci não está mais aberto.'; end if;
     return v;
   end;
   $$`],
  // p = { alunoId, nome, eventoId, origemId? } ou { alunoId, nome, plano: true } — o valor e as vagas saem do banco, nunca do navegador.
  [856, `create or replace function amaci_extra_cobrar(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_aluno uuid := (p ->> 'alunoId')::uuid;
     v_plano boolean := coalesce((p ->> 'plano')::boolean, false);
     v_evento uuid := nullif(p ->> 'eventoId', '')::uuid;
     v_ano int := extract(year from now() at time zone 'America/Sao_Paulo')::int;
     v_cfg jsonb := amaci_extra_config();
     v_ev jsonb;
     v amaci_extra_compras%rowtype;
     v_valor numeric;
     v_id uuid;
   begin
     if (select count(*) from asaas_cobrancas where chave = 'a:' || v_aluno::text and criado_em > now() - interval '1 hour') >= 20 then
       raise exception 'Muitos links de pagamento em pouco tempo. Tente de novo mais tarde.';
     end if;
     perform pg_advisory_xact_lock(hashtext('amaci_extra'));
     if v_plano then
       v_valor := (v_cfg ->> 'planoValor')::numeric;
       if not (v_cfg ->> 'planoVisivel')::boolean or v_valor <= 0 then raise exception 'O plano anual não está à venda.'; end if;
       select * into v from amaci_extra_compras where aluno_id = v_aluno and tipo = 'plano' and ano = v_ano and status <> 'cancelada';
       if found and v.status = 'paga' then raise exception 'Você já tem o plano deste ano.'; end if;
       if v.id is null then
         insert into amaci_extra_compras (aluno_id, nome, tipo, ano, valor) values (v_aluno, p ->> 'nome', 'plano', v_ano, v_valor) returning * into v;
       end if;
     else
       v_ev := amaci_extra_evento(v_evento);
       v_valor := (v_cfg ->> 'valor')::numeric;
       if v_valor <= 0 then raise exception 'O valor da aula avulsa ainda não foi definido.'; end if;
       select * into v from amaci_extra_compras where aluno_id = v_aluno and evento_id = v_evento and status <> 'cancelada';
       if found and v.status = 'paga' then raise exception 'Sua vaga neste amaci já está confirmada.'; end if;
       if v.id is not null and v.tipo <> 'avulso' then raise exception 'Você já pediu reposição neste amaci. Desista dela para pagar.'; end if;
       if (v.id is null or v.criado_em <= now() - interval '24 hours') and amaci_extra_ocupadas(v_evento) >= (v_ev ->> 'limite')::int then
         raise exception 'As vagas deste amaci acabaram.';
       end if;
       if v.id is null then
         insert into amaci_extra_compras (aluno_id, nome, tipo, evento_id, evento_data, evento_nome, valor, origem_id)
         values (v_aluno, p ->> 'nome', 'avulso', v_evento, (v_ev ->> 'data')::date, v_ev ->> 'nome', v_valor, nullif(p ->> 'origemId', '')::uuid)
         returning * into v;
       else
         update amaci_extra_compras set criado_em = now() where id = v.id;
       end if;
     end if;
     if exists (select 1 from asaas_cobrancas where amaci_id = v.id and status in ('criando', 'pendente', 'paga')) then
       return jsonb_build_object('existe', true);
     end if;
     update amaci_extra_compras set valor = v_valor where id = v.id;
     insert into asaas_cobrancas (chave, nome, pedido, valor, conta, amaci_id)
     values ('a:' || v_aluno::text, p ->> 'nome', 0, v_valor, 'A', v.id) returning id into v_id;
     return jsonb_build_object('id', v_id, 'valor', v_valor);
   end;
   $$`],
  // Sem cobrança: p = { alunoId, nome, eventoId, tipo: 'plano_dia' | 'reposicao', origemId? }.
  [857, `create or replace function amaci_extra_incluir(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_aluno uuid := (p ->> 'alunoId')::uuid;
     v_evento uuid := (p ->> 'eventoId')::uuid;
     v_tipo text := p ->> 'tipo';
     v_ev jsonb;
   begin
     v_ev := amaci_extra_evento(v_evento);
     if exists (select 1 from amaci_extra_compras where aluno_id = v_aluno and evento_id = v_evento and status <> 'cancelada') then
       raise exception 'Você já tem um pedido neste amaci. Desista dele antes.';
     end if;
     if v_tipo = 'plano_dia' and not exists (select 1 from amaci_extra_compras where aluno_id = v_aluno and tipo = 'plano' and status = 'paga'
                                              and ano = extract(year from (v_ev ->> 'data')::date)::int) then
       raise exception 'O seu plano anual não cobre este amaci.';
     end if;
     if amaci_extra_ocupadas(v_evento) >= (v_ev ->> 'limite')::int then raise exception 'As vagas deste amaci acabaram.'; end if;
     insert into amaci_extra_compras (aluno_id, nome, tipo, evento_id, evento_data, evento_nome, origem_id, status, pago_em)
     values (v_aluno, p ->> 'nome', v_tipo, v_evento, (v_ev ->> 'data')::date, v_ev ->> 'nome', nullif(p ->> 'origemId', '')::uuid,
             case when v_tipo = 'plano_dia' then 'paga' else 'aguardando' end, case when v_tipo = 'plano_dia' then now() end);
     return jsonb_build_object('ok', true);
   end;
   $$`],
  // p = { id, alunoId } (a pessoa: o que não foi pago, ou o dia do plano que ainda não chegou) · { id } (admin recusa a reposição).
  [858, `create or replace function amaci_extra_cancelar(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v amaci_extra_compras%rowtype;
     v_aluno uuid := nullif(p ->> 'alunoId', '')::uuid;
   begin
     select * into v from amaci_extra_compras where id = (p ->> 'id')::uuid and status <> 'cancelada'
        and (v_aluno is null or aluno_id = v_aluno) for update;
     if not found then raise exception 'Pedido não encontrado.'; end if;
     if v_aluno is null and (v.tipo <> 'reposicao' or v.status = 'paga') then raise exception 'Só dá para recusar reposição aguardando.'; end if;
     if v_aluno is not null and v.status = 'paga'
        and not (v.tipo = 'plano_dia' and v.evento_data > (now() at time zone 'America/Sao_Paulo')::date) then
       raise exception 'Este amaci já está confirmado. Fale com a administração.';
     end if;
     if exists (select 1 from asaas_cobrancas where amaci_id = v.id and status = 'criando') then
       raise exception 'O link ainda está sendo gerado. Tente de novo em instantes.';
     end if;
     update amaci_extra_compras set status = 'cancelada' where id = v.id;
     return jsonb_build_object('pendentes', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'asaasId', asaas_id))
       from asaas_cobrancas where amaci_id = v.id and status = 'pendente'), '[]'::jsonb));
   end;
   $$`],
  // p = { id, presente } — admin. Quem foi repor uma falta (de graça ou pagando) fica também Presente no amaci perdido.
  [859, `create or replace function amaci_extra_presenca(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v amaci_extra_compras%rowtype;
     v_sim boolean := (p ->> 'presente')::boolean;
     v_data date;
   begin
     select * into v from amaci_extra_compras where id = (p ->> 'id')::uuid and tipo <> 'plano' and status <> 'cancelada' for update;
     if not found or (v.status <> 'paga' and v.tipo <> 'reposicao') then raise exception 'Só dá para marcar quem está confirmado.'; end if;
     select coalesce((select data from eventos where id = v.evento_id), v.evento_data) into v_data;
     if v_data > (now() at time zone 'America/Sao_Paulo')::date then raise exception 'A presença é marcada no dia do amaci.'; end if;
     if v.tipo = 'reposicao' then
       update amaci_extra_compras set presente = v_sim, status = case when v_sim then 'paga' else 'aguardando' end,
              pago_em = case when v_sim then now() end where id = v.id;
     else
       update amaci_extra_compras set presente = v_sim where id = v.id;
     end if;
     if v.origem_id is not null and v.aluno_id is not null then
       if v_sim then
         insert into amaci_presencas (evento_id, aluno_id, status, por) values (v.origem_id, v.aluno_id, 'p', 'reposicao')
         on conflict (evento_id, aluno_id) do update set status = 'p', por = 'reposicao', em = now();
       else
         delete from amaci_presencas where evento_id = v.origem_id and aluno_id = v.aluno_id and por = 'reposicao';
       end if;
     end if;
     return jsonb_build_object('ok', true);
   end;
   $$`],
  // A cobrança paga confirma a vaga (mesmo que a pessoa tenha desistido: o dinheiro entrou); estornada, libera.
  [860, `create or replace function amaci_extra_cobranca_paga()
   returns trigger language plpgsql as $$
   declare v amaci_extra_compras%rowtype;
   begin
     if new.status = 'estornada' then
       update amaci_extra_compras set status = 'cancelada' where id = new.amaci_id;
       return new;
     end if;
     if new.status <> 'paga' or old.status = 'paga' then return new; end if;
     select * into v from amaci_extra_compras where id = new.amaci_id;
     begin
       update amaci_extra_compras set status = 'paga', pago_em = now(), avisar = true where id = v.id and status <> 'paga';
     exception when unique_violation then
       -- Pagou o link antigo depois de pedir de novo: confirma o pedido que está valendo.
       update amaci_extra_compras set status = 'paga', pago_em = now(), avisar = true, valor = new.valor
        where aluno_id = v.aluno_id and status = 'aguardando' and tipo = v.tipo
          and evento_id is not distinct from v.evento_id and ano is not distinct from v.ano;
     end;
     return new;
   end;
   $$`],
  [866, `create or replace function amaci_extra_pendentes(p jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'asaasId', b.asaas_id)), '[]'::jsonb)
       from asaas_cobrancas b join amaci_extra_compras c on c.id = b.amaci_id
      where b.status = 'pendente' and b.asaas_id is not null and c.aluno_id = (p ->> 'alunoId')::uuid
   $$`],
  // p = { endpoint, chave } ou { endpoint, remover: true }.
  [867, `create or replace function amaci_push_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if coalesce((p ->> 'remover')::boolean, false) then
       delete from amaci_push where endpoint = p ->> 'endpoint';
     else
       insert into amaci_push (endpoint, chave) values (p ->> 'endpoint', p ->> 'chave')
       on conflict (endpoint) do update set chave = excluded.chave, criado_em = now();
     end if;
     return jsonb_build_object('ok', true);
   end;
   $$`],
  [868, `create or replace function amaci_extra_avisos(p jsonb default '{}'::jsonb)
   returns jsonb language plpgsql as $$
   declare v_n int;
   begin
     update amaci_extra_compras set avisar = false where avisar;
     get diagnostics v_n = row_count;
     return jsonb_build_object('pagos', v_n,
       'inscricoes', case when v_n > 0 then coalesce((select jsonb_agg(endpoint) from amaci_push), '[]'::jsonb) else '[]'::jsonb end);
   end;
   $$`],
  [952, `create index if not exists amaci_presencas_aluno_idx on amaci_presencas (aluno_id)`],
  [953, `create index if not exists amaci_vou_pessoa_idx on amaci_vou (pessoa_id)`],
  // ================================================== v244: quem está autorizado a repor sem custo
  // p = { alunoId } (só o dela, com o Pix pendente) ou {} (admin: todos).
  [1012, `create or replace function amaci_extra_tela(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     with a as (select nullif(p ->> 'alunoId', '')::uuid as id)
     select jsonb_build_object(
       'publicada', amaci_publicada(),
       'config', amaci_extra_config(),
       'aluno', (select jsonb_build_object('turmaOrigem', al.turma_origem, 'repor', al.repor_gratis) from alunos al, a where al.id = a.id),
       'cliente', exists (select 1 from asaas_clientes k, a where k.chave = 'a:' || a.id::text and k.conta = 'A'),
       'turmas', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'nome', t.nome, 'concluida', coalesce(m.concluida, false)))
                           from turmas_alunos t left join amaci_turmas m on m.turma_id = t.id), '[]'::jsonb),
       'eventos', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'data', e.data, 'nome', e.nome, 'turmas', to_jsonb(t.turmas),
                                              'vagas', g.vagas, 'ocupadas', amaci_extra_ocupadas(e.id)) order by e.data, lower(e.nome))
                            from eventos e join eventos_tipos t on t.chave = e.tipo left join amaci_extra_vagas g on g.evento_id = e.id
                           where t.chave = 'amaci' or t.nome ilike '%amaci%'), '[]'::jsonb),
       'presencas', coalesce((select jsonb_object_agg(x.evento_id, x.status) from amaci_presencas x, a where x.aluno_id = a.id), '{}'::jsonb),
       'compras', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'tipo', c.tipo, 'status', c.status, 'presente', c.presente,
                 'eventoId', c.evento_id, 'data', coalesce(e.data, c.evento_data), 'evento', coalesce(e.nome, c.evento_nome), 'ano', c.ano,
                 'origemId', c.origem_id, 'origem', o.nome, 'valor', c.valor,
                 'alunoNome', coalesce(al.nome, c.nome), 'turma', tu.nome,
                 'pix', (select jsonb_build_object('payload', b.pix_payload, 'imagem', b.pix_imagem, 'link', b.link)
                           from asaas_cobrancas b where (select id from a) is not null and b.amaci_id = c.id and b.status in ('criando', 'pendente')
                          order by b.criado_em desc limit 1))
                 order by coalesce(e.data, c.evento_data) nulls first, lower(coalesce(al.nome, c.nome)))
          from amaci_extra_compras c
          left join eventos e on e.id = c.evento_id
          left join eventos o on o.id = c.origem_id
          left join alunos al on al.id = c.aluno_id
          left join turmas_alunos tu on tu.id = al.turma_id
         where c.status <> 'cancelada' and ((select id from a) is null or c.aluno_id = (select id from a))), '[]'::jsonb))
   $$`],
];
