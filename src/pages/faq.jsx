import { Header } from '../ui'

// Întrebări frecvente: text static, fără bază de date
const FAQ = [
  ['Început', [
    ['Cum intru în cor?', 'Îți faci cont cu emailul, apoi scrii codul corului (de ex. EMAUS-MAD) sau deschizi linkul primit de la dirijor. Rămâi „în așteptare” până te acceptă un dirijor.'],
    ['De unde iau codul corului?', 'De la dirijor sau de la orice membru al corului: în „Profil” › „Membrii corului” › „Arată codul”, de unde îl poți trimite și ca link.'],
    ['Pot fi în mai multe coruri?', 'Da. Din „Profil” › „Coruri”: vezi toate corurile, ceri să intri cu codul și treci de la unul la altul.'],
    ['Cum instalez aplicația pe telefon?', 'Android (Chrome): meniul ⋮ › „Instalează aplicația” sau „Adaugă pe ecranul de pornire”. iPhone (Safari): butonul Partajează › „Adaugă pe ecranul principal”. Apoi o deschizi din iconița nouă, ca pe orice aplicație.'],
  ]],
  ['Roluri', [
    ['Ce roluri există?', 'Administratorul numește dirijorii și e singurul care schimbă codul. Dirijorii acceptă membri, pun programul, anunțurile și cântările. Coriștii văd programul, își confirmă prezența, studiază cântările.'],
    ['Cum îmi schimb numele sau vocea?', 'În „Profil” apasă „Modifică”, alege vocea (Sopran, Alto, Tenor, Bas) și salvează.'],
  ]],
  ['Program și prezență', [
    ['Unde văd repetițiile și programul?', 'Pe prima pagină, jos: repetiții, vineri seara, Școala de Sabat, serviciul divin și programele speciale, cu cântările pentru fiecare.'],
    ['Cum confirm că vin?', 'Deschide evenimentul și alege „Vin” sau „Nu vin”. Dirijorul vede cine vine pe fiecare voce.'],
    ['Cine pune programul și anunțurile?', 'Dirijorii, de pe prima pagină: creionul din colț sau „Adaugă” sub fiecare secțiune.'],
  ]],
  ['Cântări', [
    ['Cum urc o partitură?', 'Cântări › „Adaugă”: alegi PDF-ul sau o poză. Titlul se completează singur din partitură, îl poți corecta.'],
    ['Cum scanez o partitură de hârtie?', 'În formularul cântării apasă „Scanează cu camera”. Pune foaia pe o masă, cu lumină bună. Aplicația găsește colțurile, îndreaptă pagina și o face alb-negru. Poți scana mai multe pagini, apoi se salvează ca PDF.'],
    ['Cum ascult vocea mea?', 'În pagina cântării, la audio, găsești înregistrarea pentru vocea ta și cea cu toate vocile. Dirijorii urcă audio pe fiecare voce din aceeași pagină.'],
  ]],
  ['Partitura și adnotări', [
    ['Cum scriu pe partitură?', 'Deschide partitura și alege creionul, markerul, textul sau guma. Mărești cu două degete.'],
    ['Cine vede ce am scris?', 'Alegi pentru cine e nota: doar pentru tine, pentru vocea ta, sau (doar dirijorii) pentru tot corul.'],
    ['Merge pe tabletă?', 'Da. Pe tabletă partitura se vede pe tot ecranul, bună pentru repetiție. Pe calculator dirijorul are un panou mai larg.'],
  ]],
  ['Notificări și cont', [
    ['Cum primesc notificări?', 'În „Profil” › Notificări › „Activează notificările” și accepți. Pe iPhone merge doar după ce ai instalat aplicația pe ecranul principal și o deschizi de acolo.'],
    ['Nu primesc notificări. Ce fac?', 'Verifică să fie „Active” în „Profil”, iar în setările telefonului să fie permise pentru browser sau pentru aplicație. Oprește-le și pornește-le din nou dacă ai schimbat telefonul.'],
    ['Mi-am uitat parola.', 'Pe ecranul de intrare apasă „Am uitat parola” și primești un email pentru parolă nouă.'],
    ['Ce e verificarea în doi pași?', 'Opțională, în „Profil”: pe lângă parolă ceri un cod din aplicația de autentificare (Google Authenticator etc.). Recomandat pentru dirijori.'],
  ]],
]

export function Faq() {
  return (
    <>
      <Header title="Întrebări și răspunsuri" />
      <main className="narrow">
        {FAQ.map(([sec, items]) => (
          <section key={sec} className="faq">
            <h3>{sec}</h3>
            {items.map(([q, a]) => (
              <details key={q} className="more">
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </section>
        ))}
      </main>
    </>
  )
}
