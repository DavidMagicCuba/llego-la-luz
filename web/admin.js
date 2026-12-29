import { cubaStamp } from './cuba-time.js';
import { municipalities } from './municipios.js';
const $ = (id) => document.getElementById(id);
let token = '';
for (const id of ['notice-m', 'circuit-m']) {
  const el = $(id);

  for (const m of municipalities) el.add(new Option(m, m));
}
const node = (tag, text) => {
  const n = document.createElement(tag);
  n.textContent = text;
  return n;
};
const btn = (text, fn) => {
  const b = node('button', text);
  b.onclick = fn;
  return b;
};
const feedback = (s) => ($('feedback').textContent = s);
async function api(path, body) {
  const r = await fetch('/api/admin/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  }).catch(() => {
    throw Error('No hay conexión con el servidor de administración. No se pudo confirmar la operación.');
  });
  const x = await r.json();
  if (!r.ok) throw Error(x.error || 'Error');
  return x;
}
async function action(path, body) {
  try {
    await api(path, body);
    feedback('Cambio guardado.');
    await load();
  } catch (e) {
    feedback(e.message);
  }
}
function item(el, text, ...buttons) {
  const d = node('div', '');
  d.className = 'item';
  d.append(node('p', text));
  const a = node('div', '');
  a.className = 'admin-actions';
  a.append(...buttons);
  d.append(a);
  el.append(d);
}
async function load() {
  const seq = ++readSeq,
    session = token;
  $('login').disabled = true;
  try {
    const d = await api('data');
    const overview = await fetch('/api/overview', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    if (!session || session !== token || seq !== readSeq) return;
    sessionView(true);
    showPanel(d, overview);
    $('token').value = '';
    for (const id of [
      'areas',
      'trusted',
      'reports',
      'catalog',
      'notices',
      'unmapped',
      'blocked',
      'sync-state',
      'usage',
      'subscriptions',
    ])
      $(id).replaceChildren();
    const stamp = (t) => (t ? cubaStamp(t) : 'sin registro');
    $('sync-state').textContent =
      'Último intento · ' +
      stamp(d.sync?.attempted) +
      ' · Último éxito · ' +
      stamp(d.sync?.success) +
      (d.sync?.error ? ' · ' + d.sync.error : '') +
      (d.sync?.messages ? ' · ' + d.sync.messages + ' mensajes reconocidos' : '');
    $('health').textContent = d.refresh?.finished
      ? 'Última revisión · ' +
        stamp(d.refresh.finished) +
        ' · UNE ' +
        (d.refresh.national ? 'correcta' : 'sin actualizar') +
        ' · Holguín ' +
        (d.refresh.provincial ? 'correcta' : 'sin actualizar')
      : 'Sin revisión registrada';
    $('quality').replaceChildren();
    for (const [i, r] of d.comparison.entries()) {
      const v = r.scores;
      $('quality').append(
        node(
          'p',
          'Circuito ' +
            (i + 1) +
            ' · ' +
            r.hits +
            ' aciertos de ' +
            r.total +
            (v.n
              ? ' · Error medio en ' +
                v.n +
                ' comparaciones · Historial ' +
                v.standard.mae +
                ' min · Máximo ' +
                v.alternative.mae +
                ' min'
              : ' · Sin comparaciones cerradas'),
        ),
      );
    }
    $('usage').textContent =
      'Últimas 24 horas · ' + d.usage.reports + ' reportes de ' + d.usage.devices + ' dispositivos';
    for (const r of d.blocked)
      item(
        $('blocked'),
        'Dispositivo ' + r.device.slice(0, 8),
        btn('Desbloquear', () => action('moderate', { device: r.device, blocked: false })),
      );
    if (!d.blocked.length) $('blocked').textContent = 'Sin bloqueos.';
    $('subscriptions').textContent = d.subscriptions + ' suscripciones activas';
    for (const n of d.notices)
      item(
        $('notices'),
        (n.municipality || 'General') + ' · ' + n.body,
        btn('Eliminar', () => {
          if (confirm('¿Eliminar aviso?')) action('delete-notice', { id: n.id });
        }),
      );
    for (const name of d.unmapped || [])
      $('unmapped').append(
        btn(name, () => {
          $('alias').value = name;
          $('zone').value = name;
          $('alias').focus();
        }),
      );
    for (const c of d.catalog)
      item(
        $('catalog'),
        `${c.municipality}: ${c.alias} → ${c.zone}`,
        btn('Eliminar', () => {
          if (confirm('¿Eliminar asociación?')) action('delete-catalog', { alias: c.alias });
        }),
      );
    for (const a of d.barrios)
      item(
        $('areas'),
        a.name + ' · ' + (a.zone || 'Sin asignar o ambos'),
        btn('Editar circuito', () => {
          $('area-name').value = a.name;
          $('area-zone').value = a.zone;
        }),
        btn('Quitar', () => action('barrio', { ...a, active: false })),
      );
    for (const t of d.trusted)
      item(
        $('trusted'),
        t.device.slice(0, 8),
        btn('Retirar autorización', () => action('trust', { device: t.device, allow: false })),
      );
    for (const r of d.reports)
      item(
        $('reports'),
        `${r.municipality} · ${r.zone || 'General'} · ${r.state === 'on' ? 'Luz' : 'Apagón'} · ${cubaStamp(r.observed)} · dispositivo ${r.device.slice(0, 8)}${r.blocked ? ' (bloqueado)' : ''}`,
        btn(r.blocked ? 'Desbloquear' : 'Bloquear dispositivo', () => {
          if (confirm('¿Cambiar estado del dispositivo?'))
            action('moderate', { device: r.device, blocked: !r.blocked });
        }),
        ...(!r.blocked && !d.trusted.some((t) => t.device === r.device)
          ? [
              btn('Autorizar colaborador', () => {
                if (confirm('¿Confirmaste el código ' + r.device.slice(0, 8) + ' con tu vecino?'))
                  action('trust', { device: r.device, allow: true });
              }),
            ]
          : []),
        btn('Eliminar reporte', () => {
          if (confirm('¿Eliminar reporte?')) action('delete-report', { id: r.id });
        }),
      );
  } catch (e) {
    if (session !== token || seq !== readSeq) return;
    sessionView(false);
    token = '';
    feedback(e.message);
  } finally {
    if (seq === readSeq) $('login').disabled = false;
  }
}
$('login').onclick = () => {
  if (saving) return;
  feedback('');
  if ($('token').value) token = $('token').value.trim();
  if (!token) {
    feedback('Introduce la clave de administración.');
    return;
  }
  load();
};
$('logout').onclick = () => {
  for (const id of ['health', 'quality']) $(id).replaceChildren();
  token = '';
  $('token').value = '';
  ++readSeq;
  $('login').disabled = false;
  sessionView(false);
  for (const id of [
    'reports',
    'catalog',
    'notices',
    'unmapped',
    'blocked',
    'sync-state',
    'usage',
    'subscriptions',
  ])
    $(id).replaceChildren();
  feedback('Sesión cerrada.');
};
$('publish').onclick = () =>
  action('notice', { municipality: $('notice-m').value, body: $('notice').value });
$('add').onclick = () =>
  action('catalog', {
    municipality: $('circuit-m').value,
    alias: $('alias').value,
    zone: $('zone').value,
  });
$('backfill').onclick = () => action('backfill', {});

$('sync').onclick = async () => {
  $('sync').disabled = true;
  try {
    await action('sync', {});
    await load();
  } finally {
    $('sync').disabled = false;
  }
};
$('token').onkeydown = (e) => {
  if (e.key === 'Enter') $('login').click();
};

$('add-note').onclick = () => action('national', { text: $('note-text').value });
$('area-add').onclick = () =>
  action('barrio', { name: $('area-name').value, zone: $('area-zone').value });
$('backup').onclick = async () => {
  const button = $('backup'),
    session = token;
  button.disabled = true;
  try {
    const out = { created: new Date().toISOString(), format: 1 };
    for (const table of [
      'service_changes',
      'status_history',
      'grid_summary',
      'predictions',
      'paired',
      'notices',
      'barrios',
      'circuit_catalog',
    ]) {
      let cursor = 0;
      out[table] = [];
      do {
        const result = await api('backup?' + new URLSearchParams({ table, cursor }));
        if (!session || token !== session) return;
        out[table].push(...result.batch);
        cursor = result.next;
      } while (cursor);
    }
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(out)], { type: 'application/json' }));
    link.download = 'San_German_' + out.created.slice(0, 10) + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    feedback('Copia preparada. Comprueba la descarga en el navegador.');
  } catch (e) {
    feedback(e.message);
  } finally {
    button.disabled = false;
  }
};

import { formatter } from './cuba-time.js';
import { mapReading } from './interpret.js';
const shortClock = formatter('es-CU', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const time = (t) => shortClock(t).format(t);
const scopeName = (z) => (z === 'both' ? 'Ambos circuitos' : 'Circuito ' + z.slice(-1));
const valueName = (x) =>
  x.state === 'auto'
    ? 'Automático'
    : x.state === 'on'
      ? 'Hay luz'
      : x.fault
        ? 'Sin luz · Avería'
        : 'Sin luz';
let expiryTimer,
  draft,
  offset = 0,
  saving = false,
  readSeq = 0;
function sessionView(active) {
  $('access').classList.toggle('open', active);
  $('sign-in').hidden = active;
  $('logout').hidden = $('clock').hidden = !active;
  $('admin').hidden = !active;
  $('login').textContent = active ? 'Actualizar' : 'Entrar al panel';
  if (!active) {
    clearTimeout(expiryTimer);
    $('confirm-change').close();
    $('service-form').reset();
    $('fault').dispatchEvent(new Event('change'));
    for (const id of ['circuit-cards', 'change-log', 'areas', 'trusted', 'power-result'])
      $(id).replaceChildren();
    for (const id of ['notice', 'note-text', 'area-name', 'alias', 'zone']) $(id).value = '';
    for (const box of document.querySelectorAll('#admin details')) box.open = false;
  }
}
function showPanel(data, overview) {
  offset = data.now - Date.now();
  $('clock').textContent = 'Cuba · ' + time(data.now);
  clearTimeout(expiryTimer);
  const cards = $('circuit-cards');
  cards.replaceChildren();
  for (const z of ['urbano noris 1', 'urbano noris 2']) {
    const active = data.manual.find((x) => x.zone === z);
    const row = overview?.[0]?.byCircuit?.find((r) => r.zone === z);
    const info = row && !row.manual ? mapReading(row, data.now) : null;
    const el = node('div', '');
    el.className = 'circuit';
    el.dataset.state = active?.state || info?.state || 'unknown';
    const label = active
      ? valueName(active)
      : { on: 'Con luz', off: 'Sin luz', mixed: 'En revisión' }[info?.state] || 'Sin confirmar';
    const detail = node('small', active ? 'Manual hasta las ' + time(active.expires) : 'Automático');
    if (active) detail.className = 'mode';
    el.append(
      node('b', scopeName(z)),
      node('strong', label),
      detail,
      node('small', active ? 'Desde ' + time(active.since) : info?.label || 'Actualiza para consultar'),
    );
    cards.append(el);
  }
  $('change-log').replaceChildren(
    ...data.changes.map((x) =>
      node(
        'p',
        scopeName(x.zone) +
          ' · ' +
          valueName(x) +
          ' · ' +
          cubaStamp(x.at) +
          (x.state === 'auto' ? '' : ' · ' + (x.expires - x.at) / 60000 + ' min'),
      ),
    ),
  );
  if (!data.changes.length) $('change-log').textContent = 'Todavía no hay cambios.';
  $('power-auto').disabled = !data.manual.length;
  if (data.manual.length)
    expiryTimer = setTimeout(
      () => {
        if (token && !saving) load();
      },
      Math.max(500, Math.min(...data.manual.map((x) => x.expires)) - data.now + 500),
    );
}
function review(state) {
  if (saving || !token) return;
  const form = $('service-form');
  if (state !== 'auto' && !form.reportValidity()) return;
  const zone = form.elements.namedItem('target').value;
  const age = Number($('hours').value) * 60 + Number($('minutes').value);
  draft =
    state === 'auto'
      ? { zone, state }
      : {
          zone,
          state,
          age,
          duration: Number($('validity').value),
          fault: state === 'off' && $('fault').checked,
        };
  const at = Date.now() + offset;
  $('preview').textContent =
    scopeName(zone) +
    ' · ' +
    valueName(draft) +
    '. ' +
    (state === 'auto'
      ? 'Volverán a usarse los reportes y los partes disponibles.'
      : (age ? 'Desde las ' + time(at - age * 60000) + '. ' : 'Desde ahora. ') +
        'Prioridad manual durante ' +
        draft.duration +
        ' minutos.');
  $('confirm-change').showModal();
}
$('service-form').onsubmit = (e) => e.preventDefault();
$('fault').onchange = () => {
  $('power-on').disabled = $('fault').checked;
};
for (const state of ['on', 'off', 'auto']) $('power-' + state).onclick = () => review(state);
$('cancel-change').onclick = () => $('confirm-change').close();
$('apply-change').onclick = async () => {
  if (saving || !token || !draft) return;
  const session = token,
    change = draft;
  $('confirm-change').close();
  saving = true;
  $('service-form').inert = true;
  $('power-result').textContent = 'Guardando…';
  ++readSeq;
  try {
    await api('service', change);
    if (session !== token) return;
    $('hours').value = $('minutes').value = '';
    $('fault').checked = false;
    $('power-on').disabled = false;
    $('power-result').textContent =
      scopeName(change.zone) + ' · ' + valueName(change) + '. Cambio guardado.';
    feedback('');
    await load();
  } catch (e) {
    if (session === token)
      $('power-result').textContent = e.message + ' Actualiza para comprobar el estado.';
  } finally {
    saving = false;
    $('service-form').inert = false;
  }
};
