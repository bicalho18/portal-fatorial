/* Jogos de fatores humanos para SIPAT e DDS: DDS por área, teste do cérebro, desafio relâmpago, cartão e placar */
{
const $ = id => document.getElementById(id);
const esc = window.F.esc;
const KEY = 'fatorial-jogos';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch(e){ return {}; } };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch(e){} };
const S = Object.assign({tab:'dds', area:'manut', times:[{n:'Equipe Azul',p:0},{n:'Equipe Verde',p:0},{n:'Equipe Laranja',p:0}], team:0}, load());

/* ---------- Conteúdo: DDS de fatores humanos por área ---------- */
const AREAS = {
  manut:{n:'Manutenção', f:'Interrupção e pressa', cena:'Troca de rolamento no fim do turno. No meio do aperto dos parafusos, chamam você no rádio. Você resolve o chamado e volta para terminar.',
    perg:['Quando uma interrupção já fez você pular um passo?','Como você marca onde parou antes de sair da tarefa?','Quem confere o equipamento antes de liberar, e como?'],
    quiz:[
      ['Em qual etapa da manutenção os erros de esquecimento são mais comuns?',['Desmontagem','Remontagem','Diagnóstico'],1,'Na remontagem há mais passos para lembrar e nada "sobra" para avisar o que ficou faltando: uma arruela, um aperto, uma proteção.'],
      ['Você foi interrompido no meio da tarefa. Ao voltar, o mais seguro é:',['Continuar de onde lembra','Reconferir a partir do último passo que tem certeza','Pedir para outra pessoa terminar'],1,'A memória falha justamente na volta da interrupção. Reconfira o último passo confirmado antes de seguir.'],
      ['O bloqueio de energias perigosas pode ser dispensado quando:',['A intervenção é rápida','Nunca, se existe energia perigosa','O operador está ao lado'],1,'Tempo curto não muda a energia acumulada. Intervenção rápida é onde o bloqueio mais faz falta.']],
    fecha:'A interrupção é o momento mais perigoso da manutenção. Marque onde parou e reconfira o último passo antes de seguir.'},
  oper:{n:'Operação e produção', f:'Rotina e piloto automático', cena:'Você faz a mesma partida de máquina há três anos. Hoje o material veio diferente e o barulho mudou, mas a meta do turno é a mesma.',
    perg:['O que costuma mudar na sua tarefa sem ninguém avisar?','Que sinal mostra que "hoje não está igual"?','Qual atalho virou costume na área porque "sempre deu certo"?'],
    quiz:[
      ['Os deslizes (fazer a coisa certa do jeito errado) aparecem mais em:',['Tarefas novas','Tarefas muito conhecidas','Tarefas raras'],1,'Na tarefa conhecida, o piloto automático assume. Ele é rápido, mas não percebe o que mudou.'],
      ['Algo parece diferente na máquina. A melhor atitude é:',['Seguir e ver depois','Parar e perguntar o que mudou','Acelerar para terminar logo'],1,'Mudança é o gatilho para sair do automático. Cinco segundos de checagem custam menos que a falha.'],
      ['Quando um desvio "sempre dá certo" e vira regra informal, chamamos de:',['Normalização do desvio','Ato inseguro','Fadiga'],0,'O desvio vai sendo aceito porque nada aconteceu, até o dia em que acontece. É um problema do sistema, não só da pessoa.']],
    fecha:'O automático ajuda na rotina e engana na mudança. Antes de começar, pergunte: o que mudou?'},
  log:{n:'Logística e armazém', f:'Movimentação de cargas e ritmo', cena:'Fim de mês, fila de caminhão no pátio e pedidos acumulados. As caixas mais pesadas estão no nível do chão.',
    perg:['Onde o leiaute obriga a pegar carga baixa ou longe do corpo?','O que acontece com a postura quando o ritmo aperta?','Quais meios auxiliares existem e por que às vezes não são usados?'],
    quiz:[
      ['O que mais reduz o esforço na coluna ao levantar uma caixa?',['Prender a respiração','Manter a carga perto do corpo','Levantar rápido'],1,'Quanto mais longe do corpo, maior o momento na lombar. Na equação do NIOSH, a distância horizontal é um dos fatores que mais derruba o limite.'],
      ['Para mudar de direção carregando peso, o certo é:',['Girar o tronco','Mover os pés','Arremessar a carga'],1,'Torção do tronco com carga soma compressão e cisalhamento na coluna. Gire com os pés.'],
      ['Na versão ISO 11228-1 da equação do NIOSH, a carga de referência para homem adulto de 18 a 45 anos é:',['25 kg','40 kg','60 kg'],0,'É o ponto de partida em condições ideais. Distância, altura, torção, pega e frequência reduzem esse valor. Teste na ferramenta NIOSH desta página.']],
    fecha:'Não é proibir carregar peso, é planejar o esforço: carga perto, pés firmes, girar com os pés, dividir ou pedir ajuda.'},
  frota:{n:'Condução de veículos', f:'Fadiga e sono', cena:'Você dobrou o turno para cobrir um colega e agora tem mais 80 km de estrada. O rádio está alto e a janela aberta.',
    perg:['Quais sinais seu corpo dá antes de a sonolência chegar?','O que a escala ou a rota faz com o seu sono?','Quem você avisa quando não está em condição de dirigir?'],
    quiz:[
      ['Ficar acordado de 17 a 19 horas prejudica o desempenho de forma comparável a:',['Nenhum efeito relevante','Cerca de 0,05% de álcool no sangue','Apenas um leve bocejo'],1,'Estudos de privação de sono mostram queda de desempenho comparável a dirigir após beber.'],
      ['A medida mais eficaz contra a sonolência ao volante é:',['Abrir a janela','Café e som alto','Parar em local seguro e cochilar de 15 a 20 minutos'],2,'Janela e música disfarçam por pouco tempo. Só o sono resolve a falta de sono.'],
      ['O microssono:',['Pode durar poucos segundos sem a pessoa perceber','Sempre dura mais de um minuto','Só acontece de madrugada'],0,'A 80 km/h, 4 segundos de microssono são quase 90 metros sem controle.']],
    fecha:'Atenção depende do corpo. Estar apto (dormido, alimentado, hidratado) faz parte da segurança, não é escolha pessoal.'},
  escr:{n:'Escritório e TI', f:'Carga mental e postura sentada', cena:'Três telas abertas, chat piscando, reunião em 10 minutos e um relatório para entregar. Você está na mesma posição desde o almoço.',
    perg:['Quantas vezes por hora você é interrompido?','Quando foi a última vez que levantou da cadeira?','Que combinado da equipe reduziria as interrupções?'],
    quiz:[
      ['A borda superior da tela deve ficar:',['Acima da linha dos olhos','Na altura dos olhos ou um pouco abaixo','Bem baixa, sobre a mesa'],1,'Assim o olhar desce levemente e o pescoço fica neutro. Quem usa lente multifocal costuma precisar da tela mais baixa.'],
      ['Notificações a todo momento:',['Aumentam o tempo para retomar a tarefa e os erros','Não fazem diferença','Melhoram o foco'],0,'Cada troca de tarefa custa tempo de retomada. Blocos de foco e horários para responder ajudam.'],
      ['A melhor estratégia para quem trabalha sentado é:',['Ficar perfeitamente ereto o dia todo','Variar a postura e levantar com frequência','Depender só de uma cadeira cara'],1,'A melhor postura é a próxima. Movimento e pausas valem mais que uma posição "perfeita" parada.']],
    fecha:'Carga mental também é risco: organize o trabalho, combine regras de interrupção e mexa o corpo.'},
  saude:{n:'Saúde e hospital', f:'Comunicação e passagem de plantão', cena:'Troca de plantão às 19h, leitos cheios, e a passagem de caso acontece no corredor, com o telefone tocando.',
    perg:['Que informação já se perdeu numa passagem de plantão?','A passagem tem roteiro ou depende de quem passa?','Como confirmar que a ordem verbal foi entendida?'],
    quiz:[
      ['Uma ferramenta estruturada para passar um caso é o:',['SBAR','PDCA','5S'],0,'Situação, Breve histórico, Avaliação e Recomendação: a mesma ordem para todos, nada fica de fora.'],
      ['Repetir em voz alta a ordem verbal recebida (readback) serve para:',['Cumprir burocracia','Confirmar que a mensagem foi entendida corretamente','Ganhar tempo'],1,'Quem recebe repete, quem passou confirma. Pega o erro antes de virar evento.'],
      ['Mobilizar pacientes sem equipamento nem ajuda, todos os dias, é:',['Problema só de técnica individual','Risco ergonômico da organização, que pede equipamento e equipe','Inevitável na profissão'],1,'Técnica ajuda, mas o controle principal é organizacional: equipamento de transferência, dimensionamento e apoio.']],
    fecha:'Comunicação é barreira de segurança. Roteiro fixo, ambiente calmo e confirmação em voz alta.'}
};

/* ---------- Teste do cérebro (Stroop) ---------- */
const CORES = [['VERMELHO','#d62828'],['AZUL','#1d4ed8'],['VERDE','#0f9d58'],['AMARELO','#e0a800']];
let stroop = null;
function gerarStroop(){
  const ink = [], word = []; let last = -1;
  for (let i = 0; i < 20; i++){
    let c; do { c = Math.floor(Math.random()*4); } while (c === last); last = c; ink.push(c);
    let w; do { w = Math.floor(Math.random()*4); } while (w === c); word.push(w);
  }
  return {ink, word, r:[null,null], run:null, t0:0, tick:null};
}

/* ---------- Desafio relâmpago ---------- */
const DESAFIO = ['Leia todos os itens antes de começar.','Escreva seu primeiro nome.','Escreva o nome da sua área.','Circule os números pares: 3, 8, 15, 22, 7, 10, 31.','Quanto é 18 + 27?','Desenhe um capacete no papel.','Levante o braço e diga em voz alta: "Estou no controle!"','Bata palmas 3 vezes.','Diga o nome de 3 EPIs que você usa no trabalho.','Escreva o nome de quem está ao seu lado.','Agora que você leu tudo, faça apenas os itens 2 e 3, vire a folha e diga: "PLANEJEI!"'];
let rel = {left:45, on:false, timer:null, done:false, marks:[]};

/* ---------- Render ---------- */
const TABS = [['dds','DDS por área'],['stroop','Teste do cérebro'],['rel','Desafio relâmpago'],['cartao','Cartão de bolso'],['placar','Placar da equipe']];
function tabs(){
  $('jg-tabs').innerHTML = TABS.map(([k,l]) => `<button type="button" data-jg="${k}" aria-pressed="${S.tab===k}">${l}</button>`).join('');
}
function teamSel(){
  return `<label class="jg-team">Pontos para<select id="jg-team">${S.times.map((t,i)=>`<option value="${i}"${i==S.team?' selected':''}>${esc(t.n)}</option>`).join('')}</select></label>`;
}
function rDDS(){
  const a = AREAS[S.area];
  return `<div class="jg-areas" role="group" aria-label="Área">${Object.entries(AREAS).map(([k,v])=>`<button type="button" class="chip" data-area="${k}" aria-pressed="${k===S.area}">${v.n}</button>`).join('')}</div>
  <article class="jg-card print-me">
    <header class="jg-ch"><div><span class="k">DDS de fatores humanos · 5 minutos</span><h3>${a.n}</h3><p class="jg-f">Fator em foco: <b>${a.f}</b></p></div><div class="jg-act">${teamSel()}<button class="btn ghost sm" type="button" data-print>Imprimir</button></div></header>
    <div class="jg-grid">
      <div><h4>1 · A cena</h4><p class="jg-cena">${a.cena}</p><h4>2 · Pergunte ao grupo</h4><ol class="jg-perg">${a.perg.map(p=>`<li>${p}</li>`).join('')}</ol></div>
      <div><h4>3 · Quiz relâmpago</h4>${a.quiz.map((q,i)=>`<div class="jg-q" data-q="${i}"><p><b>${i+1}.</b> ${q[0]}</p><div class="jg-op">${q[1].map((o,j)=>`<button type="button" data-op="${j}">${o}</button>`).join('')}</div><p class="jg-ex" hidden></p></div>`).join('')}</div>
    </div>
    <div class="jg-fecha"><span>4 · Para fechar</span><p>${a.fecha}</p></div>
  </article>`;
}
function fmtT(ms){ return ms == null ? '--' : (ms/1000).toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1}) + ' s'; }
function rStroop(){
  if (!stroop) stroop = gerarStroop();
  const s = stroop, live = s.run != null;
  const cell = (i,r) => r === 0 ? `<span class="sw" style="background:${CORES[s.ink[i]][1]}"></span>` : `<span class="wd" style="color:${CORES[s.ink[i]][1]}">${CORES[s.word[i]][0]}</span>`;
  const show = live ? s.run : (s.r[1] != null ? 1 : s.r[0] != null ? 1 : 0);
  const done = s.r[0] != null && s.r[1] != null;
  return `<div class="jg-split">
    <div class="jg-card">
      <header class="jg-ch"><div><span class="k">Atenção e automatismo · 1 min 30</span><h3>Rodada ${show+1}: ${show===0?'diga a cor de cada retângulo':'diga a cor da TINTA, não a palavra'}</h3></div><div class="jg-act"><button class="btn ghost sm" type="button" data-fs>Tela cheia</button></div></header>
      <div class="jg-stroop ${live||done?'on':''}" aria-live="off">${s.ink.map((_,i)=>cell(i,show)).join('')}</div>
      <div class="jg-ctrl"><button class="btn" type="button" id="st-go">${live?'Parar cronômetro':(s.r[0]==null?'Começar rodada 1':s.r[1]==null?'Começar rodada 2':'Jogar de novo')}</button><span class="jg-clock" id="st-clock">${live?'0,0 s':''}</span></div>
    </div>
    <div class="jg-side">
      <div class="jg-times"><div><span>Rodada 1</span><b>${fmtT(s.r[0])}</b></div><div><span>Rodada 2</span><b>${fmtT(s.r[1])}</b></div></div>
      ${done?`<p class="jg-big">${s.r[1]>s.r[0]?'+'+fmtT(s.r[1]-s.r[0])+' na rodada 2':'Você foi mais rápido na rodada 2: raro!'}</p>`:''}
      <div class="jg-fecha"><span>Fala para fechar</span><p>Seu cérebro leu a palavra sem você pedir: isso é o piloto automático. Na rotina ele ajuda. Quando a situação muda, ele leva você para o jeito de sempre. Perceber a mudança exige atenção, e atenção cansa: falha primeiro com sono, fome, calor ou pressa.</p></div>
      <p class="small mute">Antes de começar, pergunte com discrição se a pessoa tem dificuldade para distinguir cores. Se tiver, siga direto para o desafio relâmpago.</p>
    </div></div>`;
}
function rRel(){
  const fim = rel.done;
  return `<div class="jg-split">
    <div class="jg-card">
      <header class="jg-ch"><div><span class="k">Planejamento e pressão do tempo · 2 min</span><h3>Desafio relâmpago: ganha quem terminar primeiro!</h3></div><div class="jg-act"><span class="jg-cd ${rel.left<=15&&rel.on?'hot':''}" id="rel-cd">${rel.left}s</span><button class="btn ghost sm" type="button" data-fs>Tela cheia</button></div></header>
      <ol class="jg-rel ${rel.on||fim?'':'blur'}">${DESAFIO.map((t,i)=>`<li><button type="button" data-mk="${i}" aria-pressed="${!!rel.marks[i]}">${t}</button></li>`).join('')}</ol>
      ${!rel.on&&!fim?'<p class="jg-cover">Itens escondidos até começar. Crie pressão: "Vocês têm 45 segundos. Valendo!"</p>':''}
      <div class="jg-ctrl"><button class="btn" type="button" id="rel-go">${rel.on?'Revelar agora':fim?'Jogar de novo':'Valendo! 45 segundos'}</button></div>
    </div>
    <div class="jg-side">${fim?`
      <div class="jg-fecha hot"><span>A pegadinha</span><p>O item 1 mandava ler tudo. O último dizia para fazer só os itens 2 e 3. Quem leu terminou em 10 segundos.</p></div>
      <h4>Três perguntas rápidas</h4><ol class="jg-perg"><li>O que fez você começar sem ler?</li><li>Quem colocou o relógio fui eu. No trabalho, quem coloca o relógio?</li><li>Onde alguém começa sem ler o procedimento ou a análise de risco porque "já sabe"?</li></ol>
      <div class="jg-fecha"><span>Fala para fechar</span><p>Ler antes não atrasou ninguém: quem planejou terminou primeiro. O relógio e a competição também empurraram. Você nem sempre controla a pressão, mas controla os 5 segundos antes de começar.</p></div>
      ${teamSel()}<div class="jg-ctrl"><button class="btn sm" type="button" data-pt="3">+3 para quem disse PLANEJEI</button></div>
      <p class="small mute">Peça segredo: "Não conte para quem está na fila. Agora você é cúmplice."</p>`
      :`<h4>Como conduzir</h4><ol class="jg-perg"><li>Grupos de 3 a 8 pessoas, em pé, de frente para a tela.</li><li>Clique em "Valendo!" e conte o tempo em voz alta.</li><li>Quem faz um item pode tocar nele para marcar.</li><li>No fim, a tela mostra a pegadinha e as perguntas para o debate.</li></ol>`}
    </div></div>`;
}
function rCartao(){
  return `<article class="jg-card jg-pocket print-me">
    <header class="jg-ch"><div><span class="k">Cartão de bolso · entregue no fim da dinâmica</span><h3>Desligue o piloto automático</h3></div><div class="jg-act"><button class="btn ghost sm" type="button" data-print>Imprimir</button></div></header>
    <div class="jg-grid">
      <div><h4>Antes de começar: 5 segundos</h4><ul><li>O que mudou desde a última vez?</li><li>Qual é o pior que pode acontecer aqui?</li><li>Estou apto agora: sono, fome, calor, cabeça?</li><li>Tenho o que preciso ou vou improvisar?</li></ul></div>
      <div><h4>Peso que não dá para evitar? Planeje o esforço</h4><ul><li>Olhe o caminho e onde vai apoiar antes de pegar.</li><li>Pés firmes e carga perto do corpo.</li><li>Gire com os pés, não com o tronco.</li><li>Divida, peça ajuda ou use o meio auxiliar.</li></ul></div>
    </div>
    <div class="jg-steps"><b>Pausa de 1 minuto com a bolinha</b><div><p><i>1</i><span><b>Pé:</b> role a bolinha sob a sola, apoiado, 30 s de cada lado.</span></p><p><i>2</i><span><b>Antebraço:</b> sobre a mesa, do punho ao cotovelo, 30 s.</span></p><p><i>3</i><span><b>Costas:</b> bolinha entre o ombro e a parede, movimente devagar.</span></p></div><small>Pressão leve, sem dor. Não use sobre lesão, inchaço ou varizes. Dor que persiste: procure o serviço de saúde.</small></div>
    <div class="jg-fecha"><span>Três mensagens para repetir o dia todo</span><p>1. O automático ajuda na rotina e engana na mudança. 2. Planejar não atrasa: são 5 segundos. 3. Atenção depende do corpo: pausa e postura planejada fazem parte da segurança.</p></div>
  </article>`;
}
function rPlacar(){
  const max = Math.max(1, ...S.times.map(t=>t.p));
  const ord = S.times.map((t,i)=>[t,i]).sort((a,b)=>b[0].p-a[0].p);
  return `<div class="jg-card">
    <header class="jg-ch"><div><span class="k">Ranking por equipe · salvo neste navegador</span><h3>Placar da SIPAT</h3></div><div class="jg-act"><button class="btn ghost sm" type="button" data-fs>Tela cheia</button></div></header>
    <ol class="jg-board">${ord.map(([t,i],pos)=>`<li><span class="pos">${pos+1}º</span><input aria-label="Nome da equipe" value="${esc(t.n)}" data-tn="${i}"><span class="bar"><i style="width:${t.p/max*100}%"></i></span><b>${t.p}</b><span class="pm"><button type="button" class="btn ghost sm" data-add="${i}" data-v="-1" aria-label="Tirar 1 ponto">−1</button><button type="button" class="btn sm" data-add="${i}" data-v="1">+1</button><button type="button" class="btn sm" data-add="${i}" data-v="3">+3</button><button type="button" class="btn ghost sm" data-del="${i}" aria-label="Remover equipe">×</button></span></li>`).join('')}</ol>
    <div class="jg-ctrl"><button class="btn ghost sm" type="button" id="pl-new">Adicionar equipe</button><button class="btn ghost sm" type="button" id="pl-zero">Zerar pontos</button></div>
    <p class="small mute">Cada resposta certa no quiz do DDS soma 1 ponto para a equipe escolhida. O desafio relâmpago vale 3.</p>
  </div>`;
}
function render(){
  tabs();
  const R = {dds:rDDS, stroop:rStroop, rel:rRel, cartao:rCartao, placar:rPlacar};
  $('jg-body').innerHTML = R[S.tab]();
}
function toast(m, act){
  document.querySelector('.toast')?.remove();
  const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role','status');
  const sp = document.createElement('span'); sp.textContent = m; t.append(sp);
  if (act){ const b = document.createElement('button'); b.type = 'button'; b.textContent = act.l; b.onclick = () => { t.remove(); act.f(); }; t.append(b); }
  document.body.append(t); setTimeout(() => t.remove(), 4000);
}
function pts(n){
  const t = S.times[S.team]; if (!t) return;
  t.p = Math.max(0, t.p + n); save();
  toast(`${n>0?'+':''}${n} ponto${Math.abs(n)>1?'s':''} para ${t.n}`);
}

/* ---------- Eventos ---------- */
function init(){
  if (!$('jg-body')) return;
  render();
  $('jg-tabs').addEventListener('click', e => { const b = e.target.closest('[data-jg]'); if (!b) return; S.tab = b.dataset.jg; save(); render(); });
  const box = $('jg-body');
  box.addEventListener('change', e => {
    if (e.target.id === 'jg-team'){ S.team = +e.target.value; save(); }
    if (e.target.dataset.tn != null){ S.times[+e.target.dataset.tn].n = e.target.value.trim() || 'Equipe'; save(); }
  });
  box.addEventListener('click', e => {
    const t = e.target;
    const ar = t.closest('[data-area]'); if (ar){ S.area = ar.dataset.area; save(); render(); return; }
    const op = t.closest('[data-op]');
    if (op){
      const qd = op.closest('[data-q]'); if (qd.dataset.done) return;
      const q = AREAS[S.area].quiz[+qd.dataset.q], ok = +op.dataset.op === q[2];
      qd.dataset.done = 1;
      qd.querySelectorAll('[data-op]').forEach(b => { b.disabled = true; if (+b.dataset.op === q[2]) b.classList.add('right'); });
      if (!ok) op.classList.add('wrong');
      const ex = qd.querySelector('.jg-ex'); ex.hidden = false; ex.innerHTML = `<b>${ok?'Certo!':'Quase.'}</b> ${q[3]}`;
      if (ok) pts(1);
      return;
    }
    if (t.closest('[data-print]')){ document.body.classList.add('printing'); window.print(); setTimeout(()=>document.body.classList.remove('printing'), 300); return; }
    if (t.closest('[data-fs]')){ const g = $('jogos-app'); if (document.fullscreenElement) document.exitFullscreen(); else if (g.requestFullscreen) g.requestFullscreen().catch(()=>{}); return; }
    if (t.closest('[data-pt]')){ pts(+t.closest('[data-pt]').dataset.pt); t.closest('[data-pt]').disabled = true; return; }
    if (t.id === 'st-go'){
      const s = stroop;
      if (s.run != null){ clearInterval(s.tick); s.r[s.run] = performance.now() - s.t0; s.run = null; render(); return; }
      if (s.r[0] != null && s.r[1] != null){ stroop = gerarStroop(); render(); return; }
      s.run = s.r[0] == null ? 0 : 1; s.t0 = performance.now(); render();
      s.tick = setInterval(() => { const c = $('st-clock'); if (c) c.textContent = fmtT(performance.now() - s.t0); }, 100);
      return;
    }
    if (t.id === 'rel-go'){
      if (rel.on){ clearInterval(rel.timer); rel.on = false; rel.done = true; render(); return; }
      if (rel.done){ rel = {left:45, on:false, timer:null, done:false, marks:[]}; render(); return; }
      rel.on = true; render();
      rel.timer = setInterval(() => {
        rel.left--; const c = $('rel-cd');
        if (c){ c.textContent = rel.left + 's'; c.classList.toggle('hot', rel.left <= 15); }
        if (rel.left <= 0){ clearInterval(rel.timer); rel.on = false; rel.done = true; if (S.tab === 'rel') render(); }
      }, 1000);
      return;
    }
    const mk = t.closest('[data-mk]'); if (mk && (rel.on || rel.done)){ const i = +mk.dataset.mk; rel.marks[i] = !rel.marks[i]; mk.setAttribute('aria-pressed', rel.marks[i]); return; }
    const ad = t.closest('[data-add]'); if (ad){ const tm = S.times[+ad.dataset.add]; tm.p = Math.max(0, tm.p + +ad.dataset.v); save(); render(); return; }
    const dl = t.closest('[data-del]'); if (dl){ if (S.times.length <= 1) return; const [rm] = S.times.splice(+dl.dataset.del, 1); S.team = 0; save(); render(); toast(`${rm.n} removida.`, {l:'Desfazer', f:() => { S.times.splice(+dl.dataset.del, 0, rm); save(); render(); }}); return; }
    if (t.id === 'pl-new'){ S.times.push({n:`Equipe ${S.times.length+1}`, p:0}); save(); render(); return; }
    if (t.id === 'pl-zero'){ const old = S.times.map(x=>x.p); S.times.forEach(x=>x.p=0); save(); render(); toast('Pontos zerados.', {l:'Desfazer', f:() => { S.times.forEach((x,i)=>x.p=old[i]); save(); render(); }}); return; }
  });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
}
