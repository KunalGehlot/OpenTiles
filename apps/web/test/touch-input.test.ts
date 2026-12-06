// The on-screen and computer keys: a key pressed before sound has started waits for it, and its
// release waits with it.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TouchInput } from '../src/input/touch-input';

function keys() {
  const input = new TouchInput();
  const log: string[] = [];
  input.onNote = (e) => log.push(`on ${e.pitch}`);
  input.onRelease = (pitch) => log.push(`off ${pitch}`);
  return { input, log };
}

describe('touch input', () => {
  it('plays at once when nothing has to start first', () => {
    const { input, log } = keys();
    input.press(60);
    input.release(60);
    expect(log).toEqual(['on 60', 'off 60']);
  });

  it('holds a key and its release until sound has started, even a quick tap', async () => {
    const { input, log } = keys();
    let started = () => {};
    const sound = new Promise<void>((resolve) => (started = resolve));
    input.waitFor = () => sound;
    input.press(60);
    input.release(60);
    expect(log).toEqual([]);
    started();
    await new Promise((r) => setTimeout(r, 0));
    expect(log).toEqual(['on 60', 'off 60']);
  });

  it('keeps the order of keys pressed while waiting, a repeated key included', async () => {
    const { input, log } = keys();
    let started = () => {};
    const sound = new Promise<void>((resolve) => (started = resolve));
    input.waitFor = () => sound;
    input.press(64);
    input.release(64);
    input.press(64);
    input.release(64);
    input.press(65);
    started();
    await new Promise((r) => setTimeout(r, 0));
    expect(log).toEqual(['on 64', 'off 64', 'on 64', 'off 64', 'on 65']);
    input.waitFor = () => null;
    input.release(65);
    expect(log.at(-1)).toBe('off 65');
  });

  it('plays the key when sound fails to start', async () => {
    const { input, log } = keys();
    const failed = Promise.reject(new Error('no audio'));
    input.waitFor = () => failed;
    input.press(62);
    await failed.catch(() => {});
    await new Promise((r) => setTimeout(r, 0));
    expect(log).toEqual(['on 62']);
    input.release(62);
    expect(log).toEqual(['on 62', 'off 62']);
  });
});

describe('the computer keyboard', () => {
  /** A window that delivers key events and focus loss, as the browser's does. */
  function typing() {
    const win = Object.assign(new EventTarget(), { closest: () => null });
    vi.stubGlobal('window', win);
    const { input, log } = keys();
    void input.start();
    const key = (type: 'keydown' | 'keyup', code: string) =>
      win.dispatchEvent(
        Object.assign(new Event(type), {
          code,
          repeat: false,
          metaKey: false,
          ctrlKey: false,
          altKey: false,
        }),
      );
    return { win, input, log, key };
  }
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lets go of the note a key played, even after the octave changed', () => {
    const { input, log, key } = typing();
    key('keydown', 'KeyA');
    key('keydown', 'KeyX'); // an octave up
    key('keyup', 'KeyA');
    expect(log).toEqual(['on 60', 'off 60']);
    key('keydown', 'KeyA');
    expect(log.at(-1)).toBe('on 72');
    input.stop();
  });

  it('lets go of held keys when the window loses focus, and plays them again after', () => {
    const { win, input, log, key } = typing();
    key('keydown', 'KeyA');
    key('keydown', 'KeyD');
    // Cmd-Tab: the keyups go to another app.
    win.dispatchEvent(new Event('blur'));
    expect(log).toEqual(['on 60', 'on 64', 'off 60', 'off 64']);
    key('keyup', 'KeyA'); // a late keyup releases nothing twice
    key('keydown', 'KeyA');
    expect(log).toEqual(['on 60', 'on 64', 'off 60', 'off 64', 'on 60']);
    input.stop();
  });

  it('releaseAll lets go of every held key once', () => {
    const { input, log, key } = typing();
    key('keydown', 'KeyS');
    input.releaseAll();
    input.releaseAll();
    expect(log).toEqual(['on 62', 'off 62']);
    input.stop();
  });
});
