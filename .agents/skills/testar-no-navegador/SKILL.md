---
name: testar-no-navegador
description: Testar o Sort Médiuns no navegador (390 px) como root, corrente ou aluno, com banco local, dados de exemplo e prints. Use antes de qualquer conferência visual ou prévia de tela.
---

# Testar no navegador (Devin, Linux)

## Preparar (1 vez por sessão)
- `node -v` deve funcionar (o blueprint liga o Node do nvm em /usr/local/bin). Se não: `export PATH=$(ls -d ~/.nvm/versions/node/*/bin | sort -V | tail -1):$PATH`.
- Postgres: `sudo pg_ctlcluster 14 main start` (o papel `ubuntu` já existe).
- Variáveis: `export PGHOST=/var/run/postgresql PGUSER=ubuntu`.

## Rodar
- Testes: `npm run build && npm test` (~2 min, 220+ testes). Não dá para rodar só um teste do `api.test.js` (dependem dos anteriores).
- Servidor de teste: `node test/e2e-servidor.js` (porta 4310, banco `sortm_teste` recriado a cada início, código de instalação `codigo-de-teste`). Parar antes do `npm test` (mesmo banco).

## Entrar como cada pessoa
- **Root**: a tela inicial instala o app (`#i-codigo`, `#i-nome`, `#i-email`, `#i-senha`, `#i-senha2`, `#i-btn`); o token fica em `localStorage['sortmediuns:token']`.
- **Corrente / aluno**: crie pela API com o token do root (`POST /api/pessoas {nome, funcao}` ou `{acao:'alunos', nome, turmaId}`) e gere o token: `node test/e2e-token.mjs "Nome"` ou `node test/e2e-token.mjs --aluno "Nome"`. Ponha no `localStorage` antes de abrir (`add_init_script`).
- **Com senha** (Compras e Perfil exigem): como root `POST /api/auth/perfil {pessoaId, info:{celular:'11981239999'}}`; depois `POST /api/auth/criarSenha {senha:'24682468', celular}` com o token da pessoa e use o token devolvido.

## Prints
- `exemplo.py` (nesta pasta) é o modelo: instala como root, cria uma pessoa, entra como ela e tira o print a 390 px. Copie e acrescente os dados e cliques. Rode com o servidor de teste no ar: `python3 .agents/skills/testar-no-navegador/exemplo.py`.
- Playwright em Python já vem na máquina; o Chrome do Devin aceita CDP em `http://localhost:29229`.
- Abas: `[data-tab="agenda"]` é a aba Gira; sub-abas `[data-sub="..."]`; Compras é `[data-tab="guias"]`.
- Conferir rolagem lateral: `document.documentElement.scrollWidth` ≤ 390.
- O emoji aparece como quadrado só nesta máquina (sem fonte de emoji); a validação nativa do navegador aparece em inglês.
