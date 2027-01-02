# Mapa do app por aba

Este mapa entra sozinho em todo chat (o `CLAUDE.md` o importa). Ache a aba do pedido, leia **só o arquivo da linha dela** em `docs/regras/` e abra o código indicado. Não leia os outros arquivos nem a pasta inteira.

Onde procurar: telas em `frontend/js/telas/`; **S** = `shared/` (regras puras, tela e servidor); **L** = `api/_lib/`; a rota é o arquivo de `api/` que recebe a `?lista=` ou a `acao`. O SQL fica em `db/esquema/<área>.js` e os testes da API em `test/api/<área>.js`: busque o nome, não leia inteiros.

| Aba → sub-aba | Regras | Telas | Servidor e regras puras | Rota | Área do banco |
|---|---|---|---|---|---|
| **Geral** (eventos, orações, Você nesta gira, galeria, conduta) | [geral](regras/geral.md) | `gira.js`, `giraEu.js`, `giraTopo.js`, `giraAmaci.js`, `giraGaleria.js`, `giraConduta.js`, `eventos.js` | L `eventos*.js`, `oracoes.js`, `galeria.js`, `conduta.js`, `amaciVou.js`; S `eventos.js` | `giras`, `pessoas` (galeria) | `eventos`, `gira` (orações), `perfil` (conduta), `diario` (galeria) |
| **Gira** → Gira (presença, tarefas, encerrar) | [gira](regras/gira.md) | `giraAgenda.js` e as outras `gira*.js` | L `escala.js`, `tarefas.js`; S `regras.js`, `banhos.js` | `giras` | `gira` |
| Gira: sorteio, rodízio, escala | [sorteio](regras/sorteio.md) | `giraEscala.js`, `giraPresenca.js`, `giraSugestao.js` | S `regras.js` | `giras` | `gira` |
| Gira: texto e imagem para o WhatsApp | [gira-compartilhar](regras/gira-compartilhar.md) | `giraJanelas.js` | S `resumo*.js`, `escalaTexto.js` | `giras` | `gira` |
| Gira → Fila (e `/fila`, TV) | [fila](regras/fila.md) | `giraFila*.js` | L e S `fila.js`; S `qr.js` | `giras/[data]` | `fila` |
| Gira → Ervas | [ervas](regras/ervas.md) | `ervas*.js` | S `ervas.js` | `ervas` | `ervas` |
| Gira → Histórico | [gira](regras/gira.md), [sorteio](regras/sorteio.md) | `historico.js`, `estatisticasComum.js` | L `importar.js` | `giras` | `gira` |
| **Oráculo** (Admin, WhatsApp) | [oraculo](regras/oraculo.md) | `oraculo*.js` | L e S `oraculo*.js` | `oferendas` | `oraculo` |
| **Diário** → Diário (check-ins, ciclo, banhos, carta, sino) | [diario](regras/diario.md) | `diario*.js` | L e S `diario.js`; S `cartas.js`, `sino.js` | `pessoas` | `diario` |
| Diário: água, comida, glicemia, pressão, remédios | [diario-saude](regras/diario-saude.md) | `saude*.js`, `diarioGlicemia.js` | as do Diário | `pessoas` | `diario` |
| Diário → Treinos | [diario-treinos](regras/diario-treinos.md) | `treinos*.js` | L `diario.js`; S `treino*.js`, `corrida.js`, `exerciciosBasicos.js` | `pessoas` | `diario` |
| Diário → Gratidão 21 dias | [diario-gratidao](regras/diario-gratidao.md) | `gratidao.js` | as do Diário | `pessoas` | `diario` |
| **Financeiro** (cobranças, grupo, webhooks) | [financeiro](regras/financeiro.md) | `financeiro*.js`, `grupoWhats.js` | L `asaas.js` | `oferendas` | `financeiro` |
| Financeiro → Assinaturas | [financeiro-assinaturas](regras/financeiro-assinaturas.md) | `assinaturas*.js` | L `assinaturas.js` | `oferendas` | `financeiro` |
| Financeiro → Avisos do ASAAS | [financeiro-avisos](regras/financeiro-avisos.md) | `avisosAsaas.js` | L `avisosAsaas.js` | `oferendas` | `financeiro` |
| Pagamento atrasado e a vencer (Geral e Financeiro) | [atrasos](regras/atrasos.md) | `giraAtrasos.js` | L `atrasos.js` | `giras` | `financeiro` |
| **Perfil** → Meu perfil, Anamnese | [perfil](regras/perfil.md) | `perfil*.js` | L `perfil.js`, `cpf.js`; S `perfil.js` | `auth` | `perfil` |
| Perfil → Corrente (pessoas, alunos, licenças, status de presença) | [pessoas](regras/pessoas.md) | `pessoas*.js` | L `alunos.js`; S `regras.js` | `pessoas` | `pessoas` |
| **Eventos** (oferendas, lista de pessoas do evento) | [oferendas](regras/oferendas.md) | `oferenda*.js`, `convites.js` | L `convites.js`; S `oferendas.js`, `convites.js` | `oferendas` | `oferendas`, `eventos` (lista de pessoas) |
| Eventos → Iemanjá e sub-abas no modelo dela | [iemanja](regras/iemanja.md) | `iemanja*.js` | L e S `iemanja.js` | `oferendas` | `iemanja` |
| Iemanjá: Festa (pagamentos) | [iemanja-festa](regras/iemanja-festa.md) | `festa*.js` | L `festaIemanja.js` | `oferendas` | `iemanja` |
| **Compras** → Compras, Cadastro, Pedidos | [compras](regras/compras.md) | `guias*.js`, `pedidos.js` | L `guias.js`, `asaas.js` | `oferendas` | `compras` |
| Compras → ASAAS (conexão, busca, cartão, webhook) | [asaas](regras/asaas.md) | `asaas.js` | L `asaas*.js` | `oferendas` | `financeiro` |
| Compras: PDFs à venda e popup de destaque | [compras-pdfs](regras/compras-pdfs.md) | `ebook.js` | L `ebook*.js`; S `ebook.js` | `oferendas` | `compras` |
| **Amaci** (e Ex-alunos) | [amaci](regras/amaci.md) | `amaci*.js` | L e S `amaci*.js` | `pessoas` | `amaci` |
| **Curimba, Fotos, Vídeos** | [midia](regras/midia.md) | `curimba.js`, `fotos.js`, `videos.js` | L `fotos.js`, `r2.js`, `videos.js`; S `fotos.js`, `videos.js` | `pessoas` (curimba), `giras` | `midia`, `pessoas` (curimba) |
| **Transparência** | [transparencia](regras/transparencia.md) | `transparencia.js` | L `transparencia.js` | `giras` | `financeiro` |
| **Reformas** | [reformas](regras/reformas.md) | `reformas.js` | L e S `reformas.js` | `giras` | `reformas` |
| **Admin root**, login, senhas, perfis de acesso | [acessos](regras/acessos.md) | `usuarios*.js`, `login.js` | L `sessao.js`, `senhas.js`, `perfis.js`, `recuperarSenha.js`, `casa.js`; S `permissoes.js`, `config.js` | `usuarios`, `auth` | `acessos`, `sistema` |
| Avisos pelo WhatsApp (Meta) | [whatsapp](regras/whatsapp.md) | `usuariosWhatsapp.js` | L `whatsapp*.js`, `avisosCobranca.js` | `usuarios` | `sistema` |
| Fluxo de uso e estados (várias abas) | [jornada](regras/jornada.md) | | | | |

CSS: `frontend/css/estilo.css` vale para todas; têm CSS próprio as abas de `CSS_ABA` (`main.js`), como `diario.css` (Diário e Treinos). Abas, sub-abas e carregamento: `frontend/js/main.js`.

**Ao mudar uma regra**, atualize o arquivo da aba no mesmo commit; decisão técnica só daquela aba vai na seção "Por dentro" do mesmo arquivo. Arquivo que passar de uns 20 KB com assuntos separáveis: divida e ponha a linha aqui. Regra de todas as abas fica em [acessos](regras/acessos.md).
