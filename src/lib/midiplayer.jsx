// Player MIDI în browser: citește .mid cu @tonejs/midi și cântă cu Web Audio (sunet sintetizat, fără fișiere)
import { useEffect, useRef, useState } from 'react'
import { Midi } from '@tonejs/midi'
import { Play, Square, Repeat, ChevronDown, ChevronUp, FastForward } from 'lucide-react'
import { api } from '../api'

const VOICE_RX = { S: /sop|sopr|cant/i, A: /alt/i, T: /ten/i, B: /bas/i }
const fmt = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0')
let ctx
// Pauze lungi (secunde de cântec) în care nicio voce audibilă nu cântă; „Sari pauze” trece peste ele
const GAP = 2.5, LEAD = 1
function gapsOf(tracks, vols) {
  const iv = tracks.flatMap((t, i) => ((vols[i] ?? 1) > 0 ? t.notes.map((n) => [n.time, n.time + n.duration]) : [])).sort((a, b) => a[0] - b[0])
  const gaps = []
  let end = 0
  for (const [a, b] of iv) {
    if (a - end > GAP) gaps.push([end, a])
    end = Math.max(end, b)
  }
  return gaps
}
const audio = () => (ctx ||= new (window.AudioContext || window.webkitAudioContext)())

// Instrumente reale (FluidR3 GM, CC BY 3.0): o mostră la fiecare 3 semitonuri, restul prin transpunere
export const INSTR = { pian: 'Pian', cor: 'Cor (aaa)', orga: 'Orgă', flaut: 'Flaut' }
const SAMPLES = Array.from({ length: 17 }, (_, i) => 36 + i * 3)
const banks = {}
function loadBank(ac, inst) {
  return (banks[inst] ||= Promise.all(SAMPLES.map((m) =>
    fetch(`${import.meta.env.BASE_URL}sf/${inst}/${m}.mp3`).then((r) => r.arrayBuffer()).then((b) => ac.decodeAudioData(b)).then((buf) => [m, buf])
  )).then(Object.fromEntries).catch((e) => { delete banks[inst]; throw e }))
}
function sample(ac, out, bank, inst, n, t, dur, vel) {
  const s = SAMPLES.reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a))
  const src = ac.createBufferSource()
  src.buffer = bank[s]
  src.playbackRate.value = 2 ** ((n - s) / 12)
  const g = ac.createGain()
  const v = 0.9 * (0.35 + vel * 0.65)
  const end = t + Math.max(0.1, dur)
  const rel = inst === 'pian' ? 0.35 : 0.15
  g.gain.setValueAtTime(0, t)
  g.gain.linearRampToValueAtTime(v, t + (inst === 'pian' ? 0.005 : 0.03))
  g.gain.setValueAtTime(v, end)
  g.gain.exponentialRampToValueAtTime(0.0001, end + rel)
  src.connect(g).connect(out)
  src.start(t)
  src.stop(end + rel + 0.05)
}

// O notă: triunghi + armonică, atac scurt și stingere ca la pian
function note(ac, out, n, t, dur, vel) {
  const f = 440 * 2 ** ((n - 69) / 12)
  const g = ac.createGain()
  const v = 0.22 * (0.4 + vel * 0.6)
  const end = t + Math.max(0.12, dur)
  g.gain.setValueAtTime(0, t)
  g.gain.linearRampToValueAtTime(v, t + 0.012)
  g.gain.exponentialRampToValueAtTime(v * 0.45, t + Math.min(0.6, dur * 0.8 + 0.05))
  g.gain.setValueAtTime(v * 0.45, end)
  g.gain.exponentialRampToValueAtTime(0.0001, end + 0.25)
  g.connect(out)
  for (const [type, mul, vol] of [['triangle', 1, 1], ['sine', 2, 0.3], ['sine', 3, 0.08]]) {
    const o = ac.createOscillator()
    const og = ac.createGain()
    o.type = type
    o.frequency.value = f * mul
    og.gain.value = vol
    o.connect(og).connect(g)
    o.start(t)
    o.stop(end + 0.3)
  }
}

export default function MidiPlayer({ path, getUrl = api.fileUrl, myVoice, onPlay, onPlaying, voicesOpen, onVoices }) {
  const [song, setSong] = useState(null)
  const [err, setErr] = useState('')
  const [playing, setPlaying] = useState(false)
  const [pos, setPos] = useState(0)
  const [rate, setRate] = useState(1)
  const [loop, setLoop] = useState(false)
  const [skip, setSkip] = useState(() => localStorage.getItem('midiSkip') === '1')
  const [vols, setVols] = useState({})
  const [inst, setInst] = useState(() => (INSTR[localStorage.getItem('midiInst')] ? localStorage.getItem('midiInst') : 'pian'))
  const [loading, setLoading] = useState(false)
  const [instOpen, setInstOpen] = useState(false)
  const [ownOpen, setOwnOpen] = useState(false)
  const open = onVoices ? !!voicesOpen : ownOpen
  const setOpen = onVoices ? () => onVoices() : setOwnOpen
  const st = useRef({})
  useEffect(() => onPlaying?.(playing), [playing])

  useEffect(() => {
    let off = false
    getUrl(path).then((u) => fetch(u)).then((r) => r.arrayBuffer()).then((buf) => {
      if (off) return
      const m = new Midi(buf)
      const tracks = m.tracks.filter((t) => t.notes.length && t.channel !== 9).map((t, i) => {
        const name = t.name || t.instrument?.name || 'Pista ' + (i + 1)
        const voice = Object.keys(VOICE_RX).find((v) => VOICE_RX[v].test(name))
        return { name, voice, notes: t.notes }
      })
      setSong({ tracks, duration: m.duration })
      setVols(Object.fromEntries(tracks.map((_, i) => [i, 1])))
    }).catch(() => !off && setErr('Fișierul MIDI nu se poate citi.'))
    return () => { off = true; stop() }
  }, [path])

  useEffect(() => {
    const g = st.current.gains
    if (g) g.forEach((n, i) => n.gain.setTargetAtTime(vols[i] ?? 1, n.context.currentTime, 0.03))
    if (song && st.current.out) st.current.gaps = gapsOf(song.tracks, vols)
  }, [vols])

  function stop(keep) {
    const s = st.current
    clearInterval(s.timer)
    if (s.out) { try { s.out.gain.setTargetAtTime(0, s.out.context.currentTime, 0.02) } catch {} ; const o = s.out; setTimeout(() => o.disconnect(), 300) }
    st.current = {}
    setPlaying(false)
    if (!keep) setPos(0)
  }

  async function start(from = 0, r = rate, ins = inst) {
    stop(true)
    const ac = audio()
    if (ac.state === 'suspended') ac.resume()
    let bank = null
    setLoading(true)
    try { bank = await loadBank(ac, ins) } catch {}
    setLoading(false)
    // Volum mai tare implicit (slider-ele pornesc de la maxim); compresorul evită distorsiunea
    const out = ac.createGain()
    out.gain.value = 1.6
    const comp = ac.createDynamicsCompressor()
    comp.threshold.value = -10
    comp.ratio.value = 6
    out.connect(comp).connect(ac.destination)
    const gains = song.tracks.map((_, i) => { const g = ac.createGain(); g.gain.value = vols[i] ?? 1; g.connect(out); return g })
    const t0 = ac.currentTime + 0.08
    const idx = song.tracks.map((t) => t.notes.findIndex((n) => n.time >= from))
    const s = { out, gains, timer: 0, skip, gaps: gapsOf(song.tracks, vols) }
    st.current = s
    const tick = () => {
      const songNow = from + (ac.currentTime - t0) * r
      if (s.skip) {
        const g = s.gaps.find(([a, b]) => songNow >= a && songNow < b - LEAD - 0.2)
        if (g) return start(g[1] - LEAD, r, ins)
      }
      const ahead = songNow + 0.6 * r
      song.tracks.forEach((t, k) => {
        let i = idx[k]
        while (i >= 0 && i < t.notes.length && t.notes[i].time < ahead) {
          const n = t.notes[i]
          if (bank) sample(ac, gains[k], bank, ins, n.midi, t0 + (n.time - from) / r, n.duration / r, n.velocity)
          else note(ac, gains[k], n.midi, t0 + (n.time - from) / r, n.duration / r, n.velocity)
          i++
        }
        idx[k] = i
      })
      setPos(Math.max(from, Math.min(songNow, song.duration)))
      if (songNow >= song.duration + 0.5) {
        if (s.loop) start(0, r, ins)
        else stop()
      }
    }
    s.loop = loop
    tick()
    s.timer = setInterval(tick, 150)
    setPlaying(true)
    onPlay?.()
  }

  useEffect(() => { if (st.current.out) st.current.loop = loop }, [loop])
  useEffect(() => { localStorage.setItem('midiSkip', skip ? '1' : '0'); if (st.current.out) st.current.skip = skip }, [skip])

  if (err) return <div className="player"><span className="muted small">{err}</span></div>
  if (!song) return <div className="player"><span className="muted small">Se încarcă MIDI…</span></div>
  const nextRate = rate === 1 ? 0.75 : rate === 0.75 ? 0.5 : rate === 0.5 ? 1.25 : 1
  return (
    <div className="player midi">
      <div className="row">
        <div className="row gap4">
          <button className="btn sm primary" onClick={() => (playing ? stop() : start(pos >= song.duration ? 0 : pos))}>
            {loading ? 'Se încarcă…' : playing ? <><Square size={14} /> Stop</> : <><Play size={14} /> Play</>}
          </button>
          <span className="muted small nowrap">{fmt(pos)} / {fmt(song.duration)}</span>
        </div>
        <div className="row gap4">
          <button className="chip" title="Tempo" onClick={() => { setRate(nextRate); if (playing) start(pos, nextRate) }}>{rate === 1 ? '1×' : rate + '×'}</button>
          <button className={'chip' + (loop ? ' on' : '')} onClick={() => setLoop(!loop)} aria-pressed={loop} title="Repetă"><Repeat size={14} /></button>
          <button className={'chip' + (skip ? ' on' : '')} onClick={() => setSkip(!skip)} aria-pressed={skip} title="Sari peste pauzele lungi"><FastForward size={14} /> Sari pauze</button>
        </div>
      </div>
      <input type="range" min="0" max={song.duration} step="0.1" value={pos} aria-label="Poziție"
        onChange={(e) => { const p = +e.target.value; setPos(p); if (playing) start(p) }} />
      <div className="midi-inst">
        <button className={'chip' + (instOpen ? ' on' : '')} onClick={() => setInstOpen(!instOpen)} aria-expanded={instOpen} title="Sunet">
          {INSTR[inst]} {instOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
        </button>
        {song.tracks.length > 1 && (
          <button className={'chip' + (open ? ' on' : '')} onClick={() => setOpen(!open)} aria-expanded={open}>Voci {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}</button>
        )}
      </div>
      {instOpen && (
        <div className="midi-inst-list" role="group" aria-label="Instrument">
          {Object.entries(INSTR).map(([k, l]) => (
            <button key={k} className={'chip' + (inst === k ? ' on' : '')} aria-pressed={inst === k}
              onClick={() => { setInst(k); setInstOpen(false); localStorage.setItem('midiInst', k); if (playing) start(pos, rate, k) }}>{l}</button>
          ))}
        </div>
      )}
      {open && song.tracks.length > 1 && song.tracks.map((t, i) => (
        <div key={i} className={'midi-track' + (myVoice && t.voice === myVoice ? ' mine' : '')}>
          <button className={'chip' + (vols[i] ? ' on' : '')} onClick={() => setVols({ ...vols, [i]: vols[i] ? 0 : 1 })} aria-pressed={!!vols[i]}>{t.name}</button>
          <button className="chip" title="Doar asta" onClick={() => setVols(Object.fromEntries(song.tracks.map((_, j) => [j, j === i ? 1 : 0])))}>Solo</button>
          <input type="range" min="0" max="1" step="0.05" value={vols[i] ?? 1} aria-label={'Volum ' + t.name}
            onChange={(e) => setVols({ ...vols, [i]: +e.target.value })} />
        </div>
      ))}
    </div>
  )
}
