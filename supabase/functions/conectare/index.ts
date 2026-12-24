// Supabase Edge Function „conectare”: intrarea pe alt dispozitiv cu cod QR (src/lib/qrlink.js, SQL 034).
// Face pentru un om deja intrat în cont încă o sesiune, însemnată ca făcută prin QR. Telefonul lui o trimite închisă dispozitivului nou.
// Telefonul trebuie să fi trecut de verificarea în 2 pași (qr_can); dispozitivului nou nu i se mai cere.
// Cere și dovada că omul e chiar acum la telefon: o intrare proaspătă, cu amprenta sau parola, în același cont.
// Se publică automat din GitHub (.github/workflows/supabase-functions.yml).
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (b: unknown, status = 200) => Response.json(b, { status, headers: { ...cors, 'Cache-Control': 'no-store' } })

const claims = (jwt: string) => JSON.parse(atob(jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
// amr.timestamp = momentul intrării; nu se schimbă la reînnoirea sesiunii
async function proaspata(sb: ReturnType<typeof createClient>, jwt: string, id: string) {
  const { data } = await sb.auth.getUser(jwt)
  if (data.user?.id !== id) return false
  const amr = claims(jwt).amr
  return Array.isArray(amr) && amr.some((x) => x?.method !== 'otp' && x?.timestamp > Date.now() / 1000 - 120)
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST' }, 405)
  const url = Deno.env.get('SUPABASE_URL')!
  const auth = req.headers.get('Authorization') ?? ''
  const sb = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } })
  const { data: { user } } = await sb.auth.getUser(auth.replace(/^Bearer /i, ''))
  const { data: can } = await sb.rpc('qr_can')
  if (!user?.email || can !== true) return json({ error: 'Neautorizat' }, 403)
  const { proof } = await req.json().catch(() => ({}))
  if (typeof proof !== 'string' || !(await proaspata(sb, proof, user.id))) return json({ error: 'Lipsește confirmarea' }, 403)

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const { data, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email: user.email })
  if (error || data.user?.id !== user.id) {
    console.error('generateLink', error?.message)
    return json({ error: 'Nu s-a putut face sesiunea' }, 502)
  }
  const nou = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } })
  const v = await nou.auth.verifyOtp({ type: 'magiclink', token_hash: data.properties.hashed_token })
  const s = v.data.session
  if (v.error || !s) {
    console.error('verifyOtp', v.error?.message)
    return json({ error: 'Nu s-a putut face sesiunea' }, 502)
  }
  const { session_id } = claims(s.access_token)
  const lim = await admin.rpc('qr_limit', { sid: session_id, u: user.id })
  if (lim.error) {
    // neînsemnată nu o dăm nimănui
    console.error('qr_limit', lim.error.message)
    await nou.auth.signOut({ scope: 'local' })
    return json({ error: 'Nu s-a putut face sesiunea' }, 502)
  }
  return json({ access_token: s.access_token, refresh_token: s.refresh_token })
})
