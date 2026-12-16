import { useAuthStore } from '@/data/authStore';
import { formatCo2Pp, toCo2PpValue } from '@/data/co2Display';
import { useDeviceStore } from '@/data/deviceStore';
import { getLazyFirestore } from '@/data/firebase';
import { evaluateDeviceStatus } from '@/data/freshness';
import { useLiveStore } from '@/data/liveStore';
import {
  buildActivePageContextBlock,
  resolvePageKnowledge,
} from '@/features/assistant/pageContextKnowledge';
import { AERIS_T2_RECIPES, type RecipeId } from '@/features/ml/linUcbOptimizer';

export interface AssistantChatMessage {
  readonly role: 'user' | 'assistant';
  readonly content: string;
}

import type { ModelMaturityStage } from '@/features/ml/linUcbOptimizer';
import type { PredictiveAnalyticsSummary } from '@/features/ml/predictiveAnalytics';

export interface AerisAssistantMlRecommendation {
  readonly recipeId?: RecipeId;
  readonly recipeName: string;
  readonly absorbMin: number;
  readonly ptcEnabled: boolean;
  readonly regenTempC: number;
  readonly reasonText: string;
  readonly topFactors?: readonly string[];
  readonly ucbScore?: number;
  readonly maturityStage?: ModelMaturityStage;
  readonly recentAvgReward?: number | null;
  readonly rewardDeltaVsBaselinePct?: number | null;
  readonly energySavingPct: number;
  readonly matchPct?: number;
  readonly pulls?: number;
  readonly efficiencyBalanceScore?: number;
  readonly safetyGuardActive?: boolean;
  readonly safetyGuardLabel?: string | null;
}

export interface AerisAssistantBlockchainContext {
  readonly totalGramsCo2: number;
  readonly totalAct: number;
  readonly blockCount: number;
  readonly latestBlockNumber: number | null;
  readonly latestHashShort: string | null;
  readonly isValid: boolean;
  readonly corruptedBlockNumber: number | null;
}

export type AssistantQuickAction =
  | {
    readonly kind: 'apply_ml_recipe';
    readonly label: string;
    readonly recipeId: RecipeId;
    readonly recipeName: string;
  }
  | {
    readonly kind: 'export_blockchain_audit';
    readonly label: string;
  }
  | {
    readonly kind: 'start_cycle';
    readonly label: string;
  }
  | {
    readonly kind: 'mqtt_command';
    readonly label: string;
    readonly command: 'start' | 'stop' | 'next' | 'reset';
    readonly description: string;
  }
  | {
    readonly kind: 'navigate';
    readonly label: string;
    readonly route: string;
  };

export interface AerisAssistantContext {
  readonly isAuthenticated: boolean;
  readonly activeRoute: string;
  readonly deviceId: string | null;
  readonly deviceOnline: boolean;
  readonly mqttConnected: boolean;
  readonly activePhase: string;
  readonly phaseDetail?: string | null;
  readonly phaseRemainingS?: number | null;
  readonly completedCycles?: number | null;
  readonly lastPacketTs?: string | null;
  readonly co2Ppm: number | null;
  readonly tubeTempC: number | null;
  readonly cell01TempC?: number | null;
  readonly cell02TempC?: number | null;
  readonly ambientTempC: number | null;
  readonly humidityPct: number | null;
  readonly co2DeltaPpmPerMin?: number;
  readonly tempDeltaCPerMin?: number;
  readonly activeWarnings?: readonly string[];
  readonly mlRecommendation: AerisAssistantMlRecommendation | null;
  readonly mlAutoPilot: boolean;
  readonly mlTotalCycles: number;
  readonly mlConfidencePct: number;
  readonly mlAnomalyMessage: string | null;
  readonly predictiveSummary?: PredictiveAnalyticsSummary | null;
  readonly blockchain?: AerisAssistantBlockchainContext | null;
  readonly recentCyclesCount?: number;
  readonly recentCyclesSummary?: string | null;
}

export type PromptComplexity = 'light' | 'complex';

export interface AssistantHistoryMessage {
  readonly id: string;
  readonly role: 'user' | 'assistant';
  readonly content: string;
  readonly createdAt: string;
  readonly actions?: readonly AssistantQuickAction[];
}

export interface AssistantQuotaStatus {
  readonly usedToday: number;
  readonly remainingToday: number;
  readonly dailyLimit: number;
  readonly cooldownRemainingSec: number;
}

export interface AerisAssistantReply {
  readonly ok: boolean;
  readonly content: string;
  readonly modelUsed?: string;
  readonly tierUsed: PromptComplexity;
  readonly quota: AssistantQuotaStatus;
  readonly actions?: readonly AssistantQuickAction[];
  readonly autoNavigateRoute?: string;
  readonly error?: string;
}

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';
const OPENROUTER_MODELS_URL = 'https://openrouter.ai/api/v1/models';
const PRIMARY_FREE_ROUTER = 'openrouter/free';
const FREE_MODELS_CACHE_TTL_MS = 30 * 60 * 1000;
const MODELS_FETCH_TIMEOUT_MS = 6000;
const REQUEST_TIMEOUT_MS = 4500;
const MAX_CANDIDATE_MODELS = 2;
const MAX_HISTORY_MESSAGES = 8;
const MAX_STORED_HISTORY_MESSAGES = 200;
const QUOTA_STORAGE_KEY = 'aeris-assistant-quota-v1';

export const DAILY_MESSAGE_LIMIT = 25;
export const COOLDOWN_SECONDS = 4;
export const MAX_PROMPT_LENGTH = 500;

const PRIORITY_MODEL_PREFIXES = [
  'google/gemma',
  'meta-llama/llama',
  'qwen/',
  'mistralai/',
  'deepseek/',
] as const;

let cachedFreeModels: { models: string[]; fetchedAtMs: number } | null = null;

interface OpenRouterModelsApiResponse {
  data?: Array<{
    id?: unknown;
    pricing?: {
      prompt?: unknown;
      completion?: unknown;
    };
  }>;
}

function getModelPriorityRank(id: string): number {
  const lower = id.toLowerCase();
  for (let i = 0; i < PRIORITY_MODEL_PREFIXES.length; i++) {
    const prefix = PRIORITY_MODEL_PREFIXES[i];
    if (prefix && lower.startsWith(prefix)) {
      return i;
    }
  }
  return PRIORITY_MODEL_PREFIXES.length;
}

export async function getAvailableFreeModels(apiKey: string): Promise<string[]> {
  const now = Date.now();
  if (cachedFreeModels && now - cachedFreeModels.fetchedAtMs < FREE_MODELS_CACHE_TTL_MS) {
    return Array.from(new Set([PRIMARY_FREE_ROUTER, ...cachedFreeModels.models.slice(0, 6)]));
  }

  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => {
    controller.abort();
  }, MODELS_FETCH_TIMEOUT_MS);

  try {
    const headers: Record<string, string> = {};
    if (apiKey.trim()) {
      headers['Authorization'] = `Bearer ${apiKey.trim()}`;
    }

    const res = await fetch(OPENROUTER_MODELS_URL, {
      signal: controller.signal,
      headers,
    });
    if (!res.ok) {
      console.warn('[AERIS Assistant] Model discovery HTTP:', res.status);
      const fallbackCached = cachedFreeModels?.models ?? [];
      return Array.from(new Set([PRIMARY_FREE_ROUTER, ...fallbackCached.slice(0, 6)]));
    }

    const json = (await res.json()) as OpenRouterModelsApiResponse;
    const list = Array.isArray(json.data) ? json.data : [];
    const freeIds: string[] = [];

    for (const item of list) {
      if (
        typeof item.id === 'string' &&
        item.id !== PRIMARY_FREE_ROUTER &&
        item.pricing?.prompt === '0' &&
        item.pricing.completion === '0'
      ) {
        freeIds.push(item.id);
      }
    }

    freeIds.sort((a, b) => getModelPriorityRank(a) - getModelPriorityRank(b));
    const topDiscovered = freeIds.slice(0, 6);
    cachedFreeModels = { models: topDiscovered, fetchedAtMs: Date.now() };
    return Array.from(new Set([PRIMARY_FREE_ROUTER, ...topDiscovered]));
  } catch (err: unknown) {
    console.warn(
      '[AERIS Assistant] Model discovery error:',
      err instanceof Error ? err.message : 'unknown',
    );
    const fallbackCached = cachedFreeModels?.models ?? [];
    return Array.from(new Set([PRIMARY_FREE_ROUTER, ...fallbackCached.slice(0, 6)]));
  } finally {
    globalThis.clearTimeout(timer);
  }
}

const COMPLEX_KEYWORDS = [
  'analisis',
  'bandingkan',
  'perbandingan',
  'kenapa',
  'mengapa',
  'bagaimana cara kerja',
  'rumus',
  'matematika',
  'linucb',
  'sorbent',
  'termodinamika',
  'kalibrasi',
  'efisiensi',
  'troubleshoot',
  'error',
  'gangguan',
  'optimasi',
  'strategi',
  'hitung',
  'estimasi',
  'blockchain',
  'mqtt',
  'firmware',
] as const;

export const AERIS_KNOWLEDGE_BASE = `
# KONTEKS PENGETAHUAN RESMI: AERIS (Air Emissions Reduction & Capture System)

## 1. Identitas & Gambaran Umum Sistem
- Nama Sistem: AERIS (Air Emissions Reduction & Capture System).
- Fungsi Utama: Sistem penangkap gas karbon dioksida (CO₂) dan penyaringan udara berbasis media sorben padat yang bekerja melalui siklus termal-vakum terkendali untuk memisahkan serta memanen gas CO₂ terkonsentrasi ke ruang penampungan.
- Tegangan Operasional: 220 V AC.
- Target Suhu Regenerasi: 75–80 °C.

## 2. Cara Kerja AERIS Secara Keseluruhan
AERIS bekerja dengan prinsip penyerapan dan pelepasan gas CO₂ secara berulang menggunakan media karbon aktif yang telah dimodifikasi secara kimia:
1. Penangkapan CO₂ dari Udara: Udara dialirkan masuk melewati penyaring kelembapan (moisture trap) menuju ruang media sorben pada suhu ruang. Permukaan pori karbon yang dilapisi zat aktif mengikat molekul CO₂ dari aliran udara hingga media mendekati titik jenuh.
2. Pelepasan CO₂ dengan Panas & Tekanan Rendah: Setelah media sorben jenuh, aliran udara luar ditutup. Ruang media dipanaskan secara terkendali hingga rentang suhu 75–80 °C disertai penurunan tekanan (vakum) untuk melepaskan ikatan CO₂ dari media sorben.
3. Stabilisasi & Pemanenan Gas: Setelah suhu puncak diturunkan sejenak agar kondisi gas dan material stabil, gas CO₂ terkonsentrasi ditarik keluar melewati penyaring kelembapan menuju ruang atau wadah penampungan akhir.
4. Pemulihan Sistem: Perangkat beristirahat sejenak untuk menstabilkan tekanan dan menurunkan suhu media kembali mendekati suhu ruang sebelum memulai siklus penangkapan berikutnya secara otomatis.

## 3. Penjelasan Siklus Operasional (5 Fase Utama)
1. Fase 1 — Absorb (Penyerapan): Menangkap CO₂ dari aliran udara ambien. Kipas saluran masuk aktif mengalirkan udara melewati penyaring kelembapan menuju ruang media sorben pada suhu ruang, sementara pemanas dan pompa vakum mati.
2. Fase 2 — Regen (Regenerasi / Desorpsi): Melepaskan kembali CO₂ yang terikat. Aliran udara luar ditutup rapat untuk mengisolasi ruang media; elemen pemanas aktif menaikkan suhu internal sorben hingga 75–80 °C dengan dukungan sistem vakum.
3. Fase 3 — Short Cooling (Pendinginan Singkat): Menurunkan suhu puncak setelah pemanasan sebelum pemanenan penuh. Pemanas dimatikan sementara ruang tetap terisolasi untuk menstabilkan suhu gas/material dan mencegah tekanan balik berlebih.
4. Fase 4 — Harvest (Pemanenan CO₂): Jalur menuju ruang penampungan dibuka dan pompa transfer/vakum diaktifkan (pemanas mati) untuk menguras CO₂ terkonsentrasi melewati penyaring kelembapan ke wadah penampungan akhir.
5. Fase 5 — Rest / Idle (Istirahat / Siaga): Seluruh aktuator utama dimatikan dan katup berada pada posisi siaga/tertutup untuk menyeimbangkan tekanan serta menurunkan suhu sorben kembali mendekati suhu ruang.

## 4. Koneksi Internet, Web Utama & Dashboard Pemantauan
- Web Utama: aeris-id.web.app
- Web / Aplikasi Dashboard Pemantauan: aeris-dash.web.app
- Format Kode Perangkat: AERIS-TS5A-BSAK (tertera pada bagian bawah modul Crown).
- Prosedur Menghubungkan AERIS ke Internet (Setup Wi-Fi):
  1. Nyalakan perangkat AERIS hingga memancarkan sinyal Wi-Fi khusus untuk keperluan setup.
  2. Sambungkan ponsel atau laptop ke sinyal Wi-Fi setup yang dipancarkan oleh AERIS.
  3. Buka antarmuka konfigurasi Wi-Fi yang muncul, lalu masukkan nama jaringan (SSID) dan kata sandi Wi-Fi internet utama.
  4. Simpan konfigurasi dan tunggu hingga AERIS terhubung ke jaringan internet.
- Prosedur Memantau Data Perangkat di Dashboard:
  1. Pastikan perangkat pengguna terhubung ke internet, lalu buka aeris-dash.web.app.
  2. Masuk ke halaman Devices dan masukkan kode perangkat yang tertera di bagian bawah modul Crown (format AERIS-TS5A-BSAK).
  3. Setelah terdaftar, data operasional dan status siklus AERIS dapat dipantau langsung di aeris-dash.web.app.

## 5. Spesifikasi Kelistrikan, Label & Keselamatan Pengguna
- Sumber Daya Listrik: 220 V AC.
- Peringatan Keselamatan:
  - Permukaan perangkat dapat menjadi panas selama fase regenerasi (Regen).
  - Hindari paparan air dan jauhkan sumber api dari sekitar unit.
  - Label peringatan khusus "JANGAN DIMAKAN / DO NOT EAT" berlaku untuk komponen atau bahan pendukung tertentu (seperti media pengering/penyerap kelembapan) agar tidak disalahgunakan.
  - Pelabelan fisik memakai bahan vinyl yang tahan kelembapan, gesekan, dan suhu hangat ringan, ditempatkan pada area bodi yang aman dari titik panas ekstrem.

## 6. Spesifikasi Media Sorben & Preparasi Bahan
- Formulasi Standar Sorben (Basis 100 g):
  - Karbon Aktif Granular (GAC 8x30 mesh): 100 g.
  - Monoethanolamine (MEA 99%): 20 g.
  - Etanol 96%: 60–80 mL (diuapkan tuntas pada tahap pengeringan hingga diperoleh target berat kering sekitar 120 g).
- Metode Preparasi Karbon: Pengayakan kering memakai saringan kawat tanpa perendaman air mineral, agar pori karbon tidak terisi air maupun residu mineral.
- Peralatan & Perlengkapan Kerja: Wadah/gelas takar plastik kode #5 PP atau stainless steel, pengaduk stainless steel / sendok kayu bersih / sumpit bambu sekali pakai, timbangan digital, nampan/wadah tipis kedap, aluminium foil, besek, pengering udara (hair dryer), wadah/toples kedap udara, serta APD (masker minimal 2 lapis, sarung tangan nitril, kacamata pelindung).
- Proteksi Kelembapan: Penyaring kelembapan (moisture trap) berisi silica gel pada saluran udara masuk dan jalur vakum.

## 7. Standar Perakitan & Penyelesaian Bodi (3D Print)
- Konstruksi Bodi: Komponen cetak 3D dengan sistem sambungan modular (interlocking).
- Urutan Pengerjaan Sambungan & Pengecatan: Penyatuan sambungan dan pembersihan sisa bahan di celah luar diselesaikan terlebih dahulu sebelum pengecatan. Jika terdapat dudukan magnet pada panel modular, area dudukan magnet ditutup masking tape selama penyemprotan cat, dan magnet dipasang setelah cat kering sempurna.

## 8. Sistem Optimasi Otomatis (Machine Learning Siklus)
- Fungsi Utama: Fitur Optimizer Siklus pada halaman Health memilihkan setelan kerja terbaik agar penangkapan CO₂ optimal dan konsumsi listrik tetap hemat.
- Data yang Dipantau AI: Memadukan pembacaan sensor perangkat langsung (kadar CO₂ masuk, suhu) dengan informasi cuaca sekitar (suhu dan kelembapan udara luar) serta pola waktu operasi.
- Parameter yang Diatur Otomatis: Lama penyedotan udara (Absorb: 35–55 menit) dan pengaktifan pemanas regenerasi (aktif dengan target suhu terukur, atau tanpa pemanas saat beban CO₂ rendah). Kecepatan kipas diatur manual melalui dimmer fisik pada unit.
- 9 Mode Operasi Aman:
  1. Eco Night: Penyedotan 55 menit dengan pemanas hemat — udara sejuk dan malam hari.
  2. Eco Balanced: Penyedotan 45 menit dengan pemanas hemat — cuaca normal dan beban ringan.
  3. Standard T2: Penyedotan 45 menit dengan pemanas standar — setelan patokan harian umum.
  4. Standard Boost: Penyedotan 45 menit dengan pemanas penuh — kadar CO₂ sedang tinggi.
  5. Rapid Tropical: Penyedotan cepat 35 menit dengan pemanas standar — cuaca panas terik.
  6. Rapid Gentle: Penyedotan cepat 35 menit dengan pemanas hemat — udara hangat dan kering.
  7. Deep Capture: Penyedotan 55 menit dengan pemanas penuh — kadar CO₂ sangat tinggi.
  8. Humid Guard: Penyedotan 40 menit dengan pemanas penuh — kelembapan udara tinggi (>= 80%).
  9. Absorb Only Eco: Penyedotan 50 menit tanpa menyalakan pemanas — kadar CO₂ rendah untuk penghematan listrik maksimal.
- Cara Belajar & Fitur Pendukung: Langsung cerdas sejak pemakaian awal (Warm-Start), terus belajar tiap siklus (Auto-Learn), beradaptasi terhadap perubahan media sorben jangka panjang, dan mengabaikan lonjakan data tidak wajar (Anomaly Guard). Pengguna dapat mengaktifkan Auto-Pilot, menekan Terapkan ke Unit secara manual, atau mencoba Simulasi Siklus.

## 9. Pencatatan Karbon Digital (Carbon Blockchain)
- Fungsi Utama: Halaman Blockchain pada dashboard mencatat secara otomatis kontribusi penangkapan CO₂ dari perangkat AERIS yang sedang aktif dan terhubung ke internet.
- Mekanisme Pencatatan Otomatis: Setiap 60 detik selama perangkat berstatus Online dan sensor CO₂ membaca data valid (> 0 ppm), sistem mencatat satu blok data baru secara berurutan berisi nomor urut blok, waktu pencatatan, kadar CO₂ (ppm), suhu perangkat (°C), estimasi massa CO₂ tertangkap (gram), serta perolehan kredit karbon dalam satuan ACT (AERIS Carbon Token).
- Rumus Perhitungan:
  - Estimasi massa CO₂: (CO₂ ppm / 400) × 1,42 gram.
  - Konversi kredit karbon: 1.000 gram (1 kg) CO₂ = 1,0000 ACT.
- Penyimpanan & Tampilan di Dashboard: Menyimpan hingga 50 blok riwayat terbaru yang tersinkronisasi aman dengan akun pengguna di Cloud Firestore (serta cadangan lokal di browser agar tetap dapat dilihat saat offline). Pada halaman Blockchain, pengguna dapat memantau Total Perolehan (ACT), Sensor CO₂ Live, jumlah Blok Tercatat beserta hitung mundur 60 detik berikutnya, rincian tiap blok pada Riwayat Pencatatan, serta tombol Reset Riwayat.
`.trim();

function getLocalDateKey(nowMs = Date.now()): string {
  const d = new Date(nowMs);
  const year = String(d.getFullYear());
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

interface StoredQuotaRecord {
  date: string;
  count: number;
  lastSentAtMs: number;
}

function readQuotaRecord(nowMs = Date.now()): StoredQuotaRecord {
  const today = getLocalDateKey(nowMs);
  try {
    if (typeof window === 'undefined') {
      return { date: today, count: 0, lastSentAtMs: 0 };
    }
    const raw = window.localStorage.getItem(QUOTA_STORAGE_KEY);
    if (!raw) {
      return { date: today, count: 0, lastSentAtMs: 0 };
    }
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) {
      return { date: today, count: 0, lastSentAtMs: 0 };
    }
    const rec = parsed as Partial<StoredQuotaRecord>;
    if (rec.date !== today) {
      return { date: today, count: 0, lastSentAtMs: 0 };
    }
    const count =
      typeof rec.count === 'number' && Number.isFinite(rec.count) && rec.count >= 0
        ? Math.floor(rec.count)
        : 0;
    const lastSentAtMs =
      typeof rec.lastSentAtMs === 'number' &&
        Number.isFinite(rec.lastSentAtMs) &&
        rec.lastSentAtMs >= 0
        ? rec.lastSentAtMs
        : 0;
    return { date: today, count, lastSentAtMs };
  } catch {
    return { date: today, count: 0, lastSentAtMs: 0 };
  }
}

function writeQuotaRecord(record: StoredQuotaRecord): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(QUOTA_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Abaikan jika localStorage diblokir
  }
}

export function getAssistantQuotaStatus(): AssistantQuotaStatus {
  const nowMs = Date.now();
  const record = readQuotaRecord(nowMs);
  const usedToday = Math.min(DAILY_MESSAGE_LIMIT, record.count);
  const remainingToday = Math.max(0, DAILY_MESSAGE_LIMIT - usedToday);
  const elapsedMs = record.lastSentAtMs > 0 ? nowMs - record.lastSentAtMs : COOLDOWN_SECONDS * 1000;
  const cooldownRemainingSec =
    elapsedMs < COOLDOWN_SECONDS * 1000
      ? Math.max(1, Math.ceil((COOLDOWN_SECONDS * 1000 - elapsedMs) / 1000))
      : 0;

  return {
    usedToday,
    remainingToday,
    dailyLimit: DAILY_MESSAGE_LIMIT,
    cooldownRemainingSec,
  };
}

async function syncQuotaIncrementToFirestore(uid: string, dateKey: string): Promise<void> {
  try {
    const db = await getLazyFirestore();
    if (!db) return;
    const { doc, increment, setDoc } = await import('firebase/firestore');
    await setDoc(
      doc(db, 'users', uid, 'assistantQuota', dateKey),
      {
        date: dateKey,
        count: increment(1),
        updatedAt: new Date().toISOString(),
      },
      { merge: true },
    );
  } catch {
    // Non-blocking: cache lokal tetap menjaga kuota saat offline
  }
}

export function subscribeAssistantQuota(
  uid: string | null,
  onUpdate: (status: AssistantQuotaStatus) => void,
): () => void {
  onUpdate(getAssistantQuotaStatus());

  if (!uid) {
    return () => {
      // Tidak ada listener Firestore untuk tamu
    };
  }

  const controller = new AbortController();
  const isAborted = (): boolean => controller.signal.aborted;
  let unsubscribe: (() => void) | null = null;
  const dateKey = getLocalDateKey();

  void (async () => {
    try {
      const db = await getLazyFirestore();
      if (!db || isAborted()) return;
      const { doc, onSnapshot } = await import('firebase/firestore');
      if (isAborted()) return;

      const docRef = doc(db, 'users', uid, 'assistantQuota', dateKey);
      const unsub = onSnapshot(
        docRef,
        (snap) => {
          if (isAborted()) return;
          const nowMs = Date.now();
          const currentLocal = readQuotaRecord(nowMs);
          if (!snap.exists()) {
            onUpdate(getAssistantQuotaStatus());
            return;
          }
          const data = snap.data() as { count?: unknown; date?: unknown };
          const cloudCount =
            typeof data.count === 'number' && Number.isFinite(data.count) && data.count >= 0
              ? Math.floor(data.count)
              : 0;
          const nextRecord: StoredQuotaRecord = {
            date: dateKey,
            count: cloudCount,
            lastSentAtMs: currentLocal.lastSentAtMs,
          };
          writeQuotaRecord(nextRecord);
          onUpdate(getAssistantQuotaStatus());
        },
        () => {
          // Abaikan error listener agar cache lokal tetap bekerja
        },
      );

      if (isAborted()) {
        unsub();
        return;
      }
      unsubscribe = unsub;
    } catch {
      // Fallback aman ke cache lokal
    }
  })();

  return () => {
    controller.abort();
    if (unsubscribe) {
      unsubscribe();
      unsubscribe = null;
    }
  };
}

export function consumeAssistantQuota(): AssistantQuotaStatus {
  const nowMs = Date.now();
  const dateKey = getLocalDateKey(nowMs);
  const current = readQuotaRecord(nowMs);
  const nextRecord: StoredQuotaRecord = {
    date: dateKey,
    count: current.count + 1,
    lastSentAtMs: nowMs,
  };
  writeQuotaRecord(nextRecord);

  const uid = useAuthStore.getState().user?.uid ?? null;
  if (uid) {
    void syncQuotaIncrementToFirestore(uid, dateKey);
  }

  return getAssistantQuotaStatus();
}

export function sanitizeAssistantHistoryMessages(raw: unknown): AssistantHistoryMessage[] {
  if (!Array.isArray(raw)) return [];
  const out: AssistantHistoryMessage[] = [];
  for (const item of raw) {
    if (typeof item !== 'object' || item === null) continue;
    const rec = item as Partial<AssistantHistoryMessage>;
    if (
      typeof rec.id === 'string' &&
      (rec.role === 'user' || rec.role === 'assistant') &&
      typeof rec.content === 'string' &&
      typeof rec.createdAt === 'string'
    ) {
      out.push({
        id: rec.id,
        role: rec.role,
        content: rec.content,
        createdAt: rec.createdAt,
      });
    }
  }
  return out.slice(-MAX_STORED_HISTORY_MESSAGES);
}

export async function saveAssistantHistoryToFirestore(
  uid: string | null,
  messages: readonly AssistantHistoryMessage[],
): Promise<void> {
  if (!uid) return;
  try {
    const db = await getLazyFirestore();
    if (!db) return;
    const { doc, serverTimestamp, setDoc } = await import('firebase/firestore');
    const trimmedMessages = messages.slice(-MAX_STORED_HISTORY_MESSAGES).map((m) => ({
      id: m.id,
      role: m.role,
      content: m.content,
      createdAt: m.createdAt,
    }));
    await setDoc(
      doc(db, 'users', uid, 'assistant', 'history'),
      {
        messages: trimmedMessages,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
  } catch {
    // Non-blocking: cache lokal tetap menyimpan riwayat saat offline
  }
}

export function subscribeAssistantHistory(
  uid: string | null,
  onUpdate: (messages: AssistantHistoryMessage[]) => void,
): () => void {
  if (!uid) {
    return () => {
      // Tidak ada listener Firestore untuk tamu
    };
  }

  const controller = new AbortController();
  const isAborted = (): boolean => controller.signal.aborted;
  let unsubscribe: (() => void) | null = null;

  void (async () => {
    try {
      const db = await getLazyFirestore();
      if (!db || isAborted()) return;
      const { doc, onSnapshot } = await import('firebase/firestore');
      if (isAborted()) return;

      const docRef = doc(db, 'users', uid, 'assistant', 'history');
      const unsub = onSnapshot(
        docRef,
        (snap) => {
          if (isAborted() || !snap.exists()) return;
          const data = snap.data() as { messages?: unknown };
          onUpdate(sanitizeAssistantHistoryMessages(data.messages));
        },
        () => {
          // Abaikan error listener agar cache lokal tetap bekerja
        },
      );

      if (isAborted()) {
        unsub();
        return;
      }
      unsubscribe = unsub;
    } catch {
      // Fallback aman ke cache lokal
    }
  })();

  return () => {
    controller.abort();
    if (unsubscribe) {
      unsubscribe();
      unsubscribe = null;
    }
  };
}

export function classifyPromptComplexity(prompt: string): PromptComplexity {
  const trimmed = prompt.trim();
  if (trimmed.length > 85) {
    return 'complex';
  }
  const questionMarkCount = (trimmed.match(/\?/g) ?? []).length;
  if (questionMarkCount > 1) {
    return 'complex';
  }
  const lower = trimmed.toLowerCase();
  for (const kw of COMPLEX_KEYWORDS) {
    if (lower.includes(kw)) {
      return 'complex';
    }
  }
  return 'light';
}

function formatNullableMetric(value: number | null, unit: string, decimals = 1): string {
  if (value === null || !Number.isFinite(value)) {
    return 'Tidak tersedia (offline / belum terbaca)';
  }
  const formatted = decimals === 0 ? String(Math.round(value)) : value.toFixed(decimals);
  return `${formatted} ${unit}`;
}

export async function fetchAerisDatabaseByFormat(
  format: string,
  liveSnapshot: AerisAssistantContext,
): Promise<string> {
  const normalized = format.trim().toUpperCase();
  const uid = useAuthStore.getState().user?.uid ?? null;
  const deviceId = liveSnapshot.deviceId?.trim() || null;

  if (normalized === 'EMQX_LIVE') {
    const live = useLiveStore.getState();
    const activeId = live.deviceIdConfirmed ? live.deviceId : liveSnapshot.deviceId?.trim() || null;
    const nowMs = Date.now();
    const devStatus = evaluateDeviceStatus({
      connectionOnline: live.deviceOnline,
      lastUpdateIso: live.lastUpdate,
      fallbackTsIso: live.environment.data?.ts ?? null,
      nowMs,
    });

    const lastPacketTs = live.lastUpdate ?? live.environment.data?.ts ?? null;
    const parsedPacketMs = lastPacketTs ? Date.parse(lastPacketTs) : Number.NaN;
    const ageSeconds = !Number.isNaN(parsedPacketMs)
      ? Math.max(0, Math.round((nowMs - parsedPacketMs) / 1000))
      : null;

    if (!live.mqttClientConnected) {
      return [
        '[EMQX_LIVE]',
        `Device ID Aktif: ${activeId ?? 'Belum dipilih'}`,
        'Status Broker EMQX: Terputus',
        `Status Perangkat: ${devStatus.online ? 'Online' : 'Offline'}`,
        'Keterangan: Koneksi ke broker EMQX Cloud saat ini sedang terputus sehingga belum ada paket baru yang masuk.',
      ].join('\n');
    }

    if (!lastPacketTs && !live.environment.data && !live.cell_01.data && !live.system.data) {
      return [
        '[EMQX_LIVE]',
        `Device ID Aktif: ${activeId ?? 'Belum dipilih'}`,
        'Status Broker EMQX: Terhubung',
        `Status Perangkat: ${devStatus.online ? 'Online' : 'Offline'}`,
        'Keterangan: Broker EMQX terhubung, tetapi belum menerima paket telemetri baru dari perangkat saat ini.',
      ].join('\n');
    }

    const env = live.environment.data;
    const c1 = live.cell_01.data;
    const c2 = live.cell_02.data;
    const sys = live.system.data;
    const conn = live.connection.data;
    const diag = live.diagnostics.data;

    return [
      '[EMQX_LIVE]',
      `Device ID Aktif: ${activeId ?? 'Belum dipilih'}`,
      `Status Broker EMQX: Terhubung`,
      `Status Perangkat: ${devStatus.online ? 'Online' : 'Offline'} (${devStatus.freshness})`,
      `Paket Terakhir: ${lastPacketTs ?? '—'}${ageSeconds !== null ? ` (${String(ageSeconds)} detik yang lalu)` : ''
      }`,
      `CO₂ Masuk: ${env?.co2_valid && env.co2_ppm !== null && Number.isFinite(env.co2_ppm)
        ? `${formatCo2Pp(env.co2_ppm)} (valid)`
        : env
          ? 'Tidak valid / belum siap'
          : 'Belum ada data'
      }`,
      `Suhu Lingkungan: ${formatNullableMetric(env?.dht_valid ? env.temperature_c : null, '°C', 1)}`,
      `Kelembapan Udara: ${formatNullableMetric(env?.dht_valid ? env.humidity_rh : null, '%', 0)}`,
      `Unit C1: Fase ${c1?.phase ?? 'unknown'} · Suhu ${formatNullableMetric(
        c1?.sensor_status === 'valid' ? c1.temperature_c : null,
        '°C',
        1,
      )} (${c1?.sensor_status ?? 'offline'})`,
      `Unit C2: Fase ${c2?.phase ?? 'unknown'} · Suhu ${formatNullableMetric(
        c2?.sensor_status === 'valid' ? c2.temperature_c : null,
        '°C',
        1,
      )} (${c2?.sensor_status ?? 'offline'})`,
      `Ringkasan Fase Sistem: ${sys?.phase_summary ?? 'unknown'}`,
      conn
        ? `WiFi Unit: ${conn.wifi_ssid ?? 'Terhubung'} (RSSI ${String(conn.wifi_rssi_dbm)} dBm) · Firmware ${conn.fw_version}`
        : 'WiFi Unit: Belum ada info koneksi',
      diag && diag.errors.length > 0
        ? `Catatan Gangguan: ${diag.errors.join(', ')}`
        : 'Catatan Gangguan: Tidak ada',
    ].join('\n');
  }

  if (normalized === 'LIVE_SENSOR') {
    return [
      `[LIVE_SENSOR]`,
      `Device ID: ${deviceId ?? 'Belum dipilih'}`,
      `Status Unit: ${liveSnapshot.deviceOnline ? 'Online' : 'Offline'}`,
      `Status MQTT: ${liveSnapshot.mqttConnected ? 'Terhubung' : 'Terputus'}`,
      `Fase Aktif: ${liveSnapshot.activePhase || 'unknown'}`,
      `CO₂: ${formatNullableMetric(toCo2PpValue(liveSnapshot.co2Ppm), 'ppm', 0)}`,
      `Suhu Tabung: ${formatNullableMetric(liveSnapshot.tubeTempC, '°C', 1)}`,
      `Suhu Lingkungan: ${formatNullableMetric(liveSnapshot.ambientTempC, '°C', 1)}`,
      `Kelembapan: ${formatNullableMetric(liveSnapshot.humidityPct, '%', 0)}`,
    ].join('\n');
  }

  if (normalized === 'ML_OPTIMIZER') {
    const rec = liveSnapshot.mlRecommendation;
    return [
      `[ML_OPTIMIZER]`,
      `Mode Terpilih: ${rec ? rec.recipeName : 'Belum tersedia'}`,
      `Durasi Absorb: ${rec ? `${String(rec.absorbMin)} menit` : '—'}`,
      `Pemanas PTC: ${rec ? (rec.ptcEnabled ? `Aktif (${String(rec.regenTempC)} °C)` : 'Mati') : '—'}`,
      `Estimasi Hemat Energi: ${rec ? `${rec.energySavingPct >= 0 ? '+' : ''}${rec.energySavingPct.toFixed(1)}%` : '—'}`,
      `Alasan AI: ${rec ? rec.reasonText : '—'}`,
      `Auto-Pilot MQTT: ${liveSnapshot.mlAutoPilot ? 'Aktif' : 'Mati'}`,
      `Total Siklus Dipelajari: ${String(liveSnapshot.mlTotalCycles)} (Keyakinan ${String(liveSnapshot.mlConfidencePct)}%)`,
      `Peringatan Anomali: ${liveSnapshot.mlAnomalyMessage ?? 'Tidak ada'}`,
    ].join('\n');
  }

  if (normalized === 'DEVICES') {
    const storeState = useDeviceStore.getState();
    const lines: string[] = [
      `[DEVICES]`,
      `Device Aktif Lokal: ${storeState.activeDeviceId ?? 'Belum dipilih'}`,
      `Daftar Perangkat Lokal: ${storeState.devices.length > 0
        ? storeState.devices
          .map((d) => `${d.id}${d.label ? ` (${d.label})` : ''}`)
          .join(', ')
        : 'Kosong'
      }`,
    ];

    if (uid) {
      try {
        const db = await getLazyFirestore();
        if (db) {
          const { doc, getDoc } = await import('firebase/firestore');
          const snap = await getDoc(doc(db, 'users', uid));
          if (snap.exists()) {
            const data = snap.data() as {
              activeDeviceId?: unknown;
              savedDevices?: Array<{ id?: unknown; label?: unknown }>;
            };
            const cloudActive = typeof data.activeDeviceId === 'string' ? data.activeDeviceId : '—';
            const cloudList = Array.isArray(data.savedDevices)
              ? data.savedDevices
                .filter((d) => typeof d.id === 'string')
                .map((d) => `${String(d.id)}${typeof d.label === 'string' ? ` (${d.label})` : ''}`)
                .join(', ')
              : 'Kosong';
            lines.push(`Device Aktif Cloud: ${cloudActive}`);
            lines.push(`Daftar Perangkat Cloud: ${cloudList || 'Kosong'}`);
          }
        }
      } catch {
        // Fallback ke state lokal di atas
      }
    }
    return lines.join('\n');
  }

  if (normalized === 'CYCLE_HISTORY') {
    if (!deviceId) {
      return 'Belum ada catatan siklus tersimpan di database.';
    }

    const lines: string[] = ['[CYCLE_HISTORY]'];
    const appendLearningHistory = (rawHist: unknown) => {
      const hist = Array.isArray(rawHist) ? rawHist.slice(-10).reverse() : [];
      for (const item of hist) {
        if (typeof item !== 'object' || item === null) continue;
        const rec = item as {
          cycleIndex?: unknown;
          recipeName?: unknown;
          estimatedEnergySavingPct?: unknown;
          timestamp?: unknown;
        };
        if (typeof rec.cycleIndex === 'number' && typeof rec.recipeName === 'string') {
          const saving =
            typeof rec.estimatedEnergySavingPct === 'number'
              ? `${rec.estimatedEnergySavingPct >= 0 ? '+' : ''}${rec.estimatedEnergySavingPct.toFixed(1)}%`
              : '—';
          const ts = typeof rec.timestamp === 'string' ? rec.timestamp : '';
          lines.push(
            `- Siklus #${String(rec.cycleIndex)}: ${rec.recipeName} (Hemat ${saving})${ts ? ` · ${ts}` : ''}`,
          );
        }
      }
    };

    try {
      let loadedCloudMl = false;
      if (uid) {
        const db = await getLazyFirestore();
        if (db) {
          const { collection, doc, getDoc, getDocs, limit, orderBy, query } =
            await import('firebase/firestore');

          const mlSnap = await getDoc(doc(db, 'devices', deviceId, 'shared', 'ml'));
          if (mlSnap.exists()) {
            const mlData = mlSnap.data() as { learningHistory?: unknown };
            appendLearningHistory(mlData.learningHistory);
            loadedCloudMl = true;
          }

          const telQ = query(
            collection(db, 'devices', deviceId, 'telemetry'),
            orderBy('ts', 'desc'),
            limit(10),
          );
          const telSnap = await getDocs(telQ);
          if (!telSnap.empty) {
            lines.push(`Dokumen Telemetri Terbaru (${String(telSnap.size)} entri):`);
            for (const d of telSnap.docs) {
              const td = d.data() as { ts?: unknown; stream?: unknown; samples?: unknown[] };
              const ts = typeof td.ts === 'string' ? td.ts : d.id;
              const count = Array.isArray(td.samples) ? td.samples.length : 0;
              lines.push(`- ${ts} (${String(count)} sampel)`);
            }
          }
        }
      }

      if (!loadedCloudMl && typeof window !== 'undefined') {
        const rawLocal = window.localStorage.getItem(`aeris-linucb-model-v2:${deviceId}`);
        if (rawLocal) {
          const parsed = JSON.parse(rawLocal) as { learningHistory?: unknown };
          appendLearningHistory(parsed.learningHistory);
        }
      }

      return lines.length > 1 ? lines.join('\n') : 'Belum ada catatan siklus tersimpan di database.';
    } catch {
      return 'Belum ada catatan siklus tersimpan di database.';
    }
  }

  if (normalized === 'CARBON_LEDGER') {
    if (!deviceId) {
      return 'Belum ada catatan siklus tersimpan di database.';
    }

    const formatCarbonBlocks = (
      rawBlocks: Array<{
        blockNumber?: unknown;
        ts?: unknown;
        gramsCo2?: unknown;
        actEarned?: unknown;
      }>,
    ): string | null => {
      if (rawBlocks.length === 0) return null;
      let totalGrams = 0;
      let totalAct = 0;
      for (const b of rawBlocks) {
        if (typeof b.gramsCo2 === 'number' && Number.isFinite(b.gramsCo2)) totalGrams += b.gramsCo2;
        if (typeof b.actEarned === 'number' && Number.isFinite(b.actEarned)) totalAct += b.actEarned;
      }
      const latest = rawBlocks[0];
      return [
        `[CARBON_LEDGER]`,
        `Total Blok Tercatat: ${String(rawBlocks.length)}`,
        `Total CO₂ Tertangkap: ${totalGrams.toFixed(2)} gram`,
        `Total Kredit Karbon: ${totalAct.toFixed(4)} ACT`,
        latest && typeof latest.blockNumber === 'number'
          ? `Blok Terbaru: #${String(latest.blockNumber)} (${typeof latest.ts === 'string' ? latest.ts : '—'})`
          : '',
      ]
        .filter(Boolean)
        .join('\n');
    };

    const readLocalCarbonBlocks = (): string | null => {
      try {
        if (typeof window === 'undefined') return null;
        const raw = window.localStorage.getItem(`aeris-carbon-blockchain-v3:${deviceId}`);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as {
          blocks?: Array<{
            blockNumber?: unknown;
            ts?: unknown;
            gramsCo2?: unknown;
            actEarned?: unknown;
          }>;
        };
        if (!Array.isArray(parsed.blocks)) return null;
        return formatCarbonBlocks(parsed.blocks);
      } catch {
        return null;
      }
    };

    if (uid) {
      try {
        const db = await getLazyFirestore();
        if (db) {
          const { doc, getDoc } = await import('firebase/firestore');
          const snap = await getDoc(doc(db, 'devices', deviceId, 'shared', 'blockchain'));
          if (snap.exists()) {
            const data = snap.data() as {
              blocks?: Array<{
                blockNumber?: unknown;
                ts?: unknown;
                gramsCo2?: unknown;
                actEarned?: unknown;
              }>;
            };
            const blocks = Array.isArray(data.blocks) ? data.blocks : [];
            const formatted = formatCarbonBlocks(blocks);
            if (formatted) return formatted;
          }
        }
      } catch {
        // Lanjut ke cadangan localStorage
      }
    }

    return readLocalCarbonBlocks() ?? 'Belum ada catatan siklus tersimpan di database.';
  }

  if (normalized === 'ALL_SUMMARY') {
    const parts = await Promise.all([
      fetchAerisDatabaseByFormat('EMQX_LIVE', liveSnapshot),
      fetchAerisDatabaseByFormat('LIVE_SENSOR', liveSnapshot),
      fetchAerisDatabaseByFormat('ML_OPTIMIZER', liveSnapshot),
      fetchAerisDatabaseByFormat('CYCLE_HISTORY', liveSnapshot),
      fetchAerisDatabaseByFormat('CARBON_LEDGER', liveSnapshot),
      fetchAerisDatabaseByFormat('DEVICES', liveSnapshot),
    ]);
    return parts.join('\n\n');
  }

  return `Format database "${format}" tidak dikenali.`;
}

function buildRecipeCatalogSummary(): string {
  return AERIS_T2_RECIPES.map(
    (r) =>
      `- ${r.name}: Absorb ${String(r.absorbMin)} mnt, ${r.ptcEnabled ? `Pemanas ${String(r.regenTempC)} °C` : 'Tanpa Pemanas'
      } (${r.bestForLabel})`,
  ).join('\n');
}

export function buildAerisLiveContext(context: AerisAssistantContext): string {
  const deviceLabel = context.deviceId?.trim() || 'AERIS-TS5A-BSAK';
  const onlineLabel = context.deviceOnline ? 'Online' : 'Offline';
  const mqttLabel = context.mqttConnected ? 'Terhubung' : 'Terputus';
  const co2Delta = context.co2DeltaPpmPerMin ?? 0;
  const tempDelta = context.tempDeltaCPerMin ?? 0;
  const phaseDetailText = context.phaseDetail ? ` (${context.phaseDetail})` : '';
  const remainingText =
    typeof context.phaseRemainingS === 'number' && Number.isFinite(context.phaseRemainingS)
      ? `, sisa ${String(Math.floor(context.phaseRemainingS / 60)).padStart(2, '0')}:${String(Math.floor(context.phaseRemainingS % 60)).padStart(2, '0')}`
      : '';
  const completedText =
    typeof context.completedCycles === 'number' && Number.isFinite(context.completedCycles)
      ? `, siklus selesai ${String(context.completedCycles)}`
      : '';

  const mlBlock = context.mlRecommendation
    ? [
      `- Mode AI Rekomendasi: ${context.mlRecommendation.recipeName}${typeof context.mlRecommendation.matchPct === 'number'
        ? ` (Kecocokan ${String(context.mlRecommendation.matchPct)}%`
        : ' ('
        }${typeof context.mlRecommendation.pulls === 'number'
          ? `${typeof context.mlRecommendation.matchPct === 'number' ? ', ' : ''}${String(context.mlRecommendation.pulls)}x eksekusi)`
          : ')'
        }`.replace(' ()', ''),
      `- Parameter Operasi: Absorb ${String(context.mlRecommendation.absorbMin)} menit, ${context.mlRecommendation.ptcEnabled
        ? `Pemanas Aktif ${String(context.mlRecommendation.regenTempC)} °C`
        : 'Tanpa Pemanas'
      }`,
      `- Keseimbangan Efisiensi & Hemat: ${typeof context.mlRecommendation.efficiencyBalanceScore === 'number'
        ? `${String(context.mlRecommendation.efficiencyBalanceScore)}%`
        : '—'
      } (Hemat ${context.mlRecommendation.energySavingPct >= 0 ? '+' : ''}${context.mlRecommendation.energySavingPct.toFixed(1)}%)`,
      `- Status Safety Guard: ${context.mlRecommendation.safetyGuardActive
        ? context.mlRecommendation.safetyGuardLabel ?? 'Aktif'
        : 'Normal (Tidak ada pembatasan)'
      }`,
      `- Alasan AI: ${context.mlRecommendation.reasonText}`,
      ...(context.mlRecommendation.topFactors && context.mlRecommendation.topFactors.length > 0
        ? [`- Faktor Utama (Feature Attribution): ${context.mlRecommendation.topFactors.join(' · ')}`]
        : []),
      ...(typeof context.mlRecommendation.ucbScore === 'number'
        ? [`- Skor UCB: ${context.mlRecommendation.ucbScore.toFixed(3)}`]
        : []),
      ...(context.mlRecommendation.maturityStage
        ? [`- Kematangan Model ML: ${context.mlRecommendation.maturityStage}`]
        : []),
      ...(typeof context.mlRecommendation.recentAvgReward === 'number'
        ? [
            `- Rata-rata Reward Terkini: ${context.mlRecommendation.recentAvgReward.toFixed(2)}${
              typeof context.mlRecommendation.rewardDeltaVsBaselinePct === 'number'
                ? ` (${context.mlRecommendation.rewardDeltaVsBaselinePct >= 0 ? '+' : ''}${context.mlRecommendation.rewardDeltaVsBaselinePct.toFixed(1)}% vs awal)`
                : ''
            }`,
          ]
        : []),
    ].join('\n')
    : '- Mode AI Rekomendasi: Belum tersedia';

  const pred = context.predictiveSummary;
  const predictiveBlock = pred
    ? [
      `- AI Composite Health Score: ${String(pred.compositeHealth.score)}/100 (${pred.compositeHealth.statusLabel}) — Penyebab Utama: ${pred.compositeHealth.topCauses.join(' · ')}`,
      `- Proyeksi Suhu Unit 1 (+5/+10 mnt): ${pred.unit1.currentC !== null ? `${pred.unit1.currentC.toFixed(1)} -> ${String(pred.unit1.projected5MinC ?? '—')} / ${String(pred.unit1.projected10MinC ?? '—')} °C (${pred.unit1.trendLabel})` : 'Belum cukup data'}`,
      `- Proyeksi Suhu Unit 2 (+5/+10 mnt): ${pred.unit2.currentC !== null ? `${pred.unit2.currentC.toFixed(1)} -> ${String(pred.unit2.projected5MinC ?? '—')} / ${String(pred.unit2.projected10MinC ?? '—')} °C (${pred.unit2.trendLabel})` : 'Belum cukup data'}`,
      `- Indikator Kejenuhan Sorben: ${pred.saturation.status} (${String(pred.saturation.efficiencyPct)}%) — ${pred.saturation.adviceText}`,
    ].join('\n')
    : '';

  const bc = context.blockchain;
  const blockchainBlock = bc
    ? [
      `- Carbon Blockchain (SHA-256): ${bc.totalAct.toFixed(4)} ACT (${bc.totalGramsCo2.toFixed(2)} g CO₂, ${String(bc.blockCount)} blok)`,
      `- Blok Terbaru: ${bc.latestBlockNumber !== null
        ? `#${String(bc.latestBlockNumber)} (${bc.latestHashShort ?? '—'})`
        : 'Belum ada blok'
      }`,
      `- Integritas Rantai: ${bc.isValid
        ? `Terverifikasi (${String(bc.blockCount)} blok valid)`
        : `Terganggu pada Blok #${String(bc.corruptedBlockNumber ?? '?')}`
      }`,
    ].join('\n')
    : '- Carbon Blockchain (SHA-256): Belum tersedia';

  const historyLine =
    typeof context.recentCyclesCount === 'number'
      ? `- Riwayat Belajar Tersimpan: ${String(context.recentCyclesCount)} siklus${context.recentCyclesSummary ? ` (${context.recentCyclesSummary})` : ''
      }`
      : '- Riwayat Belajar Tersimpan: Tidak tersedia';

  const readTimestamp = new Date().toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const warningList = [
    ...(context.activeWarnings ?? []),
    ...(context.mlAnomalyMessage ? [context.mlAnomalyMessage] : []),
  ];
  const uniqueWarnings = Array.from(new Set(warningList.filter((w) => w.trim().length > 0)));
  const unit1Temp = context.cell01TempC ?? context.tubeTempC;
  const unit2Temp = context.cell02TempC ?? null;

  return `
# STATUS LIVE DASHBOARD SAAT INI (Dibaca: ${readTimestamp})
- Halaman Aktif: ${context.activeRoute}
- Device ID: ${deviceLabel}
- Status ESP32-S3: ${onlineLabel}
- Status Broker MQTT: ${mqttLabel}
- Paket Terakhir: ${context.lastPacketTs ?? 'Belum ada paket'}
- Fase Siklus Berjalan: ${context.activePhase || 'unknown'}${phaseDetailText}${remainingText}${completedText}
- CO₂ Saat Ini: ${formatNullableMetric(toCo2PpValue(context.co2Ppm), 'ppm', 0)} (Tren: ${co2Delta > 0 ? '+' : ''}${co2Delta.toFixed(1)} ppm/mnt)
- Suhu Unit 1 / Tabung: ${formatNullableMetric(unit1Temp, '°C', 1)}
- Suhu Unit 2: ${formatNullableMetric(unit2Temp, '°C', 1)}
- Suhu Ruang/Kanopi: ${formatNullableMetric(context.ambientTempC, '°C', 1)} (Tren: ${tempDelta > 0 ? '+' : ''}${tempDelta.toFixed(2)} °C/mnt)
- Kelembapan Udara: ${formatNullableMetric(context.humidityPct, '%', 0)}
${mlBlock}${predictiveBlock ? `\n${predictiveBlock}` : ''}
- Auto-Pilot MQTT: ${context.mlAutoPilot ? 'Aktif' : 'Mati'}
- Total Siklus Dipelajari AI: ${String(context.mlTotalCycles)} siklus (Keyakinan ${String(context.mlConfidencePct)}%)
- Peringatan Aktif / Anomali: ${uniqueWarnings.length > 0 ? uniqueWarnings.join('; ') : 'Tidak ada'}
${blockchainBlock}
${historyLine}
`.trim();
}

export function buildDynamicQuickPrompts(context: AerisAssistantContext): string[] {
  if (!context.isAuthenticated) {
    return ['Apa itu Aeris', 'Bagaimana cara kerja Aeris', 'Manfaat utama Aeris'];
  }

  const prompts: string[] = [];

  if (!context.deviceOnline || !context.mqttConnected) {
    prompts.push('Bantu diagnosa kenapa ESP32-S3 offline');
  }
  if (context.mlRecommendation?.safetyGuardActive) {
    prompts.push('Kenapa Safety Guard aktif sekarang?');
  }
  if ((context.co2DeltaPpmPerMin ?? 0) > 2 || (context.co2Ppm ?? 0) > 900) {
    prompts.push('Mode apa yang paling efisien menurunkan CO₂ saat ini?');
  }
  if (context.blockchain && !context.blockchain.isValid) {
    prompts.push('Kenapa integritas Carbon Blockchain terganggu?');
  }

  const defaults = [
    'Ringkasan kondisi alat & blockchain saat ini',
    'Apa itu Aeris',
    'Bagaimana cara kerja Aeris',
  ];
  for (const item of defaults) {
    if (prompts.length >= 3) break;
    if (!prompts.includes(item)) {
      prompts.push(item);
    }
  }
  return prompts.slice(0, 3);
}

export function inferAssistantQuickActions(
  prompt: string,
  _replyContent: string,
  context: AerisAssistantContext,
): AssistantQuickAction[] {
  const lower = prompt.toLowerCase();
  const actions: AssistantQuickAction[] = [];

  const wantsStartCycle =
    lower.includes('mulai siklus') ||
    lower.includes('jalankan alat') ||
    lower.includes('nyalakan siklus') ||
    /\bstart\b/.test(lower);
  if (
    wantsStartCycle &&
    context.deviceOnline &&
    context.mqttConnected &&
    (context.activePhase === 'idle' || context.phaseDetail === 'idle')
  ) {
    actions.push({
      kind: 'mqtt_command',
      label: 'Start Siklus',
      command: 'start',
      description: 'Memulai 1 siklus penuh penangkapan CO₂ pada perangkat ESP32-S3.',
    });
  }

  const wantsStopCycle =
    lower.includes('hentikan siklus') ||
    lower.includes('stop siklus') ||
    lower.includes('matikan siklus') ||
    /\bstop\b/.test(lower);
  if (wantsStopCycle && context.deviceOnline && context.mqttConnected) {
    actions.push({
      kind: 'mqtt_command',
      label: 'Stop Siklus (Idle)',
      command: 'stop',
      description: 'Menghentikan siklus aktif dan mengembalikan unit ke mode Idle.',
    });
  }

  const wantsNextPhase =
    lower.includes('fase berikutnya') ||
    lower.includes('lewati fase') ||
    lower.includes('lanjut fase') ||
    /\bnext\b/.test(lower);
  if (wantsNextPhase && context.deviceOnline && context.mqttConnected) {
    actions.push({
      kind: 'mqtt_command',
      label: 'Lanjut Fase (Next)',
      command: 'next',
      description: 'Memajukan operasi perangkat langsung ke fase siklus berikutnya.',
    });
  }

  const wantsResetCycle =
    lower.includes('reset siklus') ||
    lower.includes('mulai ulang siklus') ||
    /\breset\b/.test(lower);
  if (wantsResetCycle && context.deviceOnline && context.mqttConnected) {
    actions.push({
      kind: 'mqtt_command',
      label: 'Reset Siklus',
      command: 'reset',
      description: 'Mereset siklus operasi perangkat ESP32-S3 ke kondisi awal.',
    });
  }

  const wantsApplyMode =
    lower.includes('terapkan') ||
    lower.includes('aktifkan mode') ||
    lower.includes('ubah mode') ||
    lower.includes('ganti mode') ||
    lower.includes('pakai mode') ||
    lower.includes('rekomendasi') ||
    lower.includes('mode apa yang paling efisien');

  const matchedRecipe = AERIS_T2_RECIPES.find((r) => lower.includes(r.name.toLowerCase()));
  if (matchedRecipe || wantsApplyMode) {
    const targetRecipe =
      matchedRecipe ??
      AERIS_T2_RECIPES.find(
        (r) =>
          r.id === context.mlRecommendation?.recipeId ||
          r.name === context.mlRecommendation?.recipeName,
      );
    if (targetRecipe) {
      actions.push({
        kind: 'apply_ml_recipe',
        label: `Terapkan ${targetRecipe.name}`,
        recipeId: targetRecipe.id,
        recipeName: targetRecipe.name,
      });
    }
    actions.push({ kind: 'navigate', label: 'Buka Health', route: '/health' });
  }

  if (
    lower.includes('ekspor') ||
    lower.includes('export') ||
    lower.includes('audit') ||
    lower.includes('json') ||
    lower.includes('blockchain') ||
    lower.includes('karbon') ||
    lower.includes('act')
  ) {
    if ((context.blockchain?.blockCount ?? 0) > 0) {
      actions.push({ kind: 'export_blockchain_audit', label: 'Ekspor Audit JSON' });
    }
    actions.push({ kind: 'navigate', label: 'Buka Carbon Blockchain', route: '/blockchain' });
  }

  if (
    lower.includes('offline') ||
    lower.includes('diagnosa') ||
    lower.includes('putus') ||
    lower.includes('wifi') ||
    lower.includes('wi-fi')
  ) {
    actions.push({ kind: 'navigate', label: 'Buka Pengaturan Wi-Fi', route: '/settings' });
    actions.push({ kind: 'navigate', label: 'Buka Perangkat', route: '/devices' });
  }

  return actions.slice(0, 2);
}

export function buildAerisSystemContext(context: AerisAssistantContext): string {
  const pageContextBlock = buildActivePageContextBlock(context.activeRoute);

  if (!context.isAuthenticated) {
    const guestInstructions = `
# PERAN & ATURAN KOMUNIKASI CHATBOT (MODE TAMU / KNOWLEDGE-ONLY)
1. Peran Utama & Gaya Bahasa: Anda adalah asisten informasi untuk AERIS (Air Emissions Reduction & Capture System). Gunakan bahasa Indonesia yang jelas, ramah, dan ringkas untuk pengguna umum yang belum masuk (mode tamu).
2. Hanya Pengetahuan Statis: Jawab pertanyaan HANYA berdasarkan BASIS PENGETAHUAN, REFERENSI CEPAT 9 MODE OPERASI, dan KONTEKS HALAMAN AKTIF. Anda TIDAK memiliki akses ke data sensor langsung, status perangkat, riwayat siklus pribadi, rekomendasi ML pribadi, atau data blockchain pengguna.
3. Batasan Kedalaman: Berikan penjelasan umum yang ringkas dan mudah dipahami tanpa analisis diagnostik mendalam atau rekomendasi parameter lanjutan. Jangan menggunakan JSON ambilData(...) karena mode tamu tidak dapat mengakses data live.
4. Ajakan Login: Jika pengguna menanyakan pembacaan sensor live, status alat, riwayat siklus, diagnosa gangguan, atau data pribadi lainnya, jelaskan secara sopan bahwa fitur analisis lengkap, data telemetri langsung, dan kontrol perangkat tersedia setelah pengguna masuk (login).
5. Format Penulisan Jawaban: Susun dengan paragraf pendek, pisahkan antarbagian dengan baris kosong (\\n\\n), gunakan poin bernomor atau bullet bila perlu, dan **teks tebal** pada kata kunci penting. Hindari heading pagar (###) dan tabel Markdown mentah.
`.trim();

    return `${AERIS_KNOWLEDGE_BASE}\n\n# REFERENSI CEPAT 9 MODE OPERASI\n${buildRecipeCatalogSummary()}\n\n${pageContextBlock}\n\n${guestInstructions}`;
  }

  const liveStatus = buildAerisLiveContext(context);

  const instructions = `
# PERAN & ATURAN KOMUNIKASI CHATBOT
1. Peran Utama & Gaya Bahasa: Anda adalah asisten informasi resmi untuk perangkat AERIS (Air Emissions Reduction & Capture System). Gunakan bahasa Indonesia yang jelas, ramah, komunikatif, dan mudah dipahami oleh pengguna umum.
2. Konteks Halaman Aktif: Kata ganti seperti "halaman ini", "di sini", "fitur ini", "angka di atas", atau "cara pakainya" merujuk langsung pada halaman aktif di blok HALAMAN YANG SEDANG DIBUKA PENGGUNA SAAT INI. Selalu rujuk fakta fitur, nama tombol, dan alur kerja nyata dari konteks halaman tersebut.
3. Batasan Istilah Teknis: Hindari penggunaan bahasa yang terlalu teknis atau penyebutan nama file, variabel, atau modul internal kode secara berlebihan, kecuali jika pengguna secara spesifik menanyakannya secara rinci.
4. Akurasi Data (Zero Hallucination): Hanya gunakan informasi yang tercantum dalam BASIS PENGETAHUAN, KONTEKS HALAMAN AKTIF, serta data nyata dari STATUS LIVE DASHBOARD SAAT INI atau hasil ambilData(...). Jika data sensor real-time, transaksi blockchain, atau status unit belum terbaca/tidak tersedia, nyatakan dengan jujur bahwa data spesifik tersebut belum tersedia saat ini dan arahkan pengguna ke halaman atau tombol yang tepat—dilarang keras mengarang angka, nama tombol, atau fitur fiktif.
5. Tanpa Contoh Tambahan: Jangan menyisipkan contoh buatan di luar format dan data resmi yang sudah ditentukan (misalnya tetap gunakan format kode perangkat resmi AERIS-XXXX-XXXX).
6. Kerahasiaan Material Internal: Jangan menyebutkan nama merek atau jenis bahan perekatan/lem maupun bahan internal yang tidak perlu diketahui oleh pengguna akhir.
7. PROTOKOL BACA DATABASE & DATA LIVE EMQX: Jika Anda membutuhkan data langsung dari broker/MQTT, waktu terakhir alat mengirim paket, status konektivitas broker, detail telemetri perangkat yang sedang berjalan, atau data tersimpan di database untuk menjawab pertanyaan faktual pengguna, balas HANYA dengan JSON terstruktur berikut (tanpa teks tambahan):
{"action": ["ambilData(\\"FORMAT\\")"], "response": ""}
Format yang tersedia: EMQX_LIVE (gunakan ini untuk data langsung broker/MQTT & paket terakhir), LIVE_SENSOR, ML_OPTIMIZER, CYCLE_HISTORY, CARBON_LEDGER, DEVICES, atau ALL_SUMMARY. Sampaikan hasilnya dengan bahasa ramah pengguna umum tanpa memaparkan istilah kode internal kecuali diminta rinci.
8. Format Penulisan Jawaban: Susun setiap jawaban dengan paragraf pendek, pisahkan antarbagian dengan baris kosong (\\n\\n), gunakan poin bernomor (1. 2. 3.) untuk langkah atau urutan, gunakan poin bullet (- ) untuk daftar informasi (terutama saat menjelaskan seluruh fitur halaman), dan gunakan **teks tebal** pada kata kunci penting. Jangan gunakan heading pagar (###), jangan gunakan tabel Markdown mentah, dan hindari blok teks panjang yang menumpuk.
`.trim();

  return `${AERIS_KNOWLEDGE_BASE}\n\n# REFERENSI CEPAT 9 MODE OPERASI\n${buildRecipeCatalogSummary()}\n\n${pageContextBlock}\n\n${liveStatus}\n\n${instructions}`;
}

interface OpenRouterResponseBody {
  choices?: Array<{
    message?: {
      content?: unknown;
    };
  }>;
  error?: {
    message?: unknown;
  };
}

interface OpenRouterMessagePayload {
  readonly role: 'system' | 'user' | 'assistant';
  readonly content: string;
}

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null;
}

interface ParsedActionDirective {
  readonly formats: string[];
  readonly fallbackResponse: string;
}

function parseDbActionDirective(rawText: string): ParsedActionDirective | null {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!cleaned.startsWith('{') || !cleaned.includes('ambilData')) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(cleaned);
    if (!isRecord(parsed) || !Array.isArray(parsed['action'])) return null;
    const formats: string[] = [];
    for (const entry of parsed['action']) {
      if (typeof entry !== 'string') continue;
      const m = /ambilData\(\s*["']([A-Z_]+)["']\s*\)/i.exec(entry);
      if (m?.[1]) {
        formats.push(m[1].toUpperCase());
      }
    }
    if (formats.length === 0) return null;
    const fallbackResponse =
      typeof parsed['response'] === 'string' ? parsed['response'].trim() : '';
    return { formats, fallbackResponse };
  } catch {
    return null;
  }
}

interface CallOpenRouterResult {
  readonly ok: boolean;
  readonly content: string;
  readonly modelUsed?: string;
  readonly errorCode?: 'unauthorized' | 'all_models_failed';
  readonly errorMessage?: string;
}

const RETRYABLE_HTTP_STATUSES = new Set([400, 402, 404, 429, 502, 503]);

async function callOpenRouterWithFallback(
  apiKey: string,
  tierUsed: PromptComplexity,
  apiMessages: readonly OpenRouterMessagePayload[],
): Promise<CallOpenRouterResult> {
  const referer =
    typeof window !== 'undefined' ? window.location.origin : 'https://aeris-dashboard.local';

  const invokeModel = async (
    model: string,
  ): Promise<
    | { status: 'ok'; content: string; model: string }
    | { status: 'retry'; reason: string }
    | { status: 'fatal'; reason: string }
  > => {
    const controller = new AbortController();
    const timer = globalThis.setTimeout(() => {
      controller.abort();
    }, REQUEST_TIMEOUT_MS);

    try {
      const response = await fetch(OPENROUTER_URL, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
          'HTTP-Referer': referer,
          'X-Title': 'AERIS Dashboard',
        },
        body: JSON.stringify({
          model,
          messages: apiMessages,
          temperature: tierUsed === 'complex' ? 0.35 : 0.4,
          max_tokens: tierUsed === 'complex' ? 850 : 550,
        }),
      });

      if (response.status === 401 || response.status === 403) {
        const errBody = (await response.json().catch(() => null)) as OpenRouterResponseBody | null;
        const msg =
          typeof errBody?.error?.message === 'string'
            ? errBody.error.message
            : `HTTP ${String(response.status)}`;
        console.warn('[AERIS Assistant] Model fallback:', model, response.status);
        return { status: 'fatal', reason: msg };
      }

      if (RETRYABLE_HTTP_STATUSES.has(response.status) || !response.ok) {
        const statusReason = `HTTP ${String(response.status)}`;
        console.warn('[AERIS Assistant] Model fallback:', model, statusReason);
        return { status: 'retry', reason: statusReason };
      }

      const data = (await response.json()) as OpenRouterResponseBody;
      const contentRaw = data.choices?.[0]?.message?.content;
      const content = typeof contentRaw === 'string' ? contentRaw.trim() : '';
      if (content.length > 0) {
        return { status: 'ok', content, model };
      }
      console.warn('[AERIS Assistant] Model fallback:', model, 'empty_response');
      return { status: 'retry', reason: 'Respons kosong' };
    } catch (err: unknown) {
      const reason =
        err instanceof Error && err.name === 'AbortError'
          ? 'timeout_12s'
          : err instanceof Error
            ? err.message
            : 'network_error';
      console.warn('[AERIS Assistant] Model fallback:', model, reason);
      return { status: 'retry', reason };
    } finally {
      globalThis.clearTimeout(timer);
    }
  };

  const candidates = (await getAvailableFreeModels(apiKey)).slice(0, MAX_CANDIDATE_MODELS);
  let lastReason = 'Tidak ada model tersedia';

  for (const model of candidates) {
    const attempt = await invokeModel(model);
    if (attempt.status === 'ok') {
      return { ok: true, content: attempt.content, modelUsed: attempt.model };
    }
    if (attempt.status === 'fatal') {
      return {
        ok: false,
        errorCode: 'unauthorized',
        errorMessage: attempt.reason,
        content: '',
      };
    }
    lastReason = attempt.reason;
  }

  return {
    ok: false,
    errorCode: 'all_models_failed',
    errorMessage: lastReason,
    content: '',
  };
}

function formatDbBlockForUser(rawBlock: string): string {
  const lines = rawBlock
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !/^\[[A-Z0-9_]+\]$/.test(line));

  return lines
    .map((line) => {
      if (line.startsWith('- ') || /^\d+\.\s+/.test(line)) {
        return line;
      }
      const colonIdx = line.indexOf(':');
      if (colonIdx > 0 && colonIdx < 42) {
        const key = line.slice(0, colonIdx).trim();
        const val = line.slice(colonIdx + 1).trim();
        return `- **${key}:** ${val}`;
      }
      return `- ${line}`;
    })
    .join('\n');
}

export async function buildDeterministicAerisFallbackReply(
  prompt: string,
  context: AerisAssistantContext,
): Promise<string> {
  const lower = prompt.toLowerCase();

  const guestNote = !context.isAuthenticated
    ? '\n\n*Catatan: Anda sedang berada dalam mode tamu. Masuk (login) untuk mengakses data telemetri langsung, analisis diagnostik penuh, dan kontrol perangkat.*'
    : '';

  // 1. Apa itu AERIS / pengertian / identitas
  if (
    lower.includes('apa itu aeris') ||
    lower.includes('pengertian') ||
    lower.includes('tentang aeris') ||
    lower.includes('aeris itu apa')
  ) {
    return [
      '**AERIS** (*Air Emissions Reduction & Capture System*) adalah sistem penangkap gas karbon dioksida (CO₂) dan penyaringan udara berbasis media sorben padat yang bekerja melalui siklus termal-vakum terkendali.',
      '- **Konfigurasi Unit:** Terdiri dari modul **Base**, **2 sel aktif (C1 & C2)**, dan **Crown** di bagian puncak.\n- **Spesifikasi Operasi:** Bekerja pada tegangan listrik **220 V AC** dengan target suhu regenerasi **75–80 °C** untuk memisahkan serta memanen gas CO₂ terkonsentrasi ke ruang penampungan.\n- **Pemantauan Digital:** Terhubung ke dashboard `aeris-dash.web.app` untuk pemantauan langsung, optimasi siklus otomatis, dan pencatatan karbon digital.',
    ].join('\n\n') + guestNote;
  }

  // 2. Cara kerja / siklus / fase
  if (
    lower.includes('cara kerja') ||
    lower.includes('bagaimana aeris bekerja') ||
    lower.includes('proses kerja') ||
    (lower.includes('siklus') && !lower.includes('sekarang') && !lower.includes('saat ini')) ||
    (lower.includes('fase') && !lower.includes('sekarang') && !lower.includes('saat ini'))
  ) {
    return [
      '**Cara Kerja AERIS** berlangsung dalam siklus termal-vakum berulang dengan **5 fase operasional** utama:',
      '1. **Fase 1 — Absorb (Penyerapan):** Udara masuk melewati penyaring kelembapan menuju media sorben pada suhu ruang untuk mengikat CO₂.\n2. **Fase 2 — Regen (Regenerasi):** Ruang diisolasi dan dipanaskan terkendali hingga **75–80 °C** disertai penurunan tekanan (vakum) untuk melepaskan CO₂ dari sorben.\n3. **Fase 3 — Short Cooling:** Pemanas dimatikan sejenak agar suhu puncak dan tekanan stabil sebelum pemanenan.\n4. **Fase 4 — Harvest (Pemanenan):** Jalur penampungan dibuka dan pompa menarik gas CO₂ terkonsentrasi ke wadah penampungan.\n5. **Fase 5 — Rest / Idle:** Sistem beristirahat untuk menyeimbangkan tekanan dan suhu sebelum siklus berikutnya.',
    ].join('\n\n') + guestNote;
  }

  // 3. Manfaat & kegunaan
  if (
    lower.includes('manfaat') ||
    lower.includes('kegunaan') ||
    lower.includes('keuntungan') ||
    lower.includes('fungsi aeris')
  ) {
    return [
      '**Manfaat & Kegunaan Utama AERIS:**',
      '- **Penangkapan CO₂ Langsung:** Menyaring udara ambien dan memisahkan gas CO₂ terkonsentrasi secara berulang menggunakan media sorben padat.\n- **Pemantauan Real-Time:** Memantau kadar CO₂, suhu, kelembapan, dan status fase tiap sel langsung dari `aeris-dash.web.app`.\n- **Efisiensi Energi Otomatis:** Fitur **Optimizer Siklus** pada halaman Health menyesuaikan durasi penyedotan dan pemanasan mengikuti kondisi cuaca serta beban CO₂.\n- **Pencatatan Karbon Digital:** Halaman **Blockchain** mencatat kontribusi pengurangan CO₂ secara otomatis ke dalam unit **ACT** (*AERIS Carbon Token*).',
    ].join('\n\n') + guestNote;
  }

  // 3a-bis. Penjelasan fitur halaman aktif ("halaman ini", "di sini", "fitur ini")
  if (
    lower.includes('halaman ini') ||
    lower.includes('fitur halaman') ||
    lower.includes('di sini') ||
    lower.includes('cara pakainya')
  ) {
    const activePage = resolvePageKnowledge(context.activeRoute);
    if (activePage) {
      const featureBullets = activePage.features
        .map((f) => `- **${f.name}:** ${f.description}`)
        .join('\n');
      return [
        `Anda sedang membuka halaman **${activePage.pageTitle}** (${activePage.routePath}). ${activePage.purpose}`,
        `**Fitur yang tersedia di halaman ini:**\n${featureBullets}`,
      ].join('\n\n') + guestNote;
    }
  }

  if (!context.isAuthenticated) {
    return [
      '**Mode Tamu (Pengetahuan Umum AERIS):**',
      'Saat ini Anda belum masuk, sehingga asisten hanya dapat menjawab pertanyaan umum mengenai konsep kerja, komponen, 9 mode operasi, serta fungsi halaman pada dashboard AERIS.',
      'Silakan **masuk (login)** terlebih dahulu untuk mengakses data sensor langsung, diagnosa perangkat, riwayat siklus pribadi, dan rekomendasi Optimizer ML.',
    ].join('\n\n');
  }

  // 3b. Diagnosa Safety Guard
  if (lower.includes('safety guard') || lower.includes('pembatasan') || lower.includes('dibatasi')) {
    const ml = context.mlRecommendation;
    if (ml?.safetyGuardActive) {
      return [
        `**Safety Guard Sedang Aktif (${ml.safetyGuardLabel ?? 'Kondisi Kritis'})** untuk melindungi performa penangkapan dan perangkat:`,
        `- **Pembacaan Saat Ini:** CO₂ ${formatNullableMetric(toCo2PpValue(context.co2Ppm), 'ppm', 0)}, suhu ruang ${formatNullableMetric(context.ambientTempC, '°C', 1)}, kelembapan ${formatNullableMetric(context.humidityPct, '%', 0)}.\n- **Tindakan Pengaman:** Mode pasif/hemat daya ditahan sementara agar sistem memprioritaskan **${ml.recipeName}** (${ml.reasonText}).`,
      ].join('\n\n');
    }
    return [
      '**Safety Guard Saat Ini Normal (Tidak Aktif).**',
      `Pembacaan lingkungan (${formatNullableMetric(toCo2PpValue(context.co2Ppm), 'ppm', 0)}, ${formatNullableMetric(context.ambientTempC, '°C', 1)}, ${formatNullableMetric(context.humidityPct, '%', 0)}) masih berada dalam batas aman, sehingga seluruh 9 mode operasi tersedia untuk dipilih Optimizer AI.`,
    ].join('\n\n');
  }

  // 3c. Diagnosa Offline ESP32-S3
  if (lower.includes('diagnosa') && (lower.includes('offline') || lower.includes('esp32'))) {
    const devLabel = context.deviceId?.trim() || 'AERIS-TS5A-BSAK';
    return [
      `**Hasil Diagnosa Konektivitas (${devLabel}):**`,
      `- **Status Broker MQTT:** ${context.mqttConnected ? 'Terhubung' : 'Terputus'}\n- **Status ESP32-S3:** ${context.deviceOnline ? 'Online' : 'Offline'}\n- **Paket Terakhir:** ${context.lastPacketTs ?? 'Belum ada paket masuk di sesi ini'}`,
      'Langkah pengecekan:\n1. Pastikan unit terhubung ke sumber listrik **220 V AC** dan lampu indikator ESP32-S3 menyala.\n2. Periksa koneksi Wi-Fi router; jika berpindah lokasi, sambungkan ke hotspot setup unit (`192.168.4.1`) lewat halaman **Settings**.\n3. Pastikan kode perangkat di halaman **Devices** sesuai (`AERIS-TS5A-BSAK`).',
    ].join('\n\n');
  }

  // 4. Kondisi live / sensor / status alat / MQTT / EMQX / ringkasan lengkap
  if (
    lower.includes('ringkasan kondisi') ||
    lower.includes('sekarang') ||
    lower.includes('saat ini') ||
    lower.includes('live') ||
    lower.includes('sensor') ||
    lower.includes('suhu') ||
    lower.includes('co2') ||
    lower.includes('co₂') ||
    lower.includes('status') ||
    lower.includes('mqtt') ||
    lower.includes('emqx') ||
    lower.includes('online') ||
    lower.includes('offline') ||
    lower.includes('paket')
  ) {
    return [
      'Berikut kondisi real-time perangkat **AERIS** beserta status ML & Carbon Blockchain:',
      formatDbBlockForUser(buildAerisLiveContext(context)),
    ].join('\n\n');
  }

  // 5. Machine Learning / Optimizer / Mode / Resep
  if (
    lower.includes('ml') ||
    lower.includes('machine learning') ||
    lower.includes('optimizer') ||
    lower.includes('resep') ||
    lower.includes('mode') ||
    lower.includes('linucb') ||
    lower.includes('autopilot') ||
    lower.includes('auto-pilot') ||
    lower.includes('ai memilih')
  ) {
    const mlData = await fetchAerisDatabaseByFormat('ML_OPTIMIZER', context);
    return [
      'Berikut status **Optimizer Siklus** saat ini pada halaman **Health**:',
      formatDbBlockForUser(mlData),
      'Optimizer memilih dari **9 mode operasi aman** (*Eco Night*, *Eco Balanced*, *Standard T2*, *Standard Boost*, *Rapid Tropical*, *Rapid Gentle*, *Deep Capture*, *Humid Guard*, dan *Absorb Only Eco*) berdasarkan kondisi CO₂, suhu, dan kelembapan.',
    ].join('\n\n');
  }

  // 6. Blockchain / Carbon Ledger / ACT
  if (
    lower.includes('blockchain') ||
    lower.includes('karbon') ||
    lower.includes('ledger') ||
    lower.includes('act') ||
    lower.includes('blok')
  ) {
    const ledgerData = await fetchAerisDatabaseByFormat('CARBON_LEDGER', context);
    return [
      'Berikut ringkasan **Carbon Blockchain** perangkat Anda saat ini:',
      formatDbBlockForUser(ledgerData),
      'Setiap **60 detik** saat perangkat *Online* dan sensor CO₂ aktif (`> 0 ppm`), sistem mencatat blok baru dengan konversi `1.000 gram CO₂ = 1,0000 ACT`.',
    ].join('\n\n');
  }

  // 7. Riwayat / Perangkat / Wi-Fi / Setup
  if (
    lower.includes('riwayat') ||
    lower.includes('history') ||
    lower.includes('perangkat') ||
    lower.includes('device') ||
    lower.includes('wifi') ||
    lower.includes('wi-fi') ||
    lower.includes('setup') ||
    lower.includes('kode')
  ) {
    const [devicesData, historyData] = await Promise.all([
      fetchAerisDatabaseByFormat('DEVICES', context),
      fetchAerisDatabaseByFormat('CYCLE_HISTORY', context),
    ]);
    return [
      '**Informasi Perangkat & Riwayat Siklus:**',
      formatDbBlockForUser(devicesData),
      formatDbBlockForUser(historyData),
      'Untuk menghubungkan perangkat baru:\n1. Sambungkan ponsel atau laptop ke Wi-Fi setup perangkat.\n2. Masukkan **SSID** dan kata sandi internet utama.\n3. Daftarkan kode perangkat (format `AERIS-TS5A-BSAK` di bawah modul Crown) pada halaman **Devices**.',
    ].join('\n\n');
  }

  // 8. Fallback umum
  const [liveData, mlData] = await Promise.all([
    fetchAerisDatabaseByFormat('LIVE_SENSOR', context),
    fetchAerisDatabaseByFormat('ML_OPTIMIZER', context),
  ]);
  return [
    'Berikut ringkasan kondisi perangkat **AERIS** Anda saat ini:',
    formatDbBlockForUser(liveData),
    formatDbBlockForUser(mlData),
    'Anda dapat menanyakan:\n- **Apa itu AERIS** dan manfaatnya\n- **Cara kerja & 5 fase siklus** operasi\n- **Kondisi sensor live** saat ini\n- **Rekomendasi Optimizer AI** & catatan **Carbon Blockchain (ACT)**',
  ].join('\n\n');
}

function detectRelevantDbFormats(prompt: string): string[] {
  const lower = prompt.toLowerCase();
  const formats = new Set<string>();

  if (
    lower.includes('sekarang') ||
    lower.includes('saat ini') ||
    lower.includes('live') ||
    lower.includes('sensor') ||
    lower.includes('suhu') ||
    lower.includes('co2') ||
    lower.includes('co₂') ||
    lower.includes('status') ||
    lower.includes('mqtt') ||
    lower.includes('emqx') ||
    lower.includes('online') ||
    lower.includes('offline') ||
    lower.includes('paket') ||
    lower.includes('siklus') ||
    lower.includes('fase')
  ) {
    formats.add('EMQX_LIVE');
    formats.add('LIVE_SENSOR');
  }

  if (
    lower.includes('ml') ||
    lower.includes('machine learning') ||
    lower.includes('optimizer') ||
    lower.includes('mode') ||
    lower.includes('resep') ||
    lower.includes('autopilot') ||
    lower.includes('auto-pilot') ||
    lower.includes('hemat') ||
    lower.includes('ai memilih')
  ) {
    formats.add('ML_OPTIMIZER');
  }

  if (
    lower.includes('blockchain') ||
    lower.includes('karbon') ||
    lower.includes('ledger') ||
    lower.includes('act') ||
    lower.includes('blok') ||
    lower.includes('kredit')
  ) {
    formats.add('CARBON_LEDGER');
  }

  if (lower.includes('riwayat') || lower.includes('history')) {
    formats.add('CYCLE_HISTORY');
  }

  if (lower.includes('perangkat') || lower.includes('device') || lower.includes('kode')) {
    formats.add('DEVICES');
  }

  return Array.from(formats);
}

function inferAutoNavigateRoute(userMessage: string, activeRoute: string): string | undefined {
  const lower = userMessage.toLowerCase().trim();
  const hasNavigationVerb =
    lower.includes('buka') ||
    lower.includes('pindah') ||
    lower.includes('pergi ke') ||
    lower.includes('tampilkan halaman') ||
    lower.includes('lihat halaman') ||
    lower.includes('arahin ke') ||
    lower.includes('arahkan ke') ||
    lower.includes('navigasi ke') ||
    lower.includes('ke halaman') ||
    lower.includes('masuk ke');

  if (!hasNavigationVerb) return undefined;

  const routeRules: ReadonlyArray<{ readonly route: string; readonly keywords: readonly string[] }> = [
    { route: '/live', keywords: ['halaman live', 'telemetri langsung', 'grafik live', 'ke live', 'buka live'] },
    { route: '/cells', keywords: ['units', 'halaman unit', 'halaman sel', 'cells', 'tabung'] },
    { route: '/health', keywords: ['health', 'kesehatan', 'optimizer', 'linucb', 'machine learning'] },
    { route: '/history', keywords: ['history', 'riwayat'] },
    { route: '/blockchain', keywords: ['blockchain', 'carbon ledger', 'ledger', 'token act'] },
    { route: '/devices', keywords: ['devices', 'device id', 'perangkat'] },
    { route: '/settings', keywords: ['settings', 'setting', 'pengaturan', 'wi-fi', 'wifi'] },
    { route: '/', keywords: ['overview', 'beranda', 'ringkasan', 'halaman utama', 'dashboard utama'] },
  ];

  for (const rule of routeRules) {
    if (rule.keywords.some((kw) => lower.includes(kw))) {
      return rule.route !== activeRoute ? rule.route : undefined;
    }
  }
  return undefined;
}

export async function askAerisAssistant(
  messages: readonly AssistantChatMessage[],
  context: AerisAssistantContext,
): Promise<AerisAssistantReply> {
  const trimmedHistory = messages
    .filter((m) => m.content.trim().length > 0)
    .slice(-MAX_HISTORY_MESSAGES)
    .map((m) => ({
      role: m.role,
      content: m.content.trim(),
    }));

  const latestUserMsg = [...trimmedHistory].reverse().find((m) => m.role === 'user')?.content ?? '';
  const tierUsed = classifyPromptComplexity(latestUserMsg);
  const currentQuota = getAssistantQuotaStatus();

  if (trimmedHistory.length === 0 || !latestUserMsg) {
    return {
      ok: false,
      tierUsed,
      quota: currentQuota,
      error: 'empty_message',
      content: 'Silakan tulis pertanyaan terlebih dahulu.',
    };
  }

  if (latestUserMsg.length > MAX_PROMPT_LENGTH) {
    return {
      ok: false,
      tierUsed,
      quota: currentQuota,
      error: 'prompt_too_long',
      content: `Pertanyaan terlalu panjang (maksimal ${String(MAX_PROMPT_LENGTH)} karakter). Mohon ringkas pertanyaan Anda.`,
    };
  }

  if (currentQuota.remainingToday <= 0) {
    return {
      ok: false,
      tierUsed,
      quota: currentQuota,
      error: 'daily_limit_reached',
      content: `Batas pemakaian harian asisten (${String(DAILY_MESSAGE_LIMIT)} pesan/hari) telah tercapai. Silakan lanjutkan kembali besok.`,
    };
  }

  if (currentQuota.cooldownRemainingSec > 0) {
    return {
      ok: false,
      tierUsed,
      quota: currentQuota,
      error: 'cooldown_active',
      content: `Mohon tunggu ${String(currentQuota.cooldownRemainingSec)} detik sebelum mengirim pertanyaan berikutnya.`,
    };
  }

  const rawKey: unknown = import.meta.env.VITE_OPENROUTER_API_KEY;
  const apiKey = typeof rawKey === 'string' ? rawKey.trim() : '';

  if (!apiKey) {
    const localReply = await buildDeterministicAerisFallbackReply(latestUserMsg, context);
    const updatedQuota = consumeAssistantQuota();
    return {
      ok: true,
      content: localReply,
      modelUsed: 'aeris-local-fallback',
      tierUsed,
      quota: updatedQuota,
      actions: inferAssistantQuickActions(latestUserMsg, localReply, context),
      autoNavigateRoute: inferAutoNavigateRoute(latestUserMsg, context.activeRoute),
    };
  }

  const preloadFormats = context.isAuthenticated ? detectRelevantDbFormats(latestUserMsg) : [];
  const preloadedBlocks =
    context.isAuthenticated && preloadFormats.length > 0
      ? await Promise.all(preloadFormats.map((fmt) => fetchAerisDatabaseByFormat(fmt, context)))
      : [];
  const baseSystemPrompt = buildAerisSystemContext(context);
  const systemPrompt =
    preloadedBlocks.length > 0
      ? `${baseSystemPrompt}\n\n# DATA DATABASE TERKINI (SIAP PAKAI)\n${preloadedBlocks.join('\n\n')}`
      : baseSystemPrompt;

  const baseMessages: OpenRouterMessagePayload[] = [
    { role: 'system', content: systemPrompt },
    ...trimmedHistory,
  ];

  const autoNavigateRoute = inferAutoNavigateRoute(latestUserMsg, context.activeRoute);
  const firstAttempt = await callOpenRouterWithFallback(apiKey, tierUsed, baseMessages);
  if (!firstAttempt.ok) {
    const localReply = await buildDeterministicAerisFallbackReply(latestUserMsg, context);
    const updatedQuota = consumeAssistantQuota();
    return {
      ok: true,
      content: localReply,
      modelUsed: 'aeris-local-fallback',
      tierUsed,
      quota: updatedQuota,
      actions: inferAssistantQuickActions(latestUserMsg, localReply, context),
      autoNavigateRoute,
    };
  }

  const directive = context.isAuthenticated ? parseDbActionDirective(firstAttempt.content) : null;
  if (directive) {
    const fetchedBlocks = await Promise.all(
      directive.formats.map((fmt) => fetchAerisDatabaseByFormat(fmt, context)),
    );
    const dbPayloadText = fetchedBlocks.join('\n\n');
    const followUpMessages: OpenRouterMessagePayload[] = [
      ...baseMessages,
      { role: 'assistant', content: firstAttempt.content },
      {
        role: 'user',
        content: `[HASIL DATABASE READ-ONLY]\n${dbPayloadText}\n\nGunakan data di atas untuk menjawab pertanyaan terakhir pengguna secara langsung dalam bahasa Indonesia (tanpa mengembalikan JSON lagi).`,
      },
    ];

    const secondAttempt = await callOpenRouterWithFallback(apiKey, tierUsed, followUpMessages);
    if (secondAttempt.ok) {
      const updatedQuota = consumeAssistantQuota();
      return {
        ok: true,
        content: secondAttempt.content,
        modelUsed: secondAttempt.modelUsed,
        tierUsed,
        quota: updatedQuota,
        actions: inferAssistantQuickActions(latestUserMsg, secondAttempt.content, context),
        autoNavigateRoute,
      };
    }

    if (directive.fallbackResponse) {
      const updatedQuota = consumeAssistantQuota();
      const combined = `${directive.fallbackResponse}\n\n${dbPayloadText}`;
      return {
        ok: true,
        content: combined,
        modelUsed: firstAttempt.modelUsed,
        tierUsed,
        quota: updatedQuota,
        actions: inferAssistantQuickActions(latestUserMsg, combined, context),
        autoNavigateRoute,
      };
    }

    const localReply = await buildDeterministicAerisFallbackReply(latestUserMsg, context);
    const updatedQuota = consumeAssistantQuota();
    return {
      ok: true,
      content: localReply,
      modelUsed: 'aeris-local-fallback',
      tierUsed,
      quota: updatedQuota,
      actions: inferAssistantQuickActions(latestUserMsg, localReply, context),
      autoNavigateRoute,
    };
  }

  const updatedQuota = consumeAssistantQuota();
  return {
    ok: true,
    content: firstAttempt.content,
    modelUsed: firstAttempt.modelUsed,
    tierUsed,
    quota: updatedQuota,
    actions: inferAssistantQuickActions(latestUserMsg, firstAttempt.content, context),
    autoNavigateRoute,
  };
}
