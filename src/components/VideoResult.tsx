import { useEffect, useRef } from 'react'
import { ArrowDownToLine, Check, Clock3, Image, RotateCcw } from 'lucide-react'
import type { VideoData } from '../lib/video'
import assets from '../generated/ui-assets.json'
import { publicAsset } from '../lib/site'

interface VideoResultProps {
  video: VideoData
  onReset: () => void
  onDownload: () => void
}

export function VideoResult({ video, onReset, onDownload }: VideoResultProps) {
  const headingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true })
    headingRef.current?.scrollIntoView({ behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'nearest' })
  }, [video.id])

  const cover = video.isDemo ? (assets.cover ? publicAsset(assets.cover) : video.coverUrl) : video.coverUrl || video.images?.[0]?.previewUrl

  return <section className="result-card" aria-labelledby="result-title">
    <div className="result-heading"><div><span className="success-icon"><Check size={15} /></span><h2 ref={headingRef} id="result-title" tabIndex={-1}>提取完成</h2></div><span className="result-demo-label">{video.isDemo ? '示例视频' : video.videoUrl ? '视频' : '图集'}</span></div>
    <div className="result-content">
      <div className="result-cover">{cover ? <img src={cover} alt={video.isDemo ? '示例视频封面' : `${video.title}的封面`} width="720" height="900" onError={event => { event.currentTarget.style.visibility = 'hidden' }} /> : <Image className="cover-placeholder" size={28} />}<span><Image size={11} />{cover ? '封面预览' : '暂无封面'}</span></div>
      <div className="result-description"><span className="result-overline">A LITTLE MOMENT, JUST FOR YOU</span><h3>{video.title}</h3>{video.creator && <p>{video.creator}</p>}{video.description && <p className="video-caption">{video.description}</p>}{video.duration && <span className="duration"><Clock3 size={13} />{video.duration}{video.isDemo ? ' · 示例时长' : ''}</span>}<div className="result-buttons">{video.isDemo ? <button type="button" className="primary-button" onClick={onDownload}><ArrowDownToLine size={17} />下载视频</button> : video.downloadUrl && <a className="primary-button" href={video.downloadUrl} download><ArrowDownToLine size={17} />下载视频</a>}{!video.isDemo && video.coverDownloadUrl && <a className="secondary-button" href={video.coverDownloadUrl} download><Image size={15} />下载封面</a>}<button type="button" className="secondary-button" onClick={onReset}><RotateCcw size={15} />重新提取</button></div></div>
    </div>
    {!video.isDemo && video.videoUrl && <video className="video-preview" src={video.videoUrl} poster={video.coverUrl || undefined} controls preload="none" playsInline />}
    {!video.isDemo && !!video.images?.length && <div className="result-images">{video.images.map((item, index) => <figure key={item.previewUrl}><img src={item.previewUrl} alt={`图片 ${index + 1}`} loading="lazy" /><figcaption><a className="secondary-button" href={item.downloadUrl} download><ArrowDownToLine size={15} />下载图片 {index + 1}</a></figcaption></figure>)}</div>}
    <p className="result-footnote">{video.isDemo ? '这是本地示例素材，用于预览界面效果，不会调用解析接口或产生解析费用。' : '下载链接保留 30 分钟，过期后请重新提取。若下载失败，请检查原内容是否仍公开可用。'}</p>
  </section>
}
