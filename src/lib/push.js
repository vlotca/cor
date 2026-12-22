import { api } from '../api'
import { VAPID_PUBLIC_KEY } from '../config'

export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent)
export const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true

function b64ToBytes(s) {
  const pad = '='.repeat((4 - (s.length % 4)) % 4)
  const raw = atob((s + pad).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)))
}

const OFF = 'pushOprit' // oprite de om pe acest dispozitiv: nu le pornim singuri la loc

async function subscribe() {
  const reg = await navigator.serviceWorker.ready
  const nou = () => reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(VAPID_PUBLIC_KEY) })
  const sub = (await reg.pushManager.getSubscription()) || (await nou())
  try {
    await api.savePush(sub)
  } catch (e) {
    // abonamentul acestui dispozitiv e al altui cont (a ieșit fără să-l oprească): facem unul nou
    if (!/row-level security/i.test(e.message)) throw e
    await sub.unsubscribe()
    await api.savePush(await nou())
  }
}

// Cere permisiunea și activează notificările pe acest telefon
export async function enablePush() {
  if (!VAPID_PUBLIC_KEY) throw new Error('Notificările nu sunt configurate încă.')
  if (!pushSupported()) throw new Error(isIOS() ? 'Pe iPhone, adaugă întâi aplicația pe ecranul principal (Partajează › Adaugă pe ecran) și deschide-o de acolo.' : 'Acest browser nu suportă notificări.')
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') throw new Error('Ai blocat notificările. Activează-le din setările browserului pentru acest site.')
  await subscribe()
  localStorage.removeItem(OFF)
}

// La intrare: dacă a dat deja permisiunea, reînnoim abonamentul în liniște
export async function refreshPush() {
  try {
    if (pushSupported() && Notification.permission === 'granted' && !localStorage.getItem(OFF)) await subscribe()
  } catch {
    /* fără notificări pe acest dispozitiv */
  }
}

export async function disablePush() {
  localStorage.setItem(OFF, '1')
  const reg = await navigator.serviceWorker.ready
  const sub = await reg.pushManager.getSubscription()
  if (sub) {
    await api.removePush(sub.endpoint).catch(() => {})
    await sub.unsubscribe()
  }
}

export async function pushActive() {
  if (!pushSupported() || Notification.permission !== 'granted') return false
  const reg = await navigator.serviceWorker.getRegistration()
  return !!(await reg?.pushManager.getSubscription())
}
