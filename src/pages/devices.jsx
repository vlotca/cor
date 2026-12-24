import { useEffect, useRef, useState } from 'react'
import { QrCode, X, Monitor, Smartphone, Fingerprint } from 'lucide-react'
import { api } from '../api'
import { useSession, useLoad, Header, AsyncButton, confirmare, toast, dataOra, Err } from '../ui'
import { readLink, deviceName } from '../lib/qrlink'

// Pe telefonul conectat: scanează QR-ul de pe dispozitivul nou, confirmă, iar acela intră singur
export function Devices() {
  const { me } = useSession()
  const [scan, setScan] = useState(false)
  const [link, setLink] = useState(null) // { pub, id, device } din QR
  const [done, setDone] = useState(null) // { key }
  const [finger, setFinger] = useState(null) // are contul amprenta activată? null = se verifică
  const [pass, setPass] = useState(false)
  const [p, setP] = useState('')
  useEffect(() => {
    if (!api.passkeySupported()) return setFinger(false)
    api.passkeyList().then((l) => setFinger(!!l?.length), () => setFinger(false))
  }, [])
  const approve = async (password) => { setDone(await api.qrApprove(link, password)); setP('') }
  const reset = () => { setLink(null); setDone(null); setPass(false); setP('') }

  return (
    <>
      <Header title="Conectează alt dispozitiv" back="/profil" />
      <main className="narrow">
        {done ? (
          <div className="card form center">
            <b>Confirmat</b>
            <p className="small mt0">Dispozitivul nou intră singur în cont în câteva secunde.</p>
            {!done.key && <p className="small mt0">Cheia chatului nu e pe acest telefon, deci chatul trebuie recuperat și pe dispozitivul nou.</p>}
            <button className="btn primary" onClick={reset}>Gata</button>
          </div>
        ) : link ? (
          <div className="card form">
            <b>Conectezi acest dispozitiv?</b>
            <div className="row" style={{ justifyContent: 'flex-start' }}><Monitor size={20} /> <b className="pre">{link.device}</b></div>
            <p className="small mt0">{`Va intra în contul ${me.email}`}</p>
            <p className="small card warn">Continuă doar dacă tu ai deschis codul QR și ecranul e în fața ta. Dacă ți l-a trimis altcineva, anulează: ar intra în contul tău și ți-ar citi chatul.</p>
            {finger && !pass ? (
              <>
                <AsyncButton className="btn primary" onClick={() => approve()}><Fingerprint size={18} /> <span>Aprobă cu amprenta</span></AsyncButton>
                <button className="btn link" onClick={() => setPass(true)}>Aprobă cu parola</button>
              </>
            ) : finger !== null && (
              <>
                <label>Parola<input type="password" autoComplete="current-password" value={p} onChange={(e) => setP(e.target.value)} /></label>
                <AsyncButton className="btn primary" disabled={!p} onClick={() => approve(p)}>Aprobă cu parola</AsyncButton>
                {!finger && api.passkeySupported() && <p className="muted small mt0">Ca să aprobi cu amprenta, activeaz-o în Profil › Securitate.</p>}
              </>
            )}
            <button className="btn link" onClick={reset}>Anulează</button>
          </div>
        ) : (
          <div className="card form">
            <p className="small mt0">Intri în același cont pe calculator, tabletă sau alt telefon, fără să scrii parola acolo. Vine și chatul.</p>
            <p className="small mt0">{`Pe dispozitivul nou deschide ${location.host} și apasă „Intră cu cod QR”.`}</p>
            <button className="btn primary" onClick={() => setScan(true)}><QrCode size={18} /> <span>Scanează codul QR</span></button>
          </div>
        )}
        <DeviceList />
      </main>
      {scan && <QrCamera onClose={() => setScan(false)} onLink={(l) => { setScan(false); setLink(l) }} />}
    </>
  )
}

function DeviceList() {
  const { data, error, reload } = useLoad(() => api.myDevices(), [], 20000)
  const others = data?.filter((d) => !d.current)
  return (
    <div className="card form">
      <b>Dispozitive conectate</b>
      <Err e={error} />
      {data?.map((d) => {
        const name = d.device || (d.current ? deviceName() : deviceName(d.agent || ''))
        const Icon = /Android|iPhone|iPad/.test(name) ? Smartphone : Monitor
        return (
          <div className="row" key={d.id}>
            <Icon size={20} aria-hidden="true" style={{ flex: 'none' }} />
            <div className="grow">
              <b>{name === '?' ? 'Dispozitiv necunoscut' : name}</b>
              <div className="small muted">{d.current ? <span className="ok">Acest dispozitiv</span> : <span>{`Folosit ultima dată: ${dataOra(d.used_at)}`}</span>}{d.qr && <> · <span>intrat cu QR</span></>}</div>
            </div>
            {!d.current && <AsyncButton className="btn sm" onClick={async () => {
              if (!(await confirmare('Scoți acest dispozitiv din cont?', { da: 'Scoate', pericol: true }))) return
              await api.dropDevice(d.id)
              await reload()
              toast('Scos. Iese din cont în cel mult o oră.')
            }}>Scoate</AsyncButton>}
          </div>
        )
      })}
      {(!data || others.length > 0) && (
        <>
          <p className="muted small mt0">Dacă ai pierdut un dispozitiv sau nu recunoști o conectare, scoate-l din cont.</p>
          <AsyncButton onClick={async () => {
            if (!(await confirmare('Ieși din cont pe toate celelalte dispozitive?', { da: 'Ieși', pericol: true }))) return
            await api.signOutOthers()
            await reload()
            toast('Gata. Celelalte dispozitive ies din cont în cel mult o oră.')
          }}>Ieși din cont pe celelalte dispozitive</AsyncButton>
        </>
      )}
    </div>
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
