import { useState } from 'react'
import { api } from '../api'
import { Err, AsyncButton, useLoad } from '../ui'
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

// Prima intrare: aleg corul din listă și intru cu codul lui (rămân în așteptare până mă acceptă dirijorul)
export function ChoirSetup({ me, refresh, pick, code: invited }) {
  const [code, setCode] = useState(invited || '')
  const [name, setName] = useState(me.choirs[0]?.name || '')
  const [voice, setVoice] = useState(me.choirs[0]?.voice || 'S')
  const [sel, setSel] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const list = useLoad(() => api.listChoirs().catch(() => []), [])

  async function submit(e) {
    e.preventDefault()
    setErr('')
    setBusy(true)
    try {
      if (name.trim().length < 2) throw new Error('Scrie-ți numele')
      const id = await api.joinChoir(code, name, voice)
      sessionStorage.removeItem('join')
      pick(id)
      await refresh()
    } catch (e) {
      setErr(e.message)
    }
    setBusy(false)
  }

  const choirs = (list.data || []).filter((c) => !c.my_status)
  return (
    <main className="login">
      <div className="brand">
        <img className="logo" src="./logo.svg" alt="" />
        <h1>Bun venit!</h1>
        <p>Alege corul și intră cu codul primit de la dirijor.</p>
      </div>
      <form className="form card" onSubmit={submit}>
        {choirs.length > 0 && (
          <label>
            Corul
            <select value={sel} onChange={(e) => setSel(e.target.value)}>
              <option value="">Alege corul…</option>
              {choirs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
        )}
        <label>
          Codul corului
          <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="ex. EMAUS-MAD" maxLength={12} required autoCapitalize="characters" />
        </label>
        <label>
          Numele tău
          <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required />
        </label>
        <div className="label">Vocea ta</div>
        <VoicePicker value={voice} onChange={setVoice} />
        <Err e={err} />
        <button className="btn primary" disabled={busy}>{busy ? '…' : 'Cere să intri'}</button>
        <p className="muted small">După cerere aștepți ca dirijorul corului să te accepte.</p>
        {me.choirs.length > 0 && <button type="button" className="btn link" onClick={() => { sessionStorage.removeItem('join'); refresh() }}>Înapoi la corul meu</button>}
        <button type="button" className="btn link" onClick={() => api.signOut()}>Ieși din cont ({me.email})</button>
      </form>
    </main>
  )
}

export function Pending({ choir, refresh, back }) {
  return (
    <main className="login">
      <div className="brand">
        <img className="logo" src="./logo.svg" alt="" />
        <h1>{choir.choir_name}</h1>
      </div>
      <div className="card center">
        <p><b>Cererea ta a fost trimisă.</b></p>
        <p className="muted">Dirijorul corului trebuie să te accepte. Primești notificare când ești acceptat.</p>
        <AsyncButton className="btn primary" onClick={refresh}>Verifică din nou</AsyncButton>
        {back && <button className="btn link" onClick={back}>Înapoi la corul meu</button>}
      </div>
      <button className="btn link" onClick={() => api.signOut()}>Ieși din cont</button>
    </main>
  )
}
