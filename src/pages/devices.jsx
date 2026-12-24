import { useEffect, useRef, useState } from 'react'
import { QrCode, X, Monitor } from 'lucide-react'
import { api } from '../api'
import { useSession, Header, AsyncButton, confirmare, toast } from '../ui'
import { readLink } from '../lib/qrlink'

// Pe telefonul conectat: scanează QR-ul de pe dispozitivul nou, confirmă și arată codul de scris acolo
export function Devices() {
  const { me } = useSession()
  const [scan, setScan] = useState(false)
  const [link, setLink] = useState(null) // { pub, device } din QR
  const [done, setDone] = useState(null) // { pin, key }
  const [expired, setExpired] = useState(false)
  useEffect(() => {
    if (!done) return
    setExpired(false)
    const t = setTimeout(() => setExpired(true), 115000)
    return () => clearTimeout(t)
  }, [done])
  const reset = () => { setLink(null); setDone(null) }

  return (
    <>
      <Header title="Conectează alt dispozitiv" back="/profil" />
      <main className="narrow">
        {done ? (
          <div className="card form center">
            <b>{expired ? 'Codul a expirat' : 'Scrie acest cod pe dispozitivul nou'}</b>
            {!expired && <div className="pin">{done.pin}</div>}
            {!expired && <p className="muted small mt0">Merge 2 minute, o singură dată. Nu îl spune nimănui.</p>}
            {!done.key && <p className="small mt0">Cheia chatului nu e pe acest telefon, deci chatul trebuie recuperat și pe dispozitivul nou.</p>}
            <button className="btn primary" onClick={reset}>Gata</button>
          </div>
        ) : link ? (
          <div className="card form">
            <b>Conectezi acest dispozitiv?</b>
            <div className="row" style={{ justifyContent: 'flex-start' }}><Monitor size={20} /> <b className="pre">{link.device}</b></div>
            <p className="small mt0">{`Va intra în contul ${me.email}`}</p>
            <p className="small card warn">Continuă doar dacă tu ai deschis codul QR și ecranul e în fața ta. Dacă ți l-a trimis altcineva, anulează: ar intra în contul tău și ți-ar citi chatul.</p>
            <AsyncButton className="btn primary" onClick={async () => setDone(await api.qrApprove(link))}>Conectează</AsyncButton>
            <button className="btn link" onClick={reset}>Anulează</button>
          </div>
        ) : (
          <div className="card form">
            <p className="small mt0">Intri în același cont pe calculator, tabletă sau alt telefon, fără parolă. Vine și chatul.</p>
            <p className="small mt0">{`Pe dispozitivul nou deschide ${location.host} și apasă „Intră cu cod QR”.`}</p>
            <button className="btn primary" onClick={() => setScan(true)}><QrCode size={18} /> <span>Scanează codul QR</span></button>
          </div>
        )}
        <div className="card form">
          <b>Dispozitive conectate</b>
          <p className="muted small mt0">Dacă ai pierdut un dispozitiv sau nu recunoști o conectare, scoate-le pe toate din cont, în afară de acesta.</p>
          <AsyncButton onClick={async () => {
            if (!(await confirmare('Ieși din cont pe toate celelalte dispozitive?', { da: 'Ieși', pericol: true }))) return
            await api.signOutOthers()
            toast('Gata. Celelalte dispozitive ies din cont în cel mult o oră.')
          }}>Ieși din cont pe celelalte dispozitive</AsyncButton>
        </div>
      </main>
      {scan && <QrCamera onClose={() => setScan(false)} onLink={(l) => { setScan(false); setLink(l) }} />}
    </>
  )
}

// Doar camera, fără poze din galerie: un QR primit ca imagine e de obicei o păcăleală
function QrCamera({ onClose, onLink }) {
  const video = useRef(null)
  const cb = useRef(onLink)
  cb.current = onLink
  const [msg, setMsg] = useState('Îndreaptă camera spre codul QR')
  useEffect(() => {
    let stream, timer, off = false
    const cv = document.createElement('canvas')
    const cx = cv.getContext('2d', { willReadFrequently: true })
    ;(async () => {
      try {
        const [{ default: jsQR }, s] = await Promise.all([
          import('jsqr'),
          navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } } }).then((s) => (stream = s)),
        ])
        if (off) return s.getTracks().forEach((t) => t.stop())
        const v = video.current
        v.srcObject = s
        await v.play()
        const look = () => {
          if (off) return
          const k = Math.min(1, 800 / Math.max(v.videoWidth, v.videoHeight, 1))
          cv.width = v.videoWidth * k
          cv.height = v.videoHeight * k
          if (cv.width && cv.height) {
            cx.drawImage(v, 0, 0, cv.width, cv.height)
            const q = jsQR(cx.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height)
            const l = q?.data && readLink(q.data)
            if (l) return cb.current(l)
            if (q?.data) setMsg('Acesta nu e un cod QR de conectare din Cor')
          }
          timer = setTimeout(look, 150)
        }
        look()
      } catch {
        if (!off) setMsg('Camera nu merge. Verifică permisiunea pentru cameră în setările telefonului.')
      }
    })()
    return () => {
      off = true
      clearTimeout(timer)
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [])
  return (
    <div className="scan">
      <div className="scan-top"><b>Scanează codul QR</b><button className="btn link" onClick={onClose} aria-label="Închide"><X size={24} color="#fff" /></button></div>
      <video ref={video} className="qr-cam" playsInline muted />
      <div className="scan-bar"><span>{msg}</span></div>
    </div>
  )
}
