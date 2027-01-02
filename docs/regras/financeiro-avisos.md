# Regras: Avisos do ASAAS

Parte de [regras.md](../regras.md) (índice).

## Avisos do ASAAS (sub-aba do Financeiro)

- Acha os clientes com **aviso de cobrança** ligado no ASAAS e desliga **um tipo por vez**, sem mexer nos outros: **WhatsApp, e-mail, SMS e ligação** (para a pessoa) e **e-mail e SMS para a casa** (a cópia que o dono da conta recebe). São todos os que a API tem; aviso pelos Correios ela não mostra. Não tem relação com os avisos que o app manda pelo WhatsApp da casa.
- Lê **todos** os clientes da conta escolhida (Compras ou Mensalidade), não só os do cadastro, porque a configuração é por cliente e o ASAAS não tem uma da conta na API. Quem vê a aba ASAAS procura; **desligar** pede ASAAS → **Editar** e confirmação, de um cliente ou de todos os da lista.
- Quem não pôde ser lido aparece como falha, nunca como "sem WhatsApp". Se o ASAAS mudar outro canal junto, a tela para e avisa.
- Em cada tipo: **Ligado** (com a quantidade de avisos e em que momento saem: cobrança criada, dias antes de vencer, vencida…), **Desligado** (nenhum, ou o cliente está com todos os avisos desligados, como os que o app cria) e, nos que vão para a pessoa, **Sem endereço** ou **Sem telefone** (não há contato no ASAAS, mesmo com o aviso ligado). No WhatsApp, o aviso desativado continua contando como ligado, porque volta a sair se for reativado no painel. O contato não aparece.
- **Por grupo**: depois de ler, **Mostrar** filtra por Corrente, Curimba, turma, alunos sem turma, outros cadastros (ex.: consulentes) ou **sem ligação**; vale para todos os tipos e para o Desligar de todos. O cliente é ligado à pessoa pela referência que o app pôs nele ou pelo CPF, nunca pelo nome: sem CPF de um dos lados, ou com CPF diferente, fica sem ligação. Quem tem dois cadastros aparece nos dois grupos.
- **Grupo no ASAAS** (opcional, antes de procurar): o nome é digitado, porque a API filtra por ele mas não lista os grupos nem diz o de cada cliente. A documentação não diz se aceita parte do nome nem o que faz com um nome que não existe: conferir a quantidade com a do painel.
- O app não liga de volta: isso é no painel do ASAAS. Nada fica guardado no app; cada busca lê tudo de novo.
- As chaves precisam de `CUSTOMER:READ`, `CUSTOMER_NOTIFICATION:READ` e `CUSTOMER_NOTIFICATION:WRITE`.
