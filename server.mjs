import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { isIPv4 } from 'node:net'
import { extname, isAbsolute, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('./public/', import.meta.url))
const port = Number(process.env.CAR_MASTER_PORT ?? 4190)
const type = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.txt': 'text/plain; charset=utf-8',
}
const host = process.env.CAR_MASTER_PREVIEW_HOST ?? '127.0.0.1'
const localOnly = host === '127.0.0.1'
const privateNetwork = /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2[0-9]|3[01])\.)/
if (!isIPv4(host) || (!localOnly && !privateNetwork.test(host))) {
  throw new Error('Use 127.0.0.1 or a private IPv4 address for the preview.')
}
const browserUrl = `http://${host}:${port}/`

function send(response, status, path, data, method) {
  response.writeHead(status, {
    'Content-Type': type[extname(path)] ?? 'application/octet-stream',
    'Content-Length': data.length,
    'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    'X-Robots-Tag': 'noindex, nofollow',
  })
  response.end(method === 'HEAD' ? undefined : data)
}

const server = createServer(async (request, response) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end()
    return
  }
  try {
    const pathname = decodeURIComponent(new URL(request.url, browserUrl).pathname)
    if (localOnly && pathname === '/__local_manager.mjs') {
      const demo = new URL('./local-manager.mjs', import.meta.url)
      send(response, 200, pathname, await readFile(demo), request.method)
      return
    }
    const page = { '/': '/index.html', '/admin': '/admin/index.html', '/admin/': '/admin/index.html' }[pathname] ?? pathname
    const target = resolve(root, `.${page}`)
    const local = relative(root, target)
    if (!local || local === '..' || local.startsWith(`..${sep}`) || isAbsolute(local)) throw new Error('Not found')
    send(response, 200, target, await readFile(target), request.method)
  } catch {
    const path = resolve(root, '404.html')
    send(response, 404, path, await readFile(path), request.method)
  }
})

server.listen(port, host, () => console.log(`Car Master · ${browserUrl}`))
