import { DateTimeSel } from '../lib/datepick'
import { useEffect, useState } from 'react'
import { Trash2, Vote, Plus, X, Check, Lock, LockOpen } from 'lucide-react'
import { api } from '../api'
import { Formatted } from '../lib/format'
import { useSession, useLoad, Header, Loading, Err, Empty, dataOra, toast, confirmare, toLocalInput, fromLocalInput } from '../ui'

// Anunțul e doar un mesaj; poate dispărea după o dată. Ce se repetă (repetiții etc.) se pune în Program.
export const activ = (a) => !a.ends_at || new Date(a.ends_at) > Date.now()

// Formularul de anunț (dirijorii), folosit și pe prima pagină
// cu `ann` modifică un anunț existent (fără notificare nouă), cu onDelete îl poate și șterge
export function AnnouncementForm({ onSent, onCancel, ann }) {
  const { cid } = useSession()
  const [title, setTitle] = useState(ann?.title || '')
  const [body, setBody] = useState(ann?.body || '')
  const [busy, setBusy] = useState(false)
  const [poll, setPoll] = useState(false)
  const [q, setQ] = useState('')
  const [opts, setOpts] = useState(['', ''])
  const [multi, setMulti] = useState(false)
  const [ends, setEnds] = useState(ann?.ends_at ? toLocalInput(ann.ends_at) : '')
  async function send(e) {
    e.preventDefault()
    setBusy(true)
    try {
      const e2 = fromLocalInput(ends)
      if (ann) {
        await api.updateAnnouncement(ann.id, title.trim(), body.trim() || null, e2)
        toast('Anunț modificat')
      } else {
        const o = opts.map((x) => x.trim()).filter(Boolean)
        if (poll && o.length < 2) throw new Error('Votul are nevoie de cel puțin 2 opțiuni')
        await api.addAnnouncement(cid, title.trim(), body.trim() || null, poll ? { question: (q.trim() || title.trim()).slice(0, 200), options: o.map((x) => x.slice(0, 80)), multi } : null, e2)
        setTitle('')
        setBody('')
        setPoll(false)
        setQ('')
        setOpts(['', ''])
        setEnds('')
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
      <div className="row gap4">
        <label className="grow small">Dispare după (opțional)
          <DateTimeSel value={ends} onChange={(e) => setEnds(e.target.value)} />
        </label>
      </div>
      {!ann && (
        <div>
          <button type="button" className={'chip' + (poll ? ' on' : '')} aria-pressed={poll} onClick={() => setPoll(!poll)}>
            <Vote size={16} /> Adaugă vot
          </button>
        </div>
      )}
      {!ann && poll && (
        <div className="poll-form">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Întrebarea, ex. La ce oră facem repetiția?" maxLength={200} />
          {opts.map((o, i) => (
            <div key={i} className="row gap4">
              <input className="grow" value={o} onChange={(e) => setOpts(opts.map((x, j) => (j === i ? e.target.value : x)))} placeholder={'Opțiunea ' + (i + 1)} maxLength={80} />
              {opts.length > 2 && <button type="button" className="icon-btn" aria-label="Scoate opțiunea" onClick={() => setOpts(opts.filter((_, j) => j !== i))}><X size={16} /></button>}
            </div>
          ))}
          <div className="row">
            {opts.length < 6 ? <button type="button" className="btn sm" onClick={() => setOpts([...opts, ''])}><Plus size={14} /> Opțiune</button> : <span />}
            <label className="check"><input type="checkbox" checked={multi} onChange={(e) => setMulti(e.target.checked)} /> Se pot alege mai multe</label>
          </div>
        </div>
      )}
      <div className="row">
        {ann && <button type="button" className="icon-btn" aria-label="Șterge anunțul" onClick={async () => {
          if (!(await confirmare('Ștergi anunțul?', { da: 'Șterge', pericol: true }))) return
          await api.deleteAnnouncement(ann.id)
          onSent?.()
        }}><Trash2 size={18} /></button>}
        {onCancel && <button type="button" className="btn" onClick={onCancel}>Renunță</button>}
        <button className="btn primary grow" disabled={busy}>{busy ? '…' : ann ? 'Salvează' : 'Trimite'}</button>
      </div>
    </form>
  )
}

export function Announcements() {
  const { leader } = useSession()
  const { cid } = useSession()
  const r = useLoad(() => api.listAnnouncements(cid, 50).then((l) => l.filter(activ)), [cid], 60000)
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
            {a.body && <p className="pre"><Formatted text={a.body} /></p>}
            {a.poll && <Poll ann={a} reload={r.reload} />}
            <div className="muted small">{dataOra(a.created_at)}</div>
          </div>
        )) : <Empty>Niciun anunț.</Empty>}
      </main>
    </>
  )
}

// Votul dintr-un anunț: bare cu numărul de voturi, atingi o opțiune ca să votezi / să-ți retragi votul
export function Poll({ ann, reload }) {
  const { leader } = useSession()
  const [votes, setVotes] = useState(null)
  const [me, setMe] = useState(null)
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const load = () => api.pollResults(ann.id).then(setVotes, (e) => setVotes({ err: /poll_results/.test(e.message) ? 'Lipsește migrarea 023_vot.sql' : e.message }))
  useEffect(() => {
    load()
    api.myId().then(setMe).catch(() => {})
  }, [ann.id])
  const { question, options = [], multi } = ann.poll
  if (votes?.err) return <div className="muted small">{votes.err}</div>
  const list = votes || []
  const mine = list.filter((v) => v.user_id === me).map((v) => v.option)
  const people = new Set(list.map((v) => v.user_id)).size
  const max = Math.max(1, ...options.map((_, i) => list.filter((v) => v.option === i).length))
  async function pick(i) {
    if (ann.poll_closed || busy) return
    setBusy(true)
    try {
      await api.vote(ann.id, i, multi, mine)
      await load()
    } catch (e) {
      toast(e.message, 'error')
    }
    setBusy(false)
  }
  async function close() {
    try {
      await api.closePoll(ann.id, !ann.poll_closed)
      reload?.()
    } catch (e) {
      toast(e.message, 'error')
    }
  }
  return (
    <div className="poll">
      <b>{question}</b>
      <div className="muted small">{ann.poll_closed ? 'Vot închis' : multi ? 'Poți alege una sau mai multe' : 'Alege o opțiune'}</div>
      {options.map((o, i) => {
        const n = list.filter((v) => v.option === i).length
        const on = mine.includes(i)
        return (
          <button key={i} className={'poll-opt' + (on ? ' on' : '')} onClick={() => pick(i)} disabled={ann.poll_closed} aria-pressed={on}>
            <span className="poll-check">{on && <Check size={14} />}</span>
            <span className="grow">
              <span className="row"><span>{o}</span><b>{n}</b></span>
              <span className="poll-bar"><i style={{ width: (n / max) * 100 + '%' }} /></span>
              {show && n > 0 && <span className="muted small">{list.filter((v) => v.option === i).map((v) => v.name).join(', ')}</span>}
            </span>
          </button>
        )
      })}
      <div className="row">
        <button className="btn sm" onClick={() => setShow(!show)}>{show ? 'Ascunde voturile' : `Vezi voturile (${people})`}</button>
        {leader && <button className="btn sm" onClick={close}>{ann.poll_closed ? <><LockOpen size={14} /> Redeschide</> : <><Lock size={14} /> Închide votul</>}</button>}
      </div>
    </div>
  )
}
