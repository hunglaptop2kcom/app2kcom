import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { FileSpreadsheet, Printer, ShieldCheck, Wrench, Receipt } from 'lucide-react';
import { RepairTicket, SalesOrder } from '../../types/erp';
import { useErpStore } from '../../store/useErpStore';
import { addMonthsIso, formatDate, formatDateTime, formatVnd } from '../../utils/format';
import { buildOrderDeliveryQrUrl, buildTicketQrUrl } from '../../utils/qrPayload';
import {
  exportRepairIntakeXlsx,
  exportSalesOrderXlsx,
  exportWarrantyXlsx,
} from '../../utils/voucherExport';
import { Modal } from './Modal';

export type VoucherKind = 'repair-intake' | 'warranty' | 'sales';

interface VoucherPrintModalProps {
  open: boolean;
  onClose: () => void;
  voucherKind: VoucherKind;
  ticket?: RepairTicket | null;
  order?: SalesOrder | null;
}

export const VoucherPrintModal: React.FC<VoucherPrintModalProps> = ({
  open,
  onClose,
  voucherKind,
  ticket,
  order,
}) => {
  const { state, notify } = useErpStore();
  const [qrDataUrl, setQrDataUrl] = useState('');

  const qrTargetUrl = useMemo(() => {
    if (ticket) return buildTicketQrUrl(ticket, state.settings);
    if (order) return buildOrderDeliveryQrUrl(order, state.settings);
    return '';
  }, [ticket, order, state.settings]);

  useEffect(() => {
    if (!open || !qrTargetUrl) {
      setQrDataUrl('');
      return;
    }
    let active = true;
    QRCode.toDataURL(qrTargetUrl, {
      width: 160,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, qrTargetUrl]);

  useEffect(() => {
    const cleanup = () => document.body.classList.remove('printing-voucher');
    window.addEventListener('afterprint', cleanup);
    return () => {
      cleanup();
      window.removeEventListener('afterprint', cleanup);
    };
  }, []);

  if (!open || (!ticket && !order)) return null;

  const titleMap: Record<VoucherKind, string> = {
    'repair-intake': 'Phiếu nhận sửa chữa',
    warranty: 'Phiếu bảo hành chính hãng',
    sales: 'Phiếu bán hàng & Giao nhận',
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

  const handleExportExcel = () => {
    if (voucherKind === 'repair-intake' && ticket) {
      exportRepairIntakeXlsx(ticket, state.settings);
      notify(`Đã xuất Excel Phiếu nhận ${ticket.code}`);
      return;
    }
    if (voucherKind === 'warranty') {
      if (ticket) {
        exportWarrantyXlsx({ kind: 'repair', ticket }, state.settings);
        notify(`Đã xuất Excel Phiếu bảo hành ${ticket.code}`);
        return;
      }
      if (order) {
        exportWarrantyXlsx({ kind: 'order', order }, state.settings);
        notify(`Đã xuất Excel Phiếu bảo hành ${order.code}`);
        return;
      }
    }
    if (voucherKind === 'sales' && order) {
      exportSalesOrderXlsx(order, state.settings);
      notify(`Đã xuất Excel Phiếu bán hàng ${order.code}`);
    }
  };

  const warrantyMonths = ticket
    ? ticket.warrantyMonths || 1
    : order?.warrantyMonths ?? (order?.orderType === 'device' ? 6 : 3);
  const warrantyUntil = ticket
    ? ticket.warrantyUntil || addMonthsIso(ticket.updatedAt || ticket.createdAt, warrantyMonths)
    : order
    ? addMonthsIso(order.createdAt, warrantyMonths)
    : undefined;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`${titleMap[voucherKind]} — ${ticket?.code || order?.code || ''}`}
      subtitle="Xem trước, xuất tệp Excel (.xlsx) hoặc in trực tiếp trên máy in hóa đơn / A4"
      maxWidth="xl"
    >
      <div className="space-y-4">
        {/* Printable Paper Area */}
        <div className="voucher-print-area rounded-xl border border-slate-300 bg-white p-6 text-slate-900 shadow-sm text-xs">
          {/* Header */}
          <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-slate-900 pb-4">
            <div className="flex items-start gap-2.5">
              <img src="/icon.svg" alt="Logo 2KCom ERP" className="h-8 w-8 shrink-0" />
              <div className="space-y-1">
                <div className="text-lg font-extrabold tracking-tight text-slate-900 uppercase">
                  {state.settings.storeName}
                </div>
                <div className="text-[11px] text-slate-600">
                  Địa chỉ: {state.settings.address}
                </div>
                <div className="text-[11px] text-slate-600">
                  Hotline hỗ trợ: <strong className="font-mono">{state.settings.phone}</strong>
                </div>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="text-right space-y-0.5">
                <div className="inline-flex items-center gap-1 rounded bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-white uppercase">
                  {voucherKind === 'repair-intake' ? (
                    <Wrench className="h-3.5 w-3.5" />
                  ) : voucherKind === 'warranty' ? (
                    <ShieldCheck className="h-3.5 w-3.5" />
                  ) : (
                    <Receipt className="h-3.5 w-3.5" />
                  )}
                  <span>{titleMap[voucherKind]}</span>
                </div>
                <div className="font-mono text-base font-extrabold text-slate-900 pt-1">
                  #{ticket?.code || order?.code}
                </div>
                <div className="text-[11px] text-slate-500">
                  Ngày lập: {formatDateTime((ticket || order)!.createdAt)}
                </div>
              </div>
              {qrDataUrl && (
                <div className="flex flex-col items-center shrink-0">
                  <img
                    src={qrDataUrl}
                    alt="QR tra cứu"
                    className="h-20 w-20 rounded border border-slate-300 p-0.5 bg-white"
                  />
                  <span className="text-[9px] text-slate-500 mt-0.5">Quét QR tra cứu</span>
                </div>
              )}
            </div>
          </div>

          {/* Repair Ticket Body */}
          {ticket && (
            <div className="space-y-4 pt-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 border border-slate-200">
                <div className="space-y-1">
                  <div>
                    <span className="text-slate-500">Khách hàng:</span>{' '}
                    <strong>{ticket.customerName}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Số điện thoại:</span>{' '}
                    <strong className="font-mono">{ticket.customerPhone}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Địa chỉ:</span>{' '}
                    <span>{ticket.customerAddress || 'Nhận trực tiếp tại cửa hàng'}</span>
                  </div>
                </div>
                <div className="space-y-1">
                  <div>
                    <span className="text-slate-500">Thiết bị:</span>{' '}
                    <strong>
                      {ticket.deviceName} ({ticket.color})
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500">IMEI / Serial:</span>{' '}
                    <strong className="font-mono">{ticket.imeiOrSn}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Kỹ thuật viên:</span>{' '}
                    <strong>{ticket.technician}</strong>
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 p-3 space-y-1.5">
                <div>
                  <span className="text-slate-500 font-semibold">
                    {voucherKind === 'warranty'
                      ? 'Hạng mục sửa chữa / Bảo hành:'
                      : 'Tình trạng lỗi tiếp nhận:'}
                  </span>{' '}
                  <strong className="text-rose-700">{ticket.issue}</strong>
                </div>
                {ticket.promisedDate && (
                  <div>
                    <span className="text-slate-500">Thời gian hẹn khách:</span>{' '}
                    <strong className="font-mono">{formatDateTime(ticket.promisedDate)}</strong>
                  </div>
                )}
                {ticket.notes && (
                  <div>
                    <span className="text-slate-500">Ghi chú:</span>{' '}
                    <span>{ticket.notes}</span>
                  </div>
                )}
              </div>

              {/* Parts table */}
              <div>
                <div className="font-bold text-slate-800 mb-1.5">
                  Linh kiện / Hạng mục đi kèm
                </div>
                <table className="w-full border-collapse border border-slate-300 text-[11px]">
                  <thead>
                    <tr className="bg-slate-100 text-slate-700">
                      <th className="border border-slate-300 px-2.5 py-1.5 text-left">STT</th>
                      <th className="border border-slate-300 px-2.5 py-1.5 text-left">
                        Tên linh kiện / Hạng mục
                      </th>
                      <th className="border border-slate-300 px-2.5 py-1.5 text-left">Mã SKU</th>
                      <th className="border border-slate-300 px-2.5 py-1.5 text-right">SL</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ticket.partsUsed.length === 0 ? (
                      <tr>
                        <td
                          colSpan={4}
                          className="border border-slate-300 px-2.5 py-2 text-center text-slate-500"
                        >
                          Dịch vụ sửa chữa / kiểm tra kỹ thuật theo phiếu {ticket.code}
                        </td>
                      </tr>
                    ) : (
                      ticket.partsUsed.map((p, i) => (
                        <tr key={`${p.partId}-${i}`}>
                          <td className="border border-slate-300 px-2.5 py-1.5">{i + 1}</td>
                          <td className="border border-slate-300 px-2.5 py-1.5 font-medium">
                            {p.name}
                          </td>
                          <td className="border border-slate-300 px-2.5 py-1.5 font-mono">
                            {p.sku}
                          </td>
                          <td className="border border-slate-300 px-2.5 py-1.5 text-right font-mono">
                            {p.qty}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Totals & Warranty */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 space-y-1">
                  <div className="font-bold text-emerald-900">Thông tin bảo hành</div>
                  <div>
                    Thời hạn: <strong>{warrantyMonths} tháng</strong>
                  </div>
                  {warrantyUntil && (
                    <div>
                      Hiệu lực dự kiến đến: <strong>{formatDate(warrantyUntil)}</strong>
                    </div>
                  )}
                  <div className="text-[10px] text-emerald-800 pt-0.5">
                    Quý khách giữ phiếu hoặc quét mã QR để tra cứu bảo hành điện tử.
                  </div>
                </div>

                <div className="rounded-lg border border-slate-300 p-3 space-y-1 text-right">
                  <div className="flex justify-between">
                    <span className="text-slate-600">Chi phí báo giá:</span>
                    <strong className="font-mono">{formatVnd(ticket.quotedPrice)}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Đã thanh toán / Cọc:</span>
                    <strong className="font-mono text-emerald-700">
                      {formatVnd(ticket.paidAmount)}
                    </strong>
                  </div>
                  <div className="flex justify-between border-t border-slate-200 pt-1 text-sm">
                    <span className="font-bold">Còn lại:</span>
                    <strong className="font-mono text-rose-700">
                      {formatVnd(Math.max(0, ticket.quotedPrice - ticket.paidAmount))}
                    </strong>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Sales / Warranty Order Body */}
          {!ticket && order && (
            <div className="space-y-4 pt-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 border border-slate-200">
                <div className="space-y-1">
                  <div>
                    <span className="text-slate-500">Khách hàng:</span>{' '}
                    <strong>{order.customerName}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Số điện thoại:</span>{' '}
                    <strong className="font-mono">{order.customerPhone}</strong>
                  </div>
                  {order.deliveryType === 'delivery' && (
                    <div>
                      <span className="text-slate-500">Giao tận nơi:</span>{' '}
                      <strong>{order.deliveryAddress || 'Theo địa chỉ khách'}</strong>
                    </div>
                  )}
                </div>
                <div className="space-y-1">
                  <div>
                    <span className="text-slate-500">Nhân viên lập:</span>{' '}
                    <strong>{order.staffName}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Thanh toán:</span>{' '}
                    <strong>{order.paymentMethod}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Bảo hành đến:</span>{' '}
                    <strong>
                      {warrantyMonths > 0 && warrantyUntil
                        ? `${formatDate(warrantyUntil)} (${warrantyMonths} tháng)`
                        : 'Không áp dụng'}
                    </strong>
                  </div>
                </div>
              </div>

              <table className="w-full border-collapse border border-slate-300 text-[11px]">
                <thead>
                  <tr className="bg-slate-100 text-slate-700">
                    <th className="border border-slate-300 px-2.5 py-1.5 text-left">STT</th>
                    <th className="border border-slate-300 px-2.5 py-1.5 text-left">
                      Sản phẩm / Thiết bị
                    </th>
                    <th className="border border-slate-300 px-2.5 py-1.5 text-left">
                      SKU / IMEI
                    </th>
                    <th className="border border-slate-300 px-2.5 py-1.5 text-right">SL</th>
                    <th className="border border-slate-300 px-2.5 py-1.5 text-right">Đơn giá</th>
                    <th className="border border-slate-300 px-2.5 py-1.5 text-right">
                      Thành tiền
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {order.items.map((item, idx) => (
                    <tr key={item.id}>
                      <td className="border border-slate-300 px-2.5 py-1.5">{idx + 1}</td>
                      <td className="border border-slate-300 px-2.5 py-1.5 font-medium">
                        {item.name}
                      </td>
                      <td className="border border-slate-300 px-2.5 py-1.5 font-mono">
                        {item.skuOrImei}
                      </td>
                      <td className="border border-slate-300 px-2.5 py-1.5 text-right font-mono">
                        {item.qty}
                      </td>
                      <td className="border border-slate-300 px-2.5 py-1.5 text-right font-mono">
                        {formatVnd(item.unitPrice)}
                      </td>
                      <td className="border border-slate-300 px-2.5 py-1.5 text-right font-mono font-semibold">
                        {formatVnd(item.qty * item.unitPrice)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 space-y-1">
                  <div className="font-bold text-emerald-900">Cam kết bảo hành</div>
                  <div className="text-[11px] text-emerald-900">
                    Sản phẩm được bảo hành điện tử theo IMEI/Serial trên phiếu trong{' '}
                    <strong>{warrantyMonths} tháng</strong>. Quét mã QR bên trên để xem trạng thái
                    giao hàng &amp; thời hạn bảo hành bất kỳ lúc nào.
                  </div>
                </div>
                <div className="rounded-lg border border-slate-300 p-3 space-y-1 text-right">
                  <div className="flex justify-between">
                    <span className="text-slate-600">Tạm tính:</span>
                    <span className="font-mono">{formatVnd(order.subtotal)}</span>
                  </div>
                  {order.discount > 0 && (
                    <div className="flex justify-between">
                      <span className="text-slate-600">Giảm giá:</span>
                      <span className="font-mono">-{formatVnd(order.discount)}</span>
                    </div>
                  )}
                  <div className="flex justify-between border-t border-slate-200 pt-1 text-sm font-bold">
                    <span>Tổng thanh toán:</span>
                    <span className="font-mono">{formatVnd(order.total)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">Đã trả:</span>
                    <span className="font-mono text-emerald-700 font-semibold">
                      {formatVnd(order.paidAmount)}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Signatures */}
          <div className="grid grid-cols-2 gap-6 pt-6 mt-4 border-t border-dashed border-slate-300 text-center text-[11px]">
            <div>
              <div className="font-bold uppercase text-slate-700">Khách hàng</div>
              <div className="text-slate-400 italic mt-0.5">(Ký, ghi rõ họ tên)</div>
              <div className="h-10" />
            </div>
            <div>
              <div className="font-bold uppercase text-slate-700">Đại diện cửa hàng</div>
              <div className="text-slate-400 italic mt-0.5">(Ký xác nhận)</div>
              <div className="h-10" />
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-1 no-print">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium hover:border-slate-500"
          >
            Đóng
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-2 text-xs font-semibold text-emerald-400 hover:bg-emerald-500/20"
          >
            <FileSpreadsheet className="h-4 w-4" />
            <span>Xuất file Excel (.xlsx)</span>
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400"
          >
            <Printer className="h-4 w-4" />
            <span>In trực tiếp</span>
          </button>
        </div>
      </div>
    </Modal>
  );
};
