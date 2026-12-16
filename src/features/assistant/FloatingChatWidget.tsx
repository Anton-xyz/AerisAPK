import { Fragment, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { ArrowUp, CornerDownRight, Trash2, X } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/data/authStore';
import { formatCo2Pp } from '@/data/co2Display';
import { useDeviceStore } from '@/data/deviceStore';
import { useLiveStore } from '@/data/liveStore';
import type { Phase } from '@/data/schema';
import { publishMlRecipeCommand, publishMqttCommand, publishPhaseCommand } from '@/data/sources/mqtt';
import { AerisBotAvatar } from '@/features/assistant/AerisBotAvatar';
import {
  askAerisAssistant,
  buildDynamicQuickPrompts,
  getAssistantQuotaStatus,
  MAX_PROMPT_LENGTH,
  sanitizeAssistantHistoryMessages,
  saveAssistantHistoryToFirestore,
  subscribeAssistantHistory,
  subscribeAssistantQuota,
  type AerisAssistantContext,
  type AssistantChatMessage,
  type AssistantHistoryMessage,
  type AssistantQuickAction,
  type AssistantQuotaStatus,
} from '@/features/assistant/aerisAssistantService';
import {
  safeNumber,
  useCarbonBlockchainStore,
  verifyBlockchainIntegrity,
} from '@/features/blockchain/useCarbonBlockchainStore';
import { getPageQuickPrompts } from '@/features/assistant/pageContextKnowledge';
import { AERIS_T2_RECIPES } from '@/features/ml/linUcbOptimizer';
import { useLinUcb } from '@/features/ml/useLinUcbStore';

function resolvePageSpeechMessage(pathname: string): string {
  if (pathname === '/') return 'Yuk intip tampilan 3D AERIS bareng!';
  if (pathname.startsWith('/live')) return 'Udara hari ini aman nggak ya? Cek yuk!';
  if (pathname.startsWith('/cells')) return 'Semua unit lagi kerja keras nih, mau cek?';
  if (pathname.startsWith('/health')) return 'Kondisi mesin aman terkendali, mau lihat?';
  if (pathname.startsWith('/history')) return 'Penasaran sama catatan datanya kemarin?';
  if (pathname.startsWith('/blockchain')) return 'Cek saldo & jejak karbonmu di sini!';
  if (pathname.startsWith('/devices')) return 'Mau sambungin atau cek ID perangkatmu?';
  if (pathname.startsWith('/settings')) return 'Biar makin nyaman, atur sesukamu ya!';
  return 'Hai! Lagi cari sesuatu? Tanya aku aja!';
}

const GENERAL_SPEECH_MESSAGES = [
  'Hai! Butuh teman ngobrol? ✨',
  'Ada yang bikin bingung? Tanya aja!',
  'Aku siap bantu kapan pun kamu mau!',
  'Klik aku yuk, kita ngobrol sebentar!',
  'Kualitas udara aman, hatimu juga kan? 😄',
  'Mau aku bantu rangkumin infonya?',
] as const;

const CHAT_STORAGE_KEY_PREFIX = 'aeris-assistant-chat-v1';

function getChatStorageKey(uid: string | null): string {
  return `${CHAT_STORAGE_KEY_PREFIX}:${uid || 'guest'}`;
}

function loadLocalMessages(uid: string | null): AssistantHistoryMessage[] {
  try {
    if (typeof window === 'undefined') return [];
    const raw = window.localStorage.getItem(getChatStorageKey(uid));
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return sanitizeAssistantHistoryMessages(parsed);
  } catch {
    return [];
  }
}

function saveLocalMessages(uid: string | null, messages: readonly AssistantHistoryMessage[]): void {
  try {
    if (typeof window === 'undefined') return;
    const trimmed = messages.slice(-40);
    window.localStorage.setItem(getChatStorageKey(uid), JSON.stringify(trimmed));
  } catch {
    // Abaikan jika localStorage diblokir
  }
}

function formatPhaseLabel(phase: Phase | undefined): string {
  switch (phase) {
    case 'capture':
      return 'Penyerapan';
    case 'isolation':
      return 'Isolasi';
    case 'regeneration':
      return 'Regenerasi';
    case 'harvest':
      return 'Pembuangan';
    case 'idle':
      return 'Siaga';
    case 'fault':
      return 'Gangguan';
    default:
      return 'Standby';
  }
}

function renderInlineBold(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={String(idx)} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <Fragment key={String(idx)}>{part}</Fragment>;
  });
}

function renderFormattedMessage(content: string): ReactNode {
  const blocks = content
    .split(/\r?\n\r?\n+/)
    .map((block) => block.trim())
    .filter(Boolean);

  return (
    <div className="space-y-2 leading-relaxed">
      {blocks.map((block, blockIdx) => {
        const lines = block
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);

        return (
          <div key={String(blockIdx)} className="space-y-1.5">
            {lines.map((line, lineIdx) => {
              const headingMatch = /^#{1,6}\s+(.*)$/.exec(line);
              if (headingMatch?.[1]) {
                return (
                  <p key={String(lineIdx)} className="font-semibold text-white">
                    {renderInlineBold(headingMatch[1].replace(/\*\*/g, ''))}
                  </p>
                );
              }

              const orderedMatch = /^(\d+)\.\s+(.*)$/.exec(line);
              if (orderedMatch?.[1] && orderedMatch[2]) {
                return (
                  <div key={String(lineIdx)} className="flex items-start gap-2 pl-1">
                    <span className="font-semibold text-[#7dd3fc] shrink-0 tabular-nums">
                      {orderedMatch[1]}.
                    </span>
                    <span className="min-w-0">{renderInlineBold(orderedMatch[2])}</span>
                  </div>
                );
              }

              const bulletMatch = /^[-*•]\s+(.*)$/.exec(line);
              if (bulletMatch?.[1]) {
                return (
                  <div key={String(lineIdx)} className="flex items-start gap-2 pl-1">
                    <span
                      className="mt-2 h-1.5 w-1.5 rounded-full bg-[#5eead4]/75 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="min-w-0">{renderInlineBold(bulletMatch[1])}</span>
                  </div>
                );
              }

              return <p key={String(lineIdx)}>{renderInlineBold(line)}</p>;
            })}
          </div>
        );
      })}
    </div>
  );
}

export function FloatingChatWidget() {
  const location = useLocation();
  const navigate = useNavigate();
  const uid = useAuthStore((s) => s.user?.uid ?? null);
  const isAuthenticated = Boolean(uid);
  const activeSavedDeviceId = useDeviceStore((s) => s.activeDeviceId);
  const deviceId = useLiveStore((s) => s.deviceId);
  const deviceIdConfirmed = useLiveStore((s) => s.deviceIdConfirmed);
  const internetOnline = useLiveStore((s) => s.internetOnline);
  const deviceOnline = useLiveStore((s) => s.deviceOnline);
  const mqttConnected = useLiveStore((s) => s.mqttClientConnected);
  const lastUpdate = useLiveStore((s) => s.lastUpdate);
  const envData = useLiveStore((s) => s.environment.data);
  const envInvalid = useLiveStore((s) => s.environment.invalid);
  const cell01Data = useLiveStore((s) => s.cell_01.data);
  const cell01Invalid = useLiveStore((s) => s.cell_01.invalid);
  const cell02Data = useLiveStore((s) => s.cell_02.data);
  const cell02Invalid = useLiveStore((s) => s.cell_02.invalid);
  const systemData = useLiveStore((s) => s.system.data);
  const diagnosticsData = useLiveStore((s) => s.diagnostics.data);
  const blockchainBlocks = useCarbonBlockchainStore((s) => s.blocks);

  const isDeviceOnline = deviceOnline === true;
  const effectiveDeviceId = deviceIdConfirmed ? deviceId : activeSavedDeviceId;

  const [browserOnline, setBrowserOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const isAiOnline = internetOnline && browserOnline;

  const {
    recommendation,
    totalCycles,
    learningHistory,
    currentEnergySavingPct,
    anomalyAlert,
    autoPilotEnabled,
    co2DeltaPpmPerMin,
    tempDeltaCPerMin,
    recentAvgReward,
    rewardDeltaVsBaselinePct,
    predictiveSummary,
  } = useLinUcb(deviceIdConfirmed ? deviceId : null);

  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<AssistantHistoryMessage[]>(() =>
    loadLocalMessages(uid),
  );
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [quota, setQuota] = useState<AssistantQuotaStatus>(() => getAssistantQuotaStatus());
  const [actionStatus, setActionStatus] = useState<Record<string, string>>({});
  const [dismissedActions, setDismissedActions] = useState<Record<string, boolean>>({});
  const [confirmedActions, setConfirmedActions] = useState<Record<string, boolean>>({});
  const [bubbleText, setBubbleText] = useState<string>('');
  const [bubbleVisible, setBubbleVisible] = useState(false);
  const [bubbleIsAnomaly, setBubbleIsAnomaly] = useState(false);
  const [bubbleDiagnosticPrompt, setBubbleDiagnosticPrompt] = useState<string | null>(null);
  const generalMsgIdxRef = useRef(0);
  const lastAnomalyAlertMsRef = useRef(0);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const messagesRef = useRef<AssistantHistoryMessage[]>(messages);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const activePhase: Phase = systemData?.phase_summary ?? cell01Data?.phase ?? 'unknown';
  const phaseLabel = formatPhaseLabel(activePhase);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => {
      setBrowserOnline(true);
    };
    const handleOffline = () => {
      setBrowserOnline(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    return subscribeAssistantQuota(uid, setQuota);
  }, [uid]);

  useEffect(() => {
    setMessages(loadLocalMessages(uid));
    return subscribeAssistantHistory(uid, (cloudMessages) => {
      setMessages(cloudMessages);
      saveLocalMessages(uid, cloudMessages);
    });
  }, [uid]);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${String(Math.min(el.scrollHeight, 128))}px`;
  }, [input, open]);

  useEffect(() => {
    if (!open) return;
    setQuota(getAssistantQuotaStatus());
    const el = scrollContainerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
    if (typeof window !== 'undefined' && window.innerWidth >= 640) {
      inputRef.current?.focus();
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const el = scrollContainerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, sending, open]);

  useEffect(() => {
    if (quota.cooldownRemainingSec <= 0) return;
    const timer = window.setInterval(() => {
      setQuota(getAssistantQuotaStatus());
    }, 500);
    return () => {
      window.clearInterval(timer);
    };
  }, [quota.cooldownRemainingSec]);

  const assistantContext = useMemo<AerisAssistantContext>(() => {
    if (!isAuthenticated) {
      return {
        isAuthenticated: false,
        activeRoute: location.pathname,
        deviceId: null,
        deviceOnline: false,
        mqttConnected: false,
        activePhase: 'unknown',
        phaseDetail: null,
        phaseRemainingS: null,
        completedCycles: null,
        lastPacketTs: null,
        co2Ppm: null,
        tubeTempC: null,
        cell01TempC: null,
        cell02TempC: null,
        ambientTempC: null,
        humidityPct: null,
        co2DeltaPpmPerMin: 0,
        tempDeltaCPerMin: 0,
        activeWarnings: [],
        mlRecommendation: null,
        mlAutoPilot: false,
        mlTotalCycles: 0,
        mlConfidencePct: 0,
        mlAnomalyMessage: null,
        predictiveSummary: null,
        blockchain: null,
        recentCyclesCount: 0,
        recentCyclesSummary: null,
      };
    }

    const co2Ppm =
      isDeviceOnline &&
      envData?.co2_valid &&
      envData.co2_ppm !== null &&
      Number.isFinite(envData.co2_ppm)
        ? envData.co2_ppm
        : null;
    const cell01TempC =
      isDeviceOnline &&
      cell01Data?.sensor_status === 'valid' &&
      cell01Data.temperature_c !== null &&
      Number.isFinite(cell01Data.temperature_c)
        ? cell01Data.temperature_c
        : null;
    const cell02TempC =
      isDeviceOnline &&
      cell02Data?.sensor_status === 'valid' &&
      cell02Data.temperature_c !== null &&
      Number.isFinite(cell02Data.temperature_c)
        ? cell02Data.temperature_c
        : null;
    const tubeTempC = cell01TempC ?? cell02TempC;
    const ambientTempC =
      isDeviceOnline &&
      envData?.dht_valid &&
      envData.temperature_c !== null &&
      Number.isFinite(envData.temperature_c)
        ? envData.temperature_c
        : null;
    const humidityPct =
      isDeviceOnline &&
      envData?.dht_valid &&
      envData.humidity_rh !== null &&
      Number.isFinite(envData.humidity_rh)
        ? envData.humidity_rh
        : null;

    const activeWarnings: string[] = [...(diagnosticsData?.errors ?? [])];
    if (isDeviceOnline) {
      if (envInvalid || envData?.co2_valid === false) activeWarnings.push('Sensor CO₂ tidak valid');
      if (envData?.dht_valid === false) activeWarnings.push('Sensor suhu/kelembapan ambient tidak valid');
      if (
        cell01Invalid ||
        cell01Data?.sensor_status === 'invalid' ||
        cell01Data?.sensor_status === 'disconnected'
      ) {
        activeWarnings.push('Sensor Unit 1 bermasalah');
      }
      if (
        cell02Invalid ||
        cell02Data?.sensor_status === 'invalid' ||
        cell02Data?.sensor_status === 'disconnected'
      ) {
        activeWarnings.push('Sensor Unit 2 bermasalah');
      }
      if (co2Ppm !== null && co2Ppm >= 1200) activeWarnings.push(`CO₂ tinggi (${formatCo2Pp(co2Ppm)})`);
      if ((cell01TempC !== null && cell01TempC >= 100) || (cell02TempC !== null && cell02TempC >= 100)) {
        activeWarnings.push('Suhu tabung tinggi (>=100 °C)');
      }
    }

    const latestEntry = learningHistory[learningHistory.length - 1];
    const recentCyclesSummary = latestEntry
      ? `Terakhir Siklus #${String(latestEntry.cycleIndex)} (${latestEntry.recipeName}, hemat ${
          latestEntry.estimatedEnergySavingPct >= 0 ? '+' : ''
        }${latestEntry.estimatedEnergySavingPct.toFixed(1)}%)`
      : null;

    const targetDeviceId = effectiveDeviceId || 'AERIS-TS5A-BSAK';
    const chainIntegrity = verifyBlockchainIntegrity(targetDeviceId, blockchainBlocks);
    const totalGramsCo2 = Number(
      blockchainBlocks.reduce((acc, b) => acc + safeNumber(b.gramsCo2, 0), 0).toFixed(2),
    );
    const totalAct = Number(
      blockchainBlocks.reduce((acc, b) => acc + safeNumber(b.actEarned, 0), 0).toFixed(4),
    );
    const latestBlock = blockchainBlocks[0];
    const latestHashShort =
      latestBlock && latestBlock.hash.length > 18
        ? `${latestBlock.hash.slice(0, 10)}...${latestBlock.hash.slice(-8)}`
        : (latestBlock?.hash ?? null);

    const bestScore = recommendation.scores.find((s) => s.recipe.id === recommendation.bestRecipe.id);

    return {
      isAuthenticated: true,
      activeRoute: location.pathname,
      deviceId: effectiveDeviceId || null,
      deviceOnline: isDeviceOnline,
      mqttConnected,
      activePhase: phaseLabel,
      phaseDetail: systemData?.phase_detail ?? null,
      phaseRemainingS: systemData?.phase_remaining_s ?? cell01Data?.remaining_sec ?? null,
      completedCycles: systemData?.completed_cycles ?? null,
      lastPacketTs: lastUpdate ?? envData?.ts ?? null,
      co2Ppm,
      tubeTempC,
      cell01TempC,
      cell02TempC,
      ambientTempC,
      humidityPct,
      co2DeltaPpmPerMin,
      tempDeltaCPerMin,
      activeWarnings,
      mlRecommendation: {
        recipeId: recommendation.bestRecipe.id,
        recipeName: recommendation.bestRecipe.name,
        absorbMin: recommendation.bestRecipe.absorbMin,
        ptcEnabled: recommendation.bestRecipe.ptcEnabled,
        regenTempC: recommendation.bestRecipe.regenTempC,
        reasonText: recommendation.reasonText,
        topFactors: recommendation.topFactors,
        ucbScore: bestScore?.ucbScore,
        maturityStage: recommendation.maturityStage,
        recentAvgReward,
        rewardDeltaVsBaselinePct,
        energySavingPct: currentEnergySavingPct,
        pulls: bestScore?.pulls ?? 0,
        efficiencyBalanceScore: recommendation.efficiencyBalanceScore,
        safetyGuardActive: recommendation.safetyGuardActive,
        safetyGuardLabel: recommendation.safetyGuardLabel,
      },
      mlAutoPilot: autoPilotEnabled,
      mlTotalCycles: totalCycles,
      mlConfidencePct: recommendation.confidencePct,
      mlAnomalyMessage: anomalyAlert?.detected ? anomalyAlert.message : null,
      predictiveSummary,
      blockchain: {
        totalGramsCo2,
        totalAct,
        blockCount: blockchainBlocks.length,
        latestBlockNumber: latestBlock?.blockNumber ?? null,
        latestHashShort,
        isValid: chainIntegrity.isValid,
        corruptedBlockNumber: chainIntegrity.corruptedBlockNumber,
      },
      recentCyclesCount: learningHistory.length,
      recentCyclesSummary,
    };
  }, [
    isAuthenticated,
    location.pathname,
    effectiveDeviceId,
    isDeviceOnline,
    systemData?.completed_cycles,
    systemData?.phase_detail,
    systemData?.phase_remaining_s,
    mqttConnected,
    lastUpdate,
    phaseLabel,
    envData,
    envInvalid,
    cell01Data,
    cell01Invalid,
    cell02Data,
    cell02Invalid,
    diagnosticsData,
    recommendation,
    currentEnergySavingPct,
    autoPilotEnabled,
    totalCycles,
    anomalyAlert,
    learningHistory,
    co2DeltaPpmPerMin,
    tempDeltaCPerMin,
    recentAvgReward,
    rewardDeltaVsBaselinePct,
    predictiveSummary,
    blockchainBlocks,
  ]);

  const dynamicPrompts = useMemo(() => {
    const pagePrompts = getPageQuickPrompts(location.pathname);
    const contextPrompts = buildDynamicQuickPrompts(assistantContext);
    const merged: string[] = [];
    for (const p of [...pagePrompts, ...contextPrompts]) {
      if (!merged.includes(p)) {
        merged.push(p);
      }
      if (merged.length >= 4) break;
    }
    return merged;
  }, [location.pathname, assistantContext]);

  const executeQuickAction = async (msgId: string, action: AssistantQuickAction) => {
    if (action.kind === 'navigate') {
      void navigate(action.route);
      return;
    }

    if (action.kind === 'mqtt_command') {
      if (!isDeviceOnline || !mqttConnected) {
        setActionStatus((prev) => ({
          ...prev,
          [msgId]: 'Perangkat offline atau MQTT terputus.',
        }));
        return;
      }
      try {
        await publishMqttCommand(action.command);
        setConfirmedActions((prev) => ({ ...prev, [`${msgId}:${action.label}`]: true }));
        setActionStatus((prev) => ({
          ...prev,
          [msgId]: `Perintah ${action.command.toUpperCase()} dikirim ke ${effectiveDeviceId || 'AERIS-TS5A-BSAK'}.`,
        }));
      } catch (err: unknown) {
        setActionStatus((prev) => ({
          ...prev,
          [msgId]: err instanceof Error ? err.message : `Gagal mengirim perintah ${action.command}.`,
        }));
      }
      return;
    }

    if (action.kind === 'start_cycle') {
      if (!isDeviceOnline || !mqttConnected) {
        setActionStatus((prev) => ({
          ...prev,
          [msgId]: 'Perangkat offline atau MQTT terputus.',
        }));
        return;
      }
      try {
        await publishPhaseCommand('start');
        setConfirmedActions((prev) => ({ ...prev, [`${msgId}:${action.label}`]: true }));
        setActionStatus((prev) => ({
          ...prev,
          [msgId]: `Perintah Start dikirim ke ${effectiveDeviceId || 'AERIS-TS5A-BSAK'}.`,
        }));
      } catch (err: unknown) {
        setActionStatus((prev) => ({
          ...prev,
          [msgId]: err instanceof Error ? err.message : 'Gagal mengirim perintah Start.',
        }));
      }
      return;
    }

    if (action.kind === 'apply_ml_recipe') {
      if (!isDeviceOnline || !mqttConnected) {
        setActionStatus((prev) => ({
          ...prev,
          [msgId]: 'Perangkat offline — hubungkan alat terlebih dahulu.',
        }));
        return;
      }
      const recipe = AERIS_T2_RECIPES.find((r) => r.id === action.recipeId);
      if (!recipe) return;
      try {
        await publishMlRecipeCommand({
          recipeId: recipe.id,
          absorbMin: recipe.absorbMin,
          ptcEnabled: recipe.ptcEnabled,
          regenTempC: recipe.regenTempC,
        });
        setConfirmedActions((prev) => ({ ...prev, [`${msgId}:${action.label}`]: true }));
        setActionStatus((prev) => ({
          ...prev,
          [msgId]: `Mode ${recipe.name} dikirim ke ${effectiveDeviceId || 'AERIS-TS5A-BSAK'}.`,
        }));
      } catch (err: unknown) {
        setActionStatus((prev) => ({
          ...prev,
          [msgId]: err instanceof Error ? err.message : 'Gagal mengirim perintah ke unit.',
        }));
      }
      return;
    }

    const targetDeviceId = effectiveDeviceId || 'AERIS-TS5A-BSAK';
    const chainIntegrity = verifyBlockchainIntegrity(targetDeviceId, blockchainBlocks);
    const totalGramsCo2 = Number(
      blockchainBlocks.reduce((acc, b) => acc + safeNumber(b.gramsCo2, 0), 0).toFixed(2),
    );
    const totalAct = Number(
      blockchainBlocks.reduce((acc, b) => acc + safeNumber(b.actEarned, 0), 0).toFixed(4),
    );
    const exportedAt = new Date().toISOString();
    const payload = JSON.stringify(
      {
        deviceId: targetDeviceId,
        exportedAt,
        chainIntegrity: {
          isValid: chainIntegrity.isValid,
          verifiedCount: chainIntegrity.verifiedCount,
          corruptedBlockNumber: chainIntegrity.corruptedBlockNumber,
        },
        totalGramsCo2,
        totalAct,
        blocks: blockchainBlocks,
      },
      null,
      2,
    );
    const filename = `aeris-carbon-audit-${targetDeviceId}-${exportedAt.slice(0, 10)}.json`;

    try {
      if (Capacitor.isNativePlatform()) {
        const res = await Filesystem.writeFile({
          path: filename,
          data: payload,
          directory: Directory.Cache,
          encoding: Encoding.UTF8,
        });
        await Share.share({
          title: `Bukti Audit Carbon Blockchain ${targetDeviceId}`,
          url: res.uri,
        });
      } else {
        const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => {
          URL.revokeObjectURL(url);
        }, 1000);
      }
      setActionStatus((prev) => ({
        ...prev,
        [msgId]: 'Bukti Audit JSON siap.',
      }));
    } catch {
      setActionStatus((prev) => ({
        ...prev,
        [msgId]: 'Gagal mengekspor Audit JSON.',
      }));
    }
  };

  const handleSend = (rawText?: string) => {
    const text = (rawText ?? input).trim();
    if (!text || sending) return;

    const userMsg: AssistantHistoryMessage = {
      id: `u-${String(Date.now())}`,
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
    };

    const nextMessages = [...messages, userMsg].slice(-40);
    messagesRef.current = nextMessages;
    setMessages(nextMessages);
    saveLocalMessages(uid, nextMessages);
    void saveAssistantHistoryToFirestore(uid, nextMessages);
    if (!rawText) {
      setInput('');
    }
    setSending(true);

    const apiHistory: AssistantChatMessage[] = nextMessages.map((m) => ({
      role: m.role,
      content: m.content,
    }));

    void askAerisAssistant(apiHistory, assistantContext)
      .then((reply) => {
        setQuota(reply.quota);
        const botMsg: AssistantHistoryMessage = {
          id: `a-${String(Date.now())}`,
          role: 'assistant',
          content: reply.content,
          createdAt: new Date().toISOString(),
          ...(reply.actions && reply.actions.length > 0 ? { actions: reply.actions } : {}),
        };
        const updated = [...messagesRef.current, botMsg].slice(-40);
        messagesRef.current = updated;
        setMessages(updated);
        saveLocalMessages(uid, updated);
        void saveAssistantHistoryToFirestore(uid, updated);
        if (reply.autoNavigateRoute && reply.autoNavigateRoute !== location.pathname) {
          void navigate(reply.autoNavigateRoute);
        }
      })
      .finally(() => {
        setSending(false);
        setQuota(getAssistantQuotaStatus());
      });
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const [confirmClear, setConfirmClear] = useState(false);

  const handleClear = () => {
    if (sending) return;
    if (!confirmClear) {
      setConfirmClear(true);
      return;
    }
    setConfirmClear(false);
    setMessages([]);
    saveLocalMessages(uid, []);
    void saveAssistantHistoryToFirestore(uid, []);
  };

  const sendDisabled =
    !input.trim() ||
    sending ||
    quota.remainingToday <= 0 ||
    quota.cooldownRemainingSec > 0;

  const [viewportStyle, setViewportStyle] = useState<{
    topPx: number;
    heightPx: number;
    keyboardOpen: boolean;
  } | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new CustomEvent('aeris-chat-open', { detail: open }));
  }, [open]);

  useEffect(() => {
    if (!open || typeof window === 'undefined') {
      setViewportStyle(null);
      return;
    }
    const vv = window.visualViewport;

    const updateViewport = () => {
      if (window.innerWidth >= 640) {
        setViewportStyle(null);
        return;
      }
      const topPx = vv ? Math.max(0, Math.round(vv.offsetTop)) : 0;
      const heightPx = vv ? Math.max(240, Math.ceil(vv.height)) : window.innerHeight;
      const keyboardOpen = Boolean(vv && vv.height < window.innerHeight - 100);
      setViewportStyle((prev) =>
        prev &&
        prev.topPx === topPx &&
        prev.heightPx === heightPx &&
        prev.keyboardOpen === keyboardOpen
          ? prev
          : { topPx, heightPx, keyboardOpen },
      );
      if (keyboardOpen) {
        const el = scrollContainerRef.current;
        if (el) {
          el.scrollTop = el.scrollHeight;
        }
      }
    };

    updateViewport();
    vv?.addEventListener('resize', updateViewport);
    vv?.addEventListener('scroll', updateViewport);
    window.addEventListener('resize', updateViewport);
    return () => {
      vv?.removeEventListener('resize', updateViewport);
      vv?.removeEventListener('scroll', updateViewport);
      window.removeEventListener('resize', updateViewport);
    };
  }, [open]);

  useEffect(() => {
    setBubbleVisible(false);
  }, [location.pathname]);

  const proactiveAnomaly = useMemo<{ message: string; prompt: string } | null>(() => {
    if (!isAuthenticated) return null;
    if (!isDeviceOnline || !mqttConnected) {
      return {
        message: 'Perangkat terputus. Cek diagnosa koneksi?',
        prompt:
          'Bantu diagnosa kenapa perangkat ESP32-S3 offline atau koneksi MQTT terputus dan langkah penanganannya.',
      };
    }
    if ((diagnosticsData?.errors.length ?? 0) > 0 || envInvalid || cell01Invalid || cell02Invalid) {
      return {
        message: 'Ada peringatan sensor aktif. Mau aku cek?',
        prompt:
          'Terdeteksi peringatan sensor atau diagnostik aktif pada unit. Jelaskan penyebab dan langkah penanganannya.',
      };
    }
    if (assistantContext.co2Ppm !== null && assistantContext.co2Ppm >= 1200) {
      const rounded = Math.round(assistantContext.co2Ppm);
      return {
        message: `CO₂ tinggi (${formatCo2Pp(rounded)}). Cek saran AI?`,
        prompt: `Kadar CO₂ saat ini tinggi (${formatCo2Pp(rounded)}). Apa penyebab dan mode operasi terbaik saat ini?`,
      };
    }
    const maxTube = Math.max(assistantContext.cell01TempC ?? 0, assistantContext.cell02TempC ?? 0);
    if (maxTube >= 100) {
      return {
        message: 'Suhu tabung tinggi (>=100°C). Cek keamanan!',
        prompt: 'Suhu tabung terdeteksi tinggi (>=100 °C). Jelaskan status keamanan termal dan langkah penanganannya.',
      };
    }
    return null;
  }, [
    isAuthenticated,
    isDeviceOnline,
    mqttConnected,
    diagnosticsData?.errors.length,
    envInvalid,
    cell01Invalid,
    cell02Invalid,
    assistantContext.co2Ppm,
    assistantContext.cell01TempC,
    assistantContext.cell02TempC,
  ]);

  useEffect(() => {
    if (open) {
      setBubbleVisible(false);
      return;
    }

    let cancelled = false;
    let activeTimer: number | null = null;
    let generalShownCount = 0;
    const MAX_GENERAL_PER_PAGE = 2;

    const scheduleNextGeneral = () => {
      if (cancelled || generalShownCount >= MAX_GENERAL_PER_PAGE) return;
      activeTimer = window.setTimeout(() => {
        if (cancelled || generalShownCount >= MAX_GENERAL_PER_PAGE) return;
        const msg =
          GENERAL_SPEECH_MESSAGES[generalMsgIdxRef.current % GENERAL_SPEECH_MESSAGES.length] ??
          GENERAL_SPEECH_MESSAGES[0];
        generalMsgIdxRef.current += 1;
        generalShownCount += 1;
        setBubbleIsAnomaly(false);
        setBubbleDiagnosticPrompt(null);
        setBubbleText(msg);
        setBubbleVisible(true);
        activeTimer = window.setTimeout(() => {
          if (cancelled) return;
          setBubbleVisible(false);
          scheduleNextGeneral();
        }, 4500);
      }, 30000);
    };

    const nowMs = Date.now();
    if (proactiveAnomaly && nowMs - lastAnomalyAlertMsRef.current >= 60000) {
      activeTimer = window.setTimeout(() => {
        if (cancelled) return;
        lastAnomalyAlertMsRef.current = Date.now();
        setBubbleIsAnomaly(true);
        setBubbleDiagnosticPrompt(proactiveAnomaly.prompt);
        setBubbleText(proactiveAnomaly.message);
        setBubbleVisible(true);
        activeTimer = window.setTimeout(() => {
          if (cancelled) return;
          setBubbleVisible(false);
          scheduleNextGeneral();
        }, 6000);
      }, 1500);
    } else {
      // Fase 1: Pesan konteks halaman (jeda 3 dtk, tampil 4.5 dtk)
      activeTimer = window.setTimeout(() => {
        if (cancelled) return;
        setBubbleIsAnomaly(false);
        setBubbleDiagnosticPrompt(null);
        setBubbleText(resolvePageSpeechMessage(location.pathname));
        setBubbleVisible(true);
        activeTimer = window.setTimeout(() => {
          if (cancelled) return;
          setBubbleVisible(false);
          scheduleNextGeneral();
        }, 4500);
      }, 3000);
    }

    return () => {
      cancelled = true;
      if (activeTimer !== null) {
        window.clearTimeout(activeTimer);
      }
    };
  }, [location.pathname, open, proactiveAnomaly]);

  return (
    <div className="fixed bottom-20 right-3 sm:bottom-5 sm:right-5 z-50 flex flex-col items-end gap-2.5 pointer-events-none">
      {/* Panel Apple Liquid Glass (Cloud Breeze Spirit Palette) */}
      <section
        aria-label="AERIS AI"
        aria-hidden={!open}
        style={
          open && viewportStyle
            ? {
                position: 'fixed',
                top: `${String(viewportStyle.topPx)}px`,
                left: 0,
                right: 0,
                height: `${String(viewportStyle.heightPx)}px`,
                maxHeight: `${String(viewportStyle.heightPx)}px`,
                width: '100%',
                maxWidth: '100%',
              }
            : undefined
        }
        className={`fixed inset-0 sm:relative sm:inset-auto flex flex-col w-full h-full sm:w-[376px] sm:max-w-[calc(100vw-2rem)] sm:h-[520px] sm:max-h-[76dvh] rounded-none sm:rounded-2xl bg-slate-900/24 backdrop-blur-3xl backdrop-saturate-[200%] backdrop-brightness-110 shadow-[0_28px_72px_rgba(8,20,38,0.52),inset_0_1.5px_1px_rgba(224,242,254,0.38)] text-white/95 overflow-hidden ${
          open
            ? 'opacity-100 pointer-events-auto'
            : 'hidden'
        }`}
      >
        {/* Refleksi kaca es diagonal lembut */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[32px] bg-[linear-gradient(135deg,rgba(224,242,254,0.18)_0%,rgba(125,211,252,0.03)_40%,rgba(94,234,212,0.09)_100%)]"
        />

        {/* Header Kaca Menyatu */}
        <header className="relative z-10 flex items-center justify-between gap-3 px-5 pt-[max(0.75rem,env(safe-area-inset-top))] sm:pt-4 pb-2.5 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <AerisBotAvatar size={34} online={isAiOnline} isThinking={sending} isOpen={open} />
            <div className="flex flex-col min-w-0">
              <span className="text-[13px] font-semibold tracking-tight text-white/95 truncate">
                AERIS AI
              </span>
              <div className="flex items-center gap-1.5 text-[11px] text-[#e0f2fe]/70 tabular-nums">
                <span
                  className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                    isAiOnline ? 'bg-[#5eead4]' : 'bg-white/40'
                  }`}
                  aria-hidden="true"
                />
                <span className="truncate">{isAiOnline ? 'Online' : 'Offline'}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleClear}
              onBlur={() => {
                setConfirmClear(false);
              }}
              disabled={messages.length === 0 || sending}
              title={confirmClear ? 'Klik lagi untuk konfirmasi hapus chat' : 'Hapus Riwayat'}
              aria-label={confirmClear ? 'Konfirmasi hapus riwayat chat' : 'Hapus Riwayat'}
              className={`inline-flex h-7 items-center justify-center rounded-full disabled:opacity-35 disabled:pointer-events-none transition-colors ${
                confirmClear
                  ? 'px-2.5 bg-red-500/85 text-white text-[11px] font-medium'
                  : 'w-7 bg-white/[0.08] hover:bg-white/[0.16] text-white/80'
              }`}
            >
              {confirmClear ? (
                'Hapus?'
              ) : (
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
              }}
              title="Tutup"
              aria-label="Tutup"
              className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-white/80 transition-colors"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Area Percakapan Jernih */}
        <div
          ref={scrollContainerRef}
          className="relative z-10 flex-1 min-h-0 overflow-y-auto px-4 py-3 flex flex-col gap-2.5"
        >
          {messages.length === 0 ? (
            <div className="flex flex-col gap-3 my-auto">
              <p className="text-[13px] text-white/80 leading-relaxed">
                Tanyakan tentang AERIS, siklus, sensor, atau AI Optimizer.
              </p>
              <div className="flex flex-col gap-2">
                {dynamicPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => {
                      handleSend(prompt);
                    }}
                    className="flex items-center gap-2.5 text-left rounded-2xl bg-white/[0.08] hover:bg-white/[0.16] px-3.5 py-2.5 text-xs text-white/90 transition-all duration-200 hover:translate-x-1"
                  >
                    <CornerDownRight
                      size={15}
                      className="text-[#5eead4] shrink-0"
                      strokeWidth={1.9}
                      aria-hidden="true"
                    />
                    <span>{prompt}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col gap-1 ${
                  msg.role === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                <div
                  className={`max-w-[85%] px-3.5 py-2.5 text-[13px] leading-relaxed backdrop-blur-md ${
                    msg.role === 'user'
                      ? 'rounded-[22px] rounded-br-[6px] bg-gradient-to-br from-sky-300/30 to-teal-300/25 text-white'
                      : 'rounded-[22px] rounded-bl-[6px] bg-white/[0.11] text-white/95'
                  }`}
                >
                  {msg.role === 'user' ? (
                    <p className="whitespace-pre-wrap">{msg.content}</p>
                  ) : (
                    renderFormattedMessage(msg.content)
                  )}
                </div>
                {msg.role === 'assistant' && msg.actions && msg.actions.length > 0 ? (
                  <div className="flex flex-col gap-2 max-w-[88%]">
                    {msg.actions.map((act) => {
                      const actionKey = `${msg.id}:${act.label}`;
                      const isHardwareAction =
                        act.kind === 'mqtt_command' ||
                        act.kind === 'apply_ml_recipe' ||
                        act.kind === 'start_cycle';

                      if (isHardwareAction) {
                        if (dismissedActions[actionKey] || confirmedActions[actionKey]) {
                          return null;
                        }
                        const descriptionText =
                          act.kind === 'mqtt_command'
                            ? act.description
                            : act.kind === 'apply_ml_recipe'
                              ? `Terapkan mode operasi ${act.recipeName} ke perangkat ESP32-S3.`
                              : 'Mulai siklus penangkapan CO₂ pada perangkat ESP32-S3.';
                        return (
                          <div
                            key={act.label}
                            className="rounded-2xl bg-white/[0.08] border border-amber-300/35 px-3 py-2.5 flex flex-col gap-2"
                          >
                            <div className="text-[11px] font-semibold text-[#e0f2fe]">
                              Konfirmasi Aksi: {act.label}
                            </div>
                            <p className="text-[10.5px] leading-snug text-white/75">{descriptionText}</p>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  void executeQuickAction(msg.id, act);
                                }}
                                className="rounded-full bg-[#5eead4]/25 hover:bg-[#5eead4]/35 border border-[#5eead4]/45 px-2.5 py-1 text-[11px] font-medium text-[#e0f2fe] transition-colors"
                              >
                                Konfirmasi Jalankan
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setDismissedActions((prev) => ({ ...prev, [actionKey]: true }));
                                }}
                                className="rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/[0.14] px-2.5 py-1 text-[11px] font-medium text-white/80 transition-colors"
                              >
                                Batal
                              </button>
                            </div>
                          </div>
                        );
                      }

                      return (
                        <button
                          key={act.label}
                          type="button"
                          onClick={() => {
                            void executeQuickAction(msg.id, act);
                          }}
                          className="self-start rounded-full bg-white/[0.12] hover:bg-white/[0.2] border border-white/[0.14] px-2.5 py-1 text-[11px] font-medium text-[#e0f2fe] transition-colors"
                        >
                          {act.label}
                        </button>
                      );
                    })}
                  </div>
                ) : null}
                {actionStatus[msg.id] ? (
                  <span className="px-1 text-[10px] text-[#5eead4]">{actionStatus[msg.id]}</span>
                ) : null}
              </div>
            ))
          )}

          {sending ? (
            <div className="flex items-start" aria-live="polite" aria-label="Sedang memproses">
              <div className="inline-flex items-center gap-1.5 rounded-[22px] rounded-bl-[6px] bg-white/[0.11] backdrop-blur-md px-4 py-3">
                <span className="h-1.5 w-1.5 rounded-full bg-white/75 animate-pulse" />
                <span
                  className="h-1.5 w-1.5 rounded-full bg-white/75 animate-pulse"
                  style={{ animationDelay: '150ms' }}
                />
                <span
                  className="h-1.5 w-1.5 rounded-full bg-white/75 animate-pulse"
                  style={{ animationDelay: '300ms' }}
                />
              </div>
            </div>
          ) : null}
        </div>

        {/* Floating Pill Composer */}
        <div
          className={`relative z-10 px-3 pt-1.5 flex flex-col gap-1 shrink-0 ${
            viewportStyle?.keyboardOpen
              ? 'pb-0.5'
              : 'pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-3.5'
          }`}
        >
          <div className="flex items-center justify-between px-1.5 text-[11px] text-[#e0f2fe]/55 tabular-nums">
            <span>
              Sisa kuota: {String(quota.remainingToday)}/{String(quota.dailyLimit)} pesan
            </span>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="flex items-end gap-2 rounded-[22px] bg-white/[0.12] backdrop-blur-xl shadow-[inset_0_1px_0_rgba(224,242,254,0.28)] pl-4 pr-1.5 py-1.5 transition-colors focus-within:bg-white/[0.16]"
          >
            <textarea
              ref={inputRef}
              rows={1}
              maxLength={MAX_PROMPT_LENGTH}
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
              }}
              onKeyDown={handleKeyDown}
              placeholder="Tulis pertanyaan..."
              aria-label="Tulis pertanyaan tentang AERIS"
              className="flex-1 resize-none bg-transparent text-[16px] sm:text-[13px] text-white/95 placeholder:text-white/45 focus:outline-none max-h-32 overflow-y-auto py-1 leading-snug"
            />
            <button
              type="submit"
              disabled={sendDisabled}
              aria-label="Kirim"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-[#7dd3fc] to-[#5eead4] text-slate-950 hover:brightness-105 disabled:opacity-30 disabled:pointer-events-none transition-all shrink-0"
            >
              <ArrowUp className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
            </button>
          </form>
        </div>
      </section>

      {/* Unified Adaptive Apple Liquid Glass Speech Bubble */}
      {!open && bubbleText ? (
        <div
          role="status"
          onClick={() => {
            setOpen(true);
            setBubbleVisible(false);
            if (bubbleIsAnomaly && bubbleDiagnosticPrompt) {
              handleSend(bubbleDiagnosticPrompt);
            }
          }}
          className={`relative max-w-[228px] cursor-pointer select-none transition-opacity duration-300 ease-out mb-0.5 drop-shadow-[0_10px_24px_rgba(2,11,30,0.28)] ${
            bubbleVisible
              ? 'opacity-100 pointer-events-auto animate-aeris-bubble-float'
              : 'opacity-0 pointer-events-none'
          }`}
        >
          {/* SVG ClipPath & Unified Glass Contour (Kapsul + Ekor Menyatu Utuh) */}
          <svg width="0" height="0" className="absolute" aria-hidden="true">
            <defs>
              <clipPath id="aeris-unified-bubble-clip" clipPathUnits="objectBoundingBox">
                <path d="M 0.12,0 L 0.88,0 C 0.955,0 1,0.14 1,0.38 C 1,0.62 0.955,0.78 0.88,0.78 L 0.86,0.78 C 0.86,0.87 0.895,0.95 0.925,0.99 C 0.86,0.97 0.79,0.88 0.75,0.78 L 0.12,0.78 C 0.045,0.78 0,0.62 0,0.38 C 0,0.14 0.045,0 0.12,0 Z" />
              </clipPath>
            </defs>
          </svg>

          <div
            style={{
              clipPath: 'url(#aeris-unified-bubble-clip)',
              backgroundColor: 'rgba(15, 23, 42, 0.32)',
              backgroundImage: bubbleIsAnomaly
                ? 'linear-gradient(145deg, rgba(251, 191, 36, 0.2) 0%, rgba(226, 232, 240, 0.16) 55%, rgba(125, 211, 252, 0.18) 100%)'
                : 'linear-gradient(145deg, rgba(255, 255, 255, 0.24) 0%, rgba(226, 232, 240, 0.16) 55%, rgba(186, 230, 253, 0.18) 100%)',
            }}
            className={`relative backdrop-blur-2xl backdrop-saturate-[180%] ${
              bubbleIsAnomaly
                ? 'shadow-[inset_0_1.5px_2px_rgba(251,191,36,0.45),inset_0_-1.5px_3px_rgba(125,211,252,0.35)]'
                : 'shadow-[inset_0_1.5px_2px_rgba(255,255,255,0.65),inset_0_-1.5px_3px_rgba(186,230,253,0.35)]'
            } px-4 pt-2.5 pb-[18px] text-center`}
          >
            <span className="relative z-10 block text-[12px] font-medium leading-snug text-white/95 [text-shadow:0_1px_2px_rgba(2,11,30,0.45)]">
              {bubbleText}
            </span>
          </div>

          {/* Rim pantulan kaca tipis di sekeliling kontur terpadu */}
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full"
          >
            <path
              d="M 12,0.5 L 88,0.5 C 95.5,0.5 99.5,14 99.5,38 C 99.5,62 95.5,77.5 88,77.5 L 86,77.5 C 86,86.5 89.2,94.2 92,98.5 C 85.8,96.5 79.2,87.8 75.2,77.5 L 12,77.5 C 4.5,77.5 0.5,62 0.5,38 C 0.5,14 4.5,0.5 12,0.5 Z"
              fill="none"
              stroke={bubbleIsAnomaly ? 'rgba(251,191,36,0.65)' : 'rgba(255,255,255,0.55)'}
              strokeWidth="1"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        </div>
      ) : null}

      {/* Maskot Rusa Kristal Melayang Bebas */}
      <button
        type="button"
        onClick={() => {
          setOpen((prev) => !prev);
        }}
        aria-label={open ? 'Tutup AERIS AI' : 'Buka AERIS AI'}
        aria-expanded={open}
        className={`pointer-events-auto relative ${open ? 'hidden sm:inline-flex' : 'inline-flex'} items-center justify-center bg-transparent p-0 drop-shadow-[0_12px_24px_rgba(0,0,0,0.45)] focus-visible:outline-none`}
      >
        <AerisBotAvatar
          size={64}
          online={isAiOnline}
          isThinking={sending}
          isOpen={open}
          interactiveHover
        />
      </button>
    </div>
  );
}

export default FloatingChatWidget;
