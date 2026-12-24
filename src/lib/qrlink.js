// Intrare pe alt dispozitiv cu cod QR. Dispozitivul nou arată cheia lui publică în QR; telefonul conectat pune într-un plic
// închis cu ea intrarea în cont și cheia chatului. Codul de 6 cifre, arătat pe telefon și scris pe dispozitivul nou, face ca
// un QR străin, primit de la altcineva, să nu fie de ajuns.
import { newPair, sealTo, openFrom, random, digest } from './secret'

const te = new TextEncoder(), td = new TextDecoder()
const idOf = async (pub) => (await digest(pub)).slice(0, 22)

// „Windows · Chrome”
export function deviceName() {
  const u = navigator.userAgent
  const has = (list) => list.find(([re]) => re.test(u))?.[1]
  const ipad = /Macintosh/.test(u) && navigator.maxTouchPoints > 1
  const os = ipad ? 'iPad' : has([[/iPhone/, 'iPhone'], [/iPad/, 'iPad'], [/Android/, 'Android'], [/Windows/, 'Windows'], [/CrOS/, 'Chromebook'], [/Macintosh/, 'Mac'], [/Linux/, 'Linux']])
  const br = has([[/Edg/, 'Edge'], [/OPR/, 'Opera'], [/SamsungBrowser/, 'Samsung'], [/Firefox|FxiOS/, 'Firefox'], [/Chrome|CriOS/, 'Chrome'], [/Safari/, 'Safari']])
  return [os, br].filter(Boolean).join(' · ') || '?'
}

// Pe dispozitivul nou. Adresa din QR, deschisă cu altă cameră decât cea din Cor, duce doar la pagina de scanare: nu conectează nimic.
export async function newLink() {
  const p = await newPair()
  return { key: p.key, id: await idOf(p.pub), url: `${location.origin}${location.pathname}#/qr/${p.pub}.${encodeURIComponent(deviceName())}` }
}
export const openLink = async (link, box) => JSON.parse(td.decode(await openFrom(link.key, box, 'qr', 'qr:' + link.id)))

// Pe telefon
export function readLink(text) {
  const m = /#\/qr\/([\w-]{87})\.([^/?#\s]{1,200})$/.exec(text)
  if (!m) return null
  try { return { pub: m[1], device: decodeURIComponent(m[2]).replace(/\p{C}/gu, '').slice(0, 40) || '?' } } catch { return null }
}
export async function sealLink(pub, data) {
  const id = await idOf(pub)
  return { id, box: await sealTo(pub, te.encode(JSON.stringify(data)), 'qr', 'qr:' + id) }
}
export function newPin() {
  let n
  do { const b = random(4); n = ((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0 } while (n >= 4294000000)
  return String(n % 1000000).padStart(6, '0')
}
