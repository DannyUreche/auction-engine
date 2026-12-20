import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

// Accessibility (European Accessibility Act, WCAG 2.2 AA): axe-core checks the public pages in light and dark mode,
// and the main ones in the yellow-and-black look by day and by night (src/theme.js).
// Any violation fails the build, so a new component with poor contrast or a missing label is caught right away.
const PAGES = ['/', '/login', '/register', '/live', '/clasament', '/despre', '/accesibilitate', '/transparenta', '/status', '/aplicatie', '/campanii', '/intrebari', '/cauta', '/termeni']
const MAIN_PAGES = ['/', '/login', '/cauta', '/clasament', '/live', 'first-item']
const LOOKS = [
  { name: 'luminos', theme: 'light', paths: [...PAGES, 'first-item'] },
  { name: 'intunecat', theme: 'dark', paths: [...PAGES, 'first-item'] },
  { name: 'galben zi', theme: 'light', palette: 'galben', paths: MAIN_PAGES },
  { name: 'galben noapte', theme: 'dark', palette: 'galben', paths: MAIN_PAGES },
]

// One test per page and theme (each with its own time limit; one long test ran out of time as pages were added)
for (const { name, theme, palette, paths } of LOOKS) {
  for (const path of paths) {
    test(`${path} accesibila (WCAG 2.2 AA) - mod ${name}`, async ({ page, request }) => {
      test.setTimeout(60_000)
      let url = path
      if (path === 'first-item') {
        const search = await (await request.get('/api/items/search?size=1')).json()
        test.skip(!search.items?.length, 'no items')
        url = `/items/${search.items[0].id}`
      }
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.addInitScript(([value, look]) => {
        localStorage.setItem('theme', value)
        if (look) localStorage.setItem('palette', look)
        else localStorage.removeItem('palette')
      }, [theme, palette])
      await page.goto(url)
      // Not "networkidle": the live event stream (SSE) stays open forever. Wait for the data, then for animations.
      await page.waitForLoadState('load')
      await page.waitForTimeout(2000)
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
      const report = violations.map((v) => `${url} ${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`)
      expect(report, report.join('\n')).toEqual([])
    })
  }
}

test('linkul "Sari la continut" e primul la tastatura', async ({ page }) => {
  await page.goto('/')
  const skip = page.getByRole('link', { name: 'Sari la continut' })
  // the first render is a transition (main.jsx) that can end a moment after the load event
  await expect(skip).toBeAttached()
  await page.keyboard.press('Tab')
  await expect(skip).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('#continut')).toBeFocused()
})
