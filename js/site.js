{
const {esc, D} = window.F;
const $ = id => document.getElementById(id);
const store = { get(k){ try { return JSON.parse(localStorage.getItem(k)); } catch(e){ return null; } }, set(k,v){ try { localStorage.setItem(k, JSON.stringify(v)); } catch(e){} } };
const ss = { get(k){ try { return sessionStorage.getItem(k); } catch(e){ return '1'; } }, set(k){ try { sessionStorage.setItem(k,'1'); } catch(e){} } };

/* Serviços: começa com a lista do código e troca pela do banco (editada no painel) quando ele responde */
let servicos = D.servicos.slice();
const intOf = t => ({'Palestra':'Palestra','Treinamento':'Treinamento','Análise ergonômica':'Análise ergonômica (AEP/AET)','Consultoria':'Consultoria'})[t] || 'Proposta de serviço';
function renderSvc(){
  const list = servicos.slice().sort((a,b) => (+a.ord||99) - (+b.ord||99));
  $('servicos').hidden = !list.length;
  $('svc').innerHTML = list.map(v => `<article class="sv"><span class="k">${esc(v.tipo||'')}</span><h3>${esc(v.n)}</h3><p>${esc(v.r||'')}</p><span class="small">${esc(v.fmt||'')}</span>${v.preco?`<span class="pr">${esc(v.preco)}</span>`:''}<a class="btn sm" href="#cadastro" data-int="${esc(intOf(v.tipo))}">Solicitar</a></article>`).join('');
}
renderSvc();

document.addEventListener('click', e => { const b = e.target.closest('[data-int]'); if (b) { const sel = $('f-int'); if ([...sel.options].some(o => o.value === b.dataset.int)) sel.value = b.dataset.int; } });

/* Cabeçalho, menu móvel, aviso */
const top = $('top');
addEventListener('scroll', () => top.classList.toggle('sc', scrollY > 8), {passive:true});
$('menu').addEventListener('click', () => { const o = $('links').classList.toggle('open'); $('menu').setAttribute('aria-expanded', o); });
$('links').addEventListener('click', e => { if (e.target.closest('a')) { $('links').classList.remove('open'); $('menu').setAttribute('aria-expanded', false); } });
if (!store.get('fatorial-cookie')) $('cookie').hidden = false;
$('cookie-ok').addEventListener('click', () => { store.set('fatorial-cookie', 1); $('cookie').hidden = true; });

/* Vinheta do logotipo: uma vez por sessão */
const sp = $('splash'), sv = $('sv');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fim = () => { sp.classList.add('out'); setTimeout(() => { sp.hidden = true; sv.pause(); }, 650); };
if (!ss.get('fatorial-vinheta') && !reduce && !location.hash.startsWith('#painel')) {
  ss.set('fatorial-vinheta'); sp.hidden = false;
  sv.playbackRate = 1.6;
  sv.play().catch(fim);
  sv.addEventListener('ended', fim);
  setTimeout(fim, 6500);
  $('skip').addEventListener('click', fim);
  sp.addEventListener('click', e => { if (e.target === sp) fim(); });
}

/* Banco: serviços ao vivo e envio de pedidos */
window.F.db().then(db => {
  if (!db) return;
  db.collection('servicos').onSnapshot(snap => {
    if (snap.metadata?.fromCache && !snap.docs.length) return;
    servicos = snap.docs.map(d => ({...d.data(), id:d.id}));
    renderSvc();
  }, () => {});
});
window.F.user().then(async u => { if (u && await u.isOwner().catch(() => false)) $('adm-link').hidden = false; });

$('f-cad').addEventListener('submit', async e => {
  e.preventDefault();
  const ok = $('f-ok'), btn = $('f-btn');
  const lead = { nome:$('f-nome').value.trim(), email:$('f-mail').value.trim(), org:$('f-org').value.trim(), interesse:$('f-int').value, mensagem:$('f-msg').value.trim(), quando:new Date().toISOString(), aviso:'formulario-v2' };
  /* Robôs preenchem o campo escondido: finge sucesso e não grava nada */
  if ($('f-site') && $('f-site').value) { ok.textContent = 'Recebemos seu pedido. A resposta vem pelo e-mail informado.'; ok.hidden = false; $('f-cad').reset(); return; }
  if (Date.now() - (window.__ultimoEnvio || 0) < 30000) { ok.textContent = 'Pedido já enviado. Aguarde um instante antes de enviar outro.'; ok.hidden = false; return; }
  btn.disabled = true; btn.textContent = 'Enviando…';
  try {
    const db = await window.F.db(), u = await window.F.user();
    const id = u && await u.id();
    if (!db || !id) throw new Error('sem banco');
    /* Um registro por pessoa: o pedido novo fica em cima e os anteriores, no histórico (até 20) */
    const ref = db.collection('cadastros').doc(id);
    let prev = {};
    try { const snap = await ref.get(); if (snap.exists) prev = snap.data() || {}; } catch (e2) {}
    const pedido = { interesse:lead.interesse, mensagem:lead.mensagem, org:lead.org, quando:lead.quando };
    const pedidos = [...(Array.isArray(prev.pedidos) ? prev.pedidos : []), pedido].slice(-20);
    await ref.set({ ...lead, pedidos });
    window.__ultimoEnvio = Date.now();
    ok.textContent = 'Recebemos seu pedido. A resposta vem pelo e-mail informado.';
    $('f-cad').reset();
  } catch (err) {
    ok.textContent = 'Não foi possível enviar agora. Tente de novo em instantes.';
  }
  ok.hidden = false; btn.disabled = false; btn.textContent = 'Enviar pedido';
});
}
