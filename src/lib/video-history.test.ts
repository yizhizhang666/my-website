import { describe, expect, it } from 'vitest'
import { deserializeHistory, HISTORY_LIMIT, isHistoryExpired, upsertHistory } from './video-history'
import type { VideoData } from './video-types'

const video: VideoData = {
  id: 'sample', title: '保存的片段', isDemo: false, coverUrl: '',
  sourceUrl: 'https://example.com/video', videoUrl: '/api/video/media/sample', downloadUrl: '/api/video/media/sample?download=1',
}

describe('video history', () => {
  it('deduplicates a link and refreshes its result and timestamp', () => {
    const first = upsertHistory([], video, 1000)
    const next = upsertHistory(first, { ...video, title: '更新后的标题' }, 2000)
    expect(next).toHaveLength(1)
    expect(next[0]).toMatchObject({ savedAt: 2000, video: { title: '更新后的标题' } })
  })

  it('keeps only the latest 50 successful records and excludes demos', () => {
    let entries = upsertHistory([], { ...video, isDemo: true }, 1000)
    expect(entries).toEqual([])
    for (let index = 0; index < 65; index += 1) entries = upsertHistory(entries, { ...video, sourceUrl: `https://example.com/${index}` }, 1000 + index)
    expect(entries).toHaveLength(HISTORY_LIMIT)
    expect(entries[0].video.sourceUrl).toBe('https://example.com/64')
    expect(entries.at(-1)?.video.sourceUrl).toBe('https://example.com/15')
  })

  it('uses server expiry when present and supports records without it', () => {
    expect(isHistoryExpired({ savedAt: 1000, video }, 1_800_999)).toBe(false)
    expect(isHistoryExpired({ savedAt: 1000, video }, 1_801_000)).toBe(true)
    expect(isHistoryExpired({ savedAt: 1000, video: { ...video, expiresAt: 1500 } }, 1500)).toBe(true)
  })

  it.each([null, '', 'broken json', '{}', '{"version":2,"entries":[]}', '{"version":1,"entries":null}'])('handles missing or corrupted storage: %s', value => {
    expect(deserializeHistory(value)).toEqual([])
  })

  it('drops unsafe URLs and invalid dates and strips unrelated stored fields', () => {
    const raw = JSON.stringify({ version: 1, entries: [
      { savedAt: 1000, video: { ...video, apiKey: 'must-not-persist' } },
      { savedAt: 2000, video: { ...video, sourceUrl: 'javascript:alert(1)' } },
      { savedAt: 3000, video: { ...video, videoUrl: 'https://external.example/video' } },
      { savedAt: 1e100, video },
    ] })
    const entries = deserializeHistory(raw)
    expect(entries).toHaveLength(1)
    expect(JSON.stringify(entries)).not.toContain('must-not-persist')
    expect(entries[0].video.sourceUrl).toBe(video.sourceUrl)
  })
})
