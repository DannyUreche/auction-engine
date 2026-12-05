import { Link } from 'react-router'

// Privacy policy, terms of service and the accessibility statement (public pages; the first two are also linked on the
// Google sign-in consent screen).
// Keep them in sync with what the app really stores and does.

const UPDATED = '26 noiembrie 2026'
const CONTACT_URL = 'https://github.com/DannyUreche/auction-engine/issues'

function LegalPage({ title, children }) {
  return (
    <article className="mx-auto max-w-3xl rounded-3xl bg-white/90 p-6 shadow-sm ring-1 ring-slate-200 backdrop-blur sm:p-10">
      <h1 className="text-3xl font-bold tracking-tight text-slate-900">{title}</h1>
      <p className="mt-2 text-sm text-slate-500">Ultima actualizare: {UPDATED}</p>
      <div className="mt-8 space-y-6 leading-relaxed text-slate-700 [&_h2]:mt-8 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:text-slate-900 [&_li]:ml-5 [&_li]:list-disc [&_ul]:space-y-1.5">
        {children}
      </div>
    </article>
  )
}

const contact = (
  <a href={CONTACT_URL} target="_blank" rel="noreferrer" className="font-medium text-indigo-600 hover:underline">
    pagina proiectului de pe GitHub
  </a>
)

export function Privacy() {
  return (
    <LegalPage title="Politica de confidentialitate">
      <p>
        Licitatii.live este un proiect studentesc demonstrativ: o platforma de licitatii online in timp real. Aici explicam ce
        date colectam, de ce si ce poti face cu ele.
      </p>

      <h2>Ce date stocam</h2>
      <ul>
        <li>
          <b>Contul:</b> numele de utilizator, adresa de email si parola (doar sub forma criptata, cu BCrypt; parola in clar nu
          este pastrata niciodata).
        </li>
        <li>
          <b>Passkeys</b> (doar daca adaugi unul): cheia publica a dispozitivului, numele pe care i l-ai dat si cand a fost folosit
          ultima data. Amprenta sau fata ta nu ajung niciodata la noi: le verifica doar dispozitivul tau.
        </li>
        <li>
          <b>Intrarea cu Google:</b> daca alegi „Continua cu Google”, primim de la Google adresa ta de email, confirmarea ca este
          verificata si numele afisat (numele nu il pastram). Folosim emailul ca sa iti cream contul sau sa te conectam la contul existent cu acelasi email. Nu
          primim parola Google si nu avem acces la alte date din contul tau Google.
        </li>
        <li>
          <b>Activitatea pe site:</b> obiectele puse la vanzare (cu poze si descrieri; din poze stergem datele ascunse puse de telefon, precum locul GPS unde au fost facute, inainte sa fie salvate), ofertele, obiectele urmarite, intrebarile
          si raspunsurile, mesajele din chat dupa o vanzare, recenziile, raportarile, notificarile si colectiile tale (cele publice le poate vedea oricine are linkul si apar pe profilul tau).
        </li>
        <li>
          <b>Portofelul si comenzile:</b> soldul virtual, istoricul tranzactiilor si comenzile (suma, curierul si numarul AWB, motivul
          unei dispute si decizia administratorului). Banii din portofel sunt credite de test, fara valoare reala. Daca alimentezi
          portofelul cu cardul, plata o proceseaza Stripe pe pagina lor: noi nu vedem si nu stocam datele cardului, pastram doar
          identificatorul platii si suma.
        </li>
        <li>
          <b>Video in licitatiile live:</b> cand organizatorul porneste camera, imaginea si sunetul merg direct de la browserul lui
          la browserul fiecarui privitor (WebRTC), fara sa treaca prin serverul nostru si fara sa fie inregistrate. Pentru conectare,
          browserele isi schimba adresele de retea (IP) prin server; acestea ajung doar la organizator si la privitorul respectiv.
        </li>
        <li>
          <b>Istoricul de vizualizari</b> (doar cand esti conectat): ce anunturi ai deschis, de cate ori si cat timp ai stat pe pagina. Il
          folosim doar ca sa iti alegem recomandarile „Pentru tine”; il poti sterge oricand din pagina „Pentru tine”, apare in exportul
          datelor tale si se sterge odata cu contul.
        </li>
        <li>
          <b>Feedback-ul</b> trimis cu butonul „Feedback”: mesajul, tipul si nota, pagina de pe care l-ai trimis, familia browserului si
          a sistemului (de exemplu „Chrome / Android”, nu adresa IP) si contul, daca esti conectat. Il citesc doar administratorii.
        </li>
        <li>
          <b>Notificarile push</b> (doar daca le activezi): adresa tehnica de abonare a browserului tau.
        </li>
      </ul>

      <h2>Ce date sunt publice</h2>
      <p>
        Numele de utilizator, obiectele, ofertele, intrebarile si recenziile sunt vizibile pentru toti vizitatorii. Adresa de
        email nu este afisata public: o vad doar tu si, dupa o vanzare, cumparatorul si vanzatorul obiectului respectiv, ca sa
        se poata contacta.
      </p>

      <h2>De ce folosim datele</h2>
      <ul>
        <li>ca sa functioneze contul, licitatiile, portofelul si notificarile;</li>
        <li>ca sa trimitem emailuri legate de cont si licitatii (confirmarea adresei, resetarea parolei, oferta depasita, obiect castigat sau vandut);</li>
        <li>ca sa prevenim abuzurile (limitarea incercarilor de autentificare, raportari, blocarea conturilor de catre administratori).</li>
      </ul>
      <p>Nu vindem datele, nu afisam reclame si nu folosim servicii de urmarire sau analiza a vizitatorilor.</p>

      <h2>Unde sunt pastrate</h2>
      <p>
        Aplicatia ruleaza pe Render, iar baza de date pe Neon, ambele in centre de date din Frankfurt (Uniunea Europeana).
        Emailurile sunt trimise printr-un furnizor SMTP. In browser pastram doar tokenul de autentificare si preferintele de
        afisare (tema si limba), in localStorage; nu folosim cookie-uri de urmarire.
      </p>

      <h2>Drepturile tale</h2>
      <p>
        Din <Link to="/account?tab=settings" className="font-medium text-indigo-600 hover:underline">Contul meu → Setari cont</Link>{' '}
        poti descarca oricand toate datele tale (fisier JSON) si iti poti sterge contul. La stergere, emailul, parola,
        notificarile si listele tale se sterg, iar ofertele si vanzarile raman pentru ceilalti participanti, fara numele tau.
        Pentru orice alta cerere (de exemplu corectarea datelor) scrie-ne prin {contact}. Daca te-ai conectat cu Google, poti retrage oricand accesul aplicatiei din setarile contului tau Google
        (Securitate → Aplicatii terte).
      </p>

      <p className="text-sm text-slate-500">
        Vezi si <Link to="/termeni" className="font-medium text-indigo-600 hover:underline">Termenii si conditiile</Link>.
      </p>
    </LegalPage>
  )
}

export function Terms() {
  return (
    <LegalPage title="Termeni si conditii">
      <p>
        Folosind Licitatii.live accepti termenii de mai jos. Site-ul este un proiect studentesc demonstrativ, oferit gratuit,
        „asa cum este”.
      </p>

      <h2>Contul</h2>
      <ul>
        <li>Esti responsabil pentru activitatea din contul tau si pentru pastrarea parolei in siguranta.</li>
        <li>Un cont poate fi blocat de administratori in caz de abuz, frauda sau incalcarea acestor termeni.</li>
      </ul>

      <h2>Licitatiile</h2>
      <ul>
        <li>O oferta plasata nu poate fi retrasa. Castiga oferta cea mai mare la finalul licitatiei sau primul care foloseste „Cumpara acum”.</li>
        <li>O oferta in ultimele 2 minute prelungeste licitatia cu 2 minute (protectie anti-sniping).</li>
        <li>
          Portofelul contine credite virtuale de test, fara valoare reala. Plata cu cardul, cand e activata, ruleaza in modul de test
          Stripe si nu retrage bani reali.
        </li>
        <li>
          Plata e protejata (escrow): la castig, suma pleaca din portofelul cumparatorului, dar ajunge la vanzator abia dupa ce
          cumparatorul confirma primirea. Vanzatorul expediaza in 5 zile (altfel banii se intorc automat la cumparator); dupa
          expediere, comanda se confirma automat in 7 zile. Cumparatorul poate deschide o disputa, iar decizia o ia un administrator.
        </li>
      </ul>

      <h2>Moderare si contestatii</h2>
      <ul>
        <li>
          Anunturile pot fi raportate de utilizatori sau semnalate de moderarea automata; decizia o ia intotdeauna un administrator. Cand un anunt
          este eliminat sau un cont blocat, primesti motivul (temeiul si explicatia) pe site si pe email, iar cine a raportat afla rezultatul.
        </li>
        <li>
          Poti contesta o decizie o data, in 6 luni: din Contul meu, la Setari cont, sau - daca ti-a fost blocat contul - din pagina de
          autentificare. Raspunsul vine de la un administrator.
        </li>
        <li>
          Cifrele despre raportari, decizii si contestatii sunt publice in{' '}
          <Link to="/transparenta" className="font-medium text-indigo-600 hover:underline">
            raportul de transparenta
          </Link>
          .
        </li>
      </ul>

      <h2>Ce nu ai voie sa publici</h2>
      <ul>
        <li>obiecte ilegale, furate, contrafacute sau periculoase;</li>
        <li>continut ofensator, inselator sau care incalca drepturile altor persoane (inclusiv fotografii fara drept de folosire);</li>
        <li>date personale ale altor persoane.</li>
      </ul>
      <p>Orice utilizator poate raporta un obiect; administratorii pot sterge obiectele care incalca aceste reguli.</p>

      <h2>Raspundere</h2>
      <p>
        Nu garantam ca site-ul functioneaza fara intreruperi sau erori si nu raspundem pentru tranzactiile dintre utilizatori.
        Datele demonstrative (utilizatorii „demo_...” si obiectele lor) sunt fictive.
      </p>

      <h2>Contact</h2>
      <p>Intrebari sau probleme: scrie-ne prin {contact}.</p>

      <p className="text-sm text-slate-500">
        Vezi si <Link to="/confidentialitate" className="font-medium text-indigo-600 hover:underline">Politica de confidentialitate</Link>.
      </p>
    </LegalPage>
  )
}

// Accessibility statement (European Accessibility Act / WCAG 2.2 AA): what was checked, the known limits, how to report a problem
export function Accessibility() {
  return (
    <LegalPage title="Declaratie de accesibilitate">
      <p>
        Vrem ca Licitatii.live sa poata fi folosit de oricine, inclusiv cu cititoare de ecran, doar cu tastatura sau cu marire. Tinta este nivelul
        AA al standardului <b>WCAG 2.2</b>, cel cerut de Actul European privind Accesibilitatea pentru comertul online.
      </p>

      <h2>Cum verificam</h2>
      <ul>
        <li>
          La fiecare modificare, un test automat (axe-core, in browser) verifica paginile principale - prima pagina, un anunt, autentificarea,
          piata, licitatiile live, clasamentul, aceasta pagina - pe regulile WCAG 2.0, 2.1 si 2.2 nivel A si AA, in modul luminos si intunecat.
        </li>
        <li>Contrastul textului este cel putin 4,5:1; culorile sunt alese pentru ambele moduri.</li>
        <li>Toate actiunile se pot face cu tastatura; primul element al fiecarei pagini este linkul „Sari la continut”.</li>
        <li>
          Animatiile se opresc daca sistemul cere miscare redusa (prefers-reduced-motion). Pe telefoanele mai slabe porneste singur
          „Modul economic” (fundaluri nemiscate, fara efecte decorative).
        </li>
        <li>Graficele au o descriere text si cifrele importante apar si scrise langa ele.</li>
      </ul>

      <h2>Limitari cunoscute</h2>
      <ul>
        <li>Video-ul din licitatiile live nu are subtitrare: este transmis in direct de vanzator. Numele, pretul si ofertele lotului sunt mereu si in text.</li>
        <li>Harta judetelor si caruselul 3D sunt si ele dublate de liste si filtre obisnuite.</li>
        <li>Textele trimise de utilizatori (anunturi, poze fara descriere) nu pot fi verificate automat.</li>
      </ul>

      <h2>Semnaleaza o problema</h2>
      <p>
        Daca ceva nu poate fi folosit, scrie-ne pe {contact} si spune pagina si ce tehnologie folosesti (cititor de ecran, browser). Raspundem in cel
        mult 14 zile.
      </p>
    </LegalPage>
  )
}
