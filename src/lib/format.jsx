// Text formatat în chat, ca în WhatsApp: *negrită*, _cursivă_, ~tăiat~, linkuri care se pot apăsa
const RX = /(\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~|https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/g
const TAG = { '*': 'b', _: 'i', '~': 's' }

export function Formatted({ text }) {
  return fmt(text || '', 'f')
}
function fmt(t, k) {
  const out = []
  let last = 0
  for (const m of t.matchAll(RX)) {
    if (m.index > last) out.push(t.slice(last, m.index))
    const s = m[0]
    const key = k + '-' + m.index
    if (/^https?:/.test(s)) out.push(<a key={key} href={s} target="_blank" rel="noopener noreferrer">{s}</a>)
    else {
      const Tag = TAG[s[0]]
      out.push(<Tag key={key}>{fmt(s.slice(1, -1), key)}</Tag>)
    }
    last = m.index + s.length
  }
  if (last < t.length) out.push(t.slice(last))
  return out
}

// Pune semnele în jurul textului selectat din câmpul de scris
export function wrap(el, mark, text, setText) {
  const a = el?.selectionStart ?? text.length
  const b = el?.selectionEnd ?? text.length
  const sel = text.slice(a, b)
  const next = text.slice(0, a) + mark + sel + mark + text.slice(b)
  setText(next)
  requestAnimationFrame(() => {
    el?.focus()
    el?.setSelectionRange(a + 1, b + 1)
  })
}
