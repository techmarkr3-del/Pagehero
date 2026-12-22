import { useLayoutEffect, useRef } from 'react';

/** True when the person asked their device for less motion. */
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// The same curves as --ease-out and --ease-in-out in index.css.
const EASE_OUT = 'cubic-bezier(0.2, 0.8, 0.2, 1)', EASE_IN_OUT = 'cubic-bezier(0.77, 0, 0.175, 1)';
/** A row that would travel further than this fades in at its new place instead. */
const FAR = 240;

/**
 * Keeps a list easy to follow when one row is added, removed or moved: the new row eases in and the others glide to
 * their new places. Put the ref on the list and `data-row={id}` on each direct child. A change of several rows at
 * once, such as a new filter or search, shows at once.
 */
export function useListMotion<T extends HTMLElement>(ids: string[] | undefined) {
  const box = useRef<T>(null);
  const before = useRef<Map<string, number> | null>(null);
  useLayoutEffect(() => {
    const rows = box.current ? [...box.current.querySelectorAll<HTMLElement>(':scope > [data-row]')] : [];
    const now = new Map(rows.map((r) => [r.dataset.row!, r.offsetTop]));
    const old = before.current;
    before.current = now;
    if (!old?.size) return;
    const added = [...now.keys()].filter((id) => !old.has(id)).length, removed = [...old.keys()].filter((id) => !now.has(id)).length;
    if (added + removed > 1) return;
    for (const r of rows) {
      const from = old.get(r.dataset.row!), to = now.get(r.dataset.row!)!;
      if (from === to) continue;
      if (from === undefined || Math.abs(from - to) > FAR) {
        r.animate([{ opacity: 0, ...(calm() ? {} : { transform: 'translateY(-4px)' }) }, {}], { duration: 200, easing: EASE_OUT });
      } else if (!calm()) {
        // A row caught mid-glide carries on from where it is.
        const running = r.getAnimations().filter((a) => !(a instanceof CSSTransition));
        const at = running.length ? new DOMMatrix(getComputedStyle(r).transform).m42 : 0;
        running.forEach((a) => a.cancel());
        r.animate([{ transform: `translateY(${from + at - to}px)` }, { transform: 'none' }], { duration: 240, easing: EASE_IN_OUT });
      }
    }
  }, [ids?.join()]);
  return box;
}
