import { useEffect, useState } from 'react'
import { Download, Bell, Share, X } from 'lucide-react'
import { enablePush, pushSupported, isIOS, isStandalone } from './push'
import { VAPID_PUBLIC_KEY } from '../config'

// Fereastra de instalare a browserului vine o singură dată, la încărcare: o păstrăm pentru butonul nostru
let prompt = null
const subs = new Set()
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  prompt = e
  subs.forEach((f) => f())
})
addEventListener('appinstalled', () => {
  prompt = null
  subs.forEach((f) => f())
})

const ZILE = 3
const ascuns = (k) => Number(localStorage.getItem(k) || 0) > Date.now()
const amana = (k) => localStorage.setItem(k, String(Date.now() + ZILE * 86400000))

// Card pe prima pagină: întâi „Instalează aplicația”, apoi „Activează notificările”.
// „Mai târziu” îl ascunde câteva zile.
export function InstallCard() {
  const [, set] = useState(0)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const f = () => set((n) => n + 1)
    subs.add(f)
    return () => subs.delete(f)
  }, [])

  const instalat = isStandalone()
  const ios = isIOS()
  let tip = null
  if (!instalat && !ascuns('amanInstal') && (prompt || ios)) tip = 'instal'
  else if (VAPID_PUBLIC_KEY && pushSupported() && Notification.permission === 'default' && !ascuns('amanNotif')) tip = 'notif'
  if (!tip) return null

  const later = () => {
    amana(tip === 'instal' ? 'amanInstal' : 'amanNotif')
    set((n) => n + 1)
  }
  const instaleaza = async () => {
    const p = prompt
    if (!p) return
    p.prompt()
    await p.userChoice.catch(() => {})
    prompt = null
    set((n) => n + 1)
  }
  const notifica = async () => {
    setBusy(true)
    setErr('')
    try {
      await enablePush()
    } catch (e) {
      setErr(e.message)
    }
    setBusy(false)
    set((n) => n + 1)
  }

  return (
    <div className="card install-card">
      <button className="icon-btn install-x" onClick={later} aria-label="Mai târziu"><X size={18} /></button>
      {tip === 'instal' ? (
        <>
          <div className="install-head"><img src="./logo.svg" alt="" /><div><b>Instalează aplicația Cor</b><span className="muted small">Se deschide ca o aplicație, direct de pe ecranul telefonului.</span></div></div>
          {ios ? (
            <p className="install-ios">Apasă <Share size={16} /> <b>Partajează</b> jos în Safari, apoi <b>Adaugă pe ecranul principal</b>.</p>
          ) : (
            <button className="btn primary block" onClick={instaleaza}><Download size={18} /> Instalează</button>
          )}
        </>
      ) : (
        <>
          <div className="install-head"><span className="install-bell"><Bell size={22} /></span><div><b>Activează notificările</b><span className="muted small">Afli imediat de anunțuri, program nou și mesaje în chat.</span></div></div>
          <button className="btn primary block" onClick={notifica} disabled={busy}><Bell size={18} /> Activează</button>
          {err && <p className="error">{err}</p>}
        </>
      )}
      <button className="btn link install-later" onClick={later}>Mai târziu</button>
    </div>
  )
}
