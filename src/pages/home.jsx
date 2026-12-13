import { Plus, Megaphone } from 'lucide-react'
import { api } from '../api'
import { useSession, useLoad, Header, Loading, Empty, dataOra } from '../ui'
import { EventCard } from './events'
import { VOICES } from '../config'

export function Home() {
  const { cid, choir, leader } = useSession()
  const r = useLoad(() => Promise.all([api.listEvents(cid), api.listAnnouncements(cid, 3)]), [cid], 60000)
  const [events, anns] = r.data || [[], []]
  return (
    <>
      <Header title={choir.choir_name} />
      <main>
        <p className="muted">Bună, {choir.name.split(' ')[0]}! · {VOICES[choir.voice]}</p>
        {r.loading && !r.data ? <Loading n={2} /> : (
          <div className="two-col">
            <div className="col">
              <div className="row"><h2>Următoarele</h2><a href="#/program" className="small">Tot programul</a></div>
              {events.length ? events.slice(0, 3).map((ev) => <EventCard key={ev.id} ev={ev} reload={r.reload} />) : <Empty>Nicio repetiție programată.</Empty>}
              {leader && <a className="btn" href="#/eveniment-nou"><Plus size={18} /> Programează repetiție</a>}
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
