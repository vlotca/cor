// Starea criptării chatului pe acest dispozitiv: cheia mea, cheile corului, copii pentru cine nu le are.
import { useEffect, useState } from 'react'
import * as S from './secret'

let rpc = null // { uid, identity, setIdentity, epochs, myKeys, dropKey, state, putKeys, newEpoch } din api.js
export const initE2e = (x) => { rpc = x }

let me = null // { uid, seed, jwk, pub, saved }
const raws = new Map() // `${uid}:${cid}:${epoch}` → cheia brută
const keys = new Map() // idem → CryptoKey
const st = new Map() // cid → { status, epoch, saved, ready, total }
const changed = () => window.dispatchEvent(new Event('e2e'))
const slot = (c, e) => `${me.uid}:${c}:${e}`

// off = SQL 032 lipsește; plain = criptarea nu e pornită; recover = alt telefon, trebuie codul; wait = aștept cheia de la cineva; on
export function useE2e(cid) {
  const [, set] = useState(0)
  useEffect(() => {
    const f = () => set((n) => n + 1)
    window.addEventListener('e2e', f)
    return () => window.removeEventListener('e2e', f)
  }, [])
  return st.get(cid) || { status: 'load' }
}

async function identity() {
  const uid = await rpc.uid()
  if (me?.uid !== uid) me = null
  const remote = await rpc.identity(uid)
  if (!remote) {
    const id = await S.newIdentity()
    if (!(await rpc.setIdentity(id.pub, id.box, false))) return identity() // alt dispozitiv a fost mai rapid
    await S.dbPut('id:' + uid, { seed: id.seed, jwk: id.jwk, pub: id.pub })
    me = { uid, ...id, saved: null }
    return true
  }
  const local = me || (await S.dbGet('id:' + uid))
  if (local?.pub !== remote.pub) { me = { uid, remote }; return false }
  me = { ...local, uid, saved: remote.saved }
  return true
}

async function loadKeys(c) {
  const eps = await rpc.epochs(c)
  let mine = null
  for (const { epoch, chk } of eps) {
    const k = slot(c, epoch)
    if (raws.has(k)) continue
    let raw = await S.dbGet('k:' + k)
    if (!raw || !(await S.testCheck(raw, chk))) {
      mine ||= new Map((await rpc.myKeys(c, me.uid)).map((x) => [x.epoch, x.wrapped]))
      if (!mine.has(epoch)) continue
      raw = await S.unwrap(me.jwk, mine.get(epoch), c, epoch, me.uid).catch(() => null)
      // copie stricată: o ștergem, ca altcineva să o facă din nou
      if (!raw || !(await S.testCheck(raw, chk))) { await rpc.dropKey(c, epoch, me.uid); continue }
      await S.dbPut('k:' + k, raw)
    }
    raws.set(k, raw)
    keys.set(k, await S.chatKey(raw))
  }
  return eps
}

const wrapAll = (people, raw, c, epoch) => Promise.all(people.map(async (p) => ({ user_id: p.user_id, pub: p.pub, epoch, wrapped: await S.wrapFor(raw, p.pub, c, epoch, p.user_id) })))

async function newEpoch(c, s) {
  const e = s.epoch + 1, raw = S.newKey()
  return rpc.newEpoch(c, e, await S.makeCheck(raw), await wrapAll(s.people, raw, c, e))
}

let queue = Promise.resolve()
export const sync = (c) => (queue = queue.catch(() => {}).then(() => run(c)))
// Încă în așteptare la un cor: își pregătește perechea de chei, ca dirijorul să îi poată da cheia chiar când îl acceptă
export const prepare = () => (queue = queue.catch(() => {}).then(identity))
const inFlight = new Map()
const syncOnce = (c) => {
  if (!inFlight.has(c)) inFlight.set(c, sync(c).catch(() => {}).finally(() => inFlight.delete(c)))
  return inFlight.get(c)
}
async function run(c, again) {
  let ok
  try {
    ok = await identity()
  } catch (e) {
    if (e.code !== 'PGRST205' && e.code !== '42P01') throw e
    st.set(c, { status: 'off' }) // migrarea 032 nu e rulată încă
    return changed()
  }
  const s = await rpc.state(c)
  const info = { epoch: s.epoch, ready: s.ready, total: s.total, saved: me.saved }
  if (!ok) { st.set(c, { ...info, status: 'recover' }); return changed() }
  // cor nou, fără mesaje: pornește direct criptat (SQL 033). Dacă altcineva a făcut cheia între timp, o luăm pe a lui.
  if (!s.epoch && s.empty && !again) { await newEpoch(c, s); return run(c, true) }
  if (!s.epoch) { st.set(c, { ...info, status: 'plain' }); return changed() }
  const eps = await loadKeys(c)
  const has = raws.has(slot(c, s.epoch))
  // a ieșit cineva din cor: cheie nouă pentru mesajele de acum înainte
  if (has && s.stale && !again) { await newEpoch(c, s); return run(c, true) }
  st.set(c, { ...info, status: has ? 'on' : 'wait' })
  changed()
  const give = []
  for (const { epoch } of eps) {
    const raw = raws.get(slot(c, epoch))
    const lipsa = raw && s.people.filter((p) => p.user_id !== me.uid && !p.has.includes(epoch))
    if (lipsa?.length) give.push(...(await wrapAll(lipsa, raw, c, epoch)))
  }
  if (give.length) await rpc.putKeys(c, give)
}

// Ține cheile la zi cât timp aplicația e deschisă (și face copii pentru membrii noi)
export function useE2eSync(cid) {
  const { status } = useE2e(cid)
  const ms = status === 'wait' ? 15000 : 45000
  useEffect(() => {
    if (!cid) return
    const f = () => document.hidden || sync(cid).catch(() => {})
    f()
    const t = setInterval(f, ms)
    document.addEventListener('visibilitychange', f)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', f) }
  }, [cid, ms])
}

// Pornirea criptării (administratorul general)
export async function startEncryption(c) {
  await sync(c)
  if (st.get(c).status === 'plain') await newEpoch(c, await rpc.state(c))
  await sync(c)
  if (st.get(c).status !== 'on') throw new Error('Cheia chatului lipsește pe acest dispozitiv')
}
// Nimeni nu mai are cheia: un dirijor pornește una nouă. Mesajele vechi reapar dacă cineva regăsește cheia lor.
export async function freshKey(c) { await newEpoch(c, await rpc.state(c)); await sync(c) }

// ─── Recuperare ───
export const myCode = () => (me?.seed ? S.toCode(me.seed) : null)
export async function useCode(text, c) {
  const seed = S.fromCode(text || '')
  if (!seed) throw new Error('Codul are 32 de litere și cifre')
  const uid = await rpc.uid()
  const id = await S.openIdentity(seed, await rpc.identity(uid)).catch(() => null)
  if (!id) throw new Error('Cod greșit')
  await S.dbPut('id:' + uid, { seed, jwk: id.jwk, pub: id.pub })
  me = null
  await sync(c)
}
// Conectarea cu QR: cheia mea, pentru alt dispozitiv al meu. null = nu e nici aici.
export const shareIdentity = () => (queue = queue.catch(() => {}).then(async () => ((await identity()) ? { code: S.toCode(me.seed), jwk: me.jwk, pub: me.pub } : null)))
export const receiveIdentity = (uid, k) => S.dbPut('id:' + uid, { seed: S.fromCode(k.code), jwk: k.jwk, pub: k.pub })
export async function resetIdentity(c) {
  const uid = await rpc.uid(), id = await S.newIdentity()
  await rpc.setIdentity(id.pub, id.box, true)
  await S.dbPut('id:' + uid, { seed: id.seed, jwk: id.jwk, pub: id.pub })
  me = null
  await sync(c)
}
// La ieșirea din cont cheile rămân pe dispozitiv (legate de cont); la ștergerea contului dispar
export const resetE2e = () => { me = null; raws.clear(); keys.clear(); st.clear() }
export const forgetKeys = () => { resetE2e(); return S.dbClear().catch(() => {}) }

// ─── Mesaje ───
const uidKey = (c, e) => me && keys.get(slot(c, e))
async function current(c) {
  if (!st.has(c) || st.get(c).status === 'load') await sync(c)
  const s = st.get(c)
  if (s.status === 'off' || s.status === 'plain' || (s.status === 'recover' && !s.epoch)) return null
  if (s.status !== 'on') throw new Error('Cheia chatului lipsește pe acest dispozitiv')
  return { epoch: s.epoch, key: uidKey(c, s.epoch) }
}
// Întoarce rândul gata de trimis; dacă criptarea nu e pornită, null
export async function lock(c, m, v) {
  // la editare rămâne cheia mesajului: fișierul lui e închis cu ea
  const k = m.enc ? { epoch: m.enc, key: uidKey(c, m.enc) } : await current(c)
  if (k && !k.key) throw new Error('Cheia chatului lipsește pe acest dispozitiv')
  return k && { body: await S.lockMsg(k.key, v, m), enc: k.epoch, has_text: !!v.t }
}
export async function lockFile(c, m, file) {
  const k = await current(c)
  return k && new Blob([await S.seal(k.key, new Uint8Array(await file.arrayBuffer()), S.fileAad(m))])
}
export async function openFile(m, blob) {
  const key = uidKey(m.choir_id, m.enc)
  if (!key) throw new Error('Cheia chatului lipsește pe acest dispozitiv')
  return new Blob([await S.open(key, new Uint8Array(await blob.arrayBuffer()), S.fileAad(m))], { type: m.file_type || 'application/octet-stream' })
}
// Mesajul așa cum îl arată aplicația: text clar în body, numele fișierului în file_name; locked = nu am cheia
export async function reveal(m) {
  if (!m?.enc) return m
  if (!me || !(st.get(m.choir_id)?.epoch >= m.enc)) await syncOnce(m.choir_id)
  const key = uidKey(m.choir_id, m.enc)
  try {
    const v = await S.openMsg(key, m)
    return { ...m, raw: m.body, body: v.t || '', file_name: v.n || null }
  } catch {
    return { ...m, raw: m.body, body: '', locked: true }
  }
}
