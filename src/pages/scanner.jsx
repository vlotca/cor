import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Camera, Images, RotateCw, Check, X, Trash2, ChevronLeft, ChevronRight, Pencil, FileText, ScanLine, Maximize } from 'lucide-react'
import { confirmare, toast } from '../ui'
import { loadImage, detectQuad, defaultQuad, orderQuad, warp, enhance, rotate, toBlob, makePdf } from '../lib/scan'

const MODES = { bw: 'Alb-negru', gray: 'Gri', color: 'Culoare' }
const pauza = () => new Promise((r) => setTimeout(r, 40)) // lasă ecranul să arate „Se procesează…”

// Scanner de partituri pe ecran întreg. onDone(File PDF), onClose()
export default function Scanner({ onDone, onClose }) {
  const [pages, setPages] = useState([])
  const [edit, setEdit] = useState(null) // { idx, src, quad, mode, rot, step, out }
  const [busy, setBusy] = useState('')
  const queue = useRef([])
  const warped = useRef(null)
  const camRef = useRef(null)
  const galRef = useRef(null)
  const lastMode = useRef('bw')

  useEffect(() => {
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = ''
    }
  }, [])
  useEffect(() => () => pages.forEach((p) => URL.revokeObjectURL(p.url)), []) // eslint-disable-line

  async function work(text, fn) {
    setBusy(text)
    await pauza()
    try {
      await fn()
    } catch (e) {
      toast(e.message || 'Eroare la procesare', 'error')
    }
    setBusy('')
  }

  function addFiles(list) {
    const files = [...(list || [])].filter((f) => f.type.startsWith('image/') || /\.(jpe?g|png|heic|webp)$/i.test(f.name))
    if (!files.length) return
    queue.current.push(...files)
    if (!edit) next()
  }
  function next() {
    const file = queue.current.shift()
    if (!file) return setEdit(null)
    work('Caut marginile foii…', async () => {
      const src = await loadImage(file)
      setEdit({ idx: null, src, srcBlob: null, quad: detectQuad(src), mode: lastMode.current, rot: 0, step: 'corners' })
    })
  }
  function reEdit(i) {
    const p = pages[i]
    work('Se deschide…', async () => {
      const src = await loadImage(p.srcBlob)
      setEdit({ idx: i, src, srcBlob: p.srcBlob, quad: p.quad, mode: p.mode, rot: p.rot, step: 'corners' })
    })
  }
  const process = (e, mode, rot) =>
    work('Se îndreaptă și se curăță…', async () => {
      if (!warped.current || e.step === 'corners') warped.current = warp(e.src, orderQuad(e.quad))
      const out = rotate(enhance(warped.current, mode), rot)
      setEdit({ ...e, mode, rot, step: 'result', out })
    })
  function keep() {
    const e = edit
    work('Se salvează pagina…', async () => {
      lastMode.current = e.mode
      const blob = await toBlob(e.out, e.mode === 'color' ? 0.85 : 0.8)
      const srcBlob = e.srcBlob || (await toBlob(e.src, 0.9))
      const p = { blob, srcBlob, w: e.out.width, h: e.out.height, quad: e.quad, mode: e.mode, rot: e.rot, url: URL.createObjectURL(blob) }
      setPages((ps) => {
        if (e.idx == null) return [...ps, p]
        URL.revokeObjectURL(ps[e.idx].url)
        return ps.map((x, i) => (i === e.idx ? p : x))
      })
      warped.current = null
      if (queue.current.length) {
        const file = queue.current.shift()
        const src = await loadImage(file)
        setEdit({ idx: null, src, srcBlob: null, quad: detectQuad(src), mode: lastMode.current, rot: 0, step: 'corners' })
      } else setEdit(null)
    })
  }
  function cancelEdit() {
    warped.current = null
    if (queue.current.length) next()
    else setEdit(null)
  }
  const move = (i, d) => setPages((ps) => {
    const a = ps.slice()
    ;[a[i], a[i + d]] = [a[i + d], a[i]]
    return a
  })
  async function del(i) {
    if (!(await confirmare(`Ștergi pagina ${i + 1}?`, { da: 'Șterge', pericol: true }))) return
    setPages((ps) => {
      URL.revokeObjectURL(ps[i].url)
      return ps.filter((_, j) => j !== i)
    })
  }
  async function close() {
    if (pages.length && !(await confirmare('Renunți la paginile scanate?', { da: 'Renunță', pericol: true }))) return
    onClose()
  }
  const finish = () =>
    work('Se creează PDF-ul…', async () => {
      const pdf = await makePdf(pages)
      const d = new Date()
      const name = `partitura-scanata-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.pdf`
      onDone(new File([pdf], name, { type: 'application/pdf' }), pages.length)
    })

  // portal în <body>: scannerul nu e în formularul cântării, deci butoanele lui nu-l trimit
  return createPortal(
    <div className="scan" role="dialog" aria-modal="true" aria-label="Scanează partitura">
      <div className="scan-top">
        {edit ? (
          <button type="button" className="icon-btn light" onClick={cancelEdit} aria-label="Anulează pagina"><X size={24} /></button>
        ) : (
          <button type="button" className="icon-btn light" onClick={close} aria-label="Închide"><X size={24} /></button>
        )}
        <b>{edit ? (edit.step === 'corners' ? 'Potrivește colțurile foii' : 'Cum arată pagina') : 'Scanează partitura'}</b>
        <span className="scan-count">{pages.length ? `${pages.length} pag.` : ''}</span>
      </div>

      {edit?.step === 'corners' && (
        <>
          <Corners src={edit.src} quad={edit.quad} onChange={(quad) => setEdit({ ...edit, quad })} />
          <div className="scan-bar">
            <button type="button" className="btn" onClick={() => setEdit({ ...edit, quad: defaultQuad(edit.src.width, edit.src.height) })}><Maximize size={18} /> Toată poza</button>
            <button type="button" className="btn" onClick={() => setEdit({ ...edit, quad: detectQuad(edit.src) })}><ScanLine size={18} /> Auto</button>
            <button type="button" className="btn primary" onClick={() => process(edit, edit.mode, edit.rot)}><Check size={18} /> Continuă</button>
          </div>
        </>
      )}

      {edit?.step === 'result' && (
        <>
          <div className="scan-view"><Preview c={edit.out} /></div>
          <div className="scan-bar wrap">
            <div className="seg dark">
              {Object.entries(MODES).map(([k, n]) => (
                <button type="button" key={k} className={edit.mode === k ? 'on' : ''} onClick={() => k !== edit.mode && process(edit, k, edit.rot)}>{n}</button>
              ))}
            </div>
            <div className="row">
              <button type="button" className="btn" onClick={() => setEdit({ ...edit, step: 'corners' })}><ChevronLeft size={18} /> Colțuri</button>
              <button type="button" className="btn" onClick={() => setEdit({ ...edit, rot: edit.rot + 1, out: rotate(edit.out, 1) })} aria-label="Rotește"><RotateCw size={18} /></button>
              <button type="button" className="btn primary" onClick={keep}><Check size={18} /> {edit.idx == null ? 'Adaugă pagina' : 'Salvează'}</button>
            </div>
          </div>
        </>
      )}

      {!edit && (
        <>
          <div className="scan-list">
            {pages.length === 0 ? (
              <div className="scan-help">
                <Camera size={46} />
                <p><b>Fă poză fiecărei pagini.</b> Aplicația găsește singură marginile, îndreaptă foaia și o face albă, fără umbre.</p>
                <p className="small">Sfat: pune foaia pe o masă mai închisă la culoare, cu lumină bună, și prinde toată foaia în poză.</p>
              </div>
            ) : (
              <div className="scan-grid">
                {pages.map((p, i) => (
                  <div key={p.url} className="scan-thumb">
                    <img src={p.url} alt={`Pagina ${i + 1}`} onClick={() => reEdit(i)} />
                    <span className="scan-n">{i + 1}</span>
                    <div className="scan-tools">
                      <button type="button" className="icon-btn light" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Mută înainte"><ChevronLeft size={18} /></button>
                      <button type="button" className="icon-btn light" onClick={() => reEdit(i)} aria-label="Modifică"><Pencil size={16} /></button>
                      <button type="button" className="icon-btn light" onClick={() => del(i)} aria-label="Șterge"><Trash2 size={16} /></button>
                      <button type="button" className="icon-btn light" disabled={i === pages.length - 1} onClick={() => move(i, 1)} aria-label="Mută după"><ChevronRight size={18} /></button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="scan-bar">
            <button type="button" className="btn primary" onClick={() => camRef.current.click()}><Camera size={18} /> {pages.length ? 'Încă o pagină' : 'Fă poză'}</button>
            <button type="button" className="btn" onClick={() => galRef.current.click()}><Images size={18} /> Din galerie</button>
            {pages.length > 0 && <button type="button" className="btn gold" onClick={finish}><FileText size={18} /> Gata ({pages.length})</button>}
          </div>
        </>
      )}

      <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { addFiles(e.target.files); e.target.value = '' }} />
      <input ref={galRef} type="file" accept="image/*" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = '' }} />
      {busy && <div className="scan-busy"><div className="spin" />{busy}</div>}
    </div>,
    document.body,
  )
}

// Imaginea afișată potrivit în spațiul liber
function Preview({ c }) {
  const ref = useRef(null)
  useEffect(() => {
    const el = ref.current
    el.width = c.width
    el.height = c.height
    el.getContext('2d').drawImage(c, 0, 0)
  }, [c])
  return <canvas ref={ref} className="scan-img" />
}

// Poza cu cele 4 colțuri de tras cu degetul, plus lupă cât tragi
function Corners({ src, quad, onChange }) {
  const box = useRef(null)
  const disp = useRef(null)
  const lupa = useRef(null)
  const [size, setSize] = useState(null)
  const [drag, setDrag] = useState(null) // indexul colțului tras

  useEffect(() => {
    const el = box.current
    const fit = () => {
      const r = el.getBoundingClientRect()
      const s = Math.min((r.width - 24) / src.width, (r.height - 24) / src.height)
      setSize({ s, w: src.width * s, h: src.height * s })
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [src])
  useEffect(() => {
    if (!size) return
    const c = disp.current
    const dpr = Math.min(2, devicePixelRatio || 1)
    c.width = Math.round(size.w * dpr)
    c.height = Math.round(size.h * dpr)
    c.getContext('2d').drawImage(src, 0, 0, c.width, c.height)
  }, [size, src])
  useEffect(() => {
    if (drag == null || !lupa.current) return
    const c = lupa.current, x = c.getContext('2d')
    const [px, py] = quad[drag]
    const R = 60 / size.s / 2.2 // zona din poză arătată în lupă
    x.fillStyle = '#222'
    x.fillRect(0, 0, c.width, c.height)
    x.drawImage(src, px - R, py - R, 2 * R, 2 * R, 0, 0, c.width, c.height)
    x.strokeStyle = '#f2b84b'
    x.lineWidth = 2
    x.beginPath()
    x.moveTo(c.width / 2, 0); x.lineTo(c.width / 2, c.height)
    x.moveTo(0, c.height / 2); x.lineTo(c.width, c.height / 2)
    x.stroke()
  }, [drag, quad, size, src])

  if (!size) return <div className="scan-view" ref={box} />
  const { s, w, h } = size
  const pt = (e) => {
    const r = disp.current.getBoundingClientRect()
    return [Math.min(src.width, Math.max(0, (e.clientX - r.left) / s)), Math.min(src.height, Math.max(0, (e.clientY - r.top) / s))]
  }
  const down = (i) => (e) => {
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    setDrag(i)
  }
  const moveP = (e) => {
    if (drag == null) return
    onChange(quad.map((q, i) => (i === drag ? pt(e) : q)))
  }
  const poly = quad.map(([x, y]) => `${x * s},${y * s}`).join(' ')
  const lupaLeft = drag != null && quad[drag][0] * s > w / 2

  return (
    <div className="scan-view" ref={box}>
      <div className="scan-stage" style={{ width: w, height: h }}>
        <canvas ref={disp} style={{ width: w, height: h }} />
        <svg width={w} height={h} className="scan-svg" onPointerMove={moveP} onPointerUp={() => setDrag(null)} onPointerCancel={() => setDrag(null)}>
          <defs>
            <mask id="scan-mask">
              <rect width={w} height={h} fill="#fff" />
              <polygon points={poly} fill="#000" />
            </mask>
          </defs>
          <rect width={w} height={h} fill="#0008" mask="url(#scan-mask)" />
          <polygon points={poly} fill="none" stroke="#f2b84b" strokeWidth="2.5" />
          {quad.map(([x, y], i) => (
            <g key={i} onPointerDown={down(i)} style={{ cursor: 'grab' }}>
              <circle cx={x * s} cy={y * s} r="26" fill="transparent" />
              <circle cx={x * s} cy={y * s} r="11" fill={drag === i ? '#f2b84b' : '#fff8'} stroke="#f2b84b" strokeWidth="3" />
            </g>
          ))}
        </svg>
      </div>
      {drag != null && <canvas ref={lupa} width="130" height="130" className={'scan-lupa ' + (lupaLeft ? 'left' : 'right')} />}
    </div>
  )
}
