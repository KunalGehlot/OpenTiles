// A small disclosure panel anchored under its button (P4-10): the button toggles aria-expanded,
// Escape and a press outside close it, and Escape returns focus to the button. Plain React and CSS,
// no `popover` attribute or anchor positioning: those are newer than the Safari floor (spec §5).
// Closing, the panel fades out as it faded in (P5-09), inert, then leaves the page.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

/** The least room left between a panel and the window's edge, px. */
const EDGE = 8;

export function Popover({
  label,
  icon,
  children,
  value,
  className,
  title,
  name,
  align = 'end',
}: {
  /** The button's text and the panel's accessible name. */
  label: string;
  icon: React.ReactNode;
  children: React.ReactNode;
  /** The current choice, shown on the button instead of the label (named "label: value"). */
  value?: string;
  /** Extra classes for the button, such as a warning state. */
  className?: string;
  title?: string;
  /**
   * The button's accessible name when the label alone would not tell several apart; it takes the
   * place of the "label: value" name. The panel keeps the label as its name.
   */
  name?: string;
  /** Which edge of the button the panel lines up with: the end suits the header's last buttons. */
  align?: 'start' | 'end';
}) {
  const [open, setOpen] = useState(false);
  /** The panel after closing, until its fade-out ends. */
  const [leaving, setLeaving] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const panelId = useId();
  // Lined up with its button, the panel may run past the window's edge: on a narrow window (⅓ of
  // an iPad) a button in the middle of a bar, or in a mirrored bar (left-handed layout), leaves no
  // room on its side. Then it moves along until it fits, before it is painted. On a short window
  // it ends above the window's bottom and scrolls inside (P5-09): under a tall bar (⅓ width, Large
  // print) the stylesheet's limit alone would leave its last controls below the window.
  const placeRef = useRef<() => void>(() => {});
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const p = panel.current;
      const r = root.current;
      if (!p || !r) return;
      p.style.left = '';
      p.style.right = '';
      // The height from the layout, not the box drawn (the panel opens with a small transform),
      // and its contents' full height without lifting the cap, which would scroll it back to the
      // top whenever it is placed again.
      const top = r.getBoundingClientRect().top + p.offsetTop;
      const room = window.innerHeight - EDGE - top;
      const full = p.scrollHeight + (p.offsetHeight - p.clientHeight);
      p.style.maxHeight = full > room ? `${Math.max(room, 96)}px` : '';
      const box = p.getBoundingClientRect();
      const width = document.documentElement.clientWidth;
      const shift =
        box.right > width - EDGE ? width - EDGE - box.right : box.left < EDGE ? EDGE - box.left : 0;
      if (shift === 0) return;
      p.style.left = `${box.left + shift - r.getBoundingClientRect().left}px`;
      p.style.right = 'auto';
    };
    placeRef.current = place;
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('resize', place);
      placeRef.current = () => {};
    };
  }, [open]);
  // Placed again after every render while open: its contents can change meanwhile (on a compact
  // window the practice controls come into it, or leave it when the window grows).
  useLayoutEffect(() => {
    if (open) placeRef.current();
  });

  const close = () => {
    setOpen(false);
    setLeaving(true);
  };
  // animationend may not come (a hidden tab, a style without the animation): never keep it longer.
  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => setLeaving(false), 400);
    return () => clearTimeout(timer);
  }, [leaving]);
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (e.target instanceof Node && !root.current?.contains(e.target)) close();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      close();
      button.current?.focus();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div className={align === 'start' ? 'popover popover--start' : 'popover'} ref={root}>
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={name ?? (value === undefined ? undefined : `${label}: ${value}`)}
        className={className}
        title={title}
        onClick={() => {
          if (open) return close();
          setLeaving(false);
          setOpen(true);
        }}
      >
        {icon}
        <span className="btn-label">{value ?? label}</span>
      </button>
      {(open || leaving) && (
        <div
          ref={panel}
          id={panelId}
          className={open ? 'popover__panel' : 'popover__panel popover__panel--leaving'}
          role="group"
          aria-label={label}
          aria-hidden={!open || undefined}
          inert={!open || undefined}
          onAnimationEnd={(e) => {
            if (!open && e.target === e.currentTarget) setLeaving(false);
          }}
        >
          {children}
        </div>
      )}
    </div>
  );
}
