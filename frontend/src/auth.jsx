import { useCallback, createContext, useContext, useEffect, useState } from 'react'
import { api, clearToken, getToken, setToken } from './api.js'
import { setEventTicket } from './events.jsx'
import { disablePushOnLogout } from './pwa.js'
import { useLanguage } from './i18n.jsx'

const AuthContext = createContext(null)

// Asks the browser to save the username and password after a successful login (Chrome and Edge show their "Save
// password?" bubble; the others rely on the form's autocomplete attributes). Never throws.
function rememberLogin(id, password) {
  try {
    if (!window.PasswordCredential || !navigator.credentials?.store || !id || !password) return
    navigator.credentials.store(new window.PasswordCredential({ id, password })).catch(() => {})
  } catch {
    // not available here
  }
}

// Tine minte utilizatorul logat si ofera login / register / logout oriunde in aplicatie
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(Boolean(getToken()))
  const { lang, setLang } = useLanguage()

  // The account remembers its language: after login the interface switches to it, and a change from the RO/EN
  // button while logged in is saved to the account (PUT /users/me/preferences)
  const accountLanguage = user?.language
  useEffect(() => {
    if (accountLanguage) setLang(accountLanguage)
  }, [accountLanguage, setLang])
  useEffect(() => {
    if (!user || !user.language || user.language === lang) return
    api('/users/me/preferences', { method: 'PUT', body: { country: user.country, language: lang } })
      .then(setUser)
      .catch(() => {})
  }, [lang]) // eslint-disable-line react-hooks/exhaustive-deps

  // "Limba si tara mea" in the account settings
  async function savePreferences(country, language) {
    const updated = await api('/users/me/preferences', { method: 'PUT', body: { country, language } })
    setLang(language)
    setUser(updated)
    return updated
  }

  // The live stream carries the user's own notification and message pings only with their ticket; it is reopened only
  // when the user changes (a new copy of the same user, e.g. after saving the preferences, keeps the stream)
  const username = user?.username
  useEffect(() => {
    setEventTicket(user?.eventTicket ?? null)
  }, [username]) // eslint-disable-line react-hooks/exhaustive-deps

  // La pornire: daca avem un token salvat, verificam daca mai e valid
  useEffect(() => {
    if (!getToken()) return
    api('/users/me')
      .then(setUser)
      // a database outage (503) or no network says nothing about the token: kept for when the server answers again
      .catch((error) => {
        if (error.status && error.status !== 503) clearToken()
      })
      .finally(() => setLoading(false))
  }, [])

  // Cand backend-ul raspunde cu 401, deconectam utilizatorul
  useEffect(() => {
    const handleExpired = () => {
      clearToken()
      setUser(null)
    }
    window.addEventListener('auth:expired', handleExpired)
    return () => window.removeEventListener('auth:expired', handleExpired)
  }, [])

  // Returns { twoFactorTicket } when the account has 2FA (then call loginTwoFactor with the code) and
  // { confirmEmail } when the address is not confirmed yet (then call confirmEmail with the code from the email)
  async function login(username, password) {
    const result = await api('/auth/login', {
      method: 'POST',
      body: { username, password },
      auth: false,
    })
    if (result.emailVerificationRequired) return { confirmEmail: result.email }
    rememberLogin(username, password)
    if (result.twoFactorRequired) return { twoFactorTicket: result.twoFactorTicket }
    setToken(result.token)
    setUser(await api('/users/me'))
    return {}
  }

  // The 6-digit code from the confirmation email: confirms the address and logs in. With saved = { username, password }
  // (just typed in the register or login form) the browser is asked to remember them.
  async function confirmEmail(email, code, saved) {
    const result = await api('/auth/verify-email/code', { method: 'POST', body: { email, code }, auth: false })
    if (saved) rememberLogin(saved.username, saved.password)
    if (result.twoFactorRequired) return { twoFactorTicket: result.twoFactorTicket }
    setToken(result.token)
    setUser(await api('/users/me'))
    return {}
  }

  // Login with the 6-digit code sent to the account's email; returns { twoFactorTicket } when the account has 2FA too
  async function loginWithEmailCode(email, code) {
    const result = await api('/auth/email-code/verify', { method: 'POST', body: { email, code }, auth: false })
    if (result.twoFactorRequired) return { twoFactorTicket: result.twoFactorTicket }
    setToken(result.token)
    setUser(await api('/users/me'))
    return {}
  }

  async function loginTwoFactor(ticket, code) {
    const { token } = await api('/auth/login/2fa', { method: 'POST', body: { ticket, code }, auth: false })
    setToken(token)
    setUser(await api('/users/me'))
  }

  // Returns the server answer; when the email must be confirmed first, nobody is logged in yet
  // extra = { country, language } chosen in the registration form
  async function register(username, email, password, extra = {}) {
    const result = await api('/auth/register', {
      method: 'POST',
      body: { username, email, password, ...extra },
      auth: false,
    })
    if (!result?.verificationRequired) await login(username, password)
    return result
  }

  // Returns { twoFactorTicket } when the account has 2FA, like login()
  const loginWithGoogle = useCallback(async (credential) => {
    const result = await api('/auth/google', { method: 'POST', body: { credential }, auth: false })
    if (result.twoFactorRequired) return { twoFactorTicket: result.twoFactorTicket }
    setToken(result.token)
    setUser(await api('/users/me'))
    return {}
  }, [])

  // Passkey: the device signs, the server answers with a token (no password, no 2FA code)
  const loginWithPasskey = useCallback(async () => {
    const { signInWithPasskey } = await import('./passkeys.js')
    setToken(await signInWithPasskey())
    setUser(await api('/users/me'))
  }, [])

  function logout() {
    disablePushOnLogout(getToken())
    clearToken()
    setUser(null)
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, loginTwoFactor, loginWithEmailCode, confirmEmail, register, logout, loginWithGoogle, loginWithPasskey, savePreferences }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}
