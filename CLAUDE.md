# CLAUDE.md — Sort Médiuns (Casa do Pai João)

PWA da Casa do Pai João (CPJ) para organizar a corrente e as giras: cadastro, presença, **sorteio de cambones e médiuns de passe**, publicação da escala e envio para o WhatsApp. A **Michelle** (admin) monta a escala; a corrente entra pelo acesso `cpj` e vê o resultado.

Responda e escreva textos de tela **em português do Brasil**.

## Onde está cada coisa

O mapa por aba, no fim deste arquivo, já vem carregado. **Em todo chat novo:** ache nele a aba do pedido, leia só o arquivo de regras daquela linha e vá ao código indicado. Os docs abaixo, só quando o assunto pedir:

| Doc | Quando ler |
|---|---|
| [docs/como-trabalhamos.md](docs/como-trabalhamos.md) | Git, deploy, fluxo de entrega, testes, convenções de código e de migração |
| [docs/arquitetura.md](docs/arquitetura.md) | Decisões do app todo: abertura, sessão, cache, service worker, demonstração, módulos, relação entre tabelas |
| [docs/casa-nova.md](docs/casa-nova.md) | Abrir o app para outro terreiro (banco e projeto novos) |
| [docs/visao.md](docs/visao.md) | Para quem é, intenção, roadmap/pendências e histórico de versões |

## Regras que não se quebram

- **Vercel Hobby: máximo de 12 funções** (hoje há 3 vagas, guardadas para quando não houver outro jeito). Não criar arquivo novo em `api/` (exceto `_lib/`) sem combinar; funcionalidade nova vira `acao` / `?lista=` num arquivo existente.
- **Zero dependências npm.** Sem framework, sem bundler.
- **Migrações idempotentes** em `db/esquema/<área>.js`: toda a lista roda de novo a cada `VERSAO` (em `db/versao.js`), na ordem do número de cada item; coisa nova leva o número da "próxima migração" do `npm run check`. Não leia `db/esquema/` nem `test/api/` inteiros: busque o nome e leia o trecho.
- **Dados de produção só mudam por migração no código.** Nunca acessar o banco de produção, nunca imprimir segredos nem decifrar variáveis da Vercel.
- **Permissão é checada no backend** (`exigir` / `pode`); no frontend só esconde botões.
- **Quem faz o `git push` é o usuário.** A Vercel publica sozinha a cada push em `main`.
- Mobile primeiro (390 px), sem rolagem horizontal.

## Comandos

Pasta de trabalho: `C:\Users\Thi\OneDrive\Documentos\sort-mediuns` (Windows). **`npm test` ainda não roda aqui** (depende de Linux + Postgres local) — detalhes em [docs/como-trabalhamos.md](docs/como-trabalhamos.md).

## Manter os docs vivos

- No mesmo commit da mudança, atualizar o doc da área: regra ou decisão técnica de uma aba → o arquivo dela em `docs/regras/`; aba ou arquivo novo → o mapa (`docs/regras.md`); decisão do app todo → `arquitetura.md`; pendência aberta/fechada → `visao.md`.
- Docs guardam só o que o código não mostra. Fora do mapa, não escrever contagens, listas de arquivos, colunas ou números de versão — isso está no código e no `git log`.

## Mapa por aba

@docs/regras.md
