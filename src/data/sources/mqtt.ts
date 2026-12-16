import type { MqttClient } from 'mqtt';
import { useBackfillStore } from '@/data/backfillStore';
import { DEFAULT_DEVICE_ID } from '@/data/deviceIdValidation';
import { useLiveStore, type NodeKey } from '@/data/liveStore';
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

function createUniqueClientId(): string {
  return `aeris-web-${Math.random().toString(16).slice(2, 10)}`;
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

      const subscribeDeviceTopics = () => {
        if (isAborted() || !client) return;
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

      client.on('connect', subscribeDeviceTopics);
      client.on('reconnect', subscribeDeviceTopics);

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

        // Jangan timpa data live yang lebih baru dengan pesan retained lama
        if (packet.retain && msgTs) {
          const prevSlot = s[node].data as { ts?: string } | null;
          if (prevSlot?.ts && Date.parse(msgTs) < Date.parse(prevSlot.ts)) {
            return;
          }
        }

        s.applyRawNode(node, parsed);

        // Jika ESP32 mengirim telemetri live (non-retained), tandai perangkat online
        // dan gunakan waktu terima lokal bila jam ESP32 selisih > 60 dtk.
        if (
          !packet.retain &&
          (node === 'environment' ||
            node === 'cell_01' ||
            node === 'cell_02' ||
            node === 'pressure')
        ) {
          if (useLiveStore.getState().deviceOnline !== true) {
            s.setDeviceOnline(true);
          }
          const nowIso = new Date().toISOString();
          const effectiveTs =
            msgTs && Math.abs(Date.now() - Date.parse(msgTs)) < 60_000 ? msgTs : nowIso;
          s.applyRawLastUpdate(effectiveTs);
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
