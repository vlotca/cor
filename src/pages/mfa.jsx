import { useEffect, useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import { api } from '../api'
import { APP_NAME } from '../config'
import { confirmare, Err } from '../ui'

export const CodeInput = (p) => (
  <input className="otp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="000000" {...p} onChange={(e) => p.onChange(e.target.value.replace(/\D/g, ''))} required />
)

// La intrare: cere codul din aplicația de autentificare
export function MfaChallenge({ onDone }) {
  const [code, setCode] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setErr('')
    try {
      await api.mfaVerify(null, code)
      onDone()
    } catch (e) {
      setErr(e.message)
      setBusy(false)
    }
  }
  return (
    <main className="login">
      <div className="brand"><img className="logo" src="./logo.svg" alt="" /><h1>{APP_NAME}</h1></div>
      <form onSubmit={submit} className="card form">
        <b>Verificare în 2 pași</b>
        <p className="small muted">Deschide aplicația de coduri (Google Authenticator, Microsoft Authenticator…) și scrie codul de 6 cifre pentru Cor.</p>
        <CodeInput value={code} onChange={setCode} autoFocus />
        <Err e={err} />
        <button className="btn primary" disabled={busy || code.length !== 6}>{busy ? '…' : 'Verifică'}</button>
        <button type="button" className="btn link" onClick={async () => { await api.signOut(); onDone() }}>Ieși din cont</button>
      </form>
    </main>
  )
}

// În profil: activare / dezactivare
export function MfaSettings() {
  const [st, setSt] = useState(null)
  const [enr, setEnr] = useState(null)
  const [code, setCode] = useState('')
  const [err, setErr] = useState('')
  const load = () => api.mfaStatus().then(setSt).catch((e) => setErr(e.message))
  useEffect(() => {
    load()
  }, [])
  if (!st) return null

  async function start() {
    setErr('')
    try {
      setEnr(await api.mfaEnroll())
    } catch (e) {
      setErr(e.message)
    }
  }
  async function confirm(e) {
    e.preventDefault()
    setErr('')
    try {
      await api.mfaVerify(enr.factorId, code)
      setEnr(null)
      setCode('')
      load()
    } catch (e) {
      setErr(e.message)
    }
  }
  async function disable() {
    if (!(await confirmare('Dezactivezi verificarea în 2 pași?', { da: 'Dezactivează', pericol: true }))) return
    try {
      await api.mfaDisable(st.factorId)
      load()
    } catch (e) {
      setErr(e.message)
    }
  }

  return (
    <div className="card form">
      <div className="row">
        <b><ShieldCheck size={18} /> Verificare în 2 pași</b>
        <span className={st.enabled ? 'ok' : 'muted'}>{st.enabled ? 'Activă' : 'Oprită'}</span>
      </div>
      {!st.enabled && !enr && (
        <>
          <p className="small muted">Pe lângă parolă, la intrare îți cerem un cod dintr-o aplicație ca Google Authenticator. Recomandat pentru dirijori și admini.</p>
          <button className="btn" onClick={start}>Activează</button>
        </>
      )}
      {enr && (
        <form className="form" onSubmit={confirm}>
          <p className="small">1. Instalează <b>Google Authenticator</b> sau <b>Microsoft Authenticator</b>.<br />2. Apasă „+” și scanează codul QR (sau copiază cheia dacă ești pe același telefon).</p>
          <img className="qr" src={enr.qr} alt="Cod QR" />
          <code className="secret" onClick={() => navigator.clipboard?.writeText(enr.secret)} title="Atinge ca să copiezi">{enr.secret}</code>
          <p className="small">3. Scrie codul de 6 cifre din aplicație:</p>
          <CodeInput value={code} onChange={setCode} />
          <button className="btn primary" disabled={code.length !== 6}>Confirmă și activează</button>
          <button type="button" className="btn link" onClick={() => setEnr(null)}>Anulează</button>
        </form>
      )}
      {st.enabled && <button className="btn" onClick={disable}>Dezactivează</button>}
      <Err e={err} />
    </div>
  )
}
