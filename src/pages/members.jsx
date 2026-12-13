import { useState } from 'react'
import { Copy, Share2, RefreshCw, Check, X } from 'lucide-react'
import { api } from '../api'
import { useSession, useLoad, Header, Loading, Err, VoiceTag, toast, confirmare, AsyncButton } from '../ui'
import { VOICES, ROLES } from '../config'

function Invite() {
  const { cid, admin, choir } = useSession()
  const r = useLoad(() => api.choirCode(cid), [cid])
  const [code, setCode] = useState(null)
  const k = code || r.data
  if (!k) return null
  const link = location.origin + location.pathname + '#/intra/' + k
  const text = `Intră în ${choir.choir_name} din aplicația corului: ${link}`
  return (
    <div className="card invite">
      <div className="row">
        <div>
          <div className="muted small">Codul corului</div>
          <div className="code">{k}</div>
        </div>
        {admin && (
          <AsyncButton className="icon-btn" title="Cod nou" onClick={async () => {
            if (await confirmare('Generez cod nou? Cel vechi nu va mai funcționa.')) setCode(await api.newChoirCode(cid))
          }}><RefreshCw size={18} /></AsyncButton>
        )}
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
  const r = useLoad(() => api.listMembers(cid), [cid])
  const all = r.data || []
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
        {leader && <Invite />}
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
                      <span className="grow">{m.name}{m.user_id === me.id ? ' (tu)' : ''}</span>
                      {admin && m.user_id !== me.id ? (
                        <select value={m.role} aria-label={'Rolul lui ' + m.name} onChange={(e) => act(() => api.setMember(cid, m.user_id, e.target.value, 'activ'))}>
                          {Object.entries(ROLES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                        </select>
                      ) : m.role !== 'corist' && <span className="badge">{ROLES[m.role]}</span>}
                      {admin && m.user_id !== me.id && (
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
