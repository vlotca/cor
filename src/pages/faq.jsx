import { Header } from '../ui'

// Întrebări frecvente: text static, fără bază de date
const FAQ = [
  ['Început', [
    ['Cum intru în cor?', 'Îți faci cont cu emailul, apoi scrii codul corului (6 litere, de ex. EMSMAD) sau deschizi linkul primit de la dirijor. Rămâi „în așteptare” până te acceptă un dirijor.'],
    ['De unde iau codul corului?', 'De la dirijor. În aplicație, dirijorii îl văd pe prima pagină la „Arată codul” și îl pot trimite ca link.'],
    ['Pot fi în mai multe coruri?', 'Da. Din „Eu” › „Intră în alt cor”. Când ai mai multe, alegi corul la „Corurile mele”.'],
    ['Cum instalez aplicația pe telefon?', 'Android (Chrome): meniul ⋮ › „Instalează aplicația” sau „Adaugă pe ecranul de pornire”. iPhone (Safari): butonul Partajează › „Adaugă pe ecranul principal”. Apoi o deschizi din iconița nouă, ca pe orice aplicație.'],
  ]],
  ['Roluri', [
    ['Ce roluri există?', 'Responsabilul corului (owner) numește dirijorii și e singurul care schimbă codul. Dirijorii acceptă membri, pun programul, anunțurile și cântările. Coriștii văd programul, își confirmă prezența, studiază cântările și pot propune cântări.'],
    ['Cum devine cineva dirijor?', 'Responsabilul corului îl numește din meniul „Admin”.'],
    ['Cum îmi schimb numele sau vocea?', 'În „Eu” apasă „Modifică”, alege vocea (Sopran, Alto, Tenor, Bas) și salvează.'],
  ]],
  ['Program și prezență', [
    ['Unde văd repetițiile și programul?', 'Pe prima pagină, jos: repetiții, vineri seara, Școala de Sabat, serviciul divin și programele speciale, cu cântările pentru fiecare.'],
    ['Cum confirm că vin?', 'Deschide evenimentul și alege „Vin”, „Poate” sau „Nu vin”. Dirijorul vede cine vine pe fiecare voce.'],
    ['Cine pune programul și anunțurile?', 'Dirijorii, de pe prima pagină: creionul din colț sau „Adaugă” sub fiecare secțiune.'],
  ]],
  ['Cântări', [
    ['Cum urc o partitură?', 'Cântări › „Adaugă”: alegi PDF-ul sau o poză. Titlul se completează singur din partitură, îl poți corecta.'],
    ['Cum scanez o partitură de hârtie?', 'În formularul cântării apasă „Scanează cu camera”. Pune foaia pe o masă, cu lumină bună. Aplicația găsește colțurile, îndreaptă pagina și o face alb-negru. Poți scana mai multe pagini, apoi se salvează ca PDF.'],
    ['Cum ascult vocea mea?', 'În pagina cântării, la audio, găsești înregistrarea pentru vocea ta și cea cu toate vocile. Dirijorii urcă audio pe fiecare voce din aceeași pagină.'],
    ['Pot propune o cântare?', 'Da. Coriștii adaugă cântarea ca propunere; apare la dirijori, care o aprobă sau nu. Până la aprobare o vezi doar tu și dirijorii.'],
  ]],
  ['Partitura și adnotări', [
    ['Cum scriu pe partitură?', 'Deschide partitura și alege creionul, markerul, textul sau guma. Mărești cu două degete.'],
    ['Cine vede ce am scris?', 'Alegi pentru cine e nota: doar pentru tine, pentru vocea ta, sau (doar dirijorii) pentru tot corul.'],
    ['Merge pe tabletă?', 'Da. Pe tabletă partitura se vede pe tot ecranul, bună pentru repetiție. Pe calculator dirijorul are un panou mai larg.'],
  ]],
  ['Notificări și cont', [
    ['Cum primesc notificări?', 'În „Eu” › Notificări › „Activează notificările” și accepți. Pe iPhone merge doar după ce ai instalat aplicația pe ecranul principal și o deschizi de acolo.'],
    ['Nu primesc notificări. Ce fac?', 'Verifică să fie „Active” în „Eu”, iar în setările telefonului să fie permise pentru browser sau pentru aplicație. Oprește-le și pornește-le din nou dacă ai schimbat telefonul.'],
    ['Mi-am uitat parola.', 'Pe ecranul de intrare apasă „Am uitat parola” și primești un email pentru parolă nouă.'],
    ['Ce e verificarea în doi pași?', 'Opțională, în „Eu”: pe lângă parolă ceri un cod din aplicația de autentificare (Google Authenticator etc.). Recomandat pentru dirijori.'],
  ]],
]

export function Faq() {
  return (
    <>
      <Header title="Întrebări și răspunsuri" back="/profil" />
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
