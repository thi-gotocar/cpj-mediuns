# Abrir o app para uma casa nova

Cada terreiro tem **um banco e um projeto na Vercel só dele**, com o mesmo código do GitHub. Nada é copiado da CPJ.

**Regra de ouro:** nunca conectar o banco da CPJ ao projeto novo, nem reaproveitar na casa nova nenhuma chave ou senha da CPJ.

## 1. Criar o projeto na Vercel

1. **Add New → Project** e importar o repositório `thi-gotocar/cpj-mediuns` (o mesmo; pode ter mais de um projeto).
2. Dar um nome da casa nova (vira o endereço `nome.vercel.app`). Não mexer no resto: o `vercel.json` já configura tudo.
3. **Deploy.** Ainda sem banco, o site abre mas não funciona. É esperado.

## 2. Criar o banco

1. No projeto **novo**: **Storage → Create Database → Neon**, região Washington D.C. (`iad1`). Dar um nome que diga qual é a casa.
2. **Connect Project**: escolher o projeto **novo** e marcar **só Production**. Com Preview marcado, abrir a prévia de um PR roda a migração no banco de verdade.
3. Deixar **Custom Prefix** vazio.

## 3. Cadastrar as variáveis

Em **Settings → Environment Variables**, só em **Production**:

| Variável | Precisa? | O que é |
|---|---|---|
| `DATABASE_URL` | Já vem | A Vercel cria ao conectar o banco. |
| `CODIGO_INSTALACAO` | **Sim** | Frase longa e secreta, pedida uma vez para criar o root. |
| `SENHA_ROOT` | **Sim** | Senha de quem cuida do app, pedida para abrir e mudar os Módulos. Não passar para a casa. |
| `CPF_CHAVE` | **Sim** | Cifra os CPFs; sem ela o CPF não grava. **Nunca trocar depois** (os CPFs guardados ficam ilegíveis) e guardar uma cópia em lugar seguro. |
| `ASAAS_COMPRAS_*` e `ASAAS_MENSALIDADE_*` | Só com pagamentos | Contas ASAAS **da casa nova** (ver `.env.example`). |
| `NOME_SITE` | **Sim** | Nome da casa na prévia do link compartilhado (WhatsApp, redes). Sem ela, a prévia sai com o nome da CPJ. |
| `VAPID_*` | Só com avisos no celular | `node scripts/vapid.js` gera o par. Pôr o endereço da casa em `VAPID_SUBJECT`. |
| `SEGREDOS_CHAVE` e `CRON_SECRET` | Só com avisos de cobrança no WhatsApp | Ver `visao.md`. |

Para gerar a `CPF_CHAVE` (copiar o resultado direto para a Vercel):

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Depois: **Deployments → ⋯ → Redeploy**. Variável nova só vale num deploy novo.

## 4. Primeiro acesso

1. Abrir o site **pelo endereço da casa nova**. Tem que aparecer **Instalar o app** e o nome "Nosso terreiro". Apareceu o login ou o nome da CPJ? **Parar**: o banco conectado é o errado.
2. Informar o código de instalação, nome, e-mail e senha. Quem instala vira o admin root.

## 5. Configurar a casa (aba Admin root → Configurações da casa)

1. **Identidade da casa**: nome, sigla, endereço, logo, localização e distância. Sem localização, ninguém pega senha pelo celular.
2. **Módulos** (pede a `SENHA_ROOT`): todos começam desligados. Ligar só o que a casa usa; para o piloto, começar com todos desligados (Gira, Fila, Pessoas, Histórico e Perfil já funcionam).
3. **Nomes e textos** e **Regras da casa**: dirigente, responsável pela escala, dia da gira, mínimo no Suporte.
4. Cadastrar as pessoas da corrente e dar acesso a quem administra.

## 6. Conferir antes de entregar

- [ ] Nome e logo da casa no topo e no login.
- [ ] Nenhuma pessoa, gira ou evento que a casa não cadastrou.
- [ ] Criar uma gira de teste, marcar presença, sortear, publicar e depois excluir.
- [ ] Alguém da corrente entra pelo **Criar cadastro**, com o CPF.
- [ ] Pegar uma senha da fila pelo celular, no terreiro.
- [ ] Instalar o app no celular e ver o ícone e o nome.
- [ ] O site da CPJ continua normal.

## Bom saber

- Os vídeos dos exercícios (Treinos) vêm do site da CPJ, para não ocupar espaço na Vercel em cada casa: se o projeto da CPJ sair do ar, eles param nas outras.
- **Um push na `main` publica em todas as casas**, e cada banco migra sozinho no primeiro acesso. Só mergear com o CI verde.
- As linhas, os orixás e as funções são os mesmos para todas as casas (estão no código). Conferir com a casa nova se servem **antes** de começar.
- A casa que ligar Eventos precisa acertar o período e os links da Festa de Iemanjá antes de ligar a consulta. A que ligar o Amaci recebe a apostila da CPJ.
- O login de demonstração (`teste@cpj.com`) existe em todas as casas. Só mostra dados inventados, no próprio aparelho.
