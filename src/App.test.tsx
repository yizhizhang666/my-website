import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'

beforeEach(() => {
  window.history.replaceState(null, '', '#extract')
  localStorage.clear()
  vi.stubGlobal('fetch', vi.fn().mockImplementation((_url, init) => new Promise<Response>(resolve => {
    if (init?.method === 'HEAD') { resolve(new Response(null, { status: 204 })); return }
    setTimeout(() => resolve(new Response(JSON.stringify({ success: true, data: {
      id: 'test-video', title: '真实解析标题', isDemo: false,
      sourceUrl: 'https://example.com/submitted', coverUrl: '/api/video/media/cover',
      videoUrl: '/api/video/media/video', downloadUrl: '/api/video/media/video?download=1',
    } }))), 100)
  })))
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

function showHistory() {
  fireEvent.click(screen.getByRole('link', { name: '历史记录' }))
}

function showExtractor() {
  fireEvent.click(screen.getByRole('link', { name: '视频提取' }))
}

describe('咩咩羊视频提取', () => {
  it('separates extraction and history into two navigable screens without losing the draft', () => {
    render(<App />)
    fireEvent.change(screen.getByRole('textbox', { name: '视频链接或分享文案' }), { target: { value: 'https://example.com/draft' } })
    expect(screen.queryByRole('region', { name: '提取历史' })).not.toBeInTheDocument()
    showHistory()
    expect(window.location.hash).toBe('#history')
    expect(screen.getByRole('link', { name: '历史记录' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('region', { name: '提取历史' })).toBeVisible()
    expect(screen.queryByRole('textbox', { name: '视频链接或分享文案' })).not.toBeInTheDocument()
    showExtractor()
    expect(window.location.hash).toBe('#extract')
    expect(screen.getByRole('textbox', { name: '视频链接或分享文案' })).toHaveValue('https://example.com/draft')
  })

  it('opens the history screen directly and responds to browser hash navigation', () => {
    window.history.replaceState(null, '', '#history')
    render(<App />)
    expect(screen.getByRole('heading', { name: '我的提取记录' })).toBeVisible()
    expect(screen.queryByRole('textbox', { name: '视频链接或分享文案' })).not.toBeInTheDocument()
    act(() => { window.history.replaceState(null, '', '#extract'); window.dispatchEvent(new HashChangeEvent('hashchange')) })
    expect(screen.getByRole('textbox', { name: '视频链接或分享文案' })).toBeVisible()
  })

  it('keeps a pending extraction running when switching to history', async () => {
    vi.useFakeTimers()
    render(<App />)
    fireEvent.change(screen.getByRole('textbox', { name: '视频链接或分享文案' }), { target: { value: 'https://example.com/submitted' } })
    fireEvent.click(screen.getByRole('button', { name: '提取视频' }))
    showHistory()
    await act(async () => { await vi.advanceTimersByTimeAsync(101) })
    expect(screen.getByRole('region', { name: '提取历史' })).toHaveTextContent('真实解析标题')
    expect(window.location.hash).toBe('#history')
    showExtractor()
    expect(screen.getByRole('heading', { name: '提取完成' })).toBeVisible()
    expect(fetch).toHaveBeenCalledTimes(1)
  })
  it('shows the parsing entry point and rejects an empty submission', async () => {
    render(<App />)
    expect(screen.getByText('视频解析')).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: '提取视频' }))
    expect(screen.getByRole('alert')).toHaveTextContent('请先粘贴')
    expect(screen.queryByText('提取完成')).not.toBeInTheDocument()
  })

  it('rejects text without a valid link', async () => {
    render(<App />)
    await userEvent.type(screen.getByRole('textbox', { name: '视频链接或分享文案' }), '这段文字没有链接')
    await userEvent.click(screen.getByRole('button', { name: '提取视频' }))
    expect(screen.getByRole('alert')).toHaveTextContent('链接')
    expect(screen.queryByText('提取完成')).not.toBeInTheDocument()
  })

  it('shows a cancellable loading state and a clearly marked demo result', async () => {
    vi.useFakeTimers()
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: '体验示例' }))
    expect(screen.getByRole('button', { name: /正在提取/ })).toBeDisabled()
    await act(async () => { await vi.advanceTimersByTimeAsync(1500) })
    expect(screen.getByRole('heading', { name: '提取完成' })).toBeVisible()
    expect(screen.getByText('示例视频')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: '下载视频' }))
    expect(screen.getByRole('status')).toHaveTextContent('本地示例')
    expect(fetch).not.toHaveBeenCalled()
    showHistory()
    expect(screen.getByRole('region', { name: '提取历史' })).toHaveTextContent('0 条记录')
  })

  it('does not restore an old result after clearing a running request', async () => {
    vi.useFakeTimers()
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: '体验示例' }))
    fireEvent.click(screen.getByRole('button', { name: '清空链接' }))
    await act(async () => { await vi.advanceTimersByTimeAsync(2000) })
    expect(screen.queryByText('提取完成')).not.toBeInTheDocument()
    expect(screen.getByRole('textbox')).toHaveValue('')
    expect(screen.getByRole('button', { name: '提取视频' })).toBeEnabled()
  })

  it('invalidates an in-flight result when the input is edited', async () => {
    vi.useFakeTimers()
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: '体验示例' }))
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'https://example.com/new-video' } })
    await act(async () => { await vi.advanceTimersByTimeAsync(2000) })
    expect(screen.queryByText('提取完成')).not.toBeInTheDocument()
    expect(screen.getByRole('textbox')).toHaveValue('https://example.com/new-video')
  })

  it('offers manual pasting when clipboard access is unavailable', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined })
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: '粘贴链接' }))
    expect(await screen.findByRole('status')).toHaveTextContent('手动粘贴')
    expect(screen.getByRole('textbox')).toHaveFocus()
  })

  it('pastes only after an explicit click', async () => {
    const readText = vi.fn().mockResolvedValue('分享给你 https://example.com/hello')
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText } })
    render(<App />)
    expect(readText).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: '粘贴链接' }))
    expect(await screen.findByDisplayValue('分享给你 https://example.com/hello')).toBeVisible()
    expect(readText).toHaveBeenCalledOnce()
  })

  it('ignores an older clipboard response after submitting the current input', async () => {
    vi.useFakeTimers()
    let finishClipboard!: (value: string) => void
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText: () => new Promise<string>(resolve => { finishClipboard = resolve }) } })
    render(<App />)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'https://example.com/submitted' } })
    fireEvent.click(screen.getByRole('button', { name: '粘贴链接' }))
    fireEvent.click(screen.getByRole('button', { name: '提取视频' }))
    await act(async () => { finishClipboard('https://example.com/stale-clipboard') })
    expect(screen.getByRole('textbox')).toHaveValue('https://example.com/submitted')
    expect(screen.getByRole('button', { name: /正在提取/ })).toBeDisabled()
    await act(async () => { await vi.advanceTimersByTimeAsync(1500) })
    expect(screen.getByRole('heading', { name: '提取完成' })).toBeVisible()
  })

  it('ignores an older clipboard error after submitting', async () => {
    vi.useFakeTimers()
    let rejectClipboard!: (reason: Error) => void
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText: () => new Promise<string>((_resolve, reject) => { rejectClipboard = reject }) } })
    render(<App />)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'https://example.com/submitted' } })
    fireEvent.click(screen.getByRole('button', { name: '粘贴链接' }))
    fireEvent.click(screen.getByRole('button', { name: '提取视频' }))
    await act(async () => { rejectClipboard(new Error('Late clipboard denial')) })
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    await act(async () => { await vi.advanceTimersByTimeAsync(1500) })
    expect(screen.getByRole('heading', { name: '提取完成' })).toBeVisible()
  })

  it('keeps only the newest of two overlapping clipboard reads', async () => {
    const pendingReads: Array<(value: string) => void> = []
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText: () => new Promise<string>(resolve => pendingReads.push(resolve)) } })
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: '粘贴链接' }))
    fireEvent.click(screen.getByRole('button', { name: '粘贴链接' }))
    await act(async () => { pendingReads[0]('https://example.com/older') })
    expect(screen.getByRole('textbox')).toHaveValue('')
    await act(async () => { pendingReads[1]('https://example.com/latest') })
    expect(screen.getByRole('textbox')).toHaveValue('https://example.com/latest')
  })

  it('shows real media and downloads after one submission without using the demo cover', async () => {
    vi.useFakeTimers()
    render(<App />)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'https://example.com/submitted' } })
    fireEvent.click(screen.getByRole('button', { name: '提取视频' }))
    expect(screen.getByRole('button', { name: /正在提取/ })).toBeDisabled()
    await act(async () => { await vi.advanceTimersByTimeAsync(101) })
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(screen.getAllByText('真实解析标题')[0]).toBeVisible()
    expect(screen.queryByText('示例视频')).not.toBeInTheDocument()
    expect(screen.getByRole('img', { name: '真实解析标题的封面' })).toHaveAttribute('src', '/api/video/media/cover')
    expect(screen.getByRole('link', { name: '下载视频' })).toHaveAttribute('href', '/api/video/media/video?download=1')
  })

  it('shows missing-key guidance without creating a fake success result', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({
      success: false, error: { message: '请填写去水印密钥.local.txt' },
    }), { status: 503 })))
    render(<App />)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'https://example.com/video' } })
    fireEvent.click(screen.getByRole('button', { name: '提取视频' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('去水印密钥.local.txt')
    expect(screen.queryByRole('heading', { name: '提取完成' })).not.toBeInTheDocument()
    showHistory()
    expect(screen.getByRole('region', { name: '提取历史' })).toHaveTextContent('0 条记录')
  })

  it('keeps successful history across reloads and opens cached results without another parse', async () => {
    vi.useFakeTimers()
    const view = render(<App />)
    fireEvent.change(screen.getByRole('textbox', { name: '视频链接或分享文案' }), { target: { value: 'https://example.com/submitted' } })
    fireEvent.click(screen.getByRole('button', { name: '提取视频' }))
    await act(async () => { await vi.advanceTimersByTimeAsync(101) })
    showHistory()
    expect(screen.getByRole('region', { name: '提取历史' })).toHaveTextContent('真实解析标题')
    view.unmount()
    render(<App />)
    expect(screen.getByRole('region', { name: '提取历史' })).toHaveTextContent('真实解析标题')
    fireEvent.click(screen.getByRole('button', { name: '查看结果：真实解析标题' }))
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    expect(screen.getByRole('heading', { name: '提取完成' })).toBeVisible()
    expect(window.location.hash).toBe('#extract')
    expect(screen.queryByRole('region', { name: '提取历史' })).not.toBeInTheDocument()
    expect(vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1)
  })

  it('re-extracts an expired history link with one click and deduplicates the record', async () => {
    vi.useFakeTimers()
    localStorage.setItem('miemieyang.video-history.v1', JSON.stringify({ version: 1, entries: [{
      savedAt: Date.now() - 31 * 60_000,
      video: { id: 'old', title: '过期片段', isDemo: false, sourceUrl: 'https://example.com/submitted', coverUrl: '', videoUrl: '/api/video/media/old', downloadUrl: '/api/video/media/old?download=1' },
    }] }))
    render(<App />)
    showHistory()
    expect(screen.getByRole('region', { name: '提取历史' })).toHaveTextContent('需重新提取')
    fireEvent.click(screen.getByRole('button', { name: '重新提取：过期片段' }))
    await act(async () => { await vi.advanceTimersByTimeAsync(101) })
    expect(screen.getByRole('textbox', { name: '视频链接或分享文案' })).toHaveValue('https://example.com/submitted')
    showHistory()
    expect(screen.getByRole('region', { name: '提取历史' })).toHaveTextContent('1 条记录')
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('does not silently re-extract when a cached token was lost after a service restart', async () => {
    vi.useFakeTimers()
    render(<App />)
    fireEvent.change(screen.getByRole('textbox', { name: '视频链接或分享文案' }), { target: { value: 'https://example.com/submitted' } })
    fireEvent.click(screen.getByRole('button', { name: '提取视频' }))
    await act(async () => { await vi.advanceTimersByTimeAsync(101) })
    vi.mocked(fetch).mockResolvedValueOnce(new Response(null, { status: 410 }))
    showHistory()
    fireEvent.click(screen.getByRole('button', { name: '查看结果：真实解析标题' }))
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    expect(screen.getByRole('button', { name: '重新提取：真实解析标题' })).toBeVisible()
    expect(vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1)
  })

  it('searches history, requires confirmation before clearing, and can undo deletion', async () => {
    vi.useFakeTimers()
    render(<App />)
    fireEvent.change(screen.getByRole('textbox', { name: '视频链接或分享文案' }), { target: { value: 'https://example.com/submitted' } })
    fireEvent.click(screen.getByRole('button', { name: '提取视频' }))
    await act(async () => { await vi.advanceTimersByTimeAsync(101) })
    showHistory()
    fireEvent.change(screen.getByRole('searchbox', { name: '搜索提取历史' }), { target: { value: '没有这个标题' } })
    expect(screen.getByText('没有找到匹配记录')).toBeVisible()
    fireEvent.change(screen.getByRole('searchbox', { name: '搜索提取历史' }), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: '删除记录：真实解析标题' }))
    expect(screen.getByText('还没有提取记录')).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: '撤销删除' }))
    expect(screen.getByRole('button', { name: '查看结果：真实解析标题' })).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: '清空历史记录' }))
    fireEvent.click(screen.getByRole('button', { name: '取消清空' }))
    expect(screen.getByRole('button', { name: '查看结果：真实解析标题' })).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: '清空历史记录' }))
    fireEvent.click(screen.getByRole('button', { name: '确认清空' }))
    expect(screen.getByText('还没有提取记录')).toBeVisible()
  })

  it('keeps the successful result usable when browser storage is unavailable', async () => {
    vi.useFakeTimers()
    const save = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('Full', 'QuotaExceededError') })
    render(<App />)
    fireEvent.change(screen.getByRole('textbox', { name: '视频链接或分享文案' }), { target: { value: 'https://example.com/submitted' } })
    fireEvent.click(screen.getByRole('button', { name: '提取视频' }))
    await act(async () => { await vi.advanceTimersByTimeAsync(101) })
    expect(screen.getByRole('heading', { name: '提取完成' })).toBeVisible()
    showHistory()
    expect(screen.getByRole('region', { name: '提取历史' })).toHaveTextContent('本次记录仅在当前页面保留')
    expect(screen.getByRole('button', { name: '查看结果：真实解析标题' })).toBeVisible()
    save.mockRestore()
  })

  it('updates visible history when another tab clears the stored records', async () => {
    vi.useFakeTimers()
    render(<App />)
    fireEvent.change(screen.getByRole('textbox', { name: '视频链接或分享文案' }), { target: { value: 'https://example.com/submitted' } })
    fireEvent.click(screen.getByRole('button', { name: '提取视频' }))
    await act(async () => { await vi.advanceTimersByTimeAsync(101) })
    showHistory()
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: 'miemieyang.video-history.v1', newValue: null })) })
    expect(screen.getByRole('region', { name: '提取历史' })).toHaveTextContent('还没有提取记录')
  })
})
