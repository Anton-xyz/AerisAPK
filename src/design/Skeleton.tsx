export interface SkeletonProps {
  className?: string;
  height?: number;
}

export function Skeleton({ className = '', height }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      style={height !== undefined ? { height: `${String(height)}px` } : undefined}
      className={`w-full rounded-sm border border-line bg-ink-800/80 animate-pulse ${className}`}
    />
  );
}
