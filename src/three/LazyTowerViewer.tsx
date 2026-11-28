import { lazy, Suspense } from 'react';
import { Skeleton } from '@/design';
import type { TowerViewerProps } from '@/three/TowerViewer';

const TowerViewerInner = lazy(() => import('@/three/TowerViewer'));

export function LazyTowerViewer({ heightClassName = 'h-[420px] md:h-[520px]' }: TowerViewerProps) {
  return (
    <Suspense
      fallback={
        <div className={`w-full rounded border border-line bg-ink-950 p-3 ${heightClassName}`}>
          <Skeleton className="h-full w-full" />
        </div>
      }
    >
      <TowerViewerInner heightClassName={heightClassName} />
    </Suspense>
  );
}
