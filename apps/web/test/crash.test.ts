import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { libraryNames } from '../src/crash/reporter';
import { buildScrubbedReport, coarsePlatform, scrubCrashText } from '../src/crash/scrub';
import { db } from '../src/storage/db';
import { addLibraryItem } from '../src/storage/library';

const ORIGIN = 'https://opentiles.example';

describe('crash report scrubbing', () => {
  it('removes library titles and file names, case-insensitively', () => {
    const out = scrubCrashText('Cannot render My Secret Waltz (my secret waltz.mid) after Waltz', {
      names: ['My Secret Waltz', 'my secret waltz.mid', 'Waltz'],
    });
    expect(out).not.toMatch(/secret/i);
    expect(out).not.toMatch(/waltz/i);
    expect(out).toContain('[title]');
  });

  it('removes file names it was not told about', () => {
    const out = scrubCrashText('Failed to parse lieblingslied.musicxml and Übung_2.mid');
    expect(out).not.toContain('lieblingslied');
    expect(out).not.toContain('Übung');
    expect(out).toContain('[file]');
  });

  it('removes ids from routes, query strings, fragments, blob and data URLs', () => {
    const out = scrubCrashText(
      `at ${ORIGIN}/#/practice/library/42 and ${ORIGIN}/?id=7#token=abc ` +
        'blob:https://opentiles.example/1b2c3d4e data:text/plain;base64,QUJD ' +
        '#/sign-in/AbCdEfGhIjKlMnOpQrStUvWx',
      { names: [] },
      ORIGIN,
    );
    expect(out).not.toContain('42');
    expect(out).not.toContain('id=7');
    expect(out).not.toContain('abc');
    expect(out).not.toContain('1b2c3d4e');
    expect(out).not.toContain('QUJD');
    expect(out).not.toContain('AbCdEfGh');
    expect(out).not.toContain(ORIGIN);
    expect(out).toContain('#/practice/library/[id]');
  });

  it('removes quoted text, email addresses and tokens', () => {
    const out = scrubCrashText(
      'Delete “Moonlight Medley”? failed for pianist@example.org with "Bearer abc.def" token=xyz',
    );
    expect(out).not.toContain('Moonlight');
    expect(out).not.toContain('pianist@example.org');
    expect(out).not.toContain('xyz');
    expect(out).not.toContain('abc.def');
  });

  it('keeps the useful part of a stack trace', () => {
    const stack =
      'TypeError: x is undefined\n' +
      `    at draw (${ORIGIN}/assets/index-B4x9.js:12:345)\n` +
      `    at loop (${ORIGIN}/assets/index-B4x9.js:20:1)`;
    const out = scrubCrashText(stack, { names: [] }, ORIGIN);
    expect(out).toContain('at draw (/assets/index-B4x9.js:12:345)');
    expect(out).toContain('TypeError: x is undefined');
  });

  it('builds a report with every text field scrubbed', () => {
    const error = new Error('Could not open “Secret Song” from secret-song.mxl');
    error.stack = `Error: Could not open Secret Song\n    at f (${ORIGIN}/#/practice/library/9)`;
    const report = buildScrubbedReport(
      error,
      { app: 'web', version: '0.1.0', platform: 'iOS / Safari', context: { kind: 'error' } },
      { names: ['Secret Song'] },
      ORIGIN,
    );
    const all = JSON.stringify(report);
    expect(all).not.toMatch(/secret/i);
    expect(all).not.toContain('/9');
    expect(report).toMatchObject({ app: 'web', version: '0.1.0', context: { kind: 'error' } });
  });

  it('matches a stored title whatever its case in the message', () => {
    // No quotes and no file extension, so only the title rule can remove it.
    const out = scrubCrashText('Cannot render MY SECRET WALTZ in bar 3, then my secret waltz', {
      names: ['My Secret Waltz'],
    });
    expect(out).toBe('Cannot render [title] in bar 3, then [title]');
  });

  it('removes the longer of two titles whole, in any order, and ignores empty names', () => {
    expect(
      scrubCrashText('Stuck on My Secret Waltz', { names: ['Waltz', 'My Secret Waltz'] }),
    ).toBe('Stuck on [title]');
    expect(scrubCrashText('abc', { names: ['', ' ', 'x'] })).toBe('abc');
    expect(
      scrubCrashText('Failed: C++ Étude (No. 1) [draft] here', {
        names: ['C++ Étude (No. 1) [draft]'],
      }),
    ).toBe('Failed: [title] here');
  });

  it('keeps a report within 1000 characters for the message and 8000 for the stack', () => {
    const error = new Error('word '.repeat(1000));
    error.stack = 'at frame '.repeat(2000);
    const report = buildScrubbedReport(error, { app: 'web', version: '1' }, { names: [] });
    expect(report.message.length).toBeLessThanOrEqual(1000);
    expect(report.message.length).toBeGreaterThan(900);
    expect(report.stack?.length).toBeLessThanOrEqual(8000);
    expect(report.stack?.length).toBeGreaterThan(7900);
  });

  // The message is cut to 1000 characters and the stack to 8000. Text cut there must still be
  // removed: a title, quoted text or a file name cut in two no longer matches as a whole, and its
  // first half must not be sent.
  const title = 'My Secret Waltz';
  const fill = (n: number) => 'ab '.repeat(Math.ceil(n / 3)).slice(0, n);
  const report = (message: string, stack?: string) => {
    const error = new Error(message);
    error.stack = stack ?? 'Error\n    at f (/assets/index.js:1:1)';
    return buildScrubbedReport(error, { app: 'web', version: '1' }, { names: [title] });
  };

  it('leaves no part of a title cut at the end of the message', () => {
    // `Error: ` comes first, so the message starts at character 7.
    for (let start = 1000 - 7 - title.length; start <= 1000 - 7; start += 1) {
      const message = report(`${fill(start)}${title} and more`).message;
      expect(message, `title at ${start}`).not.toMatch(/\bM(y( S(e(c(r(et?)?)?)?)?)?)?$/);
      expect(message, `title at ${start}`).not.toMatch(/secr|waltz/i);
    }
  });

  it('leaves no part of a title cut at the end of the stack', () => {
    for (let start = 8000 - title.length; start <= 8000; start += 1) {
      const stack = report('x', `${fill(start)}${title} and more`).stack ?? '';
      expect(stack, `title at ${start}`).not.toMatch(/\bM(y( S(e(c(r(et?)?)?)?)?)?)?$/);
      expect(stack, `title at ${start}`).not.toMatch(/secr|waltz/i);
    }
  });

  it('leaves no part of quoted text or a file name cut at the end of the message', () => {
    for (let start = 1000 - 7 - 20; start <= 1000 - 7; start += 1) {
      const quoted = report(`${fill(start)}“Moonlight Medley” and more`).message;
      expect(quoted, `quote at ${start}`).not.toMatch(/moonl|medl/i);
      const file = report(`${fill(start)}lieblingslied.musicxml and more`).message;
      expect(file, `file at ${start}`).not.toMatch(/liebl/i);
    }
  });

  it('leaves nothing split where a very long message is first shortened', () => {
    // Most of the start is one long data URL, which becomes "[data-url]"; text far past character
    // 1000 then moves up into what is sent. The scrub reads 2000 characters of a long message.
    const dataUrl = `data:text/plain;base64,${'QUJD'.repeat(400)}`;
    for (let cut = 1500; cut <= 2600; cut += 1) {
      const start = cut - dataUrl.length - 1;
      if (start < 0) continue;
      for (const secret of [title, '“Moonlight Medley”', 'lieblingslied.musicxml']) {
        const message = report(`${dataUrl} ${fill(start)}${secret} ${fill(5000)}`).message;
        expect(message, `${secret} at ${cut}`).not.toMatch(/\bM(y( S(e(c(r(et?)?)?)?)?)?)?\b/);
        expect(message, `${secret} at ${cut}`).not.toMatch(/secr|waltz|moonl|medl|liebl/i);
        // What comes before is kept.
        expect(message, `${secret} at ${cut}`).toMatch(/^Error: \[data-url\] /);
        const read = 2000 - 'Error: '.length - dataUrl.length - 1;
        expect(message.length).toBeGreaterThanOrEqual(
          'Error: [data-url] '.length + Math.min(start, read) - 20,
        );
      }
    }
  });

  it('stays fast on a very long message and stack', () => {
    // A long run of file-name characters is the slow case for the file-name pattern.
    const long = new Error('a'.repeat(200_000));
    long.stack = 'b'.repeat(200_000);
    const t0 = performance.now();
    const r = buildScrubbedReport(long, { app: 'web', version: '1' }, { names: [title] });
    expect(performance.now() - t0).toBeLessThan(2000);
    // The run is one long id; a report is never left empty, which the server would refuse.
    expect(r.message).toBe('Error: [id]');
    expect(r.stack).toBe('[id]');
  });

  it('removes long opaque ids and fragments outside the routes it knows', () => {
    expect(scrubCrashText('lookup abcdefghijklmnopqrstuvwxyz0123 failed')).toBe(
      'lookup [id] failed',
    );
    expect(scrubCrashText('open x#private-section now')).toBe('open x#[removed] now');
  });

  it('reduces the user agent to OS and browser family', () => {
    expect(
      coarsePlatform(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
        5,
      ),
    ).toBe('iOS / Safari');
    expect(
      coarsePlatform(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36',
      ),
    ).toBe('Windows / Chrome');
  });
});

describe('names kept out of crash reports', () => {
  it('include the file name of a piece’s sheet music', async () => {
    await db.library.clear();
    await db.files.clear();
    await addLibraryItem({
      title: 'Secret Study',
      fileName: 'secret-study.mid',
      format: 'midi',
      bytes: new Uint8Array(0),
      song: {
        title: 'Secret Study',
        format: 'midi',
        notes: [],
        measures: [],
        tempos: [{ beat: 0, bpm: 120 }],
        timeSignatures: [],
        keySignatures: [],
        parts: [],
        lengthBeats: 0,
        warnings: [],
      },
      settings: { transpose: 0, swapHands: false },
      tags: [],
      addedAt: 1,
      sheet: { fileName: 'A Different Edition.pdf', bytes: new Uint8Array(0), addedAt: 1 },
    });
    const names = await libraryNames();
    expect(names).toContain('A Different Edition.pdf');
    expect(
      scrubCrashText('Failed to open A Different Edition.pdf', { names }, 'https://x.test'),
    ).not.toContain('Different Edition');
  });
});
