require('dotenv').config();
const express = require('express');
const path = require('path');
const cookieParser = require('cookie-parser');
const cors = require('cors');

const authRouter = require('./routes/auth');
const refaturamentoRouter = require('./routes/refaturamento');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: '6mb' })); // acomoda anexo em base64 (até ~3.5MB brutos)
app.use(cookieParser());
app.use(
  cors({
    origin: process.env.APP_URL || true,
    credentials: true,
  })
);

app.use('/api/auth', authRouter);
app.use('/api/refaturamento', refaturamentoRouter);

app.use(express.static(path.join(__dirname, 'public')));

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Refaturamento Nautika rodando na porta ${PORT}`);
});
