import { useEffect, useState, lazy, Suspense } from 'react'
import { Plus, Pencil, FileText, Music, Search, Volume2, Trash2, Repeat, Minus, ScanLine, Check, X, MonitorPlay, ChevronDown, ChevronUp, Maximize2, ChevronLeft, ChevronRight, BookOpen, Headphones } from 'lucide-react'
import { api } from '../api'
import { useSession, useLoad, Header, Loading, Err, Empty, go, toast, confirmare, AsyncButton, VoiceTag, scurt, norm } from '../ui'
import { VOICES } from '../config'
import { play, notesFor, solfege } from '../lib/tone'

const Scanner = lazy(() => import('./scanner'))
const MidiPlayer = lazy(() => import('../lib/midiplayer'))

// application/ogg + extensii: Android deschide selectorul de fișiere (cu dosare), nu doar biblioteca audio, care ascunde notele WhatsApp
const AUDIO_ACCEPT = 'audio/*,application/ogg,.opus,.ogg,.oga,.m4a,.mp3,.aac,.wav,.amr,.3gp,.flac'
const AUDIO_VOICES = { ...VOICES, toate: 'Tot corul' }

// Momentul ultimei deschideri a fiecărei cântări, pentru fiecare utilizator (ținut pe dispozitiv)
const openedKey = (uid) => 'songOpened-' + uid
const opened = (uid) => { try { return JSON.parse(localStorage.getItem(openedKey(uid))) || {} } catch { return {} } }
const markOpened = (uid, id) => localStorage.setItem(openedKey(uid), JSON.stringify({ ...opened(uid), [id]: Date.now() }))

// Ordonarea listei, ținută minte pe dispozitiv
const SORTS = { recent: 'Ultima deschidere', az: 'Alfabetic A–Z', nou: 'Cele mai noi' }
// Etichete pentru gruparea cântărilor; o cântare poate avea mai multe
export const TAGS = ['Crăciun', 'Paște', 'Concert', 'Sabat', 'Nuntă', 'Botez', 'Cina Domnului', 'Laudă']

const abc = (a, b) => a.title.localeCompare(b.title, 'ro', { sensitivity: 'base' })

export function Songs() {
  const { cid, leader, me } = useSession()
  const [q, setQ] = useState('')
  const [sort, setSort] = useState(() => SORTS[localStorage.getItem('songSort')] ? localStorage.getItem('songSort') : 'recent')
  const pickSort = (v) => { setSort(v); localStorage.setItem('songSort', v) }
  const [tag, setTag] = useState('')
  const r = useLoad(() => api.listSongs(cid), [cid])
  useEffect(() => {
    const k = 'recClean-' + cid
    if (!leader || Date.now() - (+localStorage.getItem(k) || 0) < 864e5) return
    localStorage.setItem(k, Date.now())
    api.cleanOldRecordings(cid).catch(() => {})
  }, [cid, leader])
  const all = r.data || []
  const pending = all.filter((s) => s.approved === false)
  const seen = opened(me?.id)
  const tagsUsed = [...TAGS, ...[...new Set(all.flatMap((s) => s.tags || []))].filter((t) => !TAGS.includes(t)).sort()]
    .filter((t) => all.some((s) => s.approved !== false && s.tags?.includes(t)))
  const list = all.filter((s) => s.approved !== false).filter((s) => !tag || s.tags?.includes(tag)).filter((s) => norm(`${s.title} ${s.number} ${s.author} ${s.tags?.join(' ')}`).includes(norm(q)))
    .sort(sort === 'az' ? abc
      : sort === 'nou' ? (a, b) => (b.created_at || '').localeCompare(a.created_at || '') || abc(a, b)
      : (a, b) => (seen[b.id] || 0) - (seen[a.id] || 0) || abc(a, b)) // ultimele deschise sus, restul alfabetic
  return (
    <>
      <Header title="Cântări">
        {leader && <a className="btn sm primary" href="#/cantare-noua"><Plus size={18} /> Adaugă</a>}
      </Header>
      <main>
        <div className="search">
          <Search size={18} aria-hidden="true" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Caută după titlu, număr, autor…" aria-label="Caută" />
          <select className="sort" value={sort} onChange={(e) => pickSort(e.target.value)} aria-label="Ordonează">
            {Object.entries(SORTS).map(([k, t]) => <option key={k} value={k}>{t}</option>)}
          </select>
        </div>
        {tagsUsed.length > 0 && (
          <div className="tags tag-filter">
            {tagsUsed.map((t) => <button key={t} type="button" className={'chip' + (t === tag ? ' on' : '')} aria-pressed={t === tag} onClick={() => setTag(t === tag ? '' : t)}>{t}</button>)}
          </div>
        )}
        <Err e={r.error} />
        {pending.length > 0 && (
          <>
            <h2>{leader ? `De aprobat (${pending.length})` : 'Propunerile mele'}</h2>
            <div className="list card">
              {pending.map((s) => (
                <a key={s.id} href={'#/cantare/' + s.id} className="list-row">
                  <span className="grow"><span className="title">{s.title}</span></span>
                  <span className="badge">{leader ? 'De aprobat' : 'În așteptare'}</span>
                </a>
              ))}
            </div>
            <h2>Toate</h2>
          </>
        )}
        {r.loading && !r.data ? <Loading /> : list.length ? (
          <div className="list card">
            {list.map((s) => (
              <a key={s.id} href={'#/cantare/' + s.id} className="list-row">
                {s.number && <span className="num">{s.number}</span>}
                <span className="grow">
                  <span className="title">{s.title}</span>
                  {s.author && <span className="muted small"> · {s.author}</span>}
                </span>
                {s.pdf_path && <FileText size={16} className="muted" aria-label="are partitură" />}
                {s.song_audio?.length > 0 && <Volume2 size={16} className="muted" aria-label="are audio" />}
              </a>
            ))}
          </div>
        ) : (
          <Empty>{q || tag ? 'Nicio cântare găsită.' : leader ? 'Biblioteca e goală. Adaugă prima cântare cu „Adaugă”.' : 'Biblioteca e goală.'}</Empty>
        )}
      </main>
    </>
  )
}

// Diapazon: apeși pe voce și auzi nota de start
export function StartTones({ notes, myVoice }) {
  const has = Object.keys(VOICES).filter((v) => notes?.[v])
  if (!has.length) return null
  return (
    <div className="tones">
      {has.map((v) => (
        <button key={v} className={'tone v' + v + (v === myVoice ? ' mine' : '')} onClick={() => play(notes[v])}>
          <b>{v}</b>
          <span>{solfege(notes[v])}</span>
        </button>
      ))}
      {has.length > 1 && (
        <button className="tone all" onClick={() => play(has.map((v) => notes[v]), 2.5)}>
          <b>Acord</b>
          <span>toate</span>
        </button>
      )}
    </div>
  )
}

let lastPlay = 0
function played(label) {
  if (Date.now() - lastPlay < 60e3) return
  lastPlay = Date.now()
  const id = location.hash.split('/')[2]
  api.logActivity(localStorage.getItem('choir'), 'audio', /^[0-9a-f-]{36}$/.test(id || '') ? id : null, label)
}

function Player({ path, label, mine }) {
  const [url, setUrl] = useState(null)
  const [rate, setRate] = useState(1)
  const [loop, setLoop] = useState(false)
  const [el, setEl] = useState(null)
  useEffect(() => {
    api.fileUrl(path).then(setUrl, () => {})
  }, [path])
  useEffect(() => {
    if (el) {
      el.playbackRate = rate
      el.preservesPitch = true
    }
  }, [el, rate, url])
  return (
    <div className={'player' + (mine ? ' mine' : '')}>
      <div className="row">
        <b>{label}{mine ? ' (vocea ta)' : ''}</b>
        <div className="row gap4">
          <button className="chip" onClick={() => setRate(rate === 1 ? 0.75 : rate === 0.75 ? 0.5 : 1)} title="Viteza">{rate === 1 ? '1×' : rate + '×'}</button>
          <button className={'chip' + (loop ? ' on' : '')} onClick={() => setLoop(!loop)} aria-pressed={loop} title="Repetă"><Repeat size={14} /></button>
        </div>
      </div>
      {url ? <audio ref={setEl} src={url} onPlay={() => played(label)} controls loop={loop} preload="none" /> : <div className="muted small">…</div>}
    </div>
  )
}

// MIDI: dirijorul urcă un .mid, toți îl ascultă în browser (tempo, piste separate)
export function MidiSection({ song, row, reload, edit, onPlaying, voicesOpen, onVoices }) {
  const { cid, choir } = useSession()
  const [busy, setBusy] = useState(false)
  async function upload(file) {
    if (!file) return
    if (!/\.(mid|midi)$/i.test(file.name)) return toast('Alege un fișier .mid', 'error')
    if (file.size > 5 * 1024 * 1024) return toast(`„${file.name}” are peste 5 MB`, 'error')
    setBusy(true)
    try {
      await api.setAudio(song.id, 'midi', await api.upload(cid, song.id, file))
      await api.removeFile(row?.path)
      toast('MIDI salvat')
      reload()
    } catch (e) {
      toast(/voice_check/.test(e.message) ? 'Lipsește migrarea 019_midi.sql în Supabase' : e.message, 'error')
    }
    setBusy(false)
  }
  async function del() {
    if (!(await confirmare('Ștergi fișierul MIDI?', { da: 'Șterge', pericol: true }))) return
    await api.deleteAudio(row.id)
    await api.removeFile(row.path)
    reload()
  }
  return (
    <div className="audio-section">
      {row ? (
        <Suspense fallback={<div className="player muted small">Se încarcă MIDI…</div>}>
          <MidiPlayer key={row.path} path={row.path} myVoice={choir.voice} onPlay={() => played('MIDI')} onPlaying={onPlaying} voicesOpen={voicesOpen} onVoices={onVoices} />
        </Suspense>
      ) : <div className="player empty-slot"><b><Music size={16} /> MIDI</b> <span className="muted small">fără fișier</span></div>}
      {edit && (
        <div className="row gap4 audio-actions">
          <label className="btn sm">
            {busy ? 'Se încarcă…' : row ? 'Înlocuiește' : <><Plus size={14} /> Urcă MIDI</>}
            <input type="file" accept=".mid,.midi,audio/midi,audio/x-midi" hidden disabled={busy} onChange={(e) => { upload(e.target.files[0]); e.target.value = '' }} />
          </label>
          {row && <button className="icon-btn" onClick={del} aria-label="Șterge MIDI"><Trash2 size={16} /></button>}
        </div>
      )}
    </div>
  )
}

// Audio pe voci: toți ascultă; dirijorii urcă / înlocuiesc / șterg direct aici, pe fiecare voce
export function AudioSection({ song, reload, edit }) {
  const { cid, choir, leader } = useSession()
  const [busy, setBusy] = useState('')
  // coristul aude doar vocea lui (și înregistrarea cu toate vocile); dirijorii le văd pe toate
  const order = leader ? ['toate', choir.voice, ...Object.keys(VOICES).filter((v) => v !== choir.voice)] : ['toate', choir.voice]
  const voices = [...new Set(order)].filter((v) => AUDIO_VOICES[v])
  const have = (v) => song.song_audio?.find((a) => a.voice === v)
  const shown = edit ? voices : voices.filter(have)
  if (!shown.length) return null
  async function upload(v, file) {
    if (!file) return
    if (file.size > 25 * 1024 * 1024) return toast(`„${file.name}” are peste 25 MB`, 'error')
    setBusy(v)
    try {
      const old = have(v)?.path
      await api.setAudio(song.id, v, await api.upload(cid, song.id, file))
      await api.removeFile(old)
      toast('Audio salvat: ' + AUDIO_VOICES[v])
      reload()
    } catch (e) {
      toast(e.message, 'error')
    }
    setBusy('')
  }
  async function del(a) {
    if (!(await confirmare(`Ștergi audio pentru ${AUDIO_VOICES[a.voice]}?`, { da: 'Șterge', pericol: true }))) return
    await api.deleteAudio(a.id)
    await api.removeFile(a.path)
    reload()
  }
  return (
    <div className="audio-section">
      {shown.map((v) => {
        const a = have(v)
        return (
          <div key={v} className="audio-slot">
            {a ? <Player key={a.path} path={a.path} label={AUDIO_VOICES[v]} mine={v === choir.voice} /> : (
              <div className="player empty-slot"><b>{v !== 'toate' && <VoiceTag v={v} />} {AUDIO_VOICES[v]}</b> <span className="muted small">fără audio</span></div>
            )}
            {edit && (
              <div className="row gap4 audio-actions">
                <label className="btn sm">
                  {busy === v ? 'Se încarcă…' : a ? 'Înlocuiește' : <><Plus size={14} /> Urcă audio</>}
                  <input type="file" accept={AUDIO_ACCEPT} hidden disabled={!!busy} onChange={(e) => { upload(v, e.target.files[0]); e.target.value = '' }} />
                </label>
                {a && <button className="icon-btn" onClick={() => del(a)} aria-label={'Șterge audio ' + AUDIO_VOICES[v]}><Trash2 size={16} /></button>}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

// Link YouTube: video încorporat (youtube-nocookie). Cine poate edita cântarea pune / schimbă / scoate linkul.
export function ytId(url) {
  const m = (url || '').match(/(?:youtu\.be\/|[?&]v=|\/(?:embed|shorts|live|v)\/)([\w-]{11})/)
  return m ? m[1] : null
}

export function YouTubeSection({ song, reload, edit }) {
  const [editing, setEditing] = useState(false)
  const [url, setUrl] = useState(song.youtube_url || '')
  const [err, setErr] = useState('')
  const vid = ytId(song.youtube_url)
  async function save(v) {
    setErr('')
    if (v && !ytId(v)) return setErr('Nu pare un link YouTube valid.')
    try {
      await api.saveSong({ id: song.id, youtube_url: v || null })
      toast(v ? 'Link YouTube salvat' : 'Link YouTube scos')
      setEditing(false)
      reload?.()
    } catch (e) {
      setErr(/youtube_url/.test(e.message || '') ? 'Lipsește migrarea 009_youtube.sql în Supabase.' : e.message || String(e))
    }
  }
  if (!vid && !edit) return null
  return (
    <div className="yt">
      {vid && !editing && (
        <div className="yt-frame">
          <iframe src={`https://www.youtube-nocookie.com/embed/${vid}?rel=0`} title={'YouTube: ' + song.title} allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen loading="lazy" />
        </div>
      )}
      {edit && (editing ? (
        <div className="form" style={{ marginTop: 8 }}>
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Lipește linkul YouTube" inputMode="url" autoFocus />
          <Err e={err} />
          <div className="row">
            <button className="btn" onClick={() => { setEditing(false); setUrl(song.youtube_url || ''); setErr('') }}>Renunță</button>
            {song.youtube_url && <AsyncButton className="btn danger-outline" onClick={() => save('')}><Trash2 size={16} /> Scoate</AsyncButton>}
            <AsyncButton className="btn primary grow" onClick={() => save(url.trim())}><Check size={16} /> Salvează</AsyncButton>
          </div>
        </div>
      ) : (
        <button className="btn sm block" style={{ marginTop: vid ? 8 : 0 }} onClick={() => setEditing(true)}>
          <MonitorPlay size={16} /> {vid ? 'Schimbă linkul YouTube' : 'Adaugă link YouTube'}
        </button>
      ))}
    </div>
  )
}

// Meniu: o singură secțiune deschisă; audio/MIDI rămân montate (nu se oprește sunetul la închidere)
function Sec({ k, icon: I, label, note, keep, children, sec, setSec }) {
  const open = sec === k
  return (
    <>
      <button className="list-row" onClick={() => setSec(sec === k ? null : k)} aria-expanded={open}>
        <I size={18} className="menu-ic" /><span className="grow">{label}</span>
        {note && <span className="muted small">{note}</span>}
        {open ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
      </button>
      {(open || keep) && <div className="menu-body" style={open ? undefined : { display: 'none' }}>{children}</div>}
    </>
  )
}

export function SongDetail({ id, editing = false }) {
  const { cid, leader, choir, me } = useSession()
  const [ed, setEd] = useState(editing)
  const [sec, setSec] = useState(null) // o singură secțiune deschisă
  const [size, setSize] = useState(() => +localStorage.getItem('lyricsSize') || 18)
  const [sing, setSing] = useState(false)
  const [lyr, setLyr] = useState(null) // versuri în editare
  const [midiVoices, setMidiVoices] = useState(false)
  const [f, setF] = useState(null) // titlu, etichete, detalii, ton, versuri în editare (se salvează la Gata)
  const [scan, setScan] = useState(false)
  const [pdfBusy, setPdfBusy] = useState(false)
  const m = { sec, setSec, ed }
  const r = useLoad(() => Promise.all([api.getSong(id), api.songHistory(id)]), [id])
  const s0 = r.data?.[0]
  useEffect(() => localStorage.setItem('lyricsSize', size), [size])
  useEffect(() => {
    if (ed && s0 && !f) setF({ title: s0.title || '', number: s0.number || '', author: s0.author || '', song_key: s0.song_key || '', lyrics: s0.lyrics || '', tags: s0.tags || [], start_notes: s0.start_notes || {} })
    if (!ed && f) setF(null)
  }, [ed, s0])
  useEffect(() => { if (!editing && me?.id) markOpened(me.id, id) }, [id, me?.id])
  if (r.loading && !r.data) return <><Header title="Cântare" back="/cantari" /><Loading /></>
  const [s, hist] = r.data || []
  if (!s) return <><Header title="Cântare" back="/cantari" /><main><Err e={r.error || 'Cântarea nu mai există.'} /></main></>
  const order = ['toate', choir.voice, ...Object.keys(VOICES).filter((v) => v !== choir.voice)]
  const midiRow = s.song_audio.find((a) => a.voice === 'midi')
  const audio = s.song_audio.filter((a) => a.voice !== 'midi').sort((a, b) => order.indexOf(a.voice) - order.indexOf(b.voice))
  const proposal = s.approved === false
  const canEdit = leader
  async function saveLyrics() {
    await api.saveSong({ id, lyrics: lyr.trim() || null })
    setLyr(null)
    toast('Versuri salvate')
    r.reload()
  }
  async function finish() {
    if (!f) return setEd(false)
    if (!f.title.trim()) return toast('Titlul nu poate fi gol')
    const row = {
      title: f.title.trim(), number: f.number.trim() || null, author: f.author.trim() || null, song_key: f.song_key.trim() || null,
      lyrics: f.lyrics.trim() || null, tags: f.tags, start_notes: Object.fromEntries(Object.entries(f.start_notes).filter(([, n]) => n)),
    }
    const changed = Object.entries(row).some(([k, v]) => JSON.stringify(v) !== JSON.stringify(k === 'start_notes' || k === 'tags' ? (s[k] || (k === 'tags' ? [] : {})) : (s[k] ?? null)))
    if (changed) {
      await api.saveSong({ id, ...row })
      toast('Salvat')
    }
    setEd(false)
    r.reload()
  }
  async function uploadPdf(file) {
    if (!file) return
    if (file.size > 25 * 1024 * 1024) return toast(`„${file.name}” are peste 25 MB`)
    setPdfBusy(true)
    try {
      const path = await api.upload(cid, id, file)
      await api.saveSong({ id, pdf_path: path })
      await api.removeFile(s.pdf_path)
      toast('Partitura încărcată')
      r.reload()
    } catch (e) { toast(e.message) }
    setPdfBusy(false)
  }
  async function approve() {
    await api.saveSong({ id, approved: true })
    toast('Aprobată: acum o văd toți')
    r.reload()
  }
  async function reject() {
    if (!(await confirmare(`Respingi „${s.title}”? Se șterge propunerea cu partitura.`, { da: 'Respinge', pericol: true }))) return
    await api.removeFile(s.pdf_path)
    await api.deleteSong(id)
    go('/cantari')
  }
  async function delSong() {
    if (!(await confirmare(`Ștergi „${s.title}” din repertoriu? Se șterg și partitura, audio și MIDI.`, { da: 'Șterge', pericol: true }))) return
    await Promise.all([api.removeFile(s.pdf_path), ...(s.song_audio || []).map((a) => api.removeFile(a.path))])
    await api.deleteSong(id)
    toast('Cântare ștearsă')
    go('/cantari')
  }

  return (
    <>
      <Header title={s.title} back="/cantari">
        {canEdit && (
          ed ? <AsyncButton className="btn sm primary" onClick={finish}><Check size={16} /> Gata</AsyncButton>
            : <button className="btn sm" onClick={() => setEd(true)}><Pencil size={16} /> Editează</button>
        )}
      </Header>
      <main>
        <div>
          {proposal && (
            <div className="card warn">
              {leader ? (
                <>
                  <b>Propusă de un corist.</b> Verifică titlul și partitura, apoi aprob-o ca s-o vadă tot corul.
                  <div className="row" style={{ marginTop: 10 }}>
                    <AsyncButton className="btn danger-outline" onClick={reject}><X size={16} /> Respinge</AsyncButton>
                    <AsyncButton className="btn primary grow" onClick={approve}><Check size={16} /> Aprobă</AsyncButton>
                  </div>
                </>
              ) : <><b>În așteptare.</b> Un dirijor trebuie s-o aprobe ca s-o vadă tot corul. Până atunci o poți modifica sau șterge.</>}
            </div>
          )}
          {ed && f ? (
            <div className="card form">
              <label>Titlu<input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
              <div className="label">Etichete</div>
              <div className="tags">
                {[...TAGS, ...f.tags.filter((t) => !TAGS.includes(t))].map((t) => {
                  const on = f.tags.includes(t)
                  return <button key={t} type="button" className={'chip' + (on ? ' on' : '')} aria-pressed={on}
                    onClick={() => setF({ ...f, tags: on ? f.tags.filter((x) => x !== t) : [...f.tags, t] })}>{t}</button>
                })}
              </div>
              <div className="row2">
                <label>Nr. imnar<input value={f.number} onChange={(e) => setF({ ...f, number: e.target.value })} placeholder="ex. 145" /></label>
                <label>Tonalitate<input value={f.song_key} onChange={(e) => setF({ ...f, song_key: e.target.value })} placeholder="ex. Sol major" /></label>
              </div>
              <label>Autor / compozitor<input value={f.author} onChange={(e) => setF({ ...f, author: e.target.value })} /></label>
              <div className="label">Partitura (PDF)</div>
              <span className="muted small">{pdfBusy ? 'Se încarcă partitura…' : s.pdf_path ? 'Are partitură. Scanează sau alege alt fișier ca s-o înlocuiești.' : 'Fără partitură.'}</span>
              <div className="pdf-pick">
                <button type="button" className="btn gold" disabled={pdfBusy} onClick={() => setScan(true)}><ScanLine size={18} /> Scanează cu camera</button>
                <input type="file" accept="application/pdf,.pdf" aria-label="Alege PDF" disabled={pdfBusy} onChange={(e) => uploadPdf(e.target.files[0])} />
              </div>
              {scan && (
                <Suspense fallback={null}>
                  <Scanner onClose={() => setScan(false)} onDone={(file) => { setScan(false); uploadPdf(file) }} />
                </Suspense>
              )}
              {s.pdf_path && <a className="btn block" href={'#/partitura/' + id}><FileText size={16} /> Vezi partitura</a>}
              <AsyncButton className="btn block danger-outline" onClick={delSong}><Trash2 size={16} /> Șterge cântarea din repertoriu</AsyncButton>
            </div>
          ) : <div className="card">
            <div className="muted small">
              {[s.number && 'Nr. ' + s.number, s.author, s.song_key].filter(Boolean).join(' · ') || 'Fără detalii'}
            </div>
            {s.tags?.length > 0 && <div className="tags">{s.tags.map((t) => <span key={t} className="chip">{t}</span>)}</div>}
            <div className="row" style={{ marginTop: 10 }}>
              {s.pdf_path && <a className="btn primary grow" href={'#/partitura/' + id}><FileText size={18} /> Partitura</a>}
              {s.lyrics && <button className="btn primary grow" onClick={() => setSing(true)}><Maximize2 size={18} /> Cântă</button>}
            </div>
            {!s.pdf_path && canEdit && <button className="btn block" onClick={() => { setEd(true); setScan(true) }}><ScanLine size={18} /> Scanează partitura</button>}
          </div>}
          {sing && <Sing song={s} reload={r.reload} onClose={() => setSing(false)} />}
          <div className="card list menu">
            {ed && f ? (
              <Sec {...m} k="ton" icon={Music} label="Ton de start">
                <div className="notes-grid">
                  {Object.keys(VOICES).map((v) => (
                    <NotePick key={v} v={v} value={f.start_notes[v]} onChange={(n) => setF({ ...f, start_notes: { ...f.start_notes, [v]: n } })} />
                  ))}
                </div>
              </Sec>
            ) : Object.keys(s.start_notes || {}).length > 0 && (
              <Sec {...m} k="ton" icon={Music} label="Ton de start">
                <StartTones notes={s.start_notes} myVoice={choir.voice} />
              </Sec>
            )}
            {ed && f ? (
              <Sec {...m} k="lyr" icon={BookOpen} label="Versuri">
                <textarea rows={16} value={f.lyrics} onChange={(e) => setF({ ...f, lyrics: e.target.value })} placeholder={'1. Prima strofă…\n\nRefren: …\n\n2. A doua strofă…'} />
              </Sec>
            ) : (s.lyrics || canEdit) && (
              <Sec {...m} k="lyr" icon={BookOpen} label="Versuri" note={!s.lyrics && 'adaugă'}>
                {lyr !== null ? (
                  <>
                    <textarea rows={16} value={lyr} onChange={(e) => setLyr(e.target.value)} placeholder={'1. Prima strofă…\n\nRefren: …\n\n2. A doua strofă…'} autoFocus />
                    <div className="row" style={{ marginTop: 10 }}>
                      <button className="btn" onClick={() => setLyr(null)}><X size={16} /> Anulează</button>
                      <AsyncButton className="btn primary grow" onClick={saveLyrics}><Check size={16} /> Salvează</AsyncButton>
                    </div>
                  </>
                ) : s.lyrics ? (
                  <>
                    <div className="row gap4" style={{ justifyContent: 'flex-end' }}>
                      {canEdit && <button className="chip" onClick={() => setLyr(s.lyrics)} aria-label="Editează versurile"><Pencil size={14} /></button>}
                      <button className="chip" onClick={() => setSize(Math.max(14, size - 2))} aria-label="Litere mai mici"><Minus size={14} /></button>
                      <button className="chip" onClick={() => setSize(Math.min(40, size + 2))} aria-label="Litere mai mari"><Plus size={14} /></button>
                    </div>
                    <div className="lyrics" style={{ fontSize: size, marginTop: 8 }}>{s.lyrics}</div>
                  </>
                ) : (
                  <button className="btn block" onClick={() => setLyr('')}><Plus size={16} /> Adaugă versuri</button>
                )}
              </Sec>
            )}
            {((leader && ed) || audio.some((a) => a.voice === 'toate' || a.voice === choir.voice) || (leader && audio.length > 0)) && (
              <Sec {...m} k="audio" icon={Volume2} label="Audio" keep>
                <AudioSection song={s} reload={r.reload} edit={leader && ed} />
              </Sec>
            )}
            {((leader && ed) || midiRow) && (
              <Sec {...m} k="midi" icon={Music} label="MIDI" keep>
                <MidiSection song={s} row={midiRow} reload={r.reload} edit={leader && ed} voicesOpen={midiVoices} onVoices={() => setMidiVoices(!midiVoices)} />
              </Sec>
            )}
            {((canEdit && ed) || ytId(s.youtube_url)) && (
              <Sec {...m} k="yt" icon={MonitorPlay} label="Video YouTube">
                <YouTubeSection song={s} reload={r.reload} edit={canEdit && ed} />
              </Sec>
            )}
            {hist.length > 0 && (
              <Sec {...m} k="hist" icon={Repeat} label="Programată la">
                {hist.slice(0, 6).map((e) => (
                  <a key={e.id} href={'#/eveniment/' + e.id} className="list-row"><span className="grow">{e.title}</span><span className="muted small">{scurt(e.starts_at)}</span></a>
                ))}
              </Sec>
            )}
          </div>
          {!s.lyrics && !s.pdf_path && !canEdit && <Empty>Încă nu are versuri sau partitură.</Empty>}
        </div>
      </main>
    </>
  )
}

// Versurile împărțite pe strofe (blocuri separate de un rând gol)
function strofe(text) {
  return text.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean).map((b) => {
    const lines = b.split('\n')
    const m = lines[0].match(/^\s*(refren|ref\.?|r\.|cor)\s*[:.]?\s*(.*)$/i)
    if (m) return { label: 'Refren', ref: true, text: [m[2], ...lines.slice(1)].filter((l) => l.trim()).join('\n') }
    const k = lines[0].match(/^\s*(?:strofa\s*)?(\d+)\s*[.:)]\s*(.*)$/i)
    if (k) return { label: '', text: [k[2], ...lines.slice(1)].filter((l) => l.trim()).join('\n') }
    return { label: '', text: b }
  })
}

function Sing({ song, reload, onClose }) {
  const { leader, choir } = useSession()
  const title = song.title
  const parts = strofe(song.lyrics)
  const midi = song.song_audio?.find((a) => a.voice === 'midi')
  const hasAudio = song.song_audio?.some((a) => leader || a.voice === 'toate' || a.voice === 'midi' || a.voice === choir.voice)
  const [i, setI] = useState(0)
  const [ui, setUi] = useState(true) // bara de sus/jos; atingerea pe mijloc o ascunde
  const [audio, setAudio] = useState(false)
  const [audioSeen, setAudioSeen] = useState(false)
  const [midiOn, setMidiOn] = useState(false)
  const [size, setSize] = useState(() => +localStorage.getItem('singSize') || 28)
  useEffect(() => localStorage.setItem('singSize', size), [size])
  const mergi = (d) => setI((x) => Math.max(0, Math.min(parts.length - 1, x + d)))
  useEffect(() => {
    let lock
    const get = () => navigator.wakeLock?.request('screen').then((l) => (lock = l), () => {})
    get()
    const vis = () => document.visibilityState === 'visible' && get()
    const key = (e) => { if (e.key === 'ArrowRight' || e.key === ' ') mergi(1); else if (e.key === 'ArrowLeft') mergi(-1); else if (e.key === 'Escape') onClose() }
    document.addEventListener('visibilitychange', vis)
    addEventListener('keydown', key)
    document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('visibilitychange', vis); removeEventListener('keydown', key); lock?.release(); document.body.style.overflow = '' }
  }, [])
  let x0, y0
  const p = parts[i]
  return (
    <div className="sing" onTouchStart={(e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY }}
      onTouchEnd={(e) => { const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; if (Math.abs(dx) > 50 && Math.abs(dx) > 1.5 * Math.abs(dy)) mergi(dx < 0 ? 1 : -1) }}>
      {ui && <div className="sing-top">
        <button className="sing-chip" onClick={onClose} aria-label="Închide"><X size={18} /></button>
        <span className="sing-title">{title}</span>
        <span className="row gap4">
          {hasAudio && <button className={'sing-chip' + (audio || midiOn ? ' gold' : '')} onClick={() => { setAudio(!audio); setAudioSeen(true) }} aria-label="Audio și MIDI"><Headphones size={16} /></button>}
          <button className="sing-chip" onClick={() => setSize(Math.max(18, size - 3))} aria-label="Litere mai mici"><Minus size={16} /></button>
          <button className="sing-chip" onClick={() => setSize(Math.min(56, size + 3))} aria-label="Litere mai mari"><Plus size={16} /></button>
        </span>
      </div>}
      {audioSeen && (
        <div className="score-audio" style={audio ? undefined : { display: 'none' }} onClick={(e) => e.stopPropagation()}>
          <AudioSection song={song} reload={reload} />
          {midi && <MidiSection song={song} row={midi} reload={reload} onPlaying={setMidiOn} />}
        </div>
      )}
      <div className="sing-body" onClick={(e) => {
        if (audio) return setAudio(false) // panoul se retrage, MIDI-ul cântă mai departe
        const x = e.clientX / innerWidth
        if (x > 0.66) mergi(1)
        else if (x < 0.33) mergi(-1)
        else setUi(!ui)
      }}>
        {p.label && <div className="sing-label">{p.label}</div>}
        <div className={'sing-text' + (p.ref ? ' ref' : '')} style={{ fontSize: size }}>{p.text}</div>
        {parts.length > 1 && <div className="sing-dots">{parts.map((_, k) => <span key={k} className={k === i ? 'on' : ''} />)}</div>}
      </div>
      {ui && <div className="sing-bot">
        <button className="sing-chip" disabled={i === 0} onClick={() => mergi(-1)}><ChevronLeft size={18} /> Înapoi</button>
        <button className="sing-chip gold" disabled={i === parts.length - 1} onClick={() => mergi(1)}>Următoarea <ChevronRight size={18} /></button>
      </div>}
    </div>
  )
}

export function SongForm({ id }) {
  const { leader } = useSession()
  const r = useLoad(() => (id ? api.getSong(id) : null), [id])
  if (!leader) return <><Header title="Cântare" back /><main><Empty>Doar dirijorii adaugă și modifică cântări.</Empty></main></>
  if (r.loading) return <><Header title={id ? 'Editează' : 'Cântare nouă'} back /><Loading /></>
  return <SongFormInner id={id} song={r.data} reload={r.reload} />
}

function NotePick({ v, value, onChange }) {
  return (
    <label className="note-pick">
      <span><VoiceTag v={v} /> {VOICES[v]}</span>
      <div className="row gap4">
        <select value={value || ''} onChange={(e) => onChange(e.target.value)}>
          <option value="">—</option>
          {notesFor(v).map((n) => <option key={n} value={n}>{solfege(n)} ({n})</option>)}
        </select>
        <button type="button" className="icon-btn" disabled={!value} onClick={() => play(value)} aria-label="Ascultă"><Volume2 size={16} /></button>
      </div>
    </label>
  )
}

function SongFormInner({ id, song, reload }) {
  const { cid, leader } = useSession()
  const [f, setF] = useState(() => song ? { ...song, tags: song.tags || [] } : { title: '', number: '', author: '', song_key: '', lyrics: '', tags: [], start_notes: {} })
  const [pdf, setPdf] = useState(null)
  const [scan, setScan] = useState(() => location.hash.includes('scan=1'))
  const [audio, setAudio] = useState({})
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState('')
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const pickPdf = (file) => setPdf(file)
  const MAX = 25 * 1024 * 1024

  async function save(e) {
    e.preventDefault()
    setErr('')
    try {
      for (const file of [pdf, ...Object.values(audio)].filter(Boolean)) if (file.size > MAX) throw new Error(`„${file.name}” are peste 25 MB`)
      setBusy('Se salvează…')
      const notes = Object.fromEntries(Object.entries(f.start_notes || {}).filter(([, n]) => n))
      const row = {
        id, choir_id: cid, title: f.title.trim(), number: f.number?.trim() || null, author: f.author?.trim() || null,
        song_key: f.song_key?.trim() || null, lyrics: f.lyrics?.trim() || null, start_notes: notes,
        tags: f.tags || [], pdf_path: song?.pdf_path || null,
        ...(leader ? {} : { approved: false }), // coristul doar propune; aprobă un dirijor
      }
      let saved = await api.saveSong(row)
      if (pdf) {
        setBusy('Se încarcă partitura…')
        const path = await api.upload(cid, saved.id, pdf)
        saved = await api.saveSong({ id: saved.id, pdf_path: path })
        await api.removeFile(song?.pdf_path)
      }
      for (const [v, file] of Object.entries(audio)) {
        setBusy(`Se încarcă audio ${AUDIO_VOICES[v]}…`)
        const old = song?.song_audio?.find((a) => a.voice === v)?.path
        await api.setAudio(saved.id, v, await api.upload(cid, saved.id, file))
        await api.removeFile(old)
      }
      toast(leader ? 'Salvat' : 'Trimis dirijorilor spre aprobare')
      go('/cantare/' + saved.id)
    } catch (e) {
      setErr(e.message)
    }
    setBusy('')
  }
  async function delAudio(a) {
    if (!(await confirmare(`Ștergi audio pentru ${AUDIO_VOICES[a.voice]}?`, { da: 'Șterge', pericol: true }))) return
    await api.deleteAudio(a.id)
    await api.removeFile(a.path)
    reload()
  }
  async function del() {
    if (!(await confirmare('Ștergi cântarea cu partitura și audio?', { da: 'Șterge', pericol: true }))) return
    await Promise.all([api.removeFile(song.pdf_path), ...song.song_audio.map((a) => api.removeFile(a.path))])
    await api.deleteSong(id)
    go('/cantari')
  }

  return (
    <>
      <Header title={id ? 'Editează' : leader ? 'Cântare nouă' : 'Propune o cântare'} back />
      <main>
        {!leader && !id && <p className="card info small">Cântarea ta ajunge întâi la dirijori. După ce o aprobă, o vede tot corul.</p>}
        <form className="form" onSubmit={save}>
          <div className="col form">
            <div className="label">Partitura (PDF)</div>
            {pdf ? <span className="ok small">✓ {pdf.name} ({Math.round(pdf.size / 1024)} KB) — se încarcă când apeși Salvează</span>
              : song?.pdf_path && <span className="muted small">Are deja partitură. Scanează sau alege alt fișier ca s-o înlocuiești.</span>}
            <div className="pdf-pick">
              <button type="button" className="btn gold" onClick={() => setScan(true)}><ScanLine size={18} /> Scanează cu camera</button>
              <input type="file" accept="application/pdf,.pdf" aria-label="Alege PDF" onChange={(e) => pickPdf(e.target.files[0] || null)} />
            </div>
            {scan && (
              <Suspense fallback={null}>
                <Scanner
                  onClose={() => setScan(false)}
                  onDone={(file, n) => {
                    pickPdf(file)
                    setScan(false)
                    toast(`Partitura scanată: ${n} ${n === 1 ? 'pagină' : 'pagini'}. Apasă Salvează.`)
                  }}
                />
              </Suspense>
            )}
            <label>Titlu<input value={f.title} onChange={set('title')} required /></label>
            <div className="label">Etichete</div>
            <div className="tags">
              {[...TAGS, ...(f.tags || []).filter((t) => !TAGS.includes(t))].map((t) => {
                const on = f.tags?.includes(t)
                return <button key={t} type="button" className={'chip' + (on ? ' on' : '')} aria-pressed={on}
                  onClick={() => setF({ ...f, tags: on ? f.tags.filter((x) => x !== t) : [...(f.tags || []), t] })}>{t}</button>
              })}
            </div>
            {leader && (
              <label>Înregistrare cor (audio)
                <input type="file" accept={AUDIO_ACCEPT} onChange={(e) => setAudio(e.target.files[0] ? { ...audio, toate: e.target.files[0] } : {})} />
                {audio.toate ? <span className="ok small">✓ {audio.toate.name} — se încarcă când apeși Salvează</span>
                  : song?.song_audio?.some((a) => a.voice === 'toate') && <span className="muted small">Are deja înregistrare. Alege alt fișier ca s-o înlocuiești.</span>}
              </label>
            )}
            {id && <details className="more">
              <summary>Detalii opționale: nr. imnar, tonalitate, autor, ton de start, versuri</summary>
              <div className="form">
            <div className="row2">
              <label>Nr. imnar<input value={f.number || ''} onChange={set('number')} placeholder="ex. 145" /></label>
              <label>Tonalitate<input value={f.song_key || ''} onChange={set('song_key')} placeholder="ex. Sol major" /></label>
            </div>
            <label>Autor / compozitor<input value={f.author || ''} onChange={set('author')} /></label>
            <div className="label">Ton de start pe voci</div>
            <div className="card notes-grid">
              {Object.keys(VOICES).map((v) => (
                <NotePick key={v} v={v} value={f.start_notes?.[v]} onChange={(n) => setF({ ...f, start_notes: { ...f.start_notes, [v]: n } })} />
              ))}
            </div>
                <label>Versuri<textarea rows={12} value={f.lyrics || ''} onChange={set('lyrics')} placeholder={'Strofa 1…\n\nRefren…'} /></label>
              </div>
            </details>}
          </div>
          <div className="col-full form">
            <Err e={err} />
            <button className="btn primary" disabled={!!busy}>{busy || 'Salvează'}</button>
            {id && <AsyncButton className="btn danger-outline" onClick={del}><Trash2 size={16} /> Șterge cântarea</AsyncButton>}
          </div>
        </form>
      </main>
    </>
  )
}

