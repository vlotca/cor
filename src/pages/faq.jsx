import { Header, useSession } from '../ui'

// Întrebări frecvente: text static. Cele marcate 'L' le văd doar dirijorii și adminul.
const FAQ = [
  ['Început', [
    ['Cum intru în cor?', 'Îți faci cont cu emailul, apoi scrii codul corului (de ex. COR-1234) sau deschizi linkul primit de la dirijor. Rămâi „în așteptare” până te acceptă un dirijor.'],
    ['De unde iau codul corului?', 'De la dirijorul corului. Îți poate trimite și un link sau îți arată un cod QR.'],
    ['Pot fi în mai multe coruri?', 'Da, dacă ai codul celuilalt cor de la dirijorul lui. În „Profil” › „Coruri” apasă „Am codul altui cor”. După ce ești acceptat, tot de acolo treci de la unul la altul.'],
    ['Cum invit pe cineva în cor?', '„Admin” › „Invită în cor”: trimiți linkul pe WhatsApp, arăți codul QR sau vezi codul (ochiul). Apoi accepți cererea din „Membrii corului”.', 'L'],
    ['Cum instalez aplicația pe telefon?', 'Android (Chrome): meniul ⋮ › „Instalează aplicația” sau „Adaugă pe ecranul de pornire”. iPhone (Safari): butonul Partajează › „Adaugă pe ecranul principal”. Apoi o deschizi din iconița nouă, ca pe orice aplicație.'],
    ['Cum îmi schimb numele sau vocea?', 'Numele: în „Profil” apasă „Modifică”. Vocea o alegi doar la înscriere; dacă se schimbă, o modifică dirijorul.'],
    ['Cum schimb vocea unui corist?', '„Profil” › „Membrii corului”: deschizi vocea lui, apeși pe nume și alegi vocea nouă.', 'L'],
  ]],
  ['Program și prezență', [
    ['Unde văd repetițiile și programul?', 'Pe prima pagină, jos: repetiții, vineri seara, Școala de Sabat, serviciul divin și programele speciale, cu cântările pentru fiecare. Acolo apar următoarele 3 luni; restul e în „Toate programele”.'],
    ['Cum confirm că vin?', 'Deschide evenimentul și alege „Vin” sau „Nu vin”. Dirijorul vede cine vine pe fiecare voce.'],
    ['Cum votez într-un anunț?', 'Pe prima pagină deschide anunțul și atinge o opțiune. Îți poți schimba votul cât timp e deschis.'],
    ['Cine pune programul și anunțurile?', 'Dirijorii, de pe prima pagină: creionul din colț sau „Adaugă” sub fiecare secțiune.', 'L'],
  ]],
  ['Cântări', [
    ['Cum urc o partitură?', 'Cântări › „Adaugă”: alegi PDF-ul sau scanezi foaia cu camera, apoi scrii titlul. Tot acolo poți pune versurile, fișierul MIDI și linkul YouTube.', 'L'],
    ['Cum scanez o partitură de hârtie?', 'În formularul cântării apasă „Scanează cu camera”. Pune foaia pe o masă, cu lumină bună. Aplicația găsește colțurile, îndreaptă pagina și o face alb-negru. Poți scana mai multe pagini, apoi se salvează ca PDF.', 'L'],
    ['Cum ascult vocea mea?', 'Dacă are MIDI, deschide cântarea › „MIDI” › „Voci” și apasă „Solo” lângă vocea ta. Poți și să încetinești sau să repeți. „Note” arată notele vocii, cu o linie care urmează sunetul. Atinge o notă ca să cânte de acolo.'],
  ]],
  ['Partitura și adnotări', [
    ['Cum scriu pe partitură?', 'Deschide partitura și alege creionul, markerul, textul sau guma. Mărești cu două degete.'],
    ['Cine vede ce am scris?', 'Alegi pentru cine e nota: doar pentru tine, sau pentru vocea ta.'],
    ['Merge pe tabletă?', 'Da. Pe tabletă partitura se vede pe tot ecranul, bună pentru repetiție.'],
  ]],
  ['Chat', [
    ['Cum folosesc chatul?', 'Din meniul „Chat”: „Tot corul” e pentru toți, iar canalul vocii tale doar pentru cei din vocea ta. Primești notificare la mesaj nou dacă ai notificările active. Ține apăsat microfonul cât vorbești și apare textul, iar înregistrarea nu se păstrează. Poți trimite documente, poze și MIDI; pozele se micșorează singure. Când spațiul e aproape plin, pozele mai vechi de 30 de zile se șterg, începând cu cele mai vechi.'],
    ['Pot programa un mesaj?', 'Da. Scrie mesajul, apasă ceasul de lângă „Trimite” și alege data și ora. Se trimite singur, chiar cu telefonul închis. Până atunci îl vezi doar tu și îl poți șterge. Merge doar cu text, fără fișiere.'],
    ['Cum îmi păstrez chatul dacă schimb telefonul?', 'În „Profil” › „Copia chatului” apeși „Salvează în Google Drive” sau notezi codul de recuperare. Pe telefonul nou intri în cont, deschizi chatul și apeși „Recuperează din Google Drive” sau scrii codul.'],
  ]],
  ['Notificări și cont', [
    ['Cum primesc notificări?', 'În „Profil” › Notificări › „Activează notificările” și accepți. Pe iPhone merge doar după ce ai instalat aplicația pe ecranul principal și o deschizi de acolo.'],
    ['Nu primesc notificări. Ce fac?', 'Verifică să fie „Active” în „Profil”, iar în setările telefonului să fie permise pentru browser sau pentru aplicație. Oprește-le și pornește-le din nou dacă ai schimbat telefonul.'],
    ['Cum pun tema întunecată?', 'În „Profil” › Aspect: Automat (ca telefonul), Luminos sau Întunecat.'],
    ['Cum schimb limba?', 'În „Profil” › Limba: română, engleză sau spaniolă.'],
    ['Mi-am uitat parola.', 'Pe ecranul de intrare apasă „Am uitat parola” și primești un email pentru parolă nouă.'],
    ['Cum intru cu amprenta?', 'În „Profil” › Securitate › „Activează amprenta”. Data viitoare apeși „Intră cu amprenta” pe ecranul de intrare. Parola merge în continuare.'],
    ['Cum intru pe calculator sau pe alt dispozitiv?', 'Pe dispozitivul nou deschide Cor și apasă „Intră cu cod QR”. Pe telefonul unde ești deja în cont: „Profil” › „Conectează alt dispozitiv”, scanezi codul și aprobi cu amprenta sau cu parola. Vine și chatul. Nu scana coduri primite de la alții: ar intra în contul tău.'],
    ['Ce e verificarea în doi pași?', 'Opțională, în „Profil” › Securitate: pe lângă parolă ți se cere un cod din aplicația de autentificare (Google Authenticator etc.).'],
  ]],
]

export function Faq() {
  const { leader } = useSession()
  const faq = FAQ.map(([sec, items]) => [sec, items.filter((x) => leader || x[2] !== 'L')]).filter(([, items]) => items.length)
  return (
    <>
      <Header title="Întrebări și răspunsuri" />
      <main className="narrow">
        {faq.map(([sec, items]) => (
          <section key={sec} className="faq">
            <h3>{sec}</h3>
            {items.map(([q, a]) => (
              <details key={q} className="more" name="faq">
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
