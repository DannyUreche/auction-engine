import { api } from './api.js'

// Passkeys in the browser (WebAuthn): turn the server's JSON options into the binary form navigator.credentials
// expects, and the device's answer back into JSON (base64url) for the server (PasskeyService).

export const passkeysSupported = () => typeof window !== 'undefined' && Boolean(window.PublicKeyCredential && navigator.credentials)

export function toBuffer(base64url) {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(base64url.length / 4) * 4, '=')
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)).buffer
}

export function toBase64Url(buffer) {
  let text = ''
  for (const byte of new Uint8Array(buffer)) text += String.fromCharCode(byte)
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

// The user closed the dialog or the device refused: a friendly message instead of the browser's
function friendly(err) {
  if (err?.name === 'NotAllowedError') return new Error('Operatia a fost anulata sau a expirat.')
  if (err?.name === 'InvalidStateError') return new Error('Dispozitivul acesta are deja un passkey pentru contul tau.')
  return err
}

// Account settings: create a passkey on this device and save its public key
export async function registerPasskey(name) {
  const { challengeId, publicKey } = await api('/users/me/passkeys/options', { method: 'POST' })
  let credential
  try {
    credential = await navigator.credentials.create({
      publicKey: {
        ...publicKey,
        challenge: toBuffer(publicKey.challenge),
        user: { ...publicKey.user, id: toBuffer(publicKey.user.id) },
        excludeCredentials: publicKey.excludeCredentials.map((c) => ({ ...c, id: toBuffer(c.id) })),
      },
    })
  } catch (err) {
    throw friendly(err)
  }
  return api('/users/me/passkeys', {
    method: 'POST',
    body: {
      challengeId,
      name,
      credential: {
        id: credential.id,
        type: credential.type,
        response: {
          clientDataJSON: toBase64Url(credential.response.clientDataJSON),
          attestationObject: toBase64Url(credential.response.attestationObject),
        },
      },
    },
  })
}

// Login page: the device offers its passkeys for this site, the signed answer gets a token back
export async function signInWithPasskey() {
  const { challengeId, publicKey } = await api('/auth/passkey/options', { method: 'POST', auth: false })
  let credential
  try {
    credential = await navigator.credentials.get({ publicKey: { ...publicKey, challenge: toBuffer(publicKey.challenge) } })
  } catch (err) {
    throw friendly(err)
  }
  const { response } = credential
  const result = await api('/auth/passkey', {
    method: 'POST',
    auth: false,
    body: {
      challengeId,
      credential: {
        id: credential.id,
        type: credential.type,
        response: {
          clientDataJSON: toBase64Url(response.clientDataJSON),
          authenticatorData: toBase64Url(response.authenticatorData),
          signature: toBase64Url(response.signature),
          userHandle: response.userHandle ? toBase64Url(response.userHandle) : null,
        },
      },
    },
  })
  return result.token
}
