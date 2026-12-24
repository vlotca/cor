// Intrare pe alt dispozitiv cu cod QR. Dispozitivul nou arată cheia lui publică în QR; telefonul conectat, după confirmare,
// pune într-un plic închis cu ea intrarea în cont și cheia chatului. Plicul îl ia doar cine are secretul (în QR e amprenta lui)
// și îl deschide doar cine are cheia privată: amândouă rămân în memoria dispozitivului nou.
import { newPair, sealTo, openFrom, random, digest } from './secret'

const te = new TextEncoder(), td = new TextDecoder()

// „Windows · Chrome”
export function deviceName(u = navigator.userAgent) {
  const has = (list) => list.find(([re]) => re.test(u))?.[1]
  const ipad = u === navigator.userAgent && /Macintosh/.test(u) && navigator.maxTouchPoints > 1
  const os = ipad ? 'iPad' : has([[/iPhone/, 'iPhone'], [/iPad/, 'iPad'], [/Android/, 'Android'], [/Windows/, 'Windows'], [/CrOS/, 'Chromebook'], [/Macintosh/, 'Mac'], [/Linux/, 'Linux']])
  const br = has([[/Edg/, 'Edge'], [/OPR/, 'Opera'], [/SamsungBrowser/, 'Samsung'], [/Firefox|FxiOS/, 'Firefox'], [/Chrome|CriOS/, 'Chrome'], [/Safari/, 'Safari']])
  return [os, br].filter(Boolean).join(' · ') || '?'
}

// Pe dispozitivul nou. Adresa din QR, deschisă cu altă cameră decât cea din Cor, duce doar la pagina de scanare: nu conectează nimic.
export async function newLink() {
  const p = await newPair()
  const secret = [...random(24)].map((x) => x.toString(16).padStart(2, '0')).join('')
  const id = (await digest(secret)).slice(0, 22)
  return { key: p.key, id, secret, url: `${location.origin}${location.pathname}#/qr/${p.pub}.${id}.${encodeURIComponent(deviceName())}` }
}
export const openLink = async (link, box) => JSON.parse(td.decode(await openFrom(link.key, box, 'qr', 'qr:' + link.id)))

// Pe telefon
export function readLink(text) {
  const m = /#\/qr\/([\w-]{87})\.([\w-]{22})\.([^/?#\s]{1,200})$/.exec(text)
  if (!m) return null
  try { return { pub: m[1], id: m[2], device: decodeURIComponent(m[3]).replace(/\p{C}/gu, '').slice(0, 40) || '?' } } catch { return null }
}
export const sealLink = ({ pub, id }, data) => sealTo(pub, te.encode(JSON.stringify(data)), 'qr', 'qr:' + id)
