// Mock em memória do @prisma/client, replicando só os métodos usados nas rotas.
// Isso permite testar toda a lógica de negócio (auth, papéis, transições de etapa,
// validações, status HTTP) sem precisar do binário do Prisma, que a rede do sandbox
// bloqueia (binaries.prisma.sh não está na lista de domínios liberados).
// No Railway (destino real do deploy) a rede é livre, então o Prisma real funciona
// normalmente — mesma stack já comprovada rodando no Planner Nautika.

let seq = 0;
function cuid(){ seq++; return 'test_id_' + seq + '_' + Math.random().toString(36).slice(2,8); }

function matchWhere(obj, where){
  if(!where) return true;
  return Object.keys(where).every(k => obj[k] === where[k]);
}

function makeStore(){
  const users = [];
  const solicitacoes = [];
  const historicos = [];
  const auditLogs = [];

  return {
    user: {
      async findUnique({ where }){ return users.find(u => matchWhere(u, where)) || null; },
      async upsert({ where, update, create }){
        let u = users.find(x => matchWhere(x, where));
        if(u){ Object.assign(u, update); return u; }
        u = { id: cuid(), createdAt: new Date(), ...create };
        users.push(u); return u;
      },
      _all: users,
    },
    solicitacao: {
      async create({ data }){
        const s = { id: cuid(), status:'Pendente', etapaAtual:'ADM', aprovador:null, dataDecisao:null,
          novoDestinatario:null, novoCnpj:null, anexoNome:null, anexoMediaType:null, anexoBase64:null,
          logTipoRegularizacao:null, logComentario:null, logConcluidoEm:null, logConcluidoPor:null,
          fiscalChaveNfEntrada:null, fiscalPrecisaSefaz:false, fiscalProtocoloSefaz:null, fiscalChaveNovaNfe:null, fiscalComentario:null, fiscalConcluidoEm:null, fiscalConcluidoPor:null,
          finComentario:null, finConcluidoEm:null, finConcluidoPor:null,
          createdAt: new Date(), ...data };
        solicitacoes.push(s); return s;
      },
      async update({ where, data }){
        const s = solicitacoes.find(x => matchWhere(x, where));
        if(!s) throw new Error('not found');
        Object.assign(s, data); return s;
      },
      async findMany({ where, select, orderBy }){
        let list = solicitacoes.filter(s => {
          if(!where) return true;
          for(const k of Object.keys(where)){
            if(k === 'OR'){
              const anyMatch = where.OR.some(cond => {
                return Object.keys(cond).every(field => {
                  const c = cond[field];
                  if(c && c.contains !== undefined) return (s[field]||'').toLowerCase().includes(c.contains.toLowerCase());
                  return s[field] === c;
                });
              });
              if(!anyMatch) return false;
            } else if(s[k] !== where[k]) return false;
          }
          return true;
        });
        if(orderBy && orderBy.createdAt === 'desc') list = [...list].sort((a,b)=>b.createdAt-a.createdAt);
        if(select) list = list.map(s => { const o={}; Object.keys(select).forEach(k=>o[k]=s[k]); return o; });
        return list;
      },
      async findUnique({ where, include, select }){
        const s = solicitacoes.find(x => matchWhere(x, where));
        if(!s) return null;
        let out = select ? (()=>{ const o={}; Object.keys(select).forEach(k=>o[k]=s[k]); return o; })() : { ...s };
        if(include && include.historico){
          out.historico = historicos.filter(h=>h.solicitacaoId===s.id).sort((a,b)=>a.data-b.data);
        }
        return out;
      },
      _all: solicitacoes,
    },
    historicoEtapa: {
      async create({ data }){ const h = { id: cuid(), data: new Date(), ...data }; historicos.push(h); return h; },
    },
    auditLog: {
      async create({ data }){ const a = { id: cuid(), data: new Date(), ...data }; auditLogs.push(a); return a; },
      async findMany({ orderBy, take }){
        let list = [...auditLogs];
        if(orderBy && orderBy.data==='desc') list.sort((a,b)=>b.data-a.data);
        if(take) list = list.slice(0, take);
        return list;
      },
      _all: auditLogs,
    },
    $disconnect: async ()=>{},
  };
}

module.exports = { makeStore };
