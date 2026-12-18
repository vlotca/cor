// Mod partitură: PDF pe tot ecranul, pentru tabletă pe pupitru.
// Atingi dreapta/stânga (sau săgeți / pedală Bluetooth) ca să întorci pagina.
// Pe ecran lat (tabletă culcată, PC) arată două pagini una lângă alta.
// Adnotări: creion, marker și text, vizibile pentru tine, vocea ta sau tot corul.
import { useEffect, useRef, useState, useCallback } from 'react'
import * as pdfjs from 'pdfjs-dist'
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { ChevronLeft, ChevronRight, X, Pencil, Highlighter, Type, Eraser, Undo2, Eye, EyeOff, Check, Minimize2, Headphones, MonitorPlay, Settings2 } from 'lucide-react'
import { api } from '../api'
import { useSession, useLoad, Loading, Err, go, toast } from '../ui'
import { StartTones, AudioSection, MidiSection, YouTubeSection, ytId } from './songs'
import { VOICES } from '../config'

pdfjs.GlobalWorkerOptions.workerSrc = worker

const PEN = ['#d92d20', '#2f6fd1', '#12a150', '#1d1d28']
const HL = ['#f5d90a', '#7be07b', '#ff8fc8']
const r4 = (n) => Math.round(n * 10000) / 10000
const pathOf = (p) => p.map(([x, y], i) => (i ? 'L' : 'M') + x + ' ' + y).join('')

function Page({ pdf, n, box, anns, draw }) {
  const ref = useRef(null)
  const [size, setSize] = useState(null)
  const [live, setLive] = useState(null)
  const [textAt, setTextAt] = useState(null)
  const overlay = useRef(null)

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
      setSize({ w: vp.width / dpr, h: vp.height / dpr })
      task = page.render({ canvas: c, viewport: vp })
      task.promise.catch(() => {})
    })
    return () => {
      dead = true
      task?.cancel()
    }
  }, [pdf, n, box.w, box.h])

  const pos = (e) => {
    const r = overlay.current.getBoundingClientRect()
    return [r4((e.clientX - r.left) / r.width), r4((e.clientY - r.top) / r.height)]
  }
  const drawing = draw && (draw.tool === 'pen' || draw.tool === 'highlight')
  // Un deget desenează; două degete = zoom/mutare (browserul), fără urme pe partitură
  const fingers = useRef(new Set())
  const multi = useRef(false)
  const tap = useRef(null)
  const down = (e) => {
    if (!draw) return
    fingers.current.add(e.pointerId)
    if (fingers.current.size > 1) {
      multi.current = true
      tap.current = null
      setLive(null)
      return
    }
    multi.current = false
    if (draw.tool === 'text') {
      tap.current = pos(e)
      return
    }
    if (!drawing) return
    overlay.current.setPointerCapture?.(e.pointerId)
    setLive([pos(e)])
  }
  const move = (e) => {
    if (!live || multi.current) return
    const p = pos(e)
    const last = live[live.length - 1]
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.002) setLive([...live, p])
  }
  const up = (e) => {
    fingers.current.delete(e.pointerId)
    if (multi.current) {
      if (!fingers.current.size) multi.current = false
      return
    }
    if (tap.current) {
      const [x, y] = tap.current
      tap.current = null
      setTextAt({ x, y, t: '' })
      return
    }
    if (!live) return
    const pts = live.length === 1 ? [live[0], [live[0][0] + 0.001, live[0][1]]] : live
    draw.add({ page: n, kind: draw.tool, color: draw.color, data: { p: pts } })
    setLive(null)
  }
  const cancel = (e) => {
    fingers.current.delete(e.pointerId)
    if (!fingers.current.size) multi.current = false
    tap.current = null
    setLive(null)
  }
  const saveText = () => {
    if (textAt?.t.trim()) draw.add({ page: n, kind: 'text', color: draw.color, data: { x: textAt.x, y: textAt.y, t: textAt.t.trim().slice(0, 200) } })
    setTextAt(null)
  }
  const erase = (a) => (e) => {
    if (draw?.tool !== 'erase') return
    e.stopPropagation()
    draw.remove(a)
  }
  const fs = size ? Math.max(11, size.w * 0.024) : 14
  const strokes = anns.filter((a) => a.kind !== 'text')
  const texts = anns.filter((a) => a.kind === 'text')

  return (
    <div className="page-wrap" style={size ? { width: size.w, height: size.h } : undefined}>
      <canvas ref={ref} className="score-page" style={size ? { width: size.w, height: size.h } : undefined} aria-label={'Pagina ' + n} />
      {size && (
        <>
          <svg
            ref={overlay}
            className={'ann-layer' + (draw ? ' active tool-' + draw.tool : '')}
            viewBox="0 0 1 1"
            preserveAspectRatio="none"
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={cancel}
            onPointerLeave={(e) => e.pointerType !== 'mouse' && fingers.current.delete(e.pointerId)}
          >
            {strokes.map((a) => (
              <g key={a.id} onPointerDown={erase(a)}>
                <path d={pathOf(a.data.p)} stroke={a.color} strokeWidth={a.kind === 'highlight' ? 16 : 2.5} opacity={a.kind === 'highlight' ? 0.38 : 0.9} fill="none" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                {draw?.tool === 'erase' && <path d={pathOf(a.data.p)} stroke="transparent" strokeWidth={24} fill="none" vectorEffect="non-scaling-stroke" className="hit" />}
              </g>
            ))}
            {live && <path d={pathOf(live)} stroke={draw.color} strokeWidth={draw.tool === 'highlight' ? 16 : 2.5} opacity={draw.tool === 'highlight' ? 0.38 : 0.9} fill="none" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />}
          </svg>
          {texts.map((a) => (
            <div key={a.id} className={'ann-text' + (draw?.tool === 'erase' ? ' hit' : '')} style={{ left: a.data.x * 100 + '%', top: a.data.y * 100 + '%', color: a.color, fontSize: fs }} onPointerDown={erase(a)}>
              {a.data.t}
            </div>
          ))}
          {textAt && (
            <input
              className="ann-input"
              autoFocus
              style={{ left: textAt.x * 100 + '%', top: textAt.y * 100 + '%', color: draw.color, fontSize: fs }}
              value={textAt.t}
              maxLength={200}
              placeholder="Scrie…"
              onChange={(e) => setTextAt({ ...textAt, t: e.target.value })}
              onKeyDown={(e) => {
                e.stopPropagation()
                if (e.key === 'Enter') saveText()
                if (e.key === 'Escape') setTextAt(null)
              }}
              onBlur={saveText}
            />
          )}
        </>
      )}
    </div>
  )
}

export function Score({ id }) {
  const { choir, cid, me, leader } = useSession()
  const song = useLoad(() => api.getSong(id), [id])
  const [pdf, setPdf] = useState(null)
  const [err, setErr] = useState('')
  const [page, setPage] = useState(1)
  const [ui, setUi] = useState(true)
  const [box, setBox] = useState({ w: innerWidth, h: innerHeight })
  const wrap = useRef(null)
  // Adnotări
  const [anns, setAnns] = useState([])
  const [show, setShow] = useState(true)
  const [annotate, setAnnotate] = useState(false)
  const [tool, setTool] = useState('pen')
  const [color, setColor] = useState(PEN[0])
  const [scope, setScope] = useState(() => localStorage.getItem('annScope') || 'eu')
  const [mine, setMine] = useState([])
  const [audioOpen, setAudioOpen] = useState(false)
  const [audioSeen, setAudioSeen] = useState(false)
  const [midiOn, setMidiOn] = useState(false)
  const [ytOpen, setYtOpen] = useState(false)

  useEffect(() => {
    const path = song.data?.pdf_path
    if (!path) return
    let task, dead = false
    api.fileUrl(path)
      .then((url) => {
        if (dead) return
        task = pdfjs.getDocument({ url })
        return task.promise.then(setPdf)
      })
      .catch((e) => dead || setErr('Nu pot deschide partitura: ' + e.message))
    // în pdf.js 6 se închide prin loadingTask (documentul nu mai are destroy) — altfel React cădea la ieșire
    return () => {
      dead = true
      task?.destroy?.().catch?.(() => {})
    }
  }, [song.data?.pdf_path])

  useEffect(() => {
    api.listAnnotations(id).then(setAnns, () => {})
  }, [id])
  useEffect(() => localStorage.setItem('annScope', scope), [scope])

  // Dimensiunea ecranului (se schimbă când rotești tableta)
  useEffect(() => {
    const f = () => setBox({ w: wrap.current?.clientWidth || innerWidth, h: wrap.current?.clientHeight || innerHeight })
    f()
    addEventListener('resize', f)
    return () => removeEventListener('resize', f)
  }, [pdf, annotate])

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
      if (e.target.tagName === 'INPUT') return
      if (['ArrowRight', 'PageDown', 'ArrowDown', ' '].includes(e.key)) { e.preventDefault(); next() }
      else if (['ArrowLeft', 'PageUp', 'ArrowUp'].includes(e.key)) { e.preventDefault(); prev() }
      else if (e.key === 'Escape') annotate ? setAnnotate(false) : go('/cantare/' + id)
    }
    addEventListener('keydown', k)
    return () => removeEventListener('keydown', k)
  }, [next, prev, id, annotate])

  // Zoom în aplicație (nu al browserului, care rămânea mărit după închidere):
  // două degete = mărește/mută; un deget mută doar când e mărit și nu desenezi
  const [z, setZ] = useState({ s: 1, x: 0, y: 0 })
  const zr = useRef(z)
  zr.current = z
  const ptrs = useRef(new Map())
  const g = useRef(null)
  const gestured = useRef(0)
  useEffect(() => setZ({ s: 1, x: 0, y: 0 }), [page])
  const clampZ = (s, x, y) => {
    s = Math.min(5, Math.max(1, s))
    if (s === 1) return { s, x: 0, y: 0 }
    const mx = (box.w * (s - 1)) / 2, my = (box.h * (s - 1)) / 2
    return { s, x: Math.max(-mx, Math.min(mx, x)), y: Math.max(-my, Math.min(my, y)) }
  }
  const gestureStart = () => {
    const P = [...ptrs.current.values()]
    const c = zr.current
    if (P.length >= 2) {
      const [a, b] = P
      g.current = { k: 2, d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, z: c }
    } else if (P.length === 1 && c.s > 1 && !annotate) {
      g.current = { k: 1, mx: P[0].x, my: P[0].y, z: c }
    } else g.current = null
  }
  const zDown = (e) => {
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    gestureStart()
  }
  const zMove = (e) => {
    if (!ptrs.current.has(e.pointerId)) return
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const G = g.current
    if (!G) return
    const P = [...ptrs.current.values()]
    const r = wrap.current.getBoundingClientRect()
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2
    if (G.k === 2 && P.length >= 2) {
      const [a, b] = P
      const d = Math.hypot(a.x - b.x, a.y - b.y)
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2
      const s = Math.min(5, Math.max(1, (G.z.s * d) / G.d))
      // punctul de sub degete rămâne sub degete
      const px = (G.mx - cx - G.z.x) / G.z.s, py = (G.my - cy - G.z.y) / G.z.s
      setZ(clampZ(s, mx - cx - px * s, my - cy - py * s))
      gestured.current = Date.now()
    } else if (G.k === 1 && P.length === 1) {
      setZ(clampZ(G.z.s, G.z.x + P[0].x - G.mx, G.z.y + P[0].y - G.my))
      if (Math.hypot(P[0].x - G.mx, P[0].y - G.my) > 8) gestured.current = Date.now()
    }
  }
  const zUp = (e) => {
    ptrs.current.delete(e.pointerId)
    gestureStart()
  }

  // Glisare cu degetul / atingere pe margini (doar când nu desenezi și nu e mărit)
  const touch = useRef(null)
  const onTouchStart = (e) => (touch.current = annotate || zr.current.s > 1 || e.touches.length > 1 ? null : e.touches[0].clientX)
  const onTouchEnd = (e) => {
    if (touch.current == null || Date.now() - gestured.current < 300) return (touch.current = null)
    const dx = e.changedTouches[0].clientX - touch.current
    if (Math.abs(dx) > 50) dx < 0 ? next() : prev()
    touch.current = null
  }
  const onClick = (e) => {
    if (annotate || Date.now() - gestured.current < 400) return
    if (audioOpen) return setAudioOpen(false) // panoul audio se retrage, MIDI-ul cântă mai departe
    if (zr.current.s > 1) return setUi(!ui)
    const x = e.clientX / innerWidth
    if (x > 0.66) next()
    else if (x < 0.33) prev()
    else setUi(!ui)
  }

  const add = async (a) => {
    const sc = scope === 'toti' && !leader ? 'eu' : scope
    const row = { ...a, choir_id: cid, song_id: id, scope: sc, voice: sc === 'voce' ? choir.voice : null }
    const tmp = { ...row, id: 'tmp' + Math.random(), user_id: me.id }
    setAnns((x) => [...x, tmp])
    try {
      const saved = await api.addAnnotation(row)
      setAnns((x) => x.map((y) => (y.id === tmp.id ? saved : y)))
      setMine((m) => [...m, saved.id])
    } catch (e) {
      setAnns((x) => x.filter((y) => y.id !== tmp.id))
      toast(e.message, 'error')
    }
  }
  const remove = async (a) => {
    if (a.user_id !== me.id && !leader) return toast('Poți șterge doar adnotările tale', 'error')
    if (String(a.id).startsWith('tmp')) return
    setAnns((x) => x.filter((y) => y.id !== a.id))
    try {
      await api.deleteAnnotation(a.id)
    } catch (e) {
      setAnns((x) => [...x, a])
      toast(e.message, 'error')
    }
  }
  const undo = () => {
    const last = mine[mine.length - 1]
    const a = anns.find((x) => x.id === last)
    setMine(mine.slice(0, -1))
    if (a) remove(a)
  }
  const pickTool = (t) => {
    setTool(t)
    if (t === 'highlight' && !HL.includes(color)) setColor(HL[0])
    if ((t === 'pen' || t === 'text') && !PEN.includes(color)) setColor(PEN[0])
  }

  if (song.loading) return <Loading />
  if (!song.data?.pdf_path) return <main><Err e={song.error || 'Cântarea nu are partitură.'} /></main>
  const pbox = { w: two ? box.w / 2 - 6 : box.w, h: box.h }
  const pages = two ? [page, page + 1].filter((p) => p <= total) : [page]
  const draw = annotate ? { tool, color, add, remove } : null
  const visible = show || annotate ? anns : []
  const scopes = [['eu', 'Doar eu'], ...(choir.voice ? [['voce', 'Vocea mea (' + VOICES[choir.voice] + ')']] : []), ...(leader ? [['toti', 'Tot corul']] : [])]

  return (
    <div className={'score' + (annotate ? ' annotating' : '')}>
      {(ui || annotate) && (
        <div className="score-bar">
          <button className="icon-btn light" onClick={() => go('/cantare/' + id)} aria-label="Închide"><X size={22} /></button>
          <div className="grow ellipsis"><b>{song.data.title}</b> <span className="muted">{pages.join('–')} / {total}</span></div>
          {!annotate && <StartTones notes={song.data.start_notes} myVoice={choir.voice} />}
          {!annotate && song.data.song_audio?.some((a) => leader || a.voice === 'toate' || a.voice === 'midi' || a.voice === choir.voice) && (
            <button className={'icon-btn light' + (audioOpen || midiOn ? ' on' : '')} onClick={() => { setAudioOpen(!audioOpen); setAudioSeen(true); setYtOpen(false) }} aria-label="Audio pe voci" title="Audio pe voci"><Headphones size={20} /></button>
          )}
          {!annotate && (ytId(song.data.youtube_url) || leader) && (
            <button className={'icon-btn light' + (ytOpen ? ' on' : '')} onClick={() => { setYtOpen(!ytOpen); setAudioOpen(false) }} aria-label="Video YouTube" title="Video YouTube"><MonitorPlay size={20} /></button>
          )}
          {!annotate && anns.length > 0 && (
            <button className="icon-btn light" onClick={() => setShow(!show)} aria-label={show ? 'Ascunde adnotările' : 'Arată adnotările'} title={show ? 'Ascunde adnotările' : 'Arată adnotările'}>
              {show ? <Eye size={20} /> : <EyeOff size={20} />}
            </button>
          )}
          {!annotate && leader && (
            <button className="btn sm" onClick={() => go('/cantare/' + id + '/editare')} title="Voci, audio și video"><Settings2 size={16} /> <span>Editează</span></button>
          )}
          <button className={'btn sm ' + (annotate ? 'primary' : '')} onClick={() => setAnnotate(!annotate)}>
            {annotate ? <><Check size={16} /> <span>Gata</span></> : <><Pencil size={16} /> <span>Adnotează</span></>}
          </button>
        </div>
      )}
      {audioSeen && (
        <div className="score-audio" style={audioOpen && !annotate ? undefined : { display: 'none' }} onClick={(e) => e.stopPropagation()}>
          <AudioSection song={song.data} reload={song.reload} />
          {song.data.song_audio?.find((a) => a.voice === 'midi') && <MidiSection song={song.data} row={song.data.song_audio.find((a) => a.voice === 'midi')} reload={song.reload} onPlaying={setMidiOn} />}
        </div>
      )}
      {ytOpen && !annotate && (
        <div className="score-audio score-yt" onClick={(e) => e.stopPropagation()}>
          <YouTubeSection song={song.data} reload={song.reload} edit={leader} />
        </div>
      )}
      <div
        className="score-view"
        ref={wrap}
        onClick={onClick}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        onPointerDownCapture={zDown}
        onPointerMoveCapture={zMove}
        onPointerUpCapture={zUp}
        onPointerCancelCapture={zUp}
      >
        {err && <p className="error pad">{err}</p>}
        {!pdf && !err && <p className="muted pad">Se încarcă partitura…</p>}
        <div className="score-zoom" style={{ transform: `translate(${z.x}px, ${z.y}px) scale(${z.s})` }}>
          {pdf && pages.map((p) => <Page key={p} pdf={pdf} n={p} box={pbox} anns={visible.filter((a) => a.page === p)} draw={draw} />)}
        </div>
      </div>
      {z.s > 1 && (
        <button className="score-unzoom" onClick={() => setZ({ s: 1, x: 0, y: 0 })} aria-label="Micșorează la loc"><Minimize2 size={20} /></button>
      )}
      {(ui || annotate) && pdf && total > 1 && (
        <>
          <button className="score-nav left" onClick={prev} disabled={page <= 1} aria-label="Pagina anterioară"><ChevronLeft size={32} /></button>
          <button className="score-nav right" onClick={next} disabled={page + step > total} aria-label="Pagina următoare"><ChevronRight size={32} /></button>
        </>
      )}
      {annotate && (
        <div className="ann-bar">
          <div className="ann-tools" role="radiogroup" aria-label="Unealtă">
            {[['pen', Pencil, 'Creion'], ['highlight', Highlighter, 'Marker'], ['text', Type, 'Text'], ['erase', Eraser, 'Șterge']].map(([k, I, l]) => (
              <button key={k} className={tool === k ? 'on' : ''} onClick={() => pickTool(k)} aria-pressed={tool === k} title={l}><I size={20} /><span>{l}</span></button>
            ))}
            <button onClick={undo} disabled={!mine.length} title="Anulează"><Undo2 size={20} /><span>Înapoi</span></button>
          </div>
          {tool !== 'erase' && (
            <div className="ann-colors">
              {(tool === 'highlight' ? HL : PEN).map((c) => (
                <button key={c} className={color === c ? 'on' : ''} style={{ background: c }} onClick={() => setColor(c)} aria-label={'Culoare ' + c} />
              ))}
            </div>
          )}
          <select value={scope === 'toti' && !leader ? 'eu' : scope} onChange={(e) => setScope(e.target.value)} aria-label="Cine vede">
            {scopes.map(([k, l]) => <option key={k} value={k}>Vede: {l}</option>)}
          </select>
        </div>
      )}
    </div>
  )
}
