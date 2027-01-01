# Visão, intenção e roadmap

## O que é

PWA da **Casa do Pai João (CPJ)** para organizar a corrente e as giras:

- cadastro da corrente (médiuns, extras, passes, cambones, senhas, curimba), alunos e licenças;
- presença, entidade do dia, **sorteio de cambones e médiuns de passe** com rodízio, remanejamento de faltas, ajuste manual, publicação da escala e exportação para o **WhatsApp** (texto e imagem PNG);
- perfil de cada pessoa (informações, orixás, guias, guias de atendimento, afinidades);
- eventos da casa, oferendas, compra coletiva de ervas, histórico e estatísticas;
- venda de guias (aba Compras): o admin cadastra grupos e itens com foto, estoque e valor; a corrente pede e o admin fecha cada pedido numerado, marca ok e exporta;
- aulas de curimba (aba à parte): alunos da corrente ou de fora, aulas, presença e gráfico de presença;
- amaci de cada orixá (aba Amaci), com o conteúdo da apostila de orixás; o admin libera os orixás por turma de alunos;
- vídeos do YouTube das giras (aba Vídeos: o admin publica para toda a corrente ou deixa só para os admins), por mês e classificados por orixá/linha;
- álbum de fotos por gira/evento (aba Fotos, hoje desligada): todos veem, quem entrou com senha envia; os arquivos ficam no Cloudflare R2 gratuito;
- Galeria de fotos na aba Geral, para a corrente e os alunos;
- Diário pessoal de cada um, que ninguém mais lê;
- fila de senhas da gira, com página pública e tela de TV;
- Oráculo de Maria Mulambo: agenda de consultas pagas por Pix, aberta também a quem não é da corrente;
- PDFs e outros itens à venda (aba Compras, com popup de destaque);
- Festa de Iemanjá e sub-aba Iemanjá das Oferendas (oferendas, transporte com vagas);
- cobranças pelo ASAAS: Pix, pagamentos em atraso, aba Financeiro e Painel da Transparência.

## Para quem

- **Michelle** (admin) monta a escala: presença, sorteio, ajustes, publicação, encerramento.
- **A corrente** entra com e-mail, celular ou CPF e a senha e vê o resultado: a própria função na gira, a escala publicada, eventos, aniversariantes; declara ausência, preenche o perfil, pede ervas e participa das oferendas.
- **Mãe Vê** acompanha a própria agenda do Oráculo; os **clientes** (qualquer pessoa com login) marcam e pagam a consulta.
- **Root** cuida de usuários, perfis e correções de histórico.

## Intenção (o que guia as decisões)

- **A escala sai pronta para o WhatsApp.** O fim do ciclo é a mensagem/imagem no grupo da corrente.
- **Sorteio justo e explicável:** rodízio por recência e repetição, respeitando quem está apto em cada linha e as afinidades de cada pessoa.
- **A admin decide no fim:** o sorteio sugere; remanejar, ajuste manual e publicar ficam na mão dela. Nada aparece para a corrente antes de publicar.
- **Celular primeiro:** tudo pensado para 390 px, usado durante a semana e no dia da gira.
- **Custo zero e manutenção mínima:** Vercel Hobby + Neon gratuito, sem framework, sem bundler, sem dependências npm.

## Roadmap

### Em aberto

- **Configuração por terreiro (começou na v178 com as Regras da casa; a Identidade da casa é a v224).** Desde a v226, cada casa liga os módulos que usa e o banco novo nasce sem dados da CPJ; montar um banco novo de verdade na Neon ainda não foi testado (só no CI). A Festa de Iemanjá guarda nome, período e links de 2026 no código (`api/_lib/festaIemanja.js`). Os textos com o nome da CPJ viraram configuração na v225. Ainda fixo no código e diferente de casa para casa: o acesso `cpj` (interno), a apostila do Amaci e os PDFs de guia, os nomes das funções, as linhas/entidades e a lista de orixás. A troca de constraint das turmas (1 a 12) na v178 supõe os nomes padrão do Postgres (`pessoas_limpeza_check`, `giras_limpeza_check`); conferir no CI que a turma 8 grava.
- **Compatibilidade com o app anterior, para remover a partir de 30/11/2026.** O bloco Versão do app, que mostrava quem ainda estava numa versão antiga, saiu na v186: não há mais como conferir antes; o app se atualiza sozinho ao abrir. Sai: `POST /api/auth/visita`; os `rewrites` de `sortear`/`remanejar` e de `/api/importar` (com o `req.query.acao` dos POST); a resposta de `/auth/inicio` sem `parcial`; o "app antigo sem o campo celular" do `criarSenha`; o `skipWaiting` de transição do `sw-modelo.js`. Os testes que conferem esses caminhos saem junto.

- **Diário com a Saúde na mesma tela: falta conferir num celular de verdade** (o dia, pressão, Meus remédios, Histórico e o relatório).
- **Treinos (sub-aba do Diário): falta conferir num celular de verdade** (colar a ficha, marcar no treino, Iniciar/Finalizar com a tela bloqueada, abrir o vídeo, a evolução, o peso e as medidas, a corrida e o cronômetro dela, o relatório, o cadastro de treinos, o pedido de treino com o aviso nos dois aparelhos, as competições e os desafios criados pelas pessoas).
- **Diabetes no Diário (MVP): pronto, falta conferir no celular.** As telas foram conferidas só na prévia com dados injetados (a demo não tem glicemia). Falta olhar o relatório em imagem num iPhone e num Android. Depois do MVP — **fase 2**: pressão arterial, cuidado com os pés, lembretes e leitura de glicosímetro por Bluetooth; **fase 3**: foto do prato/glicosímetro com IA.
- **Oráculo de Maria Mulambo (v181): pronto, falta ligar e testar de verdade.** Banco e rotas têm teste de API no CI (com ASAAS falso); as telas foram conferidas na prévia só com dados injetados (a demo não tem o Oráculo). Para ligar a notificação: `node scripts/vapid.js` e as duas chaves `VAPID_*` na Vercel; a Mãe Vê entra com o login dela num perfil com Oráculo → Editar e toca em Ativar avisos no celular. A aba nasce com Visível para todos desligado: ligar quando a agenda estiver pronta. Falta testar no sandbox do ASAAS (link, pagamento, webhook) e a notificação num iPhone e num Android. A aba não tem fotos como a referência (só o selo da casa): mandar as fotos se quiser. Não está nos Guias em PDF.
- **PDFs à venda (v191; genéricos na aba Compras desde a v195): pronto, falta enviar o PDF, ligar e testar de verdade.** A migração e as rotas têm teste de API (`e-book: root liga o popup…`), que só roda no CI (aqui não há Postgres). A marca d'água foi testada com o PDF real (24 páginas) e conferida renderizada; o popup e o bloco das Compras foram conferidos na prévia só com dados injetados (a demo não tem o e-book). Para ligar: aba Compras → sub-aba ASAAS → 📚 PDFs à venda → ✎ no PDF → **Enviar o arquivo PDF** e ligar Visível (e o Destaque, para o popup). Falta testar no sandbox do ASAAS e o download num iPhone (no app instalado, o arquivo pode abrir na visualização em vez de ir para Arquivos; o **Salvar o arquivo de novo** cobre isso enquanto o app está aberto). Ideias contra compartilhamento ainda não feitas: marca invisível (texto branco em cada página com o número da compra), senha de abertura no PDF (o e-mail ou o CPF da pessoa) e link de download que vence em minutos.
- **Gestão de Conduta e Risco não foi conferida na tela.** O banco e as regras têm teste no CI; falta olhar o bloco no app publicado (corrente e root).
- **Aba Fotos está desligada no código** (`FOTOS_ATIVA = false` em `shared/fotos.js`). Para ligar: criar o bucket no Cloudflare R2 e pôr as 4 variáveis `R2_*` na Vercel (ver `.env.example`) e trocar para `true`. O R2 de verdade nunca foi usado: os testes foram com R2 falso (a assinatura confere com os exemplos da AWS). O Guia da Corrente (PDF) ainda não fala da aba.
- **Preço estimado das ervas não tem teste.** A migração v61 roda no CI; a regra (sugestão na Compra, ≈ Usar estimados) foi conferida só na tela, com banco falso.
- **Foto da pessoa no Perfil não tem teste.** A migração v63 roda no CI; tela e permissões foram conferidas com banco falso.
- **Anamnese: o texto do consentimento não passou por um advogado.** Se mudar o sentido, aumentar a versão (ver docs/regras/perfil.md).
- **Anamnese: o compartilhar do arquivo (.txt) no WhatsApp não foi testado num celular.**
- **Guia da Corrente (PDF) desatualizado:** ainda fala de "Sua presença no ano" (saiu da aba Gira) e não fala das Orações.
- **Aba Vídeos não tem teste.** A migração v58 roda no CI; a tela foi conferida com uma API falsa.
- **Afinidade de passe do At. Extra** só existe na aba Pessoas (não no Perfil dele) e não entra na Sugestão Mi/Mãe Vê.
- **Aba Compras: a foto do item não foi testada num celular.**
- **Amaci extra: falta testar com pagamento real.** O Pix da aula avulsa e do plano anual e o aviso no celular não foram vistos com o ASAAS de verdade. Amaci excluído some do dia no painel de quem administra, mesmo com compra paga (a compra continua no banco e em Meus amacis).
- **Aba Amaci fora dos Guias.** O Guia da Corrente e o do Administrador (PDF) ainda não falam da aba.
- **Assinaturas por turma (v267): nunca rodaram contra o ASAAS de verdade.** O fluxo tem teste com ASAAS falso. Antes da turma inteira: conferir no painel se a chave da conta Compras pode criar assinaturas (`SUBSCRIPTION:WRITE`), testar no sandbox e gerar para **uma pessoa só** em produção, vendo a assinatura no painel e o aviso que ela recebe. **Mudar os juros e a multa também nunca rodou de verdade**: começar por uma pessoa só (desmarcar as outras) e conferir no painel.
- **Avisos do ASAAS (sub-aba do Financeiro): nunca rodou contra o ASAAS de verdade.** Tem teste com ASAAS falso. Conferir se as chaves têm `CUSTOMER_NOTIFICATION:READ` e `CUSTOMER_NOTIFICATION:WRITE` e desligar de **uma pessoa só** antes de todos.
- **Pix do ASAAS nunca rodou contra o ASAAS de verdade.** Os testes usam uma API falsa; falta testar no sandbox (gerar o Pix, pagar pelo painel do sandbox, ver o webhook chegar). Para ligar: `ASAAS_COMPRAS_API_KEY`, `ASAAS_COMPRAS_WEBHOOK_TOKEN` e `ASAAS_COMPRAS_API_URL` na Vercel (sandbox em Preview/Development, produção só em Production); no ASAAS, o webhook com a URL `https://cpj-mediuns.vercel.app/api/oferendas?webhook=asaas`, o mesmo token e os eventos de cobrança; reativar a fila; ligar **Pix visível nas Compras** na aba ASAAS. Os Guias em PDF ainda não falam do Pix nem da aba ASAAS.
- **Painel da Transparência (v128) não tem teste e nunca rodou contra o ASAAS de verdade.** A migração roda no CI; a lógica do saldo e a leitura das cobranças foram testadas no Node com banco e ASAAS falsos. Conferir no app publicado: se os filtros `dueDate[ge]`/`paymentDate[ge]` do ASAAS trazem as cobranças certas e se a descrição das doações por Pix é mesmo "Cobrança gerada automaticamente a partir de Pix recebido".
- **Celular único (v127) sem teste da recusa.** O login e o criar senha pelo e-mail/celular têm teste no CI, mas nenhum teste confere a mensagem "Este celular já está em outro cadastro". Celulares repetidos de antes da regra não foram procurados (não há acesso ao banco de produção).
- **UP CPJ levando o CPF (v126) não tem teste.** O UP CPJ e o limite por IP rodam no CI, mas nenhum teste passa um aluno com CPF para a corrente (a recifra foi testada só no Node).
- **Ex-alunos (v125): o ↩ Voltar não tem teste.** Excluir (vai para Ex-alunos) e apagar de vez têm teste no CI; trazer de volta (`aluno_reativar`) não. O bloco foi conferido só com dados falsos.
- **Esqueci a senha pelo WhatsApp (v266): falta ligar e testar com um celular de verdade.** O fluxo tem teste no CI com a Meta falsa. Antes de ligar: conferir na Meta a cota gratuita de mensagens de atendimento (o limite de 900 do app supõe 1.000 por mês) e se ela exige forma de pagamento cadastrada, e se o webhook está com o campo `messages` assinado.
- **Alunos de curimba (v131): quem veio de "de fora" não tem como entrar sozinho.** A migração e o fluxo (turma Curimba, aulas, UP CPJ) têm teste no CI. Esses alunos ficaram sem celular, e-mail, CPF nem senha: só entram depois que a administração cadastrar o celular ou o CPF (Pessoas → Alunos → Editar); o Criar cadastro recusa porque o nome já existe como aluno. Do acesso de grupo `curimba` sobram a recusa da sessão antiga (`lerSessao`) e a visão Curimba do root; as checagens de `eu.grupo === 'curimba'` no backend saíram (nunca eram verdadeiras).
- **Criar cadastro pelo CPF (v130): quem é da corrente sem CPF e sem celular/e-mail no cadastro não entra sozinho.** O fluxo tem teste no CI; a administração precisa cadastrar o CPF ou o celular dessas pessoas.
- **Tarefas da corrente (v190): o banco não rodou fora do CI.** Tem teste de API (`v190: Tarefas da corrente`); a tela foi conferida só no modo demonstração, com dados postos à mão (a demo não tem as tarefas). Ficou de confirmar com a Michelle: responsável fixo por tarefa (e não por gira) e quem marca o feito.
- **Fila de senhas (v164): pronta, falta testar de verdade.** Banco, regras e rotas com teste de API (`v164: fila de senhas`), que ainda não rodou (só no CI). O painel (sub-aba Fila da Gira) foi conferido na tela só com dados injetados no modo demonstração (o `demo.js` não tem a fila); falta usá-lo contra o backend de verdade. A página pública `/fila` foi conferida só na prévia, com API e localização simuladas. Falta testar num celular de verdade: o som (no iPhone precisa de um toque antes e a vibração não existe), a página em segundo plano (o navegador para as consultas; a pessoa precisa deixá-la aberta) e o pedido de localização. A tela de TV e o cartaz foram conferidos na prévia (o QR foi lido certo por um celular); falta abrir a TV na televisão da casa (tamanho e o som) e imprimir o cartaz. Ideia para depois: preencher os atendimentos do Encerrar com as contagens da fila.
- **Fila pelo QR do dia: pronta, falta testar de verdade.** Banco e rotas têm teste de API, que só roda no CI. As telas foram conferidas só na prévia com API simulada: a página `/fila` com o código, o painel (modo, Gerar QR novo, links com a chave) e a TV relendo o código. Não foram vistos: o cartaz de hoje impresso, o Criar cadastro já preenchido (a prévia sem backend não abre o login) e a leitura do QR por um celular. O cartão da senha na Geral (posição, próxima chamada e os números sendo chamados) foi conferido só na prévia, com dados injetados (a demo não tem fila). Depois: pegar senha pelo app com cadastro + localização.
- **Testes no Windows.** `npm test` depende de Linux (`runuser`) e de Postgres local; aqui não roda (o Docker Desktop não subiu). A suíte completa roda no CI do GitHub a cada push em `main`, com todas as migrações aplicadas duas vezes num Postgres novo.
- **Aba Diário (v145): primeira entrega (MVP).** Tem teste de API no CI e foi conferida na tela só no modo demonstração. Ficou para depois: **bloqueio por PIN/biometria** da aba; **cruzamento de padrões** (o Seu acompanhamento já avisa de 3 dias seguidos em vibração densa; falta sugerir firmeza do Anjo da Guarda ou descarrego leve antes da próxima gira); **histórico de ervas quentes** (alertar excesso e sugerir reposição); **busca nos conselhos** por linha ou palavra. A tabela de temperatura das ervas e os fundamentos do Orientador (`shared/diario.js`) precisam da revisão da Casa. O ditado (🎤) não foi testado num celular (no iPhone, o Safari pode não ter). Os Guias em PDF não falam da aba. **v149**: cuidados do dia, barra de energia, sensações neutras/difíceis e Galeria de fotos — conferidos só no modo demonstração. A leitura do conselho por **foto do papel** (Tesseract.js) ficou de fora.
- **Gratidão 21 dias (v210)**: conferida só no modo demonstração (o interruptor do root não roda na demo, que não foi atualizada). Ficou para depois: **lembrete** diário (notificação) e o histórico das jornadas anteriores.
- **Carta do dia (v213)**: as mensagens são um rascunho; falta a **revisão da Casa** antes de ligar o interruptor para todos. Conferida só no modo demonstração (o interruptor do root não roda na demo, que não foi atualizada).
- **Guias em PDF (Corrente e Administrador) mostram o layout antigo da aba Gira**, que saiu do app (a sub-aba Gira antiga foi apagada).
- O doc `claude/regras-sort-mediuns.md` do Project é antigo (out/2026); [regras.md](regras.md) é a referência atual.

- **Avisos do Oráculo pelo WhatsApp: nunca rodaram contra a Meta.** Para ligar: a conta em Admin root → Integrações (item abaixo, passos 1 a 4); os dois modelos aprovados na Meta (texto pronto em Oráculo → WhatsApp); `CRON_SECRET` na Vercel, para o lembrete; e os interruptores da sub-aba. Depois do deploy, conferir no painel de Cron Jobs se `/api/oferendas?cron=diario` aparece e roda.
- **Avisos de cobrança pelo WhatsApp: em teste em produção.** O envio já chega à Meta pelo número próprio; falta a primeira mensagem entregue com a imagem no topo do modelo. Só as partes puras têm teste (`test/whatsapp.test.js`). Para ligar: (1) na Vercel, `SEGREDOS_CHAVE` (32 letras ou mais, sem ela o token não é guardado); (2) na Meta, app Business com WhatsApp, número próprio, usuário do sistema com token permanente e os modelos (categoria Utilidade) aprovados; (3) no Admin root → WhatsApp, preencher, Salvar, Enviar teste e ligar o **WhatsApp habilitado**; (4) no painel da Meta, o webhook com a URL e o token de verificação do bloco, campo `messages`; (5) no ASAAS, nos webhooks das duas contas, os eventos de cobrança criada, vencida, recebida e confirmada. A conferência da assinatura da Meta remonta o JSON quando a Vercel não entrega o corpo cru: se o webhook da Meta responder 401, é por aí. **Lembrete antes de vencer**: os crons (três por dia, mesma rota) estão no `vercel.json`; falta conferir o `CRON_SECRET` na Vercel, o modelo aprovado, os dias de cada conta salvos no bloco e, depois do deploy, no painel de Cron Jobs, se aparece e roda. **Lembrete de vencidos**: nunca rodou contra a Meta; falta cadastrar o modelo (texto pronto no bloco), aprovar como Utilidade, preencher o nome e as contas, e mandar o Enviar teste. Quando estiver saindo, desligar as notificações do ASAAS nos clientes (senão a pessoa recebe em dobro). **Casas**: a configuração e a fila já são por casa, mas a sessão ainda não tem casa (`casaDe` devolve `cpj`) e as chaves do ASAAS ainda são variáveis da Vercel (uma casa só); quando outra casa entrar, elas também vão para `integracoes`.

### Próximos

_(a definir)_

## Histórico

O que mudou e quando está no `git log`.
