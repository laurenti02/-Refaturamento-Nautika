const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  throw new Error('JWT_SECRET não definido. Configure a variável de ambiente JWT_SECRET.');
}

const COOKIE_NAME = 'refat_session';
const COOKIE_MAX_AGE_DAYS = 30;

function signToken(user) {
  return jwt.sign(
    { uid: user.id, role: user.role, email: user.email, nome: user.nome },
    JWT_SECRET,
    { expiresIn: `${COOKIE_MAX_AGE_DAYS}d` }
  );
}

function setSessionCookie(res, user) {
  const token = signToken(user);
  res.cookie(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: COOKIE_MAX_AGE_DAYS * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

function clearSessionCookie(res) {
  res.clearCookie(COOKIE_NAME, { path: '/' });
}

function requireAuth(req, res, next) {
  const token = req.cookies && req.cookies[COOKIE_NAME];
  if (!token) return res.status(401).json({ error: 'Não autenticado.' });
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.userId = payload.uid;
    req.userRole = payload.role;
    req.userEmail = payload.email;
    req.userNome = payload.nome;
    next();
  } catch (e) {
    return res.status(401).json({ error: 'Sessão inválida ou expirada.' });
  }
}

function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.userRole)) {
      return res.status(403).json({ error: 'Sem permissão para esta ação.' });
    }
    next();
  };
}

module.exports = { setSessionCookie, clearSessionCookie, requireAuth, requireRole, COOKIE_NAME };
