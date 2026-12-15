# Cor

Aplicație web (PWA) pentru cor: program de repetiții cu confirmare de prezență pe voci,
bibliotecă de cântări (versuri, partitură PDF pe tot ecranul, ton de start, audio pe voci S/A/T/B)
și anunțuri cu notificări push. Merge pe telefon, tabletă (mod partitură pe pupitru) și PC (panou dirijor).

**Aplicația:** https://cor-azs.pages.dev/ (Cloudflare Pages; vechea adresă https://cor-8m9.pages.dev/ rămâne activă în tranziție) (pe telefon: meniul browserului › „Adaugă pe ecranul principal”)

## Punere în funcțiune (o singură dată)

### 1. Baza de date (Supabase)
1. Creează un proiect nou pe https://supabase.com (regiunea EU).
2. SQL Editor › New query › lipește tot `supabase/schema.sql` › Run.
3. Authentication › URL Configuration › Site URL = `https://cor-azs.pages.dev/` (adresa exactă din Cloudflare); în Redirect URLs adaugă și `https://cor-8m9.pages.dev/**`.
4. Project Settings › API: copiază Project URL și cheia `publishable` (anon) în `.env.production`:
   ```
   VITE_SUPABASE_URL=https://xxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=sb_publishable_...
   ```
5. În aplicație: Cont nou › „Cor nou” › devii admin. Din „Membri” trimiți linkul de invitație.

### 2. Notificări push (opțional, se poate face mai târziu)
1. Generează cheile VAPID: `npx web-push generate-vapid-keys`.
2. Supabase › Edge Functions › creează funcția `push` cu codul din `supabase/functions/push/index.ts`,
   cu „Verify JWT” dezactivat.
3. Edge Functions › Secrets: `PUSH_SECRET` (un text lung la întâmplare), `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`.
4. SQL Editor:
   ```sql
   insert into app_secrets values
     ('push_url', 'https://xxxx.supabase.co/functions/v1/push'),
     ('push_secret', 'ACELAȘI_PUSH_SECRET');
   ```
5. În `.env.production` adaugă `VITE_VAPID_PUBLIC_KEY=...` (cheia publică).

## Roluri
- **Admin**: acceptă membri, schimbă roluri, schimbă codul corului.
- **Dirijor**: programează repetiții, alege cântările, adaugă cântări și anunțuri.
- **Corist**: confirmă prezența, vede cântările, ascultă vocea lui.

Totul e legat de un „cor” (`choir_id`), deci aplicația poate găzdui mai multe coruri mai târziu.

## Dezvoltare
```
npm install
npm run dev
```
Publicarea pe GitHub Pages e automată la fiecare push pe `main` (`.github/workflows/pages.yml`).
În GitHub: Settings › Pages › Source = GitHub Actions.

## Urmează
- Faza 2: adnotări peste PDF, partajate pe voce.
- Faza 3: editor de partituri (MusicXML) cu redare pe voci și transpunere.
