import { useState } from 'react';
import { ArrowLeft, Check, Copy, KeyRound, Plus, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  formatDeviceIdValidationError,
  generateDeviceId,
  hasDeviceIdSecret,
  validateDeviceId,
} from '@/data/deviceIdValidation';
import { Button, Panel, StatusPill } from '@/design';

async function copyTextSafe(text: string): Promise<boolean> {
  const nav = typeof navigator !== 'undefined' ? (navigator as { clipboard?: Clipboard }) : null;
  if (nav?.clipboard && typeof nav.clipboard.writeText === 'function') {
    try {
      await nav.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback ke execCommand
    }
  }
  if (typeof document === 'undefined') return false;
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  let ok = false;
  try {
    const legacyDoc = document as unknown as { execCommand?: (cmd: string) => boolean };
    ok = legacyDoc.execCommand ? legacyDoc.execCommand('copy') : false;
  } catch {
    ok = false;
  }
  document.body.removeChild(textarea);
  return ok;
}

export function DevDeviceIdPage() {
  const secretReady = hasDeviceIdSecret();
  const [middle4, setMiddle4] = useState('');
  const [count, setCount] = useState<1 | 5 | 10>(1);
  const [generated, setGenerated] = useState<string[]>(() => {
    const first = generateDeviceId();
    return first ? [first] : [];
  });
  const [genError, setGenError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [testInput, setTestInput] = useState('');
  const testResult = testInput.trim() ? validateDeviceId(testInput) : null;

  const handleGenerate = () => {
    if (!secretReady) {
      setGenError('VITE_DEVICE_ID_SECRET belum terbaca. Restart npm run dev setelah mengisi .env.');
      return;
    }
    const cleanMid = middle4.trim().toUpperCase();
    if (cleanMid.length > 0 && !/^[A-Z0-9]{4}$/.test(cleanMid)) {
      setGenError('Kode tengah harus tepat 4 karakter huruf/angka (contoh: A1B2).');
      return;
    }
    setGenError(null);
    const list: string[] = [];
    for (let i = 0; i < count; i++) {
      const id = generateDeviceId(cleanMid || undefined);
      if (id) list.push(id);
    }
    setGenerated(list);
  };

  const handleCopy = (id: string) => {
    void copyTextSafe(id).then((ok) => {
      if (!ok) return;
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 2000);
    });
  };

  return (
    <div className="min-h-screen bg-bg text-on-surface px-4 sm:px-6 py-6">
      <div className="w-full max-w-3xl mx-auto flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <KeyRound className="h-5 w-5 text-[#93C5FD]" strokeWidth={1.75} aria-hidden="true" />
            <h1 className="text-20 font-semibold text-on-surface">
              DEV · Generator Device ID
            </h1>
          </div>
          <Link to="/">
            <Button variant="secondary" size="sm">
              <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              <span>Dashboard</span>
            </Button>
          </Link>
        </div>

        <Panel
          title="Buat ID Perangkat Baru (HMAC-SHA256)"
          rightSlot={
            <StatusPill
              status={secretReady ? 'ok' : 'offline'}
              label={secretReady ? 'Secret Aktif' : 'Secret Kosong'}
            />
          }
        >
          <div className="flex flex-col gap-4">
            {!secretReady ? (
              <p className="text-12 text-warning">
                VITE_DEVICE_ID_SECRET belum terbaca oleh Vite. Pastikan .env berisi secret lalu restart server dev.
              </p>
            ) : null}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-11 text-on-surface-muted">
                  Kode Tengah 4 Karakter (opsional, kosongkan untuk acak)
                </span>
                <input
                  type="text"
                  maxLength={4}
                  autoCapitalize="characters"
                  autoCorrect="off"
                  spellCheck={false}
                  value={middle4}
                  onChange={(e) => {
                    setGenError(null);
                    setMiddle4(e.target.value.toUpperCase());
                  }}
                  placeholder="Acak (misal: K7M2)"
                  className="min-h-[42px] rounded-[8px] bg-bg border border-borderHi px-3 py-2 text-12 font-mono text-on-surface placeholder:text-on-surface-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-nav-active-dot"
                />
              </label>

              <div className="flex flex-col gap-1">
                <span className="text-11 text-on-surface-muted">Jumlah ID</span>
                <div className="grid grid-cols-3 gap-2">
                  {([1, 5, 10] as const).map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => {
                        setCount(n);
                      }}
                      className={`min-h-[42px] rounded-[8px] border text-12 font-semibold tabular-nums transition-colors ${
                        count === n
                          ? 'border-[#2563EB] bg-[#2563EB]/15 text-on-surface'
                          : 'border-borderHi bg-bg text-on-surface-muted hover:text-on-surface'
                      }`}
                    >
                      {String(n)}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {genError ? (
              <p className="text-11 text-error" role="alert">
                {genError}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" onClick={handleGenerate} className="w-full sm:w-auto">
                <RefreshCw className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>Generate ID</span>
              </Button>
              {generated.length > 1 ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    handleCopy(generated.join('\n'));
                  }}
                  className="w-full sm:w-auto"
                >
                  <Copy className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  <span>Salin Semua ({String(generated.length)})</span>
                </Button>
              ) : null}
            </div>

            {generated.length > 0 ? (
              <div className="divide-y divide-outline-nav rounded-[8px] border border-outline-nav bg-bg px-3">
                {generated.map((id) => {
                  const isCopied = copiedId === id;
                  return (
                    <div
                      key={id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-12"
                    >
                      <span className="font-mono font-semibold text-[#93C5FD] tabular-nums">
                        {id}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          handleCopy(id);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-[6px] border border-borderHi bg-[#161922] px-2.5 py-1 text-11 font-medium text-on-surface hover:border-[#3A3F54]"
                      >
                        {isCopied ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-success" strokeWidth={1.75} />
                            <span className="text-success">Tersalin</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5 text-nav-active-label" strokeWidth={1.75} />
                            <span>Salin</span>
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </div>
        </Panel>

        <Panel title="Uji Validasi Device ID">
          <div className="flex flex-col gap-3">
            <input
              type="text"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              value={testInput}
              onChange={(e) => {
                setTestInput(e.target.value);
              }}
              placeholder="Tempel ID untuk menguji format & checksum..."
              className="min-h-[42px] rounded-[8px] bg-bg border border-borderHi px-3 py-2 text-12 font-mono text-on-surface placeholder:text-on-surface-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-nav-active-dot"
            />
            {testResult ? (
              testResult.valid ? (
                <div className="flex items-center gap-2 text-12 font-medium text-success">
                  <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  <span>Valid: {testResult.normalizedId}</span>
                </div>
              ) : (
                <p className="text-12 text-error">
                  {formatDeviceIdValidationError(testResult.reason)}
                </p>
              )
            ) : (
              <p className="text-11 text-on-surface-muted">
                Hanya tersedia di mode DEV (tidak dimuat di build produksi standar).
              </p>
            )}
          </div>
        </Panel>
      </div>
    </div>
  );
}

export default DevDeviceIdPage;
