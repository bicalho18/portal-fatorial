/* Conteúdo padrão e utilitários compartilhados pelo site e pelo painel */
window.F = (() => {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const MES = ['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];
  const parseD = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? new Date(+m[1], +m[2]-1, +m[3]) : null; };
  const dia = s => { const d = parseD(s); return d ? String(d.getDate()).padStart(2,'0') : '--'; };
  const mesAno = s => { const d = parseD(s); return d ? MES[d.getMonth()] + ' · ' + d.getFullYear() : ''; };
  const curto = s => { const d = parseD(s); return d ? d.getDate() + ' ' + MES[d.getMonth()] : '—'; };
  const hoje = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0'); };

  const IMGS = {
    bench:'Bancada', exo:'Exoesqueleto lombar', exo2:'Exoesqueleto de ombro', sensor:'Sensor vestível',
    soft:'Software de vídeo', tool:'Parafusadeira', glove:'Luva instrumentada', chair:'Cadeira'
  };
  const CATS = ['Mobiliário','Exoesqueletos','Sensores','Software','Ferramentas','Vestíveis'];

  /* Esquema de cada coleção: campos editáveis no painel */
  const SCHEMA = {
    solucoes: { nome:'Soluções', titulo:'n', campos:[
      {k:'n', l:'Nome do produto', req:1},
      {k:'f', l:'Fabricante', req:1},
      {k:'c', l:'Categoria', t:'select', op:CATS},
      {k:'img', l:'Imagem', t:'select', op:Object.keys(IMGS), lab:IMGS},
      {k:'a', l:'Aplicação', t:'area'},
      {k:'specs', l:'Ficha técnica (uma linha por item, “Campo: valor”)', t:'area'},
      {k:'fonte', l:'Fonte das alegações técnicas'},
      {k:'modelo', l:'Modelo de venda', t:'select', op:['Indicação com comissão','Loja parceira','Produto Fatorial','Anúncio']},
      {k:'com', l:'Comissão da plataforma (%)', t:'number'},
      {k:'link', l:'Link de compra ou de afiliado (https://)'},
      {k:'ad', l:'Patrocinado', t:'bool'} ]},
    servicos: { nome:'Serviços Fatorial', titulo:'n', campos:[
      {k:'n', l:'Nome do serviço', req:1},
      {k:'tipo', l:'Tipo', t:'select', op:['Treinamento','Palestra','Análise ergonômica','Consultoria','Curso on-line']},
      {k:'r', l:'Descrição', t:'area'},
      {k:'fmt', l:'Formato e duração'},
      {k:'preco', l:'Preço exibido (ex.: a partir de R$ 2.500)'},
      {k:'ord', l:'Ordem na página', t:'number'} ]},
    empresas: { nome:'Empresas', titulo:'n', campos:[
      {k:'n', l:'Nome', req:1},
      {k:'t', l:'Tipo e segmento', req:1},
      {k:'cid', l:'Cidade'},
      {k:'cor', l:'Cor da marca', t:'color'},
      {k:'p', l:'Plano destaque', t:'bool'} ]},
    eventos: { nome:'Eventos', titulo:'n', campos:[
      {k:'n', l:'Nome do evento', req:1},
      {k:'d', l:'Data', t:'date', req:1},
      {k:'l', l:'Local e formato'},
      {k:'org', l:'Organizador'},
      {k:'ad', l:'Destaque pago', t:'bool'} ]},
    noticias: { nome:'Notícias', titulo:'h', campos:[
      {k:'h', l:'Título', req:1},
      {k:'t', l:'Editoria', t:'select', op:['Legislação','Pesquisa','Lançamento','Tendência','Estudo de caso','Entrevista']},
      {k:'r', l:'Resumo', t:'area'},
      {k:'d', l:'Data', t:'date'},
      {k:'lead', l:'Matéria principal', t:'bool'},
      {k:'ad', l:'Patrocinado', t:'bool'} ]},
    vagas: { nome:'Oportunidades', titulo:'n', campos:[
      {k:'n', l:'Oportunidade', req:1},
      {k:'org', l:'Organização'},
      {k:'tipo', l:'Tipo', t:'select', op:['CLT','PJ','Projeto','Bolsa','Edital','Estágio']},
      {k:'local', l:'Local'},
      {k:'prazo', l:'Prazo', t:'date'} ]}
  };

  /* Serviços exibidos enquanto o banco não responde. Sem preço: valores vão na proposta.
     As demais coleções começam vazias: o portal não exibe catálogo, diretório, agenda, notícias nem vagas. */
  const D = {
    servicos:[
      {id:'p1',tipo:'Análise ergonômica',n:'AEP e AET conforme a NR-17',r:'Avaliação ergonômica preliminar e análise ergonômica do trabalho, com plano de ação priorizado e integração ao PGR.',fmt:'Visita técnica + relatório',ord:1},
      {id:'p2',tipo:'Treinamento',n:'Ergonomia para líderes e equipes de SST',r:'Treinamento in-company para identificar riscos, aplicar ferramentas simples e conduzir melhorias nos postos.',fmt:'Presencial',ord:2},
      {id:'p3',tipo:'Palestra',n:'Palestras para SIPAT e eventos',r:'Ergonomia, fatores humanos e riscos psicossociais em linguagem direta, com exemplos da indústria.',fmt:'Presencial ou on-line',ord:3},
      {id:'p4',tipo:'Consultoria',n:'Programa de ergonomia contínuo',r:'Acompanhamento periódico: comitê, indicadores, revisão de postos novos e apoio em auditorias.',fmt:'Sob medida',ord:4}
    ],
    solucoes:[], empresas:[], eventos:[], noticias:[], vagas:[]
  };

  /* Banco e usuário. Dentro do Claude: capacidades do artefato.
     Fora dele (GitHub Pages, domínio próprio): Supabase, configurado em js/config.js. */
  const CFG = window.FATORIAL_CONFIG || {};
  const temSb = !!(CFG.supabaseUrl && CFG.supabaseKey);
  const ready = new Promise(res => { let n = 0; const lim = temSb ? 15 : 40; const t = () => window.claude?.use ? res(true) : (++n > lim ? res(false) : setTimeout(t, 100)); t(); });
  const cap = name => ready.then(ok => ok ? window.claude.use(name).catch(() => null) : (temSb ? sb().then(x => x && x[name]).catch(() => null) : null));
  let dbP = null, userP = null, sbP = null;
  const db = () => dbP || (dbP = cap('db'));
  const user = () => userP || (userP = cap('user'));
  const modo = () => ready.then(ok => ok ? 'claude' : temSb ? 'supabase' : 'local');

  /* Adaptador Supabase com a mesma interface usada no site e no painel */
  const PUB = ['servicos','solucoes','empresas','eventos','noticias','vagas'];
  const carregaLib = () => window.supabase ? Promise.resolve() : new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = 'js/vendor/supabase.js'; s.onload = ok; s.onerror = no; document.head.append(s);
  });
  function sb(){
    return sbP || (sbP = carregaLib().then(() => {
      const c = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey);
      const T = 'portal_docs', ouv = {};
      let adm = null;
      const isAdm = async () => {
        if (adm !== null) return adm;
        const { data: s } = await c.auth.getSession();
        if (!s?.session) return (adm = false);
        const { data, error } = await c.rpc('eh_admin');
        return (adm = !error && data === true);
      };
      c.auth.onAuthStateChange(() => { adm = null; });
      const snap = rows => ({ metadata:{}, docs: rows.map(r => ({ id: r.id, data: () => r.dados })) });
      const busca = async k => {
        const { data, error } = await c.from(T).select('id,dados').eq('colecao', k).order('id');
        if (error) throw error; return data || [];
      };
      const avisa = k => (ouv[k] || []).forEach(o => busca(k).then(r => o.cb(snap(r)), e => o.err && o.err(e)));
      document.addEventListener('visibilitychange', () => { if (!document.hidden) Object.keys(ouv).forEach(avisa); });
      const vid = () => { let v = localStorage.getItem('fatorial-visitante'); if (!v) { v = 'v-' + (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2)); localStorage.setItem('fatorial-visitante', v); } return v; };
      const dbx = { collection: k => ({
        onSnapshot(cb, err){ (ouv[k] = ouv[k] || []).push({cb, err}); busca(k).then(r => cb(snap(r)), e => err && err(e)); return () => { ouv[k] = ouv[k].filter(o => o.cb !== cb); }; },
        doc: id => ({
          async get(){
            const { data, error } = await c.from(T).select('dados').eq('colecao', k).eq('id', id).maybeSingle();
            if (error) throw error; return { exists: !!data, data: () => data?.dados };
          },
          async set(obj){
            const linha = { colecao: k, id, dados: obj, atualizado: new Date().toISOString() };
            /* Visitante só pode inserir pedidos: cada envio vira um registro novo */
            const r = (await isAdm()) ? await c.from(T).upsert(linha) : await c.from(T).insert({ ...linha, id: id + '-' + Date.now() });
            if (r.error) throw r.error; avisa(k);
          },
          async delete(){ const { error } = await c.from(T).delete().eq('colecao', k).eq('id', id); if (error) throw error; avisa(k); }
        })
      }) };
      const usr = {
        id: async () => { const { data: s } = await c.auth.getSession(); return s?.session?.user?.id || vid(); },
        isOwner: isAdm,
        entrar: async (email, senha) => { const { error } = await c.auth.signInWithPassword({ email, password: senha }); adm = null; if (error) throw error; return isAdm(); },
        sair: async () => { await c.auth.signOut(); adm = null; }
      };
      return { db: dbx, user: usr };
    }));
  }

  /* Baixar arquivo: diálogo do Claude quando houver; senão, download comum do navegador */
  async function baixar(nome, blob){
    const dl = (await ready) ? await window.claude.use('downloads').catch(() => null) : null;
    if (dl) return dl.save({ filename: nome, data: blob });
    const url = URL.createObjectURL(blob), a = document.createElement('a');
    a.href = url; a.download = nome; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  const ord = (a, b) => (a.d && b.d) ? (a.d < b.d ? -1 : 1) : String(a.id).localeCompare(String(b.id));

  return { esc, norm, dia, mesAno, curto, hoje, IMGS, CATS, SCHEMA, D, db, user, ord, modo, baixar };
})();
