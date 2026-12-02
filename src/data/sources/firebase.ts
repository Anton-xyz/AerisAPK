import { attachLiveListeners } from '@/data/liveSubscription';
import type { DataSourceAdapter } from '@/data/sources/types';

export const firebaseSource: DataSourceAdapter = {
  start(deviceId: string) {
    return attachLiveListeners(deviceId);
  },
};
