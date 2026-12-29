import { cubaStamp, cubaDay } from './cuba-time.js';
import { installReturnTime } from './return-time.js';
import { interpret, reportLabel, manualReading } from './interpret.js';
let latestLocal = {},
  currentGrid = null,
  offlineGrid = false,
  busyGrid = false;
import { municipalities, circuits, normalize } from './municipios.js';
const $ = (id) => document.getElementById(id);
const get = (k, d) => {
  try {
    return JSON.parse(localStorage.getItem(k)) ?? d;
  } catch {
    return d;
  }
};
const put = (k, v) => localStorage.setItem(k, JSON.stringify(v));
for (const m of municipalities) {
  const o = document.createElement('option');
  o.value = o.textContent = m;
  $('municipality').append(o);
}
const fromLink = new URL(location.href).searchParams.get('municipality');
const linkedZone = new URL(location.href).searchParams.get('zone') || '';
const saved = municipalities.includes(fromLink)
  ? { municipality: fromLink, zone: /^[\p{L}\p{N} .()\-]{2,80}$/u.test(linkedZone) ? linkedZone : '' }
  : get('zone', {});
$('municipality').value = municipalities.includes(saved.municipality)
  ? saved.municipality
  : municipalities[0];
let device = get('device', null);
if (!device) {
  device = crypto.randomUUID();
  put('device', device);
}
const selection = () => ({ municipality: $('municipality').value, zone: $('zone').value });
const returnTime = installReturnTime(selection);
const key = (p) => 'status:v3:' + p.municipality + ':' + normalize(p.zone);
$('my-id').textContent =
  'Mi dispositivo · ' +
  device.slice(0, 8) +
  ' · Comparte este código con el administrador si vas a colaborar.';
let manualTimer;
function display(s, cached = false) {
  clearTimeout(manualTimer);
  const banner = $('reading-source');
  banner.hidden = !cached && !s.snapshot;
  banner.textContent =
    (cached ? 'Copia sin confirmar' : 'Actualización de GitHub') +
    (s.serverTime ? ' · ' + cubaStamp(s.serverTime) : ' · Sin datos guardados');
  if (s.snapshot && !cached) {
    const remaining =
      Math.min(
        s.snapshot + 1800000,
        ...(s.manual || []).map((x) => x.expires).filter((t) => t > Date.now()),
      ) - Date.now();
    if (remaining <= 0) return display(s, true);
    manualTimer = setTimeout(() => {
      display(s, true);
      consult();
    }, remaining + 80);
  }
  if (s.manual && !cached && !s.snapshot) {
    const delay = Math.min(...s.manual.map((x) => x.expires)) - s.serverTime;
    if (delay > 0) manualTimer = setTimeout(() => consult(), delay + 250);
  }
  showCorrection();
  const areas = s.barrios || [],
    menu = $('barrio'),
    keyArea = 'barrio:' + selection().zone;
  $('neighborhood').hidden = !areas.length;
  menu.replaceChildren(
    new Option('Sin especificar', ''),
    ...areas.map((a) => new Option(a.name, a.name)),
  );
  menu.value = get(keyArea, '');
  if (menu.selectedIndex < 0) menu.value = '';
  function nearby() {
    const a = areas.find((x) => x.name === menu.value);
    $('nearby').textContent = a
      ? a.observed
        ? (cached ? 'Último aviso guardado' : 'Último aviso del barrio') +
          ' · ' +
          (a.state === 'on' ? 'Con luz' : 'Sin luz') +
          ' · ' +
          cubaStamp(a.observed)
        : 'Sin avisos recientes del barrio.'
      : 'El barrio se incluirá en tu reporte si lo eliges.';
  }
  menu.onchange = () => {
    put(keyArea, menu.value);
    nearby();
  };
  nearby();
  returnTime.show(s, cached);
  showOfficialStatus(s.official, cached);
  latestLocal = cached ? {} : s;
  renderBalance();
  const general = !selection().zone;

  $('status').dataset.state = s.state === 'pending' ? (s.on ? 'on' : 'off') : s.state;
  $('state').textContent =
    (cached ? 'Último dato guardado · ' : '') +
    (!general && s.state === 'mixed' ? 'Reportes contradictorios' : reportLabel(s));
  $('detail').textContent =
    `${s.on || 0} con luz   ·   ${s.off || 0} sin luz` +
    (s.latest ? '\nÚltimo aviso · ' + cubaStamp(s.latest) : '') +
    (s.confidence === 'high'
      ? ' · Coincidencia alta'
      : s.state === 'pending' && s.threshold
        ? ' · Por confirmar. Se necesitan ' + s.threshold + ' dispositivos coincidentes'
        : '') +
    (cached ? ' · copia guardada, puede estar desactualizada' : '');
  if (s.manual) {
    const info = manualReading(s, cached || s.snapshot ? Date.now() : s.serverTime);
    $('state').textContent = (cached ? 'Copia guardada · ' : '') + info.title;
    $('status').dataset.state = info.state;
    $('detail').textContent =
      info.detail +
      ' · ' +
      cubaStamp(s.latest) +
      '\nVecinos · ' +
      s.on +
      ' con luz · ' +
      s.off +
      ' sin luz';
  }
  $('scope').textContent = general
    ? 'Reporta lo que ocurre en tu zona de San Germán.'
    : 'Tu reporte será para ' + $('zone').selectedOptions[0].textContent;
}
function showOfficialStatus(data, cached = false) {
  const el = $('official-status');
  el.replaceChildren();
  const add = (text, cls = 'sub') => {
    const p = document.createElement('p');
    p.className = cls;
    p.textContent = text;
    el.append(p);
    return p;
  };
  if (!data?.observed) {
    add('No hay un parte interpretable para consultar.');
    return;
  }
  const mismatch = data.state === 'time_unverified';
  const old = cached || mismatch || data.state === 'stale' || Date.now() - data.observed > 3 * 3600000;
  const format = (t) => cubaStamp(t);
  add(
    mismatch
      ? 'Hora del parte sin verificar: estado actual sin confirmar'
      : old
        ? 'Parte anterior: estado actual sin confirmar'
        : data.outages.length
          ? 'Apagones informados oficialmente'
          : 'Sin apagones identificados en el parte; no confirma que haya luz',
    'official-title ' + (old ? '' : data.outages.length ? 'official-off' : ''),
  );
  add(
    'Datos al ' +
      format(data.observed) +
      (data.published && data.published !== data.observed
        ? ' · Parte de ' + format(data.published)
        : '') +
      (cached ? ' · copia guardada' : ''),
  );
  const names = circuits[selection().municipality] || [];
  const title = (z) => names.find((n) => normalize(n) === z) || z;
  for (const item of data.outages)
    add(
      title(item.zone) +
        ' · ' +
        Math.floor(item.minutes / 60) +
        ' h ' +
        (item.minutes % 60) +
        ' min sin servicio al cierre',
      'official-row',
    );
  if (data.notListed?.length)
    add(
      'Ya no figuran en el último parte: ' +
        data.notListed.map(title).join(', ') +
        '. El parte no especifica la hora de regreso.',
    );
  add('Cobertura parcial; un circuito sin mencionar no equivale a servicio restablecido.');
  if (data.url) {
    const a = document.createElement('a');
    a.href = data.url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = 'Ver parte original';
    el.append(a);
  }
}
function fillZones(m, preferred = '', extra = []) {
  const el = $('zone');
  el.replaceChildren(new Option('Vista general · No sé mi circuito', ''));
  const known = new Map();
  for (const name of [...(circuits[m] || []), ...extra, ...(preferred ? [preferred] : [])]) {
    const k = normalize(name);
    if (k && !known.has(k)) known.set(k, name);
  }
  for (const [k, name] of known) el.add(new Option(name, k));
  el.value = normalize(preferred);
  $('catalog-note').textContent = known.size
    ? 'Si no sabes tu circuito, usa la vista general.'
    : 'Aún no hay circuitos catalogados aquí. Consulta o reporta por municipio.';
}
async function loadZones(m, preferred = '') {
  fillZones(m, preferred, get('zones:' + m, []));
  try {
    const r = await fetch('/api/zones?' + new URLSearchParams({ municipality: m }));
    if (!r.ok) throw Error();
    const list = await r.json();
    put('zones:' + m, list);
    if ($('municipality').value === m) fillZones(m, $('zone').value, list);
  } catch {}
}
function restoreSelection() {
  const cached = get(key(selection()), null);
  if (cached || !navigator.onLine) display(cached || { state: 'unknown' }, true);
  else display({ state: 'unknown' });
}
let consultSeq = 0;
async function consult() {
  const p = selection(),
    seq = ++consultSeq;
  put('zone', p);
  try {
    const r = await fetch('/api/status?' + new URLSearchParams(p), { cache: 'no-store' });
    if (!r.ok) throw Error();
    const data = await r.json();
    if (seq !== consultSeq || key(selection()) !== key(p)) return;
    const previous = get(key(p), null);
    if (previous?.serverTime > data.serverTime) {
      display(previous, true);
      return;
    }
    put(key(p), data);
    display(data);
    window.dispatchEvent(new CustomEvent('luz:status', { detail: { ...p, data } }));
  } catch {
    if (seq === consultSeq && key(selection()) === key(p)) {
      display(get(key(p), { state: 'unknown' }), true);
    }
  }
}
const pendingHere = () => get('pending', []).filter((x) => municipalities.includes(x.municipality));
let flushing = false;
async function flush() {
  if (flushing) return;
  flushing = true;
  try {
    while (pendingHere().length) {
      const p = pendingHere()[0];
      let r;
      try {
        r = await fetch('/api/report', {
          method: 'POST',
          headers: { 'content-type': 'text/plain' },
          body: JSON.stringify(p),
        });
      } catch {
        break;
      }
      const ack = await r.json().catch(() => null);
      if (!((r.ok && ack?.ok === true) || (ack?.error && [400, 403, 409].includes(r.status)))) break;
      {
        put(
          'pending',
          get('pending', []).filter((x) => x.id !== p.id),
        );
        if (r.ok) put('last9', { ...p, sent: Date.now() });
        if (!r.ok) $('feedback').textContent = 'Un reporte inválido o vencido fue descartado.';
      }
    }
  } finally {
    flushing = false;
  }
  const n = pendingHere().length;
  if (n)
    $('feedback').textContent =
      `${n} pendiente(s) en este teléfono. Se reintentará al recuperar la conexión con el servidor.`;
  else if (
    $('feedback').textContent.includes('enviando') ||
    $('feedback').textContent.includes('pendiente')
  )
    $('feedback').textContent = 'Reporte enviado. Gracias por avisar.';
  showCorrection();
  await consult();
}
function ownLast() {
  const p = pendingHere().at(-1) || get('last9', null);
  if (!p || p.device !== device || key(selection()) !== key(p) || Date.now() - p.observed > 900000)
    return null;
  return p;
}
function showCorrection() {
  const p = ownLast();
  $('correct').hidden = !p;
  if (p)
    $('correct').textContent =
      'Corregir mi reporte de las ' + cubaStamp(p.observed).split(',').at(-1).trim();
}
setInterval(showCorrection, 15000);
$('correct').onclick = async () => {
  const p = ownLast();
  if (!p || flushing) {
    $('feedback').textContent = 'Espera a que termine el envío y vuelve a intentarlo.';
    showCorrection();
    return;
  }
  const state = p.state === 'on' ? 'off' : 'on';
  if (
    !confirm(
      '¿Cambiar el último reporte a «' +
        (state === 'on' ? 'Hay luz' : 'Sin luz') +
        '» y conservar su hora original?',
    )
  )
    return;
  if (!p.sent) {
    put(
      'pending',
      get('pending', []).map((x) => (x.id === p.id ? { ...x, state } : x)),
    );
    $('feedback').textContent = 'Corregido en el teléfono. Pendiente de enviar.';
    flush();
    return;
  }
  $('correct').disabled = true;
  try {
    const r = await fetch('/api/correct', {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({ id: p.id, device, state }),
    });
    const result = await r.json();
    if (!r.ok) {
      $('feedback').textContent = result.error;
      return;
    }
    put('last9', { ...p, state });
    $('feedback').textContent = 'Reporte corregido. Se conservó la hora original.';
    await consult();
  } catch {
    $('feedback').textContent = 'No se pudo confirmar la corrección. Vuelve a intentarlo con conexión.';
  } finally {
    $('correct').disabled = false;
    showCorrection();
  }
};
function report(state) {
  const p = selection();
  put('zone', p);
  const pending = get('pending', []);
  if (pendingHere().length >= 30) {
    $('feedback').textContent = 'Hay 30 reportes en espera. Vuelve a conectarte antes de enviar más.';
    return;
  }
  if (state === 'on') returnTime.clear();
  pending.push({
    ...p,
    barrio: $('barrio').value,
    state,
    device,
    id: crypto.randomUUID(),
    observed: Date.now(),
  });
  put('pending', pending);
  $('feedback').textContent = 'Reporte guardado; enviando…';
  flush();
}
function showOfficial(items, cached = false) {
  const el = $('official');
  el.replaceChildren();
  if (cached) {
    const p = document.createElement('p');
    p.textContent = 'Copia guardada; puede estar desactualizada.';
    el.append(p);
  }
  if (!items.length) {
    const p = document.createElement('p');
    p.textContent = 'Aún no hay partes sincronizados.';
    el.append(p);
  }
  for (const item of items) {
    const d = document.createElement('article');
    d.className = 'post';
    const p = document.createElement('p');
    p.textContent = item.body;
    const a = document.createElement('a');
    a.textContent = 'Ver publicación original';
    a.href = item.url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    const meta = document.createElement('strong');
    meta.textContent =
      {
        nacional: 'Parte nacional · SEN',
        provincial: 'Circuitos de Urbano Noris',
        comunicado: 'Comunicado',
      }[item.kind] || 'Comunicado';
    const stamp = document.createElement('small');
    stamp.textContent =
      (item.published ? 'Hora del parte · ' : 'Descarga · ') + cubaStamp(item.published || item.fetched);
    d.append(meta, stamp, p, a);
    el.append(d);
  }
}
async function official() {
  try {
    const savedBulletins = get('officialSG', []);
    if (savedBulletins.length) showOfficial(savedBulletins, true);
    const r = await fetch('/api/official');
    if (!r.ok) throw Error();
    const data = await r.json();
    put('officialSG', data);
    showOfficial(data);
  } catch {
    showOfficial(get('officialSG', []), true);
  }
}
$('consult').onclick = consult;
$('on').onclick = () => report('on');
$('off').onclick = () => report('off');
$('refresh').onclick = () => {
  loadGrid();
  official();
  consult();
};
$('zone').onchange = () => {
  $('feedback').textContent = '';
  restoreSelection();
  consult();
};
$('municipality').onchange = () => {
  $('feedback').textContent = '';
  loadZones($('municipality').value);

  restoreSelection();
  consult();
};
window.addEventListener('offline', () => display(get(key(selection()), { state: 'unknown' }), true));
window.addEventListener('online', () => {
  flush();
  if (!$('tab-news').hidden) official();
  loadZones($('municipality').value, $('zone').value);
});
if ('serviceWorker' in navigator && !navigator.userAgent.includes('LlegoLaLuz/')) {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener(
    'controllerchange',
    () => {
      if (hadController) location.reload();
    },
    { once: true },
  );
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(console.warn);
}
loadZones($('municipality').value, saved.municipality === municipalities[0] ? saved.zone || '' : '');
currentGrid = get('grid6', null);
offlineGrid = true;
restoreSelection();
consult();
if (pendingHere().length) flush();

$('save-power').checked = get('lowPower', false);
$('save-power').onchange = () => put('lowPower', $('save-power').checked);
let lastCheck = Date.now();
setInterval(() => {
  if (!document.hidden && navigator.onLine) {
    if ($('save-power').checked && Date.now() - lastCheck < 599000) return;
    lastCheck = Date.now();
    if (pendingHere().length) flush();
    else consult();
    window.dispatchEvent(new Event('luz:tick'));
  }
}, 120000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    consult();
    window.dispatchEvent(new Event('luz:tick'));
  }
});

function renderBalance() {
  const sync = currentGrid?.sync;
  $('sync9').textContent =
    (offlineGrid || !navigator.onLine ? 'Copia guardada · ' : '') +
    (sync?.finished
      ? 'Última consulta · ' +
        cubaStamp(sync.finished) +
        ' · UNE ' +
        (sync.national ? '✓' : 'sin actualizar') +
        ' · Holguín ' +
        (sync.provincial ? '✓' : 'sin actualizar')
      : 'Sin consulta confirmada') +
    (currentGrid?.refreshing ? ' · Actualizando…' : '');
  const data = currentGrid?.national;
  const eligible = data && !offlineGrid && !data.stale && data.day === cubaDay(Date.now());
  const message = interpret(latestLocal, eligible ? data : null);
  $('analysis-local').textContent = message.local;
  $('national-message').textContent = message.context;
  $('balance-date').textContent = data
    ? (eligible ? 'Pronóstico del día' : 'Archivo · Sin vigencia confirmada') +
      ' · ' +
      data.day.split('-').reverse().join('/') +
      (data.manual ? ' · Carga manual' : '')
    : currentGrid?.refreshing
      ? 'Actualizando el parte de la UNE…'
      : 'Sin parte nacional verificable.';
  const numbers = $('balance-numbers');
  numbers.replaceChildren();
  numbers.hidden = !data;
  if (data) {
    const entries = [
      ['Demanda', data.demand],
      ['Disponible', data.supply],
      ['Déficit', data.gap],
    ];
    for (const [name, value] of entries) {
      const box = document.createElement('div'),
        num = document.createElement('strong'),
        cap = document.createElement('small');
      num.textContent = value + ' MW';
      cap.textContent = name;
      box.append(cap, num);
      numbers.append(box);
    }
    if (data.impact != null)
      $('balance-date').textContent += ' · Afectación prevista por la UNE: ' + data.impact + ' MW.';
    if (/^https:\/\/t\.me\/\w+\/\d+$/.test(data.origin)) {
      $('une-source').href = data.origin;
      $('une-source').textContent = 'Ver el parte nacional';
    } else {
      $('une-source').href = 'https://www.unionelectrica.cu/nota-informativa/';
      $('une-source').textContent = 'Consultar la UNE';
    }
  }
}
async function loadGrid(attempt = 0) {
  if (busyGrid) return;
  busyGrid = true;
  try {
    const r = await fetch('/api/grid');
    if (!r.ok) throw Error();
    currentGrid = await r.json();
    offlineGrid = false;
    if (currentGrid.national) put('grid6', currentGrid);
    if (currentGrid.refreshing && attempt < 4) {
      setTimeout(() => loadGrid(attempt + 1), [3500, 6000, 10000, 16000][attempt]);
    }
    if (attempt > 0 && (!currentGrid.refreshing || attempt === 4)) {
      consult();
      if (!$('tab-news').hidden) official();
    }
  } catch {
    offlineGrid = true;
    currentGrid = get('grid6', null);
  } finally {
    busyGrid = false;
    renderBalance();
  }
}
window.addEventListener('luz:tick', () => loadGrid());
window.addEventListener('online', () => loadGrid());
$('consult').addEventListener('click', () => loadGrid());
loadGrid();
