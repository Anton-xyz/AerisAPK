import { LogIn } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Button } from '@/design';

export interface LoginRequiredModalProps {
  open: boolean;
  onClose: () => void;
  focusDeviceId?: boolean;
}

export function LoginRequiredModal({
  open,
  onClose,
  focusDeviceId = true,
}: LoginRequiredModalProps) {
  const navigate = useNavigate();
  const location = useLocation();

  if (!open) return null;

  const handleConfirmLogin = () => {
    const params = new URLSearchParams();
    params.set('redirect', location.pathname || '/');
    if (focusDeviceId) {
      params.set('focusDeviceId', 'true');
    }
    onClose();
    void navigate(`/login?${params.toString()}`);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="login-required-title"
      aria-describedby="login-required-desc"
    >
      <div className="aeris-card w-full max-w-[400px] p-5 flex flex-col gap-4 border border-borderHi shadow-2xl">
        <div className="flex items-start gap-3">
          <div className="h-9 w-9 rounded-full bg-info/15 text-info flex items-center justify-center shrink-0">
            <LogIn className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <div className="flex flex-col gap-1 min-w-0">
            <h2 id="login-required-title" className="text-15 font-semibold text-on-surface">
              Login Diperlukan
            </h2>
            <p id="login-required-desc" className="text-12 text-on-surface-muted leading-relaxed">
              Anda harus login terlebih dahulu sebelum memasukkan atau menghubungkan Device ID.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <Button type="button" variant="secondary" className="min-h-[40px]" onClick={onClose}>
            Batal
          </Button>
          <Button
            type="button"
            variant="primary"
            className="min-h-[40px]"
            onClick={handleConfirmLogin}
          >
            <LogIn className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Login Sekarang</span>
          </Button>
        </div>
      </div>
    </div>
  );
}
