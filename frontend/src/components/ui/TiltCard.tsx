import { useRef, type PointerEvent, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

interface TiltCardProps {
  children: ReactNode;
  className?: string;
  /** Maximum tilt in degrees. */
  intensity?: number;
  style?: React.CSSProperties;
}

/**
 * Card that tilts toward the pointer in 3D with a soft light glare that follows it.
 * Pure CSS transforms (GPU-composited), disabled under prefers-reduced-motion and on
 * touch, so it never fights scrolling or assistive tech.
 */
export function TiltCard({ children, className, intensity = 7, style }: TiltCardProps) {
  const ref = useRef<HTMLDivElement>(null);

  function onMove(event: PointerEvent<HTMLDivElement>) {
    const el = ref.current;
    if (!el || event.pointerType === 'touch') return;
    const rect = el.getBoundingClientRect();
    const px = (event.clientX - rect.left) / rect.width;
    const py = (event.clientY - rect.top) / rect.height;
    el.style.setProperty('--rx', `${(0.5 - py) * intensity}deg`);
    el.style.setProperty('--ry', `${(px - 0.5) * intensity}deg`);
    el.style.setProperty('--gx', `${px * 100}%`);
    el.style.setProperty('--gy', `${py * 100}%`);
    el.style.setProperty('--glare', '1');
  }

  function onLeave() {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty('--rx', '0deg');
    el.style.setProperty('--ry', '0deg');
    el.style.setProperty('--glare', '0');
  }

  return (
    <div className="tilt-perspective" style={style}>
      <div ref={ref} onPointerMove={onMove} onPointerLeave={onLeave} className={cn('tilt-card', className)}>
        {children}
        <span aria-hidden className="tilt-glare" />
      </div>
    </div>
  );
}
