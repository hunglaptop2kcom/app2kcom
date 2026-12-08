import React, { useMemo, useState } from 'react';
import {
  Box,
  CheckCircle2,
  Hourglass,
  AlertTriangle,
  Tag,
  TrendingDown,
  DollarSign,
  Clock,
  Search,
  Plus,
  Download,
  Printer,
  LayoutGrid,
  List,
  ShoppingBag,
  Bookmark,
  Trash2,
  BookOpen,
  QrCode,
  Truck,
  FileSpreadsheet,
  ShieldCheck,
} from 'lucide-react';
import { DeviceItem, DeviceKind, DeviceStatus, SalesOrder } from '../../types/erp';
import { useErpStore } from '../../store/useErpStore';
import { daysSince, downloadCsv, formatDate, formatVnd } from '../../utils/format';
import { getEffectiveHardwarePresets, HardwareQuickPreset } from '../../data/hardwarePresets';
import { QrInventorySnapshot, QrOrderDeliverySnapshot } from '../../utils/qrPayload';
import { exportQuoteXlsx } from '../../utils/voucherExport';
import { Modal } from '../common/Modal';
import { QuickSpecPicker } from '../common/QuickSpecPicker';
import { InventoryQrModal } from '../common/InventoryQrModal';
import { OrderDeliveryQrModal } from '../common/OrderDeliveryQrModal';
import { VoucherKind, VoucherPrintModal } from '../common/VoucherPrintModal';

interface DeviceInventoryViewProps {
  kind: DeviceKind;
  presetFilter?: 'all' | 'warranty' | 'defective';
  onPreviewInventoryQr?: (snapshot: QrInventorySnapshot) => void;
  onPreviewOrderQr?: (snapshot: QrOrderDeliverySnapshot) => void;
}

const KIND_DISPLAY: Record<
  DeviceKind,
  {
    title: string;
    subtitle: string;
    addBtn: string;
    addModalTitle: string;
    catalogTitle: string;
    defaultBrand: string;
    snPrefix: string;
    defaultCost: number;
    defaultRetail: number;
    defaultWarranty: number;
    spec1Label: string;
    spec2Label: string;
    spec3Label: string;
  }
> = {
  laptop: {
    title: 'Kho Laptop',
    subtitle: 'Quản lý Laptop văn phòng, Gaming, Ultrabook & MacBook theo IMEI / Serial',
    addBtn: 'Nhập Laptop mới',
    addModalTitle: 'Nhập Laptop mới vào kho',
    catalogTitle: 'Catalog Cấu hình Laptop',
    defaultBrand: 'HP',
    snPrefix: 'LP',
    defaultCost: 7000000,
    defaultRetail: 9500000,
    defaultWarranty: 6,
    spec1Label: 'CPU:',
    spec2Label: 'RAM / Ổ cứng:',
    spec3Label: 'Màn hình / GPU:',
  },
  pc: {
    title: 'Kho Máy tính PC',
    subtitle: 'Quản lý máy tính để bàn, PC đồng bộ, máy trạm, iMac & All-in-One',
    addBtn: 'Nhập Máy tính PC',
    addModalTitle: 'Nhập Máy tính PC mới vào kho',
    catalogTitle: 'Catalog Cấu hình Máy tính PC',
    defaultBrand: '2KCom Build',
    snPrefix: 'PC',
    defaultCost: 6500000,
    defaultRetail: 8900000,
    defaultWarranty: 12,
    spec1Label: 'CPU:',
    spec2Label: 'RAM / Ổ cứng:',
    spec3Label: 'Đồ hoạ / Nguồn:',
  },
  printer: {
    title: 'Kho Máy in',
    subtitle: 'Quản lý máy in Laser trắng đen, đảo mặt, WiFi, máy in phun màu & máy in bill theo Serial',
    addBtn: 'Nhập Máy in mới',
    addModalTitle: 'Nhập Máy in mới vào kho',
    catalogTitle: 'Catalog Cấu hình Máy in',
    defaultBrand: 'CANON',
    snPrefix: 'PR',
    defaultCost: 2400000,
    defaultRetail: 3250000,
    defaultWarranty: 12,
    spec1Label: 'Công nghệ:',
    spec2Label: 'Kết nối / Mực:',
    spec3Label: 'Tốc độ:',
  },
  camera: {
    title: 'Kho Camera an ninh',
    subtitle: 'Quản lý Camera WiFi 360°, Camera IP PoE ngoài trời, đầu ghi NVR & thẻ nhớ',
    addBtn: 'Nhập Camera mới',
    addModalTitle: 'Nhập Camera an ninh vào kho',
    catalogTitle: 'Catalog Cấu hình Camera',
    defaultBrand: 'EZVIZ',
    snPrefix: 'CAM',
    defaultCost: 500000,
    defaultRetail: 850000,
    defaultWarranty: 24,
    spec1Label: 'Độ nét:',
    spec2Label: 'Kết nối / Lưu trữ:',
    spec3Label: 'Tính năng:',
  },
};

export const DeviceInventoryView: React.FC<DeviceInventoryViewProps> = ({
  kind,
  presetFilter = 'all',
  onPreviewInventoryQr,
  onPreviewOrderQr,
}) => {
  const { state, addDevice, updateDevice, deleteDevice, reserveDevice, sellDevice, notify } =
    useErpStore();
  const kindInfo = KIND_DISPLAY[kind];

  const [viewMode, setViewMode] = useState<'dashboard' | 'imei' | 'catalog'>(
    presetFilter === 'all' ? 'dashboard' : 'imei'
  );
  const [catalogCategory, setCatalogCategory] = useState<string>('ALL');
  const [branchFilter, setBranchFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<string>(
    presetFilter === 'warranty'
      ? 'warranty'
      : presetFilter === 'defective'
      ? 'defective'
      : 'in_stock'
  );
  const [conditionFilter, setConditionFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [sellTarget, setSellTarget] = useState<DeviceItem | null>(null);
  const [reserveTarget, setReserveTarget] = useState<DeviceItem | null>(null);
  const [labelPreview, setLabelPreview] = useState<DeviceItem | null>(null);
  const [qrDevice, setQrDevice] = useState<DeviceItem | null>(null);
  const [lastSoldOrder, setLastSoldOrder] = useState<SalesOrder | null>(null);
  const [voucherModal, setVoucherModal] = useState<{
    kind: VoucherKind;
    order: SalesOrder;
  } | null>(null);
  const [orderQrTarget, setOrderQrTarget] = useState<SalesOrder | null>(null);

  // Add device form
  const [fBrand, setFBrand] = useState(kindInfo.defaultBrand);
  const [fModel, setFModel] = useState('');
  const [fSpecs, setFSpecs] = useState('');
  const [fColor, setFColor] = useState(kind === 'printer' || kind === 'camera' ? 'Trắng' : 'Bạc');
  const [fImei, setFImei] = useState('');
  const [fCondition, setFCondition] = useState<DeviceItem['condition']>(
    kind === 'printer' || kind === 'camera' ? 'Mới 100%' : 'Like New 99%'
  );
  const [fBranch, setFBranch] = useState(state.settings.defaultBranch);
  const [fCost, setFCost] = useState(kindInfo.defaultCost);
  const [fRetail, setFRetail] = useState(kindInfo.defaultRetail);
  const [fSupplier, setFSupplier] = useState('Kho Sỉ Thành Phát');
  const [fWarranty, setFWarranty] = useState(kindInfo.defaultWarranty);
  const [fStatus, setFStatus] = useState<DeviceStatus>('available');

  // Sell form
  const [sCustomerId, setSCustomerId] = useState('');
  const [sCustomerName, setSCustomerName] = useState('');
  const [sCustomerPhone, setSCustomerPhone] = useState('');
  const [sPrice, setSPrice] = useState(0);
  const [sPaid, setSPaid] = useState(0);
  const [sMethod, setSMethod] = useState<SalesOrder['paymentMethod']>('Chuyển khoản');
  const [sWarranty, setSWarranty] = useState(6);
  const [sDeliveryType, setSDeliveryType] = useState<'pickup' | 'delivery'>('pickup');
  const [sDeliveryAddr, setSDeliveryAddr] = useState('');
  const [sDeliveryMap, setSDeliveryMap] = useState('');
  const [sDeliveryStaff, setSDeliveryStaff] = useState('');
  const [sDeliveryNote, setSDeliveryNote] = useState('');

  // Reserve form
  const [rName, setRName] = useState('');
  const [rDeposit, setRDeposit] = useState(500000);

  const kindDevices = useMemo(() => {
    if (presetFilter !== 'all') {
      return state.devices.filter((d) =>
        presetFilter === 'warranty' ? d.status === 'warranty' : d.status === 'defective'
      );
    }
    return state.devices.filter((d) => d.kind === kind);
  }, [state.devices, kind, presetFilter]);

  const inStockDevices = kindDevices.filter((d) => d.status !== 'sold');
  const availableDevices = kindDevices.filter((d) => d.status === 'available');
  const reservedDevices = kindDevices.filter((d) => d.status === 'reserved');
  const issueDevices = kindDevices.filter(
    (d) => d.status === 'defective' || d.status === 'warranty'
  );
  const stockCostValue = inStockDevices.reduce((s, d) => s + d.costPrice, 0);
  const agedDevices = inStockDevices.filter((d) => daysSince(d.importedAt) > 30);

  const modelGroups = useMemo(() => {
    const groups = new Map<
      string,
      { brand: string; model: string; items: DeviceItem[]; availableCount: number; costSum: number }
    >();
    for (const d of inStockDevices) {
      const key = `${d.brand}__${d.model}`;
      const existing = groups.get(key) || {
        brand: d.brand,
        model: d.model,
        items: [],
        availableCount: 0,
        costSum: 0,
      };
      existing.items.push(d);
      if (d.status === 'available') existing.availableCount += 1;
      existing.costSum += d.costPrice;
      groups.set(key, existing);
    }
    return Array.from(groups.values());
  }, [inStockDevices]);

  const lowModelCount = modelGroups.filter((g) => g.availableCount > 0 && g.availableCount < 3).length;

  const filteredDevices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return kindDevices.filter((d) => {
      if (branchFilter !== 'ALL' && d.branch !== branchFilter) return false;
      if (statusFilter === 'in_stock' && d.status === 'sold') return false;
      if (statusFilter !== 'ALL' && statusFilter !== 'in_stock' && d.status !== statusFilter)
        return false;
      if (conditionFilter !== 'ALL' && d.condition !== conditionFilter) return false;
      if (q) {
        const hay = `${d.brand} ${d.model} ${d.imeiOrSerial} ${d.specs} ${d.color}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [kindDevices, branchFilter, statusFilter, conditionFilter, searchQuery]);

  const kindCatalogItems = useMemo(
    () => getEffectiveHardwarePresets(state.settings, kind),
    [state.settings, kind]
  );

  const catalogCategories = useMemo(
    () => ['ALL', ...Array.from(new Set(kindCatalogItems.map((p) => p.category)))],
    [kindCatalogItems]
  );

  const filteredCatalogItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return kindCatalogItems.filter((p) => {
      if (catalogCategory !== 'ALL' && p.category !== catalogCategory) return false;
      if (!q) return true;
      return `${p.brand} ${p.model} ${p.specs} ${p.category}`
        .toLowerCase()
        .includes(q);
    });
  }, [kindCatalogItems, catalogCategory, searchQuery]);

  const applyCatalogPresetToAddModal = (preset: HardwareQuickPreset, openModal = false) => {
    setFBrand(preset.brand);
    setFModel(preset.model);
    setFSpecs(preset.specs);
    setFCost(preset.costPrice);
    setFRetail(preset.retailPrice);
    setFWarranty(preset.warrantyMonths);
    if (!fImei.trim() || openModal) {
      const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
      setFImei(`${preset.brand.slice(0, 3).toUpperCase()}-${rand}`);
    }
    if (openModal) {
      setShowAddModal(true);
    }
  };

  const handleAddDevice = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fModel.trim() || !fImei.trim()) return;
    addDevice({
      kind,
      brand: fBrand.trim(),
      model: fModel.trim(),
      specs: fSpecs.trim() || 'Cấu hình tiêu chuẩn',
      color: fColor.trim() || 'Đen',
      imeiOrSerial: fImei.trim().toUpperCase(),
      condition: fCondition,
      branch: fBranch,
      costPrice: fCost,
      retailPrice: fRetail,
      depositAmount: 0,
      status: fStatus,
      supplier: fSupplier,
      warrantyMonths: fWarranty,
    });
    setFModel('');
    setFSpecs('');
    setFImei('');
    setShowAddModal(false);
  };

  const openSellModal = (dev: DeviceItem) => {
    setSellTarget(dev);
    setSCustomerId('');
    setSCustomerName(dev.reservedCustomerName || '');
    setSCustomerPhone('');
    setSPrice(dev.retailPrice);
    setSPaid(dev.retailPrice);
    setSWarranty(dev.warrantyMonths || 6);
    setSDeliveryType('pickup');
    setSDeliveryAddr('');
    setSDeliveryMap('');
    setSDeliveryStaff('');
    setSDeliveryNote('');
  };

  const handleConfirmSell = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sellTarget || !sCustomerName.trim()) return;
    const order = sellDevice({
      deviceId: sellTarget.id,
      customerId: sCustomerId || undefined,
      customerName: sCustomerName.trim(),
      customerPhone: sCustomerPhone.trim() || '0',
      finalPrice: sPrice,
      paidAmount: sPaid,
      paymentMethod: sMethod,
      warrantyMonths: sWarranty,
      deliveryType: sDeliveryType,
      deliveryStatus: sDeliveryType === 'delivery' ? 'preparing' : undefined,
      deliveryAddress: sDeliveryType === 'delivery' ? sDeliveryAddr.trim() || undefined : undefined,
      deliveryMapUrl: sDeliveryType === 'delivery' ? sDeliveryMap.trim() || undefined : undefined,
      deliveryStaffName: sDeliveryType === 'delivery' ? sDeliveryStaff.trim() || undefined : undefined,
      deliveryNote: sDeliveryType === 'delivery' ? sDeliveryNote.trim() || undefined : undefined,
    });
    setSellTarget(null);
    if (order) {
      setLastSoldOrder(order);
    }
  };

  const handleExport = () => {
    downloadCsv(
      `kho-${kind}-2kcom.csv`,
      ['Hãng', 'Model', 'Cấu hình', 'IMEI/Serial', 'Tình trạng', 'Chi nhánh', 'Trạng thái', 'Giá vốn', 'Giá bán'],
      filteredDevices.map((d) => [
        d.brand,
        d.model,
        d.specs,
        d.imeiOrSerial,
        d.condition,
        d.branch,
        d.status,
        d.costPrice,
        d.retailPrice,
      ])
    );
    notify('Đã xuất danh sách thiết bị ra CSV');
  };

  const title =
    presetFilter === 'warranty'
      ? 'Máy trả bảo hành'
      : presetFilter === 'defective'
      ? 'Máy lỗi & Thanh lý'
      : kindInfo.title;

  const subtitle =
    presetFilter === 'warranty'
      ? 'Theo dõi các thiết bị đang tiếp nhận hoặc xử lý bảo hành'
      : presetFilter === 'defective'
      ? 'Quản lý máy lỗi phần cứng, kiểm định thu hồi linh kiện & thanh lý'
      : kindInfo.subtitle;

  const statusBadge = (status: DeviceStatus) => {
    switch (status) {
      case 'available':
        return (
          <span className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-400">
            Có thể bán
          </span>
        );
      case 'reserved':
        return (
          <span className="rounded-md border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-400">
            Đang giữ cọc
          </span>
        );
      case 'warranty':
        return (
          <span className="rounded-md border border-sky-500/40 bg-sky-500/15 px-2 py-0.5 text-[11px] font-semibold text-sky-400">
            Trả bảo hành
          </span>
        );
      case 'defective':
        return (
          <span className="rounded-md border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[11px] font-semibold text-rose-400">
            Máy lỗi / Thanh lý
          </span>
        );
      case 'sold':
        return (
          <span className="rounded-md border border-slate-500/40 bg-slate-500/15 px-2 py-0.5 text-[11px] font-semibold text-slate-400">
            Đã xuất bán
          </span>
        );
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            {title}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (filteredDevices[0]) setLabelPreview(filteredDevices[0]);
              else notify('Chưa có máy trong danh sách để in tem', 'info');
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131c2b] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>In tem tồn kho</span>
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131c2b] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Xuất Excel</span>
          </button>
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{kindInfo.addBtn}</span>
          </button>
        </div>
      </div>

      {/* Mode Switch & Filters */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#0d1420] p-1">
            <button
              type="button"
              onClick={() => setViewMode('dashboard')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                viewMode === 'dashboard'
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>Thẻ phân cấp (Dashboard)</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('imei')}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                viewMode === 'imei'
                  ? 'bg-amber-500 text-slate-950 shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              <span>Toàn bộ IMEI (Chi tiết)</span>
            </button>
            {presetFilter === 'all' && (
              <button
                type="button"
                onClick={() => setViewMode('catalog')}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  viewMode === 'catalog'
                    ? 'bg-amber-500 text-slate-950 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>Catalog cấu hình ({kindCatalogItems.length})</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-2.5 py-1.5"
            >
              <option value="ALL">Tất cả chi nhánh</option>
              {state.settings.branches.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-2.5 py-1.5"
            >
              <option value="in_stock">Đang quản lý kho</option>
              <option value="available">Có thể bán</option>
              <option value="reserved">Đang giữ cọc</option>
              <option value="warranty">Trả bảo hành</option>
              <option value="defective">Máy lỗi / Thanh lý</option>
              <option value="sold">Đã xuất bán</option>
              <option value="ALL">Tất cả trạng thái</option>
            </select>

            <select
              value={conditionFilter}
              onChange={(e) => setConditionFilter(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-2.5 py-1.5"
            >
              <option value="ALL">Tất cả tình trạng</option>
              <option value="Mới 100%">Mới 100%</option>
              <option value="Like New 99%">Like New 99%</option>
              <option value="Đã qua sử dụng">Đã qua sử dụng</option>
            </select>
          </div>
        </div>

        {/* 8 KPI Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 pt-1">
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#152033] p-3">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <Box className="h-3.5 w-3.5 text-amber-400" />
              <span>Tổng hàng tồn</span>
            </div>
            <div className="mt-1.5 text-xl font-bold tabular-nums">{inStockDevices.length}</div>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#152033] p-3">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
              <span>Tồn có thể bán</span>
            </div>
            <div className="mt-1.5 text-xl font-bold tabular-nums text-emerald-400">
              {availableDevices.length}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#152033] p-3">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <Hourglass className="h-3.5 w-3.5 text-amber-400" />
              <span>Đang giữ cọc</span>
            </div>
            <div className="mt-1.5 text-xl font-bold tabular-nums text-amber-400">
              {reservedDevices.length}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#152033] p-3">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <AlertTriangle className="h-3.5 w-3.5 text-rose-400" />
              <span>Hàng lỗi / BH</span>
            </div>
            <div className="mt-1.5 text-xl font-bold tabular-nums text-rose-400">
              {issueDevices.length}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#152033] p-3">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <Tag className="h-3.5 w-3.5 text-sky-400" />
              <span>Model có hàng</span>
            </div>
            <div className="mt-1.5 text-xl font-bold tabular-nums text-amber-400">
              {modelGroups.length}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#152033] p-3">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <TrendingDown className="h-3.5 w-3.5 text-pink-400" />
              <span>Model sắp hết</span>
            </div>
            <div className="mt-1.5 text-xl font-bold tabular-nums text-pink-400">
              {lowModelCount}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#152033] p-3 col-span-2 sm:col-span-2 lg:col-span-3">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <DollarSign className="h-3.5 w-3.5 text-emerald-400" />
              <span>Vốn tồn kho</span>
            </div>
            <div className="mt-1.5 text-xl font-bold font-mono tabular-nums">
              {formatVnd(stockCostValue)}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#152033] p-3 col-span-2 sm:col-span-2 lg:col-span-3">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
              <Clock className="h-3.5 w-3.5 text-amber-400" />
              <span>Tồn lâu (&gt; 30 ngày)</span>
            </div>
            <div className="mt-1.5 text-xl font-bold tabular-nums text-amber-400">
              {agedDevices.length} máy
            </div>
          </div>
        </div>
      </div>

      {/* Search bar */}
      <div className="relative">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Tìm nhanh Model, IMEI, Serial, cấu hình..."
          className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] pl-10 pr-4 py-2.5 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-amber-500 focus:outline-none"
        />
      </div>

      {/* View Content */}
      {viewMode === 'dashboard' ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-4">
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-2">
            <Box className="h-4 w-4 text-amber-400" />
            <span>Toàn bộ nhóm hàng ({modelGroups.length} dòng máy)</span>
          </div>

          {modelGroups.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              Chưa có thiết bị nào trong kho này. Nhấn nút Nhập máy mới ở góc trên để bắt đầu.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {modelGroups.map((g) => (
                <div
                  key={`${g.brand}-${g.model}`}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#152033] p-4 space-y-3"
                >
                  <div>
                    <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wide">
                      {g.brand} · {g.availableCount} có thể bán
                    </div>
                    <div className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                      {g.model}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                      Hàng tồn trong kho: <strong>{g.items.length}</strong> · Vốn:{' '}
                      <strong className="font-mono">{formatVnd(g.costSum)}</strong>
                    </div>
                  </div>

                  <div className="rounded-lg border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#111927] px-3 py-2 flex items-center justify-between text-xs">
                    <span className="font-medium truncate">{g.items[0].specs}</span>
                    <span className="font-mono text-amber-400 shrink-0 ml-2">
                      {g.items.length} máy
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery(g.model);
                        setViewMode('imei');
                      }}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      Xem {g.items.length} máy cụ thể &rarr;
                    </button>
                    {g.items.find((i) => i.status === 'available') && (
                      <button
                        type="button"
                        onClick={() => {
                          const firstAvail = g.items.find((i) => i.status === 'available');
                          if (firstAvail) openSellModal(firstAvail);
                        }}
                        className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                      >
                        Xuất bán ngay
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : viewMode === 'catalog' ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-amber-400" />
                <span>
                  {kindInfo.catalogTitle} ({filteredCatalogItems.length} mẫu)
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Chọn nhanh cấu hình chuẩn từ Catalog để nhập kho không cần gõ tay thông số
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5 text-xs">
              {catalogCategories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCatalogCategory(cat)}
                  className={`rounded-lg px-2.5 py-1.5 font-medium transition-colors whitespace-nowrap shrink-0 ${
                    catalogCategory === cat
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-300 hover:border-slate-600'
                  }`}
                >
                  {cat === 'ALL' ? 'Tất cả phân khúc' : cat}
                </button>
              ))}
            </div>
          </div>

          {filteredCatalogItems.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              Không có cấu hình Catalog nào khớp từ khoá tìm kiếm.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
              {filteredCatalogItems.map((preset) => {
                const inStockCount = inStockDevices.filter(
                  (d) =>
                    d.brand.toLowerCase() === preset.brand.toLowerCase() &&
                    d.model.toLowerCase() === preset.model.toLowerCase()
                ).length;

                return (
                  <div
                    key={preset.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#152033] p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-[11px] text-slate-400">
                            {preset.category} · {preset.tier}
                          </div>
                          <div className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
                            {preset.brand} {preset.model}
                          </div>
                        </div>
                        <span className="text-[11px] font-mono text-sky-400 shrink-0 tabular-nums">
                          Tồn: {inStockCount}
                        </span>
                      </div>

                      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-2.5 space-y-1 text-xs">
                        <div>
                          <span className="text-slate-400">{kindInfo.spec1Label}</span>{' '}
                          <strong className="text-slate-900 dark:text-slate-100">{preset.cpu}</strong>
                        </div>
                        <div>
                          <span className="text-slate-400">{kindInfo.spec2Label}</span>{' '}
                          <span className="text-slate-700 dark:text-slate-200">
                            {preset.ram} · {preset.storage}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400">{kindInfo.spec3Label}</span>{' '}
                          <span className="text-slate-700 dark:text-slate-200">
                            {preset.gpuOrScreen}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2.5 pt-1 border-t border-slate-200/70 dark:border-slate-800/70">
                      <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                        <span className="text-slate-400">
                          Vốn: {formatVnd(preset.costPrice)}
                        </span>
                        <span className="font-bold text-emerald-400">
                          Bán: {formatVnd(preset.retailPrice)}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => applyCatalogPresetToAddModal(preset, true)}
                        className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-amber-500 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>Chọn cấu hình này để nhập kho</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-400 bg-slate-50/70 dark:bg-[#0e1523]">
                  <th className="py-3 px-4">THIẾT BỊ &amp; CẤU HÌNH</th>
                  <th className="py-3 px-3">IMEI / SERIAL</th>
                  <th className="py-3 px-3">CHI NHÁNH &amp; NGÀY NHẬP</th>
                  <th className="py-3 px-3">TRẠNG THÁI</th>
                  <th className="py-3 px-3 text-right">GIÁ VỐN / GIÁ BÁN</th>
                  <th className="py-3 px-4 text-right">THAO TÁC</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70 text-xs">
                {filteredDevices.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-slate-400">
                      Không tìm thấy máy nào khớp điều kiện lọc.
                    </td>
                  </tr>
                ) : (
                  filteredDevices.map((dev) => (
                    <tr
                      key={dev.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/35 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {dev.brand} {dev.model}{' '}
                          <span className="font-normal text-slate-400">({dev.color})</span>
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">{dev.specs}</div>
                      </td>
                      <td className="py-3 px-3 font-mono font-semibold text-amber-400">
                        {dev.imeiOrSerial}
                        <div className="text-[11px] font-sans font-normal text-slate-400">
                          {dev.condition}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-slate-500 dark:text-slate-300">
                        <div>{dev.branch}</div>
                        <div className="text-[11px] text-slate-400 tabular-nums">
                          Nhập: {formatDate(dev.importedAt)} ({daysSince(dev.importedAt)} ngày)
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        {statusBadge(dev.status)}
                        {dev.status === 'reserved' && dev.reservedCustomerName && (
                          <div className="text-[11px] text-amber-400 mt-1">
                            {dev.reservedCustomerName} · Cọc {formatVnd(dev.depositAmount)}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        <div className="text-slate-400 text-[11px]">
                          Vốn: {formatVnd(dev.costPrice)}
                        </div>
                        <div className="font-bold text-emerald-400">
                          Bán: {formatVnd(dev.retailPrice)}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          {dev.status !== 'sold' && (
                            <>
                              <button
                                type="button"
                                title="Xuất Báo giá máy bán ra Excel"
                                onClick={() =>
                                  exportQuoteXlsx(
                                    {
                                      code: `BG-${dev.imeiOrSerial.slice(-6) || dev.id.slice(-4)}`,
                                      customerName: dev.reservedCustomerName || 'Khách hàng',
                                      customerPhone: '—',
                                      items: [
                                        {
                                          name: `${dev.brand} ${dev.model} (${dev.specs})`,
                                          skuOrImei: dev.imeiOrSerial,
                                          qty: 1,
                                          unitPrice: dev.retailPrice,
                                        },
                                      ],
                                      subtotal: dev.retailPrice,
                                      discount: 0,
                                      taxAmount: 0,
                                      total: dev.retailPrice,
                                      staffName: state.settings.storeName,
                                      warrantyMonths: dev.warrantyMonths,
                                      note: `Tình trạng: ${dev.condition}${dev.note ? ` · ${dev.note}` : ''}`,
                                    },
                                    state.settings
                                  )
                                }
                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2 py-1.5 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/20"
                              >
                                <FileSpreadsheet className="h-3 w-3" />
                                <span>Báo giá</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openSellModal(dev)}
                                className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-2.5 py-1.5 text-[11px] font-semibold text-slate-950 hover:bg-amber-400"
                              >
                                <ShoppingBag className="h-3 w-3" />
                                <span>Bán máy</span>
                              </button>
                              {dev.status === 'available' && (
                                <button
                                  type="button"
                                  title="Giữ máy / Nhận cọc"
                                  onClick={() => {
                                    setReserveTarget(dev);
                                    setRName('');
                                    setRDeposit(500000);
                                  }}
                                  className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-slate-400 hover:text-amber-400"
                                >
                                  <Bookmark className="h-3.5 w-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                title="Đánh dấu máy lỗi"
                                onClick={() =>
                                  updateDevice(dev.id, {
                                    status: dev.status === 'defective' ? 'available' : 'defective',
                                  })
                                }
                                className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-slate-400 hover:text-rose-400"
                              >
                                <AlertTriangle className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            title="Tạo mã QR kiểm kho (NV quét ĐT)"
                            onClick={() => setQrDevice(dev)}
                            className="rounded-lg border border-sky-500/40 bg-sky-500/10 p-1.5 text-sky-400 hover:bg-sky-500/20"
                          >
                            <QrCode className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="In tem máy"
                            onClick={() => setLabelPreview(dev)}
                            className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-slate-400 hover:text-sky-400"
                          >
                            <Printer className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Xoá"
                            onClick={() => deleteDevice(dev.id)}
                            className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-slate-400 hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add Device Modal */}
      <Modal
        open={showAddModal}
        onClose={() => setShowAddModal(false)}
        title={kindInfo.addModalTitle}
        maxWidth="xl"
      >
        <form onSubmit={handleAddDevice} className="space-y-4 text-xs">
          <QuickSpecPicker
            kind={kind}
            specs={fSpecs}
            onApplyPreset={(preset) => applyCatalogPresetToAddModal(preset, false)}
            onChangeSpecs={setFSpecs}
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-medium text-slate-400 mb-1">Hãng / Nhóm *</label>
              <input
                type="text"
                required
                value={fBrand}
                onChange={(e) => setFBrand(e.target.value)}
                placeholder="HP, DELL, CANON, EZVIZ..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-400 mb-1">Tên Model *</label>
              <input
                type="text"
                required
                value={fModel}
                onChange={(e) => setFModel(e.target.value)}
                placeholder="Pavilion 15 / LBP 2900 / H6c Pro..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-400 mb-1">IMEI / Serial Number *</label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  required
                  value={fImei}
                  onChange={(e) => setFImei(e.target.value)}
                  placeholder="5CD2418K9P"
                  className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono"
                />
                <button
                  type="button"
                  onClick={() => {
                    const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
                    setFImei(`${kindInfo.snPrefix}-${rand}`);
                  }}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-2 text-[11px] hover:border-amber-500"
                >
                  Tạo SN
                </button>
              </div>
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-400 mb-1">Thông số cấu hình</label>
            <input
              type="text"
              value={fSpecs}
              onChange={(e) => setFSpecs(e.target.value)}
              placeholder="Core i5-1235U / 16GB RAM / 512GB NVMe / 15.6 FHD"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block font-medium text-slate-400 mb-1">Màu sắc</label>
              <input
                type="text"
                value={fColor}
                onChange={(e) => setFColor(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-400 mb-1">Tình trạng</label>
              <select
                value={fCondition}
                onChange={(e) => setFCondition(e.target.value as DeviceItem['condition'])}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2"
              >
                <option value="Mới 100%">Mới 100%</option>
                <option value="Like New 99%">Like New 99%</option>
                <option value="Đã qua sử dụng">Đã qua sử dụng</option>
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-400 mb-1">Chi nhánh</label>
              <select
                value={fBranch}
                onChange={(e) => setFBranch(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2"
              >
                {state.settings.branches.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-400 mb-1">Trạng thái ban đầu</label>
              <select
                value={fStatus}
                onChange={(e) => setFStatus(e.target.value as DeviceStatus)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2"
              >
                <option value="available">Có thể bán</option>
                <option value="warranty">Trả bảo hành</option>
                <option value="defective">Máy lỗi / Thanh lý</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block font-medium text-slate-400 mb-1">Giá vốn (đ)</label>
              <input
                type="number"
                min={0}
                step={50000}
                value={fCost}
                onChange={(e) => setFCost(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-400 mb-1">Giá bán lẻ (đ)</label>
              <input
                type="number"
                min={0}
                step={50000}
                value={fRetail}
                onChange={(e) => setFRetail(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-400 mb-1">Bảo hành (tháng)</label>
              <input
                type="number"
                min={0}
                value={fWarranty}
                onChange={(e) => setFWarranty(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-400 mb-1">Nguồn nhập</label>
              <input
                type="text"
                value={fSupplier}
                onChange={(e) => setFSupplier(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowAddModal(false)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 font-medium"
            >
              Huỷ
            </button>
            <button
              type="submit"
              className="rounded-lg bg-amber-500 px-5 py-2 font-semibold text-slate-950 hover:bg-amber-400"
            >
              Lưu vào kho
            </button>
          </div>
        </form>
      </Modal>

      {/* Reserve Modal */}
      <Modal
        open={!!reserveTarget}
        onClose={() => setReserveTarget(null)}
        title="Giữ máy & Nhận tiền cọc"
        subtitle={reserveTarget ? `${reserveTarget.brand} ${reserveTarget.model}` : undefined}
        maxWidth="sm"
      >
        {reserveTarget && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              reserveDevice(reserveTarget.id, rName.trim() || 'Khách đặt cọc', rDeposit);
              setReserveTarget(null);
            }}
            className="space-y-4 text-xs"
          >
            <div>
              <label className="block font-medium text-slate-400 mb-1">Tên khách đặt cọc *</label>
              <input
                type="text"
                required
                value={rName}
                onChange={(e) => setRName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-400 mb-1">Số tiền cọc (đ)</label>
              <input
                type="number"
                min={0}
                step={50000}
                value={rDeposit}
                onChange={(e) => setRDeposit(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono tabular-nums"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReserveTarget(null)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 font-medium"
              >
                Huỷ
              </button>
              <button
                type="submit"
                className="rounded-lg bg-amber-500 px-4 py-2 font-semibold text-slate-950"
              >
                Xác nhận giữ cọc
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Sell Device Modal */}
      <Modal
        open={!!sellTarget}
        onClose={() => setSellTarget(null)}
        title="Xuất bán thiết bị & Tạo hóa đơn"
        subtitle={
          sellTarget
            ? `${sellTarget.brand} ${sellTarget.model} · SN: ${sellTarget.imeiOrSerial}`
            : undefined
        }
        maxWidth="lg"
      >
        {sellTarget && (
          <form onSubmit={handleConfirmSell} className="space-y-4 text-xs">
            <div>
              <label className="block font-medium text-slate-400 mb-1">
                Chọn nhanh khách hàng có sẵn (tuỳ chọn)
              </label>
              <select
                value={sCustomerId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSCustomerId(id);
                  const found = state.customers.find((c) => c.id === id);
                  if (found) {
                    setSCustomerName(found.name);
                    setSCustomerPhone(found.phone);
                    if (found.address && !sDeliveryAddr) {
                      setSDeliveryAddr(found.address);
                    }
                  }
                }}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
              >
                <option value="">— Nhập khách hàng mới bên dưới —</option>
                {state.customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.phone})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-400 mb-1">Tên khách hàng *</label>
                <input
                  type="text"
                  required
                  value={sCustomerName}
                  onChange={(e) => setSCustomerName(e.target.value)}
                  placeholder="Nguyễn Văn A"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-400 mb-1">Số điện thoại</label>
                <input
                  type="text"
                  value={sCustomerPhone}
                  onChange={(e) => setSCustomerPhone(e.target.value)}
                  placeholder="09xx xxx xxx"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-400 mb-1">Giá bán thực tế (đ)</label>
                <input
                  type="number"
                  min={0}
                  step={50000}
                  value={sPrice}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setSPrice(val);
                    setSPaid(val);
                  }}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-400 mb-1">Khách thanh toán (đ)</label>
                <input
                  type="number"
                  min={0}
                  step={50000}
                  value={sPaid}
                  onChange={(e) => setSPaid(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-400 mb-1">Phương thức</label>
                <select
                  value={sMethod}
                  onChange={(e) => setSMethod(e.target.value as SalesOrder['paymentMethod'])}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2"
                >
                  <option value="Chuyển khoản">Chuyển khoản</option>
                  <option value="Tiền mặt">Tiền mặt</option>
                  <option value="Quẹt thẻ">Quẹt thẻ</option>
                  <option value="Ghi nợ">Ghi nợ</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-400 mb-1">Bảo hành (tháng)</label>
                <input
                  type="number"
                  min={0}
                  value={sWarranty}
                  onChange={(e) => setSWarranty(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono tabular-nums"
                />
              </div>
            </div>

            {/* Delivery toggle */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
                  <Truck className="h-3.5 w-3.5 text-sky-400" />
                  <span>Hình thức giao nhận hàng</span>
                </span>
                <div className="inline-flex rounded-lg border border-slate-300 dark:border-slate-700 p-0.5">
                  <button
                    type="button"
                    onClick={() => setSDeliveryType('pickup')}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                      sDeliveryType === 'pickup' ? 'bg-amber-500 text-slate-950' : 'text-slate-400'
                    }`}
                  >
                    Nhận tại tiệm
                  </button>
                  <button
                    type="button"
                    onClick={() => setSDeliveryType('delivery')}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                      sDeliveryType === 'delivery' ? 'bg-sky-500 text-slate-950' : 'text-slate-400'
                    }`}
                  >
                    Giao tận nơi
                  </button>
                </div>
              </div>

              {sDeliveryType === 'delivery' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={sDeliveryAddr}
                    onChange={(e) => setSDeliveryAddr(e.target.value)}
                    placeholder="Địa chỉ giao hàng tận nơi..."
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5"
                  />
                  <input
                    type="text"
                    value={sDeliveryMap}
                    onChange={(e) => setSDeliveryMap(e.target.value)}
                    placeholder="Link Google Maps vị trí giao..."
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5"
                  />
                  <input
                    type="text"
                    value={sDeliveryStaff}
                    onChange={(e) => setSDeliveryStaff(e.target.value)}
                    placeholder="Nhân viên / Shipper giao..."
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5"
                  />
                  <input
                    type="text"
                    value={sDeliveryNote}
                    onChange={(e) => setSDeliveryNote(e.target.value)}
                    placeholder="Ghi chú giao hàng..."
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5"
                  />
                </div>
              )}
            </div>

            <div className="rounded-lg bg-slate-100 dark:bg-slate-900 p-3 flex justify-between items-center">
              <span>Lợi nhuận gộp dự kiến:</span>
              <span className="font-mono font-bold text-emerald-400 tabular-nums">
                {formatVnd(sPrice - sellTarget.costPrice)}
              </span>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSellTarget(null)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 font-medium"
              >
                Huỷ
              </button>
              <button
                type="submit"
                className="rounded-lg bg-amber-500 px-5 py-2 font-semibold text-slate-950 hover:bg-amber-400"
              >
                Xuất kho &amp; Thu tiền
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Post-Sale Quick Voucher & QR Actions */}
      <Modal
        open={!!lastSoldOrder}
        onClose={() => setLastSoldOrder(null)}
        title={`Đã xuất bán đơn ${lastSoldOrder?.code || ''}`}
        subtitle="Chọn in hoặc xuất Excel Phiếu bán hàng, Phiếu bảo hành hoặc Mã QR giao hàng"
        maxWidth="md"
      >
        {lastSoldOrder && (
          <div className="space-y-4 text-xs">
            <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3.5 text-emerald-200">
              Đã tạo hóa đơn cho <strong>{lastSoldOrder.customerName}</strong> · Tổng thanh toán:{' '}
              <strong className="font-mono">{formatVnd(lastSoldOrder.total)}</strong>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  const ord = lastSoldOrder;
                  setLastSoldOrder(null);
                  setVoucherModal({ kind: 'sales', order: ord });
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-3 py-2.5 font-semibold text-slate-950 hover:bg-amber-400"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>Phiếu bán hàng</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const ord = lastSoldOrder;
                  setLastSoldOrder(null);
                  setVoucherModal({ kind: 'warranty', order: ord });
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2.5 font-semibold text-emerald-300 hover:bg-emerald-500/20"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>Phiếu bảo hành</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const ord = lastSoldOrder;
                  setLastSoldOrder(null);
                  setOrderQrTarget(ord);
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-2.5 font-semibold text-sky-300 hover:bg-sky-500/20"
              >
                <QrCode className="h-3.5 w-3.5" />
                <span>QR Giao &amp; BH</span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Print Sticker Modal */}
      <Modal
        open={!!labelPreview}
        onClose={() => setLabelPreview(null)}
        title="Tem thông tin thiết bị"
        maxWidth="sm"
      >
        {labelPreview && (
          <div className="space-y-4">
            <div className="rounded-xl border-2 border-dashed border-slate-400 bg-white p-4 text-slate-900 space-y-1.5">
              <div className="flex justify-between items-center border-b border-slate-200 pb-1.5">
                <span className="font-bold text-sm">{state.settings.storeName}</span>
                <span className="font-mono text-xs">{labelPreview.branch}</span>
              </div>
              <div className="font-bold text-base">
                {labelPreview.brand} {labelPreview.model}
              </div>
              <div className="text-xs text-slate-600">{labelPreview.specs}</div>
              <div className="font-mono text-xs pt-1">
                SN/IMEI: <strong>{labelPreview.imeiOrSerial}</strong>
              </div>
              <div className="flex justify-between items-center pt-2 border-t border-slate-200">
                <span className="text-xs">Bảo hành: {labelPreview.warrantyMonths} tháng</span>
                <span className="font-mono font-bold text-base text-emerald-700">
                  {formatVnd(labelPreview.retailPrice)}
                </span>
              </div>
            </div>
            <div className="flex justify-end gap-2 no-print">
              <button
                type="button"
                onClick={() => setLabelPreview(null)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium"
              >
                Đóng
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>In tem ngay</span>
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Inventory QR Modal */}
      <InventoryQrModal
        open={!!qrDevice}
        onClose={() => setQrDevice(null)}
        device={qrDevice}
        onPreviewInventoryQr={onPreviewInventoryQr}
      />

      {/* Order Delivery & Warranty QR Modal */}
      <OrderDeliveryQrModal
        order={orderQrTarget}
        onClose={() => setOrderQrTarget(null)}
        onPreviewOrderQr={onPreviewOrderQr}
      />

      {/* Sales / Warranty Voucher Modal */}
      <VoucherPrintModal
        open={!!voucherModal}
        onClose={() => setVoucherModal(null)}
        voucherKind={voucherModal?.kind || 'sales'}
        order={voucherModal?.order}
      />
    </div>
  );
};
