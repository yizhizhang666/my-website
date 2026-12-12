import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEMO_SHARE_TEXT, extractUrl, extractDemoVideo } from './video';

describe('extractUrl', () => {
  it('accepts a raw HTTP or HTTPS link and preserves its query and hash', () => {
    expect(extractUrl('  https://example.com/video/42?from=share&x=1#clip  ')).toBe(
      'https://example.com/video/42?from=share&x=1#clip',
    );
    expect(extractUrl('http://example.com/video/42')).toBe('http://example.com/video/42');
  });

  it.each([
    ['复制这条文案 https://v.douyin.com/abc123/，打开应用看看。', 'https://v.douyin.com/abc123/'],
    ['看看「https://example.com/video/42」！', 'https://example.com/video/42'],
    ['【分享】（https://example.com/video/42）。', 'https://example.com/video/42'],
    ['"https://example.com/video/42".', 'https://example.com/video/42'],
    ['[https://example.com/video/42].', 'https://example.com/video/42'],
    ['(https://example.com/video/42)!', 'https://example.com/video/42'],
  ])('removes surrounding share punctuation from %s', (input, expected) => {
    expect(extractUrl(input)).toBe(expected);
  });

  it('preserves balanced parentheses that belong to a URL path', () => {
    expect(extractUrl('(https://example.com/video_(demo)).')).toBe(
      'https://example.com/video_(demo)',
    );
  });

  it('selects the first valid link when a share message contains two links', () => {
    expect(extractUrl('先看 https://example.com/first，再看 https://example.com/second')).toBe(
      'https://example.com/first',
    );
  });

  it('skips an incomplete candidate and uses the next valid link', () => {
    expect(extractUrl('无效 https:// ，有效 https://example.com/video')).toBe(
      'https://example.com/video',
    );
  });

  it.each(['', '只有一段分享文案', 'javascript:alert(1)', 'data:text/plain,hello', 'ftp://example.com/video', 'https://'])(
    'returns null when no valid HTTP link exists in %s',
    (input) => {
      expect(extractUrl(input)).toBeNull();
    },
  );
});

describe('extractDemoVideo', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('explains that an empty submission needs a link or share message', async () => {
    await expect(extractDemoVideo(' \n\t ')).rejects.toThrow(/请先粘贴.*链接.*分享文案/);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('explains how to fix share text without a valid link', async () => {
    await expect(extractDemoVideo('这段分享文案没有链接')).rejects.toThrow(/未找到有效链接.*https?:\/\//);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('returns a labeled local demo after the simulated delay without a network request', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Unexpected network request'));
    let finished = false;
    const pending = extractDemoVideo(DEMO_SHARE_TEXT).then((video) => {
      finished = true;
      return video;
    });

    await vi.advanceTimersByTimeAsync(1099);
    expect(finished).toBe(false);
    await vi.advanceTimersByTimeAsync(1);

    await expect(pending).resolves.toEqual({
      id: 'qingcun-demo',
      title: '把日子过成喜欢的样子',
      creator: '咩咩羊 · 灵感片段',
      duration: '00:18',
      coverUrl: '/images/demo-cover.svg',
      sourceUrl: 'https://example.com/qingcun/demo',
      isDemo: true,
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps the submitted link as the demo source URL', async () => {
    const pending = extractDemoVideo('分享给你：https://example.org/a?clip=2。');
    await vi.runAllTimersAsync();
    await expect(pending).resolves.toMatchObject({
      sourceUrl: 'https://example.org/a?clip=2',
      isDemo: true,
    });
  });

  it('rejects an already canceled request with AbortError without starting a timer', async () => {
    const controller = new AbortController();
    controller.abort();

    await expect(extractDemoVideo(DEMO_SHARE_TEXT, controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('cancels a pending request and releases its timer and abort listener', async () => {
    const controller = new AbortController();
    const removeListener = vi.spyOn(controller.signal, 'removeEventListener');
    const pending = extractDemoVideo(DEMO_SHARE_TEXT, controller.signal);
    const outcome = pending.then(
      (video) => ({ video }),
      (error: unknown) => ({ error }),
    );
    await vi.advanceTimersByTimeAsync(400);
    controller.abort();

    expect(await outcome).toMatchObject({ error: { name: 'AbortError' } });
    expect(vi.getTimerCount()).toBe(0);
    expect(removeListener).toHaveBeenCalledWith('abort', expect.any(Function));
  });

  it('removes the abort listener after successful completion', async () => {
    const controller = new AbortController();
    const removeListener = vi.spyOn(controller.signal, 'removeEventListener');
    const pending = extractDemoVideo(DEMO_SHARE_TEXT, controller.signal);
    await vi.runAllTimersAsync();

    await expect(pending).resolves.toMatchObject({ isDemo: true });
    expect(removeListener).toHaveBeenCalledWith('abort', expect.any(Function));
    expect(vi.getTimerCount()).toBe(0);
  });
});
