// Mod partitură: PDF pe tot ecranul, pentru tabletă pe pupitru.
// Atingi dreapta/stânga (sau săgeți / pedală Bluetooth) ca să întorci pagina.
// Pe ecran lat (tabletă culcată, PC) arată două pagini una lângă alta.
import { useEffect, useRef, useState, useCallback } from 'react'
import * as pdfjs from 'pdfjs-dist'
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { ChevronLeft, ChevronRight, X, Music } from 'lucide-react'
import { api } from '../api'
import { useSession, useLoad, Loading, Err, go } from '../ui'
import { StartTones } from './songs'

pdfjs.GlobalWorkerOptions.workerSrc = worker

function Page({ pdf, n, box }) {
  const ref = useRef(null)
  useEffect(() => {
    let task
    let dead = false
    pdf.getPage(n).then((page) => {
      if (dead) return
      const v1 = page.getViewport({ scale: 1 })
      const scale = Math.min(box.w / v1.width, box.h / v1.height)
      const dpr = Math.min(window.devicePixelRatio || 1, 3)
      const vp = page.getViewport({ scale: scale * dpr })
      const c = ref.current
      c.width = vp.width
      c.height = vp.height
      c.style.width = vp.width / dpr + 'px'
      c.style.height = vp.height / dpr + 'px'
      task = page.render({ canvas: c, viewport: vp })
      task.promise.catch(() => {})
    })
    return () => {
      dead = true
      task?.cancel()
    }
  }, [pdf, n, box.w, box.h])
  return <canvas ref={ref} className="score-page" aria-label={'Pagina ' + n} />
}

export function Score({ id }) {
  const { choir } = useSession()
  const song = useLoad(() => api.getSong(id), [id])
  const [pdf, setPdf] = useState(null)
  const [err, setErr] = useState('')
  const [page, setPage] = useState(1)
  const [ui, setUi] = useState(true)
  const [box, setBox] = useState({ w: innerWidth, h: innerHeight })
  const wrap = useRef(null)

  useEffect(() => {
    const path = song.data?.pdf_path
    if (!path) return
    let doc
    api.fileUrl(path)
      .then((url) => pdfjs.getDocument({ url }).promise)
      .then((d) => setPdf((doc = d)))
      .catch((e) => setErr('Nu pot deschide partitura: ' + e.message))
    return () => doc?.destroy()
  }, [song.data?.pdf_path])

  // Dimensiunea ecranului (se schimbă când rotești tableta)
  useEffect(() => {
    const f = () => setBox({ w: wrap.current?.clientWidth || innerWidth, h: wrap.current?.clientHeight || innerHeight })
    f()
    addEventListener('resize', f)
    return () => removeEventListener('resize', f)
  }, [pdf])

  // Ecranul nu se stinge cât e deschisă partitura
  useEffect(() => {
    let lock
    const get = () => navigator.wakeLock?.request('screen').then((l) => (lock = l), () => {})
    get()
    const vis = () => document.visibilityState === 'visible' && get()
    document.addEventListener('visibilitychange', vis)
    return () => {
      document.removeEventListener('visibilitychange', vis)
      lock?.release()
    }
  }, [])

  const two = box.w > box.h * 1.1 && box.w >= 700 && (pdf?.numPages || 0) > 1
  const step = two ? 2 : 1
  const total = pdf?.numPages || 1
  const goTo = useCallback((p) => setPage(Math.max(1, Math.min(p, total))), [total])
  const next = useCallback(() => goTo(page + step), [page, step, goTo])
  const prev = useCallback(() => goTo(page - step), [page, step, goTo])

  useEffect(() => {
    const k = (e) => {
      if (['ArrowRight', 'PageDown', 'ArrowDown', ' '].includes(e.key)) { e.preventDefault(); next() }
      else if (['ArrowLeft', 'PageUp', 'ArrowUp'].includes(e.key)) { e.preventDefault(); prev() }
      else if (e.key === 'Escape') go('/cantare/' + id)
    }
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [next, prev, id])

  // Glisare cu degetul
  const touch = useRef(null)
  const onTouchStart = (e) => (touch.current = e.touches[0].clientX)
  const onTouchEnd = (e) => {
    const dx = e.changedTouches[0].clientX - (touch.current ?? 0)
    if (Math.abs(dx) > 50) dx < 0 ? next() : prev()
    touch.current = null
  }
  const onClick = (e) => {
    const x = e.clientX / innerWidth
    if (x > 0.66) next()
    else if (x < 0.33) prev()
    else setUi(!ui)
  }

  if (song.loading) return <Loading />
  if (!song.data?.pdf_path) return <main><Err e={song.error || 'Cântarea nu are partitură.'} /></main>
  const pbox = { w: two ? box.w / 2 - 6 : box.w, h: box.h }
  const pages = two ? [page, page + 1].filter((p) => p <= total) : [page]

  return (
    <div className="score">
      {ui && (
        <div className="score-bar">
          <button className="icon-btn light" onClick={() => go('/cantare/' + id)} aria-label="Închide"><X size={22} /></button>
          <div className="grow ellipsis"><b>{song.data.title}</b> <span className="muted">{pages.join('–')} / {total}</span></div>
          {Object.keys(song.data.start_notes || {}).length > 0 && <Music size={18} aria-hidden="true" />}
          <StartTones notes={song.data.start_notes} myVoice={choir.voice} />
        </div>
      )}
      <div className="score-view" ref={wrap} onClick={onClick} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        {err && <p className="error pad">{err}</p>}
        {!pdf && !err && <p className="muted pad">Se încarcă partitura…</p>}
        {pdf && pages.map((p) => <Page key={p} pdf={pdf} n={p} box={pbox} />)}
      </div>
      {ui && pdf && total > 1 && (
        <>
          <button className="score-nav left" onClick={prev} disabled={page <= 1} aria-label="Pagina anterioară"><ChevronLeft size={32} /></button>
          <button className="score-nav right" onClick={next} disabled={page + step > total} aria-label="Pagina următoare"><ChevronRight size={32} /></button>
        </>
      )}
    </div>
  )
}
