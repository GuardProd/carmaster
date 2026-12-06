import { randomUUID } from 'node:crypto'

const usage = 'node scripts/check-site.mjs <origin> [--preview] [--canonical <origin>]'
const [input, ...args] = process.argv.slice(2)

function getOrigin(value) {
  const url = new URL(value)
  if (!['http:', 'https:'].includes(url.protocol) || url.pathname !== '/' ||
      url.search || url.hash || url.username || url.password) {
    throw new Error('Укажите адрес сайта без пути и параметров')
  }
  return url.origin
}

let origin
let canonicalOrigin
let preview = false
try {
  if (input === '--help' || input === '-h') {
    console.log(usage)
    process.exit(0)
  }
  origin = getOrigin(input)
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--preview') preview = true
    else if (args[i] === '--canonical' && args[i + 1]) canonicalOrigin = getOrigin(args[++i])
    else throw new Error('Неизвестный параметр: ' + args[i])
  }
  canonicalOrigin ??= origin
  if (!preview && (new URL(origin).protocol !== 'https:' || canonicalOrigin !== origin)) {
    throw new Error('Рабочий режим требует основного HTTPS-адреса')
  }
} catch (error) {
  console.error(error.message)
  console.error(usage)
  process.exit(2)
}

const priorities = [
  '/', '/uslugi/', '/kontakty/', '/avtomasla/',
  ...['shinomontazh', 'shod-razval', 'zamena-masla', 'diagnostika-hodovoy',
    'vyezdnoy-shinomontazh', 'vyezdnye-uslugi'].map(slug => '/uslugi/' + slug + '/'),
]
const requests = new Map()
const documents = new Map()
const failures = []
const display = (message) => failures.push(message)

function expect(valid, message) {
  if (!valid) display(message)
}

function request(value) {
  const url = new URL(value, origin).href
  if (!requests.has(url)) requests.set(url, fetch(url, {
    redirect: 'manual',
    signal: AbortSignal.timeout(12000),
    headers: { 'user-agent': 'Car-Master-Launch-Check/1.0' },
  }).then(async response => ({
    status: response.status,
    headers: response.headers,
    text: await response.text(),
  })).catch(error => {
    display(url + ' — ' + (error.cause?.code ?? error.message))
    return null
  }))
  return requests.get(url)
}

const tags = (text, name) => [...text.matchAll(new RegExp('<' + name + '\\b[^>]*>', 'gi'))].map(match => match[0])
const attribute = (tag, key) => tag?.match(new RegExp('\\s' + key + '\\s*=\\s*["\']([^"\']*)["\']', 'i'))?.[1]
const plain = (value) => value?.replaceAll('&amp;', '&').replaceAll('&#39;', "'")
const noindex = (value) => /(?:^|[\s,:])(?:noindex|none)(?:$|[\s,;])/i.test(value ?? '')
const oldRuntime = /supabase\.co|challenges\.cloudflare\.com|serviceWorker\s*\.\s*register|rel=["']manifest["']/i

function validatePage(path, response, utility = false) {
  const { headers, text } = response
  expect(headers.get('content-type')?.includes('text/html'), path + ' — ожидается HTML')
  const robots = tags(text, 'meta').filter(tag => /^(robots|yandex|googlebot)$/i.test(attribute(tag, 'name') ?? ''))
  const blocked = robots.some(tag => noindex(attribute(tag, 'content'))) || noindex(headers.get('x-robots-tag'))
  expect(blocked === (preview || utility), path + ' — неверный режим noindex')
  if (preview) expect(noindex(headers.get('x-robots-tag')), path + ' — отсутствует HTTP-заголовок X-Robots-Tag с noindex')
  expect(!oldRuntime.test(text), path + ' — найдены зависимости старой версии')
  const heading = [...text.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)]
  const title = text.match(/<title\b[^>]*>([^<]+)<\/title>/i)?.[1]?.trim()
  const description = attribute(tags(text, 'meta').find(tag => attribute(tag, 'name') === 'description'), 'content')?.trim()
  expect(heading.length === 1 && heading[0][1].trim(), path + ' — нужен один непустой H1')
  expect(title && description, path + ' — отсутствует title или description')
  if (!utility) {
    const canonicals = tags(text, 'link').filter(tag => attribute(tag, 'rel') === 'canonical')
    expect(canonicals.length === 1 && plain(attribute(canonicals[0], 'href')) === new URL(path, canonicalOrigin).href,
      path + ' — неверный canonical')
    expect(tags(text, 'a').some(tag => attribute(tag, 'href') === 'tel:+79258191917'),
      path + ' — отсутствует телефон Car Master')
    const graph = text.match(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/i)?.[1]
    const expected = ['AutoRepair', ...(path === '/' ? [] : ['BreadcrumbList']),
      ...(path.startsWith('/uslugi/') && path !== '/uslugi/' ? ['Service'] : [])]
    try {
      const types = JSON.parse(graph)['@graph'].map(node => node['@type'])
      expect(expected.every(type => types.includes(type)), path + ' — отсутствует ожидаемая микроразметка')
    } catch {
      display(path + ' — некорректный JSON-LD')
    }
  }
  documents.set(path, { text, title, description })
}

async function redirect(from, target) {
  const result = await request(from)
  if (!result) return
  let location
  try {
    const raw = result.headers.get('location')
    if (raw) location = new URL(raw, new URL(from, origin)).href
  } catch {}
  expect([301, 308].includes(result.status) && location === new URL(target, origin).href,
    from + ' — ожидается постоянный редирект на ' + target + ', получен HTTP ' + result.status + ' → ' + (location ?? '—'))
}

await Promise.all(priorities.map(async path => {
  const response = await request(path)
  if (!response) return
  if (response.status !== 200) return display(path + ' — HTTP ' + response.status + ', ожидается 200')
  validatePage(path, response)
}))
const [robots, sitemap, privacy, missing] = await Promise.all([
  request('/robots.txt'), request('/sitemap.xml'), request('/privacy.html'),
  request('/check-missing-' + randomUUID()),
])
if (robots) {
  const closed = /^Disallow:[ \t]*\/[ \t]*$/im.test(robots.text)
  const sitemapDeclaration = robots.text.split(/\r?\n/).some(line =>
    line.trim() === 'Sitemap: ' + canonicalOrigin + '/sitemap.xml')
  expect(robots.status === 200 && robots.headers.get('content-type')?.includes('text/plain'), '/robots.txt — ожидается HTTP 200 и text/plain')
  expect(preview ? closed : !closed && sitemapDeclaration, '/robots.txt — неверный режим или отсутствует ссылка на карту')
}
if (sitemap) {
  const listed = [...sitemap.text.matchAll(/<loc>([^<]+)<\/loc>/gi)].map(match => plain(match[1].trim()))
  expect(sitemap.status === 200 && /(?:application|text)\/xml/i.test(sitemap.headers.get('content-type') ?? '') &&
    /<urlset\b/.test(sitemap.text), '/sitemap.xml — ожидается HTTP 200 с XML-картой')
  expect(listed.length === priorities.length && priorities.every(path => listed.includes(new URL(path, canonicalOrigin).href)),
    '/sitemap.xml — набор канонических страниц отличается от выпуска')
}
if (privacy) {
  expect(privacy.status === 200, '/privacy.html — ожидается HTTP 200')
  if (privacy.status === 200) validatePage('/privacy.html', privacy, true)
}
if (missing) {
  expect(missing.status === 404 && missing.text.includes('Страница не найдена'), 'Случайный URL — ожидается фирменная страница с HTTP 404')
}
const home = documents.get('/')?.text ?? ''
const contact = documents.get('/kontakty/')?.text ?? ''
expect(home.includes('Запчасти, масла и фильтры в наличии'), '/ — нет актуального текста о наличии запчастей')
for (const [path, content] of [['/', home], ['/kontakty/', contact]]) {
  expect(tags(content, 'a').some(link =>
    attribute(link, 'data-goal') === 'route_click' && /^https:\/\//i.test(attribute(link, 'href') ?? '')),
  path + ' — отсутствует HTTPS-ссылка на маршрут')
}
const links = new Map()
const titles = new Set()
const descriptions = new Set()
for (const [path, document] of documents) {
  if (titles.has(document.title) || descriptions.has(document.description)) display(path + ' — повторяется title или description')
  titles.add(document.title)
  descriptions.add(document.description)
  for (const [tag, name] of [['a', 'href'], ['link', 'href'], ['img', 'src'], ['script', 'src']]) {
    for (const element of tags(document.text, tag)) {
      if (tag === 'link' && attribute(element, 'rel') === 'canonical') continue
      const raw = plain(attribute(element, name))
      if (!raw) continue
      try {
        const url = new URL(raw, origin + path)
        if (url.origin === origin || url.origin === canonicalOrigin) {
          links.set(url.pathname + url.search + url.hash, { tag, from: path })
        }
      } catch {
        display(path + ' — некорректный URL: ' + raw)
      }
    }
  }
}
await Promise.all([...links].map(async ([link, item]) => {
  const url = new URL(link, origin)
  const result = await request(url.pathname + url.search)
  if (!result) return
  expect(result.status === 200, item.from + ' → ' + link + ' — HTTP ' + result.status)
  const type = result.headers.get('content-type') ?? ''
  if (item.tag === 'img') expect(type.startsWith('image/'), link + ' — неверный тип изображения')
  if (item.tag === 'script') {
    expect(/javascript/i.test(type), link + ' — неверный тип скрипта')
    expect(!oldRuntime.test(result.text), link + ' — содержит зависимости старого сайта')
  }
  if (url.hash) {
    try {
      const id = decodeURIComponent(url.hash.slice(1))
      expect(tagsWithId(result.text).includes(id), item.from + ' → ' + link + ' — отсутствует якорь')
    } catch {
      display(item.from + ' → ' + link + ' — некорректный якорь')
    }
  }
}))

function tagsWithId(html) {
  return [...html.matchAll(/\sid=["']([^"']+)["']/gi)].map(match => match[1])
}

await Promise.all([
  redirect('/index.html?utm_source=launch-check', '/?utm_source=launch-check'),
  ...(!preview ? [redirect(origin.replace(/^https:/, 'http:') + '/', origin + '/')] : []),
  ...['/admin/', '/sw.js', '/manifest.json', '/src/supabase-config.js'].map(async path => {
    const result = await request(path)
    if (result) expect([404, 410].includes(result.status), path + ' — старый маршрут доступен, HTTP ' + result.status)
  }),
])
if (failures.length) {
  console.error('Проверка не пройдена (' + failures.length + '):\n- ' + failures.join('\n- '))
  process.exitCode = 1
} else {
  console.log('Проверка пройдена: ' + origin + ' (' + (preview ? 'тестовая версия, noindex' : 'рабочая версия') + ')')
  console.log(priorities.length + ' коммерческих страниц, ' + links.size + ' внутренних ссылок и ресурсов.')
}
