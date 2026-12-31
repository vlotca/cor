// Legătura cu Supabase (conturi, bază de date, fișiere, notificări).
import './lib/drive' // primul: ia răspunsul Google din adresă înaintea clientului Supabase
import { createClient } from '@supabase/supabase-js'
import { ACTIVITY_LOG } from './config'
import { initE2e, sync, lock, lockFile, openFile, reveal, resetE2e, forgetKeys, shareIdentity, receiveIdentity } from './lib/e2e'
import { signIn as cuAmprenta, resolveUsed, markHere, isHere } from './lib/amprenta'
import { openLink, sealLink } from './lib/qrlink'

const URL_ = import.meta.env.VITE_SUPABASE_URL
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY
export const configured = !!(URL_ && KEY)
const sb = configured ? createClient(URL_, KEY) : null

const ok = ({ data, error }) => {
  if (error) throw Object.assign(new Error(traduce(error.message)), { code: error.code || error.statusCode })
  return data
}
// Erorile Supabase vin în engleză: cele care pot apărea unui om obișnuit, pe românește
const ERORI = [
  [/^Invalid login credentials/, 'Email sau parolă greșită'],
  [/^Email not confirmed/, 'Confirmă emailul: deschide linkul primit'],
  [/^User already registered/, 'Există deja un cont cu acest email'],
  [/Failed to fetch|NetworkError|Load failed|fetch failed|Failed to send a request/i, 'Fără conexiune. Încearcă din nou.'],
  [/should be different from the old password/i, 'Parola nouă trebuie să fie diferită de cea veche'],
  [/^Password should|weak password|known to be weak/i, 'Parola e prea slabă. Alege una mai lungă.'],
  [/rate limit|only request this after|too many requests/i, 'Prea multe încercări. Așteaptă puțin și încearcă din nou.'],
  [/invalid format|Email address .* is invalid/i, 'Emailul nu e scris corect'],
  [/JWT expired|session.*(expired|not found|missing)|refresh token/i, 'Sesiunea a expirat. Intră din nou în cont.'],
  [/AAL2 session is required/i, 'Pentru asta e nevoie de verificarea în 2 pași. Fă-o de pe telefonul unde ai intrat cu parola.'],
  [/row-level security|permission denied/i, 'Nu ai permisiune'],
  [/mime type .* not supported/i, 'Tipul acesta de fișier nu e acceptat'],
  [/exceeded the maximum allowed size/i, 'Fișierul e prea mare'],
]
const traduce = (m) => ERORI.find(([re]) => re.test(m || ''))?.[1] || m

const passkeyOk = ({ data, error }) => {
  if (!error) return data
  const name = error.cause?.name || error.name
  throw new Error(
    {
      passkey_disabled: 'Intrarea cu amprenta nu e activată încă',
      webauthn_credential_not_found: 'Amprenta nu e activată pentru niciun cont. Intră cu parola și activeaz-o în Profil.',
      webauthn_credential_exists: 'Amprenta e deja activată pe acest telefon',
      ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED: 'Amprenta e deja activată pe acest telefon',
      too_many_passkeys: 'Ai prea multe dispozitive cu amprentă. Șterge unul din listă.',
    }[error.code] || (['NotAllowedError', 'AbortError'].includes(name) ? 'Anulat sau fără amprentă salvată pe acest dispozitiv' : traduce(error.message)),
  )
}

const uid = async () => {
  const { data } = await sb.auth.getSession()
  const id = data.session?.user?.id
  if (!id) throw new Error('Nu ești în cont')
  return id
}
async function dropPush() {
  try {
    const reg = await navigator.serviceWorker?.getRegistration()
    const sub = await reg?.pushManager?.getSubscription()
    if (!sub) return
    await Promise.race([sb.from('push_subscriptions').delete().eq('endpoint', sub.endpoint), new Promise((r) => setTimeout(r, 3000))])
    await sub.unsubscribe()
  } catch { /* ieșirea din cont merge oricum */ }
}
// Tipul după extensie: telefoanele dau tipuri diferite pentru același fișier, iar serverul acceptă doar câteva
const TIPURI = { pdf: 'application/pdf', mid: 'audio/midi', midi: 'audio/midi' }

const back = () => location.origin + location.pathname

export const api = {
  onAuthChange: (cb) => sb.auth.onAuthStateChange((event) => setTimeout(() => cb(event), 0)).data.subscription,

  // ─── Cont ───
  async getSession() {
    const { data, error } = await sb.auth.getSession()
    // fără rețea sesiunea rămâne salvată pe telefon: nu înseamnă că ai ieșit din cont
    if (error?.name === 'AuthRetryableFetchError') throw error
    const user = data.session?.user
    if (!user) return null
    const aal = ok(await sb.auth.mfa.getAuthenticatorAssuranceLevel())
    // intrat cu QR: verificarea a trecut-o telefonul, iar serverul știe sesiunea (SQL 034)
    if (aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2' && !ok(await sb.rpc('mfa_ok'))) return { needsMfa: true }
    const choirs = ok(await sb.rpc('my_choirs')).map((c) => ({ member: true, ...c }))
    const sup = await sb.rpc('is_super') // înainte de migrarea 012 nu există: false
    return { id: user.id, email: user.email, choirs, super: sup.data === true }
  },
  async signUp({ email, password }) {
    const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: back() } })
    if (error) throw new Error(traduce(error.message))
    return data.session ? 'ok' : 'confirm'
  },
  async signIn({ email, password }) {
    ok(await sb.auth.signInWithPassword({ email, password }))
  },
  // Ieșirea oprește și notificările pe acest dispozitiv (altfel ar continua să vină pentru contul vechi)
  async signOut() {
    await dropPush()
    resetE2e()
    return sb.auth.signOut({ scope: 'local' })
  },
  async resetPassword(email) {
    ok(await sb.auth.resetPasswordForEmail(email, { redirectTo: back() }))
  },
  async updatePassword(password) {
    ok(await sb.auth.updateUser({ password }))
  },
  async checkPassword(password) {
    // Client separat, fără sesiune salvată: verifică parola fără să atingă sesiunea curentă
    const { data } = await sb.auth.getSession()
    const tmp = createClient(URL_, KEY, { auth: { persistSession: false, autoRefreshToken: false, storageKey: 'verif' } })
    const { error } = await tmp.auth.signInWithPassword({ email: data.session?.user?.email, password })
    if (error) throw new Error('Parolă greșită')
    await tmp.auth.signOut({ scope: 'local' }).catch(() => {})
  },
  async deleteAccount() {
    ok(await sb.rpc('delete_my_account'))
    await dropPush()
    await forgetKeys()
    await sb.auth.signOut({ scope: 'local' })
  },

  // ─── Intrare cu amprenta (passkey) ───
  // Merge doar pe adresa setată în Supabase la Authentication → Passkeys
  passkeySupported: () => !!window.PublicKeyCredential,
  async passkeySignIn() {
    passkeyOk(await cuAmprenta(() => sb.auth.signInWithPasskey()))
  },
  async passkeyAdd() {
    const r = await sb.auth.registerPasskey()
    if (['ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED', 'webauthn_credential_exists'].includes(r.error?.code)) {
      markHere(...((await api.passkeyList()) || []).map((p) => p.id)) // era deja aici
      return
    }
    markHere(passkeyOk(r).id)
  },
  // null = nu e activat în Supabase
  async passkeyList() {
    const r = await sb.auth.passkey.list()
    if (r.error?.code === 'passkey_disabled') return null
    const list = passkeyOk(r)
    resolveUsed(list)
    return list
  },
  passkeyHere: isHere, // e dispozitivul acesta în listă?
  async passkeyDelete(passkeyId) {
    passkeyOk(await sb.auth.passkey.delete({ passkeyId }))
  },

  // ─── Intrare pe alt dispozitiv cu cod QR (SQL 034, funcția „conectare”) ───
  // Pe telefonul conectat. Cu amprenta (fără password) sau cu parola: o intrare separată, care nu atinge sesiunea curentă,
  // verificată apoi și pe server.
  async qrApprove(link, password) {
    const can = await sb.rpc('qr_can')
    if (can.error?.code === 'PGRST202') throw new Error('Conectarea cu QR nu e activată încă')
    if (!ok(can)) throw new Error('Acest dispozitiv a intrat și el cu QR. Folosește telefonul unde ai intrat cu parola.')
    const user = await uid()
    const tmp = createClient(URL_, KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'verif' } })
    let proof
    if (password) {
      const { data: s } = await sb.auth.getSession()
      const { data: d, error: e } = await tmp.auth.signInWithPassword({ email: s.session?.user?.email, password })
      if (e) throw new Error(e.code === 'invalid_credentials' ? 'Parolă greșită' : traduce(e.message))
      proof = d.session
    } else proof = passkeyOk(await cuAmprenta(() => tmp.auth.signInWithPasskey())).session
    const drop = () => tmp.auth.signOut({ scope: 'local' }).catch(() => {})
    if (proof.user.id !== user) {
      await drop()
      throw new Error('Amprenta e a altui cont. Confirmă cu parola.')
    }
    const key = await shareIdentity().catch(() => null) // fără cheia chatului, intrarea în cont merge oricum
    const { data, error } = await sb.functions.invoke('conectare', { method: 'POST', body: { proof: proof.access_token } })
    await drop()
    if (error || !data?.refresh_token) throw new Error(error?.name === 'FunctionsFetchError' ? 'Fără conexiune. Încearcă din nou.' : 'Conectarea nu a reușit. Încearcă din nou.')
    const r = await sb.rpc('qr_put', { link: link.id, sealed: await sealLink(link, { session: data, user, key }), dev: link.device })
    if (r.error?.code === '23505') throw new Error('Codul QR a fost deja folosit. Fă unul nou.')
    ok(r)
    return { key: !!key }
  },
  // Pe dispozitivul nou: false = telefonul nu a confirmat încă
  async qrSignIn(link) {
    const r = await sb.rpc('qr_take', { secret: link.secret })
    if (r.error?.code === 'PGRST202') throw new Error('Conectarea cu QR nu e activată încă')
    if (r.error || !r.data) return false // fără rețea: întreabă din nou
    const { session, user, key } = await openLink(link, r.data)
    if (key) await receiveIdentity(user, key).catch(() => {}) // înainte de intrare, ca chatul să se deschidă direct
    ok(await sb.auth.setSession(session))
    return true
  },
  // null = SQL 035 nu e rulat încă
  async myDevices() {
    const r = await sb.rpc('my_devices')
    return r.error?.code === 'PGRST202' ? null : ok(r)
  },
  dropDevice: async (d) => ok(await sb.rpc('drop_device', { d })),
  async signOutOthers() {
    ok(await sb.auth.signOut({ scope: 'others' }))
  },

  // ─── Verificare în 2 pași ───
  async mfaStatus() {
    const f = ok(await sb.auth.mfa.listFactors())
    return { enabled: f.totp.length > 0, factorId: f.totp[0]?.id }
  },
  async mfaEnroll() {
    const f = ok(await sb.auth.mfa.listFactors())
    for (const x of f.all.filter((x) => x.status === 'unverified')) await sb.auth.mfa.unenroll({ factorId: x.id })
    const d = ok(await sb.auth.mfa.enroll({ factorType: 'totp', issuer: 'Cor', friendlyName: 'Cor ' + Date.now() }))
    // Codul QR îl facem noi, ca în aplicația de coduri să scrie clar „Cor”, nu adresa site-ului
    const { data } = await sb.auth.getSession()
    const email = data.session?.user?.email || ''
    const uri = `otpauth://totp/${encodeURIComponent('Cor:' + email)}?secret=${d.totp.secret}&issuer=Cor&algorithm=SHA1&digits=6&period=30`
    const { toDataURL } = await import('qrcode')
    return { factorId: d.id, qr: await toDataURL(uri, { margin: 1, width: 220 }), secret: d.totp.secret }
  },
  async mfaVerify(factorId, code) {
    if (!factorId) factorId = ok(await sb.auth.mfa.listFactors()).totp[0]?.id
    const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code: code.trim() })
    if (error) throw new Error(/invalid|expired/i.test(error.message) ? 'Cod greșit sau expirat' : traduce(error.message))
  },
  async mfaDisable(factorId) {
    ok(await sb.auth.mfa.unenroll({ factorId }))
    await sb.auth.refreshSession()
  },

  // ─── Cor și membri ───
  async createChoir(name, code) {
    const id = ok(await sb.rpc('create_choir', { cname: name, code }))
    await sync(id).catch(() => {}) // face și cheia chatului; dacă nu reușește, o face primul care deschide corul
    return id
  },
  listChoirs: async () => ok(await sb.rpc('list_choirs')),
  adminChoirs: async () => ok(await sb.rpc('admin_choirs')),
  updateChoir: async (c, name, code) => ok(await sb.rpc('update_choir', { c, cname: name, code })),
  superMembership: async (c, join, myName, voice) => ok(await sb.rpc('super_membership', { c, join_it: join, my_name: myName, my_voice: voice })),
  async joinChoir(code, myName, voice) {
    const id = ok(await sb.rpc('join_choir', { code, my_name: myName, my_voice: voice }))
    if (!id) throw new Error('Cod greșit. Cere-l din nou dirijorului.')
    return id
  },
  choirCode: async (c) => ok(await sb.rpc('choir_code', { c })),
  newChoirCode: async (c) => ok(await sb.rpc('new_choir_code', { c })),
  setChoirCode: async (c, code) => ok(await sb.rpc('set_choir_code', { c, code })),
  renameChoir: async (c, name) => ok(await sb.from('choirs').update({ name }).eq('id', c)),
  async listMembers(c) {
    return ok(await sb.from('members').select('user_id, name, voice, role, status, created_at').eq('choir_id', c).order('name'))
  },
  async choirOwner(c) {
    const { data } = await sb.from('choirs').select('owner_id').eq('id', c).maybeSingle()
    return data?.owner_id || null
  },
  transferOwner: async (c, u) => ok(await sb.rpc('transfer_owner', { c, uid: u })),
  async updateMe(c, patch) {
    ok(await sb.from('members').update(patch).eq('choir_id', c).eq('user_id', await uid()))
  },
  async setMember(c, u, role, status) {
    ok(await sb.rpc('set_member', { c, uid: u, new_role: role, new_status: status }))
    sync(c).catch(() => {}) // membrul acceptat primește imediat cheia chatului
  },
  setVoice: async (c, u, voice) => ok(await sb.rpc('set_voice', { c, uid: u, new_voice: voice })), // SQL 036
  leaveChoir: async (c) => ok(await sb.from('members').delete().eq('choir_id', c).eq('user_id', await uid())),
  removeMember: async (c, u) => ok(await sb.from('members').delete().eq('choir_id', c).eq('user_id', u)),

  // ─── Evenimente și prezență ───
  // summary = numere pe voce/status (fără nume). Fără migrarea 011: null, se numără din attendance.
  async listEvents(c, { past = false } = {}) {
    // evenimentele repetate care au trecut primesc următoarea dată (SQL 027; fără el se ignoră)
    if (!past) await sb.rpc('events_roll', { c })
    const now = new Date(Date.now() - 3 * 3600e3).toISOString()
    let q = sb.from('events').select('*, attendance(user_id, status), event_songs(position, song:songs(id, title))').eq('choir_id', c)
    q = past ? q.lt('starts_at', now).order('starts_at', { ascending: false }).limit(30) : q.gte('starts_at', now).order('starts_at')
    return withSummary(ok(await q))
  },
  async getEvent(id) {
    const ev = ok(await sb.from('events').select('*, attendance(user_id, status, note), event_songs(position, song:songs(id, title, number, song_key))').eq('id', id).maybeSingle())
    return ev && (await withSummary([ev]))[0]
  },
  async saveEvent(ev) {
    const { id, attendance, event_songs, ...row } = ev
    if (id) return ok(await sb.from('events').update(row).eq('id', id).select().single())
    return ok(await sb.from('events').insert({ ...row, created_by: await uid() }).select().single())
  },
  // Anulează doar data aceasta dintr-o serie: pune următoarea dată (ca events_roll din SQL 028), apoi o șterge
  async skipEvent(ev) {
    const d = new Date(ev.starts_at)
    do {
      if (ev.repeat === 'lunar') d.setMonth(d.getMonth() + 1)
      else d.setDate(d.getDate() + (ev.repeat === '2saptamani' ? 14 : 7))
    } while (d < Date.now())
    const zi = d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' })
    const continua = !ev.repeat_until || zi <= ev.repeat_until
    if (continua) {
      const { choir_id, kind, title, place, notes, repeat, repeat_until } = ev
      await api.saveEvent({ choir_id, kind, title, place, notes, repeat, repeat_until: repeat_until || null, starts_at: d.toISOString() })
    }
    await api.deleteEvent(ev.id)
    return continua ? d : null // data următoare
  },
  deleteEvent: async (id) => ok(await sb.from('events').delete().eq('id', id)),
  async setAttendance(eventId, status, note = null) {
    ok(await sb.from('attendance').upsert({ event_id: eventId, user_id: await uid(), status, note, updated_at: new Date().toISOString() }))
  },
  async setEventSongs(eventId, songIds) {
    ok(await sb.from('event_songs').delete().eq('event_id', eventId))
    if (songIds.length) ok(await sb.from('event_songs').insert(songIds.map((song_id, position) => ({ event_id: eventId, song_id, position }))))
  },

  // ─── Cântări ───
  async listSongs(c) {
    const cols = 'id, title, number, author, song_key, pdf_path, created_at, song_audio(voice, created_at)'
    const r = await sb.from('songs').select(cols + ', approved, created_by').eq('choir_id', c).order('title')
    // înainte de migrarea 007 coloana „approved” nu există: lista merge ca înainte
    if (r.error && /approved/.test(r.error.message)) return ok(await sb.from('songs').select(cols).eq('choir_id', c).order('title'))
    return ok(r)
  },
  async getSong(id) {
    return ok(await sb.from('songs').select('*, song_audio(id, voice, path, created_at)').eq('id', id).maybeSingle())
  },
  async saveSong(s) {
    const { id, song_audio, ...row } = s
    if (id) return ok(await sb.from('songs').update(row).eq('id', id).select().single())
    return ok(await sb.from('songs').insert({ ...row, created_by: await uid() }).select().single())
  },
  deleteSong: async (id) => ok(await sb.from('songs').delete().eq('id', id)),
  async songHistory(songId) {
    return ok(await sb.from('event_songs').select('event:events(id, title, starts_at)').eq('song_id', songId))
      .map((r) => r.event).filter(Boolean).sort((a, b) => b.starts_at.localeCompare(a.starts_at))
  },

  // ─── Fișiere ───
  async upload(choirId, songId, file) {
    const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '')
    if (/^(amr|3gp|3gpp|wma|aiff?)$/.test(ext)) throw new Error('Formatul acesta nu se poate asculta în aplicație. Folosește MP3, M4A sau WAV.')
    const path = `${choirId}/${songId}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`
    ok(await sb.storage.from('cor').upload(path, file, { contentType: TIPURI[ext] || file.type || undefined }))
    return path
  },
  async removeFile(path) {
    if (path) await sb.storage.from('cor').remove([path])
  },
  async fileUrl(path) {
    return ok(await sb.storage.from('cor').createSignedUrl(path, 3600)).signedUrl
  },
  async setAudio(songId, voice, path) {
    ok(await sb.from('song_audio').upsert({ song_id: songId, voice, path, created_at: new Date().toISOString() }, { onConflict: 'song_id,voice' }))
  },
  deleteAudio: async (id) => ok(await sb.from('song_audio').delete().eq('id', id)),

  // ─── Adnotări pe partitură ───
  async listAnnotations(songId) {
    return ok(await sb.from('annotations').select('*').eq('song_id', songId).order('created_at'))
  },
  async addAnnotation(a) {
    return ok(await sb.from('annotations').insert(a).select().single())
  },
  deleteAnnotation: async (id) => ok(await sb.from('annotations').delete().eq('id', id)),

  // ─── Anunțuri ───
  async listAnnouncements(c, limit = 30) {
    return ok(await sb.from('announcements').select('*').eq('choir_id', c).order('created_at', { ascending: false }).limit(limit))
  },
  async addAnnouncement(c, title, body, poll = null, ends_at = null) {
    ok(await sb.from('announcements').insert({ choir_id: c, title, body, created_by: await uid(), ...(poll ? { poll } : {}), ...(ends_at ? { ends_at } : {}) }))
  },
  updateAnnouncement: async (id, title, body, ends_at) => ok(await sb.from('announcements').update({ title, body, ends_at }).eq('id', id)),
  pollResults: async (a) => ok(await sb.rpc('poll_results', { a })),
  async vote(a, option, multi, mine) {
    const me = await uid()
    if (mine.includes(option)) return ok(await sb.from('poll_votes').delete().eq('announcement_id', a).eq('user_id', me).eq('option', option))
    if (!multi && mine.length) ok(await sb.from('poll_votes').delete().eq('announcement_id', a).eq('user_id', me))
    ok(await sb.from('poll_votes').insert({ announcement_id: a, option }))
  },
  closePoll: async (id, closed) => ok(await sb.from('announcements').update({ poll_closed: closed }).eq('id', id)),
  deleteAnnouncement: async (id) => ok(await sb.from('announcements').delete().eq('id', id)),

  adminSetPassword: async (uid, pw) => ok(await sb.rpc('admin_set_password', { uid, pw })),

  // ─── Chat ───
  // Ultimele 100 (sau cele dinainte de `before`). older = data de la care se cer cele mai vechi, null dacă nu mai sunt
  async listMessages(c, channel, before) {
    let q = sb.from('messages').select('*').eq('choir_id', c).eq('channel', channel).order('created_at', { ascending: false }).limit(100)
    if (before) q = q.lt('created_at', before)
    const rows = ok(await q)
    // fără mesajele ascunse de mine (înainte de migrarea 016 tabelul lipsește: nu ascunde nimic)
    const { data: h } = rows.length ? await sb.from('message_hidden').select('message_id').in('message_id', rows.map((r) => r.id)) : { data: [] }
    const hid = new Set((h || []).map((x) => x.message_id))
    return { list: await Promise.all(rows.filter((r) => !hid.has(r.id)).reverse().map(reveal)), older: rows.length === 100 ? rows[99].created_at : null }
  },
  hideMessage: async (id) => ok(await sb.from('message_hidden').insert({ message_id: id })),
  async sendMessage(c, channel, body, file) {
    try {
      return await api.postMessage(c, channel, body, file)
    } catch (e) {
      // criptarea a pornit cât timp aplicația era deschisă: ia cheia și mai încearcă o dată
      if (!/^Chatul e criptat acum/.test(e.message)) throw e
      await sync(c)
      return api.postMessage(c, channel, body, file)
    }
  },
  async postMessage(c, channel, body, file) {
    const row = { id: crypto.randomUUID(), choir_id: c, channel, body }
    const enc = await lock(c, row, { t: body, ...(file ? { n: file.name.slice(0, 200) } : {}) })
    if (enc) Object.assign(row, enc)
    if (file) {
      const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10) || 'bin'
      const path = `${c}/${channel}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`
      ok(await sb.storage.from('chat').upload(path, enc ? await lockFile(c, row, file) : file, { contentType: enc ? 'application/octet-stream' : file.type || 'application/octet-stream' }))
      Object.assign(row, { file_path: path, file_name: enc ? null : file.name.slice(0, 200), file_size: file.size, file_type: (file.type || '').slice(0, 100) })
      const r = await sb.from('messages').insert(row)
      if (r.error) await sb.storage.from('chat').remove([path])
      return ok(r)
    }
    return ok(await sb.from('messages').insert(row))
  },
  // Mesaje programate (SQL 039): criptate aici, trimise de server la ora aleasă
  async listScheduled(c, channel) {
    return Promise.all(ok(await sb.from('scheduled_messages').select('*').eq('choir_id', c).eq('channel', channel).order('send_at')).map(reveal))
  },
  async scheduleMessage(c, channel, body, at) {
    const row = { id: crypto.randomUUID(), choir_id: c, channel }
    const enc = await lock(c, row, { t: body })
    if (!enc) throw new Error('Cheia chatului lipsește pe acest dispozitiv')
    ok(await sb.from('scheduled_messages').insert({ ...row, body: enc.body, enc: enc.enc, send_at: at.toISOString() }))
  },
  // false = a plecat deja
  dropScheduled: async (id) => ok(await sb.from('scheduled_messages').delete().eq('id', id).select('id')).length > 0,
  // Spațiu aproape plin (SQL 040): șterge cele mai vechi poze din chat, apoi curăță mesajele lor
  async cleanOldPhotos() {
    const paths = ok(await sb.rpc('chat_old_photos'))
    if (!paths?.length) return
    ok(await sb.storage.from('chat').remove(paths))
    ok(await sb.rpc('chat_old_photos'))
  },
  // Vocea dictată → text (functions/api/transcrie.js); înregistrarea nu se păstrează
  async transcribe(blob) {
    const { data } = await sb.auth.getSession()
    let r
    try {
      r = await fetch('/api/transcrie', { method: 'POST', headers: { authorization: 'Bearer ' + data.session?.access_token }, body: blob })
    } catch {
      throw new Error('Fără conexiune. Încearcă din nou.')
    }
    if (!r.ok) throw new Error(r.status === 429 ? 'Dictarea gratuită s-a terminat pe azi' : 'Dictarea nu a mers. Încearcă din nou.')
    return (await r.json()).text
  },
  // Fișier criptat: se descarcă și se deschide aici; întoarce o adresă locală (blob:)
  async chatFileUrl(m, download) {
    if (m.enc) return URL.createObjectURL(await openFile(m, ok(await sb.storage.from('chat').download(m.file_path))))
    return ok(await sb.storage.from('chat').createSignedUrl(m.file_path, 3600, download ? { download } : undefined)).signedUrl
  },
  // Mesajele de dinainte de criptare, pe rând; se poate relua oricând. Întoarce câte au rămas.
  async encryptOld(c, onProgress) {
    let done = 0, after = null
    for (;;) {
      let q = sb.from('messages').select('*').eq('choir_id', c).is('enc', null).order('created_at').order('id').limit(100)
      if (after) q = q.gt('created_at', after)
      const rows = ok(await q)
      if (!rows.length) break
      for (const m of rows) {
        const row = { id: m.id, choir_id: c, channel: m.channel }
        const enc = await lock(c, row, { t: m.body, ...(m.file_name ? { n: m.file_name } : {}) })
        const check = await reveal({ ...m, body: enc.body, enc: enc.enc })
        if (check.locked || check.body !== m.body) throw new Error('Criptarea nu a reușit. Încearcă din nou.')
        let path = m.file_path
        if (path) {
          const r = await sb.storage.from('chat').download(path)
          if (!r.error) {
            path = `${c}/${m.channel}/${Date.now()}-${Math.random().toString(36).slice(2, 7)}.bin`
            ok(await sb.storage.from('chat').upload(path, await lockFile(c, row, r.data), { contentType: 'application/octet-stream' }))
          } else if (!/not.?found/i.test(r.error.message) && ![400, 404].includes(r.error.status)) throw new Error(traduce(r.error.message))
        }
        const moved = path !== m.file_path
        const res = await sb.rpc('chat_convert', { m: m.id, old_body: m.body, new_body: enc.body, e: enc.enc, new_path: path, txt: !!m.body })
        if (moved) await sb.storage.from('chat').remove([res.data ? m.file_path : path])
        if (ok(res)) onProgress?.(++done)
      }
      after = rows.at(-1).created_at
    }
    return api.plainCount(c)
  },
  plainCount: async (c) => {
    const { count, error } = await sb.from('messages').select('id', { count: 'exact', head: true }).eq('choir_id', c).is('enc', null)
    if (error) throw new Error(traduce(error.message))
    return count
  },

  // ─── Jurnal activitate (SQL 018): scrierea nu blochează niciodată aplicația ───
  logActivity: (c, a, r = null, d = null) => {
    if (!ACTIVITY_LOG || !c) return
    sb.rpc('log_activity', { c, a, r, d }).then(() => {}, () => {})
  },
  adminActivity: async (c) => ok(await sb.rpc('admin_activity', { c, lim: 500 })),
  async editMessage(m, body) {
    const enc = m.enc && (await lock(m.choir_id, m, { t: body, ...(m.file_name ? { n: m.file_name } : {}) }))
    ok(await sb.from('messages').update(enc ? { body: enc.body, has_text: enc.has_text } : { body }).eq('id', m.id))
  },
  async deleteMessage(id, path) {
    ok(await sb.from('messages').delete().eq('id', id))
    if (path) await sb.storage.from('chat').remove([path])
  },
  onMessages(c, cb) {
    const ch = sb.channel('chat-' + c)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages', filter: 'choir_id=eq.' + c }, async (p) => cb(p.eventType === 'DELETE' ? p : { eventType: p.eventType, old: p.old, new: await reveal(p.new) }))
      .subscribe()
    return () => sb.removeChannel(ch)
  },
  myId: uid,
  // Emailul contului Google cu copia stă în datele contului: îl vede doar titularul, pe orice dispozitiv
  driveMail: async () => (await sb.auth.getSession()).data.session?.user?.user_metadata?.drive_mail || null,
  setDriveMail: async (drive_mail) => ok(await sb.auth.updateUser({ data: { drive_mail } })),
  keySaved: async (saved) => ok(await sb.from('chat_identity').update({ saved }).eq('user_id', await uid())),
  // Mesaje de la alții după `since` (canal + dată), pentru bulinele de necitite
  async unreadSince(c, since) {
    return ok(await sb.from('messages').select('channel, created_at').eq('choir_id', c).gt('created_at', since).neq('user_id', await uid()).limit(500))
  },
  onNewMessage(c, cb) {
    const ch = sb.channel('unread-' + c + '-' + Math.random().toString(36).slice(2))
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: 'choir_id=eq.' + c }, cb)
      .subscribe()
    return () => sb.removeChannel(ch)
  },

  // ─── Notificări push ───
  async savePush(sub) {
    const j = sub.toJSON()
    ok(await sb.from('push_subscriptions').upsert({ endpoint: j.endpoint, user_id: await uid(), p256dh: j.keys.p256dh, auth: j.keys.auth }))
  },
  removePush: async (endpoint) => ok(await sb.from('push_subscriptions').delete().eq('endpoint', endpoint)),
}

// Numerele de prezență pentru coriști (care nu mai văd răspunsurile altora)
async function withSummary(evs) {
  if (!evs?.length) return evs
  const { data, error } = await sb.rpc('attendance_summary', { ids: evs.map((e) => e.id) })
  return evs.map((e) => ({ ...e, summary: error ? null : (data || []).filter((r) => r.event_id === e.id) }))
}

initE2e({
  uid,
  identity: async (u) => ok(await sb.from('chat_identity').select('pub, box, saved').eq('user_id', u).maybeSingle()),
  setIdentity: async (p, b, replace_it) => ok(await sb.rpc('chat_set_identity', { p, b, replace_it })),
  epochs: async (c) => ok(await sb.from('chat_epochs').select('epoch, chk').eq('choir_id', c).order('epoch')),
  myKeys: async (c, u) => ok(await sb.from('chat_keys').select('epoch, wrapped').eq('choir_id', c).eq('user_id', u)),
  dropKey: async (c, epoch, u) => ok(await sb.from('chat_keys').delete().eq('choir_id', c).eq('epoch', epoch).eq('user_id', u)),
  state: async (c) => ok(await sb.rpc('chat_state', { c })),
  putKeys: async (c, keys) => ok(await sb.rpc('chat_put_keys', { c, keys })),
  newEpoch: async (c, e, k_chk, keys) => ok(await sb.rpc('chat_new_epoch', { c, e, k_chk, keys })),
})
