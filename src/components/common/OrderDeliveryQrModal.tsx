import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Download, Eye, Printer, QrCode, Truck } from 'lucide-react';
import { SalesOrder } from '../../types/erp';
import { useErpStore } from '../../store/useErpStore';
import { addMonthsIso, formatDate, formatVnd } from '../../utils/format';
import {
  buildOrderDeliveryQrUrl,
  orderToQrSnapshot,
  QrOrderDeliverySnapshot,
} from '../../utils/qrPayload';
import { Modal } from './Modal';

interface OrderDeliveryQrModalProps {
  order: SalesOrder | null;
  onClose: () => void;
  onPreviewOrderQr?: (snapshot: QrOrderDeliverySnapshot) => void;
}

export const OrderDeliveryQrModal: React.FC<OrderDeliveryQrModalProps> = ({
  order,
  onClose,
  onPreviewOrderQr,
}) => {
  const { state, notify } = useErpStore();
  const [pngUrl, setPngUrl] = useState('');
  const [copied, setCopied] = useState(false);

  const qrUrl = useMemo(
    () => (order ? buildOrderDeliveryQrUrl(order, state.settings) : ''),
    [order, state.settings]
  );

  useEffect(() => {
    if (!order || !qrUrl) {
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
  }, [order, qrUrl]);

  useEffect(() => {
    const cleanup = () => document.body.classList.remove('printing-voucher');
    window.addEventListener('afterprint', cleanup);
    return () => {
      cleanup();
      window.removeEventListener('afterprint', cleanup);
    };
  }, []);

  if (!order) return null;

  const wMonths = order.warrantyMonths ?? (order.orderType === 'device' ? 6 : 3);
  const wUntil = wMonths > 0 ? addMonthsIso(order.createdAt, wMonths) : undefined;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(qrUrl);
      setCopied(true);
      notify('Đã sao chép link QR tra cứu đơn & bảo hành');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      notify('Không thể sao chép tự động', 'info');
    }
  };

  const handleDownload = () => {
    if (!pngUrl) return;
    const a = document.createElement('a');
    a.href = pngUrl;
    a.download = `QR-DON-${order.code}.png`;
    a.click();
    notify(`Đã tải mã QR đơn ${order.code}`);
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
      open={!!order}
      onClose={onClose}
      title={`Mã QR Đơn hàng, Bảo hành & Giao tận nơi — ${order.code}`}
      subtitle="Khách hàng quét mã QR để theo dõi trạng thái giao hàng, bảo hành sản phẩm và chi tiết đơn"
      maxWidth="lg"
    >
      <div className="space-y-4 text-xs">
        <div className="voucher-print-area rounded-xl border border-slate-300 bg-white p-5 text-slate-900">
          <div className="flex flex-col sm:flex-row items-center gap-5">
            <div className="shrink-0 flex flex-col items-center">
              {pngUrl ? (
                <img
                  src={pngUrl}
                  alt={`QR Đơn ${order.code}`}
                  className="h-44 w-44 rounded-lg border border-slate-200 p-1 bg-white"
                />
              ) : (
                <div className="h-44 w-44 rounded-lg border border-slate-200 flex items-center justify-center">
                  <QrCode className="h-8 w-8 animate-pulse text-slate-400" />
                </div>
              )}
              <span className="mt-1.5 text-[10px] font-bold uppercase text-slate-500">
                Quét theo dõi bảo hành &amp; giao hàng
              </span>
            </div>

            <div className="flex-1 min-w-0 space-y-2 w-full">
              <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                <div>
                  <div className="flex items-center gap-2">
                    <img src="/icon.svg" alt="Logo 2KCom ERP" className="h-6 w-6" />
                    <div className="text-[11px] font-semibold text-slate-500">
                      {state.settings.storeName} · {state.settings.phone}
                    </div>
                  </div>
                  <div className="font-mono text-base font-bold text-slate-900">
                    {order.code}
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 rounded bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-800">
                  <Truck className="h-3 w-3" />
                  {order.deliveryType === 'delivery' ? 'GIAO TẬN NƠI' : 'BẢO HÀNH ĐƠN'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                <div>
                  <span className="text-slate-500">Khách hàng:</span>{' '}
                  <strong>{order.customerName}</strong>
                </div>
                <div>
                  <span className="text-slate-500">SĐT:</span>{' '}
                  <strong className="font-mono">{order.customerPhone}</strong>
                </div>
                <div className="sm:col-span-2">
                  <span className="text-slate-500">Sản phẩm:</span>{' '}
                  <strong>{order.items.map((i) => `${i.name} (x${i.qty})`).join(', ')}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Tổng đơn:</span>{' '}
                  <strong className="font-mono">{formatVnd(order.total)}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Bảo hành:</span>{' '}
                  <strong className="text-emerald-700">
                    {wUntil ? `Đến ${formatDate(wUntil)} (${wMonths}T)` : 'Theo phiếu'}
                  </strong>
                </div>
                {order.deliveryType === 'delivery' && (
                  <div className="sm:col-span-2">
                    <span className="text-slate-500">Giao tới:</span>{' '}
                    <strong>{order.deliveryAddress || 'Theo địa chỉ khách'}</strong>{' '}
                    <span className="text-sky-700 font-semibold">
                      (
                      {order.deliveryStatus === 'delivered'
                        ? 'Đã giao'
                        : order.deliveryStatus === 'shipping'
                        ? 'Đang giao'
                        : 'Đang chuẩn bị'}
                      )
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] p-3 space-y-1.5 no-print">
          <div className="text-[11px] text-slate-400">
            Liên kết tra cứu bảo hành &amp; giao hàng cho khách:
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
          {onPreviewOrderQr ? (
            <button
              type="button"
              onClick={() => {
                const snap = orderToQrSnapshot(order, state.settings);
                onClose();
                onPreviewOrderQr(snap);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3.5 py-2 font-semibold text-sky-300 hover:bg-sky-500/20"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>Xem màn hình khách khi quét QR</span>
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
              <span>Tải ảnh QR (.PNG)</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 font-semibold text-slate-950 hover:bg-amber-400"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>In tem QR giao hàng</span>
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
};
