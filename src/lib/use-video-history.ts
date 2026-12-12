import { useEffect, useRef, useState } from 'react'
import { deserializeHistory, HISTORY_KEY, upsertHistory, type VideoHistoryEntry } from './video-history'
import type { VideoData } from './video-types'

export function useVideoHistory() {
  const [entries, setEntries] = useState<VideoHistoryEntry[]>(() => {
    try { return deserializeHistory(localStorage.getItem(HISTORY_KEY)) } catch { return [] }
  })
  const current = useRef(entries)
  const [storageWarning, setStorageWarning] = useState('')

  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key !== HISTORY_KEY && event.key !== null) return
      current.current = deserializeHistory(event.key === null ? null : event.newValue)
      setEntries(current.current)
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])

  function update(next: VideoHistoryEntry[]) {
    current.current = next
    setEntries(next)
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify({ version: 1, entries: next }))
      setStorageWarning('')
    } catch {
      setStorageWarning('浏览器无法保存历史记录，本次记录仅在当前页面保留。')
    }
  }

  return {
    entries, storageWarning,
    add(video: VideoData) {
      if (!video.isDemo) update(upsertHistory(current.current, video))
    },
    remove(sourceUrl: string) { update(current.current.filter(entry => entry.video.sourceUrl !== sourceUrl)) },
    clear() { update([]) },
    restore(entry: VideoHistoryEntry) {
      if (!current.current.some(item => item.video.sourceUrl === entry.video.sourceUrl)) {
        update(upsertHistory(current.current, entry.video, entry.savedAt))
      }
    },
    expire(sourceUrl: string) {
      update(current.current.map(entry => entry.video.sourceUrl === sourceUrl
        ? { ...entry, video: { ...entry.video, expiresAt: Date.now() - 1 } } : entry))
    },
  }
}
