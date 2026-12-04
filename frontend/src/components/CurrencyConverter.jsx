import { useMemo, useState } from 'react'
import { useAuth } from '../auth.jsx'
import { convert, formatAmount, parseAmount, useFx } from '../fx.js'
import { CENTRAL_BANK, detectCountry, marketOf } from '../markets.js'

const SEARCH = '__search'
const base = 'w-full min-w-0 rounded-lg border-0 bg-white/10 font-semibold text-white ring-1 ring-white/15 outline-none focus:ring-2 focus:ring-indigo-400'
// large = the dialog of the floating "Curs valutar" button (bigger, easier to read)
const fieldClass = (large) => `${base} text-right tabular-nums ${large ? 'px-3 py-2.5 text-lg' : 'px-2 py-1.5 text-sm'}`
// scheme-dark: the opened native list is dark too, with light text (it was dark text on a dark list)
const pickerClass = (large) => `${base} [color-scheme:dark] ${large ? 'px-3 py-2.5 text-sm' : 'px-2 py-1.5 text-xs'}`
const optionClass = 'bg-slate-800 text-white'

// "EUR · euro": the code and the Romanian name of a currency, for the lists
let currencyNames = null
function currencyName(code) {
  try {
    currencyNames ??= new Intl.DisplayNames(['ro'], { type: 'currency' })
    // without diacritics, like the rest of the interface ("leu romanesc")
    const name = currencyNames.of(code)?.normalize('NFD').replace(/\p{M}/gu, '')
    return name && name !== code ? name : ''
  } catch {
    return ''
  }
}

function CurrencySelect({ value, onChange, currencies, label, className }) {
  return (
    <select value={value} onChange={(event) => onChange(event.target.value)} aria-label={label} className={className}>
      {currencies.map((code) => (
        <option key={code} value={code} className={optionClass}>
          {currencyName(code) ? `${code} · ${currencyName(code)}` : code}
        </option>
      ))}
    </select>
  )
}

// Currency converter (owner's design, 2026-12-03; since 2026-12-04 in the dialog of the floating CurrencyButton):
// a bank (the national central bank of the user's country first, the ECB, Romanian commercial banks when the server
// has them, every other central bank, and "Alta banca..." with a search), two quick rows "1 EUR = ... RON" whose
// amount (1 when empty) and both currencies can be changed, and a free converter between any two currencies of
// that bank. The home currency comes from the user's
// country (chosen at registration, changeable in the account settings) or, for visitors, from the browser.
export default function CurrencyConverter({ large = false }) {
  const field = fieldClass(large)
  const picker = pickerClass(large)
  const { user } = useAuth()
  const fx = useFx()
  const market = marketOf(user?.country ?? detectCountry())
  const home = market.currency
  const sources = fx?.sources ?? []

  const groups = useMemo(() => {
    const central = sources.filter((s) => s.kind === 'CENTRAL')
    const national = central.find((s) => s.id === CENTRAL_BANK[market.code])
    const ecb = central.find((s) => s.id === 'ecb')
    const banks = sources.filter((s) => s.kind === 'BANK' && s.country === market.code)
    const others = central.filter((s) => s !== national && s !== ecb)
    return { first: [national, ecb].filter(Boolean), banks, others }
  }, [sources, market.code])

  const [chosen, setChosen] = useState(null)
  const [searching, setSearching] = useState(false)
  const [query, setQuery] = useState('')
  const source = sources.find((s) => s.id === chosen) ?? groups.first[0] ?? sources[0]

  const currencies = useMemo(() => (source ? Object.keys(source.rates).sort() : []), [source])
  const fixed = ['EUR', 'USD', 'GBP'].filter((c) => c !== home && currencies.includes(c)).slice(0, 2)

  if (!fx || !source) {
    return fx && sources.length === 0 ? (
      <p className="px-3 pb-3 text-sm text-slate-300">Cursul valutar nu este disponibil acum.</p>
    ) : (
      <p className="px-3 pb-3 text-sm text-slate-300">Se incarca cursul...</p>
    )
  }
  const missingHome = !source.rates[home]

  function pickBank(value) {
    if (value === SEARCH) {
      setSearching(true)
      setQuery('')
      return
    }
    setChosen(value)
  }

  return (
    <div className={`flex flex-col ${large ? 'gap-4' : 'gap-3 px-3 pb-3'}`}>
      {searching ? (
        <div className="space-y-1">
          <input
            list="fx-banks"
            value={query}
            autoFocus
            onChange={(event) => {
              setQuery(event.target.value)
              const match = sources.find((s) => s.name.toLowerCase() === event.target.value.trim().toLowerCase())
              if (match) {
                setChosen(match.id)
                setSearching(false)
              }
            }}
            placeholder="Scrie numele bancii"
            aria-label="Cauta banca"
            className={`${picker} text-left`}
          />
          <datalist id="fx-banks">
            {sources.map((s) => (
              <option key={s.id} value={s.name} />
            ))}
          </datalist>
          <button type="button" onClick={() => setSearching(false)} className="text-[11px] font-semibold text-indigo-300 hover:text-white">
            Inapoi la lista
          </button>
        </div>
      ) : (
        <select value={source.id} onChange={(event) => pickBank(event.target.value)} aria-label="Banca" className={picker}>
          <optgroup label="Banca nationala" className={optionClass}>
            {groups.first.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </optgroup>
          {groups.banks.length > 0 && (
            <optgroup label="Banci" className={optionClass}>
              {groups.banks.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </optgroup>
          )}
          {groups.others.length > 0 && (
            <optgroup label="Alte banci centrale" className={optionClass}>
              {groups.others.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </optgroup>
          )}
          <option value={SEARCH} className={optionClass}>
            Alta banca... (cauta)
          </option>
        </select>
      )}

      {missingHome ? (
        <p className="rounded-xl bg-white/5 p-2 text-xs text-amber-200 ring-1 ring-white/10">
          {source.name} nu publica un curs pentru {home}. Alege alta banca.
        </p>
      ) : (
        <>
          <div className={large ? 'space-y-3' : 'space-y-2'}>
            {fixed.map((currency) => (
              <QuickRow key={`${source.id}-${currency}`} source={source} currencies={currencies} initial={currency} home={home} large={large} />
            ))}
          </div>
          <FreeConverter key={source.id} source={source} currencies={currencies} home={home} large={large} />
        </>
      )}

      <p className={`${large ? 'text-xs' : 'text-[10px]'} leading-snug text-slate-300`}>
        {source.name}
        {source.date && ` · ${source.date.split('-').reverse().join('.')}`}
        {source.kind === 'BANK' && (
          <>
            {' · cursuri: '}
            <a href={fx.banksAttribution} target="_blank" rel="noreferrer" className="underline hover:text-white">
              allratestoday.com
            </a>
          </>
        )}
      </p>
    </div>
  )
}

// "[1] [EUR] = 4,97 [RON]": the amount (1 when left empty) and both currencies can be changed
function QuickRow({ source, currencies, initial, home, large }) {
  const field = fieldClass(large)
  const picker = pickerClass(large)
  const [text, setText] = useState('1')
  const [from, setFrom] = useState(initial)
  const [to, setTo] = useState(home)
  const amount = text.trim() === '' ? 1 : (parseAmount(text) ?? 0)
  const result = convert(source, amount, from, to)
  // a bank's buy / sell prices are per unit of a foreign currency, in the bank's own currency
  const buy = to === home ? source.buy?.[from] : null
  const sell = to === home ? source.sell?.[from] : null
  return (
    <div className={`rounded-xl bg-white/5 ring-1 ring-white/10 ${large ? 'space-y-2 p-3' : 'space-y-1.5 p-2'}`}>
      <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-2">
        <input
          value={text}
          onChange={(event) => setText(event.target.value)}
          inputMode="decimal"
          placeholder="1"
          aria-label={`Suma in ${from}`}
          className={field}
        />
        <CurrencySelect value={from} onChange={setFrom} currencies={currencies} label="Din moneda" className={picker} />
      </div>
      <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-center gap-2">
        <p className={`truncate text-right font-bold text-emerald-300 tabular-nums ${large ? 'text-xl' : 'text-sm'}`} aria-live="polite">
          = {formatAmount(result, to)}
        </p>
        <CurrencySelect value={to} onChange={setTo} currencies={currencies} label="In moneda" className={picker} />
      </div>
      {buy != null && sell != null && (
        <p className={`text-right text-slate-300 tabular-nums ${large ? 'text-xs' : 'text-[10px]'}`}>
          cump. {formatAmount(buy, home)} · vanz. {formatAmount(sell, home)}
        </p>
      )}
    </div>
  )
}

// Any two currencies of the chosen bank, both ways: typing in either box recalculates the other
function FreeConverter({ source, currencies, home, large }) {
  const field = fieldClass(large)
  const picker = pickerClass(large)
  const [from, setFrom] = useState(currencies.includes('EUR') && home !== 'EUR' ? 'EUR' : currencies.includes('USD') ? 'USD' : currencies[0])
  const [to, setTo] = useState(home)
  // the box typed in last keeps its text; the other one shows the conversion
  const [typed, setTyped] = useState({ side: 'left', value: '100' })
  const amount = parseAmount(typed.value) ?? 0
  const leftText = typed.side === 'left' ? typed.value : formatAmount(convert(source, amount, to, from), from)
  const rightText = typed.side === 'right' ? typed.value : formatAmount(convert(source, amount, from, to), to)

  return (
    <div className={`rounded-xl bg-white/5 ring-1 ring-white/10 ${large ? 'p-3' : 'p-2'}`}>
      <p className={`mb-1.5 font-bold tracking-widest text-indigo-200 uppercase ${large ? 'text-xs' : 'text-[10px]'}`}>Converteste</p>
      {/* side by side when there is room, one under the other in a narrow box */}
      <div className={`flex items-stretch gap-1 ${large ? 'flex-row items-center' : 'flex-col min-[1680px]:flex-row min-[1680px]:items-center'}`}>
        <CurrencySelect value={from} onChange={setFrom} currencies={currencies} label="Din moneda" className={picker} />
        <button
          type="button"
          onClick={() => {
            setFrom(to)
            setTo(from)
          }}
          aria-label="Inverseaza monedele"
          className="shrink-0 self-center rounded-lg px-1.5 py-0.5 text-sm text-indigo-200 ring-1 ring-white/15 hover:bg-white/10 hover:text-white"
        >
          ⇄
        </button>
        <CurrencySelect value={to} onChange={setTo} currencies={currencies} label="In moneda" className={picker} />
      </div>
      <div className={large ? 'mt-3 grid gap-2 sm:grid-cols-2' : 'mt-2 space-y-1.5'}>
        <input
          value={leftText}
          onChange={(event) => setTyped({ side: 'left', value: event.target.value })}
          inputMode="decimal"
          aria-label={`Suma in ${from}`}
          className={field}
        />
        <input
          value={rightText}
          onChange={(event) => setTyped({ side: 'right', value: event.target.value })}
          inputMode="decimal"
          aria-label={`Suma in ${to}`}
          className={`${field} text-emerald-300`}
        />
      </div>
    </div>
  )
}
