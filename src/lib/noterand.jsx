// Notele unei voci pe un singur rând, care curge odată cu sunetul. Se încarcă doar când se deschide din playerul MIDI.
import { useEffect, useMemo, useRef } from 'react'
import { aseaza, deseneaza } from './partitura'

const TON = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#']

// live() = { pos, id } cât timp cântă (id se schimbă la saltul peste pauză), altfel null
export default function NoteRand({ song, track, pos, playing, live, onDrag, onDrop }) {
  const cv = useRef(null)
  const v = useRef({})
  const s = useMemo(() => {
    const h = song.header
    try {
      return aseaza({
        ppq: h.ppq,
        tempo: h.tempos.map((t) => [t.ticks, t.bpm]),
        masuri: h.timeSignatures.map((t) => [t.ticks, ...t.timeSignature]),
        armuri: h.keySignatures.filter((k) => TON.includes(k.key)).map((k) => [k.ticks, TON.indexOf(k.key) - 7]),
        voci: song.tracks.map((t) => ({ voce: t.voice, note: t.notes.map((n) => [n.ticks, n.durationTicks, n.midi]) })),
      }, track)
    } catch { return null }
  }, [song, track])
  Object.assign(v.current, { s, pos, playing, live, onDrag, onDrop })

  function draw(p, xs) {
    const { s, dim, cul } = v.current
    if (s && dim) v.current.sp = deseneaza(cv.current.getContext('2d'), s, { ...dim, pos: p, xs, cul })
  }

  useEffect(() => {
    const c = cv.current
    const culori = () => {
      const css = getComputedStyle(document.documentElement), q = (n) => css.getPropertyValue(n).trim()
      v.current.cul = { nota: q('--ink'), linie: q('--mut'), sters: q('--mut'), activ: q('--vS'), banda: q('--pr2'), fond: q('--card') }
    }
    const masoara = () => {
      const w = c.clientWidth, h = c.clientHeight, dpr = Math.min(3, window.devicePixelRatio || 1)
      c.width = w * dpr
      c.height = h * dpr
      v.current.dim = w ? { w, h, dpr } : null
      draw(v.current.live()?.pos ?? v.current.pos)
    }
    culori()
    const ro = new ResizeObserver(masoara)
    ro.observe(c)
    const mo = new MutationObserver(() => { culori(); draw(v.current.live()?.pos ?? v.current.pos) })
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => { ro.disconnect(); mo.disconnect() }
  }, [])

  useEffect(() => { if (!playing) draw(pos) }, [s, pos, playing])

  useEffect(() => {
    if (!playing || !s) return
    let raf, id, last, slide = null
    const frame = () => {
      raf = requestAnimationFrame(frame)
      const l = v.current.live()
      if (!l) return
      if (id !== undefined && l.id !== id) slide = { x: s.xLa(last), t: performance.now() }
      id = l.id
      last = l.pos
      let xs
      if (slide) {
        const q = (performance.now() - slide.t) / 350
        if (q >= 1) slide = null
        else { const X = s.xLa(l.pos); xs = X + (slide.x - X) * (1 - q) ** 3 }
      }
      draw(l.pos, xs)
    }
    frame()
    return () => cancelAnimationFrame(raf)
  }, [playing, s])

  // Rândul tras cu degetul mută poziția; la ridicare cântă mai departe, dacă și înainte cânta
  const down = (e) => { v.current.drag = { x: e.clientX }; e.currentTarget.setPointerCapture(e.pointerId) }
  const move = (e) => {
    const { drag, s, sp } = v.current
    if (!drag || !s || !sp || (!drag.on && Math.abs(e.clientX - drag.x) < 6)) return
    if (!drag.on) Object.assign(drag, { on: true, was: v.current.playing, x: e.clientX, X: s.xLa(v.current.live()?.pos ?? v.current.pos) })
    drag.pos = Math.max(0, Math.min(s.secLa(drag.X - (e.clientX - drag.x) / sp), song.duration))
    v.current.onDrag(drag.pos)
  }
  const up = () => { const d = v.current.drag; v.current.drag = null; if (d?.on && d.was) v.current.onDrop(d.pos) }

  if (!s) return <span className="muted small">Notele nu se pot afișa.</span>
  return <canvas ref={cv} className="note-rand" role="img" aria-label="Notele vocii" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
}
