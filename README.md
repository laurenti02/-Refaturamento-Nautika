# Refaturamento — Grupo Nautika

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
2. No [Railway](https://railway.app), **New Project → Deploy from GitHub repo** e selecione o repositório.
   - Se preferir economizar (mesmo plano gratuito já usado), pode adicionar este app como **novo serviço dentro de um projeto Railway já existente** (igual foi feito com o app de Devolução).
3. No projeto, clique em **New → Database → PostgreSQL**. O Railway injeta a variável `DATABASE_URL` automaticamente no serviço do app (confira em **Variables**).
4. No serviço do app, em **Variables**, adicione:
   - `JWT_SECRET` → um texto longo e aleatório (gere com `openssl rand -hex 32`)
   - `NODE_ENV` → `production`
5. Em **Settings → Deploy**, confirme:
   - Build command: `npm install` (o Railway detecta sozinho)
   - Start command: `npm start`
6. Após o primeiro deploy, abra o **Shell** do serviço no Railway e rode, nesta ordem:
   ```
   npx prisma migrate deploy
   npm run db:seed
   ```
   Isso cria as tabelas e as 4 contas fixas com as senhas padrão (veja abaixo).
7. Em **Settings → Networking**, clique em **Generate Domain** para receber o link público.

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
