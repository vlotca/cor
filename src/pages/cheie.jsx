import { useState } from 'react'
import { KeyRound, Lock, Copy } from 'lucide-react'
import { api } from '../api'
import { useSession, useLoad, toast, confirmare, AsyncButton, nr } from '../ui'
import { useE2e, sync, myCode, useCode as recupereaza, resetIdentity, freshKey, startEncryption } from '../lib/e2e'
import { driveOn, goDrive, takeDrive, driveSave, driveLoad, driveMail } from '../lib/drive'

const GDrive = ({ mode, children, className = 'btn' }) => {
  const { me } = useSession()
  return driveOn ? <button className={className} onClick={() => goDrive(mode, me.id)}>{children}</button> : null
}

// După întoarcerea de la Google: salvează codul sau îl aduce înapoi
export async function finishDrive(uid, cid) {
  const b = takeDrive()
  if (!b || b.uid !== uid) return
  try {
    if (!b.token) throw new Error('Google nu a dat acces la copia chatului')
    await sync(cid)
    if (b.mode === 'save') {
      const code = myCode()
      if (!code) throw new Error('Cheia chatului lipsește pe acest dispozitiv')
      await driveSave(b.token, uid, code)
      await api.keySaved('drive')
      await api.setDriveMail(await driveMail(b.token)).catch(() => {})
      toast('Copia e în Google Drive')
    } else {
      const code = await driveLoad(b.token, uid)
      if (!code) throw new Error('Nu e nicio copie în acest cont Google')
      const mail = await driveMail(b.token)
      if (b.mode === 'mail') { // copia exista deja: aflăm doar contul
        if (code !== myCode()) throw new Error('Copia din acest cont Google nu e cea actuală')
        if (!mail) throw new Error('Google Drive nu a răspuns. Încearcă din nou.')
        await api.setDriveMail(mail)
        return toast('Contul Google a fost găsit')
      }
      await recupereaza(code, cid)
      if (mail) await api.setDriveMail(mail).catch(() => {})
      toast('Chatul a fost recuperat')
    }
    await sync(cid)
  } catch (e) {
    toast(e.message, 'error')
  }
}

// null = criptarea nu e disponibilă (SQL 032 lipsește) sau se încarcă
export function useKeyInfo() {
  const { cid } = useSession()
  const s = useE2e(cid)
  if (s.status === 'load' || s.status === 'off') return null
  if (s.status === 'recover') return { text: 'De recuperat' }
  return s.saved ? { ok: true, text: s.saved === 'drive' ? 'În Google Drive' : 'Cod notat' } : { text: 'Nesalvată' }
}

function DriveAccount() {
  const r = useLoad(() => api.driveMail(), [])
  return (
    <>
      <p className="muted small">Copia e în Google Drive</p>
      {r.data ? <p className="small" style={{ overflowWrap: 'anywhere' }}>{`Cont Google: ${r.data}`}</p>
        : !r.loading && <GDrive mode="mail" className="btn link">Vezi în ce cont Google este</GDrive>}
    </>
  )
}

// În Profil: copia în Drive sau codul de recuperare
export function KeySettings() {
  const { cid } = useSession()
  const s = useE2e(cid)
  const [code, setCode] = useState(null)
  if (s.status === 'recover') return <Recover />
  // Cu copia în Drive nu mai e nimic de făcut: nici salvare, nici cod. La o cheie nouă, „saved” se golește și butoanele revin
  if (driveOn && s.saved === 'drive') return <DriveAccount />
  return (
    <>
      <p className="muted small">Cu ea îți recuperezi chatul pe alt telefon.</p>
      <GDrive mode="save" className="btn primary">Salvează în Google Drive</GDrive>
      {!code ? <button className="btn" onClick={() => setCode(myCode())}><KeyRound size={18} /> Arată codul de recuperare</button> : (
        <>
          <div className="code pre center" style={{ fontFamily: 'monospace', userSelect: 'all', overflowWrap: 'anywhere' }}>{code}</div>
          <button className="btn" onClick={() => navigator.clipboard.writeText(code).then(() => toast('Copiat'), () => toast('Nu s-a putut copia', 'error'))}><Copy size={18} /> Copiază codul</button>
          {!s.saved && <AsyncButton className="btn primary" onClick={async () => { await api.keySaved('cod'); await sync(cid); toast('Salvat') }}>L-am notat</AsyncButton>}
        </>
      )}
    </>
  )
}

function Recover() {
  const { cid } = useSession()
  const [t, setT] = useState('')
  return (
    <>
      <GDrive mode="restore" className="btn primary">Recuperează din Google Drive</GDrive>
      <label>Codul de recuperare<input value={t} onChange={(e) => setT(e.target.value)} autoCapitalize="characters" autoComplete="off" spellCheck={false} /></label>
      <AsyncButton className="btn" disabled={!t.trim()} onClick={async () => { await recupereaza(t, cid); toast('Chatul a fost recuperat') }}>Recuperează cu codul</AsyncButton>
      <AsyncButton className="btn link" onClick={async () => {
        if (await confirmare('Fără copie, mesajele apar după ce un alt membru al corului deschide aplicația. Continui?', { da: 'Continuă' })) await resetIdentity(cid)
      }}>Nu am nicio copie</AsyncButton>
    </>
  )
}

// În chat: doar când e ceva de făcut
export function KeyBanner() {
  const { cid, leader } = useSession()
  const s = useE2e(cid)
  if (s.status === 'recover' && s.epoch > 0) return (
    <div className="card form">
      <b><Lock size={18} /> <span>Recuperează chatul pe acest dispozitiv</span></b>
      <Recover />
    </div>
  )
  if (s.status === 'wait') return (
    <div className="card form">
      <b><Lock size={18} /> <span>Se așteaptă cheia chatului</span></b>
      <p className="muted small">Contul tău nu are încă cheia chatului. O primește singur când deschide aplicația un membru care o are deja. Poți închide aplicația; când revii, mesajele vor fi aici.</p>
      {leader && (
        <AsyncButton className="btn link" onClick={async () => {
          if (await confirmare('Mesajele vechi rămân închise până când cineva regăsește cheia lor. Pornești o cheie nouă?', { da: 'Pornește', pericol: true })) await freshKey(cid)
        }}>Nimeni nu mai are cheia</AsyncButton>
      )}
    </div>
  )
  if (s.status === 'on' && !s.saved) return (
    <a className="card row" href="#/profil" style={{ textDecoration: 'none', color: 'inherit' }}>
      <span><KeyRound size={18} /> <b>Salvează copia chatului</b></span>
      <span className="muted small">Profil › Copia chatului</span>
    </a>
  )
  return null
}

// Admin, doar administratorul general: pornește criptarea și trece și mesajele vechi
export function EncryptCard() {
  const { cid } = useSession()
  const s = useE2e(cid)
  const r = useLoad(() => (s.epoch >= 0 ? api.plainCount(cid) : Promise.resolve(null)), [cid, s.epoch])
  const [n, setN] = useState(null)
  if (!(s.epoch >= 0) || (s.status === 'on' && r.data === 0)) return null
  if (s.status === 'recover' || s.status === 'wait') return null
  async function start() {
    if (!s.saved) throw new Error('Salvează întâi copia ta: Profil › Copia chatului')
    if (!(await confirmare('Criptezi chatul și mesajele vechi? Nu se poate anula.', { da: 'Criptează' }))) return
    setN(0)
    try {
      await startEncryption(cid)
      const left = await api.encryptOld(cid, setN)
      toast(left ? 'Au rămas mesaje necriptate. Apasă din nou.' : 'Chatul e criptat', left ? 'error' : 'ok')
    } finally {
      setN(null)
      r.reload()
    }
  }
  return (
    <div className="card form">
      <div className="row"><b><Lock size={18} /> <span>Criptarea chatului</span></b><span className="muted small">{s.ready} / {s.total} <span>pregătiți</span></span></div>
      <AsyncButton className="btn primary" onClick={start}>{n !== null ? `Se criptează… ${n} / ${r.data ?? ''}` : s.status === 'on' ? 'Continuă criptarea' : 'Criptează chatul'}</AsyncButton>
      {s.status === 'on' && r.data > 0 && <span className="muted small">{nr(r.data, 'mesaj vechi', 'mesaje vechi')}</span>}
    </div>
  )
}
