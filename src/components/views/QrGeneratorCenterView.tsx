import React, { useMemo, useState } from 'react';
import {
  FileSpreadsheet,
  Package,
  Printer,
  QrCode,
  Search,
  ShieldCheck,
  Truck,
  Wrench,
} from 'lucide-react';
import { DeliveryStatus, DeviceItem, PartItem, RepairTicket, SalesOrder } from '../../types/erp';
import { useErpStore } from '../../store/useErpStore';
import { addMonthsIso, formatDate, formatDateTime, formatVnd } from '../../utils/format';
import { QrInventorySnapshot, QrOrderDeliverySnapshot } from '../../utils/qrPayload';
import { TicketQrModal } from '../common/TicketQrModal';
import { OrderDeliveryQrModal } from '../common/OrderDeliveryQrModal';
import { InventoryQrModal } from '../common/InventoryQrModal';
import { VoucherKind, VoucherPrintModal } from '../common/VoucherPrintModal';

interface QrGeneratorCenterViewProps {
  onPreviewCustomerQr: (ticket: RepairTicket) => void;
  onPreviewOrderQr: (snapshot: QrOrderDeliverySnapshot) => void;
  onPreviewInventoryQr: (snapshot: QrInventorySnapshot) => void;
}

type QrCenterTab = 'repair' | 'warranty' | 'delivery' | 'inventory';

export const QrGeneratorCenterView: React.FC<QrGeneratorCenterViewProps> = ({
  onPreviewCustomerQr,
  onPreviewOrderQr,
  onPreviewInventoryQr,
}) => {
  const { state, updateOrderDelivery } = useErpStore();
  const [tab, setTab] = useState<QrCenterTab>('repair');
  const [query, setQuery] = useState('');

  const [qrTicket, setQrTicket] = useState<RepairTicket | null>(null);
  const [qrOrder, setQrOrder] = useState<SalesOrder | null>(null);
  const [qrDevice, setQrDevice] = useState<DeviceItem | null>(null);
  const [qrPart, setQrPart] = useState<PartItem | null>(null);
  const [voucherModal, setVoucherModal] = useState<{
    kind: VoucherKind;
    ticket?: RepairTicket;
    order?: SalesOrder;
  } | null>(null);

  const q = query.trim().toLowerCase();

  const repairTickets = useMemo(
    () =>
      state.repairs.filter(
        (r) =>
          !q ||
          `${r.code} ${r.customerName} ${r.customerPhone} ${r.deviceName} ${r.imeiOrSn}`
            .toLowerCase()
            .includes(q)
      ),
    [state.repairs, q]
  );

  const warrantyItems = useMemo(() => {
    const warrantyRepairs = state.repairs.filter(
      (r) =>
        (r.isWarrantyClaim || r.outcome === 'completed' || r.warrantyMonths > 0) &&
        (!q ||
          `${r.code} ${r.customerName} ${r.customerPhone} ${r.deviceName} ${r.imeiOrSn}`
            .toLowerCase()
            .includes(q))
    );
    const warrantyOrders = state.orders.filter(
      (o) =>
        (o.warrantyMonths ?? (o.orderType === 'device' ? 6 : 3)) > 0 &&
        (!q ||
          `${o.code} ${o.customerName} ${o.customerPhone} ${o.items
            .map((i) => `${i.name} ${i.skuOrImei}`)
            .join(' ')}`
            .toLowerCase()
            .includes(q))
    );
    return { warrantyRepairs, warrantyOrders };
  }, [state.repairs, state.orders, q]);

  const deliveryOrders = useMemo(
    () =>
      state.orders.filter(
        (o) =>
          (!q ||
            `${o.code} ${o.customerName} ${o.customerPhone} ${o.deliveryAddress || ''} ${o.items
              .map((i) => i.name)
              .join(' ')}`
              .toLowerCase()
              .includes(q))
      ),
    [state.orders, q]
  );

  const inventoryItems = useMemo(() => {
    const devices = state.devices.filter(
      (d) =>
        !q ||
        `${d.brand} ${d.model} ${d.imeiOrSerial} ${d.specs}`.toLowerCase().includes(q)
    );
    const parts = state.parts.filter(
      (p) =>
        !q ||
        `${p.sku} ${p.name} ${p.category} ${p.location}`.toLowerCase().includes(q)
    );
    return { devices, parts };
  }, [state.devices, state.parts, q]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <QrCode className="h-5 w-5 text-amber-400" />
            <span>Trình tạo mã QR Tra cứu &amp; Kiểm kho</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Tạo mã QR cho khách hàng tra cứu tiến độ sửa chữa, bảo hành điện tử, giao hàng tận nơi
            và mã QR kiểm tra hàng trong kho bằng điện thoại.
          </p>
        </div>

        <div className="relative w-full sm:w-80">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm mã phiếu, tên khách, SĐT, Serial, SKU..."
            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111927] pl-9 pr-3 py-2 text-xs focus:border-amber-500 focus:outline-none"
          />
        </div>
      </div>

      {/* Category Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'repair' as const, label: 'Tra cứu Sửa chữa', icon: Wrench, count: state.repairs.length },
          {
            id: 'warranty' as const,
            label: 'Tra cứu Bảo hành',
            icon: ShieldCheck,
            count: warrantyItems.warrantyRepairs.length + warrantyItems.warrantyOrders.length,
          },
          {
            id: 'delivery' as const,
            label: 'Hàng hoá Giao tận nơi',
            icon: Truck,
            count: state.orders.length,
          },
          {
            id: 'inventory' as const,
            label: 'QR Kiểm kho (NV quét ĐT)',
            icon: Package,
            count: state.devices.length + state.parts.length,
          },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition whitespace-nowrap ${
                active
                  ? 'border-amber-500 bg-amber-500 text-slate-950'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] text-slate-600 dark:text-slate-300 hover:border-amber-500/60'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{item.label}</span>
              <span
                className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                  active ? 'bg-slate-950/20 text-slate-950' : 'bg-slate-800 text-slate-300'
                }`}
              >
                {item.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Tab 1: Repair QR */}
      {tab === 'repair' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-[#0e1523] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-3.5 py-2.5 text-left">Mã phiếu</th>
                  <th className="px-3.5 py-2.5 text-left">Khách hàng</th>
                  <th className="px-3.5 py-2.5 text-left">Thiết bị &amp; Lỗi</th>
                  <th className="px-3.5 py-2.5 text-left">Trạng thái</th>
                  <th className="px-3.5 py-2.5 text-right">Thao tác QR &amp; Phiếu</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {repairTickets.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                    <td className="px-3.5 py-2.5 font-mono font-bold text-amber-400">
                      {t.code}
                    </td>
                    <td className="px-3.5 py-2.5">
                      <div className="font-semibold">{t.customerName}</div>
                      <div className="text-[11px] font-mono text-slate-400">
                        {t.customerPhone}
                      </div>
                    </td>
                    <td className="px-3.5 py-2.5">
                      <div className="font-medium">{t.deviceName}</div>
                      <div className="text-[11px] text-rose-400">{t.issue}</div>
                    </td>
                    <td className="px-3.5 py-2.5">
                      <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] font-medium">
                        {t.outcome === 'completed'
                          ? 'Đã xong / Bảo hành'
                          : t.waitingForParts
                          ? 'Chờ linh kiện'
                          : `Bước ${t.step}/6`}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setQrTicket(t)}
                          className="inline-flex items-center gap-1 rounded-md bg-amber-500 px-2.5 py-1.5 text-[11px] font-semibold text-slate-950 hover:bg-amber-400 whitespace-nowrap"
                        >
                          <QrCode className="h-3.5 w-3.5" />
                          <span>Tạo QR</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setVoucherModal({ kind: 'repair-intake', ticket: t })}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2.5 py-1.5 text-[11px] font-medium hover:border-amber-500 whitespace-nowrap"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          <span>In / Excel</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 2: Warranty QR */}
      {tab === 'warranty' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-3">
            <div className="text-sm font-bold flex items-center gap-2 text-emerald-400">
              <Wrench className="h-4 w-4" />
              <span>Bảo hành Phiếu sửa chữa ({warrantyItems.warrantyRepairs.length})</span>
            </div>
            <div className="space-y-2 max-h-[460px] overflow-y-auto">
              {warrantyItems.warrantyRepairs.map((t) => {
                const until =
                  t.warrantyUntil ||
                  addMonthsIso(t.updatedAt || t.createdAt, t.warrantyMonths || 1);
                return (
                  <div
                    key={t.id}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="font-mono font-bold text-amber-400">
                        {t.code} · {t.deviceName}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {t.customerName} ({t.customerPhone}) · BH {t.warrantyMonths}T (đến{' '}
                        {formatDate(until)})
                      </div>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setQrTicket(t)}
                        className="inline-flex items-center gap-1 rounded-md bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950"
                      >
                        <QrCode className="h-3 w-3" />
                        <span>QR BH</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setVoucherModal({ kind: 'warranty', ticket: t })}
                        className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 px-2.5 py-1 text-[11px] font-medium text-emerald-400"
                      >
                        <FileSpreadsheet className="h-3 w-3" />
                        <span>Phiếu BH</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-3">
            <div className="text-sm font-bold flex items-center gap-2 text-sky-400">
              <ShieldCheck className="h-4 w-4" />
              <span>Bảo hành Đơn bán máy &amp; Linh kiện ({warrantyItems.warrantyOrders.length})</span>
            </div>
            <div className="space-y-2 max-h-[460px] overflow-y-auto">
              {warrantyItems.warrantyOrders.map((o) => {
                const wMonths = o.warrantyMonths ?? (o.orderType === 'device' ? 6 : 3);
                const until = addMonthsIso(o.createdAt, wMonths);
                return (
                  <div
                    key={o.id}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="font-mono font-bold text-sky-400">
                        {o.code} · {o.items[0]?.name || 'Đơn hàng'}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {o.customerName} ({o.customerPhone}) · BH {wMonths}T (đến{' '}
                        {formatDate(until)})
                      </div>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setQrOrder(o)}
                        className="inline-flex items-center gap-1 rounded-md bg-sky-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950"
                      >
                        <QrCode className="h-3 w-3" />
                        <span>QR BH</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setVoucherModal({ kind: 'warranty', order: o })}
                        className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 px-2.5 py-1 text-[11px] font-medium text-emerald-400"
                      >
                        <FileSpreadsheet className="h-3 w-3" />
                        <span>Phiếu BH</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Onsite Delivery Tracking QR */}
      {tab === 'delivery' && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-[#0e1523] text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-3.5 py-2.5 text-left">Mã đơn</th>
                  <th className="px-3.5 py-2.5 text-left">Khách &amp; Địa chỉ giao</th>
                  <th className="px-3.5 py-2.5 text-left">Hàng hoá</th>
                  <th className="px-3.5 py-2.5 text-left">Trạng thái giao tận nơi</th>
                  <th className="px-3.5 py-2.5 text-right">QR &amp; Phiếu</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {deliveryOrders.map((o) => (
                  <tr key={o.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                    <td className="px-3.5 py-2.5">
                      <div className="font-mono font-bold text-amber-400">{o.code}</div>
                      <div className="text-[10px] text-slate-400">{formatDateTime(o.createdAt)}</div>
                    </td>
                    <td className="px-3.5 py-2.5">
                      <div className="font-semibold">
                        {o.customerName} · <span className="font-mono">{o.customerPhone}</span>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {o.deliveryAddress || 'Nhận tại cửa hàng'}
                      </div>
                    </td>
                    <td className="px-3.5 py-2.5">
                      <div className="font-medium truncate max-w-[260px]">
                        {o.items.map((i) => `${i.name} (x${i.qty})`).join(', ')}
                      </div>
                      <div className="text-[11px] font-mono text-emerald-400">
                        {formatVnd(o.total)}
                      </div>
                    </td>
                    <td className="px-3.5 py-2.5">
                      <select
                        value={o.deliveryStatus || (o.deliveryType === 'delivery' ? 'preparing' : 'delivered')}
                        onChange={(e) =>
                          updateOrderDelivery(o.id, {
                            deliveryType: 'delivery',
                            deliveryStatus: e.target.value as DeliveryStatus,
                          })
                        }
                        className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px]"
                      >
                        <option value="preparing">Đang chuẩn bị hàng</option>
                        <option value="shipping">Đang giao tận nơi</option>
                        <option value="delivered">Đã giao thành công</option>
                      </select>
                    </td>
                    <td className="px-3.5 py-2.5 text-right">
                      <div className="inline-flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => setQrOrder(o)}
                          className="inline-flex items-center gap-1 rounded-md bg-amber-500 px-2.5 py-1.5 text-[11px] font-semibold text-slate-950 whitespace-nowrap"
                        >
                          <QrCode className="h-3.5 w-3.5" />
                          <span>Tạo QR Giao hàng</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setVoucherModal({ kind: 'sales', order: o })}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-700 px-2.5 py-1.5 text-[11px] font-medium hover:border-amber-500 whitespace-nowrap"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          <span>In / Excel</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 4: Staff Phone Inventory QR */}
      {tab === 'inventory' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-3">
            <div className="text-sm font-bold text-amber-400">
              Kho Máy (Laptop / PC / Máy in / Camera) ({inventoryItems.devices.length})
            </div>
            <div className="space-y-2 max-h-[480px] overflow-y-auto">
              {inventoryItems.devices.map((d) => (
                <div
                  key={d.id}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold truncate">
                      {d.brand} {d.model}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">
                      SN: {d.imeiOrSerial} · {formatVnd(d.retailPrice)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setQrDevice(d)}
                    className="inline-flex items-center gap-1 rounded-md bg-amber-500 px-2.5 py-1.5 text-[11px] font-semibold text-slate-950 shrink-0"
                  >
                    <QrCode className="h-3.5 w-3.5" />
                    <span>Mã QR Kho</span>
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-3">
            <div className="text-sm font-bold text-sky-400">
              Kho Linh kiện &amp; Phụ kiện ({inventoryItems.parts.length})
            </div>
            <div className="space-y-2 max-h-[480px] overflow-y-auto">
              {inventoryItems.parts.map((p) => (
                <div
                  key={p.id}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{p.name}</div>
                    <div className="text-[11px] font-mono text-slate-400">
                      {p.sku} · Tồn: {p.qty} {p.unit} · Kệ: {p.location}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setQrPart(p)}
                    className="inline-flex items-center gap-1 rounded-md bg-sky-500 px-2.5 py-1.5 text-[11px] font-semibold text-slate-950 shrink-0"
                  >
                    <QrCode className="h-3.5 w-3.5" />
                    <span>Mã QR Kho</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      <TicketQrModal
        ticket={qrTicket}
        onClose={() => setQrTicket(null)}
        onPreviewCustomerPage={onPreviewCustomerQr}
      />

      <OrderDeliveryQrModal
        order={qrOrder}
        onClose={() => setQrOrder(null)}
        onPreviewOrderQr={onPreviewOrderQr}
      />

      <InventoryQrModal
        open={!!qrDevice || !!qrPart}
        device={qrDevice}
        part={qrPart}
        onClose={() => {
          setQrDevice(null);
          setQrPart(null);
        }}
        onPreviewInventoryQr={onPreviewInventoryQr}
      />

      <VoucherPrintModal
        open={!!voucherModal}
        onClose={() => setVoucherModal(null)}
        voucherKind={voucherModal?.kind || 'repair-intake'}
        ticket={voucherModal?.ticket}
        order={voucherModal?.order}
      />
    </div>
  );
};
