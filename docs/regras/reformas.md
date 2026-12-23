# Regras: Reformas

Parte de [regras.md](../regras.md) (índice).

## Aba Reformas

- **Quem edita**: o root e os **administradores da aba** (pessoas da corrente escolhidas no bloco Administradores). Não entra na tabela Ver/Editar dos perfis. O servidor também recusa os outros.
- **Quem vê**: quem edita, sempre; com **Visível para todos** ligado (interruptor no topo, só para quem edita; começa desligado), todos os logados: corrente, usuários, alunos e consulentes.
- Ordem da tela: topo (título e Visível para todos), **mensagem**, **Administradores**, **saldo** e **Pendências**.
- **Mensagem**: um recado em destaque no topo, escrito por quem edita (até 1000 caracteres). Sem mensagem, os outros não veem o cartão.
- **Administradores** (começa minimizado, com o **＋ Item** sempre à vista): só o **root** adiciona (＋, escolhendo uma pessoa ativa da corrente) e tira (−).
- **Saldo** = soma dos aportes − soma do custo de **todos** os itens das pendências (qualquer status); pode ficar negativo. Tocar no saldo abre a lista de aportes (doadores: valor, nome e data) **apenas para o root** (o servidor também só devolve a lista para o root). Só o **root** cadastra (＋ Aporte: valor, nome livre e data) e exclui aporte.
- **Pendências**, agrupadas em **Em andamento**, **Backlog** e **Concluído**. Cada item tem nome, valor estimado, data, status e responsável (pessoa da corrente, opcional). Em **Em andamento**, os itens são agrupados por responsável (com "Sem responsável" ao final); cada responsável minimiza e expande tocando no nome (começam abertos). Itens em **Backlog** vêm minimizados em uma linha (tocar expande detalhes e controles). Quem edita adiciona (**＋ Item**, no bloco Administradores), muda status e responsável no próprio item e remove (✕).
- **Por item / Por status** (botões ao lado de Pendências; abre em Por item): **Por item** mostra os itens numa lista só, com situação, responsável e custo, em ordem alfabética. No alto, o custo e a quantidade de cada situação (tocar filtra); no fim, o custo estimado do que está na lista. Tocar no item abre os mesmos controles da visão por status.
- **Materiais**: cada item pode ter uma lista de materiais (nome, quantidade e valor unitário), que quem edita inclui, altera e remove; quem só vê a aba lê a lista. **Com materiais, o custo do item é a soma** (quantidade × valor unitário) e não se digita. O valor estimado digitado no cadastro é opcional, fica guardado e volta a valer se a lista ficar vazia.
- **Toda ação pede confirmação** antes de gravar.
