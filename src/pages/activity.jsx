import { useState } from 'react'
import { api } from '../api'
import { useSession, useLoad, Header, Loading, Err, Empty, nr } from '../ui'

// Jurnalul de activitate (ultimele 30 de zile), doar pentru administratorul general. SQL 018.
const ACT = {
  intrare: 'a intrat în aplicație',
  acasa: 'Acasă',
  program: 'Program',
  eveniment: 'a deschis evenimentul',
  cantari: 'Lista de cântări',
  cantare: 'a deschis cântarea',
  partitura: 'a deschis partitura',
  audio: 'a ascultat audio',
  anunturi: 'Anunțuri',
  membri: 'Membri',
  admin: 'Admin',
  profil: 'Profil',
  intrebari: 'Q&A',
  chat: 'a deschis chatul',
  mesaj: 'a scris în chat',
}
const PAGINA = new Set(['acasa', 'program', 'cantari', 'anunturi', 'membri', 'admin', 'profil', 'intrebari'])

const ora = (t) => new Date(t).toLocaleString('ro-RO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const deCand = (t) => {
  const m = Math.round((Date.now() - new Date(t)) / 60e3)
  if (m < 2) return 'acum'
  if (m < 60) return `acum ${m} min`
  if (m < 1440) return `acum ${Math.round(m / 60)} h`
  return `acum ${nr(Math.round(m / 1440), 'zi', 'zile')}`
}
const text = (x) => {
  const a = ACT[x.action] || x.action
  if (PAGINA.has(x.action)) return 'a deschis ' + a
  const extra = [x.title && `„${x.title}”`, x.action === 'audio' && x.detail, (x.action === 'chat' || x.action === 'mesaj') && x.detail && `(${x.detail === 'cor' ? 'tot corul' : x.detail})`].filter(Boolean)
  return [a, ...extra].join(' ')
}

export function Activity() {
  const { cid, sup, choir } = useSession()
  const r = useLoad(() => (sup ? api.adminActivity(cid) : Promise.resolve([])), [cid, sup])
  const [who, setWho] = useState('')
  if (!sup) return <><Header title="Activitate" back="#/admin" /><main><Empty>Doar administratorul general vede activitatea.</Empty></main></>
  const all = r.data || []
  const people = {}
  for (const x of all) {
    const p = (people[x.user_id] ||= { id: x.user_id, name: x.name, last: x.at, intrari: 0, n: 0 })
    p.n++
    if (x.action === 'intrare') p.intrari++
  }
  const list = who ? all.filter((x) => x.user_id === who) : all
  return (
    <>
      <Header title="Activitate membri" back="#/admin" />
      <main>
        <Err e={r.error} />
        <p className="muted small mt0">{choir.choir_name} · ultimele 30 de zile. Tu nu apari în listă.</p>
        {r.loading && !r.data ? <Loading /> : all.length === 0 ? <Empty>Încă nu există activitate.</Empty> : (
          <>
            <div className="card">
              <div className="label">Ultima dată văzut</div>
              {Object.values(people).map((p) => (
                <button key={p.id} className={'row chip' + (who === p.id ? ' on' : '')} style={{ width: '100%', margin: '4px 0', justifyContent: 'space-between' }} onClick={() => setWho(who === p.id ? '' : p.id)}>
                  <b>{p.name}</b>
                  <span className="muted small">{deCand(p.last)} · {nr(p.intrari, 'intrare', 'intrări')}</span>
                </button>
              ))}
            </div>
            <div className="card">
              <div className="label">{who ? people[who]?.name : 'Toată activitatea'}</div>
              {list.map((x, i) => (
                <div key={i} className="small" style={{ padding: '4px 0', borderBottom: '1px solid var(--line, #8882)' }}>
                  <span className="muted">{ora(x.at)}</span> · {!who && <b>{x.name} </b>}{text(x)}
                </div>
              ))}
            </div>
          </>
        )}
      </main>
    </>
  )
}
