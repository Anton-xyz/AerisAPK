import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Button } from '@/design';

export interface GuestModeWarningModalProps {
  open: boolean;
  onContinueAsGuest: () => void;
  onLoginNow: () => void;
  onCancel: () => void;
}

export function GuestModeWarningModal({
  open,
  onContinueAsGuest,
  onLoginNow,
  onCancel,
}: GuestModeWarningModalProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const [entered, setEntered] = useState(false);

  useEffect(() => {
    if (!open) {
      setEntered(false);
      return;
    }
    const raf = window.requestAnimationFrame(() => {
      setEntered(true);
    });
    return () => {
      window.cancelAnimationFrame(raf);
    };
  }, [open]);

  if (!open) return null;

  const handleLoginClick = () => {
    onLoginNow();
    const params = new URLSearchParams();
    params.set('redirect', location.pathname || '/devices');
    void navigate(`/login?${params.toString()}`);
  };

  return (
    <div
      style={{
        background: 'rgba(6, 9, 15, 0.62)',
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        opacity: entered ? 1 : 0,
        transition: 'opacity 180ms ease-out',
      }}
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guest-warning-title"
      aria-describedby="guest-warning-desc"
    >
      <div
        style={{
          background:
            'linear-gradient(160deg, rgba(24, 28, 38, 0.88) 0%, rgba(16, 19, 27, 0.92) 100%)',
          backdropFilter: 'blur(28px) saturate(160%)',
          WebkitBackdropFilter: 'blur(28px) saturate(160%)',
          border: '1px solid rgba(255, 255, 255, 0.14)',
          boxShadow:
            'inset 0 1px 0 rgba(255, 255, 255, 0.18), 0 24px 60px rgba(0, 0, 0, 0.55)',
          transform: entered ? 'scale(1)' : 'scale(0.97)',
          opacity: entered ? 1 : 0,
          transition: 'transform 180ms ease-out, opacity 180ms ease-out',
        }}
        className="w-full max-w-[420px] rounded-[20px] p-6 sm:p-7 flex flex-col gap-5"
      >
        <div className="flex flex-col gap-2">
          <h2
            id="guest-warning-title"
            className="text-16 font-semibold tracking-tight text-on-surface"
          >
            Peringatan Mode Tamu
          </h2>
          <p id="guest-warning-desc" className="text-13 text-nav-active-label leading-relaxed">
            Perangkat tetap dapat disambungkan dan dikelola tanpa login, tetapi data tidak akan
            tersimpan. Saat Anda login nanti, data akan dimulai ulang dari 0.
          </p>
        </div>

        <div className="flex flex-col gap-2.5">
          <Button
            type="button"
            variant="primary"
            className="min-h-[44px] w-full"
            onClick={handleLoginClick}
          >
            Login Sekarang
          </Button>

          <div className="grid grid-cols-2 gap-2.5">
            <Button
              type="button"
              variant="secondary"
              style={{
                background: 'rgba(255, 255, 255, 0.04)',
                borderColor: 'rgba(255, 255, 255, 0.08)',
              }}
              className="min-h-[42px] w-full hover:bg-white/[0.08]"
              onClick={onCancel}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="secondary"
              className="min-h-[42px] w-full px-2.5"
              onClick={onContinueAsGuest}
            >
              Lanjutkan Tanpa Login
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
