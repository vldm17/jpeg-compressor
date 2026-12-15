const $ = id => document.getElementById(id);
const iconPaths = {
  moon: 'M20.9 13A9 9 0 0 1 11 3.1 9 9 0 1 0 20.9 13Z',
  sun: 'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M19 5l-1.5 1.5m-11 11L5 19m11-7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  open: 'M3 18V5h7l2 3h8v3M3 19l3-8h16l-3 8Z',
  reset: 'M3 5v6h6M3 11a9 9 0 1 1 2 7',
  expand: 'M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5',
  collapse: 'M9 4v5H4m11-5v5h5M4 15h5v5m6 0v-5h5',
  handle: 'M9 8l-4 4 4 4m6-8 4 4-4 4',
  save: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  split: 'M3 4h18v16H3zM12 4v16',
  horizontal: 'M3 4h18v16H3zM3 12h18',
  loupe: 'M14 14l6 6M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0Z',
  original: 'M3 5h18v14H3zM6 15l4-4 3 3 2-2 3 3',
  result: 'M3 5h18v14H3zM8 12l3 3 5-6',
  heat: 'M4 20v-4m5 4v-8m5 8v-5m5 5V6'
};
function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(svg.namespaceURI, 'path');
  path.setAttribute('d', iconPaths[name]);
  svg.append(path);
  return svg;
}
for (const [selector, name] of [
  ['#open-file', 'open'], ['#reset', 'reset'], ['#expand', 'expand'], ['#divider span', 'handle'], ['#loupe-toggle', 'loupe'],
  ['[data-view="vertical"]', 'split'], ['[data-view="horizontal"]', 'horizontal'],
  ['[data-view="original"]', 'original'], ['[data-view="result"]', 'result'], ['[data-view="heatmap"]', 'heat']
]) document.querySelector(selector).prepend(icon(name));

const theme = $('theme');
const themeMeta = document.querySelector('meta[name="theme-color"]');
function setTheme(dark) {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  theme.setAttribute('aria-pressed', dark);
  theme.title = dark ? 'Переключить на светлую тему' : 'Переключить на тёмную тему';
  theme.replaceChildren(icon(dark ? 'sun' : 'moon'));
  themeMeta.content = dark ? '#202220' : '#fafaf8';
}
setTheme(document.documentElement.dataset.theme === 'dark');
theme.onclick = () => {
  setTheme(document.documentElement.dataset.theme !== 'dark');
  try { localStorage.setItem('jpeg-theme', document.documentElement.dataset.theme); } catch {}
};

const ranges = [
  ['quality', 'Качество', 0, 100, 70, '%', 'compression'],
  ['scale', 'Масштаб', 1, 100, 100, '%', 'compression'],
  ['passes', 'Проходы JPEG', 1, 16, 1, '×', 'effect'],
  ['block', 'Блоки пикселей', 1, 40, 1, ' px', 'effect'],
  ['saturation', 'Насыщенность', 0, 300, 100, '%', 'effect'],
  ['contrast', 'Контраст', 0, 300, 100, '%', 'effect'],
];
for (const [id, label, min, max, value, unit, group] of ranges) {
  const row = document.createElement('div');
  row.className = 'range';
  const title = document.createElement('label');
  title.htmlFor = id;
  title.textContent = label;
  const field = document.createElement('span');
  field.className = 'value';
  const number = document.createElement('input');
  Object.assign(number, { type: 'number', inputMode: 'numeric', id: id + '-number', min, max, value });
  number.setAttribute('aria-label', label + ', ' + unit);
  field.append(number, unit);
  const input = document.createElement('input');
  Object.assign(input, { id, type: 'range', min, max, value });
  row.append(title, field, input);
  $(group + '-ranges').append(row);
  input.addEventListener('input', () => { setRange(id, input.value); settingsChanged(true); });
  input.addEventListener('change', () => { liveAdjustment = false; requestRender(); });
  number.onfocus = () => number.select();
  number.oninput = () => {
    if (!number.value || !number.validity.valid) return;
    input.value = number.value;
    updateRange(input);
    settingsChanged();
  };
  number.onblur = () => {
    const before = input.value;
    setRange(id, number.value || before);
    if (before !== input.value) settingsChanged();
  };
  number.onkeydown = event => { if (event.key === 'Enter') number.blur(); };
  updateRange(input);
}
function updateRange(input) {
  const fill = (input.value - input.min) / (input.max - input.min) * 100;
  input.style.setProperty('--fill', fill + '%');
}
function setRange(id, value) {
  const input = $(id);
  input.value = value;
  $(id + '-number').value = input.value;
  updateRange(input);
}
function selectedFormat() {
  return document.querySelector('input[name="format"]:checked').value;
}
function settings() {
  const values = Object.fromEntries(ranges.map(([id]) => [id, Number($(id).value)]));
  return { ...values, restore: $('restore').checked, format: selectedFormat() };
}

const originalImg = $('original-image');
const resultImg = $('result-image');
const frame = $('frame');
const scene = $('scene');
const divider = $('divider');
const viewButtons = [...document.querySelectorAll('button[data-view]')];
const tabs = [...document.querySelectorAll('[role="tab"]')];
const labels = { jpeg: 'JPEG', png: 'PNG', webp: 'WebP' };
const formatNumber = new Intl.NumberFormat('ru', { maximumFractionDigits: 1 });
const formatBytes = size => size < 1024 ? size + ' Б'
  : size < 1048576 ? formatNumber.format(size / 1024) + ' КБ'
    : formatNumber.format(size / 1048576) + ' МБ';

let source = null;
let originalURL = null;
let result = null;
let analysis = null;
let revision = 0;
let loading = 0;
let liveAdjustment = false;
let view = 'vertical';
let split = .5;
let spaceHeld = false;
let queueTimer;
let queued = false;
let busy = false;
let intent = null;
let jobId = 0;
let taskId = 0;
let worker;
let sentSource;
let fallback;
let currentJob;
let workerURL;

function canvasOf(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}
async function decodeImage(blob) {
  if (typeof createImageBitmap === 'function') return createImageBitmap(blob);
  const url = URL.createObjectURL(blob);
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}
function initWorker() {
  if (!window.Worker || !window.OffscreenCanvas || !window.createImageBitmap) return;
  try {
    const code = createEngine.toString() + '\n(' + workerMain.toString() + ')();';
    workerURL = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
    worker = new Worker(workerURL);
    worker.onmessage = ({ data }) => {
      if (!currentJob) return;
      const { resolve, reject } = currentJob;
      currentJob = null;
      if (data.error) reject(new Error(data.error));
      else resolve(data.result);
    };
    worker.onerror = event => {
      event.preventDefault();
      worker.terminate();
      worker = null;
      URL.revokeObjectURL(workerURL);
      workerURL = null;
      if (currentJob) {
        const { job, id, resolve, reject } = currentJob;
        currentJob = null;
        runFallback(job, id).then(resolve, reject);
      }
    };
  } catch {
    if (workerURL) URL.revokeObjectURL(workerURL);
  }
}
function runFallback(job, id) {
  fallback ||= createEngine(canvasOf, decodeImage);
  return fallback(job, () => {
    if (taskId !== id) throw new Error('cancelled');
  });
}
function execute(job) {
  const id = taskId = ++jobId;
  if (!worker) return runFallback(job, id);
  const file = sentSource === job.file ? null : job.file;
  sentSource = job.file;
  return new Promise((resolve, reject) => {
    currentJob = { id, job, resolve, reject };
    worker.postMessage({ id, job: { ...job, file } });
  });
}
function cancelRender() {
  if (!taskId) return;
  worker?.postMessage({ cancel: taskId });
  taskId = 0;
}
initWorker();

function report(message, error = false) {
  $('status').hidden = !message;
  $('status').textContent = message;
  $('status').dataset.error = error;
}
function needsAnalysis() {
  return view === 'heatmap';
}
function clearAnalysis() {
  if (analysis) URL.revokeObjectURL(analysis.url);
  analysis = null;
}
function syncActions() {
  const format = selectedFormat();
  $('target-kb').disabled = format === 'png';
  $('quality-number').disabled = $('quality').disabled = format === 'png' && Number($('passes').value) === 1;
  $('find-quality').disabled = !source || format === 'png' || Boolean(intent);
  $('save-file').disabled = !source || Boolean(intent);
  $('loupe-toggle').disabled = !source;
  $('target-hint').hidden = format !== 'png';
  $('target-hint').textContent = format === 'png' ? 'Подбор доступен для JPEG и WebP.' : '';
  const saveLabel = intent?.kind === 'download' ? 'Подготовка…' : 'Скачать ' + labels[format];
  if ($('save-file').textContent !== saveLabel) $('save-file').replaceChildren(icon('save'), saveLabel);
  if (!source) return;
  const factor = $('restore').checked ? 1 : Number($('scale').value) / 100;
  const width = Math.max(1, Math.round(source.width * factor));
  const height = Math.max(1, Math.round(source.height * factor));
  $('dimensions').textContent = width + ' × ' + height + ' px';
}
function settingsChanged(adjusting) {
  liveAdjustment = adjusting === true;
  $('stat-result').textContent = '…';
  $('stat-change').textContent = '';
  report('');
  revision++;
  intent = null;
  cancelRender();
  clearAnalysis();
  syncActions();
  refreshView();
  requestRender(115);
}
function requestRender(delay = 0) {
  if (!source) return;
  clearTimeout(queueTimer);
  queued = true;
  queueTimer = setTimeout(() => {
    queueTimer = null;
    drain();
  }, delay);
}
function applyResult(rendered, config, version) {
  const previous = result;
  result = { ...rendered, version, format: config.format, url: URL.createObjectURL(rendered.blob) };
  inspectedResult.src = result.url;
  if (rendered.exact) {
    const difference = (rendered.blob.size / source.file.size - 1) * 100;
    $('stat-result').textContent = formatBytes(rendered.blob.size);
    $('stat-change').textContent = (difference > 0 ? '+' : '') + formatNumber.format(difference) + '%';
    $('stat-change').classList.toggle('growth', difference > 0);
  }
  refreshView();
  if (previous) URL.revokeObjectURL(previous.url);
}
function applyAnalysis(measured) {
  clearAnalysis();
  analysis = { url: URL.createObjectURL(measured.blob) };
  refreshView();
}
function save(rendered, config) {
  const extension = config.format === 'jpeg' ? 'jpg' : config.format;
  const name = source.file.name.replace(/\.[^./]+$/, '') || 'image';
  const url = URL.createObjectURL(rendered.blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name + (config.format === 'png' ? '' : '_q' + config.quality) + '.' + extension;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
async function drain() {
  if (busy || !queued || queueTimer !== null || !source) return;
  queued = false;
  busy = true;
  const version = revision;
  const file = source.file;
  const config = settings();
  const action = intent;
  const stillCurrent = () => revision === version && source?.file === file;
  try {
    if (action?.kind === 'fit') {
      report('Подбор качества под лимит…');
      const fitted = await execute({ kind: 'fit', file, settings: config, full: true, target: action.target });
      if (!stillCurrent()) return;
      setRange('quality', fitted.quality);
      clearAnalysis();
      applyResult(fitted, config, version);
      report(fitted.hit
        ? 'Качество ' + fitted.quality + '% · ' + formatBytes(fitted.blob.size)
        : 'Лимит недостижим с текущими настройками · ' + formatBytes(fitted.blob.size), !fitted.hit);
    } else if (action?.kind === 'download') {
      report('Подготовка файла…');
      const rendered = result?.version === version && result.exact
        ? result : await execute({ kind: 'render', file, settings: config, full: true });
      if (!stillCurrent()) return;
      if (result !== rendered) {
        clearAnalysis();
        applyResult(rendered, config, version);
      }
      save(rendered, config);
      report('');
    } else if (result?.version !== version || (!liveAdjustment && !result.exact)) {
      const rendered = await execute({
        kind: 'render', file, settings: config,
        full: !liveAdjustment
      });
      if (!stillCurrent()) return;
      clearAnalysis();
      applyResult(rendered, config, version);
      report('');
    }
    if (stillCurrent() && needsAnalysis() && !liveAdjustment && !analysis && result) {
      const measured = await execute({ kind: 'analyze', file, blob: result.blob });
      if (stillCurrent()) applyAnalysis(measured);
    }
  } catch (error) {
    if (stillCurrent() && error.message !== 'cancelled') {
      if (result?.version !== version || !result.exact) $('stat-result').textContent = '—';
      report(error.message || 'Ошибка обработки изображения.', true);
    }
  } finally {
    busy = false;
    taskId = 0;
    if (intent === action) intent = null;
    syncActions();
    if (queued && queueTimer === null) drain();
  }
}

async function loadFile(file, demo = false) {
  if (!file) return;
  const request = ++loading;
  const url = URL.createObjectURL(file);
  const image = new Image();
  image.src = url;
  report('Чтение файла…');
  try {
    await image.decode();
    if (request !== loading) {
      URL.revokeObjectURL(url);
      return;
    }
  } catch {
    URL.revokeObjectURL(url);
    if (request === loading) report('Не удалось открыть этот файл. Выберите JPG, PNG, WebP или BMP.', true);
    return;
  }
  if (originalURL) URL.revokeObjectURL(originalURL);
  if (result) URL.revokeObjectURL(result.url);
  originalURL = url;
  originalImg.src = url;
  inspectedResult.removeAttribute('src');
  result = null;
  source = { file, width: image.naturalWidth, height: image.naturalHeight };
  split = .5;
  setSplit(.5);
  lensPoint = { x: .5, y: .5 };
  lockLens(false);
  $('empty').hidden = true;
  frame.hidden = false;
  frame.style.setProperty('--ratio', source.width / source.height);
  scene.parentElement.style.setProperty('--ratio', source.width / source.height);
  $('mobile-name').hidden = demo;
  $('mobile-name').textContent = $('file-name').textContent = file.name;
  $('file-name').title = file.name;
  $('file-info').textContent = (demo ? 'Пример · ' : '') + source.width + ' × ' + source.height + ' px';
  $('stat-original').textContent = formatBytes(file.size);
  $('stat-result').textContent = $('stat-change').textContent = '—';
  $('sample-credit').hidden = !demo;
  settingsChanged();
  requestRender(0);
}
$('open-file').onclick = () => $('file-input').click();
$('file-input').onchange = event => {
  loadFile(event.target.files[0]);
  event.target.value = '';
};
window.addEventListener('dragover', event => {
  if (!event.dataTransfer.types.includes('Files')) return;
  event.preventDefault();
  $('drop-zone').classList.add('drop-active');
});
window.addEventListener('dragleave', event => {
  if (!event.relatedTarget) $('drop-zone').classList.remove('drop-active');
});
window.addEventListener('drop', event => {
  if (!event.dataTransfer.types.includes('Files')) return;
  event.preventDefault();
  $('drop-zone').classList.remove('drop-active');
  loadFile(event.dataTransfer.files[0]);
});
document.querySelector('.formats').onchange = $('restore').onchange = settingsChanged;
$('reset').onclick = () => {
  for (const [id, , , , value] of ranges) setRange(id, value);
  $('restore').checked = false;
  $('target-form').reset();
  if (loupeEnabled) $('loupe-toggle').click();
  for (const id of ['zoom', 'lens-size']) {
    $(id).value = $(id).defaultValue;
    $(id).oninput();
  }
  $('lens-source').selectedIndex = 0;
  $('lens-grid').checked = true;
  $('lens-smooth').checked = false;
  lensPoint = { x: .5, y: .5 };
  document.querySelector('input[value="jpeg"]').checked = true;
  setSplit(.5);
  setView('vertical');
  settingsChanged();
};
window.addEventListener('paste', event => {
  const file = [...event.clipboardData.files].find(item => item.type.startsWith('image/'));
  if (!file) return;
  event.preventDefault();
  loadFile(file);
});
$('reset-effects').onclick = () => {
  for (const [id, , , , value, , group] of ranges) if (group !== 'compression') setRange(id, value);
  $('restore').checked = false;
  settingsChanged();
};
$('target-form').onsubmit = event => {
  event.preventDefault();
  const target = Number($('target-kb').value) * 1024;
  if (target > 0 && !$('find-quality').disabled) {
    intent = { kind: 'fit', target };
    syncActions();
    requestRender();
  }
};
$('save-file').onclick = () => {
  intent = { kind: 'download' };
  syncActions();
  requestRender();
};
const viewer = document.querySelector('.viewer');
$('expand').onclick = () => {
  const expanded = viewer.classList.toggle('expanded');
  document.querySelector('.masthead').inert = document.querySelector('.sidebar').inert = expanded;
  const button = $('expand');
  button.title = expanded ? 'Свернуть фото (Esc)' : 'Развернуть фото';
  button.setAttribute('aria-label', button.title);
  button.setAttribute('aria-pressed', expanded);
  button.replaceChildren(icon(expanded ? 'collapse' : 'expand'));
};
window.addEventListener('keydown', event => {
  if (event.key === 'Escape' && viewer.classList.contains('expanded')) {
    $('expand').click();
    $('expand').focus();
  }
  if ((event.ctrlKey || event.metaKey) && event.code === 'KeyO') {
    event.preventDefault();
    $('file-input').click();
  }
});

function selectTab(button, focus = false) {
  for (const tab of tabs) {
    tab.setAttribute('aria-selected', tab === button);
    tab.tabIndex = tab === button ? 0 : -1;
    $(tab.getAttribute('aria-controls')).hidden = tab !== button;
  }
  if (focus) button.focus();
  if (needsAnalysis()) requestRender();
}
tabs.forEach((tab, index) => {
  tab.onclick = () => selectTab(tab);
  tab.onkeydown = event => {
    const next = { ArrowRight: (index + 1) % tabs.length, ArrowLeft: (index + tabs.length - 1) % tabs.length, Home: 0, End: tabs.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    selectTab(tabs[next], true);
  };
});

function refreshView() {
  let current = spaceHeld ? 'original' : view;
  if (!result || (current === 'heatmap' && !analysis)) current = 'original';
  frame.dataset.view = current;
  const separated = current === 'vertical' || current === 'horizontal';
  const url = current === 'heatmap' ? analysis?.url : result?.url;
  if (url && resultImg.getAttribute('src') !== url) resultImg.src = url;
  if (!url) resultImg.removeAttribute('src');
  resultImg.hidden = !url;
  $('label-original').hidden = !(separated || current === 'original');
  $('label-result').hidden = current === 'original';
  $('label-result').textContent = current === 'heatmap' ? 'Карта потерь'
    : (labels[result?.format] || '') + (result?.exact === false ? ' · предпросмотр' : '');
  divider.hidden = !separated || loupeEnabled;
  divider.setAttribute('aria-orientation', current === 'horizontal' ? 'vertical' : 'horizontal');
  syncSplitLabels();
  renderLensSoon();
}
function syncSplitLabels() {
  const mode = frame.dataset.view;
  if (mode !== 'vertical' && mode !== 'horizontal') return;
  const extent = mode === 'vertical' ? frame.clientWidth : frame.clientHeight;
  const space = mode === 'vertical' ? 92 : 46;
  $('label-original').hidden = split * extent < space;
  $('label-result').hidden = (1 - split) * extent < (mode === 'vertical' && !result?.exact ? 172 : space);
}
function setView(mode) {
  view = mode;
  for (const button of viewButtons) button.setAttribute('aria-pressed', button.dataset.view === mode);
  if (needsAnalysis()) requestRender();
  refreshView();
}
for (const button of viewButtons) button.onclick = () => setView(button.dataset.view);
function setSplit(value) {
  split = Math.max(0, Math.min(1, value));
  frame.style.setProperty('--split', split * 100 + '%');
  divider.setAttribute('aria-valuenow', Math.round(split * 100));
  syncSplitLabels();
}
function moveSplit(event) {
  const rect = frame.getBoundingClientRect();
  setSplit(frame.dataset.view === 'vertical'
    ? (event.clientX - rect.left) / rect.width : (event.clientY - rect.top) / rect.height);
}
divider.onpointerdown = event => {
  if (event.button !== 0) return;
  divider.setPointerCapture(event.pointerId);
  moveSplit(event);
};
divider.onpointermove = event => {
  if (divider.hasPointerCapture(event.pointerId)) moveSplit(event);
};
divider.onkeydown = event => {
  const next = { ArrowLeft: split - .02, ArrowUp: split - .02, ArrowRight: split + .02, ArrowDown: split + .02, Home: 0, End: 1 }[event.key];
  if (next === undefined) return;
  event.preventDefault();
  setSplit(next);
};
window.addEventListener('keydown', event => {
  if (event.code !== 'Space' || !source || event.target.closest('button,input,select,textarea,a,summary')) return;
  event.preventDefault();
  if (!spaceHeld) { spaceHeld = true; refreshView(); }
});
function unholdSpace() {
  if (spaceHeld) { spaceHeld = false; refreshView(); }
}
window.addEventListener('keyup', event => { if (event.code === 'Space') unholdSpace(); });
window.addEventListener('blur', unholdSpace);

const lens = $('lens');
const marker = $('marker');
const lensCanvas = $('lens-canvas');
const lensContext = lensCanvas.getContext('2d');
const inspectedResult = new Image();
let loupeEnabled = false;
let loupeLocked = false;
let lensPoint = { x: .5, y: .5 };
let lensPointer = null;
let lensFrame = 0;
const bounded = value => Math.max(0, Math.min(.999999, value));

function lockLens(locked) {
  loupeLocked = locked;
  $('lens-lock').setAttribute('aria-pressed', locked);
  $('lens-lock').textContent = locked ? 'Открепить' : 'Закрепить';
}
$('loupe-toggle').onclick = () => {
  loupeEnabled = !loupeEnabled;
  $('loupe-toggle').setAttribute('aria-pressed', loupeEnabled);
  $('loupe-options').hidden = !loupeEnabled;
  frame.dataset.loupe = loupeEnabled ? 'on' : 'off';
  if (!loupeEnabled) lockLens(false);
  refreshView();
};
$('lens-lock').onclick = () => lockLens(!loupeLocked);
for (const [id, unit] of [['zoom', '×'], ['lens-size', ' px']]) {
  const input = $(id);
  const output = $(id + '-value');
  const update = () => { updateRange(input); output.value = input.value + unit; renderLensSoon(); };
  input.oninput = update;
  update();
}
for (const id of ['lens-source', 'lens-grid', 'lens-smooth']) $(id).onchange = renderLensSoon;

function pointAt(event) {
  const rect = frame.getBoundingClientRect();
  lensPoint = {
    x: bounded((event.clientX - rect.left) / rect.width),
    y: bounded((event.clientY - rect.top) / rect.height)
  };
  renderLensSoon();
}
frame.addEventListener('pointerdown', event => {
  if (!loupeEnabled || loupeLocked || lensPointer !== null || event.button !== 0) return;
  lensPointer = event.pointerId;
  frame.setPointerCapture(event.pointerId);
  pointAt(event);
});
frame.addEventListener('pointermove', event => {
  if (!loupeEnabled || loupeLocked) return;
  if ((lensPointer === null && event.pointerType === 'mouse') || lensPointer === event.pointerId) pointAt(event);
});
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  frame.addEventListener(name, event => {
    if (lensPointer === event.pointerId) lensPointer = null;
  });
}
frame.onkeydown = event => {
  if (!loupeEnabled || !source || event.target !== frame) return;
  const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key];
  if (!direction) return;
  event.preventDefault();
  const step = event.shiftKey ? 10 : 1;
  lensPoint.x = bounded(lensPoint.x + step * direction[0] / source.width);
  lensPoint.y = bounded(lensPoint.y + step * direction[1] / source.height);
  renderLensSoon();
};

function paintLensPane(image, left, paneWidth, height, zoom, center, smooth) {
  if (!image.complete || !image.naturalWidth) return;
  const ctx = lensContext;
  const sx = image.naturalWidth / (source.width * zoom);
  const sy = image.naturalHeight / (source.height * zoom);
  const cropX = center.x * image.naturalWidth - paneWidth * sx / 2;
  const cropY = center.y * image.naturalHeight - height * sy / 2;
  const x = Math.max(0, cropX);
  const y = Math.max(0, cropY);
  const w = Math.min(image.naturalWidth, cropX + paneWidth * sx) - x;
  const h = Math.min(image.naturalHeight, cropY + height * sy) - y;
  if (w <= 0 || h <= 0) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, 0, paneWidth, height);
  ctx.clip();
  ctx.imageSmoothingEnabled = smooth;
  ctx.drawImage(image, x, y, w, h, left + (x - cropX) / sx, (y - cropY) / sy, w / sx, h / sy);
  if ($('lens-grid').checked && Math.min(1 / sx, 1 / sy) >= 6) {
    ctx.strokeStyle = '#e0ead455';
    ctx.lineWidth = .65;
    ctx.beginPath();
    for (let col = Math.ceil(x); col <= x + w; col++) {
      const px = left + (col - cropX) / sx;
      ctx.moveTo(px, (y - cropY) / sy);
      ctx.lineTo(px, (y + h - cropY) / sy);
    }
    for (let row = Math.ceil(y); row <= y + h; row++) {
      const py = (row - cropY) / sy;
      ctx.moveTo(left + (x - cropX) / sx, py);
      ctx.lineTo(left + (x + w - cropX) / sx, py);
    }
    ctx.stroke();
  }
  ctx.strokeStyle = '#f5f8f4';
  ctx.lineWidth = 1;
  ctx.beginPath();
  const cx = left + paneWidth / 2;
  const cy = height / 2;
  ctx.moveTo(cx - 4, cy);
  ctx.lineTo(cx + 4, cy);
  ctx.moveTo(cx, cy - 4);
  ctx.lineTo(cx, cy + 4);
  ctx.stroke();
  ctx.restore();
}

function renderLensSoon() {
  if (!lensFrame) lensFrame = requestAnimationFrame(renderLens);
}
function lensSource() {
  const selected = $('lens-source').value;
  if (selected !== 'visible') return selected;
  const mode = frame.dataset.view;
  if (mode === 'vertical') return lensPoint.x < split ? 'original' : 'result';
  if (mode === 'horizontal') return lensPoint.y < split ? 'original' : 'result';
  return mode;
}
function renderLens() {
  lensFrame = 0;
  lens.hidden = marker.hidden = !loupeEnabled || !source;
  if (lens.hidden) return;
  const sceneRect = scene.getBoundingClientRect();
  const rect = frame.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const zoom = Number($('zoom').value);
  const width = Math.max(1, Math.min(Number($('lens-size').value), Math.floor(sceneRect.width) - 2));
  const height = Math.max(1, Math.min(Math.round(width * .66), Math.floor(sceneRect.height) - 24));
  const ratio = Math.min(devicePixelRatio || 1, 2);
  const deviceWidth = Math.round(width * ratio);
  const deviceHeight = Math.round(height * ratio);
  if (lensCanvas.width !== deviceWidth) lensCanvas.width = deviceWidth;
  if (lensCanvas.height !== deviceHeight) lensCanvas.height = deviceHeight;
  lens.style.width = width + 'px';
  lens.style.left = (rect.left - sceneRect.left + rect.width * lensPoint.x > sceneRect.width / 2 ? 0 : sceneRect.width - width) + 'px';
  lens.style.top = (rect.top - sceneRect.top + rect.height * lensPoint.y > sceneRect.height / 2
    ? 0 : Math.max(0, sceneRect.height - height - 23)) + 'px';
  lensCanvas.style.height = height + 'px';
  marker.style.left = lensPoint.x * 100 + '%';
  marker.style.top = lensPoint.y * 100 + '%';
  const x = Math.floor(lensPoint.x * source.width);
  const y = Math.floor(lensPoint.y * source.height);
  const coordinates = 'x ' + x + ' · y ' + y;
  if ($('lens-coords').value !== coordinates) $('lens-coords').value = coordinates;
  const center = { x: (x + .5) / source.width, y: (y + .5) / source.height };
  const ctx = lensContext;
  ctx.setTransform(deviceWidth / width, 0, 0, deviceHeight / height, 0, 0);
  ctx.fillStyle = '#131d17';
  ctx.fillRect(0, 0, width, height);
  const mode = result ? lensSource() : 'original';
  const smooth = $('lens-smooth').checked;
  const outputLabel = result?.exact ? 'Результат' : 'Предпросмотр';
  let captions;
  if (mode === 'both') {
    const half = width / 2;
    paintLensPane(originalImg, 0, half, height, zoom, center, smooth);
    paintLensPane(inspectedResult, half, half, height, zoom, center, smooth);
    ctx.fillStyle = '#d9ead5';
    ctx.fillRect(half, 0, 1, height);
    captions = ['Оригинал', outputLabel];
  } else {
    const image = mode === 'original' ? originalImg : mode === 'heatmap' ? resultImg : inspectedResult;
    paintLensPane(image, 0, width, height, zoom, center, smooth);
    captions = [mode === 'original' ? 'Оригинал' : mode === 'heatmap' ? 'Карта потерь' : outputLabel, zoom + '×'];
  }
  const caption = $('lens-caption');
  if (caption.dataset.signature !== captions.join('|')) {
    caption.dataset.signature = captions.join('|');
    caption.replaceChildren(...captions.map(text => {
      const span = document.createElement('span');
      span.textContent = text;
      return span;
    }));
  }
}
for (const image of [originalImg, resultImg, inspectedResult]) image.addEventListener('load', renderLensSoon);
new ResizeObserver(() => { syncSplitLabels(); renderLensSoon(); }).observe(scene);
// Keep native keyboard controls and give touch the entire height of the track.
for (const input of document.querySelectorAll('input[type="range"]')) {
  function slide(event) {
    const rect = input.getBoundingClientRect();
    const proportion = Math.max(0, Math.min(1, (event.clientX - rect.left - 10) / (rect.width - 20)));
    const min = Number(input.min);
    const step = Number(input.step || 1);
    const value = min + Math.round(proportion * (Number(input.max) - min) / step) * step;
    const before = input.value;
    input.value = value;
    if (input.value !== before) input.dispatchEvent(new Event('input', { bubbles: true }));
  }
  input.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse' || !event.isPrimary || input.disabled) return;
    event.preventDefault();
    input.setPointerCapture(event.pointerId);
    slide(event);
  });
  input.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse' && input.hasPointerCapture(event.pointerId)) slide(event);
  });
  for (const eventName of ['pointerup', 'pointercancel']) {
    input.addEventListener(eventName, event => {
      if (event.pointerType === 'mouse' || !input.hasPointerCapture(event.pointerId)) return;
      if (eventName === 'pointerup') slide(event);
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }
}
syncActions();
const demoBytes = Uint8Array.from(atob(sampleJpeg), character => character.charCodeAt(0));
loadFile(new File([demoBytes], 'fern.jpg', { type: 'image/jpeg' }), true);
