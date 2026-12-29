import { formatter } from './cuba-time.js';
const hour = formatter('es-CU', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const at = (t) => hour(t).format(t);
export function manualReading(s, now = Date.now()) {
  if (!s?.manual?.length) return null;
  const active = s.manual.filter((x) => x.expires > now);
  if (!active.length)
    return {
      state: 'unknown',
      title: 'Aviso vencido',
      detail: 'Actualiza para ver el estado actual.',
      at: s.latest,
      pending: true,
      last: 'Sin confirmar',
      manual: true,
    };
  const label = (x) => (x.state === 'on' ? 'Hay luz' : x.fault ? 'Sin luz por avería' : 'Sin luz');
  const partial = active.length === 1 && !s.zone && s.scope !== 'zone';
  const first = active[0];
  const same = active.every((x) => label(x) === label(first));
  const differing = !same || partial;
  return {
    manual: true,
    at: s.latest,
    state: differing ? 'mixed' : first.state,
    pending: false,
    title: partial
      ? 'Circuito ' + first.zone.slice(-1) + ' · ' + label(first)
      : same
        ? label(first)
        : 'Estado por circuito',
    detail:
      'Administración · ' +
      (same && active.every((x) => x.expires === first.expires)
        ? 'Vigente hasta las ' + at(first.expires)
        : active
            .map((x) => 'C' + x.zone.slice(-1) + ' · ' + label(x) + ' hasta las ' + at(x.expires))
            .join(' / ')),
    last: differing ? 'Por circuito' : label(first),
  };
}
// Las proporciones son observaciones de la muestra, nunca probabilidades de apagón.
export function interpret(snapshot, grid, now = Date.now()) {
  const on = snapshot.on || 0,
    off = snapshot.off || 0,
    total = on + off;
  const official = snapshot.official;
  const interrupted = official?.state === 'off' && now - official.observed <= 10800000;
  const current = total && snapshot.latest && now - snapshot.latest <= 21600000;
  const verified = grid && !grid.stale;
  let local;
  if (snapshot.manual) {
    const r = manualReading(snapshot, now);
    local = r.title + ' · ' + r.detail;
  } else if ((snapshot.trusted || snapshot.changed) && current) local = reportLabel(snapshot);
  else if (!current)
    local = interrupted
      ? 'El parte recoge cortes en la selección. Faltan reportes recientes de vecinos.'
      : 'Sin evidencia local reciente para confirmar el servicio.';
  else {
    const pct = Math.round((off * 100) / total);
    const sample =
      total === 1
        ? on
          ? 'Un vecino reporta que hay luz. Falta confirmación.'
          : 'Un vecino reporta un apagón. Falta confirmación.'
        : off === 0
          ? total + ' dispositivos reportaron luz.'
          : off + ' de ' + total + ' dispositivos reportaron apagón (' + pct + ' %).';
    const match =
      interrupted && on
        ? ' Hay cortes en el parte y reportes de luz. Pueden corresponder a distintos lugares u horas.'
        : interrupted && off
          ? ' También hay cortes en el parte oficial.'
          : on && off
            ? ' Hay reportes en ambos sentidos.'
            : '';
    local = sample + match;
  }
  const context = !verified
    ? 'Falta un pronóstico nacional vigente.'
    : grid.gap > 0
      ? 'El déficit previsto equivale al ' +
        String(grid.percentage).replace('.', ',') +
        ' % de la demanda del país en el pico.'
      : 'La disponibilidad prevista cubre la demanda nacional del pico.';
  return { context, local };
}

// El sentido del aviso y el nivel de confirmación son datos independientes.
export function reportLabel(s) {
  if (s.manual) return manualReading(s).title;
  if (s.changed && !s.trusted)
    return s.state === 'on' ? 'Regreso confirmado por vecinos' : 'Nuevo corte confirmado por vecinos';
  if (s.trusted) return s.state === 'on' ? 'Hay luz · Colaborador' : 'Sin luz · Colaborador';
  if (s.on && s.off) return 'Reportes con y sin luz';
  if (s.on) return 'Reportan que hay luz';
  if (s.off) return 'Reportan un apagón';
  return 'Sin reportes recientes';
}

export function liveReport(s, now = Date.now()) {
  if (s?.manual) return manualReading(s, now);
  if (!s?.latest || now - s.latest >= 3 * 3600000 || s.latest > now + 120000 || !(s.on || s.off))
    return null;
  if (s.trusted || s.changed)
    return {
      state: s.state,
      title: reportLabel(s),
      detail: s.trusted
        ? 'Confirmado por un colaborador'
        : s.recentCount + ' avisos recientes coincidentes',
      pending: false,
      at: s.latest,
      last: s.state === 'on' ? 'Con luz' : 'Sin luz',
    };
  const tally = s.recent || s;
  const state = tally.on && tally.off ? 'mixed' : tally.on ? 'on' : 'off';
  const direction = state === 'mixed' ? s.latestState || 'mixed' : state;
  const count = (tally.on || 0) + (tally.off || 0);
  const pending = state !== 'mixed' && count < (s.threshold || 3);
  const title = reportLabel(tally);
  const summary = count === 1 ? '1 aviso' : count + ' avisos';
  const detail =
    summary +
    (pending ? ' · Por confirmar' : state === 'mixed' ? ' · Hay diferencias' : ' coincidentes');
  const last = direction === 'on' ? 'Con luz' : direction === 'off' ? 'Sin luz' : 'Con y sin luz';
  return { state, title, detail, pending, at: s.latest, last };
}

export function mapReading(s, now = Date.now()) {
  const live = liveReport(s, now);
  if (live?.manual) return { state: live.state, label: live.title + ' · ' + live.detail };
  const outage = s.official?.state === 'off' && now - s.official.observed < 3 * 3600000;
  if (!live)
    return outage
      ? { state: 'off', label: 'Parte con apagones' }
      : { state: 'unknown', label: 'Sin datos recientes' };
  if (
    outage &&
    live.state === 'on' &&
    !(!live.pending && s.latest > s.official.observed && (s.zone || s.scope === 'zone'))
  )
    return { state: 'mixed', label: 'Reportan luz · Hay cortes en el parte' };
  if (live.state === 'mixed')
    return { state: 'mixed', label: 'Avisos mixtos · Último aviso ' + live.last.toLowerCase() };
  return { state: live.state, label: live.last + ' · ' + live.detail };
}
