import { useEffect } from 'react'
import { locateSubcategory, useAttributes, useCategoryTree } from '../categories.js'
import { Field, Input, Select } from './ui.jsx'

// The characteristics of the chosen group / subcategory in the sell and edit forms (all optional): a list, a number
// (with its unit and range) or a short text. values = { key: value }. Keys the new subcategory doesn't have are
// dropped when the subcategory changes, so the server never gets an unknown one.
export default function AttributeFields({ subcategoryId, values, onChange }) {
  const tree = useCategoryTree()
  const place = locateSubcategory(tree, subcategoryId === '' || subcategoryId == null ? null : Number(subcategoryId))
  const slug = (place?.leaf ?? place?.group)?.slug
  const definitions = useAttributes(slug)

  useEffect(() => {
    if (!slug || definitions.length === 0) return
    const known = new Set(definitions.map((d) => d.key))
    const unknown = Object.keys(values).filter((key) => !known.has(key))
    if (unknown.length > 0) onChange(Object.fromEntries(Object.entries(values).filter(([key]) => known.has(key))))
  }, [slug, definitions]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!slug || definitions.length === 0) return null
  const set = (key, value) => onChange({ ...values, [key]: value })
  return (
    <fieldset className="rounded-2xl bg-white/60 p-4 ring-1 ring-slate-200">
      <legend className="px-1 text-sm font-semibold text-slate-800">Caracteristici (optional)</legend>
      <p className="mb-3 text-xs text-slate-600">Ajuta cumparatorii sa gaseasca anuntul cu filtrele din cautare.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        {definitions.map((d) => (
          <Field key={d.key} label={d.unit ? `${d.label} (${d.unit})` : d.label}>
            {d.kind === 'SELECT' ? (
              <Select value={values[d.key] ?? ''} onChange={(event) => set(d.key, event.target.value)}>
                <option value="">Nespecificat</option>
                {d.options.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </Select>
            ) : d.kind === 'NUMBER' ? (
              <Input
                type="number"
                inputMode="decimal"
                min={d.min ?? undefined}
                max={d.max ?? undefined}
                step="any"
                value={values[d.key] ?? ''}
                onChange={(event) => set(d.key, event.target.value)}
                placeholder={d.min != null && d.max != null ? `${d.min} - ${d.max}` : undefined}
              />
            ) : (
              <Input value={values[d.key] ?? ''} maxLength={80} onChange={(event) => set(d.key, event.target.value)} />
            )}
          </Field>
        ))}
      </div>
    </fieldset>
  )
}
