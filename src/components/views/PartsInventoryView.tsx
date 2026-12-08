import React, { useMemo, useRef, useState } from 'react';
import {
  Boxes,
  Hash,
  AlertTriangle,
  DollarSign,
  Folder,
  FolderPlus,
  Search,
  Plus,
  Upload,
  Download,
  History,
  PackagePlus,
  Pencil,
  Trash2,
  QrCode,
} from 'lucide-react';
import { PartItem } from '../../types/erp';
import { useErpStore } from '../../store/useErpStore';
import { downloadCsv, formatDateTime, formatShortTrieu, formatVnd } from '../../utils/format';
import { QrInventorySnapshot } from '../../utils/qrPayload';
import { Modal } from '../common/Modal';
import { InventoryQrModal } from '../common/InventoryQrModal';
import { PartIconBadge, PartIconPicker, inferPartIconKey } from '../common/PartIcon';

interface PartsInventoryViewProps {
  defaultLowStockOnly?: boolean;
  externalAddOpen?: boolean;
  onCloseExternalAdd?: () => void;
  onPreviewInventoryQr?: (snapshot: QrInventorySnapshot) => void;
}

export const PartsInventoryView: React.FC<PartsInventoryViewProps> = ({
  defaultLowStockOnly = false,
  externalAddOpen = false,
  onCloseExternalAdd,
  onPreviewInventoryQr,
}) => {
  const { state, addPart, updatePart, deletePart, restockPart, importPartsBulk, updateSettings, notify } =
    useErpStore();

  const [selectedFolder, setSelectedFolder] = useState<string>('ALL');
  const [selectedCategory, setSelectedCategory] = useState<string>(
    defaultLowStockOnly ? 'LOW_STOCK' : 'ALL'
  );
  const [searchQuery, setSearchQuery] = useState('');

  // Modals
  const [showAddFolder, setShowAddFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [qrPart, setQrPart] = useState<PartItem | null>(null);

  const [partModalOpen, setPartModalOpen] = useState(false);
  const [editingPart, setEditingPart] = useState<PartItem | null>(null);

  const [restockTarget, setRestockTarget] = useState<PartItem | null>(null);
  const [restockQty, setRestockQty] = useState(5);
  const [restockCost, setRestockCost] = useState(0);
  const [restockSupplier, setRestockSupplier] = useState('Nhà cung cấp linh kiện');

  const csvInputRef = useRef<HTMLInputElement | null>(null);

  // Part form fields
  const [formSku, setFormSku] = useState('');
  const [formBarcode, setFormBarcode] = useState('');
  const [formName, setFormName] = useState('');
  const [formCategory, setFormCategory] = useState(state.settings.partCategories[0] || 'Linh kiện');
  const [formFolders, setFormFolders] = useState<string[]>(['Dùng chung']);
  const [formOrigin, setFormOrigin] = useState('Chính hãng');
  const [formQty, setFormQty] = useState(0);
  const [formMinQty, setFormMinQty] = useState(2);
  const [formUnit, setFormUnit] = useState('Cái');
  const [formLocation, setFormLocation] = useState('Chưa xếp kệ');
  const [formCost, setFormCost] = useState(0);
  const [formWholesale, setFormWholesale] = useState(0);
  const [formTechPrice, setFormTechPrice] = useState(0);
  const [formRetail, setFormRetail] = useState(0);
  const [formIcon, setFormIcon] = useState('cpu');

  const isAddModalVisible = partModalOpen || externalAddOpen;

  const openCreateModal = () => {
    setEditingPart(null);
    setFormSku(`LK-${Math.random().toString(36).slice(2, 8).toUpperCase()}`);
    setFormBarcode(`8936${Math.floor(10000000 + Math.random() * 89999999)}`);
    setFormName('');
    const defaultCat = state.settings.partCategories[0] || 'Linh kiện';
    setFormCategory(defaultCat);
    setFormFolders(['Dùng chung']);
    setFormOrigin('Zin OEM');
    setFormQty(2);
    setFormMinQty(2);
    setFormUnit('Cái');
    setFormLocation('Chưa xếp kệ');
    setFormCost(0);
    setFormWholesale(0);
    setFormTechPrice(0);
    setFormRetail(0);
    setFormIcon(inferPartIconKey(undefined, defaultCat));
    setPartModalOpen(true);
  };

  const openEditModal = (part: PartItem) => {
    setEditingPart(part);
    setFormSku(part.sku);
    setFormBarcode(part.barcode);
    setFormName(part.name);
    setFormCategory(part.category);
    setFormFolders(part.compatibleFolders);
    setFormOrigin(part.origin);
    setFormQty(part.qty);
    setFormMinQty(part.minQty);
    setFormUnit(part.unit);
    setFormLocation(part.location);
    setFormCost(part.costPrice);
    setFormWholesale(part.wholesalePrice);
    setFormTechPrice(part.technicianPrice);
    setFormRetail(part.retailPrice);
    setFormIcon(inferPartIconKey(part.icon, part.category));
    setPartModalOpen(true);
  };

  const closePartModal = () => {
    setPartModalOpen(false);
    setEditingPart(null);
    onCloseExternalAdd?.();
  };

  const handleSavePart = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) return;
    const payload = {
      sku: formSku.trim() || `LK-${Date.now().toString(36).toUpperCase()}`,
      barcode: formBarcode.trim() || formSku.trim(),
      name: formName.trim(),
      category: formCategory,
      compatibleFolders: formFolders.length ? formFolders : ['Dùng chung'],
      origin: formOrigin.trim() || 'OEM',
      qty: Math.max(0, Number(formQty)),
      minQty: Math.max(0, Number(formMinQty)),
      unit: formUnit.trim() || 'Cái',
      location: formLocation,
      costPrice: Math.max(0, Number(formCost)),
      wholesalePrice: Math.max(0, Number(formWholesale)),
      technicianPrice: Math.max(0, Number(formTechPrice)),
      retailPrice: Math.max(0, Number(formRetail)),
      icon: formIcon,
    };
    if (editingPart) {
      updatePart(editingPart.id, payload);
    } else {
      addPart(payload);
    }
    closePartModal();
  };

  const toggleFolderSelection = (folder: string) => {
    setFormFolders((prev) =>
      prev.includes(folder) ? prev.filter((f) => f !== folder) : [...prev, folder]
    );
  };

  const handleAddFolder = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newFolderName.trim();
    if (!cleaned) return;
    if (!state.settings.deviceFolders.includes(cleaned)) {
      updateSettings({ deviceFolders: [...state.settings.deviceFolders, cleaned] });
    }
    setNewFolderName('');
    setShowAddFolder(false);
  };

  const handleExportCsv = () => {
    downloadCsv(
      'kho-phu-kien-linh-kien-2kcom.csv',
      ['SKU', 'Barcode', 'Tên mặt hàng', 'Phân loại', 'Dòng máy', 'Tồn kho', 'Định mức', 'Đơn vị', 'Vị trí', 'Giá vốn', 'Giá sỉ', 'Giá thợ', 'Giá lẻ'],
      filteredParts.map((p) => [
        p.sku,
        p.barcode,
        p.name,
        p.category,
        p.compatibleFolders.join('|'),
        p.qty,
        p.minQty,
        p.unit,
        p.location,
        p.costPrice,
        p.wholesalePrice,
        p.technicianPrice,
        p.retailPrice,
      ])
    );
    notify('Đã xuất danh sách kho ra tệp CSV');
  };

  const handleImportCsv = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const lines = text.split(/\r?\n/).filter((l) => l.trim());
    if (lines.length < 2) {
      notify('Tệp CSV trống hoặc sai định dạng', 'error');
      return;
    }
    const items: Omit<PartItem, 'id' | 'updatedAt'>[] = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(',').map((c) => c.replace(/^"|"$/g, '').trim());
      if (!cols[2] && !cols[0]) continue;
      items.push({
        sku: cols[0] || `CSV-${i}`,
        barcode: cols[1] || cols[0] || `CSV-${i}`,
        name: cols[2] || cols[0],
        category: cols[3] || 'Linh kiện',
        compatibleFolders: cols[4] ? cols[4].split('|') : ['Dùng chung'],
        origin: 'Nhập CSV',
        qty: Number(cols[5]) || 0,
        minQty: Number(cols[6]) || 2,
        unit: cols[7] || 'Cái',
        location: cols[8] || 'Chưa xếp kệ',
        costPrice: Number(cols[9]) || 0,
        wholesalePrice: Number(cols[10]) || 0,
        technicianPrice: Number(cols[11]) || 0,
        retailPrice: Number(cols[12]) || 0,
      });
    }
    importPartsBulk(items);
    e.target.value = '';
  };

  // KPI metrics
  const totalQty = state.parts.reduce((s, p) => s + p.qty, 0);
  const lowStockCount = state.parts.filter((p) => p.qty <= p.minQty).length;
  const totalValue = state.parts.reduce((s, p) => s + p.qty * p.costPrice, 0);

  const folderCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const p of state.parts) {
      for (const f of p.compatibleFolders) {
        map[f] = (map[f] || 0) + 1;
      }
    }
    return map;
  }, [state.parts]);

  const filteredParts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return state.parts.filter((p) => {
      if (selectedFolder !== 'ALL' && !p.compatibleFolders.includes(selectedFolder)) {
        return false;
      }
      if (selectedCategory === 'LOW_STOCK' && p.qty > p.minQty) {
        return false;
      }
      if (selectedCategory !== 'ALL' && selectedCategory !== 'LOW_STOCK' && p.category !== selectedCategory) {
        return false;
      }
      if (q) {
        const hay = `${p.sku} ${p.barcode} ${p.name} ${p.category} ${p.compatibleFolders.join(' ')} ${p.location}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [state.parts, selectedFolder, selectedCategory, searchQuery]);

  const partReceipts = state.inboundReceipts.filter((r) => r.receiptType === 'part');

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
            Kho Phụ kiện &amp; Linh kiện
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Quản lý phụ kiện công nghệ &amp; linh kiện sửa chữa — sạc, cáp, pin, màn hình, RAM, bàn phím &amp; cảnh báo tồn kho
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (state.parts[0]) {
                setRestockTarget(state.parts[0]);
                setRestockQty(5);
                setRestockCost(state.parts[0].costPrice);
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 transition-colors whitespace-nowrap"
          >
            <PackagePlus className="h-3.5 w-3.5" />
            <span>Nhập hàng</span>
          </button>

          <input
            ref={csvInputRef}
            type="file"
            accept=".csv"
            className="hidden"
            onChange={handleImportCsv}
          />
          <button
            type="button"
            onClick={() => csvInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131c2b] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Nhập từ CSV</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131c2b] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Xuất Excel</span>
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131c2b] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Thêm mặt hàng mới</span>
          </button>

          <button
            type="button"
            onClick={() => setShowHistoryModal(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131c2b] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <History className="h-3.5 w-3.5" />
            <span>Lịch sử nhập xuất</span>
          </button>
        </div>
      </div>

      {/* 4 KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <div className="rounded-xl border border-emerald-500/35 bg-white dark:bg-[#111927] p-4">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Boxes className="h-4 w-4 text-amber-400" />
            <span>Mã mặt hàng trong kho</span>
          </div>
          <div className="mt-2.5 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {state.parts.length}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Danh mục phụ kiện &amp; linh kiện quản lý
          </div>
        </div>

        <div className="rounded-xl border border-sky-500/35 bg-white dark:bg-[#111927] p-4">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Hash className="h-4 w-4 text-sky-400" />
            <span>Tổng số lượng hàng</span>
          </div>
          <div className="mt-2.5 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {totalQty}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Cái / Bộ / Viên đang lưu kho
          </div>
        </div>

        <button
          type="button"
          onClick={() => setSelectedCategory(selectedCategory === 'LOW_STOCK' ? 'ALL' : 'LOW_STOCK')}
          className="text-left rounded-xl border border-amber-500/35 bg-white dark:bg-[#111927] p-4 hover:border-amber-400 transition-colors"
        >
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <AlertTriangle className="h-4 w-4 text-amber-400" />
            <span>Cảnh báo sắp hết</span>
          </div>
          <div className="mt-2.5 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {lowStockCount}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Số mã tồn ≤ mức tối thiểu
          </div>
        </button>

        <div className="rounded-xl border border-indigo-500/35 bg-white dark:bg-[#111927] p-4">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <DollarSign className="h-4 w-4 text-rose-400" />
            <span>Tổng giá trị vốn kho</span>
          </div>
          <div className="mt-2.5 text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {formatShortTrieu(totalValue)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
            {formatVnd(totalValue)} vốn lưu kho
          </div>
        </div>
      </div>

      {/* Device Folder Selector */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-500">
            <Folder className="h-4 w-4" />
            <span>THƯ MỤC DÒNG MÁY &amp; THIẾT BỊ (MÃ NÀO RA MÃ ĐÓ)</span>
          </div>
          <span className="text-[11px] text-slate-400">
            Chọn dòng máy để xem trọn bộ phụ kiện &amp; linh kiện tương thích
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedFolder('ALL')}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              selectedFolder === 'ALL'
                ? 'border-amber-500 bg-amber-500 text-slate-950 font-semibold'
                : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#162032] text-slate-600 dark:text-slate-300 hover:border-slate-600'
            }`}
          >
            <span>Tất cả dòng máy ({state.parts.length})</span>
          </button>

          {state.settings.deviceFolders.map((folder) => {
            const count = folderCounts[folder] || 0;
            const active = selectedFolder === folder;
            return (
              <button
                key={folder}
                type="button"
                onClick={() => setSelectedFolder(active ? 'ALL' : folder)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'border-amber-500 bg-amber-500/20 text-amber-400'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#162032] text-slate-600 dark:text-slate-300 hover:border-slate-600'
                }`}
              >
                <span>{folder}</span>
                {count > 0 && (
                  <span className="font-mono text-[10px] opacity-75 tabular-nums">{count}</span>
                )}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setShowAddFolder(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-dashed border-amber-500/50 px-2.5 py-1.5 text-xs font-medium text-amber-400 hover:bg-amber-500/10 whitespace-nowrap"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            <span>Thêm mục dòng máy</span>
          </button>
        </div>
      </div>

      {/* Category tabs & search */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedCategory('ALL')}
            className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              selectedCategory === 'ALL'
                ? 'border-slate-400 bg-slate-200 dark:bg-slate-800 text-slate-900 dark:text-white font-semibold'
                : 'border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Tất cả loại ({state.parts.length})
          </button>

          <button
            type="button"
            onClick={() => setSelectedCategory('LOW_STOCK')}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              selectedCategory === 'LOW_STOCK'
                ? 'border-amber-500 bg-amber-500/20 text-amber-400 font-semibold'
                : 'border-slate-200 dark:border-slate-800 text-amber-500 hover:border-amber-500/40'
            }`}
          >
            <AlertTriangle className="h-3 w-3" />
            <span>Sắp hết hàng ({lowStockCount})</span>
          </button>

          {state.settings.partCategories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(selectedCategory === cat ? 'ALL' : cat)}
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                selectedCategory === cat
                  ? 'border-amber-500 bg-amber-500/15 text-amber-400 font-semibold'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#162032] text-slate-600 dark:text-slate-300 hover:border-slate-600'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[240px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm tên phụ kiện, linh kiện, mã SKU, dòng máy..."
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-amber-500 focus:outline-none"
            />
          </div>
          {(selectedFolder !== 'ALL' || selectedCategory !== 'ALL' || searchQuery) && (
            <button
              type="button"
              onClick={() => {
                setSelectedFolder('ALL');
                setSelectedCategory('ALL');
                setSearchQuery('');
              }}
              className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white"
            >
              Xoá bộ lọc
            </button>
          )}
        </div>
      </div>

      {/* Main Inventory Table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Danh mục phụ kiện &amp; linh kiện ({filteredParts.length})
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Quản lý nhập xuất, tồn kho theo dòng máy, tự động gợi ý khi bán POS &amp; báo giá sửa chữa
            </p>
          </div>
        </div>

        {filteredParts.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400 space-y-2">
            <p>Không có mặt hàng nào khớp với điều kiện lọc hiện tại.</p>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Thêm mặt hàng đầu tiên</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-400 bg-slate-50/70 dark:bg-[#0e1523]">
                  <th className="py-3 px-4">MÃ SKU &amp; BARCODE</th>
                  <th className="py-3 px-4">TÊN MẶT HÀNG &amp; QUY CÁCH</th>
                  <th className="py-3 px-3">PHÂN LOẠI &amp; XUẤT XỨ</th>
                  <th className="py-3 px-3">DÒNG MÁY TƯƠNG THÍCH</th>
                  <th className="py-3 px-3">TỒN KHO HIỆN TẠI</th>
                  <th className="py-3 px-3 text-right">GIÁ VỐN NHẬP</th>
                  <th className="py-3 px-3 text-right">GIÁ SỈ / THỢ / LẺ</th>
                  <th className="py-3 px-4 text-right">THAO TÁC</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70 text-xs">
                {filteredParts.map((part) => {
                  const isOut = part.qty === 0;
                  const isLow = part.qty > 0 && part.qty <= part.minQty;
                  return (
                    <tr
                      key={part.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/35 transition-colors"
                    >
                      <td className="py-3 px-4 align-top">
                        <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                          {part.sku}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">{part.location}</div>
                      </td>
                      <td className="py-3 px-4 align-top">
                        <div className="flex items-start gap-2.5">
                          <PartIconBadge icon={part.icon} category={part.category} />
                          <div>
                            <div className="font-semibold text-slate-900 dark:text-white">
                              {part.name}
                            </div>
                            <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                              Barcode: {part.barcode}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3 align-top">
                        <div className="font-medium text-slate-700 dark:text-slate-200">
                          {part.category}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">{part.origin}</div>
                      </td>
                      <td className="py-3 px-3 align-top">
                        <div className="font-medium text-amber-500">
                          {part.compatibleFolders.join(', ')}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          Định mức tối thiểu: {part.minQty} {part.unit}
                        </div>
                      </td>
                      <td className="py-3 px-3 align-top">
                        {isOut ? (
                          <span className="inline-flex items-center rounded-md border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[11px] font-semibold text-rose-400">
                            HẾT HÀNG (0)
                          </span>
                        ) : isLow ? (
                          <span className="inline-flex items-center rounded-md border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-400 tabular-nums">
                            SẮP HẾT ({part.qty} {part.unit})
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-400 tabular-nums">
                            {part.qty} {part.unit}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 align-top text-right font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {formatVnd(part.costPrice)}
                      </td>
                      <td className="py-3 px-3 align-top text-right font-mono tabular-nums text-[11px] text-slate-400">
                        <div>Sỉ: {formatVnd(part.wholesalePrice)}</div>
                        <div>Thợ: {formatVnd(part.technicianPrice)}</div>
                        <div className="text-emerald-400 font-semibold">
                          Lẻ: {formatVnd(part.retailPrice)}
                        </div>
                      </td>
                      <td className="py-3 px-4 align-top text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            title="Nhập thêm hàng"
                            onClick={() => {
                              setRestockTarget(part);
                              setRestockQty(5);
                              setRestockCost(part.costPrice);
                            }}
                            className="rounded-lg bg-amber-500/15 px-2 py-1.5 text-[11px] font-semibold text-amber-400 hover:bg-amber-500 hover:text-slate-950 transition-colors"
                          >
                            + Nhập
                          </button>
                          <button
                            type="button"
                            title="Tạo mã QR kiểm kho (NV quét ĐT)"
                            onClick={() => setQrPart(part)}
                            className="rounded-lg border border-sky-500/40 bg-sky-500/10 p-1.5 text-sky-400 hover:bg-sky-500/20"
                          >
                            <QrCode className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Chỉnh sửa"
                            onClick={() => openEditModal(part)}
                            className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-slate-400 hover:text-slate-900 dark:hover:text-white"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Xoá mặt hàng"
                            onClick={() => deletePart(part.id)}
                            className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-slate-400 hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add Folder Modal */}
      <Modal
        open={showAddFolder}
        onClose={() => setShowAddFolder(false)}
        title="Thêm thư mục dòng máy mới"
        maxWidth="sm"
      >
        <form onSubmit={handleAddFolder} className="space-y-4 text-xs">
          <div>
            <label className="block font-medium text-slate-400 mb-1">
              Tên dòng máy / Thương hiệu
            </label>
            <input
              type="text"
              required
              placeholder="Ví dụ: ThinkPad X1, MacBook Air M3..."
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddFolder(false)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 font-medium"
            >
              Huỷ
            </button>
            <button
              type="submit"
              className="rounded-lg bg-amber-500 px-4 py-2 font-semibold text-slate-950 hover:bg-amber-400"
            >
              Thêm thư mục
            </button>
          </div>
        </form>
      </Modal>

      {/* Create / Edit Part Modal */}
      <Modal
        open={isAddModalVisible}
        onClose={closePartModal}
        title={editingPart ? 'Chỉnh sửa linh kiện / phụ kiện' : 'Thêm mặt hàng mới vào kho'}
        maxWidth="2xl"
      >
        <form onSubmit={handleSavePart} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-400 mb-1">Tên mặt hàng *</label>
              <input
                type="text"
                required
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="VD: Màn hình 14 FHD IPS 30P..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm focus:border-amber-500 focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-medium text-slate-400 mb-1">Mã SKU</label>
                <input
                  type="text"
                  value={formSku}
                  onChange={(e) => setFormSku(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono text-xs focus:border-amber-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-400 mb-1">Barcode</label>
                <input
                  type="text"
                  value={formBarcode}
                  onChange={(e) => setFormBarcode(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono text-xs focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block font-medium text-slate-400 mb-1">Phân loại</label>
              <select
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs focus:border-amber-500 focus:outline-none"
              >
                {state.settings.partCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-400 mb-1">Xuất xứ / Hãng</label>
              <input
                type="text"
                value={formOrigin}
                onChange={(e) => setFormOrigin(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs focus:border-amber-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-400 mb-1">Vị trí tủ / kệ</label>
              <select
                value={formLocation}
                onChange={(e) => setFormLocation(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs focus:border-amber-500 focus:outline-none"
              >
                {state.settings.cabinetLocations.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-slate-400 mb-1">Đơn vị tính</label>
              <input
                type="text"
                value={formUnit}
                onChange={(e) => setFormUnit(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs focus:border-amber-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-400 mb-1.5">
              Chọn biểu tượng (Icon) cho linh kiện
            </label>
            <PartIconPicker value={formIcon} onChange={setFormIcon} />
          </div>

          <div>
            <label className="block font-medium text-slate-400 mb-1.5">
              Dòng máy tương thích (chọn nhiều)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {state.settings.deviceFolders.map((f) => {
                const selected = formFolders.includes(f);
                return (
                  <button
                    key={f}
                    type="button"
                    onClick={() => toggleFolderSelection(f)}
                    className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                      selected
                        ? 'border-amber-500 bg-amber-500/20 text-amber-400'
                        : 'border-slate-300 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {f}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
            <div>
              <label className="block font-medium text-slate-400 mb-1">Tồn hiện tại</label>
              <input
                type="number"
                min={0}
                value={formQty}
                onChange={(e) => setFormQty(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 font-mono text-xs tabular-nums"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-400 mb-1">Định mức min</label>
              <input
                type="number"
                min={0}
                value={formMinQty}
                onChange={(e) => setFormMinQty(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 font-mono text-xs tabular-nums"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-400 mb-1">Giá vốn (đ)</label>
              <input
                type="number"
                min={0}
                step={1000}
                value={formCost}
                onChange={(e) => setFormCost(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 font-mono text-xs tabular-nums"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-400 mb-1">Giá sỉ (đ)</label>
              <input
                type="number"
                min={0}
                step={1000}
                value={formWholesale}
                onChange={(e) => setFormWholesale(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 font-mono text-xs tabular-nums"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-400 mb-1">Giá thợ (đ)</label>
              <input
                type="number"
                min={0}
                step={1000}
                value={formTechPrice}
                onChange={(e) => setFormTechPrice(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 font-mono text-xs tabular-nums"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-400 mb-1">Giá bán lẻ (đ)</label>
              <input
                type="number"
                min={0}
                step={1000}
                value={formRetail}
                onChange={(e) => setFormRetail(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 font-mono text-xs tabular-nums"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={closePartModal}
              className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 font-medium"
            >
              Huỷ
            </button>
            <button
              type="submit"
              className="rounded-lg bg-amber-500 px-5 py-2 font-semibold text-slate-950 hover:bg-amber-400"
            >
              {editingPart ? 'Lưu thay đổi' : 'Thêm mặt hàng'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Restock Modal */}
      <Modal
        open={!!restockTarget}
        onClose={() => setRestockTarget(null)}
        title="Nhập kho linh kiện / phụ kiện"
        subtitle={restockTarget ? `${restockTarget.sku} · ${restockTarget.name}` : undefined}
        maxWidth="md"
      >
        {restockTarget && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              restockPart(restockTarget.id, restockQty, restockCost, restockSupplier);
              setRestockTarget(null);
            }}
            className="space-y-4 text-xs"
          >
            <div>
              <label className="block font-medium text-slate-400 mb-1">Chọn mặt hàng</label>
              <select
                value={restockTarget.id}
                onChange={(e) => {
                  const found = state.parts.find((p) => p.id === e.target.value);
                  if (found) {
                    setRestockTarget(found);
                    setRestockCost(found.costPrice);
                  }
                }}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
              >
                {state.parts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.sku} — {p.name} (Tồn: {p.qty})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium text-slate-400 mb-1">Số lượng nhập</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={restockQty}
                  onChange={(e) => setRestockQty(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-400 mb-1">Đơn giá nhập (đ)</label>
                <input
                  type="number"
                  min={0}
                  step={1000}
                  required
                  value={restockCost}
                  onChange={(e) => setRestockCost(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 font-mono text-sm tabular-nums"
                />
              </div>
            </div>
            <div>
              <label className="block font-medium text-slate-400 mb-1">Nhà cung cấp</label>
              <input
                type="text"
                value={restockSupplier}
                onChange={(e) => setRestockSupplier(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
              />
            </div>
            <div className="flex items-center justify-between rounded-lg bg-slate-100 dark:bg-slate-900 px-3 py-2.5">
              <span>Thành tiền nhập:</span>
              <span className="font-mono font-bold text-amber-500 tabular-nums">
                {formatVnd(restockQty * restockCost)}
              </span>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRestockTarget(null)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 font-medium"
              >
                Huỷ
              </button>
              <button
                type="submit"
                className="rounded-lg bg-amber-500 px-4 py-2 font-semibold text-slate-950 hover:bg-amber-400"
              >
                Xác nhận nhập
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Inbound History Modal */}
      <Modal
        open={showHistoryModal}
        onClose={() => setShowHistoryModal(false)}
        title="Lịch sử phiếu nhập linh kiện & phụ kiện"
        maxWidth="2xl"
      >
        <div className="space-y-2 text-xs">
          {partReceipts.length === 0 ? (
            <p className="text-slate-400 py-6 text-center">Chưa có phiếu nhập linh kiện nào.</p>
          ) : (
            partReceipts.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 p-3"
              >
                <div>
                  <div className="font-mono font-semibold text-amber-400">
                    {r.code} · {r.supplier}
                  </div>
                  <div className="text-slate-700 dark:text-slate-200 mt-0.5">{r.summary}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {formatDateTime(r.createdAt)} · {r.staffName}
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <div className="font-semibold text-emerald-400">{formatVnd(r.totalCost)}</div>
                  <div className="text-[11px] text-slate-400">SL: {r.totalQty}</div>
                </div>
              </div>
            ))
          )}
        </div>
      </Modal>

      <InventoryQrModal
        open={!!qrPart}
        onClose={() => setQrPart(null)}
        part={qrPart}
        onPreviewInventoryQr={onPreviewInventoryQr}
      />
    </div>
  );
};
