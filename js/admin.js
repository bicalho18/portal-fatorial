{
const {esc, curto, IMGS, SCHEMA} = window.F;
const $ = id => document.getElementById(id);
const P = $('painel'), SITE = $('site');
/* Coleções editáveis que aparecem no site. As demais continuam no esquema, mas a vitrine não as exibe. */
const VISIVEIS = ['servicos'];
const TABS = [['geral','Visão geral'], ...VISIVEIS.map(k => [k, SCHEMA[k].nome]), ['cadastros','Pedidos recebidos']];
const ST = [['novo','Novo'],['respondido','Respondido'],['proposta','Proposta enviada'],['fechado','Fechado'],['descartado','Descartado']];
const ges = id => data.gestao.find(g => g.id === id) || {};
const stOf = c => { const g = ges(c.id); return g.status && (!c.quando || (g.statusEm || '') >= c.quando) ? g.status : 'novo'; };
const gset = (id, patch) => { const {id: _i, ...g} = ges(id); return db.collection('gestao').doc(id).set({...g, ...patch}); };
const stLab = v => (ST.find(x => x[0] === (v||'novo')) || ST[0])[1];
let filtro = 'todos', purge = null;
const data = { cadastros: [], gestao: [] }; Object.keys(SCHEMA).forEach(k => data[k] = []);
let uref = null, tab = 'geral', edit = null, db = null, owner = null, live = false, subs = false, undo = null;

function toast(msg, act){
  document.querySelector('.toast')?.remove();
  const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role','status');
  const s = document.createElement('span'); s.textContent = msg; t.append(s);
  if (act) { const b = document.createElement('button'); b.type = 'button'; b.textContent = act.l; b.onclick = () => { t.remove(); act.f(); }; t.append(b); }
  document.body.append(t); setTimeout(() => t.remove(), 6000);
}

function shell(inner){
  P.innerHTML = `<div class="adm"><aside><a class="fl" href="#inicio" title="Voltar ao site"><img src="img/logo.webp" alt="Fatorial"></a>
    ${TABS.map(([k,l]) => `<button type="button" data-tab="${k}" aria-current="${k===tab}">${esc(l)}<span class="ct">${k==='geral'?'':data[k].length}</span></button>`).join('')}
    <span style="flex:1"></span><a class="btn ghost sm" href="#inicio" style="color:#fff;border-color:#2a4672;margin-top:12px">Ver o site</a>${uref?.sair ? '<button type="button" class="btn ghost sm" id="sair" style="color:#fff;border-color:#2a4672;margin-top:8px">Sair</button>' : ''}</aside>
    <main>${inner}</main></div>`;
}
function status(){ return `<div class="status ${live?'on':'off'}"><i></i>${live?'Conectado ao banco: alterações publicam na hora':'Sem conexão com o banco'}</div>`; }

function viewGeral(){
  const c = data.cadastros, cnt = v => c.filter(x => stOf(x) === v).length;
  const ult = c.slice().sort((a,b) => (b.quando||'') < (a.quando||'') ? -1 : 1).slice(0,5);
  return `<div class="head" style="margin:0"><div><h1 style="font-size:34px">Painel do administrador</h1><p class="mute">Somente o dono do site vê esta página e pode gravar conteúdo.</p></div>${status()}</div>
  <div class="kpis"><div class="kpi" style="border-color:var(--g)"><span class="small mute">Pedidos novos</span><b>${cnt('novo')}</b></div><div class="kpi"><span class="small mute">Respondidos</span><b>${cnt('respondido')}</b></div><div class="kpi"><span class="small mute">Propostas enviadas</span><b>${cnt('proposta')}</b></div><div class="kpi"><span class="small mute">Fechados</span><b>${cnt('fechado')}</b></div><div class="kpi"><span class="small mute">Serviços publicados</span><b>${data.servicos.length}</b></div></div>
  <div class="panel"><div class="head" style="margin-bottom:10px"><h2 style="font-size:22px">Últimos pedidos</h2><button class="btn ghost sm" type="button" data-tab="cadastros">Ver todos</button></div>
  ${ult.length ? '<div class="scroll"><table class="stack"><thead><tr><th>Nome</th><th>Interesse</th><th>Situação</th><th>Recebido</th></tr></thead><tbody>'+ult.map(c => `<tr><td><strong>${esc(c.nome)}</strong><div class="small mute">${esc(c.email)}</div></td><td>${esc(c.interesse||c.perfil)}</td><td>${esc(stLab(stOf(c)))}</td><td class="n">${esc(quando(c.quando))}</td></tr>`).join('')+'</tbody></table></div>' : '<p class="mute">Nenhum pedido recebido ainda.</p>'}</div>
  <div class="panel"><h2 style="font-size:22px;margin-bottom:8px">Atalhos</h2><div class="chips">${VISIVEIS.map(k => `<button class="chip" type="button" data-new="${k}">Novo item em ${esc(SCHEMA[k].nome.toLowerCase())}</button>`).join('')}<button class="chip" type="button" data-tab="cadastros">Pedidos recebidos</button></div></div>`;
}
const quando = iso => { const d = new Date(iso); return isNaN(d) ? '—' : d.toLocaleDateString('pt-BR') + ' ' + d.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}); };

function viewLista(k){
  const S = SCHEMA[k], rows = data[k].slice().sort(window.F.ord);
  const sub = it => k==='solucoes' ? it.f+' · '+(it.modelo||'')+(it.com?' · '+it.com+'%':'') : k==='servicos' ? (it.tipo||'')+' · '+(it.preco||'') : k==='empresas' ? it.t : k==='eventos' ? curto(it.d)+' · '+(it.l||'') : k==='noticias' ? (it.t||'')+' · '+curto(it.d) : (it.org||'')+' · prazo '+curto(it.prazo);
  return `<div class="head" style="margin:0"><div><h1 style="font-size:34px">${esc(S.nome)}</h1>${status()}</div><button class="btn" type="button" data-new="${k}">Novo item</button></div>
  ${edit && edit.k===k ? form(k) : ''}
  <div class="panel">${rows.length ? '<div class="scroll"><table class="stack"><thead><tr><th>Item</th><th>Selos</th><th></th></tr></thead><tbody>'+rows.map(it => `<tr><td><strong>${esc(it[S.titulo])}</strong><div class="small mute">${esc(sub(it))}</div></td><td>${it.ad?'<span class="tag ad">Pago</span> ':''}${it.p?'<span class="tag">Destaque</span> ':''}${it.lead?'<span class="tag">Principal</span>':''}</td><td class="n" style="text-align:right"><button class="btn ghost sm" type="button" data-ed="${esc(it.id)}">Editar</button> <button class="btn danger sm" type="button" data-del="${esc(it.id)}">Excluir</button></td></tr>`).join('')+'</tbody></table></div>' : '<p class="mute">Nada publicado nesta seção. Use “Novo item”.</p>'}</div>`;
}
function form(k){
  const S = SCHEMA[k], it = edit.it || {};
  const f = c => {
    const v = it[c.k], id = 'ef-'+c.k;
    if (c.t === 'bool') return `<label class="check full"><input type="checkbox" id="${id}" ${v?'checked':''}>${esc(c.l)}</label>`;
    if (c.t === 'select') return `<label class="fld">${esc(c.l)}<select id="${id}">${c.op.map(o => `<option value="${esc(o)}" ${o===v?'selected':''}>${esc(c.lab?c.lab[o]:o)}</option>`).join('')}</select></label>`;
    if (c.t === 'area') return `<label class="fld full">${esc(c.l)}<textarea id="${id}">${esc(v||'')}</textarea></label>`;
    return `<label class="fld">${esc(c.l)}${c.req?' <span class="mute">(obrigatório)</span>':''}<input id="${id}" type="${c.t||'text'}" value="${esc(v ?? (c.t==='color'?'#009444':''))}" ${c.req?'required':''}></label>`;
  };
  return `<form class="panel" id="ef"><h2 style="font-size:22px;margin-bottom:14px">${edit.it?'Editar item':'Novo item'}</h2><div class="ef">${S.campos.map(f).join('')}</div>
    ${k==='solucoes'?`<div style="display:flex;gap:12px;align-items:center;margin-top:12px"><img id="ef-prev" src="img/${esc(it.img||'bench')}.webp" alt="" style="width:160px;border-radius:8px;background:#eaf8f0"><span class="small mute">Prévia da imagem escolhida</span></div>`:''}
    <div style="display:flex;gap:10px;margin-top:16px;flex-wrap:wrap"><button class="btn" type="submit">Salvar e publicar</button><button class="btn ghost" type="button" id="ef-cancel">Cancelar</button></div></form>`;
}
function viewCad(){
  const all = data.cadastros.slice().sort((a,b) => (b.quando||'') < (a.quando||'') ? -1 : 1);
  const rows = filtro === 'todos' ? all : all.filter(c => stOf(c) === filtro);
  const meses = purge?.meses ?? 12;
  const velhos = all.filter(c => idade(c.quando) > meses);
  const hist = c => (c.pedidos||[]).length > 1 ? `<details class="small"><summary>${c.pedidos.length} pedidos desta pessoa</summary><ul style="margin:6px 0 0;padding-left:18px">${c.pedidos.slice().reverse().map(h => `<li>${esc(quando(h.quando))} · ${esc(h.interesse||'')}${h.mensagem?' · '+esc(h.mensagem):''}</li>`).join('')}</ul></details>` : '';
  return `<div class="head" style="margin:0"><div><h1 style="font-size:34px">Pedidos recebidos</h1><p class="mute">Enviados pelo formulário do portal. Só você lê esta lista. A situação e a anotação ficam salvas aqui e não aparecem para quem pediu.</p></div><button class="btn ghost" type="button" id="csv" ${all.length?'':'disabled'}>Baixar planilha (CSV)</button></div>
  <div class="chips" role="group" aria-label="Filtrar por situação" style="margin:0 0 14px">${[['todos','Todos'],...ST].map(([v,l]) => `<button class="chip" type="button" data-filtro="${v}" aria-pressed="${filtro===v}">${esc(l)} <span class="mute">${v==='todos'?all.length:all.filter(c => stOf(c)===v).length}</span></button>`).join('')}</div>
  <div class="panel">${rows.length ? '<div class="scroll"><table class="stack"><thead><tr><th>Contato</th><th>Pedido</th><th>Situação</th><th>Anotação</th><th></th></tr></thead><tbody>'+rows.map(c => `<tr><td><strong>${esc(c.nome)}</strong><div class="small mute">${esc(c.email)}</div><div class="small mute">${esc(c.org||'')}</div></td><td><strong>${esc(c.interesse||'—')}</strong><div class="small" style="max-width:40ch;white-space:pre-wrap">${esc(c.mensagem||[c.perfil,c.area].filter(Boolean).join(' · '))}</div><div class="small mute">${esc(quando(c.quando))}</div>${hist(c)}</td><td><select data-st="${esc(c.id)}" aria-label="Situação do pedido de ${esc(c.nome)}">${ST.map(([v,l]) => `<option value="${v}" ${stOf(c)===v?'selected':''}>${esc(l)}</option>`).join('')}</select>${ges(c.id).statusEm && stOf(c)!=='novo'?`<div class="small mute">desde ${esc(quando(ges(c.id).statusEm))}</div>`:''}</td><td><textarea data-nota="${esc(c.id)}" rows="2" maxlength="500" aria-label="Anotação sobre ${esc(c.nome)}" style="min-height:60px;width:100%">${esc(ges(c.id).nota||'')}</textarea></td><td><button class="btn danger sm" type="button" data-delcad="${esc(c.id)}">Excluir</button></td></tr>`).join('')+'</tbody></table></div>' : `<p class="mute">${all.length ? 'Nenhum pedido nesta situação.' : 'Nenhum pedido recebido ainda.'}</p>`}</div>
  <div class="panel"><h2 style="font-size:22px;margin-bottom:6px">Prazo de guarda</h2><p class="small mute" style="margin-bottom:12px">Apague os pedidos antigos conforme o prazo definido na Política de privacidade. A exclusão não pode ser desfeita.</p>
    <div style="display:flex;gap:10px;align-items:end;flex-wrap:wrap"><label class="fld">Pedidos com mais de (meses)<input id="pg-meses" type="number" min="1" max="120" value="${meses}" style="width:120px"></label>
    ${purge?.confirmar ? `<button class="btn danger" type="button" id="pg-ok" ${velhos.length?'':'disabled'}>Confirmar: apagar ${velhos.length} pedido(s)</button><button class="btn ghost" type="button" id="pg-no">Cancelar</button>` : `<button class="btn ghost" type="button" id="pg-ver">Ver quantos seriam apagados (${velhos.length})</button>`}</div></div>`;
}
const idade = iso => { const d = new Date(iso); return isNaN(d) ? 0 : (Date.now() - d) / (30.44 * 864e5); };
function lock(msg){
  P.innerHTML = `<div class="lock"><div class="box"><img src="img/icon.webp" alt="" width="88" height="88" style="border-radius:20px"><h1 style="font-size:32px">Acesso restrito</h1><p class="mute">${msg}</p><a class="btn" href="#inicio">Voltar ao site</a></div></div>`;
}
/* Fora do Claude: entrada com e-mail e senha do administrador (Supabase) */
function entrar(erro){
  P.innerHTML = `<div class="lock"><form class="box" id="f-login" style="width:min(100%,380px)"><img src="img/icon.webp" alt="" width="88" height="88" style="border-radius:20px"><h1 style="font-size:32px">Painel do administrador</h1>
    <div class="fld" style="width:100%;text-align:left"><label for="lg-mail">E-mail</label><input id="lg-mail" type="email" autocomplete="username" required></div>
    <div class="fld" style="width:100%;text-align:left"><label for="lg-senha">Senha</label><input id="lg-senha" type="password" autocomplete="current-password" required></div>
    <p class="mute" id="lg-st" role="status">${erro ? esc(erro) : ''}</p>
    <button class="btn" id="lg-btn">Entrar</button><a href="#inicio">Voltar ao site</a></form></div>`;
}
function render(){
  if (!location.hash.startsWith('#painel')) return;
  if (owner === null) { P.innerHTML = '<div class="lock"><p class="mute">Verificando seu acesso…</p></div>'; return; }
  if (!owner && uref?.entrar) return entrar();
  if (!owner) return lock('Esta área é exclusiva do administrador do Fatorial. Entre com a conta dona do site para continuar.');
  const a = document.activeElement, attr = a && P.contains(a) && ['id','data-tab','data-st','data-nota','data-filtro','data-delcad','data-ed','data-del','data-new'].find(n => a.hasAttribute(n));
  const alvo = attr ? (attr === 'id' ? '#' + CSS.escape(a.id) : `[${attr}="${CSS.escape(a.getAttribute(attr))}"]`) : null;
  shell(tab==='geral' ? viewGeral() : tab==='cadastros' ? viewCad() : viewLista(tab));
  if (alvo) P.querySelector(alvo)?.focus({preventScroll:true});
}

/* Atualizações do banco não redesenham o painel enquanto o dono digita, edita ou está com o botão do mouse apertado:
   senão o clique em andamento (por exemplo, em “Baixar planilha” logo depois de escrever uma anotação) se perde. */
let pend = false, apertado = false;
const ocupado = () => apertado || !!document.querySelector('#ef') || !!document.activeElement?.matches?.('[data-nota],#pg-meses');
function pedeRender(){
  if (!ocupado()) { pend = false; render(); return; }
  pend = true;
  document.querySelectorAll('#painel [data-tab] .ct').forEach(e => { const k = e.parentElement.dataset.tab; if (data[k]) e.textContent = data[k].length; });
}
const solta = () => { apertado = false; if (pend) setTimeout(pedeRender, 0); };
P.addEventListener('pointerdown', () => { apertado = true; }, true);
addEventListener('pointerup', solta, true); addEventListener('pointercancel', solta, true);
P.addEventListener('focusout', () => { if (pend) setTimeout(pedeRender, 0); });

function subscribe(){
  if (subs || !db) return; subs = true;
  for (const k of [...VISIVEIS, 'cadastros', 'gestao']) {
    db.collection(k).onSnapshot(s => { data[k] = s.docs.map(d => ({...d.data(), id:d.id})); live = true; pedeRender(); }, () => { live = false; render(); });
  }
}
async function boot(){
  const u = uref = await window.F.user();
  owner = u ? !!(await u.isOwner().catch(() => false)) : false;
  db = owner ? await window.F.db() : null;
  live = !!db; subscribe(); render();
}

P.addEventListener('submit', async e => {
  if (e.target.id !== 'f-login') return;
  e.preventDefault();
  const b = $('lg-btn'); b.disabled = true; b.textContent = 'Entrando…';
  try {
    const ok = await uref.entrar($('lg-mail').value.trim(), $('lg-senha').value);
    if (!ok) { await uref.sair(); return entrar('Esta conta não é de administrador.'); }
    owner = true; db = await window.F.db(); live = !!db; subscribe(); render();
  } catch (err) { entrar('E-mail ou senha incorretos.'); }
});
P.addEventListener('click', async e => {
  if (e.target.id === 'sair') { await uref.sair(); owner = false; db = null; subs = false; live = false; render(); return; }
  const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; edit = null; render(); P.scrollTo?.(0,0); scrollTo(0,0); return; }
  const n = e.target.closest('[data-new]'); if (n) { tab = n.dataset.new; edit = {k:tab, it:null}; render(); $('ef')?.scrollIntoView({block:'start'}); return; }
  const ed = e.target.closest('[data-ed]'); if (ed) { edit = {k:tab, it:data[tab].find(x => x.id === ed.dataset.ed)}; render(); $('ef')?.scrollIntoView({block:'start'}); return; }
  if (e.target.id === 'ef-cancel') { edit = null; render(); return; }
  const del = e.target.closest('[data-del]');
  if (del) {
    const k = tab, it = data[k].find(x => x.id === del.dataset.del); if (!it) return;
    try { await db.collection(k).doc(it.id).delete(); const {id, ...rest} = it; toast('Item excluído do site.', {l:'Desfazer', f: () => db.collection(k).doc(id).set(rest).then(() => toast('Item restaurado.'))}); }
    catch (err) { toast('Não foi possível excluir. Verifique a conexão.'); }
    return;
  }
  const dc = e.target.closest('[data-delcad]');
  if (dc) { const it = data.cadastros.find(x => x.id === dc.dataset.delcad); if (!it) return; try { await db.collection('cadastros').doc(it.id).delete(); db.collection('gestao').doc(it.id).delete().catch(() => {}); const {id, ...rest} = it; toast('Pedido excluído.', {l:'Desfazer', f: () => db.collection('cadastros').doc(id).set(rest)}); } catch (err) { toast('Não foi possível excluir.'); } return; }
  const fb = e.target.closest('[data-filtro]'); if (fb) { filtro = fb.dataset.filtro; render(); return; }
  if (e.target.id === 'pg-ver') { purge = {meses: +$('pg-meses').value || 12, confirmar: true}; render(); return; }
  if (e.target.id === 'pg-no') { purge = null; render(); return; }
  if (e.target.id === 'pg-ok') {
    const meses = purge?.meses || 12, alvo = data.cadastros.filter(c => idade(c.quando) > meses);
    e.target.disabled = true; let n = 0;
    for (const c of alvo) { try { await db.collection('cadastros').doc(c.id).delete(); db.collection('gestao').doc(c.id).delete().catch(() => {}); n++; } catch (err) {} }
    purge = null; render(); toast(n === alvo.length ? `${n} pedido(s) antigo(s) apagado(s).` : `${n} de ${alvo.length} apagados. Tente de novo para o restante.`);
    return;
  }
  if (e.target.id === 'csv') {
    const cols = [['nome','Nome'],['email','E-mail'],['org','Organização'],['interesse','Interesse'],['mensagem','Mensagem'],['quando','Recebido em'],['status','Situação'],['nota','Anotação']];
    const q = v => '"' + String(v ?? '').replace(/"/g,'""') + '"';
    const txt = '\ufeff' + [cols.map(c => c[1]).join(';'), ...data.cadastros.map(c => cols.map(([k]) => q(k==='status' ? stLab(stOf(c)) : k==='nota' ? ges(c.id).nota : k==='quando' ? quando(c.quando) : c[k])).join(';'))].join('\r\n');
    const nome = 'pedidos-fatorial-' + new Date().toLocaleDateString('pt-BR').split('/').reverse().join('-') + '.csv';
    try {
      await window.F.baixar(nome, new Blob([txt], {type:'text/csv'}));
      toast('Planilha salva.');
    } catch (err) {
      if (/declin|cancel/i.test(String(err?.code || err?.message))) { toast('Download cancelado.'); return; }
      try { await navigator.clipboard.writeText(txt.slice(1)); toast('Não deu para baixar; a lista foi copiada. Cole numa planilha.'); } catch (e2) { toast('O download e a cópia foram bloqueados por este navegador.'); }
    }
  }
});
P.addEventListener('change', async e => {
  const st = e.target.closest('[data-st]');
  if (st) { try { await gset(st.dataset.st, {status: st.value, statusEm: new Date().toISOString()}); toast('Situação atualizada: ' + stLab(st.value) + '.'); } catch (err) { toast('Não foi possível salvar a situação.'); render(); } return; }
  const nt = e.target.closest('[data-nota]');
  if (nt) { try { await gset(nt.dataset.nota, {nota: nt.value.trim()}); toast('Anotação salva.'); } catch (err) { toast('Não foi possível salvar a anotação.'); } return; }
  if (e.target.id === 'ef-img') { const p = $('ef-prev'); if (p) p.src = 'img/' + e.target.value + '.webp'; } });
P.addEventListener('submit', async e => {
  if (e.target.id !== 'ef') return; e.preventDefault();
  const k = edit.k, S = SCHEMA[k], obj = {};
  for (const c of S.campos) { const el = $('ef-'+c.k); obj[c.k] = c.t === 'bool' ? el.checked : el.value.trim(); }
  const id = edit.it?.id || (k.slice(0,3) + Date.now().toString(36));
  const btn = e.target.querySelector('[type=submit]'); btn.disabled = true; btn.textContent = 'Salvando…';
  try { await db.collection(k).doc(id).set(obj); edit = null; render(); toast('Salvo e publicado no site.'); }
  catch (err) { btn.disabled = false; btn.textContent = 'Salvar e publicar'; toast('Não foi possível salvar. Só o dono do site pode gravar.'); }
});

function route(){
  const adm = location.hash.startsWith('#painel');
  P.hidden = !adm; SITE.hidden = adm;
  document.title = adm ? 'Painel Fatorial' : 'Portal Fatorial';
  if (adm) { if (owner === null && !boot.started) { boot.started = true; boot(); } render(); scrollTo(0,0); }
}
addEventListener('hashchange', route);
route();
}
