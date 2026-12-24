import { useEffect, useState } from 'react'
import { Fingerprint, QrCode } from 'lucide-react'
import { api, qrDevice } from '../api'
import { Err, invitatie } from '../ui'
import { APP_NAME } from '../config'
import { newLink } from '../lib/qrlink'
import { LANGS, getLang, setLang } from '../lib/i18n'

export function Login() {
  const [mode, setMode] = useState('in') // in | up | reset | qr
  const [again, setAgain] = useState(() => qrDevice.get()) // dispozitiv conectat cu QR, după o lună: doar cu parola
  const [email, setEmail] = useState(again || '')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const invited = !!invitatie.get()

  async function submit(e) {
    e.preventDefault()
    setErr('')
    setMsg('')
    setBusy(true)
    try {
      if (mode === 'in') await api.signIn({ email, password })
      else if (mode === 'up') {
        if (password.length < 8) throw new Error('Parola trebuie să aibă minim 8 caractere')
        if ((await api.signUp({ email, password })) === 'confirm') setMsg('Ți-am trimis un email. Deschide linkul din el ca să confirmi contul, apoi intră aici.')
      } else {
        await api.resetPassword(email)
        setMsg('Dacă există un cont cu acest email, ți-am trimis un link pentru parolă nouă.')
      }
    } catch (e) {
      setErr(e.message)
    }
    setBusy(false)
  }

  async function amprenta() {
    setErr('')
    setMsg('')
    setBusy(true)
    try {
      await api.passkeySignIn()
    } catch (e) {
      setErr(e.message)
    }
    setBusy(false)
  }

  return (
    <main className="login">
      <div className="brand">
        <img className="logo" src="./logo.svg" alt="" />
        <h1>{APP_NAME}</h1>
        <p>Repetiții, cântări și anunțuri pentru cor</p>
      </div>
      {invited && <div className="card info small">Ai primit o invitație în cor. Intră în cont sau creează unul nou.</div>}
      {again && mode === 'in' && <div className="card info small">Pe dispozitivele conectate cu cod QR se cere parola o dată pe lună.</div>}
      {!again && (mode === 'in' || mode === 'up') && (
        <div className="tabs">
          <button className={mode === 'in' ? 'on' : ''} onClick={() => setMode('in')}>Intră</button>
          <button className={mode === 'up' ? 'on' : ''} onClick={() => setMode('up')}>Cont nou</button>
        </div>
      )}
      {mode === 'qr' ? <QrLogin back={() => setMode('in')} /> : <form className="form card" onSubmit={submit}>
        <label>
          Email
          <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        {mode !== 'reset' && (
          <label>
            Parolă
            <input type="password" autoComplete={mode === 'up' ? 'new-password' : 'current-password'} required minLength={mode === 'up' ? 8 : undefined} value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
        )}
        <Err e={err} />
        {msg && <p className="ok">{msg}</p>}
        <button className="btn primary" disabled={busy}>
          {busy ? '…' : mode === 'in' ? 'Intră' : mode === 'up' ? 'Creează cont' : 'Trimite linkul'}
        </button>
        {mode === 'in' && !again && api.passkeySupported() && (
          <button type="button" className="btn" disabled={busy} onClick={amprenta}><Fingerprint size={18} /> <span>Intră cu amprenta</span></button>
        )}
        {mode === 'in' && !again && <button type="button" className="btn" disabled={busy} onClick={() => setMode('qr')}><QrCode size={18} /> <span>Intră cu cod QR</span></button>}
        {mode === 'in' && <button type="button" className="btn link" onClick={() => setMode('reset')}>Am uitat parola</button>}
        {mode === 'in' && again && <button type="button" className="btn link" onClick={() => { qrDevice.clear(); setAgain(null); setEmail('') }}>Alt cont</button>}
        {mode === 'reset' && <button type="button" className="btn link" onClick={() => setMode('in')}>Înapoi</button>}
      </form>}
      <div className="row gap4" style={{ justifyContent: 'center' }}>
        {LANGS.map(([k, l]) => <button key={k} className={'btn link' + (getLang() === k ? ' on' : '')} onClick={() => getLang() !== k && setLang(k)}>{l}</button>)}
      </div>
      <a className="btn link" href="./confidentialitate">Confidențialitate</a>
    </main>
  )
}

// Pe dispozitivul nou: QR-ul îl scanează telefonul deja conectat; după confirmarea de acolo, intră singur
const QR_MS = 5 * 60e3
function QrLogin({ back }) {
  const [link, setLink] = useState(null)
  const [old, setOld] = useState(false)
  const [err, setErr] = useState('')
  const [n, setN] = useState(0)
  useEffect(() => {
    let off = false, timer
    setLink(null)
    setOld(false)
    setErr('')
    ;(async () => {
      const l = await newLink()
      const { toDataURL } = await import('qrcode')
      const img = await toDataURL(l.url, { margin: 2, width: 520 })
      if (off) return
      setLink({ img })
      const t0 = Date.now()
      const ask = async () => {
        if (off) return
        const age = Date.now() - t0
        if (age > QR_MS) setOld(true)
        if (age > QR_MS + 60e3) return // încă un minut pentru cine tocmai l-a scanat
        if (!document.hidden && (await api.qrSignIn(l))) return
        timer = setTimeout(() => ask().catch(fail), 2000)
      }
      await ask()
    })().catch(fail)
    function fail(e) {
      if (!off) { setErr(e.message); setOld(true) }
    }
    return () => { off = true; clearTimeout(timer) }
  }, [n])
  return (
    <div className="form card">
      <b>Intră cu telefonul</b>
      <p className="small mt0">1. Pe telefonul unde ești deja în cont, deschide Cor › Profil › „Conectează alt dispozitiv”.</p>
      <p className="small mt0">2. Scanează acest cod și aprobă pe telefon, cu amprenta sau parola. Aici intri singur.</p>
      {old ? <button type="button" className="btn primary" onClick={() => setN(n + 1)}>Arată alt cod QR</button>
        : link ? <img className="qr qr-login" src={link.img} alt="Cod QR" /> : <div className="qr qr-login" />}
      <Err e={err} />
      <button type="button" className="btn link" onClick={back}>Înapoi</button>
    </div>
  )
}

export function NewPassword({ onDone }) {
  const [p, setP] = useState('')
  const [err, setErr] = useState('')
  return (
    <main className="login">
      <h2>Parolă nouă</h2>
      <form
        className="form card"
        onSubmit={async (e) => {
          e.preventDefault()
          try {
            if (p.length < 8) throw new Error('Minim 8 caractere')
            await api.updatePassword(p)
            onDone()
          } catch (e) {
            setErr(e.message)
          }
        }}
      >
        <label>
          Parola nouă
          <input type="password" autoComplete="new-password" value={p} onChange={(e) => setP(e.target.value)} />
        </label>
        <Err e={err} />
        <button className="btn primary">Salvează</button>
      </form>
    </main>
  )
}
