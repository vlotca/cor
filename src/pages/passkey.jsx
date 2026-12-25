import { useEffect, useState } from 'react'
import { Fingerprint } from 'lucide-react'
import { api } from '../api'
import { confirmare, Err, scurt } from '../ui'

// În profil: activează intrarea cu amprenta / fața / PIN-ul telefonului
export function PasskeySettings() {
  const [list, setList] = useState() // undefined = se încarcă, null = oprit în Supabase
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const load = () => api.passkeyList().then(setList).catch((e) => setErr(e.message))
  useEffect(() => {
    if (api.passkeySupported()) load()
  }, [])
  if (list === null)
    return (
      <div className="card form">
        <b><Fingerprint size={18} /> <span>Intrare cu amprenta</span></b>
        <p className="small muted">Intrarea cu amprenta nu e activată încă</p>
      </div>
    )
  if (!list) return err ? <Err e={err} /> : null

  async function run(fn) {
    setErr('')
    setBusy(true)
    try {
      await fn()
      await load()
    } catch (e) {
      setErr(e.message)
    }
    setBusy(false)
  }
  async function sterge(id) {
    if (await confirmare('Ștergi această intrare cu amprenta?', { da: 'Șterge', pericol: true })) run(() => api.passkeyDelete(id))
  }

  return (
    <div className="card form">
      <div className="row">
        <b><Fingerprint size={18} /> <span>Intrare cu amprenta</span></b>
        <span className={list.length ? 'ok' : 'muted'}>{list.length ? 'Activă' : 'Oprită'}</span>
      </div>
      <p className="small muted">Intri cu amprenta, fața sau PIN-ul telefonului, fără să scrii parola. Parola merge în continuare.</p>
      {list.map((p) => (
        <div className="row" key={p.id}>
          <span className="small">{p.friendly_name || 'Dispozitiv'} · {scurt(p.created_at)}</span>
          <button type="button" className="btn link" disabled={busy} onClick={() => sterge(p.id)}>Șterge</button>
        </div>
      ))}
      {!api.passkeyHere(list) && <button className="btn" disabled={busy} onClick={() => run(api.passkeyAdd)}>{list.length ? 'Adaugă acest dispozitiv' : 'Activează amprenta'}</button>}
      <Err e={err} />
    </div>
  )
}

// Pe prima pagină, după login: propune o dată activarea amprentei
export function PasskeyOffer() {
  const [show, setShow] = useState(false)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!api.passkeySupported() || localStorage.getItem('amprentaNu')) return
    api.passkeyList().then((l) => setShow(l?.length === 0)).catch(() => {})
  }, [])
  if (!show) return null
  async function activeaza() {
    setErr('')
    setBusy(true)
    try {
      await api.passkeyAdd()
      setShow(false)
    } catch (e) {
      setErr(e.message)
    }
    setBusy(false)
  }
  function nu() {
    localStorage.setItem('amprentaNu', '1')
    setShow(false)
  }
  return (
    <div className="card form">
      <b><Fingerprint size={18} /> <span>Vrei să intri cu amprenta data viitoare?</span></b>
      <button className="btn primary" disabled={busy} onClick={activeaza}>Activează amprenta</button>
      <button className="btn link" disabled={busy} onClick={nu}>Nu, mulțumesc</button>
      <Err e={err} />
    </div>
  )
}
