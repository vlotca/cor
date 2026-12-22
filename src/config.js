// Setări ale aplicației
export const APP_NAME = 'Cor'
// Cheia publică VAPID pentru notificări push (se generează o dată; vezi README)
export const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY || ''

// Jurnal de activitate (temporar, până la lansare): pune false ca să nu se mai înregistreze nimic
export const ACTIVITY_LOG = true

export const VOICES = { S: 'Sopran', A: 'Alto', T: 'Tenor', B: 'Bas' }
// Dirijorii sunt adminii secundari (rolul „admin” în baza de date); „dirijor” vechi = la fel, fără acceptare membri
export const ROLES = { admin: 'Dirijor', dirijor: 'Dirijor', corist: 'Corist' }
export const KINDS = { repetitie: 'Repetiție', serviciu: 'Program la biserică', concert: 'Concert', altul: 'Program special' }
// Alegeri rapide la „Programează”: tip + titlu + ziua/ora obișnuită (zi: 5 = vineri, 6 = sâmbătă)
export const PRESETS = [
  { kind: 'repetitie', title: 'Repetiție', zi: 6, h: 9, m: 0 },
  { kind: 'serviciu', title: 'Vineri seara', zi: 5, h: 19, m: 30 },
  { kind: 'serviciu', title: 'Școala de Sabat', zi: 6, h: 9, m: 30 },
  { kind: 'serviciu', title: 'Serviciu divin', zi: 6, h: 11, m: 0 },
  { kind: 'concert', title: 'Concert', zi: 6, h: 18, m: 0 },
  { kind: 'altul', title: 'Program special', zi: 6, h: 16, m: 0 },
]
export const REPETA = { saptamanal: 'Săptămânal', '2saptamani': 'La 2 săptămâni', lunar: 'Lunar' }
export const ATT = { da: 'Vin', poate: 'Poate', nu: 'Nu vin' }
