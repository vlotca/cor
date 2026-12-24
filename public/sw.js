// Service worker: instalar la app, abrirla sin conexión y recibir avisos.
const CACHE = 'cor-v3'
const LANG = 'cor-limba' // limba aleasă în aplicație (o scrie src/lib/i18n.js), pentru notificări
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './logo.svg']
self.addEventListener('install', (e) => {
  self.skipWaiting()
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {}))
})
self.addEventListener('activate', (e) =>
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== LANG).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  )
)
const guardar = (req, res) => {
  if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy).then(() => limpiar(c))) }
  return res
}
// Los archivos viejos de versiones anteriores se borran: como mucho 40 en caché (los más antiguos salen primero)
const limpiar = (c) => c.keys().then((ks) => {
  const assets = ks.filter((k) => k.url.includes('/assets/'))
  return Promise.all(assets.slice(0, Math.max(0, assets.length - 40)).map((k) => c.delete(k)))
})
self.addEventListener('fetch', (e) => {
  const req = e.request
  const url = new URL(req.url)
  if (req.method !== 'GET' || url.origin !== location.origin) return
  // Archivos con huella (assets/…): nunca cambian, se sirven del móvil al instante
  if (url.pathname.includes('/assets/')) {
    e.respondWith(caches.match(req).then((r) => r || fetch(req).then((res) => guardar(req, res))))
    return
  }
  // Página e iconos: se intenta la red, pero con mala cobertura a los 3 s se abre la copia guardada
  e.respondWith(
    new Promise((resolve) => {
      let hecho = false
      const copia = () => caches.match(req).then((r) => r || caches.match('./'))
      const t = setTimeout(() => copia().then((r) => { if (r && !hecho) { hecho = true; resolve(r) } }), 3000)
      fetch(req)
        .then((res) => { clearTimeout(t); guardar(req, res); if (!hecho) { hecho = true; resolve(res) } })
        .catch(() => { clearTimeout(t); copia().then((r) => { if (!hecho) { hecho = true; resolve(r || Response.error()) } }) })
    })
  )
})

// Notificările vin de la server în română; textele fixe se traduc aici. Ce scriu oamenii rămâne neschimbat.
const TR = [
  ['Repetiție', 'Rehearsal', 'Ensayo'],
  ['Vineri seara', 'Friday evening', 'Viernes por la noche'],
  ['Școala de Sabat', 'Sabbath School', 'Escuela Sabática'],
  ['Concert', 'Concert', 'Concierto'],
  ['Serviciu divin', 'Divine service', 'Culto divino'],
  ['Program special', 'Special program', 'Programa especial'],
  ['Bun venit în cor!', 'Welcome to the choir!', '¡Bienvenido al coro!'],
  ['Ai fost acceptat. Deschide aplicația.', 'You have been accepted. Open the app.', 'Te han aceptado. Abre la aplicación.'],
  ['Dispozitiv nou conectat', 'New device connected', 'Nuevo dispositivo conectado'],
  ['Rol nou în cor', 'New role in the choir', 'Nuevo rol en el coro'],
  ['Ai fost numit dirijor.', 'You are now a conductor.', 'Ahora eres director.'],
]
const CERERE = ['Cerere nouă în cor', 'New request to join', 'Nueva solicitud para el coro']
const FIN = ['. Confirmă dacă vii.', '. Confirm if you are coming.', '. Confirma si vienes.']
const PROG = [['✏️ Schimbat: ', '✏️ Changed: ', '✏️ Cambiado: '], ['❌ Anulat: ', '❌ Cancelled: ', '❌ Anulado: ']]
const VREA = [' vrea să intre în ', ' wants to join ', ' quiere entrar en ']
function traduce(d, i) {
  if (!i) return d
  const fix = (s) => { const r = TR.find((x) => x[0] === s); return r ? r[i] : s }
  let title = d.title || '', body = d.body || ''
  if (title.startsWith('🗓️ ')) {
    title = '🗓️ ' + fix(title.slice(4))
    if (body.endsWith(FIN[0])) body = body.slice(0, -FIN[0].length) + FIN[i]
  } else if (PROG.some((p) => title.startsWith(p[0]))) {
    const p = PROG.find((x) => title.startsWith(x[0]))
    title = p[i] + fix(title.slice(p[0].length))
  } else if (title === CERERE[0]) {
    title = CERERE[i]
    body = body.replace(VREA[0], VREA[i])
  } else if (d.url === '#/' || d.url === '#/dispozitive') {
    title = fix(title)
    body = fix(body)
  }
  return { ...d, title, body }
}
const limba = () => caches.open(LANG).then((c) => c.match('./limba')).then((r) => (r ? r.text() : 'ro')).then((l) => ({ en: 1, es: 2 })[l] || 0).catch(() => 0)

// Mesaj de chat criptat: se deschide aici, cu cheia de pe dispozitiv (același format ca src/lib/secret.js)
const un = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
const chei = (sufix) => new Promise((ok) => {
  const r = indexedDB.open('cor-chei', 1)
  r.onupgradeneeded = () => r.result.createObjectStore('k')
  r.onerror = () => ok([])
  r.onsuccess = () => {
    const s = r.result.transaction('k').objectStore('k'), out = [], q = s.openCursor()
    q.onsuccess = () => { const c = q.result; if (!c) { r.result.close(); return ok(out) } if (String(c.key).startsWith('k:') && String(c.key).endsWith(sufix)) out.push(c.value); c.continue() }
    q.onerror = () => ok(out)
  }
})
async function descifra(d) {
  const m = d.enc
  if (!m) return null
  const te = new TextEncoder(), b = un(m.b)
  for (const raw of await chei(`:${m.c}:${m.e}`)) {
    try {
      const h = await crypto.subtle.importKey('raw', raw, 'HKDF', false, ['deriveBits'])
      const k = await crypto.subtle.importKey('raw', await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: te.encode('cor'), info: te.encode('chat') }, h, 256), 'AES-GCM', false, ['decrypt'])
      const v = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12), additionalData: te.encode(`m:${m.id}:${m.c}:${m.ch}`) }, k, b.slice(12))))
      return (v.t || '').replace(/[*_~]/g, '').slice(0, 140) || '📎 ' + (v.n || '')
    } catch { /* altă cheie */ }
  }
  return null
}

self.addEventListener('push', (e) => {
  let d = {}
  try {
    d = e.data.json()
  } catch {
    d = { title: 'Cor', body: e.data?.text() }
  }
  e.waitUntil(
    Promise.all([limba(), descifra(d).catch(() => null)]).then(([i, t]) => {
      const x = traduce(d, i)
      return t ? { ...x, body: t } : d.body === 'Mesaj nou' ? { ...x, body: ['Mesaj nou', 'New message', 'Mensaje nuevo'][i] } : x
    }).then((d) => self.registration.showNotification(d.title || 'Cor', {
      body: d.body || '',
      icon: 'icon-192.png',
      badge: 'icon-192.png',
      // anunțul se deschide pe Acasă, unde se poate și vota („Toate” e doar pentru citit)
      data: { url: d.url === '#/anunturi' ? '#/' : d.url || '#/' },
      tag: d.url,
      renotify: true,
    }))
  )
})

self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const url = new URL('./' + (e.notification.data?.url || ''), self.registration.scope).href
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const w = list.find((c) => c.url.startsWith(self.registration.scope))
      if (w) return w.navigate(url).then((c) => (c || w).focus())
      return self.clients.openWindow(url)
    })
  )
})
