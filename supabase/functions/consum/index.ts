// Supabase Edge Function „consum”: traficul (egress) din luna curentă, doar pentru administratorul general.
// Citește Supabase Management API cu EGRESS_TOKEN (token „experimental API”), altfel MGMT_TOKEN.
// Se publică automat din GitHub (.github/workflows/supabase-functions.yml).
import { createClient } from 'npm:@supabase/supabase-js@2'

const API = 'https://api.supabase.com'
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (b: unknown, status = 200) => Response.json(b, { status, headers: cors })

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  })
  const { data: sup } = await sb.rpc('is_super')
  if (sup !== true) return json({ error: 'Neautorizat' }, 403)

  const token = Deno.env.get('EGRESS_TOKEN') || Deno.env.get('MGMT_TOKEN')
  if (!token) return json({ error: 'lipsește MGMT_TOKEN' }, 500)
  const h = { Authorization: `Bearer ${token}` }
  const ref = new URL(Deno.env.get('SUPABASE_URL')!).hostname.split('.')[0]

  const p = await fetch(`${API}/v1/projects/${ref}`, { headers: h })
  if (!p.ok) return json({ error: `proiect: ${p.status}` }, 502)
  const proj = await p.json()
  const org = proj.organization_slug ?? proj.organization_id

  const now = new Date()
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString()
  const end = new Date(Math.ceil(now.getTime() / 3600e3) * 3600e3).toISOString()
  const q = new URLSearchParams({ start_at: start, end_at: end, project_refs: ref })
  const r = await fetch(`${API}/v2/organizations/${org}/usage/meters/egress?${q}`, { headers: h })
  if (!r.ok) return json({ error: `trafic: ${r.status} ${(await r.text()).slice(0, 200)}` }, 502)
  const m = (await r.json())?.data?.attributes
  return json({ quantity: Number(m?.summary?.quantity ?? 0), unit: m?.unit ?? null, start })
})
