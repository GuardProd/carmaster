import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = fileURLToPath(new URL('../dist/', import.meta.url))
const port = Number(process.env.PREVIEW_PORT || 4173)
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8', '.webp': 'image/webp', '.avif': 'image/avif',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' }

createServer(async (request, response) => {
  response.setHeader('X-Robots-Tag', 'noindex, nofollow')
  if (!['GET', 'HEAD'].includes(request.method)) {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end()
    return
  }
  try {
    const url = new URL(request.url, 'http://localhost')
    const pathname = decodeURIComponent(url.pathname)
    if (!pathname.startsWith('/') || pathname.startsWith('//') || /[\\\0]/.test(pathname) ||
        pathname.split('/').some(part => part.startsWith('.'))) throw new Error('Unsupported path')
    if (pathname.endsWith('/index.html')) {
      response.writeHead(301, { Location: url.pathname.slice(0, -'index.html'.length) + url.search }).end()
      return
    }
    const filename = pathname.endsWith('/') ? pathname + 'index.html' : pathname
    const type = types[path.extname(filename)]
    if (!type) throw new Error('Unsupported file')
    const content = await readFile(path.join(root, filename))
    response.writeHead(200, { 'Content-Type': type }).end(request.method === 'GET' ? content : undefined)
  } catch {
    const fallback = await readFile(path.join(root, '404.html')).catch(() => 'Page not found')
    response.writeHead(404, { 'Content-Type': types['.html'] }).end(request.method === 'GET' ? fallback : undefined)
  }
}).listen(port, '127.0.0.1', () => console.log('Preview: http://127.0.0.1:' + port))
