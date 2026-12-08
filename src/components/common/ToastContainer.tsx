import React from 'react';
import { CheckCircle2, Info, AlertCircle, X } from 'lucide-react';
import { useErpStore } from '../../store/useErpStore';

export const ToastContainer: React.FC = () => {
  const { toasts, dismissToast } = useErpStore();
  if (!toasts.length) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm no-print">
      {toasts.map((t) => {
        const Icon =
          t.type === 'error' ? AlertCircle : t.type === 'info' ? Info : CheckCircle2;
        const tone =
          t.type === 'error'
            ? 'border-rose-500/40 bg-rose-950/90 text-rose-100'
            : t.type === 'info'
            ? 'border-sky-500/40 bg-slate-900/95 text-sky-100'
            : 'border-emerald-500/40 bg-emerald-950/90 text-emerald-100';

        return (
          <div
            key={t.id}
            className={`flex items-center gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs font-medium shadow-lg backdrop-blur-sm ${tone}`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span className="flex-1">{t.message}</span>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              className="rounded p-0.5 opacity-70 hover:opacity-100"
              aria-label="Đóng thông báo"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
