import { useEffect, useRef, useState } from 'react'
import { locale } from './i18n'

const Rec = window.SpeechRecognition || window.webkitSpeechRecognition
export const poateDicta = !!Rec

const EROARE = {
  'not-allowed': 'Permite accesul la microfon',
  'service-not-allowed': 'Dictarea nu merge pe acest dispozitiv',
  'language-not-supported': 'Dictarea nu merge pe acest dispozitiv',
  'audio-capture': 'Microfonul nu poate fi folosit',
  network: 'Dictarea are nevoie de internet',
}

// Vocea în text, cu recunoașterea vocală a telefonului; sunetul nu ajunge în aplicație.
// O frază pe rând (modul „continuous” repetă cuvinte pe Android); se reia singură și se oprește la prima tăcere.
export function useDictare({ max, onText, onError }) {
  const rec = useRef(null)
  const cb = useRef(null)
  cb.current = { onText, onError }
  const [activ, setActiv] = useState(false)

  // renunță imediat: ce vine după asta nu mai schimbă textul
  function stop() {
    const r = rec.current
    rec.current = null
    setActiv(false)
    if (r) {
      r.onresult = r.onerror = r.onend = null
      r.abort()
    }
  }
  function porneste(baza) {
    const r = new Rec()
    let text = baza, auzit = false, gata = false
    r.lang = locale()
    r.interimResults = true
    r.onresult = (e) => {
      const spus = Array.from(e.results, (x) => x[0].transcript).join('').trim()
      if (!spus) return
      auzit = true
      text = (baza + (baza && !/\s$/.test(baza) ? ' ' : '') + spus).slice(0, max)
      cb.current.onText(text)
    }
    r.onerror = (e) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return
      gata = true
      cb.current.onError(EROARE[e.error] || 'Dictarea s-a oprit')
    }
    r.onend = () => {
      if (rec.current !== r) return
      rec.current = null
      if (auzit && !gata && !r.oprit && text.length < max) porneste(text)
      else setActiv(false)
    }
    try {
      r.start()
      rec.current = r
      setActiv(true)
    } catch {
      setActiv(false)
      cb.current.onError('Dictarea s-a oprit')
    }
  }
  // al doilea tap: termină fraza începută, apoi se oprește; al treilea: se oprește pe loc
  function comuta(text) {
    if (!rec.current) return porneste(text)
    if (rec.current.oprit) return stop()
    rec.current.oprit = true
    rec.current.stop()
  }
  useEffect(() => stop, [])
  return { activ, comuta, stop }
}
