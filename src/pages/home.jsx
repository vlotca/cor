import { useState } from 'react'
import { Plus, Megaphone, CalendarDays } from 'lucide-react'
import { api } from '../api'
import { useSession, useLoad, Header, Loading, Empty, dataOra } from '../ui'
import { EventCard } from './events'
import { AnnouncementForm } from './announcements'
import { VOICES } from '../config'

// Prima pagină: programul (repetiții, vineri seara, școala de sabat, serviciu divin, programe speciale)
// cu cântările lui, plus anunțurile. Dirijorii programează și scriu anunțuri de aici.
export function Home() {
  const { cid, choir, leader } = useSession()
  const [annForm, setAnnForm] = useState(false)
  const r = useLoad(() => Promise.all([api.listEvents(cid), api.listAnnouncements(cid, 5)]), [cid], 60000)
  const [events, anns] = r.data || [[], []]
  return (
    <>
      <Header title={choir.choir_name} />
      <main>
        <p className="muted">Bună, {choir.name.split(' ')[0]}! · {VOICES[choir.voice]}</p>
        {leader && (
          <div className="row2">
            <a className="btn primary" href="#/eveniment-nou"><CalendarDays size={18} /> Programează</a>
            <button className={'btn' + (annForm ? ' gold' : '')} onClick={() => setAnnForm(!annForm)}><Megaphone size={18} /> Anunț</button>
          </div>
        )}
        {annForm && <AnnouncementForm onSent={() => { setAnnForm(false); r.reload() }} />}
        {r.loading && !r.data ? <Loading n={2} /> : (
          <div className="two-col">
            <div className="col">
              <div className="row"><h2>Program</h2><a href="#/program" className="small">Cele trecute</a></div>
              {events.length ? events.map((ev) => <EventCard key={ev.id} ev={ev} reload={r.reload} />) : (
                <Empty>{leader ? <><Plus size={16} /> Nimic programat. Apasă „Programează”.</> : 'Nimic programat încă.'}</Empty>
              )}
            </div>
            <div className="col">
              <div className="row"><h2>Anunțuri</h2><a href="#/anunturi" className="small">Toate</a></div>
              {anns.length ? anns.map((a) => (
                <div key={a.id} className="card ann">
                  <div className="row"><b>{a.title}</b><span className="muted small">{dataOra(a.created_at)}</span></div>
                  {a.body && <p className="pre clamp">{a.body}</p>}
                </div>
              )) : <Empty><Megaphone size={18} /> Niciun anunț.</Empty>}
            </div>
          </div>
        )}
      </main>
    </>
  )
}
