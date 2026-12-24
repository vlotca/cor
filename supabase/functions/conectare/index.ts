// Supabase Edge Function „conectare”: intrarea pe alt dispozitiv cu cod QR (src/lib/qrlink.js, SQL 034).
// Dă unui om deja intrat în cont un bilet de unică folosință pentru același cont. Telefonul lui îl trimite închis dispozitivului nou.
// Verificarea în 2 pași rămâne: dispozitivul nou cere și el codul, dacă e activată.
// Se publică automat din GitHub (.github/workflows/supabase-functions.yml).
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (b: unknown, status = 200) => Response.json(b, { status, headers: { ...cors, 'Cache-Control': 'no-store' } })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'POST' }, 405)
  const url = Deno.env.get('SUPABASE_URL')!
  const auth = req.headers.get('Authorization') ?? ''
  const sb = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } })
  const { data: { user } } = await sb.auth.getUser(auth.replace(/^Bearer /i, ''))
  const { data: mfa } = await sb.rpc('mfa_ok')
  if (!user?.email || mfa !== true) return json({ error: 'Neautorizat' }, 403)

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })
  const { data, error } = await admin.auth.admin.generateLink({ type: 'magiclink', email: user.email })
  if (error || data.user?.id !== user.id) {
    console.error('generateLink', error?.message)
    return json({ error: 'Nu s-a putut face biletul' }, 502)
  }
  return json({ token: data.properties.hashed_token })
})
