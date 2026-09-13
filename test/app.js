process.env.JWT_SECRET = 'chave-de-teste-para-validacao-local-123456';
process.env.NODE_ENV = 'test';

const path = require('path');
const { makeStore } = require('./mock-db');
const mockPrisma = makeStore();

// Intercepta o require('../lib/db') para devolver o mock, sem precisar do binário real do Prisma
const dbPath = require.resolve('../lib/db');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: mockPrisma };

const express = require('express');
const cookieParser = require('cookie-parser');
const cors = require('cors');
const bcrypt = require('bcryptjs');

const authRouter = require('../routes/auth');
const refaturamentoRouter = require('../routes/refaturamento');

const app = express();
app.use(express.json({ limit: '6mb' }));
app.use(cookieParser());
app.use(cors({ origin: true, credentials: true }));
app.use('/api/auth', authRouter);
app.use('/api/refaturamento', refaturamentoRouter);

module.exports = { app, mockPrisma, bcrypt };
