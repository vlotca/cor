import { useEffect, useRef, useState } from 'react'
import { useUnread } from '../lib/unread'
import { Send, Trash2, Pencil, X } from 'lucide-react'
import { api } from '../api'
import { useSession, Header, Loading, Err, Empty, toast, confirmare, go, dataOra } from '../ui'
import { VOICES } from '../config'

// Chat: canalul corului + câte unul pe voce. Coriștii: corul și vocea lor. Dirijorii: toate.
export function Chat({ channel }) {
  const { cid, choir, leader } = useSession()
  const channels = [['cor', 'Tot corul'], ...Object.entries(VOICES).filter(([v]) => leader || v === choir.voice)]
  const ch = channels.some(([k]) => k === channel) ? channel : 'cor'
  const unread = useUnread(cid, ch)
  const [msgs, setMsgs] = useState(null)
  const [err, setErr] = useState('')
  const [text, setText] = useState('')
  const [editing, setEditing] = useState(null)
  const [me, setMe] = useState(null)
  const end = useRef(null)

  useEffect(() => {
    api.myId().then(setMe).catch(() => {})
  }, [])
  useEffect(() => {
    let alive = true
    setMsgs(null)
    setEditing(null)
    setErr('')
    api.listMessages(cid, ch).then((m) => alive && setMsgs(m)).catch((e) => alive && setErr(/messages/.test(e.message) ? 'Chatul nu e activat încă (lipsește migrarea 013_chat.sql).' : e.message))
    const off = api.onMessages(cid, ({ eventType, new: n, old }) => {
      if (eventType === 'INSERT' && n.channel === ch) setMsgs((m) => (m && !m.some((x) => x.id === n.id) ? [...m, n] : m))
      if (eventType === 'UPDATE' && n.channel === ch) setMsgs((m) => m && m.map((x) => (x.id === n.id ? n : x)))
      if (eventType === 'DELETE') setMsgs((m) => m && m.filter((x) => x.id !== old.id))
    })
    return () => {
      alive = false
      off()
    }
  }, [cid, ch])
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [msgs?.length])

  async function send(e) {
    e.preventDefault()
    const body = text.trim()
    if (!body) return
    setText('')
    const ed = editing
    setEditing(null)
    try {
      if (ed) await api.editMessage(ed.id, body)
      else {
        await api.sendMessage(cid, ch, body)
        api.logActivity(cid, 'mesaj', null, ch)
      }
      setMsgs(await api.listMessages(cid, ch))
    } catch (e) {
      setText(body)
      setEditing(ed)
      toast(e.message, 'error')
    }
  }
  async function del(m) {
    const mine = m.user_id === me
    if (!(await confirmare(mine ? 'Ștergi mesajul pentru toți?' : 'Ștergi mesajul doar pentru tine?', { da: 'Șterge', pericol: true }))) return
    try {
      if (mine) await api.deleteMessage(m.id)
      else await api.hideMessage(m.id)
      setMsgs((x) => x.filter((y) => y.id !== m.id))
    } catch (e) {
      toast(e.message, 'error')
    }
  }

  return (
    <>
      <Header title="Chat" />
      <main className="chat">
        {channels.length > 1 && (
          <div className="seg">
            {channels.map(([k, l]) => <button key={k} className={ch === k ? 'on' : ''} onClick={() => go('/chat/' + k)}>{l}{unread[k] > 0 && <i className="seg-dot">{unread[k] > 99 ? '99+' : unread[k]}</i>}</button>)}
          </div>
        )}
        <Err e={err} />
        <div className="chat-list">
          {!msgs && !err ? <Loading /> : msgs?.length === 0 ? <Empty>Niciun mesaj încă. Scrie primul!</Empty> : msgs?.map((m) => {
            const mine = m.user_id === me
            return (
              <div key={m.id} className={'msg' + (mine ? ' mine' : '')}>
                {!mine && <b className="small">{m.name}</b>}
                <div className="pre">{m.body}</div>
                <div className="msg-foot">
                  <span className="muted small">{dataOra(m.created_at)}{m.edited_at ? ' · editat' : ''}</span>
                  {mine && <button className="icon-btn" aria-label="Editează mesajul" onClick={() => { setEditing(m); setText(m.body) }}><Pencil size={14} /></button>}
                  <button className="icon-btn" aria-label="Șterge mesajul" onClick={() => del(m)}><Trash2 size={14} /></button>
                </div>
              </div>
            )
          })}
          <div ref={end} />
        </div>
        {editing && (
          <div className="row small muted" style={{ padding: '4px 8px' }}>
            <span><Pencil size={14} /> Editezi mesajul</span>
            <button className="icon-btn" aria-label="Renunță" onClick={() => { setEditing(null); setText('') }}><X size={16} /></button>
          </div>
        )}
        <form className="chat-input" onSubmit={send}>
          <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Scrie un mesaj…" rows={1} maxLength={2000}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && matchMedia('(pointer: fine)').matches) send(e) }} />
          <button className="btn primary" aria-label="Trimite" disabled={!text.trim()}><Send size={18} /></button>
        </form>
      </main>
    </>
  )
}
