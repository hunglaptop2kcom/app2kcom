import React, { useMemo, useState } from 'react';
import { PackagePlus, Laptop, Boxes, History, Cpu, Plus, Minus, Trash2 } from 'lucide-react';
import { DeviceItem, DeviceKind } from '../../types/erp';
import { useErpStore } from '../../store/useErpStore';
import { formatDateTime, formatVnd } from '../../utils/format';
import { getEffectiveHardwarePresets } from '../../data/hardwarePresets';
import { QuickSpecPicker } from '../common/QuickSpecPicker';

function generateQuickSerial(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
  const stamp = new Date().toISOString().slice(2, 10).replace(/-/g, '');
  return `${prefix}-${stamp}-${rand}`;
}

export const InboundView: React.FC = () => {
  const { state, addDevice, assemblePcFromParts, restockPart } = useErpStore();
  const [tab, setTab] = useState<'part' | 'device' | 'assemble-pc'>('part');

  // Part restock state
  const [selectedPartId, setSelectedPartId] = useState(state.parts[0]?.id || '');
  const [partQty, setPartQty] = useState(5);
  const [partCost, setPartCost] = useState(state.parts[0]?.costPrice || 0);
  const [partSupplier, setPartSupplier] = useState('Linh Kiện Laptop Sài Gòn');

  // Device inbound state
  const [kind, setKind] = useState<DeviceKind>('laptop');
  const [brand, setBrand] = useState('DELL');
  const [model, setModel] = useState('');
  const [specs, setSpecs] = useState('');
  const [imei, setImei] = useState('');
  const [costPrice, setCostPrice] = useState(7500000);
  const [retailPrice, setRetailPrice] = useState(9900000);
  const [supplier, setSupplier] = useState('Kho Sỉ Thành Phát');

  // PC Assembly state (build PC from inventory parts)
  const [pcBrand, setPcBrand] = useState('2KCom Build');
  const [pcModel, setPcModel] = useState('PC Lắp Ráp Văn Phòng');
  const [pcSerial, setPcSerial] = useState(() => generateQuickSerial('PC'));
  const [pcCondition, setPcCondition] = useState<DeviceItem['condition']>('Mới 100%');
  const [pcWarranty, setPcWarranty] = useState(12);
  const [pcRetailOverride, setPcRetailOverride] = useState<string>('');
  const [pcPartSearch, setPcPartSearch] = useState('');
  const [pcSelectedParts, setPcSelectedParts] = useState<{ partId: string; qty: number }[]>([]);

  const pcCandidateParts = useMemo(() => {
    const q = pcPartSearch.trim().toLowerCase();
    return state.parts.filter((p) => {
      if (!q) return true;
      return `${p.sku} ${p.name} ${p.category}`.toLowerCase().includes(q);
    });
  }, [state.parts, pcPartSearch]);

  const pcAssemblySummary = useMemo(() => {
    let totalCost = 0;
    const specParts: string[] = [];
    const lines = pcSelectedParts
      .map((item) => {
        const part = state.parts.find((p) => p.id === item.partId);
        if (!part) return null;
        totalCost += part.costPrice * item.qty;
        specParts.push(item.qty > 1 ? `${part.name} x${item.qty}` : part.name);
        return { part, qty: item.qty };
      })
      .filter((x): x is { part: (typeof state.parts)[number]; qty: number } => Boolean(x));

    const suggestedRetail = Math.round(totalCost * 1.25);
    return {
      lines,
      totalCost,
      suggestedRetail,
      composedSpecs: specParts.join(' / '),
    };
  }, [pcSelectedParts, state.parts]);

  const handleToggleAddAssemblyPart = (partId: string) => {
    const part = state.parts.find((p) => p.id === partId);
    if (!part || part.qty <= 0) return;
    setPcSelectedParts((prev) => {
      const existing = prev.find((x) => x.partId === partId);
      if (existing) {
        if (existing.qty >= part.qty) return prev;
        return prev.map((x) => (x.partId === partId ? { ...x, qty: x.qty + 1 } : x));
      }
      return [...prev, { partId, qty: 1 }];
    });
  };

  const handleChangeAssemblyQty = (partId: string, delta: number) => {
    const part = state.parts.find((p) => p.id === partId);
    if (!part) return;
    setPcSelectedParts((prev) =>
      prev
        .map((x) => {
          if (x.partId !== partId) return x;
          const nextQty = Math.min(part.qty, x.qty + delta);
          return { ...x, qty: nextQty };
        })
        .filter((x) => x.qty > 0)
    );
  };

  const handlePartInbound = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPartId || partQty <= 0) return;
    restockPart(selectedPartId, partQty, partCost, partSupplier);
  };

  const handleDeviceInbound = (e: React.FormEvent) => {
    e.preventDefault();
    if (!model.trim() || !imei.trim()) return;
    addDevice({
      kind,
      brand,
      model,
      specs: specs || 'Cấu hình tiêu chuẩn',
      color: 'Đen / Bạc',
      imeiOrSerial: imei.toUpperCase(),
      condition: 'Like New 99%',
      branch: state.settings.defaultBranch,
      costPrice,
      retailPrice,
      depositAmount: 0,
      status: 'available',
      supplier,
      warrantyMonths: 6,
    });
    setModel('');
    setSpecs('');
    setImei('');
  };

  const handleAssemblePcSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const retailPriceVal =
      pcRetailOverride.trim() !== '' && !Number.isNaN(Number(pcRetailOverride))
        ? Math.max(0, Number(pcRetailOverride))
        : pcAssemblySummary.suggestedRetail;

    const created = assemblePcFromParts({
      brand: pcBrand,
      model: pcModel,
      imeiOrSerial: pcSerial,
      condition: pcCondition,
      branch: state.settings.defaultBranch,
      retailPrice: retailPriceVal,
      warrantyMonths: pcWarranty,
      customSpecs: pcAssemblySummary.composedSpecs,
      parts: pcSelectedParts,
    });

    if (created) {
      setPcSelectedParts([]);
      setPcRetailOverride('');
      setPcSerial(generateQuickSerial('PC'));
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          Nhập hàng, Lắp ráp PC &amp; Phiếu nhập kho
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Nhập bổ sung linh kiện, chọn nhanh cấu hình Laptop/PC hoặc lắp ráp PC trực tiếp từ linh kiện trong kho
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Form Card */}
        <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-5 space-y-4">
          <div className="grid grid-cols-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-[#0d1420] p-1 text-xs gap-1">
            <button
              type="button"
              onClick={() => setTab('part')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md py-2 px-2 font-semibold transition-colors whitespace-nowrap ${
                tab === 'part' ? 'bg-amber-500 text-slate-950' : 'text-slate-400'
              }`}
            >
              <Boxes className="h-3.5 w-3.5 shrink-0" />
              <span>Nhập Linh kiện</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('device')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md py-2 px-2 font-semibold transition-colors whitespace-nowrap ${
                tab === 'device' ? 'bg-amber-500 text-slate-950' : 'text-slate-400'
              }`}
            >
              <Laptop className="h-3.5 w-3.5 shrink-0" />
              <span>Nhập Thiết bị</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('assemble-pc')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md py-2 px-2 font-semibold transition-colors whitespace-nowrap ${
                tab === 'assemble-pc' ? 'bg-amber-500 text-slate-950' : 'text-slate-400'
              }`}
            >
              <Cpu className="h-3.5 w-3.5 shrink-0" />
              <span>Lắp ráp PC kho</span>
            </button>
          </div>

          {tab === 'part' && (
            <form onSubmit={handlePartInbound} className="space-y-3 text-xs">
              <div>
                <label className="block font-medium text-slate-400 mb-1">Chọn mã linh kiện</label>
                <select
                  value={selectedPartId}
                  onChange={(e) => {
                    setSelectedPartId(e.target.value);
                    const p = state.parts.find((x) => x.id === e.target.value);
                    if (p) setPartCost(p.costPrice);
                  }}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-3 py-2"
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
                    value={partQty}
                    onChange={(e) => setPartQty(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-3 py-2 font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-400 mb-1">Giá vốn nhập (đ)</label>
                  <input
                    type="number"
                    min={0}
                    step={1000}
                    required
                    value={partCost}
                    onChange={(e) => setPartCost(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-3 py-2 font-mono tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-400 mb-1">Nhà cung cấp</label>
                <input
                  type="text"
                  value={partSupplier}
                  onChange={(e) => setPartSupplier(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-3 py-2"
                />
              </div>
              <div className="flex justify-between items-center rounded-lg bg-slate-100 dark:bg-slate-900 p-3">
                <span>Tổng tiền phiếu nhập:</span>
                <span className="font-mono font-bold text-amber-400 tabular-nums">
                  {formatVnd(partQty * partCost)}
                </span>
              </div>
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-amber-500 py-2.5 font-semibold text-slate-950 hover:bg-amber-400"
              >
                <PackagePlus className="h-4 w-4" />
                <span>Xác nhận nhập linh kiện</span>
              </button>
            </form>
          )}

          {tab === 'device' && (
            <form onSubmit={handleDeviceInbound} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-400 mb-1">Loại thiết bị</label>
                  <select
                    value={kind}
                    onChange={(e) => setKind(e.target.value as DeviceKind)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-3 py-2"
                  >
                    <option value="laptop">Laptop</option>
                    <option value="pc">Máy tính PC / iMac</option>
                    <option value="printer">Máy in</option>
                    <option value="camera">Camera an ninh</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-400 mb-1">Hãng</label>
                  <input
                    type="text"
                    required
                    value={brand}
                    onChange={(e) => setBrand(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-3 py-2"
                  />
                </div>
              </div>

              <QuickSpecPicker
                kind={kind}
                specs={specs}
                onApplyPreset={(preset) => {
                  setBrand(preset.brand);
                  setModel(preset.model);
                  setSpecs(preset.specs);
                  setCostPrice(preset.costPrice);
                  setRetailPrice(preset.retailPrice);
                  if (!imei.trim()) {
                    setImei(generateQuickSerial(preset.brand.slice(0, 3).toUpperCase()));
                  }
                }}
                onChangeSpecs={setSpecs}
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-400 mb-1">Model *</label>
                  <input
                    type="text"
                    required
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    placeholder="Latitude 7420"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-400 mb-1">IMEI / Serial *</label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      required
                      value={imei}
                      onChange={(e) => setImei(e.target.value)}
                      placeholder="DL-7420-XYZ"
                      className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-3 py-2 font-mono"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setImei(
                          generateQuickSerial(
                            kind === 'laptop'
                              ? 'LP'
                              : kind === 'pc'
                              ? 'PC'
                              : kind === 'printer'
                              ? 'PR'
                              : 'CAM'
                          )
                        )
                      }
                      className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 text-[11px] font-medium hover:border-amber-500 whitespace-nowrap"
                    >
                      Tạo SN
                    </button>
                  </div>
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-400 mb-1">Cấu hình chi tiết</label>
                <input
                  type="text"
                  value={specs}
                  onChange={(e) => setSpecs(e.target.value)}
                  placeholder="Core i7-1165G7 / 16GB / 512GB NVMe"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-3 py-2"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-400 mb-1">Giá nhập (đ)</label>
                  <input
                    type="number"
                    min={0}
                    step={50000}
                    value={costPrice}
                    onChange={(e) => setCostPrice(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-3 py-2 font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-400 mb-1">Giá bán dự kiến (đ)</label>
                  <input
                    type="number"
                    min={0}
                    step={50000}
                    value={retailPrice}
                    onChange={(e) => setRetailPrice(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-3 py-2 font-mono tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-400 mb-1">Nguồn nhập</label>
                <input
                  type="text"
                  value={supplier}
                  onChange={(e) => setSupplier(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-3 py-2"
                />
              </div>
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-amber-500 py-2.5 font-semibold text-slate-950 hover:bg-amber-400"
              >
                <PackagePlus className="h-4 w-4" />
                <span>Nhập máy vào kho</span>
              </button>
            </form>
          )}

          {tab === 'assemble-pc' && (
            <form onSubmit={handleAssemblePcSubmit} className="space-y-3.5 text-xs">
              <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-3 text-[11px] text-emerald-300">
                Chọn các linh kiện đang có sẵn trong <strong>Kho linh kiện</strong> để lắp ráp thành 1 bộ máy tính PC hoàn chỉnh. Hệ thống sẽ tự động cộng tổng giá vốn, ghép cấu hình và trừ tồn kho linh kiện.
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-medium text-slate-400">
                  Chọn nhanh cấu hình mẫu PC từ Catalog (tuỳ chọn):
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {getEffectiveHardwarePresets(state.settings, 'pc').map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        setPcBrand(preset.brand);
                        setPcModel(preset.model);
                        setPcWarranty(preset.warrantyMonths);
                        setPcRetailOverride(String(preset.retailPrice));
                      }}
                      className={`text-left rounded-lg border px-2.5 py-2 transition-colors ${
                        pcModel === preset.model
                          ? 'border-amber-500 bg-amber-500/15 text-amber-200'
                          : 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] text-slate-300 hover:border-amber-500/60'
                      }`}
                    >
                      <div className="font-semibold text-[11px] truncate">{preset.model}</div>
                      <div className="text-[10px] text-slate-400 truncate">
                        {preset.cpu} · {preset.ram} · {preset.storage}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-400 mb-1">Tên bộ PC lắp ráp *</label>
                  <input
                    type="text"
                    required
                    value={pcModel}
                    onChange={(e) => setPcModel(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-400 mb-1">Mã Serial / Tem máy *</label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      required
                      value={pcSerial}
                      onChange={(e) => setPcSerial(e.target.value)}
                      className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-3 py-2 font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setPcSerial(generateQuickSerial('PC'))}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 text-[11px] hover:border-amber-500"
                    >
                      Tạo mới
                    </button>
                  </div>
                </div>
              </div>

              {/* Pick parts from inventory */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0e1523] p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-200">
                    1. Chọn linh kiện trong kho để lắp ráp
                  </span>
                  <input
                    type="text"
                    value={pcPartSearch}
                    onChange={(e) => setPcPartSearch(e.target.value)}
                    placeholder="Lọc linh kiện (RAM, SSD, Nguồn...)"
                    className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] w-48"
                  />
                </div>

                <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                  {pcCandidateParts.map((p) => {
                    const outOfStock = p.qty <= 0;
                    const picked = pcSelectedParts.find((x) => x.partId === p.id);
                    return (
                      <div
                        key={p.id}
                        className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 ${
                          picked
                            ? 'border-amber-500/60 bg-amber-500/10'
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900 dark:text-white truncate">
                            {p.name}
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono">
                            {p.sku} · Tồn:{' '}
                            <span className={outOfStock ? 'text-rose-400' : 'text-emerald-400'}>
                              {p.qty}
                            </span>{' '}
                            · Vốn: {formatVnd(p.costPrice)}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={outOfStock}
                          onClick={() => handleToggleAddAssemblyPart(p.id)}
                          className="rounded-md bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-40 shrink-0"
                        >
                          {outOfStock ? 'Hết hàng' : picked ? `Thêm (+${picked.qty})` : '+ Chọn'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Selected assembly BOM */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-amber-400">
                    2. Linh kiện cấu thành bộ PC ({pcAssemblySummary.lines.length} mã)
                  </span>
                  <span className="font-mono font-bold text-emerald-400 tabular-nums">
                    Tổng vốn: {formatVnd(pcAssemblySummary.totalCost)}
                  </span>
                </div>

                {pcAssemblySummary.lines.length === 0 ? (
                  <div className="text-[11px] text-slate-400 py-3 text-center">
                    Chưa chọn linh kiện nào. Bấm &quot;+ Chọn&quot; ở danh sách trên để ghép thành bộ PC.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {pcAssemblySummary.lines.map(({ part, qty }) => (
                      <div
                        key={part.id}
                        className="flex items-center justify-between gap-2 rounded-lg bg-slate-100 dark:bg-slate-900 px-2.5 py-1.5"
                      >
                        <span className="truncate flex-1">{part.name}</span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleChangeAssemblyQty(part.id, -1)}
                            className="rounded border border-slate-300 dark:border-slate-700 p-0.5 hover:border-amber-500"
                          >
                            <Minus className="h-3 w-3" />
                          </button>
                          <span className="font-mono font-bold w-5 text-center">{qty}</span>
                          <button
                            type="button"
                            onClick={() => handleChangeAssemblyQty(part.id, 1)}
                            className="rounded border border-slate-300 dark:border-slate-700 p-0.5 hover:border-amber-500"
                          >
                            <Plus className="h-3 w-3" />
                          </button>
                          <span className="font-mono text-emerald-400 w-20 text-right tabular-nums">
                            {formatVnd(part.costPrice * qty)}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setPcSelectedParts((prev) =>
                                prev.filter((x) => x.partId !== part.id)
                              )
                            }
                            className="text-slate-400 hover:text-rose-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-medium text-slate-400 mb-1">Tình trạng</label>
                  <select
                    value={pcCondition}
                    onChange={(e) => setPcCondition(e.target.value as DeviceItem['condition'])}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-2.5 py-2"
                  >
                    <option value="Mới 100%">Mới 100%</option>
                    <option value="Like New 99%">Like New 99%</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-400 mb-1">Bảo hành (tháng)</label>
                  <input
                    type="number"
                    min={0}
                    value={pcWarranty}
                    onChange={(e) => setPcWarranty(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-2.5 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-400 mb-1">Giá bán (đ)</label>
                  <input
                    type="number"
                    min={0}
                    step={50000}
                    value={pcRetailOverride}
                    onChange={(e) => setPcRetailOverride(e.target.value)}
                    placeholder={String(pcAssemblySummary.suggestedRetail)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0e1523] px-2.5 py-2 font-mono tabular-nums"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={pcAssemblySummary.lines.length === 0}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 py-2.5 font-semibold text-white hover:bg-emerald-500 disabled:opacity-45"
              >
                <Cpu className="h-4 w-4" />
                <span>Hoàn tất lắp ráp PC &amp; Nhập Kho Máy</span>
              </button>
            </form>
          )}
        </div>

        {/* Inbound Receipts Table */}
        <div className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111927] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold flex items-center gap-2">
              <History className="h-4 w-4 text-sky-400" />
              <span>Lịch sử phiếu nhập kho ({state.inboundReceipts.length})</span>
            </h2>
          </div>

          <div className="space-y-2 max-h-[580px] overflow-y-auto">
            {state.inboundReceipts.map((r) => (
              <div
                key={r.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#152033] p-3 text-xs"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-amber-400">{r.code}</span>
                    <span className="text-slate-400">·</span>
                    <span className="font-medium text-slate-700 dark:text-slate-200">
                      {r.supplier}
                    </span>
                  </div>
                  <div className="text-slate-600 dark:text-slate-300 mt-0.5">{r.summary}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {formatDateTime(r.createdAt)} · Người lập: {r.staffName}
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums">
                  <div className="font-bold text-emerald-400">{formatVnd(r.totalCost)}</div>
                  <div className="text-[11px] text-slate-400">SL: {r.totalQty}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
