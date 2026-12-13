// Setări ale aplicației
export const APP_NAME = 'Cor'
// Cheia publică VAPID pentru notificări push (se generează o dată; vezi README)
export const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY || ''

export const VOICES = { S: 'Sopran', A: 'Alto', T: 'Tenor', B: 'Bas' }
// Dirijorii sunt adminii secundari (rolul „admin” în baza de date); „dirijor” vechi = la fel, fără acceptare membri
export const ROLES = { admin: 'Dirijor', dirijor: 'Dirijor', corist: 'Corist' }
export const KINDS = { repetitie: 'Repetiție', serviciu: 'Serviciu divin', concert: 'Concert', altul: 'Altul' }
export const ATT = { da: 'Vin', poate: 'Poate', nu: 'Nu vin' }
