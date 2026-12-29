// La copia de Pages solo sirve para lecturas públicas; las escrituras exigen confirmación del servidor.
(() => {
  const original = window.fetch.bind(window);
  const server = 'https://llego-la-luz.woodyhorn256.chatgpt.site';
  const pages = 'https://davidmagiccuba.github.io/llego-la-luz/';
  const admin = location.pathname.endsWith('/admin.html');
  const local = location.origin === server;
  let unavailable = 0;
  function view(u) {
    const k = u.pathname.slice(5),
      z = (u.searchParams.get('zone') || '').toLowerCase();
    const i = ['', 'urbano noris 1', 'urbano noris 2'].indexOf(z);
    if (i < 0) return '';
    if (k === 'history')
      return (
        'history' +
        i +
        '-' +
        ([1, 7, 30].includes(+u.searchParams.get('days')) ? +u.searchParams.get('days') : 7)
      );
    if (k === 'status') return 'status' + i;
    return ['zones', 'overview', 'compare', 'official', 'grid', 'notices'].includes(k) ? k : '';
  }
  async function query(url, opts, ms) {
    const c = new AbortController(),
      t = setTimeout(() => c.abort(), ms);
    try {
      const r = await original(url, {
        ...opts,
        credentials: 'omit',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
        signal: c.signal,
      });
      if (!r.headers.get('content-type')?.includes('application/json'))
        throw Error('No se recibió respuesta de la aplicación.');
      const text = await r.text();
      JSON.parse(text);
      return new Response(text, { status: r.status, headers: { 'content-type': 'application/json' } });
    } finally {
      clearTimeout(t);
    }
  }
  async function snapshot(k) {
    const r = await query(pages + 'datos/' + k + '.json', {}, 8500);
    const x = await r.json(),
      now = Date.now();
    if (!r.ok || !Number.isFinite(x.time) || !x.data || x.time > now + 120000 || now - x.time > 1800000)
      throw Error('Copia sin actualizar');
    if (k.startsWith('status')) {
      if (!Number.isFinite(x.data.serverTime) || now - x.data.serverTime > 1800000)
        throw Error('Estado vencido');
      x.data.snapshot = x.data.serverTime;
    }
    if (k === 'grid') x.data.refreshing = false;
    return Response.json ? Response.json(x.data) : new Response(JSON.stringify(x.data));
  }
  window.fetch = async (path, opts = {}) => {
    if (typeof path !== 'string' || !path.startsWith('/api/')) return original(path, opts);
    if (!navigator.onLine) throw Error('Sin conexión');
    const k = !admin && (opts.method || 'GET') === 'GET' && view(new URL(path, server));
    const direct = () => query(server + path, opts, k ? 6500 : 25000);
    if (!k) {
      const res = await direct();
      if (res.ok) unavailable = 0;
      return res;
    }
    if (unavailable > Date.now()) return snapshot(k).catch(direct);
    let delay;
    try {
      const r = await Promise.any([
        direct()
          .then((x) => {
            if (!x.ok) throw Error();
            return x;
          })
          .catch((e) => {
            unavailable = Date.now() + 150000;
            throw e;
          }),
        new Promise((resolve) => {
          delay = setTimeout(resolve, local ? 1200 : 350);
        }).then(() => snapshot(k)),
      ]);
      return r;
    } catch {
      throw Error('No se pudo actualizar');
    } finally {
      clearTimeout(delay);
    }
  };
  const btn = document.getElementById('test-link');
  if (btn)
    btn.onclick = async () => {
      const msg = document.getElementById('test-link-result');
      btn.disabled = true;
      msg.textContent = 'Comprobando la conexión…';
      try {
        const id = crypto.randomUUID();
        const r = await fetch('/api/probe', {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain' },
          body: JSON.stringify({ id }),
        });
        const d = await r.json();
        if (!r.ok || d.id !== id || !d.ok) throw Error();
        msg.textContent = 'Envío confirmado. La prueba no creó ningún reporte.';
      } catch {
        msg.textContent =
          'No se confirmó el envío. Los reportes pendientes seguirán en este dispositivo.';
      } finally {
        btn.disabled = false;
      }
    };
})();
