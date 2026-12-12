import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowRight, Check, Clipboard, History, Info, Link2, LoaderCircle, Sparkles, WandSparkles, X } from 'lucide-react'
import { DEMO_SHARE_TEXT, extractDemoVideo, extractVideo, type VideoData } from '../lib/video'
import { VideoResult } from './VideoResult'
import { VideoHistory } from './VideoHistory'
import { useVideoHistory } from '../lib/use-video-history'
import { isHistoryExpired, type VideoHistoryEntry } from '../lib/video-history'
import type { AppPage } from '../lib/use-page-navigation'
import { isStaticSite } from '../lib/site'

interface Props {
  page: AppPage
  onNavigate: (page: AppPage, scrollTo?: string) => void
}

export function VideoExtractor({ page, onNavigate }: Props) {
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<VideoData | null>(null)
  const [notice, setNotice] = useState('')
  const [checkingHistory, setCheckingHistory] = useState(false)
  const history = useVideoHistory()
  const busy = loading || checkingHistory
  const fieldRef = useRef<HTMLTextAreaElement>(null)
  const pendingRef = useRef<AbortController | null>(null)
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const revisionRef = useRef(0)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      pendingRef.current?.abort()
      if (noticeTimer.current) clearTimeout(noticeTimer.current)
    }
  }, [])

  function notify(message: string) {
    if (noticeTimer.current) clearTimeout(noticeTimer.current)
    setNotice(message)
    noticeTimer.current = setTimeout(() => setNotice(''), 5000)
  }

  function changeInput(value: string) {
    revisionRef.current += 1
    pendingRef.current?.abort()
    pendingRef.current = null
    setInput(value)
    setLoading(false)
    setCheckingHistory(false)
    setResult(null)
    setError('')
    setNotice('')
  }

  function reset() {
    changeInput('')
    fieldRef.current?.focus()
  }

  async function paste() {
    const revision = ++revisionRef.current
    try {
      if (!navigator.clipboard?.readText) throw new Error('Clipboard unavailable')
      const text = await navigator.clipboard.readText()
      if (!mountedRef.current || revision !== revisionRef.current) return
      if (!text.trim()) {
        notify('剪贴板里还没有内容，试试手动粘贴吧。')
      } else {
        changeInput(text)
      }
    } catch {
      if (!mountedRef.current || revision !== revisionRef.current) return
      notify('浏览器暂时无法读取剪贴板，请长按输入框或使用 Ctrl / ⌘ + V 手动粘贴。')
    }
    if (mountedRef.current) fieldRef.current?.focus()
  }

  async function start(value: string, demo = false) {
    if (pendingRef.current) return
    revisionRef.current += 1
    const controller = new AbortController()
    pendingRef.current = controller
    setError('')
    setNotice('')
    setResult(null)
    setLoading(true)
    try {
      const video = await (demo ? extractDemoVideo : extractVideo)(value, controller.signal)
      if (!mountedRef.current || pendingRef.current !== controller) return
      setResult(video)
      history.add(video)
    } catch (cause) {
      if (!mountedRef.current || pendingRef.current !== controller || controller.signal.aborted) return
      setError(cause instanceof Error ? cause.message : '暂时无法提取，请检查链接后再试一次。')
      fieldRef.current?.focus()
    } finally {
      if (mountedRef.current && pendingRef.current === controller) {
        pendingRef.current = null
        setLoading(false)
      }
    }
  }

  function useExample() {
    changeInput(DEMO_SHARE_TEXT)
    void start(DEMO_SHARE_TEXT, true)
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    void start(input)
  }

  async function openHistory(entry: VideoHistoryEntry) {
    if (pendingRef.current) return
    changeInput(entry.video.sourceUrl)
    if (isHistoryExpired(entry)) {
      onNavigate('extract', 'extract')
      void start(entry.video.sourceUrl)
      return
    }
    const controller = new AbortController()
    pendingRef.current = controller
    setCheckingHistory(true)
    const timeout = setTimeout(() => controller.abort(), 8000)
    try {
      const path = entry.video.videoUrl || entry.video.images?.[0]?.previewUrl
      if (!path) throw new Error('这条记录没有可用的媒体，请重新提取。')
      const response = await fetch(path, { method: 'HEAD', cache: 'no-store', signal: controller.signal })
      if (!mountedRef.current || pendingRef.current !== controller) return
      if (response.status === 410) {
        history.expire(entry.video.sourceUrl)
        notify('原结果已失效，点击这条记录的「重新提取」即可，无需再次复制链接。')
      } else if (!response.ok) {
        throw new Error('暂时无法读取历史结果，请确认服务已启动后重试。')
      } else {
        setResult(entry.video)
        onNavigate('extract', 'result-title')
      }
    } catch (cause) {
      if (!mountedRef.current || pendingRef.current !== controller) return
      notify(controller.signal.aborted ? '读取历史结果超时，请稍后重试。' : cause instanceof Error ? cause.message : '无法读取历史结果，请稍后重试。')
    } finally {
      clearTimeout(timeout)
      if (mountedRef.current && pendingRef.current === controller) {
        pendingRef.current = null
        setCheckingHistory(false)
      }
    }
  }

  return <>
    <div hidden={page !== 'extract'}>
    <section className={`extract-card ${error ? 'has-error' : ''}`} aria-labelledby="extract-title">
      <div className="extract-card-heading"><label htmlFor="video-link" id="extract-title"><span className="small-link-icon"><Link2 size={18} strokeWidth={1.8} /></span>粘贴视频链接</label><span className="demo-badge"><span />{isStaticSite() ? '静态展示' : '视频解析'}</span></div>
      <form onSubmit={submit} noValidate>
        <div className={`input-wrap ${busy ? 'is-loading' : ''}`}>
          <Link2 className="input-link-icon" size={19} strokeWidth={1.6} aria-hidden="true" />
          <textarea ref={fieldRef} id="video-link" aria-label="视频链接或分享文案" aria-describedby={`link-help${error ? ' link-error' : ''}`} aria-invalid={Boolean(error)} value={input} onChange={event => changeInput(event.target.value)} placeholder="粘贴视频链接，或完整分享文案…" spellCheck={false} rows={3} />
          {input && <button type="button" className="clear-button" aria-label="清空链接" onClick={reset}><X size={16} /></button>}
          <button type="button" className="paste-button" onClick={() => void paste()}><Clipboard size={15} strokeWidth={1.7} />粘贴链接</button>
        </div>
        {error && <p className="input-error" id="link-error" role="alert"><Info size={15} />{error}</p>}
        <div className="input-actions"><p id="link-help"><Check size={14} />自动识别分享文案中的链接</p><button type="submit" className="primary-button extract-button" disabled={busy}>{busy ? <LoaderCircle className="spin" size={18} /> : <WandSparkles size={18} strokeWidth={1.65} />}<span>{checkingHistory ? '正在读取…' : loading ? '正在提取…' : '提取视频'}</span>{!busy && <ArrowRight size={17} strokeWidth={1.8} />}</button></div>
      </form>
      <div className="card-bottom"><span>还没准备好链接？</span><button type="button" className="example-button" onClick={useExample} disabled={busy}>体验示例<ArrowRight size={13} /></button><span className="card-bottom-spark" aria-hidden="true"><Sparkles size={15} /></span></div>
    </section>
    <p className="demo-note"><Info size={12} /><span>{isStaticSite() ? '当前为静态展示站 · 体验示例可用 · 真实解析需连接后端' : '支持公开分享链接 · 解析后可预览和下载 · 体验示例不发起解析'}</span></p>
    {result && page === 'extract' && <VideoResult video={result} onReset={reset} onDownload={() => notify('这是本地示例，仅供查看效果，不提供真实视频下载。')} />}
    <div className="history-shortcut"><History size={14} /><span>{history.entries.length ? `已保存 ${history.entries.length} 条提取记录` : '提取成功后会自动保存记录'}</span><button type="button" onClick={() => onNavigate('history')}>查看历史记录<ArrowRight size={13} /></button></div>
    </div>
    <div hidden={page !== 'history'}>
      <VideoHistory entries={history.entries} busy={busy} storageWarning={history.storageWarning} onOpen={entry => void openHistory(entry)} onRemove={history.remove} onRestore={history.restore} onClear={history.clear} />
    </div>
    {notice && <div className="toast" role="status"><Info size={18} /><p>{notice}</p><button type="button" aria-label="关闭提示" onClick={() => setNotice('')}><X size={16} /></button></div>}
  </>
}
