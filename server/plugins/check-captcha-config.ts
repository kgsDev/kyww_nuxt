// server/plugins/check-captcha-config.ts
import { getApiConfig } from '../utils/config'

export default defineNitroPlugin(() => {
  let secretKey: string | undefined

  try {
    secretKey = getApiConfig().RECAPTCHA_SECRET_KEY
  } catch (err: any) {
    console.error(
      '[startup] MISCONFIG: could not load API config for CAPTCHA check:',
      err?.message
    )
    return
  }

  if (!secretKey || !secretKey.trim()) {
    console.error(
      '\n' +
      '========================================================\n' +
      '  [startup] MISCONFIG: RECAPTCHA_SECRET_KEY is not set\n' +
      '  Login CAPTCHA verification will run DEGRADED\n' +
      '  (failing open — no bot protection until this is fixed).\n' +
      '  Set RECAPTCHA_SECRET_KEY in the environment and redeploy.\n' +
      '========================================================\n'
    )
  } else {
    console.log('[startup] CAPTCHA config OK — RECAPTCHA_SECRET_KEY present')
  }
})