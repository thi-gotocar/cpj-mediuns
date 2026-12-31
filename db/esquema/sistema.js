// Migrações: tabela sistema, módulos, identidade da casa, versões, visitas, notificações e integrações.
// Cada item é [N, comando]; N é a posição na lista MIGRACOES (db/esquema.js junta as áreas na ordem de N).

export default [
  // ---------------------------------------------------------------- sistema
  [1, `create table if not exists sistema (
     chave  text primary key,
     valor  text not null
   )`],
  // Segredo que assina as sessões; gerado no próprio banco na instalação.
  [2, `insert into sistema (chave, valor)
   values ('segredo_sessao', replace(gen_random_uuid()::text || gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
   on conflict (chave) do nothing`],
  // ===================================================== funções (p jsonb)
  // ---------------------------------------------------------------- sistema
  [31, `create or replace function sistema_estado(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object('instalado', exists (select 1 from usuarios));
   $$`],
  [32, `create or replace function sistema_segredo(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select to_jsonb(valor) from sistema where chave = 'segredo_sessao';
   $$`],
  [51, `insert into sistema (chave, valor) values ('ervas_frete', '0') on conflict (chave) do nothing`],
  [52, `insert into sistema (chave, valor) values ('ervas_aberta', 'true') on conflict (chave) do nothing`],
  // v9: nome da gira e data do evento do pedido (só o admin altera)
  [53, `insert into sistema (chave, valor) values ('ervas_gira', '') on conflict (chave) do nothing`],
  [54, `insert into sistema (chave, valor) values ('ervas_data', '') on conflict (chave) do nothing`],
  // ================================================== v51: ervas: frete padrão de R$ 60,00
  // Só uma vez (marcador ervas_frete_padrao): quem ainda estava com frete 0 passa a 60; depois o admin muda à vontade.
  [146, `update sistema set valor = '60.00' where chave = 'ervas_frete' and valor::numeric = 0
     and not exists (select 1 from sistema where chave = 'ervas_frete_padrao')`],
  [147, `insert into sistema (chave, valor) values ('ervas_frete_padrao', '60') on conflict (chave) do nothing`],
  // ================================================== v54: ervas: fechar a lista já guarda a compra atual no histórico
  // ervas_compra_atual: id da linha do histórico da compra em andamento ('' = ainda não guardada).
  // Fechar de novo atualiza a mesma linha; Encerrar grava a versão final; Descartar tira a linha do histórico.
  [149, `insert into sistema (chave, valor) values ('ervas_compra_atual', '') on conflict (chave) do nothing`],
  // ================================================== v60: aba Vídeos publicada (toda a corrente vê) ou só para admin
  [177, `insert into sistema (chave, valor) values ('videos_publicada', 'false') on conflict (chave) do nothing`],
  [182, `insert into sistema (chave, valor) values ('v61_preco_estimado', 'ok') on conflict (chave) do nothing`],
  // ================================================== v78: o admin do perfil controla a exibição para a corrente
  [221, `insert into sistema (chave, valor) values ('anamnese_visivel', 'true') on conflict (chave) do nothing`],
  [231, `insert into sistema (chave, valor) values ('entidades_apelidos', '[]') on conflict (chave) do nothing`],
  // ================================================== v87: aba Ervas visível para todos ou só para quem administra (começa visível)
  [244, `insert into sistema (chave, valor) values ('ervas_publicada', 'true') on conflict (chave) do nothing`],
  // ================================================== v93: Configurações da casa (aba Admin root); o padrão de cada campo fica em shared/config.js
  [294, `insert into sistema (chave, valor) values ('config_casa', '{}') on conflict (chave) do nothing`],
  [295, `create or replace function config_casa(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select coalesce((select valor::jsonb from sistema where chave = 'config_casa'), '{}'::jsonb);
   $$`],
  [296, `create or replace function config_casa_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update sistema set valor = coalesce(p -> 'config', '{}'::jsonb)::text where chave = 'config_casa';
     if not found then raise exception 'Configurações da casa não encontradas.'; end if;
     return config_casa();
   end;
   $$`],
  // ================================================== v96: Gestão de Conduta e Risco: interruptor "Visível para todos"
  // Começa desligado: só o admin root vê o bloco até ligar. Desligar esconde de novo (os relatos ficam guardados).
  [304, `insert into sistema (chave, valor) values ('conduta_ativa', 'false') on conflict (chave) do nothing`],
  // Aqui havia um "select apagar_excluidos()" (limpeza única, já feita). Saiu na v125: como a lista roda de novo a cada
  // versão com a definição antiga desta altura, ele apagaria os ex-alunos.

  // ================================================== v99: abertura do app em uma consulta e "nada mudou" ao voltar
  // Versão dos dados da abertura: um contador que sobe a cada gravação nas tabelas que vão em /auth/inicio,
  // mais a hora (o que vence com o tempo, como as orações de 7 dias, se renova pelo menos a cada hora).
  [325, `create sequence if not exists versao_dados_seq`],
  [326, `create or replace function versao_dados_subir()
   returns trigger language plpgsql as $$
   begin
     perform nextval('versao_dados_seq');
     return null;
   end;
   $$`],
  [327, `do $$ declare t text;
   begin
     foreach t in array array['pessoas', 'licencas', 'giras', 'presencas', 'duplas', 'eventos', 'oracoes', 'oracoes_reacoes',
                              'curimba_aulas', 'curimba_presencas', 'curimba_alunos', 'sistema']
     loop
       if to_regclass(t) is not null then
         execute format('drop trigger if exists versao_dados on %I', t);
         -- Por linha: só sobe quando uma linha muda de fato (um delete que não apaga nada, como o das orações vencidas
         -- a cada abertura, não conta).
         execute format('create trigger versao_dados after insert or update or delete on %I for each row execute function versao_dados_subir()', t);
       end if;
     end loop;
   end $$`],
  // ================================================== v102: pessoas do grupo da Iemanjá com a lista de cada uma
  // ================================================== v103: aba Pedidos de Guias — grupos, itens à venda e pedidos numerados
  // A aba começa escondida (só quem administra vê) até o admin ligar "Visível para todos".
  [333, `insert into sistema (chave, valor) values ('guias_publicada', 'false') on conflict (chave) do nothing`],
  // ================================================== v108: aba Amaci — orixás liberados por turma e orientação por orixá
  // A aba começa escondida (só quem administra vê) até o admin ligar "Visível para todos".
  [370, `insert into sistema (chave, valor) values ('amaci_publicada', 'false') on conflict (chave) do nothing`],
  // ================================================== v109: ASAAS — Pix dos pedidos da aba Compras e aba ASAAS (root)
  // O root liga o Pix na aba ASAAS (começa desligado). Detalhes do fluxo: api/_lib/asaas.js.
  [378, `insert into sistema (chave, valor) values ('asaas_ativo', 'false') on conflict (chave) do nothing`],
  // Igual à anterior, mas o aluno só é apagado depois de "apagar de vez" (o ex-aluno fica guardado).
  [447, `create or replace function apagar_excluidos(p jsonb default '{}'::jsonb)
   returns jsonb language plpgsql as $$
   declare v_pessoas uuid[]; v_alunos uuid[];
   begin
     select coalesce(array_agg(pe.id), '{}') into v_pessoas from pessoas pe
     where pe.saida is not null
       and not exists (select 1 from giras g where not g.encerrada and g.data < pe.saida and (pe.entrada is null or g.data >= pe.entrada))
       and not exists (select 1 from presencas pr join giras g on g.data = pr.gira_data where pr.pessoa_id = pe.id and not g.encerrada)
       and not exists (select 1 from duplas du join giras g on g.data = du.gira_data where pe.id in (du.pessoa_id, du.medium_id) and not g.encerrada)
       and not exists (select 1 from oferenda_mediuns om join oferendas o on o.id = om.oferenda_id
                       where om.pessoa_id = pe.id and not om.excluido and o.status <> 'encerrado')
       and not exists (select 1 from oferendas o where o.responsavel_id = pe.id and o.status <> 'encerrado')
       and not exists (select 1 from iemanja_grupos g join iemanja_eventos e on e.id = g.evento_id
                       where g.responsavel_id = pe.id and e.encerrado_em is null)
       and not exists (select 1 from iemanja_membros m join iemanja_grupos g on g.id = m.grupo_id join iemanja_eventos e on e.id = g.evento_id
                       where m.chave = 'p:' || pe.id::text and e.encerrado_em is null);
     select coalesce(array_agg(a.id), '{}') into v_alunos from alunos a
     where a.saida is not null and a.apagado_em is not null
       and not exists (select 1 from oferenda_alunos oa join oferendas o on o.id = oa.oferenda_id
                       where oa.aluno_id = a.id and not oa.excluido and o.status <> 'encerrado')
       and not exists (select 1 from iemanja_membros m join iemanja_grupos g on g.id = m.grupo_id join iemanja_eventos e on e.id = g.evento_id
                       where m.chave = 'a:' || a.id::text and e.encerrado_em is null);
     delete from oferenda_mediuns om using oferendas o
       where om.pessoa_id = any(v_pessoas) and o.id = om.oferenda_id and o.status <> 'encerrado';
     delete from oferenda_alunos oa using oferendas o
       where oa.aluno_id = any(v_alunos) and o.id = oa.oferenda_id and o.status <> 'encerrado';
     delete from pessoas where id = any(v_pessoas);
     delete from alunos where id = any(v_alunos);
     return jsonb_build_object('pessoas', cardinality(v_pessoas), 'alunos', cardinality(v_alunos));
   end;
   $$`],
  // ================================================== v128: aba Painel da Transparência
  // Configuração (root): visível para a corrente, mês de início do saldo, saldo inicial, valor da mensalidade e descrição
  // das doações (conta B) e os campos de débito e de crédito. O que faltar aqui vale o padrão de api/_lib/transparencia.js.
  [462, `insert into sistema (chave, valor) values ('transparencia', '{"publicada":false}')
   on conflict (chave) do nothing`],
  // ================================================== v129: Transparência sem "(média)" nos campos; contagem da corrente; renomear campo
  // Os campos "Luz (média)" e "Água (média)" passam a se chamar "Luz" e "Água", na configuração e nos meses já lançados.
  [470, `update sistema set valor = replace(replace(valor, '"Luz (média)"', '"Luz"'), '"Água (média)"', '"Água"')
   where chave = 'transparencia' and (valor like '%"Luz (média)"%' or valor like '%"Água (média)"%')`],
  // ================================================== v151: quem entrou em cada aba (bloco do Admin root)
  // Uma linha por pessoa (chave como a do diário: p:, a:, u:), aba e dia; guarda só os últimos 3 dias.
  [555, `create table if not exists visitas_abas (
     chave   text not null,
     aba     text not null,
     dia     date not null,
     nome    text not null default '',
     vezes   integer not null default 1,
     ultima  timestamptz not null default now(),
     primary key (chave, aba, dia)
   )`],
  [556, `create index if not exists visitas_abas_dia on visitas_abas (dia)`],
  // ================================================== v153: versão dos dados só muda quando algo muda de fato
  // A volta ao app quase nunca dava "sem mudança" e baixava tudo de novo (o banco montava todas as giras), por dois motivos:
  // 1) a leitura dos atrasos do ASAAS grava a hora em sistema ('asaas2_atualizado') e a reserva dela ('asaas2_lendo'), e sistema tem o
  //    gatilho da versão: agora essas chaves não contam (os atrasos nem vão na abertura);
  // 2) a versão levava a hora, só por causa das orações que vencem: agora leva o dia e quantas orações já venceram
  //    (muda quando uma vence e de novo quando ela é apagada na leitura).
  [560, `create or replace function versao_dados()
   returns text language sql volatile as $$
     select (select last_value from versao_dados_seq)::text
         || '-' || to_char(now() at time zone 'America/Sao_Paulo', 'YYYYMMDD')
         || '-' || (select count(*) from oracoes where now() >= oracao_expira(criado_em))::text;
   $$`],
  [612, `create sequence if not exists versao_giras_seq`],
  [613, `do $$ begin
     if not (select is_called from versao_giras_seq) then perform nextval('versao_giras_seq'); end if;
     if not (select is_called from versao_dados_seq) then perform nextval('versao_dados_seq'); end if;
   end $$`],
  [614, `create or replace function versao_dados_subir()
   returns trigger language plpgsql as $$
   begin
     if tg_table_name in ('giras', 'presencas', 'duplas') then
       perform nextval('versao_giras_seq');
       return null;
     end if;
     if tg_table_name = 'sistema' then
       if coalesce(new.chave, old.chave) in ('asaas2_atualizado', 'asaas2_lendo') then return null; end if;
     end if;
     perform nextval('versao_dados_seq');
     return null;
   end;
   $$`],
  [615, `create or replace function versao_giras()
   returns text language sql volatile as $$
     select (select last_value from versao_giras_seq)::text;
   $$`],
  // Versão "<resto>~<giras>". Com p.parcial (o app atual), só a parte que mudou volta: giras dos últimos 12 meses
  // (girasDesde = início da janela), o resto (pessoas, config, eventos, orações, apelidos, curimba) ou os dois. Com giras,
  // as pessoas vêm sempre (o servidor compacta os retratos com elas), e pessoasMudou diz se o app troca a lista.
  // Sem p.parcial (aparelho uma versão atrás): tudo, com todas as giras, como antes. Versão sem "~": tudo.
  [616, `create or replace function inicio_dados(p jsonb default '{}'::jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_resto text := versao_dados();
     v_giras text := versao_giras();
     v_versao text := v_resto || '~' || v_giras;
     v_cli text := coalesce(p ->> 'versao', '');
     v_parcial boolean := coalesce((p ->> 'parcial')::boolean, false);
     v_resto_mudou boolean := not v_parcial or position('~' in v_cli) = 0 or split_part(v_cli, '~', 1) <> v_resto;
     v_giras_mudou boolean := not v_parcial or position('~' in v_cli) = 0 or split_part(v_cli, '~', 2) <> v_giras;
     v_desde date := case when v_parcial then ((now() at time zone 'America/Sao_Paulo')::date - interval '12 months')::date end;
     v_pessoa text := coalesce(nullif(p ->> 'pessoaId', ''),
                               (select u.pessoa_id::text from usuarios u where u.id = nullif(p ->> 'usuarioId', '')::uuid));
     v_papel text := coalesce((select u.papel from usuarios u where u.id = nullif(p ->> 'usuarioId', '')::uuid), 'corrente');
     r jsonb;
   begin
     if v_cli = v_versao then
       return jsonb_build_object('versao', v_versao, 'semMudanca', true);
     end if;
     r := jsonb_build_object('versao', v_versao, 'pessoasMudou', v_resto_mudou);
     if v_resto_mudou or v_giras_mudou then
       r := r || jsonb_build_object('pessoas', pessoas_listar('{"todas": true}'::jsonb));
     end if;
     if v_giras_mudou then
       r := r || jsonb_build_object('giras', giras_listar(jsonb_build_object('desde', v_desde)), 'girasDesde', v_desde);
     end if;
     if v_resto_mudou then
       r := r || jsonb_build_object('config', config_casa('{}'::jsonb));
       begin r := r || jsonb_build_object('eventos', eventos_listar(jsonb_build_object('papel', v_papel))); exception when others then null; end;
       begin r := r || jsonb_build_object('oracoes', oracoes_listar('{}'::jsonb)); exception when others then null; end;
       begin r := r || jsonb_build_object('entidadesApelidos', entidades_apelidos_listar('{}'::jsonb)); exception when others then null; end;
       if v_pessoa is not null then
         begin r := r || jsonb_build_object('minhaCurimba', curimba_minha(jsonb_build_object('pessoaId', v_pessoa))); exception when others then null; end;
       end if;
     end if;
     if coalesce((p ->> 'me')::boolean, false) then
       r := r || jsonb_build_object('abasOferendas', oferenda_abas_listar('{}'::jsonb), 'videosPublicada', videos_publicada('{}'::jsonb),
                                    'ervasPublicada', ervas_publicada('{}'::jsonb), 'guiasPublicada', guias_publicada('{}'::jsonb),
                                    'amaciPublicada', amaci_publicada('{}'::jsonb),
                                    'iemanja', iemanja_resumo('{}'::jsonb));
     end if;
     return r;
   end;
   $$`],
  // ================================================== v168: bloco da fila na aba Geral — "Visível para todos" (só o root)
  // Desligado (começa assim), alunos, consulentes e grupo Oferenda não veem o bloco da fila nem a doação na Geral.
  [627, `insert into sistema (chave, valor) values ('fila_bloco_geral', 'false') on conflict (chave) do nothing`],
  // ---------- v173: dia da semana das giras ----------
  // O admin da Gira marca no bloco Admin (fim da aba Gira) o dia da semana em que as giras acontecem (0 = domingo …
  // 6 = sábado; começa na quarta). Fica numa chave própria de sistema, e não dentro de config_casa, porque o Salvar das
  // Configurações da casa (root) regrava aquele JSON inteiro. Vai para o app junto com a config (config_casa).
  [632, `insert into sistema (chave, valor) values ('dia_gira', '3') on conflict (chave) do nothing`],
  // ---------- v175: recado para a corrente, um só para todos os dias ----------
  // O recado deixa de ser de cada gira: é um só, no topo da aba Gira em todos os dias, até alguém mudar. Fica em
  // sistema.recado_corrente (sobe a versão dos dados: todo mundo recebe o recado novo) e vai junto com a config.
  // Começa com o recado da última gira em aberto que tinha um. As giras encerradas continuam com o recado delas.
  [639, `insert into sistema (chave, valor)
     values ('recado_corrente', coalesce((select recado from giras where not encerrada and recado <> '' order by data desc limit 1), ''))
   on conflict (chave) do nothing`],
  // ---------- v178: Regras da casa ----------
  // O jeito de cada terreiro conduzir a escala e a limpeza (Admin root → Regras da casa): o mínimo de pessoas no
  // Suporte, quem pode receber o 2º cambone e quantas turmas da limpeza. Chave própria de sistema (como dia_gira), para
  // o Salvar dos Nomes e textos não apagar; vai para o app junto com a config (config_casa.regras). Vazio = o padrão,
  // que é o jeito de antes (shared/config.js REGRAS_PADRAO). As turmas podem ir até 12.
  [644, `insert into sistema (chave, valor) values ('regras_casa', '{}') on conflict (chave) do nothing`],
  // p = { regras } (já validadas no servidor) → a config da casa, já com as regras novas.
  [649, `create or replace function regras_casa_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into sistema (chave, valor) values ('regras_casa', coalesce(p -> 'regras', '{}'::jsonb)::text)
     on conflict (chave) do update set valor = excluded.valor;
     return config_casa();
   end;
   $$`],
  // Aparelhos que recebem a notificação (Web Push) de consulta paga: só quem administra o Oráculo se inscreve.
  [659, `create table if not exists push_inscricoes (
     endpoint   text primary key,
     chave      text not null,
     criado_em  timestamptz not null default now()
   )`],
  [662, `insert into sistema (chave, valor) values ('oraculo_config', '{}') on conflict (chave) do nothing`],
  // Visível para todos: nasce desligado (só quem administra o Oráculo vê a aba até ligar).
  [663, `insert into sistema (chave, valor) values ('oraculo_publicado', 'false') on conflict (chave) do nothing`],
  // ---------- v186: sai o bloco Versão do app (Admin root) ----------
  // A versão de cada aparelho e o "forçar atualização" saíram (a troca de versão continua sozinha, pelo service
  // worker). Apaga a tabela e as funções da v170 e a versão exigida, para nenhum aparelho receber ordem de atualizar.
  [706, `drop function if exists app_versao_registrar(jsonb)`],
  [707, `drop function if exists app_versoes_listar(jsonb)`],
  [708, `drop function if exists app_versao_exigir(jsonb)`],
  [709, `drop function if exists app_versao_exigida(jsonb)`],
  [710, `drop table if exists app_versoes`],
  [711, `delete from sistema where chave = 'app_versao_exigida'`],
  [738, `insert into sistema (chave, valor) values ('ebook_popup', 'false') on conflict (chave) do nothing`],
  [803, `insert into sistema (chave, valor) values ('festa_sinal_releitura', '1') on conflict (chave) do nothing`],
  [805, `insert into sistema (chave, valor) values ('festa_sinal_releitura2', '1') on conflict (chave) do nothing`],
  // ================================================== v221: quem entrou nas abas passa a guardar 7 dias (era 3)
  [872, `create or replace function visita_registrar(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
   begin
     insert into visitas_abas (chave, aba, dia, nome) values (p ->> 'chave', p ->> 'aba', v_hoje, coalesce(p ->> 'nome', ''))
     on conflict (chave, aba, dia) do update set vezes = visitas_abas.vezes + 1, ultima = now(), nome = excluded.nome;
     delete from visitas_abas where dia < v_hoje - 6;
     return '{}'::jsonb;
   end;
   $$`],
  [873, `create or replace function visitas_registrar(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
   begin
     insert into visitas_abas (chave, aba, dia, nome)
     select p ->> 'chave', a, v_hoje, coalesce(p ->> 'nome', '')
       from (select distinct jsonb_array_elements_text(coalesce(p -> 'abas', '[]'::jsonb)) as a) x
     on conflict (chave, aba, dia) do update set vezes = visitas_abas.vezes + 1, ultima = now(), nome = excluded.nome;
     delete from visitas_abas where dia < v_hoje - 6;
     return '{}'::jsonb;
   end;
   $$`],
  [874, `create or replace function visitas_listar(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(jsonb_build_object(
         'chave', v.chave, 'aba', v.aba, 'dia', v.dia, 'vezes', v.vezes, 'ultima', v.ultima,
         'nome', coalesce(pe.nome, al.nome, nullif(v.nome, ''), 'Sem nome'),
         'grupo', case when pe.id is not null then case when pe.funcao = 'curimba' then 'Curimba' else 'Corrente' end
                       when al.id is not null then coalesce(t.nome, 'Alunos sem turma')
                       else 'Outros' end
       ) order by v.ultima desc), '[]'::jsonb)
     from visitas_abas v
     left join pessoas pe on v.chave like 'p:%' and pe.id::text = substr(v.chave, 3)
     left join alunos al on v.chave like 'a:%' and al.id::text = substr(v.chave, 3)
     left join turmas_alunos t on t.id = al.turma_id
     where v.dia >= (now() at time zone 'America/Sao_Paulo')::date - 6
   $$`],
  // ================================================== v222: notificações pelo WhatsApp (API da Meta), por casa
  // Tudo leva a casa ('cpj' por enquanto): quando outra casa entrar, cada uma tem a sua configuração e a sua fila.
  // integracoes: a configuração de cada serviço externo (config, sem segredo) e os segredos cifrados pelo servidor
  // (SEGREDOS_CHAVE, api/_lib/segredos.js): o banco sozinho não abre o token da Meta.
  [875, `create table if not exists integracoes (
     casa          text not null default 'cpj',
     tipo          text not null,
     config        jsonb not null default '{}'::jsonb,
     segredos      text not null default '',
     atualizado_em timestamptz not null default now(),
     primary key (casa, tipo)
   )`],
  // Fila (e histórico) das mensagens. ref é a chave do aviso (ex.: 'asaas:B:pay_x:vencida'): o mesmo aviso não sai duas
  // vezes, mesmo com o ASAAS reenviando o evento.
  [876, `create table if not exists notificacoes (
     id            uuid primary key default gen_random_uuid(),
     casa          text not null default 'cpj',
     canal         text not null default 'whatsapp',
     ref           text not null,
     origem        text not null,
     evento        text not null,
     chave         text,
     nome          text not null default '',
     telefone      text not null default '',
     modelo        text not null,
     idioma        text not null,
     params        jsonb not null default '[]'::jsonb,
     status        text not null default 'pendente' check (status in ('pendente', 'enviada', 'entregue', 'lida', 'falhou', 'ignorada')),
     tentativas    int not null default 0,
     erro          text,
     wamid         text,
     criado_em     timestamptz not null default now(),
     atualizado_em timestamptz not null default now(),
     unique (casa, ref)
   )`],
  [877, `create index if not exists notificacoes_wamid on notificacoes (wamid) where wamid is not null`],
  [878, `create index if not exists notificacoes_falhas on notificacoes (casa, criado_em) where status = 'falhou'`],
  [879, `create index if not exists notificacoes_recentes on notificacoes (casa, criado_em desc)`],
  // Quem respondeu SAIR (ou o root tirou): não recebe mais nada daquela casa.
  [880, `create table if not exists notificacoes_bloqueio (
     casa     text not null default 'cpj',
     telefone text not null,
     motivo   text not null default '',
     em       timestamptz not null default now(),
     primary key (casa, telefone)
   )`],
  [881, `create or replace function integracao_ler(p jsonb)
   returns jsonb language sql stable as $$
     select jsonb_build_object('config', i.config, 'segredos', i.segredos, 'atualizadoEm', i.atualizado_em)
       from integracoes i where i.casa = p ->> 'casa' and i.tipo = p ->> 'tipo'
   $$`],
  // segredos ausente: mantém os guardados.
  [882, `create or replace function integracao_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     insert into integracoes (casa, tipo, config, segredos)
     values (p ->> 'casa', p ->> 'tipo', coalesce(p -> 'config', '{}'::jsonb), coalesce(p ->> 'segredos', ''))
     on conflict (casa, tipo) do update set config = excluded.config,
       segredos = case when p ? 'segredos' then excluded.segredos else integracoes.segredos end, atualizado_em = now();
     return integracao_ler(p);
   end;
   $$`],
  // Resultado do envio à Meta: { id, ok, wamid?, erro? }.
  [885, `create or replace function notificacao_resultado(p jsonb)
   returns jsonb language sql as $$
     update notificacoes set status = case when (p ->> 'ok')::boolean then 'enviada' else 'falhou' end,
       wamid = coalesce(p ->> 'wamid', wamid), erro = case when (p ->> 'ok')::boolean then null else left(p ->> 'erro', 300) end,
       tentativas = tentativas + 1, atualizado_em = now()
      where id = (p ->> 'id')::uuid;
     select '{}'::jsonb
   $$`],
  // Situação que a Meta avisa pelo webhook: { itens: [{ wamid, status: sent|delivered|read|failed, erro? }] }.
  // Não volta atrás (um 'sent' atrasado não apaga o 'lida').
  [886, `create or replace function notificacao_status(p jsonb)
   returns jsonb language sql as $$
     with x as (
       select i ->> 'wamid' as wamid, i ->> 'erro' as erro,
              case i ->> 'status' when 'sent' then 'enviada' when 'delivered' then 'entregue' when 'read' then 'lida' when 'failed' then 'falhou' end as status
         from jsonb_array_elements(coalesce(p -> 'itens', '[]'::jsonb)) i
     )
     update notificacoes n set status = x.status, erro = case when x.status = 'falhou' then left(x.erro, 300) else n.erro end, atualizado_em = now()
       from x
      where n.wamid = x.wamid and x.status is not null
        and case when x.status = 'falhou' then n.status in ('pendente', 'enviada')
                 else array_position(array['pendente', 'enviada', 'entregue', 'lida'], x.status)
                      > coalesce(array_position(array['pendente', 'enviada', 'entregue', 'lida'], n.status), 0) end;
     select '{}'::jsonb
   $$`],
  [887, `create or replace function notificacao_bloquear(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if coalesce((p ->> 'remover')::boolean, false) then
       delete from notificacoes_bloqueio where casa = p ->> 'casa' and telefone = p ->> 'telefone';
     else
       insert into notificacoes_bloqueio (casa, telefone, motivo) values (p ->> 'casa', p ->> 'telefone', coalesce(p ->> 'motivo', ''))
       on conflict (casa, telefone) do nothing;
     end if;
     return '{}'::jsonb;
   end;
   $$`],
  // ================================================== v224: identidade da casa (Admin root), para o app servir a outros terreiros
  // Nome, sigla, endereço, localização e logo em sistema.casa (vai junto com a config). Roda uma vez: o banco que já tem
  // usuários é o da CPJ e recebe o que antes era fixo no código; banco novo começa vazio (padrão neutro em shared/config.js).
  [897, `do $$ begin
     if not exists (select 1 from sistema where chave = 'casa') then
       if exists (select 1 from usuarios) then
         insert into sistema (chave, valor) values ('casa', '{"nome": "Casa do Pai João", "sigla": "CPJ", "endereco": "Rua Osmar Fregona, 137 · SP", "lat": -23.657490334040926, "lon": -46.66805779097073, "raio": 200, "logo": "/img/terreiro.png"}');
         update sistema set valor = ('{"responsavel": "Michelle", "dirigente": "Mãe Vê", "sugestao": "Mi/Mãe Vê"}'::jsonb || valor::jsonb)::text where chave = 'config_casa';
       else
         insert into sistema (chave, valor) values ('casa', '{}');
       end if;
     end if;
   end $$`],
  // Só a logo atual; o id é o md5 da imagem.
  [898, `create table if not exists casa_logos (
     id         uuid primary key,
     imagem     text not null,
     criado_em  timestamptz not null default now()
   )`],
  // p = { casa } (já validada no servidor; a logo é gravada à parte e continua) → a config da casa.
  [899, `create or replace function casa_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update sistema set valor = (valor::jsonb || (p -> 'casa'))::text where chave = 'casa';
     return config_casa();
   end;
   $$`],
  [900, `create or replace function casa_logo_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_id uuid := md5(p ->> 'logo')::uuid;
   begin
     delete from casa_logos where id <> v_id;
     insert into casa_logos (id, imagem) values (v_id, p ->> 'logo') on conflict (id) do nothing;
     update sistema set valor = (valor::jsonb || jsonb_build_object('logo', '/api/auth/logo?id=' || v_id))::text where chave = 'casa';
     return config_casa();
   end;
   $$`],
  [901, `create or replace function casa_logo(p jsonb)
   returns jsonb language sql stable as $$
     select to_jsonb(imagem) from casa_logos where id = (p ->> 'id')::uuid
   $$`],
  // ================================================== v225: textos fixos da CPJ viram configuração
  // Nome da entidade do Oráculo (sistema.casa.oraculo) e o WhatsApp dele, que eram fixos no código. Roda uma vez (a chave
  // 'oraculo' é a marca): o banco que já tem usuários é o da CPJ; banco novo começa em branco.
  [902, `do $$ begin
     if exists (select 1 from sistema where chave = 'casa' and not (valor::jsonb ? 'oraculo')) then
       if exists (select 1 from usuarios) then
         update sistema set valor = (valor::jsonb || '{"oraculo": "Maria Mulambo"}'::jsonb)::text where chave = 'casa';
         update sistema set valor = ('{"contato": "11985546979"}'::jsonb || valor::jsonb)::text where chave = 'oraculo_config';
       else
         update sistema set valor = (valor::jsonb || '{"oraculo": ""}'::jsonb)::text where chave = 'casa';
       end if;
     end if;
   end $$`],
  // ================================================== v226: módulos que cada casa usa e casa nova sem dados da CPJ
  // sistema.modulos_desligados: lista das chaves de MODULOS (shared/permissoes.js). Roda uma vez (a própria chave é a marca).
  // O banco que já tem usuários é o da CPJ: tudo ligado, e recebe o que era padrão no código (campos da Transparência e o
  // botão de pagar a festa). Banco novo: tudo desligado, o root liga o que a casa usa.
  [903, `do $$ begin
     if not exists (select 1 from sistema where chave = 'modulos_desligados') then
       if exists (select 1 from usuarios) then
         insert into sistema (chave, valor) values ('modulos_desligados', '[]');
         update sistema set valor = ('{"valorMensalidade": 110, "pagadoresAporte": ["Aurora Artigos Religiosos E Treinamentos Ltda"],
           "campos": {"debitos": ["Aluguel", "Contador", "Luz", "Água", "Velas (mês)"], "creditos": []},
           "debitosPadrao": [{"nome": "Aluguel", "valor": 7131.59}, {"nome": "Contador", "valor": 350}, {"nome": "Luz", "valor": 45},
             {"nome": "Água", "valor": 180}, {"nome": "Velas (mês)", "valor": 480}]}'::jsonb || valor::jsonb)::text where chave = 'transparencia';
         insert into festa_leitura as f (festa, pagar_link, pagar_valor) values ('iemanja2026', 'https://www.asaas.com/000/c/1xxqqjrca0525h40', 120)
         on conflict (festa) do update set pagar_link = coalesce(f.pagar_link, excluded.pagar_link), pagar_valor = coalesce(f.pagar_valor, excluded.pagar_valor);
       else
         insert into sistema (chave, valor) values ('modulos_desligados',
           '["ervas", "oferendas", "guias", "asaas", "transparencia", "amaci", "curimba", "videos", "diario", "oraculo", "galeria"]');
       end if;
     end if;
   end $$`],
  [904, `create or replace function modulos_desligados()
   returns jsonb language sql stable as $$
     select coalesce((select valor::jsonb from sistema where chave = 'modulos_desligados'), '[]'::jsonb)
   $$`],
  [905, `create or replace function config_casa(p jsonb default '{}'::jsonb)
   returns jsonb language sql stable as $$
     select coalesce((select valor::jsonb from sistema where chave = 'config_casa'), '{}'::jsonb)
         || jsonb_build_object('diaGira', coalesce((select valor from sistema where chave = 'dia_gira'), '3'),
                               'recado', coalesce((select valor from sistema where chave = 'recado_corrente'), ''),
                               'regras', coalesce((select valor::jsonb from sistema where chave = 'regras_casa'), '{}'::jsonb),
                               'casa', coalesce((select valor::jsonb from sistema where chave = 'casa'), '{}'::jsonb),
                               'desligados', modulos_desligados());
   $$`],
  // p = { desligados: [chave] } (já validada no servidor) → a config da casa.
  [906, `create or replace function modulos_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     update sistema set valor = (p -> 'desligados')::text where chave = 'modulos_desligados';
     return config_casa();
   end;
   $$`],
  // ================================================== v248: limpar as mensagens que falharam
  // A linha continua no banco: a ref dela impede que o mesmo aviso saia se o ASAAS repetir o evento.
  [1028, `alter table notificacoes add column if not exists limpa_em timestamptz`],
  // Falhas para tentar de novo: até 3 tentativas, só das últimas 48 h (aviso velho não serve mais). origem: só as dela. ref: a cobrança do botão Pix.
  [1029, `create or replace function notificacoes_reenviar(p jsonb)
   returns jsonb language sql stable as $$
     select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'ref', n.ref, 'telefone', n.telefone, 'modelo', n.modelo, 'idioma', n.idioma, 'params', n.params)), '[]'::jsonb)
       from (select * from notificacoes where casa = p ->> 'casa' and status = 'falhou' and tentativas < 3 and limpa_em is null
               and (p ->> 'origem' is null or origem = p ->> 'origem')
               and telefone <> '' and criado_em > now() - interval '48 hours' order by criado_em limit coalesce((p ->> 'limite')::int, 30)) n
   $$`],
  // As que falharam até agora somem do painel e da fila de tentar de novo.
  [1031, `create or replace function notificacoes_limpar_falhas(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_n int;
   begin
     update notificacoes set limpa_em = now() where casa = p ->> 'casa' and status = 'falhou' and limpa_em is null;
     get diagnostics v_n = row_count;
     return jsonb_build_object('limpas', v_n);
   end;
   $$`],
  // ================================================== v250: aviso de cobrança sem celular diz o motivo
  // Põe o aviso na fila numa ida só: acha a pessoa (chave 'p:'/'a:' dada, a referência do cliente no ASAAS ou o hash do
  // CPF), escolhe o celular (o do cadastro; sem ele, o telefoneReserva) e confere o bloqueio.
  // Repetido (mesma casa e ref): { repetido: true }. Sem celular ou bloqueado: grava como 'ignorada', com o motivo.
  [1033, `create or replace function notificacao_criar(p jsonb)
   returns jsonb language plpgsql as $$
   declare
     v_casa text := coalesce(p ->> 'casa', 'cpj');
     v_ref text := nullif(p ->> 'referencia', '');
     v_hash text := nullif(p ->> 'cpfHash', '');
     v_chave text := nullif(p ->> 'chave', '');
     v_nome text := coalesce(p ->> 'nome', '');
     v_cel text := '';
     v_tel text;
     v_status text := 'pendente';
     v_erro text;
     v_id uuid;
     v_achou boolean := false;
     v_params jsonb;
   begin
     if v_chave is null and v_ref ~ '^[pa]:[0-9a-f-]{36}$' then v_chave := v_ref; end if;
     if v_chave is null and v_hash is not null then
       select 'p:' || pc.pessoa_id::text into v_chave from pessoas_cpf pc join pessoas pe on pe.id = pc.pessoa_id
        where pc.hash = v_hash and pe.saida is null limit 1;
       if v_chave is null then
         select 'a:' || ac.aluno_id::text into v_chave from alunos_cpf ac join alunos al on al.id = ac.aluno_id
          where ac.hash = v_hash and al.saida is null limit 1;
       end if;
     end if;
     if v_chave like 'p:%' then
       select pe.nome, coalesce(pe.perfil -> 'info' ->> 'celular', '') into v_nome, v_cel from pessoas pe
        where pe.id::text = substr(v_chave, 3) and pe.saida is null;
       v_achou := found;
     elsif v_chave like 'a:%' then
       select al.nome, coalesce(al.perfil -> 'info' ->> 'celular', '') into v_nome, v_cel from alunos al
        where al.id::text = substr(v_chave, 3) and al.saida is null;
       v_achou := found;
     end if;
     if not v_achou then v_chave := null; v_nome := coalesce(p ->> 'nome', ''); v_cel := ''; end if;
     v_tel := regexp_replace(coalesce(nullif(regexp_replace(coalesce(v_cel, ''), '[^0-9]', '', 'g'), ''), coalesce(p ->> 'telefoneReserva', '')), '[^0-9]', '', 'g');
     if length(v_tel) in (10, 11) then v_tel := '55' || v_tel; end if;
     if v_tel !~ '^[1-9][0-9]{9,14}$' then
       v_status := 'ignorada';
       v_erro := case
         when p ->> 'origem' is distinct from 'asaas' then 'sem celular'
         when v_achou then 'sem celular no cadastro e no ASAAS'
         when v_ref ~ '^[pa]:[0-9a-f-]{36}$' then 'sem celular: a pessoa não está mais ativa no cadastro e o ASAAS não tem o número'
         when coalesce(p ->> 'nome', '') = '' then 'sem celular: não foi possível ler o cliente no ASAAS'
         else 'sem celular: cliente do ASAAS não ligado ao cadastro (confira se o CPF é o mesmo nos dois) e sem número no ASAAS' end;
     elsif exists (select 1 from notificacoes_bloqueio b where b.casa = v_casa and b.telefone = v_tel) then
       v_status := 'ignorada'; v_erro := 'pediu para não receber';
     end if;
     -- O parâmetro '{{nome}}' vira o primeiro nome de quem recebe (do cadastro, senão o do cliente no ASAAS).
     select coalesce(jsonb_agg(case when e = '"{{nome}}"'::jsonb
                                    then to_jsonb(coalesce(nullif(split_part(btrim(coalesce(v_nome, '')), ' ', 1), ''), 'tudo bem'))
                                    else e end order by o), '[]'::jsonb)
       into v_params from jsonb_array_elements(coalesce(p -> 'params', '[]'::jsonb)) with ordinality t(e, o);
     insert into notificacoes (casa, ref, origem, evento, chave, nome, telefone, modelo, idioma, params, status, erro)
     values (v_casa, p ->> 'ref', p ->> 'origem', p ->> 'evento', v_chave, coalesce(v_nome, ''), coalesce(v_tel, ''),
             p ->> 'modelo', p ->> 'idioma', v_params, v_status, v_erro)
     on conflict (casa, ref) do nothing
     returning id into v_id;
     if v_id is null then return jsonb_build_object('repetido', true); end if;
     delete from notificacoes where casa = v_casa and criado_em < now() - interval '180 days';
     return jsonb_build_object('id', v_id, 'status', v_status, 'erro', v_erro, 'telefone', v_tel, 'nome', coalesce(v_nome, ''), 'params', v_params);
   end;
   $$`],
  // ================================================== v272: aviso no aparelho de cadastro novo pelo login
  // Aparelhos de quem edita Alunos que pediram o aviso. pendente: o próximo aviso que chegar ao aparelho é de cadastro
  // (o push vai sem conteúdo; o service worker pergunta o tipo).
  [1113, `create table if not exists cadastro_push (
     endpoint  text primary key,
     chave     text not null,
     pendente  boolean not null default false,
     criado_em timestamptz not null default now()
   )`],
  [1114, `create or replace function cadastro_push_salvar(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if coalesce((p ->> 'remover')::boolean, false) then
       delete from cadastro_push where endpoint = p ->> 'endpoint';
     else
       insert into cadastro_push (endpoint, chave) values (p ->> 'endpoint', p ->> 'chave')
       on conflict (endpoint) do update set chave = excluded.chave;
     end if;
     return jsonb_build_object('ok', true);
   end;
   $$`],
  // Cadastro novo: marca os aparelhos inscritos e devolve os endereços deles.
  [1115, `create or replace function cadastro_push_marcar(p jsonb default '{}'::jsonb)
   returns jsonb language plpgsql as $$
   begin
     update cadastro_push set pendente = true;
     return coalesce((select jsonb_agg(endpoint) from cadastro_push), '[]'::jsonb);
   end;
   $$`],
  // v275: o aparelho pergunta de que é o aviso que acabou de chegar (e a marca é gasta): cadastro novo, pedido de treino
  // (root), treino que chegou (quem pediu) ou, sem marca, pagamento.
  [1135, `create or replace function push_tipo(p jsonb)
   returns jsonb language plpgsql as $$
   declare v_adm boolean;
   begin
     update cadastro_push set pendente = false where endpoint = p ->> 'endpoint' and pendente;
     if found then return jsonb_build_object('tipo', 'cadastro'); end if;
     update treinos_push t set pendente = false where t.endpoint = p ->> 'endpoint'
        and t.adm = (select x.adm from treinos_push x where x.endpoint = p ->> 'endpoint' and x.pendente order by x.adm limit 1) returning t.adm into v_adm;
     return jsonb_build_object('tipo', case when v_adm then 'treinoPedido' when not v_adm then 'treinoPronto' else 'pagamento' end);
   end;
   $$`],
  // Aparelho que não recebe mais (ou desligado no Oráculo, que cancela a inscrição do navegador) sai de todas as listas.
  [1136, `create or replace function push_inscrever(p jsonb)
   returns jsonb language plpgsql as $$
   begin
     if coalesce((p ->> 'remover')::boolean, false) then
       delete from push_inscricoes where endpoint = p ->> 'endpoint';
       delete from amaci_push where endpoint = p ->> 'endpoint';
       delete from grupo_push where endpoint = p ->> 'endpoint';
       delete from cadastro_push where endpoint = p ->> 'endpoint';
       delete from treinos_push where endpoint = p ->> 'endpoint';
     else
       insert into push_inscricoes (endpoint, chave) values (p ->> 'endpoint', p ->> 'chave')
       on conflict (endpoint) do update set chave = excluded.chave, criado_em = now();
     end if;
     return jsonb_build_object('ok', true);
   end;
   $$`],
  // ================================================== v280: histórico do WhatsApp por conta e por tipo de aviso
  // Bloco do Admin root (todas) e sub-aba WhatsApp do Oráculo (origem): em 30 dias, quantas de cada situação (no total, por
  // conta e, em porTipo, por conta, situação e aviso) e as últimas 50 de cada conta, situação e aviso. A conta do ASAAS sai da ref (asaas:A:… ou asaas:B:…); o lembrete de
  // vencidos soma as contas, então é um grupo à parte.
  [1164, `create or replace function notificacoes_painel(p jsonb)
   returns jsonb language sql stable as $$
     with m as (
       select n.*, case when n.origem in ('oraculo', 'teste') then n.origem
                        when n.ref like 'asaas:A:%' then 'A' when n.ref like 'asaas:B:%' then 'B'
                        when n.ref like 'semanal:%' then 'semanal' else 'outras' end as conta
         from notificacoes n
        where n.casa = p ->> 'casa' and n.limpa_em is null and (p ->> 'origem' is null or n.origem = p ->> 'origem')
          and n.criado_em > now() - interval '30 days'
     ), t as (select conta, status, evento, count(*) as n from m group by conta, status, evento),
     q as (select conta, status, sum(n) as n from t group by conta, status)
     select jsonb_build_object(
       'ultimas', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'evento', n.evento, 'origem', n.origem, 'conta', n.conta, 'nome', n.nome,
                    'telefone', n.telefone, 'modelo', n.modelo, 'status', n.status, 'erro', n.erro, 'tentativas', n.tentativas,
                    'criadoEm', n.criado_em, 'atualizadoEm', n.atualizado_em) order by n.criado_em desc)
                  from (select *, row_number() over (partition by conta, status, evento order by criado_em desc) as ordem from m) n where n.ordem <= 50), '[]'::jsonb),
       'contagem', coalesce((select jsonb_object_agg(s.status, s.n) from (select status, sum(n) as n from q group by status) s), '{}'::jsonb),
       'porConta', coalesce((select jsonb_object_agg(c.conta, c.n) from (select conta, jsonb_object_agg(status, n) as n from q group by conta) c), '{}'::jsonb),
       'porTipo', coalesce((select jsonb_object_agg(c.conta, c.x) from (select conta, jsonb_object_agg(status, y) as x
                    from (select conta, status, jsonb_object_agg(evento, n) as y from t group by conta, status) s group by conta) c), '{}'::jsonb),
       'bloqueados', (select count(*) from notificacoes_bloqueio where casa = p ->> 'casa'))
   $$`],
];
