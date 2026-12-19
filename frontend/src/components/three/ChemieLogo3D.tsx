import { lazy, Suspense, useState } from 'react';
import { ChemieMark } from '@/components/brand/ChemieMark';
import { cn } from '@/lib/cn';
import { supportsWebGL, usePrefersReducedMotion } from './support';

const ChemieLogoScene = lazy(() => import('./ChemieLogoScene'));

interface ChemieLogo3DProps {
  variant?: 'mark' | 'lockup';
  className?: string;
}

/**
 * Real-time 3D Chemie logo. The layered SVG version stands in while the WebGL chunk
 * loads, and permanently on machines without WebGL, so the logo is never missing.
 */
export function ChemieLogo3D({ variant = 'lockup', className }: ChemieLogo3DProps) {
  const reduced = usePrefersReducedMotion();
  const [supported] = useState(supportsWebGL);
  const fallback = (
    <div className="flex h-full w-full items-center justify-center p-2">
      <ChemieMark lockup={variant === 'lockup'} className="h-full max-h-full w-auto" />
    </div>
  );

  return (
    <div className={cn('relative', className)} role="img" aria-label="Chemie Water Technologies">
      {supported ? (
        <Suspense fallback={fallback}>
          <ChemieLogoScene variant={variant} speed={reduced ? 0 : 1} interactive={!reduced} />
        </Suspense>
      ) : (
        fallback
      )}
    </div>
  );
}
