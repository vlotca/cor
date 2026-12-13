import { useState } from 'react'
import { Crown, ShieldCheck, Music2, UserMinus, Users, ChevronRight, Plus } from 'lucide-react'
import { api } from '../api'
import { useSession, useLoad, Header, Loading, Err, Empty, VoiceTag, toast, confirmare, AsyncButton } from '../ui'
import { Invite } from './members'

// Administrare: adminul principal numește admini secundari și dirijori; adminii secundari doar dirijori
export function Admin() {
  const { cid, admin, me, refresh, choir } = useSession()
  const r = useLoad(() => Promise.all([api.listMembers(cid), api.choirOwner(cid).catch(() => null)]), [cid])
  const [pickUser, setPickUser] = useState('')
  const [pickRole, setPickRole] = useState('admin')
  if (!admin) return <><Header title="Administrare" /><main><Empty>Doar adminii văd această pagină.</Empty></main></>
  const [all, owner] = r.data || [[], null]
  const isOwner = owner === me.id
  const active = all.filter((m) => m.status === 'activ')
  const pending = all.filter((m) => m.status !== 'activ')
  const ownerM = active.find((m) => m.user_id === owner)
  const admins = active.filter((m) => m.role === 'admin' && m.user_id !== owner)
  const dirijori = active.filter((m) => m.role === 'dirijor')
  const candidates = active.filter((m) => m.user_id !== owner && m.user_id !== me.id && (isOwner || m.role === 'corist'))
  const roles = isOwner ? { admin: 'Admin secundar', dirijor: 'Dirijor' } : { dirijor: 'Dirijor' }
  const role = roles[pickRole] ? pickRole : 'dirijor'

  const act = async (fn) => {
    try {
      await fn()
      r.reload()
      refresh()
    } catch (e) {
      toast(e.message, 'error')
    }
  }
  const setRole = (m, newRole, msg) => act(async () => {
    if (msg && !(await confirmare(msg))) return
    await api.setMember(cid, m.user_id, newRole, 'activ')
    toast('Salvat')
  })
  const canChange = (m) => m.user_id !== me.id && m.user_id !== owner && (isOwner || m.role !== 'admin')

  const Person = ({ m, children }) => (
    <div className="member">
      <VoiceTag v={m.voice} />
      <span className="grow">{m.name}{m.user_id === me.id ? ' (tu)' : ''}</span>
      {children}
    </div>
  )

  return (
    <>
      <Header title="Administrare" />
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
                    ? 'Doar tu numești sau scoți admini secundari. Rolul principal îl poți preda unui admin secundar (butonul 👑 de mai jos).'
                    : `Ești admin secundar în ${choir.choir_name}: accepți membri, numești dirijori și adaugi partituri.`}
                </p>
              </div>

              <div className="card">
                <div className="label"><Plus size={18} /> Numește</div>
                {candidates.length === 0 ? <p className="muted small">Nu sunt alți membri activi. Invită-i cu linkul de mai jos.</p> : (
                  <div className="form">
                    <select value={pickUser} onChange={(e) => setPickUser(e.target.value)} aria-label="Membru">
                      <option value="">Alege un membru…</option>
                      {candidates.map((m) => <option key={m.user_id} value={m.user_id}>{m.name} ({m.voice}){m.role !== 'corist' ? ' · acum ' + (m.role === 'admin' ? 'admin' : 'dirijor') : ''}</option>)}
                    </select>
                    <div className="seg">
                      {Object.entries(roles).map(([k, n]) => <button key={k} type="button" className={role === k ? 'on' : ''} onClick={() => setPickRole(k)}>{n}</button>)}
                    </div>
                    <p className="muted small mt0">
                      {role === 'admin' ? 'Admin secundar: acceptă membri, numește dirijori, gestionează program, cântări și anunțuri.' : 'Dirijor: gestionează programul, cântările, partiturile și anunțurile.'}
                    </p>
                    <AsyncButton className="btn primary" disabled={!pickUser} onClick={async () => {
                      const m = active.find((x) => x.user_id === pickUser)
                      await api.setMember(cid, m.user_id, role, 'activ')
                      toast(`${m.name} e acum ${roles[role].toLowerCase()}`)
                      setPickUser('')
                      r.reload()
                      refresh()
                    }}>Numește</AsyncButton>
                  </div>
                )}
              </div>

              {pending.length > 0 && (
                <a className="card row" href="#/membri" style={{ textDecoration: 'none', color: 'inherit' }}>
                  <span><Users size={18} /> <b>{pending.length}</b> {pending.length === 1 ? 'cerere nouă' : 'cereri noi'} de intrare în cor</span>
                  <ChevronRight size={18} />
                </a>
              )}
            </>
          )}
        </div>

        <div className="col">
          {r.data && (
            <>
              <div className="card">
                <div className="row"><div className="label"><ShieldCheck size={18} /> Admini secundari</div><span className="muted">{admins.length}</span></div>
                {admins.length === 0 && <p className="muted small">Niciunul încă.</p>}
                {admins.map((m) => (
                  <Person key={m.user_id} m={m}>
                    {isOwner && (
                      <>
                        <button className="icon-btn" title="Predă rolul de admin principal" aria-label={'Fă-l pe ' + m.name + ' admin principal'} onClick={() => act(async () => { if (await confirmare(`Îl faci pe ${m.name} admin principal? Tu rămâi admin secundar și nu mai poți numi admini.`, { da: 'Predă rolul' })) await api.transferOwner(cid, m.user_id) })}><Crown size={16} /></button>
                        <button className="btn sm" onClick={() => setRole(m, 'dirijor', `${m.name} rămâne doar dirijor?`)}>Doar dirijor</button>
                        <button className="icon-btn" aria-label={'Scoate rolul lui ' + m.name} title="Scoate rolul (rămâne corist)" onClick={() => setRole(m, 'corist', `Scoți rolul de admin lui ${m.name}? Rămâne corist.`)}><UserMinus size={16} /></button>
                      </>
                    )}
                  </Person>
                ))}
              </div>

              <div className="card">
                <div className="row"><div className="label"><Music2 size={18} /> Dirijori</div><span className="muted">{dirijori.length}</span></div>
                {dirijori.length === 0 && <p className="muted small">Niciunul încă.</p>}
                {dirijori.map((m) => (
                  <Person key={m.user_id} m={m}>
                    {isOwner && <button className="btn sm" onClick={() => setRole(m, 'admin', `Îl faci pe ${m.name} admin secundar?`)}>Fă-l admin</button>}
                    {canChange(m) && <button className="icon-btn" aria-label={'Scoate rolul lui ' + m.name} title="Scoate rolul (rămâne corist)" onClick={() => setRole(m, 'corist', `Scoți rolul de dirijor lui ${m.name}? Rămâne corist.`)}><UserMinus size={16} /></button>}
                  </Person>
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
