import { useEffect, useState, useCallback, lazy, Suspense } from 'react'
import { House, Music, User, Users, ShieldCheck, HelpCircle, MessageCircle } from 'lucide-react'
import { api, configured } from './api'
import { SessionCtx, useRoute, Loading, go, Avisos } from './ui'
import { Login, NewPassword } from './pages/auth'
import { ChoirSetup, Pending } from './pages/choir'
import { MfaChallenge } from './pages/mfa'
import { Home } from './pages/home'
import { Events, EventDetail, EventForm } from './pages/events'
import { Songs, SongDetail, SongForm } from './pages/songs'
import { refreshPush } from './lib/push'
import { APP_NAME } from './config'
import { useUnread } from './lib/unread'

// Partitura (pdf.js) e mare: se descarcă doar când o deschizi
const Admin = lazy(() => import('./pages/admin').then((m) => ({ default: m.Admin })))
const Profile = lazy(() => import('./pages/profile').then((m) => ({ default: m.Profile })))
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
  const [choirId, setChoirId] = useState(() => localStorage.getItem('choir'))
  const [recovery, setRecovery] = useState(location.hash.includes('type=recovery'))
  const refresh = useCallback(async () => {
    try {
      setMe(await api.getSession())
    } catch {
      setMe(null)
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
  const { path } = useRoute()
  const seg = path.split('/').filter(Boolean)

  // Link de invitație: #/intra/COD → păstrăm codul până după login
  useEffect(() => {
    if (seg[0] === 'intra' && seg[1]) {
      sessionStorage.setItem('join', seg[1].toUpperCase())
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

  if (me === undefined) return <Loading />
  if (me?.needsMfa) return <MfaChallenge onDone={refresh} />
  if (recovery && me) return <NewPassword onDone={() => { setRecovery(false); go('/') }} />
  if (!me) return <Login />

  const pick = (id) => {
    localStorage.setItem('choir', id)
    setChoirId(id)
  }
  const choirs = me.choirs || []
  const choir = choirs.find((c) => c.choir_id === choirId) || choirs.find((c) => c.status === 'activ') || choirs[0]
  const joinCode = sessionStorage.getItem('join')
  if (!choir || joinCode !== null) return <ChoirSetup me={me} refresh={refresh} pick={pick} code={joinCode || ''} />
  if (choir.status !== 'activ') return <Pending choir={choir} refresh={refresh} />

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
    case 'cantare': page = seg[2] === 'edit' ? <SongForm id={seg[1]} /> : <SongDetail key={seg[2] || ''} id={seg[1]} editing={seg[2] === 'editare'} />; break
    case 'partitura': page = <Score id={seg[1]} />; break
    case 'anunturi': page = <Announcements />; break
    case 'membri': page = <Members />; break
    case 'admin': page = <Admin />; break
    case 'profil': page = <Profile />; break
    case 'intrebari': page = <Faq />; break
    case 'coruri': page = <Choirs />; break
    case 'activitate': page = <Activity />; break
    case 'chat': page = <Chat channel={seg[1]} />; break
    default: page = <Home />
  }
  const tab = { cantari: 'c', cantare: 'c', 'cantare-noua': 'c', membri: 'm', admin: 'x', profil: 'u', coruri: 'u', intrebari: 'q', chat: 't' }[seg[0]] || 'h'
  const full = seg[0] === 'partitura'
  const chat = seg[0] === 'chat'

  return (
    <SessionCtx.Provider value={ctx}>
      <div className={'shell' + (full ? ' full' : '') + (chat ? ' chat-shell' : '')}>
        {!full && <Nav tab={tab} choir={choir} admin={ctx.admin} cid={ctx.cid} openCh={chat ? seg[1] || 'cor' : null} />}
        <div className="page" key={path}>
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
