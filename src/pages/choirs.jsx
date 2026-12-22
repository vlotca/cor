import { useState } from 'react'
import { Plus, Pencil, LogIn, LogOut, Check } from 'lucide-react'
import { api } from '../api'
import { useSession, useLoad, Header, Loading, Err, toast, confirmare, AsyncButton, go, nr } from '../ui'
import { VoicePicker } from './choir'

// Coruri: oricine vede lista și cere să intre cu codul. Administratorul general le gestionează pe toate.
export function Choirs() {
  const { sup } = useSession()
  return (
    <>
      <Header title={sup ? 'Toate corurile' : 'Coruri'} back="/profil" />
      <main className="narrow">{sup ? <SuperChoirs /> : <ChoirList />}</main>
    </>
  )
}

function ChoirList() {
  const { choir, cid, pick, refresh } = useSession()
  const r = useLoad(() => api.listChoirs(), [])
  const [open, setOpen] = useState(null)
  const [code, setCode] = useState('')
  if (r.loading && !r.data) return <Loading />
  return (
    <>
      <Err e={r.error} />
      <p className="muted small mt0">Fiecare cor e separat: program, cântări, anunțuri. Ca să intri, ai nevoie de codul corului; dirijorul te acceptă apoi.</p>
      {(r.data || []).map((c) => (
        <div key={c.id} className="card form">
          <div className="row">
            <span><b>{c.name}</b> <span className="muted small">· <span>{nr(c.members, 'membru', 'membri')}</span></span></span>
            {c.my_status === 'activ' ? (
              c.id === cid ? <span className="ok small"><Check size={14} /> deschis</span> : <button className="btn sm" data-ctx="cor" onClick={() => { pick(c.id); go('/') }}>Intră</button>
            ) : c.my_status ? <span className="muted small">în așteptare</span> : (
              <button className="btn sm" onClick={() => { setOpen(c.id); setCode('') }}>Cere să intri</button>
            )}
          </div>
          {c.my_status && (
            <AsyncButton className="btn link" onClick={async () => {
              const activ = c.my_status === 'activ'
              if (!(await confirmare(activ ? `Ieși din ${c.name}? Ca să revii, trebuie să te accepte din nou dirijorul.` : `Retragi cererea pentru ${c.name}?`, { da: activ ? 'Ieși' : 'Retrage', pericol: true }))) return
              await api.leaveChoir(c.id)
              toast(activ ? 'Ai ieșit din cor' : 'Cerere retrasă')
              r.reload()
              await refresh()
            }}>{c.my_status === 'activ' ? 'Ieși din cor' : 'Retrage cererea'}</AsyncButton>
          )}
          {open === c.id && (
            <>
              <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Codul corului" maxLength={12} autoCapitalize="characters" />
              <AsyncButton className="btn primary" onClick={async () => {
                await api.joinChoir(code, choir.name, choir.voice || 'S', c.id)
                toast('Cerere trimisă. Aștepți acceptul dirijorului.')
                setOpen(null)
                r.reload()
                refresh()
              }}>Trimite cererea</AsyncButton>
            </>
          )}
        </div>
      ))}
    </>
  )
}

function SuperChoirs() {
  const { cid, pick, refresh, choir } = useSession()
  const r = useLoad(() => api.adminChoirs(), [])
  const [edit, setEdit] = useState(null) // id | 'nou'
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [voice, setVoice] = useState('B')
  const [joining, setJoining] = useState(null)
  const list = r.data || []
  const done = async () => {
    setEdit(null)
    setJoining(null)
    r.reload()
    await refresh()
  }
  if (r.loading && !r.data) return <Loading />
  return (
    <>
      <Err e={r.error} />
      {list.map((c) => (
        <div key={c.id} className="card form">
          {edit === c.id ? (
            <>
              <label>Numele corului<input value={name} onChange={(e) => setName(e.target.value)} /></label>
              <label>Codul<input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={12} autoCapitalize="characters" /></label>
              <AsyncButton className="btn primary" onClick={async () => { await api.updateChoir(c.id, name, code); toast('Salvat'); await done() }}>Salvează</AsyncButton>
              <button className="btn link" onClick={() => setEdit(null)}>Anulează</button>
            </>
          ) : (
            <>
              <div className="row">
                <span><b>{c.name}</b>{c.id === cid && <span className="ok small"> · deschis</span>}</span>
                <button className="icon-btn" aria-label="Modifică" onClick={() => { setEdit(c.id); setName(c.name); setCode(c.join_code) }}><Pencil size={16} /></button>
              </div>
              <div className="muted small">Cod <b>{c.join_code}</b> · <span>{nr(c.members, 'membru', 'membri')}</span>{c.pending > 0 && <> · <span>{nr(c.pending, 'cerere', 'cereri')}</span></>} · {c.me_member ? 'ești membru' : 'nu ești membru'}</div>
              {joining === c.id ? (
                <>
                  <div className="label">Vocea ta în acest cor</div>
                  <VoicePicker value={voice} onChange={setVoice} />
                  <AsyncButton className="btn primary" onClick={async () => { await api.superMembership(c.id, true, choir.name, voice); toast('Ești membru'); await done() }}>Devino membru</AsyncButton>
                </>
              ) : (
                <div className="row gap4">
                  {c.id !== cid && <button className="btn sm grow" data-ctx="cor" onClick={() => { pick(c.id); go('/') }}>Intră</button>}
                  {c.me_member ? (
                    <AsyncButton className="btn sm grow" onClick={async () => {
                      if (!(await confirmare(`Ieși ca membru din ${c.name}? Rămâi administrator.`, { da: 'Ieși' }))) return
                      await api.superMembership(c.id, false, '', null)
                      await done()
                    }}><LogOut size={16} /> Ieși ca membru</AsyncButton>
                  ) : <button className="btn sm grow" onClick={() => setJoining(c.id)}><LogIn size={16} /> Devino membru</button>}
                </div>
              )}
            </>
          )}
        </div>
      ))}
      {list.length < 5 && (edit === 'nou' ? (
        <div className="card form">
          <label>Numele corului<input value={name} onChange={(e) => setName(e.target.value)} placeholder="ex. Corul de tineri" /></label>
          <label>Codul (opțional)<input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="ex. EMAUS-TIN" maxLength={12} autoCapitalize="characters" /></label>
          <AsyncButton className="btn primary" onClick={async () => { await api.createChoir(name, code); toast('Cor creat'); await done() }}>Creează corul</AsyncButton>
          <button className="btn link" onClick={() => setEdit(null)}>Anulează</button>
        </div>
      ) : (
        <button className="btn add" onClick={() => { setEdit('nou'); setName(''); setCode('') }}><Plus size={18} /> Cor nou ({list.length}/5)</button>
      ))}
    </>
  )
}
