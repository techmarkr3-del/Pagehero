import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Whether the element is on screen. With `once` it stays true after the first time. */
export function useSeen<T extends HTMLElement>(once = true) {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { setSeen(true); if (once) io.disconnect(); } else if (!once) setSeen(false);
    }, { threshold: 0.15 });
    io.observe(el);
    return () => io.disconnect();
  }, [once]);
  return [ref, seen] as const;
}

/** Fades and lifts its content in the first time it scrolls into view. */
export function Reveal({ children, delay = 0, className = '' }: { children: ReactNode; delay?: number; className?: string }) {
  const [ref, seen] = useSeen<HTMLDivElement>();
  return <div ref={ref} style={{ '--reveal-delay': `${delay}ms` } as CSSProperties} className={`reveal ${seen ? 'reveal-on' : ''} ${className}`}>{children}</div>;
}

/** Steps 0, 1, … count-1 and around again while `active`. With reduced motion it rests on the last step. */
export function useLoop(count: number, ms: number, active: boolean) {
  const [step, setStep] = useState(() => (reducedMotion() ? count - 1 : 0));
  useEffect(() => {
    if (!active || reducedMotion()) return;
    const t = setInterval(() => setStep((s) => (s + 1) % count), ms);
    return () => clearInterval(t);
  }, [active, count, ms]);
  return step;
}
