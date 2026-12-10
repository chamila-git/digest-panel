// Owner sign-in: one scrypt password hash and an HMAC-signed session cookie.
import { createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const derive = promisify(scrypt)
const scryptOptions = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }
const keyLength = 32
const sessionSeconds = 30 * 24 * 60 * 60
const cookieName = 'digest_session'
const hashPattern = /^scrypt\$([a-zA-Z0-9_-]{22})\$([a-zA-Z0-9_-]{43})$/

export async function hashPassword(password) {
  if (typeof password !== 'string' || password.length < 12 || Buffer.byteLength(password) > 256) {
    throw new Error('Use a password of at least 12 characters and no more than 256 bytes.')
  }
  const salt = randomBytes(16)
  const hash = await derive(password, salt, keyLength, scryptOptions)
  return `scrypt$${salt.toString('base64url')}$${hash.toString('base64url')}`
}

// Returns null when no password is configured: the app is then open, which the
// server only allows on a loopback address.
export function ownerAuth({ passwordHash, sessionSecret, secure, cookiePath = '/' }) {
  if (!passwordHash) return null
  const parsed = hashPattern.exec(passwordHash)
  if (!parsed) throw new Error('DIGEST_OWNER_PASSWORD_HASH is not a hash from `digest admin hash-password`.')
  if (!/^[a-fA-F0-9]{64}$/.test(sessionSecret ?? '')) {
    throw new Error('DIGEST_SESSION_SECRET must be 64 hexadecimal characters. Generate one with `openssl rand -hex 32`.')
  }
  const salt = Buffer.from(parsed[1], 'base64url')
  const expected = Buffer.from(parsed[2], 'base64url')
  const secret = Buffer.from(sessionSecret, 'hex')
  // Binding the signature to the password hash signs everyone out when the password changes.
  const sign = (value) => createHmac('sha256', secret).update(passwordHash + ':' + value).digest()
  const attrs = `Path=${cookiePath}; HttpOnly; SameSite=Strict` + (secure ? '; Secure' : '')
  const nowSeconds = () => Math.floor(Date.now() / 1000)
  let windowStart = 0
  let attempts = 0
  let inFlight = 0

  return {
    async signIn(password) {
      const time = nowSeconds()
      if (time - windowStart >= 60) { windowStart = time; attempts = 0 }
      if (attempts >= 10 || inFlight >= 2) return { retryAfter: attempts >= 10 ? 60 - (time - windowStart) : 1 }
      attempts += 1
      if (typeof password !== 'string' || password.length === 0 || Buffer.byteLength(password) > 256) return null
      inFlight += 1
      let candidate
      try { candidate = await derive(password, salt, keyLength, scryptOptions) } finally { inFlight -= 1 }
      if (!timingSafeEqual(candidate, expected)) return null
      const payload = Buffer.from(JSON.stringify([time + sessionSeconds, randomBytes(12).toString('base64url')])).toString('base64url')
      const token = `${payload}.${sign(payload).toString('base64url')}`
      return { cookie: `${cookieName}=${token}; Max-Age=${sessionSeconds}; ${attrs}` }
    },
    check(cookieHeader) {
      const raw = (cookieHeader ?? '').split(';').map((p) => p.trim()).find((p) => p.startsWith(cookieName + '='))
      if (!raw) return false
      const match = /^([a-zA-Z0-9_-]{8,200})\.([a-zA-Z0-9_-]{43})$/.exec(raw.slice(cookieName.length + 1))
      if (!match) return false
      try {
        const [expires] = JSON.parse(Buffer.from(match[1], 'base64url').toString())
        if (!Number.isInteger(expires) || expires <= nowSeconds()) return false
        return timingSafeEqual(sign(match[1]), Buffer.from(match[2], 'base64url'))
      } catch {
        return false
      }
    },
    clearCookie: `${cookieName}=; Max-Age=0; ${attrs}`
  }
}
