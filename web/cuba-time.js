// La prórroga del horario de verano de 2026 no está en todas las versiones de tzdata.
// https://www.granma.cu/cuba/2026-10-24/informan-sobre-continuidad-del-horario-de-verano-24-10-2026-14-10-21
export function cubaZone(t) {
  return t >= Date.UTC(2026, 9, 25) && t < Date.UTC(2027, 10, 7, 5) ? 'Etc/GMT+4' : 'America/Havana';
}
export function formatter(locale, options) {
  const cache = new Map();
  return (t) => {
    const timeZone = cubaZone(t);
    if (!cache.has(timeZone))
      cache.set(timeZone, new Intl.DateTimeFormat(locale, { ...options, timeZone }));
    return cache.get(timeZone);
  };
}
const date = formatter('sv-SE', { year: 'numeric', month: '2-digit', day: '2-digit' });
export const cubaDay = (t) => date(t).format(t);
export const cubaStamp = (t) => new Date(t).toLocaleString('es-CU', { timeZone: cubaZone(t) });
