import { startTransition, useEffect, useState } from 'react'
import { api } from './api.js'

// Lista categoriilor vine de la server (GET /api/categories) si se incarca o singura data
let cache = null

function loadCategories() {
  if (!cache) {
    cache = api('/categories', { auth: false }).catch((err) => {
      cache = null // la eroare reincercam data viitoare
      throw err
    })
  }
  return cache
}

// [{ code, label, icon }]
export function useCategories() {
  const [categories, setCategories] = useState([])
  useEffect(() => {
    let active = true
    loadCategories()
      .then((list) => active && startTransition(() => setCategories(list)))
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])
  return categories
}

// "TELEFOANE_GADGETURI" -> { code, label, icon } (sau un rezultat de rezerva cat timp lista nu s-a incarcat)
export function findCategory(categories, code) {
  return categories.find((c) => c.code === code) ?? { code, label: code === 'DIVERSE' ? 'Diverse' : code, icon: '📦' }
}

// The category tree from GET /api/categories/tree, loaded once per tab:
// [{ code, label, groups: [{ id, slug, name, children: [{ id, slug, name }] }] }]
let treeCache = null

function loadTree() {
  if (!treeCache) {
    treeCache = api('/categories/tree', { auth: false }).catch((err) => {
      treeCache = null
      throw err
    })
  }
  return treeCache
}

export function useCategoryTree() {
  const [tree, setTree] = useState([])
  useEffect(() => {
    let active = true
    loadTree()
      .then((list) => active && startTransition(() => setTree(list)))
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])
  return tree
}

// Where a subcategory sits: { category, group, leaf } (leaf is null for a group); null when unknown.
// `key` is an id (number) or a slug (string).
export function locateSubcategory(tree, key) {
  if (key == null || key === '') return null
  const match = (node) => (typeof key === 'number' ? node.id === key : node.slug === key)
  for (const category of tree) {
    for (const group of category.groups) {
      if (match(group)) return { category, group, leaf: null }
      const leaf = group.children.find(match)
      if (leaf) return { category, group, leaf }
    }
  }
  return null
}

// Listings in a group = its own + its subcategories' (the server counts by the subcategory a listing has)
export function groupCount(group, counts) {
  return (counts?.[group.id] ?? 0) + group.children.reduce((sum, leaf) => sum + (counts?.[leaf.id] ?? 0), 0)
}

// The characteristics of a group or subcategory (GET /api/categories/attributes), cached per slug:
// [{ key, label, kind: SELECT|NUMBER|TEXT, unit, min, max, options }]
const attributeCache = new Map()

export function useAttributes(slug) {
  const [state, setState] = useState({ slug: null, list: [] })
  useEffect(() => {
    if (!slug) return
    let active = true
    if (!attributeCache.has(slug)) {
      attributeCache.set(
        slug,
        api(`/categories/attributes?sub=${encodeURIComponent(slug)}`, { auth: false }).catch((err) => {
          attributeCache.delete(slug)
          throw err
        }),
      )
    }
    attributeCache
      .get(slug)
      .then((list) => active && startTransition(() => setState({ slug, list })))
      .catch(() => {})
    return () => {
      active = false
    }
  }, [slug])
  return slug && state.slug === slug ? state.list : []
}

// "2018" + "km" -> "2018 km"; list values as they are
export function attributeText(definition, value) {
  return definition?.unit ? `${value} ${definition.unit}` : value
}
