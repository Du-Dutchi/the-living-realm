import { useCallback, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

/** The interface size in effect (CSS `--ui-scale` on the root, 1 by default). */
function uiScale(): number {
  const v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ui-scale'));
  return Number.isFinite(v) && v > 0 ? v : 1;
}

/**
 * Rich tooltip: shows `content` on hover or keyboard focus, positioned below
 * (or above, near the bottom edge) the trigger and kept inside the viewport.
 * `content` is a function so expensive explanations are only built while shown.
 */
export function Tip({
  content,
  children,
  className,
  label,
  as: Tag = 'span',
}: {
  content: () => ReactNode;
  children: ReactNode;
  className?: string;
  /** Accessible name when the visible text is abbreviated or hidden. */
  label?: string;
  as?: 'span' | 'div';
}) {
  const id = useId();
  const triggerRef = useRef<HTMLElement | null>(null);
  const tipRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: -9999, top: -9999 });

  const show = useCallback(() => setOpen(true), []);
  const hide = useCallback(() => setOpen(false), []);

  useLayoutEffect(() => {
    if (!open) return;
    const trigger = triggerRef.current;
    const tip = tipRef.current;
    if (!trigger || !tip) return;
    const r = trigger.getBoundingClientRect();
    // The HUD may be zoomed (interface size): place in screen pixels, then convert to its CSS pixels.
    const scale = uiScale();
    const w = tip.offsetWidth * scale;
    const h = tip.offsetHeight * scale;
    const margin = 8;
    let left = r.left + r.width / 2 - w / 2;
    left = Math.max(margin, Math.min(window.innerWidth - w - margin, left));
    let top = r.bottom + 6;
    if (top + h > window.innerHeight - margin) top = Math.max(margin, r.top - h - 6);
    setPos({ left: left / scale, top: top / scale });
  }, [open]);

  return (
    <Tag
      ref={(el: HTMLElement | null) => {
        triggerRef.current = el;
      }}
      className={`tip-trigger ${className ?? ''}`}
      tabIndex={0}
      aria-label={label}
      aria-describedby={open ? id : undefined}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
    >
      {children}
      {open && (
        <div ref={tipRef} id={id} role="tooltip" className="tooltip panel" style={{ left: pos.left, top: pos.top }}>
          {content()}
        </div>
      )}
    </Tag>
  );
}
