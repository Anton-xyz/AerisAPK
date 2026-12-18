import type { MqttClient } from 'mqtt';
import { useBackfillStore } from '@/data/backfillStore';
import { DEFAULT_DEVICE_ID } from '@/data/deviceIdValidation';
import { useLiveStore, type NodeKey } from '@/data/liveStore';
import type { LedAnimationMode } from '@/data/schema';
import type { DataSourceAdapter } from '@/data/sources/types';
import { sanitizeRecipeCommand } from '@/features/ml/linUcbOptimizer';

const DEFAULT_MQTT_URL = 'wss://w57dcd11.ala.asia-southeast1.emqxsl.com:8084/mqtt';

export type MqttCommand =
  | 'start'
  | 'stop'
  | 'next'
  | 'reset'
  | 'ptc_on'
  | 'ptc_off'
  | 'ptc_auto'
  | 'wifi_change';

let activeClient: MqttClient | null = null;
let activeDeviceId = '';

export function reconnectMqttIfDisconnected(): void {
  if (activeClient && !activeClient.connected) {
    try {
      activeClient.reconnect();
    } catch {
      // Abaikan jika client sedang dalam proses teardown
    }
  }
}

export async function publishMqttCommand(command: MqttCommand): Promise<void> {
  const { dataMode, deviceIdConfirmed } = useLiveStore.getState();
  if (!deviceIdConfirmed || dataMode === 'demo_no_device') {
    throw new Error('Perintah MQTT tidak tersedia pada mode simulasi tanpa Device ID.');
  }
  if (!activeClient || !activeClient.connected || !activeDeviceId) {
    throw new Error('MQTT belum terhubung ke broker.');
  }
  const topic = `aeris/${activeDeviceId}/command`;
  await new Promise<void>((resolve, reject) => {
    activeClient?.publish(topic, command, { qos: 0, retain: false }, (err) => {
      if (err) {
        reject(err);
      } else {
        resolve();
      }
    });
  });
}

export async function publishPhaseCommand(action: 'start' | 'stop'): Promise<void> {
  await publishMqttCommand(action);
}

export interface MlRecipeCommandPayload {
  recipeId: string;
  absorbMin: number;
  ptcEnabled: boolean;
  regenTempC: number;
}

export async function publishMlRecipeCommand(recipe: MlRecipeCommandPayload): Promise<void> {
  const { dataMode, deviceIdConfirmed } = useLiveStore.getState();
  if (!deviceIdConfirmed || dataMode !== 'live') {
    throw new Error('Resep ML hanya dapat dikirim saat perangkat live terhubung.');
  }
  if (!activeClient || !activeClient.connected) {
    throw new Error('MQTT belum terhubung ke broker. Periksa koneksi jaringan.');
  }
  const cleanId = activeDeviceId.trim();
  if (!cleanId) {
    throw new Error('Device ID kosong atau belum dipilih.');
  }
  const safeRecipe = sanitizeRecipeCommand(recipe);
  const topic = `aeris/${cleanId}/command`;
  const payload = JSON.stringify({
    action: 'apply_ml_recipe',
    recipeId: safeRecipe.recipeId,
    absorbMin: safeRecipe.absorbMin,
    ptcEnabled: safeRecipe.ptcEnabled,
    regenTempC: safeRecipe.regenTempC,
  });
  await new Promise<void>((resolve, reject) => {
    activeClient?.publish(topic, payload, { qos: 0, retain: false }, (err) => {
      if (err) {
        reject(err);
      } else {
        resolve();
      }
    });
  });
}

export async function publishLedBrightnessCommand(brightness: number): Promise<void> {
  const { dataMode, deviceIdConfirmed } = useLiveStore.getState();
  if (!deviceIdConfirmed || dataMode !== 'live') {
    throw new Error('Kontrol LED hanya aktif saat perangkat live terhubung.');
  }
  if (!activeClient || !activeClient.connected) {
    throw new Error('MQTT belum terhubung ke broker. Periksa koneksi jaringan.');
  }
  const cleanId = activeDeviceId.trim();
  if (!cleanId) {
    throw new Error('Device ID kosong atau belum dipilih.');
  }
  const clamped = Math.max(
    0,
    Math.min(255, Math.round(Number.isFinite(brightness) ? brightness : 0)),
  );
  const topic = `aeris/${cleanId}/command`;
  const payload = JSON.stringify({
    action: 'set_led',
    brightness: clamped,
  });
  await new Promise<void>((resolve, reject) => {
    activeClient?.publish(topic, payload, { qos: 0, retain: false }, (err) => {
      if (err) {
        reject(err);
      } else {
        resolve();
      }
    });
  });
}

export async function publishLedAnimationCommand(animation: LedAnimationMode): Promise<void> {
  const { dataMode, deviceIdConfirmed } = useLiveStore.getState();
  if (!deviceIdConfirmed || dataMode !== 'live') {
    throw new Error('Kontrol LED hanya aktif saat perangkat live terhubung.');
  }
  if (!activeClient || !activeClient.connected) {
    throw new Error('MQTT belum terhubung ke broker. Periksa koneksi jaringan.');
  }
  const cleanId = activeDeviceId.trim();
  if (!cleanId) {
    throw new Error('Device ID kosong atau belum dipilih.');
  }
  const topic = `aeris/${cleanId}/command`;
  const payload = JSON.stringify({
    action: 'set_led',
    animation,
  });
  await new Promise<void>((resolve, reject) => {
    activeClient?.publish(topic, payload, { qos: 0, retain: false }, (err) => {
      if (err) {
        reject(err);
      } else {
        resolve();
      }
    });
  });
}

function createUniqueClientId(): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : `${Date.now().toString(36)}-${Math.random().toString(16).slice(2, 10)}`;
  return `aeris-web-${rand}`;
}

function extractTopicSub(deviceId: string, topic: string): string | null {
  const primaryPrefix = `aeris/${deviceId}/`;
  if (topic.startsWith(primaryPrefix)) {
    return topic.slice(primaryPrefix.length);
  }
  if (deviceId === DEFAULT_DEVICE_ID) {
    const legacyPrefix = 'aeris/B5ED20/';
    if (topic.startsWith(legacyPrefix)) {
      return topic.slice(legacyPrefix.length);
    }
  }
  return null;
}

function mapTopicToNode(deviceId: string, topic: string): NodeKey | null {
  const sub = extractTopicSub(deviceId, topic);
  if (!sub) return null;

  switch (sub) {
    case 'status':
      return 'connection';
    case 'environment':
    case 'telemetry/environment':
      return 'environment';
    case 'cell_01':
    case 'telemetry/cell_01':
      return 'cell_01';
    case 'cell_02':
    case 'telemetry/cell_02':
      return 'cell_02';
    case 'pressure':
    case 'telemetry/pressure':
      return 'pressure';
    case 'system':
      return 'system';
    case 'diagnostics':
      return 'diagnostics';
    case 'ml':
      return 'ml';
    default:
      return null;
  }
}

function extractTs(parsed: unknown): string | null {
  if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
    const ts = (parsed as Record<string, unknown>)['ts'];
    if (typeof ts === 'string' && !Number.isNaN(Date.parse(ts))) {
      return ts;
    }
  }
  return null;
}

export const mqttSource: DataSourceAdapter = {
  start(deviceId: string) {
    const controller = new AbortController();
    const isAborted = (): boolean => controller.signal.aborted;

    let client: MqttClient | null = null;

    const url = import.meta.env.VITE_MQTT_URL?.trim() || DEFAULT_MQTT_URL;
    const username = import.meta.env.VITE_MQTT_USERNAME?.trim() || undefined;
    const password = import.meta.env.VITE_MQTT_PASSWORD?.trim() || undefined;

    void (async () => {
      const { default: mqtt } = await import('mqtt');
      if (isAborted()) return;

      const store = useLiveStore.getState();
      store.setListenerError(null);

      client = mqtt.connect(url, {
        clientId: createUniqueClientId(),
        username,
        password,
        protocolVersion: 4,
        keepalive: 20,
        clean: true,
        reconnectPeriod: 2000,
        resubscribe: false,
        connectTimeout: 10_000,
      });
      activeClient = client;
      activeDeviceId = deviceId;

      const liveReceivedThisConn = new Set<NodeKey>();

      const subscribeDeviceTopics = (resetLiveFlags = false) => {
        if (isAborted() || !client) return;
        if (resetLiveFlags) {
          liveReceivedThisConn.clear();
        }
        const s = useLiveStore.getState();
        s.setMqttClientConnected(true);
        s.setListenerError(null);

        client.subscribe(`aeris/${deviceId}/#`, { qos: 0 }, (err) => {
          if (err && !isAborted()) {
            useLiveStore.getState().setListenerError(`Subscribe gagal: ${err.message}`);
          }
        });
        if (deviceId === DEFAULT_DEVICE_ID) {
          client.subscribe('aeris/B5ED20/#', { qos: 0 }, () => undefined);
        }
      };

      client.on('connect', () => {
        subscribeDeviceTopics(true);
      });
      client.on('reconnect', () => {
        subscribeDeviceTopics(true);
      });

      const handleResumeOrOnline = () => {
        if (isAborted() || !client) return;
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
          return;
        }
        if (!client.connected) {
          reconnectMqttIfDisconnected();
        }
      };

      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', handleResumeOrOnline);
      }
      if (typeof window !== 'undefined') {
        window.addEventListener('online', handleResumeOrOnline);
      }
      controller.signal.addEventListener('abort', () => {
        if (typeof document !== 'undefined') {
          document.removeEventListener('visibilitychange', handleResumeOrOnline);
        }
        if (typeof window !== 'undefined') {
          window.removeEventListener('online', handleResumeOrOnline);
        }
      });

      client.on('message', (topic, payloadBuf, packet) => {
        if (isAborted()) return;
        const subTopic = extractTopicSub(deviceId, topic);
        if (subTopic === 'telemetry/backfill') {
          if (packet.retain) return;
          try {
            const parsed: unknown = JSON.parse(payloadBuf.toString('utf8'));
            useBackfillStore.getState().ingestBackfill(parsed);
          } catch {
            // Abaikan pesan backfill tidak valid tanpa memunculkan error
          }
          return;
        }
        const node = mapTopicToNode(deviceId, topic);
        if (!node) return;

        let parsed: unknown;
        try {
          parsed = JSON.parse(payloadBuf.toString('utf8'));
        } catch {
          useLiveStore.getState().applyRawNode(node, 'non-json-payload');
          return;
        }

        const s = useLiveStore.getState();
        const msgTs = extractTs(parsed);

        if (s.dataMode !== 'live') {
          if (packet.retain) {
            return;
          }

          const isLwtOffline =
            node === 'connection' &&
            typeof parsed === 'object' &&
            parsed !== null &&
            (parsed as { online?: unknown }).online === false;
          if (isLwtOffline) {
            s.setRealDeviceOnline(false);
            return;
          }

          // Paket live pertama dari perangkat: bersihkan data dummy lalu masuk mode live
          s.promoteToLiveMode();
        }

        // Jangan timpa data live yang lebih baru dengan pesan retained lama,
        // tetapi tetap izinkan pesan retained terbaru saat sesi baru connect/reconnect.
        if (packet.retain) {
          const prevSlot = s[node];
          const prevData = prevSlot.data as { ts?: string } | null;
          if (msgTs && prevData?.ts) {
            if (Date.parse(msgTs) <= Date.parse(prevData.ts)) {
              return;
            }
          } else if (prevSlot.receivedAtMs !== null && liveReceivedThisConn.has(node)) {
            return;
          }
        } else {
          liveReceivedThisConn.add(node);
        }

        useLiveStore.getState().applyRawNode(node, parsed);

        // Setiap pesan live (non-retained) pada topik telemetri/status/system menandakan
        // perangkat aktif online dan memperbarui lastUpdate dengan waktu terima lokal.
        if (!packet.retain) {
          const isOnlineHeartbeat =
            node === 'environment' ||
            node === 'cell_01' ||
            node === 'cell_02' ||
            node === 'pressure' ||
            node === 'system' ||
            node === 'diagnostics' ||
            node === 'ml';

          if (isOnlineHeartbeat) {
            if (useLiveStore.getState().deviceOnline !== true) {
              s.setDeviceOnline(true);
            }
            s.applyRawLastUpdate(new Date().toISOString());
          } else if (msgTs) {
            const nowIso = new Date().toISOString();
            const effectiveTs =
              Math.abs(Date.now() - Date.parse(msgTs)) < 15_000 ? msgTs : nowIso;
            s.applyRawLastUpdate(effectiveTs);
          }
        } else if (msgTs) {
          const prevMs = s.lastUpdate ? Date.parse(s.lastUpdate) : 0;
          const nextMs = Date.parse(msgTs);
          if (Number.isNaN(prevMs) || nextMs >= prevMs) {
            s.applyRawLastUpdate(msgTs);
          }
        }
      });

      client.on('close', () => {
        if (isAborted()) return;
        useLiveStore.getState().setMqttClientConnected(false);
      });

      client.on('offline', () => {
        if (isAborted()) return;
        useLiveStore.getState().setMqttClientConnected(false);
      });

      client.on('error', (err) => {
        if (isAborted()) return;
        const msg = err.message || 'Koneksi gagal';
        const isAuthError = /not authori[sz]ed|bad user name or password/i.test(msg);
        useLiveStore.getState().setMqttClientConnected(false);
        if (isAuthError) {
          client?.end(true);
          useLiveStore
            .getState()
            .setListenerError(
              `MQTT ditolak broker (${msg}). Periksa VITE_MQTT_USERNAME/PASSWORD di .env lalu restart server dev atau tekan Coba lagi.`,
            );
          return;
        }
        useLiveStore.getState().setListenerError(`MQTT: ${msg}`);
      });
    })().catch((err: unknown) => {
      if (!isAborted()) {
        useLiveStore
          .getState()
          .setListenerError(err instanceof Error ? err.message : 'Gagal memuat client MQTT.');
      }
    });

    return () => {
      controller.abort();
      useLiveStore.getState().setMqttClientConnected(false);
      if (client) {
        if (activeClient === client) {
          activeClient = null;
          activeDeviceId = '';
        }
        client.end(true);
        client = null;
      }
    };
  },
};
