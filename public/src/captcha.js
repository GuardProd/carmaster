import { supabaseConfig } from './supabase-config.js'

let loading

function library() {
  if (loading) return loading
  if (typeof window.turnstile?.render === 'function') return Promise.resolve(window.turnstile)
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    script.async = true
    const timeout = setTimeout(fail, 12_000)
    let settled = false
    function fail() {
      if (settled) return
      settled = true
      clearTimeout(timeout)
      script.remove()
      reject(new Error('Turnstile unavailable'))
    }
    script.onload = () => {
      if (settled) return
      const api = window.turnstile
      if (typeof api?.render !== 'function') {
        fail()
        return
      }
      settled = true
      clearTimeout(timeout)
      resolve(api)
    }
    script.onerror = fail
    document.head.append(script)
  }).catch((error) => {
    loading = undefined
    throw error
  })
  return loading
}

export async function mountCaptcha(container, success, failure) {
  try {
    const turnstile = await library()
    if (!container.isConnected) return
    return turnstile.render(container, {
      sitekey: supabaseConfig.turnstileSiteKey,
      action: 'booking',
      language: 'ru',
      theme: 'dark',
      size: 'flexible',
      callback: success,
      'expired-callback': () => failure(),
      'error-callback': (code) => {
        failure(code)
        return true
      },
    })
  } catch {
    if (container.isConnected) failure()
  }
}

export function removeCaptcha(id) {
  if (id) window.turnstile?.remove(id)
}
