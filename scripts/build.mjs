import { readFile, writeFile, mkdir, copyFile, stat, rm, lstat } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { makePages, render } from '../templates/site.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const output = path.resolve(root, 'dist')
const readJson = async (file) => JSON.parse(await readFile(path.join(root, file), 'utf8'))
const shop = await readJson('content/shop.json')
const services = await readJson('content/services.json')
const productGroups = await readJson('content/products.json')
const css = await readFile(path.join(root, 'static/site.css'))
const cssVersion = createHash('sha256').update(css).digest('hex').slice(0, 12)
const production = process.env.SITE_INDEXABLE === '1'
const configuredUrl = process.env.SITE_URL
if (production && !configuredUrl) throw new Error('Set SITE_URL for an indexable build')
const site = new URL(configuredUrl || 'http://localhost:4173')
if (!['http:', 'https:'].includes(site.protocol) || site.pathname !== '/' ||
    site.search || site.hash || site.username || site.password) {
  throw new Error('SITE_URL must be the root origin')
}
const publicHttps = site.protocol === 'https:' && !site.port &&
    /^[a-z0-9-]+\.[a-z0-9.-]+$/.test(site.hostname) &&
    !/(^|\.)localhost$|\.(local|test|invalid|example|netlify\.app|tw1\.ru|tw1\.su|webtm\.ru)$|(^|\.)example\.(com|org|net)$/.test(site.hostname) &&
    !/^[\d.]+$/.test(site.hostname)
if (production && !publicHttps) {
  throw new Error('Indexable output requires an approved public HTTPS domain')
}

const counterId = process.env.METRIKA_ID || ''
if (counterId && !/^[1-9]\d{0,11}$/.test(counterId)) throw new Error('METRIKA_ID must be a positive numeric ID')
const counter = publicHttps ? counterId : ''
const confirmed = process.env.HOURS_CONFIRMED
if (confirmed && !['0', '1'].includes(confirmed)) throw new Error('HOURS_CONFIRMED must be 0 or 1')
const hours = confirmed ? confirmed === '1' : shop.hoursConfirmed === true
const tireConfirmed = process.env.TIRE_24H_CONFIRMED
if (tireConfirmed && !['0', '1'].includes(tireConfirmed)) throw new Error('TIRE_24H_CONFIRMED must be 0 or 1')
const tireHours = hours && (tireConfirmed ? tireConfirmed === '1' : shop.tireHoursConfirmed === true)
const ids = services.map(service => service.id)
if (ids.some(id => !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) || new Set(ids).size !== ids.length) throw new Error('Service IDs must be unique slugs')
const map = new URL('https://yandex.ru/maps/')
map.search = new URLSearchParams({ rtext: '~' + shop.address, rtt: 'auto' })
const route = new URL(process.env.ROUTE_URL || shop.routeUrl || map.href)
if (route.protocol !== 'https:' || route.username || route.password) throw new Error('ROUTE_URL must be HTTPS')

async function loadImage(photo) {
  if (!/^[a-z0-9][a-z0-9_-]*\.(avif|webp|jpe?g|png)$/i.test(photo.file) ||
      !photo.alt?.trim() || !Number.isInteger(photo.width) || photo.width < 1 ||
      !Number.isInteger(photo.height) || photo.height < 1) {
    throw new Error('Photo needs a simple filename, meaningful alt, width and height')
  }
  const source = path.join(root, 'static/assets', photo.file)
  if (!(await stat(source)).isFile()) throw new Error('Missing image: ' + photo.file)
  return { ...photo, source }
}

const media = await Promise.all(shop.photos.map(loadImage))
const products = await Promise.all(productGroups.map(async group => ({
  ...group,
  products: await Promise.all(group.products.map(loadImage)),
})))
const config = { shop, services, hours, tireHours, route: route.href, site, production, counter, media, products, cssVersion }
const pages = makePages(config)
const existing = await lstat(output).catch(error => {
  if (error.code !== 'ENOENT') throw error
  return null
})
if (existing && !existing.isDirectory()) throw new Error('dist must be a real directory')
await rm(output, { recursive: true, force: true })
await mkdir(path.join(output, 'assets'), { recursive: true })

async function write(file, content) {
  const target = path.join(output, file)
  await mkdir(path.dirname(target), { recursive: true })
  await writeFile(target, content)
}

for (const page of pages) {
  const filename = page.url.endsWith('/') ? page.url.slice(1) + 'index.html' : page.url.slice(1)
  await write(filename, render(page, config))
}
await write('site.css', css)
if (products.length) await copyFile(path.join(root, 'static/product-carousel.js'), path.join(output, 'product-carousel.js'))
for (const asset of ['brand.svg', 'dm-sans-bold.woff2', 'dm-sans-OFL.txt']) {
  await copyFile(path.join(root, 'static/assets', asset), path.join(output, 'assets', asset))
}
if (counter) await copyFile(path.join(root, 'static/analytics.js'), path.join(output, 'analytics.js'))
const webmasterVerificationFile = 'yandex_46a3bf385f982f0c.html'
await copyFile(path.join(root, 'static', webmasterVerificationFile), path.join(output, webmasterVerificationFile))
for (const photo of [...media, ...products.flatMap(group => group.products)]) {
  await copyFile(photo.source, path.join(output, 'assets', photo.file))
}

const sitemap = new URL('/sitemap.xml', site).href
const xml = (value) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
await write('sitemap.xml', '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  pages.filter(page => !page.utility).map(page => '  <url><loc>' +
    xml(new URL(page.url, site).href) + '</loc></url>').join('\n') + '\n</urlset>\n')
await write('robots.txt', production ? 'User-agent: *\nAllow: /\nSitemap: ' + sitemap + '\n'
  : 'User-agent: *\nDisallow: /\n')

const noindex = production ? '' : '<IfModule mod_headers.c>\nHeader always set X-Robots-Tag "noindex, nofollow"\n</IfModule>\n'
const canonicalOrigin = production ? site.origin : ''
const rewrite = [
  'RewriteEngine On',
  'RewriteCond %{THE_REQUEST} "\\s/+[^?\\s]*index\\.html[?\\s]" [NC]',
  'RewriteRule ^(.*\\/)?index\\.html$ ' + canonicalOrigin + '/$1 [R=301,L,NE]',
]

if (production) {
  rewrite.push(
    'RewriteCond %{REQUEST_FILENAME} -d',
    'RewriteRule ^(.*[^/])$ ' + site.origin + '/$1/ [R=301,L]',
  )
  if (!site.hostname.startsWith('www.')) {
    const wwwHost = ('www.' + site.hostname).replaceAll('.', '\\.')
    rewrite.push(
      'RewriteCond %{HTTP_HOST} ^' + wwwHost + '(?::(?:80|443))?$ [NC]',
      'RewriteRule ^ ' + site.origin + '%{REQUEST_URI} [R=301,L,NE]',
    )
  }
}

await write('.htaccess', 'DirectoryIndex index.html\nErrorDocument 404 /404.html\n' +
  '<IfModule mod_rewrite.c>\n' + rewrite.join('\n') + '\n</IfModule>\n' + noindex)
console.log('Built ' + pages.length + ' pages for ' + site.origin + (production ? ' (indexable)' : ' (preview, noindex)'))