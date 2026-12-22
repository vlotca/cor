import { useEffect, useRef, useState, useCallback, createContext, useContext } from 'react'
import { ChevronLeft } from 'lucide-react'
import { VOICES } from './config'

// ─── Sesiune: utilizatorul + corul ales ───
export const SessionCtx = createContext(null)
export const useSession = () => useContext(SessionCtx)

// ─── Router pe hash (#/ruta): merge pe orice hosting static ───
export function useRoute() {
  const get = () => (location.hash.slice(1) || '/').split('?')
  const [r, setR] = useState(get)
  useEffect(() => {
    const f = () => {
      setR(get())
      window.scrollTo(0, 0)
    }
    addEventListener('hashchange', f)
    return () => removeEventListener('hashchange', f)
  }, [])
  return { path: r[0], query: new URLSearchParams(r[1] || '') }
}
// Codul din linkul de invitație: ținut o zi pe dispozitiv, ca să nu se piardă când emailul de confirmare deschide altă filă
export const invitatie = {
  get() {
    try {
      const j = JSON.parse(localStorage.getItem('join'))
      return j && Date.now() - j.t < 864e5 ? j.code : null
    } catch { return null }
  },
  set: (code) => localStorage.setItem('join', JSON.stringify({ code, t: Date.now() })),
  clear: () => localStorage.removeItem('join'),
}
export const go = (p) => (location.hash = p)

// Încărcare asincronă, cu reîncărcare periodică opțională
export function useLoad(fn, deps = [], every = 0) {
  const [state, set] = useState({ data: null, loading: true, error: null })
  const fnRef = useRef(fn)
  fnRef.current = fn
  const reload = useCallback(async () => {
    try {
      set({ data: await fnRef.current(), loading: false, error: null })
    } catch (e) {
      set((s) => ({ ...s, loading: false, error: e.message }))
    }
  }, [])
  useEffect(() => {
    set((s) => ({ ...s, loading: true }))
    reload()
    if (!every) return
    const t = setInterval(() => document.hidden || reload(), every)
    const vis = () => document.hidden || reload()
    document.addEventListener('visibilitychange', vis)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', vis)
    }
  }, deps) // eslint-disable-line
  return { ...state, reload }
}

export function Header({ title, back, children, center }) {
  return (
    <header className={"top" + (center ? " center" : "")}>
      {back && (
        <button className="back" onClick={() => (history.length > 1 ? history.back() : go(back === true ? '/' : back))} aria-label="Înapoi">
          <ChevronLeft size={26} aria-hidden="true" />
        </button>
      )}
      <h1>{title}</h1>
      {children && <div className="top-actions">{children}</div>}
    </header>
  )
}

export const Loading = ({ n = 3 }) => (
  <div className="skel-wrap" aria-busy="true" aria-label="Se încarcă">
    {Array.from({ length: n }, (_, i) => (
      <div key={i} className="skel-card">
        <div className="skel skel-line" style={{ width: '55%' }} />
        <div className="skel skel-line" style={{ width: '85%' }} />
      </div>
    ))}
  </div>
)

export const Err = ({ e }) => (e ? <p className="error">{e}</p> : null)
export const Empty = ({ children }) => <div className="empty">{children}</div>
export const VoiceTag = ({ v }) => <span className={'voice v' + v} title={VOICES[v]}>{v}</span>

// Căutare fără diacritice: „sfant” găsește „Sfânt”
export const norm = (s) => (s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

// Numărul cu substantivul lui: 1 membru, 5 membri, 25 de membri
export const nr = (n, unu, multe) => (n === 1 ? '1 ' + unu : n + (n > 0 && (n % 100 === 0 || n % 100 >= 20) ? ' de ' : ' ') + multe)

// ─── Date ───
import { locale } from './lib/i18n'
const L = locale()
const TZ = { timeZone: 'Europe/Madrid' }
export const ziua = (iso) => new Date(iso).toLocaleDateString(L, { ...TZ, weekday: 'long', day: 'numeric', month: 'long' })
export const ziSapt = (iso) => new Date(iso).toLocaleDateString(L, { ...TZ, weekday: 'long' })
export const ziLuna = (iso) => new Date(iso).toLocaleDateString(L, { ...TZ, day: 'numeric', month: 'long' })
export const ora = (iso) => new Date(iso).toLocaleTimeString(L, { ...TZ, hour: '2-digit', minute: '2-digit' })
export const scurt = (iso) => new Date(iso).toLocaleDateString(L, { ...TZ, day: 'numeric', month: 'short', year: 'numeric' })
export const dataOra = (iso) => new Date(iso).toLocaleString(L, { ...TZ, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
// pentru <input type="datetime-local">
export const toLocalInput = (iso) => {
  const d = iso ? new Date(iso) : new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}
export const fromLocalInput = (s) => (s ? new Date(s).toISOString() : null)

// ─── Mesaje scurte (toast) și întrebări de confirmare ───
const oyentes = new Set()
const emit = (e) => oyentes.forEach((f) => f(e))
export const toast = (text, tip = 'ok') => emit({ k: 'toast', text, tip })
// confirmare('Sigur?', { da: 'Șterge', pericol: true }) → Promise<boolean>
export const confirmare = (text, op = {}) => new Promise((res) => emit({ k: 'q', text, op, res }))

export function Avisos() {
  const [toasts, setToasts] = useState([])
  const [q, setQ] = useState(null)
  useEffect(() => {
    const f = (e) => {
      if (e.k === 'q') return setQ(e)
      const id = Math.random()
      setToasts((t) => [...t.slice(-2), { ...e, id }])
      setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), e.tip === 'error' ? 5000 : 2600)
    }
    oyentes.add(f)
    return () => oyentes.delete(f)
  }, [])
  const answer = (v) => {
    q.res(v)
    setQ(null)
  }
  return (
    <>
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={'toast ' + t.tip}>{t.text}</div>
        ))}
      </div>
      {q && (
        <div className="modal-bg" onClick={() => answer(false)}>
          <div className="modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <p>{q.text}</p>
            <div className="row end">
              <button className="btn" onClick={() => answer(false)}>{q.op.nu || 'Anulează'}</button>
              <button className={'btn ' + (q.op.pericol ? 'danger' : 'primary')} onClick={() => answer(true)} autoFocus>{q.op.da || 'Da'}</button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

// Buton care arată „…” cât lucrează și afișează eroarea ca toast
export function AsyncButton({ onClick, children, className = 'btn', ...rest }) {
  const [busy, setBusy] = useState(false)
  return (
    <button
      {...rest}
      className={className}
      disabled={busy || rest.disabled}
      onClick={async (e) => {
        setBusy(true)
        try {
          await onClick(e)
        } catch (err) {
          toast(err.message, 'error')
        }
        setBusy(false)
      }}
    >
      {busy ? '…' : children}
    </button>
  )
}
