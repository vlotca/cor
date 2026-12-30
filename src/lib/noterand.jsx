// Notele unei voci sau ale tuturor (track = -1), câte un rând pe ecran: rândul stă pe loc, linia se mișcă odată cu sunetul. Se încarcă doar când se deschide din playerul MIDI.
import { useEffect, useMemo, useRef } from 'react'
import { aseaza, deseneaza, inaltime, marime, randLa, randuri } from './partitura'

const TON = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#']

// live() = poziția care se aude acum, cât timp cântă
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
      }, track < 0 ? song.tracks.map((_, i) => i) : [track])
    } catch { return null }
  }, [song, track])
  Object.assign(v.current, { s, pos, playing, live, onDrag, onDrop })

  const acum = () => v.current.live() ?? v.current.pos
  function draw(p) {
    const c = v.current, { s, dim, cul } = c
    if (!s || !dim) return
    if (dim.n !== s.voci.length) return c.masoara()
    if (c.rs?.s !== s || c.rs.w !== dim.w) c.rs = { s, w: dim.w, l: randuri(s, dim.w) }
    c.rand = randLa(c.rs.l, p)
    deseneaza(cv.current.getContext('2d'), s, c.rand, { ...dim, pos: p, cul })
  }

  useEffect(() => {
    const c = cv.current
    const culori = () => {
      const css = getComputedStyle(document.documentElement), q = (n) => css.getPropertyValue(n).trim()
      v.current.cul = { nota: q('--ink'), linie: q('--mut'), sters: q('--mut'), activ: q('--vS'), banda: q('--pr2'), linia: q('--pr') }
    }
    const masoara = v.current.masoara = () => {
      const w = c.clientWidth, n = v.current.s?.voci.length || 1, h = inaltime(w, n), dpr = Math.min(3, window.devicePixelRatio || 1)
      c.style.height = h + 'px'
      c.width = w * dpr
      c.height = h * dpr
      v.current.dim = w ? { w, h, dpr, n } : null
      draw(acum())
    }
    culori()
    const ro = new ResizeObserver(masoara)
    ro.observe(c)
    const mo = new MutationObserver(() => { culori(); draw(acum()) })
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => { ro.disconnect(); mo.disconnect() }
  }, [])

  useEffect(() => { if (!playing) draw(pos) }, [s, pos, playing])

  useEffect(() => {
    if (!playing || !s) return
    let raf
    const frame = () => { raf = requestAnimationFrame(frame); draw(acum()) }
    frame()
    return () => cancelAnimationFrame(raf)
  }, [playing, s])

  // O atingere cântă de la nota aleasă; linia trasă cu degetul mută poziția în rând
  const local = (e) => (e.clientX - cv.current.getBoundingClientRect().left) / marime(v.current.dim.w, v.current.dim.n)
  const down = (e) => { if (v.current.dim) { v.current.drag = { x: e.clientX, rand: v.current.rand }; e.currentTarget.setPointerCapture(e.pointerId) } }
  const move = (e) => {
    const { drag, s } = v.current
    if (!drag || (!drag.on && Math.abs(e.clientX - drag.x) < 6)) return
    if (!drag.on) Object.assign(drag, { on: true, was: v.current.playing })
    const r = drag.rand
    drag.pos = Math.max(r.t0, Math.min(s.secLa(r.x0 + (local(e) - r.st) / r.f), r.pana - 0.01))
    v.current.onDrag(drag.pos)
  }
  const up = (e) => {
    const { drag: d, s } = v.current
    v.current.drag = null
    if (!d || e.type === 'pointercancel') return d?.was && v.current.onDrop(d.pos)
    if (d.on) return d.was && v.current.onDrop(d.pos)
    const r = d.rand, x = local(e) - 0.6
    const n = s.ev.filter((q) => q.x >= r.x0 && q.x < r.x1).map((q) => [Math.abs(r.st + (q.x - r.x0) * r.f - x), q]).sort((a, b) => a[0] - b[0])[0]
    if (n) v.current.onDrop(Math.max(r.t0, n[1].t0))
  }

  if (!s) return <span className="muted small">Notele nu se pot afișa.</span>
  return <canvas ref={cv} className="note-rand" role="img" aria-label="Notele vocii" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
}
