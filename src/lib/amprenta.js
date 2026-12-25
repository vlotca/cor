// Ce amprente (passkey) sunt pe dispozitivul acesta. Browserul nu lasă să întrebăm, iar cele din NordPass, Google sau iCloud
// se sincronizează; le ținem minte când sunt create sau folosite aici.
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d } catch { return d } }
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* fără stocare: butonul rămâne vizibil */ } }

export const markHere = (...ids) => write('amprente', [...new Set([...read('amprente', []), ...ids])])

// Cele de dinainte de 25 dec 2026 nu au fost ținute minte: pe un telefon unde era deja intrat în cont le socotim de aici.
const DE_LA = Date.UTC(2026, 11, 25, 15)
if (read('amprenteVechi', null) === null) write('amprenteVechi', Object.keys(localStorage).some((k) => /^sb-.+-auth-token$/.test(k)) && Date.now() < DE_LA + 90 * 864e5)
const vechi = (p) => read('amprenteVechi', false) && /Android|iPhone|iPad/.test(navigator.userAgent) && Date.parse(p.created_at) < DE_LA

export const isHere = (list) => { const ids = read('amprente', []); return !!list?.some((p) => ids.includes(p.id) || vechi(p)) }

// Intrare cu amprenta: serverul nu spune care a fost, deci o recunoaștem la următoarea listă după ora folosirii.
// Dacă a fost scanat un QR cu alt telefon (cross-platform), amprenta e a aceluia, nu de aici.
export async function signIn(run) {
  const nc = navigator.credentials, get = nc.get
  let cred
  nc.get = async (o) => (cred = await get.call(nc, o))
  try {
    const r = await run()
    if (!r.error && cred?.authenticatorAttachment !== 'cross-platform') write('amprentaFolosita', Date.now())
    return r
  } finally {
    delete nc.get
  }
}
export function resolveUsed(list) {
  const t = read('amprentaFolosita', null)
  if (!t || !list?.length) return
  const far = (p) => Math.abs(Date.parse(p.last_used_at) - t)
  const p = list.filter((x) => far(x) < 5 * 60e3).sort((a, b) => far(a) - far(b))[0]
  if (p) markHere(p.id)
  localStorage.removeItem('amprentaFolosita')
}
