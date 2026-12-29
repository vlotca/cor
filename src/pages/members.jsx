import { Fragment, useState } from 'react'
import { Copy, RefreshCw, Check, X, Pencil, KeyRound, ChevronDown, ChevronUp, UserPlus, QrCode, Eye, EyeOff, MessageCircle } from 'lucide-react'
import { api } from '../api'
import { useSession, useLoad, Header, Loading, Err, VoiceTag, toast, confirmare, AsyncButton } from '../ui'
import { VOICES, ROLES } from '../config'
import { VoicePicker } from './choir'

export function Invite({ owner, open: o, onToggle }) {
  const { cid, choir, leader } = useSession()
  const r = useLoad(() => api.choirCode(cid), [cid])
  const [code, setCode] = useState(null)
  const [show, setShow] = useState(false)
  const [own, setOwn] = useState(false)
  const [qr, setQr] = useState(null)
  const open = onToggle ? o : own
  const setOpen = onToggle ? () => onToggle() : setOwn
  const k = code || r.data
  if (!k) return null
  const link = location.origin + location.pathname + '#/intra/' + k
  const text = `Intră în ${choir.choir_name} din aplicația corului: ${link}`
  return (
    <div className="card invite">
      <button className="fold-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <b><UserPlus size={18} /> Invită în cor</b>
        <span className="muted">{open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}</span>
      </button>
      {open && <>
      <div className="invite-code">
        <div className="grow">
          <div className="muted small">Codul corului</div>
          <div className="code">{show ? k : '•'.repeat(Math.min(k.length, 8))}</div>
        </div>
        <button className="icon-btn" onClick={() => setShow(!show)} aria-label={show ? 'Ascunde codul' : 'Arată codul'}>{show ? <EyeOff size={20} /> : <Eye size={20} />}</button>
      </div>
      {!leader && <p className="muted small">Trimite linkul cuiva care vrea să intre în cor. Un dirijor îl acceptă.</p>}
      <div className="invite-actions">
        <a className="btn wa" href={'https://wa.me/?text=' + encodeURIComponent(text)} target="_blank" rel="noreferrer"><MessageCircle size={18} /> WhatsApp</a>
        <button className={'btn' + (qr ? ' primary' : '')} onClick={async () => {
          if (qr) return setQr(null)
          const { toDataURL } = await import('qrcode')
          setQr(await toDataURL(link, { width: 600, margin: 2 }))
        }}><QrCode size={18} /> Cod QR</button>
      </div>
      {qr && (
        <div style={{ textAlign: 'center', marginTop: 10 }}>
          <img src={qr} alt="Cod QR pentru invitație" style={{ width: '100%', maxWidth: 260, borderRadius: 12, background: '#fff' }} />
        </div>
      )}
      </>}
    </div>
  )
}

export function Members() {
  const { cid, leader, admin, me, refresh, sup } = useSession()
  const r = useLoad(() => Promise.all([api.listMembers(cid), api.choirOwner(cid).catch(() => null)]), [cid])
  const [all, owner] = r.data || [[], null]
  const isOwner = owner === me.id || sup
  const [openV, setOpenV] = useState(null)
  // Pe cine pot modifica: adminul principal pe oricine (în afară de el); adminii secundari doar dirijori și coriști
  const canEdit = (m) => admin && m.user_id !== me.id && m.user_id !== owner && (isOwner || m.role === 'corist')
  // Vocea o schimbă doar dirijorul sau administratorul general (SQL 036)
  const canVoice = (m) => admin && (m.user_id !== owner || isOwner)
  const [voiceOf, setVoiceOf] = useState(null)
  const changeVoice = async (m, v) => {
    if (v === m.voice) return setVoiceOf(null)
    if (!(await confirmare(`Muți pe ${m.name} la ${VOICES[v]}?`))) return
    await act(async () => {
      await api.setVoice(cid, m.user_id, v)
      setVoiceOf(null)
      setOpenV(v)
      toast('Salvat')
    })
  }
  const roleOptions = [['admin', 'Dirijor'], ['corist', 'Corist']]
  const [reset, setReset] = useState(null)
  // Adminul general pune o parolă temporară (generată aici) unui membru care a uitat-o
  const resetPw = async (m) => {
    if (!(await confirmare(`Pui o parolă nouă pentru ${m.name}? Parola veche nu va mai merge.`, { da: 'Resetează' }))) return
    const abc = 'abcdefghjkmnpqrstuvwxyz23456789'
    const pw = Array.from(crypto.getRandomValues(new Uint32Array(10)), (x) => abc[x % abc.length]).join('')
    try {
      await api.adminSetPassword(m.user_id, pw)
      setReset({ name: m.name, pw })
    } catch (e) {
      toast(e.message, 'error')
    }
  }
  const pending = all.filter((m) => m.status !== 'activ')
  const active = all.filter((m) => m.status === 'activ')
  const act = async (fn) => {
    try {
      await fn()
      r.reload()
      refresh()
    } catch (e) {
      toast(e.message, 'error')
    }
  }
  return (
    <>
      <Header title="Membri" back="/profil" />
      <main>
        <Invite owner={isOwner} open={openV === 'inv'} onToggle={() => setOpenV(openV === 'inv' ? null : 'inv')} />
        <Err e={r.error} />
        {reset && (
          <div className="card">
            <div className="row"><b>Parolă nouă pentru {reset.name}</b><button className="icon-btn" aria-label="Închide" onClick={() => setReset(null)}><X size={16} /></button></div>
            <p className="mt0" style={{ fontSize: '1.3rem', fontFamily: 'monospace', userSelect: 'all' }}>{reset.pw}</p>
            <button className="btn sm" onClick={() => { navigator.clipboard?.writeText(reset.pw); toast('Copiat') }}><Copy size={16} /> Copiază</button>
          </div>
        )}
        {admin && pending.length > 0 && (
          <>
            <h2>Cereri ({pending.length})</h2>
            <div className="list card">
              {pending.map((m) => (
                <div key={m.user_id} className="list-row">
                  <VoiceTag v={m.voice} />
                  <span className="grow">{m.name}</span>
                  <button className="btn sm primary" onClick={() => act(() => api.setMember(cid, m.user_id, 'corist', 'activ'))}><Check size={16} /> Acceptă</button>
                  <button className="icon-btn" aria-label="Refuză" onClick={() => act(async () => { if (await confirmare(`Refuzi cererea lui ${m.name}?`, { da: 'Refuză', pericol: true })) await api.removeMember(cid, m.user_id) })}><X size={18} /></button>
                </div>
              ))}
            </div>
          </>
        )}
        {r.loading && !r.data ? <Loading /> : (
          <div className="voices-grid">
            {Object.entries(VOICES).map(([v, n]) => {
              const ms = active.filter((m) => m.voice === v)
              return (
                <div key={v} className="card">
                  <button className="fold-head" onClick={() => setOpenV(openV === v ? null : v)} aria-expanded={openV === v} disabled={!ms.length}>
                    <b><VoiceTag v={v} /> {n}</b>
                    <span className="muted">{ms.length} {ms.length > 0 && (openV === v ? <ChevronUp size={16} /> : <ChevronDown size={16} />)}</span>
                  </button>
                  {openV === v && ms.map((m) => (
                    <Fragment key={m.user_id}>
                    <div className="member">
                      {canVoice(m) ? (
                        <button className="grow member-name" aria-expanded={voiceOf === m.user_id} onClick={() => setVoiceOf(voiceOf === m.user_id ? null : m.user_id)}>
                          <span>{m.name}{m.user_id === me.id ? ' (tu)' : ''}</span> <Pencil size={13} className="muted" />
                        </button>
                      ) : <span className="grow">{m.name}{m.user_id === me.id ? ' (tu)' : ''}</span>}
                      {canEdit(m) && isOwner ? (
                        <select value={m.role === 'dirijor' ? 'admin' : m.role} aria-label={'Rolul lui ' + m.name} onChange={(e) => act(() => api.setMember(cid, m.user_id, e.target.value, 'activ'))}>
                          {roleOptions.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                        </select>
                      ) : m.role !== 'corist' && m.user_id !== owner && <span className="badge">{ROLES[m.role]}</span>}
                      {sup && m.user_id !== me.id && <button className="icon-btn" aria-label={'Resetează parola lui ' + m.name} title="Resetează parola" onClick={() => resetPw(m)}><KeyRound size={16} /></button>}
                      {canEdit(m) && (
                        <button className="icon-btn" aria-label={'Scoate pe ' + m.name} onClick={() => act(async () => { if (await confirmare(`Scoți pe ${m.name} din cor?`, { da: 'Scoate', pericol: true })) await api.removeMember(cid, m.user_id) })}><X size={16} /></button>
                      )}
                    </div>
                    {voiceOf === m.user_id && canVoice(m) && <VoicePicker value={m.voice} onChange={(v) => changeVoice(m, v)} />}
                    </Fragment>
                  ))}
                </div>
              )
            })}
          </div>
        )}
      </main>
    </>
  )
}
