import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, Eye, MapPin, Package, Printer, QrCode } from 'lucide-react';
import { DeviceItem, PartItem } from '../../types/erp';
import { useErpStore } from '../../store/useErpStore';
import { formatVnd } from '../../utils/format';
import {
  buildInventoryQrUrl,
  deviceToInventorySnapshot,
  partToInventorySnapshot,
  QrInventorySnapshot,
} from '../../utils/qrPayload';
import { Modal } from './Modal';

interface InventoryQrModalProps {
  open: boolean;
  onClose: () => void;
  device?: DeviceItem | null;
  part?: PartItem | null;
  onPreviewInventoryQr?: (snapshot: QrInventorySnapshot) => void;
}

export const InventoryQrModal: React.FC<InventoryQrModalProps> = ({
  open,
  onClose,
  device,
  part,
  onPreviewInventoryQr,
}) => {
  const { state, notify } = useErpStore();
  const [pngUrl, setPngUrl] = useState('');
  const [copied, setCopied] = useState(false);

  const snapshot = useMemo(() => {
    if (device) return deviceToInventorySnapshot(device, state.settings);
    if (part) return partToInventorySnapshot(part, state.settings);
    return null;
  }, [device, part, state.settings]);

  const qrUrl = useMemo(() => {
    if (device) return buildInventoryQrUrl(device, 'device', state.settings);
    if (part) return buildInventoryQrUrl(part, 'part', state.settings);
    return '';
  }, [device, part, state.settings]);

  useEffect(() => {
    if (!open || !qrUrl) {
      setPngUrl('');
      return;
    }
    let active = true;
    QRCode.toDataURL(qrUrl, {
      width: 380,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setPngUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, qrUrl]);

  useEffect(() => {
    const cleanup = () => document.body.classList.remove('printing-voucher');
    window.addEventListener('afterprint', cleanup);
    return () => {
      cleanup();
      window.removeEventListener('afterprint', cleanup);
    };
  }, []);

  if (!open || !snapshot) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(qrUrl);
      setCopied(true);
      notify('Đã sao chép liên kết kiểm kho QR');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      notify('Không thể sao chép tự động, vui lòng copy thủ công', 'info');
    }
  };

  const handleDownload = () => {
    if (!pngUrl) return;
    const a = document.createElement('a');
    a.href = pngUrl;
    a.download = `QR-KHO-${snapshot.code}.png`;
    a.click();
    notify(`Đã tải mã QR kiểm kho ${snapshot.code}`);
  };

  const handlePrint = () => {
    document.body.classList.add('printing-voucher');
    window.setTimeout(() => {
      window.print();
      window.setTimeout(() => {
        document.body.classList.remove('printing-voucher');
      }, 600);
    }, 60);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Mã QR Kiểm kho — ${snapshot.code}`}
      subtitle="Nhân viên dùng điện thoại quét mã QR trên hộp/kệ để xem tồn kho, vị trí kệ và giá bán tức thì"
      maxWidth="lg"
    >
      <div className="space-y-4 text-xs">
        <div className="voucher-print-area rounded-xl border border-slate-300 bg-white p-5 text-slate-900">
          <div className="flex flex-col sm:flex-row items-center gap-5">
            <div className="shrink-0 flex flex-col items-center">
              {pngUrl ? (
                <img
                  src={pngUrl}
                  alt={`QR Kho ${snapshot.code}`}
                  className="h-44 w-44 rounded-lg border border-slate-200 p-1 bg-white"
                />
              ) : (
                <div className="h-44 w-44 rounded-lg border border-slate-200 flex items-center justify-center">
                  <QrCode className="h-8 w-8 animate-pulse text-slate-400" />
                </div>
              )}
              <span className="mt-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                Quét ĐT kiểm hàng trong kho
              </span>
            </div>

            <div className="flex-1 min-w-0 space-y-2 w-full">
              <div className="flex items-start justify-between gap-2 border-b border-slate-200 pb-2">
                <div className="flex items-start gap-2">
                  <img src="/icon.svg" alt="Logo 2KCom ERP" className="h-6 w-6 shrink-0" />
                  <div>
                    <div className="text-[11px] font-semibold text-slate-500">
                      {snapshot.store} · Tem kiểm kho nội bộ
                    </div>
                    <div className="text-sm font-bold text-slate-900 mt-0.5">{snapshot.name}</div>
                  </div>
                </div>
                <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                  {snapshot.code}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                <div>
                  <span className="text-slate-500">Phân loại:</span>{' '}
                  <strong>{snapshot.category}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Tồn kho:</span>{' '}
                  <strong className="font-mono text-emerald-700">
                    {snapshot.qty} {snapshot.unit} ({snapshot.statusLabel})
                  </strong>
                </div>
                <div className="inline-flex items-center gap-1">
                  <MapPin className="h-3 w-3 text-amber-600" />
                  <span className="text-slate-500">Vị trí:</span>{' '}
                  <strong>{snapshot.location}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Giá bán lẻ:</span>{' '}
                  <strong className="font-mono text-rose-700">
                    {formatVnd(snapshot.retailPrice)}
                  </strong>
                </div>
                <div className="sm:col-span-2 inline-flex items-start gap-1">
                  <Package className="h-3.5 w-3.5 text-slate-400 shrink-0 mt-0.5" />
                  <span className="text-slate-700">{snapshot.specs}</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] p-3 space-y-1.5 no-print">
          <div className="text-[11px] text-slate-400">
            Liên kết tra cứu kho cho điện thoại nhân viên:
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              readOnly
              value={qrUrl}
              onFocus={(e) => e.target.select()}
              className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-mono text-[11px]"
            />
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 font-semibold hover:border-amber-500"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  <span className="text-emerald-400">Đã chép</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Chép link</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 no-print">
          {onPreviewInventoryQr ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onPreviewInventoryQr(snapshot);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3.5 py-2 font-semibold text-sky-300 hover:bg-sky-500/20"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>Xem giao diện quét trên ĐT</span>
            </button>
          ) : (
            <div />
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 font-medium hover:border-amber-500"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Tải PNG</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 font-semibold text-slate-950 hover:bg-amber-400"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>In tem QR dán kệ/máy</span>
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
};
