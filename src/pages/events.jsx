import { DateSel, TimeSel } from '../lib/datepick'
import { locale } from '../lib/i18n'
import { useState } from 'react'
import { Plus, MapPin, Clock, Pencil, Trash2, Music } from 'lucide-react'
import { api } from '../api'
import { useSession, useLoad, useRoute, Header, Loading, Err, Empty, go, ziua, ziSapt, ziLuna, ora, toLocalInput, fromLocalInput, toast, confirmare, AsyncButton, VoiceTag, norm } from '../ui'
import { KINDS, ATT, VOICES, PRESETS, REPETA } from '../config'

// Butoanele Vin / Nu vin (fără „Poate”; răspunsurile vechi „poate” se văd încă)
// După ce ai răspuns, butoanele dispar; rămâne o etichetă mică sus în colț (lângă creion) ca să schimbi.
// Administratorul general, când nu e membru în cor, nu confirmă prezența
export function Rsvp(props) {
  const { choir } = useSession()
  return choir.member === false ? null : <RsvpInner {...props} />
}
function RsvpInner({ event, onChange, edit }) {
  const { me } = useSession()
  const mine = event.attendance?.find((a) => a.user_id === me.id)?.status
  const [cur, setCur] = useState(mine)
  const [open, setOpen] = useState(false)
  async function set(s) {
    const prev = cur
    setCur(s)
    setOpen(false)
    try {
      await api.setAttendance(event.id, s)
      onChange?.()
    } catch (e) {
      setCur(prev)
      toast(e.message, 'error')
    }
  }
  if (cur && !open)
    return (
      <button className={'rsvp-mini r-' + cur + (edit ? ' by-edit' : '')} onClick={() => setOpen(true)} aria-label={'Ai răspuns: ' + ATT[cur] + '. Schimbă'}>
        {ATT[cur]} <Pencil size={12} aria-hidden="true" />
      </button>
    )
  return (
    <div className="rsvp" role="group" aria-label="Vii?">
      {['da', 'nu'].map((k) => [k, ATT[k]]).map(([k, label]) => (
        <button key={k} className={'r-' + k + (cur === k ? ' on' : '')} onClick={() => set(k)} aria-pressed={cur === k}>
          {label}
        </button>
      ))}
    </div>
  )
}

// Doar numere colorate: verde vin, galben poate, roșu nu vin
function Counts({ da, poate, nu, total }) {
  return (
    <span className="counts">
      <span className="cnt da" title="Vin">{da}</span>
      {poate > 0 && <span className="cnt poate" title="Poate">{poate}</span>}
      <span className="cnt nu" title="Nu vin">{nu}</span>
      {total != null && <span className="muted small">/ {total}</span>}
    </span>
  )
}

// rows: summary {status, n, voice} sau attendance {status}
const sumBy = (rows, st) => rows.filter((a) => a.status === st).reduce((t, a) => t + (a.n ?? 1), 0)
const countsOf = (ev, voice) => {
  const rows = (ev.summary || ev.attendance || []).filter((a) => !voice || a.voice === voice)
  return { da: sumBy(rows, 'da'), poate: sumBy(rows, 'poate'), nu: sumBy(rows, 'nu') }
}

// la trei ore după început nu se mai răspunde (tot atunci trece la „Trecute”)
const trecut = (ev) => new Date(ev.starts_at) < Date.now() - 3 * 3600e3

// Pe Acasă apar doar programele din următoarele 3 luni; restul, în „Toate programele”
export const departe = (data) => {
  const d = new Date()
  d.setMonth(d.getMonth() + 3)
  d.setHours(23, 59, 59, 999)
  return new Date(data) > d
}

export function EventCard({ ev, reload, edit }) {
  const c = countsOf(ev)
  return (
    <div className={'card event k-' + ev.kind}>
      {edit && <a className="edit-corner" href={`#/eveniment/${ev.id}/edit`} aria-label="Editează programul"><Pencil size={16} /></a>}
      <a href={'#/eveniment/' + ev.id} className="event-head">
        <div className="date-box">
          <b>{new Date(ev.starts_at).toLocaleDateString(locale(), { day: 'numeric', timeZone: 'Europe/Madrid' })}</b>
          <span>{new Date(ev.starts_at).toLocaleDateString(locale(), { month: 'short', timeZone: 'Europe/Madrid' })}</span>
        </div>
        <div className="grow">
          {/* tipul doar când titlul spune altceva (ex. „Repetiție” o singură dată) */}
          {KINDS[ev.kind] !== ev.title && <div className="kind">{KINDS[ev.kind]}</div>}
          <div className="title">{ev.title}</div>
          {/* ziua, data și ora pe rânduri separate */}
          <div className="muted small">{ziSapt(ev.starts_at)}</div>
          <div className="muted small">{ziLuna(ev.starts_at)}</div>
          <div className="muted small">ora {ora(ev.starts_at)}</div>
          {ev.place && <div className="muted small">{ev.place}</div>}
        </div>
      </a>
      {(ev.event_songs?.length > 0 || edit) && (
        <div className="ev-songs">
          {[...(ev.event_songs || [])].sort((a, b) => a.position - b.position).filter((x) => x.song).map((x, i) => (
            <a key={x.song.id} href={'#/cantare/' + x.song.id} className="chip"><Music size={13} /> {i + 1}. {x.song.title}</a>
          ))}
          {edit && <a href={`#/eveniment/${ev.id}/edit`} className="chip add-chip"><Plus size={13} /> Cântări</a>}
        </div>
      )}
      {!trecut(ev) && <Rsvp event={ev} onChange={reload} />}
      <Counts da={c.da} poate={c.poate} nu={c.nu} />
    </div>
  )
}

// Toate programele: viitoare (toți) și trecute (doar dirijorii și administratorul)
export function Events() {
  const { cid, leader, admin } = useSession()
  const { query } = useRoute()
  const [pastTab, setPastTab] = useState(query.has('trecute'))
  const past = admin && pastTab
  // fila rămâne în adresă, ca „Înapoi” dintr-un program să revină tot la ea
  const setPast = (p) => {
    history.replaceState(history.state, '', p ? '#/program?trecute' : '#/program')
    setPastTab(p)
  }
  // ambele file se încarcă de la deschidere, ca trecerea de la una la alta să fie instantanee
  const viitoare = useLoad(() => api.listEvents(cid), [cid], 60000)
  const trecute = useLoad(() => (admin ? api.listEvents(cid, { past: true }) : []), [cid, admin])
  const r = past ? trecute : viitoare
  return (
    <>
      <Header title="Toate programele" back="/" />
      <main>
        {admin && (
          <div className="seg">
            <button className={!past ? 'on' : ''} onClick={() => setPast(false)}>Viitoare</button>
            <button className={past ? 'on' : ''} onClick={() => setPast(true)}>Trecute</button>
          </div>
        )}
        {leader && !past && <a className="btn add" href="#/eveniment-nou"><Plus size={18} /> Adaugă program</a>}
        <Err e={r.error} />
        {r.loading && !r.data ? <Loading /> : r.data?.length ? (
          <div className="grid">{r.data.map((ev) => <EventCard key={ev.id} ev={ev} reload={r.reload} edit={leader && !past} />)}</div>
        ) : (
          <Empty>{past ? 'Nimic încă.' : 'Nimic programat încă.'}</Empty>
        )}
      </main>
    </>
  )
}

export function EventDetail({ id }) {
  const { leader, cid } = useSession()
  const [openV, setOpenV] = useState(null)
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
          <div className="card rel">
            <h2 className="mt0 pr-mini">{ev.title}</h2>
            <p className="line"><Clock size={16} /> {ziua(ev.starts_at)}, ora {ora(ev.starts_at)}{ev.ends_at ? ' – ' + ora(ev.ends_at) : ''}</p>
            {ev.place && <p className="line"><MapPin size={16} /> {ev.place}</p>}
            {ev.notes && <p className="pre">{ev.notes}</p>}
            {!trecut(ev) && <Rsvp event={ev} onChange={r.reload} />}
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
            <Empty>{leader ? 'Nicio cântare aleasă încă.' : 'Încă nu s-au ales cântările.'}</Empty>
          )}
          {leader && <a className="btn add" href={`#/eveniment/${id}/edit`}><Plus size={18} /> Adaugă cântări</a>}
        </div>
        <div className="col">
          <h2>Prezență</h2>
          <div className="card">
            {Object.keys(VOICES).map((v) => {
              const ms = active.filter((m) => m.voice === v)
              const vc = ev.summary ? countsOf(ev, v) : null
              const n = (st) => (vc ? vc[st] : ms.filter((m) => att[m.user_id] === st).length)
              const open = leader && openV === v
              return (
                <div key={v} className="att-voice">
                  <button className="row att-row" disabled={!leader} onClick={() => setOpenV(open ? null : v)} aria-expanded={open}>
                    <span><VoiceTag v={v} /> {VOICES[v]}</span>
                    <Counts da={n('da')} poate={n('poate')} nu={n('nu')} total={ms.length} />
                  </button>
                  {open && (
                    <div className="att-names">
                      {ms.map((m) => (
                        <span key={m.user_id} className={'att ' + (att[m.user_id] || 'none')} title={ATT[att[m.user_id]] || 'Nu a răspuns'}>
                          {m.name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
            {leader && openV && <p className="muted small legend"><span className="att da">vine</span> <span className="att nu">nu vine</span> <span className="att none">fără răspuns</span></p>}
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

function EventFormInner({ id, ev, songs }) {
  const { cid } = useSession()
  // doar data se alege; ora vine din tipul ales (sau rămâne cea veche la editare)
  const [f, setF] = useState(() => {
    const p = PRESETS[0]
    const dt = toLocalInput(ev ? ev.starts_at : nextDay(p))
    return ev ? { ...ev, date: dt.slice(0, 10), time: dt.slice(11, 16) } : { kind: p.kind, title: p.title, date: dt.slice(0, 10), time: dt.slice(11, 16), place: '', notes: '' }
  })
  const pick = (title) => {
    const p = PRESETS.find((x) => x.title === title)
    if (!p) return setF({ ...f, title })
    const dt = toLocalInput(nextDay(p))
    setF({ ...f, kind: p.kind, title: p.title, time: dt.slice(11, 16), date: ev ? f.date : dt.slice(0, 10) })
  }
  // Concertul și programul special pot avea titlul lor; celelalte au titlul din listă
  const tip = { concert: 'Concert', altul: 'Program special' }[f.kind] || f.title
  const [listOpen, setListOpen] = useState(false)
  const [sel, setSel] = useState(() => [...(ev?.event_songs || [])].sort((a, b) => a.position - b.position).map((x) => x.song?.id).filter(Boolean))
  const [q, setQ] = useState('')
  const [err, setErr] = useState('')
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  async function save(e) {
    e.preventDefault()
    setErr('')
    try {
      if (f.repeat && f.repeat_until && f.repeat_until < f.date) throw new Error('„Până la” trebuie să fie după data programului')
      const row = { id, choir_id: cid, kind: f.kind, title: f.title.trim(), starts_at: fromLocalInput(`${f.date}T${f.time || '09:00'}`), ends_at: null, place: f.place?.trim() || null, notes: f.notes?.trim() || null, ...(f.repeat || ev?.repeat ? { repeat: f.repeat || null, repeat_until: (f.repeat && f.repeat_until) || null } : {}) }
      const saved = await api.saveEvent(row)
      await api.setEventSongs(saved.id, sel)
      toast(departe(saved.starts_at) ? 'Salvat. Îl găsești în „Toate programele”.' : 'Salvat')
      go('/eveniment/' + saved.id)
    } catch (e) {
      setErr(e.message)
    }
  }
  async function sare() {
    if (!(await confirmare('Anulezi doar data aceasta? Seria continuă cu următoarea dată.', { da: 'Anulează data', nu: 'Înapoi', pericol: true }))) return
    const next = await api.skipEvent(ev)
    toast(next && departe(next) ? 'Data a fost anulată. Următoarea e în „Toate programele”.' : 'Data a fost anulată')
    go('/')
  }
  async function del() {
    if (!(await confirmare(ev.repeat ? 'Ștergi toată seria? Nu se mai repetă și se pierd și confirmările.' : 'Ștergi evenimentul? Se pierd și confirmările.', { da: 'Șterge', pericol: true }))) return
    await api.deleteEvent(id)
    go(departe(ev.starts_at) ? '/program' : '/')
  }
  const byId = Object.fromEntries(songs.map((s) => [s.id, s]))
  const found = songs.filter((s) => !sel.includes(s.id) && norm(s.title + ' ' + (s.number || '')).includes(norm(q)))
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
            <label>
              Ce programezi
              <select value={tip} onChange={(e) => pick(e.target.value)}>
                {PRESETS.map((p) => <option key={p.title} value={p.title}>{p.title}</option>)}
                {!PRESETS.some((p) => p.title === tip) && <option value={tip}>{tip}</option>}
              </select>
            </label>
            {(f.kind === 'concert' || f.kind === 'altul') && <label>Titlu<input value={f.title} onChange={set('title')} required minLength={2} maxLength={100} /></label>}
            <div className="row gap4">
              <label className="grow">Data<DateSel value={f.date} onChange={set('date')} required /></label>
              <label>Ora<TimeSel value={f.time || '09:00'} onChange={set('time')} /></label>
            </div>
            <label>Se repetă
              <select value={f.repeat || ''} onChange={set('repeat')}>
                <option value="">Nu</option>
                {Object.entries(REPETA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            {/* fără dată = se repetă mereu */}
            {f.repeat && <label>Până la (opțional)<DateSel optional value={f.repeat_until || ''} onChange={set('repeat_until')} /></label>}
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
            <input type="search" value={q} onChange={(e) => setQ(e.target.value)} onFocus={() => setListOpen(true)} placeholder="Caută o cântare de adăugat…" />
            {(listOpen || q || sel.length === 0) && (
              <div className="list card song-pick">
                {found.length ? found.map((s) => (
                  <button type="button" key={s.id} className="list-row" onClick={() => setSel([...sel, s.id])}>
                    <Plus size={16} /> <span className="grow">{s.title}</span>
                  </button>
                )) : <div className="list-row muted small">{songs.length ? 'Nicio cântare găsită.' : 'Biblioteca e goală. Adaugă cântări din „Cântări”.'}</div>}
              </div>
            )}
          </div>
          <div className="col-full form">
            <Err e={err} />
            <button className="btn primary">Salvează</button>
            {id && ev.repeat && <AsyncButton className="btn" onClick={sare}>Anulează doar data aceasta</AsyncButton>}
            {id && <AsyncButton className="btn danger-outline" onClick={del}><Trash2 size={16} /> <span>{ev.repeat ? 'Șterge toată seria' : 'Șterge evenimentul'}</span></AsyncButton>}
          </div>
        </form>
      </main>
    </>
  )
}
