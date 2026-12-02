export interface SkeletonProps {
  className?: string;
  height?: number;
}

export function Skeleton({ className = '', height }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      style={height !== undefined ? { height: `${String(height)}px` } : undefined}
      className={`w-full rounded-sm animate-aeris-skeleton ${className}`}
    />
  );
}
