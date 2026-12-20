// Selector propriu de dată/oră: listele arată textele în limba aplicației
// (inputurile native date/time folosesc limba telefonului).
import { locale } from './i18n'

const p2 = (n) => String(n).padStart(2, '0')
const today = () => { const d = new Date(); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}` }
const LUNI = Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleDateString(locale(), { month: 'long' }))
const ev = (value) => ({ target: { value } })

// value 'YYYY-MM-DD' sau '' (doar cu optional)
export function DateSel({ value, onChange, optional, required }) {
  const [y, m, d] = (value || '').split('-').map(Number)
  const put = (k, v) => {
    if (v === '') return onChange(ev(''))
    const [yy, mm, dd] = (value || today()).split('-').map(Number)
    const o = { y: yy, m: mm, d: dd, [k]: Number(v) }
    o.d = Math.min(o.d, new Date(o.y, o.m, 0).getDate())
    onChange(ev(`${o.y}-${p2(o.m)}-${p2(o.d)}`))
  }
  const y0 = new Date().getFullYear()
  const ani = [...new Set([y || y0, y0 - 1, y0, y0 + 1, y0 + 2, y0 + 3])].sort()
  const zile = new Date(y || y0, m || 1, 0).getDate()
  const gol = optional && !value
  return (
    <span className="datesel">
      <select value={gol ? '' : d} onChange={(e) => put('d', e.target.value)} required={required} aria-label="Ziua">
        {optional && <option value="">Ziua</option>}
        {Array.from({ length: zile }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
      </select>
      <select value={gol ? '' : m} onChange={(e) => put('m', e.target.value)} required={required} aria-label="Luna">
        {optional && <option value="">Luna</option>}
        {LUNI.map((n, i) => <option key={i} value={i + 1}>{n}</option>)}
      </select>
      <select value={gol ? '' : y} onChange={(e) => put('y', e.target.value)} required={required} aria-label="Anul">
        {optional && <option value="">Anul</option>}
        {ani.map((a) => <option key={a} value={a}>{a}</option>)}
      </select>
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
