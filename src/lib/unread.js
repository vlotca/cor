import { useEffect, useState } from 'react'
import { api } from '../api'

// Mesaje necitite pe fiecare canal al chatului. Momentul ultimei citiri e ținut local, pe canal.
const CHS = ['cor', 'S', 'A', 'T', 'B']
const key = (cid, ch) => `chatSeen-${cid}-${ch}`
const t = (s) => new Date(s).getTime()

function seen(cid, ch) {
  let v = localStorage.getItem(key(cid, ch))
  if (!v) {
    v = localStorage.getItem('chatSeen-' + cid) || new Date().toISOString()
    localStorage.setItem(key(cid, ch), v)
  }
  return v
}

function markSeen(cid, ch, at) {
  const now = Math.max(Date.now(), at ? t(at) : 0, t(seen(cid, ch)))
  localStorage.setItem(key(cid, ch), new Date(now).toISOString())
  window.dispatchEvent(new Event('chat-seen'))
}

// open = canalul deschis acum (sau null). Întoarce { cor: 2, S: 1, ... }
export function useUnread(cid, open) {
  const [map, setMap] = useState({})
  useEffect(() => {
    let alive = true
    if (open) markSeen(cid, open)
    const load = async () => {
      const since = Object.fromEntries(CHS.map((c) => [c, t(seen(cid, c))]))
      try {
        const rows = await api.unreadSince(cid, new Date(Math.min(...Object.values(since))).toISOString())
        const m = {}
        for (const r of rows) if (r.channel !== open && t(r.created_at) > since[r.channel]) m[r.channel] = (m[r.channel] || 0) + 1
        if (alive) setMap(m)
      } catch { /* fără bulină dacă nu merge */ }
    }
    load()
    const off = api.onNewMessage(cid, (p) => (p.new?.channel === open ? markSeen(cid, open, p.new.created_at) : load()))
    window.addEventListener('chat-seen', load)
    return () => {
      alive = false
      off()
      window.removeEventListener('chat-seen', load)
      if (open) markSeen(cid, open)
    }
  }, [cid, open])
  return map
}
