const express = require('express');
const bcrypt = require('bcryptjs');
const prisma = require('../lib/db');
const { setSessionCookie, clearSessionCookie, requireAuth } = require('../lib/auth');

const router = express.Router();

router.post('/login', async (req, res) => {
  try {
    const { email, senha } = req.body || {};
    if (!email || !senha) return res.status(400).json({ error: 'E-mail e senha são obrigatórios.' });

    const user = await prisma.user.findUnique({ where: { email: String(email).trim().toLowerCase() } });
    if (!user) return res.status(401).json({ error: 'E-mail ou senha inválidos.' });

    const ok = await bcrypt.compare(senha, user.passwordHash);
    if (!ok) return res.status(401).json({ error: 'E-mail ou senha inválidos.' });

    setSessionCookie(res, user);
    await prisma.auditLog.create({ data: { tipo: 'login', detalhe: `Login (${user.role})`, usuario: user.email } });
    res.json({ email: user.email, role: user.role, nome: user.nome });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao entrar.' });
  }
});

router.post('/logout', requireAuth, async (req, res) => {
  try {
    await prisma.auditLog.create({ data: { tipo: 'logout', detalhe: 'Encerramento de sessão', usuario: req.userEmail } });
  } catch (e) { console.error(e); }
  clearSessionCookie(res);
  res.json({ ok: true });
});

router.get('/me', requireAuth, (req, res) => {
  res.json({ email: req.userEmail, role: req.userRole, nome: req.userNome });
});

module.exports = router;
