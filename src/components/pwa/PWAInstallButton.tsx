import React, { useState } from 'react';
import { Download, Smartphone, Share, PlusSquare, Check } from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { Modal } from '../common/Modal';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={
          compact
            ? 'inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500'
            : 'w-full flex items-center justify-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500'
        }
      >
        <Download className="h-3.5 w-3.5 shrink-0" />
        <span>{isInstallable ? 'Cài đặt Web App' : 'Đóng gói Web App'}</span>
      </button>

      <Modal
        open={showGuide}
        onClose={() => setShowGuide(false)}
        title="Cài đặt 2KCom ERP như ứng dụng độc lập (PWA)"
        subtitle="Hoạt động toàn màn hình và lưu dữ liệu ngoại tuyến trên thiết bị"
        maxWidth="md"
      >
        <div className="space-y-4 text-sm text-slate-700 dark:text-slate-300">
          {isIOS ? (
            <div className="space-y-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-4">
              <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                <Smartphone className="h-4 w-4 text-emerald-500" />
                <span>Hướng dẫn trên iPhone / iPad (Safari)</span>
              </div>
              <ol className="space-y-2 text-xs leading-relaxed">
                <li className="flex items-center gap-2">
                  <Share className="h-4 w-4 text-sky-400 shrink-0" />
                  <span>
                    1. Nhấn nút <strong>Chia sẻ (Share)</strong> ở thanh công cụ Safari.
                  </span>
                </li>
                <li className="flex items-center gap-2">
                  <PlusSquare className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>
                    2. Cuộn xuống và chọn <strong>Thêm vào MH chính (Add to Home Screen)</strong>.
                  </span>
                </li>
              </ol>
            </div>
          ) : (
            <div className="space-y-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-4">
              <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white">
                <Smartphone className="h-4 w-4 text-emerald-500" />
                <span>Cài đặt trên Chrome / Edge / Android</span>
              </div>
              <ul className="space-y-2 text-xs leading-relaxed">
                <li className="flex items-start gap-2">
                  <Check className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>
                    Trên máy tính: Nhấn vào biểu tượng <strong>Cài đặt ứng dụng</strong> ở góc phải thanh địa chỉ trình duyệt (hoặc Menu &rarr; Lưu và chia sẻ &rarr; Cài đặt trang này thành ứng dụng).
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>
                    Trên Android: Mở bằng Chrome &rarr; Menu (⋮) &rarr; <strong>Cài đặt ứng dụng / Thêm vào màn hình chính</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>
                    Nếu đang xem trong khung nhúng, hãy mở liên kết ứng dụng ở tab trình duyệt riêng để trình duyệt kích hoạt nút cài đặt trực tiếp.
                  </span>
                </li>
              </ul>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 transition-colors"
            >
              Đã hiểu
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
};
