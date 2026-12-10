import { useT } from '../i18n.jsx'
import { Icon } from './icons.jsx'

// Under the search results: "Did you mean ...?" (the server found a closer spelling among the listings) and a note when
// no listing has every word, so the closest ones are shown instead of an empty page
export default function SearchHint({ result, onPick }) {
  const t = useT()
  if (!result || (!result.didYouMean && !result.relaxed)) return null
  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl bg-white/80 px-4 py-2.5 text-sm text-slate-700 ring-1 ring-slate-200">
      <Icon name="sparkles" size={18} />
      {result.didYouMean && (
        <span>
          {t('Ai vrut sa scrii:')}{' '}
          <button
            type="button"
            onClick={() => onPick(result.didYouMean)}
            className="font-semibold text-indigo-700 underline decoration-indigo-300 underline-offset-2 hover:text-indigo-600"
          >
            {result.didYouMean}
          </button>
          ?
        </span>
      )}
      {result.relaxed && <span>{t('Niciun anunt nu contine toate cuvintele. Iti aratam anunturile cele mai apropiate.')}</span>}
    </div>
  )
}
