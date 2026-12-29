import { atTime } from './return-time.js';
import { mapReading } from './interpret.js';
import { cubaDay, cubaStamp } from './cuba-time.js';

import { municipalities, circuits } from './municipios.js';
const $ = (id) => document.getElementById(id),
  fmt = (t) => cubaStamp(t);
const androidApp = navigator.userAgent.includes('LlegoLaLuz/');
if (androidApp) {
  const installed = navigator.userAgent.split('LlegoLaLuz/')[1].split(' ')[0];
  $('install').closest('section').hidden = installed === '1.2.0-beta3';
  if (installed !== '1.2.0-beta3') {
    const update = document.createElement('p');
    update.textContent =
      'Actualización disponible · Versión 1.2.0-beta3. Descárgala desde la web en el navegador.';
    update.className = 'peak-alert';
    $('install').closest('section').prepend(update);
  }
  document
    .querySelectorAll('footer a[download],footer a[download]+br')
    .forEach((n) => (n.hidden = true));
  const nativeAlerts = !navigator.userAgent.includes('LlegoLaLuz/0.9.');
  $('native-note').hidden = nativeAlerts;
  $('android-alerts').hidden = !nativeAlerts;
  if (nativeAlerts) {
    const select = $('alert-zone');
    select.value = localStorage.getItem('alertZone') || '0';
    const run = (zone) => {
      location.href = 'llegolaluz://avisos?zona=' + zone;
    };
    $('enable-alert').onclick = () => {
      localStorage.setItem('alertZone', select.value);
      run(select.value);
    };
    $('stop-alert').onclick = () => run('off');
    $('try-alert').onclick = () => run('test');
    if (!navigator.userAgent.includes('LlegoLaLuz/1.0.0') && $('health-alert')) {
      $('health-alert').hidden = false;
      $('health-alert').onclick = () => run('status');
    }
  }
  $('web-push').hidden = true;
}
const sel = () => ({ municipality: $('municipality').value, zone: $('zone').value });
const read = (k, d) => {
  try {
    return JSON.parse(localStorage.getItem(k)) ?? d;
  } catch {
    return d;
  }
};
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));
let tab = 'home',
  last = null,
  installEvent = null;
async function api(path, body) {
  const r = await fetch(
    '/api/' + path,
    body
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : {},
  );
  if (!r.ok) throw Error((await r.json().catch(() => ({}))).error || 'No hay conexión');
  return r.json();
}
function node(tag, text, cls) {
  const n = document.createElement(tag);
  if (text !== undefined) n.textContent = text;
  if (cls) n.className = cls;
  return n;
}
const colors = {
  on: '#22c55e',
  off: '#ef4444',
  mixed: '#eab308',
  pending: '#eab308',
  unknown: '#9ca3af',
};
const labels = {
  on: 'Reportes de luz',
  off: 'Apagones reportados',
  mixed: 'Reportes mixtos',
  pending: 'Por confirmar',
  unknown: 'Sin datos recientes',
};
const town = municipalities[0];
const localFavorites = () => read('favorites4', []).filter((f) => f.municipality === town);
const choose = () => {
  $('zone').value = '';
  $('zone').dispatchEvent(new Event('change'));
  showTab('home');
  window.scrollTo(0, 0);
};
function drawMap(rows, cached) {
  const list = $('map-list');
  list.replaceChildren();
  const general = rows.find((r) => r.municipality === town && !r.zone);
  const result = mapReading(general || {});
  $('local-land').setAttribute('fill', colors[result.state]);
  $('map-status').textContent =
    (cached ? (general ? 'Copia guardada · ' : 'Sin actualizar · ') : '') + result.label;
  for (const [i, name] of circuits[town].entries()) {
    const key = name.toLowerCase();
    const row = general?.byCircuit?.find((r) => r.zone === key);
    const reading = mapReading(row || {});
    const button = node('button', undefined, 'map-row');
    const dot = node('span', String(i + 1), 'dot');
    dot.style.background = colors[reading.state];
    button.append(dot, node('span', 'Circuito ' + (i + 1)), node('small', reading.label));
    button.onclick = () => {
      $('zone').value = key;
      $('zone').dispatchEvent(new Event('change'));
      showTab('home');
      window.scrollTo(0, 0);
    };
    list.append(button);
  }
}
async function overview() {
  drawMap(read('overviewSG', []), true);
  try {
    const rows = await api('overview');
    save('overviewSG', rows);
    drawMap(rows);
  } catch {
    drawMap(read('overviewSG', []), true);
  }
}
let seq = 0;
async function comparison() {
  const root = $('comparison');
  let data,
    offline = false;
  try {
    data = await api('compare');
    save('comparison8', data);
  } catch {
    offline = true;
    data = read('comparison8', null);
  }
  root.replaceChildren();
  if (!data) {
    root.textContent = 'Comparación sin conexión disponible.';
    return;
  }
  root.append(node('p', (offline ? 'Copia guardada · ' : 'Actualizado · ') + fmt(data.now), 'sub'));
  const time = (ms) => Math.floor(ms / 3600000) + ' h ' + Math.floor((ms / 60000) % 60) + ' min';
  const grid = node('div', '', 'compare8');
  for (const [label, key] of [
    ['', 'zone'],
    ['Con luz', 'on'],
    ['Sin luz', 'off'],
    ['Sin datos', 'unknown'],
    ['Cortes hoy', 'cuts'],
    ['Más largo en 7 días', 'longest'],
    ['Aciertos', 'hits'],
  ]) {
    grid.append(node('span', label));
    for (const [i, r] of data.rows.entries())
      grid.append(
        node(
          'strong',
          key === 'zone'
            ? 'Circuito ' + (i + 1)
            : key === 'hits'
              ? r.total
                ? Math.round((100 * r.hits) / r.total) + ' % (' + r.hits + '/' + r.total + ')'
                : 'Sin evaluar'
              : key === 'cuts'
                ? String(r.cuts)
                : time(r[key]),
        ),
      );
  }
  root.append(grid);
  if (data.rows.every((r) => r.calendar)) calendar(root, data, time);
  if (data.rows.every((r) => r.scores)) {
    const stats = node('details', '');
    stats.append(node('summary', 'Promedios de 7, 15 y 30 días'));
    for (const [i, r] of data.rows.entries()) {
      stats.append(
        node('h3', 'Circuito ' + (i + 1)),
        node(
          'p',
          'Corte más largo en 30 días · ' + (r.monthLongest ? time(r.monthLongest) : 'Sin registro'),
        ),
      );
      for (const w of r.windows)
        stats.append(
          node(
            'p',
            w.days +
              ' días · ' +
              (w.known
                ? time(w.off / w.days) +
                  ' sin luz por día · ' +
                  Math.round((100 * w.known) / (w.days * 86400000)) +
                  ' % del tiempo cubierto'
                : 'Sin datos'),
            'sub',
          ),
        );
    }
    stats.append(
      node(
        'small',
        'Promedios de tiempo documentado. Los períodos sin datos pueden ocultar más horas de apagón.',
      ),
    );
    root.append(stats, node('h3', 'Historial frente al máximo provincial'));
    for (const [i, r] of data.rows.entries()) {
      const v = r.scores;
      root.append(node('strong', 'Circuito ' + (i + 1) + ' · ' + v.n + ' de 30 comparaciones'));
      if (v.n)
        for (const [k, label] of [
          ['standard', 'Historial'],
          ['alternative', 'Máximo'],
        ])
          root.append(
            node(
              'p',
              label +
                ' · Error medio de ' +
                v[k].mae +
                ' min · ' +
                v[k].hits +
                ' aciertos (' +
                Math.round((100 * v[k].hits) / v.n) +
                ' %)',
              'sub',
            ),
          );
      root.append(
        node(
          'p',
          v.n < 15
            ? 'Faltan ' +
                (15 - v.n) +
                (v.n === 14 ? ' comparación.' : ' comparaciones.') +
                ' Cada corte necesita dos pronósticos y un regreso confirmado.'
            : v.standard.mae === v.alternative.mae
              ? 'Mismo error medio.'
              : 'Menor error medio · ' +
                (v.standard.mae < v.alternative.mae ? 'Historial' : 'Máximo provincial'),
          'sub',
        ),
      );
    }
    root.append(
      node(
        'small',
        'Se comparan las dos primeras estimaciones simultáneas de cada apagón con su regreso confirmado. Con 15 comparaciones se usa el método con menor error medio. En cortes conjuntos el máximo debe ganar en ambos circuitos y coincidir en hora.',
      ),
    );
  }
  if (data.rows.every((r) => r.timeline)) {
    root.append(
      node('h3', 'Últimas 24 horas'),
      node('p', 'Verde · Con luz   /   Rojo · Sin luz   /   Gris · Sin datos', 'sub'),
    );
    for (const [i, r] of data.rows.entries()) {
      const details = node('details', ''),
        summary = node('summary', 'Circuito ' + (i + 1) + ' · Ver intervalos'),
        bar = node('div', '', 'timeline9');
      details.append(summary);
      for (const x of r.timeline) {
        const text =
          atTime(x.start, data.now) +
          ' – ' +
          atTime(x.end, data.now) +
          ' · ' +
          { on: 'Con luz', off: 'Sin luz', unknown: 'Sin datos' }[x.state];
        const piece = node('span', '', x.state);
        piece.style.flex = String(x.end - x.start);
        piece.title = text;
        bar.append(piece);
        details.append(node('p', text, 'sub'));
      }
      root.append(bar, details);
    }
    root.append(
      node(
        'p',
        atTime(data.now - 86400000, data.now) + ' → ' + atTime(data.now, data.now) + ' · Hora de Cuba',
        'sub',
      ),
    );
  }
  for (const [i, r] of data.rows.entries())
    if (r.errors.length) {
      const details = node('details', '');
      details.append(node('summary', 'Últimas estimaciones · Circuito ' + (i + 1)));
      for (const e of r.errors) {
        const diff = Math.round((e.actual - e.expected) / 60000);
        details.append(
          node(
            'p',
            'Prevista ' +
              fmt(e.expected) +
              ' · Reportada ' +
              fmt(e.actual) +
              ' · ' +
              (diff > 0 ? '+' : '') +
              diff +
              ' min',
            'sub',
          ),
        );
      }
      root.append(details);
    }
}
async function history() {
  comparison();
  const p = sel(),
    n = ++seq,
    days = $('days').value,
    k = 'history4:' + JSON.stringify({ ...p, days });
  let data,
    cached = false;
  try {
    data = await api('history?' + new URLSearchParams({ ...p, days }));
    save(k, data);
  } catch {
    data = read(k, { rows: [], counts: {} });
    cached = true;
  }
  if (n !== seq) return;
  const stats = $('history-stats'),
    el = $('history');
  stats.replaceChildren();
  el.replaceChildren();
  for (const [key, label] of [
    ['on', 'Confirmaciones con luz'],
    ['off', 'Confirmaciones de apagón'],
    ['mixed', 'Observaciones mixtas'],
    ['official', 'Partes con apagones'],
  ]) {
    const d = node('div', undefined, 'stat');
    d.append(node('strong', String(data.counts[key] || 0)), node('small', label));
    stats.append(d);
  }
  if (data.documentedMinutes != null)
    el.append(
      node(
        'p',
        'Afectación documentada en este circuito: al menos ' +
          Math.floor(data.documentedMinutes / 60) +
          ' h ' +
          (data.documentedMinutes % 60) +
          ' min. No incluye períodos sin datos.',
        'sub',
      ),
    );
  if (data.periods?.length) {
    const mins = data.documentedMinutes,
      rest = Math.max(0, days * 1440 - mins);
    const duration = (n) => Math.floor(n / 60) + ' h ' + (n % 60) + ' min';
    const bar = node('progress');
    bar.max = days * 1440;
    bar.value = mins;
    bar.setAttribute('aria-label', 'Tiempo de apagón documentado');
    el.append(bar, node('p', duration(rest) + ' sin información oficial suficiente.', 'sub'));
    const details = node('details');
    details.append(node('summary', data.periods.length + ' intervalos documentados'));
    details.append(
      node(
        'p',
        'El inicio se calcula con la duración publicada y se recorta al período elegido. El último dato no implica que haya vuelto la luz.',
        'sub',
      ),
    );
    for (const r of data.periods) details.append(node('p', fmt(r.start) + ' — ' + fmt(r.until), 'item'));
    el.append(details);
  }
  if (cached) el.append(node('p', 'Copia guardada.', 'sub'));
  if (data.limited) el.append(node('p', 'Mostrando las 500 observaciones más recientes.', 'sub'));
  if (!data.rows.length) el.append(node('p', 'Todavía no hay observaciones en este período.', 'sub'));
  for (const r of data.rows) {
    const item = node('div', undefined, 'item');
    item.append(
      node(
        'strong',
        r.source === 'official'
          ? 'Apagón registrado en parte oficial'
          : r.state === 'pending'
            ? r.on_count
              ? 'Con luz · Por confirmar'
              : 'Sin luz · Por confirmar'
            : labels[r.state],
      ),
      node(
        'small',
        fmt(r.at) +
          (r.minutes !== null
            ? ' · ' +
              Math.floor(r.minutes / 60) +
              ' h ' +
              (r.minutes % 60) +
              (p.zone ? ' min de afectación informada' : ' min de afectación máxima en un circuito')
            : ` · ${r.on_count} con luz / ${r.off_count} sin luz`),
      ),
    );
    if (r.url) {
      const a = node('a', 'Parte original');
      a.href = r.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      item.append(a);
    }
    el.append(item);
  }
}
async function notices() {
  const m = sel().municipality;
  try {
    const data = await api('notices?' + new URLSearchParams({ municipality: m }));
    if (sel().municipality !== m) return;
    const el = $('notices');
    el.replaceChildren();
    for (const n of data) {
      const d = node('div', undefined, 'item');
      d.append(node('p', n.body), node('small', fmt(n.created)));
      el.append(d);
    }
    $('notices-panel').hidden = !data.length;
  } catch {
    $('notices-panel').hidden = true;
  }
}
function showTab(t) {
  tab = t;
  $('area-picker').hidden = t === 'map' || t === 'news';
  for (const n of document.querySelectorAll('[data-tab]'))
    n.setAttribute('aria-selected', String(n.dataset.tab === t));
  for (const x of ['home', 'map', 'history', 'news', 'settings']) $('tab-' + x).hidden = x !== t;
  if (t === 'map') overview();
  if (t === 'history') history();
  if (t === 'news') $('refresh').click();
  if (t === 'home') notices();
}
for (const n of document.querySelectorAll('[data-tab]')) n.onclick = () => showTab(n.dataset.tab);
$('days').onchange = history;
$('municipality').addEventListener('change', () => {
  notices();
  favorites();
  if (tab === 'history') history();
});
$('zone').addEventListener('change', () => {
  favorites();
  if (tab === 'history') history();
});
window.addEventListener('luz:status', (e) => {
  last = e.detail;
  if (tab === 'history') history();
});
function favorites() {
  const list = localFavorites(),
    p = sel(),
    match = (x) => x.municipality === p.municipality && x.zone === p.zone;
  $('favorite').textContent = list.some(match) ? '★' : '☆';
  $('favorite').setAttribute('aria-pressed', String(list.some(match)));
  $('favorite').title = list.some(match) ? 'Quitar de favoritos' : 'Guardar favorito';
  const el = $('favorites');
  el.replaceChildren();
  for (const f of list) {
    const b = node('button', f.municipality + (f.zone ? ' · ' + f.zone : ''));
    b.onclick = () => {
      choose(f.municipality);
      const zone = $('zone');
      if (f.zone) {
        if (![...zone.options].some((o) => o.value === f.zone)) zone.add(new Option(f.zone, f.zone));
        zone.value = f.zone;
        zone.dispatchEvent(new Event('change'));
      }
    };
    el.append(b);
  }
}
$('favorite').onclick = () => {
  const p = sel(),
    list = localFavorites(),
    i = list.findIndex((x) => x.municipality === p.municipality && x.zone === p.zone);
  if (i >= 0) list.splice(i, 1);
  else if (list.length < 10) list.push(p);
  save('favorites4', [...read('favorites4', []).filter((x) => x.municipality !== town), ...list]);
  favorites();
};
favorites();
$('share').onclick = async () => {
  const p = sel(),
    now = Date.now();
  const fresh =
    navigator.onLine &&
    last?.zone === p.zone &&
    last?.municipality === p.municipality &&
    now - last.data.serverTime < 180000 &&
    !$('detail').textContent.includes('copia guardada');
  const eta = fresh
    ? (last.data.estimates || [])
        .filter((e) => e.expected > now && e.expires > now)
        .filter((e, i, rows) => !e.shared || rows.findIndex((row) => row.shared) === i)
        .map(
          (e) =>
            (e.shared ? 'Circuitos 1 y 2' : 'Circuito ' + e.zone.split(' ').at(-1)) +
            ' · Regreso estimado ' +
            atTime(e.expected, now) +
            ' · Confianza ' +
            (e.confidence || 'sin evaluar').toLowerCase(),
        )
        .join('\n')
    : '';
  const s =
    'San Germán · ' +
    p.municipality +
    (p.zone ? ' · ' + p.zone : '') +
    ' — ' +
    $('state').textContent +
    '\n' +
    $('detail').textContent +
    (eta ? '\n' + eta : '') +
    '\nLlegó la Luz · Información orientativa ' +
    'https://davidmagiccuba.github.io/llego-la-luz/?' +
    new URLSearchParams(p);
  try {
    if (androidApp) {
      location.href =
        'llegolaluz://compartir?texto=' + encodeURIComponent(s.split(location.origin)[0].trim());
      return;
    }
    if (navigator.share) await navigator.share({ text: s });
    else if (navigator.clipboard) {
      await navigator.clipboard.writeText(s);
      $('feedback').textContent = 'Información copiada.';
    } else location.href = 'https://wa.me/?text=' + encodeURIComponent(s);
  } catch {}
};
function theme() {
  $('theme').textContent = read('light4', false) ? '☾' : '☀';
  document.documentElement.classList.toggle('light', read('light4', false));
}
$('theme').onclick = () => {
  save('light4', !read('light4', false));
  theme();
};
theme();
const connection = () => ($('connection').hidden = navigator.onLine);
window.addEventListener('online', connection);
window.addEventListener('offline', connection);
connection();
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installEvent = e;
  $('install').hidden = false;
});
$('install').onclick = async () => {
  if (installEvent) {
    await installEvent.prompt();
    installEvent = null;
    $('install').hidden = true;
  }
};
const bytes = (s) =>
  Uint8Array.from(
    atob(
      s
        .replace(/-/g, '+')
        .replace(/_/g, '/')
        .padEnd(Math.ceil(s.length / 4) * 4, '='),
    ),
    (c) => c.charCodeAt(0),
  );
const pushInfo = (s) => ($('push-info').textContent = s);
$('push-on').onclick = async () => {
  try {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window))
      throw Error('Este navegador no permite avisos. En iPhone abre la app instalada.');
    const p = sel(),
      favorites = $('use-favorites').checked,
      scopes = favorites ? localFavorites() : [p];
    if (!scopes.length) throw Error('Marca primero al menos un favorito.');
    if ((await Notification.requestPermission()) !== 'granted')
      throw Error('Permiso de notificaciones no concedido.');
    const { key } = await api('push-key');
    if (!key) throw Error('Falta activar el servicio de avisos en el servidor.');
    const opts = {
      scopes,
      favorites,
      official: $('use-official').checked,
      notices: $('use-notices').checked,
    };
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub)
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) });
    const j = sub.toJSON();
    await api('subscribe', {
      ...p,
      ...opts,
      device: read('device', null),
      endpoint: j.endpoint,
      p256dh: j.keys.p256dh,
      auth: j.keys.auth,
    });
    save('pushscope4', opts);
    showScopes(opts);
  } catch (e) {
    pushInfo(e.message);
  }
};
$('push-test').onclick = async () => {
  const b = $('push-test');
  b.disabled = true;
  try {
    if (!navigator.serviceWorker || !window.PushManager || Notification.permission !== 'granted')
      throw Error('Primero activa los avisos en este teléfono.');
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    if (!sub) throw Error('Activa los avisos primero.');
    pushInfo('Bloquea la pantalla ahora. La prueba se enviará en unos 15 segundos.');
    await api('push-test', { device: read('device', null), endpoint: sub.endpoint });
    pushInfo('Prueba solicitada. Comprueba si recibiste el aviso en este teléfono.');
  } catch (e) {
    pushInfo(e.message);
  } finally {
    b.disabled = false;
  }
};
$('push-off').onclick = async () => {
  try {
    const reg = await navigator.serviceWorker.ready,
      sub = await reg.pushManager.getSubscription();
    if (sub) {
      await api('unsubscribe', { device: read('device', null), endpoint: sub.endpoint });
      await sub.unsubscribe();
    }
    save('pushscope4', null);
    pushInfo('Avisos desactivados.');
  } catch (e) {
    pushInfo(e.message);
  }
};
function showScopes(s) {
  if (!s) return;
  $('use-favorites').checked = !!s.favorites;
  $('use-official').checked = !!s.official;
  $('use-notices').checked = !!s.notices;
  pushInfo(
    'Avisos guardados para ' +
      (s.scopes || [s]).map((x) => x.municipality + (x.zone ? ' · ' + x.zone : '')).join(', ') +
      '.',
  );
}
const oldScope = read('pushscope4', null);
if (oldScope) {
  const scopes = (oldScope.scopes || [oldScope]).filter((s) => s.municipality === town);
  if (scopes.length) showScopes({ scopes });
}
notices();
window.addEventListener('luz:tick', () => {
  if (tab === 'home') notices();
  if (tab === 'map') overview();
  if (tab === 'news') $('refresh').click();
});
$('problem').onclick = async () => {
  const report =
    'Llegó la Luz v1.2.0-beta3 · ' +
    sel().municipality +
    ' · ' +
    fmt(Date.now()) +
    ' · ' +
    $('state').textContent +
    ' · Problema observado: ';
  try {
    await navigator.clipboard.writeText(report);
    $('problem-info').textContent =
      'Informe copiado. Añade una descripción y envíalo a DAVIDMAGIC por tu canal habitual.';
  } catch {
    $('problem-info').textContent = report;
  }
};

let previousMonth = 0,
  focusDay = '',
  pickCircuit = 0;
function calendar(root, data, time) {
  const today = cubaDay(data.now);
  const block = node('div', '', 'month-card');
  root.append(block);
  function draw() {
    block.replaceChildren();
    const d = new Date(today + 'T12:00:00Z');
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() - previousMonth);
    const key = d.toISOString().slice(0, 7),
      first = (d.getUTCDay() + 6) % 7;
    const count = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    const header = node('div', '', 'month-head');
    const prev = node('button', '‹', 'quiet'),
      next = node('button', '›', 'quiet');
    prev.setAttribute('aria-label', 'Mes anterior');
    next.setAttribute('aria-label', 'Mes siguiente');
    prev.disabled = !!previousMonth;
    next.disabled = !previousMonth;
    prev.onclick = () => {
      previousMonth = 1;
      draw();
    };
    next.onclick = () => {
      previousMonth = 0;
      draw();
    };
    header.append(
      prev,
      node('strong', d.toLocaleDateString('es', { month: 'long', year: 'numeric', timeZone: 'UTC' })),
      next,
    );
    block.append(node('h3', 'Calendario de apagones'), header);
    const buttons = node('div', '', 'month-tabs');
    data.rows.forEach((r, i) => {
      const button = node('button', 'Circuito ' + (i + 1), 'quiet');
      button.setAttribute('aria-pressed', String(i === pickCircuit));
      button.onclick = () => {
        pickCircuit = i;
        draw();
      };
      buttons.append(button);
    });
    const grid = node('div', '', 'month-grid'),
      info = node('p', '', 'sub');
    for (const c of 'LMXJVSD') grid.append(node('small', c));
    for (let i = 0; i < first; i++) grid.append(node('span', ''));
    if (!focusDay.startsWith(key)) focusDay = previousMonth ? key + '-' + count : today;
    const entries = data.rows[pickCircuit].calendar;
    for (let i = 1; i <= count; i++) {
      const date = key + '-' + String(i).padStart(2, '0'),
        entry = entries[date];
      const button = node('button', String(i), 'quiet');
      const label = entry?.off
        ? 'Sin luz · ' + time(entry.off)
        : entry?.on
          ? 'Sin apagón registrado'
          : 'Sin datos';
      button.disabled = date > today;
      button.dataset.kind = entry?.off ? 'off' : entry?.on ? 'on' : 'none';
      button.setAttribute('aria-label', date + ' · ' + label);
      button.setAttribute('aria-pressed', String(date === focusDay));
      button.onclick = () => {
        focusDay = date;
        draw();
      };
      grid.append(button);
      if (date === focusDay)
        info.textContent =
          i +
          ' de ' +
          d.toLocaleDateString('es', { month: 'long', timeZone: 'UTC' }) +
          ' · ' +
          (entry
            ? 'Sin luz ' +
              time(entry.off) +
              ' · Con luz ' +
              time(entry.on) +
              ' · Sin datos ' +
              time(entry.unknown)
            : 'Sin datos');
    }
    block.append(
      buttons,
      grid,
      info,
      node(
        'small',
        'Coral · corte registrado. Verde · solo luz registrada. Gris · sin datos. Toca un día para ver sus horas.',
      ),
    );
  }
  draw();
}
