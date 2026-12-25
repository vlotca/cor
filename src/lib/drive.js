// Copia codului de recuperare în Google Drive-ul fiecăruia, în dosarul ascuns al aplicației (permisiunea drive.appdata:
// aplicația nu vede restul Drive-ului). Mergem la Google și ne întoarcem pe aceeași pagină, fără ferestre: merge și în aplicația instalată.
// Trebuie importat înaintea clientului Supabase, care altfel ia „#access_token=” drept sesiunea lui.
const CLIENT = import.meta.env.VITE_GOOGLE_CLIENT_ID || ''
const SCOPE = 'https://www.googleapis.com/auth/drive.appdata'
export const driveOn = !!CLIENT

const redirect = () => location.origin + location.pathname
let back = null // { mode, token } | { mode, error } după întoarcerea de la Google
const h = new URLSearchParams(location.hash.slice(1))
if ((h.get('state') || '').startsWith('drive.')) {
  let p = null
  try { p = JSON.parse(localStorage.getItem('drive')) } catch { /* nimic */ }
  localStorage.removeItem('drive')
  if (p?.state === h.get('state')) {
    const has = (h.get('scope') || '').split(' ').includes(SCOPE)
    back = { mode: p.mode, uid: p.uid, token: has ? h.get('access_token') : null }
  }
  history.replaceState(null, '', redirect() + (p?.hash || '#/profil'))
}
export const takeDrive = () => { const b = back; back = null; return b }

export function goDrive(mode, uid) {
  const state = 'drive.' + crypto.randomUUID()
  localStorage.setItem('drive', JSON.stringify({ state, mode, uid, hash: location.hash }))
  location.href = 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({ client_id: CLIENT, redirect_uri: redirect(), response_type: 'token', scope: SCOPE, state, ...(mode === 'mail' && { prompt: 'select_account' }) })
}

const call = async (token, url, op = {}) => {
  const r = await fetch('https://www.googleapis.com/' + url, { ...op, headers: { ...op.headers, Authorization: 'Bearer ' + token } }).catch(() => null)
  if (!r) throw new Error('Google Drive nu a răspuns. Încearcă din nou.')
  if (!r.ok) {
    const e = (await r.json().catch(() => null))?.error
    const motiv = e?.details?.find((d) => d.reason)?.reason || e?.errors?.[0]?.reason || ''
    if (/SERVICE_DISABLED|accessNotConfigured/.test(motiv)) throw new Error('Google Drive API nu e activat în proiectul Google')
    throw new Error(`Eroare Google Drive: ${r.status} ${motiv}`.trim())
  }
  return r.json()
}
// Contul Google în care e copia, ca să-l arătăm în Profil
export const driveMail = (token) => call(token, 'drive/v3/about?fields=user(emailAddress)').then((d) => d.user?.emailAddress || null, () => null)
const name = (uid) => `cor-${uid}.json`
const find = async (token, uid) => (await call(token, 'drive/v3/files?' + new URLSearchParams({ spaces: 'appDataFolder', q: `name='${name(uid)}'`, orderBy: 'modifiedTime desc', fields: 'files(id)' }))).files[0]?.id

export async function driveSave(token, uid, code) {
  const id = await find(token, uid)
  const json = { 'Content-Type': 'application/json' }
  const file = id || (await call(token, 'drive/v3/files?fields=id', { method: 'POST', headers: json, body: JSON.stringify({ name: name(uid), parents: ['appDataFolder'] }) })).id
  await call(token, `upload/drive/v3/files/${file}?uploadType=media`, { method: 'PATCH', headers: json, body: JSON.stringify({ v: 1, code }) })
  if ((await driveLoad(token, uid)) !== code) throw new Error('Google Drive nu a răspuns. Încearcă din nou.')
}
export async function driveLoad(token, uid) {
  const id = await find(token, uid)
  return id ? (await call(token, `drive/v3/files/${id}?alt=media`)).code : null
}
