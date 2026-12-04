import { locateSubcategory, useCategoryTree } from '../categories.js'
import { Field, Select } from './ui.jsx'

// Group and subcategory of a listing, after the category: both optional (the server guesses one from the name
// when nothing is chosen). value = the chosen subcategory or group id, '' = none.
export default function SubcategoryFields({ category, value, onChange }) {
  const tree = useCategoryTree()
  const branch = tree.find((c) => c.code === category)
  if (!branch) return null
  const place = locateSubcategory(tree, value === '' || value == null ? null : Number(value))
  const group = place?.category.code === category ? place.group : null
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <Field label="Grupa (optional)">
        <Select value={group?.id ?? ''} onChange={(event) => onChange(event.target.value === '' ? '' : Number(event.target.value))}>
          <option value="">Alege grupa</option>
          {branch.groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Subcategorie (optional)">
        <Select
          value={place?.leaf && group ? place.leaf.id : ''}
          onChange={(event) => onChange(event.target.value === '' ? group?.id ?? '' : Number(event.target.value))}
          disabled={!group}
        >
          <option value="">{group ? `Tot din ${group.name}` : 'Alege intai grupa'}</option>
          {group?.children.map((leaf) => (
            <option key={leaf.id} value={leaf.id}>
              {leaf.name}
            </option>
          ))}
        </Select>
      </Field>
      <p className="-mt-3 text-xs text-slate-600 sm:col-span-2">Daca nu alegi, incadram anuntul dupa cuvintele din nume.</p>
    </div>
  )
}
