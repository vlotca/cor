// Criptarea chatului (Web Crypto). Partea de bază e aceeași ca în vlotca/familia, src/secret.js; aici în plus: o pereche de chei
// pentru fiecare om și cheia corului închisă separat pentru fiecare. Fără legătură cu serverul sau React.
// public/sw.js deschide notificările cu același format: dacă schimbi ceva aici, schimbă și acolo.
const te = new TextEncoder(), td = new TextDecoder()
const b64u = (b) => { let s = ''; for (const x of new Uint8Array(b)) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') }
const un = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
const hex = (b) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
const unhex = (s) => Uint8Array.from(s.match(/../g), (x) => parseInt(x, 16))
export const random = (n) => crypto.getRandomValues(new Uint8Array(n))

const aes = async (raw, info) => {
  const k = await crypto.subtle.importKey('raw', raw, 'HKDF', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: te.encode('cor'), info: te.encode(info) }, k, 256)
  return crypto.subtle.importKey('raw', bits, 'AES-GCM', false, ['encrypt', 'decrypt'])
}
const join = (a, b) => { const o = new Uint8Array(a.length + b.length); o.set(a); o.set(b, a.length); return o }
export async function seal(key, data, aad) {
  const iv = random(12)
  return join(iv, new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(aad) }, key, data)))
}
export const open = async (key, d, aad) => new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: d.slice(0, 12), additionalData: te.encode(aad) }, key, d.slice(12)))

// ─── Perechea de chei a unui om ───
const EC = { name: 'ECDH', namedCurve: 'P-256' }
const priv = (jwk) => crypto.subtle.importKey('jwk', jwk, EC, false, ['deriveBits'])
const shared = async (privateKey, pub) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', pub, EC, false, []) }, privateKey, 256))

// seed = codul de recuperare; box = cheia privată închisă cu el
export async function newIdentity() {
  const seed = random(16)
  const p = await crypto.subtle.generateKey(EC, true, ['deriveBits'])
  const jwk = await crypto.subtle.exportKey('jwk', p.privateKey)
  const pub = b64u(await crypto.subtle.exportKey('raw', p.publicKey))
  return { seed, jwk, pub, box: b64u(await seal(await aes(seed, 'box'), te.encode(JSON.stringify(jwk)), 'id:' + pub)) }
}
export async function openIdentity(seed, { pub, box }) {
  return { seed, pub, box, jwk: JSON.parse(td.decode(await open(await aes(seed, 'box'), un(box), 'id:' + pub))) }
}

// Plic pe care îl deschide doar cine are cheia privată a lui „pub”
export async function sealTo(pub, data, info, aad) {
  const e = await crypto.subtle.generateKey(EC, true, ['deriveBits'])
  const epub = new Uint8Array(await crypto.subtle.exportKey('raw', e.publicKey))
  return b64u(join(epub, await seal(await aes(await shared(e.privateKey, un(pub)), info), data, aad)))
}
export async function openFrom(key, box, info, aad) {
  const w = un(box)
  return open(await aes(await shared(key, w.slice(0, 65)), info), w.slice(65), aad)
}
// Pereche de unică folosință, doar în memorie (conectarea cu QR)
export async function newPair() {
  const p = await crypto.subtle.generateKey(EC, false, ['deriveBits'])
  return { key: p.privateKey, pub: b64u(await crypto.subtle.exportKey('raw', p.publicKey)) }
}
export const digest = async (s) => b64u(await crypto.subtle.digest('SHA-256', te.encode(s)))

// ─── Cheia corului ───
export const newKey = () => random(32)
export const wrapFor = (raw, pub, c, epoch, user) => sealTo(pub, raw, 'wrap', `k:${c}:${epoch}:${user}`)
export const unwrap = async (jwk, wrapped, c, epoch, user) => openFrom(await priv(jwk), wrapped, 'wrap', `k:${c}:${epoch}:${user}`)
export const chatKey = (raw) => aes(raw, 'chat')
export const makeCheck = async (raw) => b64u(await seal(await chatKey(raw), te.encode('ok'), 'check'))
export const testCheck = async (raw, c) => { try { await open(await chatKey(raw), un(c), 'check'); return true } catch { return false } }

// Mesajul e legat de id, cor și canal: serverul nu îl poate muta. v = { t: text, n?: numele fișierului }
const aad = (m) => `m:${m.id}:${m.choir_id}:${m.channel}`
export const lockMsg = async (key, v, m) => b64u(await seal(key, te.encode(JSON.stringify(v)), aad(m)))
export const openMsg = async (key, m) => JSON.parse(td.decode(await open(key, un(m.body), aad(m))))
export const fileAad = (m) => 'f:' + m.id

// Codul de recuperare: 8 grupuri de 4
export const toCode = (seed) => hex(seed).toUpperCase().match(/.{4}/g).join('-')
export const fromCode = (s) => { const h = s.replace(/[^0-9a-f]/gi, '').toLowerCase(); return h.length === 32 ? unhex(h) : null }

// ─── Pe dispozitiv (IndexedDB, ca să le vadă și service worker-ul) ───
const db = () => new Promise((ok, no) => { const r = indexedDB.open('cor-chei', 1); r.onupgradeneeded = () => r.result.createObjectStore('k'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })
const tx = async (mode, fn) => { const d = await db(); try { return await new Promise((ok, no) => { const t = d.transaction('k', mode), r = fn(t.objectStore('k')); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error) }) } finally { d.close() } }
export const dbGet = (k) => tx('readonly', (s) => s.get(k))
export const dbPut = (k, v) => tx('readwrite', (s) => { s.put(v, k) })
export const dbClear = () => tx('readwrite', (s) => { s.clear() })
