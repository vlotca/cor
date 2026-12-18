// Consum Supabase față de limitele planului gratuit
const MB = 1024 * 1024
const marime = (b) => (b >= 1024 * MB ? (b / 1024 / MB).toFixed(2) + ' GB' : (b / MB).toFixed(1) + ' MB')
export const usageBars = (u) => [
  ['Fișiere (partituri, audio, chat)', u.storage_bytes, 1024 * MB, marime(u.storage_bytes) + ' din 1 GB'],
  ['Baza de date', u.db_bytes, 500 * MB, marime(u.db_bytes) + ' din 500 MB'],
  ['Utilizatori activi (30 zile)', u.active_30, 50000, u.active_30 + ' din 50.000 (' + u.users + ' conturi)'],
].map(([l, v, max, t]) => ({ l, t, p: Math.min(100, (v / max) * 100) }))
export const usageMax = (u) => Math.max(...usageBars(u).map((b) => b.p))
