// Ton de start (diapazon): cântă o notă cu Web Audio, fără fișiere.
const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
const SOLFEGE = ['Do', 'Do#', 'Re', 'Mib', 'Mi', 'Fa', 'Fa#', 'Sol', 'Lab', 'La', 'Sib', 'Si']
const ALIAS = { Db: 'C#', 'D#': 'Eb', Gb: 'F#', 'G#': 'Ab', 'A#': 'Bb' }

// „D5” → număr MIDI (74)
export function midi(note) {
  const m = /^([A-G][#b]?)(\d)$/.exec(note || '')
  if (!m) return null
  const i = NAMES.indexOf(ALIAS[m[1]] || m[1])
  return i < 0 ? null : (+m[2] + 1) * 12 + i
}
export const noteName = (n) => NAMES[n % 12] + (Math.floor(n / 12) - 1)
export const solfege = (note) => {
  const n = midi(note)
  return n == null ? '' : SOLFEGE[n % 12] + (Math.floor(n / 12) - 1)
}
// Note posibile pe fiecare voce (cu o marjă)
export const RANGES = { S: [57, 84], A: [52, 77], T: [45, 72], B: [36, 64] }
export const notesFor = (v) => {
  const [a, b] = RANGES[v]
  return Array.from({ length: b - a + 1 }, (_, i) => noteName(a + i))
}

let ctx
const audio = () => (ctx ||= new (window.AudioContext || window.webkitAudioContext)())

// Cântă una sau mai multe note deodată
export function play(notes, seconds = 2) {
  const ac = audio()
  if (ac.state === 'suspended') ac.resume()
  const list = (Array.isArray(notes) ? notes : [notes]).map(midi).filter((n) => n != null)
  const t = ac.currentTime
  const master = ac.createGain()
  master.gain.setValueAtTime(0, t)
  master.gain.linearRampToValueAtTime(0.5 / Math.max(1, list.length * 0.7), t + 0.04)
  master.gain.setValueAtTime(0.5 / Math.max(1, list.length * 0.7), t + seconds - 0.4)
  master.gain.exponentialRampToValueAtTime(0.0001, t + seconds)
  master.connect(ac.destination)
  for (const n of list) {
    const f = 440 * 2 ** ((n - 69) / 12)
    // sunet de „diapazon cu ancie”: triunghi + puțin din a doua armonică
    for (const [type, mul, vol] of [['triangle', 1, 1], ['sine', 2, 0.25]]) {
      const o = ac.createOscillator()
      const g = ac.createGain()
      o.type = type
      o.frequency.value = f * mul
      g.gain.value = vol
      o.connect(g).connect(master)
      o.start(t)
      o.stop(t + seconds + 0.05)
    }
  }
}
