import { lazy, Suspense, useState, type ReactNode } from 'react';
import { supportsWebGL, usePrefersReducedMotion } from './support';
import { cn } from '@/lib/cn';

const ProcessScene = lazy(() => import('./ProcessScene'));

interface ProcessViewProps {
  recovery: number;
  rejection: number;
  compact?: boolean;
  interactive?: boolean;
  className?: string;
  /** Rendered where WebGL is unavailable. */
  fallback?: ReactNode;
}

/** Lazy, WebGL-guarded, reduced-motion-aware wrapper around the 3D RO scene. */
export function ProcessView({ recovery, rejection, compact, interactive = true, className, fallback }: ProcessViewProps) {
  const reduced = usePrefersReducedMotion();
  const [supported] = useState(supportsWebGL);

  return (
    <div className={cn('relative h-full w-full', className)} aria-hidden>
      {supported ? (
        <Suspense fallback={<SceneShimmer />}>
          <ProcessScene
            recovery={Math.min(0.95, Math.max(0.05, recovery))}
            rejection={rejection}
            speed={reduced ? 0 : 1}
            compact={compact}
            interactive={interactive && !reduced}
          />
        </Suspense>
      ) : (
        (fallback ?? <SceneShimmer />)
      )}
    </div>
  );
}

function SceneShimmer() {
  return (
    <div className="flex h-full w-full items-center justify-center">
      <div className="h-24 w-64 animate-pulse rounded-full bg-gradient-to-r from-indigo-500/15 via-brand-400/20 to-violet-500/15 blur-xl" />
    </div>
  );
}
