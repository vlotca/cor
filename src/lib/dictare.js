import { useEffect, useRef, useState } from 'react'
import { api } from '../api'

export const poateDicta = !!(window.MediaRecorder && navigator.mediaDevices?.getUserMedia)
const LIMITA = 2 * 60 * 1000 // cam cât încape într-un mesaj

// Vocea în text: se înregistrează cât ții apăsat microfonul, se transcrie pe server (limba se recunoaște singură) și se aruncă.
// stare: '' | 'asculta' | 'scrie'
export function useDictare({ onText, onError }) {
  const run = useRef(null) // dictarea în curs; ce vine de la una veche se ignoră
  const cb = useRef(null)
  cb.current = { onText, onError }
  const [stare, setStare] = useState('')

  const inchide = (d) => {
    clearTimeout(d.timp)
    d.stream?.getTracks().forEach((t) => t.stop())
  }
  function renunta() {
    const d = run.current
    run.current = null
    if (d) inchide(d)
    setStare('')
  }
  async function apasa() {
    if (run.current) return
    const d = {}
    run.current = d
    try {
      d.stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (run.current !== d) return inchide(d)
      const r = (d.rec = new MediaRecorder(d.stream, { audioBitsPerSecond: 32000 }))
      const parti = []
      r.ondataavailable = (e) => e.data.size && parti.push(e.data)
      r.onstop = async () => {
        inchide(d)
        if (run.current !== d) return
        setStare('scrie')
        try {
          const text = await api.transcribe(new Blob(parti, { type: r.mimeType }))
          if (run.current !== d) return
          if (text) cb.current.onText(text)
          else cb.current.onError('Nu s-a auzit nimic')
        } catch (e) {
          if (run.current === d) cb.current.onError(e.message)
        }
        if (run.current === d) renunta()
      }
      r.start()
      d.start = Date.now()
      d.timp = setTimeout(() => r.state !== 'inactive' && r.stop(), LIMITA)
      setStare('asculta')
    } catch (e) {
      inchide(d)
      if (run.current !== d) return
      renunta()
      cb.current.onError(e.name === 'NotAllowedError' ? 'Permite accesul la microfon' : 'Microfonul nu poate fi folosit')
    }
  }
  function ridica() {
    const d = run.current
    if (!d || stare === 'scrie') return
    // ridicat înainte să pornească (sau la cererea de permisiune) ori doar atins: nu e nimic de transcris
    if (!d.start || Date.now() - d.start < 400) {
      renunta()
      cb.current.onError('Ține apăsat cât vorbești')
    } else if (d.rec.state !== 'inactive') d.rec.stop()
  }
  useEffect(() => renunta, [])
  return { stare, apasa, ridica, renunta }
}
