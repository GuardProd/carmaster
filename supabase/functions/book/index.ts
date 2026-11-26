import webPush from 'npm:web-push@3.6.7'

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const maxBody = 8192
const secretKeys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}')
const config = {
  origins: (Deno.env.get('MOTORBOX_ORIGINS') || '').split(',').map((origin) => origin.trim()),
  turnstile: Deno.env.get('TURNSTILE_SECRET') || '',
  pushPublicKey: Deno.env.get('WEB_PUSH_PUBLIC_KEY') || '',
  pushPrivateKey: Deno.env.get('WEB_PUSH_PRIVATE_KEY') || '',
  pushSubject: Deno.env.get('WEB_PUSH_SUBJECT') || '',
  url: Deno.env.get('SUPABASE_URL') || '',
  key: secretKeys.default || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '',
}

function string(value: unknown, max: number) {
  return typeof value === 'string' && value.length <= max ? value.trim() : null
}

function validDay(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
}

const pushHost = /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)$/

type PushDevice = { endpoint: string; p256dh: string; auth: string }

async function notifyManagers(shop: string, id: string, day: string, time: string, origin: string, databaseHeaders: Headers) {
  const database = config.url + '/rest/v1/'
  const devicesPath = database + 'shop_push_subscriptions?shop_id=eq.' + shop
  try {
    const devices = await fetch(devicesPath + '&select=endpoint,p256dh,auth&limit=50', {
      headers: databaseHeaders, signal: AbortSignal.timeout(4_000),
    })
    if (!devices.ok) throw new Error('push_subscriptions_unavailable')
    const unique = new Map<string, PushDevice>()
    for (const device of await devices.json() as PushDevice[]) unique.set(device.endpoint, device)
    if (!unique.size) return

    const results = await Promise.allSettled([...unique.values()].map(async (device) => {
      const endpoint = new URL(device.endpoint)
      if (endpoint.protocol !== 'https:' || endpoint.port || endpoint.username || endpoint.password || !pushHost.test(endpoint.hostname)) {
        return false
      }
      const message = webPush.generateRequestDetails({
        endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth },
      }, JSON.stringify({ id, day, time }), {
        TTL: 1800, urgency: 'high', vapidDetails: {
          publicKey: config.pushPublicKey, privateKey: config.pushPrivateKey, subject: config.pushSubject || origin,
        },
      })
      const delivered = await fetch(device.endpoint, {
        method: 'POST', headers: message.headers, body: Uint8Array.from(message.body),
        redirect: 'error', signal: AbortSignal.timeout(5_000),
      })
      if (delivered.status === 404 || delivered.status === 410) {
        const query = '&endpoint=' + encodeURIComponent('eq.' + device.endpoint)
        const removed = await fetch(devicesPath + query, { method: 'DELETE', headers: databaseHeaders, signal: AbortSignal.timeout(4_000) })
        if (!removed.ok) console.warn('push_expired_cleanup_failed', id, removed.status)
      }
      return delivered.ok
    }))
    const sent = results.some((result) => result.status === 'fulfilled' && result.value)
    if (!sent) console.warn('push_notification_failed', id)
    const updated = await fetch(database + 'shop_bookings?id=eq.' + id, {
      method: 'PATCH', headers: databaseHeaders, signal: AbortSignal.timeout(4_000),
      body: JSON.stringify({ delivery_status: sent ? 'sent' : 'failed' }),
    })
    if (!updated.ok) console.warn('push_status_write_failed', id, updated.status)
  } catch {
    console.warn('push_notification_unavailable', id)
  }
}

Deno.serve(async (request) => {
  const origin = request.headers.get('Origin')
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Vary': 'Origin',
  })
  const reply = (status: number, data: object) => new Response(JSON.stringify(data), { status, headers })
  if (!origin || !config.origins.includes(origin)) return reply(403, { code: 'origin_denied' })
  headers.set('Access-Control-Allow-Origin', origin)
  headers.set('Access-Control-Allow-Headers', 'authorization, apikey, content-type, x-client-info')
  headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS')
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (request.method !== 'POST') return reply(405, { code: 'method_not_allowed' })
  if (!config.turnstile || !config.url || !config.key) return reply(503, { code: 'setup_required' })

  let input
  try {
    if (!request.body || Number(request.headers.get('content-length')) > maxBody) return reply(413, { code: 'payload_too_large' })
    const reader = request.body.getReader()
    const decoder = new TextDecoder()
    let text = ''
    let size = 0
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > maxBody) {
        await reader.cancel()
        return reply(413, { code: 'payload_too_large' })
      }
      text += decoder.decode(value, { stream: true })
    }
    input = JSON.parse(text + decoder.decode())
  } catch {
    return reply(400, { code: 'invalid_form' })
  }
  if (!input || typeof input !== 'object' || input.website !== '') return reply(400, { code: 'invalid_form' })
  const shop = string(input.shopId, 36)
  const service = string(input.serviceId, 36)
  const day = string(input.day, 10)
  const time = string(input.time, 5)
  const name = string(input.name, 80)
  const phone = string(input.phone, 20)
  const car = string(input.car, 80)
  const note = string(input.note, 500)
  const page = string(input.page, 300)
  const proof = string(input.proof, 2048)
  const utm: Record<string, string> = {}
  for (const key of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term']) {
    const value = string(input.utm?.[key], 150)
    if (value) utm[key] = value
  }
  if (!shop || !uuid.test(shop) || !service || !uuid.test(service) || !day || !validDay(day)
    || !time || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) || !name || name.length < 2
    || !phone || !/^\+[0-9]{8,15}$/.test(phone) || car === null || note === null || !page?.startsWith('/')
    || input.consent !== true || !proof) {
    return reply(400, { code: 'invalid_form' })
  }
  try {
    const verified = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: new URLSearchParams({ secret: config.turnstile, response: proof }),
      signal: AbortSignal.timeout(8_000),
    })
    if (!verified.ok) return reply(503, { code: 'verification_unavailable' })
    const result = await verified.json()
    const testing = config.turnstile === '1x0000000000000000000000000000000AA'
    if (!result.success || (!testing && (result.action !== 'booking' || result.hostname !== new URL(origin).hostname))) {
      return reply(400, { code: 'verification_failed' })
    }
    const databaseHeaders = new Headers({ apikey: config.key, 'Content-Type': 'application/json' })
    if (!config.key.startsWith('sb_secret_')) databaseHeaders.set('Authorization', 'Bearer ' + config.key)
    const booked = await fetch(config.url + '/rest/v1/rpc/motorbox_create_booking', {
      method: 'POST',
      headers: databaseHeaders,
      body: JSON.stringify({
        p_shop: shop, p_service: service, p_day: day, p_time: time, p_name: name, p_phone: phone,
        p_car: car, p_note: note, p_consent: true, p_page: page, p_utm: utm, p_test: testing,
      }),
      signal: AbortSignal.timeout(8_000),
    })
    const row = await booked.json()
    if (booked.ok) {
      if (config.pushPublicKey && config.pushPrivateKey) {
        EdgeRuntime.waitUntil(notifyManagers(shop, row, day, time, origin, databaseHeaders))
      }
      return reply(201, { id: row })
    }
    if (row.code === '23P01' || row.message === 'slot_unavailable') return reply(409, { code: 'slot_unavailable' })
    if (row.message === 'invalid_contact') return reply(400, { code: 'invalid_form' })
    return reply(503, { code: 'booking_unavailable' })
  } catch {
    return reply(503, { code: 'booking_unavailable' })
  }
})
