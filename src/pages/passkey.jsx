import { useEffect, useState } from 'react'
import { Fingerprint } from 'lucide-react'
import { api } from '../api'
import { confirmare, Err } from '../ui'

// În profil: activează intrarea cu amprenta / fața / PIN-ul telefonului
export function PasskeySettings() {
  const [list, setList] = useState(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const load = () => api.passkeyList().then(setList).catch((e) => setErr(e.message))
  useEffect(() => {
    if (api.passkeySupported()) load()
  }, [])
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
    if (await confirmare('Ștergi intrarea cu amprenta de pe acest dispozitiv?', { da: 'Șterge', pericol: true })) run(() => api.passkeyDelete(id))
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
          <span className="small">{p.friendly_name || 'Dispozitiv'} · {new Date(p.created_at).toLocaleDateString()}</span>
          <button type="button" className="btn link" disabled={busy} onClick={() => sterge(p.id)}>Șterge</button>
        </div>
      ))}
      <button className="btn" disabled={busy} onClick={() => run(api.passkeyAdd)}>{list.length ? 'Adaugă alt dispozitiv' : 'Activează amprenta'}</button>
      <Err e={err} />
    </div>
  )
}
