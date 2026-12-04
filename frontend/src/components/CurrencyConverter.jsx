import { useMemo, useState } from 'react'
import { useAuth } from '../auth.jsx'
import { convert, formatAmount, parseAmount, useFx } from '../fx.js'
import { CENTRAL_BANK, detectCountry, marketOf } from '../markets.js'

const SEARCH = '__search'
const base = 'min-w-0 rounded-lg border-0 bg-white/10 font-semibold text-white ring-1 ring-white/15 outline-none focus:ring-2 focus:ring-indigo-400'
const field = `${base} w-full px-2 py-2 text-right text-sm tabular-nums sm:px-2.5 sm:text-base`
// scheme-dark: the opened native list is dark too, with light text (it was dark text on a dark list)
const picker = `${base} w-full px-2 py-2 text-xs [color-scheme:dark]`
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

function CurrencySelect({ value, onChange, currencies, label }) {
  return (
    <select value={value} onChange={(event) => onChange(event.target.value)} aria-label={label} className={picker}>
      {currencies.map((code) => (
        <option key={code} value={code} className={optionClass}>
          {currencyName(code) ? `${code} · ${currencyName(code)}` : code}
        </option>
      ))}
    </select>
  )
}

// Currency converter (owner's design, 2026-12-03; since 2026-12-04 in the small box of the floating CurrencyButton):
// a bank (the national central bank of the user's country first, the ECB, Romanian commercial banks when the server
// has them, every other central bank, and "Alta banca..." with a search) and a converter between any two currencies
// of that bank, both ways. The home currency comes from the user's country (chosen at registration, changeable in
// the account settings) or, for visitors, from the browser.
export default function CurrencyConverter() {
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

  if (!fx || !source) {
    return <p className="text-sm text-slate-300">{fx && sources.length === 0 ? 'Cursul valutar nu este disponibil acum.' : 'Se incarca cursul...'}</p>
  }

  function pickBank(value) {
    if (value === SEARCH) {
      setSearching(true)
      setQuery('')
      return
    }
    setChosen(value)
  }

  return (
    <div className="flex flex-col gap-3">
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
            className={picker}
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

      <Converter key={source.id} source={source} currencies={currencies} home={home} />

      <p className="text-[11px] leading-snug text-slate-300">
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

// Any two currencies of the chosen bank, both ways: typing in either box recalculates the other. It starts at
// 1 EUR (1 USD for the euro area) -> home currency, so it shows the day's rate at a glance.
function Converter({ source, currencies, home }) {
  const [from, setFrom] = useState(currencies.includes('EUR') && home !== 'EUR' ? 'EUR' : currencies.includes('USD') ? 'USD' : currencies[0])
  const [to, setTo] = useState(currencies.includes(home) ? home : currencies.find((c) => c !== from) ?? from)
  // the box typed in last keeps its text; the other one shows the conversion
  const [typed, setTyped] = useState({ side: 'left', value: '1' })
  const amount = parseAmount(typed.value) ?? 0
  const leftText = typed.side === 'left' ? typed.value : formatAmount(convert(source, amount, to, from), from)
  const rightText = typed.side === 'right' ? typed.value : formatAmount(convert(source, amount, from, to), to)
  // a bank's buy / sell prices: per unit of the foreign currency, in the home currency
  const foreign = from === home ? to : to === home ? from : null
  const buy = foreign ? source.buy?.[foreign] : null
  const sell = foreign ? source.sell?.[foreign] : null

  return (
    <div className="space-y-1.5">
      <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-2 sm:grid-cols-[7rem_minmax(0,1fr)]">
        <input value={leftText} onChange={(event) => setTyped({ side: 'left', value: event.target.value })} inputMode="decimal" aria-label={`Suma in ${from}`} className={field} />
        <CurrencySelect value={from} onChange={setFrom} currencies={currencies} label="Din moneda" />
      </div>
      <div className="flex justify-center">
        <button
          type="button"
          onClick={() => {
            setFrom(to)
            setTo(from)
          }}
          aria-label="Inverseaza monedele"
          className="rounded-full px-2 text-sm leading-6 text-indigo-200 ring-1 ring-white/15 hover:bg-white/10 hover:text-white"
        >
          ⇅
        </button>
      </div>
      <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-2 sm:grid-cols-[7rem_minmax(0,1fr)]">
        <input
          value={rightText}
          onChange={(event) => setTyped({ side: 'right', value: event.target.value })}
          inputMode="decimal"
          aria-label={`Suma in ${to}`}
          className={`${field} text-emerald-300`}
        />
        <CurrencySelect value={to} onChange={setTo} currencies={currencies} label="In moneda" />
      </div>
      {buy != null && sell != null && (
        <p className="text-right text-[11px] text-slate-300 tabular-nums">
          1 {foreign}: cump. {formatAmount(buy, home)} · vanz. {formatAmount(sell, home)}
        </p>
      )}
    </div>
  )
}
