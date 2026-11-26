import { adminRequest, shopId } from '../src/supabase.js?v=9'
import { supabaseConfig } from '../src/supabase-config.js'

const collection = '/rest/v1/shop_push_subscriptions'
const pathFor = (endpoint) => collection + '?' + new URLSearchParams({
  shop_id: 'eq.' + shopId, endpoint: 'eq.' + endpoint,
})
const keyBytes = (key) => Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/') + '='), (byte) => byte.charCodeAt(0))

export function bindPushControls(container) {
  const button = container.querySelector('button')
  const status = container.querySelector('[role=status]')
  const publicKey = supabaseConfig.pushPublicKey
  const supported = window.isSecureContext && 'PushManager' in window && 'Notification' in window && 'serviceWorker' in navigator
  const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true
  const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  let registered = false
  let registration
  let subscription
  container.hidden = false
  button.disabled = true
  const showState = () => {
    button.textContent = registered ? 'Отключить уведомления' : 'Включить уведомления'
    status.textContent = registered ? 'Уведомления включены на этом устройстве.' : ''
  }

  showState()
  if (!publicKey) {
    status.textContent = 'Сервис уведомлений ещё подключается.'
    return
  }
  if (appleMobile && !installed) {
    status.textContent = 'Добавьте Car Master на главный экран, затем откройте кабинет из приложения.'
    return
  }
  if (!supported) {
    status.textContent = 'На этом устройстве push-уведомления недоступны.'
    return
  }

  async function initialize() {
    if (Notification.permission === 'denied') {
      status.textContent = 'Разрешите уведомления для Car Master в настройках устройства.'
      return
    }
    registration = await navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready)
    subscription = await registration.pushManager.getSubscription()
    if (subscription) {
      const rows = await adminRequest(pathFor(subscription.endpoint) + '&select=endpoint')
      registered = rows.length > 0
    }
    showState()
    button.disabled = false
  }

  button.onclick = async () => {
    button.disabled = true
    try {
      if (registered) {
        if (subscription) {
          await adminRequest(pathFor(subscription.endpoint), { method: 'DELETE' })
          if (await subscription.unsubscribe().catch(() => false)) subscription = null
        }
        registered = false
      } else {
        subscription ??= await registration.pushManager.subscribe({
          userVisibleOnly: true, applicationServerKey: keyBytes(publicKey),
        })
        const { endpoint, keys } = subscription.toJSON()
        await adminRequest(collection, {
          method: 'POST', prefer: 'resolution=ignore-duplicates,return=minimal',
          body: { shop_id: shopId, endpoint, p256dh: keys.p256dh, auth: keys.auth },
        })
        registered = true
      }
      showState()
    } catch {
      status.textContent = Notification.permission === 'denied'
        ? 'Разрешите уведомления для Car Master в настройках устройства.'
        : 'Не удалось изменить настройку. Попробуйте ещё раз.'
    } finally {
      button.disabled = false
    }
  }
  initialize().catch(() => {
    status.textContent = 'Не удалось загрузить настройки уведомлений. Обновите страницу.'
  })
}
