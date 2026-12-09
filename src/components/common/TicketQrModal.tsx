import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { QrCode, Copy, Download, Printer, Eye, Check } from 'lucide-react';
import { RepairTicket } from '../../types/erp';
import { useErpStore } from '../../store/useErpStore';
import { buildTicketQrUrl } from '../../utils/qrPayload';
import { formatDate, formatVnd } from '../../utils/format';
import { Modal } from './Modal';

interface TicketQrImageProps {
  ticket: RepairTicket;
  size?: number;
  className?: string;
}

export const TicketQrImage: React.FC<TicketQrImageProps> = ({
  ticket,
  size = 180,
  className = '',
}) => {
  const { state } = useErpStore();
  const [dataUrl, setDataUrl] = useState<string>('');

  const qrUrl = useMemo(
    () => buildTicketQrUrl(ticket, state.settings),
    [ticket, state.settings]
  );

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(qrUrl, {
      width: size,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        // ignore
      });
    return () => {
      active = false;
    };
  }, [qrUrl, size]);

  if (!dataUrl) {
    return (
      <div
        style={{ width: size, height: size }}
        className={`flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-400 ${className}`}
      >
        <QrCode className="h-6 w-6 animate-pulse" />
      </div>
    );
  }

  return (
    <img
      src={dataUrl}
      alt={`Mã QR tra cứu phiếu ${ticket.code}`}
      width={size}
      height={size}
      className={`rounded-lg bg-white p-1 border border-slate-200 ${className}`}
    />
  );
};

interface TicketQrModalProps {
  ticket: RepairTicket | null;
  onClose: () => void;
  onPreviewCustomerPage: (ticket: RepairTicket) => void;
}

export const TicketQrModal: React.FC<TicketQrModalProps> = ({
  ticket,
  onClose,
  onPreviewCustomerPage,
}) => {
  const { state, notify } = useErpStore();
  const [copied, setCopied] = useState(false);
  const [pngUrl, setPngUrl] = useState('');

  const qrUrl = useMemo(
    () => (ticket ? buildTicketQrUrl(ticket, state.settings) : ''),
    [ticket, state.settings]
  );

  useEffect(() => {
    if (!qrUrl) {
      setPngUrl('');
      return;
    }
    let active = true;
    QRCode.toDataURL(qrUrl, {
      width: 420,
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
  }, [qrUrl]);

  useEffect(() => {
    const cleanup = () => document.body.classList.remove('printing-voucher');
    window.addEventListener('afterprint', cleanup);
    return () => {
      cleanup();
      window.removeEventListener('afterprint', cleanup);
    };
  }, []);

  const handleCopyLink = async () => {
    if (!qrUrl) return;
    try {
      await navigator.clipboard.writeText(qrUrl);
      setCopied(true);
      notify('Đã sao chép liên kết tra cứu QR cho khách hàng');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      notify('Không thể sao chép tự động, hãy chọn và copy thủ công', 'info');
    }
  };

  const handleDownloadPng = () => {
    if (!pngUrl || !ticket) return;
    const a = document.createElement('a');
    a.href = pngUrl;
    a.download = `QR-${ticket.code}-${ticket.customerName.replace(/\s+/g, '-')}.png`;
    a.click();
    notify(`Đã tải ảnh mã QR cho phiếu ${ticket.code}`);
  };

  const handlePrint = () => {
    document.body.classList.add('printing-voucher');
    window.setTimeout(() => {
      window.print();
      window.setTimeout(() => document.body.classList.remove('printing-voucher'), 600);
    }, 60);
  };

  return (
    <Modal
      open={!!ticket}
      onClose={onClose}
      title={ticket ? `Mã QR & Tem dán máy — ${ticket.code}` : ''}
      subtitle="Khách hàng quét mã QR để xem đầy đủ tình trạng máy, tiến độ sửa chữa và thông tin bảo hành"
      maxWidth="lg"
    >
      {ticket && (
        <div className="space-y-4 text-xs">
          {/* Printable Sticker Card */}
          <div className="voucher-print-area rounded-xl border border-slate-300 bg-white p-5 text-slate-900">
            <div className="flex flex-col sm:flex-row items-center gap-5">
              <div className="shrink-0 flex flex-col items-center">
                <TicketQrImage ticket={ticket} size={184} />
                <span className="mt-1.5 text-[10px] font-semibold text-slate-500 uppercase tracking-wide">
                  Quét để kiểm tra tình trạng máy
                </span>
              </div>

              <div className="flex-1 min-w-0 space-y-2 text-left w-full">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
                  <div>
                    <div className="text-[11px] font-semibold text-slate-500">
                      <img src="/icon.svg" alt="Logo 2KCom ERP" className="mr-1 inline-block h-5 w-5 align-middle" />
                      {state.settings.storeName} · {state.settings.phone}
                    </div>
                    <div className="font-mono text-base font-bold text-slate-900">
                      {ticket.code}
                    </div>
                  </div>
                  <span
                    className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                      ticket.isWarrantyClaim
                        ? 'bg-rose-100 text-rose-700'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {ticket.isWarrantyClaim ? 'PHIẾU BẢO HÀNH LỖI LẠI' : 'PHIẾU SỬA CHỮA'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
                  <div>
                    <span className="text-slate-500">Khách hàng:</span>{' '}
                    <strong>{ticket.customerName}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">SĐT:</span>{' '}
                    <strong className="font-mono">{ticket.customerPhone}</strong>
                  </div>
                  <div className="sm:col-span-2">
                    <span className="text-slate-500">Thiết bị:</span>{' '}
                    <strong>{ticket.deviceName}</strong>{' '}
                    <span className="font-mono text-slate-500">({ticket.imeiOrSn})</span>
                  </div>
                  <div className="sm:col-span-2">
                    <span className="text-slate-500">Tình trạng nhận:</span>{' '}
                    <span className="text-rose-700 font-medium">{ticket.issue}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">Trạng thái:</span>{' '}
                    <strong className="text-emerald-700">
                      {ticket.outcome === 'completed'
                        ? 'Đã sửa xong / Bảo hành'
                        : ticket.outcome === 'returned_unrepaired'
                        ? 'Trả máy không sửa'
                        : ticket.isWarrantyClaim
                        ? `Bước BH ${ticket.warrantyStep || 1}/4`
                        : `Bước ${ticket.step}/6`}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Bảo hành:</span>{' '}
                    <strong>
                      {ticket.warrantyUntil
                        ? `Đến ${formatDate(ticket.warrantyUntil)}`
                        : `${ticket.warrantyMonths} tháng`}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Chi phí báo giá:</span>{' '}
                    <strong className="font-mono">{formatVnd(ticket.quotedPrice)}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">KTV phụ trách:</span>{' '}
                    <strong>{ticket.technician}</strong>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Share Link Input */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] p-3 space-y-1.5 no-print">
            <div className="text-[11px] font-medium text-slate-400">
              Liên kết gắn trong mã QR (gửi Zalo/SMS hoặc in dán lên máy):
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                readOnly
                value={qrUrl}
                onFocus={(e) => e.target.select()}
                className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 font-mono text-[11px] text-slate-500 dark:text-slate-300"
              />
              <button
                type="button"
                onClick={handleCopyLink}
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

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 no-print">
            <button
              type="button"
              onClick={() => {
                onClose();
                onPreviewCustomerPage(ticket);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3.5 py-2 font-semibold text-sky-300 hover:bg-sky-500/20"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>Xem màn hình khách khi quét QR</span>
            </button>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleDownloadPng}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 font-medium hover:border-amber-500"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Tải ảnh QR (.PNG)</span>
              </button>
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 font-semibold text-slate-950 hover:bg-amber-400"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>In tem QR dán máy</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
};
