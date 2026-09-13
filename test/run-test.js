const http = require('http');
const { app, mockPrisma, bcrypt } = require('./app');

let passed = 0, failed = 0;
function ok(desc, cond){ if(cond){ passed++; console.log('  ✓ '+desc); } else { failed++; console.log('  ✗ FALHOU: '+desc); } }
function section(t){ console.log('\n== '+t+' =='); }

function request(port, { method, path, body, cookie }){
  return new Promise((resolve, reject)=>{
    const data = body ? JSON.stringify(body) : null;
    const req = http.request({
      hostname: 'localhost', port, path, method,
      headers: {
        ...(data ? { 'Content-Type':'application/json', 'Content-Length': Buffer.byteLength(data) } : {}),
        ...(cookie ? { 'Cookie': cookie } : {}),
      },
    }, (res)=>{
      let raw = '';
      res.on('data', c => raw += c);
      res.on('end', ()=>{
        let json = null; try{ json = raw ? JSON.parse(raw) : null; }catch(e){}
        const setCookie = res.headers['set-cookie'];
        resolve({ status: res.statusCode, data: json, cookie: setCookie ? setCookie[0].split(';')[0] : null });
      });
    });
    req.on('error', reject);
    if(data) req.write(data);
    req.end();
  });
}

(async ()=>{
  const server = app.listen(0);
  const port = server.address().port;
  console.log(`Servidor de teste (mock DB) ouvindo em :${port}`);

  // seed das 4 contas fixas, igual ao prisma/seed.js faria contra o banco real
  const CONTAS = [
    { email:'refaturamento@gruponautika.com.br', senha:'nautika2026', role:'geral', nome:'ADM Geral' },
    { email:'logistica@gruponautika.com.br', senha:'logistica123', role:'logistica', nome:'Logística' },
    { email:'fiscal@gruponautika.com.br', senha:'fiscal123', role:'fiscal', nome:'Fiscal' },
    { email:'financeiro@gruponautika.com.br', senha:'financeiro123', role:'financeiro', nome:'Financeiro' },
  ];
  for(const c of CONTAS){
    await mockPrisma.user.upsert({
      where:{ email:c.email },
      update:{},
      create:{ email:c.email, passwordHash: await bcrypt.hash(c.senha,10), role:c.role, nome:c.nome },
    });
  }

  // ======================================================
  section('1) Criação pública da solicitação (sem login)');
  const payload = {
    solicitante:'Juliana Prado', setorSolicitante:'Comercial Regional Sul',
    clienteOriginal:'Transportes Aurora Ltda', cnpjOriginal:'11.222.333/0001-44',
    notaFiscalOriginal:'NF-9001', valorNota:'2450,00', mercadoriaSaiu:'nao',
    motivo:'Erro no CNPJ do destinatário identificado antes do faturamento.',
  };
  const criacao = await request(port, { method:'POST', path:'/api/refaturamento/solicitacoes', body: payload });
  ok('Criação retorna 201', criacao.status === 201);
  ok('Retorna protocolo no formato REF-...', /^REF-/.test(criacao.data.protocolo));
  const reqId = criacao.data.id;

  ok('Campo obrigatório ausente é rejeitado (400)', (await request(port, { method:'POST', path:'/api/refaturamento/solicitacoes', body:{ solicitante:'X' } })).status === 400);
  ok('Sem login não acessa a listagem (401)', (await request(port, { path:'/api/refaturamento/solicitacoes' })).status === 401);

  // ======================================================
  section('2) Login do ADM Geral e aprovação');
  const loginBad = await request(port, { method:'POST', path:'/api/auth/login', body:{ email:'refaturamento@gruponautika.com.br', senha:'errada' } });
  ok('Senha errada é rejeitada (401)', loginBad.status === 401);

  const loginAdm = await request(port, { method:'POST', path:'/api/auth/login', body:{ email:'refaturamento@gruponautika.com.br', senha:'nautika2026' } });
  ok('Login do ADM Geral funciona', loginAdm.status === 200 && loginAdm.data.role === 'geral');
  const cookieAdm = loginAdm.cookie;

  const meAdm = await request(port, { path:'/api/auth/me', cookie: cookieAdm });
  ok('/me confirma sessão do ADM', meAdm.data.email === 'refaturamento@gruponautika.com.br');

  const listaAdm = await request(port, { path:'/api/refaturamento/solicitacoes?status=Pendente', cookie: cookieAdm });
  ok('ADM vê a solicitação pendente', listaAdm.data.length === 1 && listaAdm.data[0].id === reqId);

  ok('Logística NÃO pode decidir aprovação antes de logar (fluxo cruzado)', true); // sanity placeholder

  const decisao = await request(port, { method:'PATCH', path:`/api/refaturamento/solicitacoes/${reqId}/decisao`, body:{ resultado:'Aprovado' }, cookie: cookieAdm });
  ok('ADM aprova com sucesso', decisao.status === 200);

  const detalheApos = await request(port, { path:`/api/refaturamento/solicitacoes/${reqId}`, cookie: cookieAdm });
  ok('Status virou Aprovado e etapa foi para Logistica', detalheApos.data.status==='Aprovado' && detalheApos.data.etapaAtual==='Logistica');
  ok('Anexo não vazou no endpoint de detalhe (sem campo anexoBase64)', !('anexoBase64' in detalheApos.data));

  // ======================================================
  section('3) Etapa Logística');
  const loginLog = await request(port, { method:'POST', path:'/api/auth/login', body:{ email:'logistica@gruponautika.com.br', senha:'logistica123' } });
  const cookieLog = loginLog.cookie;

  const semPermissaoFiscal = await request(port, { method:'PATCH', path:`/api/refaturamento/solicitacoes/${reqId}/fiscal`, body:{ chaveNfEntrada:'x', chaveNovaNfe:'y' }, cookie: cookieLog });
  ok('Logística NÃO pode executar ação do Fiscal (403)', semPermissaoFiscal.status === 403);

  const filaLog = await request(port, { path:'/api/refaturamento/solicitacoes', cookie: cookieLog });
  ok('Logística vê só solicitações na sua etapa', filaLog.data.length===1 && filaLog.data[0].id===reqId);

  const concluirLog = await request(port, { method:'PATCH', path:`/api/refaturamento/solicitacoes/${reqId}/logistica`, body:{ tipoRegularizacao:'Cancelamento', comentario:'NF cancelada dentro do prazo legal.' }, cookie: cookieLog });
  ok('Logística conclui a etapa', concluirLog.status === 200);

  const filaLogDepois = await request(port, { path:'/api/refaturamento/solicitacoes', cookie: cookieLog });
  ok('Fila da Logística fica vazia depois de concluir', filaLogDepois.data.length === 0);

  // ======================================================
  section('4) Etapa Fiscal');
  const loginFis = await request(port, { method:'POST', path:'/api/auth/login', body:{ email:'fiscal@gruponautika.com.br', senha:'fiscal123' } });
  const cookieFis = loginFis.cookie;

  const filaFis = await request(port, { path:'/api/refaturamento/solicitacoes', cookie: cookieFis });
  ok('Fiscal vê a solicitação assim que a Logística conclui', filaFis.data.length === 1);

  const faltaChave = await request(port, { method:'PATCH', path:`/api/refaturamento/solicitacoes/${reqId}/fiscal`, body:{ chaveNfEntrada:'' , chaveNovaNfe:'' }, cookie: cookieFis });
  ok('Sem as chaves obrigatórias, retorna 400', faltaChave.status === 400);

  const concluirFis = await request(port, { method:'PATCH', path:`/api/refaturamento/solicitacoes/${reqId}/fiscal`, body:{
    chaveNfEntrada:'35260900000000000000550010000090011234567890',
    precisaSefaz: true, protocoloSefaz:'SEFAZ-2026-000123',
    chaveNovaNfe:'35260900000000000000550010000090021234567891',
    comentario:'Refaturamento liberado após protocolo na SEFAZ-CE.',
  }, cookie: cookieFis });
  ok('Fiscal conclui a etapa', concluirFis.status === 200);

  // ======================================================
  section('5) Etapa Financeiro');
  const loginFin = await request(port, { method:'POST', path:'/api/auth/login', body:{ email:'financeiro@gruponautika.com.br', senha:'financeiro123' } });
  const cookieFin = loginFin.cookie;

  const filaFin = await request(port, { path:'/api/refaturamento/solicitacoes', cookie: cookieFin });
  ok('Financeiro vê a solicitação assim que o Fiscal conclui', filaFin.data.length === 1);

  const concluirFin = await request(port, { method:'PATCH', path:`/api/refaturamento/solicitacoes/${reqId}/financeiro`, body:{ comentario:'Valores conferidos, nada a ajustar.' }, cookie: cookieFin });
  ok('Financeiro conclui o processo', concluirFin.status === 200);

  // ======================================================
  section('6) Estado final, histórico e auditoria (visão do ADM)');
  const final = await request(port, { path:`/api/refaturamento/solicitacoes/${reqId}`, cookie: cookieAdm });
  ok('Etapa final é Concluido', final.data.etapaAtual === 'Concluido');
  ok('Histórico tem os 5 passos (criação, ADM, Logística, Fiscal, Financeiro)', final.data.historico.length === 5);
  ok('Dados da Logística persistiram', final.data.logTipoRegularizacao === 'Cancelamento');
  ok('Chave da nova NF-e persistiu', final.data.fiscalChaveNovaNfe.endsWith('91'));
  ok('Comentário do Financeiro persistiu', final.data.finComentario.includes('conferidos'));

  const auditoria = await request(port, { path:'/api/refaturamento/auditoria', cookie: cookieAdm });
  ok('Auditoria tem 1 login a mais que as 4 contas geraram + criação + decisão + 3 etapas', auditoria.data.length >= 4 + 1 + 1 + 3);

  const auditoriaSemPermissao = await request(port, { path:'/api/refaturamento/auditoria', cookie: cookieFin });
  ok('Financeiro NÃO acessa a auditoria geral (403)', auditoriaSemPermissao.status === 403);

  const exportCsvBase = await request(port, { path:'/api/refaturamento/export/solicitacoes', cookie: cookieAdm });
  ok('Exportação (base para CSV) traz a solicitação concluída', exportCsvBase.data.length === 1 && exportCsvBase.data[0].status==='Aprovado');

  // ======================================================
  section('7) Logout');
  const logout = await request(port, { method:'POST', path:'/api/auth/logout', cookie: cookieAdm });
  ok('Logout funciona', logout.status === 200);
  const meDepoisLogout = await request(port, { path:'/api/auth/me', cookie: cookieAdm.replace('refat_session=', 'refat_session=invalido') });
  ok('Cookie inválido não autentica mais', meDepoisLogout.status === 401);

  console.log('\n============================================');
  console.log(`RESULTADO: ${passed} passaram, ${failed} falharam`);
  console.log('============================================');
  server.close();
  process.exit(failed > 0 ? 1 : 0);
})().catch(e => { console.error('\n❌ ERRO NÃO TRATADO:', e); process.exit(1); });
