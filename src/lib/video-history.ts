import type { VideoData } from './video-types'

export const HISTORY_KEY = 'miemieyang.video-history.v1'
export const HISTORY_LIMIT = 50
const MEDIA_LIFETIME = 30 * 60_000

export interface VideoHistoryEntry {
  savedAt: number
  video: VideoData
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function mediaPath(value: unknown): value is string {
  return typeof value === 'string' && /^\/api\/video\/media\/[a-zA-Z0-9_-]+(?:\?download=1)?$/.test(value)
}

// Storage is untrusted input; retain only known fields and same-origin media paths.
function readVideo(value: unknown): VideoData | null {
  if (!record(value) || value.isDemo !== false || typeof value.id !== 'string'
    || typeof value.title !== 'string' || typeof value.sourceUrl !== 'string') return null
  let sourceUrl: URL
  try { sourceUrl = new URL(value.sourceUrl) } catch { return null }
  if (!['http:', 'https:'].includes(sourceUrl.protocol) || sourceUrl.username || sourceUrl.password) return null
  if (value.coverUrl !== '' && !mediaPath(value.coverUrl)) return null
  if (value.videoUrl !== undefined && (!mediaPath(value.videoUrl) || !mediaPath(value.downloadUrl))) return null
  if (value.coverDownloadUrl !== undefined && !mediaPath(value.coverDownloadUrl)) return null
  const images = value.images ?? []
  if (!Array.isArray(images) || images.some(item => !record(item) || !mediaPath(item.previewUrl) || !mediaPath(item.downloadUrl))) return null
  if (!value.videoUrl && !images.length) return null
  return {
    id: value.id.slice(0, 200), title: value.title.slice(0, 500), sourceUrl: sourceUrl.href,
    isDemo: false, coverUrl: value.coverUrl as string,
    description: typeof value.description === 'string' ? value.description.slice(0, 4000) : undefined,
    creator: typeof value.creator === 'string' ? value.creator.slice(0, 200) : undefined,
    duration: typeof value.duration === 'string' ? value.duration.slice(0, 100) : undefined,
    videoUrl: value.videoUrl as string | undefined, downloadUrl: value.downloadUrl as string | undefined,
    coverDownloadUrl: value.coverDownloadUrl as string | undefined,
    expiresAt: typeof value.expiresAt === 'number' && Number.isFinite(value.expiresAt) ? value.expiresAt : undefined,
    images: images.map(item => ({ previewUrl: item.previewUrl, downloadUrl: item.downloadUrl })),
  }
}

export function deserializeHistory(raw: string | null): VideoHistoryEntry[] {
  if (!raw) return []
  try {
    const data: unknown = JSON.parse(raw)
    if (!record(data) || data.version !== 1 || !Array.isArray(data.entries)) return []
    const entries: VideoHistoryEntry[] = []
    const seen = new Set<string>()
    for (const entry of [...data.entries].sort((a, b) => Number(b?.savedAt) - Number(a?.savedAt))) {
      if (!record(entry) || typeof entry.savedAt !== 'number' || !Number.isFinite(entry.savedAt) || entry.savedAt <= 0 || entry.savedAt > 8.64e15) continue
      const video = readVideo(entry.video)
      if (!video || seen.has(video.sourceUrl)) continue
      seen.add(video.sourceUrl)
      entries.push({ savedAt: entry.savedAt, video })
      if (entries.length === HISTORY_LIMIT) break
    }
    return entries
  } catch { return [] }
}

export function upsertHistory(entries: VideoHistoryEntry[], video: VideoData, savedAt = Date.now()): VideoHistoryEntry[] {
  if (video.isDemo) return entries
  const safe = readVideo(video)
  if (!safe) return entries
  return [{ savedAt, video: safe }, ...entries.filter(entry => entry.video.sourceUrl !== safe.sourceUrl)]
    .sort((a, b) => b.savedAt - a.savedAt).slice(0, HISTORY_LIMIT)
}

export function isHistoryExpired(entry: VideoHistoryEntry, now = Date.now()): boolean {
  return now >= (entry.video.expiresAt ?? entry.savedAt + MEDIA_LIFETIME)
}
