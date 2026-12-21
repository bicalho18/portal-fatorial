import { DEFAULT_CONFIG, measurePose, summarizeSamples, formatTime, makeDemoSamples } from './analysis-core.js';

const $ = (id) => document.getElementById(id);
const state = {
  kind: null, sourceKind: null, file: null, url: null, duration: 0, width: 960, height: 540,
  samples: [], summary: null, config: { ...DEFAULT_CONFIG }, acquisitionHz: 3,
  reviews: {}, evidence: [], busy: false, loading: false, capturing: false, sourceGeneration: 0, cancel: false, partial: false, dirty: false,
  model: null, modelClock: 0, current: 0, demoPlaying: false, lastTick: 0,
};
const metricNames = { trunk: 'Inclinação do tronco', arm: 'Elevação do braço', elbow: 'Ângulo do cotovelo' };
const colors = { trunk: '#e2552d', arm: '#009444' };
const num = (n, digits = 1) => Number.isFinite(n) ? n.toLocaleString('pt-BR', { maximumFractionDigits: digits }) : '—';
const pct = (n) => Number.isFinite(n) ? `${num(n)}%` : '—';
const escapeHtml = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const paint = () => new Promise((resolve) => requestAnimationFrame(resolve));
const dateLabel = () => new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
const filename = (suffix) => `ergovis_${new Date().toISOString().slice(0, 10)}_${suffix}`;
const controls = ['side', 'trunkThreshold', 'armThreshold', 'visibility', 'minEventDuration', 'sampleHz', 'profileConfirmed'];

function status(message, error = false) {
  $('statusMessage').textContent = message;
  $('statusMessage').classList.toggle('is-error', error);
}
function toast(message) {
  $('toast').textContent = message;
  $('toast').classList.add('is-visible');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => $('toast').classList.remove('is-visible'), 4200);
}
function readConfig() {
  const finite = (id, low, high, fallback) => {
    const raw = $(id).value.trim(), value = raw === '' ? NaN : Number(raw);
    const applied = Number.isFinite(value) ? Math.min(high, Math.max(low, value)) : fallback;
    $(id).value = String(applied);
    return applied;
  };
  return {
    side: $('side').value === 'left' ? 'left' : 'right',
    trunkThreshold: finite('trunkThreshold', 0, 120, 20),
    armThreshold: finite('armThreshold', 0, 180, 45),
    visibility: finite('visibility', 0.3, 0.95, 0.65),
    minEventDuration: finite('minEventDuration', 0.2, 10, 1),
    sampleHz: finite('sampleHz', 3, 10, 3),
  };
}
function setConfig(config) {
  for (const key of ['side', 'trunkThreshold', 'armThreshold', 'visibility', 'minEventDuration', 'sampleHz']) {
    if ($(key) && config[key] !== undefined) $(key).value = String(config[key]);
  }
  $('visibilityValue').textContent = num(Number($('visibility').value), 2);
}
function updateControls() {
  const locked = state.busy || state.loading || state.capturing;
  const hasSource = !!state.kind && state.duration > 0;
  $('analyzeButton').disabled = locked || !hasSource || state.kind === 'session' || (state.kind === 'video' && !$('profileConfirmed').checked);
  $('analyzeButton').innerHTML = `<svg class="icon" aria-hidden="true"><use href="#icon-chart"/></svg>${state.busy ? 'Analisando…' : (state.summary ? 'Analisar novamente' : 'Analisar vídeo')}`;
  $('cancelAnalysis').hidden = !state.busy;
  $('recalculate').disabled = locked || !state.samples.length;
  $('playPause').disabled = locked || !hasSource;
  $('seek').disabled = locked || !hasSource;
  $('captureEvidence').disabled = locked || !hasSource || state.kind === 'session' || !state.summary || state.dirty;
  for (const id of ['exportCsv', 'exportJson', 'exportReport', 'saveSession']) $(id).disabled = locked || !state.summary || state.dirty;
  for (const id of ['chooseVideo', 'loadDemo', 'newVideo', 'loadSession']) $(id).disabled = locked;
  controls.forEach((id) => { $(id).disabled = locked; });
}
function clearAnalysis() {
  state.samples = []; state.summary = null; state.reviews = {}; state.evidence = [];
  state.partial = false; state.dirty = false;
  $('resultsSection').hidden = true;
  $('reviewNotes').value = '';
  $('progressArea').hidden = true;
  $('eventList').replaceChildren();
  renderEvidence();
}
function pausePlayback() {
  state.demoPlaying = false;
  $('video').pause();
  setPlayButton(false);
}
function setPlayButton(playing) {
  $('playPause').innerHTML = playing
    ? '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14" stroke="currentColor" stroke-width="3"/></svg>'
    : '<svg class="icon" aria-hidden="true"><use href="#icon-play"/></svg>';
  $('playPause').setAttribute('aria-label', playing ? 'Pausar' : 'Reproduzir');
  $('playPause').title = playing ? 'Pausar' : 'Reproduzir';
}
function resetMedia() {
  pausePlayback();
  if (state.url) URL.revokeObjectURL(state.url);
  state.url = null;
  $('video').removeAttribute('src');
  $('video').load();
}
function setCanvasSize() {
  const factor = Math.min(1, 1280 / state.width);
  $('overlay').width = Math.round(state.width * factor);
  $('overlay').height = Math.round(state.height * factor);
  $('overlay').style.objectFit = 'contain';
}
async function loadVideo(file) {
  if (!file || state.busy || state.loading || state.capturing) return;
  if (file.size > 1024 * 1024 * 1024) { status('Escolha um vídeo menor que 1 GB para este protótipo.', true); return; }
  const fromDemo = state.sourceKind === 'demo';
  state.loading = true;
  const generation = ++state.sourceGeneration;
  resetMedia(); clearAnalysis();
  state.kind = null; state.sourceKind = 'video'; state.current = 0; state.duration = 0; state.width = 960; state.height = 540;
  setCanvasSize(); refreshFrame(0);
  if (fromDemo) { $('taskName').value = ''; $('taskContext').value = ''; }
  state.file = { name: file.name, size: file.size, type: file.type };
  state.url = URL.createObjectURL(file);
  const video = $('video');
  video.hidden = false; video.muted = true; video.src = state.url;
  $('emptyState').hidden = true;
  $('sourceBadge').textContent = 'Vídeo local';
  $('videoName').textContent = file.name;
  $('engineStatus').textContent = 'Abrindo vídeo…';
  $('profileConfirmed').checked = false;
  status('Confira o enquadramento e confirme a filmagem de perfil para iniciar.');
  updateControls();
  try {
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => { cleanup(); reject(new Error('Tempo esgotado ao abrir o vídeo.')); }, 15000);
      const cleanup = () => { clearTimeout(timeout); video.removeEventListener('loadeddata', ready); video.removeEventListener('error', failed); };
      const ready = () => { cleanup(); resolve(); };
      const failed = () => { cleanup(); reject(new Error('Formato não reconhecido pelo navegador. Tente um MP4 com vídeo H.264.')); };
      video.addEventListener('loadeddata', ready, { once: true });
      video.addEventListener('error', failed, { once: true });
      if (video.readyState >= 2) ready();
    });
    if (!Number.isFinite(video.duration) || video.duration <= 0) throw new Error('Não foi possível ler a duração desta gravação.');
    if (video.duration > 600) throw new Error('Esta versão analisa trechos de até 10 minutos. Recorte a atividade em um vídeo menor.');
    if (generation !== state.sourceGeneration) return;
    state.kind = 'video'; state.duration = video.duration; state.width = video.videoWidth; state.height = video.videoHeight;
    state.file.duration = state.duration;
    $('engineStatus').textContent = 'Pronto para analisar';
    setCanvasSize(); refreshFrame(0);
  } catch (error) {
    state.kind = null; state.duration = 0; status(error.message, true); updateControls();
    $('emptyState').hidden = false; $('video').hidden = true;
  } finally { state.loading = false; updateControls(); }
}
function loadDemo() {
  if (state.busy || state.loading || state.capturing) return;
  resetMedia(); clearAnalysis();
  const demo = makeDemoSamples();
  state.kind = 'demo'; state.sourceKind = 'demo'; state.file = { name: 'Demonstração simulada', size: 0, type: 'synthetic' };
  state.duration = demo.duration; state.width = demo.width; state.height = demo.height;
  state.acquisitionHz = 3;
  state.config = { ...DEFAULT_CONFIG, sampleHz: 3 };
  setConfig(state.config);
  state.samples = demo.samples.map((s) => ({ ...s, metrics: measurePose(s.landmarks, state.width, state.height, state.config) }));
  state.current = 0;
  $('video').hidden = true; $('emptyState').hidden = true;
  $('taskName').value = 'Exploração de movimento — demonstração';
  $('taskContext').value = 'Sequência artificial para explorar a interface. Não representa um trabalhador ou uma medição real.';
  $('profileConfirmed').checked = false;
  $('sourceBadge').textContent = 'Demonstração · dados simulados';
  $('videoName').textContent = 'Movimentos e lacuna de observação simulados · 24 s';
  $('engineStatus').textContent = 'Modo demonstração';
  setCanvasSize(); recalculate(false); refreshFrame(0);
  status('Demonstração com dados simulados. Reproduza, explore os trechos e teste a revisão.');
}
// Fatorial (versão web): o modelo MediaPipe original (.task) é servido em base64,
// porque a hospedagem de artefatos não entrega a extensão .task. Os bytes
// decodificados são idênticos ao arquivo original (SHA-256 em asset-manifest.json).
async function loadModelBytes() {
  const response = await fetch(new URL('./vendor/pose_landmarker_lite.task.b64.txt', import.meta.url).href);
  if (!response.ok) throw new Error(`não foi possível baixar o detector (${response.status})`);
  const total = 7703664, reader = response.body?.getReader();
  let text = '';
  if (reader) {
    const decoder = new TextDecoder(); let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.length; text += decoder.decode(value, { stream: true });
      $('engineStatus').textContent = `Baixando o detector · ${Math.min(100, Math.round(received / total * 100))}%`;
    }
    text += decoder.decode();
  } else text = await response.text();
  const binary = atob(text.trim()), bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
async function ensureModel() {
  if (state.model) return state.model;
  $('engineStatus').textContent = 'Carregando detector…';
  status('Preparando o detector no navegador. A gravação permanece no seu dispositivo.');
  const { FilesetResolver, PoseLandmarker } = await import('./vendor/vision_bundle.mjs');
  const vision = await FilesetResolver.forVisionTasks(new URL('./vendor/wasm', import.meta.url).href);
  const modelAssetBuffer = await loadModelBytes();
  const options = {
    baseOptions: { modelAssetBuffer, delegate: 'GPU' },
    runningMode: 'VIDEO', numPoses: 2,
    minPoseDetectionConfidence: 0.5, minPosePresenceConfidence: 0.5, minTrackingConfidence: 0.5,
  };
  try { state.model = await PoseLandmarker.createFromOptions(vision, options); }
  catch { options.baseOptions = { modelAssetBuffer: modelAssetBuffer.slice(), delegate: 'CPU' }; state.model = await PoseLandmarker.createFromOptions(vision, options); }
  $('engineStatus').textContent = 'Detector pronto';
  return state.model;
}
async function seekVideo(time) {
  const video = $('video');
  const target = Math.max(0, Math.min(time, Math.max(0, state.duration - 0.002)));
  if (Math.abs(video.currentTime - target) < 0.001 && video.readyState >= 2) return;
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => { cleanup(); reject(new Error('Falha ao decodificar um trecho do vídeo. Tente uma versão MP4 H.264.')); }, 12000);
    const cleanup = () => { clearTimeout(timeout); video.removeEventListener('seeked', done); video.removeEventListener('error', failed); };
    const done = () => { cleanup(); resolve(); };
    const failed = () => { cleanup(); reject(new Error('Erro durante a leitura do vídeo.')); };
    video.addEventListener('seeked', done, { once: true }); video.addEventListener('error', failed, { once: true });
    video.currentTime = target;
  });
}
async function analyze() {
  if (state.busy) return;
  if (state.kind === 'demo') { recalculate(); return; }
  if (state.kind !== 'video' || !$('profileConfirmed').checked) return;
  pausePlayback();
  state.busy = true; state.cancel = false; state.partial = false; state.dirty = false;
  state.config = readConfig(); state.acquisitionHz = state.config.sampleHz;
  state.samples = []; state.summary = null; state.reviews = {};
  $('resultsSection').hidden = true; $('progressArea').hidden = false;
  $('analysisProgress').value = 0; $('progressText').textContent = 'Preparando o detector…';
  updateControls();
  try {
    const model = await ensureModel();
    const total = Math.ceil(state.duration * state.acquisitionHz);
    for (let i = 0; i < total; i++) {
      if (state.cancel) { state.partial = true; break; }
      const t = i / state.acquisitionHz;
      await seekVideo(t);
      if (state.cancel) { state.partial = true; break; }
      state.modelClock += 1000 / state.acquisitionHz;
      const result = model.detectForVideo($('video'), state.modelClock);
      const multiple = result.landmarks.length > 1;
      const landmarks = !multiple && result.landmarks[0] ? result.landmarks[0].map((p) => ({ x: p.x, y: p.y, z: p.z, visibility: p.visibility, ...(Number.isFinite(p.presence) ? { presence: p.presence } : {}) })) : [];
      const metrics = measurePose(landmarks, state.width, state.height, state.config);
      state.samples.push({ t, landmarks, metrics, reason: multiple ? 'multiple_people' : !landmarks.length ? 'no_pose' : !metrics.valid ? 'limited_visibility' : null });
      refreshFrame(t);
      const progress = ((i + 1) / total) * 100;
      $('analysisProgress').value = progress;
      $('progressText').textContent = `${Math.round(progress)}% · ${formatTime(t)} de ${formatTime(state.duration)} · ${i + 1} amostras`;
      if (i % 2 === 0) await paint();
    }
    if (state.samples.length) {
      state.summary = summarizeSamples(state.samples, state.duration, state.config);
      renderResults();
      status(state.partial ? 'Análise interrompida. O restante da gravação está indicado como não avaliado.' : 'Análise concluída. Confira a cobertura e revise os trechos identificados.');
      await seekVideo(0); refreshFrame(0);
    } else status('Nenhuma amostra foi analisada. Você pode iniciar novamente.');
    $('engineStatus').textContent = state.partial ? 'Análise parcial' : 'Análise concluída';
  } catch (error) {
    if (state.samples.length) {
      state.partial = true; state.summary = summarizeSamples(state.samples, state.duration, state.config); renderResults();
    }
    $('engineStatus').textContent = 'Análise não concluída';
    const detail = /activeTexture|WebGL|kGpuService|webgl_create_context/i.test(error.message || '')
      ? 'Este navegador não disponibilizou WebGL, necessário ao detector. Use Chrome ou Edge com suporte gráfico disponível'
      : error.message || 'erro ao carregar o detector';
    status(`Não foi possível concluir: ${detail}. A demonstração continua disponível.`, true);
    try { state.model?.close(); } catch { /* Preserve the original failure. */ }
    state.model = null;
  } finally {
    state.busy = false; $('progressArea').hidden = true; updateControls();
  }
}
function recalculate(showMessage = true) {
  if (!state.samples.length || state.busy) return;
  state.config = { ...readConfig(), sampleHz: state.acquisitionHz };
  state.samples = state.samples.map((sample) => {
    const metrics = measurePose(sample.landmarks ?? [], state.width, state.height, state.config);
    const reason = sample.reason === 'multiple_people' ? 'multiple_people' : !sample.landmarks?.length ? 'no_pose' : !metrics.valid ? 'limited_visibility' : null;
    return { ...sample, metrics, reason };
  });
  state.summary = summarizeSamples(state.samples, state.duration, state.config);
  state.reviews = {}; state.dirty = false;
  renderResults(); refreshFrame(state.current); updateControls();
  if (showMessage) { status('Indicadores recalculados. Revise os trechos com os novos parâmetros.'); toast('Parâmetros atualizados. Revisões dos trechos reiniciadas.'); }
}
function sampleAt(time) {
  if (!state.samples.length) return null;
  let lo = 0, hi = state.samples.length - 1;
  while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); if (state.samples[mid].t <= time + 1e-6) lo = mid; else hi = mid - 1; }
  const sample = state.samples[lo];
  return time - sample.t <= 1.5 / state.acquisitionHz && sample.t <= time + 1e-3 ? sample : null;
}
function refreshFrame(time) {
  state.current = Math.max(0, Math.min(time, state.duration));
  $('currentTime').textContent = formatTime(state.current);
  $('durationTime').textContent = formatTime(state.duration);
  $('seek').value = state.duration ? Math.round(state.current / state.duration * 1000) : 0;
  drawPose(sampleAt(state.current));
  if (state.summary) drawTimeline();
}
function drawPose(sample) {
  const canvas = $('overlay'), ctx = canvas.getContext('2d');
  const w = canvas.width, h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  const illustrative = state.kind === 'demo' || state.kind === 'session';
  if (illustrative) {
    const gradient = ctx.createLinearGradient(0, 0, w, h); gradient.addColorStop(0, '#0b1f3a'); gradient.addColorStop(1, '#123a63');
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#ffffff0b'; ctx.lineWidth = 1;
    for (let x = 0; x < w; x += w / 20) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = 0; y < h; y += h / 12) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    ctx.fillStyle = '#cfe0f2'; ctx.font = `${Math.max(14, w / 65)}px system-ui`;
    ctx.fillText(state.kind === 'demo' ? 'DEMONSTRAÇÃO · DADOS SIMULADOS' : 'SESSÃO SALVA · VÍDEO NÃO INCLUÍDO', w * 0.035, h * 0.09);
    ctx.fillStyle = '#9fb3cc'; ctx.fillText('Projeção 2D · vista de perfil', w * 0.035, h * 0.95);
  }
  if (!sample) {
    if (illustrative) { ctx.fillStyle = '#d1e1e0'; ctx.textAlign = 'center'; ctx.font = `${w / 40}px system-ui`; ctx.fillText('Sem amostra avaliável neste instante', w / 2, h / 2); ctx.textAlign = 'left'; }
    return;
  }
  const landmarks = sample.landmarks || [];
  const visible = (i) => landmarks[i] && landmarks[i].visibility >= state.config.visibility && Number.isFinite(landmarks[i].x) && Number.isFinite(landmarks[i].y);
  const edges = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [27, 31], [24, 26], [26, 28], [28, 32]];
  ctx.lineCap = 'round';
  for (const [a, b] of edges) {
    if (!visible(a) || !visible(b)) continue;
    const selected = state.config.side === 'right' ? [12, 14, 16, 24, 26, 28, 32] : [11, 13, 15, 23, 25, 27, 31];
    ctx.strokeStyle = selected.includes(a) && selected.includes(b) ? '#3fd38a' : '#8fa6c299';
    ctx.lineWidth = Math.max(2, w / 230);
    ctx.beginPath(); ctx.moveTo(landmarks[a].x * w, landmarks[a].y * h); ctx.lineTo(landmarks[b].x * w, landmarks[b].y * h); ctx.stroke();
  }
  for (let i = 11; i < landmarks.length; i++) {
    if (!visible(i)) continue;
    ctx.fillStyle = '#effffb'; ctx.beginPath(); ctx.arc(landmarks[i].x * w, landmarks[i].y * h, Math.max(3, w / 190), 0, Math.PI * 2); ctx.fill();
  }
  if (illustrative && visible(0)) {
    ctx.strokeStyle = '#9fc2e6'; ctx.lineWidth = Math.max(2, w / 250);
    ctx.beginPath(); ctx.arc(landmarks[0].x * w, landmarks[0].y * h, w / 46, 0, Math.PI * 2); ctx.stroke();
  }
  const metrics = sample.metrics || {};
  const labels = [`Tronco ${num(metrics.trunk)}°`, `Braço ${num(metrics.arm)}°`, `Cotovelo ${num(metrics.elbow)}°`];
  const boxW = w * 0.205, boxH = Math.max(30, h * 0.08), left = w - boxW - w * 0.03;
  labels.forEach((text, i) => {
    const top = h * 0.14 + i * (boxH + h * 0.018);
    ctx.fillStyle = '#0b1f3ae6'; ctx.beginPath(); ctx.roundRect(left, top, boxW, boxH, 8); ctx.fill();
    ctx.fillStyle = i === 0 ? '#f0b58b' : i === 1 ? '#7fe0aa' : '#e7eff3';
    ctx.font = `${Math.max(12, w / 60)}px system-ui`; ctx.fillText(text, left + boxW * 0.09, top + boxH * 0.65);
  });
  if (!metrics.valid) {
    ctx.fillStyle = '#26353ce8'; ctx.fillRect(w * 0.29, h * 0.86, w * 0.46, h * 0.075);
    ctx.fillStyle = '#f4d4a0'; ctx.textAlign = 'center'; ctx.font = `${Math.max(13, w / 65)}px system-ui`;
    ctx.fillText(sample.reason === 'multiple_people' ? 'Mais de uma pessoa · não avaliado' : 'Observação incompleta neste instante', w * 0.52, h * 0.908); ctx.textAlign = 'left';
  }
}
function renderResults() {
  const s = state.summary;
  if (!s) return;
  $('resultsSection').hidden = false;
  $('statCoverage').textContent = pct(s.coveragePercent);
  $('statTrunk').textContent = pct(s.metrics.trunk.exposedPercent);
  $('statArm').textContent = pct(s.metrics.arm.exposedPercent);
  $('statUnknown').textContent = formatTime(s.unknownSeconds);
  $('resultMeta').textContent = `${state.sourceKind === 'demo' ? 'DADOS SIMULADOS · ' : ''}${state.partial ? 'ANÁLISE PARCIAL · ' : ''}${s.sampleCount} amostras a ${state.acquisitionHz}/s. Tronco: ${num(s.metrics.trunk.exposedSeconds)} s acima do limiar em ${num(s.metrics.trunk.validSeconds)} s avaliáveis. Braço: ${num(s.metrics.arm.exposedSeconds)} s em ${num(s.metrics.arm.validSeconds)} s avaliáveis. Percentuais por segmento; não extrapolados à jornada.`;
  renderEvents(); renderEvidence(); requestAnimationFrame(drawTimeline); updateControls();
}
function renderEvents() {
  const events = state.summary?.events ?? [];
  const list = $('eventList'); list.replaceChildren();
  $('eventsEmpty').hidden = events.length > 0;
  $('eventsEmpty').textContent = 'Nenhum trecho atingiu o limiar e a duração mínima definidos. Verifique a cobertura antes de interpretar esse resultado.';
  for (const event of events) {
    const review = state.reviews[event.id] || { status: 'pending', note: '' };
    const card = document.createElement('article'); card.className = 'event-card';
    card.innerHTML = `<div class="event-top"><div><span class="tag-${event.metric}">${escapeHtml(metricNames[event.metric])}</span><h3>${formatTime(event.start)} – ${formatTime(event.end)}</h3><p>${num(event.duration)} s · máximo estimado ${num(event.max)}°</p></div><div class="event-actions"><button type="button" class="button button-secondary event-jump">Ver trecho</button></div></div><div class="event-review"><label>Revisão profissional<select aria-label="Revisão do trecho ${formatTime(event.start)}"><option value="pending">Pendente de revisão</option><option value="confirmed">Observação confirmada</option><option value="discarded">Observação descartada</option></select></label><label>Observação<textarea class="event-note" rows="2" placeholder="Contexto, correções ou justificativa..."></textarea></label></div>`;
    const select = card.querySelector('select'), note = card.querySelector('textarea');
    select.value = review.status; note.value = review.note;
    const save = () => { state.reviews[event.id] = { status: select.value, note: note.value }; card.dataset.review = select.value; };
    select.addEventListener('change', save); note.addEventListener('input', save); card.dataset.review = review.status;
    card.querySelector('.event-jump').addEventListener('click', () => { seekTo(event.start); $('video').closest('.video-stage, .video-wrap, .player-stage, .viewer-stage')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); });
    list.append(card);
  }
}
function drawTimeline() {
  const canvas = $('timeline');
  if (!state.summary || canvas.offsetWidth === 0) return;
  const dpr = window.devicePixelRatio || 1, width = canvas.clientWidth || 1000, height = 230;
  if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) { canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr); }
  canvas.style.height = `${height}px`;
  const ctx = canvas.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, width, height);
  const left = 42, right = width - 16, top = 35, bottom = height - 34;
  const maxAngle = Math.min(180, Math.max(90, (state.summary.metrics.trunk.max || 0) + 10, (state.summary.metrics.arm.max || 0) + 10, state.config.armThreshold + 5));
  const x = (t) => left + t / state.duration * (right - left), y = (v) => bottom - v / maxAngle * (bottom - top);
  ctx.font = '12px system-ui'; ctx.fillStyle = '#6d7f89'; ctx.strokeStyle = '#e6ecef'; ctx.lineWidth = 1;
  for (let i = 0; i <= 3; i++) {
    const v = maxAngle * i / 3; ctx.beginPath(); ctx.moveTo(left, y(v)); ctx.lineTo(right, y(v)); ctx.stroke(); ctx.fillText(`${Math.round(v)}°`, 4, y(v) + 4);
    const t = state.duration * i / 3; ctx.fillText(formatTime(t), x(t) - (i === 3 ? 27 : 3), bottom + 23);
  }
  ctx.fillStyle = colors.trunk; ctx.fillText('Tronco', left, 17); ctx.fillStyle = colors.arm; ctx.fillText('Braço', left + 70, 17);
  ctx.fillStyle = '#75828a'; ctx.fillText('Cinza: cobertura incompleta', left + 132, 17);
  let previousEnd = 0;
  for (let i = 0; i < state.samples.length; i++) {
    const sample = state.samples[i], next = state.samples[i + 1]?.t ?? state.duration;
    const end = Math.min(next, state.duration, sample.t + 1.5 / state.acquisitionHz);
    if (sample.t > previousEnd) { ctx.fillStyle = '#dce2e8b3'; ctx.fillRect(x(previousEnd), top, x(sample.t) - x(previousEnd), bottom - top); }
    if (!Number.isFinite(sample.metrics?.trunk) || !Number.isFinite(sample.metrics?.arm)) { ctx.fillStyle = '#dce2e8b3'; ctx.fillRect(x(sample.t), top, Math.max(1, x(end) - x(sample.t)), bottom - top); }
    previousEnd = end;
  }
  if (previousEnd < state.duration) { ctx.fillStyle = '#dce2e8b3'; ctx.fillRect(x(previousEnd), top, x(state.duration) - x(previousEnd), bottom - top); }
  for (const key of ['trunk', 'arm']) {
    ctx.strokeStyle = colors[key]; ctx.lineWidth = 1; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(left, y(state.config[`${key}Threshold`])); ctx.lineTo(right, y(state.config[`${key}Threshold`])); ctx.stroke(); ctx.setLineDash([]);
    ctx.lineWidth = 2; ctx.beginPath(); let started = false, previousT = -1;
    for (const sample of state.samples) {
      const value = sample.metrics?.[key];
      if (!Number.isFinite(value)) { started = false; continue; }
      if (!started || sample.t - previousT > 1.5 / state.acquisitionHz) ctx.moveTo(x(sample.t), y(value)); else ctx.lineTo(x(sample.t), y(value));
      started = true; previousT = sample.t;
    }
    ctx.stroke();
  }
  ctx.strokeStyle = '#0b1f3a'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x(state.current), top); ctx.lineTo(x(state.current), bottom); ctx.stroke();
}
async function seekTo(time) {
  if (state.busy || !state.kind) return;
  pausePlayback();
  if (state.kind === 'video') { try { await seekVideo(time); } catch (e) { status(e.message, true); } }
  refreshFrame(time);
}
function animateDemo(timestamp) {
  if (!state.demoPlaying) return;
  if (!state.lastTick) state.lastTick = timestamp;
  const next = state.current + (timestamp - state.lastTick) / 1000;
  state.lastTick = timestamp;
  if (next >= state.duration) { refreshFrame(state.duration); pausePlayback(); return; }
  refreshFrame(next); requestAnimationFrame(animateDemo);
}
function togglePlayback() {
  if (state.busy || !state.kind) return;
  if (state.kind === 'video') {
    if ($('video').paused) { $('video').play().then(() => setPlayButton(true)).catch(() => status('O navegador não conseguiu reproduzir este formato.', true)); }
    else pausePlayback();
  } else if (state.demoPlaying) pausePlayback();
  else { if (state.current >= state.duration) state.current = 0; state.demoPlaying = true; state.lastTick = 0; setPlayButton(true); requestAnimationFrame(animateDemo); }
}
async function captureEvidence() {
  if (state.busy || state.loading || state.capturing || state.dirty || !state.summary || state.kind === 'session') return;
  if (state.evidence.length >= 20) { toast('Limite de 20 imagens por sessão. Remova uma imagem para adicionar outra.'); return; }
  state.capturing = true; updateControls();
  try {
  const currentTime = state.kind === 'video' ? $('video').currentTime : state.current;
  pausePlayback();
  const sample = sampleAt(currentTime);
  const captureTime = sample ? sample.t : currentTime;
  if (state.kind === 'video') await seekVideo(captureTime);
  refreshFrame(captureTime);
  const canvas = document.createElement('canvas'); canvas.width = $('overlay').width; canvas.height = $('overlay').height;
  const ctx = canvas.getContext('2d');
  if (state.kind === 'video') ctx.drawImage($('video'), 0, 0, canvas.width, canvas.height);
  ctx.drawImage($('overlay'), 0, 0);
  state.evidence.push({ id: crypto.randomUUID(), time: state.current, dataUrl: canvas.toDataURL('image/jpeg', 0.82), note: '', simulated: state.sourceKind === 'demo', config: { ...state.config } });
  renderEvidence(); toast('Imagem adicionada às evidências.');
  } catch (error) { status(`Não foi possível capturar: ${error.message}`, true); }
  finally { state.capturing = false; updateControls(); }
}
function renderEvidence() {
  if (!$('evidenceList')) return;
  const list = $('evidenceList'); list.replaceChildren(); $('evidenceEmpty').hidden = state.evidence.length > 0;
  for (const evidence of state.evidence) {
    const card = document.createElement('article'); card.className = 'evidence-card';
    const image = document.createElement('img'); image.src = evidence.dataUrl; image.alt = `Evidência aos ${formatTime(evidence.time)}${evidence.simulated ? ' — dados simulados' : ''}`;
    const body = document.createElement('div'); body.className = 'evidence-body';
    const title = document.createElement('strong'); title.textContent = `${formatTime(evidence.time)}${evidence.simulated ? ' · simulação' : ''}`;
    const note = document.createElement('textarea'); note.rows = 2; note.placeholder = 'Descreva a observação...'; note.setAttribute('aria-label', `Nota da evidência ${formatTime(evidence.time)}`); note.value = evidence.note; note.addEventListener('input', () => { evidence.note = note.value; });
    const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'button button-ghost'; remove.textContent = 'Remover imagem'; remove.addEventListener('click', () => { state.evidence = state.evidence.filter((e) => e.id !== evidence.id); renderEvidence(); });
    body.append(title, note, remove); card.append(image, body); list.append(card);
  }
}
let saver = null;
(async () => {
  for (let i = 0; i < 100 && !window.claude?.use; i++) await new Promise((r) => setTimeout(r, 100));
  try { saver = window.claude?.use ? await window.claude.use('downloads') : null; } catch { saver = null; }
})();
function download(content, type, name) {
  const blob = new Blob([content], { type });
  if (saver) {
    saver.save({ filename: name, data: blob }).catch((error) => {
      const code = error?.code;
      if (code === 'declined') toast('Download cancelado.');
      else if (code === 'rate_limited') toast('Já há um download aguardando confirmação. Tente de novo em instantes.');
      else status('Este ambiente não permitiu salvar o arquivo. Abra a ferramenta no navegador do computador.', true);
    });
    return;
  }
  const url = URL.createObjectURL(blob), link = document.createElement('a');
  link.href = url; link.download = name; document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
}
function metadata() {
  return { application: 'ErgoVis', version: '0.1.0', generatedAt: new Date().toISOString(), sourceKind: state.sourceKind, simulated: state.sourceKind === 'demo', partial: state.partial,
    task: $('taskName').value, context: $('taskContext').value, file: state.file,
    duration: state.duration, width: state.width, height: state.height, acquisitionHz: state.acquisitionHz,
    config: state.config, reviewNotes: $('reviewNotes').value,
    limitations: ['Estimativas angulares em projeção 2D; não são medidas anatômicas 3D.', 'Limiares exploratórios, sem classificação normativa de risco.', 'Amostragem temporal; eventos rápidos podem não ser detectados.', 'Resultados restritos ao período observado; não extrapolar à jornada.', 'Não substitui AEP, AET ou aplicação completa de RULA/REBA.', 'Revisões dos trechos não modificam automaticamente os indicadores calculados.'] };
}
function exportCsv() {
  if (!state.summary || state.dirty) return;
  const safe = (value) => { let str = String(value ?? ''); if (/^[=+@\t\r]/.test(str)) str = `'${str}`; return `"${str.replaceAll('"', '""')}"`; };
  const rows = [['tempo_segundos', 'tronco_graus_2d', 'braco_graus_2d', 'cotovelo_graus_2d', 'tronco_acima_limiar', 'braco_acima_limiar', 'observacao', 'dados_simulados']];
  for (const sample of state.samples) rows.push([sample.t.toFixed(3), Number.isFinite(sample.metrics.trunk) ? sample.metrics.trunk.toFixed(2) : '', Number.isFinite(sample.metrics.arm) ? sample.metrics.arm.toFixed(2) : '', Number.isFinite(sample.metrics.elbow) ? sample.metrics.elbow.toFixed(2) : '', Number.isFinite(sample.metrics.trunk) ? sample.metrics.trunk >= state.config.trunkThreshold : '', Number.isFinite(sample.metrics.arm) ? sample.metrics.arm >= state.config.armThreshold : '', sample.reason || (sample.metrics.valid ? 'avaliavel' : 'observacao_incompleta'), state.sourceKind === 'demo']);
  download('\ufeff' + rows.map((row) => row.map(safe).join(';')).join('\r\n'), 'text/csv;charset=utf-8', filename('amostras.csv'));
  toast('CSV das amostras exportado.');
}
function exportJson(session = false) {
  if (!state.summary || state.dirty) return;
  const payload = { ...metadata(), schema: session ? 'ergovis-session-v1' : 'ergovis-report-v1', summary: state.summary, reviews: state.reviews,
    evidence: session ? state.evidence : state.evidence.map(({ dataUrl, ...e }) => e), ...(session ? { samples: state.samples } : {}) };
  download(JSON.stringify(payload, null, session ? 0 : 2), 'application/json', filename(session ? 'sessao.json' : 'relatorio.json'));
  toast(session ? 'Sessão salva. O arquivo inclui dados e evidências, sem o vídeo original.' : 'Relatório estruturado exportado.');
}
async function importSession(file) {
  if (!file || state.busy || state.loading || state.capturing) return;
  state.loading = true; updateControls();
  try {
    if (file.size > 80 * 1024 * 1024) throw new Error('Arquivo de sessão maior que 80 MB.');
    const data = JSON.parse(await file.text());
    if (data.schema !== 'ergovis-session-v1' || !Array.isArray(data.samples) || data.samples.length > 100000) throw new Error('Selecione uma sessão exportada pelo ErgoVis.');
    if (![data.duration, data.width, data.height, data.acquisitionHz].every((v) => Number.isFinite(v) && v > 0) || data.duration > 600 || data.width > 16384 || data.height > 16384 || ![3, 5, 10].includes(data.acquisitionHz)) throw new Error('Metadados de sessão inválidos.');
    const samples = data.samples.map((s) => {
      if (!Number.isFinite(s.t) || s.t < 0 || s.t > data.duration || !Array.isArray(s.landmarks) || s.landmarks.length > 33) throw new Error('Amostras inválidas no arquivo.');
      return { t: s.t, landmarks: s.landmarks, reason: typeof s.reason === 'string' ? s.reason : null };
    }).sort((a, b) => a.t - b.t);
    if (samples.some((s, i) => i > 0 && s.t <= samples[i - 1].t)) throw new Error('A sessão contém tempos duplicados.');
    resetMedia(); clearAnalysis();
    state.kind = 'session'; state.sourceKind = data.sourceKind === 'demo' ? 'demo' : 'video'; state.file = data.file;
    state.duration = data.duration; state.width = data.width; state.height = data.height; state.acquisitionHz = data.acquisitionHz; state.partial = !!data.partial;
    setConfig({ ...DEFAULT_CONFIG, ...data.config, sampleHz: data.acquisitionHz });
    state.config = { ...readConfig(), sampleHz: state.acquisitionHz };
    state.samples = samples.map((s) => ({ ...s, metrics: measurePose(s.landmarks, state.width, state.height, state.config) }));
    state.summary = summarizeSamples(state.samples, state.duration, state.config);
    state.reviews = Object.create(null);
    for (const event of state.summary.events) {
      const review = data.reviews?.[event.id];
      if (review) state.reviews[event.id] = { status: ['pending', 'confirmed', 'discarded'].includes(review.status) ? review.status : 'pending', note: String(review.note ?? '').slice(0, 20000) };
    }
    state.evidence = (Array.isArray(data.evidence) ? data.evidence : []).filter((e) => typeof e.dataUrl === 'string' && /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(e.dataUrl)).slice(0, 20).map((e) => ({ id: crypto.randomUUID(), time: Number.isFinite(e.time) ? e.time : 0, dataUrl: e.dataUrl, note: String(e.note ?? ''), simulated: state.sourceKind === 'demo', config: e.config || state.config }));
    $('taskName').value = String(data.task || ''); $('taskContext').value = String(data.context || ''); $('reviewNotes').value = String(data.reviewNotes || '');
    $('video').hidden = true; $('emptyState').hidden = true;
    $('sourceBadge').textContent = state.sourceKind === 'demo' ? 'Sessão · dados simulados' : 'Sessão salva';
    $('videoName').textContent = 'Dados reabertos · vídeo original não incluído'; $('engineStatus').textContent = 'Sessão reaberta';
    setCanvasSize(); renderResults(); refreshFrame(0); updateControls();
    status('Sessão reaberta com os dados e as evidências. O vídeo original não é incluído no arquivo.');
  } catch (error) { status(`Não foi possível abrir a sessão: ${error.message}`, true); }
  finally { state.loading = false; updateControls(); }
}
function exportReport() {
  if (!state.summary || state.dirty) return;
  const s = state.summary, m = metadata();
  const reviewLabel = { pending: 'Pendente', confirmed: 'Confirmada', discarded: 'Descartada' };
  const events = s.events.map((e) => `<tr><td>${escapeHtml(metricNames[e.metric])}</td><td>${formatTime(e.start)} – ${formatTime(e.end)}</td><td>${num(e.duration)} s</td><td>${num(e.max)}°</td><td>${reviewLabel[state.reviews[e.id]?.status || 'pending']}</td><td>${escapeHtml(state.reviews[e.id]?.note || '')}</td></tr>`).join('');
  const evidence = state.evidence.map((e) => `<figure><img src="${e.dataUrl}" alt="Evidência aos ${formatTime(e.time)}"><figcaption>${formatTime(e.time)}${e.simulated ? ' · dados simulados' : ''} — ${escapeHtml(e.note)}<br><small>Parâmetros da captura: lado ${e.config?.side === 'left' ? 'esquerdo' : 'direito'}; visibilidade ${num(e.config?.visibility, 2)}; tronco ${num(e.config?.trunkThreshold)}°; braço ${num(e.config?.armThreshold)}°.</small></figcaption></figure>`).join('');
  const doc = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ErgoVis — Registro de observação</title><style>body{font:15px/1.6 system-ui,sans-serif;color:#17323d;max-width:960px;margin:40px auto;padding:0 25px}h1{font-size:29px;line-height:1.2}h2{font-size:20px;margin-top:30px}p{white-space:pre-wrap}.brand{color:#00773a;font-weight:800;letter-spacing:.05em}.badge{background:#e6f1ee;padding:10px 14px;border-radius:8px}.sim{background:#fff0db}table{border-collapse:collapse;width:100%;font-size:13px}td,th{text-align:left;border-bottom:1px solid #dce4e7;padding:10px;vertical-align:top}th{background:#eff4f5}.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}.stats div{padding:12px;border:1px solid #dce4e7}.stats strong{display:block;font-size:24px}figure{margin:24px 0;break-inside:avoid}figure img{max-width:100%;max-height:440px}small{color:#5f737b}button{background:#00773a;color:white;border:0;padding:12px 18px;border-radius:8px;font:inherit;cursor:pointer}@media print{button{display:none}body{margin:0;max-width:none;font-size:11pt}h2{break-after:avoid}tr{break-inside:avoid}.stats strong{font-size:18px}@page{margin:16mm}}</style></head><body><button id="printReport">Salvar em PDF / imprimir</button><p class="brand">FATORIAL · ERGOVIS · REGISTRO DE OBSERVAÇÃO POSTURAL 2D</p><h1>${escapeHtml(m.task || 'Atividade sem título')}</h1><div class="badge ${m.simulated ? 'sim' : ''}">${m.simulated ? 'DEMONSTRAÇÃO — DADOS SIMULADOS. Não representa uma avaliação de trabalhador.' : 'Protótipo de apoio à observação. Revisão profissional necessária.'}${m.partial ? ' Análise parcial.' : ''}</div><p>${escapeHtml(m.context)}</p><small>Exportado em ${dateLabel()} (Brasília). Arquivo: ${escapeHtml(m.file?.name || 'sessão')}. Duração: ${formatTime(m.duration)}. Resolução: ${m.width} × ${m.height}. Amostragem: ${m.acquisitionHz}/s.</small><h2>Indicadores da amostra</h2><div class="stats"><div><strong>${pct(s.coveragePercent)}</strong>Cobertura conjunta</div><div><strong>${pct(s.metrics.trunk.exposedPercent)}</strong>Tronco acima do limiar</div><div><strong>${pct(s.metrics.arm.exposedPercent)}</strong>Braço acima do limiar</div><div><strong>${formatTime(s.unknownSeconds)}</strong>Sem cobertura conjunta</div></div><p>Tronco: ${num(s.metrics.trunk.exposedSeconds)} s acima do limiar em ${num(s.metrics.trunk.validSeconds)} s avaliáveis. Braço: ${num(s.metrics.arm.exposedSeconds)} s em ${num(s.metrics.arm.validSeconds)} s avaliáveis. Os percentuais usam o tempo avaliável de cada segmento, e não a jornada.</p><h2>Parâmetros e método</h2><p>Lado anatômico ${m.config.side === 'right' ? 'direito' : 'esquerdo'}. Limiares exploratórios: tronco ≥ ${num(m.config.trunkThreshold)}°; braço ≥ ${num(m.config.armThreshold)}°. Duração mínima de trecho: ${num(m.config.minEventDuration)} s. Filtro de visibilidade: ${num(m.config.visibility, 2)}.</p><p>Tronco: eixo quadril–ombro em relação à vertical da imagem. Braço: segmento ombro–cotovelo em relação ao eixo ombro–quadril. Cotovelo: ângulo interno entre braço e antebraço. Todos calculados em projeção 2D, com correção da proporção da imagem. Os limites selecionam observações e não classificam risco ergonômico.</p><h2>Trechos para revisão</h2><table><thead><tr><th>Indicador</th><th>Intervalo</th><th>Duração</th><th>Máximo</th><th>Revisão</th><th>Nota</th></tr></thead><tbody>${events || '<tr><td colspan="6">Nenhum trecho atingiu os critérios. Conferir cobertura.</td></tr>'}</tbody></table><p><small>Confirmações e descartes registram a revisão profissional; não alteram os indicadores automáticos acima.</small></p><h2>Considerações do avaliador</h2><p>${escapeHtml(m.reviewNotes || 'Não registradas.')}</p>${evidence ? `<h2>Evidências registradas</h2>${evidence}` : ''}<h2>Limites de interpretação</h2><ul>${m.limitations.map((text) => `<li>${escapeHtml(text)}</li>`).join('')}</ul><p><small>ErgoVis 0.1.0 · MediaPipe Pose Landmarker 0.10.21 (modelo Lite) · Documento de apoio à observação.</small></p></body></html>`;
  download(doc.replace('<button id="printReport">Salvar em PDF / imprimir</button>', '<p class="brand" style="font-weight:600;letter-spacing:0">Abra este arquivo no navegador e use Imprimir (Ctrl+P ou ⌘P) para salvar em PDF.</p>'), 'text/html;charset=utf-8', filename('relatorio.html'));
  toast('Relatório gerado. Abra o arquivo HTML para imprimir ou salvar em PDF.');
}

$('chooseVideo').addEventListener('click', () => $('videoInput').click());
$('newVideo').addEventListener('click', () => $('videoInput').click());
$('videoInput').addEventListener('change', (event) => { loadVideo(event.target.files?.[0]); event.target.value = ''; });
$('loadDemo').addEventListener('click', loadDemo);
$('analyzeButton').addEventListener('click', analyze);
$('cancelAnalysis').addEventListener('click', () => { state.cancel = true; status('Interrompendo após a amostra atual…'); });
$('recalculate').addEventListener('click', () => recalculate());
$('playPause').addEventListener('click', togglePlayback);
$('seek').addEventListener('input', () => seekTo(Number($('seek').value) / 1000 * state.duration));
$('video').addEventListener('timeupdate', () => { if (!state.busy && state.kind === 'video') refreshFrame($('video').currentTime); });
$('video').addEventListener('ended', pausePlayback);
$('captureEvidence').addEventListener('click', captureEvidence);
$('exportCsv').addEventListener('click', exportCsv);
$('exportJson').addEventListener('click', () => exportJson(false));
$('exportReport').addEventListener('click', exportReport);
$('saveSession').addEventListener('click', () => exportJson(true));
$('loadSession').addEventListener('click', () => $('sessionInput').click());
$('sessionInput').addEventListener('change', (event) => { importSession(event.target.files?.[0]); event.target.value = ''; });
document.querySelectorAll('[data-open-help]').forEach((button) => button.addEventListener('click', () => $('helpDialog').showModal()));
$('closeHelp').addEventListener('click', () => $('helpDialog').close());
$('helpDialog').addEventListener('click', (event) => { if (event.target === $('helpDialog')) $('helpDialog').close(); });
$('visibility').addEventListener('input', () => { $('visibilityValue').textContent = num(Number($('visibility').value), 2); });
controls.forEach((id) => $(id).addEventListener('change', () => {
  if (state.summary && id !== 'profileConfirmed' && id !== 'sampleHz') { state.dirty = true; status('Parâmetros alterados. Clique em recalcular para atualizar os indicadores e os trechos.'); }
  if (state.summary && id === 'sampleHz') toast('A nova frequência será usada na próxima análise do vídeo.');
  updateControls();
}));
$('timeline').addEventListener('click', (event) => { const rect = $('timeline').getBoundingClientRect(); const t = Math.max(0, Math.min(1, (event.clientX - rect.left - 42) / (rect.width - 58))) * state.duration; seekTo(t); });
new ResizeObserver(() => { if (state.summary) drawTimeline(); }).observe($('timeline'));
window.addEventListener('beforeunload', (event) => { if (state.summary && (state.evidence.length || $('reviewNotes').value || Object.keys(state.reviews).length)) { event.preventDefault(); event.returnValue = ''; } });
setConfig(DEFAULT_CONFIG); setPlayButton(false); updateControls();
