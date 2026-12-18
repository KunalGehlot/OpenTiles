// Compact practice controls (P5-09, ADR 0029): on a ⅓-width or short window the tempo, the
// metronome and the view switch leave the practice bar for the Options panel, so the score and
// the falling notes keep the room. The rule is in rem of the page's own root size, which Large
// print raises to 125 %: a CSS media query's rem is the browser's default size and never sees it.
import { useEffect, useState } from 'react';

/** At most this wide, in rem of the root size: a ⅓-width iPad window (320–375 px at 16 px). */
export const COMPACT_WIDTH_REM = 30;
/** At most this tall, in rem: short landscape and Stage Manager windows (520 px at 16 px). */
export const COMPACT_HEIGHT_REM = 32.5;

/**
 * Whether the practice controls are compact for a window of this size, in CSS px, when the root
 * font size is `rootPx` (16 px, 20 px with Large print): 480×520 px, or 600×650 px with Large
 * print. A full-screen iPad, upright or sideways (744 px or more each way), is never compact.
 */
export function compactControls(width: number, height: number, rootPx: number): boolean {
  if (!(rootPx > 0)) rootPx = 16;
  return width <= COMPACT_WIDTH_REM * rootPx || height <= COMPACT_HEIGHT_REM * rootPx;
}

function rootFontPx(): number {
  return parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
}

function compactNow(): boolean {
  return compactControls(window.innerWidth, window.innerHeight, rootFontPx());
}

/** The rule for this window, again on every resize and when Large print is turned on or off. */
export function useCompactControls(): boolean {
  const [compact, setCompact] = useState(compactNow);
  useEffect(() => {
    const update = () => setCompact(compactNow());
    update();
    window.addEventListener('resize', update);
    // Large print is an attribute on the root (settings/store.ts).
    const observer = new MutationObserver(update);
    observer.observe(document.documentElement, { attributes: true });
    return () => {
      window.removeEventListener('resize', update);
      observer.disconnect();
    };
  }, []);
  return compact;
}
