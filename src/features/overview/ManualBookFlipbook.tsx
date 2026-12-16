import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Download,
  Loader2,
  Minus,
  Plus,
  X,
} from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { useBackOverlayStore } from '@/data/backOverlayStore';
import { downloadManualBookPdf, MANUAL_BOOK_PDF_URL } from './manualBookUtils';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const ZOOM_PRESETS = [1, 1.35, 1.75, 2.2] as const;
const MIN_ZOOM = 1;
const MAX_ZOOM = 2.2;
const SWIPE_THRESHOLD_PX = 44;
const FLICK_VELOCITY_PX_MS = 0.35;
const PAGE_TURN_MS = 450;
const PAGE_TURN_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';

interface RenderedPage {
  readonly pageNumber: number;
  readonly imageUrl: string;
  readonly aspectRatio: number;
}

interface SlideSpec {
  readonly id: string;
  readonly left: number | null;
  readonly right: number | null;
}

interface PanOffset {
  readonly x: number;
  readonly y: number;
}

interface PointerPoint {
  x: number;
  y: number;
}

interface TurnAnimation {
  readonly fromIdx: number;
  readonly toIdx: number;
  readonly direction: 1 | -1;
  readonly phase: 'start' | 'end';
  readonly startAngle: number;
}

export interface ManualBookFlipbookProps {
  readonly pdfUrl?: string;
  readonly onClose?: () => void;
  readonly isModal?: boolean;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function canvasToObjectUrl(canvas: HTMLCanvasElement): Promise<string> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Gagal mengonversi halaman PDF ke gambar.'));
          return;
        }
        resolve(URL.createObjectURL(blob));
      },
      'image/jpeg',
      0.92,
    );
  });
}

function formatPageNum(num: number, total: number): string {
  const padWidth = Math.max(2, String(total).length);
  return String(num).padStart(padWidth, '0');
}

function buildSlides(totalPages: number, isSpread: boolean): SlideSpec[] {
  if (totalPages <= 0) return [];
  if (!isSpread) {
    return Array.from({ length: totalPages }, (_, idx) => {
      const pageNum = idx + 1;
      return { id: `single-${String(pageNum)}`, left: pageNum, right: null };
    });
  }

  const result: SlideSpec[] = [];
  for (let p = 1; p <= totalPages; p += 2) {
    if (p + 1 <= totalPages) {
      result.push({ id: `spread-${String(p)}-${String(p + 1)}`, left: p, right: p + 1 });
    } else {
      result.push({ id: `single-end-${String(p)}`, left: p, right: null });
    }
  }
  return result;
}

function getSlideFirstPage(slide: SlideSpec | undefined): number {
  if (!slide) return 1;
  return slide.left ?? slide.right ?? 1;
}

function slideHasPage(slide: SlideSpec, pageNumber: number): boolean {
  return slide.left === pageNumber || slide.right === pageNumber;
}

interface PaperPageProps {
  readonly page: RenderedPage | undefined;
  readonly pageNumber: number;
  readonly width: number;
  readonly height: number;
  readonly side: 'single' | 'left' | 'right';
}

const PaperPage = memo(function PaperPage({
  page,
  pageNumber,
  width,
  height,
  side,
}: PaperPageProps) {
  const radiusClass =
    side === 'left'
      ? 'rounded-l-[12px]'
      : side === 'right'
        ? 'rounded-r-[12px]'
        : 'rounded-[12px]';

  return (
    <div
      style={{ width, height, backfaceVisibility: 'hidden', transform: 'translate3d(0, 0, 0)' }}
      className={`relative bg-[#ffffff] overflow-hidden select-none shrink-0 ${radiusClass}`}
    >
      {page ? (
        <img
          src={page.imageUrl}
          alt={`Halaman ${String(pageNumber)} Manual Book AERIS`}
          className="h-full w-full object-contain pointer-events-none"
          draggable={false}
          decoding="async"
        />
      ) : (
        <div className="h-full w-full flex items-center justify-center bg-[#f1f5f9]">
          <Loader2 className="h-5 w-5 animate-spin text-[#64748b]" aria-hidden="true" />
        </div>
      )}

      {/* Spine & paper edge shading */}
      {side === 'left' ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-[linear-gradient(90deg,rgba(15,23,42,0)_0%,rgba(15,23,42,0.16)_100%)]"
        />
      ) : null}
      {side === 'right' ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-8 bg-[linear-gradient(270deg,rgba(15,23,42,0)_0%,rgba(15,23,42,0.14)_100%)]"
        />
      ) : null}

      <span className="pointer-events-none absolute bottom-2 right-2.5 rounded-[6px] bg-[rgba(15,23,42,0.68)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[rgba(255,255,255,0.95)] tabular-nums">
        {String(pageNumber).padStart(2, '0')}
      </span>
    </div>
  );
});

export function ManualBookFlipbook({
  pdfUrl = MANUAL_BOOK_PDF_URL,
  onClose,
  isModal = false,
}: ManualBookFlipbookProps) {
  const [pagesByNum, setPagesByNum] = useState<ReadonlyMap<number, RenderedPage>>(() => new Map());
  const [totalPages, setTotalPages] = useState(0);
  const [loadedCount, setLoadedCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [slideIndex, setSlideIndex] = useState(0);
  const [turnAnim, setTurnAnim] = useState<TurnAnimation | null>(null);
  const [zoom, setZoom] = useState(MIN_ZOOM);
  const [pan, setPan] = useState<PanOffset>({ x: 0, y: 0 });
  const [dragOffsetX, setDragOffsetX] = useState(0);
  const [isInteracting, setIsInteracting] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [showHint, setShowHint] = useState(true);

  const [viewport, setViewport] = useState<{ width: number; height: number }>(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1024,
    height: typeof window !== 'undefined' ? window.innerHeight : 768,
  }));

  const stageRef = useRef<HTMLDivElement | null>(null);
  const pointersRef = useRef<Map<number, PointerPoint>>(new Map());
  const turnTimerRef = useRef<number | null>(null);
  const turnRafRef = useRef<number | null>(null);
  const gestureRef = useRef<{
    mode: 'idle' | 'swipe' | 'pan' | 'pinch';
    startX: number;
    startY: number;
    lastX: number;
    lastTime: number;
    prevX: number;
    prevTime: number;
    startPanX: number;
    startPanY: number;
    pinchStartDist: number;
    pinchStartZoom: number;
    pinchMidRelX: number;
    pinchMidRelY: number;
    movedDistance: number;
  }>({
    mode: 'idle',
    startX: 0,
    startY: 0,
    lastX: 0,
    lastTime: 0,
    prevX: 0,
    prevTime: 0,
    startPanX: 0,
    startPanY: 0,
    pinchStartDist: 0,
    pinchStartZoom: 1,
    pinchMidRelX: 0,
    pinchMidRelY: 0,
    movedDistance: 0,
  });

  const lastTapRef = useRef<{ time: number; x: number; y: number }>({ time: 0, x: 0, y: 0 });
  const currentFirstPageRef = useRef<number>(1);

  const clearTurnTimers = useCallback(() => {
    if (turnTimerRef.current !== null) {
      window.clearTimeout(turnTimerRef.current);
      turnTimerRef.current = null;
    }
    if (turnRafRef.current !== null) {
      window.cancelAnimationFrame(turnRafRef.current);
      turnRafRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearTurnTimers();
    };
  }, [clearTurnTimers]);

  // Two-phase animation trigger: after React commits phase='start' (0deg),
  // advance to phase='end' on the next animation frame so CSS transition always fires.
  useEffect(() => {
    if (!turnAnim || turnAnim.phase !== 'start') return;
    let raf2: number | null = null;
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        setTurnAnim((curr) => (curr && curr.phase === 'start' ? { ...curr, phase: 'end' } : curr));
      });
    });
    turnRafRef.current = raf1;
    return () => {
      window.cancelAnimationFrame(raf1);
      if (raf2 !== null) {
        window.cancelAnimationFrame(raf2);
      }
    };
  }, [turnAnim]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleResize = () => {
      setViewport({ width: window.innerWidth, height: window.innerHeight });
    };
    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  useEffect(() => {
    if (loading || errorMsg) return;
    setShowHint(true);
    const timer = window.setTimeout(() => {
      setShowHint(false);
    }, 4200);
    return () => {
      window.clearTimeout(timer);
    };
  }, [loading, errorMsg]);

  useEffect(() => {
    const abortController = new AbortController();
    const { signal } = abortController;
    const isCancelled = (): boolean => signal.aborted;
    let activeTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
    const createdObjectUrls: string[] = [];

    clearTurnTimers();
    setLoading(true);
    setErrorMsg(null);
    setPagesByNum(new Map());
    setTotalPages(0);
    setLoadedCount(0);
    setSlideIndex(0);
    setTurnAnim(null);
    setZoom(MIN_ZOOM);
    setPan({ x: 0, y: 0 });
    setDragOffsetX(0);

    const loadPdf = async () => {
      try {
        const res = await fetch(pdfUrl, { signal });
        if (!res.ok) {
          throw new Error(
            'File Manual Book belum ditemukan di /docs/Manual-Book-AERIS.pdf. Pastikan file PDF sudah disalin ke folder public/docs/.',
          );
        }
        const contentType = res.headers.get('content-type') ?? '';
        if (contentType.includes('text/html')) {
          throw new Error(
            'File /docs/Manual-Book-AERIS.pdf belum tersedia di folder public/docs/.',
          );
        }

        const buffer = await res.arrayBuffer();
        if (isCancelled()) return;

        const loadingTask = pdfjsLib.getDocument({ data: buffer });
        activeTask = loadingTask;
        const pdfDoc = await loadingTask.promise;
        if (isCancelled()) {
          await loadingTask.destroy();
          return;
        }

        const numPages = pdfDoc.numPages;
        setTotalPages(numPages);

        const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
        const cappedDpr = Math.min(2.0, Math.max(1.5, rawDpr));
        const targetCssWidth =
          viewport.width < 768 ? Math.min(440, Math.max(280, viewport.width - 28)) : 480;

        for (let pageNum = 1; pageNum <= numPages; pageNum++) {
          if (isCancelled()) break;
          const page = await pdfDoc.getPage(pageNum);
          const baseVp = page.getViewport({ scale: 1 });
          const renderScale = (targetCssWidth / Math.max(1, baseVp.width)) * cappedDpr;
          const scaledVp = page.getViewport({ scale: renderScale });

          const canvas = document.createElement('canvas');
          canvas.width = Math.floor(scaledVp.width);
          canvas.height = Math.floor(scaledVp.height);
          const ctx = canvas.getContext('2d');
          if (ctx) {
            await page.render({ canvasContext: ctx, viewport: scaledVp, canvas }).promise;
            const imageUrl = await canvasToObjectUrl(canvas);
            canvas.width = 0;
            canvas.height = 0;

            if (isCancelled()) {
              URL.revokeObjectURL(imageUrl);
              page.cleanup();
              break;
            }

            createdObjectUrls.push(imageUrl);
            const renderedPage: RenderedPage = {
              pageNumber: pageNum,
              imageUrl,
              aspectRatio: baseVp.width / Math.max(1, baseVp.height),
            };

            setPagesByNum((prev) => {
              const next = new Map(prev);
              next.set(pageNum, renderedPage);
              return next;
            });
          } else {
            canvas.width = 0;
            canvas.height = 0;
          }

          page.cleanup();
          if (!isCancelled()) {
            setLoadedCount(pageNum);
            if (pageNum === 1) {
              setLoading(false);
            }
          }
        }

        await loadingTask.destroy();
        if (!isCancelled()) {
          setLoading(false);
        }
      } catch (err: unknown) {
        if (!isCancelled()) {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : 'Gagal memuat Manual Book AERIS. Pastikan file PDF valid.',
          );
          setLoading(false);
        }
      }
    };

    void loadPdf();

    return () => {
      abortController.abort();
      if (activeTask) {
        void activeTask.destroy();
      }
      for (const url of createdObjectUrls) {
        URL.revokeObjectURL(url);
      }
    };
    // Only re-fetch/re-render when pdfUrl changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdfUrl]);

  const isDesktopSpread = viewport.width >= 768;
  const slides = useMemo(
    () => buildSlides(totalPages, isDesktopSpread),
    [totalPages, isDesktopSpread],
  );

  // Preserve reading page when switching between portrait and spread
  useEffect(() => {
    if (slides.length === 0) return;
    clearTurnTimers();
    setTurnAnim(null);
    const targetPage = currentFirstPageRef.current;
    const matchingIdx = slides.findIndex((s) => slideHasPage(s, targetPage));
    if (matchingIdx >= 0) {
      setSlideIndex(matchingIdx);
    } else {
      setSlideIndex((idx) => clamp(idx, 0, slides.length - 1));
    }
  }, [slides, clearTurnTimers]);

  const displaySlideIndex = turnAnim ? turnAnim.toIdx : slideIndex;
  const activeSlide = slides[displaySlideIndex];
  useEffect(() => {
    if (activeSlide) {
      currentFirstPageRef.current = getSlideFirstPage(activeSlide);
    }
  }, [activeSlide]);

  const pageDimensions = useMemo(() => {
    const firstPage = pagesByNum.get(1);
    const ratio = firstPage?.aspectRatio ?? 0.707;
    const availableHeight = Math.max(280, Math.min(700, viewport.height - (isModal ? 196 : 220)));

    if (!isDesktopSpread) {
      const maxWidth = Math.max(260, Math.min(440, viewport.width - 28));
      let pageWidth = maxWidth;
      let pageHeight = Math.round(pageWidth / ratio);
      if (pageHeight > availableHeight) {
        pageHeight = availableHeight;
        pageWidth = Math.round(pageHeight * ratio);
      }
      return { pageWidth, pageHeight };
    }

    const maxSpreadWidth = Math.max(520, Math.min(980, viewport.width - 112));
    let pageWidth = Math.floor(maxSpreadWidth / 2);
    let pageHeight = Math.round(pageWidth / ratio);
    if (pageHeight > availableHeight) {
      pageHeight = availableHeight;
      pageWidth = Math.round(pageHeight * ratio);
    }
    return { pageWidth, pageHeight };
  }, [pagesByNum, viewport.width, viewport.height, isDesktopSpread, isModal]);

  const currentSpreadWidth = isDesktopSpread
    ? pageDimensions.pageWidth * 2
    : pageDimensions.pageWidth;

  const clampPanOffset = useCallback(
    (nextX: number, nextY: number, targetZoom: number): PanOffset => {
      if (targetZoom <= 1.001) {
        return { x: 0, y: 0 };
      }
      const stageEl = stageRef.current;
      const stageW = stageEl?.clientWidth ?? viewport.width;
      const stageH = stageEl?.clientHeight ?? viewport.height;
      const maxX = Math.max(0, (currentSpreadWidth * targetZoom - stageW) / 2 + 24);
      const maxY = Math.max(0, (pageDimensions.pageHeight * targetZoom - stageH) / 2 + 24);
      return {
        x: clamp(nextX, -maxX, maxX),
        y: clamp(nextY, -maxY, maxY),
      };
    },
    [currentSpreadWidth, pageDimensions.pageHeight, viewport.width, viewport.height],
  );

  const startPageTurn = useCallback(
    (targetIdx: number, initialDragAngle = 0) => {
      if (slides.length === 0) return;
      const clampedTarget = clamp(targetIdx, 0, slides.length - 1);
      const baseIdx = turnAnim ? turnAnim.toIdx : slideIndex;
      if (clampedTarget === baseIdx) {
        setDragOffsetX(0);
        return;
      }

      clearTurnTimers();
      setDragOffsetX(0);
      setZoom(MIN_ZOOM);
      setPan({ x: 0, y: 0 });

      const direction: 1 | -1 = clampedTarget > baseIdx ? 1 : -1;
      setSlideIndex(baseIdx);
      setTurnAnim({
        fromIdx: baseIdx,
        toIdx: clampedTarget,
        direction,
        phase: 'start',
        startAngle: initialDragAngle,
      });

      turnTimerRef.current = window.setTimeout(() => {
        setSlideIndex(clampedTarget);
        setTurnAnim(null);
        turnTimerRef.current = null;
      }, PAGE_TURN_MS + 20);
    },
    [slides.length, turnAnim, slideIndex, clearTurnTimers],
  );

  const handleFirstSlide = useCallback(() => {
    startPageTurn(0);
  }, [startPageTurn]);

  const handlePrevSlide = useCallback(() => {
    const baseIdx = turnAnim ? turnAnim.toIdx : slideIndex;
    startPageTurn(baseIdx - 1);
  }, [startPageTurn, turnAnim, slideIndex]);

  const handleNextSlide = useCallback(() => {
    const baseIdx = turnAnim ? turnAnim.toIdx : slideIndex;
    startPageTurn(baseIdx + 1);
  }, [startPageTurn, turnAnim, slideIndex]);

  const handleLastSlide = useCallback(() => {
    startPageTurn(slides.length - 1);
  }, [startPageTurn, slides.length]);

  const applyZoom = useCallback(
    (targetZoom: number, anchorRelX = 0, anchorRelY = 0) => {
      const clampedZoom = clamp(Number(targetZoom.toFixed(2)), MIN_ZOOM, MAX_ZOOM);
      if (clampedZoom <= 1.001) {
        setZoom(MIN_ZOOM);
        setPan({ x: 0, y: 0 });
        return;
      }
      setZoom((prevZoom) => {
        const scaleRatio = clampedZoom / prevZoom;
        setPan((prevPan) => {
          const nextX = anchorRelX - (anchorRelX - prevPan.x) * scaleRatio;
          const nextY = anchorRelY - (anchorRelY - prevPan.y) * scaleRatio;
          return clampPanOffset(nextX, nextY, clampedZoom);
        });
        return clampedZoom;
      });
    },
    [clampPanOffset],
  );

  const handleZoomOut = useCallback(() => {
    const prevPreset = [...ZOOM_PRESETS].reverse().find((z) => z < zoom - 0.04) ?? MIN_ZOOM;
    applyZoom(prevPreset);
  }, [applyZoom, zoom]);

  const handleZoomReset = useCallback(() => {
    applyZoom(MIN_ZOOM);
  }, [applyZoom]);

  const handleZoomIn = useCallback(() => {
    const nextPreset = ZOOM_PRESETS.find((z) => z > zoom + 0.04) ?? MAX_ZOOM;
    applyZoom(nextPreset);
  }, [applyZoom, zoom]);

  const handleToggleDoubleTapZoom = useCallback(
    (clientX: number, clientY: number) => {
      if (zoom > 1.02) {
        applyZoom(MIN_ZOOM);
        return;
      }
      const rect = stageRef.current?.getBoundingClientRect();
      if (!rect) {
        applyZoom(1.75);
        return;
      }
      const relX = clientX - (rect.left + rect.width / 2);
      const relY = clientY - (rect.top + rect.height / 2);
      applyZoom(1.75, relX, relY);
    },
    [applyZoom, zoom],
  );

  // Keyboard navigation
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape' && isModal && onClose) {
        onClose();
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrevSlide();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNextSlide();
      } else if (e.key === 'Home') {
        e.preventDefault();
        handleFirstSlide();
      } else if (e.key === 'End') {
        e.preventDefault();
        handleLastSlide();
      }
    };
    window.addEventListener('keydown', handleKey);
    const unregister = isModal && onClose ? useBackOverlayStore.getState().register(onClose) : null;
    return () => {
      window.removeEventListener('keydown', handleKey);
      unregister?.();
    };
  }, [isModal, onClose, handlePrevSlide, handleNextSlide, handleFirstSlide, handleLastSlide]);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (loading || errorMsg) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;

      e.currentTarget.setPointerCapture(e.pointerId);
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

      const pointers = Array.from(pointersRef.current.values());
      const now = performance.now();

      if (pointers.length === 2) {
        const p1 = pointers[0];
        const p2 = pointers[1];
        if (!p1 || !p2) return;
        const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        const rect = stageRef.current?.getBoundingClientRect();
        const midX = (p1.x + p2.x) / 2;
        const midY = (p1.y + p2.y) / 2;
        const midRelX = rect ? midX - (rect.left + rect.width / 2) : 0;
        const midRelY = rect ? midY - (rect.top + rect.height / 2) : 0;

        gestureRef.current = {
          ...gestureRef.current,
          mode: 'pinch',
          pinchStartDist: Math.max(10, dist),
          pinchStartZoom: zoom,
          pinchMidRelX: midRelX,
          pinchMidRelY: midRelY,
          startPanX: pan.x,
          startPanY: pan.y,
        };
        setDragOffsetX(0);
        setIsInteracting(true);
        return;
      }

      if (pointers.length === 1) {
        gestureRef.current = {
          ...gestureRef.current,
          mode: zoom > 1.02 ? 'pan' : 'swipe',
          startX: e.clientX,
          startY: e.clientY,
          lastX: e.clientX,
          lastTime: now,
          prevX: e.clientX,
          prevTime: now,
          startPanX: pan.x,
          startPanY: pan.y,
          movedDistance: 0,
        };
        setIsInteracting(true);
      }
    },
    [loading, errorMsg, zoom, pan.x, pan.y],
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!pointersRef.current.has(e.pointerId)) return;
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

      const pointers = Array.from(pointersRef.current.values());
      const g = gestureRef.current;

      if (g.mode === 'pinch' && pointers.length >= 2) {
        const p1 = pointers[0];
        const p2 = pointers[1];
        if (!p1 || !p2) return;
        const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
        const nextZoom = clamp(
          g.pinchStartZoom * (dist / Math.max(10, g.pinchStartDist)),
          MIN_ZOOM,
          MAX_ZOOM,
        );
        const scaleRatio = nextZoom / g.pinchStartZoom;
        const nextPanX = g.pinchMidRelX - (g.pinchMidRelX - g.startPanX) * scaleRatio;
        const nextPanY = g.pinchMidRelY - (g.pinchMidRelY - g.startPanY) * scaleRatio;
        setZoom(Number(nextZoom.toFixed(3)));
        setPan(clampPanOffset(nextPanX, nextPanY, nextZoom));
        return;
      }

      if (g.mode === 'pan') {
        const dx = e.clientX - g.startX;
        const dy = e.clientY - g.startY;
        g.movedDistance = Math.max(g.movedDistance, Math.hypot(dx, dy));
        setPan(clampPanOffset(g.startPanX + dx, g.startPanY + dy, zoom));
        return;
      }

      if (g.mode === 'swipe') {
        const dx = e.clientX - g.startX;
        const dy = e.clientY - g.startY;
        g.movedDistance = Math.max(g.movedDistance, Math.hypot(dx, dy));

        const now = performance.now();
        g.prevX = g.lastX;
        g.prevTime = g.lastTime;
        g.lastX = e.clientX;
        g.lastTime = now;

        const atStart = slideIndex === 0 && dx > 0;
        const atEnd = slideIndex >= slides.length - 1 && dx < 0;
        setDragOffsetX(atStart || atEnd ? 0 : dx);
      }
    },
    [clampPanOffset, slideIndex, slides.length, zoom],
  );

  const finishPointer = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      pointersRef.current.delete(e.pointerId);

      const g = gestureRef.current;
      if (pointersRef.current.size > 0) return;

      setIsInteracting(false);

      if (e.pointerType === 'touch' && g.movedDistance < 10 && g.mode !== 'pinch') {
        const now = performance.now();
        const prev = lastTapRef.current;
        if (
          now - prev.time < 280 &&
          Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 32
        ) {
          lastTapRef.current = { time: 0, x: 0, y: 0 };
          handleToggleDoubleTapZoom(e.clientX, e.clientY);
          g.mode = 'idle';
          setDragOffsetX(0);
          return;
        }
        lastTapRef.current = { time: now, x: e.clientX, y: e.clientY };
      }

      if (g.mode === 'swipe') {
        const dt = Math.max(1, g.lastTime - g.prevTime);
        const velocity = (g.lastX - g.prevX) / dt;
        const dx = g.lastX - g.startX;
        const passedDistance = Math.abs(dx) > SWIPE_THRESHOLD_PX;
        const passedVelocity = Math.abs(velocity) > FLICK_VELOCITY_PX_MS;

        if ((passedDistance || passedVelocity) && dx < 0 && slideIndex < slides.length - 1) {
          const progress = clamp(-dx / (pageDimensions.pageWidth * 1.1), 0, 0.85);
          const initialAngle = isDesktopSpread ? -progress * 180 : -progress * 105;
          startPageTurn(slideIndex + 1, initialAngle);
        } else if ((passedDistance || passedVelocity) && dx > 0 && slideIndex > 0) {
          const progress = clamp(dx / (pageDimensions.pageWidth * 1.1), 0, 0.85);
          const initialAngle = isDesktopSpread ? progress * 180 : -(1 - progress) * 105;
          startPageTurn(slideIndex - 1, initialAngle);
        } else {
          setDragOffsetX(0);
        }
      }

      g.mode = 'idle';
    },
    [
      handleToggleDoubleTapZoom,
      slideIndex,
      slides.length,
      pageDimensions.pageWidth,
      isDesktopSpread,
      startPageTurn,
    ],
  );

  const handleDoubleClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (loading || errorMsg) return;
      handleToggleDoubleTapZoom(e.clientX, e.clientY);
    },
    [loading, errorMsg, handleToggleDoubleTapZoom],
  );

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      if (loading || errorMsg) return;
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const rect = stageRef.current?.getBoundingClientRect();
      const relX = rect ? e.clientX - (rect.left + rect.width / 2) : 0;
      const relY = rect ? e.clientY - (rect.top + rect.height / 2) : 0;
      applyZoom(zoom - e.deltaY * 0.0028, relX, relY);
    },
    [loading, errorMsg, applyZoom, zoom],
  );

  const handleDownload = useCallback(() => {
    if (downloading) return;
    setDownloading(true);
    void downloadManualBookPdf(pdfUrl).finally(() => {
      setDownloading(false);
    });
  }, [downloading, pdfUrl]);

  const stopBtnEvent = useCallback((e: React.SyntheticEvent) => {
    e.stopPropagation();
  }, []);

  const pageLabel = useMemo(() => {
    if (totalPages === 0 || !activeSlide) return '00 / 00';
    const totalFormatted = formatPageNum(totalPages, totalPages);
    if (activeSlide.left !== null && activeSlide.right !== null) {
      return `${formatPageNum(activeSlide.left, totalPages)}–${formatPageNum(activeSlide.right, totalPages)} / ${totalFormatted}`;
    }
    const singleNum = activeSlide.left ?? activeSlide.right;
    if (singleNum === null) return '00 / 00';
    return `${formatPageNum(singleNum, totalPages)} / ${totalFormatted}`;
  }, [totalPages, activeSlide]);

  // Active drag flip state when dragging at zoom === 1
  const dragDirection: 1 | -1 | 0 =
    !turnAnim && isInteracting && zoom <= 1.02 && Math.abs(dragOffsetX) > 2
      ? dragOffsetX < 0 && slideIndex < slides.length - 1
        ? 1
        : dragOffsetX > 0 && slideIndex > 0
          ? -1
          : 0
      : 0;

  const dragProgress =
    dragDirection !== 0
      ? clamp(Math.abs(dragOffsetX) / Math.max(180, pageDimensions.pageWidth * 1.1), 0, 1)
      : 0;

  const currentSlide = slides[slideIndex];
  const turnFromSlide = turnAnim ? slides[turnAnim.fromIdx] : currentSlide;
  const turnToSlide = turnAnim
    ? slides[turnAnim.toIdx]
    : dragDirection === 1
      ? slides[slideIndex + 1]
      : dragDirection === -1
        ? slides[slideIndex - 1]
        : currentSlide;

  const isBookTurning = Boolean(turnAnim) || dragDirection !== 0;
  const activeDirection: 1 | -1 = turnAnim ? turnAnim.direction : dragDirection === -1 ? -1 : 1;

  // Center odd single last page if totalPages is odd in desktop mode
  const visualSlideForCenter = turnAnim ? slides[turnAnim.toIdx] : currentSlide;
  const isOddSingleLast =
    isDesktopSpread &&
    visualSlideForCenter !== undefined &&
    visualSlideForCenter.left !== null &&
    visualSlideForCenter.right === null;
  const bookCenterShiftX = isOddSingleLast ? pageDimensions.pageWidth / 2 : 0;

  // 3D leaf rotation angles
  const desktopLeafAngle = useMemo(() => {
    if (turnAnim) {
      if (turnAnim.phase === 'start') return turnAnim.startAngle;
      return turnAnim.direction === 1 ? -180 : 180;
    }
    if (dragDirection === 1) return -dragProgress * 180;
    if (dragDirection === -1) return dragProgress * 180;
    return 0;
  }, [turnAnim, dragDirection, dragProgress]);

  const mobileLeafAngle = useMemo(() => {
    if (turnAnim) {
      if (turnAnim.phase === 'start') return turnAnim.startAngle;
      return turnAnim.direction === 1 ? -105 : 0;
    }
    if (dragDirection === 1) return -dragProgress * 105;
    if (dragDirection === -1) return -(1 - dragProgress) * 105;
    return 0;
  }, [turnAnim, dragDirection, dragProgress]);

  const mobileLeafOpacity = useMemo(() => {
    if (turnAnim) {
      if (turnAnim.phase === 'start') {
        return turnAnim.direction === 1 ? 1 : 0.12;
      }
      return turnAnim.direction === 1 ? 0 : 1;
    }
    if (dragDirection === 1) return clamp(1 - dragProgress * 0.9, 0.08, 1);
    if (dragDirection === -1) return clamp(0.12 + dragProgress * 0.88, 0.12, 1);
    return 1;
  }, [turnAnim, dragDirection, dragProgress]);

  return (
    <div
      className={`relative flex flex-col w-full ${
        isModal ? 'h-full max-h-[94vh] max-w-[1160px] mx-auto' : 'min-h-[540px]'
      } rounded-[26px] bg-[rgba(7,12,24,0.72)] backdrop-blur-xl backdrop-saturate-150 border border-[rgba(255,255,255,0.18)] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.28),0_20px_50px_rgba(0,0,0,0.55)] overflow-hidden`}
    >
      {/* Floating Header */}
      <header className="relative z-30 shrink-0 px-3 pt-3 sm:px-5 sm:pt-4">
        <div className="flex items-center justify-between gap-2.5 rounded-[18px] bg-[rgba(10,16,30,0.84)] backdrop-blur-xl border border-[rgba(255,255,255,0.2)] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.24),0_12px_32px_rgba(0,0,0,0.65)] px-3 py-2 sm:px-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-[10px] bg-[rgba(255,255,255,0.1)] border border-[rgba(255,255,255,0.18)] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.25)] text-[rgba(255,255,255,0.95)] shrink-0">
              <BookOpen className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </span>
            <h2 className="text-13 sm:text-15 font-semibold text-[rgba(255,255,255,0.95)] truncate">
              Manual Book AERIS
            </h2>
            <span className="rounded-full bg-[rgba(255,255,255,0.08)] border border-[rgba(255,255,255,0.16)] px-2.5 py-0.5 font-mono text-11 font-medium text-[rgba(255,255,255,0.9)] tabular-nums shrink-0">
              {pageLabel}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownload}
              disabled={downloading}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[12px] bg-[rgba(56,189,248,0.92)] hover:bg-[rgba(56,189,248,1)] px-3 py-1.5 text-11 sm:text-12 font-semibold text-[#06101F] transition-colors disabled:opacity-50 active:scale-[0.98]"
            >
              <Download className="h-3.5 w-3.5 shrink-0" strokeWidth={2} aria-hidden="true" />
              <span className="hidden sm:inline">
                {downloading ? 'Menyiapkan...' : 'Unduh PDF'}
              </span>
              <span className="sm:hidden">{downloading ? '...' : 'Unduh'}</span>
            </button>

            {onClose ? (
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup Manual Book"
                className="inline-flex h-10 w-10 items-center justify-center rounded-[12px] border border-[rgba(255,255,255,0.18)] bg-[rgba(255,255,255,0.08)] hover:bg-[rgba(255,255,255,0.16)] text-[rgba(255,255,255,0.95)] transition-colors active:scale-[0.96]"
              >
                <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>
      </header>

      {/* 3D Book-Spread & Gesture Stage */}
      <div
        ref={stageRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishPointer}
        onPointerCancel={finishPointer}
        onDoubleClick={handleDoubleClick}
        onWheel={handleWheel}
        style={{ touchAction: 'none', perspective: '2400px' }}
        className={`group relative isolate z-10 flex-1 min-h-0 overflow-hidden select-none flex items-center justify-center ${
          zoom > 1.02 ? 'cursor-grab active:cursor-grabbing' : 'cursor-default'
        }`}
      >
        {loading ? (
          <div className="m-auto flex flex-col items-center justify-center gap-3 text-center py-12">
            <Loader2
              className="h-7 w-7 animate-spin text-[rgba(255,255,255,0.95)]"
              aria-hidden="true"
            />
            <div className="flex flex-col gap-1">
              <span className="text-13 font-medium text-[rgba(255,255,255,0.95)]">
                Menyiapkan Manual Book AERIS...
              </span>
              <span className="font-mono text-11 text-[rgba(203,213,225,0.8)] tabular-nums">
                {totalPages > 0
                  ? `${formatPageNum(loadedCount, totalPages)} / ${formatPageNum(totalPages, totalPages)}`
                  : 'Membuka dokumen PDF'}
              </span>
            </div>
          </div>
        ) : errorMsg ? (
          <div className="m-auto max-w-md rounded-[18px] border border-[rgba(245,158,11,0.35)] bg-[linear-gradient(180deg,rgba(255,255,255,0.12)_0%,rgba(255,255,255,0.04)_100%)] backdrop-blur-xl p-5 text-center flex flex-col gap-2 mx-4">
            <span className="text-13 font-semibold text-[rgba(255,255,255,0.95)]">
              Manual Book Belum Tersedia
            </span>
            <p className="text-12 text-[rgba(203,213,225,0.8)] leading-relaxed">{errorMsg}</p>
          </div>
        ) : (
          <>
            {/* Zoom + Pan Wrapper */}
            <div
              style={{
                transform: `translate3d(${String(pan.x)}px, ${String(pan.y)}px, 0) scale(${String(zoom)})`,
                transformOrigin: 'center center',
                transition: isInteracting
                  ? 'none'
                  : 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)',
                willChange: 'transform',
                transformStyle: 'preserve-3d',
              }}
              className="w-full h-full flex items-center justify-center pb-14 sm:pb-16"
            >
              {isDesktopSpread ? (
                /* Desktop / Tablet 2-Page Spread 3D Book */
                <div
                  style={{
                    width: pageDimensions.pageWidth * 2,
                    height: pageDimensions.pageHeight,
                    transform: `translate3d(${String(bookCenterShiftX)}px, 0, 0)`,
                    transition: `transform ${String(PAGE_TURN_MS)}ms ${PAGE_TURN_EASING}`,
                    perspective: '2400px',
                    transformStyle: 'preserve-3d',
                    willChange: 'transform',
                  }}
                  className="relative"
                >
                  {/* Base Left Half */}
                  {(() => {
                    const leftPageNum = isBookTurning
                      ? activeDirection === 1
                        ? (turnFromSlide?.left ?? null)
                        : (turnToSlide?.left ?? null)
                      : (currentSlide?.left ?? null);
                    return leftPageNum !== null ? (
                      <div
                        style={{
                          width: pageDimensions.pageWidth,
                          height: pageDimensions.pageHeight,
                        }}
                        className="absolute left-0 top-0 rounded-l-[12px] shadow-[0_22px_54px_rgba(0,0,0,0.52)]"
                      >
                        <PaperPage
                          page={pagesByNum.get(leftPageNum)}
                          pageNumber={leftPageNum}
                          width={pageDimensions.pageWidth}
                          height={pageDimensions.pageHeight}
                          side="left"
                        />
                      </div>
                    ) : null;
                  })()}

                  {/* Base Right Half */}
                  {(() => {
                    const rightPageNum = isBookTurning
                      ? activeDirection === 1
                        ? (turnToSlide?.right ?? null)
                        : (turnFromSlide?.right ?? null)
                      : (currentSlide?.right ?? null);
                    return rightPageNum !== null ? (
                      <div
                        style={{
                          width: pageDimensions.pageWidth,
                          height: pageDimensions.pageHeight,
                        }}
                        className="absolute right-0 top-0 rounded-r-[12px] shadow-[0_22px_54px_rgba(0,0,0,0.52)]"
                      >
                        <PaperPage
                          page={pagesByNum.get(rightPageNum)}
                          pageNumber={rightPageNum}
                          width={pageDimensions.pageWidth}
                          height={pageDimensions.pageHeight}
                          side="right"
                        />
                      </div>
                    ) : null;
                  })()}

                  {/* Center Spine Crease */}
                  {visualSlideForCenter &&
                  visualSlideForCenter.left !== null &&
                  visualSlideForCenter.right !== null ? (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute left-1/2 top-0 bottom-0 w-px -translate-x-px bg-[rgba(15,23,42,0.22)] z-10"
                    />
                  ) : null}

                  {/* 3D Turning Leaf (Desktop) */}
                  {isBookTurning && turnFromSlide && turnToSlide ? (
                    <div
                      key={turnAnim ? `turn-${String(turnAnim.fromIdx)}-${String(turnAnim.toIdx)}` : 'drag-leaf'}
                      style={{
                        width: pageDimensions.pageWidth,
                        height: pageDimensions.pageHeight,
                        left: activeDirection === 1 ? pageDimensions.pageWidth : 0,
                        transformOrigin: activeDirection === 1 ? 'left center' : 'right center',
                        transform: `translate3d(0, 0, 1px) rotateY(${String(desktopLeafAngle)}deg)`,
                        transition: turnAnim
                          ? `transform ${String(PAGE_TURN_MS)}ms ${PAGE_TURN_EASING}`
                          : 'none',
                        transformStyle: 'preserve-3d',
                        willChange: 'transform',
                      }}
                      className="pointer-events-none absolute top-0 z-20"
                    >
                      {/* Front Face */}
                      <div
                        style={{
                          backfaceVisibility: 'hidden',
                          transform: 'translate3d(0, 0, 0)',
                        }}
                        className="absolute inset-0"
                      >
                        {(() => {
                          const frontNum =
                            activeDirection === 1 ? turnFromSlide.right : turnFromSlide.left;
                          if (frontNum === null) return null;
                          return (
                            <PaperPage
                              page={pagesByNum.get(frontNum)}
                              pageNumber={frontNum}
                              width={pageDimensions.pageWidth}
                              height={pageDimensions.pageHeight}
                              side={activeDirection === 1 ? 'right' : 'left'}
                            />
                          );
                        })()}
                        {/* Specular Highlight & Dynamic Fold Shadow */}
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 bg-[linear-gradient(90deg,rgba(255,255,255,0.18)_0%,rgba(15,23,42,0.12)_45%,rgba(15,23,42,0)_100%)]"
                        />
                      </div>

                      {/* Back Face */}
                      <div
                        style={{
                          backfaceVisibility: 'hidden',
                          transform: 'rotateY(180deg) translate3d(0, 0, 0)',
                        }}
                        className="absolute inset-0"
                      >
                        {(() => {
                          const backNum =
                            activeDirection === 1 ? turnToSlide.left : turnToSlide.right;
                          if (backNum === null) return null;
                          return (
                            <PaperPage
                              page={pagesByNum.get(backNum)}
                              pageNumber={backNum}
                              width={pageDimensions.pageWidth}
                              height={pageDimensions.pageHeight}
                              side={activeDirection === 1 ? 'left' : 'right'}
                            />
                          );
                        })()}
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 bg-[linear-gradient(270deg,rgba(255,255,255,0.16)_0%,rgba(15,23,42,0.12)_50%,rgba(15,23,42,0)_100%)]"
                        />
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : (
                /* Mobile / Portrait 1-Page 3D Book */
                <div
                  style={{
                    width: pageDimensions.pageWidth,
                    height: pageDimensions.pageHeight,
                    perspective: '2400px',
                    transformStyle: 'preserve-3d',
                  }}
                  className="relative"
                >
                  {/* Base Page Underneath */}
                  {(() => {
                    const baseNum = isBookTurning
                      ? activeDirection === 1
                        ? (turnToSlide?.left ?? null)
                        : (turnFromSlide?.left ?? null)
                      : (currentSlide?.left ?? null);
                    return baseNum !== null ? (
                      <div className="absolute inset-0 rounded-[12px] shadow-[0_22px_54px_rgba(0,0,0,0.52)]">
                        <PaperPage
                          page={pagesByNum.get(baseNum)}
                          pageNumber={baseNum}
                          width={pageDimensions.pageWidth}
                          height={pageDimensions.pageHeight}
                          side="single"
                        />
                      </div>
                    ) : null;
                  })()}

                  {/* 3D Turning Page (Mobile) */}
                  {isBookTurning && turnFromSlide && turnToSlide ? (
                    <div
                      key={turnAnim ? `m-turn-${String(turnAnim.fromIdx)}-${String(turnAnim.toIdx)}` : 'm-drag-leaf'}
                      style={{
                        transformOrigin: 'left center',
                        transform: `translate3d(0, 0, 1px) rotateY(${String(mobileLeafAngle)}deg)`,
                        opacity: mobileLeafOpacity,
                        transition: turnAnim
                          ? `transform ${String(PAGE_TURN_MS)}ms ${PAGE_TURN_EASING}, opacity ${String(PAGE_TURN_MS)}ms ease-out`
                          : 'none',
                        willChange: 'transform, opacity',
                        backfaceVisibility: 'hidden',
                      }}
                      className="pointer-events-none absolute inset-0 z-20 rounded-[12px] shadow-[0_22px_54px_rgba(0,0,0,0.48)]"
                    >
                      {(() => {
                        const leafNum =
                          activeDirection === 1 ? turnFromSlide.left : turnToSlide.left;
                        if (leafNum === null) return null;
                        return (
                          <PaperPage
                            page={pagesByNum.get(leafNum)}
                            pageNumber={leafNum}
                            width={pageDimensions.pageWidth}
                            height={pageDimensions.pageHeight}
                            side="single"
                          />
                        );
                      })()}
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-y-0 left-0 w-10 rounded-l-[12px] bg-[linear-gradient(90deg,rgba(15,23,42,0.22)_0%,rgba(15,23,42,0)_100%)]"
                      />
                    </div>
                  ) : null}
                </div>
              )}
            </div>

            {/* Desktop Hover Edge Buttons (z-30 + stopPropagation so drag never swallows clicks) */}
            {zoom <= 1.02 ? (
              <>
                <button
                  type="button"
                  onPointerDown={stopBtnEvent}
                  onMouseDown={stopBtnEvent}
                  onClick={(e) => {
                    e.stopPropagation();
                    handlePrevSlide();
                  }}
                  disabled={displaySlideIndex <= 0}
                  aria-label="Halaman Sebelumnya"
                  className="hidden md:flex absolute left-4 top-1/2 -translate-y-1/2 z-30 h-11 w-11 items-center justify-center rounded-full bg-[linear-gradient(180deg,rgba(255,255,255,0.16)_0%,rgba(255,255,255,0.06)_100%)] backdrop-blur-xl border border-[rgba(255,255,255,0.2)] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.28),0_10px_28px_rgba(0,0,0,0.45)] text-[rgba(255,255,255,0.95)] opacity-0 group-hover:opacity-100 focus-visible:opacity-100 disabled:pointer-events-none disabled:opacity-0 transition-opacity duration-200 hover:bg-[rgba(255,255,255,0.22)] active:scale-95"
                >
                  <ChevronLeft className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onPointerDown={stopBtnEvent}
                  onMouseDown={stopBtnEvent}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleNextSlide();
                  }}
                  disabled={displaySlideIndex >= slides.length - 1}
                  aria-label="Halaman Berikutnya"
                  className="hidden md:flex absolute right-4 top-1/2 -translate-y-1/2 z-30 h-11 w-11 items-center justify-center rounded-full bg-[linear-gradient(180deg,rgba(255,255,255,0.16)_0%,rgba(255,255,255,0.06)_100%)] backdrop-blur-xl border border-[rgba(255,255,255,0.2)] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.28),0_10px_28px_rgba(0,0,0,0.45)] text-[rgba(255,255,255,0.95)] opacity-0 group-hover:opacity-100 focus-visible:opacity-100 disabled:pointer-events-none disabled:opacity-0 transition-opacity duration-200 hover:bg-[rgba(255,255,255,0.22)] active:scale-95"
                >
                  <ChevronRight className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                </button>
              </>
            ) : null}

            {/* Subtle Auto-fading Gesture Hint */}
            <div
              aria-hidden={!showHint}
              className={`pointer-events-none absolute inset-x-0 bottom-[74px] sm:bottom-[82px] z-20 flex justify-center px-4 transition-opacity duration-500 ${
                showHint ? 'opacity-100' : 'opacity-0'
              }`}
            >
              <span className="rounded-full bg-[rgba(7,12,24,0.72)] backdrop-blur-xl border border-[rgba(255,255,255,0.16)] px-3.5 py-1 text-11 text-[rgba(226,232,240,0.9)] shadow-[0_8px_24px_rgba(0,0,0,0.35)] text-center">
                Geser untuk ganti halaman · Ketuk 2x atau cubit untuk perbesar
              </span>
            </div>
          </>
        )}
      </div>

      {/* Floating Glass Dock */}
      <nav
        aria-label="Navigasi dan Zoom Manual Book"
        className="pointer-events-none relative z-30 shrink-0 -mt-12 sm:-mt-14 pb-3 sm:pb-4 flex justify-center px-3"
      >
        <div className="pointer-events-auto inline-flex max-w-full items-center gap-0.5 sm:gap-1 rounded-full bg-[rgba(10,16,30,0.84)] backdrop-blur-xl border border-[rgba(255,255,255,0.2)] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.24),0_12px_32px_rgba(0,0,0,0.65)] px-2 py-1.5 sm:px-2.5 overflow-x-auto">
          <button
            type="button"
            onClick={handleFirstSlide}
            disabled={loading || slides.length === 0 || displaySlideIndex === 0}
            aria-label="Halaman Pertama"
            title="Halaman Pertama"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#ffffff] hover:bg-[rgba(255,255,255,0.14)] transition-colors disabled:text-[rgba(255,255,255,0.35)]"
          >
            <ChevronsLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handlePrevSlide}
            disabled={loading || slides.length === 0 || displaySlideIndex === 0}
            aria-label="Halaman Sebelumnya"
            title="Sebelumnya"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#ffffff] hover:bg-[rgba(255,255,255,0.14)] transition-colors disabled:text-[rgba(255,255,255,0.35)]"
          >
            <ChevronLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleNextSlide}
            disabled={loading || slides.length === 0 || displaySlideIndex >= slides.length - 1}
            aria-label="Halaman Berikutnya"
            title="Berikutnya"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#ffffff] hover:bg-[rgba(255,255,255,0.14)] transition-colors disabled:text-[rgba(255,255,255,0.35)]"
          >
            <ChevronRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleLastSlide}
            disabled={loading || slides.length === 0 || displaySlideIndex >= slides.length - 1}
            aria-label="Halaman Terakhir"
            title="Halaman Terakhir"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#ffffff] hover:bg-[rgba(255,255,255,0.14)] transition-colors disabled:text-[rgba(255,255,255,0.35)]"
          >
            <ChevronsRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>

          <span
            className="mx-1 h-5 w-px bg-[rgba(255,255,255,0.2)] shrink-0"
            aria-hidden="true"
          />

          <button
            type="button"
            onClick={handleZoomOut}
            disabled={loading || zoom <= MIN_ZOOM + 0.01}
            aria-label="Perkecil"
            title="Perkecil"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#ffffff] hover:bg-[rgba(255,255,255,0.14)] transition-colors disabled:text-[rgba(255,255,255,0.35)]"
          >
            <Minus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleZoomReset}
            disabled={loading || zoom <= MIN_ZOOM + 0.01}
            aria-label="Reset Zoom 100%"
            title="Reset Zoom 100%"
            className="inline-flex h-10 min-w-[48px] shrink-0 items-center justify-center rounded-full px-2.5 font-mono text-11 font-medium text-[#ffffff] hover:bg-[rgba(255,255,255,0.14)] tabular-nums transition-colors disabled:text-[rgba(255,255,255,0.45)]"
          >
            {String(Math.round(zoom * 100))}%
          </button>
          <button
            type="button"
            onClick={handleZoomIn}
            disabled={loading || zoom >= MAX_ZOOM - 0.01}
            aria-label="Perbesar"
            title="Perbesar"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#ffffff] hover:bg-[rgba(255,255,255,0.14)] transition-colors disabled:text-[rgba(255,255,255,0.35)]"
          >
            <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      </nav>
    </div>
  );
}

export default ManualBookFlipbook;
