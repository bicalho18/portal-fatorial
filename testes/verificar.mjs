/* Verificação antes de publicar o Portal Fatorial.
   Uso: node testes/verificar.mjs [pasta-do-site]   (padrão: a pasta acima de testes/)
   Sai com código 1 se qualquer item falhar. Precisa do Playwright com Chromium. */
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const SITE = path.resolve(process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
const res = []; const ok = (nome, cond, det = '') => { res.push([!!cond, nome, det]); };
const ler = f => fs.readFileSync(path.join(SITE, f), 'utf8');

/* ---------- 1. Arquivos ---------- */
const NAO_PUBLICAR = ['_interno', 'testes', '.git', 'node_modules'];
const todos = []; (function walk(d) { for (const e of fs.readdirSync(path.join(SITE, d), { withFileTypes: true })) { const r = path.join(d, e.name); if (e.name.startsWith('.') || NAO_PUBLICAR.includes(r)) continue; e.isDirectory() ? walk(r) : todos.push(r); } })('');
const PROIBIDAS = ['.task', '.bin', '.tflite', '.zip', '.exe', '.pdf', '.docx'];
ok('Nenhum arquivo de tipo recusado pela hospedagem', !todos.some(f => PROIBIDAS.some(x => f.endsWith(x))), todos.filter(f => PROIBIDAS.some(x => f.endsWith(x))).join(', '));
const textos = todos.filter(f => /\.(html|js|mjs|css)$/.test(f) && !f.includes('vendor/'));
const visivel = h => h.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]+>/g, ' ');
for (const f of todos.filter(f => f.endsWith('.html'))) {
  const campos = visivel(ler(f)).match(/\[[^\[\]]{1,200}\]/g) || [];
  ok(`Sem campos entre colchetes: ${f}`, !campos.length, campos.slice(0, 3).join(' '));
}
const FICTICIOS = ['fatorial.example', '5555-0100', 'Altura Industrial', 'Kinetica Labs', 'Eixo Robótica', 'Movere Tech', 'Ergo Consultoria Sul', 'Torq Ferramentas', 'Posto Mobiliário', 'Preços de exemplo', 'exemplos fictícios', 'Curso on-line de AET'];
for (const f of textos) { const t = ler(f); const achou = FICTICIOS.filter(x => t.includes(x)); ok(`Sem dados fictícios: ${f}`, !achou.length, achou.join(', ')); }
for (const f of textos) { const t = ler(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/<a\s[^>]*href=["']https?:[^>]*>/g, '').replace(/<meta\s[^>]*>/g, ''); const ext = (t.match(/(?:src|href)=["']https?:\/\/[^"']+|url\(\s*["']?https?:\/\/[^)"']+|@import\s+["']https?:[^"']+/g) || []).filter(u => !/claude\.ai|bicalho18\.github\.io\/portal-fatorial/.test(u)); ok(`Sem recursos de outros sites: ${f}`, !ext.length, ext.slice(0, 2).join(' ')); }
for (const f of todos.filter(f => /\.(html|css)$/.test(f))) {
  const t = ler(f), dir = path.dirname(f), refs = [...t.matchAll(/(?:src|href)=["']([^"'#:]+?)["']|url\(\s*["']?([^)"':]+?)["']?\s*\)/g)].map(m => m[1] || m[2]).filter(r => r && !r.startsWith('data') && !r.startsWith('//'));
  const falta = refs.filter(r => !fs.existsSync(path.join(SITE, dir, r.split('?')[0])));
  ok(`Arquivos referenciados existem: ${f}`, !falta.length, falta.join(', '));
}

/* ---------- 2. Núcleo do ErgoVis ---------- */
try { execFileSync(process.execPath, ['--test', path.join(path.dirname(fileURLToPath(import.meta.url)), 'ergovis-core.test.mjs')], { stdio: 'pipe' }); ok('Testes do núcleo do ErgoVis', true); }
catch (e) { ok('Testes do núcleo do ErgoVis', false, String(e.stdout || e).slice(-300)); }

/* ---------- 3. Navegador ---------- */
const TIPOS = { '.html':'text/html', '.js':'text/javascript', '.mjs':'text/javascript', '.css':'text/css', '.webp':'image/webp', '.png':'image/png', '.mp4':'video/mp4', '.woff2':'font/woff2', '.txt':'text/plain', '.json':'application/json', '.wasm':'application/wasm' };
const srv = http.createServer((q, r) => { let f = path.join(SITE, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; if (!f.startsWith(SITE)) { r.writeHead(403); return r.end(); } fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TIPOS[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
await new Promise(r => srv.listen(0, r)); const BASE = `http://localhost:${srv.address().port}`;
const browser = await chromium.launch();
let AXE_TXT = null; try { AXE_TXT = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'); } catch (e) {}
async function etapa(nome, fn) { try { await fn(); } catch (e) { ok(`${nome}: etapa interrompida`, false, String(e.message || e).split('\n')[0].slice(0, 160)); } }
async function abrir(url, vp, semVinheta = true) {
  const ctx = await browser.newContext({ viewport: vp }); const page = await ctx.newPage(); page.setDefaultTimeout(6000);
  const erros = [], fora = [];
  page.on('pageerror', e => erros.push(String(e))); page.on('console', m => m.type() === 'error' && erros.push(m.text()));
  page.on('request', r => { if (!r.url().startsWith(BASE) && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) fora.push(r.url()); });
  /* Os testes usam bancos simulados: o config.js real (Supabase de produção) fica de fora */
  await page.route(BASE + '/js/config.js', r => r.fulfill({ contentType: 'text/javascript', body: 'window.FATORIAL_CONFIG={};' }));
  if (semVinheta) await page.addInitScript(() => { try { sessionStorage.setItem('fatorial-vinheta', '1'); } catch (e) {} });
  await page.goto(BASE + url); await page.waitForTimeout(1200);
  return { ctx, page, erros, fora };
}
for (const [nome, vp] of [['computador', { width: 1280, height: 800 }], ['celular', { width: 390, height: 844 }]]) {
  const { ctx, page, erros, fora } = await abrir('/index.html', vp);
  ok(`Portal sem erros no ${nome}`, !erros.length, erros.slice(0, 2).join(' | '));
  ok(`Portal não chama outros sites no ${nome}`, !fora.length, fora.slice(0, 2).join(' '));
  ok(`Sem rolagem lateral no ${nome}`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  ok(`Página clicável com a vinheta já vista no ${nome}`, await page.evaluate(() => { const el = document.elementFromPoint(innerWidth / 2, innerHeight / 2); return !el.closest('#splash'); }));
  ok(`Fontes do portal carregadas no ${nome}`, await page.evaluate(async () => { await document.fonts.ready; return ['Inter', 'Lexend'].every(f => [...document.fonts].some(x => x.family.replace(/"/g, '') === f && x.status === 'loaded')); }));
  await ctx.close();
}
await etapa('Vinheta', async () => { /* vinheta: aparece e some */
  const { ctx, page } = await abrir('/index.html', { width: 1280, height: 800 }, false);
  await page.click('#skip').catch(() => {}); await page.waitForTimeout(900);
  ok('Vinheta fecha ao tocar em Pular', await page.evaluate(() => document.getElementById('splash').hidden));
  await page.reload(); await page.waitForTimeout(900);
  ok('Vinheta não bloqueia a página ao recarregar', await page.evaluate(() => getComputedStyle(document.getElementById('splash')).display === 'none'));
  ok('Aviso de armazenamento aparece na primeira visita', await page.evaluate(() => !document.getElementById('cookie').hidden));
  await page.click('#cookie-ok'); await page.reload(); await page.waitForTimeout(700);
  ok('Aviso de armazenamento some depois de “Entendi”', await page.evaluate(() => document.getElementById('cookie').hidden));
  await ctx.close();
});
await etapa('Calculadoras e formulário', async () => { /* calculadoras: casos de referência calculados à mão pelas fórmulas publicadas */
  const { ctx, page } = await abrir('/index.html', { width: 1280, height: 800 });
  const r = await page.evaluate(() => {
    if (!window.F?.calc) return null;
    const { niosh, mg, tlx, PAIRS } = window.F.calc;
    const A = niosh({ h: 40, v: 30, d: 60, a: 30, c: 'suficiente', f: 2, dur: 'entre1e2h', p: 15, dois: false, perfil: 'homem_18_45' });
    const B = niosh({ h: 40, v: 30, d: 60, a: 30, c: 'boa', f: 9, dur: 'entre2e8h', p: 15, dois: false, perfil: 'homem_18_45' });
    const C = niosh({ h: 30, v: 80, d: 40, a: 0, c: 'suficiente', f: 9, dur: 'entre2e8h', p: 10, dois: true, perfil: 'mulher_18_45' });
    const D = niosh({ h: 20, v: 75, d: 20, a: 0, c: 'boa', f: 0.2, dur: 'ate1h', p: 25, dois: false, perfil: 'homem_18_45' });
    const G = mg({ ie: 2, ffe: 2, fpmp: 2, frt: 2, fdt: 3, ciclo: 30, esf: 12 });
    const T1 = tlx({ mag: { mental: 10, fisica: 10, temporal: 10, performance: 10, esforco: 10, frustracao: 10 }, cmp: PAIRS.map(p => p[1]) });
    const T2 = tlx({ mag: { mental: 16, fisica: 0, temporal: 0, performance: 0, esforco: 0, frustracao: 0 }, cmp: PAIRS.map(p => p.includes('mental') ? 'mental' : p[0]) });
    return { A: [A.CM, A.FM, A.rwl, A.li], B: [B.FM, B.rwl], C: [C.CM, C.FM, C.rwl, C.li], D: [D.rwl, D.li], G: G.score, T1: T1.score, T2: T2.score };
  });
  const perto = (a, b, t = 0.005) => Math.abs(a - b) <= t;
  ok('Motores das calculadoras disponíveis para teste', r);
  if (r) {
  ok('NIOSH caso A: pega suficiente abaixo de 75 cm vale 1,00; LPR 9,19 kg; IL 1,63', r.A[0] === 1 && r.A[1] === 0.84 && perto(r.A[2], 9.1856) && perto(r.A[3], 1.633), JSON.stringify(r.A));
  ok('NIOSH caso B: 9/min por 2 a 8 h abaixo de 75 cm zera a frequência', r.B[0] === 0 && r.B[1] === 0, JSON.stringify(r.B));
  ok('NIOSH caso C: acima de 75 cm, pega 0,95 e frequência 0,15; LPR 1,85 kg', r.C[0] === 0.95 && r.C[1] === 0.15 && perto(r.C[2], 1.8542) && perto(r.C[3], 5.393), JSON.stringify(r.C));
  ok('NIOSH caso D: condição ideal dá LPR igual à constante (25 kg)', perto(r.D[0], 25) && perto(r.D[1], 1), JSON.stringify(r.D));
  ok('Moore e Garg: 6 × 1,5 × 1,5 × 1,5 × 1 × 1 = 20,25', perto(r.G, 20.25), String(r.G));
  ok('NASA-TLX: notas iguais dão a própria nota (50)', perto(r.T1, 50), String(r.T1));
  ok('NASA-TLX: demanda mental 80 com peso 5 dá 26,67', perto(r.T2, 80 * 5 / 15, 0.01), String(r.T2));
  }
  /* formulário sem banco: falha com mensagem, sem travar */
  await page.fill('#f-nome', 'Teste'); await page.fill('#f-mail', 'teste@example.com'); await page.click('#f-btn'); await page.waitForTimeout(5000);
  ok('Formulário sem banco mostra aviso e libera o botão', await page.evaluate(() => !document.getElementById('f-ok').hidden && !document.getElementById('f-btn').disabled));
  await ctx.close();
});
await etapa('RULA e REBA', async () => { /* casos calculados à mão pelas tabelas; tabelas conferidas com implementações independentes */
  const { ctx, page, erros } = await abrir('/index.html', { width: 1280, height: 800 });
  const r = await page.evaluate(() => {
    const { rula, reba, tabelas } = window.F.calc || {}; if (!rula) return null;
    const R0 = { br:1, an:1, pu:1, gi:1, fA:0, pe:1, tr:1, pn:1, fB:0 };
    const B0 = { tr:1, pe:1, pn:1, joelho:0, carga:0, br:1, an:1, pu:1, pega:0 };
    return {
      r1: rula(R0).score, r1apoio: rula({ ...R0, apoio:true }).braco,
      r2: rula({ br:3, ombro:true, abd:true, an:2, lateral:true, pu:3, desvio:true, gi:2, estA:true, fA:2, pe:3, peTor:true, tr:3, trTor:true, trLat:true, pn:2, estB:true, fB:1 }),
      r3: rula({ br:2, an:1, pu:2, gi:1, estA:true, fA:0, pe:2, tr:2, pn:1, fB:1 }),
      b1: reba(B0).score,
      b2: reba({ tr:3, trTor:true, pe:2, peTor:true, pn:2, joelho:2, carga:2, choque:true, br:4, abd:true, ombro:true, an:2, pu:2, desvio:true, pega:3, est:true, rep:true, inst:true }),
      b3: reba({ tr:2, pe:1, pn:1, joelho:1, carga:1, br:3, an:2, pu:1, pega:1, est:true }),
      t: tabelas };
  });
  ok('RULA e REBA disponíveis para teste', r);
  if (r) {
    ok('RULA: postura neutra sem carga dá 1', r.r1 === 1, String(r.r1));
    ok('RULA: braço apoiado não fica abaixo de 1', r.r1apoio === 1);
    ok('RULA caso extremo: Tabela A 8, escores C e D limitados a 8 e 7, final 7', r.r2.tA === 8 && r.r2.C === 11 && r.r2.tB === 7 && r.r2.D === 9 && r.r2.score === 7, JSON.stringify(r.r2));
    ok('RULA caso médio: Tabela A 3, C 4, Tabela B 2, D 3, final 3', r.r3.tA === 3 && r.r3.C === 4 && r.r3.tB === 2 && r.r3.D === 3 && r.r3.score === 3, JSON.stringify(r.r3));
    ok('REBA: postura neutra sem carga dá 1', r.b1 === 1, String(r.b1));
    ok('REBA caso extremo: Tabela A 9, escores A e B 12, final 15', r.b2.tA === 9 && r.b2.A === 12 && r.b2.tB === 9 && r.b2.B === 12 && r.b2.score === 15, JSON.stringify(r.b2));
    ok('REBA caso médio: Tabela A 3, A 4, Tabela B 4, B 5, Tabela C 5, final 6', r.b3.tA === 3 && r.b3.A === 4 && r.b3.tB === 4 && r.b3.B === 5 && r.b3.tC === 5 && r.b3.score === 6, JSON.stringify(r.b3));
    /* Cópias independentes das tabelas, conferidas célula a célula em 20/12/2026 contra implementações publicadas no GitHub
       (benellinger/RULA-Rapid-Upper-Limb-Assessment-, avmm9898/Ergonomic-X, omercahit/rula_reba_calculator,
       Atiehmerikh/REBA_calculator e ryhazel/XSENS_REBA_Calculator). Cada célula coincide com pelo menos duas delas. */
    const REF = {
      RULA_A: '1,2,2,2,2,3,3,3,2,2,2,2,3,3,3,3,2,3,3,3,3,3,4,4,2,3,3,3,3,4,4,4,3,3,3,3,3,4,4,4,3,4,4,4,4,4,5,5,3,3,4,4,4,4,5,5,3,4,4,4,4,4,5,5,4,4,4,4,4,5,5,5,4,4,4,4,4,5,5,5,4,4,4,4,4,5,5,5,4,4,4,5,5,5,6,6,5,5,5,5,5,6,6,7,5,6,6,6,6,7,7,7,6,6,6,7,7,7,7,8,7,7,7,7,7,8,8,9,8,8,8,8,8,9,9,9,9,9,9,9,9,9,9,9',
      RULA_B: '1,3,2,3,3,4,5,5,6,6,7,7,2,3,2,3,4,5,5,5,6,7,7,7,3,3,3,4,4,5,5,6,6,7,7,7,5,5,5,6,6,7,7,7,7,7,8,8,7,7,7,7,7,8,8,8,8,8,8,8,8,8,8,8,8,8,8,9,9,9,9,9',
      RULA_C: '1,2,3,3,4,5,5,2,2,3,4,4,5,5,3,3,3,4,4,5,6,3,3,3,4,5,6,6,4,4,4,5,6,7,7,4,4,5,6,6,7,7,5,5,6,6,7,7,7,5,5,6,7,7,7,7',
      REBA_A: '1,2,3,4,1,2,3,4,3,3,5,6,2,3,4,5,3,4,5,6,4,5,6,7,2,4,5,6,4,5,6,7,5,6,7,8,3,5,6,7,5,6,7,8,6,7,8,9,4,6,7,8,6,7,8,9,7,8,9,9',
      REBA_B: '1,2,2,1,2,3,1,2,3,2,3,4,3,4,5,4,5,5,4,5,5,5,6,7,6,7,8,7,8,8,7,8,8,8,9,9',
      REBA_C: '1,1,1,2,3,3,4,5,6,7,7,7,1,2,2,3,4,4,5,6,6,7,7,8,2,3,3,3,4,5,6,7,7,8,8,8,3,4,4,4,5,6,7,8,8,9,9,9,4,4,4,5,6,7,8,8,9,9,9,9,6,6,6,7,8,8,9,9,10,10,10,10,7,7,7,8,9,9,9,10,10,11,11,11,8,8,8,9,10,10,10,10,10,11,11,11,9,9,9,10,10,10,11,11,11,12,12,12,10,10,10,11,11,11,11,12,12,12,12,12,11,11,11,11,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12,12' };
    for (const [k, v] of Object.entries(REF)) ok(`Tabela ${k.replace('_', ' ')} igual à referência conferida`, r.t[k].flat(3).join(',') === v);
  }
  await page.click('[data-tool="rula"]'); await page.waitForTimeout(200);
  await page.selectOption('#r-br', '4'); await page.check('#r-ombro'); await page.waitForTimeout(150);
  ok('Formulário do RULA recalcula ao mudar o braço', await page.evaluate(() => window.F.calc.rula(JSON.parse(localStorage.getItem('fatorial-ferramentas')).r).braco === 5));
  await page.click('[data-tool="reba"]'); await page.waitForTimeout(200);
  await page.selectOption('#b-carga', '2'); await page.waitForTimeout(150);
  ok('Formulário do REBA mostra o resultado', /de 15/.test(await page.textContent('#tool-res')));
  ok('RULA e REBA sem erros no console', !erros.length, erros.slice(0, 2).join(' | '));
  await ctx.close();
});
await etapa('ErgoVis', async () => { /* ErgoVis */
  const { ctx, page, erros, fora } = await abrir('/ergovis/index.html', { width: 1280, height: 800 });
  ok('ErgoVis abre sem erros', !erros.length, erros.slice(0, 2).join(' | '));
  ok('ErgoVis não chama outros sites', !fora.length, fora.slice(0, 2).join(' '));
  await page.click('#loadDemo'); await page.waitForTimeout(1500);
  ok('Demonstração do ErgoVis identificada como simulada', /simulad/i.test(await page.textContent('#sourceBadge')));
  await ctx.close();
});
/* Simulação da API do claude.ai (banco, usuário e downloads) para testar formulário, painel e memorial */
const SIMULA = ({ dono, banco }) => {
  const B = window.__db = banco || {}; window.__dl = []; const ouv = {};
  const foto = c => ({ docs: Object.entries(B[c] || {}).map(([id, d]) => ({ id, data: () => structuredClone(d) })), metadata: { fromCache: false } });
  const avisa = c => (ouv[c] || []).forEach(f => f(foto(c)));
  const db = { collection: c => ({
    onSnapshot(f) { (ouv[c] ||= []).push(f); setTimeout(() => f(foto(c)), 10); return () => {}; },
    doc: id => ({
      async get() { const d = B[c]?.[id]; return { id, exists: !!d, data: () => d && structuredClone(d) }; },
      async set(v) { if (c !== 'cadastros' && !dono) throw new Error('permissão'); (B[c] ||= {})[id] = structuredClone(v); avisa(c); },
      async delete() { if (!dono) throw new Error('permissão'); delete B[c]?.[id]; avisa(c); } }) }) };
  const user = { id: async () => 'visitante-1', isOwner: async () => dono };
  const downloads = { save: async o => { window.__dl.push({ nome: o.filename, texto: await o.data.text() }); } };
  window.claude = { use: async n => ({ db, user, downloads })[n] || null };
};
async function abrirSim(url, vp, opc) {
  const ctx = await browser.newContext({ viewport: vp }); const page = await ctx.newPage(); page.setDefaultTimeout(6000);
  const erros = []; page.on('pageerror', e => erros.push(String(e))); page.on('console', m => m.type() === 'error' && erros.push(m.text()));
  await page.addInitScript(() => { try { sessionStorage.setItem('fatorial-vinheta', '1'); localStorage.setItem('fatorial-cookie', '1'); } catch (e) {} });
  await page.addInitScript(SIMULA, opc);
  await page.goto(BASE + url); await page.waitForTimeout(900);
  return { ctx, page, erros };
}
await etapa('Formulário com banco simulado', async () => {
  const { ctx, page, erros } = await abrirSim('/index.html', { width: 1280, height: 800 }, { dono: false });
  await page.fill('#f-nome', 'Ana Teste'); await page.fill('#f-mail', 'ana@example.com'); await page.fill('#f-org', 'Empresa X');
  await page.selectOption('#f-int', 'Treinamento'); await page.fill('#f-msg', 'Turma de 20 pessoas'); await page.click('#f-btn'); await page.waitForTimeout(400);
  let d = await page.evaluate(() => window.__db.cadastros?.['visitante-1']);
  ok('Formulário grava o pedido no banco', d && d.nome === 'Ana Teste' && d.interesse === 'Treinamento' && d.aviso === 'formulario-v2' && d.pedidos?.length === 1, JSON.stringify(d)?.slice(0, 160));
  ok('Formulário confirma o envio e limpa os campos', await page.evaluate(() => /Recebemos/.test(document.getElementById('f-ok').textContent) && !document.getElementById('f-nome').value));
  await page.fill('#f-nome', 'Ana Teste'); await page.fill('#f-mail', 'ana@example.com'); await page.click('#f-btn'); await page.waitForTimeout(300);
  d = await page.evaluate(() => window.__db.cadastros['visitante-1']);
  ok('Envio repetido em menos de 30 s é barrado', d.pedidos.length === 1 && /já enviado/.test(await page.textContent('#f-ok')));
  await page.evaluate(() => { window.__ultimoEnvio = 0; }); await page.selectOption('#f-int', 'Palestra'); await page.click('#f-btn'); await page.waitForTimeout(400);
  d = await page.evaluate(() => window.__db.cadastros['visitante-1']);
  ok('Segundo pedido da mesma pessoa entra no histórico', d.pedidos.length === 2 && d.interesse === 'Palestra' && d.pedidos[0].interesse === 'Treinamento', JSON.stringify(d.pedidos));
  ok('Pedido do visitante não carrega situação nem anotação', !('status' in d) && !('nota' in d));
  await page.goto(BASE + '/index.html#painel'); await page.waitForTimeout(800);
  ok('Painel recusa quem não é dono', /Acesso restrito/.test(await page.textContent('#painel')) && await page.evaluate(() => document.getElementById('site').hidden));
  ok('Formulário e painel sem erros no console', !erros.length, erros.slice(0, 2).join(' | '));
  await ctx.close();
});
await etapa('Painel com banco simulado', async () => {
  const banco = { cadastros: { 'pessoa-1': { nome: 'Bruno Teste', email: 'bruno@example.com', org: 'Fábrica Y', interesse: 'Consultoria', mensagem: 'Linha 3', quando: new Date(Date.now() - 864e5).toISOString(), pedidos: [{ interesse: 'Consultoria', quando: new Date(Date.now() - 864e5).toISOString() }] } }, servicos: { p1: { n: 'Serviço de teste', tipo: 'Consultoria', ord: 1 } } };
  const { ctx, page, erros } = await abrirSim('/index.html#painel', { width: 1280, height: 800 }, { dono: true, banco });
  ok('Painel abre para o dono com o pedido recebido', /Painel do administrador/.test(await page.textContent('#painel')) && /Bruno Teste/.test(await page.textContent('#painel')));
  ok('Serviço gravado no banco aparece no site', await page.evaluate(() => /Serviço de teste/.test(document.getElementById('svc').textContent)));
  await page.click('#painel [data-tab="cadastros"] >> nth=0'); await page.waitForTimeout(300);
  await page.selectOption('[data-st="pessoa-1"]', 'respondido'); await page.waitForTimeout(300);
  await page.fill('[data-nota="pessoa-1"]', 'Ligar na segunda'); await page.locator('[data-nota="pessoa-1"]').dispatchEvent('change'); await page.waitForTimeout(300);
  const g = await page.evaluate(() => ({ g: window.__db.gestao?.['pessoa-1'], c: window.__db.cadastros['pessoa-1'] }));
  ok('Situação e anotação ficam na coleção restrita ao dono', g.g?.status === 'respondido' && g.g?.nota === 'Ligar na segunda' && !('status' in g.c) && !('nota' in g.c), JSON.stringify(g.g));
  await page.click('#csv'); await page.waitForTimeout(400);
  const csv = await page.evaluate(() => window.__dl.at(-1));
  ok('Planilha de pedidos sai com situação e anotação', csv && /\.csv$/.test(csv.nome) && /Bruno Teste/.test(csv.texto) && /Respondido/.test(csv.texto) && /Ligar na segunda/.test(csv.texto), JSON.stringify(csv)?.slice(0, 300));
  if (AXE_TXT) { await page.evaluate(AXE_TXT); const v = await page.evaluate(async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })).violations.map(x => `${x.id} (${x.nodes.length}): ${x.nodes[0]?.target.join(' ')}`)); ok('Acessibilidade sem violações: painel de pedidos', !v.length, v.slice(0, 3).join(' | ')); }
  ok('Painel sem erros no console', !erros.length, erros.slice(0, 2).join(' | '));
  await ctx.close();
});
await etapa('Memorial de cálculo e avisos', async () => {
  const { ctx, page, erros } = await abrirSim('/index.html', { width: 1280, height: 800 }, { dono: false });
  await page.click('#tool-reset'); await page.fill('#x-tarefa', 'Paletização <b>linha 2</b>');
  await page.click('#tool-memo'); await page.waitForTimeout(300);
  let m = await page.evaluate(() => window.__dl.at(-1));
  ok('Memorial NIOSH baixado com LPR 9,19 kg e IL 1,63', m && /memorial-niosh-\d{4}-\d{2}-\d{2}\.html/.test(m.nome) && m.texto.includes('9,19 kg') && m.texto.includes('IL = 1,63') && m.texto.includes('Risco moderado'), m?.nome);
  ok('Memorial escapa o texto digitado', m && m.texto.includes('Paletização &lt;b&gt;linha 2&lt;/b&gt;') && !m.texto.includes('<b>linha'));
  ok('Memorial traz referências e limitações', m && m.texto.includes('Ergonomics, 1993') && m.texto.includes('Não substitui a análise ergonômica'));
  ok('Sem aviso de faixa nos valores padrão', !(await page.$('#tool-res .avisos')));
  await page.fill('#n-h', '70'); await page.waitForTimeout(150);
  ok('Aviso aparece quando H passa de 63 cm', /63 cm/.test(await page.textContent('#tool-res')));
  await page.click('[data-tool="rula"]'); await page.click('#tool-memo'); await page.waitForTimeout(300); m = await page.evaluate(() => window.__dl.at(-1));
  ok('Memorial RULA baixado com o escore e a referência', m && m.nome.includes('memorial-rula') && m.texto.includes('RULA = ') && m.texto.includes('Applied Ergonomics, 1993') && m.texto.includes('Braço'));
  await page.click('[data-tool="reba"]'); await page.click('#tool-memo'); await page.waitForTimeout(300); m = await page.evaluate(() => window.__dl.at(-1));
  ok('Memorial REBA baixado com o escore', m && m.nome.includes('memorial-reba') && m.texto.includes('REBA = ') && m.texto.includes('Pega'));
  await page.click('[data-tool="mg"]'); await page.click('#tool-memo'); await page.waitForTimeout(300); m = await page.evaluate(() => window.__dl.at(-1));
  ok('Memorial Moore e Garg baixado', m && m.nome.includes('moore-garg') && m.texto.includes('SI = '));
  await page.fill('#g-esf', '50'); await page.waitForTimeout(150);
  ok('Aviso quando o esforço passa do ciclo', /maior que o ciclo/.test(await page.textContent('#tool-res')));
  await page.click('[data-tool="tlx"]'); await page.click('#tool-memo'); await page.waitForTimeout(300); m = await page.evaluate(() => window.__dl.at(-1));
  ok('Memorial NASA-TLX baixado', m && m.nome.includes('nasa-tlx') && m.texto.includes('Carga ponderada'));
  await page.click('[data-tool="niosh"]');
  if (AXE_TXT) { await page.evaluate(AXE_TXT); const v = await page.evaluate(async () => (await axe.run(document.getElementById('ferramentas'), { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })).violations.map(x => `${x.id} (${x.nodes.length}): ${x.nodes[0]?.target.join(' ')}`)); ok('Acessibilidade sem violações: calculadora com aviso', !v.length, v.slice(0, 3).join(' | ')); }
  ok('Calculadoras sem erros no console', !erros.length, erros.slice(0, 2).join(' | '));
  await ctx.close();
});
/* sem a API de downloads (site próprio): o memorial baixa como arquivo comum do navegador */
await etapa('Memorial sem downloads', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true }); const page = await ctx.newPage();
  await page.addInitScript(() => { try { sessionStorage.setItem('fatorial-vinheta', '1'); } catch (e) {} });
  await page.route(BASE + '/js/config.js', r => r.fulfill({ contentType: 'text/javascript', body: 'window.FATORIAL_CONFIG={};' }));
  await page.goto(BASE + '/index.html'); await page.waitForTimeout(1200);
  const [d] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }), page.click('#tool-memo')]);
  const txt = fs.readFileSync(await d.path(), 'utf8');
  ok('Sem o Claude, o memorial baixa como arquivo', /^memorial-niosh-\d{4}-\d{2}-\d{2}\.html$/.test(d.suggestedFilename()) && txt.includes('Memorial de cálculo'), d.suggestedFilename());
  await ctx.close();
});

/* site próprio: banco Supabase simulado (mesmas rotas da API real) */
await etapa('Site próprio com Supabase simulado', async () => {
  const SB = 'https://teste-fatorial.supabase.co';
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } }); const page = await ctx.newPage(); page.setDefaultTimeout(8000);
  const erros = [], pedidos = [], chamadas = [];
  page.on('pageerror', e => erros.push(String(e)));
  await page.addInitScript(() => { try { sessionStorage.setItem('fatorial-vinheta', '1'); } catch (e) {} });
  await page.route(BASE + '/js/config.js', r => r.fulfill({ contentType: 'text/javascript', body: `window.FATORIAL_CONFIG={supabaseUrl:'${SB}',supabaseKey:'chave-publica-teste'};` }));
  const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const agora = Math.floor(Date.now() / 1000);
  const jwt = [b64({ alg: 'HS256', typ: 'JWT' }), b64({ sub: 'u-admin', email: 'admin@teste.local', role: 'authenticated', aud: 'authenticated', exp: agora + 3600, iat: agora }), 'x'].join('.');
  let logado = false;
  const linhas = { servicos: [{ id: 's1', dados: { n: 'Serviço vindo do Supabase', tipo: 'Consultoria', r: 'Teste', ord: 1 } }] };
  await page.route(SB + '/**', async r => {
    const u = new URL(r.request().url()), m = r.request().method(); chamadas.push(m + ' ' + u.pathname);
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (m === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
    if (u.pathname === '/auth/v1/token') {
      const b = r.request().postDataJSON();
      if (b.password !== 'senha-certa') return r.fulfill({ status: 400, headers: cors, contentType: 'application/json', body: JSON.stringify({ error: 'invalid_grant', error_description: 'Invalid login credentials', code: 'invalid_credentials' }) });
      logado = true;
      return r.fulfill({ headers: cors, contentType: 'application/json', body: JSON.stringify({ access_token: jwt, token_type: 'bearer', expires_in: 3600, expires_at: agora + 3600, refresh_token: 'r', user: { id: 'u-admin', email: 'admin@teste.local', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } }) });
    }
    if (u.pathname === '/rest/v1/rpc/eh_admin') return r.fulfill({ headers: cors, contentType: 'application/json', body: JSON.stringify(logado) });
    if (u.pathname === '/rest/v1/portal_docs') {
      if (m === 'POST') { pedidos.push(r.request().postDataJSON()); return r.fulfill({ status: 201, headers: cors, body: '' }); }
      const col = (u.searchParams.get('colecao') || '').replace('eq.', '');
      const vis = col === 'servicos' || logado;
      return r.fulfill({ headers: cors, contentType: 'application/json', body: JSON.stringify(vis ? (linhas[col] || (col === 'cadastros' ? pedidos.map(p => ({ id: p.id, dados: p.dados })) : [])) : []) });
    }
    return r.fulfill({ status: 404, headers: cors, body: '' });
  });
  await page.goto(BASE + '/index.html'); await page.waitForTimeout(2500);
  ok('Site próprio lê os serviços do Supabase', (await page.textContent('#servicos')).includes('Serviço vindo do Supabase'));
  await page.fill('#f-nome', 'Pessoa Teste'); await page.fill('#f-mail', 'pessoa@teste.local'); await page.fill('#f-org', 'Empresa X');
  await page.selectOption('#f-int', { index: 1 }); await page.fill('#f-msg', 'Quero uma proposta');
  await page.click('#f-btn'); await page.waitForTimeout(1500);
  const p = pedidos[0];
  ok('Site próprio grava o pedido no Supabase', p && p.colecao === 'cadastros' && p.dados.email === 'pessoa@teste.local' && /^v-/.test(p.id), JSON.stringify(p || {}).slice(0, 120));
  ok('Pedido confirmado para quem enviou', /Recebemos seu pedido/.test(await page.textContent('#f-ok')));
  await page.goto(BASE + '/index.html#painel'); await page.waitForTimeout(2500);
  ok('Painel pede e-mail e senha fora do Claude', await page.isVisible('#f-login'));
  await page.fill('#lg-mail', 'admin@teste.local'); await page.fill('#lg-senha', 'errada'); await page.click('#lg-btn'); await page.waitForTimeout(1200);
  ok('Senha errada é recusada', /incorretos/.test(await page.textContent('#lg-st')));
  await page.fill('#lg-mail', 'admin@teste.local'); await page.fill('#lg-senha', 'senha-certa'); await page.click('#lg-btn'); await page.waitForTimeout(2000);
  ok('Administrador entra no painel', await page.isVisible('#sair'));
  await page.click('[data-tab="cadastros"]'); await page.waitForTimeout(800);
  ok('Painel mostra o pedido recebido', (await page.textContent('#painel')).includes('pessoa@teste.local'));
  await page.click('#sair'); await page.waitForTimeout(800);
  ok('Sair volta para a tela de entrada', await page.isVisible('#f-login'));
  ok('Site próprio sem erros no console', !erros.length, erros.slice(0, 2).join(' | '));
  await ctx.close();
});
await etapa('Pacote NR-1 e proteção do formulário', async () => {
  const { ctx, page, erros } = await abrirSim('/index.html', { width: 1280, height: 800 }, {});
  ok('Seção do pacote NR-1 + AEP visível', await page.isVisible('#nr1 h2'));
  await page.click('#nr1 [data-int="Diagnóstico NR-1 + AEP"]'); await page.waitForTimeout(400);
  ok('Botão do pacote preenche o interesse no formulário', await page.$eval('#f-int', s => s.value) === 'Diagnóstico NR-1 + AEP');
  ok('Campo isca fora da tela e fora do Tab', await page.$eval('#f-site', i => i.tabIndex === -1 && i.getBoundingClientRect().right < 0));
  const antes = await page.evaluate(() => JSON.stringify(window.__sim?.db || window.__db || {}).length);
  await page.fill('#f-nome', 'Robô'); await page.fill('#f-mail', 'robo@teste.local'); await page.$eval('#f-site', i => { i.value = 'http://spam'; });
  await page.click('#f-btn'); await page.waitForTimeout(800);
  const depois = await page.evaluate(() => JSON.stringify(window.__sim?.db || window.__db || {}).length);
  ok('Envio de robô não grava nada', antes === depois && /Recebemos/.test(await page.textContent('#f-ok')));
  if (AXE_TXT) { await page.evaluate(AXE_TXT); const v = await page.evaluate(async () => (await axe.run(document.getElementById('nr1'), { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })).violations.map(x => `${x.id} (${x.nodes.length}): ${x.nodes[0]?.target.join(' ')}`)); ok('Acessibilidade sem violações: seção NR-1', !v.length, v.slice(0, 3).join(' | ')); }
  ok('Seção NR-1 sem erros no console', !erros.length, erros.slice(0, 2).join(' | '));
  await ctx.close();
});
await etapa('Artigo NR-1', async () => {
  for (const [art, rot] of [['nr1-riscos-psicossociais', 'NR-1'], ['aep-nr17', 'AEP']]) for (const [nome, vp] of [['computador', { width: 1280, height: 800 }], ['celular', { width: 390, height: 844 }]]) {
    const { ctx, page, erros, fora } = await abrir(`/artigos/${art}.html`, vp);
    ok(`Artigo ${rot} sem erros no ${nome}`, !erros.length, erros.slice(0, 2).join(' | '));
    ok(`Artigo ${rot} não carrega outros sites no ${nome}`, !fora.length, fora.slice(0, 2).join(' '));
    ok(`Artigo ${rot} sem rolagem lateral no ${nome}`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    ok(`Artigo ${rot} com estilo e fontes no ${nome}`, await page.evaluate(async () => { await document.fonts.ready; return getComputedStyle(document.querySelector('.art-topo')).backgroundColor !== 'rgba(0, 0, 0, 0)'; }));
    if (AXE_TXT) { await page.evaluate(AXE_TXT); const v = await page.evaluate(async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })).violations.map(x => `${x.id} (${x.nodes.length}): ${x.nodes[0]?.target.join(' ')}`)); ok(`Acessibilidade sem violações: artigo ${rot} no ${nome}`, !v.length, v.slice(0, 3).join(' | ')); }
    await ctx.close();
  }
  const { ctx, page } = await abrir('/index.html', { width: 1280, height: 800 });
  const r = await page.evaluate(async () => (await fetch('artigos/nr1-riscos-psicossociais.html')).status);
  ok('Portal liga para o artigo NR-1', r === 200 && await page.$('#nr1 a[href="artigos/nr1-riscos-psicossociais.html"]') !== null);
  await ctx.close();
});
await etapa('Guia de métodos', async () => {
  const { ctx, page, erros } = await abrir('/index.html', { width: 1280, height: 800 });
  const g = await page.evaluate(() => { const { M, NEC } = window.F.metodos || {}; if (!M) return null; const ids = new Set(M.map(m => m.id));
    const orfaos = Object.values(NEC).flatMap(n => [...n[1].ciclica, ...n[1].variada]).map(x => x[0]).filter(id => !ids.has(id));
    const semRef = M.filter(m => !m.ref || !m.fin || !m.dados || !m.res || !m.lim || !m.uso).map(m => m.id);
    return { n: M.length, orfaos, semRef, dup: M.length - ids.size }; });
  ok('Guia de métodos carregado', g && g.n >= 30, JSON.stringify(g));
  ok('Toda ficha tem finalidade, dados, resultado, limitações, uso e referência', g && !g.semRef.length && !g.dup, JSON.stringify(g?.semRef));
  ok('Seletor só sugere métodos que existem no guia', g && !g.orfaos.length, JSON.stringify(g?.orfaos));
  await page.fill('#mt-busca', 'rula'); await page.waitForTimeout(100);
  ok('Busca no guia encontra o RULA', await page.evaluate(() => document.querySelectorAll('#mt-lista details').length === 1 && !!document.getElementById('m-rula')));
  await page.fill('#mt-busca', ''); await page.selectOption('#mt-nec', 'carga'); await page.selectOption('#mt-tipo', 'ciclica');
  ok('Seletor sugere NIOSH para levantamento em tarefa cíclica', /RNLE/.test(await page.textContent('#mt-sug')));
  await page.click('#mt-sug [data-abre="niosh"]'); await page.waitForTimeout(200);
  ok('Sugestão abre a ficha do método', await page.evaluate(() => document.getElementById('m-niosh').open));
  await page.click('#m-niosh [data-calc="niosh"]'); await page.waitForTimeout(300);
  ok('Ficha leva à calculadora certa', await page.evaluate(() => document.querySelector('[data-tool="niosh"]').getAttribute('aria-pressed') === 'true'));
  await page.click('#mt-areas [data-area="psico"]'); await page.waitForTimeout(100);
  ok('Filtro por área mostra só psicossociais', await page.evaluate(() => [...document.querySelectorAll('#mt-lista .mt-a')].every(e => e.textContent === 'Psicossocial')));
  await page.click('#mt-areas [data-area="todas"]'); await page.evaluate(() => document.querySelectorAll('#mt-lista details').forEach(d => d.open = true));
  if (AXE_TXT) { await page.evaluate(AXE_TXT); const v = await page.evaluate(async () => (await axe.run(document.getElementById('metodos'), { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })).violations.map(x => `${x.id} (${x.nodes.length}): ${x.nodes[0]?.target.join(' ')}`)); ok('Acessibilidade sem violações: guia de métodos aberto', !v.length, v.slice(0, 3).join(' | ')); }
  ok('Guia sem erros no console', !erros.length, erros.slice(0, 2).join(' | '));
  await ctx.close();
});
/* ---------- 4. Acessibilidade (WCAG 2.1 AA, com axe-core, se instalado) ---------- */
let AXE = null; try { AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8'); } catch (e) {}
if (!AXE) console.log('AVISO: axe-core não instalado; acessibilidade não verificada (npm install --no-save axe-core).');
else for (const [url, vp, cliques, nome] of [
  ['/index.html', { width: 1280, height: 800 }, [], 'portal no computador'],
  ['/index.html', { width: 390, height: 844 }, [], 'portal no celular'],
  ['/index.html', { width: 1280, height: 800 }, ['[data-tool="rula"]'], 'RULA'],
  ['/index.html', { width: 390, height: 844 }, ['[data-tool="reba"]'], 'REBA no celular'],
  ['/index.html', { width: 1280, height: 800 }, ['[data-tool="mg"]'], 'Moore e Garg'],
  ['/index.html', { width: 1280, height: 800 }, ['[data-tool="tlx"]'], 'NASA-TLX'],
  ['/index.html', { width: 1280, height: 800 }, ['#jg-tabs button >> nth=1'], 'jogo: teste do cérebro'],
  ['/index.html', { width: 1280, height: 800 }, ['#jg-tabs button >> nth=2'], 'jogo: desafio relâmpago'],
  ['/index.html', { width: 1280, height: 800 }, ['#jg-tabs button >> nth=3'], 'jogo: cartão de bolso'],
  ['/index.html', { width: 1280, height: 800 }, ['#jg-tabs button >> nth=4'], 'jogo: placar'],
  ['/ergovis/index.html', { width: 1280, height: 800 }, [], 'ErgoVis'],
  ['/ergovis/index.html', { width: 1280, height: 800 }, ['#loadDemo'], 'ErgoVis na demonstração']]) {
  await etapa(`Acessibilidade: ${nome}`, async () => {
    const { ctx, page } = await abrir(url, vp);
    for (const c of cliques) { await page.click(c); await page.waitForTimeout(900); }
    await page.evaluate(AXE);
    const v = await page.evaluate(async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'] })).violations.map(x => `${x.id} (${x.nodes.length}): ${x.nodes[0]?.target.join(' ')}`));
    ok(`Acessibilidade sem violações: ${nome}`, !v.length, v.slice(0, 3).join(' | '));
    await ctx.close();
  });
}
await browser.close(); srv.close();

/* ---------- Resultado ---------- */
const falhas = res.filter(r => !r[0]);
for (const [p, n, d] of res) console.log(`${p ? 'OK   ' : 'FALHA'} ${n}${!p && d ? '  → ' + d : ''}`);
console.log(`\n${res.length - falhas.length} de ${res.length} itens aprovados.`);
if (falhas.length) { console.log('NÃO PUBLICAR enquanto houver falha.'); process.exit(1); }
