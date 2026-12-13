import { useState } from 'react'
import { Plus, MapPin, Clock, Pencil, Trash2, Music } from 'lucide-react'
import { api } from '../api'
import { useSession, useLoad, Header, Loading, Err, Empty, go, ziua, ora, toLocalInput, fromLocalInput, toast, confirmare, AsyncButton, VoiceTag, norm } from '../ui'
import { KINDS, ATT, VOICES, PRESETS } from '../config'

// Butoanele Vin / Poate / Nu vin
export function Rsvp({ event, onChange }) {
  const { me } = useSession()
  const mine = event.attendance?.find((a) => a.user_id === me.id)?.status
  const [cur, setCur] = useState(mine)
  async function set(s) {
    const prev = cur
    setCur(s)
    try {
      await api.setAttendance(event.id, s)
      onChange?.()
    } catch (e) {
      setCur(prev)
      toast(e.message, 'error')
    }
  }
  return (
    <div className="rsvp" role="group" aria-label="Vii?">
      {Object.entries(ATT).map(([k, label]) => (
        <button key={k} className={'r-' + k + (cur === k ? ' on' : '')} onClick={() => set(k)} aria-pressed={cur === k}>
          {label}
        </button>
      ))}
    </div>
  )
}

const counts = (att = []) => ({ da: att.filter((a) => a.status === 'da').length, poate: att.filter((a) => a.status === 'poate').length, nu: att.filter((a) => a.status === 'nu').length })

export function EventCard({ ev, reload, edit }) {
  const c = counts(ev.attendance)
  return (
    <div className={'card event k-' + ev.kind}>
      {edit && <a className="edit-corner" href={`#/eveniment/${ev.id}/edit`} aria-label="Editează programul"><Pencil size={16} /></a>}
      <a href={'#/eveniment/' + ev.id} className="event-head">
        <div className="date-box">
          <b>{new Date(ev.starts_at).toLocaleDateString('ro-RO', { day: 'numeric', timeZone: 'Europe/Madrid' })}</b>
          <span>{new Date(ev.starts_at).toLocaleDateString('ro-RO', { month: 'short', timeZone: 'Europe/Madrid' })}</span>
        </div>
        <div className="grow">
          <div className="kind">{KINDS[ev.kind]}</div>
          <div className="title">{ev.title}</div>
          <div className="muted small">
            {ziua(ev.starts_at)}, {ora(ev.starts_at)}
            {ev.place ? ' · ' + ev.place : ''}
          </div>
        </div>
      </a>
      {ev.event_songs?.length > 0 && (
        <div className="ev-songs">
          {[...ev.event_songs].sort((a, b) => a.position - b.position).filter((x) => x.song).map((x, i) => (
            <a key={x.song.id} href={'#/cantare/' + x.song.id} className="chip"><Music size={13} /> {i + 1}. {x.song.title}</a>
          ))}
        </div>
      )}
      <Rsvp event={ev} onChange={reload} />
      <div className="muted small">✔ {c.da} vin · ? {c.poate} poate · ✕ {c.nu} nu</div>
    </div>
  )
}

export function Events() {
  const { cid, leader } = useSession()
  const [past, setPast] = useState(false)
  const r = useLoad(() => api.listEvents(cid, { past }), [cid, past], 60000)
  return (
    <>
      <Header title="Program" back="/">
        {leader && <a className="btn sm primary" href="#/eveniment-nou"><Plus size={18} /> Nou</a>}
      </Header>
      <main>
        <div className="seg">
          <button className={!past ? 'on' : ''} onClick={() => setPast(false)}>Următoarele</button>
          <button className={past ? 'on' : ''} onClick={() => setPast(true)}>Trecute</button>
        </div>
        <Err e={r.error} />
        {r.loading && !r.data ? <Loading /> : r.data?.length ? (
          <div className="grid">{r.data.map((ev) => <EventCard key={ev.id} ev={ev} reload={r.reload} />)}</div>
        ) : (
          <Empty>{past ? 'Nimic încă.' : leader ? 'Nicio repetiție programată. Adaugă una cu „Nou”.' : 'Nicio repetiție programată.'}</Empty>
        )}
      </main>
    </>
  )
}

export function EventDetail({ id }) {
  const { leader, cid } = useSession()
  const r = useLoad(() => Promise.all([api.getEvent(id), api.listMembers(cid)]), [id], 30000)
  if (r.loading && !r.data) return <><Header title="Eveniment" back="/" /><Loading /></>
  const [ev, members] = r.data || []
  if (!ev) return <><Header title="Eveniment" back="/" /><main><Err e={r.error || 'Evenimentul nu mai există.'} /></main></>
  const active = members.filter((m) => m.status === 'activ')
  const att = Object.fromEntries(ev.attendance.map((a) => [a.user_id, a.status]))
  const songs = [...(ev.event_songs || [])].sort((a, b) => a.position - b.position).map((x) => x.song).filter(Boolean)

  return (
    <>
      <Header title={KINDS[ev.kind]} back="/">
        {leader && <a className="btn sm" href={`#/eveniment/${id}/edit`} aria-label="Editează"><Pencil size={18} /></a>}
      </Header>
      <main className="two-col">
        <div className="col">
          <div className="card">
            <h2 className="mt0">{ev.title}</h2>
            <p className="line"><Clock size={16} /> {ziua(ev.starts_at)}, {ora(ev.starts_at)}{ev.ends_at ? ' – ' + ora(ev.ends_at) : ''}</p>
            {ev.place && <p className="line"><MapPin size={16} /> {ev.place}</p>}
            {ev.notes && <p className="pre">{ev.notes}</p>}
            <Rsvp event={ev} onChange={r.reload} />
          </div>
          <h2>Cântări</h2>
          {songs.length ? (
            <div className="list card">
              {songs.map((s, i) => (
                <a key={s.id} href={'#/cantare/' + s.id} className="list-row">
                  <span className="num">{i + 1}</span>
                  <span className="grow">{s.title}</span>
                  {s.song_key && <span className="muted small">{s.song_key}</span>}
                </a>
              ))}
            </div>
          ) : (
            <Empty>{leader ? 'Alege cântările din „Editează”.' : 'Încă nu s-au ales cântările.'}</Empty>
          )}
        </div>
        <div className="col">
          <h2>Prezență</h2>
          <div className="card">
            {Object.keys(VOICES).map((v) => {
              const ms = active.filter((m) => m.voice === v)
              const da = ms.filter((m) => att[m.user_id] === 'da').length
              return (
                <div key={v} className="att-voice">
                  <div className="row">
                    <span><VoiceTag v={v} /> {VOICES[v]}</span>
                    <b>{da}/{ms.length}</b>
                  </div>
                  <div className="att-names">
                    {ms.map((m) => (
                      <span key={m.user_id} className={'att ' + (att[m.user_id] || 'none')} title={ATT[att[m.user_id]] || 'Nu a răspuns'}>
                        {m.name}
                      </span>
                    ))}
                  </div>
                </div>
              )
            })}
            <p className="muted small legend"><span className="att da">vine</span> <span className="att poate">poate</span> <span className="att nu">nu vine</span> <span className="att none">fără răspuns</span></p>
          </div>
        </div>
      </main>
    </>
  )
}

export function EventForm({ id }) {
  const { cid } = useSession()
  const r = useLoad(() => Promise.all([id ? api.getEvent(id) : null, api.listSongs(cid)]), [id])
  if (r.loading) return <><Header title={id ? 'Editează' : 'Eveniment nou'} back /><Loading /></>
  return <EventFormInner id={id} ev={r.data[0]} songs={r.data[1]} />
}

// următoarea zi de tipul ales (vineri/sâmbătă) la ora obișnuită
function nextDay({ zi, h, m }) {
  const d = new Date()
  d.setDate(d.getDate() + ((zi - d.getDay() + 7) % 7 || 7))
  d.setHours(h, m, 0, 0)
  return d.toISOString()
}

function nextSabbath() {
  const d = new Date()
  d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7 || 7))
  d.setHours(9, 30, 0, 0)
  return d.toISOString()
}

function EventFormInner({ id, ev, songs }) {
  const { cid } = useSession()
  const [f, setF] = useState(() => ev ? { ...ev, starts_at: toLocalInput(ev.starts_at), ends_at: ev.ends_at ? toLocalInput(ev.ends_at) : '' } : { kind: 'repetitie', title: 'Repetiție', starts_at: toLocalInput(nextSabbath()), ends_at: '', place: '', notes: '' })
  const [sel, setSel] = useState(() => [...(ev?.event_songs || [])].sort((a, b) => a.position - b.position).map((x) => x.song?.id).filter(Boolean))
  const [q, setQ] = useState('')
  const [err, setErr] = useState('')
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  async function save(e) {
    e.preventDefault()
    setErr('')
    try {
      const row = { id, choir_id: cid, kind: f.kind, title: f.title.trim(), starts_at: fromLocalInput(f.starts_at), ends_at: fromLocalInput(f.ends_at), place: f.place?.trim() || null, notes: f.notes?.trim() || null }
      const saved = await api.saveEvent(row)
      await api.setEventSongs(saved.id, sel)
      toast('Salvat')
      go('/eveniment/' + saved.id)
    } catch (e) {
      setErr(e.message)
    }
  }
  async function del() {
    if (!(await confirmare('Ștergi evenimentul? Se pierd și confirmările.', { da: 'Șterge', pericol: true }))) return
    await api.deleteEvent(id)
    go('/')
  }
  const byId = Object.fromEntries(songs.map((s) => [s.id, s]))
  const found = songs.filter((s) => !sel.includes(s.id) && norm(s.title + ' ' + (s.number || '')).includes(norm(q))).slice(0, 8)
  const move = (i, d) => {
    const a = [...sel]
    ;[a[i], a[i + d]] = [a[i + d], a[i]]
    setSel(a)
  }

  return (
    <>
      <Header title={id ? 'Editează' : 'Eveniment nou'} back />
      <main>
        <form className="form two-col" onSubmit={save}>
          <div className="col form">
            <div className="label">Ce programezi</div>
            <div className="tags mt0">
              {PRESETS.map((p) => (
                <button type="button" key={p.title} className={'chip' + (f.title === p.title ? ' on' : '')} onClick={() => setF({ ...f, kind: p.kind, title: p.title, starts_at: toLocalInput(nextDay(p)) })}>{p.title}</button>
              ))}
            </div>
            <label>Titlu<input value={f.title} onChange={set('title')} required /></label>
            <div className="row2">
              <label>Începe<input type="datetime-local" value={f.starts_at} onChange={set('starts_at')} required /></label>
              <label>Se termină<input type="datetime-local" value={f.ends_at || ''} onChange={set('ends_at')} /></label>
            </div>
            <label>Locul<input value={f.place || ''} onChange={set('place')} placeholder="ex. Biserica, sala de jos" /></label>
            <label>Note<textarea rows={3} value={f.notes || ''} onChange={set('notes')} placeholder="ex. Aduceți partiturile noi" /></label>
          </div>
          <div className="col form">
            <div className="label"><Music size={16} /> Cântări ({sel.length})</div>
            {sel.length > 0 && (
              <div className="list card">
                {sel.map((sid, i) => (
                  <div key={sid} className="list-row">
                    <span className="num">{i + 1}</span>
                    <span className="grow">{byId[sid]?.title || '…'}</span>
                    <button type="button" className="icon-btn" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Mai sus">↑</button>
                    <button type="button" className="icon-btn" disabled={i === sel.length - 1} onClick={() => move(i, 1)} aria-label="Mai jos">↓</button>
                    <button type="button" className="icon-btn" onClick={() => setSel(sel.filter((x) => x !== sid))} aria-label="Scoate">×</button>
                  </div>
                ))}
              </div>
            )}
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Caută o cântare de adăugat…" />
            {(q || sel.length === 0) && (
              <div className="list card">
                {found.length ? found.map((s) => (
                  <button type="button" key={s.id} className="list-row" onClick={() => { setSel([...sel, s.id]); setQ('') }}>
                    <Plus size={16} /> <span className="grow">{s.title}</span>
                  </button>
                )) : <div className="list-row muted small">{songs.length ? 'Nicio cântare găsită.' : 'Biblioteca e goală. Adaugă cântări din „Cântări”.'}</div>}
              </div>
            )}
          </div>
          <div className="col-full form">
            <Err e={err} />
            <button className="btn primary">Salvează</button>
            {id && <AsyncButton className="btn danger-outline" onClick={del}><Trash2 size={16} /> Șterge evenimentul</AsyncButton>}
          </div>
        </form>
      </main>
    </>
  )
}
