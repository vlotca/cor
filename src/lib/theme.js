// Tema: 'auto' (ca telefonul), 'light' sau 'dark'. Se ține pe dispozitiv.
const mq = window.matchMedia('(prefers-color-scheme: dark)')
export const getTheme = () => localStorage.getItem('theme') || 'auto'
export function applyTheme(t = getTheme()) {
  localStorage.setItem('theme', t)
  const dark = t === 'dark' || (t === 'auto' && mq.matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#121219' : '#3d3a8c')
}
mq.addEventListener?.('change', () => applyTheme())
