import { ChemieMark } from '@/components/brand/ChemieMark';
import { cn } from '@/lib/cn';

/**
 * Brand lock-up, shared by the top bar and the sign-in screens: the client's 3D drop on
 * a glossy tile (readable on light and dark backgrounds alike) beside the product name.
 */
export function BrandMark({ inverted = false }: { inverted?: boolean }) {
  return (
    <div className="group flex items-center gap-2.5">
      <span
        className={cn(
          'relative flex h-9 w-9 items-center justify-center overflow-hidden rounded-[10px] bg-gradient-to-b from-white to-brand-50',
          'shadow-[0_2px_6px_-1px_rgb(4_25_31/0.25),inset_0_1px_0_rgb(255_255_255/0.9)] ring-1',
          'transition-transform duration-300 [transform:perspective(200px)] group-hover:[transform:perspective(200px)_rotateY(-14deg)_rotateX(6deg)]',
          inverted ? 'ring-white/20' : 'ring-ink-200'
        )}
      >
        <ChemieMark className="h-[30px] w-auto" />
      </span>
      <div className="leading-none">
        <p className={cn('text-[15px] font-semibold tracking-tight', inverted ? 'text-white' : 'text-ink-900')}>
          RO-Wise
        </p>
        <p className={cn('mt-1 text-[10px] font-medium uppercase tracking-[0.14em]', inverted ? 'text-ink-400' : 'text-ink-500')}>
          RO operations
        </p>
      </div>
    </div>
  );
}
