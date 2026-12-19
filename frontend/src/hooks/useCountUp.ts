import { useEffect, useRef, useState } from 'react';

const reducedMotion = () =>
  typeof window === 'undefined' ||
  import.meta.env.MODE === 'test' ||
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

/**
 * Animates a number from its previous value to `target` (ease-out cubic).
 * Returns the final value immediately in tests and under reduced motion, so
 * assertions and accessibility never depend on animation timing.
 */
export function useCountUp(target: number, duration = 900): number {
  const [value, setValue] = useState(() => (reducedMotion() ? target : 0));
  const from = useRef(reducedMotion() ? target : 0);

  useEffect(() => {
    if (reducedMotion()) {
      setValue(target);
      from.current = target;
      return;
    }
    const start = performance.now();
    const origin = from.current;
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - (1 - t) ** 3;
      setValue(origin + (target - origin) * eased);
      if (t < 1) frame = requestAnimationFrame(tick);
      else from.current = target;
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);

  return value;
}
