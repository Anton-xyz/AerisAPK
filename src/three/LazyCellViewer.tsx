import { lazy, Suspense } from 'react';
import { Skeleton } from '@/design';
import type { CellViewerProps } from '@/three/CellViewer';

const CellViewerInner = lazy(() => import('@/three/CellViewer'));

export function LazyCellViewer({
  cellKey = 'cell_01',
  heightClassName = 'h-[420px] md:h-[520px]',
}: CellViewerProps) {
  return (
    <Suspense
      fallback={
        <div className={`w-full rounded border border-line bg-ink-950 p-3 ${heightClassName}`}>
          <Skeleton className="h-full w-full" />
        </div>
      }
    >
      <CellViewerInner cellKey={cellKey} heightClassName={heightClassName} />
    </Suspense>
  );
}
