import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { Icon } from './components/icons.jsx'
import { createLookup, translatePage } from './domTranslate.js'
import { machineTranslate, onMachineReady, prepareMachineTranslation, prepareOnNextClick } from './machineTranslate.js'

// RO/EN interface language. The Romanian text is the key: t('Contul meu') returns the English
// translation when English is on and the dictionary has it, otherwise the Romanian text unchanged.
// Placeholders: t('{n} rezultate', { n: 3 }). Messages that come from the server stay in Romanian.

const EN = {
  'Aplicatia': 'App',
  'Intra': 'Log in',
  'Cont nou': 'Sign up',
  'Reduceri': 'Deals',
  'Intrebari frecvente': 'FAQ',
  '{n} oameni pe site': '{n} people on the site',
  'Pentru tine': 'For you',
  'Vezi tot': 'See all',
  'Invata din ce deschizi, urmaresti si licitezi: cu cat te uiti mai mult la ceva, cu atat apare mai des.': 'Learns from what you open, watch and bid on: the more you look at something, the more often it shows up.',
  'Licitatiile populare acum. Deschide cateva obiecte si lista se potriveste gusturilor tale.': 'Popular auctions right now. Open a few items and the list adapts to your taste.',
  // Pilot feedback
  'Feedback': 'Feedback',
  'Trimite feedback': 'Send feedback',
  'Multumim!': 'Thank you!',
  'Am primit mesajul. Il citim si il folosim ca sa imbunatatim aplicatia.': 'We got your message. We read it and use it to improve the app.',
  'Testam aplicatia cu utilizatori reali. Orice observatie ne ajuta.': 'We are testing the app with real users. Every remark helps.',
  'Despre ce e vorba?': 'What is it about?',
  'Ceva nu merge': 'Something is broken',
  'Am o idee': 'I have an idea',
  'Imi place': 'I like it',
  'Altceva': 'Something else',
  'Cum ti se pare aplicatia? (optional)': 'How do you like the app? (optional)',
  'din 5': 'of 5',
  'Mesajul tau': 'Your message',
  'Ce ai incercat sa faci si ce s-a intamplat?': 'What did you try to do and what happened?',
  'Scrie aici...': 'Write here...',
  'Trimitem si pagina': 'We also send the page',
  'si tipul de browser, ca sa putem reproduce problema.': 'and the browser type, so we can reproduce the problem.',
  'Trimit...': 'Sending...',
  'Renunta': 'Cancel',
  'Trimite': 'Send',
  // Header, footer
  'Licitatii active': 'Live auctions',
  'Vinde un obiect': 'Sell an item',
  'Contul meu': 'My account',
  Despre: 'About',
  Active: 'Live',
  Vinde: 'Sell',
  Iesire: 'Log out',
  'Intra in cont': 'Log in',
  'Creeaza cont': 'Sign up',
  Offline: 'Offline',
  'Conectat: preturile se actualizeaza instant': 'Connected: prices update instantly',
  'Se reconecteaza...': 'Reconnecting...',
  'Profilul tau public': 'Your public profile',
  'Profilul si contul meu': 'My profile and account',
  'Obiectele mele': 'My listings',
  'Ofertele mele': 'My bids',
  'Comenzi': 'Orders',
  'Portofel': 'Wallet',
  'Urmarite': 'Watched',
  'Colectii': 'Collections',
  'Cautari salvate': 'Saved searches',
  'Setari cont': 'Account settings',
  'meniul contului': 'account menu',
  'Meniul contului': 'Account menu',
  'Portofelul tau (disponibil pentru oferte)': 'Your wallet (available for bids)',
  'Licitatii in timp real · oferte instant · castigator stabilit automat ·': 'Real-time auctions · instant bids · winner picked automatically ·',
  'Despre proiect': 'About the project',
  'Toate drepturile rezervate.': 'All rights reserved.',
  'Ai vrut sa scrii:': 'Did you mean:',
  'Niciun anunt nu contine toate cuvintele. Iti aratam anunturile cele mai apropiate.': 'No listing has every word. Here are the closest ones.',
  Confidentialitate: 'Privacy',
  Termeni: 'Terms',
  'Instaleaza aplicatia': 'Install the app',
  Tema: 'Theme',
  'Tema: {name}': 'Theme: {name}',
  'Mov zi': 'Purple day',
  'Mov noapte': 'Purple night',
  'Galben zi': 'Yellow day',
  'Galben noapte': 'Yellow night',
  'Notificari pe acest dispozitiv': 'Notifications on this device',
  'si cand site-ul e inchis': 'even when the site is closed',
  Notificari: 'Notifications',
  'ultimele 30': 'last 30',
  'Nicio notificare inca.': 'No notifications yet.',

  // Home
  'Se termina curand': 'Ending soon',
  'Pret crescator': 'Price: low to high',
  'Pret descrescator': 'Price: high to low',
  'Cele mai noi': 'Newest',
  '{n} licitatii active chiar acum': '{n} live auctions right now',
  'Se conecteaza la licitatii...': 'Connecting to the auctions...',
  Liciteaza: 'Bid',
  'in timp real': 'in real time',
  'Castiga ce iti place': 'Win what you love',
  'Ofertele apar instant pe ecranul tuturor. Cronometru live, prelungire automata in ultimele minute si optiunea „Cumpara acum” pentru cei grabiti':
    'Bids show up instantly on everyone’s screen. Live countdown, automatic extension in the last minutes and a “Buy now” option for those in a hurry',
  'Exploreaza licitatiile': 'Explore the auctions',
  'Oferte plasate': 'Bids placed',
  'Obiecte vandute': 'Items sold',
  'Valoare vanduta': 'Value sold',
  Toate: 'All',
  'Cauta un obiect...': 'Search for an item...',
  'Pret minim': 'Min price',
  'Pret maxim': 'Max price',
  rezultat: 'result',
  rezultate: 'results',
  'Sterge filtrele': 'Clear filters',
  'Niciun obiect nu se potriveste filtrelor': 'No item matches the filters',
  'Nu exista licitatii active': 'There are no live auctions',
  'Pune primul obiect la licitatie': 'Put the first item up for auction',
  'Te-ar putea interesa': 'You might like',
  'Gaseste ce cauti': 'Find what you want',
  'Sari la continut': 'Skip to content',
  'Accesibilitate': 'Accessibility',
  'Transparenta': 'Transparency',
  'Intra cu passkey': 'Sign in with a passkey',
  'Asteptam dispozitivul...': 'Waiting for your device...',
  'Piata': 'Market',
  'Piata in cifre': 'Market in numbers',
  'Cauta cu AI': 'Search with AI',
  'Spune in cuvintele tale ce cauti, iar asistentul alege filtrele.': 'Describe what you want in your own words and the assistant picks the filters.',
  'ex: un ceas vechi sub 500 lei in Cluj': 'e.g. an old watch under 500 lei in Cluj',
  'Ma gandesc...': 'Thinking...',
  'Am aplicat filtrele.': 'Filters applied.',
  'Poti ajusta filtrele de mai jos.': 'You can adjust the filters below.',
  'ca sa folosesti cautarea cu AI.': 'to use the AI search.',
  'Inchide': 'Close',
  'Cauta': 'Search',
  Categorii: 'Categories',
  'Tip de licitatie': 'Auction type',
  'Tip licitatie': 'Auction type',
  alese: 'selected',
  'Anunturi favorite': 'Favourite listings',
  'Curs valutar': 'Exchange rates',
  'Toate tipurile': 'All types',
  'Cu Cumpara acum': 'With Buy now',
  Olandeze: 'Dutch',
  'Se termina azi': 'Ending today',
  'Incep curand': 'Starting soon',
  Sortare: 'Sort',
  Judet: 'County',
  Clasament: 'Leaderboard',
  'Clasamentul lunii': 'Leaderboard of the month',
  Licitatori: 'Bidders',
  Vanzatori: 'Sellers',
  obiecte: 'items',
  vanzare: 'sale',
  vanzari: 'sales',
  'Nicio oferta luna aceasta': 'No bids this month',
  'Nicio vanzare luna aceasta': 'No sales this month',
  'Fii primul in clasament!': 'Be the first on the leaderboard!',
  'Cei mai activi licitatori si cei mai buni vanzatori. Completeaza provocarile lunii si primesti insigne pe profil': 'The most active bidders and the best sellers. Complete the monthly challenges to earn profile badges',
  'Clasamentul se reia in': 'The leaderboard resets in',
  z: 'd',
  'Provocarile lunii': 'Monthly challenges',
  'Provocarile tale': 'Your challenges',
  'Intra in cont ca sa vezi provocarile tale si cat mai ai pana la insigne.': 'Log in to see your challenges and how close you are to the badges.',
  din: 'of',
  completate: 'completed',
  locul: 'rank',
  'la licitatori': 'among bidders',
  'Ai castigat insigna „Campionul provocarilor”!': 'You earned the “Challenge champion” badge!',
  'Licitator activ': 'Active bidder',
  'Plaseaza 10 oferte luna aceasta': 'Place 10 bids this month',
  Explorator: 'Explorer',
  'Liciteaza in 3 categorii diferite': 'Bid in 3 different categories',
  Castigator: 'Winner',
  'Castiga o licitatie': 'Win an auction',
  'Vanator de chilipiruri': 'Bargain hunter',
  'Urmareste 5 obiecte noi': 'Watch 5 new items',
  Curios: 'Curious',
  'Pune o intrebare unui vanzator': 'Ask a seller a question',
  'Licitatia saptamanii': 'Auction of the week',
  'VANDUT!': 'SOLD!',
  'Aleasa de echipa': 'Picked by our team',
  'Cea mai urmarita': 'Most watched',
  'Vandut cu': 'Sold for',
  oferta: 'bid',
  oferte: 'bids',
  urmaritori: 'watchers',
  'Castigata de {u}!': 'Won by {u}!',
  'Licitatia s-a incheiat.': 'The auction has ended.',
  'Liciteaza acum': 'Bid now',
  'Fii primul care liciteaza': 'Be the first to bid',
  'Timp ramas': 'Time left',
  'Licitatii in toata tara': 'Auctions across the country',
  'Culoarea arata cate licitatii sunt in fiecare judet. Punctele verzi sunt oferte live.': 'The color shows how many auctions each county has. Green dots are live bids.',
  'Toate judetele': 'All counties',
  'jud.': 'county',
  'Incarca mai multe': 'Load more',
  'Salveaza cautarea': 'Save search',
  'Cautare salvata': 'Search saved',
  'Nume': 'Name',
  'Anunta-ma cand apare o licitatie noua': 'Tell me when a new auction appears',
  'O notificare (si push, daca le-ai activat) pentru fiecare licitatie noua care se potriveste.':
    'A notification (and push, if you turned them on) for every new auction that matches.',
  'Salveaza': 'Save',
  'Se salveaza...': 'Saving...',
  '{shown} din {total}': '{shown} of {total}',
  'de la': 'from',
  'pana la': 'up to',
  'Alese dupa categoriile in care ai licitat sau pe care le urmaresti.': 'Picked from the categories you bid on or watch.',
  'In prim-plan:': 'Featured:',

  // Categories (labels come from the server)
  Transport: 'Vehicles',
  Imobiliare: 'Real estate',
  'Telefoane si gadgeturi': 'Phones & gadgets',
  'Calculatoare si birotica': 'Computers & office',
  'Constructii si reparatii': 'Building & repairs',
  'Imbracaminte si incaltaminte': 'Clothing & shoes',
  'Mobila si interior': 'Furniture & decor',
  'Audio-Video-Foto': 'Audio, video & photo',
  Agricultura: 'Farming & garden',
  'Animale de companie si plante': 'Pets & plants',
  'Sport si sanatate': 'Sports & health',
  'Frumusete si ingrijire': 'Beauty & care',
  'Turism, recreatie si divertisment': 'Travel, hobbies & leisure',
  Business: 'Business',
  'Instrumente muzicale': 'Musical instruments',
  'Tehnica de uz casnic': 'Home appliances',
  'Totul pentru sarbatori': 'Holidays & parties',
  'Lumea copiilor': 'Kids',
  'Totul pentru casa si oficiu': 'Home & office supplies',
  Diverse: 'Miscellaneous',

  // Item card, countdown
  'Fara descriere': 'No description',
  'Oferta curenta': 'Current bid',
  'Pret de pornire': 'Starting price',
  'Pret final': 'Final price',
  de: 'by',
  'Olandeza · pretul scade': 'Dutch · price drops',
  'Cumpara acum': 'Buy now',
  Incheiata: 'Ended',
  'Incepe in': 'Starts in',
  'Se inchide...': 'Closing...',
  zile: 'days',
  ore: 'hours',
  min: 'min',
  sec: 'sec',
  Urmareste: 'Watch',
  Urmaresti: 'Watching',

  // Auth
  'Bine ai revenit': 'Welcome back',
  'Verificare in doi pasi': 'Two-step verification',
  'Deschide aplicatia de autentificare si scrie codul de 6 cifre': 'Open your authenticator app and enter the 6-digit code',
  'Cod de rezerva': 'Backup code',
  'Foloseste codul din aplicatie': 'Use the code from the app',
  'Foloseste un cod de rezerva': 'Use a backup code',
  Cifra: 'Digit',
  Inapoi: 'Back',
  'Intra in cont ca sa licitezi si sa vinzi obiecte': 'Log in to bid and sell items',
  Parola: 'Password',
  'Ai uitat parola?': 'Forgot your password?',
  'Nu ai cont?': 'No account?',
  'Creeaza unul': 'Create one',
  'Creeaza un cont': 'Create an account',
  'Dureaza mai putin de un minut': 'It takes less than a minute',
  'Intre 3 si 50 de caractere': 'Between 3 and 50 characters',
  'Intre 3 si 50 de caractere: litere, cifre, punct, minus si underscore': 'Between 3 and 50 characters: letters, digits, dot, dash and underscore',
  'Litere, cifre, punct, minus si underscore': 'Letters, digits, dot, dash and underscore',
  'Minim 6 caractere': 'At least 6 characters',
  'Creeaza contul': 'Create the account',
  'Ai deja cont?': 'Already have an account?',
  'Vinde si cumpara': 'Sell and buy',
  'prin licitatii': 'through auctions',
  'Emailul contului': 'Account email',
  'Username sau email': 'Username or email',
  'Tara': 'Country',
  'Cauta': 'Search',
  'Inainte': 'Forward',
  'Inapoi': 'Back',
  'Limba': 'Language',
  'Moneda': 'Currency',
  'Intra cu un cod pe email': 'Log in with an email code',
  'Iti trimitem un cod de 6 cifre pe adresa contului': 'We will send a 6-digit code to your account email',
  'Scrie codul de 6 cifre primit pe email': 'Enter the 6-digit code from the email',
  'Trimite codul': 'Send the code',
  'Intra cu parola': 'Log in with a password',
  'Nu ai primit codul? Verifica si folderul Spam sau': 'No code? Check your Spam folder or',
  'cere unul nou': 'ask for a new one',
  'Retrimite link-ul': 'Resend the link',
  sau: 'or',
  'Deschide link-ul din email, apoi intra in cont.': 'Open the link in the email, then log in.',

  // Item page
  'Obiectul tau': 'Your item',
  Vanzator: 'Seller',
  Categorie: 'Category',
  'Evolutia pretului': 'Price history',
  'Istoricul ofertelor': 'Bid history',
  'Nicio oferta inca': 'No bids yet',
  'Fii primul care liciteaza!': 'Be the first to bid!',
  'Licitatia incepe in': 'The auction starts in',
  'Licitatia s-a incheiat fara nicio oferta.': 'The auction ended without any bids.',
  'Ai nevoie de un cont ca sa licitezi.': 'You need an account to bid.',
  'Intra in cont ca sa licitezi': 'Log in to bid',
  'Acesta este obiectul tau. Urmareste ofertele in timp real.': 'This is your item. Follow the bids in real time.',
  'Timpul a expirat. Licitatia se inchide in cateva secunde.': 'Time is up. The auction closes in a few seconds.',
  'Ai cea mai mare oferta in acest moment.': 'You have the highest bid right now.',
  'Castigi imediat, fara sa astepti finalul.': 'You win right away, no waiting for the end.',
  'Intrebari si raspunsuri': 'Questions & answers',
  Distribuie: 'Share',
  'a oferit': 'bid',
  Raporteaza: 'Report',
}

const DICTIONARIES = { en: EN }

// The English for the rest of the interface (translations/en.js, ~1200 texts) is a separate chunk: Romanian visitors
// never download it. It starts loading at once when English was chosen before.
let interfaceEn = null
let lookupEn = null
const loadInterfaceEn = () =>
  import('./translations/en.js').then((module) => {
    interfaceEn = module.default
    lookupEn = createLookup({ ...interfaceEn, ...EN })
    return lookupEn
  })
if (typeof localStorage !== 'undefined' && localStorage.getItem('lang') === 'en') loadInterfaceEn()

// The translation for a language, with {placeholders} filled in; unknown text stays as it is (Romanian)
export function translate(lang, text, vars) {
  let result = DICTIONARIES[lang]?.[text] ?? (lang === 'en' ? interfaceEn?.[text] : null) ?? text
  if (vars) for (const [key, value] of Object.entries(vars)) result = result.replaceAll(`{${key}}`, value)
  return result
}
const LanguageContext = createContext(null)

function detectLanguage() {
  const saved = localStorage.getItem('lang')
  // The site is Romanian by default; English only after the visitor picks it
  return saved === 'en' ? 'en' : 'ro'
}

export function LanguageProvider({ children }) {
  const [lang, setLanguage] = useState(detectLanguage)
  // from a click the browser may download its translation model (titles and other text written by people)
  const setLang = useCallback((next) => {
    if (next === 'en') prepareMachineTranslation()
    setLanguage(next)
  }, [])

  useEffect(() => {
    // Only when it really changes: setting <html lang> again, even to the same value, makes the browser re-check
    // :lang() on every element (a full style recalculation, ~0.6 s on a slow phone right after the first paint)
    if (document.documentElement.lang !== lang) document.documentElement.lang = lang
    localStorage.setItem('lang', lang)
  }, [lang])

  // English: translate whatever is on the page and everything React writes later; Romanian: put the texts back
  useLayoutEffect(() => {
    if (lang !== 'en') return
    let stop = null
    let cancelled = false
    const start = (lookup) => {
      if (!cancelled) stop = translatePage(document.documentElement, lookup, machineTranslate)
    }
    if (lookupEn) start(lookupEn)
    else loadInterfaceEn().then(start)
    // the browser's translator arrived: go over the page again for the titles it showed in Romanian meanwhile
    const forgetReady = onMachineReady(() => {
      if (cancelled || !lookupEn) return
      stop?.()
      start(lookupEn)
    })
    const disarm = prepareOnNextClick()
    return () => {
      cancelled = true
      forgetReady()
      disarm()
      stop?.()
    }
  }, [lang])

  const t = useCallback((text, vars) => translate(lang, text, vars), [lang])
  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t])
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>
}

export const useLanguage = () => useContext(LanguageContext)
export const useT = () => useContext(LanguageContext).t

// Header button: switches between Romanian and English
export function LanguageToggle() {
  const { lang, setLang } = useLanguage()
  const next = lang === 'ro' ? 'en' : 'ro'
  return (
    <button
      type="button"
      onClick={() => setLang(next)}
      title={next === 'en' ? 'Switch to English' : 'Schimba in romana'}
      aria-label={`${lang.toUpperCase()} - ${next === 'en' ? 'Switch to English' : 'Schimba in romana'}`}
      className="flex h-9 shrink-0 items-center gap-1 rounded-full bg-white/80 px-2.5 text-xs font-bold text-slate-600 ring-1 ring-slate-200 transition hover:text-indigo-600 hover:ring-indigo-300"
    >
      <span className="hidden sm:contents">
        <Icon name="globe" size={17} />
      </span>
      {lang.toUpperCase()}
    </button>
  )
}
