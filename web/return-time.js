import { liveReport } from './interpret.js';
import { formatter, cubaStamp } from './cuba-time.js';
import { circuits, normalize } from './municipios.js';
const M = 60000;
const clock = formatter('en-US', {
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});
const day = formatter('es-ES', {
  day: 'numeric',
  month: 'short',
});
export function atTime(t, now) {
  return (
    (day(t).format(t) === day(now).format(now) ? '' : day(t).format(t) + ' · ') +
    clock(t).format(t).replace('AM', 'a. m.').replace('PM', 'p. m.')
  );
}
export function duration(ms) {
  const n = Math.ceil(ms / M);
  return (
    [n >= 60 ? Math.floor(n / 60) + ' h' : '', n % 60 ? (n % 60) + ' min' : '']
      .filter(Boolean)
      .join(' ') || '0 min'
  );
}
export function describe(e, now) {
  if (now >= e.expires || e.reason === 'stale')
    return { note: 'El dato ya no es reciente. Esperando una actualización.' };
  if (e.reason === 'restored') return { note: 'La comunidad ya reporta luz. Se retiró la estimación.' };
  if (e.reason === 'conflict')
    return { note: 'También hay reportes de luz. Se suspendió la estimación.' };
  if (e.reason === 'fault')
    return { note: 'Hay una avería o mantenimiento. Consulta el parte para conocer el horario.' };
  if (e.reason === 'passed' || now >= e.to)
    return { note: 'Pasó la hora estimada. Falta confirmar si volvió la corriente.' };
  if (e.reason === 'spread')
    return {
      note: 'Los cortes anteriores duraron tiempos muy distintos. Aún no hay una franja fiable.',
    };
  const note =
    e.source === 'official'
      ? 'Inicio estimado · ' + atTime(e.start, now)
      : (e.source === 'manual' ? 'Inicio indicado por Administración · ' : 'Primer aviso de corte · ') +
        atTime(e.start, now);
  if (!e.to) return { note: note + ' · Faltan cortes comparables (' + (e.count || 0) + ' de 3).' };
  const open = now >= e.from;
  const expected = e.expected > now;
  return {
    probable: expected ? atTime(e.expected, now) : null,
    countdown: expected ? 'En ' + duration(e.expected - now) + ' aprox.' : null,
    range: open
      ? 'Desde ahora hasta ' + atTime(e.to, now)
      : atTime(e.from, now) +
        ' – ' +
        atTime(e.to, day(e.to).format(e.to) === day(e.from).format(e.from) ? e.from : now),
    remaining: open
      ? 'Dentro de la franja · quedan ' + duration(e.to - now)
      : 'Faltan entre ' + duration(e.from - now) + ' y ' + duration(e.to - now),
    note: note + ' · ' + e.count + ' cortes comparables',
  };
}
export function installReturnTime(selection) {
  const $ = (id) => document.getElementById(id);
  const list = $('return-list'),
    form = $('own-form');
  const scope = () => JSON.stringify(selection());
  const key = () => 'return-time:' + scope();
  let current,
    offset = 0,
    seen,
    localTarget;
  function add(parent, tag, text, cls) {
    const node = document.createElement(tag);
    node.textContent = text;
    if (cls) node.className = cls;
    parent.append(node);
    return node;
  }
  function render() {
    if (seen !== scope()) {
      seen = scope();
      form.reset();
      $('own-settings').open = false;
      $('own-error').textContent = '';
      current = null;
      localTarget = Number(localStorage.getItem(key())) || 0;
    }
    const now = Date.now() + offset;
    const { municipality, zone } = selection();
    const names = circuits[municipality] || [];
    const name = (z) => names.find((n) => normalize(n) === z) || z;
    $('return-area').textContent = zone ? 'San Germán · ' + name(zone) : municipality;
    const expanded = new Set([...list.querySelectorAll('details[open]')].map((d) => d.dataset.zone));
    const focused = list.contains(document.activeElement)
      ? document.activeElement.closest('details')?.dataset.zone
      : null;
    list.replaceChildren();
    $('live-box').replaceChildren();
    $('cuba-clock').textContent = atTime(now, now);
    const items = current?.estimates || [];
    const offline = !navigator.onLine || current?.cached;
    const local = offline ? null : liveReport(current, now);
    const nearby = !local && !offline && zone ? liveReport(current?.unassigned, now) : null;
    const signal = local || nearby;
    const active = items.some(
      (e) => e.expires > now && e.reason !== 'restored' && e.reason !== 'conflict',
    );
    const bulletin = current?.official;
    const affected = bulletin?.state === 'off' && now - bulletin.observed < 180 * M;
    const omitted =
      bulletin?.notListed?.length && bulletin.state === 'unknown' && now - bulletin.observed < 180 * M;
    const color = signal?.manual
      ? signal.state
      : signal && (signal.state === 'on' && affected && active ? 'mixed' : signal.state);
    $('sky').dataset.signal = offline ? '' : color || (affected ? 'off' : '');
    $('return-heading').textContent = offline
      ? current?.serverTime
        ? 'Último dato guardado'
        : 'Sin datos actualizados'
      : signal
        ? nearby
          ? 'Aviso en el municipio'
          : signal.title
        : !current
          ? 'Consultando…'
          : affected
            ? 'Apagón en el parte'
            : 'Sin datos recientes';
    if (!signal)
      add(
        $('live-box'),
        'p',
        offline
          ? current?.serverTime
            ? cubaStamp(current.serverTime)
            : 'Conéctate para recibir el primer reporte.'
          : affected
            ? 'Parte de Holguín · ' + atTime(bulletin.observed, now)
            : current
              ? 'Faltan reportes recientes de vecinos.'
              : 'Buscando el último reporte',
        'live-detail',
      );
    if (signal) {
      const box = add($('live-box'), 'div', '', 'live-summary');
      if (nearby) add(box, 'strong', signal.title);
      const when = atTime(signal.at, now);
      add(
        box,
        'p',
        signal.manual ? signal.detail : signal.detail + ' · ' + when + ' · Últimas 3 h',
        'live-detail',
      );
      if (signal.manual && current?.since && !signal.pending && signal.state === 'on' && !zone)
        add(box, 'p', 'Ambos con luz desde las ' + atTime(current.since, now), 'sub');
      if (
        zone &&
        local?.state === 'on' &&
        !local.pending &&
        current?.since &&
        (signal.manual || !affected || current.since > bulletin.observed)
      )
        add(
          box,
          'p',
          'Con luz desde al menos las ' +
            atTime(current.since, now) +
            ' · ' +
            duration(Math.max(0, now - current.since)) +
            (signal.manual ? ' según Administración' : ' según reportes'),
          'live-detail',
        );
      if (
        zone &&
        local?.state === 'on' &&
        !local.pending &&
        current.next?.expires > now &&
        current.next.from > now
      ) {
        const n = current.next;
        add(
          box,
          'p',
          'Posible próximo corte · ' +
            atTime(n.from, now) +
            ' – ' +
            atTime(n.to, now) +
            ' · Según ' +
            n.count +
            ' períodos con luz. Orientativo.',
          'sub',
        );
      }
      if (!signal.manual && signal.state === 'mixed')
        add(box, 'p', 'Último aviso · ' + signal.last, 'sub');
      if (nearby)
        add(
          box,
          'p',
          'Aviso sin circuito indicado. Falta confirmar el servicio en ' + name(zone) + '.',
          'sub',
        );
      else if (!zone && !signal.manual)
        add(
          box,
          'p',
          affected && signal.state === 'on'
            ? 'El parte también recoge cortes en el municipio. El servicio puede variar por zona.'
            : 'El servicio puede variar entre zonas del municipio.',
          'sub',
        );
      else if (!signal.manual && affected && signal.state === 'on' && signal.at < bulletin.observed)
        add(box, 'p', 'El parte posterior indica un corte en este circuito.', 'sub');
    }
    if (offline) {
      if (current?.serverTime)
        add(list, 'p', 'El servicio puede haber cambiado desde la última consulta.', 'sub');
      for (const e of items)
        if (e.start && !['restored', 'conflict'].includes(e.reason))
          add(
            list,
            'strong',
            name(e.zone) + ' · Corte registrado el ' + cubaStamp(e.start),
            'return-remaining',
          );
    } else if (!current) add(list, 'p', 'Consultando los cortes de la zona…', 'sub');
    else if (current.estimates === null)
      add(list, 'p', 'No se pudo consultar el historial. Vuelve a actualizar.', 'sub');
    else if (!items.length) {
      if (omitted && !signal?.manual) {
        const names = bulletin.notListed.map(name).join(', ');
        const qualifier = local?.state === 'on' ? '' : ' Falta confirmar el regreso.';
        add(
          list,
          'p',
          names +
            (bulletin.notListed.length > 1 ? ' ya no figuran' : ' ya no figura') +
            ' en la lista de cortes del parte de las ' +
            atTime(bulletin.observed, now) +
            qualifier,
          'sub',
        );
      } else if (!signal || local?.state === 'off')
        add(
          list,
          'p',
          bulletin?.state === 'stale'
            ? 'El último parte es antiguo. Esperando datos recientes.'
            : 'Aún no hay datos suficientes para calcular la hora de regreso.' +
                (!zone ? ' Si conoces tu circuito, puedes elegirlo arriba.' : ''),
          'sub',
        );
    } else {
      const together =
        items.length === 2 &&
        items.every(
          (e) =>
            e.shared &&
            e.start === items[0].start &&
            e.source === items[0].source &&
            e.observed === items[0].observed &&
            e.updatedBy === items[0].updatedBy,
        );
      for (const e of together ? items.slice(0, 1) : items) {
        const row = add(list, 'article', '', 'return-row'),
          info = describe(e, now);
        const head = add(row, 'div', '', 'row-top');
        add(head, 'h3', together ? 'Circuitos 1 y 2' : name(e.zone));
        if (info.range && e.confidence)
          add(head, 'span', 'Confianza ' + e.confidence.toLowerCase(), 'confidence');
        const fresh = now < e.expires && e.reason !== 'stale';
        if (fresh && e.source === 'manual') add(row, 'p', 'Corte indicado por Administración', 'sub');
        if (fresh && e.shared)
          add(
            row,
            'p',
            together
              ? 'Historial conjunto de ambos circuitos.'
              : 'Estimación compartida por los circuitos 1 y 2.',
            'sub',
          );
        if (fresh && !['restored', 'conflict'].includes(e.reason)) {
          const stats = add(row, 'div', '', 'elapsed');
          add(stats, 'span', 'Corte desde las ' + atTime(e.start, now));
          add(stats, 'strong', duration(Math.max(0, now - e.start)) + ' sin luz');
        }
        if (info.range) {
          if (info.probable) {
            const headline = add(row, 'div', '', 'eta');
            const time = add(headline, 'div', '');
            const split = info.probable.split(' · ');
            add(time, 'span', 'Regreso estimado' + (split.length > 1 ? ' · ' + split[0] : ''));
            add(time, 'strong', split.at(-1));
            const countdown = add(headline, 'div', '');
            add(countdown, 'span', 'Faltan aprox.');
            add(countdown, 'strong', duration(e.expected - now));
          } else add(row, 'p', 'Ya pasó la hora prevista. Esperamos datos nuevos.');
          add(row, 'p', 'Franja estimada · ' + info.range, 'return-band');
          if (!info.probable) add(row, 'p', info.remaining, 'sub');
        } else add(row, 'p', info.note, 'reason');
        if (fresh && e.reference && now - e.reference.at < 180 * M) {
          const r = e.reference;
          if (e.method === 'maximum')
            add(row, 'p', 'Método elegido · Máximo provincial por menor error histórico.', 'sub');
          if (e.reached)
            add(
              row,
              'strong',
              'Se alcanzó la duración máxima del parte. Falta confirmar el regreso.',
              'peak-alert',
            );
          const box = add(row, 'div', '', 'reference');
          add(box, 'strong', 'Máximo provincial · ' + duration(r.minutes));
          if (!e.reached)
            add(
              box,
              'p',
              r.target > now
                ? 'Si el corte dura ese tiempo, la luz volvería a las ' +
                    atTime(r.target, now) +
                    ' (en ' +
                    duration(r.target - now) +
                    ').'
                : 'Pasó la hora de referencia. Falta confirmar el estado.',
            );
          add(
            box,
            'small',
            'Referencia del parte de las ' +
              atTime(r.at, now) +
              '. La empresa no garantiza ese horario.',
          );
        }
        if (fresh) {
          const extra = add(row, 'details', '', 'more');
          extra.dataset.zone = e.zone;
          extra.open = expanded.has(e.zone);
          const summary = add(extra, 'summary', 'Ver datos del corte');
          if (focused === e.zone) summary.focus({ preventScroll: true });
          add(
            extra,
            'p',
            (e.updatedBy === 'manual'
              ? 'Administración'
              : e.updatedBy === 'community'
                ? 'Vecinos'
                : 'Parte') +
              ' · ' +
              atTime(e.observed, now) +
              (['restored', 'conflict'].includes(e.reason)
                ? ''
                : ' · ' + duration(e.observed - e.start) + ' sin luz hasta ese momento'),
            'sub',
          );
          if (info.range)
            add(
              extra,
              'p',
              info.note +
                (e.matches
                  ? ' · ' + e.matches + ' con déficit similar a ' + Math.round(e.gap) + ' MW'
                  : '') +
                (e.bias ? ' · Ajuste histórico de ' + Math.round(e.bias / M) + ' min' : '') +
                '. El regreso puede adelantarse o retrasarse varias horas.',
              'sub',
            );
          const last = e.previous;
          if (last)
            add(
              extra,
              'p',
              'Corte anterior del ' +
                day(last.start).format(last.start) +
                ' · ' +
                duration(last.low) +
                (last.high === last.low ? '' : ' – ' + duration(last.high)) +
                ' aprox.' +
                (last.exceeded ? ' El corte actual ya superó esa duración.' : ''),
              'sub',
            );
        }
      }
    }
    const own = $('own-time');
    own.replaceChildren();
    $('own-clear').hidden = !localTarget;
    if (localTarget) {
      add(own, 'b', 'Tu cálculo personal');
      if (localTarget > Date.now()) {
        add(own, 'strong', atTime(localTarget + offset, now), 'return-range');
        add(
          own,
          'p',
          'Faltan ' + duration(localTarget - Date.now()) + ' según el tiempo que ingresaste.',
        );
      } else add(own, 'p', 'Terminó tu cuenta regresiva. Confirma si volvió la corriente.');
    }
  }
  function clear() {
    localStorage.removeItem(key());
    localTarget = 0;
    form.reset();
    $('own-error').textContent = '';
    render();
  }
  $('own-clear').onclick = clear;
  form.onsubmit = (ev) => {
    ev.preventDefault();
    const h = Number($('own-hours').value),
      m = Number($('own-minutes').value);
    if (
      !Number.isInteger(h) ||
      !Number.isInteger(m) ||
      h < 0 ||
      m < 0 ||
      m > 59 ||
      h * 60 + m < 1 ||
      h * 60 + m > 2880
    ) {
      $('own-error').textContent = 'Indica un tiempo entre 1 minuto y 48 horas.';
      return;
    }
    localTarget = Date.now() + (h * 60 + m) * M;
    localStorage.setItem(key(), String(localTarget));
    $('own-settings').open = false;
    $('own-error').textContent = '';
    form.reset();
    render();
  };
  window.addEventListener('offline', () => {
    current = { ...current, cached: true };
    render();
  });
  setInterval(() => {
    if (!document.hidden) render();
  }, 15000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) render();
  });
  render();
  return {
    clear,
    show(data, cached) {
      if (seen !== scope()) render();
      current = cached ? { ...data, cached: true } : data?.estimates === undefined ? null : data;
      if (!cached && data?.serverTime) offset = data.snapshot ? 0 : data.serverTime - Date.now();
      render();
    },
  };
}
