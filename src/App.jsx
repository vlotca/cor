import { useEffect, useState, useCallback, lazy, Suspense } from 'react'
import { House, Music, User, Users, ShieldCheck, HelpCircle, MessageCircle } from 'lucide-react'
import { api, configured } from './api'
import { SessionCtx, useRoute, Loading, go, Avisos, AsyncButton, invitatie } from './ui'
import { Login, NewPassword } from './pages/auth'
import { ChoirSetup, Pending } from './pages/choir'
import { MfaChallenge } from './pages/mfa'
import { Home } from './pages/home'
import { Events, EventDetail, EventForm } from './pages/events'
import { Songs, SongDetail, SongForm } from './pages/songs'
import { refreshPush } from './lib/push'
import { APP_NAME } from './config'
import { useUnread } from './lib/unread'
import { useE2eSync, prepare } from './lib/e2e'
import { finishDrive } from './pages/cheie'

// Partitura (pdf.js) e mare: se descarcă doar când o deschizi
const Admin = lazy(() => import('./pages/admin').then((m) => ({ default: m.Admin })))
const Profile = lazy(() => import('./pages/profile').then((m) => ({ default: m.Profile })))
const Devices = lazy(() => import('./pages/devices').then((m) => ({ default: m.Devices })))
const Faq = lazy(() => import('./pages/faq').then((m) => ({ default: m.Faq })))
const Choirs = lazy(() => import('./pages/choirs').then((m) => ({ default: m.Choirs })))
const Chat = lazy(() => import('./pages/chat').then((m) => ({ default: m.Chat })))
const Members = lazy(() => import('./pages/members').then((m) => ({ default: m.Members })))
const Announcements = lazy(() => import('./pages/announcements').then((m) => ({ default: m.Announcements })))
const Activity = lazy(() => import('./pages/activity').then((m) => ({ default: m.Activity })))
const Score = lazy(() => import('./pages/score').then((m) => ({ default: m.Score })))

export default function App() {
  if (!configured) return <NotConfigured />
  return <Main />
}

function Main() {
  const [me, setMe] = useState(undefined)
  const [offline, setOffline] = useState(false)
  const [choirId, setChoirId] = useState(() => localStorage.getItem('choir'))
  const [recovery, setRecovery] = useState(location.hash.includes('type=recovery'))
  const refresh = useCallback(async () => {
    try {
      setMe(await api.getSession())
      setOffline(false)
    } catch {
      // fără rețea: rămâne pagina deschisă; dacă abia pornește, arată „Fără conexiune”, nu intrarea în cont
      setOffline(true)
    }
  }, [])
  useEffect(() => {
    refresh()
    const sub = api.onAuthChange((event) => {
      if (event === 'PASSWORD_RECOVERY') setRecovery(true)
      refresh()
    })
    return () => sub?.unsubscribe()
  }, [refresh])
  useEffect(() => {
    if (!offline) return
    addEventListener('online', refresh)
    const t = setInterval(() => document.hidden || refresh(), 15000)
    return () => {
      removeEventListener('online', refresh)
      clearInterval(t)
    }
  }, [offline, refresh])
  const { path } = useRoute()
  const seg = path.split('/').filter(Boolean)

  // Link de invitație: #/intra/COD → păstrăm codul până după login
  useEffect(() => {
    if (seg[0] === 'intra' && seg[1]) {
      invitatie.set(seg[1].toUpperCase())
      go('/')
    }
  }, [seg[0], seg[1]]) // eslint-disable-line

  useEffect(() => {
    if (me?.id) refreshPush()
  }, [me?.id])

  const activeCid = me?.choirs?.find((c) => c.choir_id === choirId && c.status === 'activ')?.choir_id || me?.choirs?.find((c) => c.status === 'activ')?.choir_id
  useEffect(() => {
    if (me?.id && !me.super && activeCid) track(activeCid, seg)
  }, [me?.id, activeCid, path]) // eslint-disable-line

  useE2eSync(me?.id && activeCid)
  useEffect(() => {
    if (me?.id && activeCid) finishDrive(me.id, activeCid)
    else if (me?.id) prepare().catch(() => {})
  }, [me?.id, activeCid])

  if (me === undefined) return offline ? <Offline retry={refresh} /> : <Loading />
  if (me?.needsMfa) return <MfaChallenge onDone={refresh} />
  if (recovery && me) return <NewPassword onDone={() => { setRecovery(false); go('/') }} />
  if (!me) return <Login />

  const pick = (id) => {
    localStorage.setItem('choir', id)
    setChoirId(id)
  }
  const choirs = me.choirs || []
  const choir = choirs.find((c) => c.choir_id === choirId) || choirs.find((c) => c.status === 'activ') || choirs[0]
  const joinCode = invitatie.get()
  if (!choir || joinCode !== null) return <ChoirSetup me={me} refresh={refresh} pick={pick} code={joinCode || ''} />
  if (choir.status !== 'activ') return <Pending choir={choir} refresh={refresh} back={activeCid && (() => pick(activeCid))} />

  const ctx = {
    me,
    refresh,
    choir,
    choirs,
    pick,
    cid: choir.choir_id,
    leader: choir.role === 'admin' || choir.role === 'dirijor',
    admin: choir.role === 'admin',
    sup: !!me.super,
  }

  let page
  switch (seg[0]) {
    case 'program': page = <Events />; break
    case 'eveniment-nou': page = <EventForm />; break
    case 'eveniment': page = seg[2] === 'edit' ? <EventForm id={seg[1]} /> : <EventDetail id={seg[1]} />; break
    case 'cantari': page = <Songs />; break
    case 'cantare-noua': page = <SongForm />; break
    case 'cantare': page = <SongDetail key={seg[2] || ''} id={seg[1]} editing={seg[2] === 'editare' || seg[2] === 'edit'} />; break
    case 'partitura': page = <Score id={seg[1]} />; break
    case 'anunturi': page = <Announcements />; break
    case 'membri': page = <Members />; break
    case 'admin': page = <Admin />; break
    case 'profil': page = <Profile />; break
    case 'dispozitive': case 'qr': page = <Devices />; break // qr = codul deschis cu camera telefonului: tot din Cor se scanează
    case 'intrebari': page = <Faq />; break
    case 'coruri': page = <Choirs />; break
    case 'activitate': page = <Activity />; break
    case 'chat': page = <Chat channel={seg[1]} />; break
    default: page = <Home />
  }
  const tab = { cantari: 'c', cantare: 'c', 'cantare-noua': 'c', membri: 'm', admin: 'x', profil: 'u', dispozitive: 'u', qr: 'u', coruri: 'u', intrebari: 'q', chat: 't' }[seg[0]] || 'h'
  const full = seg[0] === 'partitura'
  const tabs = ['', 'cantari', 'chat', ctx.admin && 'admin', 'intrebari', 'profil'].filter((t) => t !== false)
  const swipeAt = seg.length <= (seg[0] === 'chat' ? 2 : 1) ? tabs.indexOf(seg[0] || '') : -1
  const chat = seg[0] === 'chat'

  return (
    <SessionCtx.Provider value={ctx}>
      <div className={'shell' + (full ? ' full' : '') + (chat ? ' chat-shell' : '')}>
        {!full && <Nav tab={tab} choir={choir} admin={ctx.admin} cid={ctx.cid} openCh={chat ? seg[1] || 'cor' : null} />}
        <Swipe at={swipeAt} tabs={tabs} />
        <div className={'page' + (swipeDir ? ' from-' + swipeDir : '')} key={path}>
          <Suspense fallback={<Loading />}>{page}</Suspense>
        </div>
      </div>
      <Avisos />
    </SessionCtx.Provider>
  )
}

// Jurnal activitate: „intrare” după 30 min de pauză, apoi paginile deschise (aceeași pagină o dată la 2 min)
const PAGES = { '': 'acasa', program: 'program', eveniment: 'eveniment', cantari: 'cantari', cantare: 'cantare', partitura: 'partitura', anunturi: 'anunturi', membri: 'membri', admin: 'admin', profil: 'profil', intrebari: 'intrebari', chat: 'chat' }
const seen = {}
function track(cid, seg) {
  const now = Date.now()
  const last = +localStorage.getItem('lastAct') || 0
  localStorage.setItem('lastAct', now)
  if (now - last > 30 * 60e3) api.logActivity(cid, 'intrare')
  const page = PAGES[seg[0] || '']
  if (!page || seg[2] === 'edit') return
  const key = seg.join('/')
  if (now - (seen[key] || 0) < 120e3) return
  seen[key] = now
  const id = /^[0-9a-f-]{36}$/.test(seg[1] || '') ? seg[1] : null
  api.logActivity(cid, page, id, page === 'chat' ? seg[1] || 'cor' : null)
}

// Glisare cu degetul stânga/dreapta între paginile din meniul de jos (doar pe telefon)
let swipeDir = null
function Swipe({ at, tabs }) {
  useEffect(() => {
    if (at < 0) return
    let x0, y0, t0, ok
    const start = (e) => {
      const t = e.touches[0]
      ok = e.touches.length === 1 && innerWidth < 900 && !blocat(e.target)
      x0 = t.clientX; y0 = t.clientY; t0 = Date.now()
    }
    const end = (e) => {
      if (!ok) return
      const t = e.changedTouches[0]
      const dx = t.clientX - x0, dy = t.clientY - y0
      if (Math.abs(dx) < 70 || Math.abs(dx) < 2 * Math.abs(dy) || Date.now() - t0 > 700) return
      const i = at + (dx < 0 ? 1 : -1)
      if (i < 0 || i >= tabs.length) return
      swipeDir = dx < 0 ? 'right' : 'left'
      setTimeout(() => (swipeDir = null), 400)
      go('/' + tabs[i])
    }
    addEventListener('touchstart', start, { passive: true })
    addEventListener('touchend', end, { passive: true })
    return () => { removeEventListener('touchstart', start); removeEventListener('touchend', end) }
  }, [at, tabs.join()])
  return null
}
// Nu schimbăm pagina când degetul e pe un câmp de scris, un dialog sau ceva care se derulează pe orizontală
function blocat(el) {
  for (; el && el !== document.body; el = el.parentElement) {
    if (el.matches('input, textarea, select, audio, video, iframe, .modal-bg, .score, .scan, [contenteditable]')) return true
    if (el.scrollWidth > el.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return true
  }
  return false
}

// Pe telefon: bară jos. Pe tabletă mare / PC: meniu în stânga.
function Nav({ choir, admin, cid, tab, openCh }) {
  const unread = Object.values(useUnread(cid, openCh)).reduce((a, b) => a + b, 0)
  const items = [
    ['h', '#/', House, 'Acasă'],
    ['c', '#/cantari', Music, 'Cântări'],
    ['t', '#/chat', MessageCircle, 'Chat'],
    ['m', '#/membri', Users, 'Membri'],
    admin && ['x', '#/admin', ShieldCheck, 'Admin'],
    ['q', '#/intrebari', HelpCircle, 'Q&A'],
    ['u', '#/profil', User, 'Profil'],
  ].filter(Boolean)
  return (
    <nav className="nav">
      <div className="nav-brand">
        <img src="./logo.svg" alt="" />
        <div>
          <b>{APP_NAME}</b>
          <span className="ellipsis">{choir.choir_name}</span>
        </div>
      </div>
      {items.map(([k, href, Icon, label]) => (
        <a key={k} href={href} className={(tab === k ? 'on ' : '') + (k === 'm' ? 'wide-only' : '')}>
          <span className="nav-ico"><Icon size={22} aria-hidden="true" />{k === 't' && unread > 0 && <i className="nav-dot" aria-label={unread + ' necitite'}>{unread > 99 ? '99+' : unread}</i>}</span>
          <span>{label}</span>
        </a>
      ))}
    </nav>
  )
}

function Offline({ retry }) {
  return (
    <main className="login">
      <div className="brand">
        <img className="logo" src="./logo.svg" alt="" />
        <h1>{APP_NAME}</h1>
      </div>
      <div className="card center">
        <p><b>Fără conexiune</b></p>
        <p className="muted">Ești în continuare în cont. Aplicația se deschide singură când revine internetul.</p>
        <AsyncButton className="btn primary" onClick={retry}>Încearcă din nou</AsyncButton>
      </div>
      <button className="btn link" onClick={() => api.signOut()}>Ieși din cont</button>
    </main>
  )
}

function NotConfigured() {
  return (
    <main className="login">
      <div className="brand">
        <img className="logo" src="./logo.svg" alt="" />
        <h1>{APP_NAME}</h1>
        <p>Aplicația nu e conectată încă la baza de date.</p>
      </div>
      <div className="card small">
        Lipsesc <code>VITE_SUPABASE_URL</code> și <code>VITE_SUPABASE_ANON_KEY</code> în <code>.env.production</code>. Vezi README.
      </div>
    </main>
  )
}
