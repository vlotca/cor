// Scanare partituri în browser, fără servicii externe:
// încărcare poză → detectare margini foaie → corectare perspectivă → curățare (alb-negru fără umbre) → PDF.

const MAX_SRC = 2400 // latura lungă a pozei de lucru (destul pentru ~200 dpi pe A4)

export async function loadImage(file) {
  let bmp
  try {
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    bmp = await new Promise((res, rej) => {
      const img = new Image()
      img.onload = () => res(img)
      img.onerror = () => rej(new Error('Nu pot citi poza'))
      img.src = URL.createObjectURL(file)
    })
  }
  const w0 = bmp.width, h0 = bmp.height
  const k = Math.min(1, MAX_SRC / Math.max(w0, h0))
  const c = canvas(Math.round(w0 * k), Math.round(h0 * k))
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close?.()
  return c
}

export function canvas(w, h) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

// ─── Detectarea foii: cel mai mare petic luminos → înfășurătoare convexă → patrulater de arie maximă ───
export function detectQuad(src) {
  const S = 360
  const k = Math.min(1, S / Math.max(src.width, src.height))
  const w = Math.max(8, Math.round(src.width * k)), h = Math.max(8, Math.round(src.height * k))
  const sm = canvas(w, h)
  const cx = sm.getContext('2d', { willReadFrequently: true })
  cx.drawImage(src, 0, 0, w, h)
  const d = cx.getImageData(0, 0, w, h).data
  let g = new Uint8Array(w * h)
  for (let i = 0; i < w * h; i++) g[i] = (d[i * 4] * 77 + d[i * 4 + 1] * 150 + d[i * 4 + 2] * 29) >> 8
  g = boxBlur(g, w, h, 3) // notele și portativele se estompează, rămâne foaia albă
  const fallback = defaultQuad(src.width, src.height)
  const lab = new Int32Array(w * h)
  const stack = new Int32Array(w * h)

  // încercăm mai multe praguri (umbrele pot împărți foaia în două) și păstrăm patrulaterul
  // ale cărui laturi stau pe contururi clare foaie/masă
  const t0 = otsu(g)
  let sl = 0, nl = 0
  for (const v of g) if (v > t0) { sl += v; nl++ }
  const light = nl ? sl / nl : 255
  const ts = [t0 + (light - t0) / 3, t0, ...[0.85, 0.72, 0.6, 0.5, 0.4, 0.3].map((f) => t0 * f)]
  let best = null
  for (const t of ts) {
    const q = candidate(g, w, h, t, lab, stack)
    const fr = area(q) / (w * h)
    const sc = edgeScore(g, w, h, q) * Math.sqrt(fr)
    if (!best || sc > best.sc) best = { q, sc }
  }
  if (!best) return fallback
  return orderQuad(best.q.map(([x, y]) => [x / k, y / k]))
}

function candidate(g, w, h, t, lab, stack) {
  let m = new Uint8Array(w * h)
  for (let i = 0; i < w * h; i++) m[i] = g[i] > t ? 1 : 0
  m = morph(morph(m, w, h, 3, 1), w, h, 3, 0) // închidere: unește fâșiile dintre portative
  // cea mai mare componentă luminoasă
  lab.fill(0)
  let best = 0, bestN = 0, id = 0
  for (let s = 0; s < w * h; s++) {
    if (!m[s] || lab[s]) continue
    id++
    let n = 0, sp = 0
    stack[sp++] = s
    lab[s] = id
    while (sp) {
      const p = stack[--sp]
      n++
      const x = p % w
      if (x > 0 && m[p - 1] && !lab[p - 1]) { lab[p - 1] = id; stack[sp++] = p - 1 }
      if (x < w - 1 && m[p + 1] && !lab[p + 1]) { lab[p + 1] = id; stack[sp++] = p + 1 }
      if (p >= w && m[p - w] && !lab[p - w]) { lab[p - w] = id; stack[sp++] = p - w }
      if (p < w * h - w && m[p + w] && !lab[p + w]) { lab[p + w] = id; stack[sp++] = p + w }
    }
    if (n > bestN) { bestN = n; best = id }
  }
  if (bestN < w * h * 0.12) return null
  // marginile stânga/dreapta pe fiecare rând → înfășurătoare convexă
  const pts = []
  for (let y = 0; y < h; y++) {
    let a = -1, b = -1
    for (let x = 0; x < w; x++) if (lab[y * w + x] === best) { if (a < 0) a = x; b = x }
    if (a >= 0) pts.push([a, y], [b + 1, y + 1])
  }
  const hull = convexHull(pts)
  if (hull.length < 4) return null
  const q = orderQuad(bestQuad(hull))
  if (area(q) < w * h * 0.12) return null
  return q
}

// cât de clar e conturul de-a lungul laturilor (luminos înăuntru, închis afară);
// laturile lipite de marginea pozei (foaie tăiată de cadru) nu contează
function edgeScore(g, w, h, q) {
  const c = q.reduce((s, p) => [s[0] + p[0] / 4, s[1] + p[1] / 4], [0, 0])
  let sum = 0, n = 0
  for (let i = 0; i < 4; i++) {
    const a = q[i], b = q[(i + 1) % 4]
    const L = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (L < 4) continue
    let nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2
    if (nx * (c[0] - mx) + ny * (c[1] - my) < 0) { nx = -nx; ny = -ny } // normala spre interior
    for (let j = 1; j < 20; j++) {
      const x = a[0] + ((b[0] - a[0]) * j) / 20, y = a[1] + ((b[1] - a[1]) * j) / 20
      const xo = Math.round(x - nx * 5), yo = Math.round(y - ny * 5)
      const xi = Math.round(x + nx * 5), yi = Math.round(y + ny * 5)
      if (xo < 0 || yo < 0 || xo >= w || yo >= h) continue
      if (xi < 0 || yi < 0 || xi >= w || yi >= h) continue
      sum += Math.max(0, g[yi * w + xi] - g[yo * w + xo])
      n++
    }
  }
  return n ? sum / n : 4
}

export const defaultQuad = (w, h) => {
  const m = Math.round(Math.min(w, h) * 0.04)
  return [[m, m], [w - m, m], [w - m, h - m], [m, h - m]]
}

function boxBlur(a, w, h, r) {
  const t = new Uint8Array(w * h), o = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    let s = 0
    for (let x = -r; x <= r; x++) s += a[y * w + clamp(x, 0, w - 1)]
    for (let x = 0; x < w; x++) {
      t[y * w + x] = s / (2 * r + 1)
      s += a[y * w + clamp(x + r + 1, 0, w - 1)] - a[y * w + clamp(x - r, 0, w - 1)]
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0
    for (let y = -r; y <= r; y++) s += t[clamp(y, 0, h - 1) * w + x]
    for (let y = 0; y < h; y++) {
      o[y * w + x] = s / (2 * r + 1)
      s += t[clamp(y + r + 1, 0, h - 1) * w + x] - t[clamp(y - r, 0, h - 1) * w + x]
    }
  }
  return o
}

function otsu(g) {
  const hist = new Float64Array(256)
  for (const v of g) hist[v]++
  const n = g.length
  let sum = 0
  for (let i = 0; i < 256; i++) sum += i * hist[i]
  let sB = 0, wB = 0, best = 0, t = 128
  for (let i = 0; i < 256; i++) {
    wB += hist[i]
    if (!wB) continue
    const wF = n - wB
    if (!wF) break
    sB += i * hist[i]
    const mB = sB / wB, mF = (sum - sB) / wF
    const v = wB * wF * (mB - mF) ** 2
    if (v > best) { best = v; t = i }
  }
  return t
}

// dilatare (val=1) sau eroziune (val=0) cu pătrat de rază r
function morph(m, w, h, r, val) {
  const t = new Uint8Array(w * h), o = new Uint8Array(w * h)
  const hit = val ? 1 : 0
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let v = 1 - hit
      for (let k = Math.max(0, x - r); k <= Math.min(w - 1, x + r); k++) if (m[y * w + k] === hit) { v = hit; break }
      t[y * w + x] = v
    }
  for (let x = 0; x < w; x++)
    for (let y = 0; y < h; y++) {
      let v = 1 - hit
      for (let k = Math.max(0, y - r); k <= Math.min(h - 1, y + r); k++) if (t[k * w + x] === hit) { v = hit; break }
      o[y * w + x] = v
    }
  return o
}

function convexHull(p) {
  p = p.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const lo = [], up = []
  for (const q of p) {
    while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop()
    lo.push(q)
  }
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i]
    while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop()
    up.push(q)
  }
  return lo.slice(0, -1).concat(up.slice(0, -1))
}

const area = (q) => Math.abs(q.reduce((s, a, i) => { const b = q[(i + 1) % q.length]; return s + a[0] * b[1] - b[0] * a[1] }, 0)) / 2

// patrulater cu vârfuri pe înfășurătoare, de arie (aproape) maximă: pornim de la extreme și îmbunătățim
function bestQuad(hull) {
  const n = hull.length
  const ext = (f) => hull.reduce((bi, p, i) => (f(p) > f(hull[bi]) ? i : bi), 0)
  let idx = [ext(([x, y]) => -x - y), ext(([x, y]) => x - y), ext(([x, y]) => x + y), ext(([x, y]) => -x + y)]
  idx = [...new Set(idx)]
  while (idx.length < 4) idx.push((idx[idx.length - 1] + Math.floor(n / 4)) % n)
  idx.sort((a, b) => a - b)
  for (let it = 0, better = true; better && it < 20; it++) {
    better = false
    for (let j = 0; j < 4; j++) {
      const cur = area(idx.map((i) => hull[i]))
      for (let c = 0; c < n; c++) {
        if (idx.includes(c)) continue
        const t = idx.slice()
        t[j] = c
        t.sort((a, b) => a - b)
        if (area(t.map((i) => hull[i])) > cur + 1e-6) { idx = t; better = true; break }
      }
    }
  }
  return idx.map((i) => hull[i])
}

// ordine: sus-stânga, sus-dreapta, jos-dreapta, jos-stânga
export function orderQuad(q) {
  const c = q.reduce((s, p) => [s[0] + p[0] / 4, s[1] + p[1] / 4], [0, 0])
  const s = q.slice().sort((a, b) => Math.atan2(a[1] - c[1], a[0] - c[0]) - Math.atan2(b[1] - c[1], b[0] - c[0]))
  // după unghi: începem cu cel mai apropiat de sus-stânga
  const tl = s.reduce((bi, p, i) => (p[0] + p[1] < s[bi][0] + s[bi][1] ? i : bi), 0)
  return [0, 1, 2, 3].map((i) => s[(tl + i) % 4])
}

// ─── Perspectivă ───
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])

// omografie care duce (u,v) din dreptunghiul w×h în patrulaterul q
function homography(w, h, q) {
  const from = [[0, 0], [w, 0], [w, h], [0, h]]
  const A = [], B = []
  for (let i = 0; i < 4; i++) {
    const [u, v] = from[i], [x, y] = q[i]
    A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]); B.push(x)
    A.push([0, 0, 0, u, v, 1, -u * y, -v * y]); B.push(y)
  }
  // eliminare Gauss
  for (let c = 0; c < 8; c++) {
    let p = c
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r
    ;[A[c], A[p]] = [A[p], A[c]]
    ;[B[c], B[p]] = [B[p], B[c]]
    for (let r = 0; r < 8; r++) {
      if (r === c) continue
      const f = A[r][c] / A[c][c]
      for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k]
      B[r] -= f * B[c]
    }
  }
  return B.map((b, i) => b / A[i][i])
}

export function warp(src, q) {
  let w = (dist(q[0], q[1]) + dist(q[3], q[2])) / 2
  let h = (dist(q[0], q[3]) + dist(q[1], q[2])) / 2
  // partiturile sunt aproape mereu A4: dacă proporția e apropiată, o fixăm exact (perspectiva o deformează puțin)
  const A4 = Math.SQRT2, r = h / w
  if (Math.abs(r / A4 - 1) < 0.14) h = w * A4
  else if (Math.abs(r * A4 - 1) < 0.14) w = h * A4
  const k = Math.min(1, MAX_SRC / Math.max(w, h))
  w = Math.max(1, Math.round(w * k))
  h = Math.max(1, Math.round(h * k))
  const [a, b, c, d, e, f, g, hh] = homography(w, h, q)
  const sw = src.width, sh = src.height
  const sd = src.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, sw, sh).data
  const out = canvas(w, h)
  const ox = out.getContext('2d')
  const od = ox.createImageData(w, h)
  const o = od.data
  for (let v = 0; v < h; v++) {
    for (let u = 0; u < w; u++) {
      const z = g * u + hh * v + 1
      let x = (a * u + b * v + c) / z, y = (d * u + e * v + f) / z
      x = clamp(x, 0, sw - 1.001)
      y = clamp(y, 0, sh - 1.001)
      const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0
      const i00 = (y0 * sw + x0) * 4, i10 = i00 + 4, i01 = i00 + sw * 4, i11 = i01 + 4
      const oi = (v * w + u) * 4
      for (let ch = 0; ch < 3; ch++) {
        const top = sd[i00 + ch] + (sd[i10 + ch] - sd[i00 + ch]) * fx
        const bot = sd[i01 + ch] + (sd[i11 + ch] - sd[i01 + ch]) * fx
        o[oi + ch] = top + (bot - top) * fy
      }
      o[oi + 3] = 255
    }
  }
  ox.putImageData(od, 0, 0)
  return out
}

// ─── Curățare: scoatem umbrele împărțind la fundalul estimat (foaia albă), apoi contrast ───
// mod: 'bw' alb-negru, 'gray' gri, 'color' culoare
export function enhance(c, mode = 'bw') {
  const w = c.width, h = c.height
  const ctx = c.getContext('2d', { willReadFrequently: true })
  const img = ctx.getImageData(0, 0, w, h)
  const d = img.data
  const L = new Uint8Array(w * h)
  for (let i = 0; i < w * h; i++) L[i] = (d[i * 4] * 77 + d[i * 4 + 1] * 150 + d[i * 4 + 2] * 29) >> 8

  // fundal: maximul pe blocuri (hârtia e cea mai luminoasă), lărgit și netezit
  const B = Math.max(8, Math.round(Math.max(w, h) / 90))
  const gw = Math.ceil(w / B), gh = Math.ceil(h / B)
  let grid = new Float32Array(gw * gh)
  for (let gy = 0; gy < gh; gy++)
    for (let gx = 0; gx < gw; gx++) {
      // percentila ~90 din bloc (mai stabilă decât maximul la reflexii)
      const hist = new Uint16Array(256)
      let n = 0
      for (let y = gy * B; y < Math.min(h, gy * B + B); y += 2)
        for (let x = gx * B; x < Math.min(w, gx * B + B); x += 2) { hist[L[y * w + x]]++; n++ }
      let acc = 0, v = 255
      for (let k = 255; k >= 0; k--) { acc += hist[k]; if (acc >= n * 0.1) { v = k; break } }
      grid[gy * gw + gx] = v
    }
  grid = gridMax(grid, gw, gh, 2) // acoperă titluri și note groase
  grid = gridBlur(gridBlur(grid, gw, gh, 2), gw, gh, 2)

  const [lo, hi, gam] = mode === 'bw' ? [0.5, 0.86, 1.4] : mode === 'gray' ? [0.12, 0.93, 1.1] : [0.08, 0.95, 1]
  const lut = new Uint8Array(1025) // raport 0..1 (×1024) → valoare
  for (let i = 0; i <= 1024; i++) {
    const t = clamp((i / 1024 - lo) / (hi - lo), 0, 1)
    lut[i] = Math.round(255 * Math.pow(t, gam))
  }
  for (let y = 0; y < h; y++) {
    const fy = clamp((y + 0.5) / B - 0.5, 0, gh - 1)
    const y0 = fy | 0, y1 = Math.min(gh - 1, y0 + 1), ty = fy - y0
    for (let x = 0; x < w; x++) {
      const fx = clamp((x + 0.5) / B - 0.5, 0, gw - 1)
      const x0 = fx | 0, x1 = Math.min(gw - 1, x0 + 1), tx = fx - x0
      const top = grid[y0 * gw + x0] + (grid[y0 * gw + x1] - grid[y0 * gw + x0]) * tx
      const bot = grid[y1 * gw + x0] + (grid[y1 * gw + x1] - grid[y1 * gw + x0]) * tx
      const bg = Math.max(40, top + (bot - top) * ty)
      const i = y * w + x, p = i * 4
      if (mode === 'color') {
        for (let ch = 0; ch < 3; ch++) d[p + ch] = lut[Math.min(1024, Math.round((d[p + ch] / bg) * 1024))]
      } else {
        const v = lut[Math.min(1024, Math.round((L[i] / bg) * 1024))]
        d[p] = d[p + 1] = d[p + 2] = v
      }
    }
  }
  const out = canvas(w, h)
  out.getContext('2d').putImageData(img, 0, 0)
  return out
}

function gridMax(g, w, h, r) {
  const o = new Float32Array(w * h)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let m = 0
      for (let j = Math.max(0, y - r); j <= Math.min(h - 1, y + r); j++)
        for (let i = Math.max(0, x - r); i <= Math.min(w - 1, x + r); i++) m = Math.max(m, g[j * w + i])
      o[y * w + x] = m
    }
  return o
}
function gridBlur(g, w, h, r) {
  const o = new Float32Array(w * h)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let s = 0, n = 0
      for (let j = Math.max(0, y - r); j <= Math.min(h - 1, y + r); j++)
        for (let i = Math.max(0, x - r); i <= Math.min(w - 1, x + r); i++) { s += g[j * w + i]; n++ }
      o[y * w + x] = s / n
    }
  return o
}

export function rotate(c, quarter) {
  quarter = ((quarter % 4) + 4) % 4
  if (!quarter) return c
  const out = quarter % 2 ? canvas(c.height, c.width) : canvas(c.width, c.height)
  const x = out.getContext('2d')
  x.translate(out.width / 2, out.height / 2)
  x.rotate((quarter * Math.PI) / 2)
  x.drawImage(c, -c.width / 2, -c.height / 2)
  return out
}

export const toBlob = (c, q = 0.82) => new Promise((res) => c.toBlob(res, 'image/jpeg', q))

// ─── PDF minimal: o pagină pe imagine JPEG, lățime A4, înălțimea după proporția pozei ───
export async function makePdf(pages) {
  const enc = new TextEncoder()
  const parts = []
  const offsets = []
  let len = 0
  const push = (x) => {
    const b = typeof x === 'string' ? enc.encode(x) : x
    parts.push(b)
    len += b.length
  }
  const obj = (n, body) => {
    offsets[n] = len
    push(`${n} 0 obj\n`)
    for (const b of [].concat(body)) push(b)
    push('\nendobj\n')
  }
  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n')
  const N = pages.length
  const kids = pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>')
  obj(2, `<< /Type /Pages /Kids [${kids}] /Count ${N} >>`)
  for (let i = 0; i < N; i++) {
    const { blob, w, h } = pages[i]
    const jpg = new Uint8Array(await blob.arrayBuffer())
    const pw = 595.28, ph = +((pw * h) / w).toFixed(2)
    const n = 3 + i * 3
    obj(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im0 ${n + 2} 0 R >> >> /Contents ${n + 1} 0 R >>`)
    const cs = `q ${pw} 0 0 ${ph} 0 0 cm /Im0 Do Q`
    obj(n + 1, `<< /Length ${cs.length} >>\nstream\n${cs}\nendstream`)
    obj(n + 2, [`<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`, jpg, '\nendstream'])
  }
  const xref = len
  const total = 3 + N * 3
  let x = `xref\n0 ${total}\n0000000000 65535 f \n`
  for (let i = 1; i < total; i++) x += String(offsets[i]).padStart(10, '0') + ' 00000 n \n'
  push(x + `trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
  return new Blob(parts, { type: 'application/pdf' })
}

function clamp(v, a, b) {
  return v < a ? a : v > b ? b : v
}
