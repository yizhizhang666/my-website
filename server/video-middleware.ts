import { randomUUID } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin } from 'vite'
import type { VideoData } from '../src/lib/video-types'
import { createVideoClient, VideoApiError } from './video-api'
import { readVideoConfig } from './video-config'
import { createMediaStore, streamMedia } from './video-media'

interface Dependencies {
  readConfig?: typeof readVideoConfig
  fetcher?: typeof fetch
}

function json(res: ServerResponse, status: number, body: unknown) {
  if (res.destroyed) return
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(body))
}

async function readBody(req: IncomingMessage) {
  let size = 0
  const chunks: Buffer[] = []
  for await (const chunk of req) {
    size += Buffer.byteLength(chunk)
    if (size > 16_384) throw new VideoApiError('分享链接过长，请只粘贴单条视频链接。', 'INPUT_TOO_LARGE', 413)
    chunks.push(Buffer.from(chunk))
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown }
  catch { throw new VideoApiError('请求格式无效，请重新粘贴链接。', 'INVALID_INPUT', 400) }
}

export function createVideoMiddleware(projectRoot: string, dependencies: Dependencies = {}) {
  const media = createMediaStore()
  const pending = new Set<string>()
  const attempts = new Map<string, { count: number; expires: number }>()
  return (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    const path = new URL(req.url ?? '/', 'http://localhost')
    if (!path.pathname.startsWith('/api/video/')) return next()
    void (async () => {
      const origin = req.headers.origin
      if (req.headers['sec-fetch-site'] === 'cross-site' || (origin && new URL(origin).host !== req.headers.host)) {
        throw new VideoApiError('请从当前网站发起请求。', 'INVALID_ORIGIN', 403)
      }
      const token = /^\/api\/video\/media\/([a-zA-Z0-9_-]+)$/.exec(path.pathname)?.[1]
      if (token && (req.method === 'GET' || req.method === 'HEAD')) {
        const entry = media.get(token)
        if (!entry) throw new VideoApiError('下载链接已过期，请重新提取。', 'MEDIA_EXPIRED', 410)
        if (req.method === 'HEAD') {
          res.writeHead(204, { 'Cache-Control': 'no-store' })
          res.end()
          return
        }
        return streamMedia(entry, req, res, path.searchParams.get('download') === '1')
      }
      if (path.pathname !== '/api/video/parse') throw new VideoApiError('接口不存在。', 'NOT_FOUND', 404)
      if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST')
        throw new VideoApiError('此接口需要 POST 请求。', 'METHOD_NOT_ALLOWED', 405)
      }
      if (!req.headers['content-type']?.includes('application/json')) throw new VideoApiError('请求需要 JSON 格式。', 'INVALID_INPUT', 415)
      if (Number(req.headers['content-length'] ?? 0) > 16_384) throw new VideoApiError('分享链接过长，请只粘贴单条视频链接。', 'INPUT_TOO_LARGE', 413)
      const body = await readBody(req)
      if (!body || typeof body !== 'object' || !('url' in body) || typeof body.url !== 'string') {
        throw new VideoApiError('请粘贴有效的视频分享链接。', 'INVALID_INPUT', 400)
      }
      const config = await (dependencies.readConfig ?? readVideoConfig)(projectRoot)
      if (!config.apiKey.trim() || /^(your_|请|填入|sk-jp-xxx)/i.test(config.apiKey.trim())) {
        throw new VideoApiError('请在服务端设置 XJJUHE_VIDEO_API_KEY；本地运行时也可在「去水印密钥.local.txt」中填写密钥。', 'MISSING_API_KEY', 503)
      }
      const client = req.socket.remoteAddress ?? 'local'
      const requestId = `${client}:${body.url}`
      if (pending.has(requestId)) throw new VideoApiError('这条链接正在解析，请等待当前结果。', 'ALREADY_PROCESSING', 409)
      const now = Date.now()
      for (const [key, value] of attempts) if (value.expires <= now) attempts.delete(key)
      const usage = attempts.get(client) ?? { count: 0, expires: now + 60_000 }
      if (usage.count >= 10) throw new VideoApiError('请求过于频繁，请一分钟后重试。', 'RATE_LIMITED', 429)
      usage.count += 1
      attempts.set(client, usage)
      pending.add(requestId)
      const controller = new AbortController()
      const cancel = () => controller.abort()
      res.once('close', cancel)
      try {
        const parsed = await createVideoClient({ ...config, fetcher: dependencies.fetcher }).parse(body.url, controller.signal)
        const filename = parsed.title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').slice(0, 80) || '视频'
        const videoUrl = parsed.videoUrl ? media.add(parsed.videoUrl, `${filename}.mp4`, 'video') : undefined
        const coverUrl = parsed.coverUrl ? media.add(parsed.coverUrl, `${filename}-封面.jpg`, 'image') : ''
        const result: VideoData = {
          id: randomUUID(), title: parsed.title, description: parsed.description, sourceUrl: body.url,
          isDemo: false, coverUrl, videoUrl, downloadUrl: videoUrl ? `${videoUrl}?download=1` : undefined,
          expiresAt: Date.now() + 30 * 60_000,
          coverDownloadUrl: coverUrl ? `${coverUrl}?download=1` : undefined,
          images: parsed.images.map((url, index) => {
            const previewUrl = media.add(url, `${filename}-${index + 1}.jpg`, 'image')
            return { previewUrl, downloadUrl: `${previewUrl}?download=1` }
          }),
        }
        json(res, 200, { success: true, data: result })
      } finally {
        pending.delete(requestId)
        res.off('close', cancel)
      }
    })().catch((error: unknown) => {
      if (res.headersSent) { res.destroy(); return }
      const known = error instanceof VideoApiError
      json(res, known ? error.status : 502, { success: false, error: {
        code: known ? error.code : 'SERVICE_ERROR',
        message: known ? error.message : '解析服务暂时不可用，请稍后重试。',
      } })
    })
  }
}

export function videoApiPlugin(): Plugin {
  return {
    name: 'miemieyang-video-api',
    configureServer(server) { server.middlewares.use(createVideoMiddleware(server.config.root)) },
    configurePreviewServer(server) { server.middlewares.use(createVideoMiddleware(server.config.root)) },
  }
}
