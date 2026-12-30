// Notele unei voci, desenate din MIDI, câte un rând pe ecran. Unitatea de lucru: un spațiu de portativ (sp).
import { GLIFE } from './glife'

const P = {}
const glifa = (k) => (P[k] ||= new Path2D(GLIFE[k]))
const mod = (a, b) => ((a % b) + b) % b
const TREAPTA = [0, 2, 4, 5, 7, 9, 11]
const CHEI = { sol: { g: 'cheieSol', jos: 30, linie: 1 }, sol8: { g: 'cheieSol8', jos: 23, linie: 1 }, fa: { g: 'cheieFa', jos: 18, linie: 3 } }
// Vocea necunoscută: cheia după înălțimea medie a notelor
const cheiaVocii = ({ voce, note }) => (voce ? { T: 'sol8', B: 'fa' }[voce] || 'sol' : note.reduce((a, n) => a + n[2], 0) / note.length < 57 ? 'fa' : 'sol')

// Scrierea notei (diez sau bemol) după armură: 12 trepte pe cercul cvintelor în jurul tonalității
function scrie(midi, k) {
  const f = k - 3 + mod(midi * 7 - (k - 3), 12)
  const lit = mod(f * 4, 7), alt = Math.floor((f + 1) / 7)
  return { lit, alt, pas: ((midi - alt - TREAPTA[lit]) / 12 - 1) * 7 + lit }
}
const altArmura = (lit, k) => { for (let f = k - 1; f < k + 6; f++) if (mod(f * 4, 7) === lit) return Math.floor((f + 1) / 7) }

// Fără armură în MIDI: se alege tonalitatea cu cele mai puține note străine
function ghiceste(voci) {
  const h = Array(12).fill(0)
  voci.forEach((v) => v.note.forEach(([, d, m]) => { h[m % 12] += d }))
  let best = 0, max = -1
  for (const k of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6]) {
    let s = 0
    for (let f = k - 1; f < k + 6; f++) s += h[mod(f * 7, 12)]
    if (s > max * 1.0001) { max = s; best = k }
  }
  return best
}

const VAL = [[4, 1, 0], [3, 2, 1], [2, 2, 0], [1.5, 4, 1], [1, 4, 0], [0.75, 8, 1], [0.5, 8, 0], [0.25, 16, 0]]
// Împarte o durată (în pătrimi) în valori care se pot scrie, ținând cont de locul în măsură
function valori(p, d, pauza, ternar) {
  const out = []
  while (d > 0.01) {
    const v = VAL.find(([q, , pct]) => {
      if (q > d + 0.01) return false
      const b = pct ? q / 1.5 : q
      if (pct && pauza && !ternar) return false
      if (ternar && pct) return mod(p, 1.5) < 0.01 || b < 1
      return mod(p, b) < 0.01 || (!pauza && b <= 1 && mod(p, b / 2) < 0.01)
    }) || VAL[7]
    out.push([p, v])
    p += v[0]; d -= v[0]
  }
  return out
}

// Codițe: direcția după nota cea mai depărtată de linia din mijloc
function codite({ ev, grupe }) {
  const directie = (l) => { const p = l.flatMap((e) => e.cap.map((h) => h.poz - 4)); return Math.max(...p) + Math.min(...p) < 0 ? 1 : -1 }
  for (const e of ev) if (e.cap && e.fel > 1) { e.sus = directie([e]); const c0 = e.cap[0].poz / 2, c1 = e.cap.at(-1).poz / 2; e.varf = e.sus > 0 ? Math.max(c1 + 3.5, 2) : Math.min(c0 - 3.5, 2) }
  for (const g of grupe) {
    if (g.e.length < 2) continue
    const s = directie(g.e), A = g.e[0], Z = g.e.at(-1)
    const baza = (e) => (s > 0 ? e.cap.at(-1).poz : e.cap[0].poz) / 2
    const panta = Math.max(-1, Math.min(1, (baza(Z) - baza(A)) / 2)) / (Z.x - A.x)
    let c0 = s > 0 ? -99 : 99
    for (const e of g.e) { const v = baza(e) + s * 3.2 - panta * (e.x - A.x); c0 = s > 0 ? Math.max(c0, v) : Math.min(c0, v) }
    for (const e of g.e) { e.sus = s; e.varf = c0 + panta * (e.x - A.x); e.grup = g }
    g.s = s; g.panta = panta
  }
}

function oVoce(c, iv) {
  const { ppq } = c, voce = c.voci[iv], cheie = CHEI[cheiaVocii(voce)]
  const grila = ppq / 4, rot = (t) => Math.round(t / grila) * grila
  const ms = c.masuri.length ? c.masuri : [[0, 4, 4]]
  const ks = c.armuri.length ? c.armuri : [[0, ghiceste(c.voci)]]
  const la = (l, t) => l.findLast((x) => x[0] <= t) || l[0]
  const sfarsit = Math.max(...c.voci.flatMap((v) => v.note.map((n) => n[0] + n[1])))

  // Note simultane în aceeași voce = un acord; o notă se termină cel târziu când începe următoarea
  const ac = []
  for (const [t, d, m] of voce.note) {
    const a = rot(t), z = Math.max(a + grila, rot(t + d)), u = ac.at(-1)
    if (u && u.a === a) { u.m.push(m); u.z = Math.max(u.z, z) } else { if (u) u.z = Math.min(u.z, a); ac.push({ a, z, m: [m] }) }
  }

  const ev = [], bare = [], semne = [], mas = [], grupe = []
  let x = 0, i = 0, t = 0, nr = 0, kAnt = null, mAnt = ''
  while (t < sfarsit) {
    const [, num, den] = la(ms, t), k = la(ks, t)[1], lung = (num * 4 / den) * ppq
    // o măsură scurtă înainte de schimbarea măsurii (anacruză)
    const urm = ms.find((q) => q[0] > t), T = urm ? Math.min(t + lung, urm[0]) : t + lung
    const ternar = den === 8 && num % 3 === 0
    nr++
    const m0 = { x, tick: t, k }
    mas.push(m0)
    if (nr > 1) { bare.push({ x, nr }); x += 1.2 }
    if (kAnt !== null && k !== kAnt) { semne.push({ x, k, vechi: kAnt }); x += Math.max(Math.abs(k), k ? 0 : Math.abs(kAnt)) + 0.8 }
    m0.dupa = x
    if (num + '/' + den !== mAnt) { semne.push({ x, num, den }); x += 2.6 }
    kAnt = k; mAnt = num + '/' + den

    const buc = []
    let p = t
    while (p < T) {
      while (i < ac.length && ac[i].z <= p) i++
      const n = ac[i]
      if (n && n.a <= p) { const z = Math.min(n.z, T); buc.push({ p, z, n }); p = z } else { const z = Math.min(n ? n.a : T, T); buc.push({ p, z }); p = z }
    }
    const stare = {}
    let grup = null
    for (const b of buc) {
      const intreaga = !b.n && b.p === t && b.z === T
      const vs = intreaga ? [[0, [4, 1, 0]]] : valori((b.p - t) / ppq, (b.z - b.p) / ppq, !b.n, ternar)
      vs.forEach(([q, [dq, fel, pct]], j) => {
        const tick = t + q * ppq, d = intreaga ? T - t : dq * ppq
        const e = { tick, fin: tick + d, fel, pct, intreaga }
        let acc = 0
        if (b.n) {
          const leg = j > 0 || b.p > b.n.a
          e.legat = j < vs.length - 1 || b.z < b.n.z
          e.cap = [...new Set(b.n.m)].sort((a, z) => a - z).map((m) => {
            const s = scrie(m, k), vechi = stare[s.pas] ?? altArmura(s.lit, k)
            const arata = !leg && vechi !== s.alt
            if (!leg) stare[s.pas] = s.alt
            if (arata) acc = 1.3
            return { poz: s.pas - cheie.jos, semn: arata ? s.alt : null }
          })
          e.de = b.n.a; e.pana = b.n.z
        }
        else if (ev.at(-1)?.cap && ev.at(-1).fel >= 8) acc = 0.5 // loc pentru steguleț
        x += acc
        e.x = x
        x += intreaga ? 5.5 : Math.max(1.9, 3.2 * (d / ppq) ** 0.6) + (pct ? 0.3 : 0)
        ev.push(e)
        // bare de grupare: optimi și șaisprezecimi din același timp
        const g = Math.floor(q / (ternar ? 1.5 : 1) + 0.001)
        if (b.n && fel >= 8) {
          if (grup && grup.g === g) grup.e.push(e); else grupe.push((grup = { g, e: [e] }))
        } else grup = null
      })
    }
    x += 0.4
    t = T
  }
  bare.push({ x, fin: true })
  return { cheie, nume: voce.voce, ev, bare, semne, mas, grupe, latime: x, sfarsit }
}

// Una sau mai multe voci (iv = lista lor), așezate pe aceleași poziții: ce sună împreună stă unul sub altul
export function aseaza(c, iv) {
  const voci = iv.map((i) => oVoce(c, i)), { bare, semne, mas, sfarsit, latime } = voci[0]
  const ancore = []
  let x = 0
  if (voci.length === 1) voci[0].ev.forEach((e) => ancore.push([e.tick, e.x])), (x = latime)
  else {
    const vechi = mas.map((m) => m.x), noi = [], idx = voci.map(() => 0)
    mas.forEach((m, k) => {
      const t1 = mas[k + 1]?.tick ?? Infinity
      noi.push(x)
      const start = x + (m.dupa - vechi[k])
      // locul cerut de fiecare voce de la nota ei dinainte; câștigă cea care cere mai mult
      const st = voci.map((v) => ({ x: start, vx: v.mas[k].dupa, fin: v.mas[k + 1]?.x ?? v.latime }))
      const puncte = [...new Set(voci.flatMap((v) => v.ev.filter((e) => e.tick >= m.tick && e.tick < t1).map((e) => e.tick)))].sort((a, b) => a - b)
      let ant = -1
      for (const t of puncte) {
        const aici = voci.map((v, j) => (v.ev[idx[j]]?.tick === t ? v.ev[idx[j]] : null))
        const semn = aici.some((e) => e?.cap?.some((h) => h.semn !== null)) ? 1.3 : 0
        x = Math.max(ant < 0 ? 0 : ant + 1.6 + semn, ...aici.map((e, j) => (e ? st[j].x + e.x - st[j].vx : 0)))
        aici.forEach((e, j) => { if (e) { st[j].x = x; st[j].vx = e.x; e.x = x; idx[j]++ } })
        ancore.push([t, x])
        ant = x
      }
      x = Math.max(...st.map((q) => q.x + q.fin - q.vx))
    })
    const muta = (o) => { const k = vechi.findLastIndex((v) => v <= o.x); o.x += noi[k] - vechi[k] }
    bare.forEach((b) => (b.fin ? (b.x = x) : muta(b)))
    semne.forEach(muta)
    mas.forEach((m, k) => { m.dupa += noi[k] - vechi[k]; m.x = noi[k] })
  }
  ancore.push([sfarsit, x])
  const ev = voci.flatMap((v) => v.ev)
  for (const e of ev) if (e.intreaga) e.xf = mas.find((m) => m.tick > e.tick)?.x ?? x
  voci.forEach(codite)
  const { ppq } = c

  // Timpul (secunde) al fiecărui reper, după schimbările de tempo
  const tmp = c.tempo.length ? c.tempo : [[0, 120]]
  const sec = (tick) => {
    let s = 0
    for (let j = 0; j < tmp.length && tmp[j][0] < tick; j++) s += ((Math.min(tick, tmp[j + 1]?.[0] ?? Infinity) - tmp[j][0]) / ppq) * (60 / tmp[j][1])
    return s
  }
  const repere = ancore.map(([k, X]) => [sec(k), X])
  for (const m of mas) m.t = sec(m.tick)
  for (const e of ev) { e.t0 = sec(e.de ?? e.tick); e.t1 = sec(e.pana ?? e.fin) }
  const cauta = (v, c0, c1) => {
    let a = 0, b = repere.length - 1
    if (v <= repere[0][c0]) return repere[0][c1]
    if (v >= repere[b][c0]) return repere[b][c1]
    while (b - a > 1) { const m = (a + b) >> 1; if (repere[m][c0] <= v) a = m; else b = m }
    const A = repere[a], B = repere[b]
    return A[c1] + ((v - A[c0]) / (B[c0] - A[c0])) * (B[c1] - A[c1])
  }
  for (const v of voci) v.grupe = v.grupe.filter((g) => g.e.length > 1)
  return { voci, ev, bare, semne, mas, latime: x, durata: sec(sfarsit), xLa: (s) => cauta(s, 0, 1), secLa: (X) => cauta(X, 1, 0) }
}

const ARM = { 1: [8, 5, 9, 6, 3, 7, 4], [-1]: [4, 7, 3, 6, 2, 5, 1] }
const CAP = 4.6 // cheia, plus câte o unitate pentru fiecare semn din armură

// Mărimea unui spațiu de portativ: destul de mare cât să se citească pe telefon, mai mare pe ecranele late
export const marime = (w, n) => (n > 1 ? Math.max(6.5, Math.min(9.5, w / 90)) : Math.max(7.5, Math.min(11, w / 75)))
const PAS = 11.5 // de la un portativ la următorul
export const inaltime = (w, n) => Math.round(marime(w, n) * (17 + (n - 1) * PAS))

// Împarte cântarea în rânduri de măsuri întregi, cât încap pe lățimea ecranului; fiecare rând umple lățimea
export function randuri(s, w) {
  const lat = w / marime(w, s.voci.length), out = []
  for (let i = 0; i < s.mas.length;) {
    const m = s.mas[i], loc = lat - CAP - Math.abs(m.k) - 0.6
    let j = i + 1
    const fin = (n) => s.mas[n]?.x ?? s.latime
    while (j < s.mas.length && fin(j + 1) - m.dupa <= loc * 1.18) j++ // cel mult 15% mai strâns
    const x1 = fin(j), t1 = s.mas[j]?.t ?? s.durata
    const ultima = Math.max(m.t, ...s.ev.filter((q) => q.x >= m.x && q.x < x1).map((q) => q.t0))
    // Rândul se schimbă puțin înainte de capăt, ca prima notă de dincolo să se vadă la timp
    const devreme = s.mas[j] ? Math.min(0.35, (t1 - ultima) / 2) : 0
    out.push({ x0: m.dupa - 0.01, bara: m.x - 0.01, x1, k: m.k, t0: m.t, t1, pana: t1 - devreme, f: Math.min(loc / (x1 - m.dupa), 1.7), st: CAP + Math.abs(m.k) })
    i = j
  }
  return out
}
export const randLa = (rs, pos) => rs.find((r) => pos < r.pana) || rs.at(-1)
// Unde e linia pe rând (în spații de portativ) și invers
export const liniaLa = (s, r, pos) => r.st + (Math.max(r.x0, Math.min(s.xLa(pos), r.x1)) - r.x0) * r.f

export function deseneaza(g, s, rand, { w, h, dpr, pos, cul }) {
  const n = s.voci.length, sp = marime(w, n), sus = 10.5 * sp
  let jos = sus
  const px = (x) => rand.st + (x - rand.x0) * rand.f
  const capat = px(rand.x1), linia = liniaLa(s, rand, pos)
  g.setTransform(dpr, 0, 0, dpr, 0, 0)
  g.clearRect(0, 0, w, h)
  const M = (x, y) => g.setTransform(dpr * sp, 0, 0, dpr * sp, dpr * x * sp, dpr * (jos - y * sp))
  const G = (k, x, y) => { const z = dpr * sp / 250; g.setTransform(z, 0, 0, -z, dpr * x * sp, dpr * (jos - y * sp)); g.fill(glifa(k)) }
  const R = (x, y, l, i) => { M(0, 0); g.fillRect(x, -y - i / 2, l, i) }
  const armura = (v, k, x) => ARM[Math.sign(k) || 1].slice(0, Math.abs(k)).forEach((p, j) => G(k > 0 ? 'diez' : 'bemol', x + j, (p - (v.cheie.g === 'cheieFa' ? 2 : 0)) / 2))

  g.fillStyle = cul.banda
  M(0, 0); g.fillRect(linia - 0.5, -8.2, 2.2, 13 + (n - 1) * PAS)
  s.voci.forEach((v, k) => { jos = sus + k * PAS * sp; portativ(v, k) })
  jos = sus
  g.fillStyle = cul.nota
  if (n > 1) { M(0, 0); g.fillRect(0, -4, 0.16, 4 + (n - 1) * PAS) }
  g.fillStyle = cul.linia
  M(0, 0); g.fillRect(linia + 0.5, -8.5, 0.2, 13 + (n - 1) * PAS)

  function portativ(v, nr) {
    g.fillStyle = cul.linie
    for (let l = 0; l < 5; l++) R(0, l, capat, 0.11)

    for (const b of s.bare) if (b.x >= rand.bara && b.x <= rand.x1) {
      const x = Math.min(px(b.x), capat), inceput = b.x < rand.x0
      g.fillStyle = cul.nota
      if (b.fin) { R(x - 0.9, 2, 0.16, 4); R(x - 0.5, 2, 0.5, 4); continue }
      if (!inceput) R(x - (b.x === rand.x1 ? 0.16 : 0), 2, 0.16, 4)
      if (b.x === rand.x1 || nr) continue
      M(inceput ? rand.st + 0.8 : x, 0); g.fillStyle = cul.sters; g.font = '1.4px system-ui, sans-serif'; g.textAlign = 'center'; g.fillText(b.nr, 0, -7)
    }
    g.fillStyle = cul.nota
    for (const m of s.semne) if (m.x >= rand.x0 && m.x < rand.x1) {
      const x = px(m.x)
      if (m.num) for (const [q, y] of [[m.num, 3], [m.den, 1]]) [...String(q)].forEach((c, j) => G('c' + c, x + j * 1.7, y))
      else if (m.k) armura(v, m.k, x)
      else ARM[Math.sign(m.vechi)].slice(0, Math.abs(m.vechi)).forEach((p, j) => G('becar', x + j, (p - (v.cheie.g === 'cheieFa' ? 2 : 0)) / 2))
    }

    let a = 0, b = v.ev.length
    while (a < b) { const m = (a + b) >> 1; if (v.ev[m].x < rand.x0) a = m + 1; else b = m }
    const grupe = new Set()
    for (let i = a; i < v.ev.length; i++) {
      const e = v.ev[i], x = px(e.x)
      if (e.x >= rand.x1) break
      const activ = e.cap && pos >= e.t0 && pos < e.t1
      g.fillStyle = activ ? cul.activ : cul.nota
      if (!e.cap) {
        g.fillStyle = cul.nota
        G('p' + e.fel, x + (e.intreaga ? (Math.min(px(e.xf), capat) - x) / 2 - 0.5 : 0), e.fel === 1 ? 3 : 2)
        if (e.pct) { M(x + 1.6, 2.5); g.beginPath(); g.arc(0, 0, 0.2, 0, 7); g.fill() }
        continue
      }
      const lat = e.fel === 1 ? 1.69 : 1.18
      for (const n of e.cap) {
        const y = n.poz / 2
        G(e.fel === 1 ? 'cap1' : e.fel === 2 ? 'cap2' : 'cap4', x, y)
        for (let l = -2; l >= n.poz; l -= 2) R(x - 0.4, l / 2, lat + 0.8, 0.16)
        for (let l = 10; l <= n.poz; l += 2) R(x - 0.4, l / 2, lat + 0.8, 0.16)
        if (n.semn !== null) G({ 0: 'becar', 1: 'diez', 2: 'ddiez', [-1]: 'bemol', [-2]: 'dbemol' }[n.semn], x - 1.25, y)
        if (e.pct) { M(x + lat + 0.5, y + (n.poz % 2 ? 0 : 0.5)); g.beginPath(); g.arc(0, 0, 0.2, 0, 7); g.fill() }
        // legătura de durată; una care trece pe rândul următor se desenează pe ambele rânduri
        const d = (e.sus ?? (n.poz < 4 ? 1 : -1)) > 0 ? 1 : -1, yy = -y + d * 0.75, u = v.ev[i + 1]
        const arc = (x1, x2) => { M(0, 0); g.beginPath(); g.moveTo(x1, yy); g.quadraticCurveTo((x1 + x2) / 2, yy + d * 1.3, x2, yy); g.quadraticCurveTo((x1 + x2) / 2, yy + d * 0.95, x1, yy); g.fill() }
        if (e.legat && u) arc(x + lat * 0.7, u.x < rand.x1 ? px(u.x) + 0.4 : capat)
        if (i === a && v.ev[i - 1]?.legat) arc(x - 1.6, x + 0.4)
      }
      if (e.fel > 1) {
        const xc = e.sus > 0 ? x + 1.18 - 0.12 : x, y0 = (e.sus > 0 ? e.cap[0].poz : e.cap.at(-1).poz) / 2
        R(xc, (y0 + e.varf) / 2, 0.12, Math.abs(e.varf - y0))
        if (e.grup) grupe.add(e.grup)
        else if (e.fel >= 8) G((e.sus > 0 ? 's' : 'j') + e.fel, xc, e.varf)
      }
    }
    g.fillStyle = cul.nota
    for (const q of grupe) {
      const dx = q.s > 0 ? 1.06 : 0, A = q.e[0]
      const bara = (x1, x2, k) => {
        const y = (X) => -(A.varf + q.panta * (X - A.x)) + q.s * (k * 0.75)
        M(0, 0); g.beginPath()
        g.moveTo(px(x1) + dx, y(x1)); g.lineTo(px(x2) + dx + 0.12, y(x2)); g.lineTo(px(x2) + dx + 0.12, y(x2) + q.s * 0.5); g.lineTo(px(x1) + dx, y(x1) + q.s * 0.5); g.fill()
      }
      bara(A.x, q.e.at(-1).x, 0)
      q.e.forEach((e, j) => {
        if (e.fel < 16) return
        const u = q.e[j + 1], v = q.e[j - 1]
        if (u?.fel === 16) bara(e.x, u.x, 1); else if (v?.fel !== 16) v ? bara(e.x - 1.1, e.x, 1) : bara(e.x, e.x + 1.1, 1)
      })
    }

    g.fillStyle = cul.nota
    G(v.cheie.g, 0.5, v.cheie.linie)
    armura(v, rand.k, 3.8)
    if (n > 1 && v.nume) { M(0.5, 0); g.fillStyle = cul.sters; g.font = '600 1.7px system-ui, sans-serif'; g.textAlign = 'left'; g.fillText(v.nume, 0, -6.3) }
  }
}
