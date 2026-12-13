// Ghicește titlul cântării din partitură: textul cel mai mare din partea de sus a primei pagini.
// PDF cu text → direct din text; PDF scanat / poză → OCR (Tesseract, în telefon, gratuit).
// Tot ce trebuie (motor + limba română) e găzduit de aplicație și se descarcă doar la prima folosire.
import * as pdfjs from 'pdfjs-dist'
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import ocrWorker from 'tesseract.js/dist/worker.min.js?url'
import ocrCore from 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url'

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorker
const abs = (p) => new URL(p, location.href).href

export async function titleFromPdf(file) {
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
  const page = await pdf.getPage(1)
  const vp = page.getViewport({ scale: 1 })
  const tc = await page.getTextContent()
  const items = tc.items
    .filter((i) => i.str?.trim())
    .map((i) => ({ s: i.str.trim(), size: Math.hypot(i.transform[2], i.transform[3]), y: vp.height - i.transform[5] }))
    .filter((i) => i.y < vp.height * 0.4)
  if (items.length) {
    const max = Math.max(...items.map((i) => i.size))
    const t = clean(items.filter((i) => i.size > max * 0.85).sort((a, b) => a.y - b.y).map((i) => i.s).join(' '))
    if (t.length >= 3) return t
  }
  // fără text: randăm partea de sus și citim cu OCR
  const scale = Math.min(3, 1600 / vp.width)
  const v = page.getViewport({ scale })
  const c = document.createElement('canvas')
  c.width = Math.round(v.width)
  c.height = Math.round(v.height * 0.35)
  await page.render({ canvas: c, viewport: v }).promise
  return titleFromCanvas(c)
}

let workerP = null
function getWorker() {
  if (!workerP) {
    workerP = import('tesseract.js').then(({ createWorker }) =>
      createWorker('ron', 1, {
        workerPath: abs(ocrWorker),
        corePath: abs(ocrCore),
        langPath: abs('./tesseract'),
      }),
    )
    workerP.catch(() => (workerP = null))
  }
  return workerP
}

async function titleFromCanvas(c) {
  const w = await getWorker()
  const { data } = await w.recognize(c, {}, { blocks: true })
  const lines = (data.blocks || []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines))
    .map((l) => ({ s: clean(l.text), h: l.bbox.y1 - l.bbox.y0, conf: l.confidence }))
    .filter((l) => l.conf > 40 && (l.s.match(/\p{L}/gu) || []).length >= 3)
  if (!lines.length) return ''
  const max = Math.max(...lines.map((l) => l.h))
  return lines.find((l) => l.h >= max * 0.9)?.s || ''
}

function clean(s) {
  s = s.replace(/\s+/g, ' ').replace(/^[^\p{L}\d]+|[^\p{L}\d!?)]+$/gu, '').trim()
  // TITLU MARE → Titlu mare
  if (s.length > 3 && s === s.toUpperCase()) s = s.charAt(0) + s.slice(1).toLowerCase()
  return s.slice(0, 120)
}
