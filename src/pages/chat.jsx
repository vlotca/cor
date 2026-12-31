import { useEffect, useRef, useState, lazy, Suspense } from 'react'
import { useUnread } from '../lib/unread'
import { useE2e } from '../lib/e2e'
import { KeyBanner } from './cheie'
import { Lock, Send, Trash2, Pencil, X, Paperclip, FileText, Download, Clock, Mic, ChevronDown, ChevronUp } from 'lucide-react'
import { Formatted, wrap } from '../lib/format'
import { locale } from '../lib/i18n'
import { useDictare, poateDicta } from '../lib/dictare'
import { micsoreaza } from '../lib/poza'
import { api } from '../api'
import { useSession, Header, Loading, Err, Empty, toast, confirmare, go, dataOra, AsyncButton } from '../ui'
import { VOICES } from '../config'
const MidiPlayer = lazy(() => import('../lib/midiplayer'))
const ORA = 60 * 60 * 1000
const MAX = 2000
// În chat: documente, poze (micșorate) și MIDI
const DOC = /\.(pdf|docx?|xlsx?|pptx?|od[tsp]|rtf|txt|csv|midi?)$/i
const POZA = /\.(jpe?g|png|webp|gif|heic|heif)$/i
const ePoza = (f) => POZA.test(f.name) || /^image\/(jpeg|png|webp|gif|hei[cf])$/.test(f.type)
const ACCEPT = 'image/jpeg,image/png,image/webp,image/gif,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.rtf,.txt,.csv,.mid,.midi,audio/midi,audio/x-midi'

// Chat: canalul corului + câte unul pe voce. Coriștii: corul și vocea lor. Dirijorii: toate.
export function Chat({ channel }) {
  const { cid, choir, leader } = useSession()
  const channels = [['cor', 'Tot corul'], ...Object.entries(VOICES).filter(([v]) => leader || v === choir.voice)]
  const ch = channels.some(([k]) => k === channel) ? channel : 'cor'
  const unread = useUnread(cid, ch)
  const e2e = useE2e(cid)
  // fără cheie nu are rost o listă de lacăte: doar explicația
  const inchis = e2e.epoch > 0 && (e2e.status === 'wait' || e2e.status === 'recover')
  const [msgs, setMsgs] = useState(null)
  const [older, setOlder] = useState(null)
  const [err, setErr] = useState('')
  const [text, setText] = useState('')
  const [editing, setEditing] = useState(null)
  useEffect(() => {
    if (!leader || Date.now() - (+localStorage.getItem('chatPoze') || 0) < 864e5) return
    api.cleanOldPhotos().then(() => localStorage.setItem('chatPoze', Date.now()), () => {})
  }, [leader])
  const dictare = useDictare({ onText: (t) => setText((x) => (x + (x && !/\s$/.test(x) ? ' ' : '') + t).slice(0, MAX)), onError: (t) => toast(t, 'error') })
  const [now, setNow] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(t) }, [])
  const [me, setMe] = useState(null)
  const end = useRef(null)
  const input = useRef(null)
  const [file, setFile] = useState(null)
  const [sending, setSending] = useState(false)
  const [prog, setProg] = useState(null) // mesajele mele programate aici; null = fără SQL 039, ceasul nu apare
  const [progOpen, setProgOpen] = useState(false)
  const [ceas, setCeas] = useState(false)
  const chRef = useRef(ch)
  chRef.current = ch
  const loadProg = () => api.listScheduled(cid, ch).then((l) => chRef.current === ch && setProg(l), () => {})

  useEffect(() => {
    api.myId().then(setMe).catch(() => {})
  }, [])
  useEffect(() => {
    let alive = true
    dictare.renunta()
    setMsgs(null)
    setEditing(null)
    setErr('')
    setProg(null)
    setCeas(false)
    loadProg()
    api.listMessages(cid, ch).then((r) => alive && (setMsgs(r.list), setOlder(r.older))).catch((e) => alive && setErr(/messages/.test(e.message) ? 'Chatul nu e activat încă (lipsește migrarea 013_chat.sql).' : e.message))
    const off = api.onMessages(cid, ({ eventType, new: n, old }) => {
      if (eventType === 'INSERT') setProg((l) => l && l.filter((x) => x.id !== n.id))
      if (eventType === 'INSERT' && n.channel === ch) setMsgs((m) => (m && !m.some((x) => x.id === n.id) ? [...m, n] : m))
      if (eventType === 'UPDATE' && n.channel === ch) setMsgs((m) => m && m.map((x) => (x.id === n.id ? n : x)))
      if (eventType === 'DELETE') setMsgs((m) => m && m.filter((x) => x.id !== old.id))
    })
    return () => {
      alive = false
      off()
    }
  }, [cid, ch])
  // a venit cheia: arată mesajele care erau închise
  useEffect(() => {
    if (e2e.status !== 'on' || !msgs?.some((m) => m.locked)) return
    let alive = true
    api.listMessages(cid, ch).then((r) => alive && (setMsgs(r.list), setOlder(r.older))).catch(() => {})
    return () => { alive = false }
  }, [e2e]) // eslint-disable-line
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [msgs?.at(-1)?.id, e2e.status]) // doar la mesaj nou, nu când se încarcă cele vechi
  async function maiVechi() {
    const r = await api.listMessages(cid, ch, older)
    const h = document.documentElement.scrollHeight
    setMsgs((m) => [...r.list.filter((x) => !m.some((y) => y.id === x.id)), ...m])
    setOlder(r.older)
    // rămâi la mesajul la care erai
    requestAnimationFrame(() => window.scrollBy({ top: document.documentElement.scrollHeight - h, behavior: 'instant' }))
  }

  async function send(e) {
    e.preventDefault()
    const body = text.trim()
    const f = editing ? null : file
    if ((!body && !f) || sending || (editing && !body && !editing.file_path) || dictare.stare) return
    setText('')
    setFile(null)
    const ed = editing
    setEditing(null)
    setSending(true)
    try {
      if (ed) await api.editMessage(ed, body)
      else {
        await api.sendMessage(cid, ch, body, f)
        api.logActivity(cid, 'mesaj', null, ch)
      }
      const { list } = await api.listMessages(cid, ch)
      setMsgs((m) => (list.length ? [...(m || []).filter((x) => x.created_at < list[0].created_at), ...list] : list))
    } catch (e) {
      setText(body)
      setFile(f)
      setEditing(ed)
      toast(/file_path|file_name|body_check|Bucket not found/.test(e.message) ? 'Lipsește migrarea 021_chat_fisiere.sql în Supabase' : e.message, 'error')
    }
    setSending(false)
  }
  async function programeaza(at) {
    const body = text.trim()
    if (!body) return
    if (!(at > Date.now())) return toast('Alege o oră din viitor', 'error')
    try {
      await api.scheduleMessage(cid, ch, body, at)
      setText('')
      setCeas(false)
      toast('Mesaj programat')
      loadProg()
    } catch (e) {
      toast(e.message, 'error')
    }
  }
  async function renunta(m) {
    if (!(await confirmare('Ștergi mesajul programat?', { da: 'Șterge', pericol: true }))) return
    try {
      if (!(await api.dropScheduled(m.id))) toast('Mesajul a fost deja trimis')
      loadProg()
    } catch (e) {
      toast(e.message, 'error')
    }
  }
  async function pick(f) {
    if (!f) return
    if (!ePoza(f) && !DOC.test(f.name)) return toast('În chat se trimit doar documente, poze și MIDI', 'error')
    if (f.size > 25 * 1024 * 1024) return toast(`„${f.name}” are peste 25 MB`, 'error')
    if (!ePoza(f)) return setFile(f)
    setSending(true)
    try {
      setFile(await micsoreaza(f))
    } catch (e) {
      toast(e.message, 'error')
    }
    setSending(false)
  }
  async function del(m) {
    const mine = m.user_id === me
    if (!(await confirmare(mine ? 'Ștergi mesajul pentru toți?' : 'Ștergi mesajul doar pentru tine?', { da: 'Șterge', pericol: true }))) return
    try {
      if (mine) await api.deleteMessage(m.id, m.file_path)
      else await api.hideMessage(m.id)
      setMsgs((x) => x.filter((y) => y.id !== m.id))
    } catch (e) {
      toast(e.message, 'error')
    }
  }

  return (
    <>
      <Header title="Chat">
        {channels.length > 1 && (
          <div className="seg chat-seg">
            {channels.map(([k, l]) => (
              <button key={k} className={ch === k ? 'on' : ''} onClick={() => go('/chat/' + k)} title={l}>
                <span className="lg">{l}</span><span className="sm">{k === 'cor' ? 'Tot' : k}</span>
                {unread[k] > 0 && <i className="seg-dot">{unread[k] > 99 ? '99+' : unread[k]}</i>}
              </button>
            ))}
          </div>
        )}
      </Header>
      <main className="chat">
        <Err e={err} />
        <div className="chat-list" style={{ overflowAnchor: 'none' }}>
          {!inchis && msgs && older && <AsyncButton className="btn sm" onClick={maiVechi}>Mesaje mai vechi</AsyncButton>}
          {inchis ? null : !msgs && !err ? <Loading /> : msgs?.length === 0 ? <Empty>Niciun mesaj încă. Scrie primul!</Empty> : msgs?.map((m) => {
            const mine = m.user_id === me
            const recent = now - new Date(m.created_at) < ORA
            return (
              <div key={m.id} className={'msg' + (mine ? ' mine' : '')}>
                {!mine && <b className="small">{m.name}</b>}
                {m.locked && <div className="muted small"><Lock size={14} /> <span>Mesaj criptat</span></div>}
                {m.file_path && !m.locked && <Attachment m={m} mine={mine} />}
                {m.body && <div className="pre"><Formatted text={m.body} /></div>}
                <div className="msg-foot">
                  <span className="muted small">{dataOra(m.created_at)}{m.edited_at && <> · <span>editat</span></>}</span>
                  {mine && recent && !m.locked && <button className="icon-btn" aria-label="Editează mesajul" onClick={() => { dictare.renunta(); setEditing(m); setText(m.body) }}><Pencil size={14} /></button>}
                  {recent && <button className="icon-btn" aria-label="Șterge mesajul" onClick={() => del(m)}><Trash2 size={14} /></button>}
                </div>
              </div>
            )
          })}
          <KeyBanner />
          <div ref={end} />
        </div>
        {editing && (
          <div className="row small muted" style={{ padding: '4px 8px' }}>
            <span><Pencil size={14} /> Editezi mesajul</span>
            <button className="icon-btn" aria-label="Renunță" onClick={() => { dictare.renunta(); setEditing(null); setText('') }}><X size={16} /></button>
          </div>
        )}
        {ceas && <Programare text={text} setText={setText} onClose={() => setCeas(false)} onPick={programeaza} />}
        {!inchis && <form className="chat-input" onSubmit={send}>
        {file && (
          <div className="row small chat-file-pick">
            <span className="ellipsis"><Paperclip size={14} /> {file.name} · {size(file.size)}</span>
            <button type="button" className="icon-btn" aria-label="Scoate fișierul" onClick={() => setFile(null)}><X size={16} /></button>
          </div>
        )}
        {prog?.length > 0 && (
          <div className="chat-prog">
            <button type="button" className="fold-head small" aria-expanded={progOpen} onClick={() => setProgOpen(!progOpen)}>
              <span><Clock size={14} /> <span>Mesaje programate ({prog.length})</span></span>
              {progOpen ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
            </button>
            {progOpen && prog.map((m) => (
              <div key={m.id} className="row small">
                <span className="grow ellipsis"><span className="muted">{dataOra(m.send_at)}</span> · {m.locked ? <span>Mesaj criptat</span> : <span className="pre">{m.body}</span>}</span>
                <button type="button" className="icon-btn" aria-label="Șterge mesajul programat" onClick={() => renunta(m)}><Trash2 size={14} /></button>
              </div>
            ))}
          </div>
        )}
        <div className="chat-tools">
          <button type="button" className="icon-btn" title="Aldin" aria-label="Aldin" onClick={() => wrap(input.current, '*', text, setText)}><b>B</b></button>
          <button type="button" className="icon-btn" title="Cursiv" aria-label="Cursiv" onClick={() => wrap(input.current, '_', text, setText)}><i>I</i></button>
          <button type="button" className="icon-btn" title="Tăiat" aria-label="Tăiat" onClick={() => wrap(input.current, '~', text, setText)}><s>S</s></button>
          {!editing && (
            <label className="icon-btn" title="Trimite un fișier" aria-label="Trimite un fișier">
              <Paperclip size={18} />
              <input type="file" accept={ACCEPT} hidden onChange={(e) => { pick(e.target.files[0]); e.target.value = '' }} />
            </label>
          )}
        </div>
          <div className="chat-camp">
            <textarea ref={input} value={text} onChange={(e) => setText(e.target.value)} placeholder={{ asculta: 'Vorbește…', scrie: 'Se transcrie…' }[dictare.stare] || 'Scrie un mesaj…'} rows={1} maxLength={MAX}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && matchMedia('(pointer: fine)').matches) send(e) }} />
            {poateDicta && (
              <button type="button" className={'icon-btn chat-mic' + (dictare.stare === 'asculta' ? ' on' : '')} title="Ține apăsat ca să dictezi" aria-label="Ține apăsat ca să dictezi" disabled={dictare.stare === 'scrie'}
                onPointerDown={(e) => { if (e.button) return; e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); dictare.apasa() }}
                onPointerUp={dictare.ridica} onPointerCancel={dictare.ridica} onContextMenu={(e) => e.preventDefault()}
                onKeyDown={(e) => { if (e.key === ' ' && !e.repeat) { e.preventDefault(); dictare.apasa() } }} onKeyUp={(e) => { if (e.key === ' ') dictare.ridica() }}>
                {dictare.stare === 'scrie' ? '…' : <Mic size={20} />}
              </button>
            )}
          </div>
          {prog && text.trim() && !dictare.stare && !editing && !file && e2e.status === 'on' && (
            <button type="button" className="btn" aria-label="Programează mesajul" title="Programează mesajul" onClick={() => setCeas(true)}><Clock size={18} /></button>
          )}
          <button className="btn primary" aria-label="Trimite" disabled={sending || !!dictare.stare || (!text.trim() && !(file && !editing))}>{sending ? '…' : <Send size={18} />}</button>
        </form>}
      </main>
    </>
  )
}

// Mesajul, data și ora la care pleacă (implicit mâine la 09:00)
function Programare({ text, setText, onClose, onPick }) {
  const p2 = (n) => String(n).padStart(2, '0')
  const data = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`
  const [zi, setZi] = useState(() => { const d = new Date(); d.setDate(d.getDate() + 1); return data(d) })
  const [ora, setOra] = useState('09:00')
  const at = new Date(`${zi}T${ora}`)
  const bun = !isNaN(at)
  return (
    <div className="modal-bg sheet-bg" onClick={onClose}>
      <div className="modal sheet form" role="dialog" aria-label="Programează mesajul" onClick={(e) => e.stopPropagation()}>
        <div className="row"><b className="sheet-title">Programează mesajul</b><button className="icon-btn" aria-label="Închide" onClick={onClose}><X size={22} /></button></div>
        <textarea rows={3} maxLength={MAX} value={text} onChange={(e) => setText(e.target.value)} placeholder="Scrie un mesaj…" aria-label="Scrie un mesaj…" />
        <div className="sheet-when">
          <label>Data<input type="date" min={data(new Date())} value={zi} onChange={(e) => setZi(e.target.value)} /></label>
          <label>Ora<input type="time" value={ora} onChange={(e) => setOra(e.target.value)} /></label>
        </div>
        {bun && <p className="muted">{`Se trimite ${at.toLocaleString(locale(), { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}. Până atunci îl vezi doar tu.`}</p>}
        <div className="row end"><AsyncButton className="btn primary" disabled={!bun || !text.trim()} onClick={() => onPick(at)}>Programează</AsyncButton></div>
      </div>
    </div>
  )
}

const liber = (u) => u?.startsWith('blob:') && URL.revokeObjectURL(u)
const size = (b) => (b > 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB')

// Fișier din mesaj: pozele se văd direct, restul se descarcă
// MIDI: toți îl ascultă aici; doar cine l-a urcat îl poate descărca
function Attachment({ m, mine }) {
  const img = /^image\//.test(m.file_type || '')
  const midi = /\.midi?$/i.test(m.file_name || m.file_path || '')
  const [url, setUrl] = useState(null)
  useEffect(() => {
    if (!img) return
    let u, alive = true
    api.chatFileUrl(m).then((x) => { u = x; if (alive) setUrl(x); else liber(x) }, () => {})
    return () => { alive = false; liber(u) }
  }, [m.file_path])
  async function open() {
    try {
      const u = await api.chatFileUrl(m, m.file_name || true)
      if (!m.enc) return (location.href = u)
      const a = Object.assign(document.createElement('a'), { href: u, download: m.file_name || 'fișier' })
      a.click()
      setTimeout(() => liber(u), 60000)
    } catch (e) {
      toast(e.message, 'error')
    }
  }
  if (img) return url ? <a href={url} target="_blank" rel="noopener noreferrer"><img className="msg-img" src={url} alt={m.file_name || 'poză'} /></a> : <div className="msg-img muted small">…</div>
  if (midi) return (
    <div className="msg-midi">
      <Suspense fallback={<div className="player muted small">Se încarcă MIDI…</div>}>
        <MidiPlayer path={m.file_path} getUrl={() => api.chatFileUrl(m)} />
      </Suspense>
      {mine && <button className="btn sm" onClick={open}><Download size={14} /> Descarcă</button>}
    </div>
  )
  return (
    <button className="msg-file" onClick={open}>
      <FileText size={22} />
      <span className="grow ellipsis"><b>{m.file_name || 'fișier'}</b><br /><span className="muted small">{m.file_size ? size(m.file_size) : ''}</span></span>
      <Download size={18} />
    </button>
  )
}
