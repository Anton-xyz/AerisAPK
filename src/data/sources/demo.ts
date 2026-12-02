import { startDemoSimulator } from '@/data/simulator';
import type { DataSourceAdapter } from '@/data/sources/types';

export const demoSource: DataSourceAdapter = {
  start() {
    return startDemoSimulator(2000);
  },
};
