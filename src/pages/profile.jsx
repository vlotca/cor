import { useEffect, useState } from 'react'
import { Bell, LogOut, Users, Pencil, Library, ChevronDown, ChevronUp, Palette, Languages, Lock, CloudUpload, QrCode } from 'lucide-react'
import { api } from '../api'
import { useSession, useLoad, Header, Err, toast, confirmare, AsyncButton, VoiceTag } from '../ui'
import { VoicePicker } from './choir'
import { MfaSettings } from './mfa'
import { PasskeySettings } from './passkey'
import { KeySettings, useKeyInfo } from './cheie'
import { getTheme, applyTheme } from '../lib/theme'
import { LANGS, getLang, setLang } from '../lib/i18n'
import { enablePush, disablePush, pushActive, isIOS, isStandalone } from '../lib/push'
import { ROLES, VOICES } from '../config'

export function Profile() {
  const { me, choir, cid, refresh, sup } = useSession()
  const [name, setName] = useState(choir.name)
  const [voice, setVoice] = useState(choir.voice)
  const [push, setPush] = useState(null)
  const [edit, setEdit] = useState(false)
  const [err, setErr] = useState('')
  const ow = useLoad(() => api.choirOwner(cid), [cid])
  const rol = ow.loading || ow.data === me.id ? null : ROLES[choir.role]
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
  const [theme, setTheme] = useState(getTheme())
  const cheie = useKeyInfo()
  const [fold, setFold] = useState(null) // o singură secțiune deschisă

  return (
    <>
      <Header title="Profil" />
      <main className="narrow">
        {!choir.member ? (
          <div className="card">
            <b>Administrator general</b>
            <div className="muted small">{me.email} · nu ești membru în {choir.choir_name}</div>
          </div>
        ) : edit ? (
          <div className="card form">
            <div className="muted small">{me.email}{rol && <> · <span>{rol}</span></>} · {choir.choir_name}</div>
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
              <div className="muted small"><span>{VOICES[choir.voice]}</span>{rol && <> · <span>{rol}</span></>} · {me.email}</div>
            </div>
            <button className="btn sm" onClick={() => setEdit(true)}><Pencil size={16} /> Modifică</button>
          </div>
        )}

        <Fold icon={<Bell size={18} />} title="Notificări" open={fold === 'Notificări'} onToggle={() => setFold(fold === 'Notificări' ? null : 'Notificări')} info={<span className={push ? 'ok' : 'muted'}>{push ? 'Active' : 'Oprite'}</span>}>
          <p className="muted small">Primești anunțurile, programul nou și mesajele din chat pe acest dispozitiv.</p>
          {isIOS() && !isStandalone() && <p className="small card warn">Pe iPhone: apasă Partajează › „Adaugă pe ecranul principal”, apoi deschide aplicația de acolo și activează notificările.</p>}
          <Err e={err} />
          <button className="btn" onClick={togglePush}>{push ? 'Oprește notificările' : 'Activează notificările'}</button>
        </Fold>

        <Fold icon={<Palette size={18} />} title="Aspect" open={fold === 'Aspect'} onToggle={() => setFold(fold === 'Aspect' ? null : 'Aspect')} info={{ auto: 'Automat', light: 'Luminos', dark: 'Întunecat' }[theme]}>
          <div className="seg">
            {[['auto', 'Automat'], ['light', 'Luminos'], ['dark', 'Întunecat']].map(([k, l]) => (
              <button key={k} className={theme === k ? 'on' : ''} onClick={() => { applyTheme(k); setTheme(k) }}>{l}</button>
            ))}
          </div>
        </Fold>

        <Fold icon={<Languages size={18} />} title="Limba" open={fold === 'Limba'} onToggle={() => setFold(fold === 'Limba' ? null : 'Limba')} info={LANGS.find(([k]) => k === getLang())?.[1]}>
          <div className="seg">
            {LANGS.map(([k, l]) => <button key={k} className={getLang() === k ? 'on' : ''} onClick={() => getLang() !== k && setLang(k)}>{l}</button>)}
          </div>
        </Fold>

        {cheie && (
          <Fold icon={<CloudUpload size={18} />} title="Copia chatului" open={fold === 'Copia chatului'} onToggle={() => setFold(fold === 'Copia chatului' ? null : 'Copia chatului')} info={<span className={cheie.ok ? 'ok' : 'muted'}>{cheie.text}</span>}>
            <KeySettings />
          </Fold>
        )}

        <Fold icon={<Lock size={18} />} title="Securitate" open={fold === 'Securitate'} onToggle={() => setFold(fold === 'Securitate' ? null : 'Securitate')} info="Parolă, amprentă, verificare în 2 pași">
          <ChangePassword />
          <PasskeySettings />
          <MfaSettings />
        </Fold>

        <a className="btn" href="#/dispozitive"><QrCode size={18} /> Conectează alt dispozitiv</a>
        <a className="btn" href="#/membri"><Users size={18} /> Membrii corului</a>
        <a className="btn" href="#/coruri"><Library size={18} /> {sup ? 'Toate corurile' : 'Coruri'}</a>
        <button className="btn" onClick={() => api.signOut()}><LogOut size={18} /> Ieși din cont</button>
        <a className="btn link" href="./confidentialitate">Confidențialitate</a>
        <DeleteAccount />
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

function DeleteAccount() {
  const [open, setOpen] = useState(false)
  const [p, setP] = useState('')
  if (!open) return <button className="btn link danger-text" onClick={() => setOpen(true)}>Șterge contul</button>
  return (
    <div className="card form">
      <b>Ștergi contul definitiv?</b>
      <p className="muted small mt0">Se pierd confirmările tale. Scrie parola ca să confirmi.</p>
      <label>Parola<input type="password" autoComplete="current-password" value={p} onChange={(e) => setP(e.target.value)} /></label>
      <AsyncButton className="btn danger" onClick={async () => {
        await api.checkPassword(p)
        if (!(await confirmare('Ultima confirmare: ștergi contul?', { da: 'Șterge contul', pericol: true }))) return
        await api.deleteAccount()
      }}>Șterge contul</AsyncButton>
      <button className="btn link" onClick={() => { setOpen(false); setP('') }}>Anulează</button>
    </div>
  )
}

// Secțiune strânsă: se vede doar titlul (și starea), atingi ca să se deschidă
function Fold({ icon, title, info, open, onToggle, children }) {
  return (
    <div className="card form fold">
      <button className="fold-head" onClick={onToggle} aria-expanded={open}>
        <b>{icon} {title}</b>
        <span className="muted small">{info} {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}</span>
      </button>
      {open && children}
    </div>
  )
}
