/* Ferramentas gratuitas: motores portados do ErgoSentry (NIOSH, Moore & Garg, NASA-TLX) */
{
const $ = id => document.getElementById(id);
const esc = window.F.esc;
const f1 = n => (Math.round(n * 100) / 100).toLocaleString('pt-BR', {minimumFractionDigits:2, maximumFractionDigits:2});
const f3 = n => (Math.round(n * 1000) / 1000).toLocaleString('pt-BR', {minimumFractionDigits:3, maximumFractionDigits:3});
const store = { get(k){ try { return JSON.parse(localStorage.getItem(k)); } catch(e){ return null; } }, set(k,v){ try { localStorage.setItem(k, JSON.stringify(v)); } catch(e){} } };

/* ---------- NIOSH revisada (Waters et al., 1993; constantes de carga por perfil conforme ISO 11228-1) ----------
   Frequência entre linhas da tabela: usa a linha imediatamente acima (mais conservadora). */
const LC = {homem_18_45:['Homem, 18 a 45 anos',25], homem_outros:['Homem, <18 ou >45 anos',20], mulher_18_45:['Mulher, 18 a 45 anos',20], mulher_outros:['Mulher, <18 ou >45 anos',15]};
const CPL = {boa:[1,1], suficiente:[1,0.95], fraca:[0.9,0.9]}; // [V < 75 cm, V ≥ 75 cm] (NIOSH, tabela 7)
const FM = [[0.2,[1,1],[.95,.95],[.85,.85]],[0.5,[.97,.97],[.92,.92],[.81,.81]],[1,[.94,.94],[.88,.88],[.75,.75]],[2,[.91,.91],[.84,.84],[.65,.65]],[3,[.88,.88],[.79,.79],[.55,.55]],[4,[.84,.84],[.72,.72],[.45,.45]],[5,[.8,.8],[.6,.6],[.35,.35]],[6,[.75,.75],[.5,.5],[.27,.27]],[7,[.7,.7],[.42,.42],[.22,.22]],[8,[.6,.6],[.35,.35],[.18,.18]],[9,[.52,.52],[.3,.3],[0,.15]],[10,[.45,.45],[.26,.26],[0,.13]],[11,[.41,.41],[0,.23],[0,0]],[12,[.37,.37],[0,.21],[0,0]],[13,[0,.34],[0,0],[0,0]],[14,[0,.31],[0,0],[0,0]],[15,[0,.28],[0,0],[0,0]]];
const DUR = {ate1h:1, entre1e2h:2, entre2e8h:3};
const clip = (v,a,b) => Math.max(a, Math.min(b, v));
function fmult(f, dur, vAlto){ if (f <= 0) return 1; if (f > 15) return 0; const r = FM.find(x => x[0] >= f) || FM[FM.length-1]; return r[DUR[dur]][vAlto ? 1 : 0]; }
function niosh(e){
  const HM = e.h <= 25 ? 1 : e.h > 63 ? 0 : 25 / e.h;
  const VM = e.v > 175 ? 0 : clip(1 - 0.003 * Math.abs(e.v - 75), 0, 1);
  const DM = e.d > 175 ? 0 : 0.82 + 4.5 / Math.max(e.d, 25);
  const AM = e.a > 135 ? 0 : clip(1 - 0.0032 * e.a, 0, 1);
  const CM = (CPL[e.c] || CPL.boa)[e.v >= 75 ? 1 : 0], FMv = fmult(e.f, e.dur, e.v >= 75), PM = e.dois ? 0.85 : 1;
  const rwl = LC[e.perfil][1] * HM * VM * DM * AM * CM * FMv * PM;
  return {HM, VM, DM, AM, CM, FM:FMv, PM, rwl, li: rwl > 0 ? e.p / rwl : Infinity};
}
const clsNiosh = li => li <= 1 ? ['Risco baixo','Condição aceitável para a maioria dos trabalhadores.','ok'] : li <= 2 ? ['Risco moderado','Alguns trabalhadores podem estar em risco. Considere melhorias no posto.','mid'] : li <= 3 ? ['Risco alto','Tarefa inadequada para parte significativa dos trabalhadores. Redesenho recomendado.','hi'] : ['Risco muito alto','Tarefa inadequada para a maioria dos trabalhadores. Redesenho necessário.','crit'];

/* Avisos quando os dados saem da faixa em que a equação vale */
function avisosNiosh(e, r){
  const a = [];
  if (e.h > 63) a.push('Distância horizontal acima de 63 cm: fora do alcance da equação, o multiplicador horizontal vale zero.');
  else if (e.h < 25) a.push('Distância horizontal abaixo de 25 cm: a equação usa 25 cm.');
  if (e.v > 175) a.push('Altura das mãos acima de 175 cm: fora da faixa da equação, o multiplicador vertical vale zero.');
  if (e.d > 175) a.push('Deslocamento vertical acima de 175 cm: fora da faixa da equação, o multiplicador de deslocamento vale zero.');
  else if (e.d < 25) a.push('Deslocamento vertical abaixo de 25 cm: a equação usa 25 cm.');
  if (e.a > 135) a.push('Assimetria acima de 135 graus: fora da faixa da equação, o multiplicador de assimetria vale zero.');
  if (e.f > 15) a.push('Frequência acima de 15 por minuto: fora da tabela, o multiplicador de frequência vale zero.');
  else if (r.FM === 0) a.push('Esta frequência passa do limite da tabela para a duração e a altura informadas: o multiplicador de frequência vale zero.');
  if (e.dois) a.push('O fator 0,85 para levantamento em dupla vem da EN 1005-2 e não faz parte da equação original de 1993.');
  return a;
}
function avisosMg(e){
  const a = [];
  if (!(e.ciclo > 0)) a.push('Informe o tempo total do ciclo para calcular a duração do esforço.');
  else if (e.esf > e.ciclo) a.push('O tempo de esforço está maior que o ciclo. Confira os dois valores.');
  return a;
}
const avisos = l => l.length ? `<ul class="avisos">${l.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '';

/* ---------- RULA (McAtamney e Corlett, 1993) e REBA (Hignett e McAtamney, 2000) ----------
   Tabelas conferidas contra cinco implementações independentes publicadas; ver testes/verificar.mjs.
   Os escores de cada segmento são escolhidos por faixa de ângulo e ajustes, como nas folhas originais. */
const RULA_A = [ // [braço 1-6][antebraço 1-3] → punho 1-4 × giro 1-2
  [[1,2,2,2,2,3,3,3],[2,2,2,2,3,3,3,3],[2,3,3,3,3,3,4,4]],
  [[2,3,3,3,3,4,4,4],[3,3,3,3,3,4,4,4],[3,4,4,4,4,4,5,5]],
  [[3,3,4,4,4,4,5,5],[3,4,4,4,4,4,5,5],[4,4,4,4,4,5,5,5]],
  [[4,4,4,4,4,5,5,5],[4,4,4,4,4,5,5,5],[4,4,4,5,5,5,6,6]],
  [[5,5,5,5,5,6,6,7],[5,6,6,6,6,7,7,7],[6,6,6,7,7,7,7,8]],
  [[7,7,7,7,7,8,8,9],[8,8,8,8,8,9,9,9],[9,9,9,9,9,9,9,9]]];
const RULA_B = [ // [pescoço 1-6] → tronco 1-6 × pernas 1-2
  [1,3,2,3,3,4,5,5,6,6,7,7],[2,3,2,3,4,5,5,5,6,7,7,7],[3,3,3,4,4,5,5,6,6,7,7,7],
  [5,5,5,6,6,7,7,7,7,7,8,8],[7,7,7,7,7,8,8,8,8,8,8,8],[8,8,8,8,8,8,8,9,9,9,9,9]];
const RULA_C = [[1,2,3,3,4,5,5],[2,2,3,4,4,5,5],[3,3,3,4,4,5,6],[3,3,3,4,5,6,6],[4,4,4,5,6,7,7],[4,4,5,6,6,7,7],[5,5,6,6,7,7,7],[5,5,6,7,7,7,7]];
const REBA_A = [ // [tronco 1-5][pescoço 1-3] → pernas 1-4
  [[1,2,3,4],[1,2,3,4],[3,3,5,6]],[[2,3,4,5],[3,4,5,6],[4,5,6,7]],[[2,4,5,6],[4,5,6,7],[5,6,7,8]],
  [[3,5,6,7],[5,6,7,8],[6,7,8,9]],[[4,6,7,8],[6,7,8,9],[7,8,9,9]]];
const REBA_B = [ // [braço 1-6][antebraço 1-2] → punho 1-3
  [[1,2,2],[1,2,3]],[[1,2,3],[2,3,4]],[[3,4,5],[4,5,5]],[[4,5,5],[5,6,7]],[[6,7,8],[7,8,8]],[[7,8,8],[8,9,9]]];
const REBA_C = [
  [1,1,1,2,3,3,4,5,6,7,7,7],[1,2,2,3,4,4,5,6,6,7,7,8],[2,3,3,3,4,5,6,7,7,8,8,8],[3,4,4,4,5,6,7,8,8,9,9,9],
  [4,4,4,5,6,7,8,8,9,9,9,9],[6,6,6,7,8,8,9,9,10,10,10,10],[7,7,7,8,9,9,9,10,10,11,11,11],[8,8,8,9,10,10,10,10,10,11,11,11],
  [9,9,9,10,10,10,11,11,11,12,12,12],[10,10,10,11,11,11,11,12,12,12,12,12],[11,11,11,11,12,12,12,12,12,12,12,12],[12,12,12,12,12,12,12,12,12,12,12,12]];
const lim = (v,a,b) => Math.max(a, Math.min(b, Math.round(v)));
function rula(e){
  const braco = lim(+e.br + (e.ombro?1:0) + (e.abd?1:0) - (e.apoio?1:0), 1, 6);
  const ante = lim(+e.an + (e.lateral?1:0), 1, 3);
  const punho = lim(+e.pu + (e.desvio?1:0), 1, 4);
  const giro = lim(+e.gi, 1, 2);
  const tA = RULA_A[braco-1][ante-1][(punho-1)*2 + giro-1];
  const C = tA + (e.estA?1:0) + (+e.fA);
  const pesc = lim(+e.pe + (e.peTor?1:0) + (e.peLat?1:0), 1, 6);
  const tronco = lim(+e.tr + (e.trTor?1:0) + (e.trLat?1:0), 1, 6);
  const pernas = lim(+e.pn, 1, 2);
  const tB = RULA_B[pesc-1][(tronco-1)*2 + pernas-1];
  const D = tB + (e.estB?1:0) + (+e.fB);
  const score = RULA_C[Math.min(C,8)-1][Math.min(D,7)-1];
  return {braco, ante, punho, giro, tA, C, pesc, tronco, pernas, tB, D, score};
}
const clsRula = s => s <= 2 ? ['Nível de ação 1','Postura aceitável se não for mantida ou repetida por longos períodos.','ok'] : s <= 4 ? ['Nível de ação 2','Investigar; mudanças podem ser necessárias.','mid'] : s <= 6 ? ['Nível de ação 3','Investigar e mudar em breve.','hi'] : ['Nível de ação 4','Investigar e mudar imediatamente.','crit'];
function reba(e){
  const tronco = lim(+e.tr + (e.trTor?1:0), 1, 5);
  const pesc = lim(+e.pe + (e.peTor?1:0), 1, 3);
  const pernas = lim(+e.pn + (+e.joelho), 1, 4);
  const tA = REBA_A[tronco-1][pesc-1][pernas-1];
  const A = tA + (+e.carga) + (e.choque?1:0);
  const braco = lim(+e.br + (e.abd?1:0) + (e.ombro?1:0) - (e.apoio?1:0), 1, 6);
  const ante = lim(+e.an, 1, 2);
  const punho = lim(+e.pu + (e.desvio?1:0), 1, 3);
  const tB = REBA_B[braco-1][ante-1][punho-1];
  const B = tB + (+e.pega);
  const tC = REBA_C[Math.min(A,12)-1][Math.min(B,12)-1];
  const ativ = (e.est?1:0) + (e.rep?1:0) + (e.inst?1:0);
  return {tronco, pesc, pernas, tA, A, braco, ante, punho, tB, B, tC, ativ, score: tC + ativ};
}
const clsReba = s => s <= 1 ? ['Risco desprezível','Nenhuma ação necessária.','ok'] : s <= 3 ? ['Risco baixo','Mudança pode ser necessária.','ok'] : s <= 7 ? ['Risco médio','Investigar mais; mudar em breve.','mid'] : s <= 10 ? ['Risco alto','Investigar e implementar mudanças.','hi'] : ['Risco muito alto','Implementar mudanças imediatamente.','crit'];

/* ---------- Moore & Garg (Strain Index) ---------- */
const MG = {
  ie:{l:'Intensidade do esforço', o:['Leve: tranquilo','Médio: percebe-se algum esforço','Pesado: esforço nítido, sem mudar a expressão','Muito pesado: muda a expressão facial','Próximo do máximo: usa tronco e membros'], m:[1,3,6,9,13]},
  ffe:{l:'Frequência do esforço', o:['Menos de 4 por minuto','4 a 8 por minuto','9 a 14 por minuto','15 a 19 por minuto','20 ou mais por minuto'], m:[.5,1,1.5,2,3]},
  fpmp:{l:'Postura da mão e do punho', o:['Neutra','Próxima do neutro','Não neutra','Desvio nítido','Desvio próximo do máximo'], m:[1,1,1.5,2,3]},
  frt:{l:'Ritmo de trabalho', o:['Muito lento (até 80%)','Lento (81 a 90%)','Razoável (91 a 100%)','Rápido (100 a 115%)','Muito rápido (acima de 115%)'], m:[1,1,1,1.5,2]},
  fdt:{l:'Duração da tarefa no dia', o:['Até 1 hora','1 a 2 horas','2 a 4 horas','4 a 8 horas','Mais de 8 horas'], m:[.25,.5,.75,1,1.5]}
};
function deMult(p){ return p < 10 ? [.5,'menos de 10%'] : p < 30 ? [1,'10% a 29%'] : p < 50 ? [1.5,'30% a 49%'] : p < 80 ? [2,'50% a 79%'] : [3,'80% ou mais']; }
function mg(e){
  const pct = e.ciclo > 0 ? e.esf / e.ciclo * 100 : 0, de = deMult(pct);
  const m = k => MG[k].m[e[k]];
  return {pct, de:de[0], deL:de[1], score: m('ie') * de[0] * m('ffe') * m('fpmp') * m('frt') * m('fdt')};
}
const clsMg = s => s <= 3 ? ['Seguro','Baixo risco de distúrbio musculoesquelético distal.','ok'] : s <= 5 ? ['Risco incerto','Condição limítrofe; recomenda-se atenção e monitoramento.','mid'] : s <= 7 ? ['Algum risco','Risco moderado; investigar melhorias no posto de trabalho.','hi'] : ['Perigoso','Alto risco de LER/DORT nos membros superiores distais; ação corretiva necessária.','crit'];

/* ---------- NASA-TLX ---------- */
const FAC = {mental:'Demanda mental', fisica:'Demanda física', temporal:'Demanda temporal', performance:'Performance', esforco:'Esforço', frustracao:'Frustração'};
/* Âncoras das escalas: em Performance, 0 é desempenho perfeito e 100 é fracasso (Hart e Staveland, 1988) */
const ANC = {mental:['Muito baixa','Muito alta'], fisica:['Muito baixa','Muito alta'], temporal:['Muito baixa','Muito alta'], performance:['Perfeita','Fracasso'], esforco:['Muito baixo','Muito alto'], frustracao:['Muito baixa','Muito alta']};
const FK = Object.keys(FAC);
const PAIRS = []; FK.forEach((a,i) => FK.slice(i+1).forEach(b => PAIRS.push([a,b])));
function tlx(e){
  const w = Object.fromEntries(FK.map(k => [k,0]));
  PAIRS.forEach((p,i) => { w[e.cmp[i] || p[0]]++; });
  const sum = FK.reduce((s,k) => s + e.mag[k] * 5 * w[k], 0);
  return {w, score: sum / 15};
}
const clsTlx = s => s <= 33 ? ['Carga baixa','Exigência geral considerada baixa para a tarefa.','ok'] : s <= 66 ? ['Carga média','Exigência moderada; acompanhe sinais de fadiga e desconforto.','mid'] : ['Carga alta','Exigência elevada; investigue como reduzir a carga da tarefa.','crit'];

/* ---------- Estado ---------- */
const DEF = {
  tab:'niosh', tarefa:'',
  n:{h:40, v:30, d:60, a:30, c:'suficiente', f:2, dur:'entre1e2h', p:15, dois:false, perfil:'homem_18_45'},
  g:{ie:2, ffe:2, fpmp:2, frt:2, fdt:3, ciclo:30, esf:12},
  r:{br:2, ombro:false, abd:false, apoio:false, an:1, lateral:false, pu:2, desvio:false, gi:1, estA:false, fA:0, pe:2, peTor:false, peLat:false, tr:2, trTor:false, trLat:false, pn:1, estB:false, fB:0},
  b:{tr:2, trTor:false, pe:1, peTor:false, pn:1, joelho:0, carga:0, choque:false, br:2, abd:false, ombro:false, apoio:false, an:1, pu:1, desvio:false, pega:0, est:false, rep:false, inst:false},
  t:{mag:{mental:14, fisica:8, temporal:16, performance:9, esforco:13, frustracao:11}, cmp:PAIRS.map((p,i) => [ 'mental','temporal','mental','mental','mental','temporal','fisica','esforco','frustracao','temporal','temporal','temporal','esforco','performance','esforco' ][i])}
};
let S = JSON.parse(JSON.stringify(DEF));
const sv = store.get('fatorial-ferramentas'); if (sv && sv.n && sv.g && sv.t) S = {...S, ...sv, r:{...DEF.r, ...(sv.r||{})}, b:{...DEF.b, ...(sv.b||{})}};
const save = () => store.set('fatorial-ferramentas', S);

const num = (id, lab, val, unit, min, max, step=1) => `<label class="fld" for="${id}">${lab}<span class="inu"><input id="${id}" type="number" inputmode="decimal" min="${min}" max="${max}" step="${step}" value="${val}"><span>${unit}</span></span></label>`;
const sel = (id, lab, opts, val) => `<label class="fld" for="${id}">${lab}<select id="${id}">${opts.map(([v,t]) => `<option value="${esc(v)}" ${String(v)===String(val)?'selected':''}>${esc(t)}</option>`).join('')}</select></label>`;
const meter = (pct, cls) => `<div class="meter"><i class="${cls}" style="width:${clip(pct,2,100)}%"></i></div>`;
const result = (big, unit, c, rows, cta, av = '') => `<div class="res ${c[2]}"><span class="small">Resultado</span><b>${big}<small>${unit}</small></b><strong>${esc(c[0])}</strong><p>${esc(c[1])}</p>${rows}${av}<button class="btn memo" type="button" id="tool-memo">Baixar memorial de cálculo</button><a class="btn" href="#cadastro" data-int="${esc(cta)}">Receber análise completa com laudo</a><span class="small memo-st" id="memo-st" role="status"></span></div>`;
const tarefa = () => `<label class="fld full" for="x-tarefa"><span>Tarefa ou posto avaliado <span class="small mute">(opcional, sai só no memorial)</span></span><input id="x-tarefa" maxlength="120" autocomplete="off" value="${esc(S.tarefa||'')}"></label>`;

function formNiosh(){ const e = S.n; return `<div class="tf">${tarefa()}
  ${num('n-p','Peso levantado',e.p,'kg',0,100,.5)}${sel('n-perfil','Perfil do trabalhador',Object.entries(LC).map(([k,v]) => [k,v[0]]),e.perfil)}
  ${num('n-h','Distância horizontal (mãos ao corpo)',e.h,'cm',0,80)}${num('n-v','Altura inicial das mãos',e.v,'cm',0,200)}
  ${num('n-d','Deslocamento vertical',e.d,'cm',0,200)}${num('n-a','Ângulo de assimetria',e.a,'graus',0,180)}
  ${num('n-f','Frequência',e.f,'por min',0,20,.1)}${sel('n-dur','Duração da tarefa',[['ate1h','Até 1 hora'],['entre1e2h','1 a 2 horas'],['entre2e8h','2 a 8 horas']],e.dur)}
  ${sel('n-c','Qualidade da pega',[['boa','Boa'],['suficiente','Suficiente'],['fraca','Fraca']],e.c)}
  <label class="check fld" style="align-self:end"><input type="checkbox" id="n-dois" ${e.dois?'checked':''}>Levantamento feito por duas pessoas</label></div>`; }
function resNiosh(){
  const r = niosh(S.n), c = clsNiosh(r.li);
  const rows = `<dl class="mult">${[['Constante de carga',LC[S.n.perfil][1]+' kg'],['Horizontal',f1(r.HM)],['Vertical',f1(r.VM)],['Deslocamento',f1(r.DM)],['Assimetria',f1(r.AM)],['Pega',f1(r.CM)],['Frequência',f1(r.FM)],['Duas pessoas',f1(r.PM)],['Limite de peso recomendado',f1(r.rwl)+' kg']].map(x => `<dt>${x[0]}</dt><dd>${x[1]}</dd>`).join('')}</dl>${meter(r.li/4*100, c[2])}`;
  return result(isFinite(r.li) ? f1(r.li) : '—', ' índice de levantamento', c, rows, 'Análise ergonômica (AEP/AET)', avisos(avisosNiosh(S.n, r)));
}
const chk = (id, lab, val) => `<label class="check fld"><input type="checkbox" id="${id}" ${val?'checked':''}>${lab}</label>`;
const grp = (t, inner) => `<fieldset class="grp full"><legend>${t}</legend><div class="tf">${inner}</div></fieldset>`;
function formRula(){ const e = S.r; return `<div class="tf">${tarefa()}
  <p class="small mute full" style="margin:0">Avalie um lado do corpo por vez, na postura mais crítica ou mais frequente do ciclo.</p>
  ${grp('Grupo A: braço, antebraço e punho', `
  ${sel('r-br','Braço',[[1,'Entre 20° de extensão e 20° de flexão'],[2,'Mais de 20° de extensão ou 20° a 45° de flexão'],[3,'45° a 90° de flexão'],[4,'Mais de 90° de flexão']],e.br)}
  <div class="fld">${chk('r-ombro','Ombro elevado',e.ombro)}${chk('r-abd','Braço abduzido (afastado do corpo)',e.abd)}${chk('r-apoio','Braço apoiado ou pessoa inclinada (−1)',e.apoio)}</div>
  ${sel('r-an','Antebraço',[[1,'60° a 100° de flexão'],[2,'Menos de 60° ou mais de 100°']],e.an)}
  <div class="fld">${chk('r-lateral','Trabalha cruzando a linha média ou para fora do lado do corpo',e.lateral)}</div>
  ${sel('r-pu','Punho',[[1,'Neutro'],[2,'Até 15° de flexão ou extensão'],[3,'Mais de 15° de flexão ou extensão']],e.pu)}
  <div class="fld">${chk('r-desvio','Punho com desvio radial ou ulnar',e.desvio)}</div>
  ${sel('r-gi','Giro do punho',[[1,'Principalmente no meio da amplitude'],[2,'No fim ou perto do fim da amplitude']],e.gi)}
  ${sel('r-fA','Força ou carga (braço e punho)',[[0,'Menos de 2 kg, intermitente'],[1,'2 a 10 kg, intermitente'],[2,'2 a 10 kg estática ou repetida, ou mais de 10 kg intermitente'],[3,'Mais de 10 kg estática ou repetida, ou golpes e trancos']],e.fA)}
  <div class="fld full">${chk('r-estA','Uso muscular: postura estática por mais de 1 minuto ou repetida 4 vezes por minuto ou mais',e.estA)}</div>`)}
  ${grp('Grupo B: pescoço, tronco e pernas', `
  ${sel('r-pe','Pescoço',[[1,'0° a 10° de flexão'],[2,'10° a 20° de flexão'],[3,'Mais de 20° de flexão'],[4,'Em extensão']],e.pe)}
  <div class="fld">${chk('r-peTor','Pescoço torcido',e.peTor)}${chk('r-peLat','Pescoço inclinado para o lado',e.peLat)}</div>
  ${sel('r-tr','Tronco',[[1,'Ereto, ou sentado bem apoiado'],[2,'0° a 20° de flexão'],[3,'20° a 60° de flexão'],[4,'Mais de 60° de flexão']],e.tr)}
  <div class="fld">${chk('r-trTor','Tronco torcido',e.trTor)}${chk('r-trLat','Tronco inclinado para o lado',e.trLat)}</div>
  ${sel('r-pn','Pernas e pés',[[1,'Apoiados e com o peso equilibrado'],[2,'Sem apoio adequado ou peso desequilibrado']],e.pn)}
  ${sel('r-fB','Força ou carga (pescoço, tronco e pernas)',[[0,'Menos de 2 kg, intermitente'],[1,'2 a 10 kg, intermitente'],[2,'2 a 10 kg estática ou repetida, ou mais de 10 kg intermitente'],[3,'Mais de 10 kg estática ou repetida, ou golpes e trancos']],e.fB)}
  <div class="fld full">${chk('r-estB','Uso muscular: postura estática por mais de 1 minuto ou repetida 4 vezes por minuto ou mais',e.estB)}</div>`)}</div>`; }
function resRula(){
  const r = rula(S.r), c = clsRula(r.score);
  const rows = `<dl class="mult">${[['Braço',r.braco],['Antebraço',r.ante],['Punho',r.punho],['Giro do punho',r.giro],['Tabela A',r.tA],['Escore C (com uso muscular e força)',r.C],['Pescoço',r.pesc],['Tronco',r.tronco],['Pernas',r.pernas],['Tabela B',r.tB],['Escore D (com uso muscular e força)',r.D]].map(x => `<dt>${x[0]}</dt><dd>${x[1]}</dd>`).join('')}</dl>${meter(r.score/7*100, c[2])}`;
  return result(String(r.score), ' de 7', c, rows, 'Análise ergonômica (AEP/AET)');
}
function formReba(){ const e = S.b; return `<div class="tf">${tarefa()}
  <p class="small mute full" style="margin:0">Avalie a postura mais crítica ou mais frequente. Para braço, antebraço e punho, avalie um lado por vez.</p>
  ${grp('Grupo A: tronco, pescoço e pernas', `
  ${sel('b-tr','Tronco',[[1,'Ereto'],[2,'0° a 20° de flexão ou de extensão'],[3,'20° a 60° de flexão ou mais de 20° de extensão'],[4,'Mais de 60° de flexão']],e.tr)}
  <div class="fld">${chk('b-trTor','Tronco torcido ou inclinado para o lado',e.trTor)}</div>
  ${sel('b-pe','Pescoço',[[1,'0° a 20° de flexão'],[2,'Mais de 20° de flexão ou em extensão']],e.pe)}
  <div class="fld">${chk('b-peTor','Pescoço torcido ou inclinado para o lado',e.peTor)}</div>
  ${sel('b-pn','Pernas',[[1,'Apoio nas duas pernas, andando ou sentado'],[2,'Apoio em uma perna, apoio leve ou postura instável']],e.pn)}
  ${sel('b-joelho','Flexão dos joelhos (não vale sentado)',[[0,'Menos de 30°'],[1,'30° a 60°'],[2,'Mais de 60°']],e.joelho)}
  ${sel('b-carga','Carga ou força',[[0,'Menos de 5 kg'],[1,'5 a 10 kg'],[2,'Mais de 10 kg']],e.carga)}
  <div class="fld">${chk('b-choque','Golpes ou aumento rápido da força',e.choque)}</div>`)}
  ${grp('Grupo B: braço, antebraço e punho', `
  ${sel('b-br','Braço',[[1,'Entre 20° de extensão e 20° de flexão'],[2,'Mais de 20° de extensão ou 20° a 45° de flexão'],[3,'45° a 90° de flexão'],[4,'Mais de 90° de flexão']],e.br)}
  <div class="fld">${chk('b-abd','Braço abduzido ou rodado',e.abd)}${chk('b-ombro','Ombro elevado',e.ombro)}${chk('b-apoio','Braço apoiado ou postura a favor da gravidade (−1)',e.apoio)}</div>
  ${sel('b-an','Antebraço',[[1,'60° a 100° de flexão'],[2,'Menos de 60° ou mais de 100°']],e.an)}
  ${sel('b-pu','Punho',[[1,'Até 15° de flexão ou extensão'],[2,'Mais de 15° de flexão ou extensão']],e.pu)}
  <div class="fld">${chk('b-desvio','Punho com desvio ou torção',e.desvio)}</div>
  ${sel('b-pega','Pega',[[0,'Boa: pega bem ajustada, no meio da força'],[1,'Razoável: aceitável, mas não ideal'],[2,'Ruim: possível, mas não aceitável'],[3,'Inaceitável: sem pega, insegura']],e.pega)}`)}
  ${grp('Atividade', `
  <div class="fld full">${chk('b-est','Uma ou mais partes do corpo paradas por mais de 1 minuto',e.est)}${chk('b-rep','Ações repetidas em pequena amplitude, mais de 4 vezes por minuto',e.rep)}${chk('b-inst','Mudanças rápidas e amplas de postura ou base instável',e.inst)}</div>`)}</div>`; }
function resReba(){
  const r = reba(S.b), c = clsReba(r.score);
  const rows = `<dl class="mult">${[['Tronco',r.tronco],['Pescoço',r.pesc],['Pernas',r.pernas],['Tabela A',r.tA],['Escore A (com carga)',r.A],['Braço',r.braco],['Antebraço',r.ante],['Punho',r.punho],['Tabela B',r.tB],['Escore B (com pega)',r.B],['Tabela C',r.tC],['Atividade','+ '+r.ativ]].map(x => `<dt>${x[0]}</dt><dd>${x[1]}</dd>`).join('')}</dl>${meter(r.score/15*100, c[2])}`;
  return result(String(r.score), ' de 15', c, rows, 'Análise ergonômica (AEP/AET)');
}
function formMg(){ const e = S.g; return `<div class="tf">${tarefa()}${Object.entries(MG).map(([k,v]) => sel('g-'+k, v.l, v.o.map((t,i) => [i,t]), e[k])).join('')}
  ${num('g-ciclo','Tempo total do ciclo',e.ciclo,'s',0,3600)}${num('g-esf','Tempo de esforço no ciclo',e.esf,'s',0,3600)}</div>`; }
function resMg(){
  const r = mg(S.g), c = clsMg(r.score);
  const rows = `<dl class="mult"><dt>Esforço no ciclo</dt><dd>${f1(r.pct)}% (${r.deL})</dd>${Object.entries(MG).map(([k,v]) => `<dt>${v.l}</dt><dd>× ${f1(v.m[S.g[k]])}</dd>`).join('')}<dt>Duração do esforço</dt><dd>× ${f1(r.de)}</dd></dl>${meter(r.score/10*100, c[2])}`;
  return result(f1(r.score), ' índice de esforço', c, rows, 'Análise ergonômica (AEP/AET)', avisos(avisosMg(S.g)));
}
function formTlx(){ const e = S.t; return `<div class="tf">${tarefa()}${FK.map(k => `<label class="fld full" for="t-${k}">${FAC[k]} <output id="o-${k}">${e.mag[k]*5}</output><input type="range" id="t-${k}" min="0" max="20" value="${e.mag[k]}" aria-valuetext="${e.mag[k]*5} de 100"><span class="anc" aria-hidden="true"><span>${ANC[k][0]}</span><span>${ANC[k][1]}</span></span></label>`).join('')}</div>
  <p class="small mute" style="margin:14px 0 8px">Em cada par, toque no fator que mais pesou na tarefa:</p>
  <div class="pairs">${PAIRS.map((p,i) => `<div class="pair" role="group" aria-label="Par ${i+1}">${p.map(k => `<button type="button" data-pi="${i}" data-pk="${k}" aria-pressed="${(e.cmp[i]||p[0])===k}">${FAC[k]}</button>`).join('')}</div>`).join('')}</div>`; }
function resTlx(){
  const r = tlx(S.t), c = clsTlx(r.score);
  const rows = `<dl class="mult">${FK.map(k => `<dt>${FAC[k]}</dt><dd>${S.t.mag[k]*5} × peso ${r.w[k]}</dd>`).join('')}</dl>${meter(r.score, c[2])}`;
  return result(f1(r.score), ' de 100', c, rows, 'Consultoria');
}

/* ---------- Memorial de cálculo: arquivo HTML autocontido para guardar, imprimir ou salvar em PDF ---------- */
const REF = {
  niosh:['Waters TR, Putz-Anderson V, Garg A, Fine LJ. Revised NIOSH equation for the design and evaluation of manual lifting tasks. Ergonomics, 1993; 36(7): 749-776.','Waters TR, Putz-Anderson V, Garg A. Applications manual for the revised NIOSH lifting equation. DHHS (NIOSH) Publication 94-110, 1994.','ISO 11228-1: Ergonomics, manual handling, part 1: lifting, lowering and carrying (constantes de carga por perfil).','EN 1005-2: Safety of machinery, human physical performance, part 2 (fator de levantamento em dupla).'],
  rula:['McAtamney L, Corlett EN. RULA: a survey method for the investigation of work-related upper limb disorders. Applied Ergonomics, 1993; 24(2): 91-99. doi: 10.1016/0003-6870(93)90080-s'],
  reba:['Hignett S, McAtamney L. Rapid entire body assessment (REBA). Applied Ergonomics, 2000; 31(2): 201-205. doi: 10.1016/s0003-6870(99)00039-3'],
  mg:['Moore JS, Garg A. The Strain Index: a proposed method to analyze jobs for risk of distal upper extremity disorders. American Industrial Hygiene Association Journal, 1995; 56(5): 443-458.'],
  tlx:['Hart SG, Staveland LE. Development of NASA-TLX (Task Load Index): results of empirical and theoretical research. In: Hancock PA, Meshkati N (orgs.). Human Mental Workload. Amsterdam: North-Holland, 1988, p. 139-183.']
};
const NOME = {rula:'RULA (avaliação rápida dos membros superiores)', reba:'REBA (avaliação rápida do corpo inteiro)', niosh:'Equação de levantamento NIOSH revisada', mg:'Strain Index de Moore e Garg', tlx:'NASA-TLX (índice de carga de tarefa)'};
const DURL = {ate1h:'Até 1 hora', entre1e2h:'1 a 2 horas', entre2e8h:'2 a 8 horas'};
const PEGA = {boa:'Boa', suficiente:'Suficiente', fraca:'Fraca'};
const nb = (n, d = 1) => Number(n).toLocaleString('pt-BR', {maximumFractionDigits:d});
function dadosMemo(tool){
  if (tool === 'niosh') {
    const e = S.n, r = niosh(e), c = clsNiosh(r.li), alto = e.v >= 75 ? 'V ≥ 75 cm' : 'V < 75 cm';
    return {c, av: avisosNiosh(e, r),
      ent: [['Peso levantado (P)', nb(e.p)+' kg'],['Perfil do trabalhador', LC[e.perfil][0]],['Distância horizontal (H)', nb(e.h)+' cm'],['Altura inicial das mãos (V)', nb(e.v)+' cm'],['Deslocamento vertical (D)', nb(e.d)+' cm'],['Ângulo de assimetria (A)', nb(e.a)+' graus'],['Frequência (F)', nb(e.f)+' por minuto'],['Duração da tarefa', DURL[e.dur]],['Qualidade da pega', PEGA[e.c]],['Levantamento em dupla', e.dois ? 'Sim' : 'Não']],
      calc: [['Constante de carga (LC)', LC[e.perfil][0], LC[e.perfil][1]+' kg'],
        ['Multiplicador horizontal (HM)', e.h <= 25 ? 'H ≤ 25 cm' : e.h > 63 ? 'H > 63 cm' : `25 / H = 25 / ${nb(e.h)}`, f3(r.HM)],
        ['Multiplicador vertical (VM)', e.v > 175 ? 'V > 175 cm' : `1 − 0,003 × |V − 75| = 1 − 0,003 × |${nb(e.v)} − 75|`, f3(r.VM)],
        ['Multiplicador de deslocamento (DM)', e.d > 175 ? 'D > 175 cm' : `0,82 + 4,5 / D = 0,82 + 4,5 / ${nb(Math.max(e.d,25))}`, f3(r.DM)],
        ['Multiplicador de assimetria (AM)', e.a > 135 ? 'A > 135 graus' : `1 − 0,0032 × A = 1 − 0,0032 × ${nb(e.a)}`, f3(r.AM)],
        ['Multiplicador de frequência (FM)', `Tabela de frequência: ${nb(e.f)}/min, ${DURL[e.dur].toLowerCase()}, ${alto}`, f3(r.FM)],
        ['Multiplicador de pega (CM)', `Tabela de pega: ${PEGA[e.c].toLowerCase()}, ${alto}`, f3(r.CM)],
        ['Levantamento em dupla (PM)', e.dois ? 'EN 1005-2' : 'Não se aplica', f3(r.PM)],
        ['Limite de peso recomendado (LPR)', 'LC × HM × VM × DM × AM × FM × CM × PM', f1(r.rwl)+' kg'],
        ['Índice de levantamento (IL)', 'P / LPR = '+nb(e.p)+' / '+f1(r.rwl), isFinite(r.li) ? f1(r.li) : 'indefinido (LPR igual a zero)']],
      res: isFinite(r.li) ? 'IL = '+f1(r.li) : 'IL indefinido',
      faixas: 'IL ≤ 1: risco baixo; 1 a 2: moderado; 2 a 3: alto; acima de 3: muito alto.',
      notas: ['Frequência entre duas linhas da tabela: usa a linha de frequência imediatamente superior, que é a mais conservadora.','A equação supõe levantamento com as duas mãos, movimento suave, espaço livre para a postura e piso com bom atrito. Fora dessas condições o resultado não se aplica.']};
  }
  if (tool === 'rula' || tool === 'reba') {
    const isR = tool === 'rula', e = isR ? S.r : S.b, r = isR ? rula(e) : reba(e), c = isR ? clsRula(r.score) : clsReba(r.score);
    const lido = id => { const el = document.getElementById(id); if (!el) return null; return el.type === 'checkbox' ? (el.checked ? 'Sim' : 'Não') : el.options[el.selectedIndex].text; };
    const tf = document.getElementById('tool-form'), ent = [];
    tf.querySelectorAll('select, input[type=checkbox]').forEach(el => { if (!el.id.startsWith(isR ? 'r-' : 'b-')) return; const lab = el.type === 'checkbox' ? el.parentElement.textContent.trim() : el.parentElement.firstChild.textContent.trim(); ent.push([lab, lido(el.id)]); });
    const calc = isR ? [['Braço','faixa + ajustes',String(r.braco)],['Antebraço','faixa + ajuste',String(r.ante)],['Punho','faixa + desvio',String(r.punho)],['Giro do punho','',String(r.giro)],['Tabela A','braço × antebraço × punho × giro',String(r.tA)],['Escore C','Tabela A + uso muscular + força',String(r.C)],['Pescoço','faixa + ajustes',String(r.pesc)],['Tronco','faixa + ajustes',String(r.tronco)],['Pernas','',String(r.pernas)],['Tabela B','pescoço × tronco × pernas',String(r.tB)],['Escore D','Tabela B + uso muscular + força',String(r.D)],['Escore final','Tabela C (escore C × escore D)',String(r.score)]]
      : [['Tronco','faixa + ajuste',String(r.tronco)],['Pescoço','faixa + ajuste',String(r.pesc)],['Pernas','apoio + joelhos',String(r.pernas)],['Tabela A','tronco × pescoço × pernas',String(r.tA)],['Escore A','Tabela A + carga + golpes',String(r.A)],['Braço','faixa + ajustes',String(r.braco)],['Antebraço','',String(r.ante)],['Punho','faixa + ajuste',String(r.punho)],['Tabela B','braço × antebraço × punho',String(r.tB)],['Escore B','Tabela B + pega',String(r.B)],['Tabela C','escore A × escore B',String(r.tC)],['Atividade','parado, repetitivo, instável',String(r.ativ)],['Escore REBA','Tabela C + atividade',String(r.score)]];
    return {c, av: [], ent, calc, res: (isR ? 'RULA = ' : 'REBA = ') + r.score,
      faixas: isR ? '1 e 2: nível de ação 1; 3 e 4: nível 2; 5 e 6: nível 3; 7: nível 4.' : '1: desprezível; 2 e 3: baixo; 4 a 7: médio; 8 a 10: alto; 11 a 15: muito alto.',
      notas: [isR ? 'Avalia uma postura por vez; repita para o outro lado do corpo e para outras posturas importantes do ciclo.' : 'Avalia uma postura por vez; repita para outras posturas importantes da tarefa.', 'Os ângulos foram enquadrados nas faixas do método por quem usou a ferramenta, sem medição verificada.']};
  }
  if (tool === 'mg') {
    const e = S.g, r = mg(e), c = clsMg(r.score);
    return {c, av: avisosMg(e),
      ent: [...Object.entries(MG).map(([k,v]) => [v.l, v.o[e[k]]]), ['Tempo total do ciclo', nb(e.ciclo)+' s'], ['Tempo de esforço no ciclo', nb(e.esf)+' s']],
      calc: [['Intensidade do esforço (IE)', MG.ie.o[e.ie], f1(MG.ie.m[e.ie])],
        ['Duração do esforço (DE)', `${nb(e.esf)} / ${nb(e.ciclo)} s = ${f1(r.pct)}% (${r.deL})`, f1(r.de)],
        ['Frequência do esforço (FE)', MG.ffe.o[e.ffe], f1(MG.ffe.m[e.ffe])],
        ['Postura da mão e do punho (PMP)', MG.fpmp.o[e.fpmp], f1(MG.fpmp.m[e.fpmp])],
        ['Ritmo de trabalho (RT)', MG.frt.o[e.frt], f1(MG.frt.m[e.frt])],
        ['Duração da tarefa no dia (DT)', MG.fdt.o[e.fdt], f1(MG.fdt.m[e.fdt])],
        ['Índice de esforço (SI)', 'IE × DE × FE × PMP × RT × DT', f1(r.score)]],
      res: 'SI = '+f1(r.score),
      faixas: 'SI ≤ 3: seguro; 3 a 5: risco incerto; 5 a 7: algum risco; acima de 7: perigoso.',
      notas: ['O método avalia o risco de distúrbios nos membros superiores distais (mão, punho, antebraço e cotovelo).']};
  }
  const e = S.t, r = tlx(e), c = clsTlx(r.score);
  return {c, av: [],
    ent: [...FK.map(k => [FAC[k]+' (nota)', (e.mag[k]*5)+' de 100']), ...PAIRS.map((p,i) => [`Par ${i+1}: ${FAC[p[0]]} ou ${FAC[p[1]]}`, FAC[e.cmp[i] || p[0]]])],
    calc: [...FK.map(k => [FAC[k], `nota ${e.mag[k]*5} × peso ${r.w[k]}`, nb(e.mag[k]*5*r.w[k], 0)]), ['Carga ponderada', 'soma (nota × peso) / 15', f1(r.score)]],
    res: f1(r.score)+' de 100',
    faixas: 'Até 33: carga baixa; 34 a 66: média; acima de 66: alta (faixas de leitura usadas por esta ferramenta).',
    notas: ['Os pesos vêm das 15 comparações entre pares: cada fator recebe um ponto por vez que foi escolhido. Em Performance, 0 é desempenho perfeito e 100 é fracasso.']};
}
function memorial(tool){
  const m = dadosMemo(tool), agora = new Date();
  const quando = agora.toLocaleDateString('pt-BR') + ' às ' + agora.toLocaleTimeString('pt-BR', {hour:'2-digit', minute:'2-digit'});
  const tab = (cab, linhas) => `<table><thead><tr>${cab.map(x => `<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${linhas.map(l => `<tr>${l.map(x => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const lista = l => `<ul>${l.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
  const html = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Memorial de cálculo: ${esc(NOME[tool])}</title>
<style>body{font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#0b1f3a;max-width:820px;margin:32px auto;padding:0 20px}h1{font-size:24px;margin:0 0 4px}h2{font-size:17px;margin:26px 0 8px;border-bottom:2px solid #009444;padding-bottom:4px}table{width:100%;border-collapse:collapse;font-size:14px}th,td{text-align:left;border-bottom:1px solid #dfe5ec;padding:6px 8px;vertical-align:top}th{background:#eaf8f0}td:last-child{white-space:nowrap}.meta{color:#4b5a70;font-size:14px}.res{border:2px solid #0b1f3a;border-radius:10px;padding:14px 18px;margin-top:10px}.res b{font-size:26px}.av{background:#fff6dd;border-left:4px solid #b07800;padding:8px 14px}.small{font-size:13px;color:#4b5a70}@media print{body{margin:0}h2{break-after:avoid}table,.res{break-inside:avoid}}</style></head><body>
<h1>Memorial de cálculo</h1><p class="meta">${esc(NOME[tool])} · gerado em ${esc(quando)} pelas ferramentas gratuitas do Portal Fatorial</p>
<p><strong>Tarefa ou posto avaliado:</strong> ${esc((S.tarefa||'').trim() || 'não informado')}</p>
<h2>Dados informados</h2>${tab(['Item','Valor'], m.ent)}
<h2>Cálculo</h2>${tab(['Termo','Como foi obtido','Valor'], m.calc)}
<h2>Resultado</h2><div class="res"><b>${esc(m.res)}</b> · <strong>${esc(m.c[0])}</strong><p style="margin:6px 0 0">${esc(m.c[1])}</p><p class="small" style="margin:6px 0 0">Faixas de leitura: ${esc(m.faixas)}</p></div>
${m.av.length ? `<h2>Avisos sobre os dados</h2><div class="av">${lista(m.av)}</div>` : ''}
<h2>Observações do método</h2>${lista(m.notas)}
<h2>Referências</h2>${lista(REF[tool])}
<h2>Limitações</h2><p>Resultado de triagem calculado a partir dos dados informados por quem usou a ferramenta, sem verificação em campo. Não substitui a análise ergonômica do trabalho (AEP ou AET) feita por profissional habilitado, que deve observar o trabalho real, confirmar as medidas e interpretar o resultado no contexto da atividade.</p>
</body></html>`;
  const txt = [ 'Memorial de cálculo: ' + NOME[tool], 'Gerado em ' + quando, 'Tarefa ou posto: ' + ((S.tarefa||'').trim() || 'não informado'), '', 'DADOS INFORMADOS', ...m.ent.map(l => l.join(': ')), '', 'CÁLCULO', ...m.calc.map(l => `${l[0]}: ${l[1]} = ${l[2]}`), '', 'RESULTADO: ' + m.res + ' (' + m.c[0] + ')', m.c[1], 'Faixas: ' + m.faixas, ...(m.av.length ? ['', 'AVISOS', ...m.av] : []), '', 'REFERÊNCIAS', ...REF[tool], '', 'Resultado de triagem. Não substitui a AEP ou a AET feita por profissional habilitado.' ].join('\n');
  const dia = agora.getFullYear() + '-' + String(agora.getMonth()+1).padStart(2,'0') + '-' + String(agora.getDate()).padStart(2,'0');
  return { nome: `memorial-${({mg:'moore-garg', tlx:'nasa-tlx'})[tool] || tool}-${dia}.html`, html, txt };
}
async function baixarMemo(){
  const st = $('memo-st'), b = $('tool-memo'), m = memorial(S.tab);
  const msg = t => { if (st) st.textContent = t; };
  if (b) b.disabled = true;
  try {
    await window.F.baixar(m.nome, new Blob([m.html], {type:'text/html'}));
    msg('Memorial salvo. Abra o arquivo no navegador para imprimir ou salvar em PDF.');
  } catch (err) {
    if (/declin|cancel/i.test(String(err?.code || err?.message))) msg('Download cancelado.');
    else { try { await navigator.clipboard.writeText(m.txt); msg('Não deu para baixar aqui; o memorial foi copiado como texto. Cole num documento.'); } catch (e2) { msg('Este navegador bloqueou o download e a cópia.'); } }
  }
  if (b) b.disabled = false;
}

const T = {niosh:[formNiosh,resNiosh], rula:[formRula,resRula], reba:[formReba,resReba], mg:[formMg,resMg], tlx:[formTlx,resTlx]};
function render(){
  document.querySelectorAll('#tool-tabs [data-tool]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tool === S.tab));
  $('tool-form').innerHTML = T[S.tab][0]();
  $('tool-res').innerHTML = T[S.tab][1]();
}
const upd = () => { $('tool-res').innerHTML = T[S.tab][1](); save(); };
const v = el => el.type === 'checkbox' ? el.checked : (el.type === 'number' || el.type === 'range') ? (parseFloat(el.value) || 0) : el.value;

$('tool-tabs').addEventListener('click', e => { const b = e.target.closest('[data-tool]'); if (!b) return; S.tab = b.dataset.tool; render(); save(); });
$('tool-form').addEventListener('input', e => {
  const id = e.target.id; if (!id) return;
  const [g, k] = id.split('-');
  if (g === 'x') { S.tarefa = e.target.value; save(); return; }
  if (g === 'r' || g === 'b') S[g][k] = e.target.type === 'checkbox' ? e.target.checked : +e.target.value;
  else if (g === 'n') S.n[k] = v(e.target);
  else if (g === 'g') S.g[k] = (k === 'ciclo' || k === 'esf') ? v(e.target) : +e.target.value;
  else if (g === 't') { S.t.mag[k] = v(e.target); const o = $('o-'+k); if (o) o.textContent = S.t.mag[k]*5; e.target.setAttribute('aria-valuetext', S.t.mag[k]*5 + ' de 100'); }
  upd();
});
$('tool-res').addEventListener('click', e => { if (e.target.closest('#tool-memo')) baixarMemo(); });
$('tool-form').addEventListener('click', e => {
  const b = e.target.closest('[data-pi]'); if (!b) return;
  S.t.cmp[+b.dataset.pi] = b.dataset.pk;
  b.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b));
  upd();
});
$('tool-reset').addEventListener('click', () => { S = {...JSON.parse(JSON.stringify(DEF)), tab:S.tab}; render(); save(); });
render();
window.F.calc = { niosh, mg, tlx, rula, reba, PAIRS, memorial, avisosNiosh, avisosMg, tabelas: {RULA_A, RULA_B, RULA_C, REBA_A, REBA_B, REBA_C} };
}
