// Supabase Edge Function „push”: trimite o notificare pe toate telefoanele unor utilizatori.
// O apelează baza de date (notify_user / notify_choir) cu antetul x-push-secret.
// Secrete necesare (Edge Functions › Secrets): PUSH_SECRET, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY.
// La creare: dezactivează „Verify JWT” (securitatea o dă PUSH_SECRET).
import webpush from 'npm:web-push@3.6.7'
import { createClient } from 'npm:@supabase/supabase-js@2'

const PUSH_SECRET = Deno.env.get('PUSH_SECRET')!
webpush.setVapidDetails('mailto:cor@example.com', Deno.env.get('VAPID_PUBLIC_KEY')!, Deno.env.get('VAPID_PRIVATE_KEY')!)
const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

Deno.serve(async (req) => {
  if (req.headers.get('x-push-secret') !== PUSH_SECRET) return new Response('Neautorizat', { status: 401 })
  const { user_ids, title, body, url, enc } = await req.json()
  if (!Array.isArray(user_ids) || !user_ids.length) return Response.json({ sent: 0 })
  const { data: subs, error } = await sb.from('push_subscriptions').select('*').in('user_id', user_ids.slice(0, 500))
  if (error) return new Response(error.message, { status: 500 })

  const payload = JSON.stringify({ title, body, url, enc }) // enc = mesaj de chat criptat, îl deschide telefonul (public/sw.js)
  let sent = 0
  await Promise.all(
    (subs ?? []).map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 3600, urgency: 'high' })
        sent++
      } catch (e) {
        // Abonament expirat sau anulat: se șterge
        if (e?.statusCode === 404 || e?.statusCode === 410) await sb.from('push_subscriptions').delete().eq('endpoint', s.endpoint)
        else console.error('push error', e?.statusCode, e?.body)
      }
    }),
  )
  return Response.json({ sent })
})
