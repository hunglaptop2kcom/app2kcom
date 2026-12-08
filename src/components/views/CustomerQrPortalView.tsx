import React from 'react';
import {
  CheckCircle2,
  ShieldCheck,
  Wrench,
  PhoneCall,
  MapPin,
  ArrowLeft,
  RotateCcw,
  ClipboardCheck,
  Laptop,
  AlertTriangle,
  Truck,
  Package,
  ExternalLink,
  Barcode,
} from 'lucide-react';
import {
  QrInventorySnapshot,
  QrOrderDeliverySnapshot,
  QrTicketSnapshot,
} from '../../utils/qrPayload';
import { formatDate, formatDateTime, formatVnd } from '../../utils/format';
import { isSafeHttpUrl } from '../../utils/urlSafety';
import { PartIconBadge } from '../common/PartIcon';

interface CustomerQrPortalViewProps {
  snapshot?: QrTicketSnapshot | null;
  orderSnapshot?: QrOrderDeliverySnapshot | null;
  inventorySnapshot?: QrInventorySnapshot | null;
  onExitToAdmin: () => void;
}

const REPAIR_STAGE_LABELS = [
  'Tiếp nhận máy',
  'Kiểm tra & Báo giá',
  'Đang sửa chữa',
  'Test máy (QC)',
  'Bàn giao & Bảo hành',
  'Chăm sóc sau bán',
];

const WARRANTY_STAGE_LABELS = [
  'Tiếp nhận & Đối chiếu',
  'Kiểm tra lỗi lại',
  'Sửa / Đổi linh kiện',
  'QC & Bàn giao lại',
];

const DELIVERY_STAGE_LABELS = [
  { key: 'preparing', label: 'Đang chuẩn bị hàng' },
  { key: 'shipping', label: 'Đang giao tận nơi' },
  { key: 'delivered', label: 'Đã giao thành công' },
];

export const CustomerQrPortalView: React.FC<CustomerQrPortalViewProps> = ({
  snapshot,
  orderSnapshot,
  inventorySnapshot,
  onExitToAdmin,
}) => {
  // --- Mode C: Staff Phone Stock Inspector ---
  if (inventorySnapshot) {
    const inStock = inventorySnapshot.qty > 0;
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#0b111b] text-slate-900 dark:text-slate-100 py-6 px-4">
        <div className="max-w-xl mx-auto space-y-4">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onExitToAdmin}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-amber-500"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Quay lại hệ thống kho</span>
            </button>
            <span className="text-[11px] font-mono text-slate-400">
              {inventorySnapshot.store} · Kiểm kho ĐT
            </span>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-5 space-y-4 shadow-sm">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500 text-slate-950 font-bold">
                  <Barcode className="h-5 w-5" />
                </div>
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-amber-400">
                    {inventorySnapshot.kind === 'device'
                      ? 'Mặt hàng Thiết bị (Máy)'
                      : 'Mặt hàng Kho Linh kiện'}
                  </div>
                  <div className="text-base font-bold text-slate-900 dark:text-white">
                    {inventorySnapshot.name}
                  </div>
                </div>
              </div>
              <span className="rounded-lg bg-slate-900 dark:bg-slate-800 px-2.5 py-1 font-mono text-xs font-bold text-amber-400">
                {inventorySnapshot.code}
              </span>
            </div>

            <div
              className={`rounded-xl border p-3.5 flex items-center justify-between gap-3 ${
                inStock
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                  : 'border-rose-500/40 bg-rose-500/10 text-rose-300'
              }`}
            >
              <div className="flex items-center gap-2.5">
                <Package className="h-5 w-5 shrink-0" />
                <div>
                  <div className="text-xs font-bold">{inventorySnapshot.statusLabel}</div>
                  <div className="text-[11px] opacity-85">
                    Vị trí kệ / chi nhánh: <strong>{inventorySnapshot.location}</strong>
                  </div>
                </div>
              </div>
              <div className="text-right">
                <div className="text-[10px] uppercase opacity-75">Tồn thực tế</div>
                <div className="font-mono text-lg font-extrabold tabular-nums">
                  {inventorySnapshot.qty} {inventorySnapshot.unit}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] p-4 space-y-2 text-xs">
              <div>
                <span className="text-slate-400">Phân loại:</span>{' '}
                <strong>{inventorySnapshot.category}</strong>
              </div>
              <div>
                <span className="text-slate-400">Thông số / Tương thích:</span>{' '}
                <span>{inventorySnapshot.specs}</span>
              </div>
              {inventorySnapshot.wMonths !== undefined && (
                <div>
                  <span className="text-slate-400">Bảo hành mặc định:</span>{' '}
                  <strong>{inventorySnapshot.wMonths} tháng</strong>
                </div>
              )}
              <div>
                <span className="text-slate-400">Cập nhật lúc:</span>{' '}
                <span className="tabular-nums">{formatDateTime(inventorySnapshot.updatedAt)}</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                <div className="text-slate-400">Giá bán lẻ niêm yết</div>
                <div className="mt-1 font-mono text-base font-bold text-amber-400">
                  {formatVnd(inventorySnapshot.retailPrice)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                <div className="text-slate-400">Giá vốn nhập</div>
                <div className="mt-1 font-mono text-base font-bold text-slate-300">
                  {formatVnd(inventorySnapshot.costPrice)}
                </div>
              </div>
              {inventorySnapshot.technicianPrice !== undefined && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                  <div className="text-slate-400">Giá thợ / KTV</div>
                  <div className="mt-1 font-mono text-sm font-bold text-sky-400">
                    {formatVnd(inventorySnapshot.technicianPrice)}
                  </div>
                </div>
              )}
              {inventorySnapshot.wholesalePrice !== undefined && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3">
                  <div className="text-slate-400">Giá sỉ đại lý</div>
                  <div className="mt-1 font-mono text-sm font-bold text-emerald-400">
                    {formatVnd(inventorySnapshot.wholesalePrice)}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // --- Mode B: Sales Order Warranty & Onsite Delivery Tracker ---
  if (orderSnapshot) {
    const activeDeliveryIdx =
      orderSnapshot.dStatus === 'delivered'
        ? 2
        : orderSnapshot.dStatus === 'shipping'
        ? 1
        : 0;
    const warrantyStillValid =
      orderSnapshot.wUntil && new Date(orderSnapshot.wUntil).getTime() >= Date.now();
    const safeDeliveryMap =
      orderSnapshot.dMap && isSafeHttpUrl(orderSnapshot.dMap) ? orderSnapshot.dMap : undefined;

    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[#0b111b] text-slate-900 dark:text-slate-100 py-6 px-4">
        <div className="max-w-2xl mx-auto space-y-4">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onExitToAdmin}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-amber-500"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Mở hệ thống quản lý cửa hàng</span>
            </button>
            <span className="text-[11px] font-mono text-slate-400">
              Ngày mua: {formatDateTime(orderSnapshot.created)}
            </span>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-5 space-y-4 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-600 text-white font-bold text-base">
                  2K
                </div>
                <div>
                  <div className="text-base font-bold text-slate-900 dark:text-white">
                    {orderSnapshot.store} — Tra cứu Bảo hành &amp; Giao hàng
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    <span className="inline-flex items-center gap-1">
                      <PhoneCall className="h-3 w-3 text-emerald-400" />
                      Hotline: <strong className="font-mono">{orderSnapshot.hotline}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3 w-3 text-amber-400" />
                      {orderSnapshot.addr}
                    </span>
                  </div>
                </div>
              </div>
              <div className="text-right">
                <div className="text-[10px] text-slate-400 uppercase font-semibold">Mã đơn</div>
                <div className="font-mono text-base font-bold text-amber-400">
                  {orderSnapshot.code}
                </div>
              </div>
            </div>

            {orderSnapshot.dType === 'delivery' && (
              <div className="space-y-3 rounded-xl border border-sky-500/35 bg-sky-500/10 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-bold text-sky-300">
                    <Truck className="h-4 w-4" />
                    <span>
                      Theo dõi giao hàng tận nơi:{' '}
                      {DELIVERY_STAGE_LABELS[activeDeliveryIdx]?.label}
                    </span>
                  </div>
                  {orderSnapshot.dStaff && (
                    <span className="text-[11px] text-slate-300">
                      Shipper: <strong>{orderSnapshot.dStaff}</strong>
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {DELIVERY_STAGE_LABELS.map((st, idx) => {
                    const done = idx <= activeDeliveryIdx;
                    return (
                      <div
                        key={st.key}
                        className={`rounded-lg border p-2 text-[11px] ${
                          done
                            ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300 font-semibold'
                            : 'border-slate-700 bg-slate-900/50 text-slate-400'
                        }`}
                      >
                        <div>{done ? '✓' : `${idx + 1}.`} {st.label}</div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-200 pt-1">
                  <div>
                    <span className="text-slate-400">Địa chỉ giao:</span>{' '}
                    <strong>{orderSnapshot.dAddr || 'Theo thông tin khách hàng'}</strong>
                    {orderSnapshot.dAt && (
                      <span className="ml-2 text-emerald-300">
                        (Đã giao lúc {formatDateTime(orderSnapshot.dAt)})
                      </span>
                    )}
                  </div>
                  {safeDeliveryMap && (
                    <a
                      href={safeDeliveryMap}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/20"
                    >
                      <MapPin className="h-3 w-3" />
                      <span>Mở Google Maps</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
                {orderSnapshot.dNote && (
                  <div className="text-[11px] text-slate-300">
                    Ghi chú giao hàng: {orderSnapshot.dNote}
                  </div>
                )}
              </div>
            )}

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] p-4 space-y-2.5 text-xs">
              <div className="font-semibold text-sm text-slate-900 dark:text-white">
                Thông tin đơn hàng &amp; Khách hàng
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <span className="text-slate-400">Khách hàng:</span>{' '}
                  <strong>{orderSnapshot.cust}</strong>
                </div>
                <div>
                  <span className="text-slate-400">Số điện thoại:</span>{' '}
                  <strong className="font-mono text-emerald-400">{orderSnapshot.phone}</strong>
                </div>
              </div>
              <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                {orderSnapshot.items.map((item, idx) => (
                  <div
                    key={`${item.sku}-${idx}`}
                    className="flex items-center justify-between rounded-lg bg-white dark:bg-slate-900/70 px-3 py-2 border border-slate-200 dark:border-slate-800"
                  >
                    <div>
                      <div className="font-semibold">{item.name}</div>
                      <div className="text-[11px] font-mono text-slate-400">
                        SKU/SN: {item.sku} · SL: {item.qty}
                      </div>
                    </div>
                    <div className="font-mono font-bold text-amber-400">
                      {formatVnd(item.price * item.qty)}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                <div className="text-slate-400">Tổng giá trị đơn</div>
                <div className="mt-1 text-base font-bold font-mono">
                  {formatVnd(orderSnapshot.total)}
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
                <div className="text-slate-400">Đã thanh toán</div>
                <div className="mt-1 text-base font-bold font-mono text-emerald-400">
                  {formatVnd(orderSnapshot.paid)}
                </div>
              </div>
              <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3.5">
                <div className="text-emerald-300 flex items-center gap-1">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>Bảo hành điện tử</span>
                </div>
                <div className="mt-1 text-sm font-bold text-white tabular-nums">
                  {orderSnapshot.wUntil
                    ? warrantyStillValid
                      ? `Còn BH đến ${formatDate(orderSnapshot.wUntil)}`
                      : `Hết hạn (${formatDate(orderSnapshot.wUntil)})`
                    : `${orderSnapshot.wMonths} tháng`}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // --- Mode A: Repair & Warranty Claim Tracker ---
  if (!snapshot) return null;

  const isCompleted = snapshot.outcome === 'completed';
  const isReturnedUnrepaired = snapshot.outcome === 'returned_unrepaired';
  const isWarranty = !!snapshot.isW;

  const stages = isWarranty ? WARRANTY_STAGE_LABELS : REPAIR_STAGE_LABELS;
  const activeStage = isWarranty
    ? isCompleted
      ? 4
      : snapshot.wStep || 1
    : isCompleted
    ? Math.max(5, snapshot.step || 5)
    : snapshot.step || 1;

  const warrantyStillValid =
    snapshot.wUntil && new Date(snapshot.wUntil).getTime() >= Date.now();

  const statusHeadline = isReturnedUnrepaired
    ? 'Đã trả máy (Không sửa)'
    : isCompleted
    ? isWarranty
      ? 'Đã hoàn tất bảo hành & Bàn giao lại máy'
      : 'Đã sửa xong & Kích hoạt bảo hành'
    : isWarranty
    ? `Đang xử lý bảo hành lỗi lại (Bước ${activeStage}/4)`
    : snapshot.waitParts
    ? `Đang chờ linh kiện về${snapshot.waitPartName ? `: ${snapshot.waitPartName}` : ''}`
    : `Đang xử lý sửa chữa (Bước ${activeStage}/6 — ${stages[activeStage - 1] || ''})`;

  const resolutionText =
    snapshot.wRes === 'free_warranty'
      ? 'Bảo hành miễn phí (Lỗi cũ)'
      : snapshot.wRes === 'part_replaced'
      ? 'Đổi mới linh kiện bảo hành'
      : snapshot.wRes === 'paid_new_fault'
      ? 'Phát sinh lỗi mới (Có tính phí)'
      : 'Đang kiểm tra';

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0b111b] text-slate-900 dark:text-slate-100 py-6 px-4">
      <div className="max-w-2xl mx-auto space-y-4">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onExitToAdmin}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-amber-500"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Mở hệ thống quản lý cửa hàng</span>
          </button>
          <span className="text-[11px] font-mono text-slate-400">
            Cập nhật: {formatDateTime(snapshot.updated)}
          </span>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-5 space-y-4 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white font-bold text-base">
                2K
              </div>
              <div>
                <div className="text-base font-bold text-slate-900 dark:text-white">
                  {snapshot.store} — Tra cứu Trạng thái Máy
                </div>
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  <span className="inline-flex items-center gap-1">
                    <PhoneCall className="h-3 w-3 text-emerald-400" />
                    Hotline: <strong className="font-mono">{snapshot.hotline}</strong>
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3 w-3 text-amber-400" />
                    {snapshot.addr}
                  </span>
                </div>
              </div>
            </div>

            <div className="text-right">
              <div className="text-[10px] text-slate-400 uppercase font-semibold">Mã phiếu</div>
              <div className="font-mono text-base font-bold text-amber-400">{snapshot.code}</div>
              {snapshot.parent && (
                <div className="text-[11px] font-mono text-sky-400">
                  Phiếu gốc: {snapshot.parent}
                </div>
              )}
            </div>
          </div>

          <div
            className={`rounded-xl border p-4 flex items-start gap-3 ${
              isReturnedUnrepaired
                ? 'border-slate-500/40 bg-slate-500/10 text-slate-300'
                : isCompleted
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                : isWarranty
                ? 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                : 'border-amber-500/40 bg-amber-500/10 text-amber-300'
            }`}
          >
            {isReturnedUnrepaired ? (
              <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5" />
            ) : isCompleted ? (
              <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5" />
            ) : isWarranty ? (
              <RotateCcw className="h-5 w-5 shrink-0 mt-0.5" />
            ) : (
              <Wrench className="h-5 w-5 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1">
              <div className="text-sm font-bold">{statusHeadline}</div>
              <div className="text-xs opacity-90">
                {isWarranty
                  ? `Phân loại: ${resolutionText}`
                  : isCompleted
                  ? 'Thiết bị đã vượt qua quy trình kiểm tra kỹ thuật và sẵn sàng / đã bàn giao.'
                  : 'Kỹ thuật viên đang xử lý theo quy trình chuẩn. Vui lòng liên hệ hotline nếu cần gấp.'}
              </div>
            </div>
          </div>

          {!isReturnedUnrepaired && (
            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-slate-400 uppercase">
                {isWarranty ? 'Tiến độ xử lý bảo hành (4 bước)' : 'Tiến độ sửa chữa (6 bước)'}
              </div>
              <div
                className={`grid gap-2 ${
                  isWarranty ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2 sm:grid-cols-3'
                }`}
              >
                {stages.map((label, idx) => {
                  const stepNum = idx + 1;
                  const done = stepNum < activeStage || (isCompleted && stepNum <= activeStage);
                  const current = stepNum === activeStage && !isCompleted;
                  return (
                    <div
                      key={label}
                      className={`rounded-lg border p-2.5 text-xs ${
                        current
                          ? 'border-amber-500 bg-amber-500/15 text-amber-300 font-semibold'
                          : done
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                          : 'border-slate-200 dark:border-slate-800 text-slate-400'
                      }`}
                    >
                      <div className="text-[10px] opacity-80">
                        {done ? '✓ Hoàn thành' : current ? '● Hiện tại' : `Bước ${stepNum}`}
                      </div>
                      <div className="truncate mt-0.5">{label}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] p-4 space-y-3 text-xs">
            <div className="font-semibold text-sm flex items-center gap-2 text-slate-900 dark:text-white">
              <Laptop className="h-4 w-4 text-amber-400" />
              <span>Thông tin thiết bị &amp; Tình trạng tiếp nhận</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <span className="text-slate-400">Khách hàng:</span>{' '}
                <strong>{snapshot.cust}</strong>
              </div>
              <div>
                <span className="text-slate-400">Số điện thoại:</span>{' '}
                <strong className="font-mono text-emerald-400">{snapshot.phone}</strong>
              </div>
              <div>
                <span className="text-slate-400">Tên thiết bị:</span>{' '}
                <strong>
                  {snapshot.dev} ({snapshot.color})
                </strong>
              </div>
              <div>
                <span className="text-slate-400">IMEI / Serial:</span>{' '}
                <strong className="font-mono">{snapshot.sn}</strong>
              </div>
              <div>
                <span className="text-slate-400">Ngày tiếp nhận:</span>{' '}
                <span className="tabular-nums">{formatDateTime(snapshot.created)}</span>
              </div>
              <div>
                <span className="text-slate-400">Kỹ thuật viên:</span>{' '}
                <strong>{snapshot.tech}</strong>
              </div>
            </div>
            <div className="border-t border-slate-200 dark:border-slate-800 pt-2.5 space-y-1.5">
              <div>
                <span className="text-slate-400">Tình trạng lỗi báo:</span>{' '}
                <span className="text-rose-400 font-medium">{snapshot.issue}</span>
              </div>
              {snapshot.notes && (
                <div>
                  <span className="text-slate-400">Ghi chú kỹ thuật:</span>{' '}
                  <span className="text-slate-700 dark:text-slate-200">{snapshot.notes}</span>
                </div>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5 text-xs">
            <div className="font-semibold text-sm flex items-center justify-between">
              <span>Linh kiện đã thay thế / sử dụng ({snapshot.parts.length})</span>
              <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400">
                <ClipboardCheck className="h-3.5 w-3.5" />
                QC kiểm tra: {snapshot.qc}/11 tiêu chí
              </span>
            </div>
            {snapshot.parts.length === 0 ? (
              <div className="text-slate-400">Chưa phát sinh thay thế linh kiện mới.</div>
            ) : (
              <div className="space-y-1.5">
                {snapshot.parts.map((p, idx) => (
                  <div
                    key={`${p.name}-${idx}`}
                    className="flex items-center justify-between rounded-lg bg-slate-100 dark:bg-[#0e1523] px-3 py-2"
                  >
                    <div className="flex items-center gap-2">
                      <PartIconBadge icon={p.icon} size="sm" />
                      <span className="font-medium">{p.name}</span>
                    </div>
                    <span className="font-mono text-amber-400 font-semibold">SL: {p.qty}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
              <div className="text-slate-400">Chi phí báo giá</div>
              <div className="mt-1 text-base font-bold font-mono tabular-nums">
                {snapshot.quote > 0 ? formatVnd(snapshot.quote) : '0đ (Miễn phí BH)'}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
              <div className="text-slate-400">Đã thanh toán</div>
              <div className="mt-1 text-base font-bold font-mono tabular-nums text-emerald-400">
                {formatVnd(snapshot.paid)}
              </div>
            </div>
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3.5">
              <div className="text-emerald-300 flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Chế độ bảo hành</span>
              </div>
              <div className="mt-1 text-sm font-bold text-white tabular-nums">
                {snapshot.wUntil
                  ? warrantyStillValid
                    ? `Còn BH đến ${formatDate(snapshot.wUntil)}`
                    : `Hết hạn (${formatDate(snapshot.wUntil)})`
                  : `${snapshot.wMonths} tháng sau bàn giao`}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
