import { useState } from 'react'
import { Plus, Megaphone, Pencil, CalendarDays, UserPlus, ChevronRight, Database, ChevronDown, ChevronUp, Music } from 'lucide-react'
import { usageMax } from '../lib/usage'
import { api } from '../api'
import { useSession, useLoad, Loading, Empty, dataOra } from '../ui'
import { EventCard, departe } from './events'
import { AnnouncementForm, AnnPreview, Poll, activ } from './announcements'
import { InstallCard } from '../lib/install'
import { PasskeyOffer } from './passkey'
import { factOf, saptamana } from '../lib/facts'

// Verset de laudă (Cornilescu), altul în fiecare săptămână (se schimbă duminica).
const VERSETE = [
  ['Tot ce are suflare să laude pe Domnul! Lăudați pe Domnul!', 'Psalmul 150:6'],
  ['Strigați de bucurie către Domnul, toți locuitorii pământului! Slujiți Domnului cu bucurie, veniți cu cântări de veselie înaintea Lui!', 'Psalmul 100:1-2'],
  ['Binecuvântează, suflete, pe Domnul, și tot ce este în mine să binecuvânteze Numele Lui cel sfânt!', 'Psalmul 103:1'],
  ['Voi binecuvânta pe Domnul în orice vreme; lauda Lui va fi totdeauna în gura mea.', 'Psalmul 34:1'],
  ['Cântați Domnului o cântare nouă! Cântați Domnului, toți locuitorii pământului!', 'Psalmul 96:1'],
  ['Veniți să cântăm cu veselie Domnului și să strigăm de bucurie către Stânca mântuirii noastre.', 'Psalmul 95:1'],
  ['Aceasta este ziua pe care a făcut-o Domnul: haideți să ne bucurăm și să ne veselim în ea!', 'Psalmul 118:24'],
  ['Voi cânta Domnului câtă vreme voi trăi, voi lăuda pe Dumnezeul meu câtă vreme voi fi.', 'Psalmul 104:33'],
  ['Lăudați pe Domnul! Căci este frumos să lăudăm pe Dumnezeul nostru, căci este plăcut și se cuvine să-L lăudăm.', 'Psalmul 147:1'],
]
const versetulZilei = () => VERSETE[saptamana() % VERSETE.length]

// Prima pagină: sus anunțurile, jos programul (cu cântări).
// Dirijorii: creion mic în dreapta sus pe fiecare (modifică), „Adaugă” sub fiecare secțiune.
export function Home() {
  const { cid, choir, leader, admin, sup } = useSession()
  const us = useLoad(() => (sup ? api.adminUsage().catch(() => null) : Promise.resolve(null)), [sup])
  const plin = us.data ? usageMax(us.data) : 0
  const [editAnn, setEditAnn] = useState(null) // 'nou' | id anunț
  // Anunțurile arată începutul mesajului, atingerea îl deschide tot; cele nedeschise pe acest dispozitiv sunt evidențiate
  const [open, setOpen] = useState(null)
  const [seen, setSeen] = useState(() => { try { return JSON.parse(localStorage.getItem('annSeen') || '[]') } catch { return [] } })
  // anunțul repetat redevine „nou” la fiecare dată
  const key = (a) => a.id
  const nou = (a) => !seen.includes(key(a)) && Date.now() - new Date(a.created_at) < 14 * 864e5
  const toggle = (a) => {
    const id = a.id
    setOpen(open === id ? null : id)
    if (!seen.includes(key(a))) {
      const next = [key(a), ...seen].slice(0, 200)
      setSeen(next)
      localStorage.setItem('annSeen', JSON.stringify(next))
    }
  }
  const r = useLoad(() => Promise.all([api.listEvents(cid), api.listAnnouncements(cid, 100).then((l) => l.filter(activ)), admin ? api.listMembers(cid).catch(() => []) : []]), [cid], 60000)
  const [events, anns, mem] = r.data || [[], [], []]
  const aproape = events.filter((ev) => !departe(ev.starts_at))
  const maiTarziu = events.length - aproape.length
  const cereri = mem.filter((m) => m.status !== 'activ').length
  const done = () => {
    setEditAnn(null)
    r.reload()
  }
  return (
    <>
      <div className="hero">
        <span>{`Bună, ${choir.name.split(' ')[0]}!`}</span>
        <h1>{choir.choir_name}</h1>
      </div>
      <main className="home">
        {(() => { const [t, ref] = versetulZilei(); return <blockquote className="verset"><span className="verset-t">{'„' + t + '”'}</span><span className="verset-ref">{ref}</span></blockquote> })()}
        <InstallCard />
        <PasskeyOffer />
        {plin >= 80 && (
          <a className="card row cereri" href="#/admin" style={{ borderColor: '#d92d20' }}>
            <span><Database size={18} /> Supabase e plin <b>{Math.round(plin)}%</b> din limita gratuită</span>
            <ChevronRight size={18} />
          </a>
        )}
        {cereri > 0 && (
          <a className="card row cereri" href="#/membri">
            <span><UserPlus size={18} /> <b>{cereri}</b> {cereri === 1 ? 'cerere nouă' : 'cereri noi'} de intrare în cor</span>
            <ChevronRight size={18} />
          </a>
        )}
        {r.loading && !r.data ? <Loading n={2} /> : (
          <>
            <section>
              <div className="row"><h2><Megaphone size={20} /> Anunțuri</h2><a href="#/anunturi" className="small">Toate</a></div>
              {anns.length === 0 && editAnn !== 'nou' && <Empty>Niciun anunț.</Empty>}
              {anns.map((a) => editAnn === a.id ? (
                <AnnouncementForm key={a.id} ann={a} onSent={done} onCancel={() => setEditAnn(null)} />
              ) : (
                <div key={a.id} className={'card ann-card' + (nou(a) ? ' nou' : '')}>
                  {leader && <button className="edit-corner" onClick={() => setEditAnn(a.id)} aria-label="Modifică anunțul"><Pencil size={16} /></button>}
                  <button className="ann-head" onClick={() => toggle(a)} aria-expanded={open === a.id}>
                    <b>{a.title}</b>
                    <span className="muted small">{a.ends_at && dataOra(a.ends_at)}{a.ends_at && a.poll && ' · '}{a.poll && <span>vot</span>}{nou(a) && <>{(a.ends_at || a.poll) && ' · '}<span>nou</span></>} {open === a.id ? <ChevronUp size={14} /> : <ChevronDown size={14} />}</span>
                  </button>
                  {a.body && <AnnPreview text={a.body} open={open === a.id} onToggle={() => toggle(a)} />}
                  {open === a.id && a.poll && <Poll ann={a} reload={r.reload} />}
                </div>
              ))}
              {leader && (editAnn === 'nou'
                ? <AnnouncementForm onSent={done} onCancel={() => setEditAnn(null)} />
                : <button className="btn add" onClick={() => setEditAnn('nou')}><Plus size={18} /> Adaugă anunț</button>)}
            </section>

            <section>
              <div className="row"><h2><CalendarDays size={20} /> Program</h2></div>
              {aproape.length ? aproape.map((ev) => <EventCard key={ev.id} ev={ev} reload={r.reload} edit={leader} />) : <Empty>{maiTarziu ? 'Nimic în următoarele 3 luni.' : 'Nimic programat încă.'}</Empty>}
              {leader && <a className="btn add" href="#/eveniment-nou"><Plus size={18} /> Adaugă program</a>}
              <a className="card row" href="#/program" style={{ textDecoration: 'none', color: 'inherit' }}><span><CalendarDays size={18} /> <b>Toate programele</b></span><span>{maiTarziu > 0 && <span className="muted small">+{maiTarziu} </span>}<ChevronRight size={18} /></span></a>
            </section>

            <section className="card stiai">
              <h2><Music size={18} /> Știai că…?</h2>
              <p>{factOf()}</p>
            </section>
          </>
        )}
      </main>
    </>
  )
}
