import { useState } from 'react'
import { api } from '../api'
import { Err, AsyncButton } from '../ui'
import { VOICES } from '../config'

export function VoicePicker({ value, onChange }) {
  return (
    <div className="voices-pick" role="radiogroup" aria-label="Vocea">
      {Object.entries(VOICES).map(([k, n]) => (
        <button type="button" key={k} role="radio" aria-checked={value === k} className={'v' + k + (value === k ? ' on' : '')} onClick={() => onChange(k)}>
          <b>{k}</b>
          <span>{n}</span>
        </button>
      ))}
    </div>
  )
}

// Prima intrare: intru într-un cor cu cod sau creez unul nou
export function ChoirSetup({ me, refresh, pick, code: invited }) {
  const [mode, setMode] = useState('join')
  const [code, setCode] = useState(invited || '')
  const [name, setName] = useState(me.choirs[0]?.name || '')
  const [voice, setVoice] = useState(me.choirs[0]?.voice || 'S')
  const [cname, setCname] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    setErr('')
    setBusy(true)
    try {
      if (name.trim().length < 2) throw new Error('Scrie-ți numele')
      const id = mode === 'join' ? await api.joinChoir(code, name, voice) : await api.createChoir(cname, name, voice)
      sessionStorage.removeItem('join')
      pick(id)
      await refresh()
    } catch (e) {
      setErr(e.message)
    }
    setBusy(false)
  }

  return (
    <main className="login">
      <div className="brand">
        <img className="logo" src="./logo.svg" alt="" />
        <h1>Bun venit!</h1>
        <p>{mode === 'join' ? 'Intră în corul tău cu codul primit de la dirijor.' : 'Creează corul și invită apoi coriștii.'}</p>
      </div>
      <div className="tabs">
        <button className={mode === 'join' ? 'on' : ''} onClick={() => setMode('join')}>Am un cod</button>
        <button className={mode === 'new' ? 'on' : ''} onClick={() => setMode('new')}>Cor nou</button>
      </div>
      <form className="form card" onSubmit={submit}>
        {mode === 'join' ? (
          <label>
            Codul corului
            <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="ex. EMAUS-MAD" maxLength={12} required autoCapitalize="characters" />
          </label>
        ) : (
          <label>
            Numele corului
            <input value={cname} onChange={(e) => setCname(e.target.value)} placeholder="ex. Corul Bisericii Adventiste" required />
          </label>
        )}
        <label>
          Numele tău
          <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required />
        </label>
        <div className="label">Vocea ta</div>
        <VoicePicker value={voice} onChange={setVoice} />
        <Err e={err} />
        <button className="btn primary" disabled={busy}>{busy ? '…' : mode === 'join' ? 'Intră în cor' : 'Creează corul'}</button>
        {me.choirs.length > 0 && <button type="button" className="btn link" onClick={() => { sessionStorage.removeItem('join'); refresh() }}>Înapoi la corul meu</button>}
        <button type="button" className="btn link" onClick={() => api.signOut()}>Ieși din cont ({me.email})</button>
      </form>
    </main>
  )
}

export function Pending({ choir, refresh }) {
  return (
    <main className="login">
      <div className="brand">
        <img className="logo" src="./logo.svg" alt="" />
        <h1>{choir.choir_name}</h1>
      </div>
      <div className="card center">
        <p><b>Cererea ta a fost trimisă.</b></p>
        <p className="muted">Un administrator al corului trebuie să te accepte. Primești notificare când ești acceptat.</p>
        <AsyncButton className="btn primary" onClick={refresh}>Verifică din nou</AsyncButton>
      </div>
      <button className="btn link" onClick={() => api.signOut()}>Ieși din cont</button>
    </main>
  )
}
