import { useEffect, useRef, useState } from 'react';

/**
 * Throttles rapid store updates to ~4 Hz (250 ms) for uPlot charts.
 */
export function useThrottledValue<T>(value: T, intervalMs = 250): T {
  const [throttled, setThrottled] = useState<T>(value);
  const lastUpdateRef = useRef<number>(0);
  const latestRef = useRef<T>(value);
  latestRef.current = value;

  useEffect(() => {
    const now = Date.now();
    const elapsed = now - lastUpdateRef.current;
    if (elapsed >= intervalMs) {
      lastUpdateRef.current = now;
      setThrottled(value);
      return;
    }

    const id = window.setTimeout(() => {
      lastUpdateRef.current = Date.now();
      setThrottled(latestRef.current);
    }, intervalMs - elapsed);

    return () => {
      window.clearTimeout(id);
    };
  }, [value, intervalMs]);

  return throttled;
}
