import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { api } from '../api'
import { useSession, useLoad, Header, Loading, Err, Empty, dataOra, toast, confirmare } from '../ui'

// Formularul de anunț (dirijorii), folosit și pe prima pagină
// cu `ann` modifică un anunț existent (fără notificare nouă), cu onDelete îl poate și șterge
export function AnnouncementForm({ onSent, onCancel, ann }) {
  const { cid } = useSession()
  const [title, setTitle] = useState(ann?.title || '')
  const [body, setBody] = useState(ann?.body || '')
  const [busy, setBusy] = useState(false)
  async function send(e) {
    e.preventDefault()
    setBusy(true)
    try {
      if (ann) {
        await api.updateAnnouncement(ann.id, title.trim(), body.trim() || null)
        toast('Anunț modificat')
      } else {
        await api.addAnnouncement(cid, title.trim(), body.trim() || null)
        setTitle('')
        setBody('')
        toast('Anunț trimis la tot corul')
      }
      onSent?.()
    } catch (e) {
      toast(e.message, 'error')
    }
    setBusy(false)
  }
  return (
    <form className="card form" onSubmit={send}>
      <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Titlu, ex. Sâmbătă venim la 9:00" required minLength={2} maxLength={120} />
      <textarea rows={3} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Detalii (opțional)" maxLength={3000} />
      <div className="row">
        {ann && <button type="button" className="icon-btn" aria-label="Șterge anunțul" onClick={async () => {
          if (!(await confirmare('Ștergi anunțul?', { da: 'Șterge', pericol: true }))) return
          await api.deleteAnnouncement(ann.id)
          onSent?.()
        }}><Trash2 size={18} /></button>}
        {onCancel && <button type="button" className="btn" onClick={onCancel}>Renunță</button>}
        <button className="btn primary grow" disabled={busy}>{busy ? '…' : ann ? 'Salvează' : 'Trimite (cu notificare)'}</button>
      </div>
    </form>
  )
}

export function Announcements() {
  const { leader } = useSession()
  const { cid } = useSession()
  const r = useLoad(() => api.listAnnouncements(cid, 50), [cid], 60000)
  async function del(id) {
    if (!(await confirmare('Ștergi anunțul?', { da: 'Șterge', pericol: true }))) return
    await api.deleteAnnouncement(id)
    r.reload()
  }
  return (
    <>
      <Header title="Anunțuri" back="/" />
      <main>
        {leader && <AnnouncementForm onSent={r.reload} />}
        <Err e={r.error} />
        {r.loading && !r.data ? <Loading /> : r.data?.length ? r.data.map((a) => (
          <div key={a.id} className="card ann">
            <div className="row">
              <b>{a.title}</b>
              {leader && <button className="icon-btn" onClick={() => del(a.id)} aria-label="Șterge"><Trash2 size={16} /></button>}
            </div>
            {a.body && <p className="pre">{a.body}</p>}
            <div className="muted small">{dataOra(a.created_at)}</div>
          </div>
        )) : <Empty>Niciun anunț.</Empty>}
      </main>
    </>
  )
}
