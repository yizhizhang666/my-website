import { createReadStream } from 'node:fs'
import { realpath, stat } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { createVideoMiddleware } from './video-middleware'

const contentTypes: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff': 'font/woff', '.woff2': 'font/woff2',
}

function respond(res: ServerResponse, status: number, message: string, head = false) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(head ? undefined : message)
}

function isInside(root: string, file: string) {
  const child = relative(root, file)
  return child !== '..' && !child.startsWith(`..${sep}`) && !isAbsolute(child)
}

async function serveFrontend(root: string, req: IncomingMessage, res: ServerResponse) {
  const head = req.method === 'HEAD'
  let pathname: string
  try { pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname) }
  catch { respond(res, 400, 'Bad request', head); return }
  if (req.method !== 'GET' && !head) {
    res.setHeader('Allow', 'GET, HEAD')
    respond(res, 405, 'Method not allowed')
    return
  }
  if (pathname === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(head ? undefined : JSON.stringify({ status: 'ok' }))
    return
  }
  if (pathname.startsWith('/api/') || /[\\\0]/.test(pathname)
    || pathname.split('/').some(part => part.startsWith('.'))) {
    respond(res, 404, 'Not found', head)
    return
  }
  try {
    const directory = await realpath(join(root, 'dist'))
    const filename = await realpath(resolve(directory, `.${pathname === '/' ? '/index.html' : pathname}`))
    if (!isInside(directory, filename)) { respond(res, 404, 'Not found', head); return }
    const info = await stat(filename)
    if (!info.isFile()) { respond(res, 404, 'Not found', head); return }
    res.writeHead(200, {
      'Content-Type': contentTypes[extname(filename).toLowerCase()] ?? 'application/octet-stream',
      'Content-Length': info.size,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    })
    if (head) res.end()
    else await pipeline(createReadStream(filename), res)
  } catch (error) {
    if (res.headersSent) { res.destroy(); return }
    const code = (error as NodeJS.ErrnoException).code
    respond(res, ['ENOENT', 'ENOTDIR', 'EACCES'].includes(code ?? '') ? 404 : 500,
      ['ENOENT', 'ENOTDIR', 'EACCES'].includes(code ?? '') ? 'Not found' : 'Service unavailable', head)
  }
}

export function createApplicationServer(projectRoot: string) {
  const video = createVideoMiddleware(projectRoot)
  return createServer((req, res) => {
    try {
      video(req, res, () => { void serveFrontend(projectRoot, req, res) })
    } catch {
      respond(res, 400, 'Bad request', req.method === 'HEAD')
    }
  })
}
