// @vitest-environment node
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import type { Server } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createApplicationServer } from './app-server'

let root: string
let server: Server
let origin: string

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'miemieyang-server-'))
  await mkdir(join(root, 'dist', 'assets'), { recursive: true })
  await writeFile(join(root, 'dist', 'index.html'), '<h1>Video tools</h1>')
  await writeFile(join(root, 'dist', 'assets', 'app-123.js'), 'console.log("ready")')
  await writeFile(join(root, '.env.local'), 'XJJUHE_VIDEO_API_KEY=test-private-fixture')
  server = createApplicationServer(root)
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Missing test port')
  origin = `http://127.0.0.1:${address.port}`
})

afterEach(async () => {
  if (server) await new Promise<void>(resolve => {
    server.closeAllConnections()
    server.close(() => resolve())
  })
  if (root) await rm(root, { recursive: true, force: true })
})

describe('production web service', () => {
  it('serves the frontend and hashed assets from the build directory', async () => {
    const page = await fetch(origin)
    expect(page.status).toBe(200)
    expect(page.headers.get('content-type')).toContain('text/html')
    expect(page.headers.get('cache-control')).toBe('no-cache')
    expect(await page.text()).toBe('<h1>Video tools</h1>')
    const asset = await fetch(`${origin}/assets/app-123.js`)
    expect(asset.headers.get('content-type')).toContain('javascript')
    expect(asset.headers.get('cache-control')).toContain('immutable')
    expect(await asset.text()).toBe('console.log("ready")')
  })

  it('supports a bodyless HEAD response with the correct file length', async () => {
    const response = await fetch(origin, { method: 'HEAD' })
    expect(response.status).toBe(200)
    expect(response.headers.get('content-length')).toBe('20')
    expect(await response.text()).toBe('')
  })

  it('reports health without requiring or using an API key', async () => {
    const response = await fetch(`${origin}/healthz`)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ status: 'ok' })
  })

  it('keeps API errors as JSON instead of returning the frontend document', async () => {
    const response = await fetch(`${origin}/api/video/parse`)
    expect(response.status).toBe(405)
    expect((await response.json()).error.code).toBe('METHOD_NOT_ALLOWED')
    expect((await fetch(`${origin}/api/unknown`)).status).toBe(404)
  })

  it('does not expose source files, secrets, encoded traversal or directory listings', async () => {
    for (const path of ['/.env.local', '/%2e%2e%2f.env.local', '/server/video-config.ts', '/assets/', '/assets/missing.js']) {
      const response = await fetch(`${origin}${path}`)
      expect(response.status, path).toBe(404)
      expect(await response.text()).not.toContain('test-private-fixture')
    }
  })

  it('rejects writes to static files', async () => {
    const response = await fetch(origin, { method: 'POST', body: 'overwrite' })
    expect(response.status).toBe(405)
    expect(response.headers.get('allow')).toBe('GET, HEAD')
    expect(await (await fetch(origin)).text()).toBe('<h1>Video tools</h1>')
  })
})
