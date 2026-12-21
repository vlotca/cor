// Selector propriu de dată/oră: listele arată textele în limba aplicației
// (inputurile native date/time folosesc limba telefonului).
import { useEffect, useRef, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react'
import { locale } from './i18n'

const p2 = (n) => String(n).padStart(2, '0')
const today = () => { const d = new Date(); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}` }
const ev = (value) => ({ target: { value } })

// value 'YYYY-MM-DD' sau '' (doar cu optional). Un singur câmp; la apăsare apare un calendar.
export function DateSel({ value, onChange, optional }) {
  const [open, setOpen] = useState(false)
  const [view, setView] = useState(null) // [an, lună 0-11] afișate în calendar
  const box = useRef(null)
  useEffect(() => {
    if (!open) return
    const close = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false) }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [open])
  const base = (value || today()).split('-').map(Number)
  const [vy, vm] = view || [base[0], base[1] - 1]
  const toggle = () => { setView([base[0], base[1] - 1]); setOpen(!open) }
  const move = (k) => { const d = new Date(vy, vm + k, 1); setView([d.getFullYear(), d.getMonth()]) }
  const pick = (day) => { onChange(ev(`${vy}-${p2(vm + 1)}-${p2(day)}`)); setOpen(false) }
  const label = value
    ? new Date(base[0], base[1] - 1, base[2]).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })
    : 'Alege data'
  const first = (new Date(vy, vm, 1).getDay() + 6) % 7 // luni = 0
  const days = new Date(vy, vm + 1, 0).getDate()
  const t = today()
  const zileSapt = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(locale(), { weekday: 'narrow' }))
  return (
    <span className="datesel cal-wrap" ref={box}>
      <button type="button" className={'cal-field' + (value ? '' : ' empty')} onClick={toggle}>
        <CalendarDays size={18} /> <span>{label}</span>
      </button>
      {optional && value && <button type="button" className="btn link cal-clear" onClick={() => onChange(ev(''))} aria-label="Șterge data"><X size={16} /></button>}
      {open && (
        <div className="cal-pop" onClick={(e) => e.preventDefault()}>
          <div className="cal-head">
            <button type="button" className="btn link" onClick={() => move(-1)} aria-label="Luna anterioară"><ChevronLeft size={18} /></button>
            <b>{new Date(vy, vm, 1).toLocaleDateString(locale(), { month: 'long', year: 'numeric' })}</b>
            <button type="button" className="btn link" onClick={() => move(1)} aria-label="Luna următoare"><ChevronRight size={18} /></button>
          </div>
          <div className="cal-grid">
            {zileSapt.map((z, i) => <i key={'h' + i}>{z}</i>)}
            {Array.from({ length: first }, (_, i) => <span key={'g' + i} />)}
            {Array.from({ length: days }, (_, i) => {
              const ds = `${vy}-${p2(vm + 1)}-${p2(i + 1)}`
              return <button type="button" key={i} className={(ds === value ? 'on' : '') + (ds === t ? ' today' : '')} onClick={() => pick(i + 1)}>{i + 1}</button>
            })}
          </div>
        </div>
      )}
    </span>
  )
}

// value 'HH:MM'
export function TimeSel({ value, onChange }) {
  const [h, mi] = (value || '09:00').split(':')
  const min = [...new Set([...Array.from({ length: 12 }, (_, i) => p2(i * 5)), mi])].sort()
  return (
    <span className="datesel">
      <select value={h} onChange={(e) => onChange(ev(`${e.target.value}:${mi}`))} aria-label="Ora">
        {Array.from({ length: 24 }, (_, i) => <option key={i} value={p2(i)}>{p2(i)}</option>)}
      </select>
      <b>:</b>
      <select value={mi} onChange={(e) => onChange(ev(`${h}:${e.target.value}`))} aria-label="Minutul">
        {min.map((x) => <option key={x} value={x}>{x}</option>)}
      </select>
    </span>
  )
}

// value 'YYYY-MM-DDTHH:MM' sau ''
export function DateTimeSel({ value, onChange }) {
  const [dt, tm] = (value || '').split('T')
  return (
    <span className="datesel wrap">
      <DateSel optional value={dt || ''} onChange={(e) => onChange(ev(e.target.value ? `${e.target.value}T${tm || '23:59'}` : ''))} />
      {value && <TimeSel value={tm} onChange={(e) => onChange(ev(`${dt}T${e.target.value}`))} />}
    </span>
  )
}
