export type DataSourceKind = 'mqtt' | 'firebase' | 'demo';

export interface DataSourceAdapter {
  start: (deviceId: string) => () => void;
}
