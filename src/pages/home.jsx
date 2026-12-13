import { useState } from 'react'
import { Plus, Megaphone, Pencil, CalendarDays } from 'lucide-react'
import { api } from '../api'
import { useSession, useLoad, Header, Loading, Empty, dataOra } from '../ui'
import { EventCard } from './events'
import { AnnouncementForm } from './announcements'
import { VOICES } from '../config'

// Prima pagină: sus anunțurile, jos programul (cu cântări).
// Dirijorii: creion mic în dreapta sus pe fiecare (modifică), „Adaugă” sub fiecare secțiune.
export function Home() {
  const { cid, choir, leader } = useSession()
  const [editAnn, setEditAnn] = useState(null) // 'nou' | id anunț
  const r = useLoad(() => Promise.all([api.listEvents(cid), api.listAnnouncements(cid, 5)]), [cid], 60000)
  const [events, anns] = r.data || [[], []]
  const done = () => {
    setEditAnn(null)
    r.reload()
  }
  return (
    <>
      <Header title={choir.choir_name} />
      <main className="home">
        <p className="muted mt0">Bună, {choir.name.split(' ')[0]}! · {VOICES[choir.voice]}</p>
        {r.loading && !r.data ? <Loading n={2} /> : (
          <>
            <section>
              <div className="row"><h2><Megaphone size={20} /> Anunțuri</h2><a href="#/anunturi" className="small">Toate</a></div>
              {anns.length === 0 && editAnn !== 'nou' && <Empty>Niciun anunț.</Empty>}
              {anns.map((a) => editAnn === a.id ? (
                <AnnouncementForm key={a.id} ann={a} onSent={done} onCancel={() => setEditAnn(null)} />
              ) : (
                <div key={a.id} className="card ann-card">
                  {leader && <button className="edit-corner" onClick={() => setEditAnn(a.id)} aria-label="Modifică anunțul"><Pencil size={16} /></button>}
                  <b>{a.title}</b>
                  {a.body && <p className="pre">{a.body}</p>}
                  <div className="muted small">{dataOra(a.created_at)}</div>
                </div>
              ))}
              {leader && (editAnn === 'nou'
                ? <AnnouncementForm onSent={done} onCancel={() => setEditAnn(null)} />
                : <button className="btn add" onClick={() => setEditAnn('nou')}><Plus size={18} /> Adaugă anunț</button>)}
            </section>

            <section>
              <div className="row"><h2><CalendarDays size={20} /> Program</h2><a href="#/program" className="small">Cele trecute</a></div>
              {events.length ? events.map((ev) => <EventCard key={ev.id} ev={ev} reload={r.reload} edit={leader} />) : <Empty>Nimic programat încă.</Empty>}
              {leader && <a className="btn add" href="#/eveniment-nou"><Plus size={18} /> Adaugă program</a>}
            </section>
          </>
        )}
      </main>
    </>
  )
}
