import { useState } from 'react'
import { Copy, Share2, RefreshCw, Check, X, Crown, Pencil } from 'lucide-react'
import { api } from '../api'
import { useSession, useLoad, Header, Loading, Err, VoiceTag, toast, confirmare, AsyncButton } from '../ui'
import { VOICES, ROLES } from '../config'

export function Invite({ owner }) {
  const { cid, choir } = useSession()
  const r = useLoad(() => api.choirCode(cid), [cid])
  const [code, setCode] = useState(null)
  const [show, setShow] = useState(false)
  const k = code || r.data
  if (!k) return null
  const link = location.origin + location.pathname + '#/intra/' + k
  const text = `Intră în ${choir.choir_name} din aplicația corului: ${link}`
  return (
    <div className="card invite">
      <div className="row">
        <div>
          <div className="muted small">Codul corului</div>
          {show ? <div className="code">{k}</div> : <button className="btn sm" onClick={() => setShow(true)}>Arată codul</button>}
        </div>
        <div className="row gap4">
        {owner && (
          <AsyncButton className="icon-btn" title="Alege codul" aria-label="Alege codul" onClick={async () => {
            const v = prompt('Codul corului (4–8 litere/cifre), ex. EMSMAD', k)
            if (v && v.trim().toUpperCase() !== k) {
              setCode(await api.setChoirCode(cid, v))
              toast('Cod schimbat')
            }
          }}><Pencil size={18} /></AsyncButton>
        )}
        {owner && (
          <AsyncButton className="icon-btn" title="Cod nou" onClick={async () => {
            if (await confirmare('Generez cod nou? Cel vechi nu va mai funcționa.')) setCode(await api.newChoirCode(cid))
          }}><RefreshCw size={18} /></AsyncButton>
        )}
        </div>
      </div>
      <p className="muted small">Trimite linkul coriștilor. După ce intră, îi accepți aici.</p>
      <div className="row gap4">
        <button className="btn sm grow" onClick={() => navigator.clipboard.writeText(link).then(() => toast('Link copiat'))}><Copy size={16} /> Copiază linkul</button>
        {navigator.share && <button className="btn sm grow" onClick={() => navigator.share({ text }).catch(() => {})}><Share2 size={16} /> Trimite</button>}
        <a className="btn sm grow" href={'https://wa.me/?text=' + encodeURIComponent(text)} target="_blank" rel="noreferrer">WhatsApp</a>
      </div>
    </div>
  )
}

export function Members() {
  const { cid, leader, admin, me, refresh } = useSession()
  const r = useLoad(() => Promise.all([api.listMembers(cid), api.choirOwner(cid).catch(() => null)]), [cid])
  const [all, owner] = r.data || [[], null]
  const isOwner = owner === me.id
  // Pe cine pot modifica: adminul principal pe oricine (în afară de el); adminii secundari doar dirijori și coriști
  const canEdit = (m) => admin && m.user_id !== me.id && m.user_id !== owner && (isOwner || m.role === 'corist')
  const roleOptions = [['admin', 'Dirijor'], ['corist', 'Corist']]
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
      <Header title="Membri" />
      <main>
        {leader && <Invite owner={isOwner} />}
        {isOwner && <p className="muted small">Ești admin principal: doar tu numești sau scoți dirijori. Dirijorii acceptă membri și gestionează program, cântări și anunțuri. Cu 👑 predai rolul principal.</p>}
        <Err e={r.error} />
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
                  <div className="row"><b><VoiceTag v={v} /> {n}</b><span className="muted">{ms.length}</span></div>
                  {ms.map((m) => (
                    <div key={m.user_id} className="member">
                      <span className="grow">
                        {m.name}{m.user_id === me.id ? ' (tu)' : ''}
                        {m.user_id === owner && <span className="badge gold"><Crown size={12} /> Principal</span>}
                      </span>
                      {canEdit(m) && isOwner ? (
                        <select value={m.role === 'dirijor' ? 'admin' : m.role} aria-label={'Rolul lui ' + m.name} onChange={(e) => act(() => api.setMember(cid, m.user_id, e.target.value, 'activ'))}>
                          {roleOptions.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                        </select>
                      ) : m.role !== 'corist' && <span className="badge">{ROLES[m.role]}</span>}
                      {isOwner && m.role === 'admin' && m.user_id !== me.id && (
                        <button className="icon-btn" title="Predă rolul de admin principal" aria-label={'Fă-l pe ' + m.name + ' admin principal'} onClick={() => act(async () => { if (await confirmare(`Îl faci pe ${m.name} admin principal? Tu rămâi admin secundar și nu mai poți numi admini.`, { da: 'Predă rolul' })) await api.transferOwner(cid, m.user_id) })}><Crown size={16} /></button>
                      )}
                      {canEdit(m) && (
                        <button className="icon-btn" aria-label={'Scoate pe ' + m.name} onClick={() => act(async () => { if (await confirmare(`Scoți pe ${m.name} din cor?`, { da: 'Scoate', pericol: true })) await api.removeMember(cid, m.user_id) })}><X size={16} /></button>
                      )}
                    </div>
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
