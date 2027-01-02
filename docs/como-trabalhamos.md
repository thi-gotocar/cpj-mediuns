# Como trabalhamos neste repo

Processo, ambiente e convenções. O que o projeto **é** está em [visao.md](visao.md); como o sistema é montado, em [arquitetura.md](arquitetura.md); as regras da casa, em [regras.md](regras.md).

---

## Git e deploy

- Repositório: **`thi-gotocar/cpj-mediuns`** (branch `main`). Produção: **https://cpj-mediuns.vercel.app** — a Vercel publica sozinha a cada `git push` em `main`.
- Pasta de trabalho: **`C:\Users\Thi\OneDrive\Documentos\sort-mediuns`** — é a única cópia que vale.
- **Quem faz o `git push` é o usuário.** O assistente só faz commit, e só quando o usuário pede.
- **Nunca testar em produção.** Nada de commits de debug ou tentativa e erro para ver no ar: cada push vira deploy e gasta a cota da Vercel. Testa local e entrega a correção pronta. Vale para qualquer assistente (Claude, Copilot — ver `.github/copilot-instructions.md`).
- Vercel: projeto `prj_w0Uv5orUUgrBYO3Lod32NusQGkDi`, time `team_zDUClDMlwzMyd5Xsw0oJ962a`. Variáveis: `DATABASE_URL` (Neon), `CODIGO_INSTALACAO`, `SENHA_ROOT` (Módulos), as `R2_*` das fotos, as `ASAAS_COMPRAS_*` do Pix (conta A), as `ASAAS_MENSALIDADE_*` dos pagamentos em atraso (conta B) a `CPF_CHAVE` do CPF do Perfil e as `VAPID_*` da notificação do Oráculo (ver `.env.example`).
- Logs de runtime da Vercel guardam só ~1 hora (Hobby).
- **Deployment Storage (10 GB no Hobby, somando todos os projetos do time):** cada push na `main` gera um deploy por casa, e os vídeos dos treinos (`frontend/exercicios`) são quase todo o peso. Por isso só a `main` gera deploy (branch e PR não têm prévia na Vercel; o CI do GitHub continua) e só o projeto da CPJ publica os vídeos: nas outras casas, `/exercicios/` redireciona para `cpj-mediuns.vercel.app`. Se esse domínio mudar, acertar o `vercel.json` (redirect e CSP). Juntar mudanças num push só também economiza.

### Fluxo de entrega

1. Alterar direto na pasta de trabalho e rodar os testes (ver abaixo).
2. Atualizar os docs da área (ver "Docs").
3. Quando o usuário pedir o commit: commitar direto na `main` (não criar branches), mensagem em português, curta, com o rodapé:
   ```
   Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
   ```
4. Pedir ao usuário o `git push`.

### Docs

Os docs guardam só o que o código não mostra (o porquê, as regras da casa, as decisões). Contagens, listas de arquivos, colunas e números de versão ficam no código e no `git log`. No mesmo commit da mudança:

- o arquivo da aba em [regras/](regras/) (mapa em [regras.md](regras.md)) se mudou regra de negócio ou decisão técnica só daquela aba (seção "Por dentro");
- [regras.md](regras.md) se nasceu, mudou de nome ou saiu aba, sub-aba ou arquivo do mapa;
- [arquitetura.md](arquitetura.md) se mudou uma decisão que vale para o app todo ou a relação entre tabelas;
- [visao.md](visao.md) se fechou ou abriu uma pendência do roadmap.

**Guias em PDF** (`manuais/`): o Guia da Corrente e o Guia do Administrador, para distribuir às pessoas. O texto fica nos scripts `manual_corrente.py` e `manual_admin.py` (visual em `manual_base.py`). Quando uma tela mudar de um jeito que a pessoa percebe, ajuste o script e gere de novo (precisa de Python com `reportlab` e das fontes Segoe UI do Windows; não entram no deploy):

```bash
python manuais/manual_corrente.py "manuais/Guia da Corrente.pdf"
python manuais/manual_admin.py "manuais/Guia do Administrador.pdf"
```

## Segurança

- Nunca imprimir segredos, nunca decifrar variáveis da Vercel, nunca acessar o banco de produção direto: **mudança de dados só por migração no código**.
- Senhas e PINs ficam com hash (scrypt). O root **redefine** senhas, nunca as vê.

## Testes e CI/CD

### Testes locais (Linux com Postgres)

> **Hoje os testes rodam em Linux** via GitHub Actions (veja abaixo). Para rodar localmente no Linux:

```bash
pg_ctlcluster 16 main start          # Postgres local
timeout 115 npm test                  # regras, api, ervas, resumo
node test/e2e-servidor.js             # servidor de teste na porta 4310 (banco sortm_teste)
```

- Testes da API: um arquivo por área em `test/api/` (abra só o da área). Todos rodam pelo `test/api.test.js`, num processo e sobre o mesmo banco, na ordem do número de cada `caso(N, …)`: um teste usa o que o anterior criou. Teste novo leva número maior que o maior de todos; o preparo e os ajudantes (`api`, `tokenCorrente`…) ficam em `test/api/contexto.js`.
- Não rodar `npm test` e o servidor e2e ao mesmo tempo (mesmo banco).
- Parar o servidor: `pkill -f "e2e-servido[r]"` em comando separado.
- Conferência visual: scripts Playwright (viewport 390 px) que instalam o app (`codigo-de-teste`), criam pessoas pela API e tiram screenshots. O passo a passo (entrar como root, corrente ou aluno, com senha, e o modelo de print) está na skill `.agents/skills/testar-no-navegador/`; o token de quem já está no banco de teste sai de `node test/e2e-token.mjs [--aluno] "Nome"`.
- No Devin, o Postgres é o 14 (`sudo pg_ctlcluster 14 main start`) e os testes rodam com `PGHOST=/var/run/postgresql PGUSER=ubuntu npm test`.

### GitHub Actions CI (`.github/workflows/test.yml`)

A cada `push` ou `pull_request` para `main`, o CI:

1. **Cria banco Postgres** temporário (container) no Ubuntu
2. **Roda `npm run check`** — verificação estática zero-deps (limite de funções da Vercel, pureza de `shared/`, boot do frontend e integridade de `db/esquema/`)
3. **Roda `npm run build`** — valida que o bundle fica funcional
4. **Roda `npm test`** — testa backend com Postgres real + testes de regras/ervas/resumo

**Status**: O workflow está ativo. Se algum PR quebrar a build ou testes, o status fica 🔴 e não deixa fazer merge (configurável no GitHub).

---

## Convenções de código

### Banco / migrações (`db/esquema/`)

- Os comandos ficam por área em `db/esquema/<área>.js` (abra só o da área; ache uma função com `grep -n "function nome(" db/esquema/*.js`). Cada item é `[N, comando]` e a lista `MIGRACOES` (`db/esquema.js`) junta todas as áreas **na ordem de N**, que é a ordem em que rodam: um comando pode depender de outro de outra área com N menor. Número repetido trava o carregamento; buraco pode.
- **Toda** a lista `MIGRACOES` roda de novo a cada aumento de `VERSAO` (`db/versao.js`) → todo comando precisa ser **idempotente** (`create … if not exists`, `create or replace function`, `alter … add column if not exists`).
- Coisa nova vai **no fim da lista**: no arquivo da área, com o N que o `npm run check` mostra como "próxima migração" (e N+1, N+2… se forem vários); uma função redefinida depois substitui a anterior. Ao redefinir, apague a versão antiga se nenhum comando entre as duas a usa (só a última vale; a lista fica menor e a migração mais rápida). Conta também o uso indireto: um `do $$`, insert ou update entre as duas que chama outra função (ou dispara um gatilho) que chama a antiga. Num banco novo (o do CI), a antiga apagada faz a migração parar com "function … does not exist".
- Migração que falha trava **todas** as chamadas (o app inteiro responde o erro, já que cada uma tenta migrar de novo). Comandos antigos que leem dados (update/insert de acerto) podem passar a falhar com dados novos. Antes de subir uma `VERSAO` nova, o root confere em Admin → Módulos → **Conferir a atualização do banco**: roda a lista toda em produção e desfaz, mostrando o índice e a linha que travariam.
- Índice ou restrição trocada por outra mais adiante: o `create` antigo fica num `do $$` que só cria se a nova ainda não existe. Sem isso, toda migração recria a regra antiga sobre dados que ela já não aceita (ex.: `ebook_compras_chave`).
- Backfill que só pode rodar uma vez usa marcador (ex.: `publicada is null`, ou chave na tabela `sistema` como em v47 `v47_linhas_todas`).
- Em template string JS, regex SQL **não** usa `\d` (vira `d`): usar `[0-9]`.
- Função chamada por `db.rpc` devolve **jsonb** (mesmo que seja `'{}'`): `returns void` volta vazio e o `JSON.parse` do `db.rpc` quebra. Trocar o tipo de retorno de uma função já criada pede `drop function if exists` antes do `create or replace`.

### Backend

- **Não criar arquivo novo em `api/`** (exceto `_lib/`) sem combinar: o Hobby tem no máximo 12 funções e as vagas que sobram ficam guardadas. Funcionalidade nova entra como `acao` / `?lista=` num arquivo existente.
- Permissão sempre no backend: `exigir(req, 'perm')` / `pode(quem, 'perm')`.
- **Zero dependências npm.** Não adicionar pacotes.

### Frontend

- Cada tela exporta `render()` (string HTML), `cliques` (por `data-act`), `mudancas` (evento change por `data-act`) e handlers de submit roteados por `id` do form em `main.js`.
- Tela grande se divide em peças com o nome dela como prefixo (`gira*.js`, `iemanja*.js`…): cada peça exporta os seus `cliquesX` / `mudancasX` e a tela junta com `...cliquesX` no próprio `cliques`. O estado da tela e os ajudantes que as peças usam ficam no `*Comum.js`; evite a peça importar da tela (no ciclo, o que a peça usar ao carregar ainda não existe; dentro de função, como `giraJanelas.js` faz, funciona). Data-act repetido em duas peças: vale o último espalhado.
- Sem `onclick=` e afins no HTML nem `<script>` em linha: a CSP bloqueia (o `npm run check` avisa). Toque vai por `data-act`.
- Aba nova entra em `SOB_DEMANDA` no `main.js`. Formulário de aba sob demanda é roteado com `await telaDe('aba')`.
- Classe de uma aba com CSS próprio (`CSS_ABA` no `main.js`) vai no CSS dela. Se passar a ser usada fora da aba (Geral, Gira, outra aba), a regra volta para o `estilo.css`: o CSS da aba só existe na página depois que a aba abre.
- Redesenho: `avisar()`. Para não perder foco/rascunho, guardar valores em `estado` antes de redesenhar ou atualizar em silêncio.
- `.card.adm` (borda dourada) = bloco só de admin. Na aba Perfil, os blocos de admin ficam dentro da moldura `.pf-adm-area` com o rótulo **ADMIN**.
- Confirmação de exclusão: janela `.modal-fundo/.modal` (Pessoas) ou caixa inline (`estado.confirm = 'chave'`).
- Layout mobile primeiro (390 px), sem rolagem horizontal; listas longas: 5 itens visíveis + rolagem.
- `pode('perm')` no frontend só esconde botões — não é segurança.
- Textos de tela em português do Brasil.

### Permissões

- Perfis ficam na tabela `perfis` com matriz `abas: { gira|pessoas|alunos|hist|ervas|oferendas|eventos|perfil|curimba|videos|fotos: { ver, editar } }`.
- `permissoesDe(papel, abas)` gera as permissões; **root** tem todas + `usuarios:gerenciar`.
- Perfis padrão: root, admin, admin_oferendas (oferendas e ervas), admin_curimba, admin_perfil, admin_financeiro, corrente, consulente e aluno (os três últimos são de quem entra pelo próprio cadastro; o usuario saiu na v187). As abas Curimba e Vídeos não vêm no admin (Vídeos, por enquanto, só o root). A aba Fotos vem em todos; Editar (apagar foto dos outros) só nos perfis de admin.
