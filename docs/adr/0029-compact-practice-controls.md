# 0029 — Compact practice controls on ⅓-width and short windows

- **Status:** proposed
- **Date:** 2026-12-18
- **Plan task:** P5-09

## Context

The practice screen stacks its bars (the header, the practice controls, the status line, the
overview strip, the loop bar when it is open) above the score and the falling notes. On a
⅓-width iPad window (Split View, 320 to 375 px) the controls bar wraps to three or four rows, more
in German and French; on a short landscape window (Stage Manager) every row the bars take comes
off the music. The score and the keyboard have floors (the scrolling score 116 px, the page view
150 px, the keyboard `clamp(150px, 28vh, 320px)`), so once the bars and the floors are taller
than the window the page scrolls, and a learner playing has to scroll it back.

Measured on `main` (83cc8fe) in Chromium, the page scrolled, without the loop bar:

- the Score at 820×375 by 23 px and the Sheet by 57 px, in every language;
- with Large print (root size 125 %): the Sheet at 320×744 by 16 px, at 700×450 by 14 px
  (63 px in French, where the Score scrolled 27 px too), at 1180×521 by 13 px, and the Score at
  820×375 by 53 px;

and at 320×744 the bars took 197 px in English, 239 px in German and 278 px in French. With the
loop bar open the Score at 320×744 scrolled 18 px in German and 61 px in French.

Three controls in the bar are set once and then left while playing: the tempo, the metronome
(with its click volume) and the view switch. The mode, Start, Restart, the hands and the loop are
used during a run and stay.

## Decision

**On a compact window the tempo, the metronome and the view switch move from the practice bar to
the top of the Options panel**, with their names shown; everywhere else they stay in the bar.

- **Compact** is a window at most 30 rem wide or at most 32.5 rem tall, in rem of the page's own
  root size: 480×520 px, and 600×650 px with Large print. It is decided in JavaScript
  (`apps/web/src/practice/compact.ts`) from the root's computed font size, on every resize and when
  the root's attributes change (Large print is one), because a CSS media query's `rem` is the
  browser's default size and does not see Large print. The bar carries `data-compact`, which the
  end-to-end tests read.
- In the iPad app a full-screen iPad, upright or sideways, is never compact (744 px or more each
  way, so neither rule holds even with Large print); nor are the desktop and iPad viewports the
  end-to-end tests run at (1280×720 and 1080×810). The Swift UI test, which taps the Score switch,
  runs full screen. In Safari the browser's own bars come off the window's height, so an iPad mini
  on its side with Large print may be compact there (a check on the device).
- **One instance of each control.** The controls are built once and placed either in the bar or in
  the panel, never both. The Options panel mounts its contents only while open, so the click
  volume is now the practice screen's state (as the tempo already was) and the metronome control
  takes it as a prop; a volume set in the panel is the one it shows when it opens again and the
  one the click track keeps.
- **The panel fits the window.** A panel opened under a tall header (⅓ width with Large print)
  ends 8 px above the window's bottom and scrolls inside itself, measured from the layout rather
  than the box drawn while it fades in, and placed again whenever its contents change; it was
  capped at `100dvh − 4rem` before, which a 96 px header ran past. This holds for every panel.
- The falling notes' canvas is sized to its slot's computed height rounded down (it was
  `clientHeight`, rounded to the nearest pixel), so a bar a fraction of a pixel tall no longer
  makes the page scroll by one pixel.

After the move, measured the same way and in every engine the tests run (Chromium, Firefox,
WebKit, and WebKit as an iPad with a touch screen, with macOS and Linux fonts): without the loop
bar the page does not scroll at any of the sizes above in any language, except the Sheet at
820×375 (16 px; 39 px with Large print), the Score at 820×375 with Large print (3 px), the Sheet
at 700×450 with Large print in German and French (13 and 14 px), and, on a touch screen, whose
controls are 44 px tall, with Large print the Score and the Sheet at 700×450 in German and
French (19 to 25 and 55 to 61 px) and at 320×744 in French (14 and 50 px). At 320×744 the bars
take 157 px in English and 199 px in German and French (187 and 235 px on a touch screen; 254 to
303 px with Large print). With the loop bar open the falling notes keep the page still at ⅓ width,
and the Score too except on a touch screen in French (39 px); the Sheet then still scrolls at
320×744 (11 to 19 px; 72 px on a touch screen in French) and at 700×450 (11 to 68 px).

The GitHub runner's fonts wrap the bars a little more: there the Score with the loop bar at
320×744 scrolls 3 px in German and French with a mouse, and 11 and 59 px on a touch screen, and
with Large print on a touch screen English at 700×450 scrolls as German does (the Score 19, the
Sheet 55 px).

## Consequences

- Short and ⅓-width windows give the music 40 to 100 px more, and the page stays still in the
  cases above. The end-to-end tests check, in English, German and French, with and without Large
  print, with a mouse and on a touch screen: the falling notes, the Score and the Sheet at ⅓
  width, at 700×450 and (with Large print) at 1194×600 and 1180×521 keep the page still, the
  cases measured above allowed, by pointer, the most measured in any language and font set with a
  few pixels to spare; at ⅓ width without Large print, the bars' height, and the falling notes
  and the Score with the loop bar open; the Options panel (every moved control inside it and
  pressable, the panel inside the window, the page not growing when it opens); and the moved
  controls keeping their values.
- On those windows the tempo, the metronome and the view are one tap further away. They are set
  before a run, so that is the trade; the view in use is always visible as the view itself.
- **Still scrolling** (left for a later change, not hidden): the Sheet's page view at 375 px tall,
  where the page view's floor (150 px) and the keyboard's (150 px) leave 75 px for the bars; Large
  print at 700×450 in German and French, the Sheet everywhere and on a touch screen the Score as
  well, and on a touch screen at a third of the width in French; the Sheet with the loop bar open
  at ⅓ width and at 700×450; the loop bar, 70 to 170 px tall, with Large print or on short
  landscape windows; and the Score at 820×375 with Large print, by 3 px. The crowded layout tests
  (Large print, the 25-key keyboard and the loop bar together) keep allowing the page to scroll
  everywhere but on a full-screen iPad (1194×600 still by 19 px once the safe-area insets are
  added). The Sheet with the loop bar, 820×375 and the crowded layouts are measured here but not
  held to a number by the tests. Making the loop bar compact is the next step if learners report
  it.
- End-to-end tests that use the view switch, the tempo or the metronome at a compact size reach
  them through `practiceControls()` in `e2e/practice-helpers.ts`, which opens Options when the
  window is compact.

## Alternatives considered

- **A CSS media query in px or rem.** It cannot see Large print, which is when short windows run
  out of room first (1194×600 is compact only with it), and duplicating the controls to show one
  copy or the other in CSS would keep two metronome volumes and two tempo sliders in step by hand.
- **Moving the controls when the page overflows.** Moving them changes the overflow, so the rule
  would flap between the two layouts on a resize.
- **A separate "Practice" panel or a drawer.** One more button in a bar that is already the
  problem; Options is where the other set-once choices (keyboard size, fingers, names) are.
- **Making the bar scroll sideways.** Hides controls with no sign that they are there, and a
  sideways swipe on the bar is easy to mistake for a drag on the falling notes.
- **Shrinking the floors of the score and the keyboard.** They keep the keys playable and a line
  of music readable (PLAN.md, P5-09); lowering them trades one problem for another.
