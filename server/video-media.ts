import { randomBytes } from 'node:crypto'
import { lookup } from 'node:dns/promises'
import { request as httpRequest, type IncomingMessage, type ServerResponse } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { pipeline } from 'node:stream/promises'
import { isNonPublicHost, publicUrl, VideoApiError } from './video-api'

type MediaKind = 'video' | 'image'
interface MediaEntry { url: string; filename: string; kind: MediaKind; expires: number }

export function createMediaStore(now = Date.now) {
  const entries = new Map<string, MediaEntry>()
  function prune() {
    for (const [token, entry] of entries) if (entry.expires <= now()) entries.delete(token)
  }
  return {
    add(url: string, filename: string, kind: MediaKind) {
      const checked = publicUrl(url)
      if (checked.port && !['80', '443'].includes(checked.port)) throw new VideoApiError('媒体地址不可用。', 'INVALID_MEDIA', 502)
      prune()
      while (entries.size >= 1000) entries.delete(entries.keys().next().value!)
      const token = randomBytes(24).toString('hex')
      entries.set(token, { url: checked.href, filename, kind, expires: now() + 30 * 60_000 })
      return `/api/video/media/${token}`
    },
    get(token: string) { prune(); return entries.get(token) },
  }
}

async function openMedia(url: URL, range: string | undefined, signal: AbortSignal): Promise<IncomingMessage> {
  publicUrl(url.href)
  if (url.port && !['80', '443'].includes(url.port)) throw new VideoApiError('媒体地址不可用。', 'INVALID_MEDIA', 502)
  let dnsTimer: ReturnType<typeof setTimeout> | undefined
  const addresses = await Promise.race([
    lookup(url.hostname.replace(/^\[|\]$/g, ''), { all: true, verbatim: true }),
    new Promise<never>((_, reject) => { dnsTimer = setTimeout(() => reject(new Error('DNS timeout')), 10_000) }),
  ]).finally(() => clearTimeout(dnsTimer))
  if (!addresses.length || addresses.some(item => isNonPublicHost(item.address))) {
    throw new VideoApiError('媒体地址不可用。', 'INVALID_MEDIA', 502)
  }
  const address = addresses[0]
  return new Promise((resolve, reject) => {
    // Pin the validated DNS result to the connection, including every redirect.
    const outgoing = (url.protocol === 'https:' ? httpsRequest : httpRequest)(url, {
      signal, family: address.family,
      lookup: (_host, _options, callback) => callback(null, address.address, address.family),
      headers: { 'User-Agent': 'Mozilla/5.0', ...(range ? { Range: range } : {}) },
    }, resolve)
    outgoing.setTimeout(30_000, () => outgoing.destroy(new Error('Media timeout')))
    outgoing.on('error', reject)
    outgoing.end()
  })
}

export async function streamMedia(entry: MediaEntry, req: IncomingMessage, res: ServerResponse, download: boolean) {
  const controller = new AbortController()
  const cancel = () => controller.abort()
  const deadline = setTimeout(cancel, 10 * 60_000)
  res.once('close', cancel)
  try {
    const range = req.headers.range
    if (range && !/^bytes=\d*-\d*$/.test(range)) throw new VideoApiError('不支持该 Range 请求。', 'INVALID_RANGE', 416)
    let url = publicUrl(entry.url)
    let upstream: IncomingMessage | undefined
    for (let hop = 0; hop <= 5; hop += 1) {
      upstream = await openMedia(url, range, controller.signal)
      if (![301, 302, 303, 307, 308].includes(upstream.statusCode ?? 0)) break
      const location = upstream.headers.location
      upstream.destroy()
      if (!location || hop === 5) throw new VideoApiError('媒体重定向失败，请重新提取。', 'MEDIA_ERROR', 502)
      url = publicUrl(new URL(location, url).href)
    }
    if (!upstream) throw new Error('No media response')
    if (upstream.statusCode === 416) {
      res.statusCode = 416
      if (upstream.headers['content-range']) res.setHeader('Content-Range', upstream.headers['content-range'])
      upstream.destroy()
      res.end()
      return
    }
    if (![200, 206].includes(upstream.statusCode ?? 0)) {
      upstream.destroy()
      throw new VideoApiError('媒体下载失败，链接可能已过期，请重新提取。', 'MEDIA_ERROR', 502)
    }
    const contentType = String(upstream.headers['content-type'] ?? 'application/octet-stream').split(';')[0].toLowerCase()
    if (!(contentType.startsWith(`${entry.kind}/`) || ['application/octet-stream', 'binary/octet-stream', 'application/mp4'].includes(contentType)) || contentType === 'image/svg+xml') {
      upstream.destroy()
      throw new VideoApiError('服务未返回有效的媒体文件，请重新提取。', 'MEDIA_ERROR', 502)
    }
    res.statusCode = upstream.statusCode!
    res.setHeader('Content-Type', contentType)
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cache-Control', 'private, no-store')
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox")
    for (const header of ['content-length', 'content-range', 'accept-ranges'] as const) {
      const value = upstream.headers[header]
      if (value) res.setHeader(header, value)
    }
    const extensions: Record<string, string> = { 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/jpeg': 'jpg', 'video/webm': 'webm', 'video/quicktime': 'mov', 'video/mp4': 'mp4' }
    const extension = extensions[contentType] ?? (entry.kind === 'video' ? 'mp4' : 'jpg')
    const filename = entry.filename.replace(/\.[^.]+$/, `.${extension}`)
    if (download) res.setHeader('Content-Disposition', `attachment; filename="media.${extension}"; filename*=UTF-8''${encodeURIComponent(filename)}`)
    await pipeline(upstream, res, { signal: controller.signal })
  } finally {
    clearTimeout(deadline)
    res.off('close', cancel)
  }
}
