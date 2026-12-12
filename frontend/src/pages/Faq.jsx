import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { Icon } from '../components/icons.jsx'

// /intrebari: frequently asked questions, grouped, with a search box. Answers describe what the app really does
// (keep them in sync with the rules: increments, anti-sniping, escrow deadlines, limits). The page also carries
// schema.org FAQPage data so search engines can show the answers.
const GROUPS = [
  {
    icon: 'star',
    title: 'Cont si siguranta',
    items: [
      ['Cum imi fac cont?', 'Apasa „Creeaza cont”, alege un nume de utilizator (litere, cifre, punct, minus si underscore), adresa de email si o parola de 6-72 de caractere. Poti intra si direct cu contul Google.'],
      ['Pot intra fara parola?', 'Da. Poti scrie emailul in loc de username, iar pe pagina de intrare poti alege „Intra cu un cod pe email”: primesti un cod de 6 cifre, valabil 10 minute, care merge o singura data. Poti intra si cu passkey sau cu contul Google.'],
      ['Ce sunt passkey-urile?', 'Un passkey inlocuieste parola cu amprenta, fata sau PIN-ul dispozitivului. Il adaugi din Contul meu → Setari cont, apoi intri cu un singur gest, fara sa scrii parola. Nu poate fi furat prin phishing.'],
      ['Cum activez autentificarea in doi pasi?', 'Din Contul meu → Setari cont scanezi codul QR cu o aplicatie de autentificare (Google Authenticator, Microsoft Authenticator, Aegis) si primesti 8 coduri de rezerva. Pastreaza-le: fiecare merge o singura data, daca pierzi telefonul.'],
      ['Mi-am uitat parola. Ce fac?', 'Pe pagina de intrare apasa „Am uitat parola”. Primesti un link valabil 30 de minute. Dupa ce schimbi parola, toate sesiunile vechi se inchid automat.'],
      ['De ce mi s-a blocat temporar intrarea?', 'Dupa 10 parole gresite in 15 minute, contul refuza alte incercari pentru scurt timp, ca nimeni sa nu-ti poata ghici parola. Asteapta cateva minute sau intra cu passkey ori Google.'],
      ['Pot sa-mi descarc sau sa-mi sterg datele?', 'Da. Din Setari cont descarci tot ce stim despre tine (JSON) si iti poti sterge contul. Stergerea nu e posibila cat timp conduci o licitatie sau ai o comanda deschisa.'],
    ],
  },
  {
    icon: 'gavel',
    title: 'Licitare',
    items: [
      ['Nu stiu exact cum se scrie. Gasesc totusi anuntul?', 'Da. Cautarea ignora diacriticele si literele mari, iarta greselile de tastare (o litera gresita, lipsa sau doua litere inversate; doua greseli la cuvintele lungi) si gaseste alte forme ale cuvantului (bicicleta, biciclete). Intelege si sinonime, cuvinte in engleza (bike, phone), marci (telefon gaseste si iPhone) si categoriile. Daca ai scris gresit, iti propune „Ai vrut sa scrii...?”, iar daca niciun anunt nu are toate cuvintele, iti arata anunturile cele mai apropiate.'],
      ['Cum functioneaza o licitatie?', 'Oferi o suma cel putin egala cu „oferta minima” afisata. Cine are cea mai mare oferta la final castiga. Preturile se actualizeaza instant pe ecranul tuturor.'],
      ['Care e pasul minim?', 'Depinde de pret: 1 RON sub 100 RON, 5 RON sub 1.000 RON, 10 RON sub 10.000 RON si 50 RON peste.'],
      ['De ce s-a prelungit licitatia?', 'O oferta in ultimele 2 minute muta finalul cu 2 minute (anti-sniping), ca toti sa aiba timp sa raspunda. La licitatiile live fereastra e de 15 secunde.'],
      ['Ce este licitarea automata?', 'Spui suma maxima pe care esti dispus sa o dai, iar serverul liciteaza pentru tine cu pasul minim, doar cat e nevoie ca sa ramai primul. Maximul tau ramane secret.'],
      ['Ce este „Cumpara acum”?', 'Un pret fix ales de vanzator: daca il platesti, castigi imediat si licitatia se inchide. Butonul dispare cand ofertele ajung la acel pret.'],
      ['Ce este o licitatie olandeza?', 'Pretul scade in fiecare minut pana la un minim. Primul care apasa „Cumpara” castiga la pretul de atunci.'],
      ['Pot face o oferta privata vanzatorului?', 'Da, la licitatiile clasice la care n-a licitat altcineva, cu un pret sub „Cumpara acum” (daca ai licitat doar tu, peste pretul curent). Vanzatorul accepta, refuza sau face o contraoferta.'],
      ['Ce sunt licitatiile live?', 'Un vanzator prezinta mai multe obiecte unul dupa altul, fiecare cu cateva minute de licitare, si poate porni camera. Le gasesti la „Live”.'],
    ],
  },
  {
    icon: 'wallet',
    title: 'Plata si livrare',
    items: [
      ['Cu ce bani licitez?', 'Fiecare cont are un portofel virtual cu credite de test (pornesti cu 10.000 RON si poti adauga pana la 5.000 RON odata). Nu sunt bani reali. Poti licita doar cu suma disponibila, iar banii licitatiilor pe care le conduci sunt rezervati.'],
      ['Cand primeste vanzatorul banii?', 'Banii castigatorului stau in siguranta (escrow) pana confirmi ca ai primit obiectul. Daca nu confirmi, comanda se finalizeaza automat la 7 zile de la expediere.'],
      ['Ce se intampla daca vanzatorul nu trimite?', 'Daca nu expediaza in 5 zile, comanda se anuleaza si banii iti revin automat.'],
      ['Ce fac daca obiectul nu e cum era descris?', 'Deschide o disputa din pagina comenzii, inainte sa confirmi primirea. Un administrator analizeaza cazul si decide rambursarea sau plata vanzatorului.'],
      ['Ce curieri sunt disponibili?', 'FAN Courier, Sameday, Cargus, DPD, GLS, Posta Romana sau predare personala. Vanzatorul trece numarul AWB, ca sa poti urmari coletul.'],
    ],
  },
  {
    icon: 'tag',
    title: 'Vanzare',
    items: [
      ['Cum pun un obiect la vanzare?', 'Apasa „Vinde un obiect”: titlu, descriere, categorie, pret de pornire, optional „Cumpara acum”, pana la 5 poze. Unelte AI gratuite iti fac o poza de studio si ghicesc categoria, direct in browser.'],
      ['Pot modifica anuntul?', 'Da, cat timp licitatia e activa si nu are nicio oferta. Dupa prima oferta anuntul ramane asa, ca sa fie corect pentru cei care au licitat.'],
      ['Ce sunt campaniile de reduceri?', 'De Black Friday, Craciun, Paste si alte sarbatori poti inscrie obiectul cu o reducere la „Cumpara acum”. Reducerea porneste si se opreste singura; licitatia merge normal.'],
      ['Cum aflu ce pret sa cer?', 'In formularul de vanzare vezi istoricul preturilor din categorie si un pret recomandat. Pe pagina fiecarui obiect apare cat s-au vandut obiectele asemanatoare.'],
    ],
  },
  {
    icon: 'shield',
    title: 'Incredere si reguli',
    items: [
      ['Pot avea incredere in istoricul ofertelor?', 'Da. Fiecare oferta e legata criptografic de cea dinainte (SHA-256), iar browserul tau verifica tot lantul. O modificare pe ascuns s-ar vedea imediat („Istoric verificat”).'],
      ['Cum raportez un anunt suspect?', 'Apasa „Raporteaza” pe pagina obiectului si alege motivul. Primesti raspuns cand un administrator decide.'],
      ['Mi-a fost sters un anunt sau blocat contul. Pot contesta?', 'Da. Primesti motivarea deciziei si o poti contesta o singura data, in 6 luni, din Setari cont (sau de pe pagina de intrare, daca esti blocat).'],
      ['Ce sunt recenziile si insignele?', 'Dupa o vanzare, cumparatorul si vanzatorul isi dau note de la 1 la 5. Insignele (de exemplu „Vanzator de incredere”) se calculeaza automat din activitate.'],
    ],
  },
  {
    icon: 'download',
    title: 'Aplicatie si notificari',
    items: [
      ['Pot instala aplicatia pe telefon?', 'Da, gratuit, direct din browser. Pe pagina „Aplicatia” gasesti pasii pentru iPhone, Android si laptop.'],
      ['Cum primesc notificari?', 'In clopotelul din aplicatie, pe email si ca notificari push (le activezi din clopotel). Afli cand esti depasit, cand castigi, cand vinzi si cand incepe o licitatie urmarita.'],
      ['Ce face butonul „Feedback”?', 'Iti trimite parerea direct echipei: o problema, o idee sau ce iti place. Nu ai nevoie de cont.'],
    ],
  },
]

const plain = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

export default function Faq() {
  const [query, setQuery] = useState('')
  const groups = useMemo(() => {
    const q = plain(query.trim())
    if (!q) return GROUPS
    return GROUPS.map((group) => ({ ...group, items: group.items.filter(([question, answer]) => plain(question + ' ' + answer).includes(q)) })).filter(
      (group) => group.items.length,
    )
  }, [query])
  const structured = useMemo(
    () =>
      JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: GROUPS.flatMap((group) =>
          group.items.map(([question, answer]) => ({ '@type': 'Question', name: question, acceptedAnswer: { '@type': 'Answer', text: answer } })),
        ),
      }),
    [],
  )

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <script type="application/ld+json">{structured}</script>
      <section className="stay-dark relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-950 via-indigo-900 to-violet-900 px-6 py-10 text-white shadow-xl sm:px-10">
        <div className="pointer-events-none absolute -top-20 -right-10 h-64 w-64 rounded-full bg-fuchsia-500/25 blur-3xl" />
        <p className="text-xs font-semibold tracking-[0.2em] text-indigo-200 uppercase">Ajutor</p>
        <h1 className="mt-2 text-3xl font-black sm:text-4xl">Intrebari frecvente</h1>
        <p className="mt-2 max-w-2xl text-indigo-100">Tot ce trebuie sa stii despre licitare, plata, livrare si contul tau</p>
        <label className="relative mt-6 block max-w-lg">
          <span className="sr-only">Cauta in intrebari</span>
          <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-500">
            <Icon name="search" size={18} mono />
          </span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Cauta: escrow, passkey, pas minim..."
            className="w-full rounded-xl border-0 bg-white py-3 pr-3 pl-10 text-slate-900 shadow-lg placeholder:text-slate-500 focus:ring-2 focus:ring-fuchsia-400 focus:outline-none"
          />
        </label>
      </section>

      {groups.length === 0 && (
        <p className="rounded-2xl bg-white/85 p-8 text-center text-slate-600 ring-1 ring-slate-200/80">
          Nicio intrebare nu se potriveste. Scrie-ne cu butonul „Feedback” si o adaugam.
        </p>
      )}

      {groups.map((group) => (
        <section key={group.title} data-reveal>
          <h2 className="flex items-center gap-2 text-xl font-bold text-slate-900">
            <Icon name={group.icon} size={22} /> {group.title}
          </h2>
          <div className="mt-3 space-y-2">
            {group.items.map(([question, answer]) => (
              <details key={question} open={Boolean(query.trim())} className="faq-item group rounded-2xl bg-white/85 shadow-sm ring-1 ring-slate-200/80">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 font-semibold text-slate-900">
                  {question}
                  <span aria-hidden="true" className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-indigo-50 text-indigo-700 transition group-open:rotate-45">
                    +
                  </span>
                </summary>
                <p className="px-5 pb-5 leading-relaxed text-slate-700">{answer}</p>
              </details>
            ))}
          </div>
        </section>
      ))}

      <p className="text-center text-sm text-slate-600">
        Nu ai gasit raspunsul? Foloseste butonul „Feedback” sau citeste{' '}
        <Link to="/termeni" className="font-semibold text-indigo-700 hover:underline">
          termenii
        </Link>{' '}
        si{' '}
        <Link to="/confidentialitate" className="font-semibold text-indigo-700 hover:underline">
          politica de confidentialitate
        </Link>
        .
      </p>
    </div>
  )
}
