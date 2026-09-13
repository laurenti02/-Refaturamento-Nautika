// Cria (ou atualiza a senha de) as 4 contas fixas do app.
// Rode com: npm run db:seed
// Pode rodar de novo a qualquer momento para resetar as senhas para os valores abaixo.
require('dotenv').config();
const bcrypt = require('bcryptjs');
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

const CONTAS = [
  { email: 'refaturamento@gruponautika.com.br', senha: 'nautika2026',  role: 'geral',      nome: 'ADM Geral' },
  { email: 'logistica@gruponautika.com.br',     senha: 'logistica123', role: 'logistica',  nome: 'Logística' },
  { email: 'fiscal@gruponautika.com.br',        senha: 'fiscal123',    role: 'fiscal',      nome: 'Fiscal' },
  { email: 'financeiro@gruponautika.com.br',    senha: 'financeiro123',role: 'financeiro',  nome: 'Financeiro' },
];

async function main() {
  for (const c of CONTAS) {
    const passwordHash = await bcrypt.hash(c.senha, 10);
    await prisma.user.upsert({
      where: { email: c.email },
      update: { passwordHash, role: c.role, nome: c.nome },
      create: { email: c.email, passwordHash, role: c.role, nome: c.nome },
    });
    console.log(`OK: ${c.email} (${c.role})`);
  }
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
