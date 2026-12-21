import { expect, test } from '@playwright/test'

// Un utilizator nou pentru fiecare rulare (numele trebuie sa fie unic)
const username = `e2e_${Date.now().toString(36)}`

test('pagina principala se incarca cu vitrina 3D si cifrele live', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: /Liciteaza in timp real/ })).toBeVisible()
  await expect(page.locator('[data-card]').first()).toBeAttached()
  await expect(page.getByText('Licitatii active', { exact: true }).first()).toBeVisible()
})

test('inregistrare, punere la vanzare si cautare', async ({ page }) => {
  await page.goto('/register')
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Email').fill(`${username}@test.ro`)
  await page.getByLabel('Parola').fill('parola123')
  await page.getByRole('button', { name: /Creeaza cont/ }).click()

  // Dupa inregistrare utilizatorul e logat (numele apare in bara de sus)
  await expect(page.getByRole('button', { name: new RegExp(username) })).toBeVisible()
  // The avatar opens the account menu (hover with a mouse), with "Iesire" as the last entry
  await page.getByRole('button', { name: new RegExp(username) }).hover()
  await expect(page.getByRole('menuitem', { name: 'Setari cont' })).toBeVisible()
  await expect(page.getByRole('menu').getByRole('menuitem').last()).toHaveText(/Iesire/)
  await page.keyboard.press('Escape')

  await page.goto('/sell')
  await page.getByPlaceholder('ex: Ceas de buzunar vechi').fill(`Obiect E2E ${username}`)
  await page.getByRole('radio', { name: /Telefoane si gadgeturi/ }).click()
  await page.getByPlaceholder('100').fill('150')
  await page.getByRole('button', { name: 'Porneste licitatia' }).click()

  await expect(page).toHaveURL(/\/items\/\d+/)
  await expect(page.getByRole('heading', { name: `Obiect E2E ${username}` })).toBeVisible()
  await expect(page.getByText('Obiectul tau', { exact: true })).toBeVisible()

  // Obiectul apare pe pagina principala si poate fi gasit cu cautarea
  await page.goto('/')
  await page.getByPlaceholder('Cauta un obiect...').fill(username)
  await expect(page.getByRole('heading', { name: `Obiect E2E ${username}` })).toBeVisible()
})

// With reduced motion the scroll-reveal observer is off; its clean-up used to throw on every page change and the
// app fell onto the "Reincarca pagina" screen (2026-12-12)
test('navigarea intre pagini merge si cu animatii reduse', async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1366, height: 900 } })
  const page = await context.newPage()
  await page.goto('/cauta')
  for (const name of ['Live', 'Clasament', 'Cauta']) {
    await page.getByRole('link', { name, exact: true }).first().click()
    await expect(page.getByText('Reincarca pagina')).toHaveCount(0)
  }
  await expect(page).toHaveURL(/\/cauta/)
  await context.close()
})

test('tema aleasa se pastreaza dupa reincarcare', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    localStorage.setItem('theme', 'light')
    localStorage.removeItem('palette')
  })
  await page.reload()
  const html = page.locator('html')
  // without a saved palette the site starts yellow-and-black (owner 2026-12-21)
  await expect(html).toHaveClass(/galben/)
  await page.getByRole('button', { name: /^Tema:/ }).first().click()
  const panel = page.getByRole('dialog', { name: 'Tema' })
  await panel.getByRole('button', { name: 'Mov noapte' }).click()
  await expect(html).toHaveClass(/\bdark\b/)
  await page.reload()
  await expect(html).toHaveClass(/\bdark\b/)
  await expect(html).not.toHaveClass(/galben/)

  await page.getByRole('button', { name: /^Tema:/ }).first().click()
  await panel.getByRole('button', { name: 'Galben zi' }).click()
  await expect(html).toHaveClass(/galben/)
  await expect(html).not.toHaveClass(/\bdark\b/)
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
  await page.reload()
  await expect(html).toHaveClass(/galben/)
  await expect(html).not.toHaveClass(/\bdark\b/)
})

test('am uitat parola raspunde la fel pentru orice email', async ({ page }) => {
  await page.goto('/login')
  await page.getByRole('link', { name: 'Ai uitat parola?' }).click()
  await page.getByLabel('Emailul contului').fill('nimeni@exemplu.ro')
  await page.getByRole('button', { name: 'Trimite link-ul' }).click()
  await expect(page.getByText(/Daca exista un cont cu acest email/)).toBeVisible()
})
