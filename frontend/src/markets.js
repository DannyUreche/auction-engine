// The countries a user can pick (copy of the backend's Markets.ALL - keep both in sync), with the home currency,
// the suggested interface language and the central bank whose rates the converter uses first
export const MARKETS = [
  { code: 'RO', name: 'Romania', currency: 'RON', language: 'ro' },
  { code: 'MD', name: 'Republica Moldova', currency: 'MDL', language: 'ro' },
  { code: 'PL', name: 'Polonia', currency: 'PLN', language: 'en' },
  { code: 'HU', name: 'Ungaria', currency: 'HUF', language: 'en' },
  { code: 'CZ', name: 'Cehia', currency: 'CZK', language: 'en' },
  { code: 'BG', name: 'Bulgaria', currency: 'EUR', language: 'en' },
  { code: 'UA', name: 'Ucraina', currency: 'UAH', language: 'en' },
  { code: 'RS', name: 'Serbia', currency: 'RSD', language: 'en' },
  { code: 'DE', name: 'Germania', currency: 'EUR', language: 'en' },
  { code: 'AT', name: 'Austria', currency: 'EUR', language: 'en' },
  { code: 'FR', name: 'Franta', currency: 'EUR', language: 'en' },
  { code: 'IT', name: 'Italia', currency: 'EUR', language: 'en' },
  { code: 'ES', name: 'Spania', currency: 'EUR', language: 'en' },
  { code: 'PT', name: 'Portugalia', currency: 'EUR', language: 'en' },
  { code: 'NL', name: 'Olanda', currency: 'EUR', language: 'en' },
  { code: 'BE', name: 'Belgia', currency: 'EUR', language: 'en' },
  { code: 'IE', name: 'Irlanda', currency: 'EUR', language: 'en' },
  { code: 'GR', name: 'Grecia', currency: 'EUR', language: 'en' },
  { code: 'HR', name: 'Croatia', currency: 'EUR', language: 'en' },
  { code: 'GB', name: 'Marea Britanie', currency: 'GBP', language: 'en' },
  { code: 'CH', name: 'Elvetia', currency: 'CHF', language: 'en' },
  { code: 'SE', name: 'Suedia', currency: 'SEK', language: 'en' },
  { code: 'DK', name: 'Danemarca', currency: 'DKK', language: 'en' },
  { code: 'NO', name: 'Norvegia', currency: 'NOK', language: 'en' },
  { code: 'US', name: 'Statele Unite', currency: 'USD', language: 'en' },
]

export const CENTRAL_BANK = { RO: 'bnr', MD: 'bnm', PL: 'nbp' }

export const marketOf = (code) => MARKETS.find((m) => m.code === code) ?? MARKETS[0]

// Time zones of the supported countries (the browser gives the zone without asking for a location)
const ZONES = {
  'Europe/Bucharest': 'RO', 'Europe/Chisinau': 'MD', 'Europe/Warsaw': 'PL', 'Europe/Budapest': 'HU', 'Europe/Prague': 'CZ',
  'Europe/Sofia': 'BG', 'Europe/Kyiv': 'UA', 'Europe/Kiev': 'UA', 'Europe/Belgrade': 'RS', 'Europe/Berlin': 'DE', 'Europe/Vienna': 'AT',
  'Europe/Paris': 'FR', 'Europe/Rome': 'IT', 'Europe/Madrid': 'ES', 'Europe/Lisbon': 'PT', 'Europe/Amsterdam': 'NL', 'Europe/Brussels': 'BE',
  'Europe/Dublin': 'IE', 'Europe/Athens': 'GR', 'Europe/Zagreb': 'HR', 'Europe/London': 'GB', 'Europe/Zurich': 'CH', 'Europe/Stockholm': 'SE',
  'Europe/Copenhagen': 'DK', 'Europe/Oslo': 'NO',
}

// A visitor's likely country, without any location request: the region of the browser languages ("pl-PL"), then the
// time zone, else Romania. A logged-in user's own choice (user.country) always wins over this.
export function detectCountry(navigatorLike = globalThis.navigator, zone = Intl.DateTimeFormat().resolvedOptions().timeZone) {
  for (const language of navigatorLike?.languages ?? [navigatorLike?.language]) {
    const region = language?.split('-')[1]?.toUpperCase()
    if (region && MARKETS.some((m) => m.code === region)) return region
  }
  return ZONES[zone] ?? 'RO'
}
