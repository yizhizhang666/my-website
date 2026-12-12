import { useEffect, useState } from 'react'
import { ArrowRight, Clock3, History, Image, RotateCcw, Search, Trash2, Undo2 } from 'lucide-react'
import { HISTORY_LIMIT, isHistoryExpired, type VideoHistoryEntry } from '../lib/video-history'

interface Props {
  entries: VideoHistoryEntry[]
  busy: boolean
  storageWarning: string
  onOpen: (entry: VideoHistoryEntry) => void
  onRemove: (sourceUrl: string) => void
  onRestore: (entry: VideoHistoryEntry) => void
  onClear: () => void
}

const dateFormat = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
})

export function VideoHistory({ entries, busy, storageWarning, onOpen, onRemove, onRestore, onClear }: Props) {
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState(false)
  const [confirmClear, setConfirmClear] = useState(false)
  const [removed, setRemoved] = useState<VideoHistoryEntry | null>(null)
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!entries.length) return
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [entries.length])

  const needle = query.trim().toLocaleLowerCase()
  const matches = entries.filter(entry => `${entry.video.title} ${entry.video.sourceUrl}`.toLocaleLowerCase().includes(needle))
  const visible = expanded || needle ? matches : matches.slice(0, 5)

  return <section className="history-card" id="history" aria-labelledby="history-title">
    <div className="history-heading"><div><History size={18} /><h2 id="history-title">提取历史</h2><span>{entries.length} 条记录</span></div>
      {!!entries.length && <button type="button" className="history-text-button" aria-label="清空历史记录" disabled={busy} onClick={() => setConfirmClear(true)}><Trash2 size={14} />清空</button>}
    </div>
    <p className="history-note">最近 {HISTORY_LIMIT} 条成功记录，仅保存在当前浏览器。随时回来，接着上次的喜欢。</p>
    {storageWarning && <p className="history-warning" role="status">{storageWarning}</p>}
    {confirmClear && <div className="history-confirm" role="group" aria-label="确认清空历史记录"><p>清空全部 {entries.length} 条记录？此操作无法撤销。</p><div><button type="button" className="secondary-button" aria-label="取消清空" onClick={() => setConfirmClear(false)}>取消</button><button type="button" className="secondary-button history-danger" disabled={busy} onClick={() => { onClear(); setConfirmClear(false); setRemoved(null); setQuery('') }}>确认清空</button></div></div>}
    {removed && <div className="history-undo" role="status"><span>已删除一条记录</span><button type="button" className="history-text-button" onClick={() => { onRestore(removed); setRemoved(null) }}><Undo2 size={14} />撤销删除</button></div>}
    {!!entries.length && <label className="history-search"><Search size={16} /><input type="search" aria-label="搜索提取历史" placeholder="搜索标题或链接…" maxLength={200} value={query} onChange={event => setQuery(event.target.value)} /></label>}
    {!entries.length ? <div className="history-empty"><History size={29} strokeWidth={1.3} /><h3>还没有提取记录</h3><p>成功提取后，标题、链接和时间会自动留在这里。</p></div> : !matches.length ? <div className="history-empty"><Search size={26} /><h3>没有找到匹配记录</h3><p>换个标题关键词或链接试试。</p></div> : <ul className="history-list">
      {visible.map(entry => {
        const expired = isHistoryExpired(entry, Math.max(now, Date.now()))
        const { video } = entry
        return <li key={video.sourceUrl} className="history-item">
          <div className="history-thumbnail">{!expired && (video.coverUrl || video.images?.[0]?.previewUrl)
            ? <img src={video.coverUrl || video.images![0].previewUrl} alt="" loading="lazy" onError={event => { event.currentTarget.style.visibility = 'hidden' }} />
            : video.videoUrl ? <History size={22} /> : <Image size={22} />}</div>
          <div className="history-item-content"><h3>{video.title}</h3><p className="history-source" title={video.sourceUrl}>{video.sourceUrl}</p>
            <div className="history-meta"><span>{video.videoUrl ? '视频' : '图集'}</span><time dateTime={new Date(entry.savedAt).toISOString()}><Clock3 size={12} />{dateFormat.format(entry.savedAt)}</time><span className={expired ? 'history-expired' : 'history-ready'}>{expired ? '需重新提取' : '可查看结果'}</span></div>
          </div>
          <div className="history-item-actions"><button type="button" className="secondary-button" disabled={busy} aria-label={`${expired ? '重新提取' : '查看结果'}：${video.title}`} onClick={() => onOpen(entry)}>{expired ? <RotateCcw size={14} /> : <ArrowRight size={14} />}{expired ? '重新提取' : '查看结果'}</button><button type="button" className="history-delete" aria-label={`删除记录：${video.title}`} title="删除记录" disabled={busy} onClick={() => { onRemove(video.sourceUrl); setRemoved(entry) }}><Trash2 size={15} /></button></div>
        </li>
      })}
    </ul>}
    {!needle && matches.length > 5 && <button type="button" className="history-expand" onClick={() => setExpanded(!expanded)}>{expanded ? '收起记录' : `查看全部 ${matches.length} 条记录`}</button>}
    {!!entries.length && <p className="history-footnote">查看已有结果不会重新解析；资源过期后，点击「重新提取」会再次调用解析服务。</p>}
  </section>
}
