# Refaturamento

> Fluxo de solicitação de refaturamento com aprovação sequencial ADM → Logística → Fiscal → Financeiro.

![Node.js](https://img.shields.io/badge/Node.js-339933?logo=nodedotjs&logoColor=white) ![Express](https://img.shields.io/badge/Express-000000?logo=express&logoColor=white) ![Prisma](https://img.shields.io/badge/Prisma-2D3748?logo=prisma&logoColor=white) ![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)

App web com login por papel (ADM Geral, Logística, Fiscal, Financeiro), banco de
dados real na nuvem e fluxo sequencial de aprovação: **ADM → Logística → Fiscal →
Financeiro**.

## O que tem aqui
- `server.js` — servidor (Node + Express) que serve o app e a API
- `routes/auth.js` — login, logout, sessão atual
- `routes/refaturamento.js` — criação pública, listagem por papel, decisões de cada etapa, auditoria, exportação
- `prisma/schema.prisma` — estrutura do banco (usuários + solicitações + histórico + auditoria)
- `prisma/seed.js` — cria as 4 contas fixas (rode uma vez após a primeira migração)
- `public/index.html` — o app (mesma interface aprovada, agora conectada ao servidor)
- `test/` — testes automatizados da API (não sobem no deploy; ficam só de referência)

## Como publicar (Railway — mesmo serviço usado no Planner e no NexoNetiq)

1. Crie um repositório no GitHub com esta pasta e suba o código.
2. No [Railway](https://railway.app), adicione este app como **novo serviço dentro
   do mesmo projeto que já tem o Planner** (clique no projeto → **+ New → GitHub
   Repo** → selecione este repositório). Isso evita esbarrar no limite de bancos
   Postgres do plano gratuito.
3. **Não crie um Postgres novo.** Em vez disso, reaproveite o banco que o Planner
   já usa:
   - Clique no serviço **Postgres** do projeto → aba **Variables** → copie o valor
     de `DATABASE_URL`.
   - Vá no serviço deste app (Refaturamento) → aba **Variables** → adicione uma
     variável `DATABASE_URL` colando o mesmo valor.
   - As tabelas deste app usam nomes próprios (`RefaturamentoUser`,
     `RefaturamentoSolicitacao` etc.), então não conflitam com as tabelas do
     Planner (`User`, `PlannerData`) no mesmo banco.
4. Ainda em **Variables**, adicione também:
   - `JWT_SECRET` → um texto longo e aleatório (gere com `openssl rand -hex 32`,
     **diferente** do JWT_SECRET do Planner)
   - `NODE_ENV` → `production`
5. Em **Settings → Deploy**, confirme:
   - Build command: `npm install` (o Railway detecta sozinho)
   - Start command: `npm start`
6. Após o primeiro deploy, abra o **Shell** do serviço no Railway e rode, nesta ordem:
   ```
   npx prisma migrate deploy
   npm run db:seed
   ```
   Isso cria as tabelas (com os nomes próprios acima) e as 4 contas fixas.
7. Em **Settings → Networking**, clique em **Generate Domain** para receber o link público.

> Se no futuro o projeto crescer e vocês quiserem separar de verdade os bancos
> (por segurança ou organização), é só criar um Postgres dedicado quando o plano
> pago ou mais recursos estiverem disponíveis — só trocar o `DATABASE_URL` e rodar
> a migração de novo.

## Contas padrão (troque as senhas depois do primeiro acesso)
| Papel | E-mail | Senha |
|---|---|---|
| ADM Geral | refaturamento@gruponautika.com.br | nautika2026 |
| Logística | logistica@gruponautika.com.br | logistica123 |
| Fiscal | fiscal@gruponautika.com.br | fiscal123 |
| Financeiro | financeiro@gruponautika.com.br | financeiro123 |

Para trocar uma senha, rode de novo `npm run db:seed` depois de editar as senhas em
`prisma/seed.js` (ou peça ajuda para adicionar uma tela de "trocar senha" como a do Planner).

## Rodando localmente para testar (opcional)
```
npm install
cp .env.example .env    # edite DATABASE_URL e JWT_SECRET
npx prisma migrate dev  # cria as tabelas no banco local/de teste
npm run db:seed
npm start
```
Depois acesse `http://localhost:3000`.

## Testes automatizados
```
node test/run-test.js
```
Sobe o servidor real com um banco em memória (mock) no lugar do Postgres, e testa
todo o fluxo via HTTP: criação pública, login de cada papel, permissões, as 4 etapas
e a trilha de auditoria.

## Observações de segurança
- Senhas armazenadas com hash (bcrypt), nunca em texto puro.
- Login usa cookie de sessão (httpOnly), válido por 30 dias.
- Cada papel só acessa (lista/edita) as solicitações da sua própria etapa — reforçado
  no servidor, não só na interface.
- O anexo (base64) nunca é incluído no endpoint de detalhe da solicitação; só sai
  pelo endpoint dedicado `/solicitacoes/:id/anexo`.

---

## Autoria

Desenvolvido por **Daiane Caroline Laurenti**, estudante de Análise e Desenvolvimento de Sistemas.

[Portfólio](https://portfolio-daiane-wheat.vercel.app) · [GitHub](https://github.com/laurenti02) · laurentidaianec@gmail.com
