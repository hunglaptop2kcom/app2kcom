import React, { useState } from 'react';
import {
  BarChart3,
  Download,
  Plus,
  Trash2,
  History,
  UserCheck,
  Building2,
  FolderCog,
  Laptop,
  Cpu,
  RotateCcw,
} from 'lucide-react';
import { CatalogDevicePreset, DeviceKind, NavTab, StaffMember } from '../../types/erp';
import { useErpStore } from '../../store/useErpStore';
import { downloadCsv, formatDateTime, formatVnd } from '../../utils/format';
import { getEffectiveHardwarePresets, HARDWARE_QUICK_PRESETS } from '../../data/hardwarePresets';
import { AdminBackupTelegramSection } from './AdminBackupTelegramSection';

export const SystemViews: React.FC<{ tab: NavTab }> = ({ tab }) => {
  const {
    state,
    updateSettings,
    addPart,
    deletePart,
    addStaff,
    updateStaff,
    notify,
  } = useErpStore();

  const [newItemText, setNewItemText] = useState('');
  const [newCabinetText, setNewCabinetText] = useState('');
  const [newBranchText, setNewBranchText] = useState('');
  const [logSearch, setLogSearch] = useState('');

  // Catalog model preset add form
  const [catKind, setCatKind] = useState<DeviceKind>('laptop');
  const [catBrand, setCatBrand] = useState('DELL');
  const [catModel, setCatModel] = useState('');
  const [catCategory, setCatCategory] = useState('Văn phòng & Học tập');
  const [catCpu, setCatCpu] = useState('');
  const [catRam, setCatRam] = useState('16GB DDR4');
  const [catStorage, setCatStorage] = useState('512GB NVMe');
  const [catExtra, setCatExtra] = useState('15.6" FHD IPS');
  const [catCost, setCatCost] = useState(8000000);
  const [catRetail, setCatRetail] = useState(10500000);

  // Quick part add form
  const [partSku, setPartSku] = useState('');
  const [partName, setPartName] = useState('');
  const [partCategory, setPartCategory] = useState(state.settings.partCategories[0] || 'RAM Laptop / PC');
  const [partFolder, setPartFolder] = useState(state.settings.deviceFolders[0] || 'Chung nhiều dòng');
  const [partQty, setPartQty] = useState(5);
  const [partCost, setPartCost] = useState(350000);
  const [partRetail, setPartRetail] = useState(550000);
  const [catalogSearch, setCatalogSearch] = useState('');

  // Business model form
  const [storeName, setStoreName] = useState(state.settings.storeName);
  const [subtitle, setSubtitle] = useState(state.settings.subtitle);
  const [phone, setPhone] = useState(state.settings.phone);
  const [address, setAddress] = useState(state.settings.address);
  const [taxRate, setTaxRate] = useState(state.settings.taxRatePercent);

  // Staff form
  const [stName, setStName] = useState('');
  const [stRole, setStRole] = useState<StaffMember['role']>('Kỹ thuật viên');
  const [stPhone, setStPhone] = useState('');
  const [stSpec, setStSpec] = useState('');

  if (tab === 'reports') {
    const retailRev = state.orders.reduce((s, o) => s + o.total, 0);
    const retailCost = state.orders.reduce(
      (s, o) => s + o.items.reduce((is, i) => is + i.unitCost * i.qty, 0),
      0
    );
    const completedRepairs = state.repairs.filter((r) => r.outcome === 'completed');
    const repairRev = completedRepairs.reduce((s, r) => s + r.paidAmount, 0);
    const repairPartsCost = completedRepairs.reduce(
      (s, r) => s + r.partsUsed.reduce((ps, p) => ps + p.unitCost * p.qty, 0),
      0
    );
    const expenseSum = state.expenses.reduce((s, e) => s + e.amount, 0);
    const netProfit = retailRev - retailCost + (repairRev - repairPartsCost) - expenseSum;
    const maxVal = Math.max(retailRev, repairRev, netProfit, 1);

    const techStats = state.staff
      .filter((s) => s.role === 'Kỹ thuật viên')
      .map((tech) => {
        const tickets = completedRepairs.filter((r) => r.technician === tech.name);
        const rev = tickets.reduce((s, r) => s + r.paidAmount, 0);
        return { name: tech.name, count: tickets.length, revenue: rev };
      });

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
              Báo cáo Doanh thu &amp; Hiệu suất
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Tổng hợp số liệu thực tế từ POS, Xuất kho máy và Quy trình sửa chữa
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              downloadCsv(
                'bao-cao-tai-chinh-2kcom.csv',
                ['Hạng mục', 'Giá trị (VND)'],
                [
                  ['Doanh thu bán hàng (POS & Máy)', retailRev],
                  ['Giá vốn bán hàng', retailCost],
                  ['Doanh thu dịch vụ sửa chữa', repairRev],
                  ['Giá vốn linh kiện sửa chữa', repairPartsCost],
                  ['Chi phí vận hành / vật tư', expenseSum],
                  ['Lợi nhuận ròng', netProfit],
                ]
              );
              notify('Đã xuất báo cáo tài chính CSV');
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Xuất báo cáo CSV</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Revenue Breakdown Chart */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-5 space-y-4">
            <h2 className="text-sm font-semibold flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-amber-400" />
              <span>Cơ cấu Doanh thu &amp; Lợi nhuận</span>
            </h2>
            <div className="space-y-3 text-xs">
              {[
                { label: 'Doanh thu Sửa chữa', val: repairRev, color: 'bg-sky-500' },
                { label: 'Doanh thu Bán hàng (POS & Máy)', val: retailRev, color: 'bg-emerald-500' },
                { label: 'Chi phí Linh kiện & Vận hành', val: retailCost + repairPartsCost + expenseSum, color: 'bg-rose-500' },
                { label: 'Lợi nhuận ròng sau chi phí', val: Math.max(0, netProfit), color: 'bg-amber-500' },
              ].map((row) => (
                <div key={row.label} className="space-y-1">
                  <div className="flex justify-between">
                    <span className="text-slate-400">{row.label}</span>
                    <span className="font-mono font-semibold tabular-nums">{formatVnd(row.val)}</span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${row.color}`}
                      style={{ width: `${Math.min(100, Math.round((row.val / maxVal) * 100))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Technician Performance */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-5 space-y-4">
            <h2 className="text-sm font-semibold flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-emerald-400" />
              <span>Hiệu suất Kỹ thuật viên</span>
            </h2>
            <div className="space-y-2.5 text-xs">
              {techStats.map((t) => (
                <div
                  key={t.name}
                  className="flex items-center justify-between rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#152033] p-3"
                >
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white">{t.name}</div>
                    <div className="text-[11px] text-slate-400 tabular-nums">
                      Hoàn thành {t.count} phiếu sửa
                    </div>
                  </div>
                  <div className="font-mono font-bold text-emerald-400 tabular-nums">
                    {formatVnd(t.revenue)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (tab === 'catalog-admin') {
    const addFolder = () => {
      const val = newItemText.trim();
      if (!val) return;
      if (!state.settings.deviceFolders.includes(val)) {
        updateSettings({ deviceFolders: [...state.settings.deviceFolders, val] });
      }
      setNewItemText('');
    };
    const addCat = () => {
      const val = newItemText.trim();
      if (!val) return;
      if (!state.settings.partCategories.includes(val)) {
        updateSettings({ partCategories: [...state.settings.partCategories, val] });
      }
      setNewItemText('');
    };
    const addCabinet = () => {
      const val = newCabinetText.trim();
      if (!val) return;
      if (!state.settings.cabinetLocations.includes(val)) {
        updateSettings({ cabinetLocations: [...state.settings.cabinetLocations, val] });
      }
      setNewCabinetText('');
    };
    const addBranch = () => {
      const val = newBranchText.trim();
      if (!val) return;
      if (!state.settings.branches.includes(val)) {
        updateSettings({ branches: [...state.settings.branches, val] });
      }
      setNewBranchText('');
    };

    const effectivePresets = getEffectiveHardwarePresets(state.settings);
    const q = catalogSearch.trim().toLowerCase();
    const visiblePresets = effectivePresets.filter((p) => {
      if (!q) return true;
      return `${p.kind} ${p.brand} ${p.model} ${p.category} ${p.specs}`.toLowerCase().includes(q);
    });
    const visibleParts = state.parts.filter((p) => {
      if (!q) return true;
      return `${p.sku} ${p.name} ${p.category} ${p.compatibleFolders.join(' ')}`.toLowerCase().includes(q);
    });
    const hiddenCount = (state.settings.hiddenPresetIds || []).length;

    const handleAddModelPreset = (e: React.FormEvent) => {
      e.preventDefault();
      if (!catModel.trim()) {
        notify('Vui lòng nhập tên dòng máy', 'error');
        return;
      }
      const specsText = [catCpu.trim(), catRam.trim(), catStorage.trim(), catExtra.trim()]
        .filter(Boolean)
        .join(' / ');
      const newPreset: CatalogDevicePreset = {
        id: `cat_${Date.now().toString(36)}`,
        kind: catKind,
        category:
          catCategory.trim() ||
          (catKind === 'pc'
            ? 'PC Lắp ráp'
            : catKind === 'printer'
            ? 'Máy in Laser / Phun màu'
            : catKind === 'camera'
            ? 'Camera WiFi / IP'
            : 'Laptop'),
        tier: 'Tự tạo',
        label: `${catBrand.trim()} ${catModel.trim()} (${catCpu.trim() || specsText})`,
        brand: catBrand.trim().toUpperCase() || 'CUSTOM',
        model: catModel.trim(),
        cpu: catCpu.trim() || 'Tuỳ chọn',
        ram: catRam.trim() || (catKind === 'printer' ? 'Khổ A4 · USB/WiFi' : catKind === 'camera' ? 'WiFi / IP PoE' : '16GB'),
        storage: catStorage.trim() || (catKind === 'printer' ? 'Mực chuẩn' : catKind === 'camera' ? 'MicroSD / NVR' : '512GB NVMe'),
        gpuOrScreen: catExtra.trim() || 'Chuẩn',
        specs: specsText || catModel.trim(),
        costPrice: Math.max(0, Number(catCost) || 0),
        retailPrice: Math.max(0, Number(catRetail) || 0),
        warrantyMonths: catKind === 'camera' ? 24 : catKind === 'printer' ? 12 : 6,
      };
      updateSettings({
        customHardwarePresets: [...(state.settings.customHardwarePresets || []), newPreset],
      });
      setCatModel('');
      setCatCpu('');
      notify(`Đã thêm dòng máy "${newPreset.brand} ${newPreset.model}" vào Catalog`);
    };

    const handleDeleteModelPreset = (presetId: string) => {
      const isBuiltIn = HARDWARE_QUICK_PRESETS.some((p) => p.id === presetId);
      if (isBuiltIn) {
        const hidden = state.settings.hiddenPresetIds || [];
        if (!hidden.includes(presetId)) {
          updateSettings({ hiddenPresetIds: [...hidden, presetId] });
        }
      } else {
        updateSettings({
          customHardwarePresets: (state.settings.customHardwarePresets || []).filter(
            (p) => p.id !== presetId
          ),
        });
      }
      notify('Đã xoá dòng máy khỏi danh mục Catalog', 'info');
    };

    const handleQuickAddPart = (e: React.FormEvent) => {
      e.preventDefault();
      if (!partName.trim()) {
        notify('Vui lòng nhập tên linh kiện', 'error');
        return;
      }
      const cleanSku =
        partSku.trim().toUpperCase() || `LK-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
      addPart({
        sku: cleanSku,
        barcode: `893${Date.now().toString().slice(-8)}`,
        name: partName.trim(),
        category: partCategory || 'Linh kiện khác',
        compatibleFolders: partFolder ? [partFolder] : ['Chung nhiều dòng'],
        origin: 'Chính hãng / OEM',
        qty: Math.max(0, Number(partQty) || 0),
        minQty: 2,
        unit: 'Cái',
        location: state.settings.cabinetLocations[0] || 'Kệ A1',
        costPrice: Math.max(0, Number(partCost) || 0),
        wholesalePrice: Math.max(0, Number(partCost) || 0),
        technicianPrice: Math.round(Math.max(0, Number(partRetail) || 0) * 0.85),
        retailPrice: Math.max(0, Number(partRetail) || 0),
      });
      setPartSku('');
      setPartName('');
    };

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight flex items-center gap-2">
              <FolderCog className="h-5 w-5 text-amber-400" />
              <span>Quản trị danh mục Dòng máy &amp; Linh kiện</span>
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Thêm hoặc xoá trực tiếp thư mục dòng máy, mẫu Laptop/PC Catalog, phân loại linh kiện, mã linh kiện kho và kệ tủ
            </p>
          </div>
          <input
            type="text"
            value={catalogSearch}
            onChange={(e) => setCatalogSearch(e.target.value)}
            placeholder="Lọc nhanh dòng máy / linh kiện..."
            className="w-full sm:w-64 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111927] px-3 py-2 text-xs"
          />
        </div>

        {/* 1. Folder & Category tags */}
        <div className="flex flex-wrap gap-2 text-xs">
          <input
            type="text"
            value={newItemText}
            onChange={(e) => setNewItemText(e.target.value)}
            placeholder="Nhập tên thư mục dòng máy hoặc phân loại linh kiện mới..."
            className="flex-1 min-w-[240px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111927] px-3 py-2"
          />
          <button
            type="button"
            onClick={addFolder}
            className="rounded-lg bg-amber-500 px-3.5 py-2 font-semibold text-slate-950 hover:bg-amber-400"
          >
            + Thêm Dòng máy (Thư mục)
          </button>
          <button
            type="button"
            onClick={addCat}
            className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 font-medium hover:border-amber-500"
          >
            + Thêm Loại linh kiện
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-3">
            <h2 className="font-semibold text-sm">Thư mục dòng máy ({state.settings.deviceFolders.length})</h2>
            <div className="flex flex-wrap gap-1.5">
              {state.settings.deviceFolders.map((f) => (
                <span
                  key={f}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#152033] px-2.5 py-1"
                >
                  <span>{f}</span>
                  <button
                    type="button"
                    onClick={() =>
                      updateSettings({
                        deviceFolders: state.settings.deviceFolders.filter((x) => x !== f),
                      })
                    }
                    title={`Xoá ${f}`}
                    className="text-slate-400 hover:text-rose-400"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-3">
            <h2 className="font-semibold text-sm">Phân loại linh kiện ({state.settings.partCategories.length})</h2>
            <div className="flex flex-wrap gap-1.5">
              {state.settings.partCategories.map((c) => (
                <span
                  key={c}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#152033] px-2.5 py-1"
                >
                  <span>{c}</span>
                  <button
                    type="button"
                    onClick={() =>
                      updateSettings({
                        partCategories: state.settings.partCategories.filter((x) => x !== c),
                      })
                    }
                    title={`Xoá ${c}`}
                    className="text-slate-400 hover:text-rose-400"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-semibold text-sm">Kệ / Tủ chứa linh kiện ({state.settings.cabinetLocations.length})</h2>
            </div>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={newCabinetText}
                onChange={(e) => setNewCabinetText(e.target.value)}
                placeholder="VD: Kệ D1 - Màn hình"
                className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-2.5 py-1.5"
              />
              <button
                type="button"
                onClick={addCabinet}
                className="rounded-lg bg-slate-800 dark:bg-slate-700 px-3 py-1.5 font-semibold text-white hover:bg-amber-500 hover:text-slate-950"
              >
                + Kệ
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {state.settings.cabinetLocations.map((loc) => (
                <span
                  key={loc}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#152033] px-2.5 py-1"
                >
                  <span>{loc}</span>
                  <button
                    type="button"
                    onClick={() =>
                      updateSettings({
                        cabinetLocations: state.settings.cabinetLocations.filter((x) => x !== loc),
                      })
                    }
                    className="text-slate-400 hover:text-rose-400"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-3">
            <h2 className="font-semibold text-sm">Chi nhánh cửa hàng ({state.settings.branches.length})</h2>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={newBranchText}
                onChange={(e) => setNewBranchText(e.target.value)}
                placeholder="VD: Chi nhánh Gò Vấp"
                className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-2.5 py-1.5"
              />
              <button
                type="button"
                onClick={addBranch}
                className="rounded-lg bg-slate-800 dark:bg-slate-700 px-3 py-1.5 font-semibold text-white hover:bg-amber-500 hover:text-slate-950"
              >
                + CN
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {state.settings.branches.map((br) => (
                <span
                  key={br}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#152033] px-2.5 py-1"
                >
                  <span>{br}</span>
                  <button
                    type="button"
                    onClick={() =>
                      updateSettings({
                        branches: state.settings.branches.filter((x) => x !== br),
                      })
                    }
                    className="text-slate-400 hover:text-rose-400"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* 2. Catalog Laptop & PC Models Add / Delete */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-semibold text-sm flex items-center gap-2">
                <Laptop className="h-4 w-4 text-amber-400" />
                <span>Danh mục Dòng máy Catalog (Laptop / PC / Máy in / Camera) ({visiblePresets.length})</span>
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Các mẫu tại đây hiển thị ngay khi Nhập hàng, Lắp ráp PC hoặc chọn cấu hình nhanh trong Kho máy
              </p>
            </div>
            {hiddenCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  updateSettings({ hiddenPresetIds: [] });
                  notify('Đã khôi phục toàn bộ mẫu máy Catalog mặc định');
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 py-1.5 font-medium text-sky-300 hover:bg-sky-500/20"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Khôi phục {hiddenCount} mẫu mặc định đã ẩn</span>
              </button>
            )}
          </div>

          <form
            onSubmit={handleAddModelPreset}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] p-3"
          >
            <select
              value={catKind}
              onChange={(e) => setCatKind(e.target.value as DeviceKind)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2"
            >
              <option value="laptop">Laptop</option>
              <option value="pc">PC Lắp ráp</option>
              <option value="printer">Máy in</option>
              <option value="camera">Camera</option>
            </select>
            <input
              type="text"
              value={catBrand}
              onChange={(e) => setCatBrand(e.target.value)}
              placeholder="Hãng (DELL, CANON, EZVIZ...)"
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2"
            />
            <input
              type="text"
              required
              value={catModel}
              onChange={(e) => setCatModel(e.target.value)}
              placeholder="Tên dòng máy * (VD: Latitude 5430 / LBP 2900)"
              className="lg:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2"
            />
            <input
              type="text"
              value={catCategory}
              onChange={(e) => setCatCategory(e.target.value)}
              placeholder="Nhóm phân khúc"
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2"
            />
            <input
              type="text"
              value={catCpu}
              onChange={(e) => setCatCpu(e.target.value)}
              placeholder={
                catKind === 'printer'
                  ? 'Công nghệ in (Laser / Phun)'
                  : catKind === 'camera'
                  ? 'Độ nét (3MP / 4MP ColorVu)'
                  : 'CPU (VD: Core i5-1245U)'
              }
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2"
            />
            <input
              type="text"
              value={catRam}
              onChange={(e) => setCatRam(e.target.value)}
              placeholder={
                catKind === 'printer'
                  ? 'Khổ & Kết nối (A4 / WiFi)'
                  : catKind === 'camera'
                  ? 'Kiểu (WiFi 360 / IP PoE)'
                  : 'RAM (VD: 16GB DDR4)'
              }
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2"
            />
            <input
              type="text"
              value={catStorage}
              onChange={(e) => setCatStorage(e.target.value)}
              placeholder={
                catKind === 'printer'
                  ? 'Mã mực (12A / TN-2385)'
                  : catKind === 'camera'
                  ? 'Lưu trữ (MicroSD / NVR)'
                  : 'SSD (VD: 512GB NVMe)'
              }
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2"
            />
            <input
              type="text"
              value={catExtra}
              onChange={(e) => setCatExtra(e.target.value)}
              placeholder="Màn / VGA / Tốc độ / Hồng ngoại"
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2"
            />
            <input
              type="number"
              min={0}
              step={100000}
              value={catCost}
              onChange={(e) => setCatCost(Number(e.target.value))}
              placeholder="Giá vốn"
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 font-mono"
            />
            <input
              type="number"
              min={0}
              step={100000}
              value={catRetail}
              onChange={(e) => setCatRetail(Number(e.target.value))}
              placeholder="Giá bán"
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 font-mono"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1 rounded-lg bg-amber-500 px-3 py-2 font-semibold text-slate-950 hover:bg-amber-400"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Thêm dòng máy</span>
            </button>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 max-h-[320px] overflow-y-auto pr-1">
            {visiblePresets.map((p) => (
              <div
                key={p.id}
                className="flex items-start justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0e1523] p-2.5"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                        p.kind === 'pc'
                          ? 'bg-sky-500/20 text-sky-400'
                          : p.kind === 'printer'
                          ? 'bg-emerald-500/20 text-emerald-400'
                          : p.kind === 'camera'
                          ? 'bg-indigo-500/20 text-indigo-400'
                          : 'bg-amber-500/20 text-amber-400'
                      }`}
                    >
                      {p.kind}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-white truncate">
                      {p.brand} {p.model}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 truncate mt-0.5">{p.specs}</div>
                  <div className="text-[10px] font-mono text-emerald-400 mt-0.5">
                    Vốn {formatVnd(p.costPrice)} · Bán {formatVnd(p.retailPrice)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteModelPreset(p.id)}
                  title={`Xoá ${p.model}`}
                  className="shrink-0 rounded-md p-1.5 text-slate-400 hover:text-rose-400 hover:bg-rose-500/10"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* 3. Parts Catalog Quick Add / Delete */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-4 text-xs">
          <div>
            <h2 className="font-semibold text-sm flex items-center gap-2">
              <Cpu className="h-4 w-4 text-emerald-400" />
              <span>Danh mục Linh kiện &amp; Phụ kiện trong Kho ({visibleParts.length})</span>
            </h2>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Thêm nhanh hoặc xoá bớt mã linh kiện dùng trong sửa chữa, lắp ráp PC và bán lẻ POS
            </p>
          </div>

          <form
            onSubmit={handleQuickAddPart}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] p-3"
          >
            <input
              type="text"
              value={partSku}
              onChange={(e) => setPartSku(e.target.value)}
              placeholder="Mã SKU (tự sinh nếu trống)"
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 font-mono"
            />
            <input
              type="text"
              required
              value={partName}
              onChange={(e) => setPartName(e.target.value)}
              placeholder="Tên linh kiện * (VD: SSD NVMe 512G)"
              className="lg:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2"
            />
            <select
              value={partCategory}
              onChange={(e) => setPartCategory(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2"
            >
              {state.settings.partCategories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              value={partFolder}
              onChange={(e) => setPartFolder(e.target.value)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2"
            >
              {state.settings.deviceFolders.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="number"
                min={0}
                value={partQty}
                onChange={(e) => setPartQty(Number(e.target.value))}
                placeholder="SL"
                title="Số lượng tồn"
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-2 font-mono"
              />
              <input
                type="number"
                min={0}
                step={10000}
                value={partRetail}
                onChange={(e) => setPartRetail(Number(e.target.value))}
                placeholder="Giá bán"
                title="Giá bán lẻ"
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-2 font-mono"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 font-semibold text-white hover:bg-emerald-500"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Thêm LK</span>
            </button>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 max-h-[300px] overflow-y-auto pr-1">
            {visibleParts.map((part) => (
              <div
                key={part.id}
                className="flex items-start justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0e1523] p-2.5"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 dark:text-white truncate">
                    {part.name}
                  </div>
                  <div className="text-[11px] font-mono text-amber-400">
                    {part.sku} · {part.category}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    Tồn: <strong>{part.qty}</strong> {part.unit} · Bán: {formatVnd(part.retailPrice)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => deletePart(part.id)}
                  title={`Xoá ${part.name}`}
                  className="shrink-0 rounded-md p-1.5 text-slate-400 hover:text-rose-400 hover:bg-rose-500/10"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (tab === 'business-model') {
    return (
      <div className="space-y-5 max-w-2xl">
        <div>
          <h1 className="text-xl font-bold tracking-tight flex items-center gap-2">
            <Building2 className="h-5 w-5 text-amber-400" />
            <span>Mô hình kinh doanh &amp; Thuế</span>
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Cấu hình thông tin cửa hàng hiển thị trên phiếu biên nhận, hóa đơn POS và mức thuế suất
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            updateSettings({
              storeName,
              subtitle,
              phone,
              address,
              taxRatePercent: Number(taxRate),
            });
          }}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-5 space-y-4 text-xs"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-400 mb-1">Tên thương hiệu</label>
              <input
                type="text"
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-3 py-2"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-400 mb-1">Mô tả ngắn</label>
              <input
                type="text"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-3 py-2"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-slate-400 mb-1">Số Hotline in hóa đơn</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="block font-medium text-slate-400 mb-1">Thuế bán hàng VAT (%)</label>
              <input
                type="number"
                min={0}
                max={30}
                step={0.5}
                value={taxRate}
                onChange={(e) => setTaxRate(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-3 py-2 font-mono tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-400 mb-1">Địa chỉ cửa hàng</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-3 py-2"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              className="rounded-lg bg-amber-500 px-5 py-2 font-semibold text-slate-950 hover:bg-amber-400"
            >
              Lưu cấu hình
            </button>
          </div>
        </form>
      </div>
    );
  }

  if (tab === 'activity-log') {
    const filteredLogs = state.logs.filter((l) =>
      `${l.actor} ${l.module} ${l.action} ${l.detail}`
        .toLowerCase()
        .includes(logSearch.trim().toLowerCase())
    );
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold tracking-tight flex items-center gap-2">
              <History className="h-5 w-5 text-sky-400" />
              <span>Nhật ký thao tác hệ thống ({filteredLogs.length})</span>
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Ghi nhận tự động mọi thao tác nhập xuất kho, thanh toán POS và tiếp nhận sửa chữa
            </p>
          </div>
          <input
            type="text"
            value={logSearch}
            onChange={(e) => setLogSearch(e.target.value)}
            placeholder="Lọc nhật ký..."
            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#111927] px-3 py-2 text-xs w-64"
          />
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] divide-y divide-slate-200/70 dark:divide-slate-800/70 text-xs">
          {filteredLogs.map((l) => (
            <div key={l.id} className="flex flex-wrap items-center justify-between gap-2 p-3.5">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-amber-400">{l.module}</span>
                  <span className="text-slate-400">·</span>
                  <span className="font-medium text-slate-900 dark:text-white">{l.action}</span>
                </div>
                <div className="text-slate-500 dark:text-slate-300 mt-0.5">{l.detail}</div>
              </div>
              <div className="text-right text-[11px] text-slate-400">
                <div>{l.actor}</div>
                <div className="font-mono tabular-nums">{formatDateTime(l.timestamp)}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (tab === 'staff') {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="text-xl font-bold tracking-tight flex items-center gap-2">
            <UserCheck className="h-5 w-5 text-emerald-400" />
            <span>Nhân viên &amp; Kỹ thuật viên</span>
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Quản lý danh sách nhân sự bán hàng, thủ kho và kỹ thuật viên phụ trách phiếu sửa chữa
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!stName.trim()) return;
              addStaff({
                name: stName.trim(),
                role: stRole,
                phone: stPhone.trim(),
                active: true,
                specialty: stSpec.trim() || 'Đa năng',
              });
              setStName('');
              setStPhone('');
              setStSpec('');
            }}
            className="lg:col-span-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-5 space-y-3 text-xs"
          >
            <h2 className="text-sm font-semibold flex items-center gap-1.5">
              <Plus className="h-4 w-4 text-amber-400" />
              <span>Thêm nhân sự mới</span>
            </h2>
            <div>
              <label className="block text-slate-400 mb-1">Họ tên *</label>
              <input
                type="text"
                required
                value={stName}
                onChange={(e) => setStName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-3 py-2"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Vai trò</label>
              <select
                value={stRole}
                onChange={(e) => setStRole(e.target.value as StaffMember['role'])}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-3 py-2"
              >
                <option value="Kỹ thuật viên">Kỹ thuật viên</option>
                <option value="Bán hàng">Bán hàng</option>
                <option value="Thủ kho">Thủ kho</option>
                <option value="Quản trị hệ thống">Quản trị hệ thống</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Số điện thoại</label>
              <input
                type="text"
                value={stPhone}
                onChange={(e) => setStPhone(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-3 py-2 font-mono"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Chuyên môn</label>
              <input
                type="text"
                value={stSpec}
                onChange={(e) => setStSpec(e.target.value)}
                placeholder="Mainboard, Màn hình, POS..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-3 py-2"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-lg bg-amber-500 py-2.5 font-semibold text-slate-950"
            >
              Thêm nhân viên
            </button>
          </form>

          <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {state.staff.map((s) => (
              <div
                key={s.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-4 space-y-2 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-sm text-slate-900 dark:text-white">{s.name}</div>
                    <div className="text-amber-400 font-medium">{s.role}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => updateStaff(s.id, { active: !s.active })}
                    className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                      s.active
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-400'
                        : 'border-slate-500/40 bg-slate-500/15 text-slate-400'
                    }`}
                  >
                    {s.active ? 'Đang làm việc' : 'Tạm nghỉ'}
                  </button>
                </div>
                <div className="text-slate-400">Chuyên môn: {s.specialty}</div>
                <div className="font-mono text-slate-400">SĐT: {s.phone || '—'}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // system-admin: Telegram Admin Config + Scheduled Server & Google Drive Backups
  return <AdminBackupTelegramSection />;
};
