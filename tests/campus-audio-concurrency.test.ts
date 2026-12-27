// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest';

class FakeAudio {
  static instances: FakeAudio[] = [];
  paused = true;
  loop = false;
  preload = '';
  volume = 1;
  currentTime = 0;
  playbackRate = 1;
  play = vi.fn(() => { this.paused = false; return Promise.resolve(); });
  pause = vi.fn(() => { this.paused = true; });
  constructor(public src: string) { FakeAudio.instances.push(this); }
}
class FakeChannel {
  static instances: FakeChannel[] = [];
  listeners: Array<(event: { data: unknown }) => void> = [];
  posted: unknown[] = [];
  constructor(public name: string) { FakeChannel.instances.push(this); }
  postMessage(data: unknown) { this.posted.push(data); }
  addEventListener(_type: string, fn: (event: { data: unknown }) => void) { this.listeners.push(fn); }
  emit(data: unknown) { for (const fn of this.listeners) fn({ data }); }
}

afterEach(() => {
  FakeAudio.instances = [];
  FakeChannel.instances = [];
  Object.defineProperty(document, 'hidden', { configurable: true, value: false });
  vi.unstubAllGlobals();
  vi.resetModules();
});

it('pauses music in hidden tabs and arbitrates playback across concurrent tabs', async () => {
  vi.stubGlobal('Audio', FakeAudio);
  vi.stubGlobal('BroadcastChannel', FakeChannel);
  const { startCampusMusic } = await import('../src/campus-audio');
  startCampusMusic();
  const music = FakeAudio.instances[0];
  expect(music.play).toHaveBeenCalledOnce();
  const channel = FakeChannel.instances[0];
  expect(channel.name).toBe('chaozhou-campus-audio');

  // 后台标签页停止解码与播放
  Object.defineProperty(document, 'hidden', { configurable: true, value: true });
  document.dispatchEvent(new Event('visibilitychange'));
  expect(music.pause).toHaveBeenCalled();

  // 回到前台时声明所有权，其他标签页应让出播放
  Object.defineProperty(document, 'hidden', { configurable: true, value: false });
  document.dispatchEvent(new Event('visibilitychange'));
  expect(channel.posted.some(msg => (msg as { type?: string }).type === 'claim')).toBe(true);
  expect(music.play).toHaveBeenCalledTimes(2);

  channel.emit({ type: 'claim', tabId: 'another-tab' });
  expect(music.pause).toHaveBeenCalledTimes(2);
  channel.emit({ type: 'release', tabId: 'another-tab' });
  expect(music.play).toHaveBeenCalledTimes(3);
});
