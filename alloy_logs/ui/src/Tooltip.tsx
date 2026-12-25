// The only tooltip of the page: it opens on hover, on keyboard focus and on a tap, and closes on Escape, a tap elsewhere or
// when the page moves. Its place is set through the CSSOM, which the CSP of the page allows.
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** The rectangle the tooltip belongs to, in window coordinates. */
export type Anchor = Pick<DOMRect, 'left' | 'top' | 'bottom' | 'width'>;

const GAP = 6;
const EDGE = 8;

/** Below the anchor, above it when there is no room, and always inside the window. */
function Bubble({ id, anchor, children }: { id: string; anchor: Anchor; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState({ left: 0, top: 0 });

  useLayoutEffect(() => {
    const { offsetWidth: width, offsetHeight: height } = ref.current!;
    const left = Math.min(anchor.left + anchor.width / 2 - width / 2, document.documentElement.clientWidth - width - EDGE);
    const below = anchor.bottom + GAP;
    const top = below + height <= innerHeight - EDGE ? below : anchor.top - GAP - height;
    setPlace({ left: Math.max(EDGE, left), top: Math.max(EDGE, top) });
  }, [anchor, children]);

  return createPortal(
    <div ref={ref} id={id} role="tooltip" className="tip" style={place} onClick={(e) => e.stopPropagation()}>{children}</div>,
    document.body,
  );
}

/** A tooltip for anything that has a rectangle. `inside` tells which events happen on it and must not close it. */
export function useTooltip(content: ReactNode, inside: () => Element | null = () => null) {
  const [anchor, setAnchor] = useState<Anchor>();
  const id = useId();
  const open = useCallback((at: Anchor) => setAnchor(at), []);
  const close = useCallback(() => setAnchor(undefined), []);
  const own = useRef(inside);
  own.current = inside;

  useEffect(() => {
    if (!anchor) return;
    const elsewhere = (e: Event) => {
      const target = e.target as Element;
      if (!own.current()?.contains(target) && !target.closest?.('.tip')) close();
    };
    const escape = (e: KeyboardEvent) => e.key === 'Escape' && close();
    const events = ['pointerdown', 'wheel', 'scroll'] as const;
    events.forEach((name) => addEventListener(name, elsewhere, true));
    addEventListener('keydown', escape);
    addEventListener('resize', close);
    return () => {
      events.forEach((name) => removeEventListener(name, elsewhere, true));
      removeEventListener('keydown', escape);
      removeEventListener('resize', close);
    };
  }, [anchor, close]);

  return { id, shown: !!anchor, open, close, bubble: anchor && content ? <Bubble id={id} anchor={anchor}>{content}</Bubble> : null };
}

interface Props {
  content: ReactNode;
  children: ReactNode;
  as?: 'span' | 'div';
  className?: string;
}

/** A click on one of these opens the tooltip and does nothing else. */
const ASKS = '.hint, .term';

/** Shows `content` next to what it wraps. */
export function Tooltip({ content, children, as: Element = 'span', className = 'anchor' }: Props) {
  const ref = useRef<HTMLDivElement & HTMLSpanElement>(null);
  const { id, shown, open, close, bubble } = useTooltip(content, () => ref.current);
  const show = () => open(ref.current!.getBoundingClientRect());

  return (
    <Element
      ref={ref} className={className} aria-describedby={shown ? id : undefined}
      // A touch ends with a leave of its own: only the mouse opens and closes by hovering.
      onPointerEnter={(e) => e.pointerType === 'mouse' && show()}
      onPointerLeave={(e) => e.pointerType === 'mouse' && close()}
      onFocus={(e) => e.target.matches(':focus-visible') && show()}
      onBlur={close}
      onClick={(e) => {
        const target = e.target as globalThis.Element;
        // The wrapper itself is hit where a disabled button lets the event through.
        const disabled = target === e.currentTarget && !!target.querySelector(':scope > button:disabled');
        if (!disabled && !target.closest(ASKS)) return;
        e.stopPropagation();
        e.preventDefault();
        show();
      }}
    >
      {children}
      {bubble}
    </Element>
  );
}

/** The `?` that carries a hint. */
export function HintMark({ about }: { about: string }) {
  return <button type="button" className="hint nopan nodrag" aria-label={`Hint: ${about}`}>?</button>;
}

export function Hint({ about, text }: { about: string; text: ReactNode }) {
  return <Tooltip content={text}><HintMark about={about} /></Tooltip>;
}

/** Something with its `?` in the corner: a tile or a field. The mark stays outside of buttons and labels. */
export function Hinted({ about, text, children, className = '' }: { about: string; text: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={`hinted ${className}`}>
      {children}
      <Hint about={about} text={text} />
    </div>
  );
}
