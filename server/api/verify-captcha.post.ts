// server/api/verify-captcha.post.ts
import { getApiConfig } from '../utils/config'

// A transient Google outage should not lock volunteers out. Fail open.
const FAIL_OPEN_ON_OUTAGE = true

// A missing/blank secret key is OUR deploy mistake. Failing CLOSED here means
// a forgotten env var locks out every user; failing OPEN keeps logins working
// but silently disables bot protection until noticed. We fail open + log loudly.
const FAIL_OPEN_ON_MISCONFIG = true

const SITEVERIFY_TIMEOUT_MS = 5000

export default defineEventHandler(async (event) => {
  let token: string | undefined

  try {
    const body = await readBody(event)
    token = body?.token
  } catch {
    return { success: false, error: 'Invalid request body' }
  }

  if (!token) {
    return { success: false, error: 'No CAPTCHA token provided' }
  }

  const config = getApiConfig()
  const secretKey = config.RECAPTCHA_SECRET_KEY

  // ---- Misconfiguration branch ----
  if (!secretKey) {
    console.error('[verify-captcha] MISCONFIG: RECAPTCHA_SECRET_KEY is not set')
    return {
      success: FAIL_OPEN_ON_MISCONFIG,
      degraded: true,
      reason: 'misconfig',
      error: 'CAPTCHA not configured',
    }
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), SITEVERIFY_TIMEOUT_MS)

  try {
    const response = await fetch(
      'https://www.google.com/recaptcha/api/siteverify',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ secret: secretKey, response: token }),
        signal: controller.signal,
      }
    )

    // ---- Outage branch (bad HTTP status) ----
    if (!response.ok) {
      console.error('[verify-captcha] OUTAGE: siteverify HTTP', response.status)
      return {
        success: FAIL_OPEN_ON_OUTAGE,
        degraded: true,
        reason: 'outage',
        error: `siteverify returned ${response.status}`,
      }
    }

    const data = await response.json()

    // ---- Verdict branches (always trust Google's answer) ----
    if (data.success === true) {
      return { success: true, score: data.score, action: data.action }
    }

    // Google explicitly rejected the token — real bot/expired/duplicate.
    console.warn('[verify-captcha] REJECTED:', data['error-codes'])
    return {
      success: false,
      reason: 'rejected',
      error: 'CAPTCHA verification failed',
      codes: data['error-codes'],
    }
  } catch (err: any) {
    // ---- Outage branch (timeout / network) ----
    const isTimeout = err?.name === 'AbortError'
    console.error(
      `[verify-captcha] OUTAGE: ${isTimeout ? 'timeout' : 'network error'}:`,
      err?.message
    )
    return {
      success: FAIL_OPEN_ON_OUTAGE,
      degraded: true,
      reason: 'outage',
      error: isTimeout ? 'CAPTCHA verification timed out' : 'CAPTCHA service unreachable',
    }
  } finally {
    clearTimeout(timer)
  }
})