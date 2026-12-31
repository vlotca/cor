// Vocea din chat → text (Whisper, limba se recunoaște singură). Înregistrarea nu se păstrează nicăieri.
import { Buffer } from 'node:buffer'

// Aceleași valori publice ca în .env.production
const SUPABASE = 'https://lwzehnwzvcqigovkyrik.supabase.co'
const KEY = 'sb_publishable_MV6455uLHKMuk4hHxjgzjw_M30HDVA8'
const MAX = 4 * 1024 * 1024
const err = (status, code) => Response.json({ error: code }, { status })

export async function transcrie(ai, audio) {
  const r = await ai.run('@cf/openai/whisper-large-v3-turbo', {
    audio: Buffer.from(audio).toString('base64'),
    vad_filter: true,
    condition_on_previous_text: false,
  })
  return { text: (r.text || '').trim(), limba: r.transcription_info?.language }
}

export async function onRequestPost({ request, env }) {
  // doar pentru cine are cont în Cor
  const authorization = request.headers.get('authorization')
  if (!authorization) return err(401, 'cont')
  const u = await fetch(SUPABASE + '/auth/v1/user', { headers: { apikey: KEY, authorization } })
  if (!u.ok) return err(401, 'cont')
  if (+request.headers.get('content-length') > MAX) return err(413, 'mare')
  const audio = await request.arrayBuffer()
  if (!audio.byteLength || audio.byteLength > MAX) return err(413, 'mare')
  try {
    return Response.json(await transcrie(env.AI, audio))
  } catch (e) {
    console.error(e.message)
    return err(/neurons|allocation|4006/i.test(e.message) ? 429 : 502, 'ai')
  }
}
