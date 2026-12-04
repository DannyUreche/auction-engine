import { useEffect, useState } from 'react'
import { api } from './api.js'

// Seasonal discount campaigns (CampaignService): look per theme (neon = glow color on the dark margin calendar), and the running deals shared by every card on the page
export const THEMES = {
  BLACK_FRIDAY: { neon: '#fbbf24', icon: 'bolt', badge: 'stay-dark from-slate-900 to-slate-700 text-amber-300', hero: 'from-slate-950 via-slate-900 to-amber-900', glow: 'bg-amber-400/30' },
  CHRISTMAS: { neon: '#f43f5e', icon: 'gift', badge: 'from-rose-600 to-red-600 text-white', hero: 'from-red-900 via-rose-800 to-emerald-900', glow: 'bg-emerald-400/30' },
  EASTER: { neon: '#c084fc', icon: 'sparkles', badge: 'from-violet-500 to-fuchsia-500 text-white', hero: 'from-violet-900 via-fuchsia-800 to-amber-700', glow: 'bg-amber-300/30' },
  VALENTINE: { neon: '#f472b6', icon: 'heart', badge: 'from-rose-500 to-pink-500 text-white', hero: 'from-rose-900 via-pink-800 to-fuchsia-800', glow: 'bg-pink-400/30' },
  WOMEN_DAY: { neon: '#fb7185', icon: 'heart', badge: 'from-pink-500 to-rose-400 text-white', hero: 'from-pink-900 via-rose-800 to-red-800', glow: 'bg-rose-300/30' },
  CHILDREN_DAY: { neon: '#38bdf8', icon: 'ball', badge: 'from-sky-500 to-teal-500 text-white', hero: 'from-sky-900 via-teal-800 to-emerald-800', glow: 'bg-sky-300/30' },
  BACK_TO_SCHOOL: { neon: '#818cf8', icon: 'book', badge: 'from-indigo-500 to-sky-500 text-white', hero: 'from-indigo-950 via-indigo-800 to-sky-800', glow: 'bg-sky-400/30' },
  CUSTOM: { neon: '#e879f9', icon: 'tag', badge: 'from-indigo-600 to-violet-600 text-white', hero: 'from-indigo-950 via-violet-900 to-fuchsia-900', glow: 'bg-fuchsia-400/30' },
}
export const themeOf = (theme) => THEMES[theme] ?? THEMES.CUSTOM

// Banner texts end without a period (the owner's style for titles and banners); descriptions come from the server
export const bannerText = (text) => (text ?? '').trim().replace(/\.$/, '')

// Running deals by item id; one request per minute per tab, shared by all components
let cache = null
let loadedAt = 0
let pending = null
const listeners = new Set()

function loadDeals() {
  if (cache && Date.now() - loadedAt < 60_000) return Promise.resolve(cache)
  pending ??= api('/campaigns/deals', { auth: false })
    .then((deals) => {
      cache = new Map(deals.map((d) => [d.itemId, d]))
      loadedAt = Date.now()
      listeners.forEach((listener) => listener(cache))
      return cache
    })
    .catch(() => cache ?? new Map())
    .finally(() => {
      pending = null
    })
  return pending
}

// Forget the cache (after a seller enrolls or leaves) and tell every card
export function refreshDeals() {
  loadedAt = 0
  return loadDeals()
}

export function useDeals() {
  const [deals, setDeals] = useState(cache ?? new Map())
  useEffect(() => {
    listeners.add(setDeals)
    loadDeals().then(setDeals)
    return () => listeners.delete(setDeals)
  }, [])
  return deals
}

// One /campaigns request per minute and tab, shared by the banner, the deal calendar and the campaigns page
let campaignsRequest = null
let campaignsAt = 0
export function useCampaigns() {
  const [campaigns, setCampaigns] = useState(null)
  useEffect(() => {
    if (!campaignsRequest || Date.now() - campaignsAt > 60000) {
      campaignsAt = Date.now()
      campaignsRequest = api('/campaigns', { auth: false }).catch(() => [])
    }
    let alive = true
    campaignsRequest.then((list) => alive && setCampaigns(list))
    return () => {
      alive = false
    }
  }, [])
  return campaigns
}
