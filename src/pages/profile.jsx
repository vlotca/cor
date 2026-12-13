import { useEffect, useState } from 'react'
import { Bell, LogOut, Users, Pencil, HelpCircle } from 'lucide-react'
import { api } from '../api'
import { useSession, useLoad, Header, Err, toast, confirmare, AsyncButton, go, VoiceTag } from '../ui'
import { VoicePicker } from './choir'
import { MfaSettings } from './mfa'
import { enablePush, disablePush, pushActive, isIOS, isStandalone } from '../lib/push'
import { ROLES, VOICES } from '../config'

export function Profile() {
  const { me, choir, choirs, cid, pick, refresh } = useSession()
  const [name, setName] = useState(choir.name)
  const [voice, setVoice] = useState(choir.voice)
  const [push, setPush] = useState(null)
  const [edit, setEdit] = useState(false)
  const [err, setErr] = useState('')
  const owner = useLoad(() => api.choirOwner(cid), [cid]).data
  const rol = owner === undefined || owner === me.id ? null : ROLES[choir.role]
  useEffect(() => {
    pushActive().then(setPush)
  }, [])

  async function save() {
    await api.updateMe(cid, { name: name.trim(), voice })
    await refresh()
    setEdit(false)
    toast('Salvat')
  }
  async function togglePush() {
    setErr('')
    try {
      if (push) await disablePush()
      else await enablePush()
      setPush(await pushActive())
    } catch (e) {
      setErr(e.message)
    }
  }
  async function delAccount() {
    if (!(await confirmare('Ștergi contul definitiv? Se pierd confirmările tale.', { da: 'Șterge contul', pericol: true }))) return
    await api.deleteAccount()
  }

  return (
    <>
      <Header title="Eu" />
      <main className="narrow">
        {edit ? (
          <div className="card form">
            <div className="muted small">{me.email}{rol ? ' · ' + rol : ''} · {choir.choir_name}</div>
            <label>Numele<input value={name} onChange={(e) => setName(e.target.value)} /></label>
            <div className="label">Vocea</div>
            <VoicePicker value={voice} onChange={setVoice} />
            <AsyncButton className="btn primary" onClick={save}>Salvează</AsyncButton>
            <button className="btn link" onClick={() => { setName(choir.name); setVoice(choir.voice); setEdit(false) }}>Anulează</button>
          </div>
        ) : (
          <div className="card me-card">
            <VoiceTag v={choir.voice} />
            <div className="grow">
              <b>{choir.name}</b>
              <div className="muted small">{[VOICES[choir.voice], rol, me.email].filter(Boolean).join(' · ')}</div>
            </div>
            <button className="btn sm" onClick={() => setEdit(true)}><Pencil size={16} /> Modifică</button>
          </div>
        )}

        <div className="card form">
          <div className="row"><b><Bell size={18} /> Notificări</b><span className={push ? 'ok' : 'muted'}>{push ? 'Active' : 'Oprite'}</span></div>
          <p className="muted small">Primești anunțurile și repetițiile noi pe acest dispozitiv.</p>
          {isIOS() && !isStandalone() && <p className="small card warn">Pe iPhone: apasă Partajează › „Adaugă pe ecranul principal”, apoi deschide aplicația de acolo și activează notificările.</p>}
          <Err e={err} />
          <button className="btn" onClick={togglePush}>{push ? 'Oprește notificările' : 'Activează notificările'}</button>
        </div>

        <ChangePassword />
        <MfaSettings />

        <a className="btn" href="#/membri"><Users size={18} /> Membrii corului</a>
        <a className="btn" href="#/intrebari"><HelpCircle size={18} /> Întrebări și răspunsuri</a>
        {choirs.length > 1 && (
          <div className="card form">
            <b>Corurile mele</b>
            {choirs.map((c) => (
              <button key={c.choir_id} className={'btn' + (c.choir_id === cid ? ' primary' : '')} onClick={() => { pick(c.choir_id); go('/') }}>
                {c.choir_name}{c.status !== 'activ' ? ' (în așteptare)' : ''}
              </button>
            ))}
          </div>
        )}
        <button className="btn link" onClick={() => { sessionStorage.setItem('join', ''); refresh() }}>Intră în alt cor</button>
        <button className="btn" onClick={() => api.signOut()}><LogOut size={18} /> Ieși din cont</button>
        <AsyncButton className="btn link danger-text" onClick={delAccount}>Șterge contul</AsyncButton>
      </main>
    </>
  )
}

function ChangePassword() {
  const [open, setOpen] = useState(false)
  const [p, setP] = useState('')
  if (!open) return <button className="btn" onClick={() => setOpen(true)}>Schimbă parola</button>
  return (
    <div className="card form">
      <label>Parola nouă<input type="password" autoComplete="new-password" value={p} onChange={(e) => setP(e.target.value)} /></label>
      <AsyncButton className="btn primary" onClick={async () => {
        if (p.length < 8) throw new Error('Minim 8 caractere')
        await api.updatePassword(p)
        toast('Parola a fost schimbată')
        setOpen(false)
        setP('')
      }}>Salvează parola</AsyncButton>
    </div>
  )
}
