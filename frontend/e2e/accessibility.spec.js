import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

// Accessibility (European Accessibility Act, WCAG 2.2 AA): axe-core checks the public pages in light and dark mode.
// Any violation fails the build, so a new component with poor contrast or a missing label is caught right away.
const PAGES = ['/', '/login', '/register', '/piata', '/live', '/clasament', '/despre', '/accesibilitate', '/transparenta', '/status', '/aplicatie', '/campanii', '/intrebari', '/cauta', '/termeni']

for (const theme of ['light', 'dark']) {
  test(`pagini accesibile (WCAG 2.2 AA) - mod ${theme === 'light' ? 'luminos' : 'intunecat'}`, async ({ page, request }) => {
    test.setTimeout(120_000)
    const search = await (await request.get('/api/items/search?size=1')).json()
    const pages = search.items?.length ? [...PAGES, `/items/${search.items[0].id}`] : PAGES
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.addInitScript((value) => localStorage.setItem('theme', value), theme)
    for (const path of pages) {
      await page.goto(path)
      // Not "networkidle": the live event stream (SSE) stays open forever. Wait for the data, then for animations.
      await page.waitForLoadState('load')
      await page.waitForTimeout(2000)
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
      const report = violations.map((v) => `${path} ${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`)
      expect(report, report.join('\n')).toEqual([])
    }
  })
}

test('linkul "Sari la continut" e primul la tastatura', async ({ page }) => {
  await page.goto('/')
  await page.keyboard.press('Tab')
  const skip = page.getByRole('link', { name: 'Sari la continut' })
  await expect(skip).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('#continut')).toBeFocused()
})
