import React, { useMemo, useState } from 'react';
import {
  ShoppingCart,
  Search,
  Plus,
  Minus,
  Trash2,
  Printer,
  CheckCircle2,
  Laptop,
  QrCode,
  Truck,
  FileSpreadsheet,
  ShieldCheck,
} from 'lucide-react';
import { DeliveryStatus, SalesOrder } from '../../types/erp';
import { useErpStore } from '../../store/useErpStore';
import { formatDateTime, formatVnd } from '../../utils/format';
import { QrOrderDeliverySnapshot } from '../../utils/qrPayload';
import { PartIconBadge } from '../common/PartIcon';
import { OrderDeliveryQrModal } from '../common/OrderDeliveryQrModal';
import { VoucherKind, VoucherPrintModal } from '../common/VoucherPrintModal';
import { exportQuoteXlsx, exportSalesOrderXlsx } from '../../utils/voucherExport';

interface PosCartItem {
  partId: string;
  sku: string;
  name: string;
  maxQty: number;
  qty: number;
  unitPrice: number;
}

interface PosViewProps {
  mode?: 'pos' | 'device-sales';
  onPreviewOrderQr?: (snapshot: QrOrderDeliverySnapshot) => void;
}

export const PosView: React.FC<PosViewProps> = ({
  mode = 'pos',
  onPreviewOrderQr,
}) => {
  const { state, checkoutPos, sellDevice, updateOrderDelivery, notify } = useErpStore();

  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('ALL');
  const [priceTier, setPriceTier] = useState<'retail' | 'technician' | 'wholesale'>('retail');
  const [cart, setCart] = useState<PosCartItem[]>([]);

  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [customerName, setCustomerName] = useState('Khách lẻ');
  const [customerPhone, setCustomerPhone] = useState('0');
  const [discount, setDiscount] = useState(0);
  const [paymentMethod, setPaymentMethod] = useState<SalesOrder['paymentMethod']>('Tiền mặt');
  const [paidInput, setPaidInput] = useState<number | null>(null);
  const [warrantyMonths, setWarrantyMonths] = useState(3);
  const [deliveryType, setDeliveryType] = useState<'pickup' | 'delivery'>('pickup');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryMapUrl, setDeliveryMapUrl] = useState('');
  const [deliveryStaffName, setDeliveryStaffName] = useState('');
  const [deliveryNote, setDeliveryNote] = useState('');

  const [voucherModal, setVoucherModal] = useState<{
    kind: VoucherKind;
    order: SalesOrder;
  } | null>(null);
  const [qrOrderTarget, setQrOrderTarget] = useState<SalesOrder | null>(null);

  const filteredParts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.parts.filter((p) => {
      if (catFilter !== 'ALL' && p.category !== catFilter) return false;
      if (q) {
        const hay = `${p.sku} ${p.barcode} ${p.name} ${p.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [state.parts, search, catFilter]);

  const availableDevices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.devices.filter((d) => {
      if (d.status !== 'available' && d.status !== 'reserved') return false;
      if (q) {
        const hay = `${d.brand} ${d.model} ${d.imeiOrSerial} ${d.specs}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [state.devices, search]);

  const getPartPrice = (p: (typeof state.parts)[number]) => {
    if (priceTier === 'technician') return p.technicianPrice || p.retailPrice;
    if (priceTier === 'wholesale') return p.wholesalePrice || p.retailPrice;
    return p.retailPrice;
  };

  const addToCart = (part: (typeof state.parts)[number]) => {
    if (part.qty <= 0 && part.category !== 'Dịch vụ') {
      notify('Mặt hàng này hiện đã hết tồn kho!', 'error');
      return;
    }
    const unitPrice = getPartPrice(part);
    setCart((prev) => {
      const existing = prev.find((c) => c.partId === part.id);
      if (existing) {
        const nextQty = existing.qty + 1;
        if (part.category !== 'Dịch vụ' && nextQty > part.qty) {
          notify('Số lượng vượt quá tồn kho hiện có', 'error');
          return prev;
        }
        return prev.map((c) => (c.partId === part.id ? { ...c, qty: nextQty } : c));
      }
      return [
        ...prev,
        {
          partId: part.id,
          sku: part.sku,
          name: part.name,
          maxQty: part.category === 'Dịch vụ' ? 999 : part.qty,
          qty: 1,
          unitPrice,
        },
      ];
    });
  };

  const updateCartQty = (partId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => {
          if (c.partId !== partId) return c;
          const next = Math.min(c.maxQty, c.qty + delta);
          return next <= 0 ? null : { ...c, qty: next };
        })
        .filter((c): c is PosCartItem => c !== null)
    );
  };

  const subtotal = cart.reduce((s, c) => s + c.qty * c.unitPrice, 0);
  const afterDiscount = Math.max(0, subtotal - discount);
  const taxAmount = Math.round((afterDiscount * (state.settings.taxRatePercent || 0)) / 100);
  const grandTotal = afterDiscount + taxAmount;
  const effectivePaid = paidInput !== null ? paidInput : paymentMethod === 'Ghi nợ' ? 0 : grandTotal;

  const handleSelectCustomer = (id: string) => {
    setSelectedCustomerId(id);
    const found = state.customers.find((c) => c.id === id);
    if (found) {
      setCustomerName(found.name);
      setCustomerPhone(found.phone);
      if (found.address && !deliveryAddress) {
        setDeliveryAddress(found.address);
      }
      if (found.tier === 'technician') {
        setPriceTier('technician');
        notify(`Đã chuyển sang bảng Giá Thợ cho ${found.name}`, 'info');
      } else if (found.tier === 'agency') {
        setPriceTier('wholesale');
        notify(`Đã chuyển sang bảng Giá Sỉ cho ${found.name}`, 'info');
      }
    } else {
      setCustomerName('Khách lẻ');
      setCustomerPhone('0');
    }
  };

  const handleCheckout = () => {
    if (!cart.length) {
      notify('Giỏ hàng đang trống', 'error');
      return;
    }
    const order = checkoutPos({
      customerId: selectedCustomerId || undefined,
      customerName,
      customerPhone,
      cart: cart.map((c) => ({ partId: c.partId, qty: c.qty, unitPrice: c.unitPrice })),
      discount,
      paidAmount: effectivePaid,
      paymentMethod,
      warrantyMonths,
      deliveryType,
      deliveryStatus: deliveryType === 'delivery' ? 'preparing' : undefined,
      deliveryAddress: deliveryType === 'delivery' ? deliveryAddress.trim() || undefined : undefined,
      deliveryMapUrl: deliveryType === 'delivery' ? deliveryMapUrl.trim() || undefined : undefined,
      deliveryStaffName: deliveryType === 'delivery' ? deliveryStaffName.trim() || undefined : undefined,
      deliveryNote: deliveryType === 'delivery' ? deliveryNote.trim() || undefined : undefined,
    });
    if (order) {
      setVoucherModal({ kind: 'sales', order });
      setCart([]);
      setDiscount(0);
      setPaidInput(null);
      setDeliveryType('pickup');
      setDeliveryAddress('');
      setDeliveryMapUrl('');
      setDeliveryStaffName('');
      setDeliveryNote('');
    }
  };

  if (mode === 'device-sales') {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Bán máy &amp; Xuất kho
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Xuất bán nhanh Laptop / PC / Máy in / Camera theo IMEI, theo dõi giao hàng &amp; xuất phiếu bán / bảo hành Excel
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Available Devices */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold flex items-center gap-2">
                <Laptop className="h-4 w-4 text-amber-400" />
                <span>Máy sẵn sàng xuất kho ({availableDevices.length})</span>
              </h2>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm model / IMEI..."
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-3 py-1.5 text-xs w-48"
              />
            </div>

            <div className="space-y-2 max-h-[560px] overflow-y-auto pr-1">
              {availableDevices.map((dev) => (
                <div
                  key={dev.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#152033] p-3 text-xs"
                >
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">
                      {dev.brand} {dev.model}
                    </div>
                    <div className="text-[11px] text-slate-400">{dev.specs}</div>
                    <div className="text-[11px] font-mono text-amber-400 mt-0.5">
                      SN: {dev.imeiOrSerial} · {dev.branch}
                    </div>
                  </div>
                  <div className="text-right space-y-1">
                    <div className="font-mono font-bold text-emerald-400 tabular-nums">
                      {formatVnd(dev.retailPrice)}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const order = sellDevice({
                          deviceId: dev.id,
                          customerId: selectedCustomerId || undefined,
                          customerName: dev.reservedCustomerName || customerName || 'Khách lẻ',
                          customerPhone,
                          finalPrice: dev.retailPrice,
                          paidAmount: dev.retailPrice,
                          paymentMethod: 'Chuyển khoản',
                          warrantyMonths: dev.warrantyMonths || 6,
                        });
                        if (order) setVoucherModal({ kind: 'sales', order });
                      }}
                      className="rounded-lg bg-amber-500 px-3 py-1.5 text-[11px] font-semibold text-slate-950 hover:bg-amber-400"
                    >
                      Xuất bán nhanh
                    </button>
                  </div>
                </div>
              ))}
              {availableDevices.length === 0 && (
                <div className="py-8 text-center text-xs text-slate-400">
                  Không còn máy trống trong kho.
                </div>
              )}
            </div>
          </div>

          {/* Orders Ledger */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-3">
            <h2 className="text-sm font-semibold">Lịch sử hóa đơn xuất bán &amp; Giao hàng ({state.orders.length})</h2>
            <div className="space-y-2 max-h-[560px] overflow-y-auto pr-1">
              {state.orders.map((ord) => (
                <div
                  key={ord.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 p-3 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-mono font-semibold text-amber-400 flex flex-wrap items-center gap-1.5">
                      <span>{ord.code} · {ord.customerName}</span>
                      {ord.deliveryType === 'delivery' && (
                        <span className="inline-flex items-center gap-1 rounded bg-sky-500/15 border border-sky-500/30 px-1.5 py-0.5 text-[10px] font-sans text-sky-300">
                          <Truck className="h-3 w-3" />
                          <span>Giao tận nơi</span>
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5 truncate">
                      {ord.items.map((i) => `${i.qty}x ${i.name}`).join(', ')}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-2">
                      <span>{formatDateTime(ord.createdAt)} · {ord.paymentMethod}</span>
                      <select
                        value={ord.deliveryStatus || (ord.deliveryType === 'delivery' ? 'preparing' : 'delivered')}
                        onChange={(e) =>
                          updateOrderDelivery(ord.id, {
                            deliveryType: 'delivery',
                            deliveryStatus: e.target.value as DeliveryStatus,
                          })
                        }
                        className="rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-1.5 py-0.5 text-[10px]"
                      >
                        <option value="preparing">Chuẩn bị giao</option>
                        <option value="shipping">Đang giao tận nơi</option>
                        <option value="delivered">Đã giao</option>
                      </select>
                    </div>
                  </div>
                  <div className="text-right space-y-1.5 shrink-0">
                    <div className="font-mono font-bold text-emerald-400 tabular-nums">
                      {formatVnd(ord.total)}
                    </div>
                    <div className="flex flex-wrap justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => setVoucherModal({ kind: 'sales', order: ord })}
                        className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-[10px] hover:border-amber-500"
                      >
                        <FileSpreadsheet className="h-3 w-3" />
                        <span>Phiếu bán</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setVoucherModal({ kind: 'warranty', order: ord })}
                        className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-[10px] text-emerald-300 hover:bg-emerald-500/20"
                      >
                        <ShieldCheck className="h-3 w-3" />
                        <span>Phiếu BH</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setQrOrderTarget(ord)}
                        className="inline-flex items-center gap-1 rounded border border-sky-500/40 bg-sky-500/10 px-2 py-1 text-[10px] text-sky-300 hover:bg-sky-500/20"
                      >
                        <QrCode className="h-3 w-3" />
                        <span>QR</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <VoucherPrintModal
          open={!!voucherModal}
          onClose={() => setVoucherModal(null)}
          voucherKind={voucherModal?.kind || 'sales'}
          order={voucherModal?.order}
        />

        <OrderDeliveryQrModal
          order={qrOrderTarget}
          onClose={() => setQrOrderTarget(null)}
          onPreviewOrderQr={onPreviewOrderQr}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Bán Phụ Kiện (POS)
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Quầy bán nhanh phụ kiện, linh kiện &amp; dịch vụ — tự động trừ tồn kho và ghi nhận doanh thu
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-1 text-xs">
          {(
            [
              ['retail', 'Giá bán lẻ'],
              ['technician', 'Giá thợ'],
              ['wholesale', 'Giá sỉ'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setPriceTier(k)}
              className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                priceTier === k
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : 'text-slate-500 dark:text-slate-300'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Catalog */}
        <div className="lg:col-span-7 xl:col-span-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-3">
          <div className="flex flex-wrap gap-2">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Quét barcode hoặc tìm tên phụ kiện, SKU..."
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] pl-9 pr-3 py-2 text-xs focus:border-amber-500 focus:outline-none"
              />
            </div>
            <select
              value={catFilter}
              onChange={(e) => setCatFilter(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-3 py-2 text-xs"
            >
              <option value="ALL">Tất cả danh mục</option>
              {state.settings.partCategories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5 max-h-[600px] overflow-y-auto pr-1">
            {filteredParts.map((part) => {
              const price = getPartPrice(part);
              const disabled = part.qty <= 0 && part.category !== 'Dịch vụ';
              return (
                <button
                  key={part.id}
                  type="button"
                  onClick={() => addToCart(part)}
                  disabled={disabled}
                  className={`text-left rounded-xl border p-3 transition-colors ${
                    disabled
                      ? 'border-slate-200/50 dark:border-slate-800/50 bg-slate-100/50 dark:bg-[#0d1420] opacity-55 cursor-not-allowed'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#152033] hover:border-amber-500/60'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <PartIconBadge icon={part.icon} category={part.category} size="sm" />
                      <span className="font-mono text-[10px] text-slate-400 truncate">{part.sku}</span>
                    </div>
                    <span
                      className={`text-[10px] font-mono font-semibold tabular-nums shrink-0 ${
                        part.qty <= 0 ? 'text-rose-400' : 'text-emerald-400'
                      }`}
                    >
                      {part.category === 'Dịch vụ' ? 'Dịch vụ' : `Tồn: ${part.qty}`}
                    </span>
                  </div>
                  <div className="mt-1.5 text-xs font-semibold text-slate-900 dark:text-white line-clamp-2 min-h-[32px]">
                    {part.name}
                  </div>
                  <div className="mt-2 flex items-center justify-between">
                    <span className="text-[11px] text-slate-400">{part.category}</span>
                    <span className="font-mono text-xs font-bold text-amber-400 tabular-nums">
                      {formatVnd(price)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Checkout Cart */}
        <div className="lg:col-span-5 xl:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
            <h2 className="text-sm font-semibold flex items-center gap-2">
              <ShoppingCart className="h-4 w-4 text-amber-400" />
              <span>Giỏ hàng thanh toán ({cart.length})</span>
            </h2>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={() => setCart([])}
                className="text-[11px] text-rose-400 hover:underline"
              >
                Làm trống
              </button>
            )}
          </div>

          {/* Customer */}
          <div className="space-y-2 text-xs">
            <select
              value={selectedCustomerId}
              onChange={(e) => handleSelectCustomer(e.target.value)}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-3 py-2"
            >
              <option value="">— Khách lẻ vãng lai —</option>
              {state.customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.phone})
                  {c.tier === 'technician'
                    ? ' [Thợ quen]'
                    : c.tier === 'vip'
                    ? ' [VIP]'
                    : c.tier === 'loyal'
                    ? ' [Thân thiết]'
                    : c.tier === 'agency'
                    ? ' [Đại lý]'
                    : ''}
                </option>
              ))}
            </select>
            {!selectedCustomerId && (
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Tên khách hàng"
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-2.5 py-1.5"
                />
                <input
                  type="text"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="Số điện thoại"
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-2.5 py-1.5 font-mono"
                />
              </div>
            )}
          </div>

          {/* Cart items */}
          <div className="space-y-2 max-h-[260px] overflow-y-auto">
            {cart.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                Chọn sản phẩm bên trái để thêm vào hóa đơn
              </div>
            ) : (
              cart.map((item) => (
                <div
                  key={item.partId}
                  className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#152033] p-2.5 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-medium truncate">{item.name}</div>
                    <div className="text-[11px] font-mono text-amber-400 tabular-nums">
                      {formatVnd(item.unitPrice)} x {item.qty} ={' '}
                      <strong>{formatVnd(item.unitPrice * item.qty)}</strong>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => updateCartQty(item.partId, -1)}
                      className="rounded border border-slate-300 dark:border-slate-700 p-1 hover:bg-slate-200 dark:hover:bg-slate-700"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="w-6 text-center font-mono tabular-nums">{item.qty}</span>
                    <button
                      type="button"
                      onClick={() => updateCartQty(item.partId, 1)}
                      className="rounded border border-slate-300 dark:border-slate-700 p-1 hover:bg-slate-200 dark:hover:bg-slate-700"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setCart((p) => p.filter((x) => x.partId !== item.partId))}
                      className="rounded p-1 text-slate-400 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Totals */}
          <div className="space-y-2.5 border-t border-slate-200 dark:border-slate-800 pt-3 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-400">Tạm tính</span>
              <span className="font-mono tabular-nums">{formatVnd(subtotal)}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-400">Giảm giá (đ)</span>
              <input
                type="number"
                min={0}
                step={5000}
                value={discount}
                onChange={(e) => setDiscount(Number(e.target.value))}
                className="w-28 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-2 py-1 text-right font-mono tabular-nums"
              />
            </div>
            {state.settings.taxRatePercent > 0 && (
              <div className="flex justify-between">
                <span className="text-slate-400">
                  Thuế VAT ({state.settings.taxRatePercent}%)
                </span>
                <span className="font-mono tabular-nums">{formatVnd(taxAmount)}</span>
              </div>
            )}
            <div className="flex justify-between text-sm font-bold pt-1 border-t border-slate-200 dark:border-slate-800">
              <span>Tổng thanh toán</span>
              <span className="font-mono text-emerald-400 tabular-nums">{formatVnd(grandTotal)}</span>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <select
                value={paymentMethod}
                onChange={(e) =>
                  setPaymentMethod(e.target.value as SalesOrder['paymentMethod'])
                }
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-2.5 py-2"
              >
                <option value="Tiền mặt">Tiền mặt</option>
                <option value="Chuyển khoản">Chuyển khoản</option>
                <option value="Quẹt thẻ">Quẹt thẻ</option>
                <option value="Ghi nợ">Ghi nợ</option>
              </select>
              <input
                type="number"
                min={0}
                value={effectivePaid}
                onChange={(e) => setPaidInput(Number(e.target.value))}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-2.5 py-2 text-right font-mono tabular-nums"
              />
            </div>

            <div className="grid grid-cols-2 gap-2 items-center">
              <div className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-2.5 py-1.5">
                <span className="text-slate-400">Bảo hành:</span>
                <select
                  value={warrantyMonths}
                  onChange={(e) => setWarrantyMonths(Number(e.target.value))}
                  className="bg-transparent font-mono font-semibold focus:outline-none"
                >
                  <option value={0}>0T</option>
                  <option value={1}>1 tháng</option>
                  <option value={3}>3 tháng</option>
                  <option value={6}>6 tháng</option>
                  <option value={12}>12 tháng</option>
                  <option value={24}>24 tháng</option>
                </select>
              </div>
              <button
                type="button"
                onClick={() =>
                  setDeliveryType((prev) => (prev === 'delivery' ? 'pickup' : 'delivery'))
                }
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-2 text-[11px] font-semibold transition-colors ${
                  deliveryType === 'delivery'
                    ? 'border-sky-500 bg-sky-500/15 text-sky-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-400 hover:border-sky-500/50'
                }`}
              >
                <Truck className="h-3.5 w-3.5" />
                <span>{deliveryType === 'delivery' ? 'Giao tận nơi: BẬT' : 'Nhận tại tiệm'}</span>
              </button>
            </div>

            {deliveryType === 'delivery' && (
              <div className="rounded-lg border border-sky-500/35 bg-sky-500/10 p-2.5 space-y-2">
                <input
                  type="text"
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                  placeholder="Địa chỉ giao hàng tận nơi..."
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-[11px]"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    value={deliveryMapUrl}
                    onChange={(e) => setDeliveryMapUrl(e.target.value)}
                    placeholder="Link GG Maps..."
                    className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px]"
                  />
                  <input
                    type="text"
                    value={deliveryStaffName}
                    onChange={(e) => setDeliveryStaffName(e.target.value)}
                    placeholder="NV giao hàng..."
                    className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px]"
                  />
                </div>
                <input
                  type="text"
                  value={deliveryNote}
                  onChange={(e) => setDeliveryNote(e.target.value)}
                  placeholder="Ghi chú giao tận nơi (giờ giao, kiểm tra)..."
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px]"
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!cart.length}
                onClick={() =>
                  exportQuoteXlsx(
                    {
                      customerName: customerName || 'Khách lẻ',
                      customerPhone: customerPhone || '—',
                      items: cart.map((c) => ({
                        name: c.name,
                        skuOrImei: c.sku,
                        qty: c.qty,
                        unitPrice: c.unitPrice,
                      })),
                      subtotal,
                      discount,
                      taxRatePercent: state.settings.taxRatePercent,
                      taxAmount,
                      total: grandTotal,
                      staffName: deliveryStaffName || state.settings.storeName,
                      warrantyMonths,
                    },
                    state.settings
                  )
                }
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/50 bg-emerald-500/15 py-2.5 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25 disabled:opacity-40 transition-colors"
              >
                <FileSpreadsheet className="h-4 w-4" />
                <span>Xuất Báo giá Excel</span>
              </button>
              <button
                type="button"
                onClick={handleCheckout}
                disabled={!cart.length}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 py-2.5 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-40 transition-colors"
              >
                <CheckCircle2 className="h-4 w-4" />
                <span>Thanh toán &amp; Xuất Phiếu</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Recent POS & Delivery Orders */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">
            Đơn POS gần đây &amp; Theo dõi giao tận nơi ({state.orders.length})
          </h2>
          <span className="text-[11px] text-slate-400">
            Xuất Excel / In Phiếu bán hàng, Phiếu bảo hành hoặc tạo QR Giao hàng ngay
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {state.orders.slice(0, 8).map((ord) => (
            <div
              key={ord.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0e1523] p-3 text-xs"
            >
              <div className="min-w-0 flex-1">
                <div className="font-mono font-bold text-amber-400 flex items-center gap-1.5">
                  <span>{ord.code}</span>
                  <span className="font-sans text-slate-900 dark:text-white truncate">
                    · {ord.customerName}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400 truncate mt-0.5">
                  {ord.items.map((i) => `${i.qty}x ${i.name}`).join(', ')}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px]">
                  <span className="font-mono font-bold text-emerald-400">{formatVnd(ord.total)}</span>
                  <select
                    value={ord.deliveryStatus || (ord.deliveryType === 'delivery' ? 'preparing' : 'delivered')}
                    onChange={(e) =>
                      updateOrderDelivery(ord.id, {
                        deliveryType: 'delivery',
                        deliveryStatus: e.target.value as DeliveryStatus,
                      })
                    }
                    className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-0.5 text-[10px]"
                  >
                    <option value="preparing">Chuẩn bị giao</option>
                    <option value="shipping">Đang giao tận nơi</option>
                    <option value="delivered">Đã giao</option>
                  </select>
                </div>
              </div>
              <div className="flex flex-wrap gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => exportSalesOrderXlsx(ord, state.settings)}
                  className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-[10px] text-emerald-300 hover:bg-emerald-500/20"
                >
                  <FileSpreadsheet className="h-3 w-3" />
                  <span>Excel HĐ</span>
                </button>
                <button
                  type="button"
                  onClick={() => setVoucherModal({ kind: 'sales', order: ord })}
                  className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-slate-700 px-2 py-1 text-[10px] hover:border-amber-500"
                >
                  <Printer className="h-3 w-3" />
                  <span>Phiếu bán</span>
                </button>
                <button
                  type="button"
                  onClick={() => setVoucherModal({ kind: 'warranty', order: ord })}
                  className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-[10px] text-emerald-300"
                >
                  <ShieldCheck className="h-3 w-3" />
                  <span>BH</span>
                </button>
                <button
                  type="button"
                  onClick={() => setQrOrderTarget(ord)}
                  className="inline-flex items-center gap-1 rounded border border-sky-500/40 bg-sky-500/10 px-2 py-1 text-[10px] text-sky-300"
                >
                  <QrCode className="h-3 w-3" />
                  <span>QR</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <VoucherPrintModal
        open={!!voucherModal}
        onClose={() => setVoucherModal(null)}
        voucherKind={voucherModal?.kind || 'sales'}
        order={voucherModal?.order}
      />

      <OrderDeliveryQrModal
        order={qrOrderTarget}
        onClose={() => setQrOrderTarget(null)}
        onPreviewOrderQr={onPreviewOrderQr}
      />
    </div>
  );
};
