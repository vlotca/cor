// Limba aplicației: română (textele din cod), engleză sau spaniolă.
// Traducem direct textele afișate (noduri de text și placeholder/aria-label/title), fără să atingem componentele.
import { DICT } from './dict'

export const LANGS = [['ro', 'Română'], ['en', 'English'], ['es', 'Español']]
export const getLang = () => localStorage.getItem('lang') || 'ro'
export const locale = () => ({ ro: 'ro-RO', en: 'en-GB', es: 'es-ES' })[getLang()]
export function setLang(l) {
  localStorage.setItem('lang', l)
  location.reload()
}

const ATTRS = ['placeholder', 'aria-label', 'title', 'alt']
let exact, rules

function build(i) {
  exact = new Map()
  rules = []
  for (const row of DICT) {
    if (!row[i]) continue
    if (row[0].includes('{}')) {
      const re = new RegExp('^' + row[0].split('{}').map((s) => s.replace(/[.*+?^$()|[\]\\]/g, '\\$&')).join('(.+?)') + '$', 's')
      rules.push([re, row[i]])
    } else exact.set(row[0], row[i])
  }
}

// ctx: același cuvânt românesc cu alt înțeles (data-ctx pe element) → rândul „text|ctx” din dicționar
export function tr(s, ctx) {
  if (!exact) return s
  const t = s.trim()
  if (!t) return s
  let out = (ctx && exact.get(t + '|' + ctx)) || exact.get(t)
  if (out === undefined) {
    for (const [re, to] of rules) {
      const m = t.match(re)
      if (m) {
        let k = 1
        out = to.replace(/\{\}/g, () => tr(m[k++]))
        break
      }
    }
  }
  if (out === undefined || out === t) return s
  return s.replace(t, out)
}

function walk(root) {
  if (root.nodeType === 3) {
    const v = tr(root.nodeValue, root.parentElement?.dataset.ctx)
    if (v !== root.nodeValue) root.nodeValue = v
    return
  }
  if (root.nodeType !== 1) return
  // Textul scris de oameni (anunțuri, note, chat, versuri, coduri) rămâne cum e
  if (root.classList.contains('pre') || root.classList.contains('lyrics') || root.classList.contains('code')) return
  if (root.isContentEditable || root.tagName === 'TEXTAREA' || root.tagName === 'SCRIPT' || root.tagName === 'STYLE') return
  for (const a of ATTRS) {
    const v = root.getAttribute(a)
    if (v) {
      const n = tr(v)
      if (n !== v) root.setAttribute(a, n)
    }
  }
  for (let c = root.firstChild; c; c = c.nextSibling) walk(c)
}

export function startI18n() {
  const i = { en: 1, es: 2 }[getLang()]
  document.documentElement.lang = getLang()
  // pentru notificări (service worker-ul nu vede localStorage)
  if (window.caches) caches.open('cor-limba').then((c) => c.put('./limba', new Response(getLang()))).catch(() => {})
  if (!i) return
  build(i)
  walk(document.body)
  new MutationObserver((ms) => {
    for (const m of ms) {
      if (m.type === 'characterData') { if (!m.target.parentElement?.closest('.pre, .lyrics, .code')) walk(m.target) }
      else if (m.type === 'attributes') walk(m.target)
      else m.addedNodes.forEach((n) => { if (!(n.parentElement || m.target).closest?.('.pre, .lyrics, .code')) walk(n) })
    }
  }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS })
}
