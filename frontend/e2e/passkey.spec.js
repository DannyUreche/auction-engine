import { expect, test } from '@playwright/test'

// Passkeys with Chrome's virtual authenticator (a software "fingerprint"): add one in the account settings,
// log out, log back in without a password
test('passkey: adaugare din cont si intrare fara parola', async ({ page, request }) => {
  const username = `e2e_p${Date.now().toString(36)}`
  await request.post('/api/auth/register', { data: { username, email: `${username}@test.ro`, password: 'parola123' } })
  const { token } = await (await request.post('/api/auth/login', { data: { username, password: 'parola123' } })).json()

  const cdp = await page.context().newCDPSession(page)
  await cdp.send('WebAuthn.enable')
  await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true },
  })

  await page.goto('/')
  await page.evaluate((value) => localStorage.setItem('auction_token', value), token)
  await page.goto('/account?tab=settings')
  await page.getByPlaceholder(/^Nume \(ex:/).fill('Laptop de test')
  await page.getByRole('button', { name: 'Adauga passkey' }).click()
  await expect(page.getByText('Laptop de test')).toBeVisible()

  await page.evaluate(() => localStorage.removeItem('auction_token'))
  await page.goto('/login')
  await page.getByRole('button', { name: 'Intra cu passkey' }).click()
  await expect(page.getByRole('button', { name: new RegExp(username) })).toBeVisible()
})
