import { useState } from 'react'
import { Crown, Music2, UserMinus, Users, ChevronRight, Plus, Music, CalendarDays, Megaphone, Activity, Database, ChevronDown, ChevronUp } from 'lucide-react'
import { ACTIVITY_LOG } from '../config'
import { usageBars } from '../lib/usage'
import { api } from '../api'
import { useSession, useLoad, Header, Loading, Err, Empty, VoiceTag, toast, confirmare, AsyncButton } from '../ui'
import { Invite } from './members'

// Administrare. Adminul principal numește/scoate dirijori (= admini secundari, rolul „admin” în bază).
// Dirijorii văd un panou limitat: cereri, invitație, scurtături și lista dirijorilor.
export function Admin() {
  const { cid, admin, me, refresh, choir, sup } = useSession()
  const r = useLoad(() => Promise.all([api.listMembers(cid), api.choirOwner(cid).catch(() => null)]), [cid])
  const [pick, setPick] = useState('')
  if (!admin) return <><Header title="Administrare" /><main><Empty>Doar administratorul și dirijorii văd această pagină.</Empty></main></>
  const [all, owner] = r.data || [[], null]
  const isOwner = owner === me.id || sup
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
          {sup && <a className="card row" href="#/coruri" style={{ textDecoration: 'none', color: 'inherit' }}><span><Crown size={18} /> <b>Toate corurile</b> · creează, redenumește, schimbă codul</span><ChevronRight size={18} /></a>}
          {sup && ACTIVITY_LOG && <a className="card row" href="#/activitate" style={{ textDecoration: 'none', color: 'inherit' }}><span><Activity size={18} /> <b>Activitate membri</b> · cine intră și ce deschide</span><ChevronRight size={18} /></a>}
          {sup && <Usage />}
          {r.loading && !r.data ? <Loading /> : (
            <>
              {isOwner ? (
                <div className="card">
                  <div className="label"><Crown size={18} /> Administrator</div>
                  <p className="mt0">{ownerM ? <b>{ownerM.name} (tu)</b> : <span className="muted">—</span>}</p>
                  <p className="muted small mt0">Doar tu numești sau scoți dirijori. Dirijorii acceptă membri și gestionează programul, cântările, partiturile și anunțurile.</p>
                </div>
              ) : (
                <div className="card">
                  <div className="label"><Music2 size={18} /> {choir.choir_name}</div>
                  <p className="muted small mt0">Ești dirijor: accepți membri și gestionezi programul, cântările și anunțurile.</p>
                </div>
              )}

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

// Consum Supabase față de limitele planului gratuit (doar administratorul general, SQL 022)
const culoare = (p) => (p >= 80 ? '#d92d20' : p > 50 ? 'var(--gold)' : 'var(--pr)')
const Bar = ({ p }) => <div className="usage-bar"><i style={{ width: Math.max(1, p) + '%', background: culoare(p) }} /></div>

function Usage() {
  const r = useLoad(() => api.adminUsage(), [])
  const [open, setOpen] = useState(false)
  if (r.error) return <div className="card small muted"><Database size={16} /> Consum: {/admin_usage/.test(r.error.message || r.error) ? 'lipsește migrarea 022_consum.sql' : String(r.error.message || r.error)}</div>
  if (!r.data) return null
  const bars = usageBars(r.data)
  const max = Math.max(...bars.map((b) => b.p))
  return (
    <button className="card usage-card" onClick={() => setOpen(!open)} aria-expanded={open}>
      <div className="row small">
        <span><Database size={16} /> Consum Supabase{max >= 80 ? ' · aproape de limită!' : ''}</span>
        <span className="muted">{Math.round(max)}% {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}</span>
      </div>
      <Bar p={max} />
      {open && (
        <>
          {bars.map((b) => (
            <div key={b.l} className="usage">
              <div className="row small"><span>{b.l}</span><span className="muted">{b.t}</span></div>
              <Bar p={b.p} />
            </div>
          ))}
          <div className="muted small">{r.data.files} fișiere. Traficul lunar (5 GB) îl vezi în panoul Supabase.</div>
        </>
      )}
    </button>
  )
}
