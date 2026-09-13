const express = require('express');
const prisma = require('../lib/db');
const { requireAuth, requireRole } = require('../lib/auth');

const router = express.Router();

function genProtocolo() {
  return 'REF-' + Date.now().toString(36).toUpperCase().slice(-6) + Math.floor(Math.random() * 90 + 10);
}
async function addHistorico(solicitacaoId, etapa, acao, usuario) {
  await prisma.historicoEtapa.create({ data: { solicitacaoId, etapa, acao, usuario } });
}
async function addAudit(tipo, detalhe, usuario) {
  await prisma.auditLog.create({ data: { tipo, detalhe, usuario: usuario || 'sistema' } });
}

const SELECT_LISTA = {
  id: true, protocolo: true, solicitante: true, setorSolicitante: true,
  clienteOriginal: true, cnpjOriginal: true, notaFiscalOriginal: true, valorNota: true,
  status: true, etapaAtual: true, createdAt: true, anexoNome: true,
};

// ---------- Criação pública (sem login) ----------
router.post('/solicitacoes', async (req, res) => {
  try {
    const b = req.body || {};
    const obrigatorios = ['solicitante', 'setorSolicitante', 'clienteOriginal', 'cnpjOriginal', 'notaFiscalOriginal', 'valorNota', 'mercadoriaSaiu', 'motivo'];
    for (const campo of obrigatorios) {
      if (!b[campo] || !String(b[campo]).trim()) return res.status(400).json({ error: `Campo obrigatório ausente: ${campo}` });
    }
    if (b.anexoBase64 && b.anexoBase64.length > 5_000_000) {
      return res.status(400).json({ error: 'Anexo muito grande (máx. ~3.5MB).' });
    }

    const solicitacao = await prisma.solicitacao.create({
      data: {
        protocolo: genProtocolo(),
        solicitante: b.solicitante, setorSolicitante: b.setorSolicitante,
        clienteOriginal: b.clienteOriginal, cnpjOriginal: b.cnpjOriginal,
        notaFiscalOriginal: b.notaFiscalOriginal, valorNota: b.valorNota,
        mercadoriaSaiu: b.mercadoriaSaiu, novoDestinatario: b.novoDestinatario || null,
        novoCnpj: b.novoCnpj || null, motivo: b.motivo,
        anexoNome: b.anexoNome || null, anexoMediaType: b.anexoMediaType || null, anexoBase64: b.anexoBase64 || null,
      },
    });
    await addHistorico(solicitacao.id, 'ADM', 'Solicitação criada, aguardando aprovação', b.solicitante);
    await addAudit('criacao', `Solicitação ${solicitacao.protocolo} criada por ${b.solicitante} (${b.clienteOriginal})`, b.solicitante);
    res.status(201).json({ id: solicitacao.id, protocolo: solicitacao.protocolo });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao criar solicitação.' });
  }
});

// ---------- Listagem (filtrada por papel) ----------
router.get('/solicitacoes', requireAuth, async (req, res) => {
  try {
    let where = {};
    if (req.userRole === 'geral') {
      const { status, etapa, busca } = req.query;
      if (status) where.status = status;
      if (etapa) where.etapaAtual = etapa;
      if (busca) {
        where.OR = [
          { clienteOriginal: { contains: busca, mode: 'insensitive' } },
          { cnpjOriginal: { contains: busca, mode: 'insensitive' } },
          { solicitante: { contains: busca, mode: 'insensitive' } },
        ];
      }
    } else if (['logistica', 'fiscal', 'financeiro'].includes(req.userRole)) {
      const etapaMap = { logistica: 'Logistica', fiscal: 'Fiscal', financeiro: 'Financeiro' };
      where = { status: 'Aprovado', etapaAtual: etapaMap[req.userRole] };
    } else {
      return res.status(403).json({ error: 'Papel desconhecido.' });
    }
    const lista = await prisma.solicitacao.findMany({ where, select: SELECT_LISTA, orderBy: { createdAt: 'desc' } });
    res.json(lista);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao listar solicitações.' });
  }
});

// ---------- Detalhe ----------
router.get('/solicitacoes/:id', requireAuth, async (req, res) => {
  try {
    const s = await prisma.solicitacao.findUnique({
      where: { id: req.params.id },
      include: { historico: { orderBy: { data: 'asc' } } },
    });
    if (!s) return res.status(404).json({ error: 'Não encontrada.' });
    const { anexoBase64, ...semAnexo } = s; // anexo só via endpoint dedicado
    res.json({ ...semAnexo, temAnexo: !!anexoBase64 });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao carregar solicitação.' });
  }
});

// ---------- Anexo (base64) ----------
router.get('/solicitacoes/:id/anexo', requireAuth, async (req, res) => {
  try {
    const s = await prisma.solicitacao.findUnique({ where: { id: req.params.id }, select: { anexoBase64: true, anexoMediaType: true, anexoNome: true } });
    if (!s || !s.anexoBase64) return res.status(404).json({ error: 'Sem anexo.' });
    res.json({ base64: s.anexoBase64, mediaType: s.anexoMediaType, nome: s.anexoNome });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao carregar anexo.' });
  }
});

// ---------- Decisão do ADM ----------
router.patch('/solicitacoes/:id/decisao', requireAuth, requireRole('geral'), async (req, res) => {
  try {
    const { resultado } = req.body || {};
    if (!['Aprovado', 'Reprovado'].includes(resultado)) return res.status(400).json({ error: 'Resultado inválido.' });

    const s = await prisma.solicitacao.update({
      where: { id: req.params.id },
      data: {
        status: resultado,
        aprovador: req.userEmail,
        dataDecisao: new Date(),
        etapaAtual: resultado === 'Aprovado' ? 'Logistica' : 'ADM',
      },
    });
    await addHistorico(s.id, 'ADM', `Solicitação ${resultado.toLowerCase()} pelo ADM`, req.userEmail);
    await addAudit('decisao', `${s.protocolo} · resultado: ${resultado}`, req.userEmail);
    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao registrar decisão.' });
  }
});

// ---------- Etapa Logística ----------
router.patch('/solicitacoes/:id/logistica', requireAuth, requireRole('logistica'), async (req, res) => {
  try {
    const { tipoRegularizacao, comentario } = req.body || {};
    if (!tipoRegularizacao) return res.status(400).json({ error: 'Informe o tipo de regularização.' });
    const s = await prisma.solicitacao.update({
      where: { id: req.params.id },
      data: {
        logTipoRegularizacao: tipoRegularizacao, logComentario: comentario || '',
        logConcluidoEm: new Date(), logConcluidoPor: req.userEmail, etapaAtual: 'Fiscal',
      },
    });
    await addHistorico(s.id, 'Logística', `Mercadoria regularizada (${tipoRegularizacao}) — enviado para Fiscal`, req.userEmail);
    await addAudit('etapa_logistica', `${s.protocolo} concluído pela Logística (${tipoRegularizacao})`, req.userEmail);
    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao concluir etapa.' });
  }
});

// ---------- Etapa Fiscal ----------
router.patch('/solicitacoes/:id/fiscal', requireAuth, requireRole('fiscal'), async (req, res) => {
  try {
    const { chaveNfEntrada, precisaSefaz, protocoloSefaz, chaveNovaNfe, comentario } = req.body || {};
    if (!chaveNfEntrada || !chaveNovaNfe) return res.status(400).json({ error: 'Preencha as chaves obrigatórias.' });
    const s = await prisma.solicitacao.update({
      where: { id: req.params.id },
      data: {
        fiscalChaveNfEntrada: chaveNfEntrada, fiscalPrecisaSefaz: !!precisaSefaz,
        fiscalProtocoloSefaz: protocoloSefaz || '', fiscalChaveNovaNfe: chaveNovaNfe,
        fiscalComentario: comentario || '', fiscalConcluidoEm: new Date(), fiscalConcluidoPor: req.userEmail,
        etapaAtual: 'Financeiro',
      },
    });
    await addHistorico(s.id, 'Fiscal', 'Documentos fiscais emitidos — enviado para Financeiro', req.userEmail);
    await addAudit('etapa_fiscal', `${s.protocolo} concluído pelo Fiscal`, req.userEmail);
    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao concluir etapa.' });
  }
});

// ---------- Etapa Financeiro ----------
router.patch('/solicitacoes/:id/financeiro', requireAuth, requireRole('financeiro'), async (req, res) => {
  try {
    const { comentario } = req.body || {};
    const s = await prisma.solicitacao.update({
      where: { id: req.params.id },
      data: { finComentario: comentario || '', finConcluidoEm: new Date(), finConcluidoPor: req.userEmail, etapaAtual: 'Concluido' },
    });
    await addHistorico(s.id, 'Financeiro', 'Processo de refaturamento concluído', req.userEmail);
    await addAudit('etapa_financeiro', `${s.protocolo} concluído pelo Financeiro — processo encerrado`, req.userEmail);
    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao concluir processo.' });
  }
});

// ---------- Auditoria e exportação (ADM Geral) ----------
router.get('/auditoria', requireAuth, requireRole('geral'), async (req, res) => {
  try {
    const logs = await prisma.auditLog.findMany({ orderBy: { data: 'desc' }, take: 300 });
    res.json(logs);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao carregar auditoria.' });
  }
});

router.get('/export/solicitacoes', requireAuth, requireRole('geral'), async (req, res) => {
  try {
    const lista = await prisma.solicitacao.findMany({ select: SELECT_LISTA, orderBy: { createdAt: 'desc' } });
    res.json(lista);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao exportar.' });
  }
});

module.exports = router;
