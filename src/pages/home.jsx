import { useState } from 'react'
import { Plus, Pencil, UserPlus, ChevronRight, ChevronDown, ChevronUp } from 'lucide-react'
import { api } from '../api'
import { useSession, useLoad, Loading, Empty, dataOra } from '../ui'
import { EventCard, departe } from './events'
import { AnnouncementForm, AnnPreview, Poll, activ } from './announcements'
import { InstallCard } from '../lib/install'
import { PasskeyOffer } from './passkey'
import { factOf, saptamana } from '../lib/facts'

// Verset de laudă (Cornilescu), altul în fiecare săptămână (se schimbă duminica): [text, referință, poză].
// Pozele stau în src/assets/versete (sursa și licența fiecăreia: SURSE.md); telefonul o descarcă doar pe cea a săptămânii.
const POZE = import.meta.glob('../assets/{versete,stiai}/*.webp', { eager: true, query: '?url', import: 'default' })
const cuPoza = (p) => ({ '--poza': `url("${new URL(POZE[`../assets/${p}.webp`], document.baseURI)}")` })
const VERSETE = [
  ['Tot ce are suflare să laude pe Domnul! Lăudați pe Domnul!', 'Psalmul 150:6', 'pasari'],
  ['Strigați de bucurie către Domnul, toți locuitorii pământului! Slujiți Domnului cu bucurie, veniți cu cântări de veselie înaintea Lui!', 'Psalmul 100:1-2', 'camp'],
  ['Binecuvântează, suflete, pe Domnul, și tot ce este în mine să binecuvânteze Numele Lui cel sfânt!', 'Psalmul 103:1', 'lac'],
  ['Voi binecuvânta pe Domnul în orice vreme; lauda Lui va fi totdeauna în gura mea.', 'Psalmul 34:1', 'cer'],
  ['Cântați Domnului o cântare nouă! Cântați Domnului, toți locuitorii pământului!', 'Psalmul 96:1', 'campii'],
  ['Veniți să cântăm cu veselie Domnului și să strigăm de bucurie către Stânca mântuirii noastre.', 'Psalmul 95:1', 'stanca'],
  ['Aceasta este ziua pe care a făcut-o Domnul: haideți să ne bucurăm și să ne veselim în ea!', 'Psalmul 118:24', 'rasarit'],
  ['Voi cânta Domnului câtă vreme voi trăi, voi lăuda pe Dumnezeul meu câtă vreme voi fi.', 'Psalmul 104:33', 'padure'],
  ['Lăudați pe Domnul! Căci este frumos să lăudăm pe Dumnezeul nostru, căci este plăcut și se cuvine să-L lăudăm.', 'Psalmul 147:1', 'flori'],
]
const versetulZilei = () => VERSETE[saptamana() % VERSETE.length]

// Prima pagină: sus anunțurile, jos programul (cu cântări).
// Dirijorii: creion mic în dreapta sus pe fiecare (modifică), „Adaugă” sub fiecare secțiune.
export function Home() {
  const { cid, choir, leader, admin, sup } = useSession()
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
        {(() => { const [t, ref, poza] = versetulZilei(); return <blockquote className="verset ton-verset cu-poza" style={cuPoza(`versete/${poza}`)}><span className="verset-t">{'„' + t + '”'}</span><span className="verset-ref">{ref}</span></blockquote> })()}
        <InstallCard />
        <PasskeyOffer />
        {cereri > 0 && (
          <a className="card row cereri" href="#/membri">
            <span><UserPlus size={18} /> <b>{cereri}</b> {cereri === 1 ? 'cerere nouă' : 'cereri noi'} de intrare în cor</span>
            <ChevronRight size={18} />
          </a>
        )}
        {r.loading && !r.data ? <Loading n={2} /> : (
          <>
            <section className="card sec-card ton-anunturi">
              <div className="sec-top">
                <h2 className="sec-tag">Anunțuri</h2>
                {leader && <button onClick={() => setEditAnn('nou')} aria-label="Adaugă anunț"><Plus size={22} /></button>}
                <a href="#/anunturi" aria-label="Toate anunțurile"><ChevronRight size={22} /></a>
              </div>
              {leader && editAnn === 'nou' && <AnnouncementForm onSent={done} onCancel={() => setEditAnn(null)} />}
              {anns.length === 0 && editAnn !== 'nou' && <Empty>Niciun anunț.</Empty>}
              {anns.map((a) => editAnn === a.id ? (
                <AnnouncementForm key={a.id} ann={a} onSent={done} onCancel={() => setEditAnn(null)} />
              ) : (
                <div key={a.id} className={'card ann-card' + (nou(a) ? ' nou' : '')}>
                  {leader && <button className="edit-corner" onClick={() => setEditAnn(a.id)} aria-label="Modifică anunțul"><Pencil size={16} /></button>}
                  <button className="ann-head" onClick={() => toggle(a)} aria-expanded={open === a.id}>
                    <b>{a.title}</b>
                    <span className="muted small">{a.ends_at && <span className="ann-date">{dataOra(a.ends_at)}</span>}{a.ends_at && a.poll && ' · '}{a.poll && <span>vot</span>}{nou(a) && <>{(a.ends_at || a.poll) && ' · '}<span className="ann-date">nou</span></>} {open === a.id ? <ChevronUp size={14} /> : <ChevronDown size={14} />}</span>
                  </button>
                  {a.body && <AnnPreview text={a.body} open={open === a.id} onToggle={() => toggle(a)} />}
                  {open === a.id && a.poll && <Poll ann={a} reload={r.reload} />}
                </div>
              ))}
            </section>

            <section className="card sec-card ton-program">
              <div className="sec-top">
                <h2 className="sec-tag">Program</h2>
                {leader && <a href="#/eveniment-nou" aria-label="Adaugă program"><Plus size={22} /></a>}
                <a href="#/program" aria-label="Toate programele">{maiTarziu > 0 && <span>+{maiTarziu}</span>}<ChevronRight size={22} /></a>
              </div>
              {aproape.length ? aproape.map((ev) => <EventCard key={ev.id} ev={ev} reload={r.reload} edit={leader} />) : <Empty>{maiTarziu ? 'Nimic în următoarele 3 luni.' : 'Nimic programat încă.'}</Empty>}
            </section>

            {(() => { const [t, poza] = factOf(); return (
              <section className="card sec-card stiai ton-stiai cu-poza" style={cuPoza(`stiai/${poza}`)}>
                <h2 className="sec-tag">Știai că…?</h2>
                <p>{t}</p>
              </section>
            ) })()}
          </>
        )}
      </main>
    </>
  )
}
