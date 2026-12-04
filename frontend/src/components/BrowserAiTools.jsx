import { useEffect, useState } from 'react'
import { findCategory, locateSubcategory, useCategories, useCategoryTree } from '../categories.js'
import { CategoryIcon, Icon } from './icons.jsx'

// Sell form: free AI tools that run in this browser (localAi.js) on the first photo - a "studio" photo without the
// background and a category guess (with the group / subcategory when the label is precise). Nothing is sent to a server; the models download once (a few MB) and stay cached.
export default function BrowserAiTools({ image, onReplaceImage, onCategory }) {
  const categories = useCategories()
  const tree = useCategoryTree()
  const [busy, setBusy] = useState(null) // 'background' | 'category'
  const [progress, setProgress] = useState(null)
  const [error, setError] = useState('')
  const [studio, setStudio] = useState(null) // { original, result, before, after } waiting for "keep / undo"
  const [guess, setGuess] = useState(null)

  // A different first photo (not our own studio version of it): forget the previous results
  useEffect(() => {
    if (studio && (image === studio.result || image === studio.original)) return
    setGuess(null)
    setStudio(null)
    setError('')
  }, [image]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(
    () => () => {
      if (studio) {
        URL.revokeObjectURL(studio.before)
        URL.revokeObjectURL(studio.after)
      }
    },
    [studio],
  )

  if (!image) return null

  async function run(kind, task) {
    setBusy(kind)
    setProgress(null)
    setError('')
    try {
      await task()
    } catch (err) {
      setError(`Nu a mers in acest browser (${err.message || err}). Poti continua fara.`)
    } finally {
      setBusy(null)
      setProgress(null)
    }
  }

  const cleanBackground = () =>
    run('background', async () => {
      const { removeBackground } = await import('../localAi.js')
      const result = await removeBackground(image, setProgress)
      setStudio({ original: image, result, before: URL.createObjectURL(image), after: URL.createObjectURL(result) })
      onReplaceImage(result)
    })

  const findCategoryGuess = () =>
    run('category', async () => {
      const { guessCategory } = await import('../localAi.js')
      const ranking = await guessCategory(image, setProgress)
      setGuess(ranking.slice(0, 3))
      if (ranking[0]?.score >= 0.5) choose(ranking[0])
    })

  // The guessed group / subcategory of a category (slug from localAi.js -> the tree node), or null
  const placeOf = ({ code, sub }) => {
    const place = locateSubcategory(tree, sub)
    return place?.category.code === code ? place : null
  }
  const choose = (option) => {
    const place = placeOf(option)
    onCategory(option.code, place ? (place.leaf ?? place.group).id : null)
  }

  return (
    <div className="rounded-2xl bg-gradient-to-r from-sky-50 to-indigo-50 p-4 ring-1 ring-sky-200">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 font-semibold text-slate-900">
            <Icon name="sparkles" size={20} /> Unelte AI in browser
          </p>
          <p className="text-xs text-slate-600">Gratuite si private: poza nu pleaca de pe dispozitivul tau. Prima folosire descarca modelul (8 MB pentru categorie, 44 MB pentru poza de studio), apoi ramane in browser.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={cleanBackground}
            className="inline-flex items-center gap-2 rounded-xl bg-white px-3 py-2 text-sm font-semibold text-slate-800 shadow-sm ring-1 ring-slate-300 transition hover:ring-sky-400 disabled:opacity-60"
          >
            <Icon name="image" size={18} /> {busy === 'background' ? 'Lucrez...' : 'Poza de studio'}
          </button>
          <button
            type="button"
            disabled={Boolean(busy)}
            onClick={findCategoryGuess}
            className="inline-flex items-center gap-2 rounded-xl bg-white px-3 py-2 text-sm font-semibold text-slate-800 shadow-sm ring-1 ring-slate-300 transition hover:ring-sky-400 disabled:opacity-60"
          >
            <Icon name="tagCheck" size={18} /> {busy === 'category' ? 'Ma uit...' : 'Ghiceste categoria'}
          </button>
        </div>
      </div>

      {busy && (
        <div className="mt-3" role="status">
          <div className="h-1.5 overflow-hidden rounded-full bg-white">
            <div
              className={`h-full rounded-full bg-gradient-to-r from-sky-500 to-indigo-500 transition-all ${progress == null ? 'w-1/3 animate-pulse' : ''}`}
              style={progress == null ? undefined : { width: `${progress}%` }}
            />
          </div>
          <p className="mt-1 text-xs text-slate-600">{progress != null && progress < 100 ? `Descarc modelul... ${progress}%` : 'Analizez poza...'}</p>
        </div>
      )}

      {studio && (
        <div className="mt-4 grid grid-cols-2 gap-3">
          {[
            ['Inainte', studio.before],
            ['Poza de studio', studio.after],
          ].map(([label, src]) => (
            <figure key={label} className="overflow-hidden rounded-xl bg-white ring-1 ring-slate-200">
              <img src={src} alt={label} className="aspect-square w-full object-contain" />
              <figcaption className="px-3 py-1.5 text-xs font-medium text-slate-600">{label}</figcaption>
            </figure>
          ))}
          <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="text-slate-600">Poza de studio a inlocuit prima poza a anuntului.</span>
            <button
              type="button"
              onClick={() => {
                onReplaceImage(studio.original)
                setStudio(null)
              }}
              className="font-semibold text-indigo-700 hover:underline"
            >
              Revino la poza originala
            </button>
          </div>
        </div>
      )}

      {guess && (
        <div className="mt-4">
          <p className="text-xs font-semibold tracking-wide text-slate-600 uppercase">Ce vede modelul</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {guess.map((option) => {
              const { code, score, seen } = option
              const category = findCategory(categories, code)
              const place = placeOf(option)
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => choose(option)}
                  className="inline-flex items-center gap-2 rounded-xl bg-white px-3 py-2 text-sm shadow-sm ring-1 ring-slate-300 transition hover:ring-indigo-400"
                  title={`Modelul a recunoscut: ${seen}`}
                >
                  <CategoryIcon category={category} size={18} />
                  <span className="font-semibold text-slate-900">{category.label}</span>
                  {place && <span className="text-slate-600">› {place.leaf?.name ?? place.group.name}</span>}
                  <span className="text-xs text-slate-600 tabular-nums">{Math.round(score * 100)}%</span>
                </button>
              )
            })}
          </div>
          <p className="mt-2 text-xs text-slate-600">
            {guess[0].score >= 0.5 ? (placeOf(guess[0]) ? 'Am ales prima categorie si subcategoria; ' : 'Am ales prima categorie; ') : 'Nu sunt sigur; '}apasa pe alta daca se potriveste mai bine. Recunoscut: „{guess[0].seen}”.
          </p>
        </div>
      )}

      {error && <p className="mt-3 text-sm text-rose-700">{error}</p>}
    </div>
  )
}
