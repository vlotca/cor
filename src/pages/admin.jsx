import { useState } from 'react'
import { Crown, Music2, UserMinus, Users, ChevronRight, Plus, Music, CalendarDays, Megaphone } from 'lucide-react'
import { api } from '../api'
import { useSession, useLoad, Header, Loading, Err, Empty, VoiceTag, toast, confirmare, AsyncButton } from '../ui'
import { Invite } from './members'

// Administrare. Adminul principal numește/scoate dirijori (= admini secundari, rolul „admin” în bază).
// Dirijorii văd un panou limitat: cereri, invitație, scurtături și lista dirijorilor.
export function Admin() {
  const { cid, admin, me, refresh, choir } = useSession()
  const r = useLoad(() => Promise.all([api.listMembers(cid), api.choirOwner(cid).catch(() => null)]), [cid])
  const [pick, setPick] = useState('')
  if (!admin) return <><Header title="Administrare" /><main><Empty>Doar adminul principal și dirijorii văd această pagină.</Empty></main></>
  const [all, owner] = r.data || [[], null]
  const isOwner = owner === me.id
  const active = all.filter((m) => m.status === 'activ')
  const pending = all.filter((m) => m.status !== 'activ')
  const ownerM = active.find((m) => m.user_id === owner)
  const dirijori = active.filter((m) => m.role !== 'corist' && m.user_id !== owner)
  const coristi = active.filter((m) => m.role === 'corist')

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
      <Header title={isOwner ? 'Administrare' : 'Panou dirijor'} />
      <main className="two-col">
        <div className="col">
          <Err e={r.error} />
          {r.loading && !r.data ? <Loading /> : (
            <>
              <div className="card">
                <div className="label"><Crown size={18} /> Admin principal</div>
                <p className="mt0">{ownerM ? <b>{ownerM.name}{isOwner ? ' (tu)' : ''}</b> : <span className="muted">—</span>}</p>
                <p className="muted small mt0">
                  {isOwner
                    ? 'Doar tu numești sau scoți dirijori. Dirijorii acceptă membri și gestionează programul, cântările, partiturile și anunțurile.'
                    : `Ești dirijor în ${choir.choir_name}: accepți membri și gestionezi programul, cântările și anunțurile.`}
                </p>
              </div>

              {pending.length > 0 && (
                <a className="card row" href="#/membri" style={{ textDecoration: 'none', color: 'inherit' }}>
                  <span><Users size={18} /> <b>{pending.length}</b> {pending.length === 1 ? 'cerere nouă' : 'cereri noi'} de intrare în cor</span>
                  <ChevronRight size={18} />
                </a>
              )}

              {isOwner && (
                <div className="card">
                  <div className="label"><Plus size={18} /> Numește dirijor</div>
                  {coristi.length === 0 ? <p className="muted small">Nu sunt coriști activi. Invită-i cu linkul de mai jos.</p> : (
                    <div className="form">
                      <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Corist">
                        <option value="">Alege un corist…</option>
                        {coristi.map((m) => <option key={m.user_id} value={m.user_id}>{m.name} ({m.voice})</option>)}
                      </select>
                      <AsyncButton className="btn primary" disabled={!pick} onClick={async () => {
                        const m = active.find((x) => x.user_id === pick)
                        await api.setMember(cid, m.user_id, 'admin', 'activ')
                        toast(`${m.name} e acum dirijor`)
                        setPick('')
                        r.reload()
                      }}>Numește dirijor</AsyncButton>
                    </div>
                  )}
                </div>
              )}

              {!isOwner && (
                <div className="card">
                  <div className="label">Scurtături</div>
                  <div className="form">
                    <a className="btn" href="#/eveniment-nou"><CalendarDays size={18} /> Repetiție / eveniment nou</a>
                    <a className="btn" href="#/cantare-noua"><Music size={18} /> Cântare nouă (scanează partitura)</a>
                    <a className="btn" href="#/anunturi"><Megaphone size={18} /> Anunț</a>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="col">
          {r.data && (
            <>
              <div className="card">
                <div className="row"><div className="label"><Music2 size={18} /> Dirijori</div><span className="muted">{dirijori.length}</span></div>
                {dirijori.length === 0 && <p className="muted small">Niciunul încă.</p>}
                {dirijori.map((m) => (
                  <div key={m.user_id} className="member">
                    <VoiceTag v={m.voice} />
                    <span className="grow">{m.name}{m.user_id === me.id ? ' (tu)' : ''}</span>
                    {isOwner && m.role === 'dirijor' && (
                      <button className="btn sm" onClick={() => act(() => api.setMember(cid, m.user_id, 'admin', 'activ'))}>Dă-i drepturi complete</button>
                    )}
                    {isOwner && m.role === 'admin' && (
                      <button className="icon-btn" title="Predă rolul de admin principal" aria-label={'Fă-l pe ' + m.name + ' admin principal'} onClick={() => act(async () => { if (await confirmare(`Îl faci pe ${m.name} admin principal? Tu rămâi dirijor și nu mai poți numi dirijori.`, { da: 'Predă rolul' })) await api.transferOwner(cid, m.user_id) })}><Crown size={16} /></button>
                    )}
                    {isOwner && (
                      <button className="icon-btn" aria-label={'Scoate rolul lui ' + m.name} title="Nu mai e dirijor (rămâne corist)" onClick={() => act(async () => { if (await confirmare(`${m.name} nu mai e dirijor? Rămâne corist.`)) await api.setMember(cid, m.user_id, 'corist', 'activ') })}><UserMinus size={16} /></button>
                    )}
                  </div>
                ))}
              </div>
              <Invite owner={isOwner} />
            </>
          )}
        </div>
      </main>
    </>
  )
}
