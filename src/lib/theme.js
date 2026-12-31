// Tema: 'auto' (ca telefonul), 'light' sau 'dark'. Se ține pe dispozitiv.
const mq = () => window.matchMedia('(prefers-color-scheme: dark)')
export const getTheme = () => localStorage.getItem('theme') || 'auto'
export function applyTheme(t = getTheme()) {
  localStorage.setItem('theme', t)
  const dark = t === 'dark' || (t === 'auto' && mq().matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#1b2327' : '#ffffff')
}
const dupaTelefon = () => getTheme() === 'auto' && applyTheme()
const urmarit = mq() // ținut într-o variabilă, ca să nu dispară ascultătorul
urmarit.addEventListener?.('change', dupaTelefon)
// Telefonul își poate schimba tema cât aplicația e în fundal, fără să anunțe: verificăm la revenire
document.addEventListener('visibilitychange', () => document.hidden || dupaTelefon())
addEventListener('pageshow', dupaTelefon)
