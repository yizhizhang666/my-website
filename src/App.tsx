import { ArrowDownToLine, ArrowUpRight, Check, ChevronRight, Clipboard, Heart, History, Link2, MonitorSmartphone, Plus, Sparkles } from 'lucide-react'
import type { MouseEvent } from 'react'
import { Brand } from './components/Brand'
import { HeroArt } from './components/HeroArt'
import { VideoExtractor } from './components/VideoExtractor'
import { usePageNavigation, type AppPage } from './lib/use-page-navigation'
import { isStaticSite } from './lib/site'

const steps = [
  { icon: Clipboard, title: '复制视频链接', description: '找到心动的视频，点击分享，复制链接。', color: 'peach' },
  { icon: Link2, title: '粘贴，一键提取', description: '把链接放进输入框，剩下的交给咩咩羊。', color: 'rose' },
  { icon: ArrowDownToLine, title: '保存喜欢的瞬间', description: '预览提取结果，把喜欢的视频留在身边。', color: 'lavender' },
]

const questions = [
  { title: '在哪里复制视频链接？', answer: '打开原视频，点击「分享」按钮，再选择「复制链接」。如果复制的内容包含文字和链接，可以整段粘贴到输入框，咩咩羊会自动识别其中的链接。' },
  { title: '手机和电脑都可以使用吗？', answer: '可以。咩咩羊会根据屏幕大小自动调整布局，直接用浏览器打开就能操作，无需额外安装应用。若浏览器无法读取剪贴板，长按输入框或使用 Ctrl / ⌘ + V 手动粘贴即可。' },
  { title: '现在可以提取和下载真实视频吗？', answer: isStaticSite() ? '这个 GitHub Pages 网站目前用于静态展示，可以体验界面和本地示例。真实视频提取及下载需要单独部署解析后端后才能启用，网页不会向访问者索取 API 密钥。' : '填写本地密钥后，粘贴公开的视频分享链接并点击「提取视频」，即可请求解析并预览、下载返回的视频、封面或图集。平台支持情况以实际解析结果为准；私密、失效或不受支持的链接可能无法解析。「体验示例」只展示本地效果，不产生解析费用。' },
]

export default function App() {
  const { page, navigate } = usePageNavigation()
  function follow(event: MouseEvent<HTMLAnchorElement>, destination: AppPage, target?: string) {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    navigate(destination, target)
  }

  return (
    <div className="site-shell" id="app-top">
      <a className="skip-link" href="#extract" onClick={event => follow(event, 'extract', 'extract')}>跳转到视频提取</a>
      <header className="site-header">
        <div className="header-inner">
          <a className="brand-link" href="#extract" onClick={event => follow(event, 'extract')} aria-label="咩咩羊首页"><Brand /></a>
          <nav className="main-nav" aria-label="主导航">
            <a href="#extract" className={`nav-link ${page === 'extract' ? 'is-active' : ''}`} aria-current={page === 'extract' ? 'page' : undefined} onClick={event => follow(event, 'extract')}><span className="nav-dot" />视频提取</a>
            <a href="#history" className={`nav-link ${page === 'history' ? 'is-active' : ''}`} aria-current={page === 'history' ? 'page' : undefined} onClick={event => follow(event, 'history')}><History size={14} strokeWidth={1.7} />历史记录</a>
          </nav>
          <div className="header-note"><MonitorSmartphone size={16} strokeWidth={1.6} /><span>随时随地，轻松保存</span></div>
        </div>
      </header>

      <main className={page === 'history' ? 'history-page' : 'extract-page'}>
        <section className="hero" aria-labelledby="hero-title" hidden={page !== 'extract'}>
          <HeroArt />
          <div className="hero-copy">
            <div className="hero-eyebrow"><Sparkles size={14} strokeWidth={1.7} /><span>让每一份喜欢，都有迹可存</span></div>
            <h1 id="hero-title">喜欢的视频，<br /><span className="hero-highlight">轻松存下来。<svg viewBox="0 0 390 16" preserveAspectRatio="none" aria-hidden="true"><path d="M6 11C94 0 261 0 383 8" /></svg></span></h1>
            <p className="hero-description">复制、粘贴、提取。把那些心动的瞬间，好好留住。</p>
          </div>
          <span className="hero-speck speck-one" aria-hidden="true">✦</span>
          <span className="hero-speck speck-two" aria-hidden="true">+</span>
        </section>

        <section className="history-intro content-width" aria-labelledby="history-page-title" hidden={page !== 'history'}>
          <div><span className="history-page-eyebrow"><History size={15} />每一次喜欢，都有迹可寻</span><h1 id="history-page-title">我的提取记录</h1><p>找到上次的片段，继续查看、下载，或一键重新提取。</p></div>
          <a href="#extract" className="primary-button" onClick={event => follow(event, 'extract', 'extract')}><Plus size={16} />提取新视频</a>
        </section>

        <div className={`extract-section ${page === 'history' ? 'history-section' : ''}`} id="extract">
          <VideoExtractor page={page} onNavigate={navigate} />
          <div className="benefits" aria-label="使用特点" hidden={page !== 'extract'}>
            <span><Check size={14} />无需安装</span>
            <span><Check size={14} />操作简单</span>
            <span><MonitorSmartphone size={15} />手机电脑都能用</span>
          </div>
        </div>

        <section className="how-section content-width" id="how-it-works" aria-labelledby="how-title" hidden={page !== 'extract'}>
          <div className="section-heading"><span className="section-eyebrow">HOW IT WORKS</span><h2 id="how-title">留住喜欢，只需要三步<span className="heading-spark" aria-hidden="true">✳</span></h2><p>少一点复杂，多一点轻松。</p></div>
          <div className="steps-grid">
            {steps.map(({ icon: Icon, title, description, color }, index) => (
              <article className={`step-card step-${color}`} key={title}>
                <div className="step-top"><div className="step-icon"><Icon size={23} strokeWidth={1.65} /></div><span className="step-number" aria-hidden="true">0{index + 1}</span></div>
                <h3>{title}</h3><p>{description}</p>
                {index < 2 && <ChevronRight className="step-connector" size={20} strokeWidth={1.5} aria-hidden="true" />}
              </article>
            ))}
          </div>
        </section>

        <section className="faq-section content-width" id="faq" aria-labelledby="faq-title" hidden={page !== 'extract'}>
          <div className="faq-intro"><span className="section-eyebrow">A LITTLE HELP</span><h2 id="faq-title">你可能还想知道</h2><p>让每一次保存，都简单一点。</p><div className="faq-doodle" aria-hidden="true"><span>?</span><Sparkles size={24} /></div></div>
          <div className="faq-list">
            {questions.map(({ title, answer }) => <details className="faq-item" key={title}><summary>{title}<Plus size={17} aria-hidden="true" /></summary><p>{answer}</p></details>)}
          </div>
        </section>

        <div className="closing-note" hidden={page !== 'extract'}><Heart size={14} strokeWidth={1.5} /><span>为每一份小小的喜欢，留一个位置。</span></div>
      </main>

      <footer className="site-footer"><div className="footer-inner"><Brand compact /><p>留住灵感，也留住喜欢。</p><a href="#extract" onClick={event => follow(event, 'extract', 'extract')}>回到提取<ArrowUpRight size={14} /></a></div></footer>
    </div>
  )
}
