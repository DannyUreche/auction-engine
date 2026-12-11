import { useEffect, useState } from 'react'
import { installPlatform, isStandalone, useInstallPrompt } from '../pwa.js'
import { Icon } from '../components/icons.jsx'

// /aplicatie: install Licitatii.live as an app (PWA) on a phone or a laptop. The browser's own prompt when it offers
// one, otherwise the steps for the detected device (iPhone/iPad never offer a prompt), plus a QR code to open the
// site on the phone. Free: no app store, nothing to pay, updates arrive with the site.
const PLATFORMS = {
  ios: {
    label: 'iPhone / iPad',
    steps: [
      'Deschide licitatii.live in Safari (de la iOS 16.4 merge si din Chrome sau Edge).',
      'Apasa butonul Partajeaza: patratul cu sageata in sus, in bara de jos (in Chrome e sus, langa adresa).',
      'Deruleaza si alege „Adauga pe ecranul principal” (Add to Home Screen).',
      'Apasa „Adauga”. Iconita apare pe ecran, ca orice aplicatie.',
    ],
    note: 'Pe iPhone, notificarile push functioneaza doar din aplicatia instalata (iOS 16.4 sau mai nou): deschide-o de pe ecran si activeaza-le din clopotel.',
  },
  android: {
    label: 'Android (Chrome)',
    steps: [
      'Deschide licitatii.live in Chrome.',
      'Apasa meniul ⋮ din dreapta sus.',
      'Alege „Instaleaza aplicatia” (sau „Adauga pe ecranul de pornire”).',
      'Confirma cu „Instaleaza”. Aplicatia apare in lista de aplicatii si pe ecran.',
    ],
  },
  samsung: {
    label: 'Samsung Internet',
    steps: [
      'Apasa iconita de instalare din bara de adrese, daca apare.',
      'Altfel: meniul ≡ de jos -> „Adauga pagina la” -> „Ecran de pornire”.',
      'Confirma. Aplicatia se deschide apoi pe tot ecranul.',
    ],
  },
  firefox: {
    label: 'Firefox (Android)',
    steps: ['Apasa meniul ⋮.', 'Alege „Instalare” (sau „Adauga pe ecranul de start”).', 'Confirma cu „Adauga”.'],
  },
  desktop: {
    label: 'Laptop (Chrome / Edge)',
    steps: [
      'Chrome: apasa iconita de instalare din dreapta barei de adrese (un monitor cu o sageata) sau meniul ⋮ -> „Transmite, salveaza si distribuie” -> „Instaleaza pagina ca aplicatie”.',
      'Edge: meniul … -> „Aplicatii” -> „Instaleaza acest site ca aplicatie”.',
      'Aplicatia se deschide in fereastra ei, fara bara browserului, si o gasesti in meniul Start / pe bara de activitati (sau in Launchpad pe Mac).',
      'Ca sa o dezinstalezi: deschide-o, meniul … din bara ei de titlu -> „Dezinstaleaza”.',
    ],
  },
  other: {
    label: 'Alt browser',
    steps: [
      'Safari pe Mac (macOS Sonoma sau mai nou): meniul Fisier -> „Adauga in Dock”.',
      'Firefox pe calculator nu poate instala aplicatii web: foloseste Chrome sau Edge.',
    ],
  },
}

const BENEFITS = [
  ['bell', 'Notificari push', 'Afli imediat cand esti depasit, cand castigi sau cand incepe o licitatie urmarita, chiar cu aplicatia inchisa.'],
  ['monitor', 'Ecran complet', 'Se deschide in fereastra ei, fara bara de adrese, cu iconita proprie pe ecran sau in meniul Start.'],
  ['bolt', 'Pornire rapida', 'Fisierele raman pe dispozitiv; fara semnal vezi o pagina offline in loc de eroarea browserului.'],
  ['sparkles', 'Mereu la zi', 'Se actualizeaza singura odata cu site-ul: nu descarci versiuni noi din magazin.'],
  ['shield', 'Gratuita si sigura', 'Fara magazin de aplicatii, fara permisiuni ascunse; contul si datele sunt aceleasi ca pe site.'],
  ['download', 'Foarte mica', 'Sub 1 MB pe dispozitiv, fata de zeci de MB pentru o aplicatie clasica.'],
]

export default function InstallApp() {
  const [canInstall, install] = useInstallPrompt()
  const detected = installPlatform()
  const [platform, setPlatform] = useState(detected)
  const [installed, setInstalled] = useState(isStandalone())
  const [qr, setQr] = useState(null)
  const phone = ['ios', 'android', 'samsung', 'firefox'].includes(detected)

  useEffect(() => {
    if (phone) return
    import('qrcode').then(({ default: QRCode }) => QRCode.toDataURL(`${window.location.origin}/aplicatie`, { width: 220, margin: 1, color: { dark: '#1e1b4b', light: '#ffffff' } }).then(setQr))
  }, [phone])

  const guide = PLATFORMS[platform]
  return (
    <div className="space-y-8">
      <section className="stay-dark relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-950 via-indigo-900 to-violet-900 px-6 py-10 text-white shadow-xl sm:px-10">
        <div className="pointer-events-none absolute -top-24 -right-16 h-72 w-72 rounded-full bg-fuchsia-500/30 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-28 left-1/3 h-72 w-72 rounded-full bg-sky-500/20 blur-3xl" />
        <div className="relative grid items-center gap-10 md:grid-cols-[1fr_auto]">
          <div>
            <p className="text-xs font-semibold tracking-[0.2em] text-indigo-200 uppercase">Aplicatia Licitatii.live</p>
            <h1 className="mt-3 text-3xl font-black sm:text-4xl">Pe telefon si pe laptop, ca o aplicatie adevarata</h1>
            <p className="mt-3 max-w-xl text-indigo-100">
              Instalezi direct din browser, gratuit, in cateva secunde. Primesti notificari cand esti depasit si intri la o licitatie cu o
              singura atingere
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              {installed ? (
                <span className="inline-flex items-center gap-2 rounded-xl bg-emerald-500/20 px-4 py-2.5 font-semibold text-emerald-100 ring-1 ring-emerald-300/40">
                  <Icon name="tagCheck" size={20} mono /> Folosesti deja aplicatia instalata
                </span>
              ) : canInstall ? (
                <button
                  type="button"
                  onClick={async () => setInstalled(await install())}
                  className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 font-bold text-indigo-900 shadow-lg transition hover:-translate-y-0.5"
                >
                  <Icon name="download" size={20} mono /> Instaleaza acum
                </button>
              ) : (
                <a
                  href="#pasi"
                  className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 font-bold text-indigo-900 shadow-lg transition hover:-translate-y-0.5"
                >
                  <Icon name="download" size={20} mono /> Vezi cum o instalezi
                </a>
              )}
              <span className="text-sm text-indigo-200">Am detectat: {PLATFORMS[detected].label}</span>
            </div>
          </div>
          <PhoneMockup />
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[1fr_auto]">
        <section id="pasi" className="scroll-mt-24 rounded-3xl bg-white/85 p-6 shadow-sm ring-1 ring-slate-200/80">
          <h2 className="text-xl font-bold text-slate-900">Cum o instalezi</h2>
          <div className="mt-4 flex flex-wrap gap-2" role="tablist" aria-label="Dispozitiv">
            {Object.entries(PLATFORMS).map(([key, p]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={platform === key}
                onClick={() => setPlatform(key)}
                className={`rounded-full px-3 py-1.5 text-sm font-semibold ring-1 transition ${
                  platform === key ? 'bg-indigo-600 text-white ring-indigo-600' : 'bg-white text-slate-700 shadow-sm ring-slate-300 hover:ring-indigo-400'
                }`}
              >
                {p.label}
                {key === detected && <span className="sr-only"> (dispozitivul tau)</span>}
              </button>
            ))}
          </div>
          <div role="tabpanel" aria-label={guide.label}>
          <ol className="mt-6 space-y-4">
            {guide.steps.map((step, i) => (
              <li key={step} className="animate-fade-up flex gap-4" style={{ animationDelay: `${i * 70}ms` }}>
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 text-sm font-bold text-white shadow">
                  {i + 1}
                </span>
                <p className="pt-1 text-slate-800">{step}</p>
              </li>
            ))}
          </ol>
          </div>
          {guide.note && (
            <p className="mt-6 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200">
              <b>De stiut:</b> {guide.note}
            </p>
          )}
        </section>

        {qr && (
          <section className="flex flex-col items-center rounded-3xl bg-white/85 p-6 text-center shadow-sm ring-1 ring-slate-200/80 lg:w-72">
            <h2 className="font-bold text-slate-900">Pe telefon</h2>
            <p className="mt-1 text-sm text-slate-600">Scaneaza codul cu camera telefonului si urmeaza pasii de acolo.</p>
            <img src={qr} alt="Cod QR catre pagina aplicatiei" className="mt-4 h-48 w-48 rounded-2xl bg-white p-2 ring-1 ring-slate-200" />
          </section>
        )}
      </div>

      <section>
        <h2 className="text-xl font-bold text-slate-900">Ce primesti in plus fata de site</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {BENEFITS.map(([icon, title, text], i) => (
            <div key={title} className="animate-fade-up rounded-2xl bg-white/85 p-5 shadow-sm ring-1 ring-slate-200/80" style={{ animationDelay: `${i * 60}ms` }}>
              <Icon name={icon} size={26} />
              <h3 className="mt-3 font-semibold text-slate-900">{title}</h3>
              <p className="mt-1 text-sm text-slate-600">{text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-3xl bg-white/85 p-6 shadow-sm ring-1 ring-slate-200/80">
        <h2 className="text-xl font-bold text-slate-900">De ce nu e in App Store sau Google Play?</h2>
        <p className="mt-2 text-slate-700">
          E o aplicatie web progresiva (PWA): acelasi cod ca site-ul, instalat de browser. Nu are nevoie de magazin, deci nu costa nimic si
          primesti fiecare imbunatatire imediat. Daca va fi nevoie, aceeasi aplicatie poate fi publicata si in Google Play fara sa fie rescrisa.
        </p>
      </section>
    </div>
  )
}

// A phone outline with the app icon on its home screen and a notification sliding in
function PhoneMockup() {
  return (
    <div className="relative mx-auto h-80 w-44 rounded-[2.2rem] bg-slate-950 p-2.5 shadow-2xl ring-1 ring-white/20" aria-hidden="true">
      <div className="relative h-full overflow-hidden rounded-[1.7rem] bg-gradient-to-b from-indigo-700 via-violet-700 to-fuchsia-700">
        <div className="absolute top-2 left-1/2 h-4 w-16 -translate-x-1/2 rounded-full bg-slate-950" />
        <div className="animate-fade-up absolute inset-x-2 top-9 rounded-xl bg-white/90 p-2 text-[10px] leading-tight text-slate-900 shadow-lg" style={{ animationDelay: '600ms' }}>
          <b>Licitatii.live</b>
          <br />
          Ai fost depasit la „Ceas vintage”
        </div>
        <div className="absolute inset-x-0 bottom-10 grid grid-cols-3 justify-items-center gap-y-4 px-4">
          {['bg-sky-400/70', 'bg-emerald-400/70', 'bg-amber-400/70', 'bg-rose-400/70'].map((tone) => (
            <span key={tone} className={`h-10 w-10 rounded-xl ${tone}`} />
          ))}
          <span className="flex flex-col items-center gap-1">
            <img src="/icon.svg" alt="" className="h-10 w-10 rounded-xl shadow-lg ring-2 ring-white" />
            <span translate="no" className="text-[9px] font-semibold text-white">Licitatii</span>
          </span>
          <span className="h-10 w-10 rounded-xl bg-white/30" />
        </div>
      </div>
    </div>
  )
}
